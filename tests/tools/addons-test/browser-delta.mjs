#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tmp/addons-delta
/**
 * browser-delta.mjs — add-on updates fetch only the files that changed, in a real lab app.
 *
 *   node tools/addons-test/delta-fixture.mjs tmp/addons-delta cadcraft      (where PHP is)
 *   tools/gpu-remote/run.sh --session delta --lab -- tools/addons-test/browser-delta.mjs
 *
 * Part 1, a signed 40-file test add-on (a throwaway key, added to the page's trust.js by a request route; its packages and the account list are answered from the
 * fixture): install 1.0.0, Settings shows the size of the update, Update all asks for the list and one file, 1.1.0 runs after a reload; a damaged answer
 * falls back to the whole package; Roll back returns 1.0.0. Part 2, a published add-on from the real server with its real signature: only the account list is stood in.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const DIR = path.join(REPO, 'tmp/addons-delta');
const SHOTS = path.join(REPO, 'tmp/shots/addons-delta');
fs.mkdirSync(SHOTS, { recursive: true });
const FX = JSON.parse(fs.readFileSync(path.join(DIR, 'fixture.json'), 'utf8'));
const APP = 'cadcraft';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch({ webgl: true });
const problems = [], net = [], refused = [];
let version = '1.0.0', corrupt = false, real = null;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((a) => { try { if (!sessionStorage.getItem('cc-addons-account:' + a + ':token')) sessionStorage.setItem('cc-addons-account:' + a + ':token', 'ccu_' + 't'.repeat(40)); } catch { /* blocked */ } }, APP);
  await ctx.route(/\/api\/library\/connect-auto(\?|$)/, (r) => r.fulfill({ status: 204, body: '' }));
  // the site rate-limits this one over the many reloads here (429); it has no part in an update
  await ctx.route(/\/api\/account\/library-session(\?|$)/, (r) => r.fulfill({ status: 204, body: '' }));
  await ctx.route(/\/api\/v1\/account\/addons(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { items: r.request().method() === 'GET' ? [real || FX.items[version]] : [] } }) }));
  await ctx.route(new RegExp('/assets/apps/' + APP + '/dev/addons/trust\\.js'), async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace('export const TRUSTED_KEYS = {', 'export const TRUSTED_KEYS = { ' + JSON.stringify(FX.keyId) + ': ' + JSON.stringify(FX.publicKey) + ',');
    await route.fulfill({ response: res, body });
  });
  await ctx.route(new RegExp('/addons/package/' + FX.id.replace('.', '\\.') + '/'), (route) => {
    const u = new URL(route.request().url());
    const a = FX.answers[u.pathname.split('/').pop() + '|' + (u.searchParams.get('format') || '') + '|' + (u.searchParams.get('files') || '')];
    if (!a) return route.fulfill({ status: 404, body: '' });
    const body = fs.readFileSync(path.join(DIR, a.file));
    if (corrupt && u.searchParams.get('files')) body[body.length - 1] ^= 1;   // the test hook: a damaged changed file
    return route.fulfill({ status: 200, contentType: a.type, body });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message.slice(0, 300)));
  // the stand-in token is no real one, so the site's other account calls answer 401; they are named, and nothing else may fail
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/addons/package/')) net.push(u.pathname.replace('/addons/package/', '') + u.search); });

  const boot = async () => {
    await page.goto(BASE + '/lab/' + APP, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.ccAddons && !!window.ccAddonsAccount && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 120000 });
    await page.waitForTimeout(2500);
  };
  const running = () => page.evaluate((id) => { const a = window.ccAddons.list().find((x) => x.id === id); return { ran: globalThis.ccDeltaRan || null, state: a && a.state, version: a && a.version, reason: a && a.reason }; }, FX.id);
  const stored = () => page.evaluate(async (id) => { const p = await window.ccAddonsAccount.packages.get(id); if (!p) return null; const v = await window.ccAddonsAccount.trust.verifyPackage(p); return { version: p.manifest.version, files: Object.keys(p.files).length, signed: v.ok }; }, FX.id);
  const openUpdates = async () => {
    await page.click('[data-settings-open]');
    if (await page.isVisible('[data-settings-tab="general"]')) await page.click('[data-settings-tab="general"]');
    const nav = '.shell-sec-nav button:has-text("Your add-ons")';
    await page.waitForSelector(nav, { timeout: 15000 }).then(() => page.click(nav)).catch(() => {});
    await page.waitForSelector('[data-addons-account-set]', { state: 'visible', timeout: 15000 });
    await page.click('[data-addons-account-set] button:has-text("Check for updates")');
    await page.waitForSelector('[data-addons-account-set] button:has-text("Update all together")', { timeout: 20000 });
  };

  console.log('— test add-on, 40 files');
  await boot();
  console.log('  ' + await machine(page));
  let r = await page.evaluate(async (id) => { await window.ccAddonsAccount.sync(); return window.ccAddonsAccount.ensure(id); }, FX.id);
  ok(r.ok, '1.0.0 is installed', JSON.stringify(r));
  await boot();
  let a = await running();
  ok(a.ran === '1.0.0' && a.state === 'active', 'and runs after a reload', JSON.stringify(a));

  for (const damaged of [false, true]) {
    corrupt = damaged;
    version = '1.1.0'; net.length = 0;
    await openUpdates();
    const text = await page.textContent('[data-addons-account-set]');
    ok(/Delta test: 1\.0\.0 to 1\.1\.0 · 1 KB to download/.test(text), 'Settings shows the update with the size of what changed', text.slice(0, 400));
    await page.screenshot({ path: path.join(SHOTS, damaged ? '03-damaged-before.png' : '01-update-size.png') });
    net.length = 0;
    await page.click('[data-addons-account-set] button:has-text("Update all together")');
    await page.waitForSelector('[data-addons-account-set] >> text=Updated 1 together.', { timeout: 20000 });
    console.log('  network: ' + net.join('  '));
    const part = FX.id + '/1.1.0?format=bin&files=' + FX.changed;
    if (!damaged) ok(net.length === 2 && net[0] === FX.id + '/1.1.0?format=list' && net[1] === part, 'the list and one file are fetched, nothing else', net.join(' '));
    else ok(net.length === 3 && net[1] === part && net[2] === FX.id + '/1.1.0?format=bin', 'the damaged file: the whole package is fetched instead', net.join(' '));
    let s = await stored();
    ok(s && s.version === '1.1.0' && s.files === 40 && s.signed, 'stored: 1.1.0, 40 files, signature checked', JSON.stringify(s));
    await boot();
    a = await running();
    ok(a.ran === '1.1.0' && a.version === '1.1.0' && a.state === 'active', 'the add-on runs 1.1.0 after a reload', JSON.stringify(a));
    r = await page.evaluate((id) => window.ccAddonsAccount.rollBack([id]), FX.id);
    s = await stored();
    ok(r.ok && s.version === '1.0.0' && s.signed, 'Roll back returns 1.0.0', JSON.stringify([r, s]));
    version = '1.0.0';   // or the next start would update again by itself
    await boot();
    a = await running();
    ok(a.ran === '1.0.0' && a.state === 'active', 'and 1.0.0 runs again', JSON.stringify(a));
  }

  console.log('— a published add-on, the real server and signature');
  corrupt = false;
  const item = async (v) => page.evaluate(async (ver) => {
    const url = '/addons/package/energyplus/' + ver;
    const raw = new Uint8Array(await (await fetch(url, { cache: 'no-store' })).arrayBuffer());
    const sha256 = await window.ccAddonsAccount.trust.sha256Hex(raw);
    return { id: 'energyplus', kind: 'addon', class: 'code', name: 'EnergyPlus', available: true, how: 'download', needs: [], size_bytes: raw.length, package: { url, version: ver, sha256, size: raw.length } };
  }, v);
  const [old, next] = [await item('0.8.0'), await item('0.8.1')];
  net.length = 0;
  r = await page.evaluate(async ([o, n]) => {
    const acc = window.ccAddonsAccount, keep = acc.items;
    await acc.packages.del('energyplus');
    acc.items = [o]; const first = await acc.ensure('energyplus');
    acc.items = [n]; const sizes = await acc.updateSizes(['energyplus']); const up = await acc.ensure('energyplus');
    const rec = await acc.packages.get('energyplus'); const v = await acc.trust.verifyPackage(rec);
    acc.items = keep; await acc.packages.del('energyplus');
    return { first: first.ok, sizes, up, version: rec.manifest.version, files: Object.keys(rec.files).length, signed: v.ok };
  }, [old, next]);
  console.log('  network: ' + net.join('  '));
  ok(r.first && r.up.ok && r.version === '0.8.1' && r.signed, '0.8.0 updates to 0.8.1 and the real signature checks', JSON.stringify(r));
  ok(r.up.fetched && r.up.fetched[0].delta && r.up.fetched[0].delta.files < 5 && net.at(-1).includes('format=bin&files=') && !net.some((u) => u === 'energyplus/0.8.1?format=bin'), 'only the changed files of ' + r.files + ' were fetched', JSON.stringify(r.up.fetched) + ' ' + net.join(' '));

  console.log('  refused requests: ' + [...new Set(refused)].join(', '));
  const stray = refused.filter((x) => !/^401 \/api\/v1\//.test(x));
  const other = problems.filter((x) => !/status of 401/.test(x));
  ok(!other.length && !stray.length, 'no console errors but the 401s of the stand-in token', other.concat(stray).slice(0, 6).join(' | '));
} catch (err) { fail++; console.log('  FAIL ' + (err?.stack || err)); console.log('  console: ' + problems.slice(0, 6).join(' | ')); }
finally { await browser.close(); }
console.log('\nbrowser-delta: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
