/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel-smlib is a library; its errors are codes (krn.err.*), the host words them. */
/**
 * curves.js — cc-kernel-smlib: the curves a profile, a path or a loft section is made of, as plain data, and helpers that write
 * them. DOM-free. All points and vectors are [x, y, z] in mm; angles are radians.
 *
 *   { kind: 'line', a, b }
 *   { kind: 'arc', c, x, y, r, t0, t1 }       C(t) = c + r (cos t · x + sin t · y), t0 → t1 (t1 > t0), x ⟂ y unit
 *   { kind: 'circle', c, x, y, r }            the whole circle, counter-clockwise about x × y, starting at c + r · x
 *   { kind: 'ellipse', c, x, y, a, b, t0?, t1? }   C(t) = c + a cos t · x + b sin t · y (the whole ellipse when t0, t1 are left out)
 *   { kind: 'nurbs', degree, knots, cps: [[x, y, z]], w? }
 * An exact edge of a solid ({ c: record, t: [t0, t1] }, the shape lib/nurbs/analytic.js and this engine's topology use) is taken
 * as it is: a line record { kind: 'line', p, d }, a circle or ellipse record { kind, c, x, y, a, b }.
 *
 *   line(a, b) · arc(c, x, y, r, t0, t1) · circle(c, normal, r) · ellipse(c, x, y, a, b) · polyline(points, closed = true) → [line]
 *   rectangle(corner, x, y, w, h) → [line × 4] · frame(normal) → { x, y } (the same perpendicular pair every time)
 *   nativeCurve(curve) → the form the WebAssembly module reads, or null when the curve is not one of the above
 */

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (p) => Array.isArray(p) && p.length === 3 && p.every(isNum);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? mul(a, 1 / l) : null; };
const TAU = 2 * Math.PI;

/** A unit pair (x, y) perpendicular to `normal` with x × y = normal, chosen from the world axis the normal leans on least. */
export function frame(normal) {
  const n = unit(normal); if (!n) return null;
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  const h = ax <= ay && ax <= az ? [1, 0, 0] : (ay <= az ? [0, 1, 0] : [0, 0, 1]);
  const x = unit(add(h, mul(n, -dot(h, n))));
  return { x, y: cross(n, x) };
}

export const line = (a, b) => ({ kind: 'line', a: a.slice(), b: b.slice() });
export const arc = (c, x, y, r, t0, t1) => ({ kind: 'arc', c: c.slice(), x: x.slice(), y: y.slice(), r, t0, t1 });
export function circle(c, normal, r) { const f = frame(normal); return f ? { kind: 'circle', c: c.slice(), x: f.x, y: f.y, r } : null; }
export const ellipse = (c, x, y, a, b) => ({ kind: 'ellipse', c: c.slice(), x: x.slice(), y: y.slice(), a, b });
export function polyline(points, closed = true) {
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) out.push(line(points[i], points[i + 1]));
  if (closed && points.length > 2) out.push(line(points[points.length - 1], points[0]));
  return out;
}
export function rectangle(corner, x, y, w, h) {
  const p = (i, j) => add(corner, add(mul(x, w * i), mul(y, h * j)));
  return polyline([p(0, 0), p(1, 0), p(1, 1), p(0, 1)]);
}

const turned = (x, y, t) => ({ x: add(mul(x, Math.cos(t)), mul(y, Math.sin(t))), y: add(mul(y, Math.cos(t)), mul(x, -Math.sin(t))) });

export function nativeCurve(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.c && typeof c.c === 'object' && !Array.isArray(c.c) && Array.isArray(c.t)) {        // an exact edge: { c: record, t }
    const r = c.c, [t0, t1] = c.t;
    if (!isNum(t0) || !isNum(t1) || !(t1 > t0)) return null;
    if (r.kind === 'line') return isVec(r.p) && isVec(r.d) ? { k: 'line', a: add(r.p, mul(r.d, t0)), b: add(r.p, mul(r.d, t1)) } : null;
    if (r.kind === 'circle' || r.kind === 'ellipse') return nativeCurve(r.a === r.b ? { kind: 'arc', c: r.c, x: r.x, y: r.y, r: r.a, t0, t1 } : { kind: 'ellipse', c: r.c, x: r.x, y: r.y, a: r.a, b: r.b, t0, t1 });
    if (r.kind === 'nurbs') return nativeCurve(r);
    return null;
  }
  if (c.kind === 'line') return isVec(c.a) && isVec(c.b) ? { k: 'line', a: c.a, b: c.b } : null;
  if (c.kind === 'arc' || c.kind === 'circle') {
    if (!isVec(c.c) || !isVec(c.x) || !isVec(c.y) || !(isNum(c.r) && c.r > 0)) return null;
    const t0 = c.kind === 'circle' ? 0 : c.t0, t1 = c.kind === 'circle' ? TAU : c.t1;
    if (!isNum(t0) || !isNum(t1) || !(t1 > t0) || t1 - t0 > TAU * (1 + 1e-12)) return null;
    const f = t0 === 0 ? { x: c.x, y: c.y } : turned(c.x, c.y, t0);
    return { k: 'arc', c: c.c, x: f.x, y: f.y, r: c.r, sweep: Math.min(TAU, t1 - t0) };
  }
  if (c.kind === 'ellipse') {
    if (!isVec(c.c) || !isVec(c.x) || !isVec(c.y) || !(isNum(c.a) && c.a > 0) || !(isNum(c.b) && c.b > 0)) return null;
    const t0 = c.t0 === undefined ? 0 : c.t0, t1 = c.t1 === undefined ? t0 + TAU : c.t1;
    if (!isNum(t0) || !isNum(t1) || !(t1 > t0)) return null;
    return { k: 'ellipse', c: c.c, x: c.x, y: c.y, a: c.a, b: c.b, t0, t1 };
  }
  if (c.kind === 'nurbs') {
    if (!Number.isInteger(c.degree) || !Array.isArray(c.knots) || !Array.isArray(c.cps)) return null;
    const cps = c.cps.length && isNum(c.cps[0]) ? Array.from({ length: c.cps.length / 3 }, (_, i) => c.cps.slice(i * 3, i * 3 + 3)) : c.cps;
    if (!cps.every(isVec)) return null;
    const out = { k: 'nurbs', degree: c.degree, knots: c.knots, cps };
    if (Array.isArray(c.w) && c.w.length) out.w = c.w;
    return out;
  }
  return null;
}
