#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-instancing.mjs — MW.962 in the real /lab page: repeated elements drawn as copies.
 *   tools/gpu-remote/run.sh --session mw962 --lab --with tmp/mw962-in -- tools/bimcraft-test/browser-instancing.mjs            acceptance
 *   … -- tools/bimcraft-test/browser-instancing.mjs --measure 200,real,1000                                                      open time, memory, frame time
 * tmp/mw962-in holds copies of the Duplex and Sample House samples and one real project (schependomlaan.ifc). The big files are the
 * Duplex repeated (tools/perf/gen/ifc-big.mjs recipe), made once in a kept folder of the machine the test runs on.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, labCookie, machine, remote, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = 'tmp/mw962';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const FORCE = { minSaved: 0, minCount: 2, minGroup: 0 };

const browser = await launch({ webgl: true, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const problems = [];

async function open(file, setting, { timeout = 120000 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((s) => { if (s !== null) window.ccIfcInstancing = s; window.showOpenFilePicker = undefined; }, setting);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message.slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push('console: ' + m.text().slice(0, 300)); });
  page.on('crash', () => problems.push('page crashed'));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  if (await page.waitForSelector('[data-autosave-dialog][open] [data-autosave-discard-all]', { timeout: 2500 }).catch(() => null)) await page.click('[data-autosave-dialog][open] [data-autosave-discard-all]');
  const t0 = Date.now();
  await page.setInputFiles('[data-file]', file);
  try { await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout, polling: 250 }); }
  catch (e) {
    console.log('  status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent).catch(() => '?') + ' | ' + problems.join(' | '));
    await page.screenshot({ path: path.join(SHOTS, 'stuck.png') }).catch(() => {});
    throw e;
  }
  const openMs = Date.now() - t0;
  return { ctx, page, openMs };
}
const info = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer;
  return { copies: v._copies.length, placements: v._copies.reduce((n, c) => n + c.userData.rec.length, 0), meshes: v._meshes.length, flattened: v.flattened || 0, by: v.flattenedBy?.split('\n').slice(1, 6).join(' <- '), triangles: v.triangles(), shown: v.shownKeys().size };
});
const made = (page) => page.evaluate(async () => {
  const s = [...document.querySelectorAll('script[type="importmap"]')].map((x) => x.textContent).join(' ');
  const base = (/"([^"]*\/bimcraft\/dev\/)/.exec(s) || [null, '/assets/apps/bimcraft/dev/'])[1];
  return (await import(base + 'ifc-instances.js')).instancedBatch.made;
});
// every picture at one size and from the Iso view, so a side panel remembered at another width does not count as a difference
const picture = (page) => page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.renderer.setSize(800, 800, false); v.camera.aspect = 1; v.camera.updateProjectionMatrix(); v.view('iso'); v.draw(true); return v.canvas.toDataURL('image/png'); });
const differ = (page, a, b) => page.evaluate(async ([a, b]) => {
  const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const A = await px(a), B = await px(b);
  let n = 0;
  for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++;
  return A.length === B.length ? n / (A.length / 4) : 1;
}, [a, b]);
const save = (name, url) => fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));

