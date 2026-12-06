/* SPDX-License-Identifier: Apache-2.0 */
/**
 * krn-parts.mjs — the K.1 parts (docs/0.12-KERNEL-SPEC.md § 4) as PartCraft parts, built from sketches and features through
 * PartCraft's own DOM-free API (part.js, sketch.js), each with its closed-form volume worked out here. Used by test-krn.mjs (Node,
 * the exact build on the kernel contract) and browser-krn.mjs (the real /lab page with the Exact Solids add-on on).
 *
 *   PARTS = [{ key, engine: 'nurbs' | 'smlib', tol, make() → { part, ids }, volume, faces?: [name], types?: { name: { type, r?, R?, k?, axis? } } }]
 * Every sketch is drawn at its final size with no dimensions, so nothing here depends on the solver.
 */
import './fixtures.mjs';   // loads the English language file once (messages)
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const V = await import(DEV + 'vec.js');
const PI = Math.PI;

const base = (name) => ({ kind: 'base', name });
const onFace = (feature, face, entity) => ({ kind: 'face', feature, face, ...(entity ? { entity } : {}) });
function rectSketch(part, plane, a, b) {
  const sk = S.newSketch(), r = S.addRect(sk, a, b);
  const f = P.addFeature(part, 'sketch', { plane, sketch: sk });
  return { id: f.id, sk, lines: r.lines.map((l) => (typeof l === 'string' ? l : l.id)) };
}
function circleSketch(part, plane, c, r) {
  const sk = S.newSketch(), ci = S.addCircle(sk, c, r);
  const f = P.addFeature(part, 'sketch', { plane, sketch: sk });
  return { id: f.id, circle: ci.id };
}
function pointSketch(part, plane, pts) {
  const sk = S.newSketch(), ids = pts.map((p) => S.addPoint(sk, p[0], p[1]));
  const f = P.addFeature(part, 'sketch', { plane, sketch: sk });
  return { id: f.id, points: ids };
}
/** A box w × d × h on the top plane, one corner at the origin: → { sk, ex, side(i), top, bottom } (face names). */
function box(part, w, d, h, plane = 'top') {
  const sk = rectSketch(part, base(plane), [0, 0], [w, d]);
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: h });
  return { sk, ex, side: (i) => `${ex.id}.side:${sk.lines[i]}`, top: `${ex.id}.end`, bottom: `${ex.id}.start` };
}
const edge = (a, b) => ({ faces: [a, b].sort() });

