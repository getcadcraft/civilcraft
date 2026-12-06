#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-opv-props-1204.mjs — MW.86 follow-up (owner 2026-12-04): in the docked ribbon layout the Door / Window tool's options bar shows a
 * thumbnail that fits the bar (Flip does not move) and opens the full picture, and the Properties palette shows the next door's picture
 * ("Properties · New door") while the tool is on; a click there sets the next door; the thumbnail follows; leaving the tool gives View back.
 *   nice node tools/bimcraft-test/browser-opv-props-1204.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 * Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimopvprops'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const heading = () => page.evaluate(() => [...document.querySelectorAll('.ws-palette, [data-ws-palette], aside, section')].map((n) => n.querySelector(':scope > header span, :scope > header h2, :scope > header')?.textContent || '').find((x) => /^Properties/.test(x.trim()))?.trim() || '');
const setTool = (k) => page.evaluate((k) => window.bimcraftPicture.ext.setTool(k), k);
const box = () => page.evaluate(() => {
  const b = document.querySelector('[data-model-opv-thumb="door"]'), row = b?.closest('[data-mopts]'), f = row?.querySelector('[data-model-flip]');
  if (!b) return null;
  const r = b.getBoundingClientRect(), rr = row.getBoundingClientRect(), fr = f.getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), rowH: Math.round(rr.height), rowBottom: Math.round(rr.bottom), bottom: Math.round(r.bottom), flipX: Math.round(fr.left), visible: r.width > 0 };
});

try {
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'docked'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout) === 'docked', 'the docked ribbon layout is on');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'OpvProps'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building OpvProps/);
  await settled();
  await page.evaluate(() => window.bimcraftViews?.activatePlan?.());
  await page.waitForTimeout(800);

  console.log('== 1 the Door tool: thumbnail in the bar');
  await setTool('door');
  await page.waitForFunction(() => { const b = document.querySelector('[data-model-opv-thumb="door"]'); return b && b.getBoundingClientRect().width > 0; }, null, { timeout: 15000 });
  const b1 = await box();
  ok(b1 && b1.h <= b1.rowH && b1.bottom <= b1.rowBottom + 1, 'the thumbnail fits inside the bar (' + JSON.stringify(b1) + ')');
  await shot(page, '01-bar');
  const w = page.locator('[data-mopts="door"] [data-model-ow="door"]');
  await w.fill('1200'); await w.press('Enter');
  const b2 = await box();
  ok(b2.flipX === b1.flipX && b2.w === b1.w, 'a wider door: thumbnail and Flip stay put (' + b1.flipX + ' → ' + b2.flipX + ')');
  await w.fill('914'); await w.press('Enter');

  console.log('== 2 Properties shows the next door');
  await page.waitForSelector('[data-ws-opening-props]:not([hidden]) [data-opv-zone]', { timeout: 10000 });
  ok(/New door/.test(await heading()), 'the palette heading says New door (' + await heading() + ')');
  ok(await page.locator('[data-ws-opening-props] [data-opv-zone]').count() === 4, 'four places to click');
  ok(await page.evaluate(() => document.querySelector('.ws-view-props')?.hidden === true), 'View properties are put away meanwhile');
  await shot(page, '02-props');
  await page.locator('[data-ws-opening-props] [data-opv-zone="q-b-right"]').click();
  const st = await page.evaluate(() => ({ hand: window.bimcraftPlan.state.open.door.hand, face: window.bimcraftPlan.state.open.door.face }));
  ok(st.hand === 'b' && st.face === 'right', 'a click in Properties sets the next door (' + JSON.stringify(st) + ')');
  ok(await page.locator('[data-model-opv="door"] .opv-zone.cur[data-opv-zone="q-b-right"]').count() === 1, 'the bar thumbnail follows');
  await page.click('[data-mopts="door"] [data-model-flip]');   // the ribbon layouts keep their own keys (model-ui.js: H is the classic layout's), so the bar's Flip
  ok(await page.locator('[data-ws-opening-props] .opv-zone.cur[data-opv-zone="q-a-right"]').count() === 1, 'Flip in the bar flips, and the Properties picture follows');

  console.log('== 3 the pop-out from the thumbnail');
  await page.click('[data-model-opv-thumb="door"]');
  await page.waitForSelector('[data-model-opv-pop="door"]:not([hidden]) [data-opv-zone]');
  await shot(page, '03-pop');
  await page.locator('[data-model-opv-pop="door"] [data-opv-zone="q-b-left"]').click();
  ok(await page.evaluate(() => window.bimcraftPlan.state.open.door.hand) === 'b', 'a click in the pop-out sets it');
  ok(await page.locator('[data-ws-opening-props] .opv-zone.cur[data-opv-zone="q-b-left"]').count() === 1, 'Properties follows the pop-out');
  await page.mouse.click(700, 120);
  ok(await page.locator('[data-model-opv-pop="door"]').isHidden(), 'a click elsewhere closes the pop-out');

  console.log('== 4 the Window tool, then Select');
  await setTool('window');
  await page.waitForFunction(() => document.querySelector('[data-ws-opening-props]')?.dataset.kind === 'window', null, { timeout: 10000 }).catch(() => {});
  ok(/New window/.test(await heading()), 'Window tool: New window (' + await heading() + ')');
  await setTool('select');
  await page.waitForFunction(() => document.querySelector('[data-ws-opening-props]')?.hidden === true, null, { timeout: 10000 });
  ok(!/New/.test(await heading()), 'Select gives the palette back (' + await heading() + ')');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-failure').catch(() => {});
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log(`browser-opv-props-1204: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