async function acceptance() {
  console.log('== the sample house and the Duplex: merged and as copies give the same picture');
  for (const [name, file] of [['house', 'tmp/mw962-in/Ifc4_SampleHouse.ifc'], ['duplex', 'tmp/mw962-in/Ifc2x3_Duplex_Architecture.ifc']]) {
    const off = await open(file, false);
    await off.page.waitForTimeout(2500);
    const a = await picture(off.page), ia = await info(off.page);
    await off.ctx.close();
    const on = await open(file, FORCE);
    await on.page.waitForTimeout(2500);
    const b = await picture(on.page), ib = await info(on.page);
    const share = await differ(on.page, a, b);
    save(name + '-merged', a); save(name + '-copies', b);
    ok(ib.copies > 0 && ib.flattened === 0 && (await made(on.page)) === 0, name + ': ' + ib.copies + ' instanced meshes, ' + ib.placements + ' placements, ' + ib.meshes + ' merged; none flattened, no arrays made on open', ib);
    ok(ia.triangles === ib.triangles && ia.shown === ib.shown, name + ': same triangles and elements shown', { ia, ib });
    ok(share < 0.005, name + ': pictures differ in ' + (share * 100).toFixed(3) + ' % of pixels');
    if (name === 'house') {
      const dflt = await open(file, null);
      ok((await info(dflt.page)).copies === 0, 'house with the normal limits: not instanced (built as before)');
      await dflt.ctx.close();
      await on.ctx.close();
      continue;
    }
    const page = on.page;
    console.log('== one window picked, one copy hidden');
    const W = await page.evaluate(() => {
      const v = document.querySelector('[data-canvas]').viewer, L = v.layers.get(0), model = L.model;
      // a window drawn as copies that a click at its screen point actually reaches
      const keys = new Set(v._copies.flatMap((c) => c.userData.rec.map((r) => r.key)));
      for (const key of keys) {
        if (!/Window/.test(model.classOf.get(key))) continue;
        const p = v.screenOf(key);
        if (p && document.elementFromPoint(p.x, p.y) === v.canvas && v.hitAt(p.x, p.y)?.id === key) return { key, x: p.x, y: p.y, windows: [...keys].filter((k) => /Window/.test(model.classOf.get(k))).length };
      }
      return null;
    });
    ok(!!W, 'a copied window is under its own screen point (' + W?.windows + ' copied windows)');
    await page.mouse.click(W.x, W.y);
    await page.waitForTimeout(800);
    const sel = await page.evaluate((key) => {
      const v = document.querySelector('[data-canvas]').viewer;
      let tris = 0;
      for (const b of v.batches) { const E = b.elems; for (let r = 0; r < E.ids.length; r++) if (E.ids[r] === key) tris += E.tn[r]; }
      return { selection: [...v.selection], lit: v.highlight ? v.highlight.geometry.attributes.position.count / 3 : 0, tris };
    }, W.key);
    ok(sel.selection.length === 1 && sel.selection[0] === W.key && sel.lit === sel.tris && sel.tris > 0, 'the clicked window highlights alone: ' + sel.lit + ' triangles lit of its ' + sel.tris, sel);
    save('duplex-window-picked', await picture(page));
    const before = await info(page);
    const hid = await page.evaluate(({ key }) => {
      const v = document.querySelector('[data-canvas]').viewer;
      const had = v.shownKeys();
      v.select(null); v.vis.hide([key]); v.applyVisibility();
      const has = v.shownKeys();
      return { gone: [...had].filter((k) => !has.has(k)) };
    }, W);
    const after = await info(page);
    ok(hid.gone.length === 1 && hid.gone[0] === W.key && before.triangles - after.triangles === sel.tris, 'hiding it hides that one only (' + (before.triangles - after.triangles) + ' triangles fewer)', hid);
    ok((await page.evaluate((p) => document.querySelector('[data-canvas]').viewer.hitAt(p.x, p.y)?.id, W)) !== W.key, 'a click there now reaches what is behind');
    save('duplex-window-hidden', await picture(page));
    await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); });
    ok((await info(page)).triangles === before.triangles, 'Show all brings it back');
    const ghost = await page.evaluate((key) => { const v = document.querySelector('[data-canvas]').viewer; v.vis.isolate([key], { ghost: true }); v.applyVisibility(); const r = { solid: v.shownKeys().size, ghosts: v._copies.filter((c) => c.userData.ghost).length }; v.draw(true); return r; }, W.key);
    ok(ghost.solid === 1 && ghost.ghosts > 0, 'isolate with see-through others: one solid, the rest faint', ghost);
    save('duplex-isolated', await picture(page));
    await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); });
    const storey = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, L = v.layers.get(0); const c = v._copies[0].userData.rec[0].b.storey; const n = v.triangles(); v.setStoreyVisible(c, false); const m = v.triangles(); v.setStoreyVisible(c, true); return { n, m, back: v.triangles() }; });
    ok(storey.m < storey.n && storey.back === storey.n, 'a storey off takes its copies with it', storey);
    console.log('== section cut');
    const cut = async () => { await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.view('iso'); v.setSection({ axis: 'top', offset: 1.5 }); }); await page.waitForTimeout(800); return picture(page); };
    const cutCopies = await cut();
    save('duplex-section-copies', cutCopies);
    const hitCut = await page.evaluate(() => document.querySelector('[data-canvas]').viewer.caps.filter((o) => o.isInstancedMesh).length);
    ok(hitCut > 0 && (await info(page)).flattened === 0, 'the section cuts the copies and fills their cut faces (' + hitCut + ' stencil passes over copies)');
    const off2 = await open(file, false);
    await off2.page.waitForTimeout(2000);
    await off2.page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.view('iso'); v.setSection({ axis: 'top', offset: 1.5 }); });
    await off2.page.waitForTimeout(800);
    const cutMerged = await picture(off2.page);
    save('duplex-section-merged', cutMerged);
    await off2.ctx.close();
    await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); });
    const sd = await differ(page, cutCopies, cutMerged);
    ok(sd < 0.01, 'section picture like the merged one: ' + (sd * 100).toFixed(3) + ' % of pixels differ');
    console.log('== a feature that needs triangles turns the copies into meshes');
    const flat = await page.evaluate(() => {
      const v = document.querySelector('[data-canvas]').viewer;
      v.setSection(null);
      const n = v.triangles(), shown = v.shownKeys().size;
      const key = v._copies[0].userData.rec[0].key;
      v.setColors(new Map([[key, '#ff0000']]));
      const r = { n, m: v.triangles(), shown, shown2: v.shownKeys().size, copies: v._copies.length, flattened: v.flattened };
      v.setColors(null);
      return r;
    });
    ok(flat.copies === 0 && flat.flattened === 1 && flat.n === flat.m && flat.shown === flat.shown2, 'Color by property: merged meshes, same triangles and elements', flat);
    await on.ctx.close();
    const ex = await open(file, FORCE);
    const exp = await ex.page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const n = v.triangles(); v.setExplode({ pct: 100, gap: 3, walls: true, wallOut: 2 }); v.draw(true); const r = { n, m: v.triangles(), copies: v._copies.length }; return r; });
    save('duplex-exploded', await picture(ex.page));
    ok(exp.n === exp.m && exp.copies === 0, 'Exploded view after opening as copies: all drawn', exp);
    console.log('== a second file in the same page');
    await ex.page.evaluate(() => document.querySelector('[data-canvas]').viewer.setExplode(null));   // set on the viewer here, so the app's own reset on open does not know of it
    await ex.page.setInputFiles('[data-file]', 'tmp/mw962-in/Ifc4_SampleHouse.ifc');
    await ex.page.waitForFunction(() => /^Opened Ifc4_SampleHouse/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
    const again = await info(ex.page);
    ok(again.copies > 0 && again.shown === 58, 'the next file opens, as copies again', again);
    await ex.ctx.close();
  }
}

