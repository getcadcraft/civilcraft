#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser.mjs — CadCraft's Laser panel (0.7 SU.772, session laser-cad) in the real page (/lab/cadcraft): View › More › Laser…
 * and LASER open the panel over the drawing; the drawing's layers are its rows; a mode change is kept in the drawing (one undo
 * step); the preview and its numbers follow an edit; Save G-code downloads GRBL laser-mode G-code; without Web Serial the panel
 * offers saving only; Esc closes it. (The panel's own controls and the serial sender against a fake GRBL: tools/laser/browser.mjs.)
 *
 *   node tools/cadcraft-test/browser-laser.mjs [--shots <dir>] [--bed]      --bed: only the bed photo steps (MW.125)
 *
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php). Cached Playwright Chromium.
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
const BED_ONLY = args.includes('--bed');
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
page.setDefaultTimeout(10000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const T = (ms) => page.waitForTimeout(ms);
const say = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  // Chromium has Web Serial: hide it, as Firefox, Safari and the system web views without it do
  await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'serial', { get: () => undefined, configurable: true }); } catch { /* no serial already */ } });
  if (!BED_ONLY) {
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'CUT', color: 1 }); d.addLayer({ name: 'SCORE', color: 5 });
    d.change('seed', () => {
      d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }] });
      d.add({ type: 'circle', layer: 'CUT', cx: 30, cy: 30, r: 8 });
      d.add({ type: 'line', layer: 'SCORE', x1: 10, y1: 50, x2: 90, y2: 50 });
      d.add({ type: 'text', layer: 'SCORE', x: 0, y: -10, h: 2.5, s: 'Plate A' });
    });
    window.cadcraft.host.zoomExtents?.();
  });

  console.log('\n== opening it');
  const item = page.locator('[data-tb-key="View"] [data-cmd="LASER"]');
  ok(await item.count() === 1, 'View › More has Laser…');
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await item.click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  ok(await page.locator('[data-laser-panel] [data-lp-layer]').count() === 2, 'the panel lists the two layers with something on them');
  ok(await page.locator('[data-laser-panel] [data-laser-skipped="text"]').count() === 1, 'it says the text is not sent');
  ok(await page.locator('[data-laser-panel] [data-lp-noserial]').count() === 1 && await page.locator('[data-laser-panel] [data-lp-connect]').count() === 0, 'without Web Serial: saving only, no Connect button');
  ok(await page.locator('[data-laser-panel] [data-lp-nothing]').count() === 1, 'every layer starts as Not sent: nothing to send yet');

  console.log('\n== choosing what each layer does');
  await page.selectOption('[data-lp-layer="CUT"] select[data-lp="mode"]', 'cut');
  await T(250);
  await page.selectOption('[data-lp-layer="SCORE"] select[data-lp="mode"]', 'score');
  await T(250);
  const meta = await page.evaluate(() => window.cadcraft.doc.meta.laser?.layers?.map((l) => l.name + ':' + l.mode).join());
  ok(/CUT:cut/.test(meta || '') && /SCORE:score/.test(meta || ''), 'the modes are kept in the drawing (doc.meta.laser)', meta);
  ok(await page.locator('[data-laser-panel] [data-lp-canvas]').count() === 1, 'the preview draws');
  const stats1 = await page.locator('[data-lp-stats]').textContent();
  ok(/100 × 60 mm/.test(stats1), 'its size is the plate, 100 × 60 mm', stats1);
  await page.evaluate(() => window.cadcraft.engine.text('UNDO'));
  await T(300);
  const after = await page.evaluate(() => window.cadcraft.doc.meta.laser?.layers?.find((l) => l.name === 'SCORE')?.mode || 'off');
  ok(after === 'off', 'UNDO takes the last mode change back', after);
  await page.evaluate(() => window.cadcraft.engine.text('REDO'));
  await T(300);

  console.log('\n== the preview follows the drawing');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('more', () => d.add({ type: 'line', layer: 'SCORE', x1: 0, y1: 0, x2: 150, y2: 0 })); });
  await T(400);
  const stats2 = await page.locator('[data-lp-stats]').textContent();
  ok(/150 × 60 mm/.test(stats2), 'a new line widens the job to 150 mm', stats2);

  console.log('\n== saving the G-code');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]);
  const file = await dl.path();
  const g = file ? fs.readFileSync(file, 'utf8') : '';
  ok(/\.gcode$/.test(dl.suggestedFilename()), 'a .gcode file named after the drawing', dl.suggestedFilename());
  ok(/\$32=1/.test(g) && /\bM4\b/.test(g) && /\bM5\b/.test(g) && /\bG1\b/.test(g), 'GRBL laser mode G-code');
  ok(/G-code saved/.test(await say()), 'the history says it was saved');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-panel.png') });

  console.log('\n== my settings (MW.28)');
  const P = '[data-laser-panel] ';
  const setNum = async (layer, k, v) => { await page.fill(`${P}[data-lp-layer="${layer}"] [data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(300); };
  const gcodeNow = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  const keepList = (txt) => txt.replace(/^; .*$/gm, '');
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.evaluate(() => window.cadcraft.engine.text('LASER')); await T(300);
  await T(400);
  const nsel = await page.locator(`${P}[data-lp="preset"]`).count();
  ok(nsel === 2, 'each layer row has a My settings list', (await page.evaluate(() => [...document.querySelectorAll('[data-laser-panel] [data-lp="preset"]')].map((e) => e.closest('tr')?.dataset.lpPresetrow + '/' + e.tagName).join())) + ' rows ' + await page.locator(`${P}[data-lp-layer]`).count());
  ok(await page.locator(`${P}[data-lp="preset"]`).first().isDisabled() && /Nothing here yet/.test(await page.locator(`${P}[data-lp-pempty]`).textContent().catch(() => '') || ''), 'the empty list says it fills with what the person saves (details opened below)');
  await page.selectOption(`${P}[data-lp-layer="SCORE"] select[data-lp="mode"]`, 'off'); await T(300);
  await setNum('CUT', 'power', 80); await setNum('CUT', 'speed', 300); await setNum('CUT', 'passes', 2);
  await page.click(`${P}[data-lp-presetrow="CUT"] [data-lp="save-as"]`); await T(200);
  await page.fill(`${P}[data-lp="pname"]`, 'Birch 3 mm cut'); await page.fill(`${P}[data-lp="pnote"]`, 'found on scrap');
  await page.click(`${P}[data-lp="save-it"]`); await T(400);
  const stored = await page.evaluate(() => localStorage.getItem('cc-laser-settings') || '');
  ok(/Birch 3 mm cut/.test(stored) && /found on scrap/.test(stored), 'Save as… keeps the entry (this browser, cc-laser-settings)');
  ok((await page.locator(`${P}[data-lp="preset"]`).first().locator('option').allTextContents()).some((x) => /Birch 3 mm cut/.test(x)) && (await page.locator(`${P}[data-lp="preset"]`).nth(1).locator('option').allTextContents()).some((x) => /Birch 3 mm cut/.test(x)), 'the list on both rows offers it');
  // step 2/7: apply to SCORE (off now): same numbers; one undo puts it back; same G-code as typed by hand
  await page.selectOption(`${P}[data-lp-layer="SCORE"] select[data-lp="mode"]`, 'cut'); await T(300);
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(300);   // SCORE back to off
  await page.selectOption(`${P}[data-lp-presetrow="SCORE"] [data-lp="preset"]`, 'Birch 3 mm cut'); await T(400);
  const lay = () => page.evaluate(() => window.cadcraft.doc.meta.laser.layers.find((l) => l.name === 'SCORE'));
  const b1 = await lay();
  ok(b1.mode === 'cut' && b1.power === 80 && b1.speed === 300 && b1.passes === 2, 'choosing it on layer B gives mode, power, speed, passes of layer A', JSON.stringify(b1));
  const gPreset = keepList(await gcodeNow());
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(300);
  ok((await lay()).mode === 'off', 'one Undo puts B back');
  await page.selectOption(`${P}[data-lp-layer="SCORE"] select[data-lp="mode"]`, 'cut'); await T(300);
  await setNum('SCORE', 'power', 80); await setNum('SCORE', 'speed', 300); await setNum('SCORE', 'passes', 2);
  const gTyped = keepList(await gcodeNow());
  ok(gPreset === gTyped && gPreset.length > 200, 'G-code after choosing it equals G-code for the numbers typed by hand', gPreset.length + ' vs ' + gTyped.length);
  // step 3: the drawing file holds the layer numbers, not the list; a reload still offers it
  const metaTxt = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser));
  ok(!/Birch/.test(metaTxt) && /"power":80/.test(metaTxt), 'the drawing’s laser data has the layer numbers and not the list');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => { const d = window.cadcraft.doc; d.addLayer({ name: 'NEW', color: 3 }); d.change('seed', () => d.add({ type: 'line', layer: 'NEW', x1: 0, y1: 0, x2: 50, y2: 0 })); });
  await page.evaluate(() => window.cadcraft.engine.text('LASER')); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(400);
  ok((await page.locator(`${P}[data-lp="preset"]`).first().locator('option').allTextContents()).some((x) => /Birch 3 mm cut/.test(x)), 'after a reload the entry is still offered');
  // step 4: a fill entry
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('lay', () => d.setMeta({ laser: { layers: [{ name: 'CUT', mode: 'fill', power: 25, speed: 4000, passes: 1, interval: 0.2, angle: 45, overscan: 3 }, { name: 'SCORE', mode: 'cut', power: 50, speed: 600, passes: 1 }] } })); }); await T(500);
  await page.click(`${P}[data-lp-presetrow="CUT"] [data-lp="save-as"]`); await T(200);
  await page.fill(`${P}[data-lp="pname"]`, 'Fill test'); await page.click(`${P}[data-lp="save-it"]`); await T(400);
  await page.selectOption(`${P}[data-lp-presetrow="SCORE"] [data-lp="preset"]`, 'Fill test'); await T(400);
  ok(await page.locator(`${P}[data-lp-layer="SCORE"] select[data-lp="mode"]`).inputValue() === 'fill' && await page.locator(`${P}[data-lp-layer="SCORE"] ~ tr.lp-more [data-lp="interval"]`).first().inputValue() === '0.2', 'a fill entry applied to a cut layer switches the mode and shows the fill fields with interval 0.2');
  // step 5: rename, delete, export, import, same names again
  await page.locator(`${P}[data-lp-presets] summary`).click(); await T(200);
  await page.fill(`${P}[data-lp-preset="Fill test"] [data-lp="p-name"]`, 'Fill 0.2'); await page.keyboard.press('Tab'); await T(400);
  ok((await page.locator(`${P}[data-lp="preset"]`).first().locator('option').allTextContents()).some((x) => /Fill 0\.2/.test(x)), 'rename: the rows follow');
  const [exp] = await Promise.all([page.waitForEvent('download'), page.click(`${P}[data-lp="p-export"]`)]);
  const expText = fs.readFileSync(await exp.path(), 'utf8');
  ok(/cadcraft-laser-settings/.test(expText) && /Birch 3 mm cut/.test(expText) && /Fill 0\.2/.test(expText), 'Export gives a file with both entries');
  await page.click(`${P}[data-lp-preset="Fill 0.2"] [data-lp="p-delete"]`); await T(300);
  await page.click(`${P}[data-lp-preset="Birch 3 mm cut"] [data-lp="p-delete"]`); await T(300);
  ok(await page.locator(`${P}[data-lp-preset]`).count() === 0 && await page.locator(`${P}[data-lp="preset"]`).first().isDisabled(), 'delete: the list is empty and the rows follow');
  const tmp = '/tmp/mw28-settings.json'; fs.writeFileSync(tmp, expText);
  await page.setInputFiles(`${P}[data-lp="p-file"]`, tmp); await T(500);
  ok(await page.locator(`${P}[data-lp-preset]`).count() === 2, 'Import brings the entries back');
  await page.setInputFiles(`${P}[data-lp="p-file"]`, tmp); await T(500);
  ok(await page.locator(`${P}[data-lp-pconflict]`).count() === 1, 'importing the same file again asks what to do with the same names');
  await page.click(`${P}[data-lp="p-both"]`); await T(400);
  ok(await page.locator(`${P}[data-lp-preset="Birch 3 mm cut (2)"]`).count() === 1 && await page.locator(`${P}[data-lp-preset]`).count() === 4, 'keep both adds " (2)" copies');
  // step 6: hand-edited file
  const hand = JSON.parse(expText); hand.presets = [{ name: 'H'.repeat(300), mode: 'cut', power: 900, speed: 300, passes: 1 }];
  fs.writeFileSync(tmp, JSON.stringify(hand));
  await page.setInputFiles(`${P}[data-lp="p-file"]`, tmp); await T(500);
  const clean = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-laser-settings')).presets.find((p) => p.name.startsWith('HHH')));
  ok(clean && clean.name.length === 80 && clean.power <= 100, 'a power-900, 300-character-name file imports as power ≤ 100 and an 80-character name', JSON.stringify(clean && { n: clean.name.length, p: clean.power }));
  fs.writeFileSync(tmp, 'not a settings file'); await page.setInputFiles(`${P}[data-lp="p-file"]`, tmp); await T(400);
  ok(/not readable|not a laser settings/.test(await page.locator(`${P}[data-lp-pmsg]`).textContent()), 'a broken file is refused with a sentence');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-mysettings.png') });
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));

  console.log('\n== test grids (MW.29)');
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.evaluate(() => window.cadcraft.engine.text('LASER')); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(300);
  const rowsBefore = await page.locator(`${P}[data-lp-layer]`).count();
  const metaBefore = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser));
  const histBefore = await page.evaluate(() => window.cadcraft.doc.entities?.length ?? window.cadcraft.doc.all?.().length ?? 0);
  await page.click(`${P}[data-lp-testgrid-open]`); await T(300);
  ok(await page.locator(`${P}[data-lp-testgrid]`).count() === 1 && await page.locator(`${P}[data-lp-layer]`).count() === 0, 'Test grid… opens its own block in place of the layer rows');
  const tgSet = async (k, v) => { await page.fill(`${P}[data-lp-tg="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(250); };
  const pick = async (k, v) => { await page.selectOption(`${P}[data-lp-tg="${k}"]`, v); await T(250); };
  const grid = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  // read G-code: burning segments with their S, F
  const parse = (txt) => {
    let x = 0, y = 0, S = 0, F = 0, mode = false; const segs = []; let m0 = 0;
    for (const raw of txt.split('\n')) {
      const l = raw.replace(/;.*$/, '').trim(); if (!l) continue;
      if (l === 'M0') m0++;
      if (/^M[34]\b/.test(l)) mode = true; if (l === 'M5') mode = false;
      const g = l.match(/^G([01])\b/); if (!g) { const sm = l.match(/^M[34] S(\d+)/); if (sm) S = +sm[1]; continue; }
      const X = l.match(/X(-?[\d.]+)/), Y = l.match(/Y(-?[\d.]+)/), Sm = l.match(/S(\d+)/), Fm = l.match(/F([\d.]+)/);
      if (Sm) S = +Sm[1]; if (Fm) F = +Fm[1];
      const nx = X ? +X[1] : x, ny = Y ? +Y[1] : y;
      if (g[1] === '1' && S > 0 && mode) segs.push({ x0: x, y0: y, x1: nx, y1: ny, S, F });
      x = nx; y = ny;
    }
    return { segs, m0 };
  };
  await tgSet('rows', 5); await tgSet('cols', 5); await tgSet('powerMin', 20); await tgSet('powerMax', 100); await tgSet('speedMin', 500); await tgSet('speedMax', 2500); await tgSet('size', 10);
  ok(await page.locator(`${P}[data-lp-canvas]`).count() === 1, 'step 1: the preview draws the grid');
  const sizeNote = await page.locator(`${P}[data-lp-tg-size]`).textContent();
  ok(/mm on the bed/.test(sizeNote) && /\(25 in all\)/.test(sizeNote), 'the block says the size on the bed and 25 squares', sizeNote);
  ok(/mm/.test(await page.locator('[data-lp-stats]').textContent()), 'the preview stats are those of the grid');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laser-testgrid.png') });
  let g1 = parse(await grid());
  const pairs = new Set(g1.segs.map((q) => q.S + '/' + q.F));
  ok(pairs.size === 25, 'step 2: 25 distinct power and feed pairs in the file', String(pairs.size));
  ok(Math.min(...g1.segs.map((q) => q.S)) === 200 && Math.max(...g1.segs.map((q) => q.S)) === 1000 && Math.min(...g1.segs.map((q) => q.F)) === 500 && Math.max(...g1.segs.map((q) => q.F)) === 2500, 'the lowest and highest are the typed ones (S 200 … 1000, F 500 … 2500)');
  const labelSeg = g1.segs.filter((q) => q.x0 < -1 || q.y0 > 63);
  ok(labelSeg.length > 20 && labelSeg.every((q) => q.S === 200 && q.F === 500), 'labels (beside the rows and above the columns) burn at the label setting');
  // step 6 first (before the kinds): clamps
  await tgSet('powerMax', 900); await tgSet('rows', 50);
  ok(/Limited/.test(await page.locator(`${P}[data-lp-tg-clamped]`).textContent()), 'step 6: power 900 and 50 rows are limited, with a sentence');
  await tgSet('powerMax', 100); await tgSet('rows', 5);
  // step 3 interval
  await pick('kind', 'interval');
  await tgSet('cols', 6); await tgSet('intervalMin', 0.05); await tgSet('intervalMax', 0.3); await tgSet('power', 30); await tgSet('speed', 3000);
  const gi = parse(await grid());
  const per = {};
  for (const q of gi.segs) if (q.y0 === q.y1 && q.y0 <= 10.01 && q.y0 >= -0.01 && q.x0 >= 0) (per[Math.floor(Math.min(q.x0, q.x1) / 13)] ||= new Set()).add(q.y0);
  const steps = Object.keys(per).sort().map((k) => { const a = [...per[k]].sort((u, v) => u - v); return Math.round((a[a.length - 1] - a[0]) / (a.length - 1) * 1000) / 1000; });
  ok(steps.length === 6 && [0.05, 0.1, 0.15, 0.2, 0.25, 0.3].every((v, i) => Math.abs(steps[i] - v) < 0.006), 'step 3: six filled squares, the line distance steps 0.05 … 0.30', steps.join());
  // step 4 kerf
  await pick('kind', 'kerf');
  await tgSet('cols', 7); await tgSet('nominal', 3); await tgSet('step', 0.05); await tgSet('power', 100); await tgSet('speed', 300);
  const gk = parse(await grid());
  const slots = gk.segs.filter((q) => q.y0 === 3 && q.y1 === 3 && q.x1 > q.x0).map((q) => Math.round((q.x1 - q.x0) * 1000) / 1000).sort((a, b) => a - b);
  ok(slots.join() === '2.85,2.9,2.95,3,3.05,3.1,3.15', 'step 4: slot widths 2.85 … 3.15 in the preview coordinates', slots.join());
  ok(/2\.85/.test(await page.locator(`${P}[data-lp-tg-widths]`).textContent()), 'the block lists the widths; the slots are numbered by the labels');
  // step 5 focus
  await pick('kind', 'focus');
  await tgSet('cols', 9); await tgSet('power', 10); await tgSet('speed', 1000);
  const gtxt = await grid(), gf = parse(gtxt);
  ok(gf.m0 === 9 && gf.segs.filter((q) => Math.abs(Math.abs(q.x1 - q.x0) - 30) < 1e-6 && q.y0 === q.y1).length === 9, 'step 5: nine lines, a pause (M0) before each', gf.m0 + ' pauses');
  ok(!/\bZ-?\d/i.test(gtxt.replace(/;.*$/gm, '')), 'no Z word anywhere in the file');
  // step 6 bed
  await pick('kind', 'material');
  const bed = async (k, v) => { await page.locator(`${P}[data-lp-machine] summary`).click(); await T(150); await page.fill(`${P}[data-lp="${k}"]`, v); await page.keyboard.press('Tab'); await T(300); };
  await bed('bedw', '50'); await bed('bedh', '50');
  ok(await page.locator(`${P}[data-lp-tg-toobig]`).count() === 1, 'step 6: a grid larger than the bed says so before anything is sent');
  await bed('bedw', '0'); await bed('bedh', '0');
  // step 2 end: closing brings the drawing job back
  await page.click(`${P}[data-lp-tg-close]`); await T(300);
  ok(await page.locator(`${P}[data-lp-layer]`).count() === rowsBefore, 'closing the block: the same layer rows as before');
  const metaAfter = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser));
  const strip = (m) => JSON.stringify({ ...JSON.parse(m), machine: undefined });
  ok(strip(metaAfter) === strip(metaBefore), 'the drawing’s layer settings are unchanged', metaBefore.slice(0, 80) + ' / ' + metaAfter.slice(0, 80));
  // step 7: no machine, nothing is sent
  await page.click(`${P}[data-lp-testgrid-open]`); await T(200);
  ok(await page.locator(`${P}[data-lp-connect]`).count() === 0 && await page.locator(`${P}[data-lp-send]`).count() === 0, 'step 7: with no machine connected there is no way to send (Send on the fake controller: tools/laser/browser.mjs)');
  await page.click(`${P}[data-lp-tg-close]`); await T(200);

  console.log('\n== Z moves (MW.98)');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.addLayer({ name: 'CUT', color: 1 }); d.addLayer({ name: 'SCORE', color: 5 }); d.change('seed', () => { d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }] }); d.add({ type: 'line', layer: 'SCORE', x1: 5, y1: 10, x2: 35, y2: 10 }); }); });
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('lay', () => d.setMeta({ laser: { layers: [{ name: 'NEW', mode: 'off', power: 0, speed: 1000, passes: 1 }, { name: 'CUT', mode: 'cut', power: 100, speed: 500, passes: 3 }, { name: 'SCORE', mode: 'engrave', power: 30, speed: 3000, passes: 1 }] } })); });
  await page.evaluate(() => window.cadcraft.engine.text('LASER')); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(400);
  const codeOnly = (txt) => txt.split('\n').filter((l) => !/^;/.test(l));
  const gOff = await gcodeNow();
  ok(!codeOnly(gOff).some((l) => /Z/.test(l)) && await page.locator(`${P}[data-lp-z]`).count() === 0, 'step 1: Z axis off: no Z word in the file and no Z fields on the layers');
  await page.locator(`${P}[data-lp-machine] summary`).click(); await T(150);
  await page.check(`${P}[data-lp="zaxis"]`); await T(400);
  ok(await page.locator(`${P}[data-lp-zrow]`).count() === 1 && await page.locator(`${P}[data-lp-z]`).count() === 2, 'the tick shows feed and limits, and Focus offset / Step down on both layers');
  const zset = async (layer, k, v) => { await page.fill(`${P}[data-lp-z="${layer}"] [data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(350); };
  await zset('CUT', 'zstep', 2);
  ok(/0, -2, -4/.test(await page.locator(`${P}[data-lp-zlist]`).first().textContent()), 'the result list shows the Z of each pass: 0, -2, -4', await page.locator(`${P}[data-lp-zlist]`).first().textContent());
  const g2 = await gcodeNow(), l2 = g2.split('\n');
  const iz2 = l2.indexOf('G1 Z-2 F300'), iz4 = l2.indexOf('G1 Z-4 F300');
  ok(iz2 > 0 && iz4 > iz2 && l2[iz2 - 1] === 'M5' && l2[iz4 - 1] === 'M5' && l2.includes('G0 Z0') && l2.indexOf('G0 Z0') < l2.indexOf('G0 X0 Y0'), 'step 2: G1 Z-2 before pass 2 and G1 Z-4 before pass 3, each after M5; G0 Z0 before G0 X0 Y0 at the end');
  const nextMove = (i) => { for (let k = i + 1; k < l2.length; k++) if (/^G1 X/.test(l2[k])) return l2[k]; return ''; };
  ok(/ F500/.test(nextMove(iz2)) && / F500/.test(nextMove(iz4)), 'the first XY move after each Z move carries its own F', nextMove(iz2) + ' / ' + nextMove(iz4));
  await zset('SCORE', 'zoffset', 3);
  const g3 = (await gcodeNow()).split('\n');
  const i3 = g3.indexOf('G1 Z3 F300');
  ok(i3 > 0 && g3.slice(i3).some((l) => /^G1 X/.test(l)) && g3.indexOf('G1 Z3 F300', i3 + 1) < 0, 'step 3: one G1 Z3 before the engraving, then the cut layer moves back (Z0, -2, -4 follow)', g3.filter((l) => /Z/.test(l)).join(' | '));
  await zset('SCORE', 'zoffset', 0);
  await zset('CUT', 'zstep', 30);
  const warn = await page.locator(`${P}[data-lp-warn="z-limit"]`).textContent().catch(() => '');
  ok(/CUT/.test(warn) && /pass 3/.test(warn) && /-60/.test(warn), 'step 4: step down 30 with 3 passes: the panel names the layer and the pass', warn);
  const got = await Promise.race([page.waitForEvent('download', { timeout: 1500 }).then(() => 'file', () => 'none'), page.click('[data-lp-save]').then(() => new Promise((r) => setTimeout(() => r('none'), 1600)))]);
  ok(got === 'none' && /Not saved or sent/.test(await say()), 'Download is refused in words and no file is made', got + ' / ' + (await say()).slice(-120));
  await zset('CUT', 'zstep', 2);
  const mz = await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser));
  ok(/"zAxis":true/.test(mz) && /"zMin":-50/.test(mz) && /"zStep":2/.test(mz), 'step 5: the tick, limits and layer values are kept in the drawing’s laser data', mz.slice(0, 200));
  console.log('\n== focus test grid with Z (MW.98 step 6)');
  await page.click(`${P}[data-lp-testgrid-open]`); await T(300);
  await pick('kind', 'focus');
  await tgSet('cols', 5); await tgSet('power', 10); await tgSet('speed', 1000);
  await page.check(`${P}[data-lp-tg="zBy"]`); await T(250);
  await tgSet('zStep', 1);
  const gz = (await grid()).split('\n');
  const zs = gz.filter((l) => /^G1 Z/.test(l)).map((l) => l.match(/Z(-?[\d.]+)/)[1]);
  ok(zs.slice(0, 4).join() === '1,2,3,4' && !gz.includes('M0'), 'five lines at Z 0, 1, 2, 3, 4 (line 1 at Z 0, no move needed), no pause', zs.join());
  await page.click(`${P}[data-lp-tg-close]`); await T(300);

  console.log('\n== plasma cutter (MW.99)');
  const setLaser = async (job) => { await page.evaluate((j) => { const d = window.cadcraft.doc; d.change('lay', () => d.setMeta({ laser: j })); }, job); await T(450); };
  const play = (name, mode, o = {}) => ({ name, mode, power: 100, speed: 600, passes: 1, ...o });
  const plasma = (o = {}) => ({ kind: 'plasma', ...o });
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('plasma seed', () => d.add({ type: 'circle', layer: 'CUT', cx: 20, cy: 10, r: 4 })); }); await T(200);
  const gOf = (txt) => txt.split('\n').filter((l) => !/^;/.test(l));
  await setLaser({ machine: {}, layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  const gLaser = await gcodeNow();
  ok(/M4 S0/.test(gLaser) && !/M3\n|G38|G92/.test(gLaser) && await page.locator(`${P}[data-lp="kind"]`).inputValue() === 'laser', 'step 1: kind Laser: the file is a laser file (M4, S words), the choice reads Laser');
  await setLaser({ machine: plasma(), layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  ok(await page.locator(`${P}[data-lp-plasma]`).count() === 1 && await page.locator(`${P}[data-lp-sketch]`).count() === 1 && await page.locator(`${P}[data-lp-layer="CUT"] [data-lp="power"]`).count() === 0, 'plasma: the height fields and the side view are shown; no power field on a layer');
  const modeOpts = await page.locator(`${P}[data-lp-layer="CUT"] select[data-lp="mode"] option`).allTextContents();
  ok(modeOpts.length === 2 && modeOpts.includes('Cut'), 'the layer list offers Cut and Not sent only', modeOpts.join());
  const gp = gOf(await gcodeNow());
  const m3 = gp.map((l, i) => (l === 'M3' ? i : -1)).filter((i) => i >= 0);
  const blkOf = (k) => gp.slice(m3[k] - 2, gp.indexOf('M5', m3[k]) + 2);
  ok(m3.length === 2 && /^G0 X/.test(blkOf(0)[0]) && blkOf(0)[1] === 'G0 Z3.8' && blkOf(0)[3] === 'G4 P0.5' && blkOf(0)[4] === 'G1 Z1.5 F300' && blkOf(0).at(-1) === 'G0 Z20' && blkOf(0).at(-2) === 'M5' && blkOf(1).at(-1) === 'G0 Z20', 'step 2: two blocks, each rapid, G0 Z3.8, M3, G4 P0.5, G1 Z1.5, path, M5, G0 Z20', gp.slice(0, 14).join(' | '));
  const firstCut = gp[m3[0] + 3];
  const fx = Number(firstCut.match(/X([\d.-]+)/)[1]), fy = Number(firstCut.match(/Y([\d.-]+)/)[1]);
  ok(fx > 14 && fx < 26 && fy > 4 && fy < 16, 'the circle (inside) is cut first', firstCut);
  ok(!gp.some((l) => /(^|[A-Z])S-?\d|M4|\$32/.test(l)), 'no S word, no M4, no $32 on any line');
  ok(await page.locator(`${P}[data-lp-plasmafile]`).count() === 1 && await page.locator(`${P}[data-lp-connect]`).count() === 0 && await page.locator(`${P}[data-lp-frame]`).count() === 0 && await page.locator(`${P}[data-lp-testgrid-open]`).count() === 0, 'step 7: Send part, frame and test grid are not shown; one line says a plasma job is saved as a file');
  ok(await page.locator(`${P}[data-lp-legend]`).count() === 1, 'the preview says each dot is a pierce point');
  await setLaser({ machine: plasma({ touchOff: { on: true, distance: 25, feed: 150, offset: 0 } }), layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  const gt = gOf(await gcodeNow());
  const i38 = gt.indexOf('G38.2 Z-25 F150');
  ok(gt.filter((l) => /^G38\.2/.test(l)).length === 2 && gt[i38 + 1] === 'G92 Z0' && gt[i38 + 2] === 'G0 Z3.8', 'step 3: touch-off: each block has G38.2 and G92 before the pierce height', gt.slice(i38 - 1, i38 + 4).join(' | '));
  await setLaser({ machine: plasma(), layers: [play('CUT', 'cut'), play('SCORE', 'fill')] });
  ok(/not cut by a plasma cutter/.test(await page.locator(`${P}[data-lp-warn="plasma-layer"]`).textContent().catch(() => '')) && /SCORE/.test(await page.locator(`${P}[data-lp-warn="plasma-layer"]`).textContent().catch(() => '')), 'step 4: a Fill layer is named as not cut by a plasma cutter');
  const got4 = await Promise.race([page.waitForEvent('download', { timeout: 1500 }).then(() => 'file', () => 'none'), page.click('[data-lp-save]').then(() => new Promise((r) => setTimeout(() => r('none'), 1600)))]);
  ok(got4 === 'none' && /Not saved/.test(await say()), 'Download is refused in words until it is Off or Cut', got4);
  await setLaser({ machine: plasma({ cutZ: 5 }), layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  ok(/cut height is above the pierce height/.test(await page.locator(`${P}[data-lp-warn="plasma-cut-high"]`).textContent().catch(() => '')), 'step 5: cut height 5 with pierce height 3.8 is refused in words');
  const got5 = await Promise.race([page.waitForEvent('download', { timeout: 1500 }).then(() => 'file', () => 'none'), page.click('[data-lp-save]').then(() => new Promise((r) => setTimeout(() => r('none'), 1600)))]);
  ok(got5 === 'none', 'and no file is made', got5);
  await setLaser({ machine: plasma(), layers: [play('CUT', 'cut', { leadIn: { kind: 'line', length: 5 } }), play('SCORE', 'off')] });
  const gl = gOf(await gcodeNow());
  const lm3 = gl.map((l, i) => (l === 'M3' ? i : -1)).filter((i) => i >= 0);
  const rapRect = gl[lm3[1] - 3 + 0];     // the rapid before the rectangle's pierce
  const rr = gl.slice(lm3[1] - 3, lm3[1]).find((l) => /^G0 X/.test(l)) || rapRect;
  const rx = Number(rr.match(/X([\d.-]+)/)[1]), ry = Number(rr.match(/Y([\d.-]+)/)[1]);
  const onRect = (Math.abs(rx) < 1e-6 || Math.abs(rx - 40) < 1e-6 || Math.abs(ry) < 1e-6 || Math.abs(ry - 20) < 1e-6) && rx > -1e-6 && rx < 40 + 1e-6 && ry > -1e-6 && ry < 20 + 1e-6;
  ok(!onRect && lm3.length === 2, 'step 6: with a lead-in the pierce is at the start of the lead, off the outline', rr);
  await page.selectOption(`${P}[data-lp="plasma-start"]`, '6'); await T(400);
  ok(await page.locator(`${P}[data-lp="piercetime"]`).inputValue() === '1' && /sheet/.test(await say()) && /start/.test(await say()), 'a start by sheet thickness fills heights, pierce time and says it is a start to test', await say());
  await page.fill(`${P}[data-lp="piercetime"]`, '0.8'); await page.keyboard.press('Tab'); await T(350);
  await page.locator(`${P}[data-lp-machine] summary`).click().catch(() => {}); await T(150);
  if (SHOTS) { await page.locator(`${P}[data-lp-plasma]`).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'laser-plasma.png') }); }
  const saved = await page.evaluate(() => JSON.parse(JSON.stringify(window.cadcraft.doc.meta.laser)));
  ok(saved.machine.kind === 'plasma' && saved.machine.pierceTime === 0.8 && saved.machine.pierceZ === 4.5 && saved.machine.cutZ === 2, 'step 7: the kind and heights are kept in the drawing’s laser data', JSON.stringify(saved.machine));
  await page.evaluate((j) => { window.cadcraft.doc.load({ laser: j }); }, saved); await T(300);
  const back = await page.evaluate(() => window.cadcraft.doc.meta.laser?.machine);
  ok(back?.kind === 'plasma' && back.pierceZ === 4.5 && back.pierceTime === 0.8 && back.touchOff.on === false, 'the drawing loaded again has the kind and heights back', JSON.stringify(back));
  const oldSaved = { ...saved, machine: { sMax: 1000, rapid: 6000 } };
  await page.evaluate((j) => { window.cadcraft.doc.load({ laser: j }); }, oldSaved); await T(300);
  const old = await page.evaluate(() => window.cadcraft.doc.meta.laser?.machine);
  ok(old && !('kind' in old) && !('pierceZ' in old), 'a drawing saved before this build opens as a laser job', JSON.stringify(old));

  {
  console.log('\n== rotary attachment (MW.103)');
  const openM = async () => { await page.evaluate(() => { const d = document.querySelector('[data-laser-panel] [data-lp-machine]'); if (d) d.open = true; }); await T(50); };
  const maxOf = (txt, re) => Math.max(...txt.split('\n').filter((l) => /^G[01] /.test(l)).map((l) => Number((l.match(re) || [])[1])).filter((v) => !Number.isNaN(v)));
  await page.evaluate(() => { const d = window.cadcraft.doc; if (!d.layers?.some?.((l) => l.name === 'CUT')) { try { d.addLayer({ name: 'CUT', color: 1 }); d.addLayer({ name: 'SCORE', color: 5 }); } catch { /* already there */ } } d.change('rot seed', () => { d.clear?.(); d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }] }); }); }); await T(300);
  await setLaser({ machine: {}, layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  const gRotOff = await gcodeNow();
  ok(!/rotary/.test(gRotOff) && maxOf(gRotOff, /Y([\d.-]+)/) === 60 && maxOf(gRotOff, /X([\d.-]+)/) === 100, 'step 1: rotary off: the file has no rotary lines, 100 x 60', String(maxOf(gRotOff, /Y([\d.-]+)/)));
  await openM();   await page.check(`${P}[data-lp="rotary"]`); await T(500);
  await openM();   await page.selectOption(`${P}[data-lp="rotary-kind"]`, 'chuck'); await T(300);
  await openM();   await page.fill(`${P}[data-lp="rotary-mpt"]`, '360'); await page.dispatchEvent(`${P}[data-lp="rotary-mpt"]`, 'change'); await T(300);
  await openM();   await page.fill(`${P}[data-lp="rotary-odia"]`, '80'); await page.dispatchEvent(`${P}[data-lp="rotary-odia"]`, 'change'); await T(500);
  const g2 = await gcodeNow();
  ok(Math.abs(maxOf(g2, /Y([\d.-]+)/) - 85.944) < 0.001 && maxOf(g2, /X([\d.-]+)/) === 100, 'step 2: chuck, Y, 360 mm per turn, workpiece 80: Y runs to 85.944, X to 100', String(maxOf(g2, /Y([\d.-]+)/)));
  ok(/rotary chuck on axis Y: 360 mm per turn/.test(g2), 'the file header names the rotary setting');
  const stTxt = await page.locator(`${P}[data-lp-rotarystats]`).textContent().catch(() => '');
  ok(/covers 60 mm, 85\.9°/.test(stTxt) && /1\.4324/.test(stTxt), 'the panel says the job covers 60 mm, 85.9°', stTxt);
  const fvals = [...new Set(g2.split('\n').filter((l) => /^G1 /.test(l)).map((l) => (l.match(/ F([\d.]+)/) || [])[1]).filter(Boolean))];
  ok(fvals.includes('600') && fvals.includes('859.437'), 'step 4: a move along X has the layer F (600), a move along Y has F x 1.4324 (859.437)', fvals.join());
  await openM();   await page.selectOption(`${P}[data-lp="rotary-kind"]`, 'roller'); await T(300);
  await openM();   await page.fill(`${P}[data-lp="rotary-rdia"]`, '30'); await page.dispatchEvent(`${P}[data-lp="rotary-rdia"]`, 'change'); await T(300);
  await openM();   await page.fill(`${P}[data-lp="rotary-mpt"]`, '94.24778'); await page.dispatchEvent(`${P}[data-lp="rotary-mpt"]`, 'change'); await T(500);
  const g3 = await gcodeNow();
  const xy = (txt) => txt.split('\n').filter((l) => /^G[01] /.test(l)).map((l) => l.replace(/ [SF][\d.]+/g, '')).join('|');
  ok(xy(g3) === xy(gRotOff), 'step 3: roller 30, 94.24778 per turn: k = 1, the XY equal those of rotary off');
  await openM();   await page.selectOption(`${P}[data-lp="rotary-kind"]`, 'chuck'); await T(300);
  await openM();   await page.fill(`${P}[data-lp="rotary-odia"]`, '15'); await page.dispatchEvent(`${P}[data-lp="rotary-odia"]`, 'change'); await T(500);
  const wTxt = await page.locator(`${P}[data-lp-warn="rotary-wraps"]`).textContent().catch(() => '');
  ok(/60 mm/.test(wTxt) && /47\.1 mm/.test(wTxt), 'step 5: a 15 mm workpiece: the wrap warning names 60 against 47.1', wTxt);
  const g5 = await gcodeNow();
  ok(/rotary chuck/.test(g5) && await page.locator(`${P}[data-lp-save]`).isEnabled(), 'step 5: Download still works');
  await openM();   await page.fill(`${P}[data-lp="rotary-sent"]`, '100'); await page.dispatchEvent(`${P}[data-lp="rotary-sent"]`, 'change'); await T(200);
  await openM();   await page.fill(`${P}[data-lp="rotary-deg"]`, '90'); await page.dispatchEvent(`${P}[data-lp="rotary-deg"]`, 'change'); await T(200);
  await openM();   await page.click(`${P}[data-lp-rotary-calc]`); await T(400);
  ok(await page.locator(`${P}[data-lp="rotary-mpt"]`).inputValue() === '400', 'step 7: the helper: sent 100, turned 90° gives 400');
  await setLaser({ machine: { rotary: { kind: 'chuck', axis: 'y', mmPerTurn: 360, rollerDia: 30, objectDia: 80 } }, layers: [play('CUT', 'fill', { angle: 90, interval: 1 }), play('SCORE', 'off')] });
  ok(/scan lines run along the turning axis/.test(await page.locator(`${P}[data-lp-warn="rotary-scan"]`).textContent().catch(() => '')), 'step 6: a Fill layer at angle 90 with axis Y shows the scan note');
  const savedR = await page.evaluate(() => JSON.parse(JSON.stringify(window.cadcraft.doc.meta.laser)));
  await page.evaluate((j) => { window.cadcraft.doc.load({ laser: j }); }, savedR); await T(400);
  const backR = await page.evaluate(() => window.cadcraft.doc.meta.laser?.machine?.rotary);
  ok(backR?.kind === 'chuck' && backR.objectDia === 80 && backR.mmPerTurn === 360, 'step 8: the drawing loaded again has the rotary settings back', JSON.stringify(backR));
  await page.evaluate((j) => { window.cadcraft.doc.load({ laser: { ...j, machine: { sMax: 1000, rapid: 6000 } } }); }, savedR); await T(400);
  ok(!('rotary' in (await page.evaluate(() => window.cadcraft.doc.meta.laser?.machine) || {})), 'step 8: a drawing saved before this opens as it did');
  await setLaser({ machine: { kind: 'plasma' }, layers: [play('CUT', 'cut'), play('SCORE', 'off')] });
  ok(await page.locator(`${P}[data-lp="rotary"]`).count() === 0, 'step 9: kind Plasma cutter: no rotary part');
  await setLaser({ machine: {}, layers: [play('CUT', 'cut'), play('SCORE', 'off')] });

  }

  }

  console.log('\n== bed photo under the job (MW.125)');
  {
    const P = '[data-laser-panel] ';
    await page.addInitScript(() => { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch { /* none */ } });
    const start = async () => {
      await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !!window.cadcraft);
    };
    const openPanel = async () => { await page.evaluate(() => window.cadcraft.engine.text('LASER')); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(400); };
    const gcodeNow = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(P + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
    const type = async (k, v) => { await page.fill(`${P}[data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(400); };
    const value = async (k) => Number(await page.locator(`${P}[data-lp="${k}"]`).inputValue());
    const words = async (sel) => ((await page.locator(P + sel).count()) ? page.locator(P + sel).first().textContent() : '');
    await start();
    await page.evaluate(() => localStorage.removeItem('cc-laser-bedphoto'));
    await page.evaluate(() => {
      const d = window.cadcraft.doc;
      d.addLayer({ name: 'CUT', color: 1 });
      d.change('seed', () => d.add({ type: 'poly', layer: 'CUT', closed: true, pts: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 0, y: 30 }] }));
    });
    // the test picture: a 400 x 300 bed in perspective with a magenta 60 x 60 patch at X 220..280, Y 140..200. Its own mapping
    // (unit square to a quad, closed form), not the code under test
    const QUAD = [[120, 700], [900, 680], [770, 110], [220, 135]];          // bed BL, BR, TR, TL in a 1000 x 800 picture
    const png = await page.evaluate((q) => {
      const [p0, p1, p2, p3] = q;
      const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], sx = p0[0] - p1[0] + p2[0] - p3[0], dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], sy = p0[1] - p1[1] + p2[1] - p3[1];
      const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
      const at = (X, Y) => { const u = X / 400, v = Y / 300, w = g * u + h * v + 1; return [((p1[0] - p0[0] + g * p1[0]) * u + (p3[0] - p0[0] + h * p3[0]) * v + p0[0]) / w, ((p1[1] - p0[1] + g * p1[1]) * u + (p3[1] - p0[1] + h * p3[1]) * v + p0[1]) / w]; };
      const cv = document.createElement('canvas'); cv.width = 1000; cv.height = 800;
      const c = cv.getContext('2d');
      const poly = (pts, fill) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([X, Y], i) => { const [x, y] = at(X, Y); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); c.fill(); };
      c.fillStyle = '#333333'; c.fillRect(0, 0, 1000, 800);
      poly([[0, 0], [400, 0], [400, 300], [0, 300]], '#c8c8b4');
      poly([[220, 140], [280, 140], [280, 200], [220, 200]], '#ff00ff');
      return cv.toDataURL('image/png').split(',')[1];
    }, QUAD);
    const dir = path.join(REPO, 'tmp/mw125'); fs.mkdirSync(dir, { recursive: true });
    const pic = path.join(dir, 'bed-test.png'); fs.writeFileSync(pic, Buffer.from(png, 'base64'));
    await openPanel();
    await page.selectOption(`${P}[data-lp-layer="CUT"] select[data-lp="mode"]`, 'cut'); await T(300);
    await page.evaluate(() => { document.querySelector('[data-laser-panel] [data-lp-machine]').open = true; });
    await type('bedw', 400);
    await page.evaluate(() => { document.querySelector('[data-laser-panel] [data-lp-machine]').open = true; });
    await type('bedh', 300);
    const g0 = await gcodeNow();
    const job0 = await page.evaluate(() => JSON.parse(JSON.stringify(window.cadcraft.doc.meta.laser)));
    // step 1: the same file as the previous edition's own modules write for this job
    const old = path.join(REPO, 'public_html/assets/apps/cadcraft/0.13/laser');
    const [op, og] = [await import(path.join(old, 'laser-plan.js')), await import(path.join(old, 'laser-gcode.js'))];
    const before = og.gcode(job0, op.plan(job0, { shapes: [{ layer: 'CUT', loops: [[{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 0, y: 30 }]], closed: true }] }));
    ok(g0 === before && !('place' in job0), 'step 1: no photo, no offset: the saved file is byte for byte what the 0.13 code writes', g0.length + ' vs ' + before.length);
    ok(await page.locator(P + '[data-lp-bed]').count() === 1 && /stays in this browser/.test(await words('[data-lp-bedprivate]')) && /straight above/.test(await words('[data-lp-bedhonest]')), 'the Bed photo block is there with the privacy line and the camera line');

    const clickAt = async (fx, fy) => {
      const c = page.locator(P + '[data-lp-bedpic]');
      // bring the point itself to the middle of the panel (the command line floats over the panel's foot)
      await c.evaluate((e, f) => { const box = e.closest('.cc-laserpanel'), r = e.getBoundingClientRect(), p = box.getBoundingClientRect(); box.scrollTop += r.top + f * r.height - (p.top + p.height / 2); }, fy);
      const b = await c.boundingBox();
      const x = b.x + 1 + fx * (b.width - 2), y = b.y + 1 + fy * (b.height - 2);
      if (!(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.hasAttribute('data-lp-bedpic'), [x, y]))) console.log('  (corner point covered)', x, y);
      await page.mouse.click(x, y); await T(300);
    };
    const choose = async () => { await page.setInputFiles(P + '[data-lp="bed-file"]', pic); await page.waitForSelector(P + '[data-lp-bedpic]'); await T(400); };
    // preview mapping for a 400 x 300 bed in the 640 x 360 canvas
    const SC = Math.min(620 / 400, 340 / 300);
    const patch = () => page.evaluate(() => {
      const cv = document.querySelector('[data-laser-panel] [data-lp-canvas]');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let n = 0, sx = 0, sy = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (d[i] > 220 && d[i + 1] < 90 && d[i + 2] > 220 && d[i + 3] > 200) { n++; sx += x + 0.5; sy += y + 0.5; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
      }
      return n ? { n, x: sx / n, y: sy / n, x0, y0, x1, y1 } : null;
    });
    const toMm = (px, py) => [(px - 10) / SC, (360 - 10 - py) / SC];
    const strength = async (v) => page.locator(P + '[data-lp="bed-strength"]').evaluate((e, val) => { e.value = val; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));

    await choose();
    ok(/0 of 4/.test(await words('[data-lp-bedclick]')), 'step 2: the photo is shown and asks for the four corners');
    for (const i of [2, 0, 3, 1]) await clickAt(QUAD[i][0] / 1000, QUAD[i][1] / 800);      // any order
    ok(await page.locator(P + '[data-lp-bedorigin]').count() === 1 && await page.locator(P + '[data-lp-bedclick]').count() === 0, 'after four clicks in any order: straightened, the origin corner is named', (await words('[data-lp-bedmsg]')) + ' / ' + (await words('[data-lp-bedclick]')));
    await strength(100); await T(100);
    const a = await patch();
    const c = a && toMm(a.x, a.y);
    ok(c && Math.abs(c[0] - 250) <= 1 && Math.abs(c[1] - 170) <= 1, 'step 2: the patch is in the preview at its true place within 1 mm (true 250, 170)', c && c.map((v) => v.toFixed(2)).join());
    const lo = a && toMm(a.x0, a.y1), hi = a && toMm(a.x1, a.y0);
    ok(lo && [lo[0] - 220, lo[1] - 140, hi[0] - 280, hi[1] - 200].every((v) => Math.abs(v) <= 2), 'its edges are within 2 mm (one preview pixel is 0.9 mm)', lo && [...lo, ...hi].map((v) => v.toFixed(1)).join());
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-laser-bedphoto')));
    ok(kept && kept.pw === 1000 && kept.ph === 800 && kept.pts.length === 4 && Math.abs(kept.pts[0][0] - 0.12) < 0.005 && Math.abs(kept.pts[0][1] - 0.875) < 0.005, 'the corners are kept in this browser, origin first (lower left)', JSON.stringify(kept));
    // the other corners can be the origin: four steps come round
    await page.click(P + '[data-lp="bed-next-origin"]'); await T(300);
    const turned = await patch();
    ok(turned && a && Math.hypot(turned.x - a.x, turned.y - a.y) > 20, '"Origin is the next corner" turns the picture on the bed');
    for (let k = 0; k < 3; k++) { await page.click(P + '[data-lp="bed-next-origin"]'); await T(250); }
    await strength(100); await T(100);
    ok(Math.abs((await patch()).x - a.x) < 0.5, 'four steps come back to where it was');

    // step 3: drag the job onto the patch
    const canvas = page.locator(P + '[data-lp-canvas]');
    const dragTo = async (from, to) => {
      await canvas.scrollIntoViewIfNeeded();
      const b = await canvas.boundingBox();
      const pt = ([X, Y]) => [b.x + 1 + (10 + X * SC) / 640 * (b.width - 2), b.y + 1 + (350 - Y * SC) / 360 * (b.height - 2)];
      await page.mouse.move(...pt(from)); await page.mouse.down(); await page.mouse.move(...pt(to), { steps: 6 }); await page.mouse.up(); await T(500);
    };
    await dragTo([15, 15], [250, 170]);
    const dx = await value('place-dx'), dy = await value('place-dy');
    ok(Math.abs(dx - 235) < 3 && Math.abs(dy - 155) < 3, 'step 3: dragging the job onto the patch changes Offset X and Y', dx + ', ' + dy);
    const xy = (txt) => txt.split('\n').filter((l) => /^G[01] X/.test(l)).map((l) => [Number(l.match(/X(-?[\d.]+)/)[1]), Number(l.match(/Y(-?[\d.]+)/)[1])]);
    const g1 = await gcodeNow(), a0 = xy(g0), a1 = xy(g1);
    ok(a0.length === a1.length && a0.slice(0, -1).every((q, i) => Math.abs(a1[i][0] - q[0] - dx) < 1e-6 && Math.abs(a1[i][1] - q[1] - dy) < 1e-6), 'step 3: the saved coordinates are moved by exactly that offset', JSON.stringify(a1.slice(0, 3)));
    ok(/X0 Y0 is the bed corner/.test(g1) && /work zero/.test(await words('[data-lp-placenote]')) && /placed: set the work zero at the bed/.test(await say()), 'the file, the panel and the status line say to set the work zero at the bed corner', (await say()).slice(-160));
    await strength(60);
    if (SHOTS) { await canvas.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'laser-bedphoto.png') }); }

    // step 4: turn 90 about the job's own middle
    await type('place-turn', 90);
    const a2 = xy(await gcodeNow());
    const span = (q) => { const u = q.slice(0, -1); return [Math.min(...u.map((p) => p[0])), Math.min(...u.map((p) => p[1])), Math.max(...u.map((p) => p[0])), Math.max(...u.map((p) => p[1]))].map((v) => v.toFixed(2)).join(); };
    // anticlockwise about (15, 15): (x, y) -> (30 - y, x)
    ok(span(a2) === span(a1) && a1.slice(0, -1).every((p, i) => Math.abs(a2[i][0] - (30 - (p[1] - dy) + dx)) < 0.002 && Math.abs(a2[i][1] - ((p[0] - dx) + dy)) < 0.002), 'step 4: Turn 90: the job turns about its own middle and the file follows', JSON.stringify(a2.slice(0, 3)));
    await type('place-turn', 0);

    // step 5: past the edge
    await dragTo([dx + 15, dy + 15], [405, 150]);
    ok(/does not fit the bed/.test(await words('[data-lp-warn="out-of-bed"]')) && /placed off the bed/.test(await words('[data-lp-placeoff]')), 'step 5: dragged past the bed edge: refused in words', (await words('[data-lp-warn="out-of-bed"]')) + ' / ' + await value('place-dx'));
    ok(await page.locator(P + '[data-lp-save]').isDisabled(), 'step 5: Save G-code is not offered');

    // step 6: reset
    await page.click(P + '[data-lp="place-reset"]'); await T(500);
    ok(await value('place-dx') === 0 && await value('place-dy') === 0 && (await gcodeNow()) === g0 && !(await page.evaluate(() => 'place' in window.cadcraft.doc.meta.laser)), 'step 6: Reset: offset zero, the file as in step 1');

    // step 7: kept corners after a reload; the offset in the drawing, the photo not
    await type('place-dx', 200); await type('place-dy', 100); await type('place-turn', 30);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => { window.cadcraft.engine.text('DXFOUT'); })]);
    const dxf = path.join(dir, 'bed-test.dxf'); await dl.saveAs(dxf);
    const text = fs.readFileSync(dxf, 'latin1');
    ok(/CCLASER:1:/.test(text) && /"place":\{"dx":200,"dy":100,"turn":30\}/.test(text.replace(/\r?\n\s*1000\r?\nCCLASER:\d+:/g, '')) , 'step 7: the saved drawing carries the offset and turn');
    ok(!/data:image|base64|bedphoto|bed-test|"pts"|"corners"/i.test(text) && !/\nIMAGE\r?\n/.test(text) && text.length < 200000, 'step 7: the photo and its corners are not in the drawing file', String(text.length));
    await start();
    await page.setInputFiles('[data-file]', dxf); await page.waitForFunction(() => !!window.cadcraft.doc.meta.laser, null, { timeout: 20000 }); await T(500);
    await openPanel();
    ok(await value('place-dx') === 200 && await value('place-dy') === 100 && await value('place-turn') === 30, 'step 7: reopened: the offset is kept with the job');
    await choose();
    await strength(100); await T(200);
    const b2 = await patch();
    ok(await page.locator(P + '[data-lp-bedkept]').count() === 1 && await page.locator(P + '[data-lp-bedclick]').count() === 0 && b2 && Math.abs(toMm(b2.x, b2.y)[0] - 250) <= 1 && Math.abs(toMm(b2.x, b2.y)[1] - 170) <= 1, 'step 7: after a reload the same picture is straightened at once from the kept corners');
    await page.click(P + '[data-lp="bed-on"]'); await T(300);
    ok(!(await patch()) && await value('place-dx') === 200, 'switched off: no picture in the preview, the offset stays');
    await page.click(P + '[data-lp="bed-on"]'); await T(300);

    // step 8: three in a line
    await page.click(P + '[data-lp="bed-again"]'); await T(300);
    for (const [x, y] of [[0.1, 0.8], [0.45, 0.8], [0.8, 0.8], [0.5, 0.2]]) await clickAt(x, y);
    ok(/in one line/.test(await words('[data-lp-bedmsg]')) && /0 of 4/.test(await words('[data-lp-bedclick]')), 'step 8: three corners in one line are refused in words', await words('[data-lp-bedmsg]'));
    fs.writeFileSync(path.join(dir, 'not-a-picture.png'), 'no picture here');
    await page.setInputFiles(P + '[data-lp="bed-file"]', path.join(dir, 'not-a-picture.png')); await T(500);
    ok(/could not be read/.test(await words('[data-lp-bedmsg]')), 'a file that is no picture is refused in words');
    await page.evaluate(() => localStorage.removeItem('cc-laser-bedphoto'));
    ok(!problems.length, 'no errors in the page', problems.join(' | '));
  }

  if (!BED_ONLY) {
  console.log('\n== closing, and the command');
  await page.focus('[data-laser-panel] select, [data-laser-panel] button'); await T(100);
  await page.keyboard.press('Escape');
  await T(200);
  ok(await page.locator('[data-laser-panel]').isHidden(), 'Esc closes the panel');
  await page.evaluate(() => window.cadcraft.engine.text('LASER'));
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  ok(true, 'LASER opens it again');
  ok(!problems.length, 'no errors in the page', problems.join(' | '));
  }
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
