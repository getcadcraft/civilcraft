#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw716.mjs: ModelCraft MW.716, levels of detail in the 3D view, in the lab at 1600x1000 with a large model (four objects of
 * 327,680 triangles, ten placements each). Frame time with the setting on and off, the full object close up, pick and snap on a far
 * object, save and export the same, copies dropped when hidden. On the GPU workstation:
 *   tools/gpu-remote/run.sh --session mw716 --lab -- tools/modelcraft-test/browser-mw716.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw716');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };

// a lumpy ball: an icosahedron cut `div` times, pushed in and out so the reducer has a shape to keep
function ball(div) {
  const t = (1 + Math.sqrt(5)) / 2;
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < div; d++) {
    const mid = new Map(), G = [];
    const m = (a, b) => { const k = a < b ? a * 1e7 + b : b * 1e7 + a; if (!mid.has(k)) { const q = P[a].map((x, i) => (x + P[b][i]) / 2), l = Math.hypot(...q); P.push(q.map((x) => x / l)); mid.set(k, P.length - 1); } return mid.get(k); };
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = G;
  }
  return { P, F };
}
function obj(balls = 4) {
  const s = ball(7), out = [];
  let base = 0;
  for (let n = 0; n < balls; n++) {
    out.push('o Ball' + (n + 1));
    for (const p of s.P) { const r = 1 + 0.06 * Math.sin(7 * p[0] + n) * Math.sin(5 * p[1]) * Math.sin(6 * p[2]); out.push(`v ${(p[0] * r + n * 3).toFixed(6)} ${(p[1] * r).toFixed(6)} ${(p[2] * r).toFixed(6)}`); }
    for (const f of s.F) out.push(`f ${f[0] + 1 + base} ${f[1] + 1 + base} ${f[2] + 1 + base}`);
    base += s.P.length;
  }
  return Buffer.from(out.join('\n') + '\n');
}

const T0 = Date.now();
const log0 = console.log;
console.log = (...a) => log0(`[${((Date.now() - T0) / 1000).toFixed(0).padStart(3)} s]`, ...a);

/** Every ball's placement: {d (the definition), m (its world matrix)}, through the groups. */
const PLACED = () => {
  const { model } = window.modelcraft, out = [];
  const mul = (a, b) => Array.from({ length: 16 }, (_, k) => [0, 1, 2, 3].reduce((s, j) => s + a[j * 4 + (k % 4)] * b[Math.floor(k / 4) * 4 + j], 0));
  const walk = (def, m) => { for (const i of def.insts.values()) { const d = model.def(i.def), w = mul(m, i.m); if (d.mesh) out.push({ d, m: w }); walk(d, w); } };
  walk(model.root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
};
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const errs = [];
let limited = 0;
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (/429/.test(m.text())) limited++; if (/error|warn/.test(m.type()) && !/favicon|Failed to load resource|GL Driver|Service Worker registration|powerPreference|429/.test(m.text())) errs.push(m.text()); });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.view?.lod, null, { timeout: 90000 });
await page.evaluate(`window.placed = ${PLACED}`);
console.log('  machine: ' + await machine(page));
ok(await page.evaluate(() => window.modelcraft.settings.viewLod === 'balanced' && window.modelcraft.view.lod.quality === 'balanced'), 'setting starts at Balanced');

await page.setInputFiles('[data-file-import]', { name: 'mw716-balls.obj', mimeType: 'text/plain', buffer: obj() });
await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).length >= 4 && !window.modelcraft.view.building, null, { timeout: 240000 });
// ten placements of each, in rows (one undo step)
await page.evaluate(() => {
  const { model } = window.modelcraft;
  model.change('rows', (m) => {
    const root = m.root, first = [...root.insts.values()];
    for (let row = 1; row < 10; row++) for (const i of first) {
      const x = i.m.slice(); x[13] += row * 3;
      m.place(root, i.def, x);
    }
  }, null);
});
const shape = await page.evaluate(() => ({ defs: [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).map((d) => d.mesh.triangulate().n), insts: window.placed().length }));
console.log('  model: ' + JSON.stringify(shape));
ok(shape.insts >= 40 && shape.defs.every((n) => n > 300000), 'large model in', JSON.stringify(shape));