function plate() {
  const part = P.newPart('Plate'), b = box(part, 100, 60, 10);
  const hs = pointSketch(part, onFace(b.ex.id, 'end'), [[15, 15], [85, 15], [85, 45], [15, 45]]);
  const hole = P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 8, through: true });
  return { part, ids: { b, hs, hole } };
}
function bracket() {
  // a base 60 × 40 × 10, an upright 10 × 40 × 30 standing on its top face (a boss on a face), a Ø10 hole across the upright
  const part = P.newPart('Bracket'), b = box(part, 60, 40, 10);
  const us = rectSketch(part, onFace(b.ex.id, 'end'), [0, 0], [10, 40]);
  const up = P.addFeature(part, 'extrude', { sketch: us.id, op: 'add', end: 'blind', depth: 30 });
  // the hole's sketch is on the Right base plane, its point in the middle of the upright (5, 20 in the top plane's axes, 25 up)
  const T = V.BASE_PLANES.top, Rp = V.BASE_PLANES.right, mid = V.add(V.toWorld(T, 5, 20), V.mul(T.n, 25));
  const hs = pointSketch(part, base('right'), [V.toPlane(Rp, mid)]);
  const hole = P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 10, through: true, reverse: V.dot(Rp.n, T.x) > 0 });
  return { part, ids: { b, us, up, hs, hole } };
}
function flushPocket() {
  const part = P.newPart('Pocket'), b = box(part, 100, 60, 20);
  const ps = rectSketch(part, onFace(b.ex.id, 'end'), [30, 20], [70, 40]);
  const cut = P.addFeature(part, 'extrude', { sketch: ps.id, op: 'cut', end: 'blind', depth: 5 });
  return { part, ids: { b, ps, cut } };
}
function shaft() {
  const part = P.newPart('Shaft');
  const fs = circleSketch(part, base('top'), [0, 0], 20);
  const fl = P.addFeature(part, 'extrude', { sketch: fs.id, op: 'add', end: 'blind', depth: 10 });
  const ss = circleSketch(part, onFace(fl.id, 'end'), [0, 0], 10);
  const sh = P.addFeature(part, 'extrude', { sketch: ss.id, op: 'add', end: 'blind', depth: 60 });
  return { part, ids: { fs, fl, ss, sh } };
}
function shaftRevolved() {
  // the same solid as a revolve: the L-shaped half section about a centerline
  const part = P.newPart('ShaftRev'), sk = S.newSketch();
  const ax = S.addLine(sk, [0, -5], [0, 80], { construction: true });
  const pts = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 70], [0, 70]], L = [];
  for (let i = 0; i < 6; i++) L.push(S.addLine(sk, pts[i], pts[(i + 1) % 6]).id);
  const s = P.addFeature(part, 'sketch', { plane: base('front'), sketch: sk });
  const rev = P.addFeature(part, 'revolve', { sketch: s.id, axis: ax.id, op: 'add', angle: 360 });
  return { part, ids: { s, rev, lines: L } };
}
function tee() {
  const part = P.newPart('Tee');
  const a = circleSketch(part, base('top'), [0, 0], 10);
  const ea = P.addFeature(part, 'extrude', { sketch: a.id, op: 'add', end: 'mid', depth: 100 });
  const b = circleSketch(part, base('front'), [0, 0], 10);
  const eb = P.addFeature(part, 'extrude', { sketch: b.id, op: 'add', end: 'mid', depth: 100 });
  return { part, ids: { a, ea, b, eb } };
}
function cube() { const part = P.newPart('Cube'); return { part, b: box(part, 50, 50, 50) }; }
function fillet1() {
  const { part, b } = cube();
  const fil = P.addFeature(part, 'fillet', { edges: [edge(b.top, b.side(0))], r: 5 });
  return { part, ids: { b, fil } };
}
function filletTop4() {
  const { part, b } = cube();
  const fil = P.addFeature(part, 'fillet', { edges: [0, 1, 2, 3].map((i) => edge(b.top, b.side(i))), r: 5 });
  return { part, ids: { b, fil } };
}
function corner3() {
  const { part, b } = cube();
  const fil = P.addFeature(part, 'fillet', { edges: [edge(b.top, b.side(0)), edge(b.top, b.side(3)), edge(b.side(0), b.side(3))], r: 5 });
  return { part, ids: { b, fil } };
}
function bossFillet() {
  const part = P.newPart('Boss'), b = box(part, 100, 60, 10);
  const cs = circleSketch(part, onFace(b.ex.id, 'end'), [50, 30], 10);
  const boss = P.addFeature(part, 'extrude', { sketch: cs.id, op: 'add', end: 'blind', depth: 20 });
  const fil = P.addFeature(part, 'fillet', { edges: [edge(b.top, `${boss.id}.side:${cs.circle}`)], r: 2 });
  return { part, ids: { b, cs, boss, fil } };
}
function shell() {
  const part = P.newPart('Shell'), b = box(part, 50, 50, 30);
  const sh = P.addFeature(part, 'shell', { faces: [{ name: b.top }], t: 2, outward: false });
  return { part, ids: { b, sh } };
}
function shellFilleted() {
  const part = P.newPart('ShellFilleted'), b = box(part, 50, 50, 30);
  const fil = P.addFeature(part, 'fillet', { edges: [0, 1, 2, 3].map((i) => edge(b.top, b.side(i))), r: 5 });
  const sh = P.addFeature(part, 'shell', { faces: [{ name: b.top }], t: 2, outward: false });
  return { part, ids: { b, fil, sh } };
}
function shellFilletedFront() {
  // the same part drawn on the Front plane (the solid's height runs along z): beside the row above, which the smlib engine refuses
  const part = P.newPart('ShellFilletedFront'), b = box(part, 50, 50, 30, 'front');
  const fil = P.addFeature(part, 'fillet', { edges: [0, 1, 2, 3].map((i) => edge(b.top, b.side(i))), r: 5 });
  const sh = P.addFeature(part, 'shell', { faces: [{ name: b.top }], t: 2, outward: false });
  return { part, ids: { b, fil, sh } };
}
function countersunk() {
  // one countersunk hole Ø6, 90° to Ø12, and one counterbored Ø6 with Ø11 × 4, both through a 60 × 40 × 10 plate
  const part = P.newPart('Countersunk'), b = box(part, 60, 40, 10);
  const s1 = pointSketch(part, onFace(b.ex.id, 'end'), [[15, 20]]);
  const h1 = P.addFeature(part, 'hole', { sketch: s1.id, kind: 'csink', d: 6, through: true, csinkD: 12, csinkAngle: 90 });
  const s2 = pointSketch(part, onFace(b.ex.id, 'end'), [[45, 20]]);
  const h2 = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'cbore', d: 6, through: true, cboreD: 11, cboreDepth: 4 });
  return { part, ids: { b, s1, h1, s2, h2 } };
}
function patterned() {
  // a 100 × 100 × 5 plate, one Ø4 hole patterned 3 along x (spacing 20), the lot mirrored in the plane x = 50 is NOT used here: a linear
  // pattern and a circular pattern of a second hole about the z axis through the middle are
  const part = P.newPart('Patterned'), b = box(part, 100, 100, 5);
  const s1 = pointSketch(part, onFace(b.ex.id, 'end'), [[10, 10]]);
  const h1 = P.addFeature(part, 'hole', { sketch: s1.id, kind: 'simple', d: 4, through: true });
  const lp = P.addFeature(part, 'lpattern', { seeds: [h1.id], dir: { kind: 'world', axis: 'x' }, count: 4, spacing: 20 });
  return { part, ids: { b, s1, h1, lp } };
}
function ball() {
  // a ball r 10 on a stem: a half circle and a rectangle turned round the centerline (a sphere and a cylinder)
  const part = P.newPart('Ball'), sk = S.newSketch();
  const ax = S.addLine(sk, [0, -15], [0, 40], { construction: true });
  S.addArc(sk, [0, 20], [0, 10], [0, 30]);
  S.addLine(sk, [0, 30], [0, 10]);
  const s = P.addFeature(part, 'sketch', { plane: base('front'), sketch: sk });
  const rev = P.addFeature(part, 'revolve', { sketch: s.id, axis: ax.id, op: 'add', angle: 360 });
  return { part, ids: { s, rev } };
}

