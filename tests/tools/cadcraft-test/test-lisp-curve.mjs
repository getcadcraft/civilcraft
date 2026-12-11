#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * test-lisp-curve.mjs — LISP's curve functions, vlax-curve-… (MW.173), without a browser: every function on every curve
 * kind against values worked out by formula, a fine numeric sum for the spline, MEASURE's own marks, round trips, nil out
 * of range, a catchable error on a non-curve, and the names through the interpreter.
 *
 *   node tools/cadcraft-test/test-lisp-curve.mjs [--build dev|x.y] [--verbose]
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const bi = args.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', bi >= 0 ? args[bi + 1] : 'dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);

const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js');
const { curveCall, curveOf, NOT_A_CURVE } = await load('lisp/curve.js');
const { CadHost } = await load('lisp/host-cad.js');
const { createLisp } = await load('lisp/runtime.js');
const { show } = await load('lisp/types.js');
const { knownMissing } = await load('lisp/missing.js');
const { measurePoints } = await load('draft-small.js');
const Sp = await load('spline.js');
const { readDxf } = await load('dxf.js');

let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; if (args.includes('--verbose')) console.log('  ok  ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== '' ? ' — ' + JSON.stringify(extra) : '')); } };
const PI = Math.PI, TAU = 2 * PI;
const near = (a, b, tol = 1e-9) => (Array.isArray(b) ? Array.isArray(a) && b.every((v, i) => Math.abs(a[i] - v) <= tol) : typeof a === 'number' && Math.abs(a - b) <= tol);
const is = (e, op, a, want, name, tol) => { const r = curveCall(e, op, a); ok(want === null || typeof want === 'boolean' ? r === want : near(r, want, tol), name, r); };

/** Round trips at several places: distance ↔ parameter ↔ point, and the derivative against a difference quotient. */
function trips(e, name, { tol = 1e-7, deriv = true } = {}) {
  const c = curveOf(e), bad = [];
  for (const f of [0, 0.13, 0.37, 0.5, 0.81, 0.999, 1]) {
    const p = c.t0 + (c.t1 - c.t0) * f;
    const d = curveCall(e, 'GETDISTATPARAM', [p]);
    if (!near(curveCall(e, 'GETPARAMATDIST', [d]), p, tol)) bad.push(['paramAtDist', f]);
    const pt = curveCall(e, 'GETPOINTATPARAM', [p]);
    const back = curveCall(e, 'GETPARAMATPOINT', [pt]);
    if (!(near(back, p, tol) || (c.closed && f === 1 && near(back, c.t0, tol)))) bad.push(['paramAtPoint', f, back, p]);
    const q = curveCall(e, 'GETPOINTATDIST', [d]);
    if (!(near(curveCall(e, 'GETDISTATPOINT', [q]), d, tol) || (c.closed && f === 1))) bad.push(['distAtPoint', f, curveCall(e, 'GETDISTATPOINT', [q]), d]);
    if (deriv && f > 0 && f < 1 && f !== 0.5) {
      const h = 1e-5, a = c.point(p - h), m = c.point(p), b = c.point(p + h);
      const d1 = curveCall(e, 'GETFIRSTDERIV', [p]), d2 = curveCall(e, 'GETSECONDDERIV', [p]);
      const size = Math.max(1, Math.hypot(...d1));
      if (![0, 1, 2].every((i) => Math.abs((b[i] - a[i]) / (2 * h) - d1[i]) < 1e-5 * size)) bad.push(['d1', f, d1]);
      if (![0, 1, 2].every((i) => Math.abs((b[i] - 2 * m[i] + a[i]) / (h * h) - d2[i]) < 1e-3 * Math.max(size, Math.hypot(...d2)))) bad.push(['d2', f, d2]);
    }
  }
  ok(!bad.length, name + ': round trips and derivatives', bad);
}

console.log('line');
const line = { type: 'line', x1: 0, y1: 0, x2: 100, y2: 0 };
is(line, 'GETSTARTPARAM', [], 0, 'start param');
is(line, 'GETENDPARAM', [], 100, 'end param is the length');
is(line, 'GETSTARTPOINT', [], [0, 0, 0], 'start point');
is(line, 'GETENDPOINT', [], [100, 0, 0], 'end point');
is(line, 'GETPOINTATDIST', [25], [25, 0, 0], 'point at 25');
is(line, 'GETPOINTATDIST', [1e9], null, 'beyond the end: nil');
is(line, 'GETPOINTATDIST', [-1], null, 'before the start: nil');
is(line, 'GETPOINTATPARAM', [101], null, 'param out of range: nil');
is(line, 'GETFIRSTDERIV', [10], [1, 0, 0], 'first derivative is the unit direction');
is(line, 'GETSECONDDERIV', [10], [0, 0, 0], 'second is zero');
is(line, 'GETPARAMATPOINT', [[40, 0, 0]], 40, 'param at a point on it');
is(line, 'GETPARAMATPOINT', [[40, 1, 0]], null, 'a point off it: nil');
is(line, 'GETCLOSESTPOINTTO', [[30, 7, 0]], [30, 0, 0], 'closest: the foot');
is(line, 'GETCLOSESTPOINTTO', [[130, 7, 0]], [100, 0, 0], 'closest beyond the end: the end');
is(line, 'GETCLOSESTPOINTTO', [[130, 7, 0], true], [130, 0, 0], 'closest, extended: on the extension');
is(line, 'GETAREA', [], 0, 'a line has no area');
is(line, 'ISCLOSED', [], false, 'not closed');
is(line, 'ISPERIODIC', [], false, 'not periodic');
is(line, 'ISPLANAR', [], true, 'planar');
is({ type: 'line', x1: 0, y1: 0, x2: 3, y2: 0, z1: 0, z2: 4 }, 'GETENDPARAM', [], 5, 'a sloped line: its true length');
is({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, z1: 0, z2: 10 }, 'GETCLOSESTPOINTTOPROJECTION', [[4, 3, 99], [0, 0, 1]], [4, 0, 4], 'projection onto a sloped line: the nearest in that view');
is(line, 'GETCLOSESTPOINTTOPROJECTION', [[10, 5, 7], [1, 0, 1]], [3, 0, 0], 'projection along a slanted direction');
is(line, 'GETCLOSESTPOINTTOPROJECTION', [[10, 5, 7], [1, 0, 0]], null, 'a direction beside the plane: nil');
trips(line, 'line');

console.log('circle and arc');
const circle = { type: 'circle', cx: 0, cy: 0, r: 10 };
is(circle, 'GETENDPARAM', [], TAU, 'circle 0 … 2π');
is(circle, 'GETDISTATPARAM', [PI], 10 * PI, 'distance at π');
is(circle, 'GETFIRSTDERIV', [0], [0, 10, 0], 'first derivative at 0');
is(circle, 'GETSECONDDERIV', [0], [-10, 0, 0], 'second derivative at 0');
is(circle, 'GETAREA', [], 100 * PI, 'area');
is(circle, 'ISCLOSED', [], true, 'closed');
is(circle, 'ISPERIODIC', [], true, 'periodic');
is(circle, 'GETPARAMATPOINT', [[10, 0, 0]], 0, 'the seam is the start');
is(circle, 'GETPARAMATPOINT', [[10, -1e-15, 0]], 0, 'the seam from just below');
is(circle, 'GETCLOSESTPOINTTO', [[0, 25, 0]], [0, 10, 0], 'closest');
is(circle, 'GETPARAMATDIST', [20 * PI], TAU, 'the whole way round');
trips(circle, 'circle');
const arc = { type: 'arc', cx: 5, cy: 5, r: 2, a0: 3 * PI / 2, a1: PI / 2, z: 7 };
is(arc, 'GETSTARTPARAM', [], 3 * PI / 2, 'arc start angle');
is(arc, 'GETENDPARAM', [], 5 * PI / 2, 'end made larger than the start');
is(arc, 'GETPOINTATPARAM', [TAU], [7, 5, 7], 'point at angle 2π, with the elevation');
is(arc, 'GETDISTATPARAM', [5 * PI / 2], 2 * PI, 'length');
is(arc, 'GETPOINTATPARAM', [PI], null, 'an angle the arc does not cover: nil');
is(arc, 'GETAREA', [], 4 * (PI - Math.sin(PI)) / 2, 'area closed by the chord (half disc)');
is(arc, 'GETCLOSESTPOINTTO', [[0, 6, 7]], [5, 7, 7], 'closest off the sweep: the nearer end');
is(arc, 'GETCLOSESTPOINTTO', [[0, 5, 7], true], [3, 5, 7], 'extended to the full circle');
trips(arc, 'arc');

console.log('polyline');
const poly = { type: 'poly', closed: false, pts: [{ x: 0, y: 0, b: 0 }, { x: 10, y: 0, b: 1 }, { x: 10, y: 10, b: 0 }, { x: 0, y: 10, b: 0 }] };
is(poly, 'GETENDPARAM', [], 3, 'end param = segments');
is(poly, 'GETPOINTATPARAM', [1.5], [15, 5, 0], 'middle of the arc segment');
is(poly, 'GETDISTATPARAM', [2], 10 + 5 * PI, 'distance at vertex 2');
is(poly, 'GETDISTATPARAM', [3], 20 + 5 * PI, 'whole length');
is(poly, 'GETPARAMATDIST', [10 + 2.5 * PI], 1.5, 'param at the arc middle');
is(poly, 'GETPOINTATDIST', [5], [5, 0, 0], 'point at 5');
is(poly, 'GETFIRSTDERIV', [0.5], [10, 0, 0], 'derivative of a straight segment = its length');
is(poly, 'GETFIRSTDERIV', [1.5], [0, 5 * PI, 0], 'derivative on the arc: length of the arc');
is(poly, 'GETSECONDDERIV', [1.5], [-5 * PI * PI, 0, 0], 'second derivative toward the center');
is(poly, 'GETAREA', [], 100 + 12.5 * PI, 'open: area as if closed');
is({ ...poly, closed: true }, 'GETENDPARAM', [], 4, 'closed: one more segment');
is({ ...poly, closed: true }, 'ISCLOSED', [], true, 'closed');
is({ ...poly, closed: true }, 'GETPARAMATPOINT', [[0, 0, 0]], 0, 'closed: the start vertex is 0');
is({ ...poly, closed: true }, 'GETDISTATPARAM', [4], 30 + 5 * PI, 'closed length');
is(poly, 'GETCLOSESTPOINTTO', [[20, 5, 0]], [15, 5, 0], 'closest on the arc');
is(poly, 'GETCLOSESTPOINTTO', [[-4, 11, 0]], [0, 10, 0], 'closest beyond the end');
is(poly, 'GETCLOSESTPOINTTO', [[-4, 11, 0], true], [-4, 10, 0], 'extended: past the last segment');
is(poly, 'GETCLOSESTPOINTTO', [[-4, -1, 0], true], [-4, 0, 0], 'extended: before the first segment');
const cw = { type: 'poly', closed: false, pts: [{ x: 10, y: 10, b: -1 }, { x: 10, y: 0, b: 0 }] };
is(cw, 'GETPOINTATPARAM', [0.5], [15, 5, 0], 'a clockwise arc segment runs the other way');
is(cw, 'GETFIRSTDERIV', [0], [5 * PI, 0, 0], 'and its derivative points that way');
is(cw, 'GETCLOSESTPOINTTO', [[5, 12, 0], true], [10 - 5 / Math.hypot(5, 7) * 5, 5 + 5 / Math.hypot(5, 7) * 7, 0], 'a single arc segment extends to its circle');
is({ type: 'poly', closed: true, pts: [{ x: 1e7, y: 2e7, b: 0 }, { x: 1e7 + 1, y: 2e7, b: 0 }, { x: 1e7 + 1, y: 2e7 + 1, b: 0 }, { x: 1e7, y: 2e7 + 1, b: 0 }] }, 'GETAREA', [], 1, 'area at survey coordinates', 1e-9);
trips(poly, 'polyline');
trips(cw, 'clockwise polyline');

console.log('ellipse');
const el = { type: 'ellipse', cx: 1, cy: 2, mx: 0, my: 10, ratio: 0.5, t0: 0, t1: TAU };
is(el, 'GETPOINTATPARAM', [0], [1, 12, 0], 'quarter points 0');
is(el, 'GETPOINTATPARAM', [PI / 2], [-4, 2, 0], 'quarter points π/2');
is(el, 'GETPOINTATPARAM', [PI], [1, -8, 0], 'quarter points π');
is(el, 'GETPOINTATPARAM', [3 * PI / 2], [6, 2, 0], 'quarter points 3π/2');
const h = (5 / 15) ** 2, perim = PI * 15 * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h)));
is(el, 'GETDISTATPARAM', [TAU], perim, 'perimeter (Ramanujan, 1e-4)', 1e-4);
is(el, 'GETDISTATPARAM', [PI / 2], perim / 4, 'a quarter of it', 1e-4);
is(el, 'GETAREA', [], PI * 50, 'area πab', 1e-9);
is(el, 'ISCLOSED', [], true, 'closed');
is(el, 'GETCLOSESTPOINTTO', [[1, 30, 0]], [1, 12, 0], 'closest', 1e-7);
is(el, 'GETPARAMATPOINT', [[1, 12, 0]], 0, 'the seam is the start');
trips(el, 'ellipse', { tol: 1e-6 });
const part = { ...el, t0: 0, t1: PI };
is(part, 'GETENDPARAM', [], PI, 'partial: its own end');
is(part, 'GETAREA', [], 50 * PI / 2, 'half an ellipse closed by the chord');
is(part, 'ISCLOSED', [], false, 'partial is open');
is(part, 'GETCLOSESTPOINTTO', [[30, 3, 0]], [1, 12, 0], 'closest from the side the half does not cover: the nearer end', 1e-7);
is(part, 'GETCLOSESTPOINTTO', [[30, 2, 0], true], [6, 2, 0], 'extended to the whole ellipse', 1e-7);
trips(part, 'partial ellipse', { tol: 1e-6 });

