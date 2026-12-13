#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-review-clouds.mjs — FX.1096 in the real page (/lab/cadcraft): COMPAREFILE against the older version, then Review changes with the default
 * set: findings, Zoom, Accept with a reason, the rule editor and a saved rule set, CSV and report, and the findings kept through save and reopen.
 *
 *   node tools/cadcraft-test/browser-compare-file.mjs [--shots <dir>]
 *
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php, disabled at the end).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-review-'));
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

const settle = (page, ms = 600) => page.waitForTimeout(ms);
const type = async (page, ...lines) => { for (const l of lines) { await page.evaluate((t) => { window.cadcraft.engine.text(t); }, l); await page.waitForTimeout(80); } };
const history = (page) => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
const state = (page) => page.evaluate(() => { const c = window.cadcraft, d = c.doc; return { n: d.count(), undo: d.undoStack.length, dirty: d.dirty, panes: c.view.panes ? c.view.panes.list.length : 1, linked: !!c.view.linked, filter: c.view.base.style.filter, marks: !!c.view.compareMarks, bar: !!document.querySelector('.cc-cmpbar') }; });
const markPixels = (page) => page.evaluate(() => {
  const c = window.cadcraft.view.over, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
  let green = 0, red = 0, orange = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const [r, gg, b] = [d[i], d[i + 1], d[i + 2]]; if (gg > 120 && r < 60 && b < 110) green++; else if (r > 190 && gg < 80 && b < 70) red++; else if (r > 200 && gg > 110 && gg < 160 && b < 30) orange++; }
  return { green, red, orange };
});
async function dxfOut(page, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), type(page, 'DXFOUT')]);
  const to = path.join(TMP, name);
  await dl.saveAs(to);
  return to;
}
async function pick(page, run, file) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), run()]);
  await fc.setFiles(file);
}
async function compare(page, file, run, which = null) {
  await pick(page, run, file);
  await page.waitForSelector('dialog.cc-ask[open] [data-key="older"]');
  const focused = await page.evaluate(() => document.activeElement?.dataset?.key);
  if (which) await page.click(`dialog.cc-ask [data-key="${which}"]`); else await page.keyboard.press('Enter');
  await page.waitForSelector('.cc-cmpbar', { timeout: 30000 });
  await settle(page);
  return focused;
}
const totals = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-cmpf-total]')].map((li) => [li.dataset.cmpfTotal, Number(li.textContent.replace(/^\D+/, ''))])));

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; localStorage.setItem('cc-autofocus', 'off'); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  console.log('\n== older version, then the newer one with two changes far apart');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.meta.units = 'millimeters';
    d.change('plan', () => { d.addLayer({ name: 'WALL' }); d.add({ type: 'line', layer: 'WALL', x1: 0, y1: 0, x2: 8000, y2: 0 }); d.add({ type: 'line', layer: 'WALL', x1: 0, y1: 2000, x2: 8000, y2: 2000 }); });
    window.cadcraft.view.fit();
  });
  const older = await dxfOut(page, 'older.dxf');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.change('edit', () => { d.add({ type: 'line', layer: 'WALL', x1: 0, y1: 9000, x2: 3000, y2: 9000 }); d.add({ type: 'line', layer: 'WALL', x1: 20000, y1: 0, x2: 20000, y2: 3000 }); });
    window.cadcraft.view.fit();
  });
  await settle(page);
  await compare(page, older, () => type(page, 'COMPAREFILE'));

  console.log('\n== Review changes before the clouds: stops for changes with no cloud');
  await page.click('[data-cmpf="review"]');
  await page.waitForSelector('dialog[data-rev-panel][open]');
  await page.click('[data-rev-run]'); await settle(page, 800);
  const noCloud = () => page.evaluate(() => [...document.querySelectorAll('[data-rev-finding]')].filter((li) => /no revision cloud/i.test(li.textContent) && !li.hasAttribute('data-rev-accepted')).length);
  const before = await noCloud();
  ok(before >= 2, 'before the clouds there are "no revision cloud" stops', String(before));

  console.log('\n== Clouds round changes, then Run review again');
  await page.click('[data-cmpf="clouds"]'); await settle(page, 600);
  const clouds = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'REV-CLOUD').length);
  ok(clouds >= 2, 'clouds were drawn', String(clouds));
  await page.click('[data-rev-run]'); await settle(page, 800);
  const after = await noCloud();
  ok(after === 0, 'no false "no revision cloud" stops after the clouds', String(after));

  console.log('\n== FX.1097: the review panel and the standards panel do not sit on each other');
  await page.evaluate(() => window.cadcraft.engine.text('CHECKSTANDARDS'));
  await settle(page, 600);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('dialog[open][data-rev-panel], dialog[open].cc-stds-panel')].map((d) => { const r = d.getBoundingClientRect(); return { n: d.className, x: r.x, y: r.y, w: r.width, h: r.height }; }));
  ok(boxes.length === 2, 'both panels are open', JSON.stringify(boxes));
  if (boxes.length === 2) { const [a, b] = boxes; const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; ok(!hit, 'the two panels do not overlap', JSON.stringify(boxes)); }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'review-clouds.png') });
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch {}
  console.log(`\n${pass} ok, ${fail} failed` + (problems.length ? '\nproblems: ' + problems.slice(0, 8).join(' | ') : ''));
  process.exit(fail ? 1 : 0);
}