// ---- phase 3c: the features that used to fall back (each with a closed form or an independently integrated volume)
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); const made = draw(sk); const f = P.addFeature(part, 'sketch', { plane, sketch: sk }); return { id: f.id, sk, made }; };
const lineId = (l) => (typeof l === 'string' ? l : l.id);
/** The id of the rectangle line whose two ends satisfy `on` (sketch coordinates). */
function lineWhere(sk, lines, on) { return lines.map(lineId).find((id) => { const l = S.byId(sk, id); return on(S.pointXY(sk, l.p1)) && on(S.pointXY(sk, l.p2)); }); }
const TAPER = 5 * PI / 180;
function shellOneRound() {
  const part = P.newPart('ShellOneRound'), b = box(part, 50, 50, 30);
  const fil = P.addFeature(part, 'fillet', { edges: [edge(b.top, b.side(0))], r: 5 });
  const sh = P.addFeature(part, 'shell', { faces: [{ name: b.top }], t: 2, outward: false });
  return { part, ids: { b, fil, sh } };
}
function tapered() {
  // a 100 × 100 square extruded 50 with a 5° taper: a frustum (the oracle test of brep-design.js: the same part)
  const part = P.newPart('Tapered'), s = sketchOn(part, base('top'), (sk) => S.addRect(sk, [-50, -50], [50, 50]));
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 50, taper: 5 });
  return { part, ids: { s, ex } };
}
function taperedRound() {
  // a Ø40 circle with a Ø20 hole in it, extruded 30 with a 5° taper: a cone frustum less a widening cone frustum
  const part = P.newPart('TaperedRound'), s = sketchOn(part, base('top'), (sk) => { S.addCircle(sk, [0, 0], 20); S.addCircle(sk, [0, 0], 10); });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 30, taper: 5 });
  return { part, ids: { s, ex } };
}
function revolvePart() {
  // a 10 × 10 rectangle 10 from the axis turned a quarter turn
  const part = P.newPart('RevolvePart'), sk = S.newSketch();
  const ax = S.addLine(sk, [0, -5], [0, 20], { construction: true });
  S.addRect(sk, [10, 0], [20, 10]);
  const s = P.addFeature(part, 'sketch', { plane: base('front'), sketch: sk });
  const rev = P.addFeature(part, 'revolve', { sketch: s.id, axis: ax.id, op: 'add', angle: 90 });
  return { part, ids: { s, rev } };
}
function upTo() {
  // a 100 × 60 × 40 block; a Ø20 boss from the block's own sketch plane up to a slanted plane through y = 60 + 0.2 x (world):
  // the cylinder is cut on a slope, mean height 70 → 240000 + 100π · 30
  const part = P.newPart('UpTo'), b = box(part, 100, 60, 40);
  const pl = P.addFeature(part, 'plane', { mode: '3pt', points: [{ kind: 'fixed', p: [0, 60, 0] }, { kind: 'fixed', p: [100, 80, 0] }, { kind: 'fixed', p: [0, 60, -10] }] });
  const c = sketchOn(part, base('top'), (sk) => S.addCircle(sk, [50, 30], 10));
  const ex = P.addFeature(part, 'extrude', { sketch: c.id, op: 'add', end: 'upto', upto: { kind: 'ref', feature: pl.id } });
  return { part, ids: { b, pl, c, ex } };
}
function upToOffset() {
  const m = upTo(); m.part.name = 'UpToOffset';
  Object.assign(m.ids.ex, { end: 'offset', offset: 5 });
  return m;
}
function upToNext() {
  // a 100 × 60 × 40 block with a slot 15 deep across its top (x 20 … 80); a Ø10 boss from a plane 60 above the base, downwards,
  // up to the next face: it stops on the slot's floor at height 25 → 240000 − 60·60·15 + 25π · 35
  const part = P.newPart('UpToNext'), b = box(part, 100, 60, 40);
  const slot = sketchOn(part, onFace(b.ex.id, 'end'), (sk) => S.addRect(sk, [20, 0], [80, 60]));
  P.addFeature(part, 'extrude', { sketch: slot.id, op: 'cut', end: 'blind', depth: 15 });
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [base('top')], d: 60 });
  const c = sketchOn(part, { kind: 'ref', feature: pl.id }, (sk) => S.addCircle(sk, [50, 30], 5));
  const ex = P.addFeature(part, 'extrude', { sketch: c.id, op: 'add', end: 'next', reverse: true });
  return { part, ids: { b, slot, pl, c, ex } };
}
function chamferTwo() {
  // a 100 × 60 × 40 block, one top edge (100 long) chamfered 3 × 6
  const part = P.newPart('ChamferTwo'), b = box(part, 100, 60, 40);
  const along = lineWhere(b.sk.sk, b.sk.lines, (q) => Math.abs(q[1]) < 1e-9);   // the rectangle's side from (0, 0) to (100, 0)
  const ch = P.addFeature(part, 'chamfer', { edges: [edge(b.top, `${b.ex.id}.side:${along}`)], d: 3, mode: 'two', d2: 6 });
  return { part, ids: { b, ch } };
}
function chamferAngle() {
  const m = chamferTwo(); m.part.name = 'ChamferAngle';
  Object.assign(m.ids.ch, { mode: 'angle', d: 4, angle: 30 });
  return m;
}
function mirroredBody() {
  // a 50 × 40 × 30 block with a Ø8 hole, mirrored in the Right plane it stands against: the two halves share a face (it merges)
  const part = P.newPart('MirroredBody'), b = box(part, 50, 40, 30);
  const hs = pointSketch(part, onFace(b.ex.id, 'end'), [[35, 20]]);
  P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 8, through: true });
  const mi = P.addFeature(part, 'mirror', { seeds: 'body', plane: base('right') });
  return { part, ids: { b, hs, mi } };
}
function patternedBody() {
  // the same block with its hole at x 25, the whole body copied twice 40 along x: the copies overlap by 10 and are new bodies (0.13)
  const part = P.newPart('PatternedBody'), b = box(part, 50, 40, 30);
  const hs = pointSketch(part, onFace(b.ex.id, 'end'), [[25, 20]]);
  P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 8, through: true });
  const lp = P.addFeature(part, 'lpattern', { seeds: [], bodies: [b.ex.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 40 });
  return { part, ids: { b, hs, lp } };
}
function draftPart() {
  // a 100 × 100 × 50 block, its four sides drafted 5° about the sketch plane: the same frustum as `tapered`
  const part = P.newPart('Draft'), s = sketchOn(part, base('top'), (sk) => S.addRect(sk, [-50, -50], [50, 50]));
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 50 });
  const dr = P.addFeature(part, 'draft', { faces: s.made.lines.map((l) => ({ name: `${ex.id}.side:${lineId(l)}` })), neutral: base('top'), pull: null, angle: 5 });
  return { part, ids: { s, ex, dr } };
}
/** The sweep's path, in the Front plane: up 20, a quarter bend of radius 10, 20 along x. */
const sweepPath = (part) => sketchOn(part, base('front'), (sk) => { S.addLine(sk, [0, 0], [0, 20]); S.addArc(sk, [10, 20], [10, 30], [0, 20]); S.addLine(sk, [10, 30], [30, 30]); });
function sweepPart() {
  const part = P.newPart('Sweep'), pr = sketchOn(part, base('top'), (sk) => S.addCircle(sk, [0, 0], 3)), path = sweepPath(part);
  const sw = P.addFeature(part, 'sweep', { sketch: pr.id, path: [{ sketch: path.id }], op: 'add', orient: 'corrected', binormal: null, guide: null, scale: 1 });
  return { part, ids: { pr, path, sw } };
}
function sweepOffset() {
  // a 4 × 6 rectangle that is NOT centred on the path's start (its middle is 1 to the side and 1 across): the solid must be where
  // the sketch is. Pappus: the bend's volume is the area times the angle times the centroid's distance from the bend's axis (10 − 1)
  const part = P.newPart('SweepOffset'), pr = sketchOn(part, base('top'), (sk) => S.addRect(sk, [-1, -2], [3, 4])), path = sweepPath(part);
  const sw = P.addFeature(part, 'sweep', { sketch: pr.id, path: [{ sketch: path.id }], op: 'add', orient: 'corrected', binormal: null, guide: null, scale: 1 });
  return { part, ids: { pr, path, sw } };
}
function loftPart() {
  // squares 40 × 40 (Top plane) and 20 × 20 (30 above): a frustum h/3 · (A + B + √AB) = 28000
  const part = P.newPart('Loft'), a = sketchOn(part, base('top'), (sk) => S.addRect(sk, [-20, -20], [20, 20]));
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [base('top')], d: 30 });
  const b = sketchOn(part, { kind: 'ref', feature: pl.id }, (sk) => S.addRect(sk, [-10, -10], [10, 10]));
  const lf = P.addFeature(part, 'loft', { sections: [{ sketch: a.id }, { sketch: b.id }], op: 'add', ruled: true });
  return { part, ids: { a, pl, b, lf } };
}
function loftRound() {
  // circles r 10 and r 5, 20 apart: a cone frustum
  const part = P.newPart('LoftRound'), a = sketchOn(part, base('top'), (sk) => S.addCircle(sk, [0, 0], 10));
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [base('top')], d: 20 });
  const b = sketchOn(part, { kind: 'ref', feature: pl.id }, (sk) => S.addCircle(sk, [0, 0], 5));
  const lf = P.addFeature(part, 'loft', { sections: [{ sketch: a.id }, { sketch: b.id }], op: 'add', ruled: true });
  return { part, ids: { a, pl, b, lf } };
}
/**
 * Merged faces keep their names: a base w × 40 × 10 and an upright 10 × 40 × 30 standing on its top face, flush with the base's
 * side at x = 0, so the two side faces there are ONE face on the exact kernel. The fillet's edge is named by the UPRIGHT's side
 * (the second feature's name) and the upright's top. `w` is the base's width (the dimension-change test rebuilds with another).
 */
