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
 *  12  label pocket outside the front or back wall (MW.905): bin and plate, refusals, four compartments, lip off, kept settings
 *  13  pull ridge on the outside of a wall (--ridge runs it alone): sizes, refusals, label pocket, Fit reach, baseplate and a
 *      stacked bin, kept and old settings, STL and 3MF saved as ridge.stl / ridge.3mf, one undo
 *  14  finger scoops on any side (--scoops)   15  sloped holder outside a wall (--wedge; saves wedge.stl)
 *  16  a label plate's own text in Entity info (--text)
 *  18  dividers where you want them (MW.1705, --dividers): pick, type with units, limit, drag, Equal, saved layout, Edit and Undo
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
const BIN = { kind: 'bin', u: 1, v: 1, n: 3, lip: true, nx: 1, ny: 1, wall: 1.2, divider: 1.2, floor: 7, scoopFront: false, scoopBack: false, scoopLeft: false, scoopRight: false, label: 'none', holes: 'none' };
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
  // by its command: the default layout keeps the export menu folded away
  await page.evaluate(() => { window.ccInput.run('export.print3d'); });
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 });
  const d = await page.evaluate(() => { const x = document.querySelector('dialog.mc-dialog'); return { ok: x.querySelector('[data-print-ok]').dataset.printOk, text: x.textContent.slice(0, 400), problems: [...x.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(d.ok === '1' && !d.problems.length, tag + ': Print check says ready, no problems', d.problems.join(' | ') + ' ' + d.text.slice(0, 160));
  const files = {};
  if (download) for (const k of ['3mf', 'stl']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${k}"]`)]);
    const f = path.join(OUT, `gridbin.${k}`); await dl.saveAs(f); files[k] = readBack(f);
    if (k === '3mf') { await page.evaluate(() => { window.ccInput.run('export.print3d'); }); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return files;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- MW.1010: 14 scoops (--scoops), 15 sloped holder (--wedge), 16 a plate's own text (--text) ----
const NEW = ['--scoops', '--wedge', '--text', '--drawer', '--dividers'];
const newOnly = process.argv.some((a) => NEW.includes(a));
const wants = (f) => !newOnly || process.argv.includes(f);
async function newParts() {
  const B0 = { ...BIN, scoopRad: '', ridgeF: 0, ridgeB: 0, ridgeL: 0, ridgeR: 0 };
  const line = async () => (await page.textContent('[data-g-line]')) || '';
  const err = async () => (await page.textContent('[data-g-err]')) || '';
  const reset = () => page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); });
  const tidy = () => page.evaluate(() => { document.querySelector('[data-hint-close]')?.click(); document.querySelectorAll('.mc-guide button[aria-label]').forEach((b) => b.click()); });
  if (wants('--dividers')) {
    console.log('== 18: dividers where you want them');
    const ED = '[data-g-editor]', POS = '[data-g-pos]', WID = '[data-g-width]';
    const { nx: _a, ny: _b, ...DRAWN } = BIN;
    await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); window.modelcraft.model.units = 'mm'; });
    const msg = async () => (await page.textContent('[data-g-divider-msg]')) || '';
    const at = async (fx, fy) => {   // a place on the drawing, as shares of its inside
      await page.locator(ED).scrollIntoViewIfNeeded();
      return page.evaluate(([fx, fy]) => {
        const e = document.querySelector('[data-g-editor]'), b = e.getBoundingClientRect();
        return [b.left + e.clientLeft + ((4 + fx * (e.width - 8)) * e.clientWidth) / e.width, b.top + e.clientTop + ((4 + fy * (e.height - 8)) * e.clientHeight) / e.height];
      }, [fx, fy]);
    };
    const tap = async (fx, fy) => { await page.mouse.click(...await at(fx, fy)); await page.waitForTimeout(400); };
    const type = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await page.waitForTimeout(600); };
    // x (or y) of the corners on the floor of placed solid 0, from the left (or front) inside wall
    const faces = (k = 0) => page.evaluate((k) => {
      const P = window.__gbTris[0].flat(), lo = Math.min(...P.map((p) => p[k])) + 1.2;
      return [...new Set(P.filter((p) => Math.abs(p[2] - 7) < 1e-3).map((p) => +(p[k] - lo).toFixed(2)))].sort((a, b) => a - b);
    }, k);
    const has = (l, v) => l.some((x) => Math.abs(x - v) <= 0.05);
    const tris = () => page.evaluate(() => JSON.stringify(window.__gbTris[0].map((t) => t.map((p) => p.map((v) => +v.toFixed(4))))));
    const Wi = 42 * 3 - 0.5 - 2.4;
    let m, fx;
    if (!process.argv.includes('--rest')) {   // --rest: only the parts from equal sizes on (the whole section is slow on a loaded server)
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1 });
    await make(); await measure(); const never = await tris(); await clearAll();

    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1 });
    await tap(1 / 3, 0.3);
    ok(await page.textContent('[data-g-row="layout"]').then((x) => x.includes('Distance from the left wall')) && await page.inputValue(POS) !== '', '(a) the first divider picked: ' + await page.inputValue(POS));
    await page.screenshot({ path: path.join(OUT, '80-picked.png') });
    await type(POS, '30mm');
    ok(await page.inputValue(POS) === '30 mm' && await page.inputValue(WID) === '29.4 mm', '(a) 30mm typed: the compartment before it reads ' + await page.inputValue(WID));
    await make(); m = await measure(); fx = await faces();
    ok(m.solids[0].bad === 0 && has(fx, 29.4) && has(fx, 30.6), '(a) in the mesh the first compartment is 29.4 wide (30 less half the 1.2 divider), closed');
    await clearAll();

    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1 });
    await setAll({ layoutMode: 'drawn' });
    await page.click('[data-g-equal]').catch(() => {});
    await tap(0.3, 0.3); await page.focus(POS); await page.waitForTimeout(200);
    await type(POS, '1.5in');
    ok(await page.inputValue(POS) === '38.1 mm', '(b) 1.5in in a millimetre model: ' + await page.inputValue(POS));
    await type(POS, '500');
    ok(/Smallest compartment here is 2\.4 mm/.test(await msg()), '(d) a value past the limit stops there and the line names it: ' + await msg() + ' (' + await page.inputValue(POS) + ')');
    // Tab goes on to the width and then to the next divider
    await page.focus(POS); await page.press(POS, 'Tab'); await page.press(WID, 'Tab'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.activeElement.hasAttribute('data-g-pos')), 'Tab: from the width of the first to the distance of the next divider');
    await page.click('[data-g-equal]'); await page.waitForTimeout(600);
    await make(); await measure();
    ok(await tris() === never, '(g) Equal: the same mesh as a bin never edited, vertex for vertex');
    await clearAll();

    // (c) drag the second divider
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1 });
    const from = await at(2 / 3, 0.4), to = await at(0.8, 0.4);
    await page.mouse.move(...from);
    ok(await page.evaluate(() => document.querySelector('[data-g-editor]').style.cursor) === 'col-resize', '(c) the cursor changes over the line');
    await page.mouse.down(); await page.mouse.move(...to, { steps: 8 });
    const shown = await page.getAttribute(ED, 'data-g-length');
    await page.screenshot({ path: path.join(OUT, '81-dragging.png') });
    await page.mouse.up(); await page.waitForTimeout(800);
    const d2 = parseFloat(shown);
    ok(await page.inputValue(POS) === shown && Math.abs(d2 - Math.round(d2)) < 1e-9, '(c) beside the cursor ' + shown + ', a whole millimetre, and the box agrees');
    // back near even spacing: it catches
    await page.mouse.move(...await at(d2 / Wi, 0.4)); await page.mouse.down(); await page.mouse.move(...await at(2 / 3 + 0.004, 0.4), { steps: 8 });
    const caught = await page.getAttribute(ED, 'data-g-length');
    const even = await page.evaluate((w) => 2 * ((w - 2.4) / 3 + 1.2) - 0.6, Wi);
    ok(Math.abs(parseFloat(caught) - even) <= 0.051, '(c) it catches at even spacing: ' + caught + ' (even is ' + even.toFixed(3) + ')');
    await page.mouse.move(...await at(d2 / Wi, 0.4), { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(800);
    const released = parseFloat(await page.inputValue(POS));
    await make(); m = await measure(); fx = await faces();
    ok(m.solids[0].bad === 0 && has(fx, released - 0.6) && has(fx, released + 0.6), '(c) the mesh after release has the divider at ' + released);
    await clearAll();

    // (e) scoops and label shelves follow
    await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1, label: 'shelf', scoopFront: true });
    await tap(1 / 3, 0.3); await type(POS, '20mm');
    ok(!await page.textContent('[data-g-err]'), '(e) scoops and label shelves with a moved divider: no error');
    await make(); m = await measure();
    ok(m.solids[0].bad === 0 && m.solids[0].tris <= 100000, '(k) closed, ' + m.solids[0].tris + ' triangles');
    await clearAll();
    // (f) save, then use on another size
    await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1, label: 'none' });
    await tap(1 / 3, 0.3); await type(POS, '30mm');
    await page.fill('[data-g-name]', 'Moved'); await page.press('[data-g-name]', 'Enter'); await page.waitForTimeout(300);
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('mc.gridbin.layouts.v1')).Moved);
    await setAll({ u: 5 });
    await setAll({ cols: 3, rows: 1 }); await page.selectOption('[data-g-saved]', 'Moved'); await page.waitForTimeout(600);
    await tap(kept.xs[0], 0.3);
    ok(Math.abs(kept.xs[0] - 30 / Wi) < 1e-4, '(f) the layout keeps a share: ' + kept.xs[0].toFixed(4));
    const wide = await page.inputValue(POS);
    ok(Math.abs(parseFloat(wide) - kept.xs[0] * (42 * 5 - 0.5 - 2.4)) <= 0.051, '(f) the saved layout on a 5 wide bin keeps the share: ' + wide);
    // (i) 4 columns made 5, then 3
    const lists = async () => { await page.fill('[data-g-name]', 'R'); await page.press('[data-g-name]', 'Enter'); await page.waitForTimeout(200); return page.evaluate(() => JSON.parse(localStorage.getItem('mc.gridbin.layouts.v1')).R); };
    await setAll({ u: 3, cols: 4 }); await page.click('[data-g-equal]').catch(() => {}); await page.click('[data-g-even]'); await page.waitForTimeout(400);
    await tap(0.25, 0.3); await type(POS, '10mm');
    const rise = (l) => l.every((v, i) => v > (i ? l[i - 1] : 0) && v < 1);
    await setAll({ cols: 5 }); const five = await lists(); await setAll({ cols: 3 }); const three = await lists();
    ok(five.xs.length === 4 && three.xs.length === 2 && rise(five.xs) && rise(three.xs), '(i) 4 made 5 and 3: lists of ' + five.xs.length + ' and ' + three.xs.length + ', rising');
    await cancel();

    }
    // equal sizes: the picture is there, moving a divider turns it into a drawing
    await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
    await open({ ...BIN, u: 3, v: 2, nx: 3, ny: 2, label: 'slotFront', labelText: 'M3' });
    ok(await page.isVisible(ED) && await page.isHidden('[data-g-even]'), 'equal sizes 3 × 2: the picture shows, the drawing tools do not');
    await tap(1 / 3, 0.3); await type(POS, '30mm');
    ok(await page.inputValue('[data-g-field="layoutMode"]') === 'drawn' && /Drawn from above/.test(await msg()) && !await page.textContent('[data-g-err]'), 'a moved divider: now drawn from above, said in the window; label slots still fit');
    await page.screenshot({ path: path.join(OUT, '82-equal-moved.png') });
    await cancel();

    // (j) Edit a placed bin, move a divider, Undo
    await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1, label: 'none' });
    await tap(1 / 3, 0.3); await type(POS, '30mm'); await make(); await measure();
    const first = await tris(), u0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); mc.afterHistory(); });
    await page.waitForSelector('[data-grid-bin-edit]', { timeout: 20000 });
    await page.screenshot({ path: path.join(OUT, '83-entity-info.png') });
    await page.click('[data-grid-bin-edit]'); await page.waitForSelector(DLG + '[open]', { timeout: 60000 }); await page.waitForTimeout(1200);
    ok(await page.inputValue('[data-g-field="cols"]') === '3' && (await page.textContent(DLG + ' h2')) === 'Edit bin', '(j) the window opens on the bin with its settings');
    await tap(30 / Wi, 0.3);
    ok(await page.inputValue(POS) === '30 mm', 'its divider is where it was: ' + await page.inputValue(POS));
    await type(POS, '50mm'); await make(); m = await measure(); fx = await faces();
    ok(m.n === 1 && m.solids[0].bad === 0 && has(fx, 49.4) && m.undo === u0 + 1, '(j) changed in place, one undo step, divider at 50 (' + (m.undo - u0) + ' step)');
    await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); }); await measure();
    ok(await tris() === first, '(j) Undo: the bin is back');
    await clearAll();

    // (b) an inch model: a bare 25 is 25 inches, past the limit
    await page.evaluate(() => { window.modelcraft.model.units = 'in'; localStorage.removeItem('mc.gridbin.v1'); });
    await open({ ...DRAWN, u: 3, v: 2, layoutMode: 'drawn', cols: 3, rows: 1, label: 'none', wall: '1.2mm', divider: '1.2mm', floor: '7mm' });
    await tap(1 / 3, 0.3); await type(POS, '25');
    ok(/Smallest compartment here is/.test(await msg()), '(b) a bare 25 in an inch model is refused by the limit: ' + await msg() + ' (' + await page.inputValue(POS) + ')');
    await cancel();
    await page.evaluate(() => { window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });
  }
  if (wants('--drawer')) {
    console.log('== 17: a baseplate for a drawer');
    await reset();
    await open({ kind: 'plate', plateMode: 'plain', split: false });
    await tidy();
    await page.click('[data-g-row="drawer"] summary');
    const note = async () => (await page.textContent('[data-g-drawer-note]')) || '';
    await setAll({ drawerW: 370, drawerD: 290 });
    ok((await note()).includes('8 × 6 whole units fit (336 × 252 mm). Left over: 34 mm in width, 38 mm in depth.'), 'the note: ' + await note());
    await page.click('[data-g-fill]');
    await page.waitForTimeout(900);
    const vals = async () => Promise.all(['u', 'v', 'mL', 'mR', 'mF', 'mB'].map((k) => page.inputValue(`[data-g-field="${k}"]`)));
    ok((await vals()).join() === '8,6,17 mm,17 mm,19 mm,19 mm', 'Fill the drawer: ' + (await vals()).join());
    ok(await page.isVisible('[data-g-field="mL"]') && /370(\.0+)? mm × 290(\.0+)? mm/.test(await line()), 'margins by side shown, the plate is 370 × 290: ' + await line());
    await page.screenshot({ path: path.join(OUT, '17-drawer.png') });
    await setAll({ drawerSide: 'one' });
    await page.click('[data-g-fill]'); await page.waitForTimeout(900);
    ok((await vals()).join() === '8,6,0 mm,34 mm,0 mm,38 mm', 'all on one side: ' + (await vals()).join());
    await make();
    const m = await measure(), s = m.solids[0];
    ok(m.n === 1 && s.bad === 0 && near(s.w, 370, 0.02) && near(s.dp, 290, 0.02), `placed: ${s.w.toFixed(2)} × ${s.dp.toFixed(2)}, closed`);
    await clearAll();
    await open({ kind: 'plate' });
    await page.click('[data-g-row="drawer"] summary').catch(() => {});
    if (!await page.isVisible('[data-g-field="drawerW"]')) await page.click('[data-g-row="drawer"] summary');
    await setAll({ drawerW: 600, drawerD: 290 });
    ok((await note()).includes('One plate takes at most 12 units: make a second plate for a drawer part of 96 mm in width.'), 'over the limit: ' + await note());
    await setAll({ drawerW: 30 });
    ok(/Not one unit fits/.test(await note()) && await page.isDisabled('[data-g-fill]'), 'too small, in words: ' + await note());
    await setAll({ margin: 2 });
    ok((await vals()).slice(2).join() === ',,,' && !await page.isVisible('[data-g-field="mL"]'), 'one margin typed again clears the four');
    ok(!await err(), 'no error: ' + await err());
    await cancel();
  }
  if (wants('--scoops')) {
    console.log('== 14: finger scoops');
    await reset();
    const Q = { ...B0, u: 2, v: 2, nx: 2, ny: 2 };
    await open(Q); await make(); let m = await measure(); const none = m.solids[0]; await clearAll();
    await open({ ...Q, scoopFront: true }); await make(); m = await measure(); const front = m.solids[0]; await clearAll();
    await open({ ...Q, scoopFront: true, scoopLeft: true, scoopRad: 8 });
    ok(!await err() && !await page.isVisible('[data-g-row="scoopnote"]'), 'Front and Left, radius 8: no error, no note');
    await page.screenshot({ path: path.join(OUT, '50-scoops-dialog.png') });
    await make(); m = await measure(); const fl = m.solids[0];
    ok(fl.bad === 0 && front.bad === 0 && fl.vol > front.vol && front.vol > none.vol, `closed; volume none ${(none.vol / 1000).toFixed(3)}, front ${(front.vol / 1000).toFixed(3)}, front+left radius 8 ${(fl.vol / 1000).toFixed(3)} cm³`);
    await tidy(); await page.evaluate(() => { window.ccInput.run('camera.top'); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '51-scoops-top.png') });
    await printCheck('scoops front and left', false); await clearAll();
    await open({ ...B0, scoopFront: true, scoopBack: true, scoopLeft: true, scoopRight: true, scoopRad: 12 });
    const note = await page.textContent('[data-g-row="scoopnote"]');
    ok(!await err() && await page.isVisible('[data-g-row="scoopnote"]') && /not 12 mm/.test(note), 'all four, radius 12 on 1 × 1: ' + note);
    await make(); m = await measure(); ok(m.solids[0].bad === 0, 'and the solid is closed'); await clearAll();
    await open({ ...B0, scoopBack: true, label: 'shelf' });
    ok(/same place/.test(await err()) && await page.isDisabled('[data-g-apply]'), 'back scoop with the shelf refused: ' + await err());
    await setAll({ label: 'none', scoopFront: true, scoopRight: true, layoutMode: 'drawn', cols: 3, rows: 2 });
    ok(!await err(), 'a drawn layout with scoops: ' + await line()); await make(); m = await measure(); ok(m.solids[0].bad === 0, 'drawn layout with scoops: closed'); await clearAll();
    await page.evaluate(() => localStorage.setItem('mc.gridbin.v1', JSON.stringify({ kind: 'bin', u: 2, v: 1, n: 3, scoop: true, label: 'none' })));
    await open();
    ok(await page.isChecked('[data-g-field="scoopFront"]') && !await page.isChecked('[data-g-field="scoopBack"]') && await page.inputValue('[data-g-field="scoopRad"]') === '', 'the old kept scoop tick reads as Front, radius empty');
    await cancel();
  }
  if (wants('--wedge')) {
    console.log('== 15: sloped holder');
    await reset();
    const Q = { ...B0, u: 2, v: 1, n: 4 };
    await open(Q); await make(); let m = await measure(); const plain = m.solids[0]; await clearAll();
    await open({ ...Q, label: 'wedge', wedgeSide: 'front', wedgeAngle: 45, labelText: 'M3', labelStyle: 'raised', textH: 6 });
    const note = await page.textContent('[data-g-row="wedgenote"]');
    console.log('     ' + await line() + ' | ' + note);
    ok(!await err() && /out from the wall/.test(note) && /bowing/.test(note), 'front 45: the note says how far it reaches and how the plate goes in');
    await page.screenshot({ path: path.join(OUT, '60-wedge-dialog.png') });
    await make(); m = await measure();
    const bin = m.solids.find((q) => /bin/i.test(q.name)), pl = m.solids.filter((q) => /label/i.test(q.name)), out = plain.lo[1] - bin.lo[1];
    ok(m.n === 2 && pl.length === 1 && m.solids.every((q) => q.bad === 0 && q.vol > 0), 'one closed bin and one plate');
    ok(near(out, 11.68, 0.02) && near(bin.hi[1], plain.hi[1], 1e-6) && near(bin.w, plain.w, 1e-6) && near(bin.h, plain.h, 1e-6), `the bin grows at −y only, by ${out.toFixed(3)}`);
    ok(near(pl[0].w, 70.4, 0.01) && near(pl[0].dp, 12, 0.01) && pl[0].lo[0] > bin.hi[0] + 5, `plate ${pl[0].w.toFixed(2)} × ${pl[0].dp.toFixed(2)} beside the bin`);
    const top = await page.evaluate((i) => Math.max(...window.__gbTris[i].flat().filter((p) => p[1] < -20.76).map((p) => p[2])), m.solids.indexOf(bin));
    ok(near(top, 27, 0.01), 'the top of the wedge is at ' + top.toFixed(3) + ', 1 under the rim at 28');
    await tidy(); await page.evaluate(() => { window.ccInput.run('camera.front'); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '61-wedge-front.png') });
    await page.evaluate(() => { window.ccInput.run('camera.left'); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '62-wedge-left-view.png') });
    await printCheck('holder', false);
    await page.evaluate(() => { window.ccInput.run('export.print3d'); });
    await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="stl"]')]);
    await dl.saveAs(path.join(OUT, 'wedge.stl'));
    await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
    await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
    await clearAll();
    for (const [side, angle] of [['front', 30], ['front', 60], ['left', 45]]) {
      await open({ ...Q, label: 'wedge', wedgeSide: side, wedgeAngle: angle }); await make(); m = await measure();
      const b = m.solids.find((q) => /bin/i.test(q.name));
      ok(m.solids.every((q) => q.bad === 0) && (side === 'left' ? b.lo[0] < plain.lo[0] - 8 && near(b.hi[0], plain.hi[0], 1e-6) : b.lo[1] < plain.lo[1] - 8), `${side} ${angle}°: closed, ${b.w.toFixed(2)} × ${b.dp.toFixed(2)}`);
      await clearAll();
    }
    await open({ ...Q, label: 'wedge', wedgeSide: 'front', wedgeAngle: 45 }); await make(); await open({ ...Q, label: 'wedge' }); await make(); m = await measure();
    const bins = m.solids.map((q, i) => [q, i]).filter(([q]) => /bin/i.test(q.name)).map(([, i]) => i);
    const s = await overlap(bins[1], bins[0], 0, 0, 28.1);
    ok(Math.abs(s) < 0.5, 'a second holder bin stacks on the first: shared volume ' + s.toFixed(3) + ' mm³');
    await clearAll();
    await open({ ...Q, n: 2, label: 'wedge' });
    ok(/at least 4 height units/.test(await err()) && await page.isDisabled('[data-g-apply]'), '2 units refused: ' + await err());
    await setAll({ n: 4, ridgeF: 5 });
    ok(/same wall/.test(await err()), 'ridge on the holder wall refused: ' + await err());
    await setAll({ ridgeF: 0, ridgeB: 5 });
    ok(!await err(), 'ridge on another wall is made');
    await setAll({ ridgeB: 0, labelText: 'M3, M4' });
    ok(/takes one label/.test(await err()), '"M3, M4" refused: ' + await err());
    await setAll({ labelText: '', kind: 'open', openH: 35 });
    ok(!await err() && await page.isVisible('[data-g-field="label"]') && await page.isVisible('[data-g-field="wedgeAngle"]'), 'open box: the holder is offered and made (' + await line() + ')');
    await setAll({ label: 'none', kind: 'bin' });
    await cancel();
    // MW.1165: the slot open at one end, the plate slides in
    console.log('== 15b: the plate slides in from one end');
    await reset(); await clearAll();
    await open({ ...Q, label: 'none' });
    ok(!await page.isVisible('[data-g-field="wedgeOpen"]'), 'no holder: the list "Plate goes in" is hidden');
    await setAll({ label: 'wedge', wedgeSide: 'front', wedgeAngle: 45, labelText: 'M3' });
    ok(await page.isVisible('[data-g-field="wedgeOpen"]') && await page.inputValue('[data-g-field="wedgeOpen"]') === 'none' && /bowing/.test(await page.textContent('[data-g-row="wedgenote"]')), 'holder: the list shows, Bowed in to start, the old note');
    const opts = await page.$$eval('[data-g-field="wedgeOpen"] option', (l) => l.map((o) => o.textContent));
    ok(opts.join('|') === 'Bowed in|From the left|From the right', 'choices: ' + opts.join(', '));
    await setAll({ wedgeOpen: 'right' });
    const rn = await page.textContent('[data-g-row="wedgenote"]'), ln = await line(), pl0 = await page.textContent('dialog[data-dialog="gridbin"] .mc-dialog-text');
    console.log('     ' + ln + ' | ' + rn);
    ok(!await err() && /open at its right end/.test(rn) && /72\.2 mm free/.test(rn) && /open at its right end/.test(ln) && /72\.2/.test(pl0) && /11 mm/.test(pl0), 'From the right: note, size line and plate size say it');
    await page.screenshot({ path: path.join(OUT, '65-side-dialog.png') });
    await make(); m = await measure();
    let sb = m.solids.find((q) => /bin/i.test(q.name)), sp = m.solids.filter((q) => /label/i.test(q.name));
    ok(m.n === 2 && sp.length === 1 && m.solids.every((q) => q.bad === 0 && q.vol > 0) && near(sp[0].w, 72.2, 0.01) && near(sp[0].dp, 11, 0.01) && sp[0].lo[0] > sb.hi[0] + 5, `one closed bin and one plate ${sp[0].w.toFixed(2)} × ${sp[0].dp.toFixed(2)} beside it`);
    // corners on the two end faces of the holder: the open one has the slot's outline in it, the closed one only the holder's
    const ends = (i) => page.evaluate((i) => { const v = window.__gbTris[i].flat().filter((p) => p[1] < -21); const x = Math.max(...v.map((p) => p[0])); const at = (s2) => new Set(v.filter((p) => Math.abs(p[0] - s2 * x) < 1e-3).map((p) => p.map((c) => c.toFixed(3)).join())).size; return { right: at(1), left: at(-1) }; }, i);
    let e2 = await ends(m.solids.indexOf(sb));
    ok(e2.right > e2.left, 'the open end is on the right, seen from the front (corners on the end faces: right ' + e2.right + ', left ' + e2.left + ')');
    await tidy(); await page.evaluate(() => { window.ccInput.run('camera.front'); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '66-side-front.png') });
    await page.evaluate(() => { const c = window.ccInput; c.run('camera.iso'); c.run('camera.extents'); }); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '67-side-iso.png') });
    await printCheck('side-open holder', false);
    const u0 = m.undo;
    await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
    ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0 && await page.evaluate(() => window.modelcraft.model.undoStack.length) === u0 - 1, 'one Undo removes the bin and the plate');
    // the choice comes back after a reload
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 150000 });
    await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; });
    await open();
    ok(await page.inputValue('[data-g-field="wedgeOpen"]') === 'right' && await page.inputValue('[data-g-field="label"]') === 'wedge', 'after a reload: holder, From the right');
    await setAll({ wedgeOpen: 'left' });
    ok(/open at its left end/.test(await line()), 'From the left says so');
    await make(); m = await measure(); e2 = await ends(m.solids.findIndex((q) => /bin/i.test(q.name)));
    ok(m.solids.every((q) => q.bad === 0) && e2.left > e2.right, 'open end on the left (right ' + e2.right + ', left ' + e2.left + ')');
    // the plate keeps its slot: its words can be changed and it stays the same size
    await tidy();
    const pid = await page.evaluate(() => { const mm = window.modelcraft.model; return [...mm.root.insts].find(([, i]) => mm.def(i.def).gridLabel)[0]; });
    await page.evaluate((id) => { window.modelcraft.host.setSel([{ t: 'i', id }]); window.modelcraft.afterHistory(); }, pid);
    await page.waitForSelector('#mc-gridlabel', { timeout: 30000 }); await page.fill('#mc-gridlabel', 'M4'); await page.press('#mc-gridlabel', 'Enter'); await page.waitForTimeout(1500);
    m = await measure(); const p4 = m.solids.find((q) => /M4/.test(q.name));
    ok(p4 && p4.bad === 0 && near(p4.w, 72.2, 0.01) && near(p4.dp, 11, 0.01), 'the plate made again as M4: ' + (p4 ? p4.w.toFixed(2) + ' × ' + p4.dp.toFixed(2) : 'not found'));
    await clearAll();
    for (const [side, open2] of [['back', 'right'], ['left', 'right'], ['right', 'left']]) {
      await open({ ...Q, label: 'wedge', wedgeSide: side, wedgeOpen: open2 }); ok(!await err(), side + ' ' + open2 + ': ' + await line()); await make(); m = await measure();
      ok(m.n === 2 && m.solids.every((q) => q.bad === 0 && q.vol > 0), side + ' ' + open2 + ': closed bin and plate', JSON.stringify(m.solids.map((q) => [q.name, q.kind, q.bad]))); await clearAll();
    }
    await open({ kind: 'open', u: 2, v: 1, openH: 35, label: 'wedge', wedgeSide: 'front', wedgeOpen: 'right' }); ok(!await err(), 'open box with a side-open holder: ' + await line()); await make(); m = await measure(); ok(m.solids.every((q) => q.bad === 0), 'open box: closed');
    await clearAll(); await reset();
  }
  if (wants('--text')) {
    console.log('== 16: a plate\'s own text');
    await reset(); await clearAll();
    await open({ ...B0, u: 1, label: 'slotFront', labelText: 'M3; M4; M5', labelStyle: 'raised', textH: 6 }); await make(); await tidy();
    const plates = () => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([iid, i]) => { const d = m.def(i.def), b = m.bbox(d); return { iid, name: d.name, text: d.gridLabel?.text ?? null, m: i.m.join(), box: [...b.min, ...b.max].map((v) => +(v * 1000).toFixed(3)), sig: d.mesh ? d.mesh.nf : d.faces.size + ':' + d.verts.size }; }); });
    const select = async (ids) => { await page.evaluate((ids) => { const h = window.modelcraft.host; h.setSel(ids.map((id) => ({ t: 'i', id }))); window.modelcraft.afterHistory(); }, ids); await page.waitForTimeout(700); };
    const undoN = () => page.evaluate(() => window.modelcraft.model.undoStack.length);
    const BOX = '#mc-gridlabel';
    let all = await plates();
    const p4 = all.find((p) => p.text === 'M4');
    ok(all.filter((p) => p.text !== null).length === 3 && !!p4, 'three plates keep their words');
    await select([p4.iid]);
    ok(await page.isVisible(BOX) && await page.inputValue(BOX) === 'M4', 'the M4 plate selected: Text shows M4');
    await page.screenshot({ path: path.join(OUT, '70-text-row.png') });
    const u0 = await undoN();
    await page.fill(BOX, 'M4 x 12'); await page.press(BOX, 'Enter');
    await page.waitForFunction((id) => { const m = window.modelcraft.model; return m.def(m.root.insts.get(id).def).gridLabel?.text === 'M4 x 12'; }, p4.iid, { timeout: 60000 });
    await page.waitForTimeout(700);
    let now = await plates(); const n4 = now.find((p) => p.iid === p4.iid);
    ok(n4.name === 'Grid label M4 x 12' && n4.sig !== p4.sig && n4.m === p4.m && near(n4.box[0], p4.box[0], 0.01) && near(n4.box[1], p4.box[1], 0.01) && near(n4.box[3], p4.box[3], 0.01) && near(n4.box[4], p4.box[4], 0.01), 'that plate reads M4 x 12, same place and size: ' + n4.name);
    ok(now.filter((p) => p.iid !== p4.iid).every((p) => JSON.stringify(p) === JSON.stringify(all.find((q) => q.iid === p.iid))), 'the other plates and the bin are untouched');
    ok(await undoN() === u0 + 1 && await page.inputValue(BOX) === 'M4 x 12', 'one undo step, the box shows the new words');
    const closed = await measure(); ok(closed.solids.every((q) => q.bad === 0), 'all solids closed');
    await page.screenshot({ path: path.join(OUT, '71-text-changed.png') });
    await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
    now = await plates(); ok(now.find((p) => p.iid === p4.iid).text === 'M4' && now.find((p) => p.iid === p4.iid).sig === p4.sig, 'Undo brings M3/M4 back');
    await page.evaluate(() => { window.modelcraft.model.redo(); window.modelcraft.afterHistory(); });
    now = await plates(); ok(now.find((p) => p.iid === p4.iid).text === 'M4 x 12', 'Redo puts M4 x 12 again');
    // saved and opened again
    await page.evaluate(() => { const m = window.modelcraft.model; const j = JSON.stringify(m.toJSON()); m.load(JSON.parse(j)); window.modelcraft.afterHistory(); });
    await page.waitForTimeout(700);
    all = await plates(); const r4 = all.find((p) => p.text === 'M4 x 12');
    ok(!!r4, 'written to the file form and read again: the words are kept');
    await select([r4.iid]);
    ok(await page.isVisible(BOX) && await page.inputValue(BOX) === 'M4 x 12', 'and the Text row still shows');
    await select(all.filter((p) => p.text !== null).map((p) => p.iid));
    ok(!await page.isVisible(BOX), 'several plates selected: no row');
    await select([all.find((p) => p.text === null).iid]);
    ok(!await page.isVisible(BOX), 'the bin selected: no row');
    await select([r4.iid]);
    ok(await page.getAttribute(BOX, 'maxlength') === '24', 'the box takes 24 characters');
    let before = JSON.stringify(await plates());
    const said = () => page.evaluate(() => document.body.innerText);
    await page.fill(BOX, 'WWWWWWWWWWWWWWWWWWWWWWWW'); await page.press(BOX, 'Enter'); await page.waitForTimeout(2000);
    ok(JSON.stringify(await plates()) === before && /too long for this plate/.test(await said()) && await page.inputValue(BOX) === 'M4 x 12', 'too wide: the sentence, nothing changes');
    await page.fill(BOX, 'M3, M5'); await page.press(BOX, 'Enter'); await page.waitForTimeout(1500);
    ok(JSON.stringify(await plates()) === before && /holds one name/.test(await said()), 'two names refused, nothing changes');
    await page.fill(BOX, 'M4|screws'); await page.press(BOX, 'Enter');
    await page.waitForFunction((id) => { const m = window.modelcraft.model; return m.def(m.root.insts.get(id).def).gridLabel?.text === 'M4|screws'; }, r4.iid, { timeout: 60000 });
    ok((await plates()).find((p) => p.iid === r4.iid).name === 'Grid label M4 screws', 'two lines with |');
    // a plate from before this build carries nothing
    await page.evaluate(() => { const m = window.modelcraft.model; const j = JSON.parse(JSON.stringify(m.toJSON())); for (const d of j.defs) delete d.gridLabel; m.load(j); window.modelcraft.afterHistory(); });
    await page.waitForTimeout(700);
    const old = (await plates()).find((p) => /label/i.test(p.name));
    await select([old.iid]);
    ok(!await page.isVisible(BOX), 'a plate without the record: no Text row');
    await clearAll();
  }
}

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('     HTTP ' + r.status() + ' ' + r.url()); });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load', timeout: 150000 });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 150000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.gridbin.v1'); });

  if (!newOnly) {
  if (!process.argv.includes('--drawn') && !process.argv.includes('--pocket') && !process.argv.includes('--ridge')) {   // --drawn: section 11 alone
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
  await open({ ...BIN, nx: 1, scoopFront: true, label: 'shelf', n: 4 });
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

  if (!process.argv.includes('--ridge') && !process.argv.includes('--first')) {   // --first: sections 0 to 10 only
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
  ok(await page.inputValue('[data-g-field="layoutMode"]') === 'even' && await page.inputValue('[data-g-field="nx"]') === '2' && await page.isVisible(ED) && await page.isHidden('[data-g-even]'), 'settings kept before this (nx and ny only) open as even compartments, 2 across (the picture shows their divider)');
  await make(); m = await measure();
  ok(m.solids[0].bad === 0 && await floors(0, 7) === 2, 'and make the same two compartments');
  await clearAll();
  await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });

  console.log('== 12: label pocket outside the wall');
  const PB = { ...BIN, u: 2, labelText: 'M3 screws', labelStyle: 'raised', textH: 6, textWeight: 'regular' };
  await open({ ...BIN, u: 2 }); await make(); m = await measure(); const plain = m.solids[0]; await clearAll();
  for (const side of ['front', 'back']) {
    await open({ ...PB, label: 'pocket-' + side });
    const txt = async () => ({ pieces: await page.textContent('[data-g-pieces]'), err: await page.textContent('[data-g-err]'), warn: await page.textContent('[data-g-warn]'), note: await page.textContent('[data-g-row="slotnote"]') });
    const w = await txt(); console.log('     ' + w.pieces + ' | ' + w.note);
    ok(/Label plates: 1, each 72\.7 mm × 13\.65 mm × 1\.2 mm/.test(w.pieces) && !w.err && !w.warn && /closed at the top/.test(w.note), `pocket ${side}: one plate 72.7 × 13.65 × 1.2, note says it is bowed in`);
    ok(await page.isVisible('[data-g-field="labelText"]') && await page.isVisible('[data-g-field="textH"]') && await page.isVisible('[data-g-field="labelStyle"]'), 'the text, letters and height rows show');
    await page.screenshot({ path: path.join(OUT, '30-pocket-' + side + '-dialog.png') });
    await make(); m = await measure();
    const bin = m.solids.find((q) => /bin/i.test(q.name)), pl = m.solids.filter((q) => /label/i.test(q.name));
    ok(m.n === 2 && pl.length === 1 && m.solids.every((q) => q.bad === 0 && q.vol > 0), `pocket ${side}: one closed bin and one closed plate: ${m.solids.map((q) => `${q.name} ${q.w.toFixed(2)} × ${q.dp.toFixed(2)} × ${q.h.toFixed(2)} (${q.kind})`).join('; ')}`);
    ok(near(bin.w, plain.w, 1e-6) && near(bin.dp, plain.dp, 1e-6) && near(bin.h, plain.h, 1e-6), `pocket ${side}: the bin's box is as with no label (${bin.w.toFixed(3)} × ${bin.dp.toFixed(3)} × ${bin.h.toFixed(3)})`);
    ok(near(pl[0].w, 72.7, 0.01) && near(pl[0].dp, 13.65, 0.01), 'the plate as placed is 72.7 × 13.65');
    // a picture with the plate stood in its pocket (the start card and the guide closed first)
    await page.evaluate(() => { document.querySelector('[data-hint-close]')?.click(); document.querySelectorAll('.mc-guide button[aria-label]').forEach((b) => b.click()); });
    await page.evaluate((v) => { window.ccInput.run(v); window.ccInput.run('camera.extents'); }, side === 'front' ? 'camera.front' : 'camera.back').catch(() => {});
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT, '31-pocket-' + side + '-model.png') });
    await printCheck('pocket ' + side + ' bin and plate', false);
    await clearAll();
  }
  await open();
  ok(await page.inputValue('[data-g-field="label"]') === 'pocket-back', 'the choice is kept when the window is opened again');
  await setAll({ label: 'pocket-front', labelText: 'M3, M4' });
  let et = await page.textContent('[data-g-err]');
  ok(/holds one label/.test(et) && await page.isDisabled('[data-g-apply]'), '"M3, M4" refused: ' + et);
  await setAll({ labelText: 'M3', n: 1 });
  et = await page.textContent('[data-g-err]');
  ok(/at least 13\.35 mm high/.test(et) && await page.isDisabled('[data-g-apply]'), '1 unit tall refused: ' + et);
  await setAll({ n: 3, ny: 8 });
  et = await page.textContent('[data-g-err]');
  ok(/at least 4\.6 mm deep/.test(et), 'shallow compartments refused: ' + et);
  await setAll({ ny: 1, lip: false });
  let pc = await page.textContent('[data-g-pieces]');
  ok(/13\.65|14\.85/.test(pc) && /open at the rim/.test(await page.textContent('[data-g-row="slotnote"]')) && !await page.textContent('[data-g-err]'), 'lip off: the pocket is open at the rim (' + pc + ')');
  await setAll({ lip: true, layoutMode: 'drawn', cols: 2, rows: 2 });
  await page.click('[data-g-even]'); await page.waitForTimeout(600);
  pc = await page.textContent('[data-g-pieces]');
  ok(/Label plates: 1,/.test(pc), 'a drawn layout of four compartments: one plate (' + pc + ')');
  await make(); m = await measure();
  ok(m.n === 2 && m.solids.every((q) => q.bad === 0), 'and one closed bin with one plate');
  await clearAll();
  // settings an older build kept still open
  await page.evaluate(() => localStorage.setItem('mc.gridbin.v1', JSON.stringify({ kind: 'bin', u: 2, v: 1, n: 3, label: 'slotFront' })));
  await open();
  ok(await page.inputValue('[data-g-field="label"]') === 'slotFront' && !await page.textContent('[data-g-err]'), 'settings kept before this open as they were');
  await cancel();
  await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });
  }

  console.log('== 13: pull ridge');
  await page.evaluate(() => { localStorage.removeItem('mc.gridbin.v1'); localStorage.removeItem('mc.gridbin.layouts.v1'); });
  const RB = { ...BIN, u: 2, ridgeF: 0, ridgeB: 0, ridgeL: 0, ridgeR: 0 };
  const txt13 = async (k) => (await page.textContent(`[data-g-${k}]`)) || '';
  await open({ ...RB, ridgeF: 5 });
  let l = await txt13('line');
  ok(/83\.5 mm × 44\.5 mm × 25\.4 mm/.test(l) && !await txt13('err'), 'front 5: the size line says 3 deeper (' + l + ')');
  const note = await page.textContent('[data-g-row="ridgenote"]');
  ok(await page.isVisible('[data-g-row="ridgenote"]') && /up to 3 mm out from the wall/.test(note), 'the note says it leaves the grid square: ' + note);
  await page.screenshot({ path: path.join(OUT, '40-ridge-dialog.png') });
  await make(); let m = await measure(), v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && near(v.w, 83.5, 0.01) && near(v.dp, 44.5, 0.01) && near(v.lo[1], -23.75, 0.01), `one closed solid ${v.w.toFixed(3)} × ${v.dp.toFixed(3)} × ${v.h.toFixed(3)}, the ridge to the front`);
  const ext = await page.evaluate(() => { const P = window.__gbTris[0].flat().filter((p) => p[1] < -20.751); // its lower edge lies on the wall face itself (y = -20.75)
    const foot = window.__gbTris[0].flat().filter((p) => Math.abs(p[1] + 20.75) < 1e-3 && Math.abs(p[0]) < 37.01 && p[2] > 5 && p[2] < 6.5);
    return { z0: Math.min(...foot.map((p) => p[2])), z1: Math.max(...P.map((p) => p[2])), x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), steep: P.every((p) => -p[1] - 20.75 <= p[2] - 5.75 + 1e-3) }; });
  ok(near(ext.z0, 5.75, 0.01) && near(ext.z1, 10.75, 0.01) && near(ext.x1 - ext.x0, 74, 0.01) && ext.steep, `the ridge is ${(ext.x1 - ext.x0).toFixed(3)} long, from z ${ext.z0.toFixed(3)} to ${ext.z1.toFixed(3)}, underside at 45°`);
  await page.evaluate(() => { document.querySelector('[data-hint-close]')?.click(); document.querySelectorAll('.mc-guide button[aria-label]').forEach((b) => b.click()); window.ccInput.run('camera.extents'); });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, '41-ridge-model.png') });
  await printCheck('ridged bin', false);
  // files: saved here, read back by print_check.py afterwards on the machine that has it
  await page.evaluate(() => { window.ccInput.run('export.print3d'); });
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 });
  for (const k of ['3mf', 'stl']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${k}"]`)]);
    await dl.saveAs(path.join(OUT, `ridge.${k}`));
    if (k === '3mf') { await page.evaluate(() => { window.ccInput.run('export.print3d'); }); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 240000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  console.log('     model triangles ' + v.tris);
  ok(fs.statSync(path.join(OUT, 'ridge.stl')).size === 84 + 50 * v.tris || fs.statSync(path.join(OUT, 'ridge.stl')).size > 1000, 'STL and 3MF saved');
  const u0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0 && await page.evaluate(() => window.modelcraft.model.undoStack.length) === u0 - 1, 'one undo removes the placed bin');
  await clearAll();

  await open({ ...RB, ridgeF: 5, ridgeB: 5, ridgeL: 5, ridgeR: 5 });
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && near(v.w, 89.5, 0.01) && near(v.dp, 47.5, 0.01), `four walls 5: ${v.w.toFixed(2)} × ${v.dp.toFixed(2)}, one closed solid`);
  await printCheck('four ridges', false);
  await open({ kind: 'plate', u: 3, v: 2, plateMode: 'plain', margin: 0, split: false }); await make(); m = await measure();
  let bi = m.solids.findIndex((q) => /bin/i.test(q.name)), pi = m.solids.findIndex((q) => /baseplate/i.test(q.name));
  const s1 = await overlap(bi, pi, 42, 21, -0.1), s2 = await overlap(bi, pi, 84, 63, -0.1), s3 = await overlap(bi, pi, 42.3, 21, -0.1);
  ok(Math.abs(s1) < 0.5 && Math.abs(s2) < 0.5 && s3 > 5, `the ridged bin seated on a 3 × 2 plate does not overlap it (${s1.toFixed(3)}, ${s2.toFixed(3)} mm³; pushed 0.3 sideways ${s3.toFixed(1)})`);
  await clearAll();
  await open({ ...RB, u: 1, n: 3, ridgeF: 5, ridgeB: 5 }); await make(); await open({ ...RB, u: 1, n: 3 }); await make(); m = await measure();
  const st1 = await overlap(1, 0, 0, 0, 21.1);
  ok(m.n === 2 && m.solids[0].dp > 47 && Math.abs(st1) < 0.5, 'a second bin stacked on a ridged bin with a lip seats as before (' + st1.toFixed(3) + ' mm³)');
  await clearAll();

  await open({ ...RB, ridgeF: 2.5 });
  ok(/43 mm × 25\.4/.test(await txt13('line')), 'front 2.5: the reach is 1.5 (43 mm deep): ' + await txt13('line'));
  for (const h of [1, 30]) { await setAll({ ridgeF: h }); const e = await txt13('err'); ok(/2 to 15 mm/.test(e) && await page.isDisabled('[data-g-apply]'), `front ${h} refused: ${e}`); }
  await setAll({ ridgeF: 5, n: 1 });
  let e = await txt13('err');
  ok(/at least 2 units high/.test(e) && await page.isDisabled('[data-g-apply]'), '1 unit high refused: ' + e);
  await setAll({ n: 2 });
  ok(!await txt13('err') && !await page.isDisabled('[data-g-apply]'), '2 units high is made');
  await setAll({ n: 3, label: 'pocket-front', labelText: 'M3' });
  let pc = await txt13('pieces');
  ok(!await txt13('err') && /× 7\.65 mm ×/.test(pc), 'pocket and ridge at the front: the plate is shorter (' + pc + ')');
  await make(); m = await measure();
  const rbin = m.solids.find((q) => /bin/i.test(q.name)), rpl = m.solids.find((q) => /label/i.test(q.name));
  ok(m.n === 2 && rbin.bad === 0 && rpl.bad === 0 && rpl.lo[0] > rbin.hi[0] + 5, 'closed bin and plate, the plate beside the bin');
  const floorZ = await page.evaluate((i) => { const P = window.__gbTris[i].filter((t) => t.every((p) => Math.abs(p[2] - 11.75) < 1e-3 && p[1] < -18)); return P.length; }, m.solids.indexOf(rbin));
  ok(floorZ > 0, 'the pocket floor is at z 11.75 (' + floorZ + ' faces)');
  await printCheck('ridge under a pocket', false);
  await clearAll();
  await open({ ...RB, ridgeR: 8, label: 'pocket-front', labelText: 'M3' }); await make(); m = await measure();
  const rb = m.solids.find((q) => /bin/i.test(q.name)), rp = m.solids.find((q) => /label/i.test(q.name));
  ok(near(rb.hi[0], 44.75, 0.01) && rp.lo[0] > rb.hi[0] + 7.9, 'a right ridge: the label plate stands clear of it (' + (rp.lo[0] - rb.hi[0]).toFixed(2) + ' mm)');
  await clearAll();
  await open({ ...RB, label: 'pocket-front' }); const before = await txt13('pieces');
  await setAll({ label: 'pocket-back' }); const b0 = await txt13('pieces'); await setAll({ ridgeF: 5 });
  ok(await txt13('pieces') === b0 && b0 === before, 'pocket at the back, ridge at the front: the plate is as before (' + b0 + ')');
  await setAll({ n: 2, label: 'pocket-front' });
  e = await txt13('err');
  ok(/label pocket does not fit.*19\.35 mm/.test(e), 'on 2 units the pocket says what height is needed: ' + e);

  // Fit page: the reach
  await setAll({ n: 3, label: 'none', ridgeF: 6 });
  await page.click('[data-g-page="fit"]'); await setAll({ ridgeOut: 5 });
  l = await txt13('line');
  ok(await page.isVisible('[data-g-field="ridgeOut"]') && /× 46\.5 mm ×/.test(l), 'reach 5 on the Fit page: 46.5 deep (' + l + ')');
  await page.click('[data-g-reset]'); await page.waitForTimeout(600);
  ok(await page.inputValue('[data-g-field="ridgeOut"]') === '3 mm' && /× 44\.5 mm ×/.test(await txt13('line')), 'Reset: reach 3, 44.5 deep');
  await page.click('[data-g-page="make"]'); await page.waitForTimeout(600);

  // kept, and old settings
  await setAll({ ridgeF: 5, ridgeB: 4, ridgeL: 3, ridgeR: 2 }); await make(); await clearAll();
  await open();
  const kept = await Promise.all(['ridgeF', 'ridgeB', 'ridgeL', 'ridgeR'].map((k) => page.inputValue(`[data-g-field="${k}"]`)));
  ok(kept.join() === '5 mm,4 mm,3 mm,2 mm', 'closed and opened again: the four heights are back (' + kept.join(', ') + ')');
  await setAll({ kind: 'open', openH: 30 });
  ok(await page.isVisible('[data-g-field="ridgeF"]') && !await txt13('err'), 'open box: the row shows, no error');
  await setAll({ kind: 'plate' });
  ok(!await page.isVisible('[data-g-field="ridgeF"]') && !await page.isVisible('[data-g-row="ridgenote"]'), 'baseplate: no ridge row');
  await cancel();
  await page.evaluate(() => localStorage.setItem('mc.gridbin.v1', JSON.stringify({ kind: 'bin', u: 2, v: 1, n: 3, label: 'shelf' })));
  await open();
  const old = await Promise.all(['ridgeF', 'ridgeB', 'ridgeL', 'ridgeR'].map((k) => page.inputValue(`[data-g-field="${k}"]`)));
  ok(old.join() === '0 mm,0 mm,0 mm,0 mm' && !await txt13('err') && /× 41\.5 mm ×/.test(await txt13('line')) && !await page.isVisible('[data-g-row="ridgenote"]'), 'settings kept before this build: no ridge, no error');
  await setAll({ ridgeF: '' });
  ok(!await txt13('err'), 'an empty field is no ridge');
  await cancel();
  await page.evaluate(() => localStorage.removeItem('mc.gridbin.v1'));
  }
  if (!process.argv.includes('--drawn') && !process.argv.includes('--first')) await newParts();   // --drawn: sections 11 on
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
