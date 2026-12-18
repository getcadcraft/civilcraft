#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-newhere.mjs — "I'm new…" (assets/js/app-newhere.js, assets/layouts/elements/app-newhere.inc) in an app's dev build:
 *   - /use (release builds) never reads the lab's script (releases load their own locked copy, from 0.12.1)
 *   - first visit: the one-line offer appears; "No thanks" remembers (cc-newhere = skipped) and it does not come back
 *   - tours switched off in Settings: no offer
 *   - Help › I'm new… opens the card; six steps (welcome, choose your layout, apps, settings, help, done) with Next (MW.973: browser-newhere-layout.mjs covers the layout step)
 *   - the apps step lists all eight, marks this one "You are here" and suggests the one picked in step 1
 *   - the settings step: the tours checkbox writes cc-tours; "Open Settings" steps the card aside and it returns when Settings closes
 *   - the help step: "Show me" opens the Help panel
 *   - Finish remembers (cc-newhere = done); Esc closes without changing a finished tour
 *
 *   node tools/shell-test/browser-newhere.mjs [--apps cadcraft,bimcraft]
 * Run on the workstation (tools/gpu-remote/run.sh --lab) or as root here. One app at a time.
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const APPS = (opt('--apps') || 'cadcraft').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const newCtx = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  return ctx;
};

console.log('== the release gate');
for (const slug of APPS) {
  const lab = await newCtx(), pub = await browser.newContext();
  ok((await (await lab.request.get(`${BASE}/lab/${slug}`)).text()).includes('app-newhere.js'), `${slug}: /lab (dev) loads app-newhere.js`);
  ok(!(await (await pub.request.get(`${BASE}/use/${slug}`)).text()).includes('assets/scripts/app-newhere.js'), `${slug}: /use (release) does not read the lab's script`);
  await lab.close(); await pub.close();
}

const open = async (ctx, slug) => { const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('  pageerror: ' + e.message)); await p.goto(`${BASE}/lab/${slug}`, { waitUntil: 'load' }); await p.waitForFunction(() => !!window.cadcraftNewHere, null, { timeout: 15000 }); return p; };
const card = (p) => p.evaluate(() => { const c = document.querySelector('[data-newhere]'); return !!c && c.matches(':popover-open'); });
const title = (p) => p.evaluate(() => document.querySelector('[data-newhere-title]').textContent);
const store = (p, k) => p.evaluate((x) => localStorage.getItem(x), k);
const press = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
const offerShown = (p) => p.evaluate(() => !!document.querySelector('.nh-offer'));

try {
  for (const slug of APPS) {
    console.log(`\n== ${slug}`);
    // 1. the offer, once
    let ctx = await newCtx();
    let page = await open(ctx, slug);
    await sleep(4500);
    ok(await offerShown(page), 'first visit: the offer appears');
    await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]').click());
    ok(!(await offerShown(page)) && (await store(page, 'cc-newhere')) === 'skipped', '"No thanks": gone, remembered as skipped');
    await page.reload({ waitUntil: 'load' }); await sleep(4500);
    ok(!(await offerShown(page)), 'after a reload: no second offer');
    await ctx.close();

    // 2. tours off: no offer
    ctx = await newCtx();
    await ctx.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); } catch (e) { /* none */ } });
    page = await open(ctx, slug); await sleep(4500);
    ok(!(await offerShown(page)), 'First-time tours off: no offer');

    // 3. the tour from Help
    await press(page, '[data-help-open]'); await sleep(600);
    ok(await page.evaluate(() => !!document.querySelector('[data-help-panel] [data-newhere-open]')), 'the Help panel carries "I\'m new…"');
    await press(page, '[data-help-panel] [data-newhere-open]'); await sleep(300);
    ok(await card(page), 'the card opens');
    ok((await title(page)) === 'Welcome', 'step 1: Welcome');
    await page.selectOption('#nh-task', '1');          // building models → BimCraft
    await press(page, '[data-newhere-next]');
    ok((await title(page)) === 'Choose your layout' && (await page.evaluate(() => document.querySelectorAll('.nh-look').length)) === 4, 'step 2: choose your layout, four previews');
    await press(page, '[data-newhere-next]');
    ok((await title(page)) === 'The eight apps', 'step 3: the eight apps');
    const apps = await page.evaluate(() => ({ n: document.querySelectorAll('.nh-app').length, here: document.querySelector('.nh-here .nh-app-name')?.firstChild.textContent, pick: document.querySelector('.nh-rec .nh-app-name')?.firstChild.textContent }));
    ok(apps.n === 8, 'all eight apps are listed');
    ok(apps.here && apps.pick === 'BimCraft', `this app is marked; the suggestion follows step 1 (${apps.pick})`);
    ok((await page.evaluate(() => document.querySelector('[data-newhere-next]').textContent)) === 'Next', 'the Next button has its words (no raw key)');
    ok(await page.evaluate(() => [...document.querySelectorAll('.newhere .nh-foot button')].filter((b) => b.getClientRects().length).map((b) => b.dataset.newhereNext !== undefined).join() === 'true' && !!document.querySelector('[data-newhere-close]').getClientRects().length), 'one button, Next: no Back or Skip, the X closes (owner 2026-11-12)');
    await press(page, '[data-newhere-next]');
    ok((await title(page)) === 'Settings', 'step 4: Settings');
    await page.evaluate(() => document.querySelector('.newhere .nh-check input').click());
    ok((await store(page, 'cc-tours')) === null, 'the tours checkbox (turned on) removes cc-tours');
    await press(page, '[data-k="settings"]'); await sleep(500);
    ok(!(await card(page)) && (await page.evaluate(() => !!document.querySelector('[data-app-settings][open]'))), 'Open Settings: the card steps aside, Settings is open');
    await page.evaluate(() => document.querySelector('[data-app-settings]').close()); await sleep(300);
    ok(await card(page), 'Settings closed: the card is back on the same step');
    ok((await title(page)) === 'Settings', '… still on Settings');
    await press(page, '[data-newhere-next]');
    ok((await title(page)) === 'Help and information', 'step 5: Help and information');
    await press(page, '.nh-row .nh-btn');              // the first row: Help panel
    await sleep(400);
    ok(await page.evaluate(() => !document.querySelector('[data-help-panel]').hidden), 'Show me opens the Help panel');
    await press(page, '[data-newhere-next]');
    ok((await title(page)) === "You're set", 'step 6: done');
    ok((await page.evaluate(() => document.querySelector('[data-newhere-next]').textContent)) === 'Finish', 'the last step says Finish');
    await press(page, '[data-newhere-next]');
    ok(!(await card(page)) && (await store(page, 'cc-newhere')) === 'done', 'Finish: closed, remembered as done');
    await page.evaluate(() => window.cadcraftNewHere.open(0)); await page.keyboard.press('Escape'); await sleep(200);
    ok(!(await card(page)) && (await store(page, 'cc-newhere')) === 'done', 'Esc closes; a finished tour stays finished');
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
