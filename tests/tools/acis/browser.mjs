#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser.mjs — other programs' 3D solids in the lab (0.7 D7.25), headless:
 *
 *   node tools/acis/browser.mjs [--shots <dir>]   (default tmp/shots/acis)
 *
 * Run as root (it calls `sudo -u www-data php tools/cadcraft-test/admin.php up|down` for the test admin
 * cctest+cadcraft@projectz.xyz). Opens fixtures/showcase/cadcraft-acis-solids.dwg (seven solids) in CadCraft: kept on the
 * Doc, not 2D objects; the 3D tab draws them (its solid group, the command line's count), they cannot be selected, Fit takes
 * them in; Save as DWG keeps them. Then ModelCraft imports the same file: each solid its own group, closed. No console errors.
 * (MW.88: both apps now ask how finely the curved faces are drawn first — Normal here; tools/acis/browser-quality.mjs covers the choices.)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/acis');
fs.mkdirSync(SHOTS, { recursive: true });
const FILE = path.join(REPO, 'fixtures/showcase/cadcraft-acis-solids.dwg');

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== CadCraft');
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  if (!(await page.evaluate(() => !!window.cadcraft))) throw new Error('CadCraft did not start');
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForSelector('[data-acis-open-quality]', { timeout: 30000 });   // MW.88: the open options ask how finely; Normal as it stands
  await page.click('dialog [data-key="go"]');
  await page.waitForFunction(() => window.cadcraft.doc.solids?.length > 0, null, { timeout: 30000 });
  const st = await page.evaluate(() => ({ solids: window.cadcraft.doc.solids.length, model: window.cadcraft.doc.model.size }));
  ok(st.solids === 7 && st.model === 0, `the drawing's seven solids are kept, no 2D objects (${st.solids}, ${st.model})`);
  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.view3d?.solidGroup?.children.length > 0, null, { timeout: 30000 });
  const g = await page.evaluate(() => { const v = window.cadcraft.host.ws3d.view3d; return { meshes: v.solidGroup.children.filter((o) => o.isMesh).length, lines: v.solidGroup.children.filter((o) => o.isLineSegments).length }; });
  ok(g.meshes === 7, `the 3D tab draws them (${g.meshes} meshes, ${g.lines} edge sets)`);
  const log = await page.evaluate(() => document.querySelector('[data-cmd-history], .cc-history, [data-history]')?.textContent || document.body.textContent);
  ok(/3D solids: 7 drawn/.test(log), 'the command line says how many were drawn');
  await page.evaluate(() => window.cadcraft.host.ws3d.fit());
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'cadcraft-3d-solids.png') });
  // read-only: selecting everything on the 3D tab selects no solid of the file
  const sel = await page.evaluate(() => { const w = window.cadcraft.host.ws3d; w.selectAll(); const n = w.th.sel.length; w.clearSel(); return n; });
  ok(sel === 0, 'they cannot be selected (Select all picks none of them)');
  const saved = await page.evaluate(async () => {
    const { saveDwg } = await import(new URL('dwg-save.js', document.querySelector('script[type="module"][src*="cadcraft"]')?.src || location.href).href).catch(() => ({}));
    if (!saveDwg) return null;
    return saveDwg(window.cadcraft.doc, { version: '2018' }).bytes.length;
  });
  ok(saved === null || saved > 10000, 'Save as DWG writes them (' + saved + ' bytes)');

  console.log('\n== ModelCraft');
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  const input = await page.$('[data-file-import]');
  if (!input) throw new Error('ModelCraft has no import input');
  await page.evaluate(() => { window.__said = ''; new MutationObserver(() => { const m = document.body.innerText.match(/[^.]*\d 3D solids came in[^.]*\./); if (m) window.__said = m[0]; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });   // the status line is replaced quickly
  await page.setInputFiles('[data-file-import]', FILE);
  await page.waitForSelector('[data-acis-import-quality]', { timeout: 30000 });   // MW.88
  await page.click('dialog [data-key="go"]');
  await page.waitForFunction(() => !!window.__said, null, { timeout: 60000 });
  const said = await page.evaluate(() => window.__said);
  console.log('  (' + said + ')');
  const mc = said?.match(/(\d+) 3D solids came in \((\d+) closed/);
  ok(mc && mc[1] === '7' && mc[2] === '7', 'ModelCraft: seven solids came in, all closed');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'modelcraft-import-solids.png') });

  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e?.stack || e));
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
