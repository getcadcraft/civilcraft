#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sun-hours.mjs — Sun hours (MW.581) in the lab: headless, real clicks.
 *   node tools/bimcraft-test/browser-sun-hours.mjs <house-with-place.ifc> <same-with-tall-building-south.ifc> [--shots <dir>]
 * Run as root: a session minted for its own test admin. Fails on any console error. Opens the showcase house.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const HOUSE = process.argv[2], TALL = process.argv[3];
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsunhours'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('bimcraft.model.units', 'm'); } catch (e) { /* none */ } });   // GH.3-A: results follow the display unit; these checks read metres
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');


const tab = async (name) => { await page.click(`[data-rtab="${name}"]`); await page.waitForSelector(`[data-rpane="${name}"]:not([hidden])`); };
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
const openModel = async (file) => {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });   // the first-visit offer would sit over the buttons
  await page.setInputFiles('[data-file]', file);
  await waitStatus(/^Opened /, 90000);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await tab('daylight');
  await page.click('[data-day-run]');
  await waitStatus(/^Daylight worked out for \d+ rooms?/, 120000);
  await page.waitForSelector('[data-day-sunhours]');
  if (!(await page.$eval('[data-day-sunhours]', (d) => d.open))) await page.click('[data-day-sunhours] > summary');
};
const runSun = async () => { await page.click('[data-sh-run]'); await page.waitForSelector('[data-sh-table]', { timeout: 120000 }); await page.waitForFunction(() => !document.querySelector('[data-sh-stop]'), null, { timeout: 120000 }); };
const rowsOf = () => page.$$eval('[data-sh-table] tbody tr', (r) => r.map((x) => ({ key: x.dataset.shRow, name: x.cells[0].textContent, mean: parseFloat(x.cells[1].textContent), min: parseFloat(x.cells[2].textContent), over: parseFloat(x.cells[3].textContent) })));

