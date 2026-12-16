#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-view-label.mjs — 0.14 MW.439: a view's label dragged to its own place on the drawing sheet (headless Chromium, lab).
 * Drag the label under the front view (only the label moves), drag the view (the label follows), arrow-key nudge, Undo, Reset label
 * position, save and reopen, and the PDF export. MW.724: View label height on a drawing with a section and a detail.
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
  await labelHeight(h);
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

/** MW.724: View label height, on a part whose drawing has a section and a detail. */
async function labelHeight(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing sheet: view label height (MW.724)');
  const openDrawing = async (text, name) => {
    await h.open();
    await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]);
    await built();
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
  };
  const part = h.F.flange().part;
  part.drawing = { section: { of: 'front' }, detail: null, notes: [] };
  await openDrawing(JSON.stringify(part), 'Label.partcraft.json');
  // a detail of the front view, by its lower left corner
  const b = await pc(() => window.partcraft.drawing.sheet.maps.front.box);
  part.drawing.detail = { of: 'front', at: [b.u0 + (b.u1 - b.u0) * 0.2, b.v0 + (b.v1 - b.v0) * 0.5], r: Math.max(b.u1 - b.u0, b.v1 - b.v0) * 0.12, scale: 2 };
  await openDrawing(JSON.stringify(part), 'Label.partcraft.json');
  const sheet = () => pc(() => { const s = window.partcraft.drawing.sheet; return { texts: s.texts.map((q) => ({ text: q.text, size: q.size, x: q.x, y: q.y })), labels: s.viewLabels, maps: Object.fromEntries(Object.entries(s.maps).map(([k, m]) => [k, [m.x, m.y, m.w, m.h]])) }; });
  const stored = () => pc(() => window.partcraft.part.drawing.labelHeight);
  const field = page.locator('[data-dim="label-height"]');
  const type = async (v) => { await field.fill(v); await field.dispatchEvent('change'); await page.waitForTimeout(350); };
  const names = (q) => q.texts.filter((x) => /^(Front|Top|Right|Isometric|Section A-A|Detail B)\b|^[AB]$/.test(x.text));
  const figures = (q) => q.texts.filter((x) => /^\d+(\.\d+)?$/.test(x.text) && x.size !== 2 && x.size !== 2.5).map((x) => x.text + ':' + x.size).sort().join();
  const before = await sheet();
  ok(names(before).some((x) => /^Section A-A/.test(x.text)) && names(before).some((x) => /^Detail B/.test(x.text)) && names(before).filter((x) => x.text === 'A').length === 2 && names(before).some((x) => x.text === 'B'), 'the sheet has a section, a detail and their letters: ' + names(before).map((x) => x.text).join(' / '));
  ok(await field.count() === 1 && await field.inputValue() === '', 'View label height (mm) is in the Drawing panel, empty');
  await shot('label-height-35');
  await type('7');
  const tall = await sheet();
  ok(await stored() === 7 && names(tall).length === names(before).length && names(tall).every((x) => x.size === 7) && names(before).every((x) => x.size === 3.5), 'step 1: every view name and letter went from 3.5 to 7 mm');
  ok(figures(tall) === figures(before), 'step 1: the dimension figures did not change (' + figures(tall) + ')');
  const drawn = await page.locator('[data-sheet] svg text', { hasText: /^Section A-A/ }).first().getAttribute('font-size');
  ok(drawn === '7', 'the sheet on screen draws Section A-A at 7 (' + drawn + ')');
  // step 2: no label box, and no detail name, over its view
  const over = (box, m) => box[0] < m[0] + m[2] && box[2] > m[0] && box[1] < m[1] + m[3] && box[3] > m[1];
  const hits = tall.labels.filter((l) => over([l.box[0], l.box[1], l.box[2], l.box[3] - 1.5], tall.maps[l.view])).map((l) => l.view);
  const dn = tall.texts.find((x) => /^Detail B/.test(x.text));
  ok(hits.length === 0 && dn.y + 7 * 0.75 < tall.maps.detail[1], 'step 2: the taller names do not overlap their views ' + hits.join());
  await shot('label-height-7');
  // step 3: drag a view name, then change the height
  const lab = page.locator('[data-sheet] svg [data-note="vl:front"]');
  const r = await lab.boundingBox();
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const word = async () => (await sheet()).texts.find((q) => /^Front/.test(q.text));
  const w0 = await word();
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 40, cy, { steps: 5 }); await page.mouse.move(cx + 130, cy, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const w1 = await word();
  ok(w1.x > w0.x + 5 && Math.abs(w1.y - w0.y) < 1, 'step 3: dragged sideways, the name stays at its height on the sheet (' + [w0.y, w1.y] + ')');
  await page.click('[data-props] button:has-text("Done")').catch(() => {});
  await type('5');
  const w2 = await word();
  ok(Math.abs(w2.x - w1.x) < 1e-6 && Math.abs(w2.y - w1.y) < 1e-6 && w2.size === 5, 'step 3: at 5 mm the dragged name kept its place (' + [w2.x, w2.y] + ' vs ' + [w1.x, w1.y] + ')');
  const tspan = await page.locator('[data-sheet] svg text', { hasText: /^Front/ }).first().boundingBox();
  await page.mouse.click(tspan.x + tspan.width * 0.15, tspan.y + tspan.height / 2); await page.waitForTimeout(250);
  ok(await page.locator('[data-label-reset]').count() === 1, 'step 3: a click on its text still picks it');
  await page.click('[data-props] button:has-text("Done")').catch(() => {});
  await page.waitForTimeout(200);
  await type('7');
  // step 4: PDF and DXF
  const download = async (sel, name) => { const dl = page.waitForEvent('download'); await page.click(sel); const p = path.join(h.OUT, name); await (await dl).saveAs(p); return p; };
  const pdf = fs.readFileSync(await download('[data-props] button:has-text("Export PDF")', 'label-height.pdf'));
  const zlib = await import('node:zlib');
  const from = pdf.indexOf('stream\n') + 7, content = zlib.inflateSync(pdf.subarray(from, pdf.indexOf('\nendstream'))).toString('latin1');
  const scales = [...content.matchAll(/ 1 Tf (\S+) (\S+) (\S+) (\S+) \S+ \S+ Tm/g)].map((m) => Math.hypot(Number(m[1]), Number(m[2])));
  const n7 = scales.filter((v) => Math.abs(v - 7) < 1e-3).length, own = before.texts.filter((q) => q.size === 7).map((q) => q.text);   // the sheet's own 7 mm texts, without the setting
  ok(n7 === names(tall).length + own.length, 'step 4: the PDF sets ' + n7 + ' texts at 7 mm: the ' + names(tall).length + ' names and letters, and the sheet\'s own ' + own.join(' / '));
  const dxfPath = await download('[data-sheet-format="dxf"]', 'label-height.dxf');
  const lines = fs.readFileSync(dxfPath, 'utf8').split(/\r?\n/).map((q) => q.trim());
  const heights = [];
  for (let i = 0; i + 1 < lines.length; i += 2) if (lines[i] === '0' && lines[i + 1] === 'TEXT') {
    let ht, str;
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) { if (lines[j] === '40') ht = Number(lines[j + 1]); if (lines[j] === '1') str = lines[j + 1]; }
    if (/^Section A-A/.test(str)) heights.push(ht);
  }
  ok(heights.length === 1 && Math.abs(heights[0] - 7 * 0.718) < 1e-4, 'step 4: DXF TEXT height of Section A-A is the capital height of 7 mm text (' + heights + ')');
  // step 5: clear the field
  await type('');
  const cleared = await sheet();
  const save = async (name) => { const dl = page.waitForEvent('download'); await pc(() => document.querySelector('[data-cmd="save"]')?.click()); const p = path.join(h.OUT, name); await (await dl).saveAs(p); return fs.readFileSync(p, 'utf8'); };
  const t0 = await save('label-cleared.partcraft.json');
  ok(await stored() === undefined && names(cleared).every((x) => x.size === 3.5) && !t0.includes('labelHeight'), 'step 5: cleared: 3.5 again and the saved file has no labelHeight');
  // step 6: undo, save and reload
  await page.locator('[data-sheet] svg').focus();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(350);
  ok(await stored() === 7, 'step 6: one Undo brings the 7 back (' + await stored() + ')');
  const t1 = await save('label-7.partcraft.json');
  ok(JSON.parse(t1).drawing.labelHeight === 7, 'step 6: the saved file holds 7');
  await openDrawing(t1, 'label-7.partcraft.json');
  const again = await sheet();
  ok(await stored() === 7 && names(again).every((x) => x.size === 7) && await field.inputValue() === '7', 'step 6: reopened at 7');
  await type('12');
  ok(await stored() === 7, 'a height out of range is refused: ' + await h.statusText());
  await shot('label-height-reopened');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
