#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ifc-fixups.mjs — 0.14 MW.432: the "IFC fix-ups" panel in the lab, headless, real clicks. ONE app, one pass.
 *   nice node tools/bimcraft-test/browser-ifc-fixups.mjs [--shots <dir>]
 * Files: fixtures/fixups/two-storeys-far.ifc (two storeys, the site 400 km from the origin) and -b (another far file); made by
 * `node bin/test-ifc-fixups.mjs --write-fixtures fixtures/fixups`.
 * Steps (the brief's acceptance): 1 move to the origin (Preview states the offset and the count; Run, Save, the file; Open the result),
 * 2 keep only storey 2, 3 remove property sets by name, 4 split then merge the two storey files, 5 a set of steps 1 and 3 run on a second file;
 * the source files keep their size and date. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const FIX = path.join(REPO, 'fixtures/fixups');
const A = path.join(FIX, 'two-storeys-far.ifc'), B = path.join(FIX, 'two-storeys-far-b.ifc');
const stat = (f) => { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; };
const before = [A, B].map(stat);
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'fixups-'));   // a few KB of results, removed at the end

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfixups'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', '1'); } catch (e) { /* none */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const D = 'dialog[data-ifc-fixups]';
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const openPanel = async () => {
  if (!(await page.$(D))) { await page.evaluate(() => document.querySelector('[data-ifc-fixups-open]')?.click()); await page.waitForSelector(D, { timeout: 15000 }); }
};
const choose = async (files) => { await page.setInputFiles(D + ' [data-fx-files]', files); await page.waitForFunction((n) => document.querySelectorAll('[data-fx-filelist] li').length === n, files.length, { timeout: 15000 }); };
const pickFix = async (id, inputs = {}) => {
  await page.selectOption(D + ' [data-fx-id]', id);
  for (const [k, v] of Object.entries(inputs)) { const sel = D + ' [data-fx-in="' + k + '"]'; if (await page.$eval(sel, (e) => e.tagName) === 'SELECT') await page.selectOption(sel, v); else await page.fill(sel, v); }
};
const outText = () => page.$eval(D + ' [data-fx-out]', (e) => e.textContent);
const waitOut = async (re) => { await page.waitForFunction(([sel, src]) => new RegExp(src).test(document.querySelector(sel)?.textContent || ''), [D + ' [data-fx-out]', re.source], { timeout: 60000 }); };
const preview = async (re) => { await page.click(D + ' [data-fx-preview]'); await waitOut(re); return outText(); };
const run = async () => { await page.click(D + ' [data-fx-run]'); await page.waitForSelector(D + ' [data-fx-res]', { timeout: 60000 }); };
const saveRes = async (i, name) => {
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await page.click(D + ' [data-fx-save="' + i + '"]');
  const d = await dl; const file = path.join(OUT, name || d.suggestedFilename()); await d.saveAs(file);
  return { file, name: d.suggestedFilename(), text: fs.readFileSync(file, 'latin1') };
};
const walls = (t) => (t.match(/^#\d+=IFCWALL\(/gm) || []).length;
const siteAt = (t) => { const m = /^#42=IFCCARTESIANPOINT\(\(([^)]*)\)\)/m.exec(t); return m ? m[1] : ''; };
const topPoints = (t) => { const lp = [...t.matchAll(/^#(\d+)=IFCLOCALPLACEMENT\(\$,#(\d+)\);/gm)]; return lp.map((x) => { const ax = new RegExp('^#' + x[2] + '=IFCAXIS2PLACEMENT3D\\(#(\\d+)', 'm').exec(t); const pt = ax && new RegExp('^#' + ax[1] + '=IFCCARTESIANPOINT\\(\\(([^)]*)\\)\\)', 'm').exec(t); return pt ? pt[1] : ''; }); };

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { const b = document.querySelector('[data-ifc-fixups-open]'); b?.closest('details')?.setAttribute('open', ''); });
  ok(!!(await page.$('[data-ifc-fixups-open]')), 'the IFC fix-ups button is in the start card');
  await openPanel();
  ok(await page.$$eval(D + ' [data-fx-id] option', (o) => o.length) === 8, 'the panel lists the eight fix-ups');
  ok(/47 MB/.test(await page.$eval(D + ' [data-fx-limit]', (e) => e.textContent)), 'the size limit that was tried is stated', await page.$eval(D + ' [data-fx-limit]', (e) => e.textContent));
  await shot(page, 'fx-01-panel');

  console.log('== 1. Move to the origin');
  await choose([A]);
  await pickFix('move-origin');
  let txt = await preview(/Offset found/);
  ok(/x 400000\.5, y 5000000\.25/.test(txt), 'Preview states the offset found', txt.slice(0, 200));
  ok(/Placements that change: 1 of 1/.test(txt), 'Preview states the count of placements that change');
  await shot(page, 'fx-02-move-preview');
  await run();
  ok(/Elements in the file: 5/.test(await outText()), 'the report names the offset and the element count', (await outText()).slice(0, 300));
  let r = await saveRes(0);
  ok(/move-origin/.test(r.name) && r.name !== 'two-storeys-far.ifc', 'saved under a new name', r.name);
  ok(topPoints(r.text).every((p) => /^0,0,/.test(p) || /^0\.,0\.,/.test(p)) && walls(r.text) === 5, 'the model sits at the origin; five walls', JSON.stringify(topPoints(r.text)));
  await shot(page, 'fx-03-move-result');
  await page.click(D + ' [data-fx-open="0"]');
  await waitStatus(/^Opened /, 120000);
  ok(true, 'Open: the result opens in BimCraft');
  await shot(page, 'fx-04-opened');

  console.log('== 2. Keep only storey 2');
  await openPanel(); await choose([A]);
  await pickFix('keep-only', { storey: 'Level 2' });
  txt = await preview(/Elements before: 5, after: 2/);
  ok(true, 'Preview: counts before and after', txt.slice(0, 160));
  await run();
  r = await saveRes(0);
  ok(walls(r.text) === 2 && !/Level 1/.test(r.text) && /Level 2/.test(r.text), 'the file holds only the storey 2 walls', 'walls ' + walls(r.text));
  ok(/IFCWALLTYPE/.test(r.text) && /IFCPROPERTYSET\([^)]*'Pset_WallCommon'/.test(r.text) && /IFCRELDEFINESBYTYPE/.test(r.text), 'types and property sets intact');
  ok(/Elements before: 5, after: 2/.test(await outText()), 'the report lists the counts');

  console.log('== 3. Remove property sets');
  await pickFix('remove-sets', { pattern: 'Acme_*' });
  txt = await preview(/Sets to remove: 1/);
  ok(/Acme_Tmp/.test(txt), 'Preview lists how many', txt.slice(0, 160));
  await run();
  r = await saveRes(0);
  ok(!/Acme_Tmp/.test(r.text) && /Pset_WallCommon/.test(r.text) && walls(r.text) === 5, 'Acme_Tmp is gone, Pset_WallCommon stays');

  console.log('== 4. Split by storey, then merge');
  await pickFix('split-storeys');
  await run();
  const parts = await page.$$eval(D + ' [data-fx-res]', (e) => e.map((x) => x.dataset.fxRes));
  ok(parts.length === 2, 'two files, one per storey', parts.join(', '));
  const s0 = await saveRes(0), s1 = await saveRes(1);
  ok(walls(s0.text) === 3 && walls(s1.text) === 2, 'three walls and two walls');
  await choose([s0.file, s1.file]);
  await pickFix('merge');
  await run();
  r = await saveRes(0);
  const count = (re) => (r.text.match(re) || []).length;
  ok(walls(r.text) === 5 && count(/^#\d+=IFCPROJECT\(/gm) === 1 && count(/^#\d+=IFCBUILDINGSTOREY\(/gm) === 2 && count(/^#\d+=IFCSITE\(/gm) === 1, 'one project, both storeys, five walls');
  await shot(page, 'fx-05-merge');

  console.log('== 5. A set of steps 1 and 3, run on a second file');
  await choose([A]);
  await pickFix('move-origin');
  await page.evaluate(() => { document.querySelector('[data-fx-set]').open = true; });
  await page.click(D + ' [data-fx-set-add]');
  await pickFix('remove-sets', { pattern: 'Acme_*' });
  await page.click(D + ' [data-fx-set-add]');
  ok(await page.$$eval(D + ' [data-fx-step]', (e) => e.length) === 2, 'two steps in the set');
  await page.fill(D + ' [data-fx-set-name]', 'Tidy far files');
  const dlSet = page.waitForEvent('download', { timeout: 15000 });
  await page.click(D + ' [data-fx-set-save]');
  const setFile = path.join(OUT, 'set.json'); await (await dlSet).saveAs(setFile);
  const sj = JSON.parse(fs.readFileSync(setFile, 'utf8'));
  ok(sj.format === 'cc-ifc-fixup-set' && sj.steps.length === 2 && sj.steps[1].inputs.pattern === 'Acme_*', 'the set is a small JSON file', JSON.stringify(sj).slice(0, 160));
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { document.querySelector('[data-ifc-fixups-open]')?.click(); });
  await page.waitForSelector(D);
  await choose([B]);
  await page.evaluate(() => { document.querySelector('[data-fx-set]').open = true; });
  await page.setInputFiles(D + ' [data-fx-set-load]', setFile);
  await page.waitForFunction(() => document.querySelectorAll('[data-fx-step]').length === 2, null, { timeout: 15000 });
  await page.click(D + ' [data-fx-set-run]');
  await page.waitForSelector(D + ' [data-fx-res]', { timeout: 60000 });
  r = await saveRes(0);
  ok(topPoints(r.text).every((p) => /^0\.?,0\.?,/.test(p)) && !/Acme_Tmp/.test(r.text) && /Pset_WallCommon/.test(r.text) && walls(r.text) === 5, 'second file: moved and cleaned in one go', JSON.stringify(topPoints(r.text)));
  await shot(page, 'fx-06-set');
  ok(JSON.stringify([A, B].map(stat)) === JSON.stringify(before), 'the source files keep their size and date');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'fx-error').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' / '));
await browser.close();
fs.rmSync(OUT, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
