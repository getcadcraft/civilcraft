#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-aspect.mjs — /lab/civilcraft: Aspect (the surface colored by the way each slope faces). A pyramid with a flat top built from points:
 * the tick, the colors on the canvas, the legend, Flat below, the either-or with Elevation bands, Save CSV, the turned pyramid, the proposed
 * surface, save and open, the help topic, and the redraw time on a large surface with the fill on and off.
 *   tools/gpu-remote/run.sh --session mw1221 --lab --timeout 600 -- tools/civilcraft-test/browser-aspect.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/mw1221'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 800) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const settle = () => E(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));

  /** The pyramid: base ±100, flat top ±20 at 40 up, turned `deg` about (ox, oy). */
  const load = async (deg, ox, oy) => {
    await E(([deg, ox, oy]) => {
      const a = (deg * Math.PI) / 180, pts = [];
      let n = 1;
      for (const [r, z] of [[100, 100], [20, 140]]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push({ n: String(n++), x: ox + r * (sx * Math.cos(a) + sy * Math.sin(a)), y: oy + r * (sy * Math.cos(a) - sx * Math.sin(a)), z, d: 'GR' });
      const p = window.civilcraft.project;
      p.state.units = 'ft';
      p.setPoints(pts, 'pyramid.csv');
      for (const k of ['contours', 'labels', 'points', 'pointLabels', 'outline', 'breaklines', 'triangles', 'slopes']) p.setDisplay(k, false);
    }, [deg, ox, oy]);
    await settle();
    await E(() => window.civilcraft.command('fit'));
    await settle();
  };
  const box = (k) => page.locator('[data-checks] [data-show="' + k + '"]');
  const tick = async (k, on = true) => { await box(k).setChecked(on); await settle(); };
  const legend = () => E(() => Object.fromEntries([...document.querySelectorAll('[data-aspect-row], [data-aspect-total]')].map((tr) => [tr.dataset.aspectRow || 'total', [...tr.children].map((c) => c.textContent.trim())])));
  const areas = async () => Object.fromEntries(Object.entries(await legend()).map(([k, v]) => [k, Number(v[1].replace(/[^0-9.]/g, ''))]));
  /** The color of the plan canvas at a world point. */
  const pixel = (x, y) => E(([x, y]) => { const c = document.querySelector('[data-base]'), r = c.getBoundingClientRect(), s = window.civilcraft.toScreen(x, y), k = c.width / r.width; return [...c.getContext('2d').getImageData(Math.round((s.x - r.left) * k), Math.round((s.y - r.top) * k), 1, 1).data].slice(0, 3); }, [x, y]);
  const RING = { n: '#0072b2', ne: '#56b4e9', e: '#009e73', se: '#f0e442', s: '#e69f00', sw: '#d55e00', w: '#cc79a7', nw: '#5e3c99', flat: '#b4b4b4' };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  /** The ring entry a canvas color is, given the ground color under the half-transparent fill. */
  const which = (c, bg) => Object.entries(RING).map(([k, h]) => [k, Math.min(...[0.55, 0.6].map((al) => Math.hypot(...rgb(h).map((v, i) => v * al + bg[i] * (1 - al) - c[i]))))]).sort((a, b) => a[1] - b[1])[0];

  console.log('\nthe pyramid');
  await load(0, 0, 0);
  ok(await box('aspect').count() === 1 && /Aspect/.test(await box('aspect').locator('xpath=..').textContent()), 'the Show list has Aspect');
  const bg = await pixel(-112, 0);
  const scroll = () => E(() => { const d = document.scrollingElement; return [d.scrollTop, d.scrollHeight, d.clientHeight]; });
  const before = await scroll();
  await tick('aspect');
  console.log('  note document scrollTop, scrollHeight, clientHeight without ' + before + ' with ' + await scroll());
  const seen = {};
  for (const [k, x, y] of [['n', 0, 60], ['e', 60, 0], ['s', 0, -60], ['w', -60, 0], ['flat', 7, 3]]) seen[k] = which(await pixel(x, y), bg);
  ok(Object.entries(seen).every(([k, [got, d]]) => got === k && d < 12), 'four side colors and a gray top on the canvas', seen);
  let a = await areas();
  ok(['n', 'e', 's', 'w'].every((k) => a[k] === 9600) && ['ne', 'se', 'sw', 'nw'].every((k) => a[k] === 0) && a.flat === 1600 && a.total === 40000, 'legend: N E S W 9,600 each, diagonals 0, Flat 1,600, total 40,000', a);
  const lg = await legend();
  ok(Object.keys(lg).length === 10 && lg.n[0] === 'North' && lg.n[1] === '9,600 sq ft' && lg.n[2] === '24.0%' && lg.flat[2] === '4.0%' && lg.total[2] === '100.0%', 'nine directions with chip, area and percent, and the total', lg);
  ok(await page.locator('[data-aspect-legend] .cv-swatch').count() === 9 && /grid north/.test(await page.textContent('[data-aspect-legend]')), 'nine color chips; the note names grid north');
  await page.locator('[data-aspect-legend]').scrollIntoViewIfNeeded();
  await shot('01-pyramid.png');

  console.log('\nFlat below');
  const flat = page.locator('[data-aspect-flat]');
  ok(await flat.inputValue() === '2', 'Flat below starts at 2');
  await flat.fill('60'); await flat.press('Enter'); await settle();
  a = await areas();
  ok(a.flat === 40000 && a.n === 0 && a.total === 40000, 'above the sides slope (50 %) everything is Flat', a);
  ok(which(await pixel(0, 60), bg)[0] === 'flat', 'the north side is gray');
  await shot('02-all-flat.png');
  await flat.fill('abc'); await flat.press('Enter'); await settle();
  ok(await flat.inputValue() === '60', 'a wrong entry keeps the old limit');
  await flat.fill('2'); await flat.press('Enter'); await settle();
  ok((await areas()).n === 9600, 'back to 2');

  console.log('\nElevation bands or Aspect');
  await tick('bands');
  ok(await box('bands').isChecked() && !(await box('aspect').isChecked()) && await page.locator('[data-aspect-legend]').count() === 0 && /–/.test(await page.textContent('[data-legend]')), 'ticking bands unticks Aspect and shows the bands legend');
  await tick('aspect');
  ok(!(await box('bands').isChecked()) && await box('aspect').isChecked() && (await areas()).n === 9600, 'ticking Aspect unticks bands');
  for (const k of ['contours', 'slopes', 'triangles']) await tick(k);
  ok(which(await pixel(33, 71), bg)[0] === 'n', 'contours, arrows and triangles draw over the fill');
  await shot('03-over-fill.png');
  for (const k of ['contours', 'slopes', 'triangles']) await tick(k, false);
  await tick('aspect', false);
  ok(await page.locator('[data-legend]').isHidden() && Math.hypot(...(await pixel(0, 60)).map((v, i) => v - bg[i])) < 8, 'unticked: no legend, no fill');
  await tick('aspect');
  ok((await areas()).total === 40000 && await page.locator('[data-legend]').isVisible(), 'ticked again: legend and fill back');

  console.log('\nSave CSV');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-aspect-csv]')]);
  const file = path.join(SHOTS, 'aspect.csv'); await dl.saveAs(file);
  const csv = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n');
  ok(/-aspect\.csv$/.test(dl.suggestedFilename()) && csv[0] === 'Direction,Area (sq ft),Percent' && csv.length === 10 && csv[1] === 'North,9600.000,24.000' && csv[9] === 'Flat,1600.000,4.000', 'CSV: direction, area in sq ft, percent', { name: dl.suggestedFilename(), csv });

  console.log('\nsave and open');
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(/"aspect":true/.test(json), 'the project file keeps Aspect');
  await tick('bands');
  const withBands = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await tick('aspect');
  await E((t) => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.openText(t, 'bands.civilcraft'); }, withBands);
  await page.waitForTimeout(800);
  ok(await box('bands').isChecked() && !(await box('aspect').isChecked()), 'a project saved with bands on opens with bands on');
  await E((t) => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.openText(t, 'aspect.civilcraft'); }, json);
  await page.waitForTimeout(800);
  ok(await box('aspect').isChecked() && (await areas()).n === 9600, 'a project saved with Aspect on opens with it on');

  console.log('\nturned 45 degrees, state plane coordinates');
  await load(45, 6250000, 2150000);
  if (!(await box('aspect').isChecked())) await tick('aspect');
  a = await areas();
  ok(['ne', 'se', 'sw', 'nw'].every((k) => a[k] === 9600) && ['n', 'e', 's', 'w'].every((k) => a[k] === 0) && a.flat === 1600, 'areas move to NE, SE, SW, NW', a);
  const t45 = {};
  for (const [k, x, y] of [['ne', 1, 1], ['se', 1, -1], ['sw', -1, -1], ['nw', -1, 1]]) t45[k] = which(await pixel(6250000 + 42 * x, 2150000 + 42 * y), bg);
  ok(Object.entries(t45).every(([k, [got, d]]) => got === k && d < 12), 'the four diagonal colors on the canvas', t45);
  await shot('04-turned-45.png');

  console.log('\nthe proposed surface');
  await load(0, 0, 0);
  console.log('  note document scroll before proposed ' + await scroll());
  await E(() => { const p = window.civilcraft.project; p.change('Pad', (s) => s.pads.push({ id: 'p1', name: 'Bench', pts: [{ x: -8, y: 40 }, { x: 8, y: 40 }, { x: 8, y: 55 }, { x: -8, y: 55 }], z: 125, cut: 1, fill: 1 })); });
  await page.waitForTimeout(600);
  const eg = await areas();
  await page.selectOption('[data-show-surface]', 'fg'); await page.waitForTimeout(600); await settle();
  const fg = await areas();
  ok(fg.flat > eg.flat + 150 && fg.n < eg.n && Math.abs(fg.total - 40000) <= 2, 'the proposed surface: the pad is Flat, north smaller', { eg, fg });
  await shot('05-proposed.png');
  await page.selectOption('[data-show-surface]', 'eg'); await settle();
  ok((await areas()).n === 9600, 'back on the existing ground');

  console.log('\nhelp');
  const help = await E(async () => { const m = await import(new URL('help/help.js', document.querySelector('script[type="module"][src*="civilcraft.js"]')?.src || location.origin + '/assets/apps/civilcraft/dev/x').href); return JSON.stringify(m.default); });
  ok(/Show which way slopes face/.test(help), 'the help topic has the section');

  console.log('\nredraw time on a large surface');
  await E(() => {
    const p = window.civilcraft.project, pts = [];
    for (let j = 0, n = 1; j < 500; j++) for (let i = 0; i < 500; i++) pts.push({ n: String(n++), x: i * 4, y: j * 4, z: 100 + 30 * Math.sin(i / 40) * Math.cos(j / 55), d: 'GR' });
    p.setPoints(pts, 'large.csv');
  });
  await page.waitForTimeout(4000);
  await E(() => window.civilcraft.command('fit'));
  await page.waitForTimeout(2000);
  const redraw = () => E(async () => {
    const c = document.querySelector('[data-over]'), r = c.getBoundingClientRect(), times = [];
    const frame = () => new Promise((res) => requestAnimationFrame(() => res()));
    for (let i = 0; i < 8; i++) {
      await frame();
      const t0 = performance.now();
      c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaY: i % 2 ? 100 : -100 }));
      await frame(); await frame();
      document.querySelector('[data-base]').getContext('2d').getImageData(0, 0, 1, 1);   // wait for the canvas
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return Math.round(times[4]);
  });
  await tick('aspect', false); await page.waitForTimeout(1000);
  const off = await redraw();
  const t0 = Date.now(); await tick('aspect'); const first = Date.now() - t0;
  await page.waitForTimeout(1000);
  const on = await redraw();
  await tick('bands'); await page.waitForTimeout(1500);
  const bandsOn = await redraw();
  await tick('aspect'); await page.waitForTimeout(1000);
  console.log('  note for comparison, with Elevation bands on: ' + bandsOn + ' ms');
  const nT = await E(() => window.civilcraft.project.eg().surface.nT);
  console.log('  note ' + nT + ' triangles: median zoom redraw ' + off + ' ms with the fill off, ' + on + ' ms with it on; turning it on took ' + first + ' ms');
  ok(nT > 400000 && (await areas()).total > 3900000, 'the large surface is filled', { nT });
  await shot('06-large.png');
  // zoomed out the large fill is one picture; zoomed in past its detail only the pieces in view are filled: the colors are right in both
  const want = await E(() => { const s = window.civilcraft.project.eg().surface, c = s.aspects(2); let t = c.findIndex((v, i) => i > c.length / 2 && v !== 8); const n = s.tris; const x = (s.X[n[3 * t]] + s.X[n[3 * t + 1]] + s.X[n[3 * t + 2]]) / 3 + s.ox, y = (s.Y[n[3 * t]] + s.Y[n[3 * t + 1]] + s.Y[n[3 * t + 2]]) / 3 + s.oy; return { x, y, dir: ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'flat'][c[t]] }; });
  const zoomTo = (f) => E(([x, y, f]) => { const c = document.querySelector('[data-over]'); for (let i = 0; i < f; i++) { const p = window.civilcraft.toScreen(x, y); c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, deltaY: -240 })); } }, [want.x, want.y, f]);
  await tick('aspect', false); await page.waitForTimeout(500);
  const bg2 = await pixel(-60, -60);
  await tick('aspect'); await page.waitForTimeout(800);
  await zoomTo(16); await page.waitForTimeout(1200);
  const zoomed = which(await pixel(want.x, want.y), bg2);
  ok(zoomed[0] === want.dir && zoomed[1] < 30, 'zoomed in on one triangle of the large surface: its own color', { want, zoomed });
  await shot('07-large-zoomed.png');
  console.log('  note zoomed in: median redraw ' + await redraw() + ' ms');
  ok(!problems.length, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
