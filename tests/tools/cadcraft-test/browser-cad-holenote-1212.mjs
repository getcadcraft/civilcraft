#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-holenote-1212.mjs — MW.609 second slice in the lab: several circles in one pick, counterbore and countersink notes found from concentric circles,
 * Update notes drawing center marks again.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-holenote-1211.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/mw609-bore');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'choleno'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const cc = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const hist = () => cc(() => [...document.querySelectorAll('[data-history] > *')].map((e) => e.textContent.trim()).slice(-3).join(' | '));
  const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); };
  const notes = () => cc(() => window.cadcraft.doc.all().filter((e) => e.xd && e.xd.CADCRAFT_HOLENOTE).map((e) => ({ id: e.id, s: e.s, p0: e.pts[0] })));
  const circles = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'circle').map((e) => ({ id: e.id, cx: e.cx, cy: e.cy, r: e.r })));

  await cc(() => { const d = window.cadcraft.doc; d.change('plate', () => {
    for (const [x, y] of [[15, 15], [85, 15]]) { d.add({ type: 'circle', layer: '0', cx: x, cy: y, r: 3.25 }); d.add({ type: 'circle', layer: '0', cx: x, cy: y, r: 5.5 }); }
    for (const [x, y] of [[15, 45], [50, 45], [85, 45]]) d.add({ type: 'circle', layer: '0', cx: x, cy: y, r: 2.5 });
    d.add({ type: 'circle', layer: '0', cx: 50, cy: 20, r: 6 }); });
    window.cadcraft.host.zoomWindow({ x: -10, y: -10 }, { x: 110, y: 70 }); });
  await page.waitForTimeout(400);
  const all = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'mleader' && e.xd).map((e) => e.s));

  // 1. counterbore from concentric circles, Find equal on
  await typeCmd('CBORENOTE'); await typeCmd('F');
  await clickAt(15 + 5.5 * Math.SQRT1_2, 15 + 5.5 * Math.SQRT1_2);
  await typeCmd('0'); await typeCmd('6'); await page.keyboard.press('Escape');
  let n = await all();
  ok(n.length === 1 && n[0] === '2X Ø6.5 THRU ⌴ Ø11 ↧6', 'CBORENOTE: 2X Ø6.5 THRU ⌴ Ø11 ↧6', JSON.stringify(n) + ' ' + await hist());
  await shot('1-counterbore');
  // 2. countersink
  await typeCmd('CSINKNOTE'); await clickAt(85 + 3.25 * Math.SQRT1_2, 15 - 3.25 * Math.SQRT1_2);
  await typeCmd('0'); await typeCmd('90'); await page.keyboard.press('Escape');
  n = await all();
  ok(n.some((s) => /⌵ Ø11 X 90°/.test(s)), 'CSINKNOTE: the countersink note is written', JSON.stringify(n) + ' ' + await hist());
  // 3. a circle with no partner
  await typeCmd('CBORENOTE'); await clickAt(50 + 6, 20);
  ok(/same center/.test(await hist()), 'a lone circle: the command says there is no pair', await hist());
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // 4. the bore follows its circle
  await cc(() => { const d = window.cadcraft.doc; const c = d.all().find((e) => e.type === 'circle' && e.r === 5.5 && e.cx === 15); d.change('r', () => d.update(c.id, { ...c, r: 6 })); });
  n = await all();
  ok(n.some((s) => s === '2X Ø6.5 THRU ⌴ Ø12 ↧6'), 'resize the outer circle: the bore note follows', JSON.stringify(n));
  // 5. several circles in one pick: select the three small ones first, then HOLENOTE > S
  await cc(() => { const d = window.cadcraft.doc; window.cadcraft.host.setSelection(new Set(d.all().filter((e) => e.type === 'circle' && e.r === 2.5).map((e) => e.id))); });
  await typeCmd('HOLENOTE'); await typeCmd('S');
  console.log('  info:', await hist());
  await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  await typeCmd('0'); await page.keyboard.press('Escape');
  n = await all();
  ok(n.some((s) => s === '3X Ø5 THRU'), 'several circles in one pick: one note counts the three', JSON.stringify(n) + ' ' + await hist());
  await shot('2-several');
  // 6. center marks drawn, then Update notes redraws them from the page
  await cc(async () => { const U = await import('/assets/apps/cadcraft/dev/chamfernote.js'); const d = window.cadcraft.doc; d.meta.mech = U.cleanMech({ ...d.meta.mech, cm: { size: 2, lines: false } }); });
  await typeCmd('CENTERMARK'); await clickAt(50 + 6, 20); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  const lines = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').length);
  ok(await lines() === 2, 'center mark: a bare cross when the page has no lines', String(await lines()));
  await cc(async () => { const U = await import('/assets/apps/cadcraft/dev/chamfernote.js'); const d = window.cadcraft.doc; d.meta.mech = U.cleanMech({ ...d.meta.mech, cm: { size: 2, lines: true, over: 3 } }); });
  await typeCmd('UPDATENOTES');
  ok(await lines() === 6, 'Update notes: the mark drawn before gets its lines', String(await lines()) + ' ' + await hist());
  await typeCmd('UNDO'); 
  ok(await lines() === 2, 'one undo takes the update back', String(await lines()));
  await shot('3-final');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
