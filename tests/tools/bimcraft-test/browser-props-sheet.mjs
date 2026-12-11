#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-props-sheet.mjs — MW.218, element properties to a spreadsheet and back, in the real page, /lab, headless; the files are
 * opened and saved by LibreOffice:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-props-sheet.mjs [--shots <dir>]   run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimpropsheet'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();   // the anonymous hardware report answers 429 after many runs from this machine: not this test's
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };

const pickKeys = (keys) => page.evaluate((k) => window.bimcraftVis.pick(k), keys);
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'mw218-'));
const APP = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const { readTable } = await import(path.join(APP, 'interop/tabular.js'));
/** A real spreadsheet program opens a file and saves it as another (LibreOffice, headless). */
const office = (file, to) => {
  const out = fs.mkdtempSync(path.join(WORK, 'o-'));
  const filter = to === 'csv' ? 'csv:Text - txt - csv (StarCalc):44,34,76' : 'xlsx';
  execFileSync('soffice', ['-env:UserInstallation=file://' + path.join(WORK, 'profile'), '--headless', ...(file.endsWith('.csv') ? ['--infilter=CSV:44,34,76,1'] : []), '--convert-to', filter, '--outdir', out, file], { stdio: 'ignore', timeout: 120000 });
  return path.join(out, fs.readdirSync(out)[0]);
};
const grid = async (file) => (await readTable(fs.readFileSync(file))).sheets[0].rows.map((r) => Array.from(r, (c) => c ?? ''));
const csvOf = (rows) => rows.map((r) => r.map((c) => (/[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n') + '\r\n';
const doors = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, key: window.bimcraftRes.api.kb() + o.id, mark: o.mark })));
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || document.body.innerText);
/** Properties to spreadsheet → the downloaded file's path. */
const out = async (format, name) => {
  await page.click('[data-propsheet-out]');
  await page.waitForSelector('dialog.bc-propsheet');
  await page.selectOption('[data-propsheet-format]', format);
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await page.click('[data-propsheet-download]');
  const d = await dl, file = path.join(WORK, name + '.' + format);
  await d.saveAs(file);
  return file;
};
const bringBack = async (file) => {
  await page.setInputFiles('[data-propsheet-file]', file);
  await page.waitForSelector('dialog.bc-propsheet [data-propsheet-counts]', { timeout: 30000 });
  return page.evaluate(() => { const d = document.querySelector('dialog.bc-propsheet'); const n = (a) => Number(d.querySelector('[' + a + ']').getAttribute(a));
    return { will: n('data-will'), same: n('data-same'), skipped: n('data-skipped'), rows: [...d.querySelectorAll('[data-propsheet-changes] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)), skips: d.querySelector('[data-propsheet-skips]')?.innerText || '' }; });
};
const closeDialog = () => page.click('dialog.bc-propsheet [data-propsheet-close]');
const apply = async () => { await page.click('[data-propsheet-apply]'); await page.waitForSelector('dialog.bc-propsheet', { state: 'detached' }); await settled(); await page.waitForTimeout(500); };
const propsOf = async (key) => { await pickKeys([key]); await page.waitForTimeout(900); return page.evaluate(() => { const p = document.querySelector('[data-props]'); return p.innerText + ' ' + [...p.querySelectorAll('input, select')].map((i) => i.value).join(' '); }); };
const edited = (rows, mark) => {
  const head = rows[0], at = (n) => head.indexOf(n);
  const data = rows.slice(2).map((r) => head.map((_, i) => r[i] ?? ''));
  data[0][at('Pset_DoorCommon.FireRating')] = 'EI30';
  data[1][at('Pset_DoorCommon.FireRating')] = 'EI30';
  data[2][at('Mark')] = mark;
  data.pop();   // one row deleted
  return [[...head, 'Colour'], [...rows[1], ''], ...data.map((r, i) => [...r, i === 0 ? 'red' : ''])];
};

try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sheet house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== a house: three rooms, four doors');
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(6000, 4000); await settled();
  for (const x of [2000, 4000]) { await page.click('[data-mtool="wall"]'); await planClick(x, 0); await planClick(x, 4000); await page.keyboard.press('Escape'); await settled(); }
  for (const [x, y] of [[1000, 150], [3000, 150], [5000, 150], [3000, 3850]]) { await page.click('[data-mtool="door"]'); await planClick(x, y); await settled(); }
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settled();
  await shot('0-house');
  const rooms = await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces.length);
  let D = await doors();
  ok(D.length === 4 && rooms === 3, 'four doors and three rooms', { doors: D.length, rooms });
  const marks0 = D.map((d) => d.mark).sort();

  console.log('== 5. nothing picked: the kind list; Rooms gives three rows');
  await pickKeys(null); await page.waitForTimeout(300);
  await page.click('[data-propsheet-out]'); await page.waitForSelector('[data-propsheet-kind]');
  const kinds = await page.evaluate(() => [...document.querySelectorAll('[data-propsheet-kind] option')].map((o) => o.textContent));
  ok(kinds.includes('Doors (4)') && kinds.includes('Rooms (3)') && kinds.some((k) => /^Walls \(/.test(k)), 'the kinds with their counts', kinds);
  await page.selectOption('[data-propsheet-kind]', { label: 'Rooms (3)' });
  ok(/Rows: 3\./.test(await page.textContent('[data-propsheet-left]')), 'Rooms: 3 rows');
  await shot('1-kinds');
  let dl = page.waitForEvent('download'); await page.click('[data-propsheet-download]');
  const roomFile = path.join(WORK, 'rooms.xlsx'); await (await dl).saveAs(roomFile);
  ok((await grid(roomFile)).length === 5, 'the rooms workbook: two header rows and three rooms');

  console.log('== 1. four doors picked, Excel');
  await pickKeys(D.map((d) => d.key)); await page.waitForTimeout(500);
  const xlsx = await out('xlsx', 'doors');
  const rows = await grid(office(xlsx, 'csv'));
  ok(rows.length === 6 && rows[0][0] === 'GlobalId' && rows[0].includes('Pset_DoorCommon.FireRating'), 'LibreOffice opens it: four rows, GlobalId first, a FireRating column', rows.slice(0, 2));
  ok(rows.slice(2).map((r) => r[0]).sort().join() === D.map((d) => d.guid).sort().join(), 'the four GlobalIds');

  console.log('== 2. edit in the spreadsheet program, bring it back');
  const editedCsv = path.join(WORK, 'doors-edited.csv');
  fs.writeFileSync(editedCsv, csvOf(edited(rows, 'D-77')));
  const back = office(editedCsv, 'xlsx');   // saved as a workbook by LibreOffice
  const markRow = rows[4][0];
  let R = await bringBack(back);
  await shot('2-report');
  ok(R.will === 3 && R.skipped === 1 && R.rows.length === 3, '3 will change, 1 skipped', R);
  ok(R.rows.every((r) => /\(D\d\)$/.test(r[0])), 'each element is named with its mark', R.rows.map((r) => r[0]));
  ok(R.rows.filter((r) => r[3] === 'EI30').length === 2 && R.rows.some((r) => /^Mark/.test(r[1]) && r[3] === 'D-77' && marks0.includes(r[2])), 'listed now and becomes', R.rows);
  ok(/Column is not Set\.Property \(1\)/.test(R.skips) && /Colour/.test(R.skips), 'the Colour column is skipped with its reason', R.skips);
  ok((await doors()).every((d) => d.mark !== 'D-77'), 'nothing written before Apply');
  dl = page.waitForEvent('download'); await page.click('[data-propsheet-report]');
  const rep = path.join(WORK, 'report.csv'); await (await dl).saveAs(rep);
  ok(/Colour/.test(fs.readFileSync(rep, 'utf8')) && /EI30/.test(fs.readFileSync(rep, 'utf8')), 'Save report writes the CSV');

  console.log('== 3. Apply, look, Undo');
  await apply();
  ok(/3 values on 3 elements changed\. Undo takes them all back\./.test(await status()), 'the status line says what changed');
  ok(await page.evaluate(() => window.bimcraftRes.api.selectedKeys().length) === 3, 'the three changed doors are selected');
  D = await doors();
  ok(D.find((d) => d.guid === markRow)?.mark === 'D-77', 'the plan tag reads the new mark', D);
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });   // open Schedules in the left panel
  await page.waitForTimeout(300); await page.selectOption('[data-msched-kind]', 'doors'); await page.waitForTimeout(400);
  ok(/D-77/.test(await page.textContent('[data-msched] tbody')), 'the Doors schedule shows the new mark');
  await page.locator('[data-msched]').scrollIntoViewIfNeeded();
  await shot('3-applied-plan');
  for (const i of [2, 3]) { const d = D.find((x) => x.guid === rows[i][0]); const txt = await propsOf(d.key); ok(/EI30/.test(txt) && /FireRating/.test(txt), 'Properties of door ' + d.mark + ' shows EI30', txt.slice(0, 200)); }
  await shot('4-properties');
  await undo();
  D = await doors();
  ok(D.map((d) => d.mark).sort().join() === marks0.join(), 'one Undo: the mark is back', D);
  for (const i of [2, 3]) { const d = D.find((x) => x.guid === rows[i][0]); ok(!/EI30/.test(await propsOf(d.key)), 'one Undo: EI30 is gone from door ' + d.mark); }

  console.log('== 4. the same with CSV, and a GlobalId that is not in the model');
  await pickKeys(D.map((d) => d.key)); await page.waitForTimeout(500);
  const csv = await out('csv', 'doors');
  const crow = await grid(csv);
  ok(crow.length === 6 && crow[0][0].replace(/^﻿/, '') === 'GlobalId', 'CSV: four rows');
  const table = edited(crow, 'D-88');
  table.push(table[2].map((c, i) => (i === 0 ? '0000000000000000000000' : i === 2 ? 'Ghost door' : '')));
  fs.writeFileSync(editedCsv, '﻿' + csvOf(table));
  R = await bringBack(editedCsv);
  ok(R.will === 3 && /Element not in the model \(1\)/.test(R.skips) && /Ghost door/.test(R.skips) && /0000000000000000000000/.test(R.skips), 'the unknown element is skipped and named', R);
  await shot('5-report-csv');
  await closeDialog();
  ok((await doors()).every((d) => d.mark !== 'D-88'), 'Cancel writes nothing');
  R = await bringBack(editedCsv); await apply();
  ok((await doors()).some((d) => d.mark === 'D-88'), 'CSV applied');
  await undo();
  ok((await doors()).map((d) => d.mark).sort().join() === marks0.join(), 'and one Undo takes it back');
  ok(problems.filter((p) => !/429|Too Many Requests|hardware/.test(p)).length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); fs.rmSync(WORK, { recursive: true, force: true }); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
