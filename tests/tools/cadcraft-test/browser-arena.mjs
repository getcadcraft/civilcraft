#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-arena.mjs: the Blueprint Arena add-on in the real page (/lab/cadcraft).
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
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-arena') || {}).state !== undefined);
  await T(800);
  await page.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/Don't ask again|No, not now/.test(b.textContent) && b.offsetParent) { b.click(); break; } });
  const hist = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
  const G = (fn) => page.evaluate(fn);
  const st = (f) => page.evaluate((src) => { const s = window.ccArena && window.ccArena.state; return s ? new Function('s', 'g', 'return ' + src)(s, s.game) : null; }, f);
  const dialogOpen = () => page.evaluate(() => !!document.querySelector('dialog.arena-dlg[open]'));
  const colorsOf = (sel) => page.evaluate((q) => { const cv = document.querySelector(q), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4) + ',' + (d[i + 3] >> 6)); return seen.size; }, sel);

  console.log('\n== 1. listed, off, switched on');
  const row = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'game-arena'));
  ok(row && row.name === 'Blueprint Arena', 'Blueprint Arena is in the add-on list', JSON.stringify(row));
  ok(row.state === 'off', 'it starts off', row.state);
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('game-arena', true); });
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'game-arena') || {}).state === 'active', null, { timeout: 8000 }).catch(() => {});
  ok((await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'game-arena').state)) === 'active', 'switched on (active)');
  ok(await page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].some((b) => /Arena/.test(b.textContent + b.title + b.ariaLabel))), 'the toolbar has the Arena button');

  console.log('\n== 2. the commands');
  ok((await ents()) === 0, 'the drawing is empty');
  await run('ARENATRAIL');
  ok((await ents()) === 0 && /nothing to draw/.test(await hist()), 'ARENATRAIL before any match says there is nothing to draw');
  await run('ARENASHEET');
  ok((await page.evaluate(() => window.cadcraft.doc.layouts.length)) === 0, 'ARENASHEET before any match adds no sheet');
  await run('ARENAMAP'); await run('W');
  const mapped = await ents();
  ok(mapped >= 40 && (await ents('ARENA-BOT')) === 12 && (await ents('ARENA-GLASS')) >= 2 && (await ents('ARENA-LOW')) >= 6, 'ARENAMAP asks which level and draws the warehouse (walls, glass, low cover, spawn points)', String(mapped));
  await page.evaluate(() => window.cadcraft.doc.undo());
  ok((await ents()) === 0, 'one Undo takes the level out again');

  console.log('\n== 3. ARENA: the settings window, then the game on a canvas over the drawing');
  await run('ARENA');
  await page.waitForSelector('dialog.arena-dlg[open]');
  ok(await page.evaluate(() => !!document.querySelector('.arena-dlg .dlg-head-cc') && !!document.querySelector('.arena-dlg .dlg-foot-cc') && !!document.querySelector('.arena-dlg .field-cc')), 'the settings use the shared dialog head, buttons row and fields');
  const lay = await page.evaluate(() => { const d = document.querySelector('.arena-dlg').getBoundingClientRect(), f = document.querySelector('.arena-dlg .dlg-foot-cc button').getBoundingClientRect(); return { fits: d.bottom <= innerHeight + 0.5 && d.top >= -0.5 && f.bottom <= innerHeight + 0.5, w: d.width, display: document.querySelector('.arena-dlg').dataset.display }; });
  ok(lay.fits && lay.display === 'canvas', 'the settings window fits the screen and is the compact one for "on the drawing"', JSON.stringify(lay));
  await shot('01-settings');
  await page.click('.arena-card .btn-plot');
  await T(900);
  const over = await page.evaluate(() => { const o = document.querySelector('canvas.arena-over'), b = document.querySelector('[data-base]'); if (!o || !b) return null; const r = o.getBoundingClientRect(), q = b.getBoundingClientRect(); return { dx: Math.abs(r.left - q.left), dy: Math.abs(r.top - q.top), dw: Math.abs(r.width - q.width), dh: Math.abs(r.height - q.height), w: o.width, h: o.height, open: !!document.querySelector('dialog.arena-dlg[open]') }; });
  ok(over && over.dx < 1.5 && over.dy < 1.5 && over.dw < 1.5 && over.dh < 1.5, 'the game canvas lies exactly over the drawing canvas', JSON.stringify(over));
  ok(over && !over.open, 'and the settings window has stepped aside');
  const demo = await ents();
  ok(demo >= 40 && (await ents('ARENA-WALLS')) >= 15, 'Play in an empty drawing drew the demo level into it', String(demo));
  ok(/demo level was drawn/.test(await hist()), 'and the command history says so');
  ok(await st("g.bots.length === 5 && g.mode === 'dm'"), 'a free-for-all with five bots is running');
  await T(500);
  ok((await colorsOf('canvas.arena-over')) > 30, 'the picture is drawn (many colors, not flat)');
  await shot('02-view');
  const sizes = await page.evaluate(() => ({ cw: document.querySelector('canvas.arena-over').width, ch: document.querySelector('canvas.arena-over').height }));
  ok(sizes.cw > 700 && sizes.ch > 300, 'at a real size', JSON.stringify(sizes));

  console.log('\n== 4. keys, mouse, weapons, grenades, plan');
  const p0 = await st('({ x: g.player.x, y: g.player.y, a: g.player.a })');
  await page.keyboard.down('KeyW'); await T(600); await page.keyboard.up('KeyW');
  const p1 = await st('({ x: g.player.x, y: g.player.y, a: g.player.a })');
  ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) > 1.5, 'W moves you forward', JSON.stringify([p0, p1]));
  await page.keyboard.down('ArrowLeft'); await T(400); await page.keyboard.up('ArrowLeft');
  ok(Math.abs((await st('g.player.a')) - p1.a) > 0.5, 'the arrow keys turn you');
  const shots0 = await st('g.shots');
  await page.keyboard.press('Space'); await T(150);
  ok((await st('g.shots')) > shots0, 'Space shoots');
  await page.keyboard.press('Digit4'); await T(150);
  ok((await st('g.player.weapon')) === 'rifle', '4 takes the rifle');
  await page.keyboard.press('Digit1'); await T(150);
  ok((await st('g.player.weapon')) === 'knife', '1 takes the knife');
  await page.keyboard.press('Digit2'); await T(150);
  const nades = await st('g.player.grenades');
  await page.keyboard.press('KeyG'); await T(250);
  ok((await st('g.player.grenades')) === nades - 1 && (await st('g.projectiles.length')) >= 1, 'G throws a grenade');
  await page.mouse.wheel(0, 100); await T(200);
  ok((await st('g.player.weapon')) !== 'pistol', 'the mouse wheel changes weapon');
  await page.keyboard.press('KeyM'); await T(100);
  ok((await st('s.minimap')) === false, 'M hides the plan in the corner'); await page.keyboard.press('KeyM');
  await page.keyboard.down('KeyB'); await T(250); ok(await st('s.board'), 'holding B shows the scoreboard'); await shot('03-scoreboard'); await page.keyboard.up('KeyB'); await T(150); ok(!(await st('s.board')), '…and letting go hides it');
  await page.keyboard.press('Digit6'); await page.keyboard.down('KeyZ'); await T(300);
  ok(await st('g.player.zoomed'), 'Z holds the sniper scope'); await shot('04-scope'); await page.keyboard.up('KeyZ');
  await page.keyboard.press('Digit4');
  await page.keyboard.press('Tab'); await T(400);
  ok((await st("s.view")) === 'plan', 'Tab switches to the plan view');
  const alphaCorner = await page.evaluate(() => { const cv = document.querySelector('canvas.arena-over'), d = cv.getContext('2d').getImageData(2, 2, 1, 1).data; return d[3]; });
  ok(alphaCorner < 255, 'in the plan view the canvas is not opaque: your real drawing shows through', String(alphaCorner));
  const px = await page.evaluate(() => { const g = window.ccArena.game(), v = window.cadcraft.view, d = g.world.toDrawing(g.player.x, g.player.y), q = v.toScreen(d.x, d.y), r = document.querySelector('[data-base]').getBoundingClientRect(); return { x: r.left + q.x + 160, y: r.top + q.y - 40 }; });
  await page.mouse.move(px.x, px.y); await T(300);
  const aimOk = await page.evaluate((m) => { const g = window.ccArena.game(), v = window.cadcraft.view, r = document.querySelector('[data-base]').getBoundingClientRect(), w = v.toWorld(m.x - r.left, m.y - r.top), q = g.world.fromDrawing(w.x, w.y); return Math.abs(Math.atan2(q.y - g.player.y, q.x - g.player.x) - g.player.a) < 0.05; }, px);
  ok(aimOk, 'in the plan view you face where the mouse points');
  const q0 = await st('({ x: g.player.x, y: g.player.y })');
  await page.keyboard.down('KeyD'); await T(500); await page.keyboard.up('KeyD');
  const q1 = await st('({ x: g.player.x, y: g.player.y })');
  ok(q1.x - q0.x > 1.2 && Math.abs(q1.y - q0.y) < 0.8, 'D moves you to the right on the screen (along the drawing\'s +x), whichever way you face', JSON.stringify([q0, q1]));
  await shot('05-plan');
  await page.keyboard.press('Tab'); await T(300);
  ok((await st('s.view')) === 'fp', 'Tab again is first person');

  console.log('\n== 5. pause and resume');
  await page.keyboard.press('Escape'); await T(400);
  ok((await dialogOpen()) && (await st('s.paused')), 'Esc pauses and the window comes back');
  ok(/Resume/.test(await page.evaluate(() => document.querySelector('.arena-card .btn-plot').textContent)), 'its main button says Resume');
  await shot('06-paused');
  const tPause = await st('g.t'); await T(400);
  ok(Math.abs((await st('g.t')) - tPause) < 1e-6, 'the match stands still while paused');
  await page.click('.arena-card .btn-plot'); await T(600);
  ok(!(await dialogOpen()) && !(await st('s.paused')) && (await st('g.t')) > tPause, 'Resume plays on from where it stopped');

  console.log('\n== 6. a whole match, the results, the sheet');
  await page.evaluate(() => {
    const c = window.ccArena, g = c.game(), p = g.player;
    for (let n = 0; n < 60000 && !g.over; n++) {
      const t = g.actors.filter((a) => a.alive && a.team !== p.team).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (t) p.a = Math.atan2(t.y - p.y, t.x - p.x);
      p.hp = 100; p.weapon = 'rifle';
      c.step(0.05, { fire: n % 2 === 0, weapon: 'rifle' });
    }
  });
  await T(600);
  ok((await dialogOpen()) && (await st('g.over')), 'when the match ends the window comes back with the results');
  const infoTxt = await page.evaluate(() => document.querySelector('.arena-stats').textContent);
  ok(/You win|The bots win/.test(infoTxt) && /Shots/.test(infoTxt), 'it says who won, with shots, hits and time', infoTxt);
  await shot('07-results');
  const lay0 = await page.evaluate(() => window.cadcraft.doc.layouts.length), modelBefore = await ents();
  await page.click('.arena-actions button:has-text("Map my match on a sheet")');
  await T(900);
  const sh = await page.evaluate(() => { const d = window.cadcraft.doc; return { n: d.layouts.length, name: d.layout && d.layout.name, size: d.layout ? d.layout.entities.size : 0, paper: d.layout && d.layout.paper, overlay: !!document.querySelector('canvas.arena-over'), dialog: !!document.querySelector('dialog.arena-dlg') }; });
  ok(sh.n === lay0 + 1 && /^Arena match/.test(sh.name || '') && sh.size > 100 && sh.paper.w === 420 && sh.paper.h === 297, 'Map my match on a sheet adds an A3 sheet and opens it', JSON.stringify(sh));
  ok(!sh.overlay && !sh.dialog, 'and the game steps out of the way');
  ok((await ents()) === modelBefore, 'the model space is untouched');
  ok(/Mapped your match on a new sheet/.test(await hist()), 'the command history says so');
  await page.evaluate(() => window.cadcraft.view.fit && window.cadcraft.view.fit());
  await T(700); await shot('08-sheet');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.setSpace(null); d.undo(); });
  ok((await page.evaluate(() => window.cadcraft.doc.layouts.length)) === lay0, 'one Undo takes the sheet away again');

  console.log('\n== 7. in a window, team deathmatch, survival');
  await run('ARENA'); await page.waitForSelector('dialog.arena-dlg[open]');
  await page.selectOption('#arena-display', 'window');
  ok((await page.evaluate(() => document.querySelector('.arena-dlg').dataset.display)) === 'window', 'choosing "In a window" switches the layout live');
  await page.selectOption('#arena-mode', 'tdm');
  ok(await page.evaluate(() => !document.querySelector('[data-for="arena-allies"]').hidden), 'team deathmatch shows "Bots on your side"');
  await page.selectOption('#arena-level', 'courtyard');
  await page.click('.arena-card .btn-plot'); await T(900);
  ok(await st("g.mode === 'tdm' && s.surface.kind === 'window' && g.bots.some((b) => b.team === 'blue')"), 'a team match is running in the window with allies');
  ok((await ents()) > 0 && !(await page.evaluate(() => !!document.querySelector('canvas.arena-over'))), 'there is no overlay, and the demo level you chose was played without being drawn into your drawing (it has walls already)');
  ok(await page.evaluate(() => window.ccArena.state.virtual === true), 'the level is the courtyard, played from memory');
  await T(300); ok((await colorsOf('.arena-dlg canvas')) > 30, 'the window\'s picture is drawn');
  await shot('09-window');
  await page.keyboard.press('Tab'); await T(400); await shot('10-window-plan'); await page.keyboard.press('Tab');
  await page.keyboard.press('Escape'); await T(300);
  ok(await st('s.paused'), 'Esc pauses in the window too');
  await page.click('.arena-card .btn-plot'); await T(300);
  await page.keyboard.press('Escape'); await T(300);
  await page.click('.arena-actions button:has-text("New match")'); await T(400);
  await page.keyboard.press('Escape'); await T(300);
  await page.selectOption('#arena-mode', 'survival'); await page.selectOption('#arena-display', 'canvas');
  await page.click('.arena-actions button:has-text("New match")'); await T(2600);
  ok(await st("g.mode === 'survival' && g.wave >= 1 && g.bots.filter((b) => b.team === 'red').length >= 3"), 'survival: wave 1 has come');
  await shot('11-survival');

  console.log('\n== 8. Close, switch off');
  await page.keyboard.press('Escape'); await T(300);
  await page.click('.arena-dlg .dlg-foot-cc button'); await T(300);
  ok(!(await dialogOpen()) && !(await page.evaluate(() => !!document.querySelector('canvas.arena-over'))) && !(await page.evaluate(() => !!window.ccArena)), 'Close removes the window and the overlay');
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('game-arena', false); });
  await T(500);
  ok((await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'game-arena').state)) === 'off', 'switched off');
  await run('ARENA');
  ok(!(await dialogOpen()), 'ARENA does nothing now');
  ok(!(await page.evaluate(() => !!document.querySelector('style[data-arena-style]'))), 'its style sheet is gone');
} catch (e) {
  fail++; console.log('  FAIL the run stopped: ' + (e && e.stack || e));
}
// the site's own hardware report (/api/v1/hardware) is cut off when the test closes the page: not this add-on's
const real = problems.filter((p) => !/favicon|ERR_ABORTED|\/api\/v1\/hardware/.test(p));
ok(real.length === 0, 'nothing failed in the console or the network', real.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - T0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
