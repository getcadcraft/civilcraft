#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-alignment-from-line.mjs — MW.172: alignment-from-line.js (DOM-free) with alignment.js's own buildAlignment,
 * featureline.js's arcs and cad-linework.js's chords.
 *
 *   node tools/civilcraft-test/test-alignment-from-line.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/civilcraft/dev');
const use = (f) => import(pathToFileURL(path.join(APP, f)).href);
const AF = await use('alignment-from-line.js');
const { buildAlignment } = await use('alignment.js');
const { arcOf } = await use('featureline.js');
const { cadLinework } = await use('cad-linework.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const build = (r, start = 0) => buildAlignment({ pis: r.pis.map((p) => ({ x: p.x, y: p.y, r: p.radius || 0 })), start });
const kinds = (r) => r.notes.map((n) => n.kind).join(',');

/** A turtle: straights and arcs drawn end to end → feature line vertices. */
function turtle(steps, x = 0, y = 0, heading = 0) {
  const pts = [{ x, y, z: 0 }], mids = [];
  let h = heading, length = 0;
  for (const s of steps) {
    if (s.turn !== undefined) h += s.turn * Math.PI / 180;
    else if (s.line) { x += s.line * Math.cos(h); y += s.line * Math.sin(h); length += s.line; pts.push({ x, y, z: 0 }); }
    else {
      const d = s.deg * Math.PI / 180, sg = Math.sign(d), cx = x - sg * s.r * Math.sin(h), cy = y + sg * s.r * Math.cos(h);
      const a0 = Math.atan2(y - cy, x - cx);
      mids.push({ x: cx + s.r * Math.cos(a0 + d / 2), y: cy + s.r * Math.sin(a0 + d / 2) });
      pts[pts.length - 1].b = Math.tan(d / 4);
      x = cx + s.r * Math.cos(a0 + d); y = cy + s.r * Math.sin(a0 + d); h += d; length += s.r * Math.abs(d);
      pts.push({ x, y, z: 0 });
    }
  }
  return { pts, mids, length };
}
const run = (L, o) => AF.alignmentFromPath(AF.segmentsFromFeature(L.pts, false, arcOf), o);

// 1. straight, tangent arc R200, straight, sharp corner, straight — at the origin and on state-plane-sized coordinates
for (const [x, y] of [[0, 0], [6123456.789, 2134567.321]]) {
  const L = turtle([{ line: 300 }, { r: 200, deg: 40 }, { line: 250 }, { turn: -70 }, { line: 180 }], x, y, 0.3);
  const r = run(L), al = build(r, 1000);
  ok(r.error === null && al.ok, 'acceptance line builds', r);
  ok(r.pis.length === 4 && r.curves === 1, 'two interior PIs, one curve', r.pis);
  ok(r.pis[1].radius === 200 && !r.pis[2].radius, 'radius 200 at the first interior PI, none at the corner', r.pis);
  ok(r.notes.length === 0, 'everything fitted: no notes', r.notes);
  ok(near(al.length, L.length, 1e-6), 'length equals the line', [al.length, L.length]);
  ok(al.start === 1000 && near(al.end, 1000 + L.length), 'stationing from 10+00');
  ok(al.stationOffset(L.mids[0].x, L.mids[0].y).dist < 1e-6, 'passes through the arc midpoint');
  const rv = run(L, { reverse: true }), ar = build(rv);
  ok(ar.ok && near(ar.length, al.length) && near(ar.pointAt(0).x, L.pts.at(-1).x, 1e-5) && near(ar.pointAt(0).y, L.pts.at(-1).y, 1e-5), 'reverse: starts at the far end');
  ok(rv.pis[2].radius === 200 && !rv.notes.length, 'reverse keeps the radius at the matching PI', rv.pis);
}

// 2. two curves in a row (compound, then reverse), also on large coordinates
for (const [x, y] of [[0, 0], [6123456.789, 2134567.321], [512345.5, 4801234.25]]) {
  for (const [second, kind] of [[{ r: 350, deg: 25 }, 'compound'], [{ r: 150, deg: -50 }, 'reverse']]) {
    const L = turtle([{ line: 200 }, { r: 200, deg: 40 }, second, { line: 200 }], x, y, 1.1);
    const r = run(L), al = build(r);
    ok(al.ok && r.curves === 2, kind + ': two curves', r);
    ok(kinds(r) === kind && r.notes[0].moved < 1e-5, kind + ': listed with its distance', r.notes);
    ok(near(r.notes[0].at.x, L.pts[2].x) && near(r.notes[0].at.y, L.pts[2].y), kind + ': at the joint');
    ok(near(al.length, L.length, 1e-5), kind + ': same length', [al.length, L.length]);
    ok(L.mids.every((m) => al.stationOffset(m.x, m.y).dist < 1e-5), kind + ': through both arcs');
    ok(Math.abs(r.pis[1].radius - 200) < 1e-5, kind + ': radius kept', r.pis);
  }
}

// 3. straights in one line are one straight; one arc cut in two is one curve
{
  const L = turtle([{ line: 100 }, { line: 50 }, { line: 70 }, { r: 200, deg: 20 }, { r: 200, deg: 20 }, { line: 100 }]);
  const r = run(L);
  ok(r.pis.length === 3 && r.pis[1].radius === 200 && !r.notes.length, 'collinear straights and a split arc are merged', r);
}

// 4. a curve at an end, at both ends, a line that is only a curve
for (const steps of [[{ r: 200, deg: 40 }, { line: 100 }], [{ line: 100 }, { r: 200, deg: -40 }], [{ r: 90, deg: 70 }, { line: 40 }, { r: 80, deg: -60 }], [{ r: 200, deg: 40 }]]) {
  const L = turtle(steps, 6000000, 2000000, 2.5);
  const r = run(L), al = build(r);
  const ends = (steps[0].r ? 1 : 0) + (steps.at(-1).r ? 1 : 0);
  ok(al.ok && r.notes.length === ends && r.notes.every((n) => n.kind === 'end' && n.moved < 1e-5), 'end curve listed', [r.notes, al.errors]);
  ok(near(al.length, L.length, 1e-5), 'end curve: same length', [al.length, L.length]);
}

// 5. a curve of 180° and one of 270°
for (const deg of [180, -270]) {
  const L = turtle([{ line: 100 }, { r: 60, deg }, { line: 100 }]);
  const r = run(L), al = build(r);
  ok(al.ok && kinds(r) === 'split' && r.curves >= 2 && r.notes[0].moved < 1e-5, deg + '° held as several curves and listed', r);
  ok(near(al.length, L.length, 1e-5) && al.stationOffset(L.mids[0].x, L.mids[0].y).dist < 1e-5, deg + '°: same line');
}

// 6. a curve that is not tangent: a corner is kept and listed
{
  const L = turtle([{ line: 150 }, { turn: 8 }, { r: 200, deg: 30 }, { line: 150 }]);
  const r = run(L), al = build(r);
  ok(al.ok && kinds(r) === 'kink' && near(r.notes[0].angle, 8, 1e-6), 'broken-back joint listed with its angle', r.notes);
  ok(near(al.length, L.length, 1e-5) && r.curves === 1, 'the line is unchanged', [al.length, L.length]);
}
// nearly tangent: one PI; the curve is silent while it stays within tol, and listed when a long flat curve moves farther
{
  const L = turtle([{ line: 600 }, { turn: 0.05 }, { r: 200, deg: 30 }, { line: 150 }]);
  const r = run(L), al = build(r);
  ok(al.ok && r.pis.length === 3 && !r.notes.length && al.stationOffset(L.mids[0].x, L.mids[0].y).dist <= 0.01, '0.05° counts as tangent and stays within tol', r);
  const F = turtle([{ line: 600 }, { turn: 0.09 }, { r: 20000, deg: 2 }, { line: 600 }]);
  const q = run(F), qa = build(q);
  ok(qa.ok && q.pis.length === 3 && q.notes.length >= 1 && q.notes.every((n) => n.kind === 'moved' && n.moved > 0.01 && n.moved < 1), 'a move over tol is never silent', q);
}

// 7. refusals
{
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  ok(AF.alignmentFromPath(AF.segmentsFromFeature(sq, true, arcOf), { closed: true }).error === 'closed', 'closed line refused');
  ok(AF.alignmentFromPath(AF.segmentsFromFeature([...sq, { x: 0, y: 0 }], false, arcOf)).error === 'closed', 'ends that meet: refused');
  ok(AF.alignmentFromPath([]).error === 'short', 'nothing: refused');
  ok(AF.alignmentFromPath(new Array(AF.MAX_SEGMENTS + 1).fill({ type: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } })).error === 'many', 'too many pieces');
}

