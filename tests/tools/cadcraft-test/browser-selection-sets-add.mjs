#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-selection-sets-add.mjs — MW.379 in the lab CadCraft: Add selection to set, Take selection out of set, and a drop of
 * object ids on a set row (the panel's drop handler).
 *
 *   node tools/cadcraft-test/browser-selection-sets-add.mjs
 * Run as root (test admin session through tools/cadcraft-test/admin.php).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-selsets-'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cadcraft.tour', 'skipped'); });   // the first-time tour card would cover the panel
await ctx.addInitScript(() => { window.showSaveFilePicker = undefined; });   // headless has no save window: Save downloads, as in browsers without it
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (n = 250) => page.waitForTimeout(n);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(250); };
const log = async () => ((await page.textContent('[data-history]').catch(() => '')) || '');
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(300); };
const selected = () => page.evaluate(() => [...window.cadcraft.host.selection].sort((a, b) => a - b).join(','));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const row = () => page.locator('[data-selset="A"] [data-selset-count]').textContent();
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  const ids = await page.evaluate(() => {
    const { doc } = window.cadcraft, o = {};
    doc.change('seed', () => {
      o.c = doc.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 10 }).id;
      o.l1 = doc.add({ type: 'line', layer: '0', x1: 30, y1: 40, x2: 60, y2: 40 }).id;
      o.l2 = doc.add({ type: 'line', layer: '0', x1: 30, y1: 60, x2: 60, y2: 60 }).id;
    });
    return o;
  });
  await typeCmd('ZOOM'); await typeCmd('E'); await typeCmd('ZOOM'); await typeCmd('.3x'); await page.keyboard.press('Escape');
  await typeCmd('NAMEDSEL');
  await page.waitForSelector('[data-selsets-panel]');
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.c])), ids);
  await page.fill('[data-selset-new-name]', 'A');
  await page.click('[data-selset-save]'); await wait();
  ok((await row()) === '1 object', 'set A saved with 1 object', await row());
  console.log('\n== 7. two lines picked in the drawing, Add to set');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await clickAt(45, 40);
  await page.keyboard.down('Shift'); await clickAt(45, 60); await page.keyboard.up('Shift');
  const sel = await page.evaluate(() => window.cadcraft.host.selection.size);
  ok(sel === 2, 'two lines selected by clicks', String(sel));
  const steps = await page.evaluate(() => window.cadcraft.doc.undoStack.length);
  await page.click('[data-selset-do="addto"]'); await wait();
  ok((await row()) === '3 objects', 'the count went up by two without saving again', await row());
  ok((await page.evaluate(() => window.cadcraft.doc.undoStack.length)) === steps + 1, 'one undo step');
  await page.screenshot({ path: '/tmp/cc-selsets-add.png' });
  await page.keyboard.press('Control+z'); await wait(400);
  ok((await row()) === '1 object', 'undo: back to 1', await row());
  await page.keyboard.press('Control+y'); await wait(400);
  ok((await row()) === '3 objects', 'redo: 3', await row());
  console.log('\n== Take out, drop');
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.l1, ids.l2])), ids);
  await page.click('[data-selset-do="removefrom"]'); await wait();
  ok((await row()) === '1 object', 'Take selection out of set: 1', await row());
  await page.evaluate((ids) => {
    const dt = new DataTransfer(); dt.setData('application/x-cadcraft-ids', JSON.stringify([ids.l1]));
    const li = document.querySelector('[data-selset="A"]');
    li.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    li.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, ids);
  await wait();
  ok((await row()) === '2 objects', 'a drop of one id on the row adds it: 2', await row());
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
if (problems.length) { fail++; console.log('  FAIL page problems: ' + problems.join(' | ')); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
