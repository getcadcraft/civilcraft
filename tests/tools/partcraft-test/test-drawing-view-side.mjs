#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-view-side.mjs — 0.16 MW.897: a view on the wrong side of the view it was taken from (drawing-view-side.js):
 * the four sides in third and first angle, a second generation, the kinds left out, Put it back, and nothing in the exports.
 *   node tools/partcraft-test/test-drawing-view-side.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);

const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const DM = await pc('drawing-model.js'), P = await pc('part.js'), K = await pc('kernel.js'), S = await pc('sketch.js');
const D = await pc('drawing.js'), DD = await pc('drawing-dims.js');
const { wrongSideViews, backPlace } = await pc('drawing-view-side.js');
const { sheetSvg } = await pc('drawing-svg.js'), { sheetDxf } = await pc('drawing-dxf.js');
const { solveSketch } = await pc('solver.js');

const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();
const box = P.newPart('Box'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
solveSketch(sk);
const s1 = P.addFeature(box, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
P.addFeature(box, 'extrude', { sketch: s1.id, depth: 20 });
const regen = K.regenerate(box, M);
const model = DD.dimModel(box, regen, []);
const build = (drawing) => D.composeSheet(D.meshViews(regen.mesh, { M, drawing }), { name: 'Box', date: new Date('2026-12-16T00:00:00Z'), drawing, model });
const base = () => ({ section: null, detail: null, notes: [], sheet: 'a1', scale: 1 });
const copy = (x) => JSON.parse(JSON.stringify(x));
const centre = (s, k) => [s.maps[k].x + s.maps[k].w / 2, s.maps[k].y + s.maps[k].h / 2];
const found = (d) => wrongSideViews(d, build(d));
const ids = (d) => found(d).map((f) => f.view).sort().join();

/** Every view held where the layout put it, Line up broken on `k`, its middle at `rel` from its parent's. */
function place(d, k, parent, rel) {
  const s = build(d), out = copy(d);
  for (const id of Object.keys(s.maps)) DM.setLayout(out, id, { at: centre(s, id) });
  const p = centre(s, parent);
  DM.setLayout(out, k, { at: [p[0] + rel[0], p[1] + rel[1]], free: true });
  return out;
}

// ---- third and first angle: what the layout itself does is never wrong
for (const projection of [undefined, 'first']) {
  const d = { ...base(), ...(projection ? { projection } : {}) };
  const made = {};
  for (const side of ['right', 'left', 'top', 'bottom']) made[side] = DM.addView(d, { type: 'proj', of: 'front', side });
  const k = projection ? -1 : 1, angle = projection || 'third';
  ok(found(d).length === 0, angle + ': a fresh layout has no finding: ' + JSON.stringify(found(d)));
  const dirs = { right: [1, 0], left: [-1, 0], top: [0, 1], bottom: [0, -1] };
  const words = { right: 'right', left: 'left', top: 'above', bottom: 'below' };
  const opposite = { right: 'left', left: 'right', above: 'below', below: 'above' };
  for (const [side, n] of Object.entries(dirs)) {
    const good = place(d, made[side], 'front', [n[0] * 250 * k, n[1] * 250 * k]);
    ok(!found(good).some((f) => f.view === made[side]), `${angle} ${side}: not lined up but on its own side`);
    const bad = place(d, made[side], 'front', [-n[0] * 250 * k, -n[1] * 250 * k]);
    const f = found(bad).find((q) => q.view === made[side]);
    ok(f && f.parent === 'front' && f.from === words[side] && f.angle === angle && f.side === (projection ? opposite[words[side]] : words[side]), `${angle} ${side}: on the other side: ${JSON.stringify(f)}`);
    const on = place(d, made[side], 'front', [0, 0]);
    ok(found(on).some((q) => q.view === made[side]), `${angle} ${side}: on the parent's middle is wrong too`);
  }
}

// ---- sheet 1's right and top views, and Put it back
for (const [k, rel] of [['right', [-200, 0]], ['top', [0, -150]]]) {
  const d = base();
  const bad = place(d, k, 'front', rel);
  const s = build(bad), f = wrongSideViews(bad, s).find((q) => q.view === k);
  ok(f && f.parent === 'front' && f.from === (k === 'right' ? 'right' : 'above'), k + ' view dragged over: ' + JSON.stringify(f));
  const b = backPlace(bad, s, f);
  ok(b && b.align === null && b.views.includes(k), 'its usual line up comes back');
  const fixed = copy(bad), c = centre(s, k);
  DM.setLayout(fixed, k, { at: [c[0] + b.move[0], c[1] + b.move[1]], align: null, free: null });
  const after = build(fixed);
  ok(wrongSideViews(fixed, after).length === 0 && after.maps[k].lined && DM.alignOf(fixed, k).axis === 'fold', k + ': put back, lined up, on the right side');
  // the mark is the screen's own: the sheet and the exports know nothing of it
  ok(sheetSvg(s) && !/sidewarn|side-warn/i.test(sheetSvg(s)) && !/sidewarn/i.test(JSON.stringify(s)) && !/belongs/.test(JSON.stringify(s) + sheetDxf(s)), 'nothing of the warning in the sheet, SVG or DXF');
  // a change of projection places the views again
  const turned = copy(bad); turned.projection = 'first';
  for (const id of Object.keys(turned.layout || {})) DM.setLayout(turned, id, { at: null });
  ok(found(turned).length === 0, k + ': no stale finding after the projection changes: ' + ids(turned));
}

// ---- a second generation: taken from the right view, on the wrong side of THAT view
{
  const d = base();
  const q = DM.addView(d, { type: 'proj', of: 'right', side: 'right' });
  ok(found(d).length === 0, 'second generation, fresh: ' + JSON.stringify(found(d)));
  const s = build(d), between = (centre(s, 'right')[0] - centre(s, 'front')[0]) / 2;
  const bad = place(d, q, 'right', [-between, 0]);
  const f = found(bad);
  ok(f.length === 1 && f[0].view === q && f[0].parent === 'right' && centre(build(bad), q)[0] > centre(build(bad), 'front')[0], 'found against its own parent, though right of the front view: ' + JSON.stringify(f));
}

// ---- added standard views: their parent is the front view, and only a place of their own counts
{
  const d = base();
  const left = DM.addView(d, { type: 'standard', std: 'left' });
  ok(found(d).length === 0, 'a left view the layout placed itself is left alone');
  const bad = place(d, left, 'front', [300, 0]);
  const s = build(bad), f = wrongSideViews(bad, s).find((q) => q.view === left);
  ok(f && f.from === 'left' && f.side === 'left', 'a standard left view on the right: ' + JSON.stringify(f));
  const b = backPlace(bad, s, f);
  ok(b.align?.to === 'front' && b.align.axis === 'h', 'put back level with the front view');
}

// ---- left out: section, detail, turned, isometric, back, a view on a face
{
  const d = base();
  d.detail = { of: 'front', at: [50, 10], r: 8, scale: 2 };
  const sec = DM.addView(d, { type: 'section', of: 'front', line: [[50, -5], [50, 25]] });
  const free = DM.addView(d, { type: 'standard', std: 'free', frame: { right: [1, 0, 0], up: [0, 1, 0], dir: [0, 0, 1] } });
  const iso = DM.addView(d, { type: 'standard', std: 'iso' });
  const back = DM.addView(d, { type: 'standard', std: 'back' });
  const face = DM.addView(d, { type: 'aux', face: { name: 'x', at: [0, 0, 0] } });
  const s = build(d), at = centre(s, 'front');
  const out = copy(d);
  for (const id of Object.keys(s.maps)) DM.setLayout(out, id, { at: centre(s, id) });
  for (const k of ['detail', 'iso', sec, free, iso, back, face]) if (s.maps[k]) DM.setLayout(out, k, { at: [at[0] - 200, at[1] - 100], free: true });
  ok(['detail', sec, free, iso, back].every((k) => s.maps[k]), 'the sheet has them: ' + Object.keys(s.maps));
  ok(found(out).length === 0, 'none of them warns: ' + JSON.stringify(found(out)));
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