try {
  console.log('== 1. one room, 21 December');
  await openModel(HOUSE);
  ok(/not a compliance calculation/.test(await page.textContent('[data-sh-not]')), 'the section says: design aid, clear sky, not a compliance calculation');
  await page.selectOption('[data-sh-in="mode"]', 'day');
  await page.fill('[data-sh-in="date"]', '2026-12-21'); await page.press('[data-sh-in="date"]', 'Tab');
  await runSun();
  const all0 = await rowsOf();
  ok(all0.length >= 3 && all0.every((r) => Number.isFinite(r.mean) && r.mean >= 0 && r.mean <= 9), all0.length + ' rooms with hours: ' + all0.map((r) => r.name.trim() + ' ' + r.mean).join(', '));
  const best = all0.slice().sort((a, b) => b.mean - a.mean)[0];
  ok(best.mean > 0, 'a room gets sun on the shortest day: ' + best.name + ' ' + best.mean + ' h');
  await page.selectOption('[data-sh-in="room"]', { index: 1 + all0.findIndex((r) => r.key === best.key) });
  await runSun();
  const one = (await rowsOf())[0];
  const cells = await page.$$eval('[data-sh-cell]', (c) => c.map((x) => Number(x.dataset.h)));
  ok(cells.length > 4 && Math.abs(cells.reduce((a, b) => a + b, 0) / cells.length - one.mean) < 0.06, cells.length + ' points on the map; mean ' + one.mean + ' h, least ' + one.min + ' h, ' + one.over + ' % at or above 2 h');
  ok(await page.isVisible('[data-sh-legend]'), 'legend in hours');
  const overlays = await page.evaluate(() => window.bimcraftViewer ? 0 : -1);
  await shot(page, 'sunhours-1-room');
  const before = one.mean, beforeZero = cells.filter((h) => h === 0).length;

  console.log('== 2. tall building to the south');
  await openModel(TALL);
  await page.selectOption('[data-sh-in="room"]', { index: 1 + all0.findIndex((r) => r.key === best.key) });
  await runSun();
  const after = (await rowsOf())[0];
  const cells2 = await page.$$eval('[data-sh-cell]', (c) => c.map((x) => Number(x.dataset.h)));
  ok(after.mean < before - 0.3, 'hours drop: ' + before + ' -> ' + after.mean + ' h');
  ok(cells2.filter((h) => h === 0).length >= beforeZero, 'the map shows more shadow: points with no sun ' + beforeZero + ' -> ' + cells2.filter((h) => h === 0).length);
  await shot(page, 'sunhours-2-tall');

  console.log('== 3. the year');
  await page.selectOption('[data-sh-in="mode"]', 'year');
  await runSun();
  await page.waitForSelector('[data-sh-year-table]');
  const months = await page.$$eval('[data-sh-year-row] [data-sh-mean]', (c) => c.map((x) => parseFloat(x.textContent)));
  ok(months.length === 12, 'twelve months: ' + months.join(' '));
  ok(months[5] > months[11] + 0.2, 'June ' + months[5] + ' h is more than December ' + months[11] + ' h');
  await page.selectOption('[data-sh-month-pick]', '6');
  await page.waitForSelector('[data-sh-map]');
  await shot(page, 'sunhours-3-year');

  console.log('== 4. the site, a CSV and a picture');
  await page.selectOption('[data-sh-in="scope"]', 'site');
  await page.selectOption('[data-sh-in="mode"]', 'day');
  await page.fill('[data-sh-in="spacing"]', '2'); await page.press('[data-sh-in="spacing"]', 'Tab');
  await runSun();
  const siteCells = await page.$$eval('[data-sh-cell]', (c) => c.map((x) => Number(x.dataset.h)));
  ok(siteCells.length > 100, 'a map on the ground: ' + siteCells.length + ' points; sun-lit ' + siteCells.filter((h) => h > 0).length + ', shaded ' + siteCells.filter((h) => h === 0).length);
  ok(siteCells.some((h) => h === 0) && siteCells.some((h) => h > 0), 'the ground has both shade and sun');
  await page.waitForFunction(() => (window.bimcraftSunHoursOverlay || []).reduce((a, b) => a + b, 0) > 0, null, { timeout: 15000 });
  const faces = await page.evaluate(() => window.bimcraftSunHoursOverlay);
  ok(faces.reduce((a, b) => a + b, 0) >= siteCells.length - 5 && faces.filter((n) => n > 0).length >= 2, 'the same map lies over the model in 3D: faces per hour band ' + faces.join('/'));
  await page.click('[data-toolbar] [data-view="top"]'); await page.waitForTimeout(800);
  await shot(page, 'sunhours-4b-site-top');
  const csv = await download(() => page.click('[data-sh-csv]'));
  const lines = csv.bytes.toString('utf8').split('\r\n').filter(Boolean);
  ok(/sun-hours\.csv$/.test(csv.name) && lines.length === siteCells.length + 1, 'CSV one line per point: ' + (lines.length - 1) + ' lines for ' + siteCells.length + ' points');
  const png = await download(() => page.click('[data-sh-png]'));
  ok(/\.png$/.test(png.name) && png.bytes.slice(1, 4).toString() === 'PNG' && png.bytes.length > 2000, 'picture saved as ' + png.name + ' (' + png.bytes.length + ' bytes)');
  await shot(page, 'sunhours-4-site');

  console.log('== Stop');
  await page.selectOption('[data-sh-in="mode"]', 'year');
  await page.fill('[data-sh-in="spacing"]', '0.5'); await page.press('[data-sh-in="spacing"]', 'Tab');
  await page.fill('[data-sh-in="step"]', '1'); await page.press('[data-sh-in="step"]', 'Tab');
  await page.click('[data-sh-run]');
  await page.waitForSelector('[data-sh-progress]');
  ok(/%/.test(await page.textContent('[data-sh-progress]')), 'a progress line: ' + await page.textContent('[data-sh-progress]'));
  await page.click('[data-sh-stop]');
  await waitStatus(/Stopped/, 60000);
  ok(!(await page.$('[data-sh-stop]')), 'Stop ends the run');
} catch (e) {
  fail++;
  console.log('FAIL ' + (e && e.stack || e));
}
await browser.close();
for (const p of problems) { fail++; console.log('FAIL ' + p); }
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
