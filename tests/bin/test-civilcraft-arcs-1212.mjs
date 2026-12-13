#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-arcs-1212.mjs — s-2678: the arc from start / end / radius, the arc from center / start / end and the conic arc, DOM-free.
 *   node bin/test-civilcraft-arcs-1212.mjs [--build dev] [--verbose]
 * By hand: start (0,0), end (10,0), radius 10 bulging up (left) is the minor arc about (5,-8.66) of 60 degrees; a conic with rho 0.5 is a parabola whose middle is (P0 + 2 P1 + P2) / 4.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const A = await imp('drawing-arcs.js'); const F = await imp('featureline.js'); const D = await imp('drawing.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const nearP = (p, q, e = 1e-6) => p && q && near(p.x, q.x, e) && near(p.y, q.y, e);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rad = (d) => d * Math.PI / 180;
const angDiff = (a, b) => { let v = (a - b) % (2 * Math.PI); if (v > Math.PI) v -= 2 * Math.PI; if (v < -Math.PI) v += 2 * Math.PI; return v; };
const line = (id, a, b) => ({ id, pts: [{ x: a[0], y: a[1], z: 0 }, { x: b[0], y: b[1], z: 0 }], closed: false });
const arcFeat = (id, c, r, a0, sweep) => { const A = [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], B = [c[0] + r * Math.cos(a0 + sweep), c[1] + r * Math.sin(a0 + sweep)]; return { id, pts: [{ x: A[0], y: A[1], z: 0, b: Math.tan(sweep / 4) }, { x: B[0], y: B[1], z: 0 }], closed: false }; };

const arcOf = F.arcOf;
const R = (p) => ({ x: p[0], y: p[1] });
// ---- start / end / radius
{
  const p = R([0, 0]), q = R([10, 0]);
  const a = A.arcFromStartEndRadius(p, q, 10, 1, false);
  ok(!a.problem, 'SER minor left builds', a);
  ok(nearP(a.c, { x: 5, y: -Math.sqrt(75) }), 'minor arc bulging left: center is on the right of the chord', a.c);
  ok(near(Math.abs(a.sweep), Math.PI / 3, 1e-9), 'minor arc is 60 degrees');
  const g = arcOf(a.pts[0], a.pts[1], a.pts[0].b);
  ok(near(g.cx, a.c.x) && near(g.cy, a.c.y) && near(g.r, 10) && near(g.sweep, a.sweep), 'the bulge rebuilds the same center, radius and sweep', g);
  // the middle of the arc is on the left (y > 0)
  const mid = { x: g.cx + g.r * Math.cos(g.a0 + g.sweep / 2), y: g.cy + g.r * Math.sin(g.a0 + g.sweep / 2) };
  ok(mid.y > 0 && near(mid.x, 5, 1e-9), 'it bulges to the left of p to q', mid);
  const b = A.arcFromStartEndRadius(p, q, 10, -1, false), gb = arcOf(b.pts[0], b.pts[1], b.pts[0].b);
  ok(near(gb.cy, 8.660254037844386, 1e-9) && b.pts[0].b > 0, 'bulging right: center above, counter-clockwise (b > 0)', gb);
  const mj = A.arcFromStartEndRadius(p, q, 10, 1, true), gm = arcOf(mj.pts[0], mj.pts[1], mj.pts[0].b);
  ok(near(Math.abs(gm.sweep), 5 * Math.PI / 3, 1e-9), 'major arc is 300 degrees', gm.sweep);
  ok(near(gm.cx, 5) && near(gm.cy, 8.660254037844386, 1e-9) && near(gm.r, 10), 'major arc bulging left has its center on the left', gm);
  const mm = { x: gm.cx + gm.r * Math.cos(gm.a0 + gm.sweep / 2), y: gm.cy + gm.r * Math.sin(gm.a0 + gm.sweep / 2) };
  ok(mm.y > 8.66, 'and its middle is far on the left', mm);
  ok(nearP(mj.pts[1], q) && dist({ x: gm.cx, y: gm.cy }, q) > 9.999999, 'the end stays on the circle');
  const half = A.arcFromStartEndRadius(p, q, 5, 1, false);
  ok(!half.problem && near(Math.abs(half.sweep), Math.PI, 1e-9) && nearP(half.c, { x: 5, y: 0 }), 'radius = half the chord: a half circle about the middle');
  ok(A.arcFromStartEndRadius(p, q, 4.9, 1).problem === 'dw.ser.small', 'a radius under half the chord is refused');
  ok(A.arcFromStartEndRadius(p, p, 3).problem === 'dw.ser.same', 'start = end is refused');
  ok(A.arcFromStartEndRadius(p, q, 0).problem === 'dw.ser.radius' && A.arcFromStartEndRadius(p, q, NaN).problem, 'a radius of zero or not a number is refused');
  // a tilted chord: the same answers by symmetry
  const t1 = A.arcFromStartEndRadius(R([3, 4]), R([3 + 6, 4 + 8]), 20, -1, true), gt = arcOf(t1.pts[0], t1.pts[1], t1.pts[0].b);
  ok(near(gt.r, 20, 1e-9) && near(dist({ x: gt.cx, y: gt.cy }, R([3, 4])), 20, 1e-9) && near(dist({ x: gt.cx, y: gt.cy }, R([9, 12])), 20, 1e-9), 'tilted chord: both ends on the circle of radius 20');
  ok(near(Math.abs(gt.sweep), 2 * Math.PI - 2 * Math.asin(10 / 40), 1e-9), 'tilted chord: the major sweep is 360 minus the minor');
}
// ---- center / start / end
{
  const c = R([0, 0]), s = R([10, 0]);
  const a = A.arcFromCenterStartEnd(c, s, R([0, 7]));
  ok(!a.problem && near(a.sweep, Math.PI / 2, 1e-12) && near(a.r, 10), 'center, start, end by a click: a quarter turn counter-clockwise (end snaps to the circle)', a);
  ok(nearP(a.pts[1], { x: 0, y: 10 }, 1e-9) && a.pts[0].b > 0, 'the end is on the circle at (0, 10), b > 0', a.pts);
  const g = arcOf(a.pts[0], a.pts[1], a.pts[0].b);
  ok(near(g.cx, 0, 1e-9) && near(g.cy, 0, 1e-9) && near(g.r, 10, 1e-9) && near(g.sweep, Math.PI / 2, 1e-9), 'the bulge rebuilds the same center');
  const back = A.arcFromCenterStartEnd(c, s, R([0, -7]));
  ok(near(back.sweep, 3 * Math.PI / 2, 1e-12), 'an end below goes the long way, counter-clockwise (270 degrees)', back.sweep);
  const ang = A.arcFromCenterStartEnd(c, s, null, 135);
  ok(near(ang.sweep, rad(135), 1e-12) && nearP(ang.pts[1], { x: -10 * Math.SQRT1_2, y: 10 * Math.SQRT1_2 }, 1e-9), 'a typed angle of 135 degrees', ang.pts[1]);
  const big = A.arcFromCenterStartEnd(c, s, null, 300), gb = arcOf(big.pts[0], big.pts[1], big.pts[0].b);
  ok(near(gb.sweep, rad(300), 1e-9) && near(gb.cx, 0, 1e-9), 'a 300 degree arc keeps its center', gb);
  ok(A.arcFromCenterStartEnd(c, s, null, 360).problem && A.arcFromCenterStartEnd(c, s, null, 0).problem === 'dw.cse.zero', '360 and 0 degrees are refused');
  ok(A.arcFromCenterStartEnd(c, c, R([1, 1])).problem, 'start on the center is refused');
}
// ---- the conic arc
{
  const P0 = R([0, 0]), P1 = R([5, 8]), P2 = R([10, 0]);
  const pm = A.conicPoint(P0, P1, P2, 0.5, 0.5);
  ok(nearP(pm, { x: 5, y: 4 }, 1e-12), 'rho 0.5 is a parabola: the middle is (P0 + 2 P1 + P2) / 4 = (5, 4)', pm);
  ok(nearP(A.conicPoint(P0, P1, P2, 0.3, 0), P0) && nearP(A.conicPoint(P0, P1, P2, 0.3, 1), P2), 'the curve starts at P0 and ends at P2');
  let onP = true; for (let i = 0; i <= 20; i++) { const q = A.conicPoint(P0, P1, P2, 0.5, i / 20); if (!near(q.y, 16 / 25 * (25 - (q.x - 5) ** 2) / 4 * 1, 1e-9)) onP = false; }
  ok(onP, 'rho 0.5: every point is on the parabola y = (16/100) (25 - (x - 5)^2)');
  // the middle moves from P0P2 toward the apex as rho grows
  const ys = [0.1, 0.3, 0.5, 0.7, 0.9].map((r) => A.conicPoint(P0, P1, P2, r, 0.5).y);
  ok(ys.every((v, i) => i === 0 || v > ys[i - 1]), 'the middle rises toward the apex with rho', ys);
  ok(near(A.conicPoint(P0, P1, P2, 0.2, 0.5).y, 1.6, 1e-12), 'by hand: rho 0.2 is w = 0.25, so the middle is 8 x 0.125 / 0.625 = 1.6 high');
  // every point is inside the apex triangle (convex hull) for any rho
  let inside = true;
  for (const rho of [0.05, 0.2, 0.4, 0.5, 0.6, 0.8, 0.95]) for (let i = 0; i <= 50; i++) { const q = A.conicPoint(P0, P1, P2, rho, i / 50); if (q.y < -1e-9 || q.y > 8 * (1 - Math.abs(q.x - 5) / 5) + 1e-9) inside = false; }
  ok(inside, 'the curve stays inside the triangle P0 P1 P2 for every rho');
  // the implicit form: u1^2 = 4 w^2 u0 u2 (barycentric); w < 1 has no real point at infinity (an ellipse), w = 1 one (parabola), w > 1 two (hyperbola)
  const disc = (rho) => { const w = rho / (1 - rho); return 16 * w * w * (w * w - 1); };
  ok(disc(0.3) < 0 && Math.abs(disc(0.5)) < 1e-9 && disc(0.7) > 0, 'rho below 0.5: ellipse, 0.5: parabola, above 0.5: hyperbola (discriminant sign)');
  ok(A.conicKind(0.2) === 'ellipse' && A.conicKind(0.5) === 'parabola' && A.conicKind(0.8) === 'hyperbola', 'conicKind names the three');
  // an ellipse (rho < 0.5) is a closed oval: the piece is a bounded bulge that does not reach the apex; the parabola/hyperbola get nearer to it
  const gap = (rho) => dist(A.conicPoint(P0, P1, P2, rho, 0.5), P1);
  ok(gap(0.2) > gap(0.5) && gap(0.5) > gap(0.8), 'the middle is nearer the apex the larger rho is', [gap(0.2), gap(0.5), gap(0.8)]);
  // rhoThrough: pass the curve through a point and read it back
  for (const rho of [0.1, 0.35, 0.5, 0.75, 0.9]) {
    const X = A.conicPoint(P0, P1, P2, rho, 0.37), r2 = A.rhoThrough(P0, P1, P2, X);
    ok(near(r2, rho, 1e-9), 'rhoThrough finds rho ' + rho, r2);
  }
  ok(A.rhoThrough(P0, P1, P2, R([5, -3])) === null && A.rhoThrough(P0, P1, P2, R([-4, 2])) === null, 'a point outside the angle at the apex has no rho');
  ok(A.rhoThrough(P0, R([5, 0]), P2, R([5, 1])) === null, 'three places in a line: no rho');
  // tolerance: the polyline is within CONIC_TOL * chord of a dense reference, for many shapes
  const shapes = [[[0, 0], [5, 8], [10, 0]], [[0, 0], [30, 1], [10, 12]], [[-5, 3], [2, 40], [60, -2]], [[0, 0], [100, 1], [0, 2]]];
  let worst = 0, maxN = 0, allOn = true;
  for (const [a, b, c] of shapes) for (const rho of [0.02, 0.2, 0.5, 0.8, 0.98, 0.999]) {
    const p0 = R(a), p1 = R(b), p2 = R(c), r = A.conicPolyline(p0, p1, p2, rho);
    if (r.problem) { allOn = false; continue; }
    maxN = Math.max(maxN, r.pts.length);
    const chord = dist(p0, p2), N = 40000;
    let m = 0;
    for (let i = 0; i <= N; i++) {
      const q = A.conicPoint(p0, p1, p2, rho, i / N);
      let best = Infinity; // distance to the nearest polyline piece: search every piece (small lists)
      for (let k = 0; k + 1 < r.pts.length; k++) { const u = r.pts[k], v = r.pts[k + 1], dx = v.x - u.x, dy = v.y - u.y, l2 = dx * dx + dy * dy, s = l2 ? Math.max(0, Math.min(1, ((q.x - u.x) * dx + (q.y - u.y) * dy) / l2)) : 0; best = Math.min(best, Math.hypot(q.x - u.x - s * dx, q.y - u.y - s * dy)); }
      m = Math.max(m, best / chord);
    }
    worst = Math.max(worst, m);
    if (!(nearP(r.pts[0], p0) && nearP(r.pts[r.pts.length - 1], p2))) allOn = false;
    if (!near(r.tol, chord / 2000, 1e-12)) allOn = false;
  }
  ok(allOn, 'the polyline starts at P0, ends at P2 and reports tol = chord / 2000');
  ok(worst <= A.CONIC_TOL, 'no point of the true curve is farther than 1/2000 of the chord from the polyline (worst ' + worst.toExponential(2) + ' of chord)', worst);
  ok(maxN < 2000, 'the polyline stays small (largest ' + maxN + ' points)', maxN);
  const flat = A.conicPolyline(R([0, 0]), R([5, 1]), R([10, 0]), 0.5), curved = A.conicPolyline(R([0, 0]), R([5, 1]), R([10, 0]), 0.5, 1 / 20);
  ok(flat.pts.length > curved.pts.length, 'a looser tolerance gives fewer points');
  // every polyline vertex is on the true curve (implicit form of the symmetric parabola)
  const par = A.conicPolyline(P0, P1, P2, 0.5);
  ok(par.pts.every((q) => near(q.y, 16 / 25 * (25 - (q.x - 5) ** 2) / 4, 1e-9)), 'every vertex of the parabola polyline is on the parabola');
  ok(A.conicPolyline(P0, P1, P2, 0).problem === 'dw.cn.rho' && A.conicPolyline(P0, P1, P2, 1).problem === 'dw.cn.rho' && A.conicPolyline(P0, P1, P2, NaN).problem === 'dw.cn.rho', 'rho must be above 0 and below 1');
  ok(A.conicPolyline(P0, R([5, 0]), P2, 0.5).problem === 'dw.cn.line' && A.conicPolyline(P0, P0, P2, 0.5).problem === 'dw.cn.bad', 'a flat or doubled triangle is refused');
  // the curve is one polyline the Drawing tab can build as a shape
  const built = D.buildShape('polyline', par.pts.map((q) => ({ x: q.x, y: q.y })), { closed: false, zAt: () => 0 });
  ok(!built.problem && built.pts.length === par.pts.length && built.closed === false, 'the polyline builds as one polyline shape', built.problem);
}
// ---- circles by 2 and 3 places
{
  const c3 = A.circleFromThreePoints(R([0, 0]), R([10, 0]), R([0, 10]));
  ok(nearP(c3.c, { x: 5, y: 5 }, 1e-9) && near(c3.r, Math.SQRT2 * 5, 1e-9), 'three places (0,0) (10,0) (0,10): center (5,5), radius 5 root 2', c3);
  const c3b = A.circleFromThreePoints(R([3, 4]), R([-5, 0]), R([5, 0]));
  ok(near(dist(c3b.c, R([3, 4])), c3b.r, 1e-9) && near(dist(c3b.c, R([-5, 0])), c3b.r, 1e-9) && near(dist(c3b.c, R([5, 0])), c3b.r, 1e-9), 'all three places are on the circle');
  ok(A.circleFromThreePoints(R([0, 0]), R([5, 5]), R([10, 10])).problem === 'dw.c3.line' && A.circleFromThreePoints(R([0, 0]), R([0, 0]), R([4, 3])).problem === 'dw.c3.line', 'places in a line, or two the same: refused');
  const c2 = A.circleFromTwoPoints(R([0, 0]), R([6, 8]));
  ok(nearP(c2.c, { x: 3, y: 4 }) && near(c2.r, 5), 'two places are the ends of a diameter: center (3,4), radius 5', c2);
  ok(A.circleFromTwoPoints(R([1, 1]), R([1, 1])).problem === 'dw.c2.same', 'the same place twice is refused');
}

// ---- the shape editor's marker: rho <-> the place on the guide from the middle of the chord to the apex (a tested pair)
{
  const P0 = R([0, 0]), P1 = R([5, 8]), P2 = R([10, 0]);   // the middle of the chord is (5, 0); the guide runs to (5, 8)
  ok(nearP(A.markerAt(P0, P1, P2, 0.5), { x: 5, y: 4 }), 'rho 0.5 (the parabola): the marker is half way up the guide, (5, 4)');
  ok(nearP(A.markerAt(P0, P1, P2, 0.25), { x: 5, y: 2 }) && nearP(A.markerAt(P0, P1, P2, 0.75), { x: 5, y: 6 }), 'rho 0.25 and 0.75 are a quarter and three quarters up');
  ok(near(A.rhoFromMarker(P0, P1, P2, R([5, 4])), 0.5) && near(A.rhoFromMarker(P0, P1, P2, R([5, 2])), 0.25), 'the reverse: (5, 4) is rho 0.5, (5, 2) is 0.25');
  let back = true; for (const r of [0.01, 0.1, 0.33, 0.5, 0.62, 0.9, 0.99]) { const X = A.markerAt(P0, P1, P2, r); if (!near(A.rhoFromMarker(P0, P1, P2, X), r, 1e-12)) back = false; }
  ok(back, 'both ways: rho -> marker -> rho gives the same rho (7 values)');
  ok(near(A.rhoFromMarker(P0, P1, P2, R([9, 4])), 0.5), 'a place beside the guide is projected on it');
  ok(near(A.rhoFromMarker(P0, P1, P2, R([5, -3])), 0.01) && near(A.rhoFromMarker(P0, P1, P2, R([5, 20])), 0.99), 'past either end it stops at the slider\'s ends, 0.01 and 0.99');
  const Q0 = R([2, 1]), Q1 = R([9, 7]), Q2 = R([12, -3]);   // a slanted triangle
  let back2 = true; for (const r of [0.2, 0.5, 0.8]) if (!near(A.rhoFromMarker(Q0, Q1, Q2, A.markerAt(Q0, Q1, Q2, r)), r, 1e-12)) back2 = false;
  ok(back2, 'it holds for a slanted triangle too');
  for (const r of [0.2, 0.5, 0.8]) { const X = A.markerAt(Q0, Q1, Q2, r), c = A.conicPoint(Q0, Q1, Q2, r, 0.5); if (!nearP(X, c, 1e-9)) back2 = false; }
  ok(back2, 'the marker IS the place where the curve (at its middle) crosses the guide: conicPoint at t = 0.5');
  ok(A.rhoFromMarker(R([0, 0]), R([5, 0]), R([10, 0]), R([5, 0])) === null, 'an apex on the chord has no guide: null');
}

console.log(`\ntest-civilcraft-arcs-1212: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
