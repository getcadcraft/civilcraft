#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-create-points-485.mjs — MW.485 Create points on the real page at 1280 x 800: open the panel, each way (bearing and distance, angle turned,
 * two bearings, two distances with both answers and the choice, bearing and distance, station and offset, every interval, between two points), the
 * preview before Accept, one undo step per Accept, a refused input, the panel closed. Headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag civcp485). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 200 node tools/civilcraft-test/browser-create-points-485.mjs
 * Shots in tmp/shots/mw485-create-points/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw485-create-points'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.0006) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civcp485'], { encoding: 'utf8' }) || '{}');
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, plane(x, y), 'G']); }
const MAIN = { id: 'a1', name: 'Main St', start: 1000, pis: [{ x: 0, y: 150, r: 0 }, { x: 400, y: 150, r: 0 }], pvis: [{ sta: 1000, z: 103, L: 0 }, { sta: 1400, z: 107, L: 0 }] };
const text = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civcp485', units: 'ft', points: pts, seq: 900, alignments: [MAIN], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cp485.civilcraft.json'); }, text);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => window.civilcraft.setTool('select'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  const count = () => E(() => window.civilcraft.project.points.length);
  const last = (k = 1) => E((n) => { const p = window.civilcraft.project; return p.points.slice(-n).map((q) => ({ n: q.n, x: q.x, y: q.y, z: q.z, d: q.d, src: q.blk?.src })); }, k);
  const where = () => page.locator('[data-cp-where]').textContent();
  const way = async (w) => { await page.selectOption('[data-cp-way]', w); await page.waitForTimeout(100); };
  const fill = async (k, v) => { await page.fill('[data-cp-f="' + k + '"]', v); };
  const n0 = await count();

  console.log('\nOpen');
  await E(() => window.civilcraft.command('create-points')); await page.waitForSelector('[data-cp-panel]');
  ok(await page.locator('[data-cp-way] option').count() === 8, 'the panel opens with eight ways');
  ok(await page.locator('[data-cp-accept]').isDisabled(), 'Accept is off while the boxes are empty: ' + await where());
  await shot('01-open.png');

  console.log('\nBearing and distance');
  await way('bd'); await fill('from', '1'); await fill('brg', 'N 45 E'); await fill('dist', '100');
  const w1 = await where();
  ok(/Point 64: x 70\.711, y 70\.711, elevation 102\.12/.test(w1), 'preview before accept (next number after 63, ground elevation 100 + 0.02x + 0.01y = 102.12): ' + w1);
  ok(await count() === n0, 'nothing placed before Accept');
  await page.fill('[data-cp-d]', 'BD'); await page.fill('[data-cp-z]', '2%');
  ok(/elevation 102\.00 ft/.test(await where()) || /elevation 102\.00/.test(await where()), 'a 2% slope over 100 from point 1 (100.00) reads 102.00: ' + await where());
  await shot('02-bd.png');
  await page.click('[data-cp-accept]'); await page.waitForTimeout(300);
  let p = (await last())[0];
  ok(await count() === n0 + 1 && p.src === 'design' && near(p.x, 100 * Math.SQRT1_2) && near(p.y, 100 * Math.SQRT1_2) && near(p.z, 102) && p.d === 'BD', 'Accept placed one design point at the preview', p);
  await page.fill('[data-cp-d]', ''); await page.fill('[data-cp-z]', '');

  console.log('\nAngle turned');
  await way('turn'); await fill('from', '0,0'); await fill('back', '0,-50'); await fill('angle', '90'); await page.selectOption('[data-cp-f="side"]', 'right'); await fill('dist', '30');
  ok(/x -30\.000, y 0\.000/.test(await where()), 'backsight due south, 90 right = due west: ' + await where());
  await page.selectOption('[data-cp-f="side"]', 'left');
  ok(/x 30\.000, y 0\.000/.test(await where()), '90 left = due east: ' + await where());

  console.log('\nTwo bearings');
  await way('bb'); await fill('p1', '0,0'); await fill('brg1', 'N 45 E'); await fill('p2', '100,0'); await fill('brg2', 'N 45 W');
  ok(/x 50\.000, y 50\.000/.test(await where()), 'cross at 50, 50: ' + await where());
  await fill('brg2', 'N 45 E');
  ok(/parallel/.test(await where()) && await page.locator('[data-cp-accept]').isDisabled(), 'parallel is said and Accept is off: ' + await where());

  console.log('\nTwo distances (both answers, then the choice)');
  await way('dd'); await fill('p1', '0,0'); await fill('dist1', '5'); await fill('p2', '6,0'); await fill('dist2', '5');
  ok(/Two answers/.test(await where()) && /x 3\.000, y 4\.000/.test(await where()), 'two answers, the first is (3,4): ' + await where());
  await page.selectOption('[data-cp-answer]', '1');
  ok(/x 3\.000, y -4\.000/.test(await where()), 'the second is (3,-4): ' + await where());
  await shot('03-dd.png');
  await fill('dist2', '1'); await fill('dist1', '50');
  ok(/too short|inside|far/.test(await where()) || /one circle/i.test(await where()), 'no answer is said: ' + await where());
  await fill('dist1', '5'); await fill('dist2', '5');
  const n1 = await count();
  await page.click('[data-cp-accept]'); await page.waitForTimeout(300);
  p = (await last())[0];
  ok(await count() === n1 + 1 && near(p.x, 3) && near(p.y, -4), 'Accept placed the chosen (second) answer', p);

  console.log('\nBearing and distance');
  await way('bdist'); await fill('p1', '0,0'); await fill('brg1', 'AZ 90'); await fill('p2', '6,3'); await fill('dist2', '5');
  ok(/Two answers/.test(await where()) && /x 2\.000, y 0\.000/.test(await where()), 'nearer first: x 2: ' + await where());
  await fill('dist2', '2');
  ok(/passes too far/.test(await where()), 'a miss is said: ' + await where());

  console.log('\nStation and offset, interval, between');
  await way('so'); await page.selectOption('[data-cp-f="al"]', 'a1'); await fill('sta', '12+50'); await fill('off', '20');
  ok(/x 250\.000, y 130\.000, elevation 105\.50/.test(await where()), 'Sta 12+50, 20 right: 250,130 with the profile elevation 105.50: ' + await where());
  await fill('sta', '15+00');
  ok(/beyond/.test(await where()), 'past the end is said: ' + await where());
  await way('iv'); await page.selectOption('[data-cp-f="al"]', 'a1'); await fill('sta1', '10+00'); await fill('sta2', '11+50'); await fill('step', '50'); await fill('off', '0');
  const wi = await where();
  ok((wi.match(/Point /g) || []).length === 4 && /x 0\.000, y 150\.000, elevation 103\.00/.test(wi) && /x 150\.000, y 150\.000, elevation 104\.50/.test(wi), 'four points, elevations from the profile: ' + wi.replace(/\n/g, ' | '));
  await shot('04-interval.png');
  const n2 = await count(); const steps0 = await E(() => window.civilcraft.project.undoStack.length);
  await page.click('[data-cp-accept]'); await page.waitForTimeout(300);
  ok(await count() === n2 + 4 && await E(() => window.civilcraft.project.undoStack.length) === steps0 + 1, 'four points, ONE undo step');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok(await count() === n2, 'one Undo takes all four back');
  await way('bt'); await fill('p1', '1'); await fill('p2', '9'); await fill('count', '3');
  ok((await where()).match(/Point /g).length === 3, 'between two points, 3 points: ' + (await where()).replace(/\n/g, ' | '));
  await shot('05-between.png');

  console.log('\nClose');
  await page.click('[data-cp-close]'); await page.waitForTimeout(200);
  ok(await page.locator('[data-cp-panel]').count() === 0, 'the panel is closed');
  ok(!problems.length, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
