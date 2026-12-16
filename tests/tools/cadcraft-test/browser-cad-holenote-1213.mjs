#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-holenote-1212.mjs — MW.609 third slice: arcs, ellipses and circles inside blocks are refused with a clear message; a plain circle still works (classic and PRO-cad1).
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-holenote-1213.mjs [--shots <dir>] [--ws pro-cad1]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), si = args.indexOf('--shots');
const wi = args.indexOf('--ws'), WS = wi >= 0 ? args[wi + 1] : '';
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/mw609-1213');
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
  await page.goto('https://getcadcraft.com/lab/cadcraft' + (WS ? '?workspace=' + WS : ''), { waitUntil: 'networkidle' });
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

  await cc(() => { const d = window.cadcraft.doc; d.change('probe', () => {
    d.add({ type: 'circle', layer: '0', cx: 20, cy: 20, r: 4 });
    d.add({ type: 'arc', layer: '0', cx: 60, cy: 20, r: 5, a0: 0, a1: Math.PI * 1.5 });
    d.add({ type: 'ellipse', layer: '0', cx: 100, cy: 20, mx: 8, my: 0, ratio: 0.5, t0: 0, t1: Math.PI * 2 });
    d.defineBlock({ name: 'BLK', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: '0', cx: 0, cy: 0, r: 3 }] });
    d.add({ type: 'insert', layer: '0', block: 'BLK', x: 60, y: 50, sx: 1, sy: 1, rot: 0 }); });
    window.cadcraft.host.zoomWindow({ x: -10, y: -10 }, { x: 120, y: 70 }); });
  await page.waitForTimeout(400);
  console.log('  types:', await cc(() => window.cadcraft.doc.all().map((e) => e.type).join(',')));
  const all = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'mleader' && e.xd).map((e) => e.s));
  // 1. plain circle works
  await typeCmd('HOLENOTE'); await clickAt(20 + 4 * Math.SQRT1_2, 20 + 4 * Math.SQRT1_2); await typeCmd('0'); await page.keyboard.press('Escape');
  let n = await all();
  ok(n.length === 1 && n[0] === 'Ø8 THRU', 'plain circle: HOLENOTE writes Ø8 THRU', JSON.stringify(n) + ' ' + await hist());
  // 2. arc
  await typeCmd('HOLENOTE'); await clickAt(60 + 5, 20);
  let h = await hist();
  ok(/arc/i.test(h) && /circle/i.test(h), 'arc: refused with a message that names arcs', h);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // 3. ellipse
  await typeCmd('THREADNOTE'); await clickAt(108, 20);
  h = await hist();
  ok(/ellipse/i.test(h), 'ellipse: refused with a message that names ellipses', h);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // 4. circle inside a block
  await typeCmd('HOLENOTE'); await clickAt(63, 50);
  h = await hist();
  ok(/block/i.test(h), 'circle in a block: refused with a message that names the block', h);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  n = await all();
  ok(n.length === 1, 'no stray notes were made by the refused picks', JSON.stringify(n));
  await shot('1-refused');
  // 5. after the block is exploded the circle takes a note
  await cc(() => { const d = window.cadcraft.doc; const ins = d.all().find((e) => e.type === 'insert'); window.cadcraft.host.setSelection(new Set([ins.id])); });
  await typeCmd('EXPLODE');
  await cc(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('HOLENOTE'); await clickAt(60 + 3 * Math.SQRT1_2, 50 + 3 * Math.SQRT1_2); await typeCmd('0'); await page.keyboard.press('Escape');
  n = await all();
  ok(n.includes('Ø6 THRU'), 'block exploded: its circle takes a hole note', JSON.stringify(n) + ' ' + await hist());
  await shot('2-exploded');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
