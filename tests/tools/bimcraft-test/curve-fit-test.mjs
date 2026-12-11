#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** curve-fit-test.mjs — 0.14 MW.264: lib/walls/curve-fit.js (a circle, an ellipse, a curve through points as wall arcs) and the joints
 *  BimCraft's wallOutlines makes of them.   node tools/bimcraft-test/curve-fit-test.mjs */
import { circleArcs, ellipseArcs, curveArcs, offsetSmooth, tightest, checkRadius, loopArea } from '../../public_html/assets/apps/bimcraft/dev/walls/curve-fit.js';
import { segsOf } from '../../public_html/assets/apps/bimcraft/dev/walls/draw.js';
import { arcOf, arcLength, chordFor } from '../../public_html/assets/apps/bimcraft/dev/model-arcs.js';
import { wallOutlines } from '../../public_html/assets/apps/bimcraft/dev/model-walls.js';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const lengthOf = (path) => segsOf(path).reduce((s, x) => s + arcLength(x.a, x.b, x.bulge), 0);
const tan = (s, end) => { const h = (end ? 2 : -2) * Math.atan(s.bulge || 0), a = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) + h; return [Math.cos(a), Math.sin(a)]; };
/** The largest turn (radians) at any joint of the chain. */
function kink(path) {
  const S = segsOf(path);
  let worst = 0;
  for (let i = path.closed ? 0 : 1; i < S.length; i++) {
    const a = tan(S[(i + S.length - 1) % S.length], true), b = tan(S[i], false);
    worst = Math.max(worst, Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])));
  }
  return worst;
}
const sample = (path, n = 200) => segsOf(path).flatMap((s) => {
  const k = arcOf(s.a, s.b, s.bulge), out = [];
  for (let i = 0; i <= n; i++) out.push(k ? [k.C[0] + k.R * Math.cos(k.a0 + k.theta * i / n), k.C[1] + k.R * Math.sin(k.a0 + k.theta * i / n)] : [s.a[0] + (s.b[0] - s.a[0]) * i / n, s.a[1] + (s.b[1] - s.a[1]) * i / n]);
  return out;
});
const err = (f) => { try { f(); return null; } catch (e) { return e; } };
const info = [];

// circle
const C = circleArcs([1000, 2000], 3000);
ok(segsOf(C).length === 2 && Math.abs(lengthOf(C) - 2 * Math.PI * 3000) < 1e-6, 'circle: two arcs, length 2 pi r', lengthOf(C));
ok(kink(C) < 1e-9 && sample(C).every((p) => Math.abs(dist(p, [1000, 2000]) - 3000) < 1e-6), 'circle: smooth and on the circle');
ok(Math.abs(loopArea(C) - Math.PI * 9e6) < 1e-3, 'circle: area, anticlockwise', loopArea(C));
ok(Math.abs(tightest(offsetSmooth(C, 100)) - 2900) < 1e-6 && Math.abs(tightest(offsetSmooth(C, -100)) - 3100) < 1e-6, 'circle: offset stays concentric');
ok(err(() => circleArcs([0, 0], 5))?.key === 'walls.err.small', 'circle: too small');

// ellipse: tangent at every joint, within tolerance both ways, closed, four-way symmetric
for (const [a, b, rot, tol] of [[3000, 2000, 0, 10], [3000, 2000, 0.7, 10], [3000, 2000, 0, 1], [8000, 1000, 0, 10], [1000, 4000, -2, 10], [2000, 2000, 0.3, 10], [30000, 12000, 0, 10]]) {
  const c = [500, -700], E = ellipseArcs(c, a, b, rot, { tol }), tag = `ellipse ${a}x${b} tol ${tol}`;
  const local = (p) => { const x = p[0] - c[0], y = p[1] - c[1]; return [x * Math.cos(rot) + y * Math.sin(rot), -x * Math.sin(rot) + y * Math.cos(rot)]; };
  const truth = [];
  for (let i = 0; i < 20000; i++) { const f = i / 20000 * 2 * Math.PI; truth.push([a * Math.cos(f), b * Math.sin(f)]); }
  const arcs = sample(E).map(local);
  // distance from each point of P to the polyline Q (segments, so the sampling step does not count as deviation)
  const far = (P, Q) => Math.max(...P.map((p) => {
    let m = Infinity;
    for (let i = 1; i < Q.length; i++) {
      const a = Q[i - 1], x = Q[i][0] - a[0], y = Q[i][1] - a[1], L = x * x + y * y, u = L > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L)) : 0;
      m = Math.min(m, (p[0] - a[0] - u * x) ** 2 + (p[1] - a[1] - u * y) ** 2);
    }
    return Math.sqrt(m);
  }));
  const d1 = far(arcs.filter((_, i) => !(i % 8)), truth.concat([truth[0]])), d2 = far(truth.filter((_, i) => !(i % 40)), arcs);
  const step = 0.05;
  ok(d1 <= tol + step && d2 <= tol + step, tag + ': within tolerance', [d1, d2]);
  ok(E.closed && kink(E) < 1e-6, tag + ': no kink at any joint', kink(E));
  const S = segsOf(E);
  ok(S.every((s, i) => dist(s.b, S[(i + 1) % S.length].a) < 1e-9), tag + ': closed chain');
  info.push(`${tag}: ${S.length} pieces, shortest ${Math.min(...S.map((s) => arcLength(s.a, s.b, s.bulge))).toFixed(0)} mm`);
}