/** The private memory (bytes) of the browser's renderer and GPU processes, after a collection. */
async function memory(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(1500); await cdp.send('HeapProfiler.collectGarbage');
  const heapNow = await cdp.send('Runtime.getHeapUsage');
  const bs = await browser.newBrowserCDPSession();
  const { processInfo } = await bs.send('SystemInfo.getProcessInfo');
  await bs.detach();
  const bytes = {};
  for (const p of processInfo) {
    if (p.type !== 'renderer' && p.type !== 'GPU') continue;
    let n = 0;
    try {
      n = remote ? Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-Process -Id ' + p.id + ').PrivateMemorySize64'], { encoding: 'utf8' }).trim())
        : Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync('/proc/' + p.id + '/status', 'utf8'))[1]) * 1024;
    } catch (e) { /* gone */ }
    bytes[p.type] = Math.max(bytes[p.type] || 0, n);
  }
  return { renderer: bytes.renderer || 0, gpu: bytes.GPU || 0, heap: heapNow.usedSize, buffers: heapNow.backingStorageSize || 0 };
}
const frame = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer, gl = v.renderer.getContext(), px = new Uint8Array(4), times = [];
  v.view('iso');
  const c = v.camera, t = v.controls.target, start = c.position.clone().sub(t);
  for (let i = 0; i < 24; i++) {
    const a = i * 0.05;
    c.position.set(t.x + start.x * Math.cos(a) + start.z * Math.sin(a), t.y + start.y, t.z - start.x * Math.sin(a) + start.z * Math.cos(a));
    c.lookAt(t); c.updateMatrixWorld();
    const t0 = performance.now();
    v.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    times.push(performance.now() - t0);
  }
  const s = times.slice(4).sort((x, y) => x - y);
  return { median: s[s.length >> 1], calls: v.renderer.info.render.calls, triangles: v.renderer.info.render.triangles };
});

