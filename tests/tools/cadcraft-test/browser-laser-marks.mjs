#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-marks.mjs — MW.104 in /lab/cadcraft: the Laser panel's "Line up with a print". Two marks picked on the preview or
 * typed, the two places typed; the saved file is turned and moved; scale, refusals, the bed warning; the marks come back from a
 * saved DWG and the places do not.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-laser-marks.mjs [--shots <dir>]      (run as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si >= 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const T = (ms) => page.waitForTimeout(ms);
const P = '[data-laser-panel] ';
const words = async (sel) => ((await page.locator(P + sel).count()) ? (await page.locator(P + sel).first().textContent()).trim() : '');
const type = async (key, v) => { await page.fill(P + `[data-lp="${key}"]`, String(v)); await page.locator(P + `[data-lp="${key}"]`).dispatchEvent('change'); await T(220); };
const value = (key) => page.inputValue(P + `[data-lp="${key}"]`);
const gcodeNow = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(P + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
const box = (g) => {
  const pts = g.split('\n').map((l) => /^G[01] X(-?[\d.]+) Y(-?[\d.]+)/.exec(l)).filter(Boolean).map((q) => [+q[1], +q[2]]).slice(0, -1);   // the last move goes back to X0 Y0
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
};
const moves = (g) => g.replace(/^;.*$/gm, '').trim();
const places = async (a, b, c, d) => { await type('reg-b1x', a); await type('reg-b1y', b); await type('reg-b2x', c); await type('reg-b2y', d); };
// press the preview at a drawing point: 640 × 360 canvas, 10 px margin, the drawing here spans 0…100 × 0…50
const pressAt = async (x, y) => {
  const c = page.locator(P + '[data-lp-canvas]');
  const sc = Math.min(620 / 100, 340 / 50), px = 10 + x * sc, py = 350 - y * sc;
  await c.evaluate((e, f) => { const bx = e.closest('.cc-laserpanel'), r = e.getBoundingClientRect(), p = bx.getBoundingClientRect(); bx.scrollTop += r.top + f * r.height - (p.top + p.height / 2); }, py / 360);
  const b = await c.boundingBox();
  const at = [b.x + 1 + px / 640 * (b.width - 2), b.y + 1 + py / 360 * (b.height - 2)];
  await page.mouse.click(...at);
  await T(300);
};
const open = async () => { await page.evaluate(() => window.cadcraft.engine.text('LASER')); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(400); };

try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); } catch { /* none */ } });       // the first-visit tour card lies over the panel
  await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'serial', { get: () => undefined, configurable: true }); } catch { /* none */ } });
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'CUT', color: 1 });
    d.change('seed', () => {
      d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }] });
      d.add({ type: 'point', layer: 'CUT', x: 0, y: 0 }); d.add({ type: 'point', layer: 'CUT', x: 100, y: 50 });
    });
    window.cadcraft.host.zoomExtents?.();
  });
  await open();
  await page.selectOption(P + '[data-lp-layer="CUT"] select[data-lp="mode"]', 'cut'); await T(300);

  console.log('\n== step 1: nothing picked');
  const plain = await gcodeNow();
  ok(!/lined up/.test(plain) && /job lower left corner/.test(plain) && box(plain).join() === '0,0,100,50', 'the file is the usual one: corner at X0 Y0, no line about marks', box(plain).join());
  ok(await page.locator(P + '[data-lp-register]').count() === 1 && !(await page.$eval(P + '[data-lp-register]', (e) => e.open)), '"Line up with a print" is there and closed to start');

  console.log('\n== step 2: pick on the preview, type the places');
  await page.click(P + '[data-lp-register] > summary'); await T(200);
  await page.click(P + '[data-lp="reg-pick1"]'); await T(300);
  ok(/press mark 1 on the preview/.test(await words('[data-lp-regclick]')), 'Pick mark 1 asks for the press');
  await pressAt(50, 25);
  ok(/Nothing to take there/.test(await words('[data-lp-regmsg]')) && await value('reg-a1x') === '', 'a press near nothing is refused in words', await words('[data-lp-regmsg]'));
  await pressAt(0.6, 0.6);
  ok(await value('reg-a1x') === '0' && await value('reg-a1y') === '0', 'mark 1 takes the corner (0, 0)', await value('reg-a1x') + ',' + await value('reg-a1y'));
  await page.click(P + '[data-lp="reg-pick2"]'); await T(300);
  await pressAt(99.4, 49.5);
  ok(await value('reg-a2x') === '100' && await value('reg-a2y') === '50', 'mark 2 takes the corner (100, 50)');
  ok(/places on the machine are not all given/.test(await words('[data-lp-warn="register-off"]')), 'marks without places: the panel says to give them');
  ok(moves(await gcodeNow()) === moves(plain), 'and the file is still the usual one');
  ok(await page.locator(P + '[data-lp="reg-read1"]').isDisabled(), 'Read from the machine is off while nothing is connected');
  await places(20, 30, 120, 80);
  ok(/Turned 0\.00°\./.test(await words('[data-lp-regresult]')) && /111\.80 mm apart in the drawing, 111\.80 mm/.test(await words('[data-lp-regresult]')), 'the panel says 0.00° and both distances', await words('[data-lp-regresult]'));
  const g2 = await gcodeNow();
  ok(box(g2).join() === '20,30,120,80', 'the rectangle runs from X20 Y30 to X120 Y80', box(g2).join());
  ok(/; lined up with two marks: turned 0 deg, scale 1/.test(g2) && /; mark 1 at X20 Y30, mark 2 at X120 Y80/.test(g2), 'the header says the angle and the places');
  if (SHOTS) { await page.locator(P + '[data-lp-register]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'laser-marks.png') }); }

  console.log('\n== typed drawn places, nothing picked');
  await page.click(P + '[data-lp="reg-clear"]'); await T(300);
  ok(await value('reg-a1x') === '' && await value('reg-b1x') === '' && !(await page.evaluate(() => 'register' in window.cadcraft.doc.meta.laser)), 'Clear empties the fields and the job');
  await type('reg-a1x', 0); await type('reg-a1y', 0); await type('reg-a2x', 100); await type('reg-a2y', 50);
  await places(20, 30, 120, 80);
  ok(await gcodeNow() === g2, 'typing the drawn places gives the same file');

  console.log('\n== step 3: five degrees');
  await places(20, 30, 115.262, 88.525);
  ok(/Turned 5\.00°\./.test(await words('[data-lp-regresult]')), 'the panel says 5.00°', await words('[data-lp-regresult]'));
  const g3 = await gcodeNow();
  const corner = g3.split('\n').map((l) => /^G1 X(-?[\d.]+) Y(-?[\d.]+)/.exec(l)).find(Boolean);
  ok(corner && Math.abs(corner[1] - 119.62) < 0.006 && Math.abs(corner[2] - 38.72) < 0.006, 'the corner drawn at (100, 0) is written at X119.62 Y38.72', corner?.[0]);
  if (SHOTS) { await page.locator(P + '[data-lp-canvas]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'laser-marks-turned.png') }); }

  console.log('\n== step 4: one per cent further apart');
  await places(20, 30, 121, 80.5);
  ok(/1\.12 mm further apart on the sheet/.test(await words('[data-lp-warn="register-scale"]')), 'warned in words', await words('[data-lp-warn="register-scale"]'));
  const g4 = await gcodeNow();
  ok(box(g4).join() === '20,30,120,80', 'sizes unchanged with scale off', box(g4).join());
  await page.check(P + '[data-lp="reg-scale"]'); await T(300);
  const g4s = await gcodeNow();
  ok(box(g4s).join() === '20,30,121,80.5' && await page.locator(P + '[data-lp-warn="register-scale"]').count() === 0, 'scale on: the sides are 101 and 50.5', box(g4s).join());
  await page.uncheck(P + '[data-lp="reg-scale"]'); await T(300);

  console.log('\n== step 5: marks too close');
  await type('reg-a2x', 10); await type('reg-a2y', 0);
  ok(/only 10 mm apart/.test(await words('[data-lp-warn="register-close"]')) && await page.locator(P + '[data-lp-save]').isDisabled(), 'refused in words, and Save is off', await words('[data-lp-warn="register-close"]'));
  await type('reg-a2x', 100); await type('reg-a2y', 50);

  console.log('\n== step 6: the bed');
  await places(20, 30, 120, 80);
  for (const [k, v] of [['bedw', 100], ['bedh', 100]]) { await page.evaluate(() => { document.querySelector('[data-laser-panel] [data-lp-machine]').open = true; }); await type(k, v); }
  ok(/120/.test(await words('[data-lp-warn="out-of-bed"]')), 'bed 100 × 100: the out-of-bed warning names 120', await words('[data-lp-warn="out-of-bed"]'));

  console.log('\n== step 7: Add two marks');
  await page.evaluate(() => { document.querySelector('[data-laser-panel] [data-lp-register]').open = true; });
  const crosses = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'Marks').map((e) => [e.type, ...[e.x1, e.y1, e.x2, e.y2].map((v) => Math.round(v * 1000) / 1000)].join(' ')));
  const before = await page.evaluate(() => window.cadcraft.doc.count());
  await page.click(P + '[data-lp="reg-add"]'); await T(500);
  const made = await crosses();
  ok(made.length === 4 && made.includes('line -13 -10 -7 -10') && made.includes('line 107 60 113 60'), 'two crosses of 6 mm, 10 mm outside the corners of the 100 × 50 job', made.join(' | '));
  ok(await page.evaluate(() => { const l = window.cadcraft.doc.meta.laser.layers.find((q) => q.name === 'Marks'); return !!l && l.mode === 'off'; }), 'the layer is Not sent');
  ok(await value('reg-a1x') === '-10' && await value('reg-a1y') === '-10' && await value('reg-a2x') === '110' && await value('reg-a2y') === '60', 'they are mark 1 and mark 2');
  await page.evaluate(() => window.cadcraft.doc.undo()); await T(400);
  ok((await crosses()).length === 0 && await page.evaluate(() => window.cadcraft.doc.count()) === before && await page.evaluate(() => window.cadcraft.doc.meta.laser.register?.a1.join()) === '0,0', 'one Undo removes the crosses and puts the marks back');
  await page.evaluate(() => window.cadcraft.doc.redo()); await T(300);
  ok((await crosses()).length === 4, 'Redo brings them back');
  await page.evaluate(() => window.cadcraft.doc.undo()); await T(300);

  console.log('\n== step 8: saved to DWG and opened again');
  const bytes = await page.evaluate(async () => [...(await import('/assets/apps/cadcraft/dev/dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]);
  await page.evaluate(() => window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] })); await T(300);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'marks.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.cadcraft.doc.meta.laser?.register);
  await open();
  const back = await page.evaluate(() => window.cadcraft.doc.meta.laser.register);
  ok(JSON.stringify(back) === JSON.stringify({ a1: [0, 0], a2: [100, 50], scale: false }), 'the marks are back from the file', JSON.stringify(back));
  ok(await value('reg-a2x') === '100' && await value('reg-b1x') === '' && await value('reg-b2y') === '', 'the places are empty');
  ok(/Give both places/.test(await words('[data-lp-warn="register-off"]')), 'and the panel says to give them');

  console.log('\n== with a rotary attachment');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('rot', () => d.setMeta({ laser: { ...d.meta.laser, machine: { rotary: { kind: 'chuck', objectDia: 80 } } } })); }); await T(400);
  ok(await page.locator(P + '[data-lp-regrotary]').count() === 1 && await page.locator(P + '[data-lp="reg-pick1"]').count() === 0 && await page.locator(P + '[data-lp-warn="register-rotary"]').count() === 1, 'not offered, and said in words');
  ok(!problems.length, 'no errors in the page', problems.join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
