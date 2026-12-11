#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw170.mjs — 0.14 MW.170: part numbers given in one step and typed in the parts list, in headless Chromium at
 * /lab/partcraft by clicks and keys (mesh kernel, PC_EXACT=0). Steps 1 to 8 of docs/market-builds/MW.170.md.
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw170.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const P = await import(new URL('part.js', DEV).href), A = await import(new URL('assembly.js', DEV).href), S = await import(new URL('sketch.js', DEV).href);
  const settle = () => page.waitForTimeout(400);
  const blank = (name, w) => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, 20]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); return p; };
  const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await settle(); };
  const col = (f) => page.$$eval(`table[data-bom] [data-bom-cell="${f}"]`, (x) => x.map((e) => e.textContent.trim()));
  const parts = () => pc(() => Object.values(window.partcraft.asm.parts).map((p) => ({ name: p.name, number: p.number || '', description: p.description || '', supplier: p.supplier || '' })));
  const cell = (row, f) => page.locator('table[data-bom] tbody tr[data-bom-row]').nth(row).locator(`[data-bom-cell="${f}"]`);
  const typing = () => page.evaluate(() => { const a = document.activeElement; return a?.dataset?.bomInput ? a.dataset.bomInput + '@' + a.closest('tr').rowIndex : ''; });
  const status = () => page.evaluate(() => document.body.innerText);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle(); };
  const redo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await built(); await settle(); };

  console.log('\n== an assembly of five parts, one numbered by hand');
  const asm = A.newAssembly('Numbered');
  ['Base', 'Arm', 'Pin', 'Cap', 'Foot'].forEach((n, i) => { A.insertPart(asm, blank(n, 20 + i)).place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 40, 0, 0, 1]; });
  asm.parts[asm.instances[2].part].number = 'PRJ-0002';
  await open(A.toJSON(asm), 'Numbered.partcraft-asm.json');
  ok((await col('number')).join('|') === '||PRJ-0002||', 'the list shows the one number: ' + (await col('number')).join('|'));

  console.log('== step 1: Numbering');
  await page.click('[data-num-open]');
  await page.fill('#pc-num-prefix', 'PRJ-');
  await page.fill('#pc-num-digits', '4');
  await page.fill('#pc-num-next', '1');
  const example = await page.textContent('dialog[open] [data-num-example]');
  ok(example === 'PRJ-0001', 'the example reads ' + example);
  await page.fill('#pc-num-suffix', '-A');
  ok((await page.textContent('dialog[open] [data-num-example]')) === 'PRJ-0001-A', 'with a suffix PRJ-0001-A');
  await page.fill('#pc-num-suffix', '');
  await shot('mw170-1-scheme');
  await page.click('dialog[open] button[data-key="save"]'); await settle();

  console.log('== step 2: Give part numbers');
  await page.click('[data-num-give]'); await built(); await settle();
  const given = (await col('number')).join('|');
  ok(given === 'PRJ-0001|PRJ-0003|PRJ-0002|PRJ-0004|PRJ-0005', 'numbers: ' + given);
  ok((await status()).includes('4 part numbers given: PRJ-0001 to PRJ-0005.'), 'the status line says 4 given');
  await shot('mw170-2-given');

  console.log('== step 3: Undo, Redo');
  await undo();
  ok((await col('number')).join('|') === '||PRJ-0002||', 'one Undo takes all four away: ' + (await col('number')).join('|'));
  await redo();
  ok((await col('number')).join('|') === given, 'Redo brings them back');

  console.log('== step 4: type in the list');
  await cell(0, 'description').click();
  ok((await typing()) === 'description@1', 'a click opens the description cell: ' + (await typing()));
  await page.keyboard.type('Welded base plate');
  await page.keyboard.press('Tab'); await built(); await settle();
  ok((await typing()) === 'supplier@1', 'Tab: the supplier cell is open next: ' + (await typing()));
  const seen = () => page.evaluate(() => { const i = document.activeElement.getBoundingClientRect(), w = document.activeElement.closest('table').parentElement.getBoundingClientRect(); return i.left >= w.left - 1 && i.right <= w.right + 1; });
  ok(await seen(), 'the open box is inside the narrow panel (the list scrolled to it)');
  await page.keyboard.type('Northside Steel');
  await page.keyboard.press('Enter'); await built(); await settle();
  let p = await parts();
  ok(p[0].description === 'Welded base plate' && p[0].supplier === 'Northside Steel', 'both are on the part');
  ok(await page.evaluate(() => document.activeElement?.dataset?.bomCell) === 'supplier', 'after Enter the keyboard is back on the cell');
  await undo();
  p = await parts();
  ok(p[0].description === 'Welded base plate' && p[0].supplier === '', 'one Undo takes back one cell');
  await redo();
  await cell(1, 'supplier').click();
  await page.keyboard.type('not kept');
  await page.keyboard.press('Escape'); await settle();
  ok((await parts())[1].supplier === '' && (await typing()) === '' && (await page.$('table[data-bom]')) !== null, 'Esc leaves the part as it was, the list stays');
  await page.keyboard.press('Enter'); await settle();
  ok((await typing()) === 'supplier@2', 'Enter on a cell opens it: ' + (await typing()));
  await page.keyboard.press('Shift+Tab'); await settle();
  ok((await typing()) === 'description@2', 'Shift+Tab goes back: ' + (await typing()));
  await page.keyboard.type('  Lever arm  ');
  await cell(2, 'description').click(); await built(); await settle();
  ok((await parts())[1].description === 'Lever arm' && (await typing()) === 'description@3', 'a click on another cell keeps the first (trimmed) and opens that one');
  await page.keyboard.type('Hinge pin');
  await page.click('.pc-props-sub >> text=Bill of materials'); await built(); await settle();
  ok((await parts())[2].description === 'Hinge pin', 'clicking elsewhere keeps what was typed');
  await shot('mw170-4-typed');
  await page.click('[data-tree] [data-inst="' + asm.instances[0].id + '"]');
  await settle();
  const props = await page.evaluate(() => [document.querySelector('#pc-part-desc')?.value, document.querySelector('#pc-part-supplier')?.value]);
  ok(props[0] === 'Welded base plate' && props[1] === 'Northside Steel', 'Part properties shows both: ' + props.join(' / '));
  await shot('mw170-4-properties');
  await page.keyboard.press('Escape'); await settle();

  console.log('== step 5: a number used twice');
  await cell(0, 'number').click();
  await page.keyboard.type('PRJ-0003');
  await page.keyboard.press('Enter'); await built(); await settle();
  const marked = await page.$$eval('table[data-bom] tbody tr[data-bom-row]', (x) => x.map((tr) => (tr.querySelector('[data-bom-dup]') ? 1 : 0)).join(''));
  ok(marked === '11000', 'both rows with PRJ-0003 have the mark: ' + marked);
  await page.hover('table[data-bom] [data-bom-dup] >> nth=0'); await page.waitForTimeout(700);
  const tip = await page.evaluate(() => document.querySelector('.tooltip')?.textContent || '');
  ok(tip.includes('Another part has this number too.'), 'its tooltip: ' + tip);
  await shot('mw170-5-twice');
  await undo();

  console.log('== step 6: number new parts');
  await page.click('[data-num-open]');
  await page.locator('dialog[open] .pc-check input').check();
  await page.click('dialog[open] button[data-key="save"]'); await settle();
  const before = (await parts()).length;
  await page.locator('[data-insert-file]').setInputFiles({ name: 'Knob.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(P.toJSON(blank('Knob', 12))) });
  await page.waitForFunction((n) => Object.keys(window.partcraft.asm.parts).length > n, before, { timeout: 30000 });
  await built(); await settle();
  p = await parts();
  ok(p.at(-1).name === 'Knob' && p.at(-1).number === 'PRJ-0006', 'the inserted part has ' + p.at(-1).number);
  await undo();
  ok((await parts()).length === before && (await pc(() => window.partcraft.asm.numbering.next)) === 6, 'one Undo takes the part and its number back');
  await redo();
  await page.keyboard.press('Escape'); await settle();
  ok((await col('number')).at(-1) === 'PRJ-0006', 'listed with PRJ-0006');

  console.log('== step 7: CSV and the drawing');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]);
  const csv = fs.readFileSync(await d1.path(), 'utf8').split('\r\n');
  ok(csv[0].includes(',Description,Supplier,') && csv[1].includes(',Welded base plate,Northside Steel,'), 'the CSV has Supplier: ' + csv.slice(0, 2).join(' / '));
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/assembly.js')).toJSON(window.partcraft.asm));
  await page.click('[data-asm-sheet]');
  await page.waitForSelector('[data-pl-col="supplier"]', { timeout: 30000 });
  ok(!(await page.locator('[data-pl-col="supplier"] input').isChecked()), 'on the drawing Supplier is off until ticked');
  await page.locator('[data-pl-col="supplier"] input').check(); await settle(); await page.waitForTimeout(800);
  const sheet = await pc(() => document.body.innerHTML);
  ok(/>Supplier</.test(sheet) && />Northside Steel</.test(sheet), 'the sheet draws the Supplier column');
  await shot('mw170-7-sheet');

  console.log('== step 8: saved, page reloaded, opened');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await built();
  await open(saved, 'Numbered.partcraft-asm.json');
  const sc = await pc(() => window.partcraft.asm.numbering);
  ok(sc && sc.prefix === 'PRJ-' && sc.digits === 4 && sc.next === 7 && sc.auto === true, 'the scheme is kept: ' + JSON.stringify(sc));
  ok((await col('number')).join('|') === given + '|PRJ-0006' && (await col('supplier'))[0] === 'Northside Steel', 'numbers and supplier are kept');
  await shot('mw170-8-reopened');

  const errors = h.problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on the app's background calls
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : '') + (h.problems.length > errors.length ? ` (${h.problems.length - errors.length} rate-limit message(s) set aside)` : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
