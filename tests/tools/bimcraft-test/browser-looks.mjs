#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-looks.mjs — MW.63 ready looks on the Color tab, in 3D (brief steps 1, 3, 7, 8; plans, per view and the PDF are not built yet).
 * Opens the generated fixture in /lab/bimcraft, picks White model, Pastel by kind, Off, switches the theme; fails on any console error.
 *   node tools/bimcraft-test/browser-looks.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimlooks'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const viewerState = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer;
  return { painted: v.meshes.every((m) => m.geometry.getAttribute('color') && m.material[0].vertexColors), clear: v.meshes.every((m) => !m.geometry.getAttribute('color') && !m.material[0].vertexColors) };
});
const rows = () => page.$$eval('[data-legend] button', (bs) => bs.map((b) => b.querySelector('.bc-lv').textContent + ' ' + b.querySelector('.n').textContent));

try {
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'looks-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({})) });
  await waitStatus(/^Opened /);
  await page.click('[data-view="iso"]');
  await page.click('[data-rtab="color"]');
  await page.waitForSelector('[data-color-field]');
  const opts = await page.$$eval('[data-color-field] option', (os) => os.map((o) => o.value).filter(Boolean));
  ok(opts[0] === 'look:white' && opts[1] === 'look:pastel' && opts.includes('cls'), 'the list starts with the two looks, then the properties (' + opts.slice(0, 3).join(', ') + ')');
  const before = await viewerState();
  ok(before.clear, 'before: the model has its own colours');

  console.log('== 1 White model');
  await page.selectOption('[data-color-field]', 'look:white');
  await waitStatus(/^Look: White model/);
  ok((await viewerState()).painted, 'the model is painted');
  ok((await rows()).join() === 'White model 11', 'legend: one row, ' + (await rows()).join());
  ok(await page.isVisible('[data-look-glass]'), 'a Keep glass box is shown');
  const col = await page.$eval('[data-legend-color="0"]', (e) => e.value);
  ok(col === '#ffffff', 'white on Paper (' + col + ')');
  await shot(page, 'looks-01-white');

  console.log('== 3 Pastel by kind');
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  const r = await rows();
  ok(r.join() === 'Walls 6,Floors and slabs 1,Doors 1,Stairs and railings 2,Furniture 1', 'legend with counts: ' + r.join(', '));
  ok(!(await page.isVisible('[data-look-glass]')), 'no Keep glass box for pastel');
  await shot(page, 'looks-02-pastel');
  await page.click('[data-legend-row="0"]');
  await waitStatus(/^Showing the 6 elements with Walls/);
  ok((await page.evaluate(() => window.bimcraftVis.state().isolated.length)) === 6, 'a click on Walls shows only the 6 walls');
  await page.keyboard.press('Shift+H');
  await waitStatus(/^Showing every element again/);
  ok((await page.evaluate(() => (window.bimcraftVis.state().isolated || []).length)) === 0, 'Shift+H brings all back');

  console.log('== 8 themes');
  const paper = await page.$eval('[data-legend-color="0"]', (e) => e.value);
  await page.evaluate(() => { document.documentElement.dataset.space = 'model'; });
  await page.waitForFunction((b) => document.querySelector('[data-legend-color="0"]').value !== b, paper);
  ok(true, 'Model theme repaints with its own soft colours');
  await shot(page, 'looks-03-pastel-model');
  await page.selectOption('[data-color-field]', 'look:white');
  await waitStatus(/^Look: White model/);
  ok((await page.$eval('[data-legend-color="0"]', (e) => e.value)) === '#d8dde3', 'white on Model is a light grey');
  await page.evaluate(() => { document.documentElement.dataset.space = 'paper'; });

  console.log('== change a colour, save as a scheme');
  await page.selectOption('[data-color-field]', 'look:pastel');
  await waitStatus(/^Look: Pastel by kind/);
  await page.$eval('[data-legend-color="0"]', (e) => { e.value = '#112233'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitStatus(/^Color changed/);
  const sc = await page.evaluate(() => window.bimcraftColor.scheme());
  ok(sc?.look === 'pastel' && sc.kinds[0].color === '#112233', 'the changed wall colour is in the look scheme');
  await page.evaluate(() => window.bimcraftColor.apply('look:pastel'));

  console.log('== 7 Off');
  await page.click('[data-color-off]');
  await waitStatus(/^Colors are back/);
  ok((await viewerState()).clear, 'Off: the model\'s own colours again');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-failure').catch(() => {});
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log(`browser-looks: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
