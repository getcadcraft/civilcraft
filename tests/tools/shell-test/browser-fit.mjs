#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fit.mjs — "the menus don't fit this window" (assets/js/app-fit.js, owner 2026-11-01) in an app's dev build:
 *   - a roomy window: no question
 *   - a short window: the dialog asks, with Yes / No / Don't ask again / Learn more
 *   - Learn more shows the settings text and Back returns to the question
 *   - Yes: the drawing gets a bigger share of the window and the toolbar rows setting is one row
 *   - No: no more questions in that tab (a resize, a reload); Don't ask again: none in a new page either; ccFit.reset() asks again
 *   - /use (release builds) never loads it
 *
 *   node tools/shell-test/browser-fit.mjs [--apps cadcraft,bimcraft]
 * Run as root (a session minted for the shell's test admin). One app at a time.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const APPS = (opt('--apps') || 'cadcraft').split(',');
const SHOT = opt('--shot');
const SHORT_H = 560;   // the short window's height (see step 2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const curl = (url, cookie) => execFileSync('curl', ['-sk', '--resolve', 'getcadcraft.com:443:127.0.0.1', ...(cookie ? ['-b', cookie] : []), url], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' }));

console.log('== the release gate');
for (const slug of APPS) {
  ok(curl(`${BASE}/lab/${slug}`, minted.cookie).includes('app-fit.js'), `${slug}: /lab (dev) loads app-fit.js`);
  ok(!curl(`${BASE}/use/${slug}`).includes('app-fit.js'), `${slug}: /use (release) does not`);
}

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const pw = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, pw, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [cn, cv] = minted.cookie.split('=');
const newCtx = async (w, h) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-app-settings:' + location.pathname.split('/')[2], JSON.stringify({ ui: 1.4 })); } catch (e) { /* none */ } });   // a scaled-up interface, as on a zoomed screen
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  return ctx;
};
const asking = (page) => page.evaluate(() => !!document.querySelector('dialog.shell-fit[open]'));
const share = (page) => page.evaluate(() => window.ccFit.measure().share);
const bars = (page) => page.evaluate(() => window.ccFit.measure().top);   // how far down the window the toolbars reach
// 2026-11-29 (FX.176 item 7): BimCraft starts with no model (no canvas, only the app bar), so it is never short; open a small model first.
// The shell measures on load and on resize, so a resize after the model is in makes it look again, as a person's window change would.
const MODEL = { bimcraft: { file: path.join(REPO, 'fixtures/bimcraft/small-house.ifc'), input: '[data-file]', done: /^Opened / } };
const withModel = async (p, slug) => {
  const m = MODEL[slug]; if (!m) return;
  await p.setInputFiles(m.input, m.file);
  await p.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), m.done.source, { timeout: 90000 });
  await p.evaluate(() => window.dispatchEvent(new Event('resize')));
};
const open = async (ctx, slug) => { const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('  pageerror: ' + e.message)); await p.goto(`${BASE}/lab/${slug}`, { waitUntil: 'load' }); await p.waitForFunction(() => !!window.ccFit, null, { timeout: 15000 }); await withModel(p, slug); return p; };
const click = (page, a) => page.evaluate((x) => document.querySelector(`dialog.shell-fit [data-fit="${x}"]`).click(), a);

