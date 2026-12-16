#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-usenow.mjs: "Use now (Browser)" on /library/addons/game-racer (the lab listing; apps cadcraft + civilcraft), as the test admin.
 *   1. the button is on the listing page with the app named for a screen reader; the first app in the listing is the default
 *   2. a click opens /lab/cadcraft, the add-on game-racer is active (it was off), the Racer button is in the toolbar, ?addon= is gone from the address,
 *      and the app is remembered (localStorage cc-pref-app)
 *   3. back on the listing the remembered app is the main button; the menu opens CivilCraft: the same in /lab/civilcraft
 *   4. the switch-on is the person's own choice: a reload without the parameter keeps it active
 *   5. an id the app does not list does nothing (no error, the parameter is dropped)
 *   node tools/cadcraft-test/browser-usenow.mjs [--shots <dir>]
 * Run as root from inside the repo (a session for the test admin is minted by tools/cadcraft-test/admin.php). Cached Playwright Chromium.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(25000);
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const LISTING = BASE + '/library/addons/game-racer';
const state = () => page.evaluate(() => (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state);
const openApp = async (path) => {
  await page.waitForURL((u) => u.pathname === path, { timeout: 25000 });
  await page.waitForFunction(() => !!window.ccAddons, null, { timeout: 25000 });
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state !== undefined, null, { timeout: 25000 });
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state === 'active', null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
};
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);

  console.log('\n== 1. the listing page');
  await page.goto(LISTING, { waitUntil: 'networkidle' });
  const main = page.locator('.al-usenow-main > [data-un-app]');
  ok(await main.count() === 1 && (await main.innerText()).trim() === 'Use now (Browser)', 'the main button reads exactly "Use now (Browser)"');
  ok(await main.getAttribute('data-un-app') === 'cadcraft', 'default: the first app in the listing (CadCraft)');
  ok(/CadCraft/.test(await main.getAttribute('aria-label')), 'its aria-label names the app', await main.getAttribute('aria-label'));
  ok(await page.locator('.al-usenow-menu [data-un-app="civilcraft"]').count() === 1, 'CivilCraft is in the menu');
  await page.locator('.al-use').scrollIntoViewIfNeeded();
  if (SHOTS) await page.locator('.al-use').screenshot({ path: path.join(SHOTS, 'usenow-cta.png') });

  console.log('\n== 2. click: CadCraft opens with the add-on on');
  await main.click();
  await openApp('/lab/cadcraft');
  ok(await state() === 'active', 'game-racer is active in /lab/cadcraft', String(await state()));
  ok(await page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].some((b) => /Racer/.test(b.textContent + b.title + (b.ariaLabel || '')))), 'the Racer toolbar button exists');
  ok(!new URL(page.url()).search.includes('addon='), 'the ?addon= parameter is dropped from the address', page.url());

  console.log('\n== 3. the remembered app leads; the menu opens another');
  await page.goto(LISTING, { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => localStorage.getItem('cc-pref-app')) === 'cadcraft', 'cc-pref-app = cadcraft after the click');
  ok(await page.locator('.al-usenow-main > [data-un-app]').getAttribute('data-un-app') === 'cadcraft', 'CadCraft is the main button');
  await page.locator('.al-usenow-menu summary').click();
  await page.locator('.al-usenow-menu [data-un-app="civilcraft"]').click();
  await openApp('/lab/civilcraft');
  ok(await state() === 'active', 'game-racer is active in /lab/civilcraft', String(await state()));
  ok(await page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].some((b) => /Racer/.test(b.textContent + b.title + (b.ariaLabel || '')))), 'the Racer toolbar button exists in CivilCraft');
  await page.goto(LISTING, { waitUntil: 'networkidle' });
  const m2 = page.locator('.al-usenow-main > [data-un-app]');
  ok(await m2.getAttribute('data-un-app') === 'civilcraft' && (await m2.innerText()).trim() === 'Use now (Browser)', 'CivilCraft is now the main button, same label');
  ok(/CivilCraft/.test(await m2.getAttribute('aria-label')), 'aria-label follows', await m2.getAttribute('aria-label'));
  ok((await page.locator('.al-usenow-menu li [data-un-app="cadcraft"]').textContent()).trim() === 'Open in CadCraft', 'CadCraft moved to the menu');

  console.log('\n== 4. it stays on (the person\'s own choice)');
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.ccAddons && (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state !== undefined);
  await page.waitForTimeout(500);
  ok(await state() === 'active', 'a reload without the parameter keeps game-racer active', String(await state()));

  console.log('\n== 5. an id the app does not list');
  await page.goto(BASE + '/lab/cadcraft?addon=zz-not-an-addon&keep=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.ccAddons && window.ccAddons.list().length > 0);
  await page.waitForTimeout(500);
  ok(new URL(page.url()).search === '?keep=1', 'the parameter is dropped, others kept', page.url());
  await page.goto(BASE + '/lab/cadcraft?addon=' + encodeURIComponent('../x"<b>'), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.ccAddons);
  ok(problems.length === 0, 'no page error anywhere', problems.join(' | '));
} catch (e) {
  fail++; console.log('  FAIL test crashed — ' + (e && e.message));
}
await browser.close();
console.log(`\n${fail ? 'FAILED' : 'all passed'}: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
