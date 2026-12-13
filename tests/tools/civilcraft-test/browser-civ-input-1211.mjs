#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-input-1211.mjs — FX.1073 (s-2676) Civil input in the real /lab/civilcraft page (headless Chromium, test admin tag civin1211):
 * a design point by northing and easting with an elevation, a feature line by mixed inputs, a Drawing line by N/E, undo, save and reopen; classic and ?workspace=pro-cad1.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-civ-input-1211.mjs
 * Shots in tmp/shots/msg1211-civ-input/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-civ-input'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civin1211'], { encoding: 'utf8' }) || '{}');
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, plane(x, y), 'G']); }
const MAIN = { id: 'a1', name: 'Main St', start: 1000, pis: [{ x: 0, y: 150, r: 0 }, { x: 400, y: 150, r: 0 }], pvis: [{ sta: 1000, z: 103, L: 0 }, { sta: 1400, z: 107, L: 0 }] };
const proj = (name) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: pts, seq: 900, alignments: [MAIN], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function run(tag, query) {
  console.log('\n=== ' + tag + ' ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('cc-civil-input-mode'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft' + query, { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, tag + '-' + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => window.civilcraft.setTool('select'));
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const focusPlan = () => E(() => document.querySelector('[data-over]').focus());
  const cmd = async (c) => { await E((x) => window.civilcraft.command(x), c); await page.waitForTimeout(250); };
  const ne = async (n, e, z = null) => {
    await page.fill('[data-so-north]', String(n)); await page.fill('[data-so-east]', String(e));
    if (z === null) { if (await page.isChecked('[data-so-z-on]')) await page.uncheck('[data-so-z-on]'); } else { if (!(await page.isChecked('[data-so-z-on]'))) await page.check('[data-so-z-on]'); await page.fill('[data-so-z]', String(z)); }
    await page.press('[data-so-east]', 'Enter'); await page.waitForTimeout(300);
  };
  const so = async (sta, off, z = null) => {
    await page.fill('[data-so-sta]', sta); await page.fill('[data-so-off]', off);
    if (z === null) { if (await page.isChecked('[data-so-z-on]')) await page.uncheck('[data-so-z-on]'); } else { if (!(await page.isChecked('[data-so-z-on]'))) await page.check('[data-so-z-on]'); await page.fill('[data-so-z]', String(z)); }
    await page.press('[data-so-off]', 'Enter'); await page.waitForTimeout(300);
  };
  await open(proj('civin1211'), 'civin.civilcraft.json');
  await cmd('fit');
  const n0 = await state((p) => p.points.length);

  // the panel and its names
  await cmd('design-point'); await cmd('station-offset'); await page.waitForSelector('[data-so-panel]');
  ok(/Civil input/.test(await page.locator('[data-so-panel] h2').textContent()), 'the panel is titled Civil input');
  ok(await page.locator('[data-so-mode="sta"][aria-pressed="true"]').count() === 1, 'it starts on Station and offset');
  await page.click('[data-so-mode="ne"]');
  ok(await page.locator('[data-so-north]').isVisible() && !(await page.locator('[data-so-sta]').isVisible()), 'Northing and easting boxes show, station boxes are hidden');
  const labels = await page.locator('[data-so-block="ne"] label').allTextContents();
  ok(/Northing/.test(labels[0]) && /Easting/.test(labels[1]), 'Northing first, then Easting', labels);
  await page.fill('[data-so-north]', '130'); await page.fill('[data-so-east]', '250');
  const wh = await page.locator('[data-so-where]').textContent();
  ok(/Station 12\+50\.00, offset 20\.00 right/.test(wh), 'the readout gives the station and offset of the typed point: ' + wh);
  await shot('01-panel-ne.png');

  // design point by N/E, no elevation = the ground
  await page.press('[data-so-east]', 'Enter'); await page.waitForTimeout(300);
  let dp = await state((p) => p.points.at(-1));
  ok(await state((p) => p.points.length) === n0 + 1 && near(dp.x, 250) && near(dp.y, 130) && near(dp.z, plane(250, 130), 0.01), 'Design point at N 130 E 250 with the ground elevation (box off)', dp);
  await ne(130, 251, 412.5);
  dp = await state((p) => p.points.at(-1));
  ok(near(dp.x, 251) && near(dp.z, 412.5), 'with Elevation checked the point carries 412.5', dp);
  ok(/Elevation 412\.500/.test(await status()), 'the status line says the elevation: ' + await status());
  await page.fill('[data-so-z]', 'abc'); await page.press('[data-so-z]', 'Enter'); await page.waitForTimeout(200);
  ok(await state((p) => p.points.length) === n0 + 2 && /not a number/.test(await status()), 'a checked box with a bad elevation places nothing and says so');
  // mode is remembered
  ok(await E(() => localStorage.getItem('cc-civil-input-mode')) === 'ne', 'the choice is remembered');
  await cmd('station-offset'); await page.waitForTimeout(150);
  await cmd('design-point'); await cmd('station-offset'); await page.waitForSelector('[data-so-panel]');
  ok(await page.locator('[data-so-north]').isVisible(), 'the panel reopens in Northing and easting');

  // feature line by mixed inputs
  await cmd('feature');
  await ne(40, 20, 105);
  await page.click('[data-so-mode="sta"]');
  await so('12+50', '0.5');   // no elevation: ground
  await page.click('[data-so-mode="ne"]');
  await ne(150, 300, 110);
  await focusPlan(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  let fl = await state((p) => p.state.features.at(-1));
  ok(fl && fl.pts.length === 3 && near(fl.pts[0].x, 20) && near(fl.pts[0].y, 40) && near(fl.pts[0].z, 105) && near(fl.pts[1].x, 250) && near(fl.pts[1].y, 149.5) && near(fl.pts[2].z, 110), 'Feature line: N/E with 105, station/offset with no elevation, N/E with 110', fl?.pts);
  ok(fl.pts[1].z === undefined || near(fl.pts[1].z, plane(250, 149.5), 0.2) || fl.pts[1].z === null, 'the middle vertex took the ground rule (z ' + fl.pts[1].z + ')');
  await shot('02-feature-line.png');

  // Drawing line by N/E
  await cmd('dw-line');
  await ne(60, 60, 200); await ne(60, 160, 210);
  let dw = await state((p) => p.state.features.at(-1));
  ok(dw?.shape === 'line' && near(dw.pts[0].x, 60) && near(dw.pts[1].x, 160) && near(dw.pts[1].y, 60) && near(dw.pts[0].z, 200) && near(dw.pts[1].z, 210), 'a Drawing line from two typed N/E points with elevations', dw?.pts);
  const cnt = await state((p) => p.state.features.length);
  await cmd('dw-circle'); await ne(200, 300); await ne(200, 320);
  const ci = await state((p) => p.state.features.at(-1));
  ok(ci?.shape === 'circle' && near(Math.hypot(ci.pts[0].x - ci.pts[1].x, ci.pts[0].y - ci.pts[1].y), 40), 'a Drawing circle: center and a point on it, typed (diameter 40)', ci?.pts);
  // move: base and second point typed
  await E(() => window.civilcraft.setTool('select'));
  await E((id) => window.civilcraft.select({ kind: 'feature', id }), dw.id);
  await cmd('dw-move');
  await ne(10, 10); await ne(30, 30);
  const mv = await state((p) => p.state.features.find((f) => f.shape === 'line'));
  ok(near(mv.pts[0].x, 80) && near(mv.pts[0].y, 80), 'Move: base and second point typed (+20, +20)', mv.pts);
  // undo
  await E(() => window.civilcraft.setTool('select'));
  await cmd('undo');
  const mv2 = await state((p) => p.state.features.find((f) => f.shape === 'line'));
  ok(near(mv2.pts[0].x, 60), 'one undo puts the move back');
  await cmd('undo'); 
  ok(await state((p) => p.state.features.length) === cnt, 'one undo takes the circle out');

  // save and reopen
  const text = await state((p) => JSON.stringify(p.toJSON()));
  await open(text, 'civin2.civilcraft.json');
  const re = await state((p) => p.state.features.find((f) => f.shape === 'line'));
  ok(re && near(re.pts[0].z, 200) && near(re.pts[1].z, 210), 'after Save and reopen the Drawing line keeps its elevations', re?.pts);
  const fl2 = await state((p) => p.state.features.find((f) => !f.shape));
  ok(fl2 && near(fl2.pts[0].z, 105), 'and the feature line keeps its 105');
  // old keys still work
  ok(await page.locator('[data-cmd="station-offset"]').count() >= 1, 'the Civil input button is in this interface');
  const lab = await E(() => document.querySelector('[data-cmd="station-offset"]')?.textContent?.trim() + '|' + (document.querySelector('[data-cmd="station-offset"]')?.getAttribute('aria-label') || ''));
  ok(/Civil input/.test(lab), 'its label reads Civil input: ' + lab);
  await shot('03-panel-and-plan.png');
  await ctx.close();
}
try {
  await run('classic', '');
  await run('pro', '?workspace=pro-cad1');
  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