export function mergedRef(w = 60) {
  const part = P.newPart('MergedRef'), b = box(part, w, 40, 10);
  const us = sketchOn(part, onFace(b.ex.id, 'end'), (sk) => S.addRect(sk, [0, 0], [10, 40]));
  const up = P.addFeature(part, 'extrude', { sketch: us.id, op: 'add', end: 'blind', depth: 30 });
  const flush = lineWhere(us.sk, us.made.lines, (q) => Math.abs(q[0]) < 1e-9);       // the upright's side in the plane x = 0
  const baseFlush = lineWhere(b.sk.sk, b.sk.lines, (q) => Math.abs(q[0]) < 1e-9);    // the base's side in the same plane
  const fil = P.addFeature(part, 'fillet', { edges: [edge(`${up.id}.end`, `${up.id}.side:${flush}`)], r: 2 });
  return { part, ids: { b, us, up, fil, flush, baseFlush }, names: { second: `${up.id}.side:${flush}`, first: `${b.ex.id}.side:${baseFlush}` }, volume: (ww) => ww * 40 * 10 + 10 * 40 * 30 - 40 * 4 * (1 - PI / 4) };
}
/** A block with one edge rounded from r 2 to r 8 (a linear law): no closed form; ∫(1 − π/4) r(x)² dx is within 0.2 % (brep-design's own test). */
export function variableFillet() {
  const part = P.newPart('VariableFillet'), b = box(part, 100, 60, 40);
  const along = lineWhere(b.sk.sk, b.sk.lines, (q) => Math.abs(q[1]) < 1e-9);
  const fl = P.addFeature(part, 'fillet', { edges: [edge(b.top, `${b.ex.id}.side:${along}`)], r: 2, r2: 8 });
  return { part, ids: { b, fl }, quasi: 240000 - (1 - PI / 4) * 100 * (4 + 16 + 64) / 3, lo: 240000 - (1 - PI / 4) * 64 * 100, hi: 240000 - (1 - PI / 4) * 4 * 100 };
}
const FRUSTUM = (() => { const a = 100, h = 50, b = a - 2 * h * Math.tan(TAPER); return h / 3 * (a * a + b * b + a * b); })();
const coneF = (r0, r1, h) => PI * h / 3 * (r0 * r0 + r0 * r1 + r1 * r1);

