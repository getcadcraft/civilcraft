#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-draw-views.mjs — 0.12 ORS4.12 (lane draw-views): sheets and views of a PartCraft drawing. Geometry is checked
 * against values worked out by hand: section areas, an aligned section, an auxiliary view's true lengths, a broken-out
 * section, breaks and their sheet <-> model mapping, first angle, upright paper, several sheets in one PDF, moving and
 * lining up views, the saved model (round trip, tampering, old files), the flat pattern view, and (when the test-only
 * OpenCascade is here) the same recipes on the exact kernel.
 *   node tools/partcraft-test/test-ors4-draw-views.mjs   (or runDrawViewTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runDrawViewTests({ ok, section, M = null, oc = null }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const DM = await import(DEV + 'drawing-model.js'), MAP = await import(DEV + 'drawing-map.js'), DV = await import(DEV + 'drawing-views.js'), V = await import(DEV + 'vec.js'), G = await import(DEV + 'gdt.js');
  const I18N = await import(DEV + 'i18n.js');
  try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const area = (segs) => segs.reduce((s, g) => s + (g[0] * g[3] - g[2] * g[1]) / 2, 0);
  const len = (g) => Math.hypot(g[2] - g[0], g[3] - g[1]);
  const TMP = path.join(REPO, 'tmp/ors4-draw-views/node'); fs.mkdirSync(TMP, { recursive: true });
  const fresh = () => ({ section: null, detail: null, notes: [] });
  const date = new Date('2026-11-26T00:00:00Z');
  const compose = (data, drawing, more = {}) => D.composeSheet(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry, ...more });
  const sheetsOfData = (data, drawing, more = {}) => D.composeSheets(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry, ...more });
  const dataFor = (mesh, d) => D.meshViews(mesh, { M, section: d.section, drawing: d });
  const rect = (m) => [m.x, m.y, m.x + m.w, m.y + m.h];
  const apart = (maps) => { const l = Object.values(maps); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = rect(l[i]), b = rect(l[j]); if (a[0] < b[2] - 1e-6 && a[2] > b[0] + 1e-6 && a[1] < b[3] - 1e-6 && a[3] > b[1] + 1e-6) return l[i].id + ' over ' + l[j].id; } return ''; };

  // a 100 x 50 x 20 block (top plane: x 0…100, y 0…20, z −50…0) with a Ø6 hole along Y at x 30, z −20
  const block = () => {
    const part = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const a = S.newSketch(); S.addPoint(a, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
    return part;
  };
  const bp = block(), br = K.regenerate(bp, M);

  section('ORS4.12 drawings: fold bases and any number of sections and details');
  {
    const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-12);
    const top = DV.foldBasis(DV.STD_BASIS.front, [0, 1]), right = DV.foldBasis(DV.STD_BASIS.front, [1, 0]), left = DV.foldBasis(DV.STD_BASIS.front, [-1, 0]), bottom = DV.foldBasis(DV.STD_BASIS.front, [0, -1]);
    ok([[top, 'top'], [right, 'right'], [left, 'left'], [bottom, 'bottom']].every(([b, k]) => ['right', 'up', 'dir'].every((q) => same(b[q], DV.STD_BASIS[k][q]))), 'unfolding the front view up, right, left and down gives exactly the top, right, left and bottom views');
    const skew = DV.foldBasis(DV.STD_BASIS.top, [0.6, 0.8]);
    ok(V.len(V.sub(V.cross(skew.right, skew.up), skew.dir)) < 1e-12 && near(V.len(skew.right), 1, 1e-12) && near(V.dot(skew.right, skew.up), 0, 1e-12), 'an unfolded view along a slanted line is a right-handed orthonormal basis (no mirrored picture)');

    const d = fresh();
    const a = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [100, 20]] });   // through the hole's axis, looked at from the front
    const b = DM.addView(d, { type: 'section', of: 'top', line: [[30, 0], [30, 50]] });
    const c = DM.addView(d, { type: 'section', of: 'top', line: [[0, 40], [100, 40]] });
    const d1 = DM.addView(d, { type: 'detail', of: a, at: [30, 10], r: 6, scale: 4 });
    const d2 = DM.addView(d, { type: 'detail', of: 'front', at: [90, 10], r: 8, scale: 2 });
    const e = DM.addView(d, { type: 'section', of: a, line: [[60, -5], [60, 25]] });   // a section of a section
    const data = dataFor(br.mesh, d);
    ok(rel(area(data.views[a].cut), 1880, 1e-6), `section through the hole's axis: 100 × 20 − 6 × 20 = 1880 mm² (got ${area(data.views[a].cut).toFixed(4)})`);
    ok(rel(area(data.views[b].cut), 880, 1e-6), `a second section across it: 50 × 20 − 6 × 20 = 880 mm² (got ${area(data.views[b].cut).toFixed(4)})`);
    ok(rel(area(data.views[c].cut), 2000, 1e-6), `a third, past the hole: 2000 mm² (got ${area(data.views[c].cut).toFixed(4)})`);
    ok(rel(area(data.views[e].cut), 1000, 1e-6), `a section taken from a section view (square to it at x 60): 20 × 50 = 1000 mm² (got ${area(data.views[e].cut).toFixed(4)})`);
    ok(d.views.map((v) => v.letter).join('') === 'CDEFGH', `letters follow A and B in order: ${d.views.map((v) => v.letter).join(' ')}`);
    d.sheet = 'a1'; d.scale = 1;
    const sh = compose(data, d);
    ok([a, b, c, d1, d2, e].every((k) => sh.maps[k]) && !sh.omitted.length, `all six are placed on an A1 sheet (${sh.omitted.join(',') || 'none left out'})`);
    ok(!apart(sh.maps), 'no view lies over another ' + apart(sh.maps));
    ok(Object.values(sh.maps).every((m) => m.x >= 10 && m.y >= 10 && m.x + m.w <= sh.w - 10 && m.y + m.h <= sh.h - 10), 'every view is inside the border');
    const words = sh.texts.map((q) => q.text);
    ok(['Section C-C', 'Section D-D', 'Section E-E', 'Section H-H'].every((w) => words.some((x) => x.startsWith(w))) && words.some((x) => x.startsWith('Detail F')) && words.some((x) => x.startsWith('Detail G')), 'each is labeled with its letter');
    ok(words.filter((x) => x === 'C').length === 2 && words.filter((x) => x === 'D').length === 2, 'each cutting line has its letter at both arrows');
    // projected sections stay in line with their parent
    const o = (k) => sh.maps[k].toSheet(0, 0);
    const alongOnly = (k) => { const n = DV.foldSide(d, k), p = o(DM.addedView(d, k).of), q = o(k); return Math.abs((q[0] - p[0]) * n[1] - (q[1] - p[1]) * n[0]); };
    ok([a, b].every((k) => sh.maps[k].lined && alongOnly(k) < 1e-6), `sections with room are projected from their parent (off the line by ${alongOnly(a).toExponential(1)}, ${alongOnly(b).toExponential(1)} mm)`);
  }

  section('ORS4.12 drawings: aligned section');
  {
    // 100 × 100 × 10 plate about the origin, Ø10 holes at (−30, 0) and 30 mm out at 45°
    const part = P.newPart('Disc'), sk = S.newSketch(); S.addRect(sk, [-50, -50], [50, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const q = 30 * Math.SQRT1_2;
    const a = S.newSketch(); S.addPoint(a, -30, 0); S.addPoint(a, q, q);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 10, through: true });
    const r = K.regenerate(part, M);
    const d = fresh();
    const id = DM.addView(d, { type: 'section', of: 'top', line: [[-50, 0], [0, 0], [40 * Math.SQRT1_2, 40 * Math.SQRT1_2]] });
    const data = dataFor(r.mesh, d);
    const v = data.views[id];
    // first leg: 50 long to the edge; second leg: to the corner, 50·√2 along 45°; each less one Ø10 hole
    const want = (50 + 50 * Math.SQRT2) * 10 - 2 * 100;
    ok(v && rel(area(v.cut), want, 2e-4), `the two legs unfold into one cut of (50 + 50√2) × 10 − 2 × 100 = ${want.toFixed(2)} mm² (got ${v && area(v.cut).toFixed(2)})`);
    ok(v && near(v.box.u1 - v.box.u0, 50 + 50 * Math.SQRT2, 1e-3) && near(v.box.v1 - v.box.v0, 10, 1e-3), `the view is as wide as the two legs laid out: ${v && (v.box.u1 - v.box.u0).toFixed(4)} mm`);
    const sh = compose(data, d);
    ok(sh.maps[id]?.unfold === true && sh.strokes.some((x) => x.width === 0.7 && x.segs.length === 1), 'the sheet marks the view as unfolded and draws the bent cutting line');
  }

  section('ORS4.12 drawings: auxiliary view');
  {
    // a wedge: triangle (0,0) (40,0) (0,30) on the front plane, 20 deep; the sloped face is 50 × 20
    const part = P.newPart('Wedge'), sk = S.newSketch();
    const p0 = S.addPoint(sk, 0, 0), p1 = S.addPoint(sk, 40, 0), p2 = S.addPoint(sk, 0, 30);
    const id = (x) => (typeof x === 'object' ? x.id : x);
    S.addLine(sk, id(p0), id(p1)); S.addLine(sk, id(p1), id(p2)); S.addLine(sk, id(p2), id(p0));
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const r = K.regenerate(part, M);
    const d = fresh();
    const a = DM.addView(d, { type: 'aux', of: 'front', edge: [[40, 0], [0, 30]], flip: true });
    const n = DV.foldSide(d, a);
    ok(near(n[0], 0.6, 1e-12) && near(n[1], 0.8, 1e-12), `looked at from outside the sloped edge: (0.6, 0.8) (got ${n.map((x) => x.toFixed(3)).join(', ')})`);
    const data = dataFor(r.mesh, d);
    const lens = data.views[a].visible.map(len);
    ok(lens.filter((l) => near(l, 50, 1e-4)).length >= 2 && lens.filter((l) => near(l, 20, 1e-4)).length >= 2, `the sloped face shows true size, 50 × 20 (visible lengths ${[...new Set(lens.map((l) => l.toFixed(3)))].join(', ')})`);
    d.sheet = 'a1'; d.scale = 2;
    const sh = compose(data, d);
    const m = sh.maps[a], fm = sh.maps.front;
    const off = [m.toSheet(0, 0)[0] - fm.toSheet(0, 0)[0], m.toSheet(0, 0)[1] - fm.toSheet(0, 0)[1]];
    ok(m && near(off[0] * n[1] - off[1] * n[0], 0, 1e-6) && off[0] * n[0] + off[1] * n[1] > 0, `third angle: placed on the side it is seen from, in projection with the front view (${off.map((x) => x.toFixed(2)).join(', ')})`);
    // projection property: a model point has the same coordinate along the fold line in both views
    const pt = [13, 7, -4], e = [n[1], -n[0]], uf = fm.project(pt), ua = m.project(pt);
    ok(near(uf[0] * e[0] + uf[1] * e[1], ua[0] * e[0] + ua[1] * e[1], 1e-9), 'a model point projects along the same line in the parent and the auxiliary view');
    const ray = m.ray(ua[0], ua[1]), k = V.dot(V.sub(pt, ray.o), ray.d);
    ok(V.len(V.sub(V.add(ray.o, V.mul(ray.d, k)), pt)) < 1e-9, 'ray(u, v) is the model line through that point');
    d.projection = 'first';
    for (const k of ['top', 'right', 'iso']) DM.setLayout(d, k, { hidden: true });
    DM.setLayout(d, 'front', { at: [420, 300] });
    const s2 = compose(data, d), m2 = s2.maps[a], f2 = s2.maps.front;
    const off2 = [m2.toSheet(0, 0)[0] - f2.toSheet(0, 0)[0], m2.toSheet(0, 0)[1] - f2.toSheet(0, 0)[1]];
    ok(m2 && near(off2[0] * n[1] - off2[1] * n[0], 0, 1e-6) && off2[0] * n[0] + off2[1] * n[1] < 0, `first angle: the same picture on the opposite side (${off2.map((x) => x.toFixed(2)).join(', ')}${m2 && m2.lined ? '' : ' not lined up'})`);
  }

  section('ORS4.12 drawings: broken-out section');
  {
    const d = fresh();
    const b = DM.addBreakout(d, { of: 'front', at: [30, 10], r: 8, depth: -20 });
    const data = dataFor(br.mesh, d);
    const g = data.breakouts[b];
    // the opened disc (96 flats) less the strip of the Ø6 hole across it
    const disc = 96 / 2 * 64 * Math.sin(2 * Math.PI / 96), strip = 2 * (3 * Math.sqrt(55) + 64 * Math.asin(3 / 8));
    ok(g && rel(area(g.cut), disc - strip, 2e-3), `the cut face inside the circle is the disc less the hole's strip, ${(disc - strip).toFixed(2)} mm² (got ${g && area(g.cut).toFixed(2)})`);
    const plain = compose(D.meshViews(br.mesh, { M }), fresh()), sh = compose(data, d);
    ok(sh.strokes[2].segs.length > plain.strokes[2].segs.length + 140, 'the sheet draws the hatching and the ripple boundary on the front view');
    const f = sh.maps.front, c = f.toSheet(30, 10), rr = 7.5 * f.s;
    ok(!sh.strokes[1].segs.some((s) => Math.hypot((s[0] + s[2]) / 2 - c[0], (s[1] + s[3]) / 2 - c[1]) < rr), 'no hidden lines are left inside the opened circle');
    ok(sh.strokes[0].segs.some((s) => Math.hypot((s[0] + s[2]) / 2 - c[0], (s[1] + s[3]) / 2 - c[1]) < rr), 'the hole shows there as visible lines');
  }

  section('ORS4.12 drawings: break views and the sheet <-> model mapping');
  {
    const part = P.newPart('Bar'), sk = S.newSketch(); S.addRect(sk, [0, 0], [1000, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 30 });
    const r = K.regenerate(part, M);
    const d = fresh(); d.sheet = 'a4';
    const data = D.meshViews(r.mesh, { M });
    const before = compose(data, d);
    DM.addBreak(d, { of: 'front', axis: 'u', from: 200, to: 800 });
    const sh = compose(data, d), f = sh.maps.front, t = sh.maps.top;
    ok(sh.scale > before.scale, `shortened, the bar is drawn larger: ${D.scaleLabel(before.scale)} to ${D.scaleLabel(sh.scale)}`);
    ok(near(f.w, 400 * sh.scale + MAP.BREAK_GAP, 1e-9), `on paper the front view is (1000 − 600) × scale + ${MAP.BREAK_GAP} mm = ${f.w.toFixed(3)} mm`);
    ok(near(t.w, f.w, 1e-9) && near(t.x, f.x, 1e-9), 'the top view is broken at the same place and stays lined up');
    ok(sh.texts.some((q) => q.text === '1000'), 'the overall dimension still reads 1000, the true length');
    let worst = 0;
    for (const u of [0, 100, 200, 350, 500, 799, 800, 900, 1000]) for (const v of [0, 15, 30]) { const q = f.fromSheet(...f.toSheet(u, v)); worst = Math.max(worst, Math.abs(q[0] - u), Math.abs(q[1] - v)); }
    ok(worst < 1e-9, `fromSheet undoes toSheet everywhere, inside the break too (worst ${worst.toExponential(1)} mm)`);
    ok(f.hidden(500, 10) && !f.hidden(199, 10) && !f.hidden(801, 10), 'hidden() names the stretch left out');
    const parts = MAP.splitAtBreaks([[0, 0, 1000, 0], [500, 0, 500, 5], [1000, 3, 0, 3]], f.breaks);
    ok(parts.length === 4 && parts.every((g) => (g[0] <= 200 + 1e-9 && g[2] <= 200 + 1e-9) || (g[0] >= 800 - 1e-9 && g[2] >= 800 - 1e-9)), 'lines are cut at the break and what lies inside it is dropped');
    let refused = 0; for (const bad of [{ of: 'front', axis: 'u', from: 700, to: 900 }, { of: 'front', axis: 'u', from: 5, to: 5 }]) try { DM.addBreak(d, bad); } catch { refused++; }
    ok(refused === 2, 'an overlapping or empty break is refused');
    DM.addBreak(d, { of: 'front', axis: 'u', from: 850, to: 950 });
    const two = compose(data, d).maps.front;
    ok(near(two.w, 300 * two.s + 2 * MAP.BREAK_GAP, 1e-9), 'a second break shortens it again');
  }

  section('ORS4.12 drawings: first angle, upright paper, moving and lining up');
  {
    const data = D.meshViews(br.mesh, { M });
    const third = compose(data, fresh());
    const d = { ...fresh(), projection: 'first' };
    const sh = compose(data, d), f = sh.maps.front, t = sh.maps.top, r = sh.maps.right;
    ok(t.y + t.h < f.y && near(t.x, f.x, 1e-9), `first angle: the top view is below the front view and in line with it (top ends ${(t.y + t.h).toFixed(1)}, front starts ${f.y.toFixed(1)})`);
    ok(r.x + r.w < f.x && near(r.y, f.y, 1e-9), 'and the view from the right is to the left of the front view, level with it');
    ok(sh.texts.some((q) => /First-angle/.test(q.text)) && third.texts.some((q) => /Third-angle/.test(q.text)), 'the title block says which projection');
    ok(!apart(sh.maps) && !sh.omitted.length, 'nothing overlaps in first angle ' + apart(sh.maps));
    const p = compose(data, { ...fresh(), portrait: true, sheet: 'a3' });
    ok(p.w === 297 && p.h === 420 && p.portrait && !apart(p.maps) && ['front', 'top', 'right', 'iso'].every((k) => p.maps[k]), `an upright A3 is 297 × 420 mm with front, top, right and isometric on it ${apart(p.maps)} ${p.omitted.join(',')}`);
    for (const size of ['a4', 'a2', 'ansi-a']) { const q = compose(data, { ...fresh(), portrait: true, sheet: size }); ok(q.w < q.h && Object.values(q.maps).every((m) => m.x + m.w <= q.w - 10 + 1e-6 && m.y + m.h <= q.h - 10 + 1e-6) && !apart(q.maps), `upright ${size}: every view inside, none overlapping`); }
    // dragging: a projected view only moves along its projection line, and its parent takes it along
    const m1 = fresh();
    DM.setLayout(m1, 'top', { at: [third.maps.top.x + third.maps.top.w / 2 + 40, third.maps.top.y + third.maps.top.h / 2 + 25] });
    const s1 = compose(data, m1);
    ok(near(s1.maps.top.x, third.maps.top.x, 1e-9) && near(s1.maps.top.y, third.maps.top.y + 25, 1e-9), 'dragging the top view 40 right and 25 up moves it 25 up only: it stays over the front view');
    ok(near(s1.maps.front.x, third.maps.front.x, 1e-9) && near(s1.maps.iso.x, third.maps.iso.x, 1e-6), 'the other views do not move');
    const centre = (m) => [m.x + m.w / 2, m.y + m.h / 2];
    const m2 = fresh();
    for (const k of ['front', 'top', 'right']) DM.setLayout(m2, k, { at: centre(third.maps[k]) });
    DM.setLayout(m2, 'front', { at: [centre(third.maps.front)[0] + 30, centre(third.maps.front)[1] + 10] });
    const s2 = compose(data, m2);
    ok(near(s2.maps.top.x, third.maps.top.x + 30, 1e-9) && near(s2.maps.top.y, third.maps.top.y, 1e-9) && near(s2.maps.right.y, third.maps.right.y + 10, 1e-9) && near(s2.maps.right.x, third.maps.right.x, 1e-9), 'dragging the front view takes the top view along sideways and the right view up');
    DM.setLayout(m1, 'top', { free: true });
    ok(near(compose(data, m1).maps.top.x, third.maps.top.x + 40, 1e-9), 'with the alignment broken the top view goes where it is put');
    const m3 = fresh(); DM.setLayout(m3, 'iso', { align: { to: 'front', axis: 'h' } });
    const s3 = compose(data, m3);
    ok(near(centre(s3.maps.iso)[1], centre(s3.maps.front)[1], 1e-9), 'Level with: the isometric view is put on the front view\'s height');
    const m4 = fresh(); DM.setLayout(m4, 'iso', { scale: 0.5 });
    ok(compose(data, m4).maps.iso.s === 0.5 && compose(data, m4).texts.some((q) => q.text === 'Isometric (1:2)' || /\(1:2\)/.test(q.text)), 'a view can have its own scale, said under it');
    const m5 = fresh(); DM.removeView(m5, 'right');
    ok(!compose(data, m5).maps.right && compose(data, m5).maps.front, 'a main view can be removed');
    DM.showView(m5, 'right');
    ok(compose(data, m5).maps.right && !m5.layout, 'and brought back');
  }

  section('MW.1011 drawings: a typed scale');
  {
    const table = [['1:3', 1 / 3], ['3:1', 3], ['1/3', 1 / 3], ['0.3', 0.3], ['0,3', 0.3], ['3', 3], [' 1 : 2.54 ', 1 / 2.54], ['2,5:1', 2.5], ['100:1', 100], ['1:1000', 0.001]];
    ok(table.every(([text, v]) => near(DM.parseScale(text), v, 1e-12)), 'the forms a person types are read');
    ok(['abc', '0', '1:0', '2000', '', '1:', ':3', '-2', '1:3:4', '1e3', '1:2000'].every((x) => DM.parseScale(x) === null), 'nonsense, zero and out of range are not');
    ok(DM.validScale(1 / 3) && DM.validScale(3) && !DM.validScale(0) && !DM.validScale(-1) && !DM.validScale(101) && !DM.validScale(0.0009) && !DM.validScale(NaN) && !DM.validScale('1'), 'validScale keeps any number from 0.001 to 100');
    ok([10, 5, 2, 1, 0.5, 1 / 2.5, 1 / 25, 1 / 75, 1 / 1000].map(D.scaleLabel).join() === '10:1,5:1,2:1,1:1,1:2,1:2.5,1:25,1:75,1:1000', 'standard scales print as before');
    ok([1 / 3, 1 / 2.54, 2.5, 0.3, 1.25, 1 / 1.25].map(D.scaleLabel).join() === '1:3,1:2.54,2.5:1,1:3.333,1.25:1,1:1.25', 'a typed scale prints as typed');
    const part = block();
    part.drawing = { section: null, detail: null, notes: [], scale: 1 / 2.54, layout: { front: { scale: 1 / 3 } } };
    const text = P.toJSON(part), back = P.readPart(text).drawing;
    ok(P.fileVersion(part) === 137 && back.scale === 1 / 2.54 && back.layout.front.scale === 1 / 3, 'kept through save and open, in a version 137 file');
    const sh = compose(dataFor(br.mesh, back), back);
    ok(near(sh.maps.front.s, 1 / 3, 1e-12) && near(sh.maps.top.s, 1 / 2.54, 1e-12) && sh.texts.some((q) => /\(1:3\)/.test(q.text)) && sh.texts.some((q) => q.text === '1:2.54'), 'the view is a third of full size, said under it; the rest and the title block say 1:2.54');
  }

  section('ORS4.12 drawings: several sheets, copy and move, one PDF');
  {
    const d = fresh(); d.section = { of: 'front', at: -20 };
    const s2 = DM.addSheet(d, { size: 'a4', portrait: true });
    const s3 = DM.addSheet(d, { size: 'ansi-b' });
    const back = DM.addView(d, { type: 'standard', std: 'back' }, s2);
    const copy = DM.copyView(d, 'section', s3);
    const frontCopy = DM.copyView(d, 'front', s3);
    DM.moveToSheet(d, 'iso', s2);
    d.notes = [G.newAnnotation('datum', { id: 'g1', view: back, at: [-50, 10] })];
    const data = dataFor(br.mesh, d);
    const sheets = sheetsOfData(data, d);
    ok(sheets.length === 3 && sheets.map((q) => q.sheetId).join() === 's1,s2,s3', 'three sheets');
    ok(!sheets[0].maps.iso && sheets[1].maps.iso && sheets[1].maps[back] && sheets[0].maps.front && sheets[0].maps.section, 'the isometric view moved to sheet 2; sheet 1 keeps the rest');
    ok(sheets[2].maps[copy] && sheets[2].maps[frontCopy] && rel(area(data.views[copy].cut), area(data.views.section.cut), 1e-9), `Section A-A and the front view copied to sheet 3, the copy cut the same (${area(data.views[copy].cut).toFixed(2)} mm²)`);
    ok(sheets[1].notes.some((n) => n.id === 'g1' && n.box) && !sheets[0].notes.length, 'a datum on the back view is drawn on that view\'s sheet only');
    ok(sheets.every((q, i) => q.texts.some((x) => x.text === `${i + 1} of 3`)), 'each title block says which sheet of three');
    const pdf = await D.toPdf(sheets);
    const f = path.join(TMP, 'three-sheets.pdf'); fs.writeFileSync(f, pdf.bytes);
    const info = spawnSync('pdfinfo', ['-f', '1', '-l', '3', f], { encoding: 'utf8' });
    if (info.error) console.log('  skip pdfinfo not installed');
    else {
      ok(/Pages:\s+3/.test(info.stdout) && /Page\s+1 size:\s+1190\.55 x 841\.89/.test(info.stdout) && /Page\s+2 size:\s+595\.276 x 841\.89/.test(info.stdout) && /Page\s+3 size:\s+1224 x 792/.test(info.stdout) && !/Error/.test(info.stderr), 'pdfinfo: three pages, A3 landscape, A4 portrait and ANSI B');
      const two = spawnSync('pdftotext', ['-f', '2', '-l', '2', '-layout', f, '-'], { encoding: 'utf8' }).stdout;
      ok(/Back view/.test(two) && /2 of 3/.test(two) && !/Section A-A/.test(two), 'pdftotext: page 2 holds the back view and says 2 of 3');
    }
    ok(DM.addedView(d, copy).letter === 'A' && sheets[0].texts.filter((q) => q.text === 'A').length === 2, 'a copied section keeps its letter and its cutting line is drawn once');
    const moved = DM.removeSheet(d, s2);
    ok(moved === 2 && sheetsOfData(data, d).length === 2 && sheetsOfData(data, d)[0].maps[back], 'deleting a sheet brings its views back to sheet 1');
    const parent = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [100, 20]] }), child = DM.addView(d, { type: 'detail', of: parent, at: [30, 10], r: 5, scale: 2 });
    d.notes.push(G.newAnnotation('finish', { id: 'g2', view: child, at: [30, 10] }));
    const gone = DM.removeView(d, parent);
    ok(gone.includes(child) && !DM.addedView(d, child) && !d.notes.some((n) => n.id === 'g2'), 'deleting a view takes the views made from it and their notes');
    const again = DM.addView(d, { type: 'standard', std: 'left' });
    ok(again !== parent && again !== child, `ids are not used again (${parent}, ${child} then ${again})`);
  }

  section('ORS4.12 drawings: the part file');
  {
    const part = block();
    part.drawing = { section: { of: 'front' }, detail: { of: 'section', at: [30, 10], r: 8, scale: 2 }, notes: [] };
    const old = P.toJSON(part);
    ok(P.fileVersion(part) === 2 && JSON.stringify(P.readPart(old).drawing) === JSON.stringify(part.drawing), 'a drawing from before reads back unchanged and the file stays version 2');
    const d = part.drawing;
    d.projection = 'first'; d.portrait = true; d.scale = 0.5;
    const s2 = DM.addSheet(d, { size: 'a2', name: 'Details' });
    const a = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [50, 20], [80, 40]] }, s2);
    DM.addView(d, { type: 'aux', of: a, edge: [[0, 0], [10, 10]], flip: true });
    DM.addView(d, { type: 'flat' });
    DM.addBreak(d, { of: 'front', axis: 'u', from: 40, to: 60 });
    DM.addBreakout(d, { of: 'top', at: [70, 25], r: 9 });
    DM.setLayout(d, 'iso', { sheet: s2, at: [100, 120], scale: 0.2, align: { to: a, axis: 'v' } });
    d.notes = [G.newAnnotation('datum', { id: 'g1', view: a, at: [1, 2] })];
    const text = P.toJSON(part), back = P.readPart(text).drawing;
    ok(JSON.parse(text).version === 3 && JSON.stringify(back) === JSON.stringify(P.readPart(P.toJSON(P.readPart(text))).drawing), 'a drawing with sheets and views is version 3 and survives save, open, save');
    const key = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
    ok(['projection', 'portrait', 'scale', 'sheets', 'views', 'breaks', 'breakouts', 'layout', 'nextId', 'notes'].every((k) => key(back[k]) === key(d[k])), 'every field comes back as written');
    const refused = (fn) => { const j = JSON.parse(text); fn(j.drawing); try { P.readPart(JSON.stringify(j)); return false; } catch { return true; } };
    const bad = [
      (x) => { x.views[0].of = 'v99'; }, (x) => { x.views[0].of = x.views[1].id; }, (x) => { x.views[0].line = [[0, 0], [0, 0]]; }, (x) => { x.views[1].id = x.views[0].id; }, (x) => { x.views[0].type = 'pictorial'; },
      (x) => { x.sheets[0].id = 's1'; }, (x) => { x.sheets[0].size = 'b5'; }, (x) => { x.scale = 0; }, (x) => { x.scale = -2; }, (x) => { x.scale = 1000; }, (x) => { x.scale = '1:3'; }, (x) => { x.projection = 'second'; }, (x) => { x.breaks[0].to = x.breaks[0].from; },
      (x) => { x.breakouts[0].r = -1; }, (x) => { x.layout.iso.at = [1, 'x']; }, (x) => { x.layout.iso.sheet = 's9'; }, (x) => { x.layout.nothing = {}; }, (x) => { x.layout.iso.align = { to: 'iso', axis: 'h' }; },
      (x) => { x.views[0].letter = '<b>'; }, (x) => { x.nextId = -1; }, (x) => { x.views = 'x'; }, (x) => { x.notes[0].view = 'x1'; },
    ];
    const n = bad.filter(refused).length;
    ok(n === bad.length, `${n} of ${bad.length} damaged drawings are refused`);
    const S2 = await import(DEV + 'script.js');
    const scripted = S2.toScript ? S2.toScript(part) : null;
    if (scripted) ok(/drawing json /.test(typeof scripted === 'string' ? scripted : scripted.text), 'the part\'s script text carries the drawing');
  }

  section('ORS4.12 drawings: flat pattern view');
  {
    const flat = { kind: 'plate', segs: [{ type: 'line', a: [0, 0], b: [120, 0] }, { type: 'line', a: [120, 0], b: [120, 60] }, { type: 'line', a: [120, 60], b: [0, 60] }, { type: 'line', a: [0, 60], b: [0, 0] }, { type: 'circle', c: [20, 30], r: 5 }, { type: 'arc', c: [100, 30], r: 5, a0: 0, a1: 180 }, { type: 'poly', pts: [[40, 10], [45, 12], [50, 10]] }], bends: [{ a: [80, 0], b: [80, 60], angle: 90, r: 2, up: true, name: 'x' }], box: { x0: 0, y0: 0, x1: 120, y1: 60 }, area: 7200, notes: [] };
    const d = fresh(); const id = DM.addView(d, { type: 'flat' });
    const data = D.meshViews(br.mesh, { M, drawing: d });
    data.flat = flat;
    const sh = compose(data, d), m = sh.maps[id];
    ok(m && near(m.w, 120 * m.s, 1e-9) && near(m.h, 60 * m.s, 1e-9) && m.basis === null && m.project([0, 0, 0]) === null, 'the flat pattern is a view 120 × 60 at its scale, with no model projection');
    ok(sh.texts.some((q) => q.text.startsWith('Flat pattern 120 × 60')) && sh.texts.some((q) => /UP 90/.test(q.text) && /R2/.test(q.text) && Math.abs(q.rot) === 90), 'labeled with its size; the bend line is noted UP 90° R2 along it');
    ok(sh.strokes[3].segs.some((s) => near(s[0], m.toSheet(80, 0)[0], 1e-9) && near(s[2], m.toSheet(80, 60)[0], 1e-9)), 'the bend line is a chain line');
    const none = compose(D.meshViews(br.mesh, { M, drawing: d }), d);
    ok(!none.maps[id] && none.omitted.includes(id), 'without a flat pattern (no exact kernel) the view is reported, not faked');
  }

  // ---------------------------------------------------------------- 0.14 MW.193
  const SH = await import(DEV + 'drawing-shapes2d.js');
  // a 100 x 60 x 10 plate (top view u = x, v = -z; y 0…10): Ø8 through holes at (20, 15) and (80, 45), a pocket x 40…60,
  // v 20…40, 6 deep (floor at y 4)
  const plate = (hole = [20, 15]) => {
    const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const h = S.newSketch(); S.addPoint(h, ...hole); S.addPoint(h, 80, 45);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: h });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 8, through: true });
    const q = S.newSketch(); S.addRect(q, [40, 20], [60, 40]);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: q });
    P.addFeature(part, 'extrude', { sketch: s3.id, depth: 6, op: 'cut', end: 'blind' });
    return part;
  };
  const pm = K.regenerate(plate(), M).mesh;
  const hatched = (cut) => D.hatch(cut, 0.01).reduce((s, g) => s + len(g), 0) * 0.01;
  const onStep = (segs, u) => segs.filter((g) => Math.abs(g[0] - u) < 1e-3 && Math.abs(g[2] - u) < 1e-3);
  const through = [[-5, 15], [50, 15], [50, 45], [105, 45]];

  section('MW.193 drawings: stepped section');
  {
    const d = fresh();
    const a = DM.addView(d, { type: 'section', of: 'top', line: through });
    const straight = DM.addView(d, { type: 'section', of: 'top', line: [[-5, 30], [105, 30]] });
    const inPocket = DM.addView(d, { type: 'section', of: 'top', line: [[-5, 25], [50, 25], [50, 35], [105, 35]] });
    const half = DM.addView(d, { type: 'section', of: 'top', line: [[-5, 30], [50, 30], [50, 45], [105, 45]] });
    const data = dataFor(pm, d), v = data.views[a];
    ok(v && rel(area(v.cut), 840, 1e-6) && rel(hatched(v.cut), 840, 2e-3), `through both holes: 2 x (50 x 10 - 8 x 10) = 840 mm² cut and hatched (got ${v && area(v.cut).toFixed(3)}, ${v && hatched(v.cut).toFixed(1)})`);
    ok(v && near(v.box.u1 - v.box.u0, 100, 1e-4) && near(v.box.v1 - v.box.v0, 10, 1e-4), `the two pieces lie side by side, 100 wide and 10 high (${v && (v.box.u1 - v.box.u0).toFixed(4)})`);
    const gaps = (u) => v.cut.some((g) => near(g[0], u, 1e-4) && near(g[2], u, 1e-4));
    ok(v && [16, 24, 76, 84].every(gaps), 'both holes are cut (their walls at u 16, 24, 76, 84)');
    ok(v && !onStep(v.visible, 50).length && !onStep(v.cut, 50).length, 'no line is drawn at the step');
    ok(rel(area(data.views[straight].cut), 880, 1e-6) && rel(hatched(data.views[straight].cut), 880, 2e-3), `a straight section through the pocket hatches only material: 1000 - 20 x 6 = 880 mm² (got ${hatched(data.views[straight].cut).toFixed(1)})`);
    const w = data.views[inPocket];
    ok(w && rel(area(w.cut), 880, 1e-6) && !onStep(w.visible, 50).length && !onStep(w.cut, 50).length, `a step inside the pocket: 880 mm², and no line across the pocket where the pieces meet (${w && area(w.cut).toFixed(3)}, ${w && onStep(w.visible, 50).length + onStep(w.cut, 50).length})`);
    const h = data.views[half];
    ok(h && rel(area(h.cut), 860, 1e-6) && onStep(h.cut, 50).length > 0, `a step where one leg is open and the next solid keeps the edge of the material: 440 + 420 = 860 mm² (${h && area(h.cut).toFixed(3)})`);
    d.sheet = 'a1'; d.scale = 1;
    const sh = compose(data, d);
    ok(sh.maps[a]?.lined && !sh.maps[a].unfold, 'the view is in projection with the top view and is not an unfolded one');
    const only = fresh(); only.sheet = 'a1'; only.scale = 1;
    const one = DM.addView(only, { type: 'section', of: 'top', line: through });
    const s2 = compose(dataFor(pm, only), only), thick = s2.strokes.filter((x) => x.width === 0.7 && x.segs.length === 1);
    ok(thick.length === 6 && s2.texts.filter((q) => q.text === DM.addedView(only, one).letter).length === 2 && s2.fills.length >= 2, `the cutting line: thick strokes at both ends and both corners (${thick.length}), the letter at both ends`);

    // a slanted stepped line through solid only: 15 degrees
    const e = [Math.cos(Math.PI / 12), Math.sin(Math.PI / 12)], n = [-e[1], e[0]];
    const p0 = [-5, 44], p1 = [p0[0] + e[0] * 40 / e[0], p0[1] + e[1] * 40 / e[0]], p2 = [p1[0] - n[0] * 15, p1[1] - n[1] * 15], t = (105 - p2[0]) / e[0], p3 = [p2[0] + e[0] * t, p2[1] + e[1] * t];
    const slant = [p0, p1, p2, p3].map((q) => q.map((x) => Math.round(x * 1000) / 1000));
    const ds = fresh(), sid = DM.addView(ds, { type: 'section', of: 'top', line: slant });
    const sv = dataFor(pm, ds).views[sid], want = 10 * (p1[0] + (100 - p2[0])) / e[0];
    ok(SH.steppedOk(slant) && sv && rel(area(sv.cut), want, 2e-4), `a slanted stepped line (points to 0.001 mm): ${want.toFixed(2)} mm² (got ${sv && area(sv.cut).toFixed(2)})`);

    // the hole moves in the part: the section follows
    const d2 = fresh(), id2 = DM.addView(d2, { type: 'section', of: 'top', line: through });
    const moved = dataFor(K.regenerate(plate([30, 15]), M).mesh, d2).views[id2];
    ok(moved && [26, 34].every((u) => moved.cut.some((g) => near(g[0], u, 1e-4) && near(g[2], u, 1e-4))) && rel(area(moved.cut), 840, 1e-6), 'the first hole moved to x 30: the section follows (walls at 26 and 34)');

    ok(!SH.steppedOk([[0, 0], [10, 0], [12, 5], [20, 5]]) && !SH.steppedOk([[0, 0], [10, 0], [10, 5], [5, 5]]) && !SH.steppedOk([[0, 0], [10, 0], [10, 5]]), 'a step not square, a leg running back and an odd number of points are not a stepped line');
    // steps at places a mouse click gives, where the solid union can leave the two touching faces apart
    for (const x of [49.995, 33.337, 12.0007, 71.4287]) {
      const dm = fresh(), mid = DM.addView(dm, { type: 'section', of: 'top', line: [[-2.502, 14.993], [x, 14.993], [x, 44.991], [102.492, 44.991]] });
      const mv = dataFor(pm, dm).views[mid], on = [...mv.visible, ...mv.cut].filter((g) => Math.abs(g[0] - x) < 2e-3 && Math.abs(g[2] - x) < 2e-3);
      ok(!on.length, `step at x ${x}: no line there (${on.length})`);
    }
    const j = SH.joinAtSteps([[5, 0, 5, 10], [5, 6, 5, 0]], { axis: [1, 0], at: [5] }, 1e-4);
    ok(j.length === 1 && near(Math.abs(j[0][3] - j[0][1]), 4) && near(j[0][1], 6) && near(j[0][3], 10), 'where one side is taller, only what has material on one side is left');
    const q = SH.snapStep([[0, 0], [10, 0]], [12, 5]), r = SH.snapStep([[0, 0], [10, 0], [10, 5]], [20, 6]);
    ok(near(q.p[0], 10) && near(q.p[1], 5) && near(q.moved, 2) && near(r.p[0], 20) && near(r.p[1], 5) && SH.snapStep([[0, 0], [10, 0], [10, 5]], [8, 5]).back, 'clicks are moved square or parallel; a click back is told apart');
  }

  section('MW.193 drawings: broken-out rectangle and outline');
  {
    const d = fresh();
    const rk = DM.addBreakout(d, { of: 'top', at: [0, 0], r: 1, shape: 'rect', pts: [[65, 45], [35, 15]], depth: 5 });
    const g = dataFor(pm, d).breakouts[rk];
    ok(g && rel(area(g.cut), 30 * 30 - 20 * 20, 1e-6), `a 30 x 30 window down to 5 mm over the 20 x 20 pocket: 500 mm² of cut face (got ${g && area(g.cut).toFixed(3)})`);
    ok(g && g.visible.some((s) => near(len(s), 20, 1e-4)), 'the pocket shows inside the window');
    const b = d.breakouts[0];
    ok(near(b.at[0], 50) && near(b.at[1], 30) && near(b.r, Math.hypot(30, 30) / 2, 1e-3), 'the round that older readers use lies round the rectangle');
    const sh = compose(dataFor(pm, d), d), m = sh.maps.top;
    const edge = (u0, v0, u1, v1) => { const p = m.toSheet(u0, v0), q = m.toSheet(u1, v1); return sh.strokes[2].segs.some((s) => near(s[0], p[0]) && near(s[1], p[1]) && near(s[2], q[0]) && near(s[3], q[1])); };
    ok(edge(35, 15, 65, 15) && edge(65, 15, 65, 45), 'the boundary drawn is the rectangle itself, thin, with no ripple');

    const pts = [[30, 30], [45, 12], [66, 18], [70, 42], [48, 50]];
    for (const smooth of [false, true]) {
      const dd = fresh(), k = DM.addBreakout(dd, { of: 'top', shape: 'outline', pts, smooth, depth: 5 });
      const poly = SH.outlinePoly(dd.breakouts[0]), want = SH.polyArea(poly) - 400, got = dataFor(pm, dd).breakouts[k];
      ok(poly.length === (smooth ? 5 * SH.SMOOTH_STEPS : 5) && got && rel(area(got.cut), want, 1e-4), `${smooth ? 'a smooth' : 'a five-corner'} window: its area less the pocket = ${want.toFixed(2)} mm² (got ${got && area(got.cut).toFixed(2)})`);
      ok(pts.every((p) => poly.some((q) => near(q[0], p[0]) && near(q[1], p[1]))), 'the boundary runs through every clicked corner');
    }
    const clip = SH.clipToPoly([[0, 5, 20, 5]], [[5, 0], [15, 0], [15, 10], [5, 10]], true), out = SH.clipToPoly([[0, 5, 20, 5]], [[5, 0], [15, 0], [15, 10], [5, 10]], false);
    ok(clip.length === 1 && near(clip[0][0], 5) && near(clip[0][2], 15) && out.length === 2 && near(out[0][2], 5) && near(out[1][0], 15), 'lines are clipped to the window and outside it');
    let refused = 0;
    for (const bad of [{ shape: 'outline', pts: [[0, 0], [10, 10], [10, 0], [0, 10]] }, { shape: 'rect', pts: [[0, 0], [0, 10]] }]) { try { DM.addBreakout(fresh(), { of: 'top', ...bad }); } catch { refused++; } }
    ok(refused === 2, 'an outline that crosses itself and an empty rectangle are refused');
  }

  section('MW.193 drawings: auxiliary view on a face');
  {
    // a wedge with a face sloped at 30 degrees: 40 along x, 40·tan30 high, 20 deep
    const wedge = (high) => {
      const part = P.newPart('Wedge'), sk = S.newSketch();
      const p0 = S.addPoint(sk, 0, 0), p1 = S.addPoint(sk, 40, 0), p2 = S.addPoint(sk, 0, high);
      const id = (x) => (typeof x === 'object' ? x.id : x);
      S.addLine(sk, id(p0), id(p1)); S.addLine(sk, id(p1), id(p2)); S.addLine(sk, id(p2), id(p0));
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      return K.regenerate(part, M);
    };
    const high = 40 * Math.tan(Math.PI / 6), r = wedge(high), slope = Math.hypot(40, high);
    const f = r.faces.find((q) => q.type === 'plane' && q.n[0] > 0.1 && q.n[1] > 0.1);
    const d = fresh(), a = DM.addView(d, { type: 'aux', face: { name: f.name, at: [...f.at] } });
    ok(DM.alignOf(d, a) === null && DV.foldSide(d, a) === null, 'it has no parent view and is not lined up');
    const data = D.meshViews(r.mesh, { M, drawing: d, faces: r.faces }), v = data.views[a];
    const dir = v?.basis.dir, up = v?.basis.up;
    ok(v && near(dir[0], Math.sin(Math.PI / 6), 1e-6) && near(dir[1], Math.cos(Math.PI / 6), 1e-6) && up[1] > 0 && V.len(V.sub(V.cross(v.basis.right, up), dir)) < 1e-9, `looks square to the face, up kept up (${dir && dir.map((x) => x.toFixed(4)).join(', ')})`);
    const lens = (q) => q.visible.map(len);
    ok(v && lens(v).some((l) => near(l, slope, 1e-4)) && lens(v).some((l) => near(l, 20, 1e-4)), `the face shows true shape: ${slope.toFixed(4)} x 20 (${v && [...new Set(lens(v).map((l) => l.toFixed(3)))].join(', ')})`);
    const r2 = wedge(40), v2 = D.meshViews(r2.mesh, { M, drawing: d, faces: r2.faces }).views[a];
    ok(v2 && lens(v2).some((l) => near(l, 40 * Math.SQRT2, 1e-4)), 'the part changes: the view follows the face');
    const gone = D.meshViews(r.mesh, { M, drawing: d, faces: r.faces.filter((q) => q.name !== f.name) });
    ok(!gone.views[a] && gone.missing.includes(a), 'the face is gone: the view is listed as not made');
    const sh = compose(data, d);
    const fm = sh.maps.front, m = sh.maps[a];
    ok(m && !m.lined && sh.texts.some((q) => q.text.startsWith('View on face C')) && !apart(sh.maps), `on the sheet by itself, named View on face C (${m && Math.hypot(m.x - fm.x, m.y - fm.y).toFixed(0)} mm from the front view)`);
  }

  section('MW.193 drawings: the part file');
  {
    const part = plate();
    part.drawing = { section: null, detail: null, notes: [] };
    const d = part.drawing;
    DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [50, 20], [80, 40]] });
    DM.addBreakout(d, { of: 'top', at: [70, 25], r: 9 });
    ok(P.fileVersion(part) === 3 && P.readPart(P.toJSON(part)).drawing.breakouts[0].shape === undefined, 'a drawing with the older views keeps its file version, and a round window has no shape');
    DM.addView(d, { type: 'section', of: 'top', line: through });
    const f = DM.addView(d, { type: 'aux', face: { name: 'f2.end', at: [50, 10, -30] } });
    DM.addBreakout(d, { of: 'top', shape: 'rect', pts: [[35, 15], [65, 45]], depth: 5 });
    DM.addBreakout(d, { of: 'front', shape: 'outline', pts: [[10, 1], [30, 2], [20, 8]], smooth: true });
    DM.copyView(d, 'top');
    const text = P.toJSON(part), back = P.readPart(text).drawing;
    const key = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
    ok(JSON.parse(text).version === 26 && key(back.views) === key(d.views) && key(back.breakouts) === key(d.breakouts), `stepped section, view on a face and both windows save and read back (version ${JSON.parse(text).version})`);
    const refusedFile = (fn) => { const j = JSON.parse(text); fn(j.drawing); try { P.readPart(JSON.stringify(j)); return false; } catch { return true; } };
    const bad = [
      (x) => { x.views[1].line[2][0] += 3; }, (x) => { x.views[1].line.pop(); x.views[1].line.push([1, 1], [2, 2]); }, (x) => { x.views.find((q) => q.id === f).face = { name: '<x>', at: [0, 0, 0] }; },
      (x) => { x.breakouts[1].shape = 'star'; }, (x) => { x.breakouts[2].pts = [[0, 0], [10, 10], [10, 0], [0, 10]]; }, (x) => { delete x.breakouts[1].pts; },
    ];
    const n = bad.filter(refusedFile).length;
    ok(n === bad.length, `${n} of ${bad.length} damaged drawings are refused`);
  }

  if (!oc) { console.log('  skip exact kernel checks (no OpenCascade given)'); return; }
  section('ORS4.12 drawings: the same views on the exact kernel (test-only OpenCascade)');
  {
    const BD = await import(DEV + 'brep-draw.js');
    const d = fresh();
    const a = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [100, 20]] });
    const b = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [30, 20], [60, 50]] });
    const c = DM.addView(d, { type: 'standard', std: 'back' });
    const k = DM.addBreakout(d, { of: 'front', at: [30, 10], r: 8, depth: -20 });
    const data = BD.drawingViews(bp, oc, d);
    const mesh = dataFor(br.mesh, d);
    const segArea = (v) => { const h = D.hatch(v.cut, 0.05); return h.reduce((s, g) => s + len(g), 0) * 0.05; };
    ok(!data.missing.length, 'every added view is made from the exact solid ' + data.missing.join());
    ok(data.views[a] && rel(segArea(data.views[a]), 1880, 2e-3), `exact section: 1880 mm² (hatch estimate ${data.views[a] && segArea(data.views[a]).toFixed(1)})`);
    ok(data.views[b] && rel(segArea(data.views[b]), area(mesh.views[b].cut), 3e-3) && near(data.views[b].box.u1 - data.views[b].box.u0, mesh.views[b].box.u1 - mesh.views[b].box.u0, 1e-2), `exact aligned section matches the mesh one in area and width (${data.views[b] && segArea(data.views[b]).toFixed(1)} against ${area(mesh.views[b].cut).toFixed(1)})`);
    ok(data.views[c] && data.views[c].visible.length >= 4, 'exact back view drawn');
    const dx = fresh(), st = DM.addView(dx, { type: 'section', of: 'top', line: [[-5, 20], [50, 20], [50, 40], [105, 40]] }), wk = DM.addBreakout(dx, { of: 'front', shape: 'rect', pts: [[20, 2], [40, 18]] });
    const x = BD.drawingViews(bp, oc, dx);
    ok(x.missing.includes(st) && x.missing.includes(wk) && !x.views[st], 'a stepped section and a rectangle window are reported as not made on the exact kernel, not drawn wrong');   // MW.193
    ok(data.breakouts[k] && rel(segArea(data.breakouts[k]), area(mesh.breakouts[k].cut), 5e-3), 'exact broken-out section matches the mesh one');
    // MW.752: a removed section on the exact kernel: the cut shape alone, the same area as the mesh one
    const dc = fresh(), rs = DM.addView(dc, { type: 'section', of: 'top', line: [[30, -5], [30, 55]], cross: 'removed' });
    const ex = BD.drawingViews(bp, oc, dc), ms = dataFor(br.mesh, dc);
    ok(ex.views[rs] && !ex.views[rs].visible.length && rel(segArea(ex.views[rs]), 880, 2e-3) && rel(area(ms.views[rs].cut), 880, 1e-6), `exact removed section: 880 mm², nothing behind it (hatch estimate ${ex.views[rs] && segArea(ex.views[rs]).toFixed(1)})`);
    // a real flat pattern through the existing sheet metal interface
    try {
      const SF = await import(DEV + 'sheet-flat.js');
      const part = P.newPart('Bracket'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      P.addFeature(part, 'sheetbase', { sketch: s1.id });
      const fl = SF.sheetFlat(part, oc);
      const dd = fresh(); const id = DM.addView(dd, { type: 'flat' });
      const data2 = BD.drawingViews(part, oc, dd); data2.flat = fl;
      const sh = compose(data2, dd);
      ok(sh.maps[id] && near(sh.maps[id].w / sh.maps[id].s, fl.box.x1 - fl.box.x0, 1e-9) && D.flatSegments(fl).length >= 4, `a sheet metal part's own flat pattern is on the sheet (${(fl.box.x1 - fl.box.x0).toFixed(2)} × ${(fl.box.y1 - fl.box.y0).toFixed(2)} mm)`);
    } catch (e) { ok(false, 'flat pattern through sheetFlat: ' + e.message); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  let oc = null;
  if (!process.argv.includes('--no-exact')) {
    try {
      const dir = path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current');
      const { default: load } = await import(path.join(dir, 'replicad_single.js'));
      oc = await load({ locateFile: (f) => path.join(dir, f), print: () => {}, printErr: () => {} });
    } catch (e) { console.log('  (no OpenCascade: ' + e.message + ')'); }
  }
  await runDrawViewTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
