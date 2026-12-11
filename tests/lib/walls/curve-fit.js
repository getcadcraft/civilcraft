/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lib/walls/curve-fit.js — a circle, an ellipse or a smooth curve through points as a chain of wall arcs (0.14 MW.264). Host-free and
 * pure: plan millimetres in, a path out (draw.js's { points, bulges, closed } plus smooth: true), no DOM and no model.
 *
 *   circleArcs(c, r)                          the circle as two half circles, anticlockwise
 *   ellipseArcs(c, a, b, rot, { tol })        half widths a (along rot, radians) and b; arcs tangent at every joint and within tol of
 *                                             the ellipse (one quarter is fitted, the other three are its mirror images)
 *   curveArcs(points, { closed, tol })        a centripetal Catmull-Rom curve through every point, as biarcs within tol
 *   offsetSmooth(path, d)                     the path d to its left (+) or right (−): every joint moved square to its tangent, so
 *                                             arcs stay concentric and the chain stays smooth
 *   tightest(path)                            the smallest arc radius (Infinity: all straight)
 *   checkRadius(path, min)                    refuses a path with an arc radius under min, naming the radius
 *   loopArea(path)                            the signed area of a closed path with its arcs (anticlockwise > 0)
 *
 * Errors thrown: { key, r? }: 'walls.err.small' (under MIN mm), 'walls.err.curvepoints' (under three points), 'walls.err.curvetight'
 * (r = the radius, mm), 'walls.err.curveback' (it turns back on itself), 'walls.err.curvemany' (over MAX_PIECES: a larger tolerance is needed).
 */
export const MAX_PIECES = 500;
const MIN = 10, TAU = 2 * Math.PI, SAMPLES = 64, DEPTH = 14;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const len = (a) => Math.hypot(a[0], a[1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (v) => { const L = len(v); return L > 0 ? [v[0] / L, v[1] / L] : [1, 0]; };
const fail = (key, more) => { throw Object.assign(new Error(key), { key, ...more }); };

/** The arc a → b with this bulge: { C, R, theta, a0 } (null: straight). */
function arc(a, b, bulge) {
  const c = dist(a, b);
  if (!bulge || c < 1e-9) return null;
  const theta = 4 * Math.atan(bulge), k = (1 - bulge * bulge) / (4 * bulge);
  const C = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * k, (a[1] + b[1]) / 2 + (b[0] - a[0]) * k];
  return { C, R: c * (1 + bulge * bulge) / (4 * Math.abs(bulge)), theta, a0: Math.atan2(a[1] - C[1], a[0] - C[0]) };
}
/** A segment; one that is all but straight (under 0.01 mm off its chord and hardly turning) is straight. */
const seg = (a, b, bulge) => ({ a, b, bulge: Math.abs(bulge) < 1e-4 && Math.abs(bulge) * dist(a, b) / 2 < 0.01 ? 0 : bulge });
/** The unit tangent of segment s at its start (end = false) or its end. */
function tangentAt(s, end) {
  const u = unit(sub(s.b, s.a)), h = (end ? 2 : -2) * Math.atan(s.bulge || 0), c = Math.cos(h), n = Math.sin(h);
  return [u[0] * c - u[1] * n, u[0] * n + u[1] * c];
}
function segDist(p, s) {
  const k = arc(s.a, s.b, s.bulge);
  if (!k) {
    const ab = sub(s.b, s.a), L2 = dot(ab, ab), t = L2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, s.a), ab) / L2)) : 0;
    return dist(p, add(s.a, mul(ab, t)));
  }
  const f = Math.atan2(p[1] - k.C[1], p[0] - k.C[0]), d = (((f - k.a0) * Math.sign(k.theta)) % TAU + TAU) % TAU;
  return d <= Math.abs(k.theta) ? Math.abs(dist(p, k.C) - k.R) : Math.min(dist(p, s.a), dist(p, s.b));
}
const radiusOf = (s) => arc(s.a, s.b, s.bulge)?.R ?? Infinity;

/** The two arcs from p0 (tangent t0) to p1 (tangent t1) that meet tangentially (equal tangent lengths); null when there are none. */
function biarc(p0, t0, p1, t1) {
  const v = sub(p1, p0), vv = dot(v, v), t = add(t0, t1), k = 2 * (1 - dot(t0, t1)), vt = dot(v, t);
  let d;
  if (k < 1e-10) { const q = dot(v, t1); if (q <= 1e-9) return null; d = vv / (4 * q); } else d = (-vt + Math.sqrt(vt * vt + k * vv)) / k;
  if (!(d > 0) || !Number.isFinite(d)) return null;
  const j = mul(add(add(p0, p1), mul(sub(t0, t1), d)), 0.5), c0 = sub(j, p0), c1 = sub(p1, j);
  return [seg(p0, j, Math.tan(Math.atan2(cross(t0, c0), dot(t0, c0)) / 2)), seg(j, p1, Math.tan(Math.atan2(cross(c1, t1), dot(c1, t1)) / 2))];
}

