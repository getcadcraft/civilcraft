#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-sheet-grid.mjs — 0.15 MW.737 (lab): a drawing sheet's snap grid, Duplicate sheet, box selection and paste into
 * another part, a saved view in Add view, and near/far side dimensions.
 *   node tools/partcraft-test/browser-drawing-sheet-grid.mjs [--state …] [--out dir]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');

async function platePart() {
  const pc = (f) => import(pathToFileURL(DEV + f).href);
  const P = await pc('part.js'), S = await pc('sketch.js'), { solveSketch } = await pc('solver.js');
  const part = P.newPart('Plate'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [120, 80]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const hs = S.newSketch(); S.addPoint(hs, 30, 30); solveSketch(hs);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hs });
  P.addFeature(part, 'hole', { sketch: s2.id, d: 10, through: true });
  return P.toJSON(part);
}
async function boxPart() {
  const pc = (f) => import(pathToFileURL(DEV + f).href);
  const P = await pc('part.js'), S = await pc('sketch.js'), { solveSketch } = await pc('solver.js');
  const part = P.newPart('Other'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [60, 40]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 15 });
  return P.toJSON(part);
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const settled = async () => { await page.waitForTimeout(600); await pc(() => window.partcraft.built()); await page.waitForTimeout(400); };
  const design = async () => { if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); } };
  const openDrawing = async () => {
    // by the command itself: how far along the toolbar the Drawing button sits depends on the window's width
    await pc(() => document.querySelector('.pc-tools [data-cmd="drawing"]').click());
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await settled();
  };
  const openPart = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await design(); };
  const D = () => pc(() => window.partcraft.part.drawing || {});
  const maps = () => pc(() => Object.fromEntries(Object.values(window.partcraft.drawing.sheet.maps).map((m) => [m.id, { x: m.x, y: m.y, w: m.w, h: m.h, basis: m.basis }])));
  const dimTexts = () => pc(() => window.partcraft.drawing.sheet.dims.map((d) => d.text));
  const screen = (p) => page.evaluate(([x, y]) => { const g = document.querySelector('[data-sheet] svg g[transform^="matrix"]'), m = g.getScreenCTM(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; }, p);
  const onSheet = async (p) => screen(p);
  const dragSheet = async (a, b) => { const A = await screen(a), B = await screen(b); await page.mouse.move(...A); await page.mouse.down(); await page.mouse.move(...B, { steps: 10 }); await page.mouse.up(); await settled(); };
  const menu = async (which, cmd) => { await page.click(`[data-${which}-menu] > summary`); await page.click(`[data-${which}-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(250); };
  const undo = async () => { await page.keyboard.press('Control+z'); await settled(); };
  // Escape only while there is something to let go: with nothing selected and no tool it leaves the drawing
  const esc = async () => {
    for (let i = 0; i < 3; i++) {
      if (!await pc(() => { const d = window.partcraft.drawing; return window.partcraft.mode === 'drawing' && !!(d.tool || d.sel || d.view); })) return;
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    }
  };
  const exportPdf = async (name) => {
    const dl = page.waitForEvent('download');
    await page.click('[data-props] button:has-text("Export PDF")');
    const file = path.join(h.OUT, name); await (await dl).saveAs(file);
    return fs.readFileSync(file, 'latin1').replace(/\/(CreationDate|ModDate)\s*\([^)]*\)/g, '').replace(/\/ID\s*\[[^\]]*\]/g, '')
      .replace(/\/Subject\s*\(CCSTAMP[^)]*\)/g, '');   // the export stamp holds the time of the export
  };

  const plate = await platePart(), other = await boxPart();
  console.log('\n== drawing sheet: grid, duplicate, box, saved view, near/far (MW.737)');
  await openPart(plate, 'Plate.partcraft.json');

  // 4 (first, in 3D): save the isometric view under a name
  const stage = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: c.x, y: c.y, w: c.width, h: c.height }; });
  const [cx, cy] = [stage.x + stage.w * 0.75, stage.y + stage.h * 0.6];
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 260, cy + 10, { steps: 16 }); await page.mouse.up();   // round to the back
  await page.waitForTimeout(700);
  const cube0 = await pc(() => window.partcraft.cubeView());
  await pc(() => document.querySelector('[data-cmd="view-save"]').click());
  await page.fill('dialog[open] [data-view-name]', 'Iso back');
  await page.click('dialog[open] button[data-key="ok"]');
  await page.waitForTimeout(400);
  const saved = await pc(() => window.partcraft.part.savedViews || []);
  ok(saved.length === 1 && saved[0].name === 'Iso back', 'the 3D view is saved as "Iso back"');

  await openDrawing();
  const plain = await exportPdf('plain.pdf');

  // 1. grid
  await esc();
  await page.check('[data-props] [data-draw="grid-on"]'); await settled();
  await page.fill('[data-props] [data-draw="grid-step"]', '10'); await page.press('[data-props] [data-draw="grid-step"]', 'Enter'); await settled();
  ok((await D()).grid?.step === 10, 'Snap to grid on, spacing 10 mm');
  ok(await page.locator('[data-sheet] svg path.pc-sheet-grid').count() === 1, 'the grid shows on screen');
  const onGrid = (v) => Math.abs(v / 10 - Math.round(v / 10)) < 1e-6;
  const center = (m) => [m.x + m.w / 2, m.y + m.h / 2];
  let m = await maps();
  const c0 = center(m.iso);
  await dragSheet(c0, [c0[0] - 23.7, c0[1] - 6.3]);
  let c1 = center((await maps()).iso);
  ok(onGrid(c1[0]) && onGrid(c1[1]) && Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 5, 'a dragged view lands on the grid (' + c1.map((x) => x.toFixed(3)) + ')');
  await dragSheet(c1, [c1[0] + 3, c1[1] + 2]);
  const c2 = center((await maps()).iso);
  ok(Math.abs(c2[0] - c1[0]) < 1e-6 && Math.abs(c2[1] - c1[1]) < 1e-6, 'a drag under half a step does not move it');
  await dragSheet(c1, [c1[0] + 8, c1[1]]);
  const c3 = center((await maps()).iso);
  ok(Math.abs(c3[0] - c1[0] - 10) < 1e-6, 'a drag of 8 mm moves it one step (' + (c3[0] - c1[0]).toFixed(3) + ')');
  await shot('mw737-grid');
  await esc();
  await undo(); await undo();   // the two moves
  const gridded = await exportPdf('grid.pdf');
  await page.uncheck('[data-props] [data-draw="grid-on"]'); await settled();
  const ungridded = await exportPdf('nogrid.pdf');
  ok(gridded === ungridded && gridded.length > 1000, 'the PDF is the same with the grid on and off (' + gridded.length + ' bytes, plain first export ' + plain.length + ')');

  // 5. plate with hole: edge to hole
  const tb = (await maps()).top;
  const pts = await pc(() => { const s = window.partcraft.drawing.sheet, m = s.maps.top; return { hole: m.toSheet(...m.project([30, 20, -30])), x: m.x, y: m.y, w: m.w, h: m.h }; });
  const circlePick = await pc(async () => {
    const A = await import('/assets/apps/partcraft/dev/drawing-anchors.js'), PC = window.partcraft, m = PC.drawing.sheet.maps.top;
    const ix = A.anchorIndex(PC.regen), cands = A.viewCandidates(ix, m.basis);
    const holeEdge = ix.edges.find((e) => e.type === 'circle');
    const o = m.project(holeEdge.circ.c), r = holeEdge.circ.r;
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8 + 0.2, uv = [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)]; if (A.pickAnchor(cands, uv, 1 / m.s, ['point', 'circle', 'line'])?.type === 'circle') return { at: m.toSheet(...uv), o: m.toSheet(...o), r: r * m.s, s: m.s }; }
    return null;
  });
  ok(!!circlePick, 'the hole is found on the top view');
  const edgeAt = [pts.x, pts.y + pts.h * 0.8];
  await menu('dims', 'dr-dimaligned');
  await page.mouse.click(...await onSheet(edgeAt)); await page.waitForTimeout(200);
  await page.mouse.click(...await onSheet(circlePick.at)); await page.waitForTimeout(200);
  await page.mouse.click(...await onSheet([(pts.x + circlePick.o[0]) / 2, pts.y + pts.h + 9])); await settled();
  await esc();
  let dims = (await D()).dims || [];
  if (dims.length !== 1) console.log('    status: ' + await h.statusText());
  ok(dims.length === 1, 'a dimension from the edge to the hole is placed');
  const select = async () => {
    const box = await pc(() => window.partcraft.drawing.sheet.dims[0].box);
    await page.mouse.click(...await onSheet([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2])); await page.waitForTimeout(300);
  };
  await select();
  ok(await page.locator('[data-props] [data-dim="side"]').count() === 1, 'its panel offers "Measure to"');
  const num = (s) => parseFloat(String(s).replace(',', '.').replace(/[^0-9.]/g, ''));
  const centre = num((await dimTexts())[0]);
  await page.selectOption('[data-props] [data-dim="side"]', 'near'); await settled();
  const near = num((await dimTexts())[0]);
  await shot('mw737-near');
  await select();
  await page.selectOption('[data-props] [data-dim="side"]', 'far'); await settled();
  const far = num((await dimTexts())[0]);
  ok(Math.abs(centre - 30) < 1e-6 && Math.abs(near - 25) < 1e-6 && Math.abs(far - 35) < 1e-6, 'center ' + centre + ', near ' + near + ', far ' + far);
  // the hole made bigger, then back to the drawing
  await esc();
  await pc(() => window.partcraft.leaveDrawing()); await settled();
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId); await page.waitForTimeout(400);
  const field = page.locator(`[data-props] [data-param-key="${holeId}.d"]`);
  if (await field.count()) { await field.fill('16'); await field.press('Enter'); }
  else { console.log('    (no diameter field, changed through commit)'); await pc((id) => window.partcraft.commit('hole', () => { window.partcraft.part.features.find((f) => f.id === id).d = 16; }), holeId); }
  await settled();
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).d === 16, holeId), 'the hole is 16 mm now');
  await openDrawing();
  const farBig = num((await dimTexts())[0]);
  await select();
  await page.selectOption('[data-props] [data-dim="side"]', 'near'); await settled();
  const nearBig = num((await dimTexts())[0]);
  ok(Math.abs(farBig - 38) < 1e-6 && Math.abs(nearBig - 22) < 1e-6, 'after that, far ' + farBig + ' and near ' + nearBig);
  await esc();

  // 4. add the saved view
  const options = await page.locator('[data-props] [data-draw="add-view"] option').evaluateAll((l) => l.map((o) => [o.value, o.textContent]));
  const named = options.find(([v]) => v.startsWith('named:'));
  ok(named && named[1].includes('Iso back'), 'Add a view lists "Iso back"');
  await page.selectOption('[data-props] [data-draw="add-view"]', named[0]); await settled();
  const free = ((await D()).views || []).find((v) => v.std === 'free');
  const fromCube = (v) => [v[0], v[2], -v[1]];
  const off = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
  ok(free && off(free.frame.dir, fromCube(cube0.dir).map((x) => -x)) < 1e-6 && off(free.frame.up, fromCube(cube0.up)) < 1e-6, 'the sheet view looks as the saved 3D view does');
  await shot('mw737-saved-view');

  // 2. duplicate a sheet holding a front view, a section and dimensions
  await esc();
  await menu('drawing', 'dr-section');
  let fm = (await maps()).front;
  await page.mouse.click(...await onSheet([fm.x + fm.w / 2, fm.y - 2])); await page.waitForTimeout(200);
  await page.mouse.click(...await onSheet([fm.x + fm.w / 2, fm.y + fm.h + 2])); await page.waitForTimeout(200);
  await settled();
  await esc();
  let dr = await D();
  const section = (dr.views || []).find((v) => v.type === 'section');
  if (!section) console.log('    status: ' + await h.statusText());
  ok(!!section, 'a section of the front view is added');
  await shot('mw737-before-duplicate');
  const sizes = async () => Object.values(await maps()).map((v) => v.w.toFixed(2) + ' x ' + v.h.toFixed(2)).sort().join(', ');
  const wasSizes = await sizes();
  const count = (d) => ({ sheets: (d.sheets || []).length, views: (d.views || []).length, dims: (d.dims || []).length });
  const was = count(dr), wasJson = JSON.stringify(dr);
  await page.click('[data-props] [data-draw="sheet-duplicate"]'); await settled();
  dr = await D();
  const now = count(dr);
  ok(now.sheets === was.sheets + 1 && now.dims === was.dims * 2 && now.views > was.views, 'Duplicate sheet: ' + JSON.stringify(was) + ' → ' + JSON.stringify(now));
  await shot('mw737-duplicate');
  const copyTexts = await dimTexts(), copyMaps = await maps(), nowSizes = await sizes();
  ok(nowSizes === wasSizes, 'every view of the copy is drawn at its original size, reduced ones too' + (nowSizes === wasSizes ? '' : ': ' + wasSizes + ' / ' + nowSizes));
  const copied = (dr.views || []).filter((v) => v.type === 'section');
  ok(copied.length === 2 && copied.some((v) => v.id !== section?.id && v.of !== section?.of && copyMaps[v.of] && copyMaps[v.id]), 'the copied section belongs to the copied front view (' + copied.map((v) => v.id + ' of ' + v.of) + ')');
  ok(copyTexts.length === was.dims && Object.keys(copyMaps).length >= 4, 'the copy shows its views and dimensions (' + Object.keys(copyMaps) + ')');
  // the part changes: both sheets follow
  await pc(() => window.partcraft.leaveDrawing()); await settled();
  await pc((id) => window.partcraft.commit('hole', () => { window.partcraft.part.features.find((f) => f.id === id).d = 12; }), holeId); await settled();
  await openDrawing();
  const sheetIds = await page.locator('[data-props] [data-draw="sheet-pick"] option').evaluateAll((l) => l.map((o) => o.value));
  const figures = [];
  for (const id of sheetIds) { await page.selectOption('[data-props] [data-draw="sheet-pick"]', id); await settled(); figures.push(await dimTexts()); }
  ok(figures.length === 2 && num(figures[0][0]) === 24 && num(figures[1][0]) === 24, 'the part changed: both sheets show the new figure (' + JSON.stringify(figures) + ')');
  await pc(() => window.partcraft.undoRedo(true)); await settled();   // the hole back
  await pc(() => window.partcraft.undoRedo(true)); await settled();   // the duplicate back
  dr = await D();
  ok(count(dr).sheets === was.sheets && count(dr).views === was.views && count(dr).dims === was.dims, 'Undo removes the copy' + (JSON.stringify(dr) === wasJson ? ' exactly' : ''));

  // 3. three notes, a box over them, Duplicate, another part, Paste
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet);
  const sheetSize = await pc(() => ({ w: window.partcraft.drawing.sheet.w || window.partcraft.drawing.sheet.W }));
  const spots = [[25, 40], [25, 30], [25, 20]];
  for (const p of spots) { await menu('annot', 'dr-note'); await page.mouse.click(...await onSheet(p)); await settled(); await esc(); }
  const notes = () => pc(() => (window.partcraft.part.drawing?.items || []).filter((q) => q.kind === 'note').map((q) => ({ id: q.id, at: q.at, s: q.s })));
  ok((await notes()).length === 3, 'three notes are placed (sheet ' + sheetSize.w + ')');
  await dragSheet([10, 52], [75, 12]);
  const sel = await pc(() => [window.partcraft.drawing.sel, ...(window.partcraft.drawing.also || [])].filter(Boolean));
  ok(sel.length === 3, 'a box dragged over them selects the three (' + sel + ')');
  await shot('mw737-box');
  await page.click('[data-props] [data-item-duplicate]'); await settled();
  ok((await notes()).length === 6, 'Duplicate acts on all of them');
  await undo();
  ok((await notes()).length === 3, 'one Undo takes the copies back');
  await openPart(other, 'Other.partcraft.json');
  await openDrawing();
  ok((await notes()).length === 0, 'the other part has no notes');
  await menu('annot', 'dr-paste'); await settled();
  const pasted = await notes();
  if (pasted.length !== 3) console.log('    status: ' + await h.statusText());
  ok(pasted.length === 3, 'Paste brings the three notes into the other part');
  await shot('mw737-pasted');

  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  console.log('    rate-limit (429) console lines set aside: ' + (h.problems.length - app.length));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: process.env.PC_EXACT === '1' });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