try {
  for (const slug of APPS) {
    console.log(`\n== ${slug}`);
    // 1. a roomy window
    // 2026-11-11 (bk-shell-10): was 1600 x 1100. With the interface at 1.4 CadCraft's toolbar wraps to 438 px there and the drawing keeps
    // 351 px = 32 % of the height, under the 40 % at which the question is rightly asked. The frozen 0.9 build (/use/cadcraft) has the
    // same bars at that size, so the window stopped being roomy before today; the measuring code is unchanged. A taller window is roomy.
    let ctx = await newCtx(1600, 1700);
    let page = await open(ctx, slug);
    await sleep(3500);
    const roomy = await share(page);
    ok(!(await asking(page)), `roomy window (drawing ${Math.round(roomy * 100)}% of the height): no question`);
    await ctx.close();

    // 2. a short window
    // 2026-11-29 (FX.176): was 1440 x 640. CadCraft's toolbar is one row now (19 % of the window at 640), so its drawing keeps 315 px = 49 %:
    // over both the 40 % share and the 260 px floor, rightly no question. At 560 it is 42 % / 235 px, under the floor: short.
    ctx = await newCtx(1440, SHORT_H);
    page = await open(ctx, slug);
    await page.waitForFunction(() => !!document.querySelector('dialog.shell-fit[open]'), null, { timeout: 12000 }).catch(() => {});
    const before = await share(page), barsBefore = await bars(page);
    // 2026-11-29 (FX.176 item 7): an app with thin bars (BimCraft with a model open: 88 % of the height at 1440 x 560) is not short by the
    // shell's own measure, so no question is the right answer there; an app the shell measures as tight must be asked.
    const m0 = await page.evaluate(() => window.ccFit.measure());
    if (!(await asking(page)) && !m0.tight && before >= 0.55) {
      ok(true, `short window: this app's bars leave the drawing ${Math.round(before * 100)}% of the height (${m0.height} px), so no question (right for this app)`);
      await ctx.close(); continue;
    }
    ok(await asking(page), `short window (drawing ${Math.round(before * 100)}% of the height): the question is asked`);
    if (!(await asking(page))) {   // 2026-11-11: an app whose start page has no drawing yet (BimCraft before a model is open: no canvas, only the app bar) is never short, so there is no dialog to test; say so and go on instead of stopping the run on a missing dialog
      console.log('  note ' + slug + ': the short window is not short for this app as it starts (no drawing canvas yet); the dialog checks are skipped');
      await ctx.close(); continue;
    }
    if (SHOT) await page.screenshot({ path: path.join(SHOT, `fit-${slug}-ask.png`) });
    const text = await page.evaluate(() => document.querySelector('dialog.shell-fit').innerText);
    ok(/%/.test(text) && !/shell\.fit\./.test(text), 'the words are real text (no bare keys), with the percentage');
    const names = await page.evaluate(() => [...document.querySelectorAll('dialog.shell-fit [data-fit-ask-row] button')].map((b) => b.textContent));
    ok(names.length === 4 && names.every(Boolean), `four buttons: ${names.join(' | ')}`);

    await click(page, 'more');
    ok(await page.evaluate(() => !document.querySelector('[data-fit-more]').hidden && document.querySelector('[data-fit-ask]').hidden), 'Learn more shows the menu layout and full screen text');
    if (SHOT) await page.screenshot({ path: path.join(SHOT, `fit-${slug}-more.png`) });
    await click(page, 'back');
    ok(await page.evaluate(() => document.querySelector('[data-fit-more]').hidden && !document.querySelector('[data-fit-ask]').hidden), 'Back returns to the question');

    await click(page, 'yes');
    await sleep(1500);
    const after = await share(page), barsAfter = await bars(page);
    ok(!(await asking(page)), 'Yes closes the dialog');
    // 2026-11-29 (FX.176, FX.655): CadCraft already squeezes its own bars in a short window, so Yes may not shrink them further; what Yes must do
    // is give the drawing more room and never make the bars taller (before FX.655 they grew 21 % -> 27 %).
    ok(barsAfter <= barsBefore + 0.01 && after > before + 0.03, `Yes gives the drawing more room: ${Math.round(before * 100)}% → ${Math.round(after * 100)}% of the height; the toolbars took ${Math.round(barsBefore * 100)}%, now ${Math.round(barsAfter * 100)}%`);
    if (SHOT) await page.screenshot({ path: path.join(SHOT, `fit-${slug}-after.png`) });
    await ctx.close();

    // 3. No: nothing more in this tab
    ctx = await newCtx(1440, SHORT_H);
    page = await open(ctx, slug);
    await page.waitForFunction(() => !!document.querySelector('dialog.shell-fit[open]'), null, { timeout: 12000 }).catch(() => {});
    await click(page, 'no');
    ok(!(await asking(page)), 'No closes the dialog');
    await page.setViewportSize({ width: 1430, height: SHORT_H - 10 });
    await sleep(2800);
    ok(!(await asking(page)), 'No: a resize does not ask again');
    await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => !!window.ccFit); await withModel(page, slug); await sleep(3500);
    ok(!(await asking(page)), 'No: a reload in the same tab does not ask again');

    // 4. Don't ask again: a new page too; reset brings it back
    const p2 = await open(ctx, slug);   // same context = same localStorage, new tab = fresh sessionStorage
    await p2.waitForFunction(() => !!document.querySelector('dialog.shell-fit[open]'), null, { timeout: 12000 }).catch(() => {});
    ok(await asking(p2), 'a new tab (No is per tab) asks again');
    await click(p2, 'never');
    ok(!(await asking(p2)) && (await p2.evaluate(() => localStorage.getItem('cc-fit'))) === 'never', "Don't ask again is kept");
    const p3 = await open(ctx, slug); await sleep(3500);
    ok(!(await asking(p3)), "Don't ask again: a new tab is not asked");
    await p3.evaluate(() => window.ccFit.reset());
    ok(await p3.evaluate(() => window.ccFit.check(false)), 'ccFit.reset() lets the question come back');
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
