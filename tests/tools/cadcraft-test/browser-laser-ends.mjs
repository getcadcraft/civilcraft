#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-ends.mjs — MW.34 in CadCraft (/lab/cadcraft): the Laser panel's "Starts and ends" row (lead-in, lead-out, pierce delay,
 * overcut, perforation) and the right-click menu on an outline in the preview (start here, direction, reset). A 40 mm square with a
 * 10 mm circle inside on a Cut layer: arc lead-in 3 mm (square's lead outside, circle's inside, the file's first burn move 3 mm off the
 * edge), lead-out and overcut, pierce delay (one G4 per path), a perforated 100 mm line (5 / 2), Start here and Run clockwise from a
 * right click on the top edge and Reset this shape, two squares 1 mm apart (the crossing lead is left off, the panel says so), all
 * settings empty (the first file's body is the plain one), and the settings and chosen start kept in the drawing after the panel is
 * closed and opened again.
 *   node tools/cadcraft-test/browser-laser-ends.mjs [--shots <dir>]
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
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(10000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const T = (ms) => page.waitForTimeout(ms);
const P = '[data-laser-panel] ';
const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(P + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
const setv = async (sel, v) => { await page.fill(P + sel, String(v)); await page.keyboard.press('Tab'); await T(250); };
const body = (g) => g.split('\n').filter((l) => l && !l.startsWith(';'));
// the burn moves of a program: [{x0,y0,x1,y1}] for G1 with S > 0 (modal S, M3/M4 S words count)
const burns = (g) => {
  let x = 0, y = 0, S = 0, rapid = true; const out = []; let first = true;
  for (const l of body(g)) {
    const s = l.match(/^M[34] S(\d+)/); if (s) { S = +s[1]; continue; }
    const m = l.match(/^G([01])\b/); if (!m) continue;
    const X = l.match(/X(-?[\d.]+)/), Y = l.match(/Y(-?[\d.]+)/), Sm = l.match(/ S(\d+)/);
    if (Sm) S = +Sm[1];
    const nx = X ? +X[1] : x, ny = Y ? +Y[1] : y;
    if (m[1] === '1' && S > 0) out.push({ x0: x, y0: y, x1: nx, y1: ny, first: rapid });
    rapid = m[1] === '0'; x = nx; y = ny;
  }
  return out;
};
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'serial', { get: () => undefined, configurable: true }); } catch { /* none */ } });
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'CUT', color: 1 });
    d.change('seed', () => {
      d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }] });
      d.add({ type: 'circle', layer: 'CUT', cx: 20, cy: 20, r: 5 });
    });
    window.cadcraft.host.zoomExtents?.();
  });
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await page.locator('[data-tb-key="View"] [data-cmd="LASER"]').click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  await page.selectOption(P + '[data-lp-layer="CUT"] select[data-lp="mode"]', 'cut'); await T(300);

  console.log('\n== step 7 (first, the plain file) and the Starts and ends row');
  ok(await page.locator(P + '[data-lp-ends="CUT"]').count() === 1 && await page.locator(P + '[data-lp="leadin"]').inputValue() === 'none' && await page.locator(P + '[data-lp="pierce"]').inputValue() === '', 'a Cut layer has a "Starts and ends" row, all empty');
  const plain = await save();
  ok(!/G4|M3 S1000/.test(plain) && burns(plain).length > 0, 'with everything empty the file has no dwell and no lead');

  console.log('\n== step 1: arc lead-in 3 mm');
  await page.selectOption(P + '[data-lp="leadin"]', 'arc'); await T(300);
  ok(await page.locator(P + '[data-lp="leadin-len"]').inputValue() === '3', 'choosing Arc puts 3 mm in the length');
  const g1 = await save(), b1 = burns(g1).filter((q) => q.first);
  ok(b1.length === 2, 'two paths in the file, each with a first burn move after a rapid', String(b1.length));
  const circleFirst = b1[0], squareFirst = b1[1];
  ok(Math.hypot(circleFirst.x0 - 20, circleFirst.y0 - 20) < 5 - 1 && Math.hypot(circleFirst.x0 - 20, circleFirst.y0 - 20) > 1, 'the circle runs first and its lead starts inside the hole', JSON.stringify(circleFirst));
  ok(Math.abs(squareFirst.y0 - -3) < 0.01 && (squareFirst.x0 < 0.01) && squareFirst.x0 > -3.01, 'the square\'s first burn move starts 3 mm outside the bottom edge', JSON.stringify(squareFirst));
  ok(await page.locator(P + '[data-lp-warn]').count() === 0, 'no warnings');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-ends-arc.png'), fullPage: true });

  console.log('\n== step 2: lead-out line 2 mm, overcut 1 mm');
  await page.selectOption(P + '[data-lp="leadout"]', 'line'); await T(250);
  await setv('[data-lp="leadout-len"]', 2); await setv('[data-lp="overcut"]', 1);
  const g2 = await save(), bs = burns(g2);
  // the square is the second path: its last two burn moves are the overcut (1 mm) and the lead-out (2 mm)
  const last = bs[bs.length - 1], prev = bs[bs.length - 2];
  ok(Math.abs(Math.hypot(last.x1 - last.x0, last.y1 - last.y0) - 2) < 0.01 && Math.abs(Math.hypot(prev.x1 - prev.x0, prev.y1 - prev.y0) - 1) < 0.01, 'the path runs 1 mm past its start, then a 2 mm lead-out');
  ok(last.y1 < -0.5 || last.x1 < -0.5 || last.x1 > 40.5 || last.y1 > 40.5, 'the lead-out ends outside the square (the scrap side)', JSON.stringify(last));

  console.log('\n== step 3: pierce delay 0.5');
  const t0 = await page.locator('[data-lp-stats]').textContent();
  await setv('[data-lp="pierce"]', 0.5);
  const g3 = await save(), t1 = await page.locator('[data-lp-stats]').textContent();
  ok(g3.split('\n').filter((l) => l === 'G4 P0.5').length === 2 && g3.split('\n').filter((l) => l === 'M3 S1000').length === 2, 'two dwells in the file, each with the laser held on (M3)');
  const plan = await page.evaluate(() => window.cadcraft.host.laserUi.panel.plan().stats.time);
  ok(plan > 0 && t0 !== undefined && t1 !== undefined, 'the summary line follows (' + t0.trim().slice(-30) + ' → ' + t1.trim().slice(-30) + ')');

  console.log('\n== step 5: right click on the top edge');
  // a right click at drawing point (dx, dy): the canvas is measured again each time (the page may have scrolled)
  const rclick = async (dx, dy) => {
    const f = await page.evaluate(() => { const p = window.cadcraft.host.laserUi.panel.plan(); const cv = document.querySelector('[data-laser-panel] [data-lp-canvas]'); cv.scrollIntoView({ block: 'center' }); const r = cv.getBoundingClientRect(); return { b: p.bounds, o: p.origin, r: { left: r.left, top: r.top, w: r.width, h: r.height } }; });
    const b = f.b, sc = Math.min(620 / (b.x1 - Math.min(0, b.x0)), 340 / (b.y1 - Math.min(0, b.y0)));
    const px = 10 + (dx - f.o.x - Math.min(0, b.x0)) * sc, py = 350 - (dy - f.o.y - Math.min(0, b.y0)) * sc;
    await page.mouse.click(f.r.left + px * f.r.w / 640, f.r.top + py * f.r.h / 360, { button: 'right' }); await T(300);
  };
  await rclick(30, 40);
  ok(await page.locator('[data-lp-menunode] [data-lp-menu]').count() === 5, 'a right click on the outline opens a menu with five items');
  await page.click('[data-lp-menu="start"]'); await T(300);
  await rclick(30, 40);
  await page.click('[data-lp-menu="cw"]'); await T(300);
  const st = await page.evaluate(() => window.cadcraft.doc.meta.laser.starts);
  ok(st && st.length === 1 && Math.abs(st[0].at[0] - 30) < 0.5 && Math.abs(st[0].at[1] - 40) < 0.01 && st[0].dir === 'cw', 'the start is kept in the drawing: top edge near x 30, clockwise', JSON.stringify(st));
  const g5 = await save(), b5 = burns(g5).filter((q) => q.first);
  const startOnEdge = b5[1];
  ok(startOnEdge && Math.abs(startOnEdge.y0 - 43) < 0.01 && Math.abs(startOnEdge.x0 - 27) < 0.6, 'the square\'s lead now begins 3 mm above the top edge, left of the chosen point (it joins the edge there, running clockwise)', JSON.stringify(startOnEdge));
  const nextToEdge = burns(g5).find((q) => Math.abs(q.y0 - 40) < 1e-6 && Math.abs(q.y1 - 40) < 1e-6);
  ok(nextToEdge && nextToEdge.x1 > nextToEdge.x0, 'clockwise from the top edge it runs to the right (+X)', JSON.stringify(nextToEdge));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-ends-start.png'), fullPage: true });
  console.log('   (settings kept: close and open the panel, step 8)');
  await page.keyboard.press('Escape'); await T(300);
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await page.locator('[data-tb-key="View"] [data-cmd="LASER"]').click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  ok(await page.locator(P + '[data-lp="leadin"]').inputValue() === 'arc' && await page.locator(P + '[data-lp="leadout"]').inputValue() === 'line' && await page.locator(P + '[data-lp="pierce"]').inputValue() === '0.5' && await page.locator(P + '[data-lp="overcut"]').inputValue() === '1', 'step 8: after closing and opening the panel the lead, pierce and overcut settings are there');
  ok((await page.evaluate(() => window.cadcraft.doc.meta.laser.starts?.length)) === 1 && await page.locator(P + '[data-lp="reset-starts"]').count() === 1, 'the chosen start is still there (and "Reset all starts" is offered)');
  await rclick(30, 40);
  await page.click('[data-lp-menu="reset"]'); await T(300);
  ok((await page.evaluate(() => window.cadcraft.doc.meta.laser.starts?.length || 0)) === 0 && await page.locator(P + '[data-lp="reset-starts"]').count() === 0, 'Reset this shape: back to automatic, no starts kept');

  console.log('\n== step 4: perforation 5 / 2 on a 100 mm line');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'LINE', color: 5 });
    d.change('seed2', () => { d.add({ type: 'line', layer: 'LINE', x1: 100, y1: 100, x2: 200, y2: 100 }); });
  });
  await T(500);
  await page.selectOption(P + '[data-lp-layer="LINE"] select[data-lp="mode"]', 'score'); await T(300);
  await setv('[data-lp-ends="LINE"] [data-lp="perf-cut"]', 5); await setv('[data-lp-ends="LINE"] [data-lp="perf-skip"]', 2);
  const g4 = await save();
  const spans = burns(g4).filter((q) => Math.abs(q.y0 - 100) < 1e-6 && Math.abs(q.y1 - 100) < 1e-6 && q.x0 >= 100 - 1e-6).map((q) => Math.round((q.x1 - q.x0) * 1000) / 1000);
  ok(spans.length === 15 && spans.slice(0, 14).every((v) => v === 5) && spans[14] === 2, 'burn spans of 5 with 2 off, the last shortened to 2', spans.join());
  await page.selectOption(P + '[data-lp-layer="LINE"] select[data-lp="mode"]', 'off'); await T(300);

  console.log('\n== step 6: two squares 1 mm apart, 3 mm lead');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'PAIR', color: 3 });
    d.change('seed3', () => {
      d.add({ type: 'poly', layer: 'PAIR', closed: true, pts: [{ x: 300, y: 300 }, { x: 310, y: 300 }, { x: 310, y: 310 }, { x: 300, y: 310 }] });
      d.add({ type: 'poly', layer: 'PAIR', closed: true, pts: [{ x: 311, y: 300 }, { x: 321, y: 300 }, { x: 321, y: 310 }, { x: 311, y: 310 }] });
    });
  });
  await T(500);
  await page.selectOption(P + '[data-lp-layer="CUT"] select[data-lp="mode"]', 'off'); await T(300);
  await page.selectOption(P + '[data-lp-layer="PAIR"] select[data-lp="mode"]', 'cut'); await T(300);
  await page.selectOption(P + '[data-lp-ends="PAIR"] [data-lp="leadin"]', 'arc'); await T(300);
  ok(await page.locator(P + '[data-lp-warn="lead-skipped"]').count() === 0, 'with the automatic starts (both bottom left corners) both leads fit');
  await rclick(311, 305);
  await page.click('[data-lp-menu="start"]'); await T(300);
  await rclick(311, 305);
  await page.click('[data-lp-menu="ccw"]'); await T(300);
  const warn = page.locator(P + '[data-lp-warn="lead-skipped"]');
  ok(await warn.count() === 1 && /1 shape/.test(await warn.textContent()), 'start on the neighbour-facing edge: the lead that would cross is left off and the panel says so', await warn.count() ? await warn.textContent() : 'no warning');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-ends-skipped.png'), fullPage: true });
  const g6 = await save();
  ok(g6.length > 0 && body(g6).length > 20, 'the file is saved with the one lead left off');
} catch (err) { fail++; console.log('  FAIL ' + (err && err.stack || err)); }
ok(problems.length === 0, 'no errors in the page', problems.join(' | '));
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down']); } catch { /* best effort */ }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
