#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-looks3d-sheet.mjs — MW.353 (0.14): a saved 3D view, with its look and mood, on a sheet, in the real /lab page. Sample house; save
 * a Toon / Evening view; place it; PDF; change the view to Clay; save the IFC and reopen; delete the view.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw353 --lab -- tools/bimcraft-test/browser-looks3d-sheet.mjs
 */
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const IFC = path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bimcraft-looks3d-sheet');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + JSON.stringify(d).slice(0, 400) : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'bimcraft.sheets.paper': 'a3', 'cc-newhere': 'skipped', 'cc-tours': 'off' })) localStorage.setItem(k, v); } catch (e) { /* private mode */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push('console ' + m.text()); });
const D = '[data-sh-dialog]';
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const viewer = () => page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, c = v.renderer.domElement; return { look: v.look, time: v.time, size: c.width + 'x' + c.height, cam: v.camera.position.toArray().map((x) => x.toFixed(3)).join() + ' ' + v.camera.fov + ' ' + v.camera.aspect.toFixed(3) }; });
const open = async (file) => {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForSelector('[data-look-set]', { state: 'visible' });
  await page.waitForTimeout(1500);
};
const modelOn = async () => {
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length && window.bimcraftViews; }, null, { timeout: 120000 });
  await page.waitForTimeout(1000);
};
const saveView = async (look, mood) => {
  await page.selectOption('[data-look-set]', look); await page.selectOption('[data-mood-set]', mood); await page.waitForTimeout(600);
  if (!await page.isVisible('[data-view-name]')) await page.click('[data-saved-views]');
  await page.fill('[data-view-name]', 'Street'); await page.click('[data-view-save]'); await page.waitForTimeout(900);
};
const picture = () => page.evaluate((d) => { const i = document.querySelector(d + ' [data-sh-stage] > svg:first-child image'); return i ? { href: i.getAttribute('href'), w: +i.getAttribute('width'), h: +i.getAttribute('height') } : null; }, D);
const keep = (p, name) => { if (p) fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(p.href.split(',')[1], 'base64')); };
const sheetText = () => page.$eval(D + ' [data-sh-stage] > svg:first-child', (n) => n.textContent);
const openSheet = async () => { await page.evaluate(() => window.bimcraftViews.api.openSheet(window.bimcraftViews.state.sheets.find((x) => x.number === 'A-930').id)); await page.waitForSelector(D + '[open]'); await page.waitForTimeout(800); };
const close = async () => { await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' }); };

try {
  await open(IFC);
  await modelOn();
  await saveView('toon', 'evening');
  await page.selectOption('[data-look-set]', 'shaded'); await page.selectOption('[data-mood-set]', 'day'); await page.waitForTimeout(600);
  const before = await viewer();
  console.log('== 1 place the saved view on a sheet');
  await page.evaluate(() => window.bimcraftViews.api.openSheet(null)); await page.waitForSelector(D + '[open]');
  await page.fill(D + ' [data-sh-number]', 'A-930');
  ok(await page.locator(D + ' [data-sh-add="view3d:Street"]').count() === 1, 'the sheet list offers the saved 3D view');
  await page.click(D + ' [data-sh-add="view3d:Street"]'); await page.waitForTimeout(1500);
  const toon = await picture();
  keep(toon, 'sheet-toon');
  ok(toon && toon.w === 945 && toon.h === 650 && toon.href.length > 8000, 'the box holds a 150 dpi picture of 160 x 110 mm', toon && { w: toon.w, h: toon.h, n: toon.href.length });
  ok(/No scale/.test(await sheetText()) && /Street/.test(await sheetText()), 'the caption reads the view name and No scale');
  ok(await page.isDisabled(D + ' [data-sh-scale]') && await page.isVisible(D + ' [data-sh-box="w"]'), 'no scale to pick; the box has a width and a height');
  const after = await viewer();
  ok(JSON.stringify(after) === JSON.stringify(before), 'the live 3D view is as it was (look, time, camera, canvas size)', { before, after });
  await shot('1-sheet-toon');
  console.log('== 2 PDF');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(D + ' [data-sh-pdf]')]);
  const pdfFile = path.join(SHOTS, 'sheet.pdf'); await dl.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile).toString('latin1');
  ok(/\/Subtype \/Image \/Width 945 \/Height 650/.test(pdf) && /DCTDecode/.test(pdf) && / cm \/Im0 Do/.test(pdf), 'the PDF carries and draws the picture');
  await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await page.waitForTimeout(1500);
  console.log('== 3 the saved view becomes Clay');
  await saveView('clay', 'day');
  await page.selectOption('[data-look-set]', 'shaded'); await page.waitForTimeout(600);
  await openSheet();
  const clay = await picture();
  keep(clay, 'sheet-clay');
  ok(clay && clay.href !== toon.href, 'the picture follows the changed view');
  await shot('3-sheet-clay');
  await close();
  console.log('== 4 save the IFC and reopen');
  const [ifcDl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save], [data-model-save], [data-file-save]').click())]);
  const ifc = path.join(SHOTS, 'sample-sheet.ifc'); await ifcDl.saveAs(ifc);
  await open(ifc);
  await modelOn();
  await page.waitForFunction(() => (window.bimcraftViews.state.sheets || []).some((s) => s.number === 'A-930'), null, { timeout: 60000 });
  await openSheet();
  const again = await picture();
  keep(again, 'sheet-reopened');
  ok(again && again.w === 945 && again.href.length > 8000, 'reopened: the box is back with its picture');
  await shot('4-reopened');
  await close();
  console.log('== 5 delete the saved view');
  if (!await page.isVisible('[data-view-name]')) await page.click('[data-saved-views]');
  await page.click('[data-view-delete="0"]'); await page.waitForTimeout(900);
  await openSheet();
  ok(!await picture() && /The saved 3D view Street is gone/.test(await sheetText()), 'the box says the view is gone');
  ok(await page.locator(D + ' [data-sh-view="0"]').count() === 1, 'the box can still be picked (and removed)');
  await shot('5-gone');
  await close();
  ok(!errors.length, 'no page errors', errors.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 5).join(' | '));
  try { await shot('fail'); } catch (e2) { /* the page is gone */ }
} finally {
  console.log(`\n3D view on a sheet in the browser: ${pass} passed, ${fail} failed (shots in ${SHOTS})`);
  await browser.close();
}
process.exit(fail ? 1 : 0);
