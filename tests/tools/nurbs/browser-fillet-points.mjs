#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fillet-points.mjs — MW.413 radius at points along the edge and constant width, in the real pages /lab/partcraft and /lab/modelcraft
 * (headless Chromium): Surfaces > Solids > Box solid, Fillet between faces, Size: Radius at points (50 % at 12, Smooth then Straight, a taper),
 * the points drawn on the edge, the measured radii in the result line; Constant width 8 on a body whose faces open along the edge (the chords
 * measured, against radius 5 on the same edge); Undo and Redo; the patch set saved to text and reopened. No console errors.
 *   node tools/nurbs/browser-fillet-points.mjs [modelcraft|partcraft] [--out <dir>]
 */
/**
 * browser-fillet-points.mjs — 0.9 SU.747c several edges at once, spherical corners and IGES solids (owner's order 2026-11-06) in the real pages
 * /lab/modelcraft and /lab/partcraft (rule 49), headless Chromium: Surfaces › Solids › Box solid, Fillet several edges (faces picked in pairs, the
 * top face in four of them), the measured line, the volume against the closed form; Undo; three edges of one corner give a sphere patch; IGES out with
 * the solid as ONE manifold solid B-rep (186 / 514 / 510 / 508 / 504 / 502, the status line says so) and read back by Import as a solid. No console errors.
 *   node tools/nurbs/browser-fillet-points.mjs [modelcraft|partcraft] [--out <dir>]      (PartCraft with PC_EXACT=0 as its other tests)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a));
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/fillet-points')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const Q = 1 - Math.PI / 4;
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

async function run(app) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  let session;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    session = 'window.modelcraft.surfaces.session';
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
    await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => /\/surfaces-pc\.js/.test(e.name)), null, { timeout: 60000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    session = 'window.__pcS.session';
  }
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  const S = (expr) => page.evaluate('(() => { const s = ' + session + '; return ' + expr + '; })()');
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const pickAll = async (ids) => { for (const id of ids) await page.click(`[data-nurbs-pick="${id}"]`); };
  const volume = () => S('s.N.solid.mesh(s.doc, s.doc.solids[0].id).report.volume');
  const runFillet = async (want) => {
    await page.click('[data-nurbs-run]');
    await page.waitForFunction((w) => new RegExp(w).test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), want, { timeout: 120000 });
    return note();
  };
  await S('(s.load(null), true)');

  await page.click('[data-nurbs-start="solid.box"]');
  await page.click('[data-nurbs-run]');
  await page.waitForSelector('[data-nurbs-solid="b1"]');
  const f = await S('s.doc.solids[0].faces');   // z0, z1 (top), y0, y1, x0, x1
  const startFillet = async () => { await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([f[1], f[2]]); };

  // 1. radius 5, a point at 50 % with radius 12, Smooth
  await startFillet();
  await opt('radius', '5');
  ok(await page.isVisible('[data-nurbs-opt="size"]') && !(await page.isVisible('[data-nurbs-opt="width"]')) && !(await page.isVisible('[data-nurbs-opt="law"]')), app + ': Size is under the radius; width and law are not shown for Radius');
  await page.selectOption('[data-nurbs-opt="size"]', 'points');
  ok(await page.isVisible('[data-nurbs-opt="law"]') && await page.isVisible('[data-nurbs-point-row="0"]') && await page.isVisible('[data-nurbs-point-add]'), app + ': Radius at points shows the Smooth/Straight choice and a point row with Add');
  await page.fill('[data-nurbs-point-at="0"]', '50'); await page.dispatchEvent('[data-nurbs-point-at="0"]', 'change');
  await page.fill('[data-nurbs-point-radius="0"]', '12'); await page.dispatchEvent('[data-nurbs-point-radius="0"]', 'change');
  const marks = await S('s.marks()');
  ok(marks.length === 1 && Math.abs(marks[0][0] - 50) < 1e-6 && Math.abs(marks[0][2] - 40) < 1e-6, app + ': the point is marked on the edge at (50, 0, 40) — ' + JSON.stringify(marks));
  ok(await page.evaluate(() => !!document.querySelector('[data-nurbs-panel] .nui-pointrows')), app + ': the list is in the card');
  await page.screenshot({ path: path.join(OUT, app + '-points-form.png') });
  let line = await runFillet('Radius at the points');
  ok(/Radius at the points \(smooth\): measured 5, 12, 5 mm/.test(line) && /close again/.test(line), app + ': smooth line — ' + line.slice(0, 420));
  const v1 = await volume();
  ok((240000 - v1) > 1.5 * Q * 25 * 100, app + ': the round swells: ' + (240000 - v1).toFixed(0) + ' mm³ removed against ' + (Q * 25 * 100).toFixed(0) + ' for a constant 5');
  await page.screenshot({ path: path.join(OUT, app + '-smooth.png') });

  // undo / redo
  await page.click('[data-nurbs-undo]');
  ok((await S('s.doc.solids[0].faces.length')) === 6, app + ': Undo brings the sharp box back');
  await page.click('[data-nurbs-redo]');
  ok((await S('s.doc.solids[0].faces.length')) === 7 && Math.abs((await volume()) - v1) < 1e-6, app + ': Redo brings the swollen round back');
  // saved and reopened: the patch set as text
  const text = await S('JSON.stringify(s.doc)');
  await S('(s.load(JSON.parse(' + JSON.stringify(text) + ')), true)');
  const v1b = await volume();
  ok(Math.abs(v1b - v1) < 1e-6 && (await S('s.doc.solids[0].faces.length')) === 7, app + ': saved to text and reopened: the same solid of 7 faces and volume ' + v1b.toFixed(2));
  // the radius still there on the reopened round: three points of the section at 50 %
  await S('(s.load(null), true)');
  await page.click('[data-nurbs-start="solid.box"]'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b1"]');
  const f2 = await S('s.doc.solids[0].faces');

  // 2. Straight
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([f2[1], f2[2]]);
  await page.selectOption('[data-nurbs-opt="size"]', 'points');
  await page.fill('[data-nurbs-point-at="0"]', '50'); await page.dispatchEvent('[data-nurbs-point-at="0"]', 'change');
  await page.fill('[data-nurbs-point-radius="0"]', '12'); await page.dispatchEvent('[data-nurbs-point-radius="0"]', 'change');
  await page.selectOption('[data-nurbs-opt="law"]', 'linear');
  line = await runFillet('Radius at the points');
  ok(/\(straight\): measured 5, 12, 5 mm/.test(line), app + ': straight line — ' + line.slice(0, 300));
  await page.click('[data-nurbs-undo]');

  // 3. taper at one end
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([f2[1], f2[2]]);
  await page.selectOption('[data-nurbs-opt="size"]', 'points');
  await page.fill('[data-nurbs-point-at="0"]', '0'); await page.dispatchEvent('[data-nurbs-point-at="0"]', 'change');
  await page.fill('[data-nurbs-point-radius="0"]', '0'); await page.dispatchEvent('[data-nurbs-point-radius="0"]', 'change');
  line = await runFillet('tapers out');
  ok(/close again/.test(line) && /tapers out/.test(line), app + ': taper: the solid closes and the line says it tapers — ' + line.slice(0, 420));
  await page.screenshot({ path: path.join(OUT, app + '-taper.png') });
  await page.click('[data-nurbs-undo]');

  // 4. faces that open along the edge
  const ids = await S(`(() => {
    const N = s.N, P = (a, b, c, d) => ({ surface: N.construct.planarPatch([a, b, c, d]) });
    const gg = [0, 0, 1, 1], XX = [0, 100 / 3, 200 / 3, 100];
    const topS = { degU: 3, degV: 1, knotsU: [0, 0, 0, 0, 1, 1, 1, 1], knotsV: [0, 0, 1, 1], cvs: XX.map((x, i) => [[x, 0, 40], [x, 60, 40 + 40 * gg[i]]]), w: null };
    const backS = N.construct.ruled(N.curve.line([0, 60, 0], [100, 60, 0]), N.surface.isoCurve(topS, 'v', 1)).surface;
    s.load(null);
    const m = N.solid.addFaces(s.doc, [P([0, 0, 0], [100, 0, 0], [100, 60, 0], [0, 60, 0]), { surface: topS }, P([0, 0, 0], [100, 0, 0], [100, 0, 40], [0, 0, 40]), { surface: backS }, P([0, 0, 0], [0, 60, 0], [0, 60, 40], [0, 0, 40]), P([100, 0, 0], [100, 60, 0], [100, 60, 80], [100, 0, 40])], 'opening', 1e-3);
    s.importDoc(m.doc, 'opening');
    return s.doc.solids[0].faces;
  })()`);
  await page.waitForSelector('[data-nurbs-solid]');
  const measure = (before) => S(`(() => { const N = s.N, old = new Set(${JSON.stringify(before)}), sol = s.doc.solids[0], fid = sol.faces.find((id) => { const sf = s.doc.items.find((i) => i.id === id).surface; return sf.degU === 2 && sf.degV >= 3; }), Fs = s.doc.items.find((i) => i.id === fid).surface;
    const [u0, u1] = N.surface.domainU(Fs), [v0, v1] = N.surface.domainV(Fs); let lo = 1e9, hi = 0;
    for (let k = 1; k < 40; k++) { const v = v0 + (v1 - v0) * k / 40, a = N.surface.point(Fs, u0, v), b = N.surface.point(Fs, u1, v), c = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); lo = Math.min(lo, c); hi = Math.max(hi, c); }
    return [lo, hi]; })()`);
  const before = await S('s.doc.solids[0].faces');
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([before[1], before[2]]);
  await opt('radius', '5');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => /fillet|rounded|Fillet/i.test([...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  const [lo5, hi5] = await measure(before);
  ok(hi5 - lo5 > 0.5, app + ': radius 5 on the opening faces gives two different chords: ' + lo5.toFixed(3) + ' and ' + hi5.toFixed(3));
  await page.click('[data-nurbs-undo]');
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([before[1], before[2]]);
  await page.selectOption('[data-nurbs-opt="size"]', 'width');
  ok(await page.isVisible('[data-nurbs-opt="width"]') && !(await page.isVisible('[data-nurbs-opt="radius2"]')), app + ': Constant width shows the width box');
  await opt('width', '8');
  line = await runFillet('Constant width');
  const [lo8, hi8] = await measure(before);
  ok(Math.abs(lo8 - 8) < 0.01 && Math.abs(hi8 - 8) < 0.01, app + ': constant width 8: chords measured on the surface ' + lo8.toFixed(4) + ' and ' + hi8.toFixed(4));
  ok(/Constant width 8 mm/.test(line) && /smallest/.test(line), app + ': the card line gives the smallest and largest chord — ' + line.slice(0, 300));
  await page.screenshot({ path: path.join(OUT, app + '-width.png') });

  // 5. no new option: the same numbers as before
  await page.click('[data-nurbs-undo]');
  await S('(s.load(null), true)');
  await page.click('[data-nurbs-start="solid.box"]'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b1"]');
  const f3 = await S('s.doc.solids[0].faces');
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([f3[1], f3[2]]);
  await opt('radius', '5');
  line = await runFillet('rounded|Fillet|fillet');
  const v5 = await volume();
  ok(Math.abs((240000 - v5) - Q * 25 * 100) / (Q * 25 * 100) < 0.03 && !/Radius at the points|Constant width/.test(line), app + ': a plain radius 5: ' + (240000 - v5).toFixed(2) + ' mm³ removed (closed form ' + (Q * 25 * 100).toFixed(2) + '), no law line');
  await ctx.close();
}

try {
  for (const app of APPS.length ? APPS : ['modelcraft']) await run(app);
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
