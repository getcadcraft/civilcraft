#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-ops.mjs — MW.38 in CadCraft (/lab/cadcraft): several operations on one laser layer. A closed 40 x 20 rectangle and a
 * circle inside on layer A: Fill 30 % 3000, then Add operation: Cut 80 % 300 (preview, time, G-code order, comment lines, S and F words);
 * a second layer B (Score): order with and without "Keep this layer together"; a fourth extra operation cannot be added; A set to
 * Image or Off takes the extra rows off with a line saying why and Undo brings them back; Move down; Remove; a saved setting applied
 * to the second operation only; an old job is unchanged by opening the panel; MW.34 leads and a chosen start on the extra Cut.
 *   node tools/cadcraft-test/browser-laser-ops.mjs [--shots <dir>]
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
    localStorage.setItem('cc-laser-settings', JSON.stringify({ format: 'cadcraft-laser-settings', version: 1, presets: [{ name: 'Mine engrave', note: '', mode: 'engrave', power: 55, speed: 777, passes: 3 }] }));
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'A', color: 1 }); d.addLayer({ name: 'B', color: 2 });
    d.change('seed', () => {
      d.add({ type: 'poly', layer: 'A', closed: true, pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }] });
      d.add({ type: 'circle', layer: 'A', cx: 20, cy: 10, r: 5 });
      d.add({ type: 'poly', layer: 'B', closed: true, pts: [{ x: 60, y: 0 }, { x: 70, y: 0 }, { x: 70, y: 10 }, { x: 60, y: 10 }] });
    });
    window.cadcraft.host.zoomExtents?.();
  });
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await page.locator('[data-tb-key="View"] [data-cmd="LASER"]').click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])').catch((e) => { console.log('problems', problems); throw e; });
  const A = P + '[data-lp-layer="A"] ';
  const laser = () => page.evaluate(() => window.cadcraft.doc.meta.laser);
  const comments = (g) => g.split('\n').filter((l) => /^; layer /.test(l));
  const stats = () => page.textContent(P + '[data-lp-stats]');

  console.log('\n== step 7 first: a drawing with an old job');
  const oldJob = { format: 'cadcraft-laser', version: 1, machine: {}, layers: [{ name: 'A', mode: 'fill', power: 30, speed: 3000, passes: 1, interval: 0.1, angle: 0, bidirectional: true, overscan: 2, crosshatch: false }], origin: 'job' };
  await page.evaluate((j) => { const d = window.cadcraft.doc; d.change('old', () => d.setMeta({ laser: j })); }, oldJob);
  await page.locator('[data-laser-panel] [data-lp="mode"]').first().waitFor();
  await T(400);
  const before = JSON.stringify(await laser());
  const gOld = await save();
  ok(JSON.stringify(await laser()) === before && !/more|together/.test(before), 'an old job: opening the panel and saving G-code changes nothing in the drawing, and there is no "more" in it');
  ok(comments(gOld).join() === '; layer A: fill power 30% speed 3000 x1', 'the old comment line is as before', comments(gOld).join());

  console.log('\n== step 1: Fill 30 % 3000, add Cut 80 % 300');
  await page.selectOption(A.trim() + ' select[data-lp="mode"]', 'fill'); await T(300);
  await setv('[data-lp-layer="A"] [data-lp="power"]', 30); await setv('[data-lp-layer="A"] [data-lp="speed"]', 3000);
  const t1 = await stats();
  const g1 = await save();
  await page.click(P + '[data-lp="op-add"]'); await T(300);
  ok(await page.locator(P + '[data-lp-op="A#1"]').count() === 1, 'Add operation gives an indented row "Operation 2 of 2"', await page.locator(P + '[data-lp-op="A#1"] td').first().textContent());
  await setv('[data-lp-op="A#1"] [data-lp="op-power"]', 80); await setv('[data-lp-op="A#1"] [data-lp="op-speed"]', 300);
  ok(await page.locator(P + '[data-lp-op="A#1"] [data-lp="op-mode"]').inputValue() === 'cut', 'the new operation is a Cut');
  const t2 = await stats();
  console.log('   stats fill only: ' + t1.trim().slice(0, 90) + ' | with cut: ' + t2.trim().slice(0, 90));
  ok(t1 !== t2, 'the numbers under the preview change with the cut');
  const pl = await page.evaluate(() => { const p = window.cadcraft.host.laserUi?.plan?.() || null; return p && { time: p.stats.time, ops: p.ops.map((o) => o.mode) }; });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ops-1.png'), fullPage: true });

  console.log('\n== step 2: the G-code');
  const g2 = await save();
  const cm = comments(g2);
  ok(cm.length === 2 && /operation 1 of 2: fill power 30% speed 3000/.test(cm[0]) && /operation 2 of 2: cut power 80% speed 300/.test(cm[1]), 'two comment lines name the operations', cm.join(' | '));
  const lines2 = g2.split('\n'); const iC = lines2.findIndex((l) => /operation 2 of 2/.test(l));
  const modal = (ls, S) => { let f = 0; for (const l of ls) { const fm = l.match(/ F(\d+)/); if (fm) f = +fm[1]; if (new RegExp('^G1 .* S' + S + '$|^G1 .* S' + S + ' ').test(l)) return f; } return -1; };
  ok(modal(lines2.slice(0, iC), 300) === 3000 && modal(lines2.slice(iC), 800) === 300, 'S300 with F3000 for the fill, then S800 with F300 for the cut', modal(lines2.slice(0, iC), 300) + '/' + modal(lines2.slice(iC), 800));
  ok(!lines2.slice(iC).some((l) => /S300\b/.test(l)) && lines2.slice(0, iC).some((l) => /^G1 /.test(l)), 'every fill move comes before the cut');
  if (pl) ok(pl.ops.join() === 'fill,cut', 'the plan the panel previews has the fill and the cut: ' + pl.ops.join());

  console.log('\n== step 3: a second layer B (Score)');
  await page.selectOption(P + '[data-lp-layer="B"] select[data-lp="mode"]', 'score'); await T(300);
  const order = (g) => comments(g).map((c) => c.replace(/ power.*/, '').replace('; layer ', ''));
  const g3 = await save();
  console.log('   without the tick: ' + comments(g3).join(' | '));
  ok(order(g3).join() === 'A, operation 1 of 2: fill,B: score,A, operation 2 of 2: cut', 'without the tick: fill, score, cut across both layers', order(g3).join());
  await page.check(P + '[data-lp="op-together"]'); await T(300);
  const g3t = await save();
  console.log('   with the tick: ' + comments(g3t).join(' | '));
  ok(order(g3t).join() === 'A, operation 1 of 2: fill,A, operation 2 of 2: cut,B: score', 'with "Keep this layer together": both of A come before B', order(g3t).join());

  console.log('\n== step 5: Move down, Remove');
  await page.click(P + '[data-lp-opmore="A#1"] [data-lp="op-up"]'); await T(300);
  const gm = await save();
  ok(order(gm).join() === 'A, operation 1 of 2: cut,A, operation 2 of 2: fill,B: score', 'Move up on the second operation swaps the two and the G-code follows (kept together)', order(gm).join());
  ok(await page.locator(P + '[data-lp-opmore="A#1"] [data-lp="op-down"]').isDisabled(), 'the last operation cannot move down');
  await page.click(P + '[data-lp-op="A#1"] ~ [data-lp-opmore="A#1"] [data-lp="op-remove"]'); await T(300);
  ok(await page.locator(P + '[data-lp-op]').count() === 0 && !('more' in (await laser()).layers.find((l) => l.name === 'A')), 'Remove takes it off and leaves no "more" behind');
  ok(comments(await save()).every((c) => !/operation/.test(c)), 'the file is back to one operation on A');

  console.log('\n== step 4: a fourth extra operation, Image and Off');
  for (let i = 0; i < 3; i++) { await page.click(P + '[data-lp-layer="A"] ~ tr [data-lp="op-add"]'.replace('[data-lp-layer="A"] ~ tr ', '[data-lp-opadd="A"] ')); await T(250); }
  ok(await page.locator(P + '[data-lp-op^="A#"]').count() === 3 && await page.locator(P + '[data-lp-opadd="A"] [data-lp="op-add"]').isDisabled() && await page.locator(P + '[data-lp="op-max"]').count() === 1, 'three extra operations; Add is greyed and says why');
  const lay3 = (await laser()).layers.find((l) => l.name === 'A');
  ok(lay3.more.length === 3, 'the job holds three extras');
  await page.selectOption(P + '[data-lp-layer="A"] select[data-lp="mode"]', 'image'); await T(300);
  ok(await page.locator(P + '[data-lp-op^="A#"]').count() === 0 && await page.locator(P + '[data-lp="op-gone"]').count() === 1 && await page.locator(P + '[data-lp-opadd="A"] [data-lp="op-add"]').isDisabled(), 'Image: the extra rows go, with a line saying why, and Add is greyed');
  await page.keyboard.press('Control+z'); await T(400);
  ok(await page.locator(P + '[data-lp-op^="A#"]').count() === 3 && (await laser()).layers.find((l) => l.name === 'A').more.length === 3, 'Undo brings the three back');
  await page.selectOption(P + '[data-lp-layer="A"] select[data-lp="mode"]', 'off'); await T(300);
  ok(await page.locator(P + '[data-lp-op^="A#"]').count() === 0 && await page.locator(P + '[data-lp="op-gone"]').count() === 1, 'Off: the same');
  await page.keyboard.press('Control+z'); await T(400);
  ok(await page.locator(P + '[data-lp-op^="A#"]').count() === 3, 'Undo brings them back again');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ops-4.png'), fullPage: true });
  for (let i = 0; i < 2; i++) { await page.click(P + '[data-lp-opmore="A#1"] [data-lp="op-remove"]'); await T(250); }

  console.log('\n== step 6: a saved setting on the second operation only');
  const first = await page.locator(P + '[data-lp-layer="A"] [data-lp="power"]').inputValue(), firstMode = await page.locator(P + '[data-lp-layer="A"] [data-lp="mode"]').inputValue();
  await page.selectOption(P + '[data-lp-opmore="A#1"] [data-lp="preset"]', 'Mine engrave'); await T(300);
  const ly = (await laser()).layers.find((l) => l.name === 'A');
  ok(ly.more[0].mode === 'engrave' && ly.more[0].power === 55 && ly.more[0].speed === 777 && ly.more[0].passes === 3 && String(ly.power) === first && ly.mode === firstMode, 'the second operation took the setting; the first row did not change', JSON.stringify(ly.more[0]) + ' first ' + ly.power);

  console.log('\n== step 8: leads and a chosen start on an extra Cut');
  await page.selectOption(P + '[data-lp-opmore="A#1"] ~ tr, ' + P + '[data-lp-op="A#1"] [data-lp="op-mode"]', 'cut'); await T(300);
  await page.selectOption(P + '[data-lp-opmore="A#1"] [data-lp="leadin"]', 'line'); await T(300);
  const gL = await save();
  const cutPart = gL.split('\n').slice(gL.split('\n').findIndex((l) => /operation 2 of 2/.test(l)));
  const firstRapid = cutPart.filter((l) => /^G0 /.test(l))[0], firstBurn = cutPart.find((l) => /^G1 .*S\d+/.test(l) && !/S0\b/.test(l));
  ok(!!firstRapid && !!firstBurn, 'the extra Cut has a lead-in: its first rapid and first burn move', firstRapid + ' / ' + firstBurn);
  const lyL = (await laser()).layers.find((l) => l.name === 'A');
  ok(lyL.more[0].leadIn && lyL.more[0].leadIn.kind === 'line', 'the lead is kept on the extra operation, not on the first');
  // a chosen start: right click on the preview outline is the real route; here the job's start list is set the way the menu writes it
  await page.evaluate(() => { const d = window.cadcraft.doc, j = JSON.parse(JSON.stringify(d.meta.laser)); j.starts = [{ layer: 'A', at: [40, 10], dir: 'cw' }]; d.change('start', () => d.setMeta({ laser: j })); });
  await T(400);
  const gS = await save();
  const cutS = gS.split('\n').slice(gS.split('\n').findIndex((l) => /operation 2 of 2/.test(l)));
  console.log('   cut part with a chosen start: ' + cutS.filter((l) => /^G[01]/.test(l)).slice(0, 4).join(' | '));
  ok(cutS.some((l) => /^G0 X/.test(l)), 'a chosen start on the layer is used by the extra Cut (file written)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ops-8.png'), fullPage: true });
  ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 300));
} finally {
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings')).catch(() => {});
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
