#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-project.mjs — cc-nurbs MW.409: Project and Pull a curve onto a surface, by numbers. */
import * as S from '../../lib/nurbs/surface.js';
import * as C from '../../lib/nurbs/curve.js';
import * as K from '../../lib/nurbs/construct.js';
import * as T from '../../lib/nurbs/trim.js';
import * as P from '../../lib/nurbs/project.js';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const TOL = 0.01;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sample = (c, n = 200) => { const [a, b] = C.domain(c); return Array.from({ length: n + 1 }, (_, i) => C.point(c, a + (b - a) * i / n)); };
const maxOff = (s, c) => Math.max(...sample(c).map((p) => S.closestPoint(s, p).d));
// half cylinder: axis X, radius 30, length 100, the upper half (z >= 0)
let half = K.revolve(C.line([0, 30, 0], [100, 30, 0]), [0, 0, 0], [1, 0, 0], Math.PI).surface;
if (S.point(half, 0.5, 0.5)[2] < 0) half = K.revolve(C.line([0, 30, 0], [100, 30, 0]), [0, 0, 0], [1, 0, 0], -Math.PI).surface;
// a revolve runs round u or v: the mid point must be on top
ok(Math.abs(S.point(half, 0.5, 0.5)[2] - 30) < 1e-6 || Math.abs(Math.hypot(...S.point(half, 0.5, 0.5).slice(1)) - 30) < 1e-6, 'half cylinder built');
const circ = (cx, cy, z, r = 10) => C.circle([cx, cy, z], [0, 0, 1], r);
const DOWN = [0, 0, -1];

// 1. circle R10 above the half cylinder, along -Z: one closed curve; from above it covers the circle
let r = P.projectCurve(circ(50, 0, 80), half, null, { dir: DOWN, tol: TOL });
ok(r.pieces.length === 1 && r.pieces[0].closed, 'step 1: one closed piece', JSON.stringify(r.pieces.map((p) => p.closed)));
if (r.pieces.length) {
  const c = r.pieces[0].curve;
  ok(r.pieces[0].deviation <= TOL, 'step 1: deviation within tol', String(r.pieces[0].deviation));
  ok(maxOff(half, c) <= TOL, 'step 1: every point on the surface');
  const [a, b] = C.domain(c); const e = C.endsOf(c);
  ok(dist(e.start, e.end) < 1e-9, 'step 1: closed');
  const across = Math.max(...sample(c).map((p) => Math.abs(Math.hypot(p[0] - 50, p[1]) - 10)));
  ok(across <= TOL, 'step 1: seen from above it is the circle', String(across));
  ok(Math.max(...sample(c).map((p) => Math.abs(p[2] - Math.sqrt(900 - p[1] * p[1])))) <= TOL, 'step 1: lies on radius 30');
}

// 2. over the border (x from -5 to 15): one open piece that ends on the border
r = P.projectCurve(circ(5, 0, 80), half, null, { dir: DOWN, tol: TOL });
ok(r.pieces.length === 1 && !r.pieces[0].closed, 'step 2: one open piece', String(r.pieces.length));
if (r.pieces.length) {
  const e = C.endsOf(r.pieces[0].curve);
  ok(Math.abs(e.start[0]) <= TOL && Math.abs(e.end[0]) <= TOL, 'step 2: both ends on the border x = 0', e.start[0] + ' ' + e.end[0]);
  ok(Math.max(...sample(r.pieces[0].curve).map((p) => p[0])) <= 15 + TOL && Math.min(...sample(r.pieces[0].curve).map((p) => p[0])) >= -TOL, 'step 2: nothing past the border');
}

// 3. a line above a full sphere, along -Z: one piece near side; both senses: two pieces
const sph = K.revolve(C.arc([0, 0, 0], [0, 0, 1], [1, 0, 0], 25, 0, Math.PI), [0, 0, 0], [0, 0, 1], 2 * Math.PI).surface;
const line = C.line([-10, 3, 80], [10, 3, 80]);
r = P.projectCurve(line, sph, null, { dir: DOWN, tol: TOL, both: false });
ok(r.pieces.length === 1, 'step 3: near side only: one piece', String(r.pieces.length));
if (r.pieces.length) {
  ok(sample(r.pieces[0].curve).every((p) => p[2] > 0), 'step 3: on the upper side');
  ok(r.pieces[0].deviation <= TOL && maxOff(sph, r.pieces[0].curve) <= TOL, 'step 3: on the sphere', String(r.pieces[0].deviation));
  ok(sample(r.pieces[0].curve).every((p) => Math.abs(p[1] - 3) <= TOL), 'step 3: stays in the line\'s plane (across the direction)');
}
r = P.projectCurve(line, sph, null, { dir: DOWN, tol: TOL, both: true });
ok(r.pieces.length === 2, 'step 3: both senses: two pieces', String(r.pieces.length));
if (r.pieces.length === 2) ok(r.pieces.some((p) => sample(p.curve).every((q) => q[2] < 0)) && r.pieces.some((p) => sample(p.curve).every((q) => q[2] > 0)), 'step 3: one on each side');

