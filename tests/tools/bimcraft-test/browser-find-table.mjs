#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-find-table.mjs — MW.610, what Find found as a table you can type in, in the real page, /lab, headless:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-find-table.mjs [--shots <dir>]   run as root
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfindtable'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1,4).join(' | ')));
const throttled = new Set();   // the anonymous hardware report answers 429 after many runs from this machine: not this test's
page.on('response', (r) => { if (r.status() === 404) console.log('404 ' + r.url()); if (r.status() === 429) throttled.add(r.url()); });
// another builder moved m3d/viewcube-three.js in the shared lab: serve the committed 0.14 copy for this page only, when the lab 404s on it
const CUBE = path.join(REPO, 'public_html/assets/apps/bimcraft/0.14/m3d/viewcube-three.js');
if (!fs.existsSync(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/m3d/viewcube-three.js'))) await ctx.route('**/bimcraft/dev/m3d/viewcube-three.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(CUBE, 'utf8') }));
// other builders have unfinished edits in these lab files (the app does not start): serve the committed copy of each for this page only
for (const f of (process.env.HEAD_FILES || '').split(',').filter(Boolean)) {
  const body = execFileSync('git', ['-C', REPO, 'show', 'HEAD:public_html/assets/apps/bimcraft/dev/' + f], { encoding: 'utf8', maxBuffer: 1 << 26 });
  await ctx.route('**/bimcraft/dev/' + f + '*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body }));
}
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(6000);
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForTimeout(6000);
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };


