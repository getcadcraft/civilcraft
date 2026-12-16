#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-sketch.mjs — 0.12 ORS4.20 (lane sketch): ellipses, tangent arcs, conics, splines with degree and weights,
 * points on curves, equal curvature, reference dimensions, collinear, linked patterns (and along a curve), projected edges
 * that follow the part, and typed coordinates. Answers are checked against closed forms; rational profiles also against
 * OpenCascade (test-only oracle, never shipped); profiles are extruded on the mesh kernel.
 *   node tools/partcraft-test/test-ors4-sketch.mjs [--verbose]     (or runSketchCurveTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSketchCurveTests({ ok, section, M, oc = null }) {
  const S = await import(DEV + 'sketch.js');
  const SP = await import(DEV + 'sketch-spline.js');
  const T = await import(DEV + 'sketch-tools.js');
  const L = await import(DEV + 'sketch-link.js');
  const C = await import(DEV + 'sketch-coords.js');
  const F = await import(DEV + 'sketch-follow.js');
  const SV = await import(DEV + 'sketchview.js');
  const CLIP = await import(DEV + 'clipboard.js');
  const { solveSketch, analyze } = await import(DEV + 'solver.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const B = await import(DEV + 'brep.js');
  const X = await import(DEV + 'export.js');
  const X2 = await import(DEV + 'dxf2000-export.js');
  const SCR = await import(DEV + 'script.js');
  const KT = await import(DEV + 'krn-tools.js');
  const near = (a, b, tol = 1e-8) => Math.abs(a - b) <= tol;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message || String(e); } };
  const PI = Math.PI;
  const solved = (sk) => { const r = solveSketch(sk); return r.ok && !r.conflicts.length && !r.redundant.length; };
  const area = (sk, n = 1440) => { const pr = S.profile(sk, n); return pr.error ? NaN : Math.abs(S.loopArea(pr.loops[0])); };
  const round = (sk) => S.readSketch(JSON.parse(JSON.stringify(sk)));
  const ofType = (sk, type) => sk.entities.filter((e) => e.type === type);

  // ------------------------------------------------------------------------------------------------ ellipses
  section('ORS4.20: ellipses and elliptical arcs');
  {
    const sk = S.newSketch(), e = S.addEllipse(sk, [0, 0], [20, 0], 10);
    ok(solveSketch(sk).dof === 5, 'a free ellipse has 5 degrees of freedom (centre, major end, minor radius)');
    S.addConstraint(sk, 'coincident', [e.c, S.ORIGIN]); S.addConstraint(sk, 'horizontal', [e.c, e.m]);
    S.addConstraint(sk, 'major', [e.id], 25); S.addConstraint(sk, 'minor', [e.id], 8);
    const r = solveSketch(sk);
    ok(r.ok && r.status === 'full' && near(S.byId(sk, e.m).x, 25, 1e-6) && near(S.byId(sk, e.id).r, 8, 1e-6), 'centre, horizontal axis and two radius dimensions fully define it (a 25, b 8)');
    ok(Math.abs(area(sk, 2880) - PI * 200) < PI * 200 * 2e-6, 'its profile encloses π·a·b (to the tessellation)');
    const bs = S.curveBS(sk, S.byId(sk, e.id));
    let worst = 0;
    for (const [u0, u1] of SP.spans(bs)) for (let i = 0; i <= 50; i++) { const q = SP.pointAt(bs, u0 + (u1 - u0) * i / 50); worst = Math.max(worst, Math.abs((q[0] / 25) ** 2 + (q[1] / 8) ** 2 - 1)); }
    ok(worst < 1e-8, 'its rational B-spline form lies on the ellipse exactly (' + worst.toExponential(1) + ')');
    ok(near(SP.curvatureAt(bs, 0), 25 / 64, 1e-6), 'curvature at the end of the major axis is a / b²');
    const l = S.addLine(sk, [-40, 12], [40, 12]); S.addConstraint(sk, 'horizontal', [l.id]); S.addConstraint(sk, 'tangent', [l.id, e.id]);
    solveSketch(sk);
    ok(near(S.byId(sk, l.p1).y, 8, 1e-6), 'a line tangent to the whole ellipse sits at its top (y = 8)');
    const p = S.addPoint(sk, 3, 9); S.addConstraint(sk, 'coincident', [p, e.id]); solveSketch(sk);
    const q = S.pointXY(sk, p);
    ok(near((q[0] / 25) ** 2 + (q[1] / 8) ** 2, 1, 1e-6), 'a point on the ellipse stays on it');
    ok(round(sk).entities.some((x) => x.type === 'ellipse'), 'saved and opened');
    const bad = JSON.parse(JSON.stringify(sk)); bad.entities.find((x) => x.type === 'ellipse').r = -1;
    ok(throws(() => S.readSketch(bad)) !== null, 'a tampered ellipse is refused');
  }
  {
    const sk = S.newSketch(), e = S.addEllipse(sk, [0, 0], [20, 0], 10, { s: [20, 0], e: [-20, 0] });
    S.addLine(sk, e.e, e.s);
    ok(solved(sk) && Math.abs(area(sk) - PI * 100) < 0.01, 'half an ellipse closed by a line encloses half its area');
    const sk2 = S.newSketch(), full = S.addEllipse(sk2, [0, 0], [20, 0], 10);
    const cut = S.addLine(sk2, [-20, 0], [20, 0]);
    T.trim(sk2, full.id, [0, 10]);
    ok(solved(sk2) && ofType(sk2, 'ellipse')[0].s && Math.abs(area(sk2) - PI * 100) < 0.01, 'trimming an ellipse leaves an elliptical arc that closes with its cutter');
    ok(!!S.byId(sk2, cut.id), 'the cutting line stays');
    const sk3 = S.newSketch(), arc = S.addEllipse(sk3, [0, 0], [20, 0], 10, { s: [20, 0], e: [-20, 0] });
    S.addLine(sk3, [-5, -30], [-5, 30]); S.addLine(sk3, [5, -30], [5, 30]);
    const r = T.trim(sk3, arc.id, [0, 10]);
    ok(r.made.length === 2 && solved(sk3), 'trimming the middle of an elliptical arc leaves two arcs of one ellipse, held equal');
    const sk4 = S.newSketch(), m = S.addEllipse(sk4, [0, 0], [20, 0], 10), ax = S.addLine(sk4, [40, -10], [40, 10], { construction: true });
    const mr = T.mirror(sk4, [m.id], ax.id);
    S.addConstraint(sk4, 'minor', [m.id], 6);
    ok(solved(sk4) && ofType(sk4, 'ellipse').every((x) => near(x.r, 6, 1e-6)) && mr.relations === 3, 'a mirrored ellipse follows its original');
  }

  // ------------------------------------------------------------------------------------------------ conics and splines
  section('ORS4.20: conics; splines with a degree and weights');
  {
    for (const [rho, name] of [[0.5, 'parabola'], [Math.SQRT2 - 1, 'quarter circle']]) {
      const sk = S.newSketch(), q = S.addConic(sk, [10, 0], [10, 10], [0, 10], rho);
      const bs = S.curveBS(sk, S.byId(sk, q.id)), mid = SP.pointAt(bs, 0.5);
      if (name === 'quarter circle') ok(Array.from({ length: 21 }, (_, i) => Math.hypot(...SP.pointAt(bs, i / 20))).every((d) => near(d, 10, 1e-9)), 'a conic with rho = √2 − 1 on a square corner is an exact quarter circle');
      else ok(near(mid[0], 7.5, 1e-12) && near(mid[1], 7.5, 1e-12), 'rho 0.5: the shoulder is halfway from the chord to the apex (parabola)');
      const l1 = S.addLine(sk, [0, 0], q.p0), l2 = S.addLine(sk, q.p1, l1.p1);
      ok(solved(sk) && l2 && Number.isFinite(area(sk)), name + ': profiles with lines');
    }
    const sk = S.newSketch(), q = S.addConic(sk, [0, 0], [10, 10], [20, 0], 0.5);
    const base = S.addLine(sk, q.p1, q.p0);
    ok(Math.abs(area(sk, 2880) - 2 / 3 * 100) < 1e-3 && !!base, 'a parabola over a chord encloses 2/3 of its triangle');
    const pt = S.addPoint(sk, 10, 6); S.addConstraint(sk, 'coincident', [pt, q.id]);
    ok(solved(sk), 'a point on a conic solves');
    ok(throws(() => S.addConic(sk, [0, 0], [5, 0], [10, 0], 0.5)) && throws(() => S.addConic(sk, [0, 0], [5, 5], [10, 0], 1.2)), 'a flat apex and rho 1.2 are refused');
    const sk2 = S.newSketch(), c2 = S.addConic(sk2, [0, 0], [10, 10], [20, 0], 0.7);
    S.addLine(sk2, [10, -5], [10, 20]);
    const t = T.trim(sk2, c2.id, [15, 4]);
    const piece = S.byId(sk2, t.made[0]);
    ok(piece.type === 'spline' && piece.w && solved(sk2), 'a trimmed conic is an exact rational control spline');
    const orig = S.newSketch(), o = S.addConic(orig, [0, 0], [10, 10], [20, 0], 0.7), ob = S.curveBS(orig, S.byId(orig, o.id)), pb = S.splineCurve(sk2, piece);
    let far = 0;
    for (let i = 0; i <= 40; i++) { const [lo, hi] = SP.domain(pb), q2 = SP.pointAt(pb, lo + (hi - lo) * i / 40); far = Math.max(far, dist(q2, SP.pointAt(ob, SP.closestParam(ob, q2, 200)))); }
    ok(far < 1e-7, 'the trimmed piece lies on the original conic (' + far.toExponential(1) + ' mm)');
  }
  {
    const Q = [[0, 0], [5, 12], [15, 12], [20, 0], [30, -6], [40, 3]];
    for (const deg of [1, 2, 3, 5]) {
      const sk = S.newSketch(), s = S.addSpline(sk, Q, { kind: 'control', deg });
      ok(S.splineCurve(sk, S.byId(sk, s.id)).deg === deg, `a control spline of degree ${deg}`);
    }
    const sk = S.newSketch(), s = S.addSpline(sk, Q, { kind: 'control', deg: 4, w: [1, 2, 1, 0.5, 3, 1] });
    const back = round(sk), e = S.byId(back, s.id);
    ok(e.deg === 4 && e.w.join() === '1,2,1,0.5,3,1', 'degree and weights are saved and opened');
    const c = S.splineCurve(sk, S.byId(sk, s.id));
    const [, d1] = SP.derivsAt(c, 1.3, 1), h = 1e-6, num = [(SP.pointAt(c, 1.3 + h)[0] - SP.pointAt(c, 1.3 - h)[0]) / (2 * h), (SP.pointAt(c, 1.3 + h)[1] - SP.pointAt(c, 1.3 - h)[1]) / (2 * h)];
    ok(dist(d1, num) < 1e-5, 'a weighted spline’s derivative matches a difference quotient');
    const k = SP.insertKnot(c, 0.7);
    ok([0.2, 0.7, 1.4, 1.9].every((u) => dist(SP.pointAt(k, u), SP.pointAt(c, u)) < 1e-10), 'knot insertion keeps a weighted curve');
    ok(throws(() => S.setSplineShape(S.byId(sk, s.id), 9, null)) && throws(() => S.setSplineShape(S.byId(sk, s.id), null, [1, 1])), 'degree 9 and a short weight list are refused');
    const sc = S.newSketch(), cl = S.addSpline(sc, [[10, 0], [0, 10], [-10, 0], [0, -10]], { kind: 'control', closed: true, deg: 2, w: [1, 2, 1, 2] });
    ok(Number.isFinite(area(sc)) && S.splineCurve(sc, S.byId(sc, cl.id)).deg === 2, 'a closed weighted spline of degree 2 makes a profile');
    if (oc) {
      for (const [label, sketch, id] of [['weighted degree 4 spline', sk, s.id], ['closed weighted spline', sc, cl.id]]) {
        const bs = S.splineCurve(sketch, S.byId(sketch, id)), occ = B.splineGeom(oc, (x) => x, bs, (q) => [q[0], q[1], 0]);
        const [lo, hi] = SP.domain(bs);
        let worst = 0;
        for (let i = 0; i <= 200; i++) { const u = lo + (hi - lo) * i / 200, p = occ.EvalD0(u), q = SP.pointAt(bs, u); worst = Math.max(worst, Math.hypot(p.X() - q[0], p.Y() - q[1])); }
        ok(worst < 1e-9, `OpenCascade evaluates the ${label} the same (${worst.toExponential(1)})`);
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ tangency, curvature, collinear, tangent arcs
  section('ORS4.20: tangent arcs, equal curvature, collinear');
  {
    const sk = S.newSketch(), l = S.addLine(sk, [0, 0], [20, 0]);
    const from = C.tangentFrom(sk, l.p2);
    ok(from && near(from.dir, 0) && from.entity === l.id, 'a tangent arc leaves a line’s end along the line');
    const from0 = C.tangentFrom(sk, l.p1);
    ok(from0 && near(Math.abs(from0.dir), PI), 'and leaves its start the other way');
    C.addTyped(sk, 'tarc', [[30, 10]]);
    const a = ofType(sk, 'arc')[0], c = S.pointXY(sk, a.c);
    ok(solved(sk) && near(c[0], 20, 1e-6) && near(S.radiusOf(sk, a), 10, 1e-6) && sk.constraints.some((k) => k.type === 'tangent'), 'a typed tangent arc is joined and tangent (centre 20, radius 10)');
    const e = S.newSketch(), el = S.addEllipse(e, [0, 0], [10, 0], 5, { s: [10, 0], e: [0, 5] });
    const f = C.tangentFrom(e, el.e);
    ok(f && near(Math.abs(f.dir), PI, 1e-6), 'a tangent arc can leave the end of an elliptical arc');
  }
  {
    const sk = S.newSketch(), arc = S.addArc(sk, [0, 10], [0, 0], [10, 10]);
    const sp = S.addSpline(sk, [arc.e, [14, 18], [22, 22], [30, 20]], { kind: 'control' });
    S.addConstraint(sk, 'tangent', [arc.id, sp.id]);
    S.addConstraint(sk, 'curvature', [arc.id, sp.id]);
    ok(!sk.constraints.some((k) => k.type === 'tangent'), 'Equal curvature takes the place of a Tangent between the same two');
    ok(solved(sk), 'arc to control spline with equal curvature solves');
    const bs = S.splineCurve(sk, S.byId(sk, sp.id));
    ok(near(SP.curvatureAt(bs, 0), 1 / S.radiusOf(sk, S.byId(sk, arc.id)), 1e-9), 'the spline starts with the arc’s curvature');
    const s2 = S.newSketch(), ln = S.addLine(s2, [-10, 0], [0, 0]), fit = S.addSpline(s2, [ln.p2, [10, 3], [20, 10]]);
    S.addConstraint(s2, 'curvature', [ln.id, fit.id]);
    const b2 = (solveSketch(s2), S.splineCurve(s2, S.byId(s2, fit.id)));
    const tg = SP.derivsAt(b2, 0, 1)[1], from = S.pointXY(s2, ln.p1), to = S.pointXY(s2, ln.p2), dl = dist(from, to);
    ok(near(SP.curvatureAt(b2, 0), 0, 1e-8) && near(((to[0] - from[0]) * tg[1] - (to[1] - from[1]) * tg[0]) / dl / Math.hypot(...tg), 0, 1e-7), 'line to fit spline: no curvature at the joint, and along the line');
    ok(round(s2).constraints.some((k) => k.type === 'curvature'), 'saved and opened');
    const og = S.newSketch(), s4 = S.addSpline(og, [[0, 0], [10, 8], [20, 2]]);
    S.addConstraint(og, 'coincident', [s4.pts[0], S.ORIGIN]);
    const l4 = S.addLine(og, [-12, -3], [0, 0]); S.addConstraint(og, 'coincident', [l4.p2, S.ORIGIN]);
    ok(S.applicable(og, [l4.id, s4.id]).includes('curvature') && !!S.addConstraint(og, 'curvature', [l4.id, s4.id]) && solved(og), 'two ends that were both snapped onto the origin count as meeting');
    const s3 = S.newSketch(), a3 = S.addLine(s3, [0, 0], [10, 0]), b3 = S.addLine(s3, [20, 20], [30, 20]);
    ok(!S.applicable(s3, [a3.id, b3.id]).includes('curvature'), 'curvature is not offered for two lines');
    const col = S.newSketch(), u = S.addLine(col, [0, 0], [10, 1]), v = S.addLine(col, [15, 4], [25, 9]);
    S.addConstraint(col, 'collinear', [u.id, v.id]);
    ok(solved(col), 'collinear solves');
    const [p, q] = [S.pointXY(col, u.p1), S.pointXY(col, u.p2)];
    ok([v.p1, v.p2].every((id) => { const r = S.pointXY(col, id); return near((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), 0, 1e-6); }), 'both ends of the second line lie on the first');
  }
  {
    const sk = S.newSketch(), q = S.addSpline(sk, [[0, 0], [10, 8], [20, 0], [30, 8]]), p = S.addPoint(sk, 15, 6);
    const k = S.addConstraint(sk, 'coincident', [p, q.id]);
    const free = solveSketch(sk);
    ok(free.ok && free.dof === 9, 'a point on a spline takes away one degree of freedom (8 point + 2 − 1)');
    for (const id of q.pts) S.addConstraint(sk, 'fix', [id]);
    ok(solveSketch(sk).dof === 1, 'on a fixed spline the point keeps one (it can slide)');
    const bs = S.splineCurve(sk, S.byId(sk, q.id)), at = S.pointXY(sk, p);
    ok(dist(at, SP.pointAt(bs, SP.closestParam(bs, at, 100))) < 1e-8, 'the point is on the curve');
    solveSketch(sk, { pin: new Map([[p, [2, 9]]]) });
    const moved = S.pointXY(sk, p);
    ok(dist(moved, SP.pointAt(bs, SP.closestParam(bs, moved, 100))) < 1e-6, 'a drag keeps it on the curve');
    ok(round(sk).constraints.find((c2) => c2.id === k.id).u !== undefined, 'its place along the curve is saved');
  }

  // ------------------------------------------------------------------------------------------------ reference dimensions
  section('ORS4.20: reference (driven) dimensions');
  {
    const sk = S.newSketch(), r = S.addRect(sk, [0, 0], [30, 20]);
    const w = S.addConstraint(sk, 'distance', [r.lines[0]], 30); S.addConstraint(sk, 'distance', [r.lines[1]], 20);
    const l0 = S.byId(sk, r.lines[0]), l1 = S.byId(sk, r.lines[1]);
    const over = S.addConstraint(sk, 'distance', [l0.p1, l1.p2]);
    ok(analyze(sk).redundant.includes(over.id), 'a diagonal on a sized rectangle would over-define it');
    over.driven = true;
    let res = solveSketch(sk);
    ok(res.ok && !res.redundant.length && !res.conflicts.length, 'as a reference dimension it holds nothing');
    ok(near(over.value, Math.hypot(30, 20), 1e-7), 'and reads the size');
    w.value = 40; res = solveSketch(sk);
    ok(near(over.value, Math.hypot(40, 20), 1e-7), 'it follows a change');
    const back = round(sk).constraints.find((c2) => c2.id === over.id);
    ok(back.driven === true && near(back.value, over.value), 'saved form: the same constraint with driven: true and the measured value');
    ok(/driven|reference/.test(S.describe(over)) && SV.dimGeometry(sk, over).text.startsWith('('), 'shown in brackets and named a reference');
    const part = P.newPart(); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } }); f.sketch = sk;
    const { partAdapter } = await import(DEV + 'params-part.js');
    const keys = [...partAdapter.targets(part).keys()];
    ok(keys.includes(f.id + '.' + w.id) && !keys.includes(f.id + '.' + over.id), 'an equation can drive a driving dimension, not a reference one');
    ok(P.fileVersion(part) === 3, 'a file with one says version 3');
  }

  // ------------------------------------------------------------------------------------------------ linked patterns
  section('ORS4.20: linked patterns, and patterns along a curve');
  {
    const sk = S.newSketch(), c = S.addCircle(sk, [0, 0], 3);
    const pat = L.addPattern(sk, [c.id], { kind: 'linear', count: 4, step: [10, 0] });
    ok(ofType(sk, 'circle').length === 4 && solveSketch(sk).dof === 3, '4 holes, still 3 degrees of freedom (the original’s)');
    S.addConstraint(sk, 'radius', [c.id], 4); solveSketch(sk);
    ok(ofType(sk, 'circle').every((e) => near(e.r, 4, 1e-8)), 'resizing the original resizes every copy');
    const copy = ofType(sk, 'circle')[3];
    S.addConstraint(sk, 'distance', [S.ORIGIN, copy.c], 50);
    ok(solved(sk) && near(Math.hypot(...S.pointXY(sk, c.c)), Math.hypot(S.pointXY(sk, copy.c)[0] - 30, S.pointXY(sk, copy.c)[1]), 1e-7), 'a dimension on a copy moves the original');
    const ids = ofType(sk, 'circle').map((e) => e.id);
    L.setPattern(sk, pat.id, { count: 6 }); solveSketch(sk);
    ok(ofType(sk, 'circle').length === 6 && ids.every((id) => S.byId(sk, id)), 'the count changes and the copies that stay keep their ids');
    L.setPattern(sk, pat.id, { count: 4 }); solveSketch(sk);
    ok(ofType(sk, 'circle').length === 4, 'and back down');
    ok(round(sk).patterns?.length === 1, 'saved and opened');
    ok(throws(() => L.addPattern(sk, [copy.id], { kind: 'linear', count: 2, step: [0, 5] })) !== null, 'copies of copies are refused');
    const drag = ofType(sk, 'circle')[2];
    solveSketch(sk, { pin: new Map([[drag.c, [S.pointXY(sk, drag.c)[0], 7]]]) });
    ok(ofType(sk, 'circle').every((e) => near(S.pointXY(sk, e.c)[1], S.pointXY(sk, drag.c)[1], 1e-7)), 'dragging a copy drags them all');
    S.removeEntities(sk, [c.id]);
    ok(!sk.patterns && ofType(sk, 'circle').length === 3, 'deleting the original leaves the copies as ordinary circles');
  }
  {
    const sk = S.newSketch(), mid = S.addPoint(sk, 0, 0), c = S.addCircle(sk, [20, 0], 2);
    L.addPattern(sk, [c.id], { kind: 'circular', count: 6, center: mid, angle: 360 });
    solveSketch(sk, { pin: new Map([[mid, [5, 5]]]) });
    const m = S.pointXY(sk, mid), d = ofType(sk, 'circle').map((e) => dist(m, S.pointXY(sk, e.c)));
    ok(d.every((x) => near(x, d[0], 1e-7)), 'a circular pattern follows its centre point');
    const s2 = S.newSketch(), path = S.addSpline(s2, [[0, 0], [30, 20], [60, 0], [90, 15]]), hole = S.addCircle(s2, [0, 0], 2);
    const cp = L.addPattern(s2, [hole.id], { kind: 'curve', path: path.id, count: 5 });
    solveSketch(s2);
    const bs = () => S.splineCurve(s2, S.byId(s2, path.id));
    const along = () => ofType(s2, 'circle').map((e) => { const q = S.pointXY(s2, e.c), b = bs(), u = SP.closestParam(b, q, 200); return { off: dist(q, SP.pointAt(b, u)), s: SP.arcLength(SP.segment(b, 0, Math.max(u, 1e-9))) }; });
    let a = along();
    const gaps = a.slice(1).map((x, i) => x.s - a[i].s);
    ok(a.every((x) => x.off < 1e-6) && gaps.every((g) => near(g, gaps[0], 1e-3)), 'along a spline: on the curve, equally spaced by arc length');
    ok(near(dist(S.pointXY(s2, ofType(s2, 'circle')[4].c), [90, 15]), 0, 1e-6), 'spread to the far end');
    S.byId(s2, path.pts[3]).y = 30; solveSketch(s2);
    a = along();
    ok(a.every((x) => x.off < 1e-6) && near(dist(S.pointXY(s2, ofType(s2, 'circle')[4].c), [90, 30]), 0, 1e-6), 'and follow the path when it changes');
    ok(throws(() => L.setPattern(s2, cp.id, { spacing: 1000 })) !== null && round(s2).patterns[0].kind === 'curve', 'a spacing longer than the path is refused; saved and opened');
    const s3 = S.newSketch(), ring = S.addCircle(s3, [0, 0], 50, { construction: true }), r = S.addRect(s3, [48, -1], [52, 1]);
    L.addPattern(s3, r.lines, { kind: 'curve', path: ring.id, count: 8, align: true });
    solveSketch(s3);
    const pr = S.profile(s3);
    ok(!pr.error && pr.loops.length === 8 && pr.loops.every((lp) => near(Math.abs(S.loopArea(lp)), 8, 1e-6)), 'a shape turned along a circle: 8 closed loops of the same area');
  }

  // ------------------------------------------------------------------------------------------------ typed coordinates
  section('ORS4.20: typed coordinates and arcs');
  {
    ok(dist(C.parseCoord('3, 4', [9, 9]).xy, [3, 4]) === 0 && dist(C.parseCoord('@3,4', [10, 20]).xy, [13, 24]) === 0, 'x, y and @dx, dy');
    ok(dist(C.parseCoord('10<90', [5, 5]).xy, [0, 10]) === 0 && dist(C.parseCoord('@10<180', [5, 5]).xy, [-5, 5]) === 0, 'd<a and @d<a, quarter turns exact');
    ok(dist(C.parseCoord('@10<30', [0, 0]).xy, [10 * Math.cos(PI / 6), 5]) < 1e-12 && dist(C.parseCoord('#1 2', [5, 5]).xy, [1, 2]) === 0, '30 degrees; # is absolute');
    ok(C.parseCoord('@a,1') === null && C.parseCoord('1') === null && C.parseCoord('1<2<3') === null, 'nonsense is refused');
    const run = (sk, kind, texts, last = [0, 0]) => { const v = C.readValues(kind, texts, last); return v.bad !== undefined ? v : C.addTyped(sk, kind, v.values); };
    const sk = S.newSketch();
    run(sk, 'line', ['0,0', '@30<0']);
    run(sk, 'line', ['30,0', '@0,20']);
    run(sk, 'arcser', ['30,20', '0,20', '15']);
    run(sk, 'line', ['0,20', '0,0']);
    ok(solved(sk) && Number.isFinite(area(sk)) && Math.abs(area(sk, 5760) - (600 + PI * 225 / 2)) < 0.01, 'typed lines and an arc make a closed profile of the right area');
    const s2 = S.newSketch();
    run(s2, 'arc3', ['10,0', '0,10', '-10,0']);
    ok(near(S.radiusOf(s2, ofType(s2, 'arc')[0]), 10), 'an arc through three typed points');
    run(s2, 'arccsa', ['0,0', '5,0', '-90']);
    ok(near(S.arcAngles(s2, ofType(s2, 'arc')[1]).sweep, PI / 2), 'centre, start and a negative sweep (clockwise)');
    run(s2, 'ellipse', ['50,50', '@12,0', '5']); run(s2, 'conic', ['0,30', '@10,10', '@10,-10', '']); run(s2, 'spline', ['0,60; @10,5; @10<0']);
    ok(ofType(s2, 'ellipse').length === 1 && ofType(s2, 'conic')[0].rho === 0.5 && ofType(s2, 'spline')[0].pts.length === 3, 'typed ellipse, conic (blank rho = 0.5) and spline');
    ok(C.readValues('circle', ['0,0', '-3'], [0, 0]).bad === 1 && C.readValues('conic', ['0,0', '1,1', '2,0', '2'], [0, 0]).bad === 3, 'the field that is wrong is named');
  }

  // ------------------------------------------------------------------------------------------------ files, clipboard, DXF, script
  section('ORS4.20: DXF, script text and clipboard');
  {
    const sk = S.newSketch();
    S.addEllipse(sk, [0, 0], [20, 0], 10); S.addEllipse(sk, [60, 0], [65, 0], 12, { s: [65, 0], e: [60, 12] });
    S.addConic(sk, [0, 30], [10, 40], [20, 30], 0.3); S.addSpline(sk, [[0, 60], [5, 70], [10, 60], [15, 70]], { kind: 'control', deg: 2, w: [1, 3, 1, 1] });
    const r12 = X.dxfSketch(sk);
    ok((r12.counts.spline === 4 && r12.text.includes('POLYLINE')), 'R12 DXF writes all four as polylines');
    const d = X2.dxf2000Sketch(sk);
    ok(d.counts.ellipse === 2 && d.counts.spline === 2 && (d.text.match(/\r?\nELLIPSE\r?\n/g) || []).length === 2, 'DXF 2000 writes two true ELLIPSE entities and two SPLINEs');
    const ratios = d.text.split(/AcDbEllipse/).slice(1).map((chunk) => Number(/\n\s*40\r?\n([-\d.e]+)/.exec(chunk)[1]));
    ok(ratios.length === 2 && ratios.every((x) => x > 0 && x <= 1), 'axis ratios are at most 1 (a longer "minor" radius swaps the axes)');
    const part = P.newPart(); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    const ref = S.newSketch(); const el = S.addEllipse(ref, [0, 0], [20, 0], 10); const dim = S.addConstraint(ref, 'major', [el.id]);
    const dim2 = S.addConstraint(ref, 'minor', [el.id], undefined, { driven: true });
    S.addConic(ref, [0, 30], [10, 40], [20, 30], 0.3); S.addSpline(ref, [[0, 60], [5, 70], [10, 60], [15, 70]], { kind: 'control', deg: 2, w: [1, 3, 1, 1] });
    f.sketch = ref;
    const text = SCR.partToScript(part).text, back = SCR.scriptToPart(text);
    const bsk = (back.part || back).features?.[0]?.sketch;
    const shape = (list) => JSON.stringify(list.map((e) => [e.id, e.type, e.rho ?? null, e.deg ?? null, e.w ?? null]).sort((x, y) => x[0].localeCompare(y[0])));
    ok(!!bsk && shape(bsk.entities) === shape(ref.entities), 'the script text keeps ellipses, conics, degree and weights');
    ok(!!bsk && bsk.constraints.find((c) => c.type === 'minor')?.driven === true && !bsk.constraints.find((c) => c.type === 'major')?.driven && !!dim && !!dim2, 'and which dimensions are references');
    const opened = P.readPart(P.toJSON(part));
    ok((opened.part || opened).features[0].sketch.entities.some((e) => e.type === 'conic'), 'the part file round-trips them');
    const clip = CLIP.copySketch(sk, sk.entities.map((e) => e.id)), into = S.newSketch();
    CLIP.pasteSketch(into, clip, [100, 0]);
    ok(['ellipse', 'conic', 'spline'].every((ty) => ofType(into, ty).length === ofType(sk, ty).length) && !!round(into), 'copy and paste keeps them');
  }

  // ------------------------------------------------------------------------------------------------ mesh and exact kernels
  section('ORS4.20: profiles on the mesh kernel (and what the exact kernels do)');
  const extruded = (build, depth = 5, res = 256) => {
    const part = P.newPart(); part.resolution = res;
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    build(f.sketch);
    const ex = P.addFeature(part, 'extrude', { sketch: f.id, depth });
    const r = K.regenerate(part, M, { checkpoints: false });
    return { part, f, ex, r };
  };
  {
    const a = extruded((sk) => { S.addEllipse(sk, [0, 0], [20, 0], 10); });
    ok(a.r.results.get(a.ex.id).status === 'ok' && Math.abs(a.r.stats.volume / (PI * 200 * 5) - 1) < 2e-4, 'an extruded ellipse: π·a·b·h within the mesh’s facets (0.02 %)');
    const b = extruded((sk) => { const q = S.addConic(sk, [0, 0], [10, 10], [20, 0], 0.5); S.addLine(sk, q.p1, q.p0); }, 6);
    ok(b.r.results.get(b.ex.id).status === 'ok' && Math.abs(b.r.stats.volume / 400 - 1) < 2e-3, 'an extruded parabola over its chord: 2/3 triangle × h');
    const c = extruded((sk) => { S.addSpline(sk, [[10, 0], [0, 10], [-10, 0], [0, -10]], { kind: 'control', closed: true, deg: 2, w: [1, 2, 1, 2] }); });
    ok(c.r.results.get(c.ex.id).status === 'ok' && c.r.stats.volume > 0, 'an extruded weighted spline builds');
    const pc = B.profileCurves(a.f.sketch);
    ok(!pc.error && pc.loops[0].segs[0].type === 'spline' && pc.loops[0].segs[0].bs.w, 'profileCurves hands the exact side a rational B-spline (never an arc or a polygon)');
    ok(/spline_side/.test(throws(() => KT.orientLoops(pc.loops)) || ''), 'the Exact Solids builder refuses it by name, as it does a spline (the part is then built on the mesh kernel)');
    if (oc) {
      for (const [label, x, exact] of [['ellipse', a, PI * 200 * 5], ['parabola', b, 400]]) {
        const rb = B.regenerateBrep(x.part, oc);
        ok(rb.results.get(x.ex.id).status === 'ok' && Math.abs(rb.stats.volume / exact - 1) < 1e-6, `test oracle (OpenCascade, not shipped): the ${label} extrude is exact to 1e-6 (${rb.stats?.volume})`);
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ projected edges
  section('ORS4.20: projected edges follow the part');
  {
    const part = P.newPart();
    const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    S.addCircle(f1.sketch, [5, 5], 10);
    const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, depth: 8 });
    let r = K.regenerate(part, M, { checkpoints: false });
    const top = r.edges.find((e) => e.type === 'circle' && e.faces.includes(e1.id + '.end'));
    ok(!!top, 'the cylinder’s top edge is a named circle on the mesh kernel');
    const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    const frame = r.frames.get(f1.id);
    const made = T.projectEdge(f2.sketch, frame, top);
    ok(made.kind === 'circle' && made.follows && S.byId(f2.sketch, made.made[0]).proj.faces.length === 2, 'projected as a circle that remembers its edge');
    S.byId(f1.sketch, f1.sketch.entities.find((e) => e.type === 'circle').id).r = 14;
    e1.depth = 12;
    r = K.regenerate(part, M, { checkpoints: false });
    const pc = ofType(f2.sketch, 'circle')[0];
    ok(r.results.get(f2.id).status === 'ok' && !r.results.get(f2.id).warning && near(pc.r, 14, 1e-4), `after the part changes, the projected circle has the new radius (${pc.r})`);
    ok(r.followed?.length === 1 && r.followed[0][0] === f2.id, 'the rebuild hands the moved sketch back (for a build in a worker)');
    ok(S.readSketch(JSON.parse(JSON.stringify(f2.sketch))).entities.some((e) => e.proj), 'the link is saved');
    f1.sketch = S.newSketch(); S.addRect(f1.sketch, [0, 0], [20, 10]);
    r = K.regenerate(part, M, { checkpoints: false });
    ok(!!r.results.get(f2.id).warning && near(ofType(f2.sketch, 'circle')[0].r, 14, 1e-4), 'when the edge is gone the curve stays where it was and the sketch says so');
  }
  {
    const part = P.newPart();
    const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    const rect = S.addRect(f1.sketch, [0, 0], [30, 20]);
    const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, depth: 8 });
    let r = K.regenerate(part, M, { checkpoints: false });
    const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
    const frame = r.frames.get(f1.id);
    for (const edge of r.edges.filter((e) => e.type === 'line' && e.faces.includes(e1.id + '.end'))) T.projectEdge(f2.sketch, frame, edge);
    ok(ofType(f2.sketch, 'line').length === 4, 'four straight edges projected');
    for (const id of rect.lines) { const l = S.byId(f1.sketch, id); for (const pid of [l.p1, l.p2]) { const p = S.byId(f1.sketch, pid); if (Math.abs(p.x - 30) < 1e-6) p.x = 45; } }
    r = K.regenerate(part, M, { checkpoints: false });
    ok(r.results.get(f2.id).status === 'ok' && near(S.bounds(f2.sketch).x1, 45, 1e-4), 'they follow a wider part');
  }
  {
    const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
    const c60 = Math.cos(PI / 3), s60 = Math.sin(PI / 3);
    const edge = { type: 'circle', circ: { c: [0, 0, 0], n: [0, -s60, c60], r: 10 }, a: [10, 0, 0], b: [10, 0, 0], at: [-10, 0, 0], faces: ['f1.side:c1', 'f1.end'] };
    const sk = S.newSketch(), made = T.projectEdge(sk, frame, edge), el = S.ellipseOf(sk, ofType(sk, 'ellipse')[0]);
    ok(made.kind === 'ellipse' && near(el.a, 10) && near(el.b, 5) && solved(sk), 'a circle tilted 60° projects to the exact ellipse 10 × 5');
    const arc = { ...edge, a: [10, 0, 0], b: [-10, 0, 0], at: [0, 10 * c60, 10 * s60], faces: ['f1.side:a1', 'f1.end'] };
    const sk2 = S.newSketch(), m2 = T.projectEdge(sk2, frame, arc);
    const pts = S.tessCurve(sk2, ofType(sk2, 'ellipse')[0], 64);
    ok(m2.kind === 'ellipse_arc' && pts.every((q) => q[1] > -1e-9) && solved(sk2), 'a tilted arc projects to the elliptical arc on its own side');
    const moved = F.followSketch(sk, frame, [{ ...edge, circ: { ...edge.circ, r: 12 }, a: [12, 0, 0], b: [12, 0, 0], at: [-12, 0, 0] }]);
    ok(moved.moved === 1 && solved(sk) && near(S.ellipseOf(sk, ofType(sk, 'ellipse')[0]).a, 12, 1e-8), 'and follows a bigger one');
    ok(throws(() => T.projectEdge(S.newSketch(), frame, { ...edge, circ: { ...edge.circ, n: [0, 1, 0] } })) !== null, 'a circle seen edge-on is refused in words');
  }

  // ------------------------------------------------------------------------------------------------ MW.233
  section('MW.233: Perpendicular between a line and a circle, arc, ellipse or spline');
  {
    const lineThrough = (sk, id, p) => { const l = S.byId(sk, id), a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / dist(a, b); };
    const sk = S.newSketch(), c = S.addCircle(sk, [0, 0], 20), l = S.addLine(sk, [20, 0], [34, 9]);
    S.addConstraint(sk, 'coincident', [l.p1, c.id]);
    const k = S.addConstraint(sk, 'perpendicular', [c.id, l.id]);
    ok(k.refs[0] === l.id && !k.end && solved(sk) && lineThrough(sk, l.id, S.pointXY(sk, c.c)) < 1e-8, 'to a circle: the line (extended) passes through the centre, refs kept line then curve');
    solveSketch(sk, { pin: new Map([[c.c, [7, 12]]]) });
    ok(lineThrough(sk, l.id, S.pointXY(sk, c.c)) < 1e-8 && dist(S.pointXY(sk, l.p1), S.pointXY(sk, c.c)) - S.byId(sk, c.id).r < 1e-8, 'the circle dragged: the line still points at its centre and ends on it');
    const meet = S.perpMeet(sk, k);
    ok(dist(meet, S.pointXY(sk, l.p1)) < 1e-8, 'its symbol sits where the line meets the circle');
    ok(round(sk).constraints.some((x) => x.type === 'perpendicular'), 'saved and read');

    const sa = S.newSketch(), a = S.addArc(sa, [0, 0], [10, 0], [0, 10]), la = S.addLine(sa, [12, 3], [25, 14]);
    S.addConstraint(sa, 'perpendicular', [la.id, a.id]);
    ok(solved(sa) && lineThrough(sa, la.id, S.pointXY(sa, a.c)) < 1e-8, 'to an arc: through its centre');

    const se = S.newSketch(), e = S.addEllipse(se, [0, 0], [20, 0], 10);
    const th = 0.9, on = [20 * Math.cos(th), 10 * Math.sin(th)], le = S.addLine(se, on, [on[0] + 6, on[1] + 6]);
    const ke = S.addConstraint(se, 'perpendicular', [le.id, e.id]);
    ok(ke.end === 1 && se.constraints.some((x) => x.type === 'coincident' && x.refs[0] === le.p1 && x.refs[1] === e.id), 'to an ellipse: point-on-curve added for the end that is on it');
    const square = (sk2, line, curveId, pid) => {
      const bs = S.curveBS(sk2, S.byId(sk2, curveId)), u = SP.closestParam(bs, S.pointXY(sk2, pid)), d = SP.derivsAt(bs, u, 1)[1];
      const ln = S.byId(sk2, line), p1 = S.pointXY(sk2, ln.p1), p2 = S.pointXY(sk2, ln.p2), v = [p2[0] - p1[0], p2[1] - p1[1]];
      return [Math.abs(v[0] * d[0] + v[1] * d[1]) / (Math.hypot(...v) * Math.hypot(...d)), dist(SP.pointAt(bs, u), S.pointXY(sk2, pid))];
    };
    ok(solved(se) && square(se, le.id, e.id, le.p1).every((x) => x < 1e-6), 'the line is normal to the ellipse where it ends on it (' + square(se, le.id, e.id, le.p1).map((x) => x.toExponential(1)) + ')');

    const ss = S.newSketch(), sp = S.addSpline(ss, [[0, 0], [10, 8], [22, 6], [34, 14]]);
    const bs = S.curveBS(ss, S.byId(ss, sp.id)), [lo, hi] = SP.domain(bs), q = SP.pointAt(bs, lo + 0.37 * (hi - lo));
    const ls = S.addLine(ss, [q[0] + 0.2, q[1] - 0.2], [q[0] + 5, q[1] - 12]);
    S.addConstraint(ss, 'perpendicular', [ls.id, sp.id]);
    ok(solved(ss) && square(ss, ls.id, sp.id, ls.p1).every((x) => x < 1e-6), 'to a spline: normal where the end lies on it (' + square(ss, ls.id, sp.id, ls.p1).map((x) => x.toExponential(1)) + ')');
    solveSketch(ss, { pin: new Map([[sp.pts[1], [11, 12]]]) });
    ok(square(ss, ls.id, sp.id, ls.p1).every((x) => x < 1e-6), 'the spline reshaped: still normal where it touches');
    const rs = round(ss);
    ok(rs.constraints.find((x) => x.type === 'perpendicular').end === 1 && solved(rs), 'the end is saved and read');
    const far = S.newSketch(), fs2 = S.addSpline(far, [[0, 0], [10, 8], [22, 6]]), fl = S.addLine(far, [0, 30], [10, 40]), before = JSON.stringify(far);
    ok(throws(() => S.addConstraint(far, 'perpendicular', [fl.id, fs2.id])) === 'Put an end of the line on the curve first.' && JSON.stringify(far) === before, 'no end near the curve: refused in words, nothing added');
    ok(S.applicable(sk, [l.id, c.id]).includes('perpendicular'), 'offered for a picked line and circle');

    const part = P.newPart('v'), f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' } });
    const two = S.newSketch(), m = S.addLine(two, [0, 0], [10, 0]), n = S.addLine(two, [0, 0], [0, 10]); S.addConstraint(two, 'perpendicular', [m.id, n.id]);
    f.sketch = two;
    const vLL = P.fileVersion(part);
    f.sketch = sk;
    ok(vLL < 31 && P.fileVersion(part) === 31 && P.VERSION >= 31, `file version: two lines stay ${vLL}; a line and a circle say 31`);
    ok(P.readPart(JSON.parse(P.toJSON(part))).features[0].sketch.constraints.some((x) => x.type === 'perpendicular'), 'the part file opens again');
  }

  section('MW.233: a reference (driven) Offset distance');
  {
    const sk = S.newSketch(), r = S.addRect(sk, [0, 0], [40, 20]);
    S.addConstraint(sk, 'coincident', [S.byId(sk, r.lines[0]).p1, S.ORIGIN]);
    const off = T.offset(sk, T.chainOf(sk, r.lines[0]), -5);
    solveSketch(sk);
    const master = sk.constraints.find((x) => x.id === off.master);
    const gaps = () => r.lines.map((id, i) => S.measure(sk, 'distance', [id, off.made[i]]).value);
    ok(gaps().every((g) => near(g, 5)), 'offset by 5');
    const dof0 = analyze(sk).dof;
    master.driven = true;
    const a = analyze(sk);
    ok(a.dof === dof0 + 1 && !a.redundant.length && !a.conflicts.length, `made a reference: one degree of freedom more (${dof0} to ${a.dof}), nothing over defined`);
    const src = r.lines.map((id) => S.pointXY(sk, S.byId(sk, id).p1));
    const d = S.addConstraint(sk, 'distance', [r.lines[0], off.made[0]]);
    ok(!analyze(sk).redundant.includes(d.id), 'a distance between a source line and its copy is not redundant now');
    d.value = 8;
    const res = solveSketch(sk);
    ok(res.ok && gaps().every((g) => near(g, 8)) && near(master.value, 8), `set to 8: every piece of the copy is 8 away (${gaps().map((g) => g.toFixed(4))}), the reference reads (8)`);
    ok(r.lines.every((id, i) => dist(S.pointXY(sk, S.byId(sk, id).p1), src[i]) < 1e-9), 'the source did not move');
    ok(S.describe(master).includes('8') && /\(|reference/i.test(S.describe(master)), 'described as a reference: ' + S.describe(master));
    const back = round(sk), bm = back.constraints.find((x) => x.type === 'offset');
    ok(bm.driven === true && solveSketch(back).ok && near(bm.value, 8), 'saved and read: still a reference at 8');
    const before = analyze(sk).redundant.length;
    delete master.driven;
    ok(analyze(sk).redundant.length > before, 'making it driving beside the 8 would over-define (the app refuses)');
    master.driven = true;
    S.removeConstraints(sk, [d.id]);
    delete master.driven;
    ok(!analyze(sk).redundant.length && solveSketch(sk).ok, 'without the 8 it can drive again');
    const part = P.newPart('v'), f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' } });
    f.sketch = sk;
    const v0 = P.fileVersion(part);
    master.driven = true;
    ok(v0 < 31 && P.fileVersion(part) === 31, 'file version 31 only while the Offset is a reference');

    const rc = S.newSketch(), c = S.addCircle(rc, [0, 0], 10);
    const oc2 = T.offset(rc, T.chainOf(rc, c.id), -3), m2 = rc.constraints.find((x) => x.id === oc2.master);
    solveSketch(rc);
    m2.driven = true;
    const dd = S.addConstraint(rc, 'diameter', [oc2.made[0]]);
    dd.value = 30;
    ok(solveSketch(rc).ok && near(m2.value, 5) && near(S.byId(rc, c.id).r, 10) && near(S.byId(rc, oc2.made[0]).r, 15), 'a circle: the copy\'s diameter sets the reference offset (5); the source keeps its radius');
  }
  // ---------------------------------------------------------------- 0.15 MW.719: dimensions to a circle's near or far edge
  section('dimensions to the edge of a circle or arc (MW.719)');
  {
    const made = () => {   // a plate's left side (held) and a circle of diameter 20 to its right
      const sk = S.newSketch();
      const l = S.addLine(sk, [0, 0], [0, 60]); S.addConstraint(sk, 'fix', [l.id]);
      const c = S.addCircle(sk, [30, 30], 10); const d = S.addConstraint(sk, 'diameter', [c.id]);
      return { sk, l: l.id, c, d };
    };
    const at = (sk, c) => S.pointXY(sk, S.byId(sk, c).c);
    {
      const { sk, l, c, d } = made();
      ok(S.applicable(sk, [c.id, l]).join().includes('distance'), 'a line and a circle offer Distance');
      const k = S.addConstraint(sk, 'distance', [c.id, l], undefined, { side: ['near', 'center'] });
      ok(k.refs[0] === l && k.side.join() === 'center,near' && near(k.value, 20), 'line to the near edge: refs line first, the side follows its circle, measured 20');
      k.value = 5; ok(solved(sk) && near(at(sk, c.id)[0], 15, 1e-6) && near(S.byId(sk, c.id).r, 10, 1e-6), 'near edge 5: the centre at 15');
      d.value = 30; ok(solved(sk) && near(at(sk, c.id)[0], 20, 1e-6), 'diameter 30: the rim stays 5 from the line, the centre at 20');
      const before = JSON.stringify(sk.entities);
      S.setSides(sk, k, ['center', 'far']); ok(near(k.value, 35, 1e-6) && JSON.stringify(sk.entities) === before && solved(sk), 'Far edge: 35 and nothing moves');
      ok(S.describe(k, (v) => String(+v.toFixed(4))) === 'Distance to the far edge 35', 'described: ' + S.describe(k, (v) => String(+v.toFixed(4))));
      S.setSides(sk, k, ['center', 'center']); ok(near(k.value, 20, 1e-6) && !k.side, 'Center: 20, and no side is stored');
      S.setSides(sk, k, ['center', 'far']); d.value = 20; ok(solved(sk) && near(at(sk, c.id)[0], 25, 1e-6), 'far edge 35 held after a smaller radius');
    }
    {   // point to circle, every side
      for (const [side, want] of [['near', 20], ['far', 40], ['center', 30]]) {
        const sk = S.newSketch(); const p = S.addPoint(sk, 0, 0); S.addConstraint(sk, 'fix', [p]);
        const c = S.addCircle(sk, [30, 0], 10); const d = S.addConstraint(sk, 'diameter', [c.id]);
        const k = S.addConstraint(sk, 'distance', [p, c.id], undefined, { side: ['center', side] });
        ok(near(k.value, want), 'point to ' + side + ' measures ' + want);
        k.value = 50; ok(solved(sk) && near(at(sk, c.id)[0], side === 'near' ? 60 : side === 'far' ? 40 : 50, 1e-6), 'point to ' + side + ' 50 drives');
        d.value = 30; ok(solved(sk) && near(at(sk, c.id)[0], side === 'near' ? 65 : side === 'far' ? 35 : 50, 1e-6), 'and holds after diameter 30');
      }
    }
    {   // a point inside the circle: a near edge made there stays that way round
      const sk = S.newSketch(); const p = S.addPoint(sk, 5, 0); S.addConstraint(sk, 'fix', [p]);
      const c = S.addCircle(sk, [0, 0], 10); S.addConstraint(sk, 'fix', [S.byId(sk, c.id).c]);
      const k = S.addConstraint(sk, 'distance', [p, c.id], undefined, { side: ['center', 'near'] });
      ok(near(k.value, 5) && k.over === -1, 'inside the circle: 5 to the rim, marked as made there');
      k.value = 2; ok(solved(sk) && near(S.byId(sk, c.id).r, 7, 1e-6), 'typed 2: the radius becomes 7, the point stays inside');
      ok(/more than zero/.test(throws(() => S.addConstraint(sk, 'distance', [p, c.id], 0, { side: ['center', 'far'] })) || ''), 'zero to an edge is refused in words');
      ok(!S.applicable(sk, [S.byId(sk, c.id).c, c.id]).includes('distance'), 'a circle against its own centre is not offered');
    }
    for (const [type, k] of [['hdistance', 0], ['vdistance', 1]]) {
      for (const side of ['near', 'far']) {
        const sk = S.newSketch(); const p = S.addPoint(sk, 0, 0); S.addConstraint(sk, 'fix', [p]);
        const c = S.addCircle(sk, [-30, -20], 4); const d = S.addConstraint(sk, 'diameter', [c.id]);
        const h = S.addConstraint(sk, type, [p, c.id], undefined, { side: ['center', side] });
        const base = k === 0 ? 30 : 20, s = side === 'far' ? 1 : -1;
        ok(h.sign === -1 && near(h.value, base + s * 4), type + ' ' + side + ' measures ' + (base + s * 4) + ', the circle on the minus side');
        h.value = 50; d.value = 20; ok(solved(sk) && near(at(sk, c.id)[k], -(50 - s * 10), 1e-6), type + ' ' + side + ' 50 after a radius change keeps its side: ' + at(sk, c.id)[k]);
        const [a, b] = S.edgeEnds(sk, h); ok(near(Math.abs(b[k] - a[k]), 50, 1e-6), type + ' ' + side + ': drawn between places 50 apart');
      }
    }
    {   // two circles, far to far = the length over both
      const sk = S.newSketch(); const a = S.addCircle(sk, [0, 0], 5), b = S.addCircle(sk, [40, 0], 8);
      S.addConstraint(sk, 'fix', [S.byId(sk, a.id).c]); const da = S.addConstraint(sk, 'diameter', [a.id]); S.addConstraint(sk, 'diameter', [b.id]);
      const k = S.addConstraint(sk, 'distance', [a.id, b.id], undefined, { side: ['far', 'far'] });
      ok(near(k.value, 53), 'two circles far and far measure 53');
      k.value = 70; ok(solved(sk) && near(at(sk, b.id)[0], 57, 1e-6), 'over both 70');
      da.value = 30; ok(solved(sk) && near(at(sk, b.id)[0], 47, 1e-6), 'one radius changed: still 70 over both');
      const [p, q] = S.edgeEnds(sk, k); ok(near(p[0], -15) && near(q[0], 55), 'drawn from the outer rim to the outer rim');
      S.setSides(sk, k, ['near', 'near']); ok(near(k.value, 47 - 23), 'near and near is the gap');
      ok(/near edge to near edge/.test(S.describe(k)), 'described: ' + S.describe(k));
      for (const t of ['hdistance', 'vdistance']) ok(S.applicable(sk, [a.id, b.id]).includes(t), 'two circles offer ' + t);
    }
    {   // over-defining: the surplus one is a reference (the Dimension tool's own rule)
      const { sk, l, c } = made();
      S.addConstraint(sk, 'distance', [l, c.id], 5, { side: ['center', 'near'] });
      const x = S.addConstraint(sk, 'distance', [l, c.id]);
      ok(analyze(sk).redundant.includes(x.id), 'centre and near edge and Diameter together: the last is surplus');
    }
    {   // an arc is measured as its full circle
      const sk = S.newSketch(); const p = S.addPoint(sk, 0, 0); const a = S.addArc(sk, [20, 0], [25, 0], [20, 5]);
      const k = S.addConstraint(sk, 'distance', [p, a.id], undefined, { side: ['center', 'near'] });
      ok(near(k.value, 15), 'an arc: the near edge of its full circle, 15');
    }
    {   // file, script, reference
      const { sk, l, c, d } = made();
      const k = S.addConstraint(sk, 'distance', [l, c.id], undefined, { side: ['center', 'near'] }); k.value = 5; solveSketch(sk);
      const part = P.newPart('t'); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      const text = P.toJSON(part), j = JSON.parse(text), back = P.readPart(text).features[0].sketch;
      const b = back.constraints.find((x) => x.id === k.id);
      ok(j.version === P.VERSION && b.side.join() === 'center,near' && near(b.value, 5) && solved(back), 'file round trip: the newest version, the side is kept and drives');
      sk.constraints.splice(sk.constraints.indexOf(k), 1);
      ok(JSON.parse(P.toJSON(part)).version < P.VERSION, 'without it the file keeps its older version');
      sk.constraints.push(k);
      const out = SCR.partToScript(part), script = typeof out === 'string' ? out : out.text, again = SCR.scriptToPart(script);
      const sb = again.part.features[0].sketch.constraints.find((x) => x.type === 'distance');
      ok(/ends center, near/.test(script) && sb?.side?.join() === 'center,near' && near(sb.value, 5), 'script round trip keeps the ends');
      k.driven = true; d.value = 30; solveSketch(sk); ok(near(k.value, S.pointXY(sk, c.c)[0] - 15, 1e-6), 'a reference edge dimension follows the geometry: ' + k.value);
    }
  }

  // ------------------------------------------------------------------------------------------------ MW.642
  section('MW.642: a U or V line of a surface in a sketch');
  {
    const I = await import(DEV + 'sketch-iso.js');
    const N = await import(DEV + 'nurbs/index.js');
    const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };   // the Top plane: y up in the world
    const onSpline = (sk, id) => S.tessSpline(sk, S.byId(sk, id), 96);
    const away = (p, poly) => { let best = Infinity; for (let i = 1; i < poly.length; i++) { const a = poly[i - 1], b = poly[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; const f = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; best = Math.min(best, Math.hypot(p[0] - a[0] - dx * f, p[1] - a[1] - dy * f)); } return best; };
    // a bilinear patch: its lines are straight, and known
    const flat = { trim: null, surface: N.construct.planarPatch([[0, 30, 0], [80, 30, 0], [80, 50, -40], [0, 50, -40]]), id: 's1', name: 'Flat', kind: 'surface' };
    for (const dir of ['u', 'v']) {
      const line = I.isoLine(flat.surface, dir, 0.25), ends = [N.curve.point(line, N.curve.domain(line)[0]), N.curve.point(line, N.curve.domain(line)[1])].map((p) => [p[0], -p[2]]);
      const sk = S.newSketch(), made = I.projectIsocurve(sk, top, flat, dir, 0.25), e = S.byId(sk, made.made[0]);
      const P0 = S.pointXY(sk, e.pts[0]), P1 = S.pointXY(sk, e.pts.at(-1));
      ok(e.type === 'spline' && !e.proj && made.err < 1e-6 && dist(P0, ends[0]) < 1e-9 && dist(P1, ends[1]) < 1e-9 && e.pts.every((p) => away(S.pointXY(sk, p), ends) < 1e-9), `the ${dir} line at 0.25 of a flat patch is that straight line, a fixed spline that follows nothing`);
      ok(sk.constraints.length === 1 && sk.constraints[0].type === 'fix' && solved(sk), 'fixed by one Fix relation');
    }
    const uv = I.isoLine(flat.surface, 'u', 0.25), vv = I.isoLine(flat.surface, 'v', 0.25);
    const span = (c) => [0, 1, 2].map((k) => Math.abs(N.curve.point(c, N.curve.domain(c)[1])[k] - N.curve.point(c, N.curve.domain(c)[0])[k]));
    ok(span(uv)[0] !== span(vv)[0], 'u and v are two different lines');
    // a curved patch: a loft through three arched sections
    const sec = (z, h) => N.fit.interpolate([[0, 20, z], [25, 20 + h, z], [55, 20 + h / 2, z + 6], [80, 20, z]], 3);
    const lofted = { surface: N.construct.loft([sec(0, 10), sec(-30, 25), sec(-60, 8)]).surface, id: 's2', name: 'Skin', kind: 'surface', trim: null };
    for (const dir of ['u', 'v']) for (const share of [0, 0.5, 1]) {
      const g = I.isoShape(top, lofted.surface, dir, share), sk = S.newSketch(), made = I.projectIsocurve(sk, top, lofted, dir, share), poly = onSpline(sk, made.made[0]);
      const size = Math.max(...g.dense.map((q) => dist(q, g.dense[0])));
      const worst = Math.max(...g.dense.map((q) => away(q, poly)));
      ok(made.err <= 1e-3 * size && worst <= 1.2e-3 * size, `curved patch, along ${dir} at ${share}: the spline stays within a thousandth of the size (${worst.toFixed(4)} mm on ${size.toFixed(1)} mm)`);
    }
    // exact check of one point of the line against the surface itself
    {
      const g = I.isoShape(top, lofted.surface, 'u', 0.5), [a, b] = N.surface.domainV(lofted.surface), [ua] = N.surface.domainU(lofted.surface);
      const p = N.surface.point(lofted.surface, ua, (a + b) / 2);
      ok(dist(g.dense[0], [p[0], -p[2]]) < 1e-9, 'the line starts at the surface point (u0, v = 0.5)');
    }
    // saved and opened as an ordinary spline; a closed profile with it extrudes
    {
      const part = P.newPart(), f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
      const made = I.projectIsocurve(f.sketch, top, lofted, 'u', 0.5), e = S.byId(f.sketch, made.made[0]);
      const A = S.pointXY(f.sketch, e.pts[0]), B = S.pointXY(f.sketch, e.pts.at(-1));
      const l1 = S.addLine(f.sketch, e.pts.at(-1), [B[0], B[1] - 20]), l2 = S.addLine(f.sketch, l1.p2, [A[0], A[1] - 20]);
      S.addLine(f.sketch, l2.p2, e.pts[0]);
      const back = S.readSketch(JSON.parse(JSON.stringify(f.sketch)));
      ok(back.entities.some((x) => x.type === 'spline' && !x.proj) && solved(back), 'saved and read as an ordinary spline');
      P.addFeature(part, 'extrude', { sketch: f.id, depth: 5 });
      const r = K.regenerate(P.readPart(P.toJSON(part)), M, { checkpoints: false });
      ok([...r.results.values()].every((x) => x.status === 'ok') && r.stats?.volume > 100, `a closed profile that uses the line extrudes (${r.stats?.volume?.toFixed(1)} mm³)`);
    }
    // refusals, in words
    const front = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
    const sq = { surface: N.construct.planarPatch([[0, 0, 0], [40, 0, 0], [40, 0, -30], [0, 0, -30]]), id: 's3', kind: 'surface' };
    const said = ['u', 'v'].map((d) => throws(() => I.isoShape(front, sq.surface, d, 0.5)));
    ok(said.filter(Boolean).length === 1 && /straight out of the sketch plane/.test(said.find(Boolean)), 'a line square to the sketch plane is refused in words');
    ok(/0 to 1/.test(throws(() => I.isoShape(top, lofted.surface, 'u', 1.2)) || '') && /0 to 1/.test(throws(() => I.isoShape(top, lofted.surface, 'u', NaN)) || ''), 'a place outside 0 to 1 is refused');
    const made0 = N.construct.revolve(N.curve.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 10, -Math.PI / 2, Math.PI / 2), [0, 0, 0], [0, 1, 0], 2 * Math.PI), cyl = made0.surface || made0;
    const pole = [['u', 0], ['v', 0]].map(([d, t]) => throws(() => I.isoShape(top, cyl, d, t))).filter((m) => m && /single point/.test(m));
    ok(pole.length === 1, 'the line at a pole of a sphere is refused as a single point');
    ok(/folds back/.test(throws(() => I.isoShape(top, cyl, 'u', 0)) || ''), 'a half circle seen edge-on, which would cover itself, is refused');
    // a click on a surface in the sketch view
    const hit = I.surfaceAt(top, [flat], [20, 10]);
    ok(hit && hit.item === flat && near(hit.shareU, 0.25, 1e-6) && near(hit.shareV, 0.25, 1e-6), 'a sketch point over the surface names the surface and the place');
    ok(I.surfaceAt(top, [flat], [500, 500]) === null, 'and off it, nothing');
    ok(I.surfacesOf({ studies: { nurbs: { items: [flat, { kind: 'curve', curve: {} }] } } }).length === 1 && I.surfacesOf(P.newPart()).length === 0, 'the surfaces of the Surfaces study are listed');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const VERBOSE = process.argv.includes('--verbose');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse((await import('node:fs')).readFileSync(DEV + 'lang/en.json', 'utf8')) });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  let oc = null;
  if (!process.argv.includes('--no-oracle')) {
    const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
    oc = await occtInit({ print: () => {}, printErr: () => {} });
  }
  await runSketchCurveTests({ ok, section, M, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
