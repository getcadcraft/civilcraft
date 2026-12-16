#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-modelcraft-tools.mjs — MW.599: assistant tools from the 3D Print add-on in the real /lab/modelcraft page.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-modelcraft-tools.mjs      (run as root: Playwright + sudo -u www-data php)
 *
 * Settings › Assistants is switched on (read, edit) through the page's own saved setting. A stand-in for the assistant uses the page's
 * own control channel (control.handle). Checks: the tool is not listed before the person ticks "Let assistants use 3D Print" in
 * Settings › Add-ons, is listed after, answers on a 1 m box, goes when unticked and when the add-on is switched off; the box is
 * reachable in the Settings dialog and the grant is kept over a reload; no console errors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const active = () => page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'print3d' && a.state === 'active') && window.modelcraft, null, { timeout: 60000 });
  await page.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'load', timeout: 60000 });
  await page.evaluate(() => { localStorage.setItem('cadcraft.assistants.modelcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); localStorage.removeItem('modelcraft.addonToolGrants'); });
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await active();
  const rpc = (method, params) => page.evaluate(async ([m, p]) => (await window.ccAddonToolsTest.handle({ jsonrpc: '2.0', id: 1, method: m, params: p }, 'bt')).result, [method, params]);
  await page.evaluate(async () => { const host = await import(window.ccAddons.loader.hostBase + 'host.js'); window.ccAddonToolsTest = host.getHost({ app: 'modelcraft' }).control; });
  const hostUrl = await page.evaluate(() => window.ccAddons.loader.hostBase);
  console.log('  build folder ' + hostUrl);
  const names = async () => ((await rpc('tools/list')).tools || []).map((t) => t.name).filter((n) => n.startsWith('addon_'));
  const call = (name, args = {}) => rpc('tools/call', { name, arguments: args });
  ok((await page.evaluate(() => window.ccAddons.loader.apiVersion)) === '1.6', 'ModelCraft reports add-on API 1.6');
  ok((await rpc('tools/list')).tools.some((t) => t.name === 'box_add'), 'the assistant stand-in reaches the page’s own tools');
  ok((await names()).length === 0, 'before the person ticks the add-on: no add-on tool is listed to the assistant');
  const sel = '[data-addon-grant="print3d"]';
  const box = await page.evaluate((s) => { const b = document.querySelector(s); const li = b && b.closest('li'); return b ? { checked: b.checked, text: li.textContent, legend: b.closest('fieldset').querySelector('legend').textContent } : null; }, sel);
  ok(box && box.checked === false && /addon_print3d_print_check/.test(box.text) && box.legend === 'Assistant tools from add-ons', 'Settings › Add-ons › Assistant tools from add-ons lists 3D Print with its tool name, not ticked', JSON.stringify(box));
  // the person's own way there, with the mouse: the Settings button, the Global tab, the section in the list at the left, the box
  await page.locator('[data-settings-open]').first().click();
  const tab = page.locator('[data-app-settings] [data-settings-tab="general"]');
  if (await tab.isVisible().catch(() => false)) await tab.click();
  const entry = page.locator('[data-app-settings] .shell-sec-nav button', { hasText: 'Assistant tools from add-ons' });
  const listed = await entry.count();
  console.log('  sections: ' + (await page.locator('[data-app-settings] .shell-sec-nav button').allTextContents()).map((x) => x.trim()).join(' | '));
  if (listed) await entry.first().click();
  const shownBox = await page.locator(sel).isVisible().catch(() => false);
  ok(shownBox, 'Settings › ' + (listed ? 'Assistant tools from add-ons' : 'Global') + ': the box for 3D Print is visible');
  if (shownBox) { await page.locator(sel).click(); await page.screenshot({ path: '/tmp/mw599-modelcraft-settings.png' }); }
  else await page.evaluate((s) => document.querySelector(s).click(), sel);
  const after = await names();
  ok(after.length === 1 && after[0] === 'addon_print3d_print_check', 'ticked: the tool is listed at once', after.join());
  const made = await call('box_add', { size: ['1m', '1m', '1m'] });
  ok(!made.isError, 'a 1 m box in the model', JSON.stringify(made).slice(0, 200));
  const r = await call('addon_print3d_print_check');
  const c = r.structuredContent || {};
  ok(!r.isError && c.ready === true && c.triangles === 12 && c.shells === 1 && Math.abs(c.volumeMm3 - 1e9) < 1 && c.sizeMm.every((v) => Math.abs(v - 1000) < 1e-6), 'the tool answers: ready, 12 triangles, 1 part, 1000 mm each way, 1e9 mm3', JSON.stringify(c).slice(0, 400));
  ok(r._meta && r._meta['com.getcadcraft/untrusted'] === true, 'the answer is marked untrusted');
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await active();
  await page.evaluate(async () => { const host = await import(window.ccAddons.loader.hostBase + 'host.js'); window.ccAddonToolsTest = host.getHost({ app: 'modelcraft' }).control; });
  ok((await names()).length === 1, 'after a reload the grant is kept and the tool is offered again');
  await page.evaluate((s) => document.querySelector(s).click(), sel);
  ok((await names()).length === 0, 'unticked: the tool is gone at once');
  await page.evaluate((s) => document.querySelector(s).click(), sel);
  ok((await names()).length === 1, 'ticked again: back');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('print3d', false));
  ok((await names()).length === 0, 'the add-on switched off: the tool goes with it');
  await page.evaluate(() => { window.ccAddons.loader.setEnabled('print3d', true); localStorage.removeItem('modelcraft.addonToolGrants'); });
  ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 300));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
