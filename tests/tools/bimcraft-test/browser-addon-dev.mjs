#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-addon-dev.mjs — suggestion #1997 (0.12) in the real page, /lab/bimcraft, headless:
 *   1. Settings › Add-ons has the Developer mode switch (no localStorage edit by hand): ticking it sets the loader's flag, untick clears it.
 *   2. With it on, an unsigned package (the fixture tools/addons-test/bimcraft/mepmaker, api 1.6) is added from the console as the help
 *      topic says, and after a reload it is active and listed "unsigned".
 *   3. Its API 1.6 calls work on a New building: equipment, a split line set, a fixture, electrical devices.
 *   4. Its assistant tool is NOT on window.bimcraftControl until the person ticks it under "Assistant tools from add-ons"; ticked, an
 *      assistant calls it; after a reload it is still allowed; unticked, it is gone at once and stays gone after a reload.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-addon-dev.mjs [--shots dir]   (root: a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimaddondev'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const FIX = path.join(REPO, 'tools/addons-test/bimcraft/mepmaker');
const pkg = { manifest: JSON.parse(fs.readFileSync(path.join(FIX, 'addon.json'), 'utf8')), files: { 'addon.json': fs.readFileSync(path.join(FIX, 'addon.json'), 'utf8'), 'main.js': fs.readFileSync(path.join(FIX, 'main.js'), 'utf8'), 'lang/en.json': fs.readFileSync(path.join(FIX, 'lang/en.json'), 'utf8') } };
const TOOL = 'addon_zz_test_mepmaker_equipment_count';
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 't'), [method, params, ++id]);
const toolNames = async () => ((await rpc('tools/list', {})).result?.tools || []).map((t) => t.name);
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const openSettings = async () => {
  await page.click('[data-settings-open]');
  if (await page.isVisible('[data-settings-tab="general"]')) await page.click('[data-settings-tab="general"]');
  await page.waitForSelector('[data-bc-addon-dev]', { state: 'attached', timeout: 20000 });
  // Settings shows one section at a time: pick "Add-ons for developers" in its section list (as a person does)
  await page.evaluate(() => { const b = [...document.querySelectorAll('.shell-sec-nav button')].find((x) => /Add-ons for developers/.test(x.textContent)); if (b) b.click(); });
  await page.waitForSelector('[data-bc-addon-dev]', { state: 'visible', timeout: 10000 });
};
const closeSettings = () => page.evaluate(() => document.querySelector('[data-settings-close]')?.click());
const ready = () => page.waitForFunction(() => !!window.ccAddons && !!window.bimcraftControl, null, { timeout: 60000 });
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.removeItem('cc-addons-dev'); localStorage.removeItem('bimcraft.addonToolGrants'); localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' }); await ready();

  console.log('== 1. the Developer mode switch');
  await openSettings();
  ok(await page.isVisible('[data-bc-devmode]'), 'Settings › Add-ons shows the Developer mode switch');
  ok(await page.isVisible('[data-bc-addon-tools-none]'), '… and "Assistant tools from add-ons", none yet');
  await shot('addon-dev-01-settings');
  await page.check('[data-bc-devmode]');
  ok(await page.evaluate(() => localStorage.getItem('cc-addons-dev')) === '1' && await page.isVisible('[data-bc-devmode-reload]'), 'ticking it sets the loader\'s flag and asks for a reload');
  await page.uncheck('[data-bc-devmode]');
  ok(await page.evaluate(() => localStorage.getItem('cc-addons-dev')) === null, 'unticking clears it');
  await page.check('[data-bc-devmode]');
  await closeSettings();

  console.log('== 2. an unsigned add-on, added from the console as the help says');
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  const add = await page.evaluate(async (p) => window.ccAddons.installPackage(p), pkg);
  ok(add.ok, 'ccAddons.installPackage accepts it', add);
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'zz-test.mepmaker' && a.state === 'active'), null, { timeout: 30000 }).catch(() => {});
  const row = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'zz-test.mepmaker'));
  ok(row && row.state === 'active' && row.reason === 'unsigned-dev', 'after a reload it is active, as an unsigned add-on in developer mode', row && { state: row.state, reason: row.reason });

  console.log('== 3. its API 1.6 calls on a new building');
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Addon dev'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const lv = (await rpc('tools/call', { name: 'model_describe', arguments: {} })).result.structuredContent.levels[0].guid;
  await rpc('tools/call', { name: 'walls_add', arguments: { points: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]], closed: true } });
  const res = await page.evaluate(async (L) => {
    const api = globalThis.__testMepMaker, out = {};
    const settle = async () => { for (let i = 0; i < 600; i++) { const s = window.bimcraftPlan?.state; if (s && !s.busy && !s.reloading && !s.queue.length) return; await new Promise((r) => setTimeout(r, 50)); } };
    try {
      await settle();
      out.pump = (await api.mep.placeEquipment({ storey: L, kind: 'pump', x: 2000, y: 2000, tag: 'P-1' })).guid; await settle();
      const o = await api.mep.placeEquipment({ storey: L, kind: 'split-outdoor', x: 11000, y: 4000 }); await settle();
      const i = await api.mep.placeEquipment({ storey: L, kind: 'split-wall', x: 5000, y: 7700, z: 2200, rot: 180 }); await settle();
      out.lineSet = (await api.mep.placeLineSet(i.guid, o.guid)).guids.length; await settle();
      out.wc = (await api.fixtures.place({ storey: L, family: 'fam-wc', x: 1000, y: 7000, rot: 180 })).guid; await settle();
      out.devices = (await api.elec.placeDevices([{ storey: L, kind: 'socket.double', at: [3000, 250] }])).guids.length; await settle();
      out.socketWall = !!api.elec.devices()[0]?.wall;
      out.fixtures = api.fixtures.list().length; out.equipment = api.mep.equipment().length;
    } catch (e) { out.error = e.message; }
    return out;
  }, lv);
  ok(!res.error && res.pump && res.lineSet === 2 && res.wc && res.devices === 1 && res.socketWall && res.fixtures === 1 && res.equipment === 3, 'equipment, a line set (2 runs), a water closet, a wall socket: all through api', res);
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-changes] li, .bc-changes li, [data-history] li')].map((li) => li.textContent.trim()));
  if (labels.length) ok(labels.some((x) => /MEP maker: pump/.test(x)) && labels.some((x) => /MEP maker: line set/.test(x)), 'Changes names each step after the add-on', labels.slice(0, 8));
  await shot('addon-dev-02-model');

  console.log('== 4. its assistant tool, behind the person\'s grant');
  ok(!(await toolNames()).includes(TOOL), 'not offered to assistants before it is allowed');
  await openSettings();
  ok(await page.isVisible('[data-bc-addon-grant="zz-test.mepmaker"]') && /equipment_count/.test(await page.textContent('[data-bc-addon-tools]')), 'Settings lists the add-on with its tool name', await page.textContent('[data-bc-addon-tools]'));
  await page.check('[data-bc-addon-grant="zz-test.mepmaker"]');
  ok(await page.isVisible('[data-bc-addon-grant-at]'), 'ticked: it says since when');
  await shot('addon-dev-03-granted');
  await closeSettings();
  ok((await toolNames()).includes(TOOL), 'offered at once');
  const r = (await rpc('tools/call', { name: TOOL, arguments: {} })).result;
  ok(r && !r.isError && r.structuredContent.total === 3, 'an assistant calls it and gets the answer', r?.structuredContent || r);
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  await page.waitForFunction((t) => window.bimcraftControl && window.ccAddons.list().some((a) => a.id === 'zz-test.mepmaker' && a.state === 'active'), TOOL, { timeout: 30000 }).catch(() => {});
  ok((await toolNames()).includes(TOOL), 'after a reload it is still allowed (kept in this browser)');
  await openSettings();
  await page.uncheck('[data-bc-addon-grant="zz-test.mepmaker"]');
  await closeSettings();
  ok(!(await toolNames()).includes(TOOL), 'unticked: gone at once');
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  await page.waitForTimeout(1500);
  ok(!(await toolNames()).includes(TOOL), '… and after a reload');
  const real = problems.filter((m) => !/429|hardware/.test(m));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); }
// leave the shared test admin's browser profile as it was: nothing persists (a fresh context), but say so
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
