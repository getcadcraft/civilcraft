#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-wheel-pans.mjs — m-1737: a mouse whose wheel scrolls smoothly is read as a trackpad, so its wheel pans. CadCraft says once
 * where to change that, and Settings, Global, Input devices, Trackpad, Two-finger scroll = Zoom makes it zoom. Lab CadCraft, headless.
 *
 *   node tools/cadcraft-test/browser-wheel-pans.mjs
 *
 * Run as root (test admin cctest+cadcraft@projectz.xyz through tools/cadcraft-test/admin.php, disabled again at the end).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const HINT = /Two-finger scroll to Zoom/;

async function start() {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => {
    const { doc } = window.cadcraft;
    doc.change('seed', () => { for (let i = 0; i < 8; i++) doc.add({ type: 'line', layer: '0', x1: 0, y1: i * 50, x2: 600, y2: i * 50 }); });
    window.__hints = [];
    new MutationObserver((ms) => { for (const m of ms) { const s = (m.target.textContent || '').trim(); if (s && s.length < 400) window.__hints.push(s); } }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await page.click('[data-cmd-input]'); await page.keyboard.type('ZOOM'); await page.keyboard.press('Enter'); await page.keyboard.type('E'); await page.keyboard.press('Enter');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
}
/** n wheel events on the drawing: dy pixels each, 16 ms apart (a smooth wheel sends small ones, a stepped wheel 100). */
const wheel = (n, dy, dx = 0, ctrl = false) => page.evaluate(async ([n, dy, dx, ctrl]) => {
  const el = document.querySelector('[data-over]'), r = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: ctrl }));
    await new Promise((f) => setTimeout(f, 16));
  }
}, [n, dy, dx, ctrl]);
const at = () => page.evaluate(() => { const v = window.cadcraft.view, a = v.toScreen(0, 0), b = v.toScreen(100, 0); return { x: a.x, y: a.y, k: b.x - a.x }; });
const hinted = () => page.evaluate((src) => window.__hints.some((s) => new RegExp(src).test(s)), HINT.source);
const clearHints = () => page.evaluate(() => { window.__hints = []; });
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a));

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== a smooth wheel, settings as installed');
  await start();
  let a = await at();
  await wheel(15, 4);
  let b = await at();
  ok(near(a.k, b.k) && Math.abs(b.y - a.y) > 30, 'small wheel steps pan, they do not zoom', JSON.stringify([a, b]));
  await page.waitForTimeout(200);
  ok(await hinted(), 'the status line says where to make the wheel zoom');
  await page.waitForTimeout(1800); await clearHints();
  await wheel(15, 4); await page.waitForTimeout(200);
  ok(!(await hinted()), 'said once only');
  a = await at(); await wheel(1, -100); b = await at();
  ok(b.k > a.k * 1.05, 'a wheel that turns in steps still zooms in');
  await start(); await wheel(15, 4); await page.waitForTimeout(200);
  ok(!(await hinted()), 'not said again after a reload');

  console.log('\n== a real trackpad (a sideways swipe or a pinch first)');
  await page.evaluate(() => localStorage.removeItem('cadcraft.padhint'));
  await start(); await wheel(3, 2, 5); await page.waitForTimeout(1800); await wheel(15, 4); await page.waitForTimeout(200);
  ok(!(await hinted()), 'no hint after a sideways swipe');
  await start(); await wheel(2, 1.5, 0, true); await page.waitForTimeout(1800); await wheel(15, 4); await page.waitForTimeout(200);
  ok(!(await hinted()), 'no hint after a pinch');

  console.log('\n== Two-finger scroll set to Zoom (Settings, Global, Input devices)');
  await page.evaluate(() => { localStorage.removeItem('cadcraft.padhint'); localStorage.setItem('cc-devices', JSON.stringify({ v: 1, all: { trackpad: { scroll: 'view:zoom' } }, apps: {} })); });
  await start();
  a = await at(); await wheel(15, -4); b = await at();
  ok(b.k > a.k * 1.05, 'small wheel steps up zoom in', JSON.stringify([a.k, b.k]));
  a = await at(); await wheel(15, 4); b = await at();
  ok(b.k < a.k * 0.95, 'small wheel steps down zoom out');
  await page.waitForTimeout(200);
  ok(!(await hinted()), 'no hint when the wheel already zooms');
  await page.evaluate(() => localStorage.setItem('cc-devices', JSON.stringify({ v: 1, all: { trackpad: { scroll: 'view:zoom', invert: true } }, apps: {} })));
  await start();
  a = await at(); await wheel(15, 4); b = await at();
  ok(b.k > a.k * 1.05, 'Reverse the direction turns the zoom round');

  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