/** f(u) → { p, d } (point and derivative) over [0, 1] as arcs within tol: one biarc where it is close enough, else the two halves. */
function fit(f, tol, out, u0 = 0, u1 = 1, depth = 0) {
  const A = f(u0), B = f(u1), pair = biarc(A.p, unit(A.d), B.p, unit(B.d));
  let ok = false;
  if (pair && pair.every((s) => Math.abs(4 * Math.atan(s.bulge)) <= 2 * Math.PI / 3)) {
    const pts = [];
    for (let i = 0; i <= SAMPLES; i++) pts.push(f(u0 + (u1 - u0) * i / SAMPLES).p);
    const near = tol * 0.98;
    ok = pts.every((p) => Math.min(segDist(p, pair[0]), segDist(p, pair[1])) <= near);
    // and the other way: no part of the arcs strays from the curve
    if (ok) for (const s of pair) {
      const k = arc(s.a, s.b, s.bulge);
      for (let i = 1; ok && i < 8; i++) {
        const q = k ? [k.C[0] + k.R * Math.cos(k.a0 + k.theta * i / 8), k.C[1] + k.R * Math.sin(k.a0 + k.theta * i / 8)] : add(s.a, mul(sub(s.b, s.a), i / 8));
        let best = Infinity;
        for (let j = 1; j < pts.length; j++) best = Math.min(best, segDist(q, { a: pts[j - 1], b: pts[j], bulge: 0 }));
        ok = best <= near;
      }
    }
  }
  if (ok || depth >= DEPTH) {
    // a curve that turns back on itself never fits: it is tighter than any wall
    if (!ok) fail('walls.err.curvetight', { r: Math.min(...(pair || []).map(radiusOf), dist(A.p, B.p) / 2) });
    out.push(...pair);
    if (out.length > MAX_PIECES) fail('walls.err.curvemany');
    return;
  }
  const um = (u0 + u1) / 2;
  fit(f, tol, out, u0, um, depth + 1);
  fit(f, tol, out, um, u1, depth + 1);
}

/** How far the chain turns at the joint of s and t (radians; 0 = smooth). */
const turn = (s, t) => { const a = tangentAt(s, true), b = tangentAt(t, false); return Math.abs(Math.atan2(cross(a, b), dot(a, b))); };
/** Neighbours on one circle (up to a half circle together) or in one straight line become one piece; scraps under 1 mm go. */
function tidy(segs, closed) {
  const join = (s, t) => {
    if (!s.bulge && !t.bulge) return turn(s, t) < 1e-9 ? { a: s.a, b: t.b, bulge: 0 } : null;
    const k = arc(s.a, s.b, s.bulge), l = arc(t.a, t.b, t.bulge);
    if (!k || !l || Math.sign(k.theta) !== Math.sign(l.theta) || dist(k.C, l.C) > 0.05 || Math.abs(k.R - l.R) > 0.05) return null;
    const th = k.theta + l.theta;
    return Math.abs(th) <= Math.PI + 1e-6 ? { a: s.a, b: t.b, bulge: Math.tan(th / 4) } : null;
  };
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1], m = last && join(last, s);
    if (m) out[out.length - 1] = m;
    else if (last && dist(s.a, s.b) < 1) last.b = s.b;
    else out.push({ ...s });
  }
  if (closed && out.length > 2) { const m = join(out[out.length - 1], out[0]); if (m) { out[0] = m; out.pop(); } }
  return out;
}
const pathOf = (segs, closed) => ({ points: segs.map((s) => s.a).concat(closed ? [] : [segs[segs.length - 1].b]), bulges: segs.map((s) => s.bulge), closed, smooth: true });
const segsIn = (path) => {
  const P = path.points, m = path.closed ? P.length : P.length - 1, out = [];
  for (let i = 0; i < m; i++) out.push({ a: P[i], b: P[(i + 1) % P.length], bulge: path.bulges?.[i] || 0 });
  return out;
};

export function circleArcs(c, r) {
  if (!(r >= MIN)) fail('walls.err.small');
  return { points: [[c[0] + r, c[1]], [c[0] - r, c[1]]], bulges: [1, 1], closed: true, smooth: true };
}

