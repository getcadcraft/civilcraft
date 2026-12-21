#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1021.mjs — 0.16 MW.1021 at /lab/partcraft: worked-out fields (editor, Properties, bill of materials, circle, slip)
 * and codes for values on a drawing (note, leader-free table cell, own border, PDF, DXF, save and reopen). Acceptance 1 to 10
 * of docs/market-builds/MW.1021.md.
 *   tools/gpu-remote/run.sh --session mw1021 --lab --timeout 600 -- tools/partcraft-test/browser-mw1021.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev tools/partcraft-test
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dxfOf, text as dxfText, line as dxfLine } from './border-cad-files.mjs';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const settled = async () => { await wait(200); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(150); };
  const panel = (name) => page.locator(`[data-pprops] [data-pprop="${name}"]`);
  const read = async (name) => (await panel(name).textContent()).trim();
  const done = async () => { await page.click('dialog[open] button[data-key="done"]'); await wait(); };
  const open = async (t, n = 'Plate.partcraft.json') => { await pc(([a, b]) => window.partcraft.openText(a, b), [t, n]); await built(); await wait(); };
  const addField = async (name, lineText) => {
    await page.selectOption('[data-pp-new-kind]', 'formula');
    await page.fill('[data-pp-new-name]', name);
    await page.click('[data-pp-add]'); await wait(150);
    if (lineText === null) return;
    const box = page.locator(`[data-pp-field="${name}"] [data-pp-line]`);
    await box.fill(lineText); await box.press('Tab'); await wait(150);
  };
  const setWidth = async (v) => {
    await pc(() => window.partcraft.paramsUI.showTab('params'));
    const box = page.locator('[data-params] tr[data-var="width"] td:nth-child(2) input');
    await box.fill(String(v)); await box.press('Enter'); await built(); await wait(500);
    await pc(() => window.partcraft.paramsUI.showTab('props')); await wait(200);
  };

  console.log('== 1: a 120 x 80 x 3 plate, Cut size');
  const plate = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate'), sk = S.newSketch();
    S.addRect(sk, [0, 0], [80, 3]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const x = P.addFeature(part, 'extrude', { sketch: s.id, depth: 120 });
    part.params = { vars: [{ name: 'width', expr: '120' }, { name: 'height', expr: '80' }, { name: 'thickness', expr: '3' }], links: [{ target: x.id + '.depth', expr: 'width' }] };
    part.material = { name: 'Steel', density: 7.85 };
    return P.toJSON(part);
  });
  ok(!plate.includes('"props"') && JSON.parse(plate).version < 143, 'a part with no worked-out field: no key, version ' + JSON.parse(plate).version);
  await open(plate);
  await page.click('[data-pprops-edit]');
  await addField('Cut size', '{width} x {height} x {thickness}');
  ok((await page.locator('[data-pp-field="Cut size"] [data-pp-worked]').textContent()) === '120 x 80 x 3', 'the editor shows the value under the line');
  await addField('Blank area', '{width*height/1e6} m2');
  await addField('Order', null);
  const box = page.locator('[data-pp-field="Order"] [data-pp-line]');
  await page.locator('[data-pp-field="Order"] [data-pp-insert]').selectOption('{prop:Cut size}'); await wait(150);
  ok((await box.inputValue()) === '{prop:Cut size}', 'Insert puts the code in the line');
  await box.fill('{prop:Cut size} steel'); await box.press('Tab'); await wait(150);
  await addField('Slip', '{widht}');
  await shot('mw1021-1-editor');
  await done();
  ok((await read('Cut size')) === '120 x 80 x 3' && (await read('Order')) === '120 x 80 x 3 steel', 'Properties: ' + await read('Cut size') + ' | ' + await read('Order'));
  ok((await read('Slip')) === '{widht}', '5: a slip stays as typed');
  console.log('== 2, 3: width 150');
  await setWidth(150);
  await page.keyboard.press('Escape'); await wait();
  ok((await read('Cut size')) === '150 x 80 x 3' && (await read('Order')) === '150 x 80 x 3 steel', 'follows without being touched: ' + await read('Cut size'));
  ok((await read('Blank area')) === '0.012 m2', 'Blank area ' + await read('Blank area'));
  await shot('mw1021-2-props');
  console.log('== 4: a circle');
  await page.click('[data-pprops-edit]');
  await addField('Ping', '{Pong}');
  await addField('Pong', '{Ping}');
  await done();
  ok((await read('Ping')) === 'Circular' && (await read('Pong')) === 'Circular' && (await read('Cut size')) === '150 x 80 x 3', 'both say Circular; the others work');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 143 && saved.includes('{width} x {height} x {thickness}'), '10: saved with version 143 and the codes');

  console.log('== 2: the bill of materials');
  const asm = await pc(async (t) => {
    const A = await import('/assets/apps/partcraft/dev/assembly.js');
    const a = A.newAssembly('Frame'); A.insertPart(a, window.partcraft.P.readPart(JSON.parse(t))); return A.toJSON(a);
  }, saved);
  await open(asm, 'Frame.partcraft-asm.json');
  await page.click('[data-bom-columns]');
  await page.locator('dialog[open] [data-pprop-column="Cut size"] input').check();
  await page.click('dialog[open] button[data-key="ok"]'); await wait(500);
  ok((await pc(() => document.querySelector('table[data-bom]')?.textContent || '')).includes('150 x 80 x 3'), 'the bill of materials column shows 150 x 80 x 3');
  await page.locator('[data-bom-csv]').scrollIntoViewIfNeeded();
  await shot('mw1021-3-bom');

  console.log('== 6, 8: a drawing note');
  await open(saved);
  const measured = await pc(() => ({ volume: window.partcraft.regen.stats.volume, area: window.partcraft.regen.stats.area }));
  await pc(() => document.querySelector('[data-cmd="view-measure"]').click()); await wait(300);
  await page.click('[data-measure-mass]'); await wait(1500);
  const panelText = await pc(() => (document.querySelector('[data-measure-mass]').closest('[data-measure], .pc-measure, .pc-card, section, div').parentElement.textContent || ''));
  console.log('  Measure panel: ' + panelText.replace(/\s+/g, ' ').slice(0, 500) + ' | engine ' + measured.volume + ' mm3, ' + measured.area + ' mm2');
  await shot('mw1021-4-measure');
  await pc(() => document.querySelector('[data-measure-close]')?.click()); await wait(200);
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled();
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const click = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await settled(); };
  const menu = async (cmd) => { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); await wait(200); };
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
  const field = (n) => page.locator(`[data-props] [data-item-field="${n}"]`).first();
  const paper = await pc(() => { const v = document.querySelector('[data-sheet] svg')?.viewBox?.baseVal; return v && v.width ? [v.width, v.height] : [420, 297]; });
  const NOTE = 'Mass {mass}, {prop:Cut size}, {material}, {volume}, {area}';
  await menu('note'); await click(paper ? paper[0] * 0.55 : 230, paper ? paper[1] * 0.8 : 230);
  await field('text').fill(NOTE); await field('text').blur(); await settled();
  let w = await words();
  const said = () => w.find((s) => s.startsWith('Mass ')) || '';
  console.log('  note on the sheet: ' + said());
  ok(/^Mass 283 g, 150 x 80 x 3, Steel, 36000 mm³, \d+(\.\d+)? mm²$/.test(said()), 'the note is filled');
  ok(w.filter((s) => s === '283 g').length >= 1, 'the title block says the same mass');
  ok(Number(/, ([\d.]+) mm²$/.exec(said())?.[1]) === Number(measured.area.toFixed(3)) && measured.volume.toFixed(0) === '36000', 'volume and area equal the built part');
  await field('value').selectOption('{param:width}'); await settled();
  w = await words();
  ok(said().endsWith('mm²150'), 'Insert a value adds {param:width} at the cursor: ' + said());
  await field('text').fill(NOTE); await field('text').blur(); await settled();
  await menu('note'); await click(paper ? paper[0] * 0.55 : 230, paper ? paper[1] * 0.7 : 200);
  await field('text').fill('{dia}12 {mass} {widht}'); await field('text').blur(); await settled();
  w = await words();
  ok(w.includes('Ø12 283 g {widht}'), '8: the diameter sign, the mass, the slip as typed');
  await menu('table'); await click(paper ? paper[0] * 0.55 : 230, paper ? paper[1] * 0.6 : 170);
  await page.fill('#pc-table-rows', '1'); await page.fill('#pc-table-cols', '2'); await page.fill('#pc-table-title', 'W');
  await page.click('dialog[open] button[data-key="make"]'); await settled();
  const rowsNow = await pc(() => window.partcraft.part.drawing.items.find((q) => q.kind === 'table').table.rows.length);
  const cell = page.locator(`[data-props] [data-table-grid] [data-cell="${rowsNow - 1},0"]`);
  await cell.fill('{param:width}'); await cell.press('Enter'); await settled();
  w = await words();
  ok(w.includes('150') && !w.includes('{param:width}'), '8: a table cell with {param:width} reads 150');
  await shot('mw1021-5-sheet');

  console.log('== 9: an own border file');
  await page.keyboard.press('Escape'); await wait(200);
  await pc(() => { const b = document.querySelector('[data-props] [data-border-read]'); if (!b) return; b.closest('details')?.setAttribute('open', ''); });
  if (!(await page.locator('[data-props] [data-border-read]').count())) { await click(5, 5); }
  const dxf = dxfOf(dxfLine(10, 10, 410, 10) + dxfLine(410, 10, 410, 287) + dxfLine(410, 287, 10, 287) + dxfLine(10, 287, 10, 10) + dxfText(300, 30, 5, 'CUT {prop:Cut size}') + dxfText(300, 20, 5, 'W {param:width}'));
  await page.locator('[data-props] [data-border-read]').scrollIntoViewIfNeeded();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-props] [data-border-read]')]);
  await chooser.setFiles({ name: 'own.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
  await wait(1200); if (await page.locator('dialog[open] button.is-primary').count()) await page.click('dialog[open] button.is-primary');
  await settled();
  w = await words();
  ok(w.includes('CUT 150 x 80 x 3') && w.includes('W 150'), '9: the own border is filled: ' + w.filter((s) => /^(CUT|W) /.test(s)).join(' | '));
  await shot('mw1021-6-border');

  console.log('== 7: the part changes; PDF, DXF, save and reopen');
  await pc(() => window.partcraft.leaveDrawing?.());
  if ((await pc(() => window.partcraft.mode)) === 'drawing') { await tool('drawing'); await wait(400); }
  if ((await pc(() => window.partcraft.mode)) === 'drawing') { await page.click('.pc-tools [data-cmd="dr-close"]').catch(() => {}); await wait(400); }
  await setWidth(200);
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled();
  if (await page.locator('[data-props] [data-draw="update"]').count()) { await page.click('[data-props] [data-draw="update"]'); await settled(); }
  w = await words();
  ok(/^Mass 377 g, 200 x 80 x 3, Steel, 48000 mm³/.test(said()) , 'the note follows the part: ' + said());
  console.log('  title block words: ' + w.filter((x) => /\bg$/.test(x)).join(' | '));
  const download = async (fn, name) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); const p = path.join(h.OUT, name); await d.saveAs(p); return p; };
  const pdfPath = await download(() => pc(() => document.querySelector('[data-cmd="dr-pdf"]').click()), 'mw1021.pdf');
  const pdfTxt = spawnSync('pdftotext', ['-raw', pdfPath, '-'], { encoding: 'utf8' }).stdout || '';
  if (spawnSync('which', ['pdftotext']).status === 0) ok(pdfTxt.includes('Mass 377 g, 200 x 80 x 3, Steel') && !pdfTxt.includes('{prop:Cut size}'), 'the PDF carries the filled text');
  else { const sz = fs.statSync(pdfPath).size; ok(sz > 2000 && fs.readFileSync(pdfPath).subarray(0, 5).toString() === '%PDF-', 'the PDF downloaded (' + sz + ' bytes; no pdftotext here, text not read back)'); }
  const dxfPath = await download(() => page.click('[data-props] [data-sheet-format="dxf"]'), 'mw1021.dxf');
  const dxfOut = fs.readFileSync(dxfPath, 'utf8');
  ok(dxfOut.includes('Mass 377 g, 200 x 80 x 3, Steel') && !dxfOut.includes('{prop:Cut size}'), 'the DXF carries the filled text');
  const file = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(file.includes(NOTE) && file.includes('{param:width}'), 'the saved file carries the codes');
  await open(file);
  await page.keyboard.press('Escape'); await wait(200);
  ok((await read('Cut size')) === '200 x 80 x 3', 'reopened: the same');
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled();
  w = await words();
  ok(/^Mass 377 g, 200 x 80 x 3, Steel/.test(said()) && w.includes('CUT 200 x 80 x 3'), 'reopened drawing: note and border filled');
  const errors = h.problems.filter((x) => !/status of 429/.test(x));
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
