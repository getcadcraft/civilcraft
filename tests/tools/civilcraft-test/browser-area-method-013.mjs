#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-area-method-013.mjs: 0.13 D9.6 in the real /lab/civilcraft page. (1) Merge and clip: Add a ground area, choose its method, the surface report names the area and its method,
 * the surface changes inside it, one undo goes back, the file keeps it. (2) Import points: the Second reading column choice (None first), the point editor
 * Second reading box.
 * Headless Chromium, minted test admin (tag am013). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-area-method-013.mjs
 * Shots in tmp/shots/d96-areas/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/d96-areas'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'am013'], { encoding: 'utf8' }) || '{}');
const plane = (x, y) => 2 * x + 3 * y + 5;
const rows = []; { let n = 1; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) rows.push([String(n++), x, y, plane(x, y) + 2 * Math.sin(x / 7) * Math.cos(y / 9), 'G']); }
const sq = (a, b, c, d) => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
const PROJ = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'am013', units: 'ft', seq: 500, points: rows, parcels: [{ id: 'r1', name: 'Pond', pts: sq(30, 30, 70, 70) }], alignments: [], pads: [], features: [], surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] }, method: 'idw', gridStep: 5 }, display: { interval: 5 } });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('civilcraft.settings', JSON.stringify({ applyAtOnce: true })); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });

  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(600);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  await open(PROJ, 'am013.civilcraft.json');
  console.log('\nA ground area in Merge and clip');
  await E(() => window.civilcraft.select({ kind: 'project' })); await page.waitForTimeout(500);
  await E(() => { const h = document.querySelector('#cv-mg-head'); if (h && h.getAttribute('aria-expanded') === 'false') h.click(); }); await page.waitForTimeout(300);
  ok(await page.locator('[data-mg-add-area]').count() === 1, 'the block offers Add a ground area (a project with only points and a parcel)');
  await page.locator('[data-mg-add-area]').scrollIntoViewIfNeeded(); await page.click('[data-mg-add-area]'); await page.waitForSelector('[data-mg-clip]');
  const cid = await E(() => window.civilcraft.project.state.merge.clips[0].id);
  ok(await E(() => window.civilcraft.project.state.merge.clips[0].mode) === 'ground' && await E(() => window.civilcraft.project.state.merge.clips[0].grid.method) === 'idw', 'it adds a clip of mode ground carrying the inverse distance method to start');
  const opts = await E((id) => [...document.querySelector('[data-mg-grid="' + id + '"]').options].map((o) => o.value), cid);
  ok(opts[0] === '' && opts.includes('kriging') && !opts.some((v) => /^metric-|krigerr|tin/.test(v)), 'the method list starts with "the same as the whole surface" and has no count, error surface or triangulation', opts);
  await page.selectOption('[data-mg-grid="' + cid + '"]', 'polyreg'); await page.waitForTimeout(600);
  ok(await page.locator('[data-mg-grid-power="' + cid + '"]').count() === 1, 'polynomial regression shows its Power box');
  await page.fill('[data-mg-grid-power="' + cid + '"]', '1'); await page.press('[data-mg-grid-power="' + cid + '"]', 'Enter'); await page.waitForTimeout(800);
  const z = await E(() => window.civilcraft.project.eg().surface.elevationAt(50, 50, 1e-6));
  ok(Math.abs(z - plane(50, 50)) < 3, 'the surface at the middle of the area follows the regression (' + z.toFixed(2) + ' near 255)');
  const notes = await E(() => window.civilcraft.project.eg().report.notes);
  ok(notes.some((n) => /^Area Clip 1: ground built by Polynomial regression/.test(n)), 'the surface report names the area and its method', notes);
  await shot('01-merge-area.png');
  const un = await E(() => window.civilcraft.project.undoStack.length);
  await page.selectOption('[data-mg-grid="' + cid + '"]', ''); await page.waitForTimeout(500);
  ok(await E(() => window.civilcraft.project.undoStack.length) === un + 1 && await E(() => !window.civilcraft.project.state.merge?.clips?.[0]?.grid), 'choosing "the same as the whole surface" is one step and removes the method');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(500);
  ok(await E(() => window.civilcraft.project.state.merge.clips[0].grid?.method) === 'polyreg', 'one undo brings the method back');

  console.log('\nImport points: the second reading column');
  const csv = ['Point,Northing,Easting,Elevation,Description,Depth', ...Array.from({ length: 12 }, (_, i) => [i + 1, 10 + i, 20 + i * 2, 5 + i * 0.1, 'tree', i === 3 ? 'dry' : (3 + i * 0.5).toFixed(1)].join(','))].join('\n');
  await page.setInputFiles('[data-file]', { name: 'wells.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector('[data-import][open] [data-imp-second]:not([hidden])', { timeout: 15000 });
  const so = await E(() => [...document.querySelector('[data-imp-second]').options].map((o) => o.textContent.trim()));
  ok(so[0] === 'None' && so[1] === 'Depth' && await E(() => document.querySelector('[data-imp-second]').value) === '', 'the Second reading list starts on None and offers the Depth column by name', so);
  await page.selectOption('[data-imp-second]', { label: 'Depth' }); await page.waitForTimeout(300);
  const sum = await E(() => document.querySelector('[data-imp-summary]').textContent);
  ok(/11 points carry a second reading; 1 had none that is a number/.test(sum), 'the summary says how many carry one and how many had none: ' + sum.slice(-90));
  await shot('02-import-second.png');
  await E(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'ft', text: '' }); });   // the units question is the shell's (browser-import-units.mjs); answered feet here
  await page.click('[data-imp-ok]'); await page.waitForTimeout(1200);
  if (process.env.DBG) console.log(await E(() => [...document.querySelectorAll('dialog[open], .modal.show, [role=dialog]')].map((d) => d.tagName + '.' + d.className + ' ' + d.innerHTML.slice(0, 600))));
  await page.waitForFunction(() => window.civilcraft.project.points.length === 12, null, { timeout: 15000 }).catch(() => {});
  if (process.env.DBG) console.log(await E(() => [window.civilcraft.project.points.length, JSON.stringify(window.civilcraft.project.points[0]), document.querySelector('[data-status]')?.textContent]));
  const got = await E(() => window.civilcraft.project.points.filter((p) => Number.isFinite(p.blk?.v)).length);
  ok(got === 11, 'eleven points carry the Depth reading after the import', got);

  console.log('\nThe point editor');
  await E(() => window.civilcraft.pick(['1'])); await page.waitForTimeout(600);
  let box = await page.$('#cv-pt-v, [data-pg-id="v"] input');
  if (!box) { const pj = await E(() => Object.keys(window.civilcraft)); console.log('  (no point box; api: ' + pj.join(',') + ')'); }
  ok(!!box, 'a selected point has a Second reading box');
  if (box) {
    ok((await box.inputValue()) === '3', 'it shows the imported reading (3)');
    await box.fill('8.25'); await box.press('Enter'); await page.waitForTimeout(500);
    ok(await E(() => window.civilcraft.project.points.find((p) => p.n === '1').blk.v) === 8.25, 'typing 8.25 changes it (one undo step)');
    await shot('03-point-second.png');
  }
  console.log('\n' + problems.length + ' page problems'); for (const p of problems) console.log('  ' + p);
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log('\n' + pass + '/' + fail); process.exit(fail ? 1 : 0);
