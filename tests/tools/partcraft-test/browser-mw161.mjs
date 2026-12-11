#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw161.mjs — 0.14 MW.161 (tangent edges in drawing views) in the lab: https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the shipped mesh kernel). A block with two rounded edges: as opened no lines; Tangent edges Thin / Not drawn for the
 * front view / Like other edges; the PDF; the radius changed; save and open again; the DWG of the variant pack opened in
 * /lab/cadcraft; a plain block and an imported STL. --exact: the same sheet from the exact kernel (test-only OpenCascade).
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw161.mjs [--exact] [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXACT = process.argv.includes('--exact');
const TMP = path.join(REPO, 'tmp/mw161/browser'); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw161/shots');
const h = await startHarness({ ...a, exact: EXACT });
const { page, ok, pc, built, shot, tool } = h;
const appProblems = () => h.problems.filter((p) => !/status of 429/.test(p));
const wait = (ms = 250) => page.waitForTimeout(ms);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 40000 }); };
const pick = async (name, value) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, value); await settled(); };
const download = async (fn, as) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, as || d.suggestedFilename()); await d.saveAs(f); return f; };
const pdfOps = (f) => { const b = fs.readFileSync(f); const s = b.indexOf('stream\n') + 7, z = b.indexOf('\nendstream'); const c = b.subarray(s, z); return (b.includes('/FlateDecode') ? zlib.inflateSync(c) : c).toString('latin1'); };
const DASH = '[8 1.5 1.5 1.5 1.5 1.5] 0 d';
/** The length (paper mm) of the phantom pen, and of the visible pen, inside each view's outline. */
const inViews = () => pc(() => {
  const sh = window.partcraft.drawing.sheet, out = {};
  const inside = (m, g) => [[g[0], g[1]], [g[2], g[3]]].every(([x, y]) => x >= m.x - 0.01 && x <= m.x + m.w + 0.01 && y >= m.y - 0.01 && y <= m.y + m.h + 0.01);
  const pen = sh.strokes.find((s) => s.tangent);
  for (const id of Object.keys(sh.maps)) {
    const m = sh.maps[id];
    const sum = (segs) => (segs || []).filter((g) => inside(m, g)).reduce((s, g) => s + Math.hypot(g[2] - g[0], g[3] - g[1]), 0);
    out[id] = { thin: +(sum(pen?.segs) / m.s).toFixed(2), solid: +(sum(sh.strokes[0].segs) / m.s).toFixed(2) };
  }
  return out;
});
const svgPen = () => page.evaluate(() => { const p = document.querySelector('[data-sheet] svg path[data-pen="tangent"]'); return p ? { dash: p.getAttribute('stroke-dasharray'), w: p.getAttribute('stroke-width') } : null; });
const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json); await built(); if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };
const propsTab = async () => { await page.evaluate(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150); };
const openSheet = async () => { await propsTab(); await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled(); };
const leave = async () => { await pc(() => window.partcraft.leaveDrawing()); await wait(200); };
const selectView = async (id) => {
  await page.click(`[data-props] [data-view-row="${id}"] button`); await settled();
};
const done = async () => { await page.click('[data-props] [data-draw="view-done"]'); await settled(); };
const none = () => page.locator('[data-props] [data-tangent-none]').count();

