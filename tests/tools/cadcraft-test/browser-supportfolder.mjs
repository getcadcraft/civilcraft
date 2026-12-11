#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-supportfolder.mjs — a sheet set's support folder in the lab (MW.592), headless Chromium, beside browser-sheetset.mjs:
 * the public sheet-set fixture plus a small folder "support" (our own SHX font, a .lin, a .pat, a .lsp that sets a marker), the folder
 * in the browser's own file system and showDirectoryPicker handed to the panel.
 *   1. Support folder… on the set: path kept in the set file; opening a sheet loads the font, line type and pattern (before the
 *      sheet shows), the history line says what loaded, the panel lists the files by kind.
 *   2. The first time the folder holds a script: it asks; No leaves it out (the marker is not set); the panel says so.
 *   3. Change the .lin on disk, focus the window: the note names it and offers Reload; Reload redraws with the new line type.
 *   4. Ask again about scripts, Reload, Yes: the script runs, and the answer is kept (a second Reload does not ask).
 *
 *   node tools/cadcraft-test/browser-supportfolder.mjs [--shots <dir>]
 * Run as root (test admin via tools/cadcraft-test/admin.php up|down).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const FX = path.join(REPO, 'tools/cadcraft-test/fixtures/sheetset');
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-supportfolder');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1800 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const log = () => page.textContent('[data-history]').catch(() => '');
const menu = async (key) => { await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="' + key + '"]'); };
const b64 = (b) => Buffer.from(b).toString('base64');
const LIN = (a) => `*WAVY,test wavy\nA,${a},-${a}\n`;
const files = {};
const walk = (dir, pre = '') => { for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n); if (fs.statSync(f).isDirectory()) walk(f, pre + n + '/'); else files[pre + n] = fs.readFileSync(f).toString('base64'); } };
walk(FX);
const set = JSON.parse(Buffer.from(files['Clinic.ccsheets'], 'base64').toString());
files['Clinic.ccsheets'] = b64(JSON.stringify(set));   // the dialog writes supportFolder in the step below
files['support/cc-block.shx'] = b64(fs.readFileSync(path.join(REPO, 'fixtures/shx/cc-block.shx')));
files['support/wavy.lin'] = b64(LIN(5));
files['support/boxes.pat'] = b64('*BOXES2,small boxes\n0,0,0,0,4\n90,0,0,0,4\n');
files['support/late.lsp'] = b64('(setq *mw592-marker* "ran")\n');
const putFile = (p, text) => page.evaluate(async ([p, text]) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic');
  const parts = p.split('/');
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await w.write(text); await w.close();
}, [p, text]);

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/cadcraft?space=model', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet && !!window.cadcraft.host.supportFolder);
  for (const name of ['No thanks', "Don't show this again"]) { const b = page.getByText(name, { exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.keyboard.press('Escape');
  if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.support.scripts'); } catch {} });
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Clinic', { recursive: true }); } catch { /* first run */ }
    const top = await root.getDirectoryHandle('Clinic', { create: true });
    for (const [p, b64] of Object.entries(files)) {
      let d = top;
      const parts = p.split('/');
      for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true });
      const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
    window.showDirectoryPicker = async () => top;
  }, files);

  console.log('\n== 1. set the support folder, open a sheet');
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  await menu('support');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="path"]', '../outside');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !window.cadcraft.host.sheetSet.state.set.supportFolder), 'a path outside the set is refused');
  await menu('support');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="path"]', 'support');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  // the set's own change loads the folder at once: its script question comes up
  await page.waitForSelector('.cc-ask[open] button[data-key="no"]', { timeout: 10000 });
  ok(/support\.pgp|late\.lsp/.test(await page.textContent('.cc-ask[open]')), 'the first time the folder holds a script, it asks (names the file)');
  await page.screenshot({ path: path.join(SHOTS, '01-ask.png') });
  await page.click('.cc-ask[open] button[data-key="no"]');
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.state().loaded);
  await page.waitForTimeout(400);
  const saved = JSON.parse(await page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic')).getFileHandle('Clinic.ccsheets')).getFile()).text()));
  ok(saved.supportFolder === 'support', 'the set file in the folder keeps supportFolder');
  const h = await log();
  ok(/Support folder support: 3 files loaded/.test(h), 'the history line says what was loaded', h.slice(-500));
  ok(/cc-block\.shx: font loaded/.test(h) && /wavy\.lin: 1 line type loaded/.test(h) && /boxes\.pat: 1 hatch pattern loaded/.test(h), 'one line for each file');
  ok(/1 start-up script in the support folder was left out/.test(h), 'No leaves the script out, and says so');
  ok(await page.evaluate(() => window.cadcraft.engine?.lisp?.get?.('*mw592-marker*') == null && !window.__mwMarker), 'the script did not run');
  await page.dblclick('[data-sheetset-tree] [data-id="p1"]');
  await page.waitForFunction(() => window.cadcraft.doc.meta.name === 'Level 1', null, { timeout: 15000 });
  const drawn = await page.evaluate(async () => {
    const C = window.cadcraft, doc = C.doc;
    const shx = await import('/assets/apps/cadcraft/dev/shx-text.js');
    doc.change('T', () => {
      doc.setStyle('textStyles', 'Blocky', { font: 'cc-block.shx', h: 0, wf: 1, obl: 0 });
      doc.add({ type: 'text', layer: '0', color: null, x: 0, y: 0, h: 20, rot: 0, s: 'LOMBS', ha: 'left', va: 'baseline', wf: 1, style: 'Blocky' });
      doc.add({ type: 'line', layer: '0', color: null, lt: 'WAVY', x1: 0, y1: -30, x2: 200, y2: -30 });
    });
    return { font: shx.LIB.has('cc-block'), lt: doc.linetypes.has('WAVY') ? doc.linetypes.get('WAVY').pattern : null, pat: C.engine.hatchLib?.has('BOXES2') };
  });
  ok(drawn.font && drawn.pat && JSON.stringify(drawn.lt) === '[5,-5]', 'font, line type (5, -5) and hatch pattern are there when the sheet shows', JSON.stringify(drawn));
  await page.evaluate(() => window.cadcraft.view?.fit?.());
  await page.screenshot({ path: path.join(SHOTS, '02-sheet.png') });
  const panel = await page.textContent('[data-ss-support]');
  ok(/Support folder support: 4 files/.test(panel) && /Fonts 1/.test(panel) && /Line types 1/.test(panel) && /Hatch patterns 1/.test(panel) && /Start-up scripts 1/.test(panel), 'the panel lists what the folder holds, by kind', panel);
  ok(/cc-block\.shx/.test(panel) && /wavy\.lin/.test(panel) && /Start-up scripts: left out/.test(panel), 'file names and the script answer show');

  console.log('\n== 2. change the .lin on disk, focus the window');
  ok(!(await page.isVisible('[data-ss-support-changed]')), 'no note before a change');
  await putFile('support/wavy.lin', LIN(9));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('[data-ss-support-changed]', { timeout: 5000 });
  ok(/wavy\.lin/.test(await page.textContent('[data-ss-support-changed]')), 'the note names the changed file');
  await page.screenshot({ path: path.join(SHOTS, '03-changed.png') });
  await page.click('[data-ss-support-reload]');
  await page.waitForFunction(() => JSON.stringify(window.cadcraft.doc.linetypes.get('WAVY')?.pattern) === '[9,-9]', null, { timeout: 5000 });
  ok(true, 'Reload: the line type in the drawing is now 9, -9');
  ok(!(await page.isVisible('[data-ss-support-changed]')), 'the note is gone after Reload');
  ok(!(await page.isVisible('.cc-ask[open]')), 'Reload did not ask again: the answer No was kept');

  console.log('\n== 3. scripts: ask again, Yes');
  await menu('supportask');
  ok(/not asked yet/.test(await page.textContent('[data-ss-support-scripts]')), 'Ask again forgets the answer');
  await menu('supportreload');
  await page.waitForSelector('.cc-ask[open] button[data-key="yes"]');
  await page.click('.cc-ask[open] button[data-key="yes"]');
  await page.waitForFunction(() => /late\.lsp: start-up script run/.test(document.querySelector('[data-history]').textContent), null, { timeout: 15000 });
  ok(/Start-up scripts: run/.test(await page.textContent('[data-ss-support-scripts]')), 'Yes: the script ran and the panel says so');
  await menu('supportreload');
  await page.waitForTimeout(800);
  ok(!(await page.isVisible('.cc-ask[open]')), 'the Yes is kept for the folder: no second question');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('Clinic', { recursive: true }); } catch { /* gone */ } }).catch(() => {});
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.support.scripts'); } catch {} }).catch(() => {});
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