console.log('spline');
const fit = { ...Sp.fitSpline([{ x: 0, y: 0 }, { x: 20, y: 30 }, { x: 55, y: 10 }, { x: 90, y: 40 }]) };
const rat = { ...Sp.cvSpline([{ x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], { degree: 2, weights: [1, Math.SQRT1_2, 1] }) };   // a quarter circle
for (const [name, s] of [['fit spline', fit], ['rational spline', rat]]) {
  const [a, b] = Sp.domain(s), N = 200000;
  let sum = 0, area = 0, q = Sp.pointAt(s, a);
  const o = q;
  for (let i = 1; i <= N; i++) { const r = Sp.pointAt(s, a + (b - a) * i / N); sum += Math.hypot(r.x - q.x, r.y - q.y); area += (q.x - o.x) * (r.y - o.y) - (r.x - o.x) * (q.y - o.y); q = r; }
  is(s, 'GETSTARTPARAM', [], a, name + ': first knot');
  is(s, 'GETENDPARAM', [], b, name + ': last knot');
  is(s, 'GETDISTATPARAM', [b], sum, name + ': length against a fine sum (MEASURE\'s chords)', sum * 1e-3);
  is(s, 'GETAREA', [], Math.abs(area / 2), name + ': area against a fine sum', 1e-5);
  const len = curveCall(s, 'GETDISTATPARAM', [b]);
  const half = curveCall(s, 'GETPOINTATDIST', [len / 2]);
  const m = measurePoints(s, len / 2 - 1e-13 * len);
  ok(near(half, [m[0].x, m[0].y, 0], 1e-6 * len), name + ': point at half the length is where MEASURE puts it', [half, m[0]]);
  trips(s, name, { tol: 1e-6 });
}
is(rat, 'GETAREA', [], 25 * PI - 50, 'rational quarter circle: area of the segment', 1e-9);
is(rat, 'GETCLOSESTPOINTTO', [[20, 20, 0]], [10 * Math.SQRT1_2, 10 * Math.SQRT1_2, 0], 'closest on a spline', 1e-7);
const mid = curveCall(rat, 'GETPOINTATPARAM', [(Sp.domain(rat)[0] + Sp.domain(rat)[1]) / 2]);
ok(near(Math.hypot(mid[0], mid[1]), 10, 1e-12), 'rational spline point lies on the circle', mid);
const per = Sp.cvSpline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], { closed: true });
is(per, 'ISCLOSED', [], true, 'a closed spline is closed');
is(per, 'ISPERIODIC', [], true, 'and periodic');

