/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx993.mjs: 0.14 FX.993, DetailCraft's right panel in PRO-cad1. With Properties in the left palette the right panel steps aside; an add-on's section
 * (the node api.ui.panelSection draws, .shell-addon-section) keeps it on screen, and it steps aside again once the section goes.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/detailcraft-test/browser-fx993.mjs      run as root
 */

import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const SH = arg('--shots'); if (SH) fs.mkdirSync(SH, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? '  — ' + d : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const use = async (w) => { await page.evaluate((v) => window.ccShellWorkspace.set(v), w); await page.waitForTimeout(700); };
const sample0 = async () => {
  await page.evaluate(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(500);
};

await page.goto('https://getcadcraft.com/lab/detailcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraftWorkspace, null, { timeout: 30000 });
await page.evaluate(() => window.detailcraft.act('sample'));
await page.waitForFunction(() => window.detailcraft.model.state.members.length > 0, null, { timeout: 30000 });
await use('pro-cad1');
const vis = () => page.evaluate(() => { const r = document.querySelector('.dc-right'); const b = r.getBoundingClientRect(); return { display: getComputedStyle(r).display, w: Math.round(b.width), hide: r.classList.contains('ws-hide'), noright: document.querySelector('.dc').classList.contains('dc-ws-noright'), props: !!document.querySelector('.ws-palettes [data-props]') }; });
const a = await vis();
ok(a.props && (a.display === 'none' || a.w === 0 || a.hide), 'PRO-cad1 with no add-on panel: Properties in the palette, the right panel aside', JSON.stringify(a));
await page.evaluate(() => { const s = document.createElement('section'); s.className = 'shell-addon-section'; s.setAttribute('data-test-section', ''); s.innerHTML = '<div class="shell-addon-section-h"><span>Test add-on</span></div><div class="shell-addon-section-body"><p>Panel text</p></div>'; document.querySelector('.dc-right').append(s); });
await page.waitForTimeout(600);
const b = await vis();
ok(b.display !== 'none' && b.w > 100 && !b.hide && !b.noright, 'an add-on section in the right panel: the panel is on screen', JSON.stringify(b));
const seen = await page.evaluate(() => { const e = document.querySelector('[data-test-section] p').getBoundingClientRect(); return e.width > 0 && e.height > 0; });
ok(seen, 'the add-on section text is visible');
if (SH) await page.screenshot({ path: path.join(SH, 'fx993-with-addon.png') });
const nm = await page.evaluate(() => (window.ccShellPanels?.names?.() ?? null) || document.querySelector('.dc-right')?.getAttribute('aria-label') || document.querySelector('.dc-right')?.dataset?.panelName || null);
console.log('  note panel name:', JSON.stringify(nm));
await page.evaluate(() => document.querySelector('[data-test-section]').remove());
await page.waitForTimeout(600);
const c = await vis();
ok(c.display === 'none' || c.w === 0 || c.hide, 'the section gone: the right panel steps aside again', JSON.stringify(c));
await use('standard'); await page.waitForFunction(() => !document.querySelector('.ws-palettes [data-props]'), null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(500);
const d = await vis();
ok(d.display !== 'none' && d.w > 100 && !d.hide, 'classic: the right panel is back', JSON.stringify(d));
const real = errors.filter((e) => !/429/.test(e));
ok(real.length === 0, 'no page errors', real.slice(0, 3));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); process.exit(fail ? 1 : 0);
