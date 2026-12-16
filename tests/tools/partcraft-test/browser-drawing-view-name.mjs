#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts
/**
 * browser-drawing-view-name.mjs — 0.15 MW.829: a drawing view's name of the person's own (lab). The Name box of the selected
 * view, Rename in the view list, the name under the view, in status lines, PDF and DXF, save and reopen, Undo, Duplicate
 * sheet, a long or two-line name, and a name with < and &.
 *   node tools/partcraft-test/browser-drawing-view-name.mjs [--state …] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing sheet: a view name of your own (MW.829)');
  const openDrawing = async (text, name) => {
    await h.open();
    await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]);
    await built();
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await page.waitForTimeout(300);
  };
  const part = h.F.flange().part;
  part.drawing = { section: { of: 'front' }, detail: null, notes: [] };
  await openDrawing(JSON.stringify(part), 'Names.partcraft.json');
  const words = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));
  const onScreen = () => page.locator('[data-sheet] svg text').allTextContents();
  const names = () => pc(() => Object.fromEntries(Object.entries(window.partcraft.part.drawing?.layout || {}).filter(([, l]) => l.name).map(([k, l]) => [k, l.name])));
  const settle = () => page.waitForTimeout(300);
  const row = (k) => page.locator(`[data-props] li[data-view-row="${k}"]`);
  const nameField = () => page.locator('[data-props] [data-draw="view-name"]');
  const select = async (k) => { await row(k).locator('button:has-text("Select")').click(); await settle(); };
  const done = async () => { await page.click('[data-props] [data-draw="view-done"]'); await settle(); };
  const typeName = async (v) => { await nameField().fill(v); await nameField().press('Enter'); await settle(); };
  const undo = async () => { await page.locator('[data-sheet] svg').focus(); await page.keyboard.press('Control+z'); await settle(); };

  // 1. the Name box of the selected view
  const vb = await page.locator('[data-sheet] svg [data-view="front"]').boundingBox();
  await page.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 2); await settle();
  ok(await nameField().count() === 1 && await nameField().inputValue() === '' && await nameField().getAttribute('placeholder') === 'Front view', '1: a click on the front view shows an empty Name box with the automatic name in grey');
  await typeName('Housing, machined side');
  ok((await onScreen()).includes('Housing, machined side') && !(await onScreen()).includes('Front'), '1: the text under the view is the typed name');
  ok(/machined side/.test(await h.statusText()), '1: the status line names it: ' + await h.statusText());
  await shot('view-name-panel');
  await done();
  ok((await row('front').textContent()).includes('Housing, machined side'), '1: and so is the row in the view list');

  // 2. Rename from the view list
  await page.click('[data-props] [data-view-rename="section"]'); await settle();
  const box = () => page.locator('[data-props] [data-view-rename-box="section"]');
  ok(await box().count() === 1 && await box().evaluate((i) => i === document.activeElement) && await box().getAttribute('placeholder') === 'Section A-A', '2: Rename opens a box on the row, with the keyboard in it');
  await box().fill('Cut through the bore'); await box().press('Enter'); await settle();
  const w2 = await words();
  ok(w2.includes('Cut through the bore') && !w2.some((x) => /^Section A-A/.test(x)) && w2.filter((x) => x === 'A').length === 2, '2: the name under the section changed, the letters at the cutting line stay A and A');
  ok((await row('section').textContent()).includes('Cut through the bore') && await box().count() === 0, '2: the row shows it and the box is gone');
  await row('section').locator('.grow').dblclick(); await settle();
  ok(await box().count() === 1 && await box().inputValue() === 'Cut through the bore', '2: a double click on the name renames too');
  await box().fill('never taken'); await box().press('Escape'); await settle();
  ok((await names()).section === 'Cut through the bore' && await box().count() === 0 && await pc(() => window.partcraft.mode) === 'drawing', '2: Escape leaves the old name (and the drawing stays open)');
  await page.click('[data-props] [data-view-rename="top"]'); await settle();
  await page.locator('[data-props] [data-view-rename-box="top"]').fill('Flange face');
  await page.mouse.click(5, 400); await page.locator('[data-sheet] svg').focus(); await settle();
  ok((await names()).top === 'Flange face', '2: leaving the box takes the name');
  await undo();
  ok(!(await names()).top, '2: and Undo takes it back');
  await shot('view-name-list');

  // 3. cleared = automatic; 5a. one Undo per rename
  await select('front');
  await typeName('');
  ok((await words()).includes('Front') && !(await words()).includes('Housing, machined side') && !(await names()).front, '3: cleared, the automatic name is back under the view');
  await done();
  ok((await row('front').textContent()).includes('Front view'), '3: and in the view list');
  await undo();
  ok((await names()).front === 'Housing, machined side' && (await names()).section === 'Cut through the bore', '5: one Undo takes one rename back');

  // a view projected from a named view takes the name
  await select('front');
  const side = await page.locator('[data-props] [data-draw="projected"] option').nth(1).getAttribute('value');
  await page.selectOption('[data-props] [data-draw="projected"]', side); await page.waitForTimeout(800);
  await done();
  const projected = await pc(() => window.partcraft.part.drawing.views?.find((v) => v.type === 'proj')?.id);
  ok(projected && (await row(projected).textContent()).includes('Housing, machined side'), 'a projected view is named after its named parent in the list: ' + (projected ? await row(projected).textContent() : 'none'));
  await undo();

  // 4. PDF, DXF, save and reopen
  const download = async (click, name) => { const dl = page.waitForEvent('download'); await click(); const p = path.join(h.OUT, name); await (await dl).saveAs(p); return p; };
  const pdfFile = await download(() => page.click('[data-props] button:has-text("Export PDF")'), 'view-name.pdf');
  const zlib = await import('node:zlib');
  const pdf = fs.readFileSync(pdfFile), from = pdf.indexOf('stream\n') + 7, raw = pdf.subarray(from, pdf.indexOf('\nendstream'));
  const content = (raw[0] === 0x78 ? zlib.inflateSync(raw) : raw).toString('latin1');
  ok(content.includes('(Housing, machined side)') && content.includes('(Cut through the bore)') && !content.includes('(Front)'), '4: the PDF carries both typed names');
  const dxfFile = await download(() => page.click('[data-sheet-format="dxf"]'), 'view-name.dxf');
  const dxf = fs.readFileSync(dxfFile, 'utf8');
  ok(dxf.includes('Housing, machined side') && dxf.includes('Cut through the bore'), '4: the DXF carries both typed names');
  const saved = fs.readFileSync(await download(() => pc(() => document.querySelector('[data-cmd="save"]')?.click()), 'view-name.partcraft.json'), 'utf8');
  const file = JSON.parse(saved);
  ok(file.drawing.layout.front.name === 'Housing, machined side' && file.drawing.layout.section.name === 'Cut through the bore', '4: the saved part holds them (file version ' + file.version + ')');
  await openDrawing(saved, 'view-name.partcraft.json');
  const again = await words();
  ok(again.includes('Housing, machined side') && again.includes('Cut through the bore'), '4: reopened, the names are kept');

  // 5b. Duplicate sheet
  await page.click('[data-props] [data-draw="sheet-duplicate"]'); await page.waitForTimeout(800);
  const all = await names(), values = Object.values(all);
  ok(values.filter((x) => x === 'Housing, machined side').length === 2 && values.filter((x) => x === 'Cut through the bore').length === 2, '5: the duplicated sheet keeps the names: ' + JSON.stringify(all));
  const w5 = await words();
  ok(w5.includes('Housing, machined side') && w5.includes('Cut through the bore'), '5: and shows them on the copy');
  await shot('view-name-duplicated');
  await undo();
  ok(Object.keys(await names()).length === 2, '5: Undo removes the copy');

  // 6. long, two lines, < and &
  await select('front');
  await typeName('L'.repeat(200));
  ok((await names()).front === 'L'.repeat(80) && /80 characters/.test(await h.statusText()), '6: 200 characters are cut to 80, and said: ' + await h.statusText());
  await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await pc(() => navigator.clipboard.writeText('First line\nSecond line'));
  await nameField().fill(''); await nameField().focus(); await page.keyboard.press('Control+v'); await nameField().press('Enter'); await settle();
  const two = (await names()).front;
  ok(/^First line ?Second line$/.test(two) && /one line/.test(await h.statusText()), '6: a pasted line break makes one line, and said: ' + JSON.stringify(two) + ' ' + await h.statusText());
  const odd = 'Plate <b>A</b> & cover';
  await typeName(odd);
  ok((await onScreen()).includes(odd) && await page.locator('[data-sheet] svg b').count() === 0 && await page.locator('[data-props] b', { hasText: /^A$/ }).count() === 0, '6: < and & show as typed');
  ok((await page.locator('[data-props] [data-draw-view]').textContent()).includes(odd), '6: in the panel too');
  await shot('view-name-odd');
  await done();
  ok((await row('front').textContent()).includes(odd), '6: and in the list');

  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