const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'mw610-'));
const status = () => page.evaluate(() => document.querySelector('[data-ftb-line]')?.textContent || '');
const FR = 'Pset_DoorCommon.FireRating';
const cell = (r, c) => page.locator(`[data-ftb-cell="${r}:${c}"]`);
const texts = (c) => page.evaluate((c) => [...document.querySelectorAll(`[data-ftb-cell$=":${c}"]`)].map((x) => x.textContent), c);
const paste = (r, c, text) => page.evaluate(([r, c, text]) => { const td = document.querySelector(`[data-ftb-cell="${r}:${c}"]`); const dt = new DataTransfer(); dt.setData('text/plain', text); td.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [r, c, text]);
const firePropsOf = async (key) => { await page.evaluate((k) => window.bimcraftVis.pick([k]), key); await page.waitForTimeout(900); return page.evaluate(() => document.querySelector('[data-props]').innerText + ' ' + [...document.querySelectorAll('[data-props] input')].map((i) => i.value).join(' ')); };

try {
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('[data-new]:visible').first().click();
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Table house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  console.log('== a house with eleven doors');
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(7000, 4000); await settled();
  for (let i = 0; i < 11; i++) { await page.click('[data-mtool="door"]'); await planClick(800 + (i % 6) * 1100, i < 6 ? 150 : 3850); await settled(); }
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settled();
  const D = await page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, key: window.bimcraftRes.api.kb() + o.id, mark: o.mark })));
  ok(D.length === 11, 'eleven doors', D.length);
  const nUndo = () => page.evaluate(() => window.bimcraftPlan.state.undoDepth ?? null);

  console.log('== 1. Find all doors, Table');
  await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }], 'all'));
  await page.waitForTimeout(500);
  await page.click('button[data-find-table]');
  await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
  let heads = await page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.textContent.trim()));
  ok(heads.join() === 'Name,Type,Level,Mark', 'columns Name, Type, Level, Mark', heads);
  ok(await page.locator('tr[data-ftb-row]').count() === 11, 'one row per door');
  await shot('1-table');

  console.log('== 2. Fire rating column, type one, paste three');
  await page.click('[data-ftb-cols]');
  await page.fill('[data-ftb-colsearch]', 'FireRating');
  await page.check(`[data-ftb-col="${FR}"]`);
  await page.click('[data-ftb-cols]');
  ok((await page.locator('[data-ftb-sort]').count()) === 5, 'the Fire rating column is there');
  await cell(0, 4).click(); await page.keyboard.press('F2'); await page.keyboard.type('EI30'); await page.keyboard.press('Enter');
  await page.waitForFunction((c) => document.querySelector(`[data-ftb-cell="0:${c}"]`)?.textContent === 'EI30', 4, { timeout: 30000 });
  await settled();
  ok(/1 changed/.test(await status()), 'typed one cell: the line says 1 changed', await status());
  const key0 = await page.evaluate(() => document.querySelector('tr[data-ftb-row]').dataset.ftbRow);
  const dKey = (await page.evaluate((g) => window.bimcraftPlan.state.data.openings.find((o) => o.guid === g), key0)) ? D.find((d) => d.guid === key0).key : null;
  ok(/EI30/.test(await firePropsOf(dKey)), 'Properties shows EI30 on that door');
  await cell(1, 4).click();
  await paste(1, 4, 'EI60\nEI90\nEI60');
  await page.waitForFunction(() => /3 changed/.test(document.querySelector('[data-ftb-line]')?.textContent || ''), null, { timeout: 30000 });
  await settled();
  let col = await texts(4);
  ok(col.slice(0, 4).join() === 'EI30,EI60,EI90,EI60', 'the pasted values are in the cells', col);
  await undo();
  await page.waitForTimeout(500);
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  col = await texts(4);
  ok(col.slice(0, 4).join() === 'EI30,,,', 'Undo takes the paste back at once', col);
  await undo();
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  col = await texts(4);
  ok(col.every((x) => x === ''), 'a second Undo takes the typed one back', col);

  console.log('== 3. fill down over ten rows');
  await cell(0, 4).click(); await page.keyboard.press('F2'); await page.keyboard.type('EI45'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-ftb-cell="0:4"]')?.textContent === 'EI45', null, { timeout: 30000 });
  await settled();
  await cell(0, 4).click();
  for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Control+d');
  await page.waitForFunction(() => /10 changed/.test(document.querySelector('[data-ftb-line]')?.textContent || ''), null, { timeout: 60000 });
  await settled();
  col = await texts(4);
  ok(col.length === 11 && col.every((x) => x === 'EI45'), 'all eleven rows hold EI45', col);
  await undo();
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  col = await texts(4);
  ok(col[0] === 'EI45' && col.slice(1).every((x) => x === ''), 'ONE Undo takes the ten back, the first stays', col);
  await shot('3-filled');

  console.log('== 4. filter Mark, sort Type, click a row');
  await page.fill('[data-ftb-filter="Mark"]', 'D1');
  await page.waitForFunction(() => document.querySelectorAll('tr[data-ftb-row]').length < 11, null, { timeout: 10000 });
  const marks = await texts(3);
  ok(marks.length >= 1 && marks.every((m) => /d1/i.test(m)), 'only marks with D1 stay', marks);
  await page.click('[data-ftb-sort="Type"]');
  ok(await page.getAttribute('th:has([data-ftb-sort="Type"])', 'aria-sort') === 'ascending', 'sorted by Type');
  const first = await page.evaluate(() => document.querySelector('tr[data-ftb-row]').dataset.ftbRow);
  await cell(0, 1).click();
  await page.waitForTimeout(800);
  const sel = await page.evaluate(() => [...window.bimcraftVis.selection?.() || window.bimcraftPlan.state.selection || []]);
  const picked = await page.evaluate(() => document.querySelector('tr[data-ftb-row].is-picked')?.dataset.ftbRow || '');
  ok(picked === first, 'the clicked row is marked as the picked element', { picked, first });
  await shot('4-filtered');
  await page.fill('[data-ftb-filter="Mark"]', '');
  await page.waitForFunction(() => document.querySelectorAll('tr[data-ftb-row]').length === 11, null, { timeout: 10000 });

  console.log('== 5. a Class cell is gray; Excel; saved set');
  await page.click('[data-ftb-cols]');
  await page.fill('[data-ftb-colsearch]', 'Class');
  await page.check('[data-ftb-col="Kind"]');
  await page.click('[data-ftb-cols]');
  const kindCol = await page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].findIndex((b) => b.dataset.ftbSort === 'Kind'));
  const gray = await cell(0, kindCol).evaluate((td) => ({ cls: td.className, title: td.title }));
  ok(/bc-ft-gray/.test(gray.cls) && /Cannot be typed/.test(gray.title), 'Class cell gray with the reason as its tip', gray);
  await cell(0, kindCol).click(); await page.keyboard.press('F2');
  ok(await page.locator('[data-ftb-input]').count() === 0, 'F2 on it opens nothing');
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await page.click('[data-ftb-xlsx]');
  const file = path.join(WORK, 'found.xlsx'); await (await dl).saveAs(file);
  const { readTable } = await import(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/interop/tabular.js'));
  const g = (await readTable(fs.readFileSync(file))).sheets[0].rows.map((r) => Array.from(r, (c) => c ?? ''));
  ok(g[0].join() === 'GlobalId,Name,Type,Storey,Mark,' + FR + ',Kind' && g.length === 13, 'the Excel file has the same columns and rows', { head: g[0], n: g.length });
  await page.click('[data-ftb-close]');
  await page.click('[data-find-save]'); await page.fill('[data-find-setname]', 'All doors'); await page.click('[data-find-save]');
  await page.click('[data-find-set-table="All doors"]');
  await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
  const again = await page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.textContent.trim()));
  ok(again.join() === 'Name,Type,Level,Mark,' + FR + ',Class', 'the set opens with its remembered columns', again);
  await shot('5-set');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); await shot('error').catch(() => {}); console.log('  DETAIL ' + (await page.evaluate(() => [...document.querySelectorAll('details')].map((d) => d.textContent).filter((x) => /said/i.test(x)).join(' // ').slice(0, 700)).catch(() => ''))); }
const real = problems.filter((p) => !/429|hardware/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 4));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
