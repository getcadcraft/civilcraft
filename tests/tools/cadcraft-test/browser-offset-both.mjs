#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-offset-both.mjs — MW.31 OFFSET Both and Cap, the eight acceptance steps of docs/market-builds/MW.31.md against the lab CadCraft, headless.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-offset-both.mjs [--shots dir]
 *
 * Run as root (test admin through tools/cadcraft-test/admin.php, disabled again at the end). What is made is read back from the drawing's
 * objects; the line, arc and circle of steps 3 to 5 are put in with the document call, the rest is typed and clicked.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const a = process.argv.slice(2), SHOTS = a.includes('--shots') ? a[a.indexOf('--shots') + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'offsetboth'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const sleep = (ms) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await sleep(250); };

const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'offsetboth-' + n + '.png') }); };
const drawLine = async (a, b) => { await typeCmd('LINE'); await page.keyboard.type(a); await page.keyboard.press('Enter'); await page.keyboard.type(b); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await sleep(250); };

const hatchInside = async (x, y) => {
  await typeCmd('HATCH');
  const pt = await page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y); await sleep(300);
  await page.keyboard.press('Enter'); await sleep(400);
  await page.keyboard.press('Escape'); await sleep(200);
};
const hatches = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').length);
const clearAll = () => page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of d.all()) d.remove(e.id); }); });
const ents = (t) => page.evaluate((t) => window.cadcraft.doc.all().filter((e) => !t || e.type === t).map((e) => JSON.parse(JSON.stringify(e))), t);
const history = () => page.$eval('[data-history]', (n) => n.textContent);
const fit = async () => { await typeCmd('ZOOM'); await page.keyboard.type('E'); await page.keyboard.press('Enter'); await sleep(300); await page.evaluate(() => { const v = window.cadcraft.view; v.zoom *= 0.6; v.invalidate(true); }); await sleep(250); };
const scr = (x, y) => page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await scr(x, y); await page.mouse.move(p.x, p.y); await sleep(150); await page.mouse.click(p.x, p.y); await sleep(300); };
const area = (e) => page.evaluate(async (e) => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/geom\.js(\?|$)/.test(n)); const G = await import(u); return G.entityArea(e).area; }, e);
const bbox = (e) => { const xs = e.pts.map((p) => p.x), ys = e.pts.map((p) => p.y); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const undoCount = () => page.evaluate(() => window.cadcraft.doc.undoStack.length);

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view);
  await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));
  await page.evaluate(() => { window.cadcraft.view.grid = false; });
  const resetLine = async () => { await clearAll(); await drawLine('0,0', '100,0'); await fit(); };

  // 1. line 100 long: OFFSET 5, B, C R, pick -> one closed polyline 110 x 10, area 100*10 + pi*25; the line stays
  await resetLine();
  await typeCmd('OFFSET'); await typeCmd('5'); await typeCmd('B'); await typeCmd('C'); await typeCmd('R');
  ok(/Both sides: On, Cap: Round/.test(await history()), '1. the prompt state says Both On and Cap Round');
  const u0 = await undoCount();
  await clickAt(50, 0);
  let P = await ents('poly'), Ln = await ents('line');
  ok(P.length === 1 && P[0].closed && Ln.length === 1, '1. one closed polyline, the line is still there', JSON.stringify({ p: P.length, l: Ln.length }));
  const bb = P[0] && bbox(P[0]);
  ok(bb && near(bb.h, 10) && P[0].pts.length === 4, '1. 10 high (round ends are bulges: 4 vertices)', JSON.stringify(P[0]?.pts));
  ok(P[0] && near(await area(P[0]), 1000 + Math.PI * 25, 1e-6), '1. area 100·10 + π·5² (1078.54)', String(P[0] && await area(P[0])));
  const gm = await page.evaluate(async (e) => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/geom\.js(\?|$)/.test(n)); const G = await import(u); const b = G.entityBounds ? G.entityBounds(e) : null; return b; }, P[0]);
  if (gm) ok(near((gm.x1 ?? gm.maxX) - (gm.x0 ?? gm.minX), 110, 1e-6), '1. 110 long over all', JSON.stringify(gm));
  ok((await undoCount()) === u0 + 1, '6. one undo step for the pick');
  await shot('1-slot');

  // 8. HATCH inside the slot fills it
  await page.keyboard.press('Escape'); await sleep(100);
  await hatchInside(50, 0);
  ok(await hatches() === 1, '8. HATCH picked inside the slot fills it (it is really closed)', 'hatches ' + await hatches());
  await clearAll();

  // 2. flat -> closed rectangle area 1000; none -> two lines 10 apart
  await resetLine();
  await typeCmd('OFFSET'); await typeCmd('5');

  await typeCmd('C'); await typeCmd('F'); await clickAt(50, 0);
  P = await ents('poly');
  ok(P.length === 1 && P[0].closed && near(await area(P[0]), 1000) && P[0].pts.length === 4, '2. Cap Flat: a closed 100 × 10 rectangle, area 1000', JSON.stringify(P[0]?.pts));
  await page.keyboard.press('Escape'); await sleep(100);
  await resetLine();
  await typeCmd('OFFSET'); await typeCmd('5'); await typeCmd('C'); await typeCmd('N'); await clickAt(50, 0);
  Ln = await ents('line');
  const ys = Ln.map((l) => l.y1).sort((p, q) => p - q);
  ok(Ln.length === 3 && near(ys[2] - ys[0], 10) && (await ents('poly')).length === 0, '2. Cap None: two separate lines 10 apart (and the original)', JSON.stringify(ys));
  await page.keyboard.press('Escape'); await sleep(100);

  // 3. L-shaped open polyline, Flat, OFFSETGAPTYPE 0 then 1
  const L = { type: 'poly', closed: false, layer: '0', pts: [{ x: 0, y: 0, b: 0 }, { x: 60, y: 0, b: 0 }, { x: 60, y: 60, b: 0 }] };
  const putPoly = (e) => page.evaluate((e) => { const d = window.cadcraft.doc; d.change('add', () => d.add(e)); }, e);
  const counts = [];
  for (const g of [0, 1]) {
    await clearAll(); await putPoly(L); await fit();
    await typeCmd('OFFSETGAPTYPE'); await typeCmd(String(g));
    await typeCmd('OFFSET'); await typeCmd('5'); await typeCmd('C'); await typeCmd('F');
    await clickAt(30, 0);
    const R = (await ents('poly')).filter((e) => e.closed);
    counts.push(R.length ? R[0].pts.length : 0);
    if (g === 1) ok(R.length === 1 && R[0].pts.some((p) => Math.abs(Math.abs(p.b) - Math.tan(Math.PI / 8)) < 1e-9), '3. type 1: the outer corner is an arc', JSON.stringify(R[0]?.pts));
    await page.keyboard.press('Escape'); await sleep(100);
  }
  ok(counts[0] === 6 && counts[1] === 7, '3. one closed outline each time (6 then 7 vertices)', JSON.stringify(counts));
  await typeCmd('OFFSETGAPTYPE'); await typeCmd('0');

  // 4. arc radius 50, Round, 5: both long sides arcs of radius 45 and 55
  await clearAll();
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('add', () => d.add({ type: 'arc', layer: '0', cx: 0, cy: 0, r: 50, a0: 0, a1: Math.PI / 2 })); });
  await fit();
  await typeCmd('OFFSET'); await typeCmd('5'); await typeCmd('C'); await typeCmd('R');
  await clickAt(50 * Math.cos(Math.PI / 4), 50 * Math.sin(Math.PI / 4));
  P = await ents('poly');
  const radii = P[0] ? await page.evaluate(async (e) => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/geom\.js(\?|$)/.test(n)); const G = await import(u); return e.pts.map((p, i) => [p, e.pts[(i + 1) % e.pts.length]]).filter(([p]) => p.b).map(([p, q]) => G.bulgeArc(p, q, p.b).r); }, P[0]) : [];
  ok(P.length === 1 && P[0].closed && radii.some((r) => near(r, 45)) && radii.some((r) => near(r, 55)), '4. a closed curved slot: sides of radius 45 and 55', JSON.stringify(radii));
  await page.keyboard.press('Escape'); await sleep(100);

  // 5. circle radius 20: 15 and 25; distance 25: the sentence, nothing added
  await clearAll();
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('add', () => d.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 20 })); });
  await fit();
  await typeCmd('OFFSET'); await typeCmd('5'); await clickAt(20, 0);
  let C = (await ents('circle')).map((c) => c.r).sort((a, b) => a - b);
  ok(C.length === 3 && near(C[0], 15) && near(C[2], 25), '5. circles of 15 and 25 (and the original)', JSON.stringify(C));
  ok(/closed polyline or circle gives an inside and an outside copy/.test(await history()), '5. the no-caps sentence is said once');
  await page.keyboard.press('Escape'); await sleep(100);
  await clearAll();
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('add', () => d.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 20 })); });
  await fit();
  await typeCmd('OFFSET'); await typeCmd('25'); await clickAt(20, 0);
  ok((await ents()).length === 1 && /Cannot offset that far/.test(await history()), '5. distance 25: "Cannot offset that far", nothing added');
  await page.keyboard.press('Escape'); await sleep(100);

  // 6. preview before the click; one Undo removes exactly the result
  await resetLine();
  await typeCmd('OFFSET'); await typeCmd('5');
  const p0 = await scr(50, 0);
  await page.mouse.move(p0.x + 40, p0.y + 120); await sleep(150);
  const empty = await page.evaluate(() => (window.cadcraft.view.state.preview || []).length);
  await page.mouse.move(p0.x, p0.y); await sleep(250);
  const pv = await page.evaluate(() => (window.cadcraft.view.state.preview || []).map((e) => e.type));
  ok(empty === 0 && pv.length >= 1, '6. the outline is previewed under the pointer, nothing away from the line', JSON.stringify({ empty, pv }));
  await shot('6-preview');
  await page.mouse.click(p0.x, p0.y); await sleep(300);
  const n1 = (await ents()).length;
  await page.keyboard.press('Escape'); await sleep(100);
  await typeCmd('U'); await sleep(200);
  const after = await ents();
  ok(n1 === 2 && after.length === 1 && after[0].type === 'line', '6. one Undo removes exactly that result', JSON.stringify({ n1, after: after.length }));

  // 7. run OFFSET again: state remembered; Both off -> the side prompt is back
  await typeCmd('OFFSET'); await typeCmd('5');
  ok(/Both sides: On, Cap: Round/.test(await page.$eval('[data-prompt]', (n) => n.textContent)), '7. the second run remembers Both and the cap', await page.$eval('[data-prompt]', (n) => n.textContent));
  await typeCmd('B');
  ok(/Both sides: Off/.test(await page.$eval('[data-prompt]', (n) => n.textContent)), '7. Both turned off');
  await clickAt(50, 0);
  const sidePrompt = await page.$eval('[data-prompt]', (n) => n.textContent);
  ok(/side to offset/i.test(sidePrompt), '7. the side prompt is back', sidePrompt);
  const before = (await ents()).length;
  await clickAt(50, 30);
  const L7 = await ents('line');
  ok((await ents()).length === before + 1 && L7.some((l) => near(Math.abs(l.y1), 5) || near(l.y1, 30 - 25)), '7. one parallel copy as before', JSON.stringify(L7.map((l) => l.y1)));
  await page.keyboard.press('Escape'); await sleep(200);
  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
