#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw553.mjs — 0.14 MW.553: a part's own properties typed in the bill of materials of an assembly, shown as columns of the
 * configuration table of a part drawing, and the table on an assembly drawing; headless Chromium at /lab/partcraft by clicks and keys
 * (mesh kernel, PC_EXACT=0).
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw553.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const P = await import(new URL('part.js', DEV).href), A = await import(new URL('assembly.js', DEV).href), S = await import(new URL('sketch.js', DEV).href);
  const PP = await import(new URL('part-props.js', DEV).href), CFG = await import(new URL('asm-config.js', DEV).href);
  const settle = () => page.waitForTimeout(350);
  const base = (name, w = 40) => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, 20]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); p._e = e.id; return p; };
  const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await settle(); };
  const fieldsOf = (i) => pc((i) => Object.values(window.partcraft.asm.parts)[i].part.props?.fields.map((f) => [f.name, f.value]), i);
  const cell = (row, name) => page.locator('table[data-bom] tbody tr[data-bom-row]').nth(row).locator(`[data-bom-cell="p:${name}"]`);
  const box = (name) => page.locator(`table[data-bom] [data-bom-input="p:${name}"]`);
  const texts = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));

  console.log('\n== an assembly of a bracket with five properties and a plate with one');
  const bracket = base('Bracket');
  PP.addField(bracket, { name: 'Finish' }); PP.addField(bracket, { name: 'Load', kind: 'number' }); PP.addField(bracket, { name: 'Safe', kind: 'yesno' });
  PP.addField(bracket, { name: 'Checked', kind: 'date' }); PP.addField(bracket, { name: 'Grade', kind: 'pick', choices: ['A', 'B', 'C'] });
  const plate = base('Plate', 60); PP.addField(plate, { name: 'Finish' });
  plate.params = { vars: [{ name: 'w', expr: '5' }], links: [{ target: `${plate._e}.depth`, expr: 'w' }] };
  plate.configs = { rows: [{ name: 'Thin', values: { w: 5 } }, { name: 'Thick', values: { w: 12 } }], active: 'Thin' };
  const asm = A.newAssembly('Frame');
  A.insertPart(asm, bracket);
  const inst = CFG.insertConfigured(asm, { name: 'Plate', part: plate }, 'Thick', { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 80, 0, 0, 1] });
  await open(A.toJSON(asm), 'Frame.partcraft-asm.json');
  await page.click('[data-bom-columns]');
  for (const n of ['Finish', 'Load', 'Safe', 'Checked', 'Grade']) await page.locator(`dialog[open] [data-pprop-column="${n}"] input`).check();
  await page.click('dialog[open] button[data-key="ok"]'); await settle();
  ok(await cell(0, 'Finish').count() === 1 && await cell(1, 'Finish').count() === 1 && await cell(1, 'Load').count() === 0, 'a cell to type in where the part has the property, none where it has not');
  await shot('mw553-1-columns');

  console.log('== typing text, a number, yes or no, a date, a pick');
  await cell(0, 'Finish').click(); await box('Finish').fill('Zinc plated'); await page.keyboard.press('Enter'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Finish')[1] === 'Zinc plated' && (await cell(0, 'Finish').textContent()).trim() === 'Zinc plated', 'text: kept on the part, shown in the cell');
  await cell(0, 'Load').click(); await box('Load').fill('12 mm'); await page.keyboard.press('Enter'); await settle();
  const said = await h.statusText();
  ok(/plain number/.test(said) && await box('Load').count() === 1, 'a number with a unit is refused in words and the box stays: ' + said);
  await shot('mw553-2-refused');
  await page.keyboard.press('Escape'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Load')[1] === '', 'Esc leaves the part as it was');
  await cell(0, 'Load').click(); await box('Load').fill('12.5'); await page.keyboard.press('Tab'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Load')[1] === 12.5, 'number 12.5 kept as a number');
  ok(await box('Safe').count() === 1, 'Tab went on to the next property');
  await box('Safe').selectOption('yes'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Safe')[1] === true && (await cell(0, 'Safe').textContent()).trim() === 'Yes', 'yes or no: Yes');
  await cell(0, 'Checked').click(); await box('Checked').fill('2026-12-09'); await page.keyboard.press('Enter'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Checked')[1] === '2026-12-09', 'date kept');
  await cell(0, 'Grade').click(); await box('Grade').selectOption('B'); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Grade')[1] === 'B' && (await box('Grade').count()) === 0, 'pick: B');
  await cell(1, 'Finish').click(); await box('Finish').fill('Painted'); await page.keyboard.press('Enter'); await settle();
  await shot('mw553-3-typed');

  console.log('== undo and redo, one step each');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await fieldsOf(1)).find((f) => f[0] === 'Finish')[1] === '', 'Undo takes the plate\'s Painted away');
  await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await fieldsOf(0)).find((f) => f[0] === 'Grade')[1] === '', 'Undo again takes Grade B away (one step each)');
  await page.keyboard.press('Control+y'); await built(); await page.keyboard.press('Control+y'); await built(); await settle();
  ok((await fieldsOf(1)).find((f) => f[0] === 'Finish')[1] === 'Painted' && (await fieldsOf(0)).find((f) => f[0] === 'Grade')[1] === 'B', 'Redo twice puts both back');

  console.log('== CSV and save');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').split('\r\n');
  ok(/Zinc plated,12\.5,Yes,2026-12-09,B$/.test(csv[1]) && /Painted,,,,$/.test(csv[2]), 'the CSV has the typed values: ' + csv.slice(0, 3).join(' / '));
  const saved = A.toJSON(A.readAssembly(JSON.parse(await pc(() => JSON.stringify(window.partcraft.asm)))));
  ok(JSON.parse(saved).version === 13 && /Zinc plated/.test(saved), 'saves with the values and the file version it needs anyway (13, a configuration): ' + JSON.parse(saved).version);

  console.log('== the table on the assembly drawing');
  await page.click('[data-asm-sheet]');
  await page.waitForSelector('[data-sheet] svg', { timeout: 30000 }); await settle();
  await page.click('[data-annot-menu] > summary'); await page.click('[data-annot-menu] [data-cmd="dr-table"]'); await settle();
  const at = await pc(() => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(60, 40).matrixTransform(g); return [p.x, p.y]; });
  await page.mouse.click(at[0], at[1]);
  await page.selectOption('dialog[open] [data-table-kind]', 'configs');
  await page.locator('dialog[open] [data-table-prop="Finish"]').check();
  await page.locator('dialog[open] [data-table-prop="Safe"]').check();
  await shot('mw553-4-dialog');
  await page.click('dialog[open] button[data-key="make"]'); await settle(); await page.waitForTimeout(600);
  let w = await texts();
  ok(['Part', 'Qty', 'Configuration', 'Finish', 'Safe', 'Bracket', 'As saved', 'Zinc plated', 'Yes', 'Painted'].every((x) => w.includes(x)), 'the table lists the placed parts: ' + w.filter((x) => x.length < 30).slice(-14).join(' | '));
  ok(w.some((x) => /Thick/.test(x)), 'the plate shows the configuration in use');
  await shot('mw553-5-table');
  const pdf = await (async () => { const [d] = await Promise.all([page.waitForEvent('download'), tool('dr-pdf')]); const f = path.join('/tmp/claude-0/s/744327904923/scratchpad', d.suggestedFilename()); await d.saveAs(f); return f; })();
  const pdfText = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(/Zinc plated/.test(pdfText) && /Thick/.test(pdfText), 'the PDF shows the table');
  const items = await pc(() => window.partcraft.asm.drawing.items.filter((q) => q.kind === 'table').map((q) => q.cfg));
  ok(items.length === 1 && items[0].asm === true && items[0].props.join() === 'Finish,Safe', 'the table is kept with the drawing: ' + JSON.stringify(items));

  console.log('== the table on a part drawing');
  await pc(() => window.partcraft.leaveDrawing?.()); await settle();
  await h.open();
  await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close?.(); d.remove(); }));
  plate.props.fields[0].value = 'Anodized';
  await open(P.toJSON(plate), 'Plate.partcraft.json');
  await tool('drawing'); await page.waitForSelector('[data-sheet] svg', { timeout: 30000 }); await settle();
  await page.click('[data-annot-menu] > summary'); await page.click('[data-annot-menu] [data-cmd="dr-table"]'); await settle();
  const at2 = await pc(() => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(60, 180).matrixTransform(g); return [p.x, p.y]; });
  await page.mouse.click(at2[0], at2[1]);
  await page.selectOption('dialog[open] [data-table-kind]', 'configs');
  await page.locator('dialog[open] [data-table-prop="Finish"]').check();
  await page.click('dialog[open] button[data-key="make"]'); await settle(); await page.waitForTimeout(600);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-sheet] svg text')].some((t) => t.textContent === 'Anodized'), null, { timeout: 15000 }).catch(() => {});
  const w2 = await texts();
  ok(['Configuration', 'Finish', '» Thin', 'Thick', 'Anodized'].every((x) => w2.includes(x)), 'the part drawing table has a Finish column with the value: ' + w2.filter((x) => x.length < 30).slice(-10).join(' | '));
  await shot('mw553-6-part-table');

  console.log('== leaving the drawing');
  await pc(() => window.partcraft.leaveDrawing?.());
  await settle();
  const errors = h.problems.filter((x) => !/status of 429/.test(x));
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), width: 1280, height: 800 });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
