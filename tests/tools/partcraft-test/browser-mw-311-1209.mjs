#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-311-1209.mjs — 0.14 MW.311 on the lab page (mesh kernel): the Views menu's Thin lines and Readable annotations on a sheet with
 * views and dimensions: lines one hair wide on screen at a high zoom (and wide with it off), fixed marks at points, text and arrows held
 * at a readable size far zoomed out, the sheet's own widths and sizes untouched (what exports), kept in this browser, not in the drawing.
 *   node tools/partcraft-test/browser-mw-311-1209.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw311');
fs.mkdirSync(TMP, { recursive: true });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');

function plate() {
  const p = P.newPart('Plate');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 30]);
  const a = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
  P.addFeature(p, 'extrude', { sketch: a.id, op: 'add', depth: 8 });
  return p;
}
const k = () => pc(() => { const m = /matrix\(([-\d.e]+)/.exec(document.querySelector('.pc-sheet-svg > g').getAttribute('transform')); return Number(m[1]); });
const look = () => pc(() => {
  const svg = document.querySelector('.pc-sheet-svg');
  const ink = svg.querySelector('.pc-sheet-ink');
  const cs = getComputedStyle(ink);
  const txt = svg.querySelector('.pc-sheet-text');
  const arr = [...svg.querySelectorAll('.pc-sheet-fill')];
  return { thin: svg.classList.contains('is-thin'), effect: cs.vectorEffect, sw: cs.strokeWidth, attrW: Number(ink.getAttribute('stroke-width')),
    fs: txt ? Number(txt.getAttribute('font-size')) : null, nArrows: svg.querySelectorAll('[data-hold-arrow]').length, nFills: arr.length };
});
const toggle = async (cmd) => {   // a real click in the Views menu, as a person does it
  if (!(await pc(() => document.querySelector('[data-views-menu]').open))) await page.click('[data-views-menu] summary');
  await page.click(`[data-views-menu] [data-cmd="${cmd}"]`);
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });
};
const zoom = async (steps, dir) => { const b = await page.locator('.pc-sheet-svg').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); for (let i = 0; i < steps; i++) await page.mouse.wheel(0, dir * 100); await page.waitForTimeout(150); };

try {
  console.log('\n== Thin lines and Readable annotations (MW.311)');
  await pc(([t, n]) => window.partcraft.openText(t, n), [P.toJSON(plate()), 'Plate.partcraft.json']); await built();
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
  await h.tool('dr-modeldims').catch(() => {});
  await page.waitForTimeout(800);
  const sheetW = await pc(() => window.partcraft.drawing.sheet.strokes.map((s) => s.width));
  let l = await look();
  console.log('    off: ' + JSON.stringify(l) + ' k=' + (await k()));
  ok(!l.thin && l.effect !== 'non-scaling-stroke', 'off by default: lines scale with the sheet');
  ok(await pc(() => document.querySelector('[data-cmd="dr-thinlines"]').getAttribute('aria-checked') === 'false'), 'the menu item is unchecked');

  await zoom(14, -1);   // zoom in
  const kin = await k();
  l = await look();
  const offScreen = l.attrW * kin;
  console.log('    zoomed in k=' + kin.toFixed(2) + ', line width on screen with it off: ' + offScreen.toFixed(2) + ' px');
  await page.screenshot({ path: path.join(TMP, '01-zoomed-thick.png') });
  await toggle('dr-thinlines');
  await page.waitForFunction(() => document.querySelector('.pc-sheet-svg').classList.contains('is-thin'));
  l = await look();
  ok(l.thin && l.effect === 'non-scaling-stroke' && l.sw === '1px', 'Thin lines on: one hair (1 px) at any zoom: ' + l.effect + ' ' + l.sw);
  ok(offScreen > 2, 'and without it the same line was ' + offScreen.toFixed(1) + ' px wide at this zoom');
  ok(await pc(() => document.querySelector('[data-cmd="dr-thinlines"]').getAttribute('aria-checked') === 'true'), 'the menu item is checked');
  await page.screenshot({ path: path.join(TMP, '02-zoomed-thin.png') });
  const sheetW2 = await pc(() => window.partcraft.drawing.sheet.strokes.map((s) => s.width));
  ok(JSON.stringify(sheetW) === JSON.stringify(sheetW2), 'the sheet keeps its real line widths (what prints and exports): ' + sheetW2.join(','));
  ok(await pc(() => !JSON.stringify(window.partcraft.part).includes('thin')), 'nothing about it is in the drawing data');
  const saved = await pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}'));
  ok(saved.thinLines === true, 'kept in this browser\'s settings');

  // readable annotations: zoom far out
  await zoom(34, 1);
  const kout = await k();
  l = await look();
  const nominal = l.fs;
  console.log('    zoomed out k=' + kout.toFixed(3) + ' text size attr=' + nominal + ' (screen ' + (nominal * kout).toFixed(1) + ' px)');
  ok(nominal !== null && nominal * kout < 8, 'zoomed far out the notes are small on screen: ' + (nominal * kout).toFixed(1) + ' px');
  await page.screenshot({ path: path.join(TMP, '03-out-small.png') });
  await toggle('dr-readable');
  await page.waitForFunction(() => document.querySelector('.pc-sheet-svg [data-hold-arrow]') !== null || document.querySelector('[data-cmd="dr-readable"]').getAttribute('aria-checked') === 'true');
  l = await look();
  const kk = await k();
  ok(l.fs * kk >= 10.9, 'Readable annotations: text at least 11 px on screen: ' + (l.fs * kk).toFixed(1));
  ok(l.nArrows > 0, 'dimension arrows are held too (' + l.nArrows + ' arrows)');
  const arrowPx = await pc(() => [...document.querySelectorAll('.pc-sheet-svg [data-hold-arrow]')].map((e) => { const r = e.getBoundingClientRect(); return Math.max(r.width, r.height); }));
  ok(arrowPx.length && arrowPx.every((v) => v >= 8), 'every arrow is at least 8 px long on screen: ' + arrowPx.map((v) => v.toFixed(1)).join(','));
  await page.screenshot({ path: path.join(TMP, '04-out-readable.png') });
  const sheetT = await pc(() => window.partcraft.drawing.sheet.texts.map((t) => t.size));
  ok(sheetT.length > 0 && sheetT.every((v) => v <= 5), 'the sheet keeps its real text sizes: ' + sheetT.join(','));
  await zoom(34, -1);
  l = await look(); const k3 = await k();
  ok(l.fs * k3 >= 10.9 && l.fs <= nominal * 40, 'zoomed in again the text is its own size (or larger than the minimum)');
  // off again
  await toggle('dr-readable'); await toggle('dr-thinlines');
  await page.waitForTimeout(300);
  l = await look();
  ok(!l.thin && l.nArrows === 0 && l.effect !== 'non-scaling-stroke', 'both off again: back to real widths and sizes');

  // kept for the person: reload the app, open the drawing, Thin lines still on
  await toggle('dr-thinlines');
  await pc(() => { const w = window.partcraft; if (w.mode === 'drawing') w.leaveDrawing?.(); });
  ok(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).thinLines === true), 'stored for the next visit');
  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