console.log('not curves, and a turned normal');
for (const e of [{ type: 'text', x: 0, y: 0, h: 1, s: 'a' }, { type: 'xline', x: 0, y: 0, dx: 1, dy: 0 }, { type: 'ray', x: 0, y: 0, dx: 1, dy: 0 }, { type: 'insert' }, { type: 'poly', pts: [] }]) {
  ok(curveCall(e, 'GETSTARTPOINT').error === NOT_A_CURVE, e.type + ' is not a curve');
}
const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'CIRCLE', '8', '0', '10', '5', '20', '0', '30', '-2', '40', '1', '210', '0', '220', '0', '230', '-1', '0', 'ENDSEC', '0', 'EOF'].join('\n');
const turned = readDxf(dxf).entities[0];
is(turned, 'GETPOINTATPARAM', [0], [-4, 0, 2], 'a circle drawn from below: world coordinates (x mirrored, z = −elevation)');

console.log('through the interpreter');
const doc = new Doc();
const ids = {};
doc.change('make', () => {
  ids.line = doc.add({ ...line, layer: '0' }, doc.entities).id;
  ids.poly = doc.add({ ...poly, layer: '0' }, doc.entities).id;
  ids.text = doc.add({ type: 'text', x: 0, y: 0, h: 1, s: 'a', layer: '0' }, doc.entities).id;
});
const host = new CadHost({ doc, engine: { host: { print: () => {} } } });
const out = [];
const L = createLisp({ host, out: (s) => out.push(s) });
const run = async (src) => { const r = await L.evalText(src); return r.ok ? show(r.value) : 'ERR ' + r.error; };
const { Ename } = await load('lisp/types.js');
const { sym } = await load('lisp/types.js');
for (const [k, id] of Object.entries(ids)) L.set(sym(k + 'e'), new Ename(id));
ok((await run('(vlax-curve-getPointAtDist linee 25.0)')) === '(25.0 0.0 0.0)', 'point at distance prints as a 3D list', await run('(vlax-curve-getPointAtDist linee 25.0)'));
ok((await run('(VLAX-CURVE-GETENDPARAM linee)')) === '100.0', 'names in any case; a real', await run('(VLAX-CURVE-GETENDPARAM linee)'));
ok((await run('(vlax-curve-getPointAtDist (vlax-ename->vla-object linee) 25)')) === '(25.0 0.0 0.0)', 'a VLA object works too, and an integer distance');
ok((await run('(vlax-curve-getPointAtDist linee 1e9)')) === 'nil', 'out of range: nil');
ok((await run('(vlax-curve-isClosed polye)')) === 'nil' && (await run('(vlax-curve-isPlanar polye)')) === 'T', 'T and nil');
ok((await run('(vlax-curve-getClosestPointTo linee (vlax-3d-point 130 5 0) T)')) === '(130.0 0.0 0.0)', 'a variant point, extended', await run('(vlax-curve-getClosestPointTo linee (vlax-3d-point 130 5 0) T)'));
ok((await run('(vlax-curve-getClosestPointToProjection linee \'(3.0 4.0) \'(0 0 1))')) === '(3.0 0.0 0.0)', 'projection form');
ok((await run('(vl-catch-all-error-p (vl-catch-all-apply \'vlax-curve-getStartPoint (list texte)))')) === 'T', 'on a text: an error vl-catch-all-apply catches');
ok((await run('(vl-catch-all-error-message (vl-catch-all-apply \'vlax-curve-getStartPoint (list texte)))')) === '"' + NOT_A_CURVE + '"', 'with the message');
ok((await run('(vlax-curve-getStartPoint nil)')).startsWith('ERR bad argument type'), 'nil instead of an object: bad argument type');
ok((await run('(vlax-curve-getPointAtDist linee)')).startsWith('ERR too few'), 'too few arguments');
const NAMES = ['getStartPoint', 'getEndPoint', 'getStartParam', 'getEndParam', 'getPointAtParam', 'getParamAtPoint', 'getPointAtDist', 'getDistAtPoint', 'getDistAtParam', 'getParamAtDist',
  'getClosestPointTo', 'getClosestPointToProjection', 'getFirstDeriv', 'getSecondDeriv', 'getArea', 'isClosed', 'isPeriodic', 'isPlanar'];
for (const n of NAMES) {
  const v = await run('(type vlax-curve-' + n + ')');
  ok(/SUBR/.test(v) && !knownMissing('vlax-curve-' + n), n + ' is built and no longer listed as missing', v);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
