#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-price-list.mjs — MW.440 in the lab, headless, real clicks, on the small fixture building with a 4D schedule: an XLSX price list (two sheets) opened
 * with the column guess, a column changed and changed back, a semicolon CSV with decimal commas and other heading words, waste 10 % on a price (model quantity,
 * waste, bought quantity, the total), the estimate by chapter (subtotals add up, a chapter folds), CSV and XLSX out in the same order, save and reopen.
 *   node tools/gpu-remote/run.sh --session mw440 --lab -- tools/bimcraft-test/browser-price-list.mjs     (on ws11a: heavy tests do not run on the VPS)
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc } from './ifc-fixture.mjs';

const XLSX_B64 = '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';
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : 'tmp/shots/mw440';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const num = (s) => Number(String(s).replace(/,/g, ''));
const file = (name, text, mimeType = 'text/csv') => ({ name, mimeType, buffer: Buffer.from(text) });
const SCHEDULE = 'Task,Start,Finish,Field,Value\nGround floor,2026-11-02,2026-11-29,Storey,Level 1\nSlab,2026-11-30,2026-12-13,Class,IfcSlab\nUpper walls,2026-12-14,2027-01-10,Storey,Level 2\n';

const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const pane = page.locator('[data-energy-cost]');
const q = (sel) => pane.locator(sel);
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download'), click()]); return fs.readFileSync(await dl.path()); };
const openCost = async () => {
  await page.click('[data-rtab="energy"]');
  await page.waitForSelector('[data-energy-cost] [data-cost5d-check]', { state: 'attached' });
  const d = page.locator('details:has(> [data-energy-cost])');
  if (!(await d.evaluate((n) => n.open))) await d.locator('> summary').click();
};
const run = async () => {
  await q('[data-cost5d-check]').click();
  await q('[data-cost5d-result]').waitFor();
  return num(/Total: ([\d,.]+)/.exec(await q('[data-cost5d-total]').innerText())[1]);
};
const roles = () => q('[data-cost5d-pl-role]').evaluateAll((s) => s.map((x) => x.value));
const line = async (id) => q('[data-cost5d-lines] [data-cost5d-line="' + id + '"] td').allTextContents();

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file('fixture.ifc', fixtureIfc(), 'application/x-step'));
  await waitStatus(/^Opened /);
  await page.setInputFiles('[data-4d-input]', file('schedule.csv', SCHEDULE));
  await waitStatus(/schedule/);
  await openCost();

  console.log('== 1. an XLSX price list with two sheets');
  await q('[data-cost5d-pl-file]').setInputFiles({ name: 'prices.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(XLSX_B64, 'base64') });
  await q('[data-cost5d-pl]').waitFor();
  await q('[data-cost5d-pl-sheet]').selectOption('1');
  ok((await roles()).join() === 'article,text,unit,price,chapter' && await q('[data-cost5d-pl-first]').inputValue() === '1', 'the guess: Article, Text, Unit, Unit price, Chapter, data from row 1', (await roles()).join());
  ok(await q('[data-cost5d-pl-sample] tbody tr').count() === 5, 'the sample shows the rows of the sheet (at most ten)');
  await q('[data-cost5d-pl-role="1"]').selectOption('keywords');
  ok((await roles())[1] === 'keywords', 'a column changed');
  await q('[data-cost5d-pl-role="1"]').selectOption('text');
  ok((await roles()).join() === 'article,text,unit,price,chapter', 'and back');
  await shot('mw440-dialog');
  await q('[data-cost5d-pl-ok]').click();
  await q('[data-cost5d-waste="c1"]').waitFor();
  ok(await q('[data-cost5d-waste]').count() === 3 && await q('[data-cost5d-chapter-in="b1"]').inputValue() === '03.20 Masonry' && /1 rows without a price skipped/.test(await q('[data-cost5d-say]').innerText()), 'three prices listed with their chapters; the row without a price skipped and counted', await q('[data-cost5d-say]').innerText());

  console.log('== 2. a semicolon CSV with decimal commas and other heading words');
  await q('[data-cost5d-pl-file]').setInputFiles(file('preise.csv', 'Artikel;Bezeichnung;Einheit;Einheitspreis;Kapitel;Verschnitt\nk1;Oak;m³;1.250,50;06.10 Holz;8 %\nk2;Leer;m2;;06.10 Holz;\n'));
  await q('[data-cost5d-pl]').waitFor();
  ok((await roles()).join() === 'article,text,unit,price,chapter,waste', 'headings in German guessed', (await roles()).join());
  await q('[data-cost5d-pl-ok]').click();
  await q('[data-cost5d-waste="k1"]').waitFor();
  ok(await q('[data-cost5d-waste="k1"]').inputValue() === '8' && await q('[data-cost5d-chapter-in="k1"]').inputValue() === '06.10 Holz', 'read right: waste 8, chapter 06.10 Holz');
  const prices = await q('[data-cost5d-pl-open]').evaluate((n) => n.closest('.cost5d').querySelectorAll('table')[0].innerText);
  ok(/1250\.5/.test(prices), 'the price 1.250,50 is 1250.5', prices);

  console.log('== 3. waste 10 % on the concrete price');
  const before = await run();
  const l0 = await line('c1');
  await q('[data-cost5d-waste="c1"]').fill('10');
  await q('[data-cost5d-waste="c1"]').dispatchEvent('change');
  await q('[data-cost5d-lines]').waitFor();
  const after = await run();
  const l1 = await line('c1');
  ok(l1[4] === '10 %' && Math.abs(num(l1[5]) - num(l1[3]) * 1.1) < 0.001 && num(l1[3]) === num(l0[3]), 'the line shows model quantity ' + l1[3] + ', 10 %, bought ' + l1[5], l1.join(' | '));
  ok(Math.abs((after - before) - num(l0[6]) / 10) < 0.05, 'the total rises by a tenth of that line: ' + before + ' → ' + after + ' (line ' + l0[6] + ')');
  await shot('mw440-waste');

  console.log('== 4. by chapter');
  const tops = await q('[data-cost5d-tree] > details > summary [data-cost5d-chapter-cost]').allTextContents();
  const grand = await run();
  ok(tops.length >= 1 && Math.abs(tops.reduce((s, x) => s + num(x), 0) - grand) < 0.05 * (tops.length + 1), 'chapter subtotals add up to the total ' + grand + ': ' + tops.join(' + '));
  const first = q('[data-cost5d-tree] > details').first();
  await first.locator('> summary').click();
  ok(!(await first.evaluate((n) => n.open)), 'a chapter folds');
  await first.locator('> summary').click();
  await shot('mw440-chapters');

  console.log('== 5. exports and save');
  const csv = (await download(() => q('[data-cost5d-est-csv]').click())).toString();
  const rows = csv.trim().split('\r\n');
  const order = rows.map((r, i) => (i === 0 ? 'H' : /,Subtotal,/.test(r) ? 'S' : /,Total,/.test(r) ? 'T' : /^(\d|"?[A-Z])[^,]*,,,,,,,,,$/.test(r) ? 'C' : 'L')).join('');
  ok(/^H(C+L*S+)+T$/.test(order) && csv.includes('03.10 Concrete'), 'CSV: chapter rows, lines, subtotals, then the total', order);
  const xbytes = await download(() => q('[data-cost5d-est-xlsx]').click());
  ok(xbytes[0] === 0x50 && xbytes[1] === 0x4b && xbytes.length > 800, 'XLSX out is a workbook (' + xbytes.length + ' bytes)');
  await q('[data-cost5d-save]').click();
  await pane.getByText('Saved in the file.').waitFor();
  const ifc = await download(() => q('[data-cost5d-ifc-export]').click());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'saved.ifc', mimeType: 'application/x-step', buffer: ifc });
  await waitStatus(/^Opened /);
  await openCost();
  ok(await q('[data-cost5d-waste]').count() === 4 && await q('[data-cost5d-waste="c1"]').inputValue() === '10' && await q('[data-cost5d-chapter-in="b1"]').inputValue() === '03.20 Masonry' && await q('[data-cost5d-chapter-in="k1"]').inputValue() === '06.10 Holz', 'saved and reopened: the four prices, the 10 % waste and the chapters are back');
  await shot('mw440-reopened');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot('mw440-failed');
}
await browser.close();
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`\nbrowser-price-list: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
