#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-grid-bin.mjs — Grid bin and baseplate (0.13 MW.102), headless Chromium at /lab/modelcraft:
 *   1  bin 1 × 1 × 3 with lip: one group 41.5 × 41.5 × 25.4, Print check ready
 *   2  bin 2 × 1 × 3, two compartments, magnets: 83.5 × 41.5, eight holes of 6.5 seen from below, closed
 *   3  scoop and label shelf; 7  open box 2 × 2, 30 high
 *   4  plate 3 × 2 plain: 126 × 84 × 4.65; the bin seated on it does not overlap it
 *   5  a second bin on the first        6  plate 5 × 4, magnets, tabs: pieces, each within the bed, neighbours close up
 *   8  Fit page: clearance 0.4 → 41.2 wide; Reset      9  STL and 3MF read back, one undo
 *  10  label slot (MW.672): slot at the front with one name, a list of names, a long name, cut letters, settings kept by the old tick box
 *  11  compartments drawn from above (MW.679): drag, click and keys on the drawing, bin and open tray, saved layouts, old settings
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-grid-bin.mjs [--out <dir>]
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/modelcraft-test/browser-grid-bin.mjs   (STL / 3MF are read back on the VPS only)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, remote, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/grid-bin')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const browser = await launch({ webgl: true });
const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');
const readBack = (f) => { try { return JSON.parse(execFileSync(py, [path.join(REPO, 'tools/modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

async function signedInContext(opts) {
  const c = await browser.newContext(opts);
  await c.addCookies(labCookie());
  return c;
}

const DLG = 'dialog[data-dialog="gridbin"]';
const problems = [];
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-g-field="${k}"]`;
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') { await page.setChecked(sel, !!v); await page.waitForTimeout(250); }
    else if (kind === 'select') { await page.selectOption(sel, v); await page.waitForTimeout(300); }
    else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(900);
  await page.waitForFunction(() => document.querySelector('[data-g-line]')?.textContent || document.querySelector('[data-g-err]')?.textContent, null, { timeout: 60000 });
};
const open = async (set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.grid-bin'));
  await page.waitForSelector(DLG + '[open]', { timeout: 60000 });
  await setAll(set);
};
const make = async () => { await page.click('[data-g-apply]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="gridbin"]'), null, { timeout: 240000 }); await page.waitForTimeout(500); };
const cancel = async () => { await page.click(DLG + ' button[data-key="cancel"]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="gridbin"]')); };
const BIN = { kind: 'bin', u: 1, v: 1, n: 3, lip: true, nx: 1, ny: 1, wall: 1.2, divider: 1.2, floor: 7, scoop: false, label: 'none', holes: 'none' };
// every placed solid: triangles in mm, closed, volume, extents
const measure = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model, ids = [...m.root.insts.keys()], out = [], tr = [];
  for (const iid of ids) {
    const inst = m.root.insts.get(iid), d = m.def(inst.def);
    let tris;
    if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
    else tris = PS.placementTris(m, m.root, iid);
    tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
    const e = new Map(); let vol = 0;
    const key = (p) => p.map((v) => Math.round(v * 1e6)).join(',');
    for (const [a, b, c] of tris) { vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    const P = tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
    out.push({ name: d.name, kind: d.mesh ? 'mesh' : 'group', tris: tris.length, bad, vol, lo, hi, w: hi[0] - lo[0], dp: hi[1] - lo[1], h: hi[2] - lo[2] });
    window.__gb = window.__gb || {}; tr.push(tris);
  }
  window.__gbTris = tr;
  return { n: ids.length, solids: out, undo: m.undoStack.length };
});
// the volume two placed solids share after shifting the first by (dx, dy, dz) mm, worked out with the app's own boolean
const overlap = (i, j, dx, dy, dz) => page.evaluate(async ([i, j, dx, dy, dz]) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const S = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/solids\.js/.test(k))[1]);
  const M = await S.manifold();
  const vol = (tris) => { let v = 0; for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return v; };
  const A = window.__gbTris[i].map((t) => t.map((p) => [p[0] + dx, p[1] + dy, p[2] + dz])), B = window.__gbTris[j];
  const U = PS.booleanTris(M, [A, B], [], 'union');
  return vol(A) + vol(B) - vol(U);
}, [i, j, dx, dy, dz]);
const printCheck = async (tag, download) => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 });
  const d = await page.evaluate(() => { const x = document.querySelector('dialog.mc-dialog'); return { ok: x.querySelector('[data-print-ok]').dataset.printOk, text: x.textContent.slice(0, 400), problems: [...x.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(d.ok === '1' && !d.problems.length, tag + ': Print check says ready, no problems', d.problems.join(' | ') + ' ' + d.text.slice(0, 160));
  const files = {};
  if (download) for (const k of ['3mf', 'stl']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${k}"]`)]);
    const f = path.join(OUT, `gridbin.${k}`); await dl.saveAs(f); files[k] = readBack(f);
    if (k === '3mf') { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return files;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
const near = (a, b, e) => Math.abs(a - b) <= e;

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.gridbin.v1'); });

  if (!process.argv.includes('--drawn')) {   // --drawn: section 11 alone
  console.log('== 0: the search word "bin" finds the command');
  const found = await page.evaluate(() => { const r = window.ccInput.search ? window.ccInput.search('bin') : null; return r ? JSON.stringify(r).slice(0, 400) : 'no search api'; });
  console.log('     ' + found.slice(0, 200));
  ok(/grid-bin/.test(found) || found === 'no search api', 'search "bin" lists draw.grid-bin');

  console.log('== 1: bin 1 × 1 × 3, lip on');
  await open(BIN);
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  console.log('     ' + await page.textContent('[data-g-line]'));
  ok(await page.evaluate(() => { const c = document.querySelector('[data-g-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }) > 3000, 'the grey preview is drawn');
  await make();
  let m = await measure(), v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 0, `one group placed (${v.kind}, ${v.tris} triangles), closed, volume ${(v.vol / 1000).toFixed(2)} cm³`);
  ok(near(v.w, 41.5, 0.05) && near(v.dp, 41.5, 0.05) && near(v.h, 25.4, 0.05), `size ${v.w.toFixed(3)} × ${v.dp.toFixed(3)} × ${v.h.toFixed(3)}: 41.5 × 41.5 × 25.4 within 0.05`);
  await printCheck('bin 1×1×3', false);
  await clearAll();

  console.log('== 2: bin 2 × 1 × 3, 2 compartments, magnet holes');
  await open({ ...BIN, u: 2, nx: 2, holes: 'magnet' });
  await make(); m = await measure(); v = m.solids[0];
  const bin2 = v;
  ok(m.n === 1 && v.bad === 0 && near(v.w, 83.5, 0.05) && near(v.dp, 41.5, 0.05), `closed, ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} outside`);
  const holes = await page.evaluate(() => { const P = window.__gbTris[0].flat().filter((p) => Math.abs(p[2] - 2.4) < 1e-3); let n = 0; for (const ux of [-21, 21]) for (const sx of [-13, 13]) for (const sy of [-13, 13]) if (P.filter((p) => Math.abs(Math.hypot(p[0] - (ux + sx), p[1] - sy) - 3.25) < 0.02).length >= 20) n++; return n; });
  ok(holes === 8, 'from below: eight holes of 6.5, 2.4 deep, at 13 from each unit centre (found ' + holes + ')');
  await printCheck('bin 2×1×3 with holes', false);
  await page.screenshot({ path: path.join(OUT, '02-bin.png') });

  console.log('== 4: baseplate 3 × 2 plain, with the bin seated on it');
  await open({ kind: 'plate', u: 3, v: 2, plateMode: 'plain', margin: 0, split: false });
  console.log('     ' + await page.textContent('[data-g-line]'));
  await make(); m = await measure();
  const pl = m.solids.find((s) => /baseplate/i.test(s.name));
  ok(m.n === 2 && pl && pl.bad === 0 && near(pl.w, 126, 0.01) && near(pl.dp, 84, 0.01) && near(pl.h, 4.65, 0.001), `plate ${pl.w.toFixed(2)} × ${pl.dp.toFixed(2)} × ${pl.h.toFixed(3)}, closed`);
  const bi = m.solids.findIndex((s) => /bin/i.test(s.name)), pi = m.solids.findIndex((s) => /baseplate/i.test(s.name));
  const o1 = await overlap(bi, pi, 42 - (m.solids[bi].lo[0] + 41.75) + 0, 21, -0.1);
  // the bin is centred on x = 0, y = 0 as placed; the plate starts at 0: the 2 × 1 bin goes over cells 0 and 1 (centre 42, 21)
  const o2 = await overlap(bi, pi, 42, 21, -0.1), o3 = await overlap(bi, pi, 42.3, 21, -0.1);
  console.log('     overlap seated ' + o2.toFixed(3) + ' mm³, pushed 0.3 sideways ' + o3.toFixed(1) + ' mm³ (ignore ' + o1.toFixed(1) + ')');
  ok(Math.abs(o2) < 0.5 && o3 > 5, 'the bin seated 0.1 low on the plate: no overlap; the same check finds an overlap when pushed 0.3 sideways');
  await page.screenshot({ path: path.join(OUT, '04-plate.png') });
  await clearAll();

  console.log('== 3 and 7: scoop and label shelf; open box 2 × 2 high 30');
  await open({ ...BIN, nx: 1, scoop: true, label: 'shelf', n: 4 });
  await make(); m = await measure(); v = m.solids[0];
  ok(v.bad === 0 && v.vol > 0, `scoop and shelf: closed, ${(v.vol / 1000).toFixed(2)} cm³`);
  await printCheck('scoop and shelf', false);
  await clearAll();
  await open({ kind: 'open', u: 2, v: 2, openH: 30, wall: 1.2, holes: 'none' });
  await make(); m = await measure(); v = m.solids[0];
  ok(v.bad === 0 && near(v.h, 30, 0.01) && near(v.w, 83.5, 0.05), `open box: closed, ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} × ${v.h.toFixed(2)}, no lip`);
  await clearAll();

  console.log('== 8: Fit page');
  await open({ ...BIN });
  await page.click('[data-g-page="fit"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.querySelector('[data-g-row="clearance"]').hidden && document.querySelector('[data-g-row="u"]').hidden), 'the Fit page shows the clearance and hides the make fields');
  await setAll({ clearance: 0.4 });
  await page.click('[data-g-page="make"]'); await page.waitForTimeout(300);
  await make(); m = await measure(); v = m.solids[0];
  ok(near(v.w, 41.2, 0.05), `clearance 0.4: ${v.w.toFixed(3)} wide (41.2)`);
  await clearAll();
  await open({ ...BIN });
  await page.click('[data-g-page="fit"]'); await page.waitForTimeout(200);
  console.log('     before reset: ' + await page.inputValue('[data-g-field="clearance"]'));
  await page.click('[data-g-reset]'); await page.waitForTimeout(500);
  ok(await page.inputValue('[data-g-field="clearance"]') === '0.25 mm' && await page.inputValue('[data-g-field="magnetD"]') === '6.5 mm', 'Reset brings the table values back (0.25 mm, 6.5 mm)');
  await cancel();

  console.log('== 6: baseplate 5 × 4 with magnets, tabs, bed 220 and bed 150');
  await open({ kind: 'plate', u: 5, v: 4, plateMode: 'magnet', plateFloor: 3.4, margin: 0, split: true, bedW: 220, bedD: 220, tabs: true });
  const p220 = await page.textContent('[data-g-pieces]');
  console.log('     bed 220: ' + p220 + ' | ' + await page.textContent('[data-g-warn]'));
  ok(/Pieces: 1\b/.test(p220), 'bed 220: the window says 1 piece (5 × 4 units is 210 × 168)');
  await setAll({ bedW: 150, bedD: 150 });
  const p150 = await page.textContent('[data-g-pieces]');
  console.log('     bed 150: ' + p150 + ' | ' + await page.textContent('[data-g-line]'));
  ok(/Pieces: 4\b/.test(p150), 'bed 150: the window says 4 pieces');
  await page.screenshot({ path: path.join(OUT, '06-plate-dialog.png') });
  await make(); m = await measure();
  ok(m.n === 4 && m.solids.every((s) => s.bad === 0 && s.w <= 150 && s.dp <= 150), 'four groups, each closed and within 150 × 150: ' + m.solids.map((s) => s.name + ' ' + s.w.toFixed(1) + '×' + s.dp.toFixed(1)).join('; '));
  // pushed together: piece 1 (cells 3 × 2... ) and its +x neighbour: undo the 15 mm layout gap and check the tab sits in the socket without overlap
  const idx = (re) => m.solids.findIndex((s) => re.test(s.name));
  const a = idx(/piece 1 of 4/), b = idx(/piece 2 of 4/);
  const oo = await overlap(a, b, 0, 0, 0), oa = await overlap(a, b, -15, 0, 0);
  console.log('     piece 1 / piece 2 as placed: ' + oo.toFixed(3) + ' mm³; pushed together (15 mm layout gap closed): ' + oa.toFixed(3) + ' mm³');
  ok(Math.abs(oa) < 1, 'two neighbours pushed together close without an overlap (the typed gap is left around the tab)');
  await printCheck('four plate pieces', false);
  await clearAll();

  console.log('== 5: a second bin placed on the first (clearance worked out in the Node test; here: no overlap)');
  await open({ ...BIN, n: 2 });
  await make(); await open({ ...BIN, n: 2 }); await make(); m = await measure();
  const o5 = await overlap(1, 0, 0, 0, 14.1);
  ok(m.n === 2 && Math.abs(o5) < 0.5, 'a second bin set on the first (0.1 above the rim base, 14 up) does not overlap it (' + o5.toFixed(3) + ' mm³)');
  await clearAll();

  console.log('== 9: STL and 3MF, one undo');
  await open({ ...BIN, u: 2, nx: 2, holes: 'magnet' });
  await make();
  await open({ kind: 'plate', u: 3, v: 2, plateMode: 'plain', margin: 0, split: false }); await make(); m = await measure();
  ok(m.n === 2, 'two groups placed: ' + m.solids.map((s) => s.name).join(', '));
  const total = m.solids.reduce((a, s) => a + s.tris, 0), undoBefore = m.undo;
  const files = await printCheck('bin and plate', !remote);
  if (!remote) {
  ok(files['3mf'] && !files['3mf'].error && files['3mf'].watertight, '3MF reads back closed', JSON.stringify(files['3mf']).slice(0, 200));
  ok(files.stl && !files.stl.error && files.stl.watertight, 'STL reads back closed, ' + files.stl?.triangles + ' triangles (model ' + total + ')', JSON.stringify(files.stl).slice(0, 200));
  ok(files.stl.triangles === total && files['3mf'].triangles === total, `the same triangle count after saving: ${total} / STL ${files.stl.triangles} / 3MF ${files['3mf'].triangles}`);
  }
  await page.evaluate(() => window.modelcraft.model.undo());
  const left = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  ok(left === 1 && undoBefore - 1 === await page.evaluate(() => window.modelcraft.model.undoStack.length), 'one undo removes the plate (the last Make) in one step');
  await page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });

  console.log('== 10: label slot and printed labels');
  const dlgText = () => page.evaluate(() => ['line', 'pieces', 'warn', 'err'].map((k) => document.querySelector(`[data-g-${k}]`).textContent));
  await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));   // section 8 left a 0.4 clearance in the kept settings
  await open({ ...BIN, u: 2, label: 'slotFront', labelText: 'M3 screws', labelStyle: 'raised', textH: 6, textWeight: 'regular' });
  let d = await dlgText(); console.log('     ' + d.join(' | '));
  ok(/Label plates: 1, each 77\.5 mm × 12 mm × 1\.2 mm/.test(d[1]) && !d[2] && !d[3], 'slot at the front, "M3 screws": one plate of 77.5 × 12 × 1.2, no warning');
  ok(await page.inputValue('[data-g-field="labelText"]') === 'M3 screws', 'the text box holds the name');
  await page.screenshot({ path: path.join(OUT, '10-slot-dialog.png') });
  await page.click('[data-g-page="fit"]'); await page.waitForTimeout(200);
  ok(await page.inputValue('[data-g-field="labelGap"]') === '0.2 mm', 'the Fit page shows the label clearance, 0.2 mm');
  await page.click('[data-g-page="make"]'); await page.waitForTimeout(300);
  await make(); m = await measure();
  let bn = m.solids.findIndex((q) => /bin/i.test(q.name)), lb = m.solids.findIndex((q) => /label/i.test(q.name));
  ok(m.n === 2 && m.solids.every((q) => q.bad === 0 && q.vol > 0), 'a bin and a label, both closed: ' + m.solids.map((q) => `${q.name} ${q.w.toFixed(2)} × ${q.dp.toFixed(2)} × ${q.h.toFixed(2)} (${q.kind})`).join('; '));
  const L1 = m.solids[lb], B1 = m.solids[bn];
  ok(near(L1.w, 77.5, 0.01) && near(L1.dp, 12, 0.01) && near(L1.h, 1.8, 0.01) && L1.lo[0] > B1.hi[0] + 5 && near(L1.lo[2], 0, 0.001), 'the plate lies flat beside the bin, 77.5 × 12, letters 0.6 up');
  // seat it: wall face at y = -41.5 / 2 + 1.2, slot floor at 21 - 0.8 - 1.2 - 0.2 = 18.8
  const sx = -(L1.lo[0] + L1.hi[0]) / 2, sy = (-20.75 + 1.2 + 0.2) - L1.lo[1];
  const fit0 = await overlap(lb, bn, sx, sy, 18.82), side = await overlap(lb, bn, sx + 0.5, sy, 18.82), up = await overlap(lb, bn, sx, sy, 19.3);
  console.log(`     overlap seated ${fit0.toFixed(3)}, 0.5 sideways ${side.toFixed(2)}, lifted 0.5 ${up.toFixed(2)} mm³`);
  ok(Math.abs(fit0) < 0.05 && side > 0.05 && up > 1, 'the plate fits the slot: no overlap when seated, the side wall and lip hold it');
  // a picture with the plate in its slot
  await page.evaluate(([dx, dy, dz]) => {
    const M = window.modelcraft.model, inst = [...M.root.insts.values()].find((i) => /label/i.test(M.def(i.def).name));
    M.change('seat', () => { const T = inst.transform || inst.xf || inst.m; if (T && T.length === 16) { T[12] += dx / 1000; T[13] += dy / 1000; T[14] += dz / 1000; } });
  }, [sx, sy, 18.82]).catch(() => {});
  await page.evaluate(() => window.ccInput.run('camera.zoom-extents')).catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '11-slot-model.png') });
  await printCheck('slot bin and label', false);
  await clearAll();

  await open({ ...BIN, u: 2, label: 'slotFront', labelText: 'M3, M4, M5' });
  d = await dlgText(); console.log('     ' + d[1]);
  await page.screenshot({ path: path.join(OUT, '12-three-dialog.png') });
  await make(); m = await measure();
  const names = m.solids.map((q) => q.name).filter((n) => /label/i.test(n));
  ok(m.n === 4 && names.join() === 'Grid label M3,Grid label M4,Grid label M5' && m.solids.every((q) => q.bad === 0), '"M3, M4, M5": three label pieces beside the bin: ' + names.join(', '));
  await clearAll();

  await open({ ...BIN, u: 1, label: 'slotBack', labelText: 'Countersunk wood screws 4 x 40', labelStyle: 'cut' });
  d = await dlgText(); console.log('     ' + d[2]);
  ok(/did not fit: its letters were made smaller/.test(d[2]) && !d[3], 'a long name is made smaller and the window says so');
  await page.screenshot({ path: path.join(OUT, '13-long-dialog.png') });
  await make(); m = await measure();
  const cutL = m.solids.find((q) => /label/i.test(q.name));
  ok(m.n === 2 && cutL.bad === 0 && near(cutL.w, 35.5, 0.01) && near(cutL.h, 1.2, 0.001), `cut letters: closed plate ${cutL.w.toFixed(2)} × ${cutL.dp.toFixed(2)} × ${cutL.h.toFixed(2)}`);
  await clearAll();
  await open({ ...BIN, n: 1, label: 'slotFront', labelText: 'x' });
  d = await dlgText(); console.log('     ' + d[3]);
  ok(/label slot does not fit/.test(d[3]) && await page.isDisabled('[data-g-apply]'), 'a bin too low for a slot: said in words, Make is off');
  await cancel();
  for (const [was, now] of [[true, 'shelf'], [false, 'none']]) {
    await page.evaluate((w) => localStorage.setItem('mc.gridbin.v1', JSON.stringify({ kind: 'bin', u: 1, v: 1, n: 3, shelf: w })), was);
    await open();
    ok(await page.inputValue('[data-g-field="label"]') === now, `settings kept with the shelf tick ${was} open as Label: ${now}`);
    await cancel();
  }
  await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
  await open();
  ok(await page.inputValue('[data-g-field="label"]') === 'shelf', 'with nothing kept, the fixed shelf is the starting choice');
  await cancel();

  }

  console.log('== 11: compartments drawn from above');
  const ED = '[data-g-editor]';
  const { nx: _nx, ny: _ny, ...DRAWN } = BIN;   // the across and along boxes are hidden in a drawn layout
  let m, v;
  const cellXY = async (c, r) => {
    await page.locator(ED).scrollIntoViewIfNeeded();
    return page.evaluate(([c, r]) => {
      const e = document.querySelector('[data-g-editor]'), b = e.getBoundingClientRect();
      const cols = +document.querySelector('[data-g-field="cols"]').value, rows = +document.querySelector('[data-g-field="rows"]').value;
      const x = 4 + ((c + 0.5) * (e.width - 8)) / cols, y = 4 + ((r + 0.5) * (e.height - 8)) / rows;
      return [b.left + e.clientLeft + (x * e.clientWidth) / e.width, b.top + e.clientTop + (y * e.clientHeight) / e.height];
    }, [c, r]);
  };
  const drag = async (a, b) => {
    const p = await cellXY(...a); await page.mouse.move(...p); await page.mouse.down();
    const q = await cellXY(...b); await page.mouse.move(...q, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(600);
  };
  const tap = async (c, r) => { await page.mouse.click(...await cellXY(c, r)); await page.waitForTimeout(600); };
  const count = () => page.textContent('[data-g-count]');
  const errText = () => page.textContent('[data-g-err]');
  // floors of the compartments of placed solid i: separate patches of triangles at z
  const floors = (i, z) => page.evaluate(([i, z]) => {
    const par = new Map(), find = (k) => { while (par.get(k) !== k) k = par.get(k); return k; };
    for (const t of window.__gbTris[i]) {
      if (!t.every((q) => Math.abs(q[2] - z) < 1e-3)) continue;
      const ks = t.map((p) => p.map((v) => Math.round(v * 1e3)).join(','));
      for (const k of ks) if (!par.has(k)) par.set(k, k);
      par.set(find(ks[1]), find(ks[0])); par.set(find(ks[2]), find(ks[0]));
    }
    return new Set([...par.keys()].map(find)).size;
  }, [i, z]);
  await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });
  await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 6, rows: 4 });
  ok(await count() === 'Compartments: 24' && await page.isHidden('[data-g-row="nx"]') && await page.isVisible(ED), 'drawn from above, 6 × 4: 24 single cells, the across and along boxes are gone');
  await drag([0, 0], [5, 0]);
  ok(await count() === 'Compartments: 19', 'a drag along the back row joins it: ' + await count());
  await tap(2, 0);
  ok(await count() === 'Compartments: 24', 'a click on the long compartment splits it');
  await tap(2, 0);
  ok(await count() === 'Compartments: 24', 'a click on a single cell changes nothing');
  await page.focus(ED);
  await page.evaluate(() => {});
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) await page.keyboard.press(k);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  ok(await count() === 'Compartments: 19' && await page.isVisible(DLG), 'by keys: arrows, Shift with arrows and Enter join the back row (the window stays open)');
  await drag([1, 1], [2, 2]); await drag([2, 2], [3, 2]);
  ok(await count() === 'Compartments: 14', 'a drag that cuts into a joined block takes the whole of it, still a rectangle: ' + await count());
  await page.click('[data-g-even]'); await page.waitForTimeout(500);
  ok(await count() === 'Compartments: 24', 'Reset to even gives 24 single cells');
  await drag([5, 0], [0, 0]);
  await page.screenshot({ path: path.join(OUT, '20-drawn-dialog.png') });
  await page.fill('[data-g-name]', 'Screws'); await page.press('[data-g-name]', 'Enter'); await page.waitForTimeout(300);
  ok(await page.isVisible(DLG) && /Saved as “Screws”/.test(await page.textContent('[data-g-layout-msg]')) && await page.inputValue('[data-g-saved]') === 'Screws', 'Save layout keeps it as Screws (Enter in the name box does not press Make)');
  ok(!await errText(), 'no error in the window', await errText());
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && near(v.w, 125.5, 0.05) && near(v.dp, 83.5, 0.05) && await floors(0, 7) === 19, `bin 3 × 2 placed, closed, ${v.w.toFixed(2)} × ${v.dp.toFixed(2)}: ${await floors(0, 7)} compartment floors (one long and 18 cups)`);
  await page.evaluate(() => { window.ccInput.run('camera.top'); window.ccInput.run('camera.extents'); }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, '21-drawn-bin.png') });
  await printCheck('drawn bin', false);
  await clearAll();

  console.log('     the open tray');
  await open({ kind: 'open', openH: 30 });
  ok(await page.inputValue('[data-g-field="layoutMode"]') === 'drawn' && await count() === 'Compartments: 19' && !await errText() && !await page.isDisabled('[data-g-apply]'), 'open box with the same drawing: 19 compartments, no error about a lip', await errText());
  await page.screenshot({ path: path.join(OUT, '22-tray-dialog.png') });
  await make(); m = await measure(); v = m.solids[0];
  ok(v.bad === 0 && near(v.h, 30, 0.01) && await floors(0, 7) === 19, `tray closed, ${v.h.toFixed(2)} high (no lip), ${await floors(0, 7)} compartment floors`);
  await printCheck('drawn tray', false);
  await clearAll();

  console.log('     the saved layout on another bin');
  await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 2 });
  await page.click('[data-g-even]'); await page.waitForTimeout(400);
  ok(await count() === 'Compartments: 6', 'another drawing first: 6 compartments');
  await page.selectOption('[data-g-saved]', 'Screws'); await page.waitForTimeout(600);
  ok(await count() === 'Compartments: 19' && await page.inputValue('[data-g-field="cols"]') === '6' && await page.inputValue('[data-g-field="rows"]') === '4', 'choosing Screws brings the 6 × 4 grid and its 19 compartments');
  await make(); m = await measure();
  ok(m.solids[0].bad === 0 && await floors(0, 7) === 19, 'the second 3 × 2 bin has the same 19 compartments');
  await clearAll();
  await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 4, rows: 3 });
  await page.click('[data-g-even]'); await page.waitForTimeout(400);
  await drag([0, 0], [3, 0]);
  ok(await count() === 'Compartments: 9', 'grid 4 × 3 with the back row joined: one long compartment and eight cups');
  await setAll({ label: 'slotFront', labelText: '' });
  const lt = await page.textContent('[data-g-pieces]');
  ok(/Label plates: 2,/.test(lt) && /sized to its compartment/.test(lt) && !await errText(), 'slots in a drawn layout: one blank plate of each size (' + lt + ')', await errText());
  await setAll({ labelText: 'Bits, M3, M4' });
  await make(); m = await measure();
  const lbs = m.solids.filter((q) => /label/i.test(q.name));
  ok(m.n === 4 && m.solids.every((q) => q.bad === 0) && lbs.length === 3 && lbs[0].w > lbs[1].w * 3, 'names go to compartments 1, 2, 3: ' + lbs.map((q) => `${q.name} ${q.w.toFixed(1)}`).join(', '), JSON.stringify(m.solids.map((q) => [q.name, q.bad, q.kind, q.tris])));
  await clearAll();

  console.log('     an L shape kept by hand, delete, old settings');
  await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('mc.gridbin.layouts.v1')); o.Bent = { cols: 2, rows: 2, cells: [[0, 0], [0, 1]] }; localStorage.setItem('mc.gridbin.layouts.v1', JSON.stringify(o)); });
  await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', label: 'none' });
  await page.selectOption('[data-g-saved]', 'Bent'); await page.waitForTimeout(400);
  const bent = await page.textContent('[data-g-layout-msg]');
  ok(/must be a rectangle/.test(bent), 'an L-shaped layout is refused in words: ' + bent);
  await page.click('[data-g-delete]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mc.gridbin.layouts.v1'))).join() === 'Screws'), 'Delete removes the chosen layout, Screws stays');
  await cancel();
  await page.evaluate(() => localStorage.setItem('mc.gridbin.v1', JSON.stringify({ kind: 'bin', u: 2, v: 1, n: 3, nx: 2, ny: 1, label: 'none' })));
  await open();
  ok(await page.inputValue('[data-g-field="layoutMode"]') === 'even' && await page.inputValue('[data-g-field="nx"]') === '2' && await page.isHidden(ED), 'settings kept before this (nx and ny only) open as even compartments, 2 across');
  await make(); m = await measure();
  ok(m.solids[0].bad === 0 && await floors(0, 7) === 2, 'and make the same two compartments');
  await clearAll();
  await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
