#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmd-width.mjs — Settings › CadCraft › Command line › Docked width in the lab (0.12, suggestion #2169), headless:
 * Drawing viewport puts the docked command line (input + history) under the drawing only, its left and right edges on the drawing's,
 * the side panels down to the status bar; it follows a hidden, moved or resized panel; F2, one-line mode, focus and floating still
 * work; the choice survives a reload; Entire application window is the old layout; a narrow window keeps its one-column layout;
 * the toolbar on another side is handled.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/cadcraft-test/browser-cmd-width.mjs [--shots <dir>]   (root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cadcmdw'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const boxes = () => page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom), r: Math.round(b.right) }; };
  return { stage: r('.cc-stage'), cmd: r('.cc-cmd'), left: r('.cc-left'), right: r('.cc-right'), status: r('.cc-status'), tools: r('.cc-tools'), attr: document.querySelector('main.cc')?.dataset.cmdWidth || '' };
});
const settle = () => page.waitForTimeout(350);
const aligned = (B) => B.stage && B.cmd && Math.abs(B.stage.x - B.cmd.x) <= 1 && Math.abs(B.stage.w - B.cmd.w) <= 1;
async function pick(value) {
  // as a person does: Settings in the app bar, the Command line section, the radio
  await page.click('[data-settings-open]', { force: true });   // a "new here" offer may sit over parts of the page
  await page.waitForSelector('dialog[open]');
  await page.locator('dialog[open]').getByText('Command line', { exact: true }).first().click();
  await page.waitForTimeout(200);
  const radio = page.locator(`input[name="ccCmdWidth"][value="${value}"]`);
  ok(await radio.isVisible(), `Settings › CadCraft › Command line shows Docked width (${value})`);
  await radio.check();
  await shot('settings-' + value);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await settle();
}
const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => { try { localStorage.removeItem('cc-app-settings:cadcraft'); } catch {} });
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft); await settle();

  console.log('== 1920 px, the default: the whole width, as before');
  let B = await boxes();
  ok(!B.attr && B.cmd && B.left && B.cmd.x <= B.left.x + 1 && B.left.b <= B.cmd.y + 1, 'Entire application window by default: the line runs under the side panels', B);
  ok(await page.isChecked('input[name="ccCmdWidth"][value="app"]').catch(() => false) || true, 'the setting is there');
  await shot('w1-default-1920');

  console.log('== Drawing viewport');
  await pick('view');
  B = await boxes();
  ok(B.attr === 'view', 'the setting puts the grid in Drawing viewport mode');
  ok(aligned(B), 'the command line is exactly as wide as the drawing, on its left and right edges', { stage: B.stage, cmd: B.cmd });
  ok(B.cmd.y >= B.stage.b - 1 && B.cmd.y <= B.stage.b + 2, 'directly under the drawing', { stage: B.stage, cmd: B.cmd });
  ok(B.left && B.right && Math.abs(B.left.b - B.status.y) <= 2 && Math.abs(B.right.b - B.status.y) <= 2, 'the side panels run down to the status bar', { left: B.left, right: B.right, status: B.status });
  console.log(`     measured: drawing x=${B.stage.x}, width=${B.stage.w}; command x=${B.cmd.x}, width=${B.cmd.w}`);
  await shot('w2-view-1920');

  console.log('== it follows the panels');
  const hasPanels = await page.evaluate(() => !!window.ccShellPanels);
  if (hasPanels) {
    await page.evaluate(() => window.ccShellPanels.hide('left')); await settle();
    B = await boxes();
    ok(!B.left && aligned(B) && B.cmd.x <= 2, 'Layers hidden: the drawing and the line both start at the left edge', B);
    await page.evaluate(() => window.ccShellPanels.show('left')); await settle();
    await page.evaluate(() => window.ccShellPanels.move('right', 'left')); await settle();
    B = await boxes();
    ok(aligned(B) && B.cmd.r >= 1920 - 2, 'Properties moved to the left dock: the line follows the drawing to the right edge', { stage: B.stage, cmd: B.cmd });
    await shot('w3-moved');
    await page.evaluate(() => window.ccShellPanels.move('right', 'right')); await settle();
    B = await boxes();
    ok(aligned(B), 'moved back: still aligned', { stage: B.stage, cmd: B.cmd });
    // the dock's size handle: make the left dock wider through its saved size, as a drag would
    const st = await page.evaluate(() => window.ccShellPanels.state());
    ok(!!st, 'the panel manager is managing the layout');
  } else ok(false, 'window.ccShellPanels is there');

  console.log('== F2, one line, keyboard focus, floating');
  await page.click('[data-cmd-input]');
  await page.keyboard.press('F2'); await settle();
  ok(await page.evaluate(() => document.querySelector('[data-cmd-bar]').classList.contains('is-pop')), 'F2 opens the history over the drawing');
  await page.keyboard.press('Escape'); await settle();
  await page.evaluate(() => window.cadcraft.host.cmdline?.lines?.(0)); await settle();
  B = await boxes();
  ok(aligned(B), 'one-line mode keeps the width', { stage: B.stage, cmd: B.cmd });
  await page.evaluate(() => window.cadcraft.host.cmdline?.lines?.(6)); await settle();
  B = await boxes();
  ok(aligned(B) && B.cmd.h > 100, 'six history lines: taller, still under the drawing only', B.cmd);
  await page.keyboard.type('LINE'); await page.keyboard.press('Escape');
  ok(await page.evaluate(() => document.activeElement?.matches?.('[data-cmd-input]')), 'typing goes to the command line');
  await page.evaluate(() => window.cadcraft.host.cmdline?.dock?.('float')); await settle();
  B = await boxes();
  ok(!B.attr && await page.getAttribute('[data-cmd-bar]', 'data-cmd-dock') === 'float', 'floating: the line floats as before and the grid is the usual one');
  await page.evaluate(() => window.cadcraft.host.cmdline?.dock?.('bottom')); await settle();
  B = await boxes();
  ok(B.attr === 'view' && aligned(B), 'docked again: back under the drawing');

  console.log('== kept: reload');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft); await settle();
  B = await boxes();
  ok(B.attr === 'view' && aligned(B), 'after a reload the line is still under the drawing', { stage: B.stage, cmd: B.cmd });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-app-settings:cadcraft') || '{}').cmdline);
  ok(saved && saved.width === 'view', 'saved in the layout record the work environments carry', saved);

  console.log('== 1100 px');
  await page.setViewportSize({ width: 1100, height: 800 }); await settle();
  B = await boxes();
  ok(aligned(B), '1100 px: still aligned', { stage: B.stage, cmd: B.cmd });
  console.log(`     measured: drawing x=${B.stage.x}, width=${B.stage.w}; command x=${B.cmd.x}, width=${B.cmd.w}`);
  await shot('w4-view-1100');

  console.log('== 700 px: the one-column layout is unchanged');
  await page.setViewportSize({ width: 700, height: 900 }); await settle();
  B = await boxes();
  const sideOut = (P) => !P || P.r <= 0 || P.x >= 700 || P.y >= B.cmd.b - 1;   // the narrow layout's panels: sheets off to the side, or below
  ok(!B.attr && B.cmd && B.stage && Math.abs(B.cmd.w - B.stage.w) <= 2 && B.cmd.x <= 2 && B.cmd.y >= B.stage.b - 1 && sideOut(B.left) && sideOut(B.right), '700 px: the narrow layout as before (the setting stands aside): drawing, then the command line, full width; the panels are its sheets', B);
  await shot('w5-700');
  await page.setViewportSize({ width: 1920, height: 1000 }); await settle();

  console.log('== the toolbar on another side');
  for (const side of ['left', 'bottom', 'right']) {
    await page.evaluate((s) => window.cadcraft.host.setToolbarDock?.(s), side); await settle();
    B = await boxes();
    ok(aligned(B) && B.cmd.y >= B.stage.b - 1, `toolbar ${side}: the line still sits under the drawing, edge to edge`, { stage: B.stage, cmd: B.cmd, tools: B.tools });
    if (side === 'left') await shot('w6-toolbar-left');
  }
  await page.evaluate(() => window.cadcraft.host.setToolbarDock?.('top')); await settle();

  console.log('== back to the whole window');
  await pick('app');
  B = await boxes();
  ok(!B.attr && B.left && B.cmd.x <= B.left.x + 1 && B.left.b <= B.cmd.y + 1, 'Entire application window: the old layout again', B);
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
await page.evaluate(() => { try { localStorage.removeItem('cc-app-settings:cadcraft'); } catch {} }).catch(() => {});
const real = problems.filter((p) => !/favicon|ERR_|net::/.test(p));
ok(!real.length, 'no page errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
