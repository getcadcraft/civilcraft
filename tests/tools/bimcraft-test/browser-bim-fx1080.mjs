#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-bim-fx1080.mjs — FX.1080: in SuperCad Studio (/supercad/use and /supercad/lab) BimCraft's "Start a new building" dialog showed text keys
 * (new.title, new.lede…). Cause: the hosted app's own './i18n.js' was a second module instance, never started with the app's words.
 * Opens the dialog in the Building panel and checks it reads words, and that the app's i18n.js is one instance however it is named.
 *   node tools/bimcraft-test/browser-bim-fx1080.mjs [--path /supercad/use]   (default: both /supercad/use and /supercad/lab; one at a time)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = process.argv.slice(2);
const paths = a.includes('--path') ? [a[a.indexOf('--path') + 1]] : ['/supercad/use', '/supercad/lab'];
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfx1080'], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const p of paths) {
  console.log(p);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  await page.goto('https://getcadcraft.com' + p, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.superWindow, null, { timeout: 90000 });
  await page.evaluate(() => window.superWindow.ready);
  await page.evaluate(() => document.querySelector('[data-panel-tab="bim"]').click());
  await page.waitForFunction(() => document.querySelector('[data-panel="bim"]')?.dataset.mount === 'ready', null, { timeout: 150000 });
  await page.waitForSelector('[data-panel="bim"] [data-new]', { state: 'attached', timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-panel="bim"] [data-new]').click());
  await page.waitForSelector('dialog[open] [data-new-ok]', { timeout: 30000 });
  const txt = await page.evaluate(() => document.querySelector('dialog[open]').innerText);
  ok(!/\bnew\.(title|lede|create|name)\b/.test(txt), 'the Start a new building dialog shows words, not keys', txt.slice(0, 120));
  ok(/Start a new building/.test(txt), 'the title reads "Start a new building"', txt.slice(0, 60));
  const same = await page.evaluate(async () => {
    const base = location.pathname.startsWith('/supercad/use') ? '/assets/apps/bimcraft/' + (document.querySelector('script[type=importmap]').textContent.match(/\/assets\/apps\/bimcraft\/([^/"]+)\/i18n\.js/) || [, 'dev'])[1] : '/assets/apps/bimcraft/dev';
    const ed = location.pathname.startsWith('/supercad/use') ? 'use' : 'lab';
    const a1 = await import(base + '/i18n.js'), a2 = await import(location.origin + '/supercad/' + ed + '/bimcraft/i18n.js');
    return a1 === a2;
  });
  ok(same, "BimCraft's i18n.js is one module instance by its app address and by its link address");
  await ctx.close();
}
await browser.close();
console.log(`\nbrowser-bim-fx1080: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
