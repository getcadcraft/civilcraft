#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * perf-lag.mjs — how long BimCraft /lab stops answering after an IFC opens (zoom / pan freezes on very big models).
 *   node tools/bimcraft-test/perf-lag.mjs [--label before] [--idle-only] [--busy-only] [--profile] [file.ifc …]     (VPS: SwiftShader)
 *   tools/gpu-remote/run.sh --session bim-lag --lab --with public_html/assets/samples/lib-test-5e1d0bc1e5 -- tools/bimcraft-test/perf-lag.mjs --label before
 * Two passes per file: "idle" (nobody touches the model after it opens) and "busy" (the pointer moves over the view and the wheel turns
 * from the first frame of the model until everything is ready), which is what a person does. Times come from the page: long tasks,
 * frame gaps, wheel-event delay, and wrappers round Viewer3D's own methods. Written to tmp/bim-lag/<label>.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, remote, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const li = argv.indexOf('--label');
const LABEL = li >= 0 ? argv[li + 1] : 'run';
const wi = argv.indexOf('--watch');
const WATCH = wi >= 0 ? Number(argv[wi + 1]) * 1000 : 8000;   // how long after the model appears the page is watched
const SAMPLES = 'public_html/assets/samples/lib-test-5e1d0bc1e5';
let files = argv.filter((a, i) => !a.startsWith('--') && (li < 0 || i !== li + 1) && (wi < 0 || i !== wi + 1));
if (!files.length) files = ['2-100-new.ifc', '3-500-new.ifc', '4-500-old.ifc'].map((f) => path.join(REPO, SAMPLES, f));
const OUT = path.join(REPO, 'tmp/bim-lag');
fs.mkdirSync(OUT, { recursive: true });

const INIT = () => {
  window.showOpenFilePicker = undefined;
  const P = window.__p = { lt: [], gaps: [], calls: [], wheel: [], firstPaint: 0, set: 0, treesAt: 0, edgesAt: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* none */ }
  let last = performance.now();
  const tick = () => { const n = performance.now(); if (n - last > 50) P.gaps.push([last, n - last]); last = n; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  addEventListener('wheel', (e) => { P.wheel.push([e.timeStamp, performance.now() - e.timeStamp]); }, { capture: true, passive: true });
};

const HOOK = async () => {
  const P = window.__p;
  const { Viewer3D } = await import('/assets/apps/bimcraft/dev/viewer3d.js');
  const proto = Viewer3D.prototype;
  const wrap = (name, after) => {
    const f = proto[name];
    if (!f) return;
    proto[name] = function (...a) {
      const t0 = performance.now(), r = f.apply(this, a);
      P.calls.push([name, t0, performance.now() - t0]);
      after?.call(this, r, a, t0);
      return r;
    };
  };
  for (const n of ['treeFor', 'hitAt', 'applyVisibility', 'updateCaps', 'previewFlush', 'relist', 'setModelMatrix', 'view', 'treeArrived']) wrap(n);
  wrap('setModel', function (r, a, t0) {
    P.set = t0; P.viewer = this;
    const R = this.renderer;
    if (!R.__w) {
      const f = R.render.bind(R); R.__w = true;
      R.render = (s, c) => {
        const s0 = performance.now(); f(s, c); const d = performance.now() - s0;
        if (d > 8) P.calls.push(['render', s0, d]);
        if (P.set && !P.firstPaint && this.meshes.length) {
          // wait for the card to finish the first frame (uploads included): read one pixel back
          const gl = R.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          P.firstPaint = performance.now(); P.calls.push(['firstFrame', s0, P.firstPaint - s0]);
        }
      };
    }
    const watch = () => {
      if (!P.treesAt && this.meshes.length && this.meshes.every((m) => m.geometry.boundsTree)) P.treesAt = performance.now();
      if (!P.treesAt) setTimeout(watch, 50);
    };
    setTimeout(watch, 0);
  });
};

const sum = (a) => a.reduce((s, x) => s + x, 0);
const max = (a) => (a.length ? Math.max(...a) : 0);
const r0 = (v) => Math.round(v);

/** The functions that filled each long task: self time, and the outermost app function, from the CPU profile. */
function attribute(profile, mark, tasks, firstPaint) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const name = (f) => (f.functionName || '(anon)') + ' ' + f.url.split('/').pop().split('?')[0] + ':' + f.lineNumber;
  let t = profile.startTime, zero = null;
  const samples = profile.samples.map((id, k) => { t += profile.timeDeltas[k] || 0; if (zero === null && byId.get(id).callFrame.functionName === '__lagMarker') zero = t / 1000 - mark; return [t / 1000, id, (profile.timeDeltas[k] || 0) / 1000]; });
  if (zero === null) return null;
  return tasks.map(([s, d]) => {
    const self = new Map(), app = new Map();
    for (const [at, id, dt] of samples) {
      const now = at - zero;
      if (now < s || now > s + d) continue;
      const n = byId.get(id);
      self.set(name(n.callFrame), (self.get(name(n.callFrame)) || 0) + dt);
      const chain = [];
      for (let x = id; x !== undefined; x = parent.get(x)) { const f = byId.get(x).callFrame; if (f.url.includes('/assets/apps/') || f.url.includes('/assets/js/')) chain.unshift(name(f)); }
      const key = chain.slice(0, 3).join(' > ') || '(not app code)';
      app.set(key, (app.get(key) || 0) + dt);
    }
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => r0(v) + ' ' + k);
    return { at: r0(s - firstPaint), ms: r0(d), self: top(self, 6), path: top(app, 5) };
  });
}

