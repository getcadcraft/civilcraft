#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 900
/**
 * browser-drafting-addon.mjs — the Drafting interface style as an add-on (owner 2026-12-14: "the Drafting layout needs to be removed from the layouts ...
 * and made into an add-on"). Fixture: tools/workspace-test/drafting-addon-fixture.php (a lab tester with layout.drafting on the account's list).
 *   1. Signed out: no app lists Drafting anywhere in Settings › Global › Interface style.
 *   2. Signed in, add-on on the list (BimCraft, CadCraft): the add-on is fetched and started, Drafting shows under "From add-ons and files" and not
 *      with the built-in styles; picking it puts it on; a reload keeps it.
 *   3. Taken off the account's list: after a reload it is gone from the list and the app is back on another style.
 *   node tools/workspace-test/browser-drafting-addon.mjs     (root; takes the browser lock itself)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(ROOT, 'tmp/shots/drafting-addon'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const fx = (cmd, email = '') => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/workspace-test/drafting-addon-fixture.php', cmd, ...(email ? [email] : [])], { cwd: ROOT }).toString().trim().split('\n').pop());
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const state = (page) => page.evaluate(() => {
  const extra = [...document.querySelectorAll('[data-ws-extra-list] input[name="workspace"]')].map((i) => i.value);
  const builtin = [...document.querySelectorAll('[data-ws-set] input[name="workspace"]')].map((i) => i.value);
  return { live: Object.keys(window.ccWorkspaceAddonLayouts || {}), eng: window.ccWorkspaceEngine?.layout || null, extra, builtin,
    extraShown: !document.querySelector('[data-ws-extra]')?.hidden, cur: document.querySelector('[data-ws-cur] .shell-ws-name')?.textContent.trim() || '' };
});
const waitLive = async (page, want, ms = 30000) => { const t = Date.now(); let s; do { await page.waitForTimeout(1000); s = await state(page); } while ((s.live.includes('drafting') !== want) && Date.now() - t < ms); return s; };
const openSettings = async (page) => { await page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await page.waitForTimeout(600); await page.evaluate(() => [...document.querySelectorAll('dialog[open] [role="tab"], dialog[open] button')].find((x) => /^Global$/.test(x.textContent.trim()))?.click()); await page.waitForTimeout(400); await page.evaluate(() => [...document.querySelectorAll('dialog[open] button, dialog[open] a')].find((x) => /^Interface style$/.test(x.textContent.trim()))?.click()); await page.waitForTimeout(400); await page.evaluate(() => document.querySelector('[data-ws-trigger]')?.click()); await page.waitForTimeout(500); };
const ctxFor = async (cookie) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookie) { const [n, v] = cookie.split('='); await ctx.addCookies([{ name: n, value: v, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  return ctx;
};
let FX = null;
try {
  // 1. signed out
  console.log('— signed out');
  { const ctx = await ctxFor(null); const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push('out: ' + e.message));
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
    const s = await state(page);
    ok(!s.builtin.includes('drafting') && !s.extra.some((v) => /drafting/.test(v)) && !s.live.length, 'BimCraft signed out: Drafting is not in the style list at all', JSON.stringify(s));
    await ctx.close(); }
  // 2. signed in with the add-on
  FX = fx('up');
  ok(FX.added, 'the fixture account has Drafting interface style on its list', FX.message);
  for (const app of ['bimcraft', 'cadcraft']) {
    console.log('— signed in: ' + app);
    const ctx = await ctxFor(FX.cookie); const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(app + ': ' + e.message));
    await page.goto(BASE + '/lab/' + app, { waitUntil: 'domcontentloaded' });
    let s = await waitLive(page, true);
    ok(s.live.includes('drafting'), app + ': the add-on is fetched and started (its layout handed to the app)', JSON.stringify(s.live));
    await openSettings(page); s = await state(page);
    ok(s.extraShown && s.extra.includes('addon:drafting') && !s.builtin.includes('drafting'), app + ': Drafting is listed under "From add-ons and files", not with the built-in styles', JSON.stringify({ extra: s.extra, builtin: s.builtin.length }));
    await page.evaluate(() => document.querySelector('[data-ws-extra-list] input[value="addon:drafting"]')?.closest('label')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, app + '-1-listed.png') });
    await page.evaluate(() => { const r = document.querySelector('[data-ws-extra-list] input[value="addon:drafting"]'); r?.click(); }); await page.waitForTimeout(2500);
    s = await state(page);
    ok(s.eng === 'addon:drafting' && /^Drafting/.test(s.cur), app + ': picking it puts Drafting on (' + s.eng + ', box: ' + s.cur + ')');
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await page.screenshot({ path: path.join(SHOTS, app + '-2-on.png') });
    await page.reload({ waitUntil: 'domcontentloaded' }); s = await waitLive(page, true); await page.waitForTimeout(2000); s = await state(page);
    ok(s.eng === 'addon:drafting', app + ': after a reload Drafting comes back once the add-on starts (' + s.eng + ')');
    ok(!/could not be used here/.test(await page.evaluate(() => document.body.innerText)), app + ': no "could not be used" warning while the add-on starts');
    await ctx.close();
  }
  // 3. taken off the list
  console.log('— taken off the account');
  ok(fx('remove', FX.email).removed, 'the fixture account takes Drafting interface style off its list');
  { const ctx = await ctxFor(FX.cookie); const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push('removed: ' + e.message));
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(12000);
    await openSettings(page); const s = await state(page);
    ok(!s.live.length && !s.extra.includes('addon:drafting') && s.eng !== 'addon:drafting', 'BimCraft: after removing it, Drafting is gone from the list and not running (' + s.eng + ', box: ' + s.cur + ')', JSON.stringify(s));
    ok(!!s.cur, 'and the style box still shows a style (' + s.cur + ')');
    await page.screenshot({ path: path.join(SHOTS, 'bimcraft-3-removed.png') });
    await ctx.close(); }
  ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));
} finally {
  try { if (FX) fx('down', FX.email); } catch { /* best effort */ }
  await browser.close();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
