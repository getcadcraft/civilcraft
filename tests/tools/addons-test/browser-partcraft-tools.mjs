#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-partcraft-tools.mjs — MW.599: assistant tools from the Exact Solids add-on in the real /lab/partcraft page.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-partcraft-tools.mjs      (run as root: Playwright + sudo -u www-data php)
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
  await page.goto('https://getcadcraft.com/lab/partcraft', { waitUntil: 'load', timeout: 30000 });
  await page.evaluate(() => { localStorage.setItem('cadcraft.assistants.partcraft', JSON.stringify({ enabled: true, groups: ['read'] })); localStorage.removeItem('partcraft.addonToolGrants'); const s = JSON.parse(localStorage.getItem('cc-addons:partcraft') || '{}'); s.on = { ...(s.on || {}), 'exact-solids': true }; if (s.off) delete s.off['exact-solids']; localStorage.setItem('cc-addons:partcraft', JSON.stringify(s)); });
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'exact-solids' && a.state === 'active') && window.partcraft?.control?.enabled, null, { timeout: 30000 });
  const names = () => page.evaluate(async () => { const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'bt'); return (r.result.tools || []).map((t) => t.name).filter((n) => n.startsWith('addon_')); });
  ok((await names()).length === 0, 'before the person ticks the add-on: no add-on tool is listed to the assistant');
  const box = await page.evaluate(() => { const b = document.querySelector('[data-pc-addon-grant="exact-solids"]'); const li = b && b.closest('li'); return b ? { checked: b.checked, text: li.textContent } : null; });
  ok(box && box.checked === false && /exact_summary/.test(box.text), 'Settings › Add-ons › Assistant tools from add-ons lists Exact Solids with its tool name, not ticked', JSON.stringify(box));
  await page.evaluate(() => document.querySelector('[data-pc-addon-grant="exact-solids"]').click());
  const after = await names();
  ok(after.length === 1 && after[0] === 'addon_exact_solids_exact_summary', 'ticked: the tool is listed at once', after.join());
  const call = (name, args = {}) => page.evaluate(async ([n, a]) => { const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: n, arguments: a } }, 'bt'); return r.result; }, [name, args]);
  const r = await call('addon_exact_solids_exact_summary');
  ok(!r.isError && r.structuredContent && typeof r.structuredContent.faces === 'number', 'the tool answers', JSON.stringify(r.structuredContent || r).slice(0, 300));
  await page.evaluate(() => document.querySelector('[data-pc-addon-grant="exact-solids"]').click());
  ok((await names()).length === 0, 'unticked: the tool is gone at once');
  await page.evaluate(() => document.querySelector('[data-pc-addon-grant="exact-solids"]').click());
  ok((await names()).length === 1, 'ticked again: back');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('exact-solids', false));
  ok((await names()).length === 0, 'the add-on switched off: the tool goes with it');
  ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 300));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
