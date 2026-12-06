#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cokriging-013.mjs: 0.13 D9.6 in the real /lab/civilcraft page. (1) Add from a drawing: the Second reading choice in the blocks section (default None, never
 * guessed), an attribute kept on each point as blk.v, the status line says how many. (2) A project whose points carry second readings: Surface > Contouring method
 * "Cokriging" is in the list, picking it builds the surface, the surface report says what was used, contours exist, one undo goes back to the triangulation.
 * Headless Chromium, minted test admin (tag ck013). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-cokriging-013.mjs
 * Shots in tmp/shots/d96-cokriging/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/d96-cokriging'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'ck013'], { encoding: 'utf8' }) || '{}');
let seed = 20261204; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const truth = (x, y) => 50 + 8 * Math.sin(x / 40) * Math.cos(y / 55) + 5 * Math.sin((x + 0.6 * y) / 23);
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
const reading = (x, y) => 0.6 * (truth(x, y) - 50) + 0.3 * gauss();
const rows = [];
for (let i = 0; i < 30; i++) { const x = rnd() * 200, y = rnd() * 200; rows.push([String(i + 1), x, y, truth(x, y), 'G', { name: 'SPOT', layer: 'L', handle: 'H' + i, v: reading(x, y) }]); }
for (let i = 0; i < 300; i++) { const x = rnd() * 200, y = rnd() * 200; rows.push([String(1000 + i), x, y, null, 'R', { name: 'DEPTH', layer: 'L', handle: 'D' + i, v: reading(x, y) }]); }
const PROJ = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'ck013', units: 'ft', seq: 5000, points: rows, alignments: [], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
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

  console.log('\nAdd from a drawing: the Second reading');
  await page.setInputFiles('[data-file]', path.join(REPO, 'tools/civilcraft-test/fixtures/cad/survey-blocks-2018.dwg'));
  await page.waitForSelector('dialog[data-cad-dialog][open] [data-blk-sec]:not([hidden])', { timeout: 30000 });
  await page.check('[data-blk-pick="SURVEY_PT"]');
  const opts = await E(() => [...document.querySelector('[data-blk-v]').options].map((o) => o.value));
  ok(opts[0] === 'none' && opts.includes('attr:ELEV'), 'the Second reading list starts with None and lists the blocks\' attributes', opts);
  ok((await E(() => document.querySelector('[data-blk-v]').value)) === 'none', 'None is chosen: a second reading is never guessed (even with ELEV there)');
  await page.selectOption('[data-blk-v]', 'attr:ELEV');
  for (const box of await page.$$('dialog[data-cad-dialog] [data-cad-layer] input[type="checkbox"]')) await box.uncheck();
  await shot('01-second-reading.png');
  await page.click('dialog[data-cad-dialog] [data-cad-go]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 11);
  const st = await page.textContent('[data-status]');
  ok(/carry a second reading \(attribute ELEV\)/.test(st), 'the status line says how many carry one (' + st.slice(0, 200) + ')');
  const pts = await E(() => window.civilcraft.project.points.map((p) => ({ z: p.z, v: p.blk?.v })));
  const got = pts.filter((p) => Number.isFinite(p.v)).length;
  ok(got === 10 && pts.every((p) => p.v === undefined || p.v === p.z), 'ten of the eleven points carry the ELEV attribute as the second reading (the eleventh is not a number), equal to their heights here', { got });

  console.log('\nCokriging in the Contouring method list');
  await E(async ([text, name]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(text, name); }, [PROJ, 'ck013.civilcraft.json']);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => { document.querySelector('[data-surface-h]')?.click?.(); });
  const methods = await E(() => [...document.querySelector('[data-grid-method]').options].map((o) => [o.value, o.textContent]));
  ok(methods.some(([v, l]) => v === 'cokriging' && /Cokriging/.test(l)), 'the method list has "Cokriging (the height helped by a second reading)"', methods.map((m) => m[0]));
  const tin0 = await E(() => window.civilcraft.project.eg().surface?.nT || 0);
  await page.selectOption('[data-grid-method]', 'cokriging');
  await page.waitForFunction(() => window.civilcraft.project.state.surface.method === 'cokriging', null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const r = await E(() => { const e = window.civilcraft.project.eg(); return { nT: e.surface?.nT || 0, notes: e.report.notes, errors: e.report.errors, contours: window.civilcraft.project.contours().length }; });
  ok(r.nT > 100 && !r.errors.length && r.contours > 0, 'the cokriged surface is built (' + r.nT + ' triangles, ' + r.contours + ' contour lines)', r);
  ok(r.notes.some((n) => /Cokriging: the second reading is carried by 330 points \(30 of them also have a height\)/.test(n)), 'the surface report says what was used', r.notes);
  const shown = await page.textContent('[data-surface-report]').catch(() => '');
  ok(/Cokriging/.test(shown), 'the report on the page shows the cokriging line', shown.slice(0, 200));
  await shot('02-cokriged-surface.png');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(800);
  ok((await E(() => window.civilcraft.project.state.surface.method || 'tin')) === 'tin' && (await E(() => window.civilcraft.project.eg().surface?.nT || 0)) === tin0, 'one Undo goes back to the triangulation (' + tin0 + ' triangles)');
  ok(!problems.length, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().slice(0, 600)); }
finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