const xbar = (r) => r * (5 / 6 - PI / 4) / (1 - PI / 4);   // the centroid of a fillet's section (a square corner less a quarter disc) from the corner
export const PARTS = [
  { key: 'plate', engine: 'nurbs', tol: 1e-9, make: plate, volume: 100 * 60 * 10 - 4 * PI * 16 * 10, note: 'a 100 × 60 × 10 plate with four Ø8 holes (hole feature, through)' },
  { key: 'bracket', engine: 'nurbs', tol: 1e-9, make: bracket, volume: 24000 + 12000 - PI * 25 * 10, note: 'a base, an upright standing on its top face (a boss on a face), a Ø10 hole across the upright' },
  { key: 'flush-pocket', engine: 'nurbs', tol: 1e-9, make: flushPocket, volume: 120000 - 40 * 20 * 5, note: 'a pocket cut from the top face (coplanar subtract)' },
  { key: 'shaft', engine: 'nurbs', tol: 1e-9, make: shaft, volume: 10000 * PI, note: 'a flange r 20 × 10 and a shaft r 10 × 60 extruded on its face' },
  { key: 'shaft-revolved', engine: 'nurbs', tol: 1e-9, make: shaftRevolved, volume: 10000 * PI, note: 'the same solid as one revolve' },
  { key: 'tee', engine: 'nurbs', tol: 1e-9, make: tee, volume: 2 * PI * 100 * 100 - 16 * 1000 / 3, note: 'two Ø20 cylinders crossing (mid-plane extrudes)' },
  { key: 'countersunk', engine: 'nurbs', tol: 1e-9, make: countersunk, volume: 24000 - (PI * 9 * 10 + PI * 3 / 3 * (36 + 18 + 9) - PI * 9 * 3) - (PI * 9 * 10 + PI * (30.25 - 9) * 4), note: 'a countersunk and a counterbored hole' },
  { key: 'patterned', engine: 'nurbs', tol: 1e-9, make: patterned, volume: 50000 - 4 * PI * 4 * 5, note: 'a hole in a linear pattern of four' },
  { key: 'ball', engine: 'nurbs', tol: 1e-9, make: ball, volume: 4 / 3 * PI * 1000, note: 'a half circle turned round its diameter (a sphere)' },
  { key: 'fillet-1', engine: 'smlib', tol: 1e-7, make: fillet1, volume: 125000 - 50 * (25 - 25 * PI / 4), note: 'one edge of a 50 cube, r 5' },
  { key: 'fillet-top4', engine: 'smlib', tol: 1e-7, make: filletTop4, volume: 123974.92598692312, note: 'the four top edges r 5 (the closed form of tools/kernel-smlib/test.mjs: mitred corners)' },
  { key: 'corner-3', engine: 'smlib', tol: 1e-7, make: corner3, volume: 124216.16864841618, note: 'three edges meeting at a corner, r 5 (a spherical corner blend; the closed form of tools/kernel-smlib/test.mjs)' },
  { key: 'boss-fillet', engine: 'smlib', tol: 1e-7, make: bossFillet, volume: 60000 + PI * 100 * 20 + 2 * PI * (10 + xbar(2)) * 4 * (1 - PI / 4), note: 'a boss r 10 on a plate, the concave edge r 2 (Pappus)' },
  { key: 'shell', engine: 'smlib', tol: 1e-7, make: shell, volume: 75000 - 46 * 46 * 28, note: 'a 50 × 50 × 30 box, top open, walls 2' },
  { key: 'shell-filleted', engine: 'smlib', tol: 1e-7, make: shellFilleted, volume: 16103.95263163079, note: 'top edges r 5, then shelled open at the top, walls 2 (known at 4e-8)' },
  { key: 'shell-filleted-front', engine: 'smlib', tol: 1e-7, make: shellFilletedFront, volume: 16103.95263163079, note: 'the same part drawn on the Front plane (not a K.1 row: it shows the smlib shell is sensitive to how the solid lies)' },
  // ---- phase 3c
  { key: 'tapered', engine: 'nurbs', tol: 1e-9, make: tapered, volume: FRUSTUM, note: 'a 100 × 100 square extruded 50 with a 5° taper (a frustum: h/3·(a² + b² + ab))' },
  { key: 'tapered-round', engine: 'nurbs', tol: 1e-9, make: taperedRound, volume: coneF(20, 20 - 30 * Math.tan(TAPER), 30) - coneF(10, 10 + 30 * Math.tan(TAPER), 30), note: 'a ring profile tapered 5°: a cone frustum less a widening one (cone faces)' },
  { key: 'revolve-part', engine: 'nurbs', tol: 1e-9, make: revolvePart, volume: PI * (400 - 100) * 10 / 4, note: 'a rectangle turned a quarter turn' },
  { key: 'up-to', engine: 'nurbs', tol: 1e-9, make: upTo, volume: 240000 + PI * 100 * 30, note: 'a boss extruded up to a slanted plane (a cylinder cut on a slope, mean height 70)' },
  { key: 'up-to-offset', engine: 'nurbs', tol: 1e-9, make: upToOffset, volume: 240000 + PI * 100 * (30 - 5 / Math.cos(Math.atan(0.2))), note: 'the same, 5 short of that plane along its normal' },
  { key: 'up-to-next', engine: 'nurbs', tol: 1e-9, make: upToNext, volume: 240000 - 60 * 60 * 15 + 25 * PI * 35, note: 'a boss from above down to the next face (a slot floor)' },
  { key: 'chamfer-two', engine: 'nurbs', tol: 1e-9, make: chamferTwo, volume: 240000 - 0.5 * 3 * 6 * 100, note: 'a two-distance chamfer 3 × 6 along a 100 mm edge' },
  { key: 'chamfer-angle', engine: 'nurbs', tol: 1e-9, make: chamferAngle, volume: 240000 - 0.5 * 4 * 4 * Math.tan(PI / 6) * 100, note: 'a distance-angle chamfer 4 at 30°' },
  { key: 'mirrored-body', engine: 'nurbs', tol: 1e-9, make: mirroredBody, volume: 2 * (60000 - PI * 16 * 30), note: 'a block with a hole, mirrored as a whole in the plane it stands against' },
  { key: 'patterned-body', engine: 'nurbs', tol: 1e-9, make: patternedBody, volume: 3 * (50 * 40 * 30 - PI * 16 * 30), note: 'the whole body copied twice along x as two new bodies (0.13; before, the copies were joined into one solid), overlapping: the part volume is the sum of its bodies' },
  { key: 'draft', engine: 'nurbs', tol: 1e-9, make: draftPart, volume: FRUSTUM, note: 'four sides of a block drafted 5° about the sketch plane (the frustum again)' },
  { key: 'sweep', engine: 'smlib', tol: 1e-7, make: sweepPart, volume: PI * 9 * (20 + 10 * PI / 2 + 20), note: 'a circle r 3 along a line, a quarter bend R 10, a line (Pappus)' },
  { key: 'sweep-offset', engine: 'smlib', tol: 1e-7, make: sweepOffset, volume: 24 * (20 + 9 * PI / 2 + 20), note: 'a 4 × 6 rectangle NOT centred on the path: the solid is where the sketch is (Pappus: the centroid is 9 from the bend\'s axis)' },
  { key: 'loft', engine: 'smlib', tol: 1e-7, make: loftPart, volume: 28000, note: 'a ruled loft between a 40 square and a 20 square 30 apart (a frustum)' },
  { key: 'loft-round', engine: 'smlib', tol: 1e-7, make: loftRound, volume: coneF(10, 5, 20), note: 'a ruled loft between circles r 10 and r 5 (a cone frustum)' },
];
/** Beyond the gate: a case the smlib engine still refuses (stated; it must fall back and say so, never pass). */
export const REFUSED = [{ key: 'shell-one-round', make: shellOneRound, volume: 15848.592864600265, why: 'shell_failed', note: 'ONE top edge rounded, then shelled open at the top: SMLib refuses (phase 4 § 8.1)' }];
export { S, P };