try {
  console.log(`\n== MW.161: tangent edges in drawing views (${EXACT ? 'exact kernel, test-only' : 'shipped mesh kernel'})`);
  // a 100 × 50 × 20 block, its two long top edges rounded R5; one configuration so the variant pack can be made
  const json = await pc(async () => {
    const { P, S } = window.partcraft; const part = P.newPart('Block'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    await window.partcraft.openText(P.toJSON(part), 'Block.partcraft.json'); await window.partcraft.built();
    const r = window.partcraft.regen;
    const edges = r.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - 20) < 1e-3 && Math.abs(e.b[1] - 20) < 1e-3 && Math.abs(e.a[0] - e.b[0]) > 50).map((e) => ({ faces: e.faces, at: e.at }));
    P.addFeature(part, 'fillet', { edges, r: 5 });
    part.params = { vars: [{ name: 'len', expr: '100' }], links: [] };
    part.configs = { rows: [{ name: 'One', values: { len: 100 } }], active: null };
    return P.toJSON(part);
  });
  await openPart(json);
  await openSheet();

  // 1. as opened
  ok(await pc(() => window.partcraft.drawing.data.tangents === true), 'the views know the part has tangent edges');
  ok(await page.inputValue('[data-props] [data-draw="tangent"]') === '' && !(await svgPen()), 'as opened: Tangent edges reads Not drawn and no line is added');
  const base = await inViews();
  const pdf0 = pdfOps(await download(() => tool('dr-pdf'), 'as-opened.pdf'));
  ok(!pdf0.includes(DASH) && !/"tangent"/.test(await pc(() => window.partcraft.P.toJSON(window.partcraft.part))), 'the PDF has no phantom line and the part file has no new field');
  await shot('1-as-opened');

  // 2. thin
  await pick('tangent', 'thin');
  const thin = await inViews(), p = await svgPen();
  ok(p && p.dash === '8 1.5 1.5 1.5 1.5 1.5' && Number(p.w) === 0.18, 'Thin: a thin dash-dot-dot pen on the sheet ' + JSON.stringify(p));
  ok(Math.abs(thin.front.thin - 100) < 0.05 && Math.abs(thin.top.thin - 200) < 0.05 && thin.right.thin === 0, `front one line (${thin.front.thin}), top two (${thin.top.thin}), right none (seen end-on)`);
  ok(Math.abs(thin.iso.thin - 3 * 100 * Math.sqrt(2 / 3)) < 0.5, `isometric: three lines seen, the one behind the back round hidden (${thin.iso.thin} of 3 × 81.65)`);
  await shot('2-thin');

  // 3. one view its own way
  await selectView('front');
  ok(await page.inputValue('[data-props] [data-draw="view-tangent"]') === '', 'the front view starts at As the sheet');
  const labels = await page.locator('[data-props] [data-draw="view-tangent"] option').allTextContents();
  ok(labels.join('|') === 'As the sheet|Not drawn|Thin|Like other edges', 'its choices: ' + labels.join(', '));
  await pick('view-tangent', 'off');
  const f = await inViews();
  ok(f.front.thin === 0 && f.top.thin === thin.top.thin && f.iso.thin === thin.iso.thin, 'front Not drawn: only that view loses them ' + JSON.stringify([f.front.thin, f.top.thin, f.iso.thin]));
  await shot('3-front-off');
  await done();

  // 4. like other edges (the front view still says Not drawn)
  await pick('tangent', 'on');
  const on = await inViews();
  ok(!(await svgPen()) && Math.abs(on.top.solid - base.top.solid - 200) < 0.05 && Math.abs(on.iso.solid - base.iso.solid - thin.iso.thin) < 0.05 && Math.abs(on.front.solid - base.front.solid) < 1e-6, `Like other edges: solid in the visible pen (top +${(on.top.solid - base.top.solid).toFixed(2)}), the front view still without`);
  await shot('4-like-edges');
  await page.keyboard.press('Control+z'); await wait(400); await settled();
  ok((await pc(() => window.partcraft.part.drawing.tangent)) === 'thin', 'Undo goes back to Thin');

  // 5. PDF
  const pdf1 = pdfOps(await download(() => tool('dr-pdf'), 'thin.pdf'));
  ok(pdf1.includes(DASH), 'the PDF has the phantom pen');

  // 7. save, open again
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await leave(); await openPart(saved); await openSheet();
  const again = await inViews();
  ok(await page.inputValue('[data-props] [data-draw="tangent"]') === 'thin' && again.front.thin === 0 && again.top.thin === thin.top.thin, 'saved and opened again: Thin for the sheet, front view without');

  // the DWG: Parameters › Variant pack, then open it in CadCraft
  await leave();
  await page.click('#pc-tab-params');
  await page.click('[data-variant-pack-open]');
  await page.waitForSelector('dialog [data-variant-pack]');
  const zip = await download(() => page.click('dialog button[data-key="make"]'), 'variants.zip');
  await page.keyboard.press('Escape'); await wait(200);
  execFileSync('unzip', ['-o', '-q', zip, 'One.dwg', '-d', TMP]);

  // the radius changed: the lines follow
  const r8 = JSON.parse(saved); r8.features.find((x) => x.type === 'fillet').r = 8;
  await openPart(JSON.stringify(r8)); await openSheet();
  const at = await pc(() => { const v = window.partcraft.drawing.data.views.top.tangent; return [...new Set(v.map((g) => g[1].toFixed(2)))].sort(); });
  ok(JSON.stringify(at) === JSON.stringify(['42.00', '8.00']), 'radius 8: the lines in the top view move to ' + at.join(' and '));
  await shot('7-radius-8');
  await leave();

  // 6. a plain block, an imported STL
  const plain = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('Plain'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 }); part.drawing = { section: null, detail: null, notes: [], tangent: 'thin' }; return P.toJSON(part); });
  await openPart(plain); await openSheet();
  ok(!(await svgPen()) && (await none()) === 1, 'a block with no rounds: no lines, the sheet panel says there are none');
  await selectView('iso');
  ok((await none()) === 1 && /This part has no tangent edges to draw\./.test(await page.textContent('[data-props]')), 'and so does the view\'s panel');
  await shot('6-plain');
  await done(); await leave();

  if (!EXACT) {   // the STL step is for the shipped kernel
  const stl = await (async () => {
    const K = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/kernel.js'));
    const P = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/part.js'));
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    const m = K.regenerate(P.readPart(saved), M).mesh;
    const out = ['solid r'];
    for (let t = 0; t < m.indices.length; t += 3) { out.push('facet normal 0 0 0', 'outer loop'); for (let k = 0; k < 3; k++) { const i = m.indices[t + k] * 3; out.push(`vertex ${m.positions[i]} ${-m.positions[i + 2]} ${m.positions[i + 1]}`); } out.push('endloop', 'endfacet'); }
    out.push('endsolid r');
    const f = path.join(TMP, 'rounded.stl'); fs.writeFileSync(f, out.join('\n')); return f;
  })();
  await pc(() => { const { P } = window.partcraft; return window.partcraft.openText(P.toJSON(P.newPart('Imported')), 'Imported.partcraft.json'); });
  await built();
  await page.setInputFiles('[data-file]', stl);
  await wait(1500);
  if (await page.locator('dialog[open] button.is-primary').count()) await page.click('dialog[open] button.is-primary');
  await page.waitForFunction(() => window.partcraft.part.features.some((x) => x.type === 'import') && window.partcraft.regen?.mesh, null, { timeout: 40000 });
  await built(); await openSheet();
  await pick('tangent', 'thin');
  ok(!(await svgPen()) && (await none()) === 1 && !(await pc(() => window.partcraft.drawing.data.tangents)), 'the same shape imported as STL: no lines, the panel says there are none');
  await shot('6-stl');
  await leave();

  }

  // the DWG in CadCraft
  await page.goto(h.BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft, null, { timeout: 30000 });
  await page.setInputFiles('[data-file]', path.join(TMP, 'One.dwg'));
  await page.waitForFunction(() => [...window.cadcraft.doc.model.values()].length > 20, null, { timeout: 30000 });
  await wait(1200);
  const cad = await pc(() => { const d = window.cadcraft.doc; const all = [...d.model.values()]; const t = all.filter((e) => /PC_PHANTOM/i.test(String(e.lt || e.linetype || ''))); return { all: all.length, phantom: t.length, layers: [...new Set(t.map((e) => e.layer))], types: [...new Set(t.map((e) => e.type))] }; });
  ok(cad.phantom > 0, 'CadCraft opens the DWG with the tangent lines on ' + JSON.stringify(cad));
  await page.evaluate(() => window.cadcraft.host.zoomExtents?.()); await wait(600);
  await shot('5-cadcraft');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