export function ellipseArcs(c, a, b, rot = 0, { tol = 10 } = {}) {
  if (!(a >= MIN) || !(b >= MIN)) fail('walls.err.small');
  const co = Math.cos(rot), si = Math.sin(rot), place = (p) => [c[0] + p[0] * co - p[1] * si, c[1] + p[0] * si + p[1] * co];
  const q = [];
  if (Math.abs(a - b) < 1e-6) q.push({ a: [a, 0], b: [0, b], bulge: Math.tan(Math.PI / 8) });
  else fit((u) => { const f = u * Math.PI / 2; return { p: [a * Math.cos(f), b * Math.sin(f)], d: [-a * Math.sin(f), b * Math.cos(f)] }; }, tol, q);
  // a mirror turns an arc the other way and walking it backwards turns it back: the bulge is the same in all four quarters
  const flip = (sx, sy) => { const m = (p) => [p[0] * sx, p[1] * sy]; return sx * sy > 0 ? q.map((s) => ({ a: m(s.a), b: m(s.b), bulge: s.bulge })) : q.slice().reverse().map((s) => ({ a: m(s.b), b: m(s.a), bulge: s.bulge })); };
  const all = [...flip(1, 1), ...flip(-1, 1), ...flip(-1, -1), ...flip(1, -1)];
  return pathOf(tidy(all, true).map((s) => ({ a: place(s.a), b: place(s.b), bulge: s.bulge })), true);
}

export function curveArcs(points, { closed = false, tol = 10 } = {}) {
  const P = [];
  for (const p of points) if (!P.length || dist(P[P.length - 1], p) >= MIN) P.push([p[0], p[1]]);
  if (closed && P.length > 1 && dist(P[0], P[P.length - 1]) < MIN) P.pop();
  const n = P.length;
  if (n < 3) fail('walls.err.curvepoints');
  // the neighbours of the first and last point of an open curve are its second point mirrored through the end
  const at = (i) => (closed ? P[(i + n) % n] : i < 0 ? sub(mul(P[0], 2), P[1]) : i >= n ? sub(mul(P[n - 1], 2), P[n - 2]) : P[i]);
  const gap = (i) => Math.sqrt(dist(at(i), at(i + 1)));   // centripetal knot spacing: no cusps or loops inside a span
  const slope = (i) => {
    const h0 = gap(i - 1), h1 = gap(i);
    return add(sub(mul(sub(at(i), at(i - 1)), 1 / h0), mul(sub(at(i + 1), at(i - 1)), 1 / (h0 + h1))), mul(sub(at(i + 1), at(i)), 1 / h1));
  };
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i), p1 = at(i + 1), h = gap(i), m0 = mul(slope(i), h), m1 = mul(slope(i + 1), h);
    const f = (u) => {
      const u2 = u * u, u3 = u2 * u;
      const p = [0, 1].map((k) => (2 * u3 - 3 * u2 + 1) * p0[k] + (u3 - 2 * u2 + u) * m0[k] + (-2 * u3 + 3 * u2) * p1[k] + (u3 - u2) * m1[k]);
      const d = [0, 1].map((k) => (6 * u2 - 6 * u) * (p0[k] - p1[k]) + (3 * u2 - 4 * u + 1) * m0[k] + (3 * u2 - 2 * u) * m1[k]);
      return { p, d };
    };
    fit(f, tol, out);
  }
  const segs = tidy(out, closed);
  if (segs.some((s, i) => (i || closed) && turn(segs[(i + segs.length - 1) % segs.length], s) > 0.01)) fail('walls.err.curveback');
  return pathOf(segs, closed);
}

export function offsetSmooth(path, d) {
  if (!d) return path;
  const segs = segsIn(path).map((s) => {
    const k = arc(s.a, s.b, s.bulge);
    if (k && k.R - Math.sign(k.theta) * d <= 0) fail('walls.err.curvetight', { r: k.R });
    const ta = tangentAt(s, false), tb = tangentAt(s, true);
    return { a: [s.a[0] - ta[1] * d, s.a[1] + ta[0] * d], b: [s.b[0] - tb[1] * d, s.b[1] + tb[0] * d], bulge: s.bulge };
  });
  return { ...path, ...pathOf(segs, !!path.closed) };
}

export const tightest = (path) => Math.min(Infinity, ...segsIn(path).map(radiusOf));
export function checkRadius(path, min) {
  const r = tightest(path);
  if (r < min - 1e-6) fail('walls.err.curvetight', { r });
  return path;
}
export function loopArea(path) {
  let sum = 0;
  for (const s of segsIn({ ...path, closed: true })) {
    sum += cross(s.a, s.b) / 2;
    const k = arc(s.a, s.b, s.bulge);
    if (k) sum += k.R * k.R * (k.theta - Math.sin(k.theta)) / 2;
  }
  return sum;
}
