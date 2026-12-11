#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-drawing-states.mjs: MW.396 on the page as it ships (/lab/partcraft, headless Chromium): other saved states of an
 * assembly drawn over a drawing view in phantom lines. A box and a lid on a revolute joint; states Shut (0) and Open (100);
 * the assembly stays at Shut. Select the front view, tick Open, the phantom lid appears; save Open again at 60; undo/redo the
 * tick; delete the state; PDF and SVG carry the dashes; save the file text and open it again; the assembly never moved.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-drawing-states.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw396/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
const imp = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await imp('i18n.js'); I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await imp('assembly.js'), P = await imp('part.js'), S = await imp('sketch.js');
const front = { kind: 'base', name: 'front' };
const box = () => { const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 }); return part; };
const asm = A.newAssembly('Toolbox');
const g = A.insertPart(asm, box()), lid = A.insertPart(asm, null, { pid: g.part });
const jt = A.addJoint(asm, 'revolute', { inst: g.id, plane: front }, { inst: lid.id, plane: front });

const h = await startHarness({ ...a, exact: false });
const { page, ctx, ok, pc, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const built = async () => { await pc(() => window.partcraft.asmBuilt()); await wait(250); };
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 40000 }); await wait(150); };
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const pdfOps = (f) => { const b = fs.readFileSync(f); const s = b.indexOf('stream\n') + 7, z = b.indexOf('\nendstream'); const c = b.subarray(s, z); return (b.includes('/FlateDecode') ? zlib.inflateSync(c) : c).toString('latin1'); };
const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const angle = () => pc((j) => window.partcraft.asm.joints.find((x) => x.id === j).angle || 0, jt.id);
const undoCount = () => pc(() => window.partcraft.asmUndoDepth?.() ?? null);
/** the phantom pen's segments (long dash, two short) inside the front view's frame on the sheet */
const phantom = () => page.evaluate(() => {
  const sh = window.partcraft.drawing.sheet, m = sh.maps.front, pen = sh.strokes.filter((q) => q.dash && q.dash.length === 6 && q.dash[0] === 8);
  return { n: pen.reduce((t, q) => t + q.segs.length, 0), box: [m.x, m.y, m.w, m.h] };
});
const lineCount = () => pc(() => window.partcraft.drawing.sheet.strokes.filter((q) => !q.dash).reduce((t, q) => t + q.segs.length, 0));
const rootPanel = async () => { await page.keyboard.press('Escape'); await wait(150); if (!(await page.locator('[data-states-block]').count())) { await page.click('[data-inst="' + g.id + '"]'); await page.keyboard.press('Escape'); await wait(150); } };
const saveState = async (name) => { await rootPanel(); await page.fill('[data-state-name]', name); await page.click('[data-state-save]'); await built(); };
const setAngle = async (v) => { await page.click('[data-joint="' + jt.id + '"]'); await page.fill('[data-joint-value="angle"]', String(v)); await page.dispatchEvent('[data-joint-value="angle"]', 'change'); await built(); };
const stateIds = () => pc(() => (window.partcraft.asm.states || []).map((s) => [s.name, s.id]));

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Toolbox.partcraft-asm.json'), A.toJSON(asm));
  await built();
  console.log('\n== 1. two states, assembly left at Shut');
  await saveState('Shut');
  await setAngle(100); await saveState('Open');
  await setAngle(0); await built();
  const W0 = await world(lid.id);
  ok(JSON.stringify((await stateIds()).map((s) => s[0])) === '["Shut","Open"]' && await angle() === 0, 'states Shut and Open saved, joint back at 0');
  const sid = Object.fromEntries(await stateIds());
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled();
  const base = await lineCount(), before = await phantom();
  ok(before.n === 0, 'no phantom lines before anything is ticked');

  console.log('\n== 2. select the front view, tick Open');
  await page.locator('[data-view-row="front"] button').first().click(); await wait(300);
  ok(await page.locator('[data-view-states="front"] [data-view-state]').count() === 2, 'the panel lists both states under the heading');
  await page.locator('[data-view-state="' + sid.Open + '"] input').check();
  await settled();
  const after = await phantom();
  ok(after.n > 0, 'phantom dash-dot-dot lines are on the sheet: ' + after.n + ' segments');
  ok(await lineCount() === base, 'the view\'s own lines are unchanged (' + base + ')');
  ok(JSON.stringify(await pc(() => window.partcraft.asm.drawing.layout.front.states)) === JSON.stringify([sid.Open]), 'the tick is kept on the view in asm.drawing');
  await shot('mw396-2-phantom');
  ok(JSON.stringify(await world(lid.id)) === JSON.stringify(W0) && await angle() === 0, 'the assembly did not move: lid still shut');

  console.log('\n== 3. Open saved again at 60 degrees');
  const first = await pc(() => JSON.stringify(window.partcraft.drawing.sheet.strokes.filter((q) => q.dash && q.dash[0] === 8).map((q) => q.segs)));
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  await rootPanel();
  await page.click('[role=treeitem][data-state="' + sid.Open + '"]'); await built();
  await setAngle(60); await rootPanel();
  await page.click('[data-state-update]'); await built();
  await setAngle(0); await built();
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled();
  const second = await pc(() => JSON.stringify(window.partcraft.drawing.sheet.strokes.filter((q) => q.dash && q.dash[0] === 8).map((q) => q.segs)));
  ok(second.length > 2 && second !== first, 'the phantom lid is at the new angle: the lines differ');
  ok(await angle() === 0, 'the assembly is back at 0');

  console.log('\n== 4. export: PDF and SVG');
  const pdf = pdfOps(await download(() => tool('dr-pdf')));
  ok(/\[\s*8(\.0+)?\s+1\.5+\s+1\.5+\s+1\.5+\s+1\.5+\s+1\.5+\s*\]/.test(pdf) || /\[8 1\.5 1\.5 1\.5 1\.5 1\.5\]/.test(pdf), 'the PDF carries the phantom dash [8 1.5 1.5 1.5 1.5 1.5]');
  const svg = fs.readFileSync(await download(() => tool('dr-svg')), 'utf8');
  ok(/stroke-dasharray="8[ ,]1\.5[ ,]1\.5[ ,]1\.5[ ,]1\.5[ ,]1\.5"/.test(svg), 'the SVG carries the phantom dash');
  const dwg = await download(() => tool('dr-dxf'));
  ok(/PC_PHANTOM/.test(fs.readFileSync(dwg, 'latin1')), 'the DXF carries the phantom line type');

  console.log('\n== 5. undo and redo the tick');
  await page.locator('[data-view-row="front"] button').first().click().catch(() => {}); await wait(200);
  await page.locator('[data-view-state="' + sid.Open + '"] input').uncheck(); await settled();
  ok((await phantom()).n === 0, 'unticked: no phantom lines');
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await phantom()).n > 0, 'Undo brings the tick back: phantom lines again');
  await page.click('.pc-tools [data-cmd="redo"]'); await settled();
  ok((await phantom()).n === 0, 'Redo takes it off again');
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await phantom()).n > 0, 'Undo once more: ticked');

  console.log('\n== 6. delete the state: the phantom lid is gone, and a line says why');
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  await rootPanel();
  await page.click('[role=treeitem][data-state="' + sid.Open + '"]'); await built();
  await page.click('[data-state-delete]'); await built();
  ok(/no longer shows it in phantom lines/.test(await h.statusText()), 'status: ' + await h.statusText());
  ok(!(await pc(() => window.partcraft.asm.drawing.layout?.front?.states)), 'the tick left the view');
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled();
  ok((await phantom()).n === 0, 'no phantom lines on the sheet');
  await shot('mw396-6-deleted');

  console.log('\n== 7. kept in the saved file');
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  await setAngle(100); await saveState('Open'); await setAngle(0); await built();
  const sid2 = Object.fromEntries(await stateIds());
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled();
  await page.locator('[data-view-row="front"] button').first().click(); await wait(300);
  await page.locator('[data-view-state="' + sid2.Open + '"] input').check(); await settled();
  const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  await pc(() => window.partcraft.leaveDrawing()); await wait(200);
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await built();
  ok(JSON.stringify(await pc(() => window.partcraft.asm.drawing.layout.front.states)) === JSON.stringify([sid2.Open]), 'saved and opened again: the tick is kept');
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled();
  ok((await phantom()).n > 0, 'and the phantom lines are drawn after reopening');
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors: ' + h.problems.join(' | ').slice(0, 300));
} catch (e) { console.log('  FAIL threw: ' + e.message); h.problems.push(e.message); }
await h.finish();
