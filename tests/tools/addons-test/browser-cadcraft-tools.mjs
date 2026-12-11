#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cadcraft-tools.mjs — AC.23: assistant tools from the Electrical add-on in the real /lab/cadcraft page.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-cadcraft-tools.mjs      (run as root: Playwright + sudo -u www-data php)
 *
 * Settings › Assistants is switched on (read) through the page's own saved setting; the Electrical add-on is served as the only add-on.
 * A stand-in for the assistant uses the page's own control channel (control.handle). Checks: the tools are not listed before the person
 * ticks "Let assistants use Electrical" in Settings › Add-ons, are listed after, answer on a small drawing, and go when the box is
 * unticked and when the add-on is switched off; no console errors.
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
  await page.route(/\/assets\/apps\/cadcraft\/dev\/addons\/index\.json(\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ addons: ['electrical'] }) }));
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'load', timeout: 30000 });
  await page.evaluate(() => { localStorage.setItem('cadcraft.assistants.cadcraft', JSON.stringify({ enabled: true, groups: ['read'] })); localStorage.removeItem('cadcraft.addonToolGrants'); localStorage.removeItem('cc-addons:cadcraft'); });
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'electrical' && a.state === 'active') && window.cadcraft?.control?.enabled, null, { timeout: 20000 });
  const names = () => page.evaluate(async () => { const r = await window.cadcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'bt'); return (r.result.tools || []).map((t) => t.name).filter((n) => n.startsWith('addon_')); });
  ok((await names()).length === 0, 'before the person ticks the add-on: no add-on tool is listed to the assistant');
  const box = await page.evaluate(() => { const b = document.querySelector('[data-cc-addon-grant="electrical"]'); return b ? { checked: b.checked } : null; });
  ok(box && box.checked === false, 'Settings › Add-ons › Assistant tools from add-ons: "Let assistants use Electrical" is there and not ticked', JSON.stringify(box));
  await page.evaluate(() => document.querySelector('[data-cc-addon-grant="electrical"]').click());
  const after = await names();
  ok(after.length === 4 && after.includes('addon_electrical_checks_run'), 'ticked: the four tools are listed at once', after.join());
  // a small drawing: a coil, a contact with no coil
  await page.evaluate(async () => {
    const cmd = (l) => { window.cadcraft.engine.text(l); return new Promise((r) => setTimeout(r, 80)); };
    window.cadcraft.engine.run('ELSHEET'); await new Promise((r) => setTimeout(r, 200));
    for (const l of ['A3', 'Control', '', '']) await cmd(l);
    window.cadcraft.engine.run('ELSYMBOL'); await new Promise((r) => setTimeout(r, 200));
    for (const l of ['contact.no', '60,150']) await cmd(l);
    for (const l of ['-K9']) await cmd(l);
    await new Promise((r) => setTimeout(r, 300));
  });
  const call = (name, args = {}) => page.evaluate(async ([n, a]) => { const r = await window.cadcraft.control.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: n, arguments: a } }, 'bt'); return r.result; }, [name, args]);
  const dev = await call('addon_electrical_devices_list');
  ok(!dev.isError && dev.structuredContent.total >= 1, 'devices_list answers from the drawing', JSON.stringify(dev.structuredContent || dev).slice(0, 200));
  const chk = await call('addon_electrical_checks_run');
  ok(!chk.isError && chk.structuredContent.errors >= 1, 'checks_run finds the contact that has no coil', JSON.stringify(chk.structuredContent || chk).slice(0, 200));
  const bad = await call('addon_electrical_devices_list', { limit: 0 });
  ok(bad.isError === true, 'a bad argument is refused');
  await page.evaluate(() => document.querySelector('[data-cc-addon-grant="electrical"]').click());
  ok((await names()).length === 0, 'unticked: the tools are gone');
  await page.evaluate(() => document.querySelector('[data-cc-addon-grant="electrical"]').click());
  ok((await names()).length === 4, 'ticked again: back');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('electrical', false));
  ok((await names()).length === 0, 'the add-on switched off: the tools go with it');
  ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 300));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