// 8. a drawing's polyline read by cad-linework.js arrives as chords: the arcs are found again
for (const [x, y, deg] of [[0, 0, 40], [6000000, 2100000, 63], [1000, 1000, -9]]) {
  const L = turtle([{ line: 300 }, { r: 200, deg }, { line: 250 }, { turn: -70 }, { line: 180 }], x, y, 0.7);
  const model = { header: { INSUNITS: 2 }, blocks: [{ name: '*MODEL_SPACE', entities: [{ type: 'LWPOLYLINE', layer: 'ROAD', vertices: L.pts.map((p) => ({ x: p.x, y: p.y, bulge: p.b || 0 })), closed: false }] }] };
  const f = cadLinework(model, { file: 't.dxf', projectUnit: 'ft' }).layers[0].features[0];
  const pts = f.g.c[0].map((q) => ({ x: q[0], y: q[1] }));
  const S = AF.segmentsFromPoints(pts), r = AF.alignmentFromPath(S.segments), al = build(r);
  ok(S.found === 1 && al.ok && r.curves === 1 && !r.notes.length, deg + '°: one arc found among ' + (pts.length - 1) + ' chords', [S.found, r]);
  ok(near(r.pis[1]?.radius, 200, 1e-4) && near(al.length, L.length, 1e-4), deg + '°: radius 200 and the true length', [r.pis[1], al.length, L.length]);
}
{
  const poly = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }];
  ok(AF.segmentsFromPoints(poly).found === 0, 'a stair of equal corners is not a curve');
  const bends = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 199.9, y: 4 }, { x: 330, y: 20 }];
  ok(AF.segmentsFromPoints(bends).found === 0, 'unequal bends stay corners');
}

console.log(`alignment from a line: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
