#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-geomclean.mjs — MW.25 CLEANUP, the nine acceptance steps of docs/market-builds/MW.25.md against the lab CadCraft, headless.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-geomclean.mjs [--shots dir]
 *
 * Run as root (test admin through tools/cadcraft-test/admin.php, disabled again at the end). What is drawn is read from the
 * screen's pixels (an object's place on the canvas), not from the program's own state.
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
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'geomclean'], { encoding: 'utf8' }));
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

/** Count pixels near drawing point (x, y) (a 31 px square of the screen) that are close to colour rgb. */
async function colorNear(x, y, rgb, tol = 60) {
  const p = await page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const buf = await page.screenshot({ clip: { x: Math.max(0, p.x - 15), y: Math.max(0, p.y - 15), width: 31, height: 31 } });
  return page.evaluate(async ([a, rgb, tol]) => {
    const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + a)).blob()); const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d'); g.drawImage(bm, 0, 0);
    const d = g.getImageData(0, 0, bm.width, bm.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) + Math.abs(d[i + 1] - rgb[1]) + Math.abs(d[i + 2] - rgb[2]) < tol) n++;
    return n;
  }, [buf.toString('base64'), rgb, tol]);
}
const ORANGE = [0xf0, 0x8c, 0x00], PINK = [0xd6, 0x33, 0x6c], GREEN = [0x2f, 0x9e, 0x44];
const state = () => page.evaluate(() => { const d = window.cadcraft.doc; return { undo: d.undoStack.length, dirty: d.dirty, n: d.model.size }; });
const lines = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2, e.layer]));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'geomclean-' + n + '.png') }); };
const rows = () => page.$$eval('[data-gc-item]', (n) => n.map((e) => [e.dataset.gcKind, e.dataset.gcLocked, e.textContent.trim()]));
const leftOf = async (shift = 420) => { await typeCmd('ZOOM'); await page.keyboard.type('E'); await page.keyboard.press('Enter'); await sleep(300); await page.evaluate((sh) => { const v = window.cadcraft.view; v.zoom *= 0.5; v.cx += sh / v.zoom; v.invalidate(true); }, shift); await sleep(250); };
const drawLine = async (a, b) => { await typeCmd('LINE'); await page.keyboard.type(a); await page.keyboard.press('Enter'); await page.keyboard.type(b); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await sleep(250); };
const hatches = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').length);
const hatchInside = async (x, y) => {
  await typeCmd('HATCH');
  const pt = await page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y); await sleep(300);
  await page.keyboard.press('Enter'); await sleep(400);
  await page.keyboard.press('Escape'); await sleep(200);
};

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view);
  await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));
  await page.evaluate(() => { window.cadcraft.view.grid = false; });
  // 1. the rectangle from four LINE commands: bottom-right corner open by 0.05, the top 0.2° off level
  const dy = (10.05 * Math.tan(0.2 * Math.PI / 180)).toFixed(4);
  // the command line reads the second point relative to the first: typed as offsets
  await drawLine('0,0', '10,0'); await drawLine('10.05,0', '0,6'); await drawLine('10.05,6', '-10.05,' + dy); await drawLine('0,' + (6 + Number(dy)), '0,-' + (6 + Number(dy)));
  await page.evaluate(() => window.cadcraft.doc.markSaved());
  await leftOf(0);
  const L0 = await lines();
  ok(L0.length === 4, 'four lines drawn with LINE', JSON.stringify(L0));
  await hatchInside(5, 3);
  ok(await hatches() === 0, '8a. HATCH picked inside the open rectangle fills nothing (before the repair)');
  await page.evaluate(() => window.cadcraft.doc.markSaved());
  const s0 = await state();
  await typeCmd('CLEANUP');
  await page.waitForSelector('[data-geom-clean]');
  await page.click('[data-gc-scan]'); await sleep(500);
  let r = await rows();
  const kindsNow = r.map((x) => x[0]).sort().join();
  ok(kindsNow === 'gap,level', '1. Scan lists one gap and one almost-level line', JSON.stringify(r));
  const g1 = await colorNear(10.025, 0, ORANGE), g2 = await colorNear(5.025, 6.0175, ORANGE);
  ok(g1 > 5 && g2 > 5, '1. two markers in the drawing (orange rings at the gap and the top line)', JSON.stringify({ g1, g2 }));
  let s = await state();
  ok(s.undo === s0.undo && s.dirty === false, '1. Scan: no new undo step, drawing not marked changed', JSON.stringify({ s0, s }));
  await shot('1-scan');

  // 5. gap tolerance below 0.05: the gap is not listed
  await page.fill('[data-gc-gap]', '0.04'); await page.click('[data-gc-scan]'); await sleep(400);
  r = await rows();
  ok(r.map((x) => x[0]).join() === 'level', '5. gap tolerance 0.04: the 0.05 gap is not listed', JSON.stringify(r));
  await page.fill('[data-gc-gap]', ''); await page.click('[data-gc-scan]'); await sleep(400);

  // 2. click the gap: zoom, preview; Fix: the ends meet, one undo step
  const z0 = await page.evaluate(() => window.cadcraft.view.zoom);
  await page.click('[data-gc-item][data-gc-kind="gap"] .cc-gc-text'); await sleep(500);
  const z1 = await page.evaluate(() => window.cadcraft.view.zoom);
  const pv = await colorNear(10.05, 0, GREEN, 90);
  const mk = await colorNear(10.025, 0, PINK, 90);
  ok(z1 > z0 * 2, '2. clicking the gap zooms to it', JSON.stringify({ z0, z1 }));
  ok(pv > 3 && mk > 3, '2. the repair is shown (green preview, selected marker)', JSON.stringify({ pv, mk }));
  s = await state(); ok(s.undo === s0.undo && s.dirty === false, '2. showing the preview is no edit');
  await shot('2-preview');
  await page.click('[data-gc-item][data-gc-kind="gap"] [data-gc-tick]'); await sleep(100);
  await page.click('[data-gc-fix-ticked]'); await sleep(500);
  const L1 = await lines(); s = await state();
  ok(L1[0][2] === L1[1][0] && L1[0][3] === L1[1][1], '2. Fix: the ends meet (read back)', JSON.stringify(L1.slice(0, 2)));
  ok(s.undo === s0.undo + 1, '2. one undo step', JSON.stringify(s));
  r = await rows(); ok(r.map((x) => x[0]).join() === 'level', '2. the list is scanned again: the gap is gone', JSON.stringify(r));

  // 3. click the level finding, Fix: exactly level, still meets neighbours
  await page.click('[data-gc-item][data-gc-kind="level"] .cc-gc-text'); await sleep(400);
  await page.click('[data-gc-item][data-gc-kind="level"] [data-gc-tick]'); await page.click('[data-gc-fix-ticked]'); await sleep(500);
  const L2 = await lines();
  const [b, rt, tp, lf] = L2;
  ok(tp[1] === tp[3], '3. the line is exactly level', JSON.stringify(tp));
  ok(tp[0] === rt[2] && tp[1] === rt[3] && tp[2] === lf[0] && tp[3] === lf[1] && rt[0] === rt[2] && lf[0] === lf[2], '3. it still meets its neighbours, which stay plumb', JSON.stringify(L2));
  s = await state(); ok(s.undo === s0.undo + 2, '3. one more undo step');
  await shot('3-level');

  // 8. HATCH picked inside the rectangle now fills it
  await page.keyboard.press('Escape'); await sleep(100);
  await leftOf(0);
  await hatchInside(5, 3);
  await shot('8-hatch');
  ok(await hatches() === 1, '8. HATCH picked inside the rectangle fills it now', 'hatches ' + await hatches());
  await page.evaluate(() => { const d = window.cadcraft.doc; for (const e of d.all()) if (e.type === 'hatch') d.change('rm', () => d.remove(e.id)); });

  // 4. a line stops 0.03 short of another line's middle
  await drawLine('20,0', '10,0'); await drawLine('25,0.03', '0,4.97'); await sleep(200);
  await page.click('[data-gc-scan]'); await sleep(400);
  r = await rows();
  ok(r.length === 1 && r[0][0] === 'short' && /short/i.test(r[0][2]), '4. listed as "stops short"', JSON.stringify(r));
  await page.click('[data-gc-item][data-gc-kind="short"] [data-gc-tick]'); await page.click('[data-gc-fix-ticked]'); await sleep(500);
  const L3 = (await lines()).find((l) => l[0] === 25 && l[2] === 25);
  ok(L3 && L3[1] === 0, '4. Fix extends it onto the line (y1 = 0)', JSON.stringify(L3));

  // 6. a line on a locked layer: its finding says locked and Fix all leaves it
  await page.evaluate(() => { const d = window.cadcraft.doc; d.setLayer('LK', { color: 3 }); d.change('lk', () => d.add({ type: 'line', layer: 'LK', x1: 40, y1: 0, x2: 50, y2: 0.02 })); d.setLayer('LK', { locked: true }); });
  await page.click('[data-gc-scan]'); await sleep(400);
  r = await rows();
  ok(r.length === 1 && r[0][1] === '1' && /locked/i.test(r[0][2]), '6. the finding on the locked layer says locked', JSON.stringify(r));
  ok(await page.$eval('[data-gc-fix-all]', (b) => b.disabled), '6. Fix all is off when only a locked finding is left');
  // 7. five findings, Fix all is one undo step, one Undo brings all five back
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('five', () => { for (let i = 0; i < 5; i++) d.add({ type: 'line', layer: '0', x1: 60, y1: i * 8, x2: 70, y2: i * 8 + 0.02 }); }); });
  await page.click('[data-gc-scan]'); await sleep(400);
  r = await rows(); const live = r.filter((x) => x[1] === '0');
  ok(live.length === 5, '7. five findings (the locked one apart)', JSON.stringify(r));
  const u7 = (await state()).undo;
  await page.click('[data-gc-fix-all]'); await sleep(500);
  const lk = (await lines()).find((l) => l[4] === 'LK');
  ok(lk[3] === 0.02, '6. Fix all leaves the locked line', JSON.stringify(lk));
  const after = (await lines()).filter((l) => l[0] === 60);
  ok((await state()).undo === u7 + 1 && after.every((l) => l[1] === l[3]), '7. Fix all: all five level, ONE undo step', JSON.stringify({ u7, now: (await state()).undo, after }));
  await page.evaluate(() => window.cadcraft.doc.undo()); await sleep(300);
  const back = (await lines()).filter((l) => l[0] === 60);
  ok(back.length === 5 && back.every((l, i) => l[3] === l[1] + 0.02 || Math.abs(l[3] - l[1] - 0.02) < 1e-9), '7. one Undo brings all five back', JSON.stringify(back));
  await shot('7-five');

  // close: the markers go
  await page.click('[data-gc-scan]'); await sleep(400);
  await leftOf();
  const mk1 = await colorNear(65, 0.01, ORANGE);
  ok(mk1 > 5, 'markers show while the window is open', String(mk1));
  await page.click('[data-gc-close]'); await sleep(400);
  ok(!await page.isVisible('[data-geom-clean]'), 'Close closes the window');
  const mk2 = await colorNear(65, 0.01, ORANGE);
  ok(mk2 === 0, 'the markers go when the window closes', String(mk2));

  // 9. Modify menu entry opens the same window
  const entry = await page.evaluate(() => { const b = document.querySelector('[data-tb-key="Modify"] [data-cmd="CLEANUP"]') || document.querySelector('[data-cmd="CLEANUP"]'); if (!b) return null; return { text: (b.getAttribute('title') || b.textContent || '').trim(), visible: !!(b.offsetWidth || b.offsetHeight) }; });
  ok(!!entry, '9. the Modify menu has a CLEANUP entry', JSON.stringify(entry));
  await page.evaluate(() => { const b = document.querySelector('[data-tb-key="Modify"] [data-cmd="CLEANUP"]') || document.querySelector('[data-cmd="CLEANUP"]'); b.click(); });
  await sleep(500);
  ok(await page.isVisible('[data-geom-clean]'), '9. the entry opens the same window');
  await shot('9-menu');
  await page.keyboard.press('Escape'); await sleep(200);
  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
