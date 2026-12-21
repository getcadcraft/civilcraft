#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1018.mjs — MW.1018 on /lab/modelcraft: Picture frame, Hangers (None, Keyhole in the middle, Two keyholes).
 *   tools/gpu-remote/run.sh --session mw1018mc --lab --timeout 600 -- tools/modelcraft-test/browser-mw1018.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1018mc/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const DLG = 'dialog[data-dialog="pframe"]';
const problems = [];
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-f-field="${k}"]`;
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') { await page.setChecked(sel, !!v); await page.waitForTimeout(250); }
    else if (kind === 'select') { await page.selectOption(sel, v); await page.waitForTimeout(300); }
    else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.querySelector('[data-f-line]')?.textContent || document.querySelector('[data-f-err]')?.textContent, null, { timeout: 30000 });
};
const open = async (set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.picture-frame'));
  await page.waitForSelector(DLG + '[open]');
  await setAll({ paper: 'custom', picW: 100, picH: 150, outline: 'rect', profile: 'ogee', mouldW: 20, mouldH: 12, edge: 'round', glassT: 2, matT: 0, backT: 3, lip: 5, clear: 0.5, maxOverhang: 45, tabs: 0, hangers: 'none', split: false, ...set });
};
// the dialog closes at once; the solids are made and placed after that (slots, keys and cuts load the solid library): wait for the undo step
const make = async () => {
  const before = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.click('[data-f-apply]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="pframe"]'), null, { timeout: 180000 });
  await page.waitForFunction((n) => window.modelcraft.model.undoStack.length > n, before, { timeout: 180000 });
  await page.waitForTimeout(400);
};
const cancel = async () => { await page.click(DLG + ' button[data-key="cancel"]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="pframe"]')); };
// every placed solid: triangles in mm, closedness, volume, size, and the probes the steps need
const measure = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model, ids = [...m.root.insts.keys()], out = [];
  for (const iid of ids) {
    const inst = m.root.insts.get(iid), d = m.def(inst.def);
    let tris;
    if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
    else tris = PS.placementTris(m, m.root, iid);
    tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
    const e = new Map(); let vol = 0;
    const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
    for (const [a, b, c] of tris) { if (key(a) === key(b) || key(b) === key(c) || key(a) === key(c)) continue; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    const P = tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
    const at0 = P.filter((p) => Math.abs(p[2] - lo[2]) < 1e-3 && Math.abs(p[0]) < 52 && Math.abs(p[1]) < 77).map((p) => p[0]);
    const lipZ = P.filter((p) => Math.abs(p[0]) < 46 && Math.abs(p[1]) < 71).map((p) => p[2]);
    // keyhole probe: vertices at the top middle of the back that are higher than the back plane and not on the outer wall
    const topMid = P.filter((p) => Math.abs(p[0]) < 0.01 && p[1] > 70 && p[2] > 2.5 && p[2] < 3.5).length;
    out.push({ name: d.name, kind: d.mesh ? 'mesh' : 'group', tris: tris.length, bad, vol, w: hi[0] - lo[0], dp: hi[1] - lo[1], h: hi[2] - lo[2], z0: lo[2], backMaxX: at0.length ? Math.max(...at0) : null, lipMinZ: lipZ.length ? Math.min(...lipZ) : null, topMid, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 });
  }
  return { n: ids.length, solids: out, undo: m.undoStack.length };
});
const clear = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
// the x places of the keyholes' floor (z = 3) in the top bar of the placed frame, and its triangles
const holes = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const m = window.modelcraft.model, iid = [...m.root.insts.keys()][0], d = m.def(m.root.insts.get(iid).def);
  let tris;
  if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
  else tris = PS.placementTris(m, m.root, iid);
  const P = tris.flat().map((p) => p.map((v) => v * 1000));
  const xs = P.filter((p) => Math.abs(p[2] - 3) < 0.01 && p[1] > 70 && Math.abs(p[0]) < 45).map((p) => p[0]);
  const side = (s) => { const q = xs.filter((x) => Math.sign(x) === s); return q.length ? [+Math.min(...q.map(Math.abs)).toFixed(3), +Math.max(...q.map(Math.abs)).toFixed(3)] : null; };
  let vol = 0; for (const t of tris) { const [a, b, c] = t.map((p) => p.map((v) => v * 1000)); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  return { n: xs.length, left: side(-1), right: side(1), mid: xs.filter((x) => Math.abs(x) < 5).length, vol, tris: tris.length };
});
const start = async () => {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; });
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|Failed to load resource/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await start();
  await page.evaluate(() => localStorage.removeItem('mc.pframe.v1'));
  const base = { profile: 'flat', edge: 'square' };
  const hv = () => page.$eval('[data-f-field="hangers"]', (e) => [e.value, [...e.options].map((o) => o.textContent).join(' / '), e.closest('[data-f-row]').querySelector('.k').textContent]);
  await open(base);
  const [, opts, label] = await hv();
  ok(label === 'Hangers' && opts === 'None / Keyhole in the middle / Two keyholes', `list ${label}: ${opts}`);
  await page.screenshot({ path: path.join(OUT, '1-dialog.png') });
  await make(); const none = await holes(); await clear();
  ok(none.n === 0, 'None: no cut');
  await open({ ...base, hangers: 'two' }); await page.screenshot({ path: path.join(OUT, '2-two.png') }); await make();
  const two = await holes(); await page.screenshot({ path: path.join(OUT, '3-placed.png') }); await clear();
  ok(two.left && two.right && JSON.stringify(two.left) === JSON.stringify(two.right) && Math.abs((two.left[0] + two.left[1]) / 2 - 32.5) < 0.05 && !two.mid, `Two keyholes: left ${two.left}, right ${two.right}, mirror images, none in the middle`);
  await open({ ...base, hangers: 'middle' }); await make(); const mid = await holes(); await clear();
  ok(mid.mid > 0 && Math.abs((none.vol - two.vol) - 2 * (none.vol - mid.vol)) < 1, `middle: one keyhole (${(none.vol - mid.vol).toFixed(1)} mm3; two take ${(none.vol - two.vol).toFixed(1)})`);
  // settings kept with the older tick
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mc.pframe.v1')); delete s.hangers; s.hang = true; localStorage.setItem('mc.pframe.v1', JSON.stringify(s)); });
  await start();
  await page.evaluate(() => window.ccInput.run('draw.picture-frame'));
  await page.waitForSelector(DLG + '[open]'); await page.waitForTimeout(500);
  ok((await hv())[0] === 'middle', 'settings saved with the old tick open with Keyhole in the middle');
  await make(); const old = await holes(); await clear();
  ok(old.tris === mid.tris && Math.abs(old.vol - mid.vol) < 1e-6, 'and make the same body as the middle choice');
  // no room
  await open({ ...base, hangers: 'middle', mouldW: 14 });
  const err = () => page.textContent('[data-f-err]');
  ok(/no room at the back/i.test(await err()) && await page.isDisabled('[data-f-apply]'), 'narrow moulding: ' + await err());
  await page.screenshot({ path: path.join(OUT, '4-narrow.png') });
  await setAll({ mouldW: 20, outline: 'arch', hangers: 'two' });
  ok(/straight top/i.test(await err()), 'arch with two: ' + await err());
  await setAll({ hangers: 'middle' });
  ok(!(await err()), 'arch with one: no notice');
  await setAll({ outline: 'rect', picW: 28, hangers: 'two' });
  ok(/too short for two/i.test(await err()), 'short top bar: ' + await err());
  await cancel();
  ok(!problems.length, 'no console errors', problems.join(' | '));
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