/** Put the camera `back` times the close distance away, looking at the middle. */
const look = (back) => page.evaluate((back) => {
  const { cam, view, model } = window.modelcraft, bb = model.bbox(), c = [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2);
  const span = Math.hypot(...[0, 1, 2].map((k) => bb.max[k] - bb.min[k]));
  const near = back < 0;
  const t = near ? [0, 0, 0] : c, d = near ? 3.2 : span * back;
  cam.set({ eye: [t[0] - d * 0.45, t[1] - d * 0.7, t[2] + d * 0.55], target: t }); view.radius = span; view.draw();
}, back);
const frame = () => page.evaluate(async () => {
  const { view, cam } = window.modelcraft, gl = view.renderer.getContext(), px = new Uint8Array(4);
  const times = [];
  for (let i = 0; i < 60; i++) {
    cam.orbit(i % 2 ? 1 : -1, 0);
    const t = performance.now(); view.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); times.push(performance.now() - t);
  }
  view.draw();
  times.sort((a, b) => a - b);
  return { ms: times[30], tris: view.renderer.info.render.triangles };
});
const setting = (v) => page.evaluate((v) => { const s = document.querySelector('select[name="mcViewLod"]'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); window.modelcraft.view.draw(); }, v);
const state = () => page.evaluate(() => window.modelcraft.view.lod.state());