// 4. pull the circle onto the cylinder: on the cylinder, narrower across the curve of the cylinder than the projected one
const pulled = P.pullCurve(circ(50, 0, 40, 10), half, null, { tol: TOL });
ok(pulled.pieces.length === 1 && pulled.pieces[0].closed, 'step 4: one closed piece', String(pulled.pieces.length));
if (pulled.pieces.length) {
  const pc = pulled.pieces[0].curve, pj = P.projectCurve(circ(50, 0, 40, 10), half, null, { dir: DOWN, tol: TOL }).pieces[0].curve;
  ok(maxOff(half, pc) <= TOL, 'step 4: on the cylinder');
  const wy = (c) => Math.max(...sample(c).map((p) => Math.abs(p[1])));
  ok(wy(pc) < wy(pj) - 0.05, 'step 4: narrower than the projected curve', wy(pc) + ' vs ' + wy(pj));
}

// 6. a curve that misses entirely
r = P.projectCurve(circ(500, 0, 80), half, null, { dir: DOWN, tol: TOL });
ok(r.pieces.length === 0, 'step 6: a miss gives no piece');
r = P.projectCurve(circ(50, 0, 80), half, null, { dir: [0, 0, 1], tol: TOL });
ok(r.pieces.length === 0, 'step 6: wrong sense gives no piece');

// a trimmed hole takes no curve
const plate = K.ruled(C.line([0, 0, 0], [100, 0, 0]), C.line([0, 60, 0], [100, 60, 0])).surface;
const holed = T.addLoop(plate, null, T.circleLoop(plate, 0.5, 0.5, 0.3, 128), { hole: true });
r = P.projectCurve(circ(50, 30, 20, 5), plate, holed, { dir: DOWN, tol: TOL });
ok(r.pieces.length === 0, 'hole: a curve over a hole gives nothing', String(r.pieces.length));
r = P.projectCurve(circ(50, 30, 20, 5), plate, null, { dir: DOWN, tol: TOL });
ok(r.pieces.length === 1, 'hole: without the hole it lands');

// a plane target gives the exact flat projection (slanted direction too)
r = P.projectCurve(circ(50, 30, 20, 5), plate, null, { dir: DOWN, tol: TOL });
if (r.pieces.length) ok(Math.max(...sample(r.pieces[0].curve).map((p) => Math.abs(p[2]) + Math.abs(Math.hypot(p[0] - 50, p[1] - 30) - 5))) <= TOL, "plane: exact flat circle");
r = P.projectCurve(circ(50, 30, 20, 5), plate, null, { dir: [1, 0, -1], tol: TOL });
if (r.pieces.length) ok(Math.max(...sample(r.pieces[0].curve).map((p) => Math.abs(p[2]) + Math.abs(Math.hypot(p[0] - 70, p[1] - 30) - 5))) <= TOL, "plane: slanted direction shifts the circle");
ok(r.pieces.length === 1, 'plane: slanted gives one piece');

// the rational circle stays within tol of the source seen across the direction
r = P.projectCurve(circ(50, 0, 80, 7), half, null, { dir: DOWN, tol: TOL });
if (r.pieces.length) ok(sample(r.pieces[0].curve).every((p) => Math.abs(Math.hypot(p[0] - 50, p[1]) - 7) <= TOL), 'rational circle within tol across the direction');

// silhouette: a direction along the surface at the cylinder's side stops the piece (no noise)
r = P.projectCurve(C.line([20, -40, 0], [80, -40, 0]), half, null, { dir: [0, 1, 0], tol: TOL });
ok(r.silhouette === true || r.pieces.length === 0 || r.pieces.every((p) => p.deviation <= TOL), 'silhouette handled');
console.log('project: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
