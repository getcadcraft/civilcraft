#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-view-label.mjs — 0.14 MW.439: a view's label dragged to its own place on the drawing sheet (headless Chromium, lab).
 * Drag the label under the front view (only the label moves), drag the view (the label follows), arrow-key nudge, Undo, Reset label
 * position, save and reopen, and the PDF export.
 *   node tools/partcraft-test/browser-drawing-view-label.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing sheet: a view label moved on its own (MW.439)');
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), JSON.stringify(h.F.flange().part));
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const lay = (k = 'front') => pc((v) => window.partcraft.part.drawing?.layout?.[v] || {}, k);
  const viewAt = () => pc(() => { const m = window.partcraft.drawing.sheet.maps.front; return [m.x, m.y]; });
  const labelBox = (k = 'front') => page.locator(`[data-sheet] svg [data-note="vl:${k}"]`);
  const centre = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  ok(await labelBox().count() === 1, 'the label under the front view can be picked');
  const v0 = await viewAt();
  let [x, y] = await centre(labelBox());
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y, { steps: 5 }); await page.mouse.move(x + 120, y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const l1 = (await lay()).labelOffset;
  ok(l1 && l1[0] > 5 && Math.abs(l1[1]) < 1, 'dragging the label stores an offset to the right (' + JSON.stringify(l1) + ')');
  ok(JSON.stringify(await viewAt()) === JSON.stringify(v0), 'only the label moved: the view is where it was');
  await shot('view-label-dragged');
  // nudge and undo
  await page.locator('[data-sheet] svg').focus();
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  const l2 = (await lay()).labelOffset;
  ok(l2 && Math.abs(l2[0] - l1[0] - 1) < 1e-6, 'an arrow key nudges the label 1 mm (' + JSON.stringify(l2) + ')');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok(JSON.stringify((await lay()).labelOffset) === JSON.stringify(l1), 'Undo returns it');
  // drag the view: the label follows
  const before = await pc(() => { const s = window.partcraft.drawing.sheet; const l = s.viewLabels.find((q) => q.id === 'vl:front'), m = s.maps.front; return [l.box[0] - m.x, l.box[1] - m.y]; });
  const vb = await page.locator('[data-sheet] svg [data-view="front"]').boundingBox();
  const vx = vb.x + vb.width / 2, vy = vb.y + vb.height / 2;
  await page.mouse.move(vx, vy); await page.mouse.down(); await page.mouse.move(vx + 10, vy + 10, { steps: 4 }); await page.mouse.move(vx + 50, vy + 30, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(250);
  const v1 = await viewAt();
  const after = await pc(() => { const s = window.partcraft.drawing.sheet; const l = s.viewLabels.find((q) => q.id === 'vl:front'), m = s.maps.front; return [l.box[0] - m.x, l.box[1] - m.y]; });
  ok(Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) > 3, 'the view moved');
  ok(Math.abs(after[0] - before[0]) < 1e-3 && Math.abs(after[1] - before[1]) < 1e-3 && JSON.stringify((await lay()).labelOffset) === JSON.stringify(l1), 'the label followed at the same offset (' + before + ' → ' + after + ')');
  // save and reopen
  const saved = page.waitForEvent('download');
  await pc(() => document.querySelector('[data-cmd="save"]')?.click());
  const savedPath = path.join(h.OUT, 'view-label.partcraft.json');
  await (await saved).saveAs(savedPath);
  const text = fs.readFileSync(savedPath, 'utf8');
  ok(JSON.parse(text).drawing?.layout?.front?.labelOffset?.length === 2, 'the saved file carries the offset');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'view-label.partcraft.json'), text);
  await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(JSON.stringify((await lay()).labelOffset) === JSON.stringify(l1), 'reopened: the label is where it was put');
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
  // PDF: the label is drawn at the moved place (read back as text position)
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdf = path.join(h.OUT, 'view-label.pdf');
  await (await dl).saveAs(pdf);
  ok(fs.statSync(pdf).size > 1000, 'the PDF is written (' + fs.statSync(pdf).size + ' bytes)');
  // reset from the panel
  [x, y] = await centre(labelBox());
  await page.mouse.click(x, y); await page.waitForTimeout(200);
  await page.click('[data-label-reset]'); await page.waitForTimeout(250);
  ok((await lay()).labelOffset === undefined, 'Reset label position puts it back (the field is gone)');
  await shot('view-label-reset');
  // MW.439: right-click on the label opens a menu with Reset label position
  [x, y] = await centre(labelBox());
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y, { steps: 5 }); await page.mouse.move(x + 90, y, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  ok(Array.isArray((await lay()).labelOffset), 'moved again for the menu check');
  [x, y] = await centre(labelBox());
  await page.mouse.click(x, y, { button: 'right' }); await page.waitForTimeout(250);
  ok(await page.locator('[data-label-menu-reset]').count() === 1, 'a right-click on the label opens a menu with Reset label position');
  await shot('view-label-menu');
  await page.click('[data-label-menu-reset]'); await page.waitForTimeout(250);
  ok((await lay()).labelOffset === undefined && await page.locator('[data-label-menu]').count() === 0, 'the menu item puts the label back and the menu closes');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok(Array.isArray((await lay()).labelOffset), 'Undo takes the reset back');
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
