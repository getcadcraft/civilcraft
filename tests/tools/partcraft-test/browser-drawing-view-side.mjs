#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts
/**
 * browser-drawing-view-side.mjs — 0.16 MW.897 (lab): a view on the wrong side of the view it was taken from gets a mark, a
 * sentence in its panel and Put it back; nothing of it in the files.
 *   node tools/partcraft-test/browser-drawing-view-side.mjs [--state …] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing sheet: a view on the wrong side (MW.897)');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'), S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const { solveSketch } = await import('../../public_html/assets/apps/partcraft/dev/solver.js');
  const bracket = () => {
    const part = P.newPart('Bracket');
    for (const [a, b, depth] of [[[0, 0], [80, 40], 10], [[0, 0], [10, 40], 50]]) {
      const sk = S.newSketch(); S.addRect(sk, a, b); solveSketch(sk);
      const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: f.id, depth });
    }
    return part;
  };
  const openDrawing = async (text, name) => {
    await h.open();
    await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]);
    await built();
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await page.waitForTimeout(500);
  };
  const settle = () => page.waitForTimeout(350);
  const centre = (k) => pc((id) => { const m = window.partcraft.drawing.sheet.maps[id]; return m ? [m.x + m.w / 2, m.y + m.h / 2] : null; }, k);
  const lined = (k) => pc((id) => window.partcraft.drawing.sheet.maps[id].lined, k);
  const layout = () => pc(() => JSON.stringify(window.partcraft.part.drawing.layout || {}));
  const marks = () => page.locator('[data-sheet] svg [data-side-warn]').evaluateAll((l) => l.map((e) => e.dataset.sideWarn).sort().join());
  const panel = async () => (await page.locator('[data-props] [data-side-warn-panel]').count()) ? page.locator('[data-props] [data-side-warn-panel]').textContent() : '';
  const spot = async (k) => {   // the screen point of a view's middle, and screen pixels per sheet mm
    const box = await page.locator(`[data-sheet] svg [data-view="${k}"]`).boundingBox();
    const w = await pc((id) => window.partcraft.drawing.sheet.maps[id].w, k);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, s: box.width / (w + 4) };
  };
  /** Drag view k with the mouse so that its middle goes to the sheet point `to`. */
  const drag = async (k, to) => {
    const from = await centre(k), p = await spot(k);
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move(p.x + (to[0] - from[0]) * p.s, p.y - (to[1] - from[1]) * p.s, { steps: 6 });
    await page.mouse.up(); await settle();
  };
  const select = async (k) => { const p = await spot(k); await page.mouse.click(p.x, p.y); await settle(); };
  const done = async () => { if (await page.locator('[data-props] [data-draw="view-done"]').count()) { await page.click('[data-props] [data-draw="view-done"]'); await settle(); } };
  const lineOff = async (k) => { await select(k); await page.selectOption('[data-props] [data-draw="line-up"]', ''); await settle(); };
  const undo = async () => { await page.locator('[data-sheet] svg').focus(); await page.keyboard.press('Control+z'); await settle(); };

  const part = bracket();
  part.drawing = { section: null, detail: null, notes: [], sheet: 'a1', scale: 1, layout: { front: { at: [360, 290] }, right: { at: [490, 290] }, top: { at: [360, 400] } } };
  await openDrawing(P.toJSON(part), 'Bracket.partcraft.json');
  ok(await marks() === '', 'third angle, views in their places: no mark');

  // 1. the right view, Line up off, left of Front, and back
  const f = await centre('front'), r0 = await centre('right');
  await lineOff('right');
  ok(await marks() === '' && await panel() === '', '1: Line up off alone warns nothing');
  await drag('right', [f[0] - 150, f[1]]);
  ok((await centre('right'))[0] < f[0], '1: the right view now stands left of Front');
  const said = await panel();
  ok(await marks() === 'right' && /taken from the right of Front view; in third angle it belongs to the right of it/.test(said), '1: the mark and the sentence appear: ' + said);
  await shot('view-side-right');
  await drag('right', [f[0] + 200, f[1] + 30]);
  ok(await marks() === '' && await panel() === '' && !(await lined('right')), '1: back on the right, still not lined up: the warning goes');

  // 3. Put it back
  await drag('right', [f[0] - 150, f[1] + 40]);
  const dragged = await centre('right'), before = await layout();
  await page.click('[data-props] [data-draw="view-put-back"]'); await settle();
  const back = await centre('right');
  ok(back[0] > f[0] && Math.abs(back[1] - f[1]) < 0.01 && await lined('right') && await marks() === '' && await panel() === '', '3: Put it back: on the projection line, right of Front, no warning ' + JSON.stringify([f, back]));
  ok(await page.locator('[data-props] [data-draw="line-up"]').inputValue() === 'fold', '3: Line up is on');
  await shot('view-side-put-back');
  await undo();
  const again = await centre('right');
  ok(Math.hypot(again[0] - dragged[0], again[1] - dragged[1]) < 0.01 && await layout() === before && await marks() === 'right', '3: one Undo brings the dragged place back');

  // 6. export: nothing of the mark in PDF, SVG or DXF
  await done();
  ok((await page.locator('[data-props]').textContent()).includes('Right view: This view is taken from the right of Front view'), 'the sheet panel has one line for it');
  const download = async (click, name) => { const dl = page.waitForEvent('download'); await click(); const p = path.join(h.OUT, name); await (await dl).saveAs(p); return p; };
  const pdfFile = await download(() => page.click('[data-props] button:has-text("Export PDF")'), 'view-side.pdf');
  const zlib = await import('node:zlib');
  const pdf = fs.readFileSync(pdfFile), from = pdf.indexOf('stream\n') + 7, raw = pdf.subarray(from, pdf.indexOf('\nendstream'));
  const content = (raw[0] === 0x78 ? zlib.inflateSync(raw) : raw).toString('latin1');
  ok(content.length > 1000 && !/belongs|0\.96\d* 0\.6\d* 0\.0\d* (rg|RG)/.test(content), '5: the PDF carries no mark');
  for (const fmt of ['svg', 'dxf']) {
    const text = fs.readFileSync(await download(() => page.click(`[data-sheet-format="${fmt}"]`), 'view-side.' + fmt), 'utf8');
    ok(text.length > 500 && !/belongs|side-?warn|f59e0b/i.test(text), '5: the ' + fmt.toUpperCase() + ' carries no mark');
  }

  // 6. save and reopen
  const saved = fs.readFileSync(await download(() => pc(() => document.querySelector('[data-cmd="save"]')?.click()), 'view-side.partcraft.json'), 'utf8');
  const keys = [...new Set(Object.values(JSON.parse(saved).drawing.layout).flatMap((l) => Object.keys(l)))].sort().join();
  ok(!/sidewarn|wrongside|belongs/i.test(saved) && /^(at|at,free)$/.test(keys), '6: nothing new is written: ' + keys);
  await openDrawing(saved, 'view-side.partcraft.json');
  ok(await marks() === 'right', '6: reopened, the warning is worked out again');

  // 2. the top view below Front, then first angle
  await select('right'); await page.click('[data-props] [data-draw="view-put-back"]'); await settle(); await done();
  await lineOff('top');
  await drag('top', [f[0], f[1] - 150]);
  ok(await marks() === 'top' && /taken from above Front view; in third angle it belongs above it/.test(await panel()), '2: the top view below Front: ' + await marks() + ' | ' + await panel());
  await shot('view-side-top');
  await done();
  await page.selectOption('[data-props] [data-draw="projection"]', 'first'); await page.waitForTimeout(700);
  const t1 = await centre('top'), f1 = await centre('front'), r1 = await centre('right');
  ok(await marks() === '' && t1[1] < f1[1] && r1[0] < f1[0], '2: first angle places the views again, no warning left ' + JSON.stringify([f1, t1, r1]));
  await shot('view-side-first');
  await lineOff('right');
  await drag('right', [f1[0] + 220, f1[1] + 60]);
  ok(await marks() === 'right' && /taken from the right of Front view; in first angle it belongs to the left of it/.test(await panel()), '2: in first angle the other side is the wrong one: ' + await panel());
  await done();

  // 4. a second generation: taken from the right view, on the wrong side of it
  const p2 = bracket();
  p2.drawing = { section: null, detail: null, notes: [], sheet: 'a1', scale: 1, layout: { front: { at: [250, 290] }, right: { at: [400, 290] }, top: { at: [250, 400] } } };
  await openDrawing(P.toJSON(p2), 'Bracket2.partcraft.json');
  await select('right');
  await page.selectOption('[data-props] [data-draw="projected"]', 'right'); await page.waitForTimeout(900);
  const q = await pc(() => window.partcraft.part.drawing.views.find((v) => v.type === 'proj').id);
  await done();
  ok(await marks() === '', '4: the view projected from the right view starts without a warning');
  const rr = await centre('right'), ff = await centre('front');
  await lineOff(q);
  await drag(q, [(ff[0] + rr[0]) / 2, rr[1] + 110]);
  ok(await marks() === q && (await centre(q))[0] > ff[0] && /of Right view; in third angle/.test(await panel()), '4: left of the right view, right of Front: found against its parent: ' + await panel());
  await shot('view-side-second');
  await done();

  // 5. a section, a detail and a free view dragged anywhere
  const p3 = bracket();
  p3.drawing = { section: { of: 'front' }, detail: { of: 'front', at: [5, 5], r: 6, scale: 2 }, notes: [], sheet: 'a1', scale: 1,
    views: [{ id: 'v1', type: 'standard', std: 'free', frame: { right: [1, 0, 0], up: [0, 1, 0], dir: [0, 0, 1] } }],
    layout: { front: { at: [420, 290] }, right: { at: [540, 290] }, top: { at: [420, 420] }, section: { at: [640, 420] }, detail: { at: [640, 200] }, v1: { at: [540, 420] } } };
  await openDrawing(P.toJSON(p3), 'Bracket3.partcraft.json');
  for (const [k, x, y] of [['section', 100, 130], ['detail', 100, 450], ['v1', 220, 130]]) {
    const was = await centre(k);
    ok(!!was, '5: the sheet has ' + k);
    if (!was) continue;
    await drag(k, [x, y]);
    const now = await centre(k);
    ok(Math.hypot(now[0] - was[0], now[1] - was[1]) > 100 && await panel() === '' && await marks() === '', '5: ' + k + ' dragged far off gives no warning ' + JSON.stringify([was, now, await panel()]));
  }
  ok(await marks() === '', '5: and no mark on the sheet');
  await shot('view-side-left-out');

  const app = h.problems.filter((x) => !/status of 429|Too Many Requests/.test(x));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
