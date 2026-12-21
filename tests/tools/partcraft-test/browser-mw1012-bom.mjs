#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-mw1012-bom.mjs — MW.1012 on https://getcadcraft.com/lab/partcraft: the bill of materials sorted by a heading, filtered by
 * typed words, with rows of your own; the CSV, a save and reload, grouped fasteners and the keyboard.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1012 --lab --timeout 600 -- tools/partcraft-test/browser-mw1012-bom.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;   // Windows Node takes file: URLs only
const I = await import(U + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js'), V = await import(U + '/vec.js');
const box = (name, w) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, w]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const asm = A.newAssembly('Machine');
let k = 0;
for (const [name, w, qty, fast] of [['Plate', 20, 2], ['Screw M6', 4, 10, 'screw'], ['axle', 6, 1], ['Nut M6', 3, 9, 'nut'], ['Bracket', 12, 1]]) {
  const i = A.insertPart(asm, box(name, w)); i.name = name; i.place = V.translation([0, 30 * k, 0]);
  asm.parts[i.part].name = name; asm.parts[i.part].material = { name: 'Steel', density: 7.85 };
  if (fast) asm.parts[i.part].fastener = { kind: fast, by: 'hand' };
  for (let n = 1; n < qty; n++) asm.instances.push({ ...i, id: 'i' + (100 * (k + 1) + n), name: name + ' ' + (n + 1), place: V.translation([25 * n, 30 * k, 0]) });
  k++;
}
const OLD = A.toJSON(A.readAssembly(A.toJSON(asm)));
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const cells = () => page.$$eval('[data-bom] tbody tr', (rows) => rows.map((r) => {
  if (r.matches('[data-bom-fasteners]')) return { heading: true, name: '—', item: '', qty: '' };
  const td = r.querySelectorAll('td'), own = r.matches('[data-bom-own-row]');
  return { item: td[0].textContent.trim(), own, qty: own ? td[1].querySelector('input').value : td[1].textContent.trim(), name: own ? td[3].querySelector('input').value : td[3].textContent.trim(), mass: td[7].textContent.trim() };
}));
const names = async () => (await cells()).map((r) => r.name).join('|');
const items = async () => (await cells()).filter((r) => !r.heading).map((r) => r.item + ':' + r.name).sort().join('|');
const sortBy = async (col) => { await page.click(`[data-bom-sort="${col}"]`); await page.waitForTimeout(100); };
const ariaSort = (col) => page.$eval(`[data-bom-sort="${col}"]`, (b) => b.closest('th').getAttribute('aria-sort'));
const total = () => page.$eval('[data-bom-total]', (p) => p.textContent).catch(() => '');
const asmText = () => pc(() => JSON.stringify(window.partcraft.asm));
const blur = () => pc(() => document.activeElement?.blur());
const csvNow = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]); return fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').trim().split('\r\n'); };
try {
  await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), OLD);
  await wait();
  const first = 'Plate|Screw M6|axle|Nut M6|Bracket';
  ok(await names() === first, '0. the list: ' + await names());
  const itemSet = await items(), t0 = await total();
  ok(!(await asmText()).includes('bomExtra'), '7. an older file opens with no new field');
  // 1. sort
  await sortBy('name');
  ok(await names() === 'axle|Bracket|Nut M6|Plate|Screw M6' && await ariaSort('name') === 'ascending', '1. Name A to Z: ' + await names());
  await shot('mw1012-1-sorted');
  await sortBy('name');
  ok(await names() === 'Screw M6|Plate|Nut M6|Bracket|axle' && await ariaSort('name') === 'descending', '1. again Z to A: ' + await names());
  ok(await items() === itemSet, '1. item numbers unchanged: ' + await items());
  await sortBy('name');
  ok(await names() === first && await ariaSort('name') === 'none', '1. third click: the first order');
  await sortBy('qty');
  ok((await cells()).map((r) => r.qty).join() === '1,1,2,9,10', '1. quantity as numbers: ' + (await cells()).map((r) => r.qty).join());
  await sortBy('massEach');
  const masses = (await cells()).map((r) => parseFloat(r.mass.replace(/,/g, '')));
  ok(masses.every((m, i) => !i || m >= masses[i - 1]) && masses.length === 5, '1. mass as numbers: ' + masses.join());
  await sortBy('massEach'); await sortBy('massEach');
  // 2. filter
  await page.click('[data-bom-filter]');
  for (const c of 'steel m6') { await page.keyboard.type(c); await page.waitForTimeout(30); }
  ok(await pc(() => document.activeElement?.hasAttribute('data-bom-filter') && document.activeElement.selectionStart === 8), '2. focus and caret stay in the box while typing');
  ok(await names() === 'Screw M6|Nut M6', '2. only rows with both words: ' + await names());
  ok(await page.textContent('[data-bom-shown]') === '2 of 5 rows shown', '2. ' + await page.textContent('[data-bom-shown]'));
  ok(/rows shown/.test(await total()) && /19 parts/.test(await total()), '2. ' + await total());
  await shot('mw1012-2-filter');
  await pc(() => window.partcraft.asm && document.querySelector('[data-bom-filter]').focus());
  await page.click('[data-bom-filter-clear]');
  ok(await names() === first && await page.locator('[data-bom-shown]').count() === 0 && await total() === t0, '2. cleared: all back');
  // 3. a row of your own, under a filter that would hide it
  await page.fill('[data-bom-filter]', 'm6');
  await page.click('[data-bom-addrow]'); await wait();
  ok(await pc(() => document.activeElement?.dataset.bomOwn) === 'name', '3. Add row puts the cursor in Name');
  ok((await cells()).some((r) => r.own), '3. the new row shows although the filter is on');
  await page.fill('[data-bom-filter]', ''); await page.click('[data-bom-own="name"]');
  await page.keyboard.type('Grease');
  await page.keyboard.press('Tab'); await wait();
  ok(await pc(() => document.activeElement?.dataset.bomOwn) === 'description', '3. Tab keeps the name and goes on: ' + await pc(() => document.activeElement?.dataset.bomOwn));
  await page.fill('[data-bom-own="qty"]', '0.2'); await page.keyboard.press('Enter'); await wait();
  await page.fill('[data-bom-own="unit"]', 'kg');
  await page.click('[data-bom-own="number"]'); await wait();
  let c = await cells(), own = c.find((r) => r.own);
  ok(own.item === '6' && own.name === 'Grease' && own.qty === '0.2' && await page.inputValue('[data-bom-own="unit"]') === 'kg', '3. Grease, 0.2 kg, numbered after the parts: ' + JSON.stringify(own));
  ok(await total() === t0 && /not weighed/.test(await page.textContent('[data-bom-own-note]')), '3. the total is still shown and says rows of your own are not weighed');
  await page.fill('[data-bom-own="qty"]', 'lots'); await page.keyboard.press('Enter'); await wait();
  ok(await page.inputValue('[data-bom-own="qty"]') === '0.2' && /quantity/i.test(await h.statusText()), '3. a bad quantity is refused in words: ' + await h.statusText());
  await shot('mw1012-3-own');
  // Undo and Redo: one step each (unit, quantity, name, add)
  await blur(); for (let n = 0; n < 4; n++) { await page.keyboard.press('Control+z'); await wait(); }
  ok(await names() === first && !(await asmText()).includes('bomExtra'), '3. Undo takes the row away: ' + await names());
  for (let n = 0; n < 4; n++) { await page.keyboard.press('Control+y'); await wait(); }
  ok(/Grease/.test(await names()) && await page.inputValue('[data-bom-own="unit"]') === 'kg', '3. Redo brings it back: ' + await names());
  // 4. CSV with a sort and a filter on
  await sortBy('name');
  await page.fill('[data-bom-filter]', 'a');
  const shown = (await cells()).map((r) => r.name);
  const csv = await csvNow();
  ok(csv[0].endsWith(',Unit') && csv.slice(1, -1).map((l) => l.split(',')[3]).join('|') === shown.join('|'), '4. CSV: the rows shown, in that order: ' + shown.join('|'));
  ok(csv.some((l) => l.includes(',Grease,') && l.startsWith('6,0.2,') && l.endsWith(',kg')), '4. the own row with its unit');
  ok(csv.at(-1).split(',')[1] === '4' && csv.at(-1).includes('Total'), '4. total of the parts: ' + csv.at(-1));
  // 5. save, reload, open
  await blur();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  ok(/"bomExtra"/.test(saved) && !/bomSort|bomFilter/.test(saved), '5. saved: the rows, not the sort or filter');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), saved);
  await wait();
  ok(await names() === first + '|Grease' && await page.inputValue('[data-bom-filter]') === '' && await ariaSort('name') === 'none', '5. reopened: the row is there, no sort, no filter: ' + await names());
  // 6. group fasteners with a sort on, by keyboard
  await page.check('[data-bom-fast="group"] input'); await page.waitForTimeout(200);
  await page.focus('[data-bom-sort="item"]'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  ok(await pc(() => document.activeElement?.dataset.bomSort) === 'name', '6. Tab reaches the headings: ' + await pc(() => document.activeElement?.dataset.bomSort));
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok(await ariaSort('name') === 'ascending' && await pc(() => document.activeElement?.dataset.bomSort) === 'name', '6. Enter sorts, focus stays, aria-sort says ascending');
  ok(await names() === 'axle|Bracket|Plate|—|Nut M6|Screw M6|Grease', '6. sorted inside each group, the Fasteners heading before the fasteners: ' + await names());
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok(await names() === 'Plate|Bracket|axle|—|Screw M6|Nut M6|Grease', '6. Enter again: Z to A: ' + await names());
  await shot('mw1012-6-grouped');
  // an edit that moves its row under a sort: the keyboard stays with the row
  await sortBy('name'); await sortBy('name');
  ok(await ariaSort('name') === 'ascending', 'sorted A to Z again');
  await page.click('[data-bom-addrow]'); await wait();
  ok(await pc(() => document.activeElement?.dataset.bomOwn) === 'name', 'Add row with a sort on: the cursor is in the new Name box');
  await page.keyboard.type('Aardvark oil'); await page.keyboard.press('Tab'); await wait();
  const at = await pc(() => { const a = document.activeElement; return [a?.dataset.bomOwn || a?.tagName, a?.closest('tr')?.querySelector('[data-bom-own="name"]')?.value || '', [...document.querySelectorAll('[data-bom-own="name"]')].map((x) => x.value).join('+')]; });
  ok(at[0] === 'description' && at[1] === 'Aardvark oil' && at[2] === 'Aardvark oil+Grease', 'Tab after a re-sort goes on in the same row: ' + at.join(' / '));
  await page.locator('[data-bom-own-remove]').first().click(); await wait();
  ok((await cells()).filter((r) => r.own).length === 1, 'one left');
  await page.fill('[data-bom-own="supplier"]', 'Acme');
  await page.click('[data-bom-addrow]'); await wait();
  ok((await cells()).filter((r) => r.own).length === 2 && await page.locator('[data-bom-own="supplier"]').first().inputValue() === 'Acme', 'a click on Add row keeps what was typed and adds a row');
  await page.locator('[data-bom-own-remove]').nth(1).click(); await wait();
  await page.locator('[data-bom-own-remove]').first().click(); await wait();
  ok(!(await asmText()).includes('bomExtra'), 'both removed: no field left');
  // 7. a file with no own rows is written as before
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), OLD);
  await wait(); await blur();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const again = fs.readFileSync(await dl2.path(), 'utf8');
  ok(!again.includes('bomExtra') && JSON.stringify(Object.keys(JSON.parse(again)).sort()) === JSON.stringify(Object.keys(JSON.parse(OLD)).sort()), '7. saved without own rows: the same fields as before');
  ok(await names() === first, '7. and it opens unchanged');
  ok(h.problems.length === 0, '8. no console errors: ' + h.problems.join(' / '));
} catch (e) {
  ok(false, 'stopped: ' + e.stack);
  await shot('mw1012-fail').catch(() => {});
}
await h.finish();