// curve through points
const pts = [[0, 0], [2500, 1500], [5000, 200], [7500, 1800], [9000, -500]];
for (const closed of [false, true]) {
  for (const tol of [10, 1]) {
    const K = curveArcs(pts, { closed, tol }), tag = `curve ${closed ? 'closed' : 'open'} tol ${tol}`;
    const S = segsOf(K);
    ok(kink(K) < 1e-6, tag + ': no kink', kink(K));
    ok(pts.every((p) => Math.min(...S.map((s) => { const k = arcOf(s.a, s.b, s.bulge); if (!k) return Math.min(dist(p, s.a), dist(p, s.b)); const f = Math.atan2(p[1] - k.C[1], p[0] - k.C[0]); const d = (((f - k.a0) * Math.sign(k.theta)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); return d <= Math.abs(k.theta) + 1e-9 ? Math.abs(dist(p, k.C) - k.R) : Math.min(dist(p, s.a), dist(p, s.b)); })) <= tol), tag + ': passes through every point');
    ok(K.closed === closed && (closed || (dist(S[0].a, pts[0]) < 1e-9 && dist(S[S.length - 1].b, pts[4]) < 1e-9)), tag + ': ends');
    info.push(`${tag}: ${S.length} pieces, shortest ${Math.min(...S.map((s) => arcLength(s.a, s.b, s.bulge))).toFixed(0)} mm, tightest R ${tightest(K).toFixed(0)}`);
  }
}
// the deviation of the fit from the curve itself: a very fine fit stands for the curve
const fine = sample(curveArcs(pts, { tol: 0.2 }), 400), coarse = sample(curveArcs(pts, { tol: 25 }), 50);
ok(coarse.every((p) => { let m = Infinity; for (const q of fine) m = Math.min(m, dist(p, q)); return m <= 26; }), 'curve: tolerance 25 stays within 25 mm');
const line = curveArcs([[0, 0], [1000, 0], [3000, 0]]);
ok(segsOf(line).length === 1 && line.bulges[0] === 0, 'curve: points in a line give one straight piece', line);
ok(err(() => curveArcs([[0, 0], [100, 0]]))?.key === 'walls.err.curvepoints', 'curve: two points refused');

// refusals
const t1 = err(() => checkRadius(circleArcs([0, 0], 100), 150));
ok(t1?.key === 'walls.err.curvetight' && Math.abs(t1.r - 100) < 1e-6, 'a radius under half the thickness is refused with the radius', t1);
const t2 = err(() => checkRadius(curveArcs([[0, 0], [2000, 0], [2100, 100], [2000, 200], [0, 200]]), 150));
ok(t2?.key === 'walls.err.curvetight' && t2.r > 0 && t2.r < 150, 'a hairpin is refused with its radius', t2?.r);
ok(err(() => curveArcs([[0, 0], [3000, 0], [1000, 0]]))?.key === 'walls.err.curveback', 'a curve that turns back on itself is refused');
ok(err(() => offsetSmooth(C, 4000))?.key === 'walls.err.curvetight', 'an offset past the centre is refused');

// BimCraft's joins on these chains, with the ends rounded as the file keeps them (length and bulge): ends meet square, no mitre notch
for (const [name, path] of [['circle', C], ['ellipse', ellipseArcs([0, 0], 3000, 2000, 0.4)], ['curve', curveArcs(pts)], ['closed curve', curveArcs(pts, { closed: true })]]) {
  const walls = segsOf(path).map((s, i) => {
    const bulge = Math.round(s.bulge * 1e9) / 1e9, L = Math.round(arcLength(s.a, s.b, s.bulge) * 1e6) / 1e6, a = s.a, u = Math.atan2(s.b[1] - a[1], s.b[0] - a[0]), c = chordFor(L, bulge);
    return { key: 'w' + i, a, b: [a[0] + Math.cos(u) * c, a[1] + Math.sin(u) * c], t: 200, bulge };
  });
  const out = wallOutlines(walls);
  let worst = 0;
  for (const w of walls) {
    const poly = out.get(w.key).bulged;
    for (const [end, back] of [['a', false], ['b', true]]) {
      const s = { a: w.a, b: w.b, bulge: w.bulge }, p = w[end], d = tan(s, back);
      // the two outline corners at this end lie half a thickness square off the end
      for (const side of [1, -1]) { const want = [p[0] - d[1] * side * 100, p[1] + d[0] * side * 100]; worst = Math.max(worst, Math.min(...poly.map((q) => dist(q, want)))); }
    }
  }
  ok(worst < 0.5, name + ': joints in the wall outlines are square (no notch)', worst);
}

console.log(info.join('\n'));
console.log(`curve-fit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