async function pass(browser, file, busy) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('[data-file]', { state: 'attached' });
  await page.waitForTimeout(4000);
  const mach = await machine(page);
  await page.evaluate(HOOK);
  let cdp = null;
  if (flag('--profile')) { cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); }
  // a busy marker the profile can be lined up with (the profile has its own clock)
  if (cdp) await cdp.send('Profiler.start');
  await page.evaluate(() => { window.__p.mark = performance.now(); const __lagMarker = () => { const e = performance.now() + 60; while (performance.now() < e); }; __lagMarker(); });
  const t0 = await page.evaluate(() => performance.now());
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.__p.firstPaint > 0, null, { timeout: 600000, polling: 100 });
  const state = () => page.evaluate(() => { const P = window.__p, l = P.lt[P.lt.length - 1]; return { now: performance.now(), trees: P.treesAt, lastLt: l ? l[0] + l[1] : 0, fp: P.firstPaint }; });
  const box = await page.locator('[data-canvas]').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  let i = 0, last = { trees: 0, now: 0, lastLt: 0, fp: 0 };
  const until = Date.now() + 240000;
  for (;;) {
    const s = busy && i % 5 ? last : (last = await state());
    if (s.trees && s.now - Math.max(s.lastLt, s.fp) > 3000 && s.now - s.fp > WATCH) break;
    if (Date.now() > until) break;
    if (busy && flag('--drag')) {
      // orbit (left), pan (right) and wheel in turn, 2 s each, with the button held while the pointer moves
      const step = i % 60, phase = Math.floor(step / 20), k = step % 20, button = phase === 1 ? 'right' : 'left';
      if (phase === 2) page.mouse.wheel(0, k < 10 ? -60 : 60).catch(() => {});
      else {
        if (k === 0) { page.mouse.move(cx, cy).catch(() => {}); page.mouse.down({ button }).catch(() => {}); }
        else if (k === 19) page.mouse.up({ button }).catch(() => {});
        else page.mouse.move(cx + 8 * k, cy + 3 * k).catch(() => {});
      }
      i++;
      await page.waitForTimeout(100);
    } else if (busy) {
      // sent without waiting for the page, as a hand does: events queue while it is blocked
      page.mouse.move(cx + 80 * Math.cos(i / 3), cy + 60 * Math.sin(i / 3)).catch(() => {});
      page.mouse.wheel(0, i % 8 < 4 ? -60 : 60).catch(() => {});
      i++;
      await page.waitForTimeout(100);
    } else await page.waitForTimeout(500);
  }
  let prof = null;
  if (cdp) prof = (await cdp.send('Profiler.stop')).profile;
  const mark = await page.evaluate(() => window.__p.mark);
  const res = await page.evaluate(async () => {
    const P = window.__p, v = P.viewer, R = v.renderer, gl = R.getContext(), px = new Uint8Array(4);
    const frames = [];
    for (let k = 0; k < 8; k++) {
      v.controls._rotateLeft(0.05); v.controls.update();
      await new Promise((r) => requestAnimationFrame(r));
      const s = performance.now(); R.render(v.scene, v.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); frames.push(performance.now() - s);
    }
    const rect = v.canvas.getBoundingClientRect(), hits = [], ids = [];
    for (let k = 0; k < 12; k++) {
      const s = performance.now(), h = v.hitAt(rect.left + rect.width * (0.3 + 0.035 * k), rect.top + rect.height * 0.55);
      hits.push(performance.now() - s); ids.push(h ? h.id : null);
    }
    const tris = v.batches.map((b) => b.indices.length / 3).sort((a, b) => b - a);
    return {
      lt: P.lt, gaps: P.gaps, calls: P.calls.slice(), wheel: P.wheel, firstPaint: P.firstPaint, set: P.set, treesAt: P.treesAt,
      batches: tris.length, biggest: tris.slice(0, 5), triangles: tris.reduce((a, b) => a + b, 0),
      elements: v.allKeys().size, frames, hits, ids,
    };
  });
  await ctx.close();
  const after = (list) => list.filter(([s, d]) => s + d > res.set);
  const lt = after(res.lt), gaps = after(res.gaps), ltFp = res.lt.filter(([s]) => s >= res.firstPaint);
  const calls = (n) => res.calls.filter((c) => c[0] === n && c[1] < res.treesAt + 1);
  const of = (n) => ({ n: calls(n).length, total: r0(sum(calls(n).map((c) => c[2]))), max: r0(max(calls(n).map((c) => c[2]))) });
  const wheel = res.wheel.filter(([s]) => s > res.set).map((w) => w[1]);
  return {
    machine: mach, mode: busy ? 'busy' : 'idle', errors,
    triangles: res.triangles, elements: res.elements, batches: res.batches, biggestBatches: res.biggest,
    openToFirstPaint: r0(res.firstPaint - t0),
    setModelToFirstPaint: r0(res.firstPaint - res.set),
    treesReadyAfterFirstPaint: res.treesAt ? r0(res.treesAt - res.firstPaint) : null,
    openBlocks: res.lt.filter(([s, d]) => s + d > t0 && d > 100).map(([s, d]) => ({ at: r0(s - res.firstPaint), ms: r0(d) })),   // the whole open, preview included
    longestBlock: r0(max(lt.map((x) => x[1]))),
    longestBlockAfterFirstPaint: r0(max(ltFp.map((x) => x[1]))),
    blockedAfterFirstPaint: r0(sum(ltFp.map((x) => x[1]))),
    longestFrameGap: r0(max(gaps.map((x) => x[1]))),
    wheelEvents: wheel.length, worstWheelDelay: r0(max(wheel)), wheelOver200ms: wheel.filter((d) => d > 200).length,
    setModel: of('setModel'), firstFrame: of('firstFrame'), treeFor: of('treeFor'), treeArrived: of('treeArrived'), hitAtDuringBuild: of('hitAt'), hitCallsAll: res.calls.filter((c) => c[0] === 'hitAt').length - 12, applyVisibility: of('applyVisibility'),
    steadyFrameMs: r0(sum(res.frames) / res.frames.length), steadyHitMs: Math.round(max(res.hits) * 10) / 10, hitIds: res.ids,
    longTasksAfterSet: lt.map(([s, d]) => ({ at: r0(s - res.firstPaint), ms: r0(d), calls: res.calls.filter((c) => c[1] < s + d && c[1] + c[2] > s && c[2] > 20).map((c) => c[0] + ' ' + r0(c[2])).join(', ') })),
    profile: prof ? attribute(prof, mark, lt.filter((x) => x[1] > 150), res.firstPaint) : null,
  };
}