// ---- the two timing parts (browser-krn.mjs --perf) and the part for "a sketch dimension changes, the references stay"
/** A 220 × 220 × 10 plate with a 10 × 10 grid of Ø6 through holes: one hole, a linear pattern of 10, a linear pattern of that row of 10. */
export function holes100() {
  const part = P.newPart('Holes100'), b = box(part, 220, 220, 10);
  const s = pointSketch(part, onFace(b.ex.id, 'end'), [[20, 20]]);   // the top plane's y runs along −z of the world
  const h = P.addFeature(part, 'hole', { sketch: s.id, kind: 'simple', d: 6, through: true });
  const lx = P.addFeature(part, 'lpattern', { seeds: [h.id], dir: { kind: 'world', axis: 'x' }, count: 10, spacing: 20 });
  const lz = P.addFeature(part, 'lpattern', { seeds: [h.id, lx.id], dir: { kind: 'world', axis: 'z' }, count: 10, spacing: 20, reverse: V.BASE_PLANES.top.y[2] < 0 });
  return { part, ids: { b, s, h, lx, lz }, volume: 220 * 220 * 10 - 100 * PI * 9 * 10 };
}
/** 30 features: a 200 × 100 × 20 block, then 14 × (a sketch on the top face + a 10 × 10 pocket 5 deep or a boss 5 high, alternating). */
export function thirty() {
  const part = P.newPart('Thirty'), b = box(part, 200, 100, 20);
  let volume = 200 * 100 * 20;
  for (let i = 0; i < 14; i++) {
    const x = 8 + (i % 7) * 27, y = 15 + Math.floor(i / 7) * 50;
    const s = rectSketch(part, onFace(b.ex.id, 'end'), [x, y], [x + 10, y + 10]);
    const cut = i % 2 === 0;
    P.addFeature(part, 'extrude', { sketch: s.id, op: cut ? 'cut' : 'add', end: 'blind', depth: 5 });
    volume += (cut ? -1 : 1) * 10 * 10 * 5;
  }
  return { part, volume };
}
/** A block whose width is a dimension (fixtures.mjs blockSketch), a boss sketched on its top face, a fillet on the edge between the top and one side. */
export async function dimensioned() {
  const F = await import('./fixtures.mjs');
  const part = P.newPart('Dimensioned'), bs = F.blockSketch(100, 50);
  const s1 = P.addFeature(part, 'sketch', { plane: base('top'), sketch: bs.sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 20 });
  const cs = circleSketch(part, onFace(ex.id, 'end'), [30, 25], 8);
  const boss = P.addFeature(part, 'extrude', { sketch: cs.id, op: 'add', end: 'blind', depth: 10 });
  const fil = P.addFeature(part, 'fillet', { edges: [edge(`${ex.id}.end`, `${ex.id}.side:${bs.lines[1]}`)], r: 4 });
  // width w: w·50·20 + the boss − the fillet's corner along the 50 mm edge
  return { part, ids: { s1, ex, cs, boss, fil, lines: bs.lines }, volume: (w) => w * 50 * 20 + PI * 64 * 10 - 50 * 16 * (1 - PI / 4) };
}
