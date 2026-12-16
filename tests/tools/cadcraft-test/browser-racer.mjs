#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-racer.mjs: the Blueprint Racer add-on in the real page (/lab/cadcraft).
 *   1. listed (off), switched on; the toolbar has its button
 *   2. RACEPATH / RACESHEET before a race say so; RACEMAP draws a circuit and one Undo takes it out
 *   3. RACE opens the settings window; Race puts the game on a canvas laid exactly over the drawing area; an empty drawing gets a demo circuit
 *   4. the lights count down, the keys drive the car, the camera and the top-down view switch with C and Tab
 *   5. Esc pauses, Resume plays on
 *   6. a whole race to its end; the results show; the line and the sheet are drawn and one Undo takes each away
 *   7. a drawing's own circuit is read (a closed polyline with heights), a gamepad stand-in drives only when switched on
 *   8. Close, switch off: window, overlay and commands gone, nothing in the console fails
 *   node tools/cadcraft-test/browser-racer.mjs [--shots <dir>]
 */
/**
 * browser-racer.mjs: the Blueprint Racer add-on in the real page (/lab/cadcraft).
 *   1. the add-on is listed (off), switch it on; the toolbar has its button
 *   2. the commands: ARENATRAIL / ARENASHEET before a match say so, ARENAMAP draws a level and one Undo takes it out
 *   3. ARENA opens the settings window in the shared dialog look; Play puts the game on a canvas laid exactly over the drawing area, and draws
 *      the demo level into an empty drawing
 *   4. keys, the mouse, weapons, grenades, the plan, the scoreboard; Tab puts the match on top of the REAL drawing (top-down) and back
 *   5. Esc pauses (the window comes back), Resume plays on
 *   6. a whole match to its end; the results show; "Map my match on a sheet" adds a new A3 sheet, opens it, and one Undo takes it away
 *   7. "In a window" display, team deathmatch and survival
 *   8. Close, switch the add-on off: window, overlay and commands gone, nothing in the console fails
 *   node tools/cadcraft-test/browser-arena.mjs [--shots <dir>]
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php). Cached Playwright Chromium. Folded panels off (cc-autofocus).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const T0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()));
page.on('response', (r) => { if (r.status() >= 400 && /\/assets\/apps\/cadcraft\//.test(r.url())) problems.push(r.status() + ' ' + r.url()); });
const T = (ms) => page.waitForTimeout(ms);
const run = async (line) => { await page.evaluate((x) => { window.cadcraft.engine.text(x); }, line); await T(250); };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const ents = (layer) => page.evaluate((l) => [...window.cadcraft.doc.model.values()].filter((e) => !l || e.layer === l).length, layer || null);   // the MODEL (doc.all() is whichever space is open)
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons);
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state !== undefined);
  await T(800);
  await page.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/Don't ask again|No, not now/.test(b.textContent) && b.offsetParent) { b.click(); break; } });
  const hist = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
  const R = (f) => page.evaluate((src) => { const s = window.ccRacer && window.ccRacer.state; return s ? new Function('s', 'r', 'return ' + src)(s, s.race) : null; }, f);
  const dialogOpen = () => page.evaluate(() => !!document.querySelector('dialog.race-dlg[open]'));
  const litPixels = (sel) => page.evaluate((q) => { const cv = document.querySelector(q), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 5) + ',' + (d[i + 1] >> 5) + ',' + (d[i + 2] >> 5)); return seen.size; }, sel);

  console.log('\n== 1. listed, off, switched on');
  const row = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'game-racer'));
  ok(row && row.name === 'Blueprint Racer', 'Blueprint Racer is in the add-on list', JSON.stringify(row));
  ok(row.state === 'off', 'it starts off', row.state);
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('game-racer', true); });
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state === 'active', null, { timeout: 8000 }).catch(() => {});
  ok((await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'game-racer').state)) === 'active', 'switched on (active)');
  ok(await page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].some((b) => /Racer/.test(b.textContent + b.title + b.ariaLabel))), 'the toolbar has the Racer button');

  console.log('\n== 2. the commands');
  ok((await ents()) === 0, 'the drawing is empty');
  await run('RACEPATH');
  ok((await ents()) === 0 && /nothing to draw/.test(await hist()), 'RACEPATH before any race says there is nothing to draw');
  await run('RACESHEET');
  ok((await page.evaluate(() => window.cadcraft.doc.layouts.length)) === 0, 'RACESHEET before any race adds no sheet');
  await run('RACEMAP'); await run('L');
  ok((await ents('RACE-LINE')) === 1 && (await ents('RACE-EDGE')) === 4, 'RACEMAP asks which circuit and draws Hills (a centerline, two edges, a start line and a label)');
  const hasZ = await page.evaluate(() => [...window.cadcraft.doc.model.values()].find((e) => e.layer === 'RACE-LINE').pts.every((p) => Number.isFinite(p.z)));
  ok(hasZ, 'the Hills circuit keeps its heights in the drawing');
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(250);
  ok((await ents()) === 0, 'one Undo takes the circuit out');

  console.log('\n== 3. RACE opens the window; Race plays on the drawing');
  await run('RACE'); await T(300);
  ok(await dialogOpen(), 'RACE opens the settings window');
  ok(await page.evaluate(() => !!document.querySelector('.race-dlg .dlg-head-cc') && !!document.querySelector('.race-dlg select.field-cc')), 'in the shared dialog look');
  await shot('01-settings');
  ok(await page.evaluate(() => document.querySelector('[data-for="race-steeraxis"]').hidden), 'the wheel axes stay hidden until a controller is switched on');
  await page.evaluate(() => { const c = document.getElementById('race-pad'); c.checked = true; c.dispatchEvent(new Event('change')); const m = document.getElementById('race-padmode'); m.value = 'wheel'; m.dispatchEvent(new Event('change')); });
  ok(await page.evaluate(() => !document.querySelector('[data-for="race-steeraxis"]').hidden && /No controller|Controller/.test(document.querySelector('.race-card').textContent)), 'ticking the box shows the wheel axes and a live read-out');
  await shot('02-wheel-settings');
  await page.evaluate(() => { const c = document.getElementById('race-pad'); c.checked = false; c.dispatchEvent(new Event('change')); document.getElementById('race-look').value = 'neon'; document.getElementById('race-laps').value = '1'; document.getElementById('race-rivals').value = '3'; });
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Race') { b.click(); break; } });
  await T(900);
  ok(!(await dialogOpen()), 'Race closes the window and the game starts');
  ok((await ents('RACE-LINE')) === 1, 'an empty drawing got a demo circuit drawn into it');
  const over = await page.evaluate(() => { const cv = document.querySelector('canvas.race-over'), b = document.querySelector('[data-base]').getBoundingClientRect(), r = cv && cv.getBoundingClientRect(); return cv ? { dl: Math.abs(r.left - b.left), dt: Math.abs(r.top - b.top), dw: Math.abs(r.width - b.width), dh: Math.abs(r.height - b.height) } : null; });
  ok(over && over.dl < 1 && over.dt < 1 && over.dw < 1 && over.dh < 1, 'the game canvas lies exactly over the drawing area', JSON.stringify(over));
  ok((await R('r.cars.length')) === 4, 'you and three rivals');
  await T(600); await shot('03-lights');
  ok((await R('r.t')) < 0, 'the lights are counting down');
  ok((await litPixels('canvas.race-over')) > 12, 'the picture has many colors in it (it is drawn)');

  console.log('\n== 4. the keys drive');
  await page.keyboard.down('KeyW'); await T(3500);
  ok((await R('r.t')) > 0, 'after the lights it is racing');
  const v1 = await R('Math.abs(r.player.speed)');
  ok(v1 > 8, 'holding W gets the car moving', v1);
  await page.keyboard.down('KeyA'); await T(700); const steered = await R('r.player.steer'); await page.keyboard.up('KeyA');
  ok(steered > 0.05, 'A turns the wheel to the left', steered);
  await page.keyboard.up('KeyW'); const sp0 = await R('r.player.speed'); await page.keyboard.down('KeyS'); await T(1200); const sp1 = await R('r.player.speed'); await page.keyboard.up('KeyS');
  ok(sp1 < sp0 - 3, 'S brakes', [sp0, sp1]);
  await page.keyboard.press('KeyC'); await T(250); ok((await R('s.camera')) === 'chase', 'C changes to the camera behind the car'); await shot('04-chase');
  await page.keyboard.press('KeyC'); await T(250); ok((await R('s.camera')) === 'cockpit', '…and back to the driver\'s seat');
  await page.keyboard.down('KeyW'); await T(1500); await shot('05-cockpit'); await page.keyboard.up('KeyW');
  await page.keyboard.press('Tab'); await T(400); ok((await R('s.camera')) === 'plan', 'Tab shows the plan laid over the real drawing'); await shot('06-plan');
  ok((await litPixels('canvas.race-over')) > 4, 'the plan draws');
  await page.keyboard.press('Tab'); await T(250); ok((await R('s.camera')) === 'cockpit', 'Tab again returns');
  await page.keyboard.press('KeyM'); ok((await R('s.minimap')) === false, 'M hides the minimap'); await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyR'); await T(300); ok((await R('Math.abs(r.player.lat)')) < 1, 'R puts the car back on the road');

  console.log('\n== 5. Esc pauses');
  await page.keyboard.press('Escape'); await T(400);
  ok(await dialogOpen(), 'Esc pauses and the window comes back');
  const tp = await R('r.t'); await T(600); ok(Math.abs((await R('r.t')) - tp) < 0.05, 'the race stands still while paused');
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Resume') { b.click(); break; } });
  await T(500); ok(!(await dialogOpen()), 'Resume closes the window'); await T(500); ok((await R('r.t')) > tp, '…and the race goes on');

  console.log('\n== 6. a whole race, then the line and the sheet');
  await page.evaluate(() => { const g = window.ccRacer; g.race().player.auto = true; });
  await page.evaluate(() => window.ccRacer.step(200, {}));
  await T(800);
  ok(await dialogOpen(), 'the results window opens when the race is over');
  const results = await page.evaluate(() => document.querySelector('.race-stats').textContent);
  ok(/1\./.test(results) && /\d:\d\d\.\d\d\d/.test(results), 'it lists places and times', results.slice(0, 120)); await shot('07-results');
  const before = await ents();
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Draw my line here') { b.click(); break; } }); await T(300);
  ok((await ents('RACE-PATH')) > 5 && /Drew your driving line/.test(await hist()), 'Draw my line here puts polylines on RACE-PATH', await ents('RACE-PATH'));
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(250);
  ok((await ents()) === before, 'one Undo takes the line out');
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Put my race on a sheet') { b.click(); break; } }); await T(800);
  const lay = await page.evaluate(() => window.cadcraft.doc.layouts.map((l) => ({ name: l.name, n: l.entities.size })));
  ok(lay.length === 1 && lay[0].name === 'Race 1' && lay[0].n > 60, 'a new sheet "Race 1" was added', JSON.stringify(lay)); await shot('08-sheet');
  ok(!(await page.evaluate(() => !!document.querySelector('canvas.race-over'))), 'the game canvas is gone after the sheet');
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(300);
  ok((await page.evaluate(() => window.cadcraft.doc.layouts.length)) === 0, 'one Undo takes the sheet away');

  console.log('\n== 7. a drawing of your own, and a controller');
  for (let i = 0; i < 8 && (await ents()) > 0; i++) { await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(200); }
  ok((await ents()) === 0, 'the drawing is empty again');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('test', () => { d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0, z: 0 }, { x: 300, y: 0, z: 0 }, { x: 300, y: 200, z: 25 }, { x: 150, y: 260, z: 25 }, { x: 0, y: 200, z: 0 }] }); }); });
  await run('RACE'); await T(300);
  await page.evaluate(() => { document.getElementById('race-track').value = 'drawing'; document.getElementById('race-mode').value = 'time'; const m = document.getElementById('race-mode'); m.dispatchEvent(new Event('change')); });
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Race') { b.click(); break; } }); await T(900);
  ok((await R('r.cars.length')) === 1 && (await R('r.track.hasZ')) === true, 'a time trial on the drawing\'s own outline, with its heights');
  ok((await ents('RACE-LINE')) === 0, 'a drawing with an outline is not drawn into');
  await T(3800); await shot('09-own-circuit');
  // a pad: not read while switched off
  await page.evaluate(() => { const pad = { id: 'Test Wheel (stand-in)', connected: true, axes: [0, 0, -1, -1, 0, 0], buttons: Array.from({ length: 8 }, () => ({ value: 0, pressed: false })) }; pad.axes[2] = 1; navigator.getGamepads = () => [pad]; });
  await T(600); const idle = await R('r.player.speed');
  ok(Math.abs(idle) < 1, 'a stand-in wheel with the pedal floored does nothing while controllers are switched off', idle);
  await page.keyboard.press('Escape'); await T(300);
  await page.evaluate(() => { const c = document.getElementById('race-pad'); c.checked = true; c.dispatchEvent(new Event('change')); const m = document.getElementById('race-padmode'); m.value = 'wheel'; m.dispatchEvent(new Event('change')); document.getElementById('race-throttleaxis').value = '2'; document.getElementById('race-brakeaxis').value = '3'; });
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'New race') { b.click(); break; } }); await T(4500);
  ok((await R('Math.abs(r.player.speed)')) > 6, 'switched on, the same wheel (pedal floored) drives the car', await R('r.player.speed'));
  ok((await page.evaluate(() => window.ccRacer.state.cfg.pad)) === true, 'the choice is kept in the settings');

  console.log('\n== 8. close, switch off');
  await page.keyboard.press('Escape'); await T(300);
  await page.evaluate(() => { for (const b of document.querySelectorAll('.race-dlg button')) if (b.textContent === 'Close') { b.click(); break; } }); await T(400);
  ok(!(await dialogOpen()) && !(await page.evaluate(() => !!document.querySelector('canvas.race-over'))), 'Close removes the window and the overlay');
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('game-racer', false); }); await T(500);
  ok(!(await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /Racer/.test(b.textContent + b.title)))), 'switched off, the toolbar button is gone');
  const bad = problems.filter((p) => !/api\/v1\/hardware/.test(p));
  ok(bad.length === 0, 'nothing in the console failed', bad.slice(0, 4).join(' | '));
} catch (e) { fail++; console.log('  FAIL (threw) ' + (e && e.stack || e)); await shot('zz-error').catch(() => {}); }
console.log(`\n${pass} passed, ${fail} failed in ${((Date.now() - T0) / 1000).toFixed(0)} s`);
await browser.close();
process.exit(fail ? 1 : 0);
