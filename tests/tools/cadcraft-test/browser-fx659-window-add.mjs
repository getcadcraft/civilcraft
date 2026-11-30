#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx659-window-add.mjs — FX.659 (message m-1657): a second click-click selection window adds to the first, as in other
 * drafting programs, in every Settings › Clicking an empty spot choice; a click on an empty spot that draws no window still
 * clears (the start, 0.6 DC.67); Settings › Clicking objects 'replace' still replaces; a Shift+window still takes objects out.
 *
 *   node tools/cadcraft-test/browser-fx659-window-add.mjs [--shots <dir>]      (run as root; test admin session; /lab/cadcraft)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

async function open(settings) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript((st) => { try {
    for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off'], ['cc-fit', 'never']]) localStorage.setItem(k, v);
    localStorage.removeItem('cadcraft.cmdline'); localStorage.removeItem('cc-workspace');
    const s = JSON.parse(localStorage.getItem('cadcraft.settings') || '{}'); delete s.emptyClick; delete s.pick; Object.assign(s, st);
    localStorage.setItem('cadcraft.settings', JSON.stringify(s));
  } catch {} }, settings);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
  const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
  const box = async (a, b, shift = false) => { if (shift) await page.keyboard.down('Shift'); await clickAt(...a); await clickAt(...b); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(100); };
  const n = () => page.evaluate(() => window.cadcraft.host.selection.size);
  // two separate lines, far enough apart that one window holds only one
  await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('@40,0'); await typeCmd('');
  await typeCmd('LINE'); await typeCmd('60,0'); await typeCmd('@40,0'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E'); await typeCmd('ZOOM'); await typeCmd('0.5X');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  return { ctx, page, box, clickAt, n };
}
const W1 = [[-5, -10], [45, 10]], W2 = [[55, -10], [105, 10]];

try {
  for (const [label, st] of [['default (Clears the selection)', {}], ['Keeps the selection', { emptyClick: 'keep' }]]) {
    console.log('\n== ' + label);
    const { ctx, page, box, clickAt, n } = await open(st);
    await box(...W1);
    ok(await n() === 1, 'a window around the first line selects it', String(await n()));
    await box(...W2);
    ok(await n() === 2, 'a second window adds the other line (both selected)', String(await n()));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, (st.emptyClick || 'default') + '-two-windows.png') });
    await box(...W1, true);
    ok(await n() === 1, 'a Shift+window takes the first line out again', String(await n()));
    await clickAt(50, 40); await clickAt(50, 40); await page.waitForTimeout(100);
    ok(await n() === (st.emptyClick === 'keep' ? 1 : 0), st.emptyClick === 'keep' ? 'a click on an empty spot keeps it' : 'a click on an empty spot (no window) still clears it', String(await n()));
    await ctx.close();
  }
  console.log('\n== Clicking objects: Replaces the selection');
  {
    const { ctx, box, n } = await open({ pick: 'replace' });
    await box(...W1); await box(...W2);
    ok(await n() === 1, 'in replace mode the second window replaces the first', String(await n()));
    await ctx.close();
  }
} finally {
  await browser.close();
}
ok(!problems.length, 'no page errors', problems.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