const browser = await launch({ webgl: true, args: remote ? [] : ['--js-flags=--max-old-space-size=8192'] });
const out = [];
for (const f of files) {
  for (const busy of [false, true]) {
    if ((busy && flag('--idle-only')) || (!busy && flag('--busy-only'))) continue;
    const t = Date.now();
    try {
      const r = { file: path.basename(f), ...(await pass(browser, f, busy)) };
      out.push(r);
      const { longTasksAfterSet, profile, hitIds, ...head } = r;
      console.log(JSON.stringify(head));
      console.log('  long tasks: ' + longTasksAfterSet.map((x) => `+${x.at}ms ${x.ms}ms${x.calls ? ' [' + x.calls + ']' : ''}`).join('; '));
      for (const p of profile || []) console.log(`  task +${p.at}ms ${p.ms}ms\n    self: ${p.self.join(' | ')}\n    path: ${p.path.join(' | ')}`);
    } catch (e) { console.log(path.basename(f) + ' ' + (busy ? 'busy' : 'idle') + ' FAILED: ' + e.message); out.push({ file: path.basename(f), failed: e.message }); }
    console.log('  (pass took ' + Math.round((Date.now() - t) / 1000) + ' s)');
    fs.writeFileSync(path.join(OUT, LABEL + '.json'), JSON.stringify(out, null, 1));
  }
}
await browser.close();
