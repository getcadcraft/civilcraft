#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-chprop.mjs — CHPROP and CHANGE typed at the command line of /lab/cadcraft (GH.1, getcadcraft/cadcraft#28).
 *
 *   node tools/cadcraft-test/browser-chprop.mjs [--shots <dir>]
 *
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php). Cached Playwright Chromium.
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
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.change('t', () => { d.setLayer('Walls'); d.setLayer('My Walls'); d.add({ type: 'line', layer: '0', color: null, x1: 0, y1: 0, x2: 50, y2: 30 }); d.add({ type: 'circle', layer: '0', color: null, cx: 20, cy: 20, r: 8 }); });
  });
  const state = () => page.evaluate(() => { const c = window.cadcraft; return { busy: c.engine.busy, running: c.engine.running, prompt: c.engine.busy ? c.engine.promptText() : '', objects: [...c.doc.space.values()].map((e) => ({ type: e.type, layer: e.layer, color: e.color, lt: e.lt, lw: e.lw, tr: e.tr })) }; });
  // really typed at the keyboard: a space ends an answer as Enter does, except in a layer name
  const type = async (s) => { for (const ch of s) await page.keyboard.press(ch === ' ' ? 'Space' : ch === '\n' ? 'Enter' : ch); await page.waitForTimeout(150); };
  await page.keyboard.press('Escape');
  await type('CHPROP\n');
  await type('ALL\n\n');
  let s = await state();
  ok(s.running === 'CHPROP' && /Color\/LAyer\/LType/.test(s.prompt), 'CHPROP asks which property', JSON.stringify(s));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'chprop-prompt.png') });
  await type('C 1 LT HIDDEN LW 0.5 TR 40 ');
  s = await state();
  ok(s.objects.every((o) => o.color === 1 && o.lt === 'HIDDEN' && o.lw === 0.5 && o.tr === 40), 'color, linetype, lineweight and transparency typed with spaces', JSON.stringify(s));
  await type('LA My Walls\n');
  s = await state();
  ok(s.objects.every((o) => o.layer === 'My Walls'), 'a layer name with a space, ended with Enter', JSON.stringify(s));
  await type('\n');
  s = await state();
  ok(!s.busy, 'Enter ends the command', JSON.stringify(s));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'chprop-done.png') });
  await type('U\n');
  s = await state();
  ok(s.objects.every((o) => o.layer === '0' && o.color !== 1 && o.lt === undefined && o.tr === undefined), 'one Undo takes it all back', JSON.stringify(s));
  await page.keyboard.press('Escape');
  await type('-CHANGE\nALL\n\nP\nLA\nWalls\n\n');
  s = await state();
  ok(!s.busy && s.objects.every((o) => o.layer === 'Walls'), '-CHANGE, P changes the layer', JSON.stringify(s));
  const scr = await page.evaluate(async () => { const r = await window.cadcraft.host.runScriptText('a.scr', 'CHPROP ALL  C 5 \n'); return { error: r && r.error, colors: [...window.cadcraft.doc.space.values()].map((e) => e.color) }; });
  ok(!scr.error && scr.colors.every((c) => c === 5), 'a script runs CHPROP', JSON.stringify(scr));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
ok(!problems.length, 'no page errors', problems.slice(0, 5).join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
