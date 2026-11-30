#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-tween.mjs — cc-nurbs tween (lib/nurbs/tween.js, 0.12 DC.131): N curves between two curves, by parameter or by arc length.
 *   node tools/nurbs/test-tween.mjs
 * Known answers: lines give lines at equal steps; concentric circles give circles of the in-between radius (exact, rational);
 * t = 0 and t = 1 of the blend are the curves themselves; by length pairs equal fractions of length however the curves are
 * parameterised; a refit stays within its tolerance and has fewer control points; errors are codes.
 */
import * as C from '../../lib/nurbs/curve.js';
import * as F from '../../lib/nurbs/fit.js';
import * as V from '../../lib/nurbs/vec.js';
import * as T from '../../lib/nurbs/tween.js';
import * as N from '../../lib/nurbs/index.js';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x ?? ''); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const nearV = (a, b, t = 1e-9) => V.dist(a, b) <= t;
const throwsCode = (f, code) => { try { f(); return false; } catch (e) { return e.code === code; } };

// lines
{
  const a = C.line([0, 0, 0], [10, 0, 0]), b = C.line([0, 8, 0], [10, 12, 0]);
  const r = T.tween(a, b, 3);
  ok(r.curves.length === 3 && !r.reversed, 'three curves between two lines');
  r.curves.forEach((c, i) => {
    const t = (i + 1) / 4, e = C.endsOf(c);
    ok(nearV(e.start, [0, 8 * t + 0 * t, 0]) && nearV(e.end, [10, 12 * t, 0]), 'line ' + (i + 1) + ': ends at the blended ends', JSON.stringify(e));
    ok(nearV(C.point(c, 0.5), [5, (8 * t + 12 * t) / 2, 0]), 'line ' + (i + 1) + ': middle point blended');
  });
}
// concentric circles: rational, exact
{
  const a = C.circle([0, 0, 0], [0, 0, 1], 10), b = C.circle([0, 0, 0], [0, 0, 1], 20);
  const r = T.tween(a, b, 3);
  let worst = 0;
  r.curves.forEach((c, i) => {
    const R = 10 + 10 * (i + 1) / 4;
    for (let k = 0; k <= 200; k++) { const [u0, u1] = C.domain(c); worst = Math.max(worst, Math.abs(V.len(C.point(c, u0 + (u1 - u0) * k / 200)) - R)); }
  });
  ok(worst < 1e-9, 'circles: the in-between curves are circles of the in-between radius (exact), worst ' + worst);
  ok(r.curves.every((c) => c.w), 'circles stay rational');
}
// compatible: different degree and knots; t = 0 and t = 1 are the curves
{
  const a = F.interpolate([[0, 0, 0], [10, 8, 0], [20, -3, 0], [35, 5, 0], [50, 0, 0]], 3);
  const b = C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 25, 0, Math.PI);
  const [A, B] = T.compatible(a, b);
  ok(A.deg === B.deg && A.deg === 3 && A.knots.length === B.knots.length && A.knots.every((k, i) => k === B.knots[i]), 'compatible: one degree, one knot vector', A.deg + ' ' + A.knots.length);
  ok(C.sameCurve(T.blend(A, B, 0), a, 1e-9) && C.sameCurve(T.blend(A, B, 1), b, 1e-9), 'blend at 0 and 1 is the curve itself (degree elevation and knot insertion exact)');
  ok(C.sameCurve(A, a, 1e-9) && C.sameCurve(B, b, 1e-9), 'compatible changes no shape');
  const r = T.tween(a, b, 2);
  ok(r.curves.length === 2 && r.curves.every((c) => c.deg === 3), 'tween of a spline and an arc: cubic, rational');
}
// direction: the second curve turned round when its far end is the near one
{
  const a = C.line([0, 0, 0], [10, 0, 0]), b = C.line([10, 5, 0], [0, 5, 0]);
  const r = T.tween(a, b, 1);
  ok(r.reversed && nearV(C.endsOf(r.curves[0]).start, [0, 2.5, 0]), 'opposite direction: turned round (no twist)');
  const r2 = T.tween(a, b, 1, { align: false });
  ok(!r2.reversed && nearV(C.endsOf(r2.curves[0]).start, [5, 2.5, 0]), 'align off: used as given');
}
// by length vs by parameter, on curves whose parameter speeds differ
{
  const a = C.line([0, 0, 0], [30, 0, 0]);
  const b = { deg: 2, knots: [0, 0, 0, 1, 1, 1], cvs: [[0, 10, 0], [2, 40, 0], [30, 10, 0]], w: null };   // dwells near its start: parameter speed far from even
  const byLen = T.tween(a, b, 1, { match: 'length', tol: 0.001 }), byPar = T.tween(a, b, 1, { match: 'param' });
  const cL = byLen.curves[0], cP = byPar.curves[0];
  const la = T.lengthMap(a), lb = T.lengthMap(b);
  let worstL = 0, worstP = 0;
  for (let k = 0; k <= 60; k++) {
    const s = k / 60, want = V.comb(C.point(a, la(s)), 0.5, C.point(b, lb(s)), 0.5);
    worstL = Math.max(worstL, C.closestParam(cL, want).d);
    worstP = Math.max(worstP, C.closestParam(cP, want).d);
  }
  ok(worstL <= 0.001 * 1.01, 'by length: the tween passes through the pairs of equal length fractions within tol, worst ' + worstL);
  ok(byLen.deviation <= 0.001 + 1e-12, 'by length: reported deviation within tol ' + byLen.deviation);
  ok(Math.abs(C.arcLength(a, 0, la(0.25)) - 7.5) < 1e-9 && Math.abs(C.arcLength(b, 0, lb(0.25)) - 0.25 * C.arcLength(b)) < 1e-7, 'lengthMap: the parameter at a quarter of the length is a quarter of the length');
  ok(worstP > 0.5, 'by parameter differs clearly from by length on these curves (' + worstP.toFixed(3) + ')');
  ok(near(lb(0), 0) && near(lb(1), 1) && lb(0.1) < lb(0.2) && lb(0.2) < lb(0.9), 'lengthMap runs 0 to 1, increasing');
  const q = T.lengthMap(C.circle([0, 0, 0], [0, 0, 1], 5));
  ok(near(q(0.25), 0.25, 1e-9) && near(q(0.5), 0.5, 1e-9), 'lengthMap of a circle: quarter and half');
}
// by length, closed shapes, count
{
  const a = C.circle([0, 0, 0], [0, 0, 1], 10), b = C.circle([5, 0, 0], [0, 0, 1], 20);
  const r = T.tween(a, b, 4, { match: 'length', tol: 0.001 });
  ok(r.curves.length === 4, 'by length: four curves');
  // t = 2/5: a circle of radius 14 centred on (2, 0)
  const c = r.curves[1]; let worst = 0;
  for (let k = 0; k <= 100; k++) { const p = C.point(c, k / 100); worst = Math.max(worst, Math.abs(V.dist(p, [2, 0, 0]) - 14)); }
  ok(worst <= 0.0011, 'by length: circle to circle gives circles (within tol), worst ' + worst);
  ok(nearV(C.endsOf(c).start, C.endsOf(c).end, 1e-6), 'closed in, closed out');
}
// refit
{
  const a = F.interpolate(Array.from({ length: 14 }, (_, i) => [i * 5, 6 * Math.sin(i * 0.7), 0]), 3);
  const b = F.interpolate(Array.from({ length: 14 }, (_, i) => [i * 5, 20 + 4 * Math.cos(i * 0.5), 0]), 3);
  const exact = T.tween(a, b, 1).curves[0], rf = T.tween(a, b, 1, { refit: true, tol: 0.05 });
  const c = rf.curves[0];
  ok(c.cvs.length < exact.cvs.length, 'refit: fewer control points (' + c.cvs.length + ' < ' + exact.cvs.length + ')');
  let worst = 0; for (let k = 0; k <= 400; k++) worst = Math.max(worst, C.closestParam(exact, C.point(c, k / 400)).d);
  ok(worst <= 0.05 + 1e-9 && rf.deviation <= 0.05, 'refit: within the tolerance of the exact blend, worst ' + worst);
}
// errors and limits
ok(throwsCode(() => T.tween(C.line([0, 0, 0], [1, 0, 0]), C.line([0, 1, 0], [1, 1, 0]), 0), 'nurbs.err.tween_count'), 'count 0 refused');
ok(throwsCode(() => T.tween(C.line([0, 0, 0], [1, 0, 0]), C.line([0, 1, 0], [1, 1, 0]), 2.5), 'nurbs.err.tween_count'), 'count must be whole');
ok(throwsCode(() => T.tween(C.line([0, 0, 0], [1, 0, 0]), C.line([0, 1, 0], [1, 1, 0]), T.MAX_COUNT + 1), 'nurbs.err.tween_count'), 'count over the limit refused');
ok(throwsCode(() => T.tween(C.line([0, 0, 0], [1, 0, 0]), C.line([0, 1, 0], [1, 1, 0]), 1, { match: 'x' }), 'nurbs.err.tween_match'), 'unknown match refused');
ok(throwsCode(() => T.tween(null, C.line([0, 0, 0], [1, 0, 0]), 1), 'nurbs.err.not_curve'), 'not a curve refused');

// the Surfaces panel's command: two curves picked, copies made as new items
{
  let d = N.doc.newDoc();
  {
    let r1 = N.doc.add(d, 'curve', C.line([0, 0, 0], [10, 0, 0]), { name: 'A' }); d = r1.doc;
    let r2 = N.doc.add(d, 'curve', C.line([0, 10, 0], [10, 14, 0]), { name: 'B' }); d = r2.doc;
    const res = N.tools.run(d, 'curve.tween', { curves: [r1.id, r2.id], copies: 4 });
    ok(res.ids.length === 4 && res.doc.items.length === 6 && res.report.tween.count === 4, 'curve.tween: four new curve items, the two picked stay', res.ids.length);
    ok(throwsCode(() => N.tools.run(d, 'curve.tween', { curves: [r1.id] }), 'nurbs.err.need'), 'curve.tween needs two curves');
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
