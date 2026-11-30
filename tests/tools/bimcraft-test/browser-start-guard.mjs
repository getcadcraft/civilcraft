#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-start-guard.mjs — suggestion #2112 ("started in Edge, then unresponsive after a promise error"), 2026-11-24. Headless Chromium (Edge is Chromium).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-start-guard.mjs [--shots <dir>] [--use]
 * Run as root (a session minted for its own test admin). For /lab/bimcraft, in several browsers' conditions:
 *   plain · Edge's user agent · a content blocker's "/stat.js?" rule (EasyPrivacy) · WebGPU off · storage that throws (strict privacy) · a phone-width window
 * each must start (start-guard.js sets html[data-bc-start=ok]) with no page error, no unhandled rejection and no console error.
 * Then a file the app needs is blocked on purpose (room-reverb.js): the page must show the readable "could not finish starting" card naming it.
 * --use also shows the released /use build under the "/stat.js?" rule (the reported failure; read only, nothing there is changed).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
const USE = process.argv.includes('--use');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0';
const STAT_RULE = /\/stat\.js\?/;   // EasyPrivacy "/stat.js?" (checked 2026-11-24 against easyprivacy.txt line 2307)

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimstartguard'], { encoding: 'utf8' }));
const baseArgs = ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const STORAGE_OFF = () => {
  const deny = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  for (const k of ['localStorage', 'sessionStorage']) { try { Object.defineProperty(window, k, { configurable: true, get: deny }); } catch (e) { /* none */ } }
  try { Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => ({ open: deny, deleteDatabase: deny, databases: () => Promise.reject(new DOMException('denied', 'SecurityError')) }) }); } catch (e) { /* none */ }
};
const WATCH = () => {
  window.__rej = [];
  window.addEventListener('unhandledrejection', (e) => { try { window.__rej.push(String((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); } catch (x) { window.__rej.push('?'); } });
};

async function run(name, { args = [], ua, viewport = { width: 1440, height: 900 }, block, init, url = BASE + '/lab/bimcraft?space=paper', expectFail = null }) {
  console.log('== ' + name);
  const browser = await chromium.launch({ executablePath: exe, args: [...baseArgs, ...args] });
  const problems = [], requested = [], blocked = [];
  try {
    const ctx = await browser.newContext({ viewport, userAgent: ua, serviceWorkers: 'block' });
    await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    await ctx.addInitScript(WATCH);
    if (init) await ctx.addInitScript(init);
    if (block) await ctx.route((u) => block.test(u.href), (r) => { blocked.push(r.request().url()); return r.abort('blockedbyclient'); });
    const page = await ctx.newPage();
    page.on('request', (r) => requested.push(r.url()));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 120000 });
    if (url.includes('/lab/')) {
      await page.waitForFunction(() => document.documentElement.hasAttribute('data-bc-start'), null, { timeout: 120000 });
      const state = await page.getAttribute('html', 'data-bc-start');
      if (expectFail) {
        ok(state === 'failed', 'the start check saw the failure', state);
        const txt = (await page.textContent('[data-bc-start-fail]').catch(() => '')) || '';
        ok(/could not finish starting/.test(txt), 'a readable card says BimCraft could not finish starting');
        ok(txt.includes(expectFail), 'the card names ' + expectFail, txt.slice(0, 200));
        ok(await page.isVisible('[data-bc-start-fail] button'), 'it offers Reload');
      } else {
        ok(state === 'ok', 'started (data-bc-start=ok) in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s', state);
        ok(!(await page.$('[data-bc-start-fail]')), 'no failure card');
        await page.waitForTimeout(2500);   // start-up promises settle
        const rej = await page.evaluate(() => window.__rej);
        ok(rej.length === 0, 'no unhandled promise rejection', rej.join(' | ').slice(0, 400));
        ok(problems.length === 0, 'no page error or console error', problems.join(' | ').slice(0, 400));
        ok(!requested.some((u) => STAT_RULE.test(u)), 'nothing asked for ".../stat.js?" (a blocker rule)');
        // the app answers: the file picker is wired (bimcraft.js ran) and the status line is there
        ok(await page.evaluate(() => !!document.querySelector('[data-file]')), 'the file picker is on the page');
      }
    } else {
      // released build: read only. Does its entry module run under the rule?
      await page.waitForTimeout(4000);
      const entry = await page.evaluate(() => { const s = [...document.querySelectorAll('script[type="module"]')].map((x) => x.src).find((x) => /\/assets\/apps\/bimcraft\/[^/]+\/bimcraft\.js/.test(x)); return s ? import(s).then(() => 'ran', (e) => 'failed: ' + e.message) : 'no entry'; });
      console.log('  info released entry module: ' + entry + '; blocked: ' + blocked.map((u) => u.split('/').pop()).join(', '));
    }
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name.replace(/[^a-z0-9]+/gi, '-') + '.png') });
  } finally { await browser.close(); }
}

await run('plain', {});
await run('Edge user agent + the "/stat.js?" blocker rule', { ua: EDGE_UA, block: STAT_RULE });
await run('WebGPU off, software GL', { args: ['--disable-features=WebGPU', '--disable-gpu'] });
await run('storage blocked (strict privacy)', { init: STORAGE_OFF });
await run('phone-width window', { viewport: { width: 390, height: 780 } });
await run('a needed file blocked on purpose', { block: /\/room-reverb\.js/, expectFail: 'room-reverb.js' });
if (USE) await run('released /use build under the "/stat.js?" rule', { ua: EDGE_UA, block: STAT_RULE, url: BASE + '/use/bimcraft?space=paper' });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