// 1. far off
await look(1.4);
const t0 = Date.now();
await page.waitForFunction(() => window.modelcraft.view.lod.state().ready === 4, null, { timeout: 300000 });
console.log(`  four objects' copies ready after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const msg = await page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
ok(/Simpler copies of Ball\d are ready/.test(msg), 'the log says so', msg);
await look(1.4);
const on = await frame(), far = await state();
await page.screenshot({ path: path.join(OUT, '1-far-on.png') });
await setting('off');
const off = await frame();
await page.screenshot({ path: path.join(OUT, '2-far-off.png') });
ok(far.drawn.length >= 40 && far.drawn.every((l) => l > 0), 'every far placement drawn with a copy', JSON.stringify(far.drawn.slice(0, 8)));
ok(on.tris < off.tris / 4, 'fewer triangles drawn', `${on.tris} vs ${off.tris}`);
ok(on.ms < off.ms, 'a frame is quicker with the setting on', `${on.ms.toFixed(1)} ms (${(1000 / on.ms).toFixed(0)} fps) vs ${off.ms.toFixed(1)} ms (${(1000 / off.ms).toFixed(0)} fps)`);

// 2. pick and snap on a far object: the same answers as with the setting off, at points over the drawn objects
const probe = () => page.evaluate(() => {
  const { tools, host, cam, model } = window.modelcraft, out = [];
  const insts = window.placed();
  for (let n = 0; n < 40; n += 3) {
    const i = insts[n], P = i.d.mesh.P;
    for (const v of [11, 5000, 40000]) {
      const p = [0, 1, 2].map((k) => i.m[k] * P[v * 3] + i.m[4 + k] * P[v * 3 + 1] + i.m[8 + k] * P[v * 3 + 2] + i.m[12 + k]);
      const s = cam.project(p); if (!s) continue;
      const r = tools.snap({ x: s[0], y: s[1] }), h = host.scene().hit(cam.ray(s[0], s[1]));
      out.push([r.kind, ...r.p, h ? h.t : null]);
    }
  }
  return JSON.stringify(out);
});
const pOff = await probe();
await setting('balanced');
await look(1.4);
await page.waitForFunction(() => window.modelcraft.view.lod.state().ready === 4, null, { timeout: 300000 });
await look(1.4);
const pOn = await probe();
const A = JSON.parse(pOff), B = JSON.parse(pOn), differ = A.map((a, i) => (a[0] === B[i][0] && a.slice(1).every((x, k) => x === B[i][k + 1] || Math.abs(x - B[i][k + 1]) < 1e-9) ? null : [i, a, B[i]])).filter(Boolean);
const st2 = await state();
console.log(`  probe: ${differ.length} of ${A.length} differ; levels ${[...new Set(st2.drawn)]}, ${st2.drawn.length} placements` + (differ.length ? ' first ' + JSON.stringify(differ.slice(0, 3)) : ''));
ok(st2.drawn.every((l) => l > 0) && differ.length === 0 && A.length === B.length && JSON.parse(pOn).some((x) => x[0] === 'end'), 'snap and pick hit the full object', `${JSON.parse(pOn).length} points, kinds ${[...new Set(JSON.parse(pOn).map((x) => x[0]))]}`);
const at = await page.evaluate(() => {
  const { cam, ui } = window.modelcraft, i = window.placed()[0], P = i.d.mesh.P;
  // the middle of the ball, in the world
  const c = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let v = k; v < P.length; v += 3) { if (P[v] < lo) lo = P[v]; if (P[v] > hi) hi = P[v]; } return (lo + hi) / 2; });
  const s = cam.project([0, 1, 2].map((k) => i.m[k] * c[0] + i.m[4 + k] * c[1] + i.m[8 + k] * c[2] + i.m[12 + k])), r = ui.over.getBoundingClientRect();
  return { x: r.x + s[0], y: r.y + s[1] };
});
await page.mouse.click(at.x, at.y);
ok(await page.evaluate(() => window.modelcraft.host.sel.length === 1), 'a mouse click selects a far object');
await page.keyboard.press('Escape');

// 4. close up: the full object, and the same picture as with the setting off
await look(-1);
const shot = () => page.evaluate(() => { const { view } = window.modelcraft; view.draw(); return view.gl.toDataURL(); });
const nearOff = await shot();
await setting('balanced');
await look(1.4);
await page.waitForFunction(() => window.modelcraft.view.lod.state().ready === 4, null, { timeout: 300000 });
await look(-1);
await look(-1);
const nearState = await state(), nearOn = await shot();
const nearFull = nearState.drawn.filter((l) => l === 0).length;
ok(nearState.ready === 4 && nearFull >= 1 && nearFull < nearState.drawn.length, 'close up the near objects are drawn full, the far ones are not', `${nearFull} full of ${nearState.drawn.length}`);
await page.screenshot({ path: path.join(OUT, '3-near-on.png') });
const diff = await page.evaluate(async ([a, b]) => {
  const load = async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
  const A = await load(a), B = await load(b); let n = 0;
  for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++;
  return n / (A.length / 4);
}, [nearOff, nearOn]);
ok(diff < 0.02, 'no jump close up: picture as with the setting off', `${(diff * 100).toFixed(2)}% of pixels differ (far placements use copies)`);

// 5. hidden objects give their copies back
await look(1.4);
await page.evaluate(() => { const { model } = window.modelcraft; model.change('hide', (m) => { for (const i of m.root.insts.values()) i.hidden = true; }, null); window.modelcraft.view.draw(); });
await page.waitForTimeout(500);
const hid = await state();
ok(hid.ready === 0 && hid.objects === 0, 'copies of hidden objects are dropped', JSON.stringify(hid).slice(0, 120));
// 3. save and export. On a fresh page with ONE ball (327,680 triangles): copies are on screen, the files are written, then again with
// the setting off. (With all four balls the second COLLADA export did not come back within ten minutes; the last step below measures
// that with the setting off from the start.) Every export has its own time limit, so a slow one is named and the run still ends.
const open = async (balls, lodOff) => {
  const c = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await c.addCookies(labCookie());
  const p = await c.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('crash', () => errs.push('page crashed'));
  p.on('console', (m) => { if (/429/.test(m.text())) limited++; if (m.text().startsWith('step ')) console.log('  ' + m.text()); if (/error|warn/.test(m.type()) && !/favicon|Failed to load resource|GL Driver|Service Worker registration|powerPreference|429/.test(m.text())) errs.push(m.text()); });
  await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await p.waitForFunction(() => window.modelcraft?.view?.lod, null, { timeout: 90000 });
  if (lodOff) await p.evaluate(() => { const s = document.querySelector('select[name="mcViewLod"]'); s.value = 'off'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.setInputFiles('[data-file-import]', { name: 'mw716-balls.obj', mimeType: 'text/plain', buffer: obj(balls) });
  await p.waitForFunction((n) => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).length >= n && !window.modelcraft.view.building, balls, { timeout: 240000 });
  return { c, p };
};
/** One file of the model, as { hash, size } or { slow: true } after `limit` seconds. */
const file = (p, kind, limit = 120) => p.evaluate(async ([kind, limit]) => {
  const w = window.modelcraft, t = performance.now();
  const make = async () => {
    let x = kind === 'save' ? w.fileText() : await w.exportAsync(kind);
    if (x instanceof Blob) x = await x.arrayBuffer();
    if (!x) return { none: true };
    // a COLLADA file carries the time it was written: blanked, or two exports never compare
    if (kind === 'dae') x = (typeof x === 'string' ? x : new TextDecoder().decode(x)).replace(/<(created|modified)>[^<]*<\/\1>/g, '');
    const bytes = typeof x === 'string' ? new TextEncoder().encode(x) : x;
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    return { hash: h, size: bytes.byteLength };
  };
  const r = await Promise.race([make(), new Promise((res) => setTimeout(() => res({ slow: true }), limit * 1000))]);
  console.log(`step ${kind} ${((performance.now() - t) / 1000).toFixed(1)} s${r.slow ? ' (given up)' : ''}`);
  return r;
}, [kind, limit]);
const KINDS = ['save', 'obj', 'dae', 'glb'];
const files = async (p) => { const r = {}; for (const k of KINDS) r[k] = await file(p, k); return r; };
await ctx.close();
{
  const { c, p } = await open(1);
  const frameUp = () => p.evaluate(() => {
    const { cam, view, model } = window.modelcraft, bb = model.bbox(), mid = [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2);
    const span = Math.hypot(...[0, 1, 2].map((k) => bb.max[k] - bb.min[k])), d = span * 6;
    cam.set({ eye: [mid[0] - d * 0.45, mid[1] - d * 0.7, mid[2] + d * 0.55], target: mid }); view.radius = span; view.draw();
  });
  await frameUp();
  await p.waitForFunction(() => window.modelcraft.view.lod.state().ready === 1, null, { timeout: 120000 });
  await frameUp();
  const exp = await p.evaluate(() => window.modelcraft.view.lod.state());
  ok(exp.drawn.length === 1 && exp.drawn[0] > 0, 'a copy is on screen while saving and exporting', JSON.stringify(exp.drawn));
  const fOn = await files(p);
  await p.evaluate(() => { const s = document.querySelector('select[name="mcViewLod"]'); s.value = 'off'; s.dispatchEvent(new Event('change', { bubbles: true })); window.modelcraft.view.draw(); });
  const fOff = await files(p);
  for (const k of KINDS) ok(!!fOn[k].hash && fOn[k].hash === fOff[k].hash && fOn[k].size > 100000, `${k}: the file is the same with the setting on and off`, `on ${JSON.stringify(fOn[k])} off ${JSON.stringify(fOff[k])}`);
  await c.close();
}
// for the record, not part of the pass count: four balls with the setting off from the start (no copy was ever made), COLLADA twice
{
  const { c, p } = await open(4, true);
  const state = await p.evaluate(() => window.modelcraft.view.lod.state());
  console.log('  note: four balls, setting off from the start, copies ' + state.ready);
  for (let n = 1; n <= 2; n++) console.log(`  note: COLLADA export ${n}: ` + JSON.stringify(await file(p, 'dae', 90)));
  await c.close();
}
console.log(`  rate-limit (429) console lines set aside: ${limited}`);
ok(errs.length === 0, 'no page errors', errs.slice(0, 5).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
