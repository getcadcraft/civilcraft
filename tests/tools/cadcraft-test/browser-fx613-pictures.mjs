#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx613-pictures.mjs — a DWG that names a picture file the page cannot reach (FX.613, suggestion #2174) in /lab/cadcraft:
 * it opens, says by name which picture file is missing, asks in the app's dialog for the files or the folder, loads a chosen
 * folder, and the picture then shows. Fixture: fixtures/dwg/kitchen-equipment.dwg (names example-logo.png); the folder is made here.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-fx613-pictures.mjs --folder <dir holding sub/example-logo.png> [--shots <dir>]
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
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const FOLDER = opt('--folder'), SHOTS = opt('--shots');
if (!FOLDER) { console.log('--folder <dir> is required'); process.exit(2); }
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'fx613'], { encoding: 'utf8' }));
const dwg = fs.readFileSync(path.join(REPO, 'fixtures/dwg/kitchen-equipment.dwg')).toString('base64');

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.addInitScript((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    window.cadcraftDesktop = { version: 1, openDialog: async () => ['/jobs/kitchen-equipment.dwg'], saveDialog: async () => null,
      readFile: async () => bytes.slice(), writeFile: async () => {}, stat: async () => ({ size: bytes.length, mtime: 0 }), launchFiles: async () => [], onOpenFiles: () => {} };
  }, dwg);
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  const log = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
  await page.click('[data-cmd="OPEN"]');
  // the fake desktop bridge makes the drawing look locked by another program: take "Open anyway" (ORS.27's own question, not this fix)
  await page.waitForSelector('dialog.cc-ask[open]');
  if (/lock files/.test(await page.evaluate(() => document.querySelector('dialog.cc-ask[open]').innerText))) {
    await page.click('dialog.cc-ask[open] button:has-text("Open anyway")');
    await page.waitForFunction(() => /example-logo/.test(document.querySelector('dialog.cc-ask[open]')?.innerText || ''));
  }
  const text = await page.evaluate(() => document.querySelector('dialog.cc-ask[open]').innerText);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'asked.png') });
  ok(/example-logo\.png/.test(text) && /Choose files/.test(text) && /Choose folder/.test(text) && /Not now/.test(text), 'opening the drawing asks, by file name, for the files or the folder', text.replace(/\s+/g, ' '));
  ok(/example-logo\.png/.test(await log()), 'the command history names the missing file too');
  const box = await page.evaluate(() => { const r = document.querySelector('dialog.cc-ask[open]').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
  ok(box[0] >= 0 && box[1] >= 0 && box[2] <= 1440 && box[3] <= 900, 'the dialog stays inside the window', box.join());
  const missingBefore = await page.evaluate(() => document.querySelector('dialog.cc-ask[open]') ? 1 : 0);
  // the picture must be painted without any further action: the view is told to redraw once the file is added (it was not: the picture only showed after the next repaint)
  await page.evaluate(() => { const v = window.cadcraft.view, inv = v.invalidate.bind(v); window.__inv = 0; v.invalidate = (b) => { if (b) window.__inv++; return inv(b); }; });
  const chooser = page.waitForEvent('filechooser');
  await page.click('dialog.cc-ask[open] button[data-key="folder"]');
  const fc = await chooser;
  ok(fc.isMultiple(), 'the folder picker is a folder chooser');
  await fc.setFiles(FOLDER);
  await page.waitForFunction(() => /picture file.*added/i.test(document.querySelector('[data-history]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const after = await log();
  ok(/1 picture file added/.test(after), 'a folder with the file inside a sub-folder: found by name and loaded', after.slice(-300));
  ok(await page.evaluate(() => window.__inv) > 0, 'the view redraws by itself once the picture file is added');
  const pics = await page.evaluate(() => { const d = window.cadcraft.doc; return [...(d.pictures?.keys() || [])]; });
  ok(pics.includes('example-logo.png'), 'the picture is kept with the drawing', pics.join());
  await page.evaluate(() => window.cadcraft.engine.text('IMAGE'));
  await page.waitForTimeout(400);
  const after2 = await log();
  ok(/shown/.test(after2.slice(-600)), 'IMAGE lists it as shown', after2.slice(-300));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'loaded.png') });
  ok(!problems.length, 'the page raised no errors', problems.join(' | '));
} catch (err) { fail++; console.log('  FAIL threw: ' + (err.stack || err)); }
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'fx613'], { stdio: 'ignore' }); } catch { /* the account stays disabled-or-not; harmless */ }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