function bigFile(mb) {
  const dir = remote ? 'C:/Users/Public/cc-testfiles' : '/var/www/CADCRAFT/testfiles/generated/ifc';
  const out = path.join(dir, 'cc-ifc-big-' + mb + '.ifc');
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(dir, { recursive: true });
  const src = fs.readFileSync('tmp/mw962-in/Ifc2x3_Duplex_Architecture.ifc', 'latin1');
  const data = src.slice(src.indexOf('DATA;') + 5, src.lastIndexOf('ENDSEC;'));
  const fd = fs.openSync(out + '.part', 'w');
  fs.writeSync(fd, src.slice(0, src.indexOf('DATA;') + 5) + '\n');
  for (let k = 0, size = 0; size < mb * 1e6; k++) { const c = data.replace(/#(\d+)/g, (m, n) => '#' + (Number(n) + k * 40000)); fs.writeSync(fd, c, null, 'latin1'); size += c.length; }
  fs.writeSync(fd, 'ENDSEC;\nEND-ISO-10303-21;\n');
  fs.closeSync(fd);
  fs.renameSync(out + '.part', out);
  return out;
}

async function measure(which) {
  const results = [];
  for (const w of which) {
    const file = w === 'real' ? 'tmp/mw962-in/schependomlaan.ifc' : bigFile(Number(w));
    const size = fs.statSync(file).size;
    for (const [mode, setting] of [['merged', false], ['copies', null]].filter(([m]) => !process.argv.includes('--copies-only') || m === 'copies')) {
      const r = { file: path.basename(file), mb: Math.round(size / 1048576), mode };
      try {
        const o = await open(file, setting, { timeout: 900000 });
        r.openS = +(o.openMs / 1000).toFixed(1);
        await o.page.waitForTimeout(15000);   // picking trees, edges and property indexes settle
        const m = await memory(o.page);
        const i = await info(o.page);
        r.made = await made(o.page);
        Object.assign(r, { rendererMB: Math.round(m.renderer / 1048576), gpuMB: Math.round(m.gpu / 1048576), totalMB: Math.round((m.renderer + m.gpu) / 1048576), jsHeapMB: Math.round(m.heap / 1048576), buffersMB: Math.round(m.buffers / 1048576) });
        const f = await frame(o.page);
        Object.assign(r, { frameMs: +f.median.toFixed(1), drawCalls: f.calls, triangles: i.triangles, instanced: i.copies, placements: i.placements, merged: i.meshes, flattened: i.flattened });
        save('measure-' + w + '-' + mode, await picture(o.page));
        r.machine = await machine(o.page);
        await o.ctx.close();
      } catch (e) {
        r.error = String(e.message || e).slice(0, 300);
        for (const c of browser.contexts()) await c.close().catch(() => {});
      }
      results.push(r);
      console.log(JSON.stringify(r));
      fs.writeFileSync(path.join(SHOTS, 'measure-' + which.join('-') + '.json'), JSON.stringify(results, null, 1) + '\n');
    }
  }
}

const mi = process.argv.indexOf('--measure');
if (mi > 0) await measure(process.argv[mi + 1].split(','));
else await acceptance();
console.log('page errors: ' + (problems.length ? problems.join(' | ') : 'none'));
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
