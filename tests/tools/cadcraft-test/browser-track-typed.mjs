#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-track-typed.mjs — CadCraft's object snap tracking in the lab (0.12, suggestion #1976), headless: the status bar's
 * OTRACK toggle (F11), a corner acquired by resting on it, a distance typed while the pointer is on its tracking line runs along
 * that line from the corner, in LINE, CIRCLE and WALL; a click where two tracking lines cross.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/cadcraft-test/browser-track-typed.mjs [--shots <dir>]   (root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cadtrack'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const all = () => page.evaluate(() => window.cadcraft.doc.all().map((e) => ({ ...e })));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
// typed with the pointer left where it is (clicking the command line would move it): the command line keeps the keyboard
const keys = async (s) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80); };
const move = async (x, y, rest = 80) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 4 }); await page.waitForTimeout(rest); };
const pressed = (k) => page.getAttribute(`[data-toggle="${k}"]`, 'aria-pressed');
const label = () => page.evaluate(() => window.cadcraft.view.state.track?.label || '');
const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await typeCmd('REC'); await typeCmd('0,0'); await typeCmd('100,60'); await typeCmd('L'); await typeCmd('130,10'); await typeCmd('#140,10'); await typeCmd(''); await typeCmd('ZOOM'); await typeCmd('E');
  if ((await pressed('osnap')) !== 'true') await page.click('[data-toggle="osnap"]');
  if ((await pressed('polar')) === 'true') await page.click('[data-toggle="polar"]');
  if ((await pressed('ortho')) === 'true') await page.click('[data-toggle="ortho"]');
  ok(await pressed('otrack') === 'false', 'OTRACK is off in the status bar to begin with');
  await page.click('[data-over]', { position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.keyboard.press('F11');
  ok(await pressed('otrack') === 'true', 'F11 turns object snap tracking on (the status bar\'s OTRACK button shows it)');

  console.log('== LINE: start 25 above the corner, along its tracking line');
  await typeCmd('L');
  await move(100, 60, 600);
  ok(await page.evaluate(() => window.cadcraft.view.state.track?.acquired?.length || 0) === 1, 'resting on the corner (100, 60) acquires it');
  await move(100.4, 80);
  ok(/^Track: /.test(await label()), 'on the vertical through it the label reads "Track: …"', await label());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cad-1-track-line.png') });
  await keys('25');
  let fp = await page.evaluate(() => window.cadcraft.engine.lastPoint);
  ok(fp && near(fp.x, 100, 1e-9) && near(fp.y, 85, 1e-9), 'typing 25 puts the first point at (100, 85): 25 up the line from the corner', fp);
  console.log('== LINE: the next point where two tracking lines cross');
  await move(140, 10, 600);
  const acq2 = await page.evaluate(() => (window.cadcraft.view.state.track?.acquired || []).map((p) => [p.x, p.y]));
  ok(acq2.length === 2 && acq2.some((p) => near(p[0], 140) && near(p[1], 10)), 'the line\'s end (140, 10) acquired as well', acq2);
  await move(140.4, 60.3);
  const two = await label();
  const p2 = await screen(140.4, 60.3); await page.mouse.click(p2.x, p2.y); await page.waitForTimeout(80);
  await page.keyboard.press('Escape');
  const ln = (await all()).filter((e) => e.type === 'line').pop();
  ok(ln && near(ln.x1, 100, 1e-9) && near(ln.y1, 85, 1e-9) && near(ln.x2, 140, 1e-9) && near(ln.y2, 60, 1e-9), 'a click near where the vertical from (140, 10) meets the horizontal from (100, 60) lands on (140, 60) exactly', { ln, two });

  console.log('== CIRCLE: centre 10 left of the corner (0, 60) along its tracking line');
  await typeCmd('C');
  await move(0, 60, 600);
  await move(-15, 60.4);
  await keys('10'); await keys('5');
  const c = (await all()).filter((e) => e.type === 'circle').pop();
  ok(c && near(c.cx, -10, 1e-9) && near(c.cy, 60, 1e-9) && near(c.r, 5, 1e-9), 'the circle\'s centre is (-10, 60), radius 5', c);

  console.log('== WALL: start 20 right of the corner (100, 0) along its tracking line');
  await typeCmd('WALL');
  await move(100, 0, 600);
  await move(115, -0.4);
  await keys('20');
  fp = await page.evaluate(() => window.cadcraft.engine.lastPoint);
  ok(fp && near(fp.x, 120, 1e-9) && near(fp.y, 0, 1e-9), 'the wall starts at (120, 0)', fp);
  await keys('@0,30'); await keys('');
  const types = [...new Set((await all()).map((e) => e.type))];
  ok((await all()).some((e) => e.type === 'insert' && near(e.x, 120, 1e-6) && near(e.y, 0, 1e-6)), 'and the wall is drawn from there (a wall is an insert with wall data)', types);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cad-2-after.png') });

  console.log('== without a tracking line, direct distance is as before');
  await typeCmd('L'); await typeCmd('20,20');
  await move(50, 20.2);
  const lb = await label();
  await keys('10'); await keys('');
  const l3 = (await all()).filter((e) => e.type === 'line').pop();
  ok(l3 && near(l3.x2, 30, 0.1) && near(l3.y2, 20, 0.1), 'LINE 20,20 then 10 toward the pointer: (30, 20)', { l3, lb });
  await page.keyboard.press('F11');
  ok(await pressed('otrack') === 'false', 'F11 turns it off again');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
const real = problems.filter((p) => !/favicon|ERR_|net::/.test(p));
ok(!real.length, 'no page errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
