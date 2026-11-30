/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * tween.js — cc-nurbs (0.12 DC.131): N curves in between two curves. DOM-free; uses curve.js, fit.js, vec.js only.
 *
 * Two ways to say which point of one curve goes with which point of the other:
 *   'param'   by parameter. Both curves are made compatible (same degree by exact elevation, the union of their knots by exact
 *             knot insertion, both on [0, 1]); a tween at t is then the control points and weights blended (1 − t) A + t B.
 *             That is exact (no sampling): at t = 0 and t = 1 it is the curve itself, two concentric circles give circles.
 *   'length'  by arc length. Points at the same fraction of each curve's length are paired; the pairs are blended and the
 *             result is fitted (fit.fitTo) within `tol`. Differently parameterised curves still line up by length.
 * `refit` (param mode): after blending, fit a fresh curve through the result within `tol`; it is kept only when it has fewer
 * control points than the exact blend. A refit curve is not rational (a circle becomes an approximation within tol).
 *
 *   compatible(a, b) → [a2, b2]            same degree, same knots, domain [0, 1]
 *   blend(a, b, t) → curve                 a and b compatible
 *   alignDirection(a, b) → { b, reversed } b turned round when its far end is the nearer one to a's start
 *   lengthMap(c) → (s) => u                parameter at the fraction s (0…1) of the arc length
 *   tween(a, b, count, { match, refit, tol, align }) → { curves, reversed, deviation, match }
 *        count curves at t = i / (count + 1), i = 1 … count. `deviation` = largest fitting error (0 for the exact blend).
 *
 * Curves are cc-nurbs curves { deg, knots, cvs: [[x, y, z]], w } (curve.js).
 */
import * as C from './curve.js';
import * as F from './fit.js';
import * as V from './vec.js';

const { fail } = C;
export const MAX_COUNT = 500;
const KNOT_TOL = 1e-9;

const sizeOf = (c) => { const bb = C.bbox(c); return V.dist(bb.min, bb.max); };

/** Knots with their multiplicity, interior ones only, on [0, 1]. */
function interior(c) {
  const out = [], U = c.knots, lo = U[c.deg], hi = U[c.cvs.length];
  for (let i = c.deg + 1; i < c.cvs.length; i++) {
    const u = U[i];
    if (u <= lo + KNOT_TOL || u >= hi - KNOT_TOL) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.u - u) <= KNOT_TOL) last.m++; else out.push({ u, m: 1 });
  }
  return out;
}

export function compatible(a, b) {
  a = C.reparam(a, 0, 1); b = C.reparam(b, 0, 1);
  const p = Math.max(a.deg, b.deg);
  if (a.deg < p) a = C.elevate(a, p - a.deg);
  if (b.deg < p) b = C.elevate(b, p - b.deg);
  const ka = interior(a), kb = interior(b);
  // the union of the interior knots, each with the larger multiplicity
  const all = [];
  for (const k of [...ka, ...kb]) {
    const hit = all.find((x) => Math.abs(x.u - k.u) <= KNOT_TOL);
    if (hit) hit.m = Math.max(hit.m, k.m); else all.push({ u: k.u, m: k.m });
  }
  const bring = (c, own) => {
    for (const k of all) {
      const have = own.find((x) => Math.abs(x.u - k.u) <= KNOT_TOL);
      const need = k.m - (have ? have.m : 0);
      if (need > 0) c = C.insertKnot(c, k.u, need);
    }
    return c;
  };
  a = bring(a, ka); b = bring(b, kb);
  if (a.knots.length !== b.knots.length || a.cvs.length !== b.cvs.length) fail('nurbs.err.tween_compat');
  // rounding of the group's knots: one knot vector for both
  let worst = 0;
  for (let i = 0; i < a.knots.length; i++) worst = Math.max(worst, Math.abs(a.knots[i] - b.knots[i]));
  if (worst > 1e-7) fail('nurbs.err.tween_compat');
  b = { ...b, knots: a.knots.slice() };
  return [a, b];
}

export function blend(a, b, t) {
  const rational = !!(a.w || b.w);
  const cvs = a.cvs.map((p, i) => V.comb(p, 1 - t, b.cvs[i], t));
  const w = rational ? a.cvs.map((_, i) => (1 - t) * (a.w ? a.w[i] : 1) + t * (b.w ? b.w[i] : 1)) : null;
  return { deg: a.deg, knots: a.knots.slice(), cvs, w };
}

export function alignDirection(a, b) {
  const ea = C.endsOf(a), eb = C.endsOf(b);
  const same = V.dist(ea.start, eb.start) + V.dist(ea.end, eb.end), flip = V.dist(ea.start, eb.end) + V.dist(ea.end, eb.start);
  return flip < same - 1e-12 ? { b: C.reverse(b), reversed: true } : { b, reversed: false };
}

/** s in [0, 1] → parameter at that fraction of the arc length (table of 1024 equal parameter steps, then Newton on the length). */
export function lengthMap(c) {
  const [a, b] = C.domain(c), N = 1024, us = [], cum = [0];
  for (let i = 0; i <= N; i++) us.push(a + (b - a) * i / N);
  for (let i = 0; i < N; i++) cum.push(cum[i] + C.arcLength(c, us[i], us[i + 1]));
  const total = cum[N];
  return (s) => {
    if (!(total > 0)) return a + (b - a) * s;
    if (s <= 0) return a;
    if (s >= 1) return b;
    const want = s * total;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= want) lo = m; else hi = m; }
    let u = us[lo] + (us[hi] - us[lo]) * (cum[hi] > cum[lo] ? (want - cum[lo]) / (cum[hi] - cum[lo]) : 0);
    for (let it = 0; it < 3; it++) {
      const f = cum[lo] + C.arcLength(c, us[lo], u) - want, sp = V.len(C.derivs(c, u, 1)[1]);
      if (Math.abs(f) < 1e-13 * total || !(sp > 1e-300)) break;
      const un = u - f / sp;
      u = Math.min(us[hi], Math.max(us[lo], un));
    }
    return u;
  };
}

export function tween(a, b, count, { match = 'param', refit = false, tol = 0, align = true } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) fail('nurbs.err.tween_count', { max: MAX_COUNT });
  if (match !== 'param' && match !== 'length') fail('nurbs.err.tween_match');
  a = C.cleanCurve(a); b = C.cleanCurve(b);
  let reversed = false;
  if (align) ({ b, reversed } = alignDirection(a, b));
  const size = Math.max(sizeOf(a), sizeOf(b), 1e-9);
  const eps = tol > 0 ? tol : 1e-4 * size;
  const ts = []; for (let i = 1; i <= count; i++) ts.push(i / (count + 1));
  const curves = []; let deviation = 0;
  if (match === 'param') {
    const [A, B] = compatible(a, b);
    for (const t of ts) {
      let c = blend(A, B, t);
      if (refit) {
        const r = F.fitTo((s) => C.point(c, s), c.deg, eps, { maxCvs: c.cvs.length - 1, start: c.deg + 1 });
        if (r.curve.cvs.length < c.cvs.length && r.deviation <= eps) { deviation = Math.max(deviation, r.deviation); c = r.curve; }
      }
      curves.push(c);
    }
  } else {
    const ma = lengthMap(a), mb = lengthMap(b), ra = C.reparam(a, 0, 1), rb = C.reparam(b, 0, 1);
    const [da0, da1] = C.domain(a), [db0, db1] = C.domain(b);
    void ra; void rb;
    const pa = (s) => C.point(a, Math.min(da1, Math.max(da0, ma(s)))), pb = (s) => C.point(b, Math.min(db1, Math.max(db0, mb(s))));
    const p = Math.max(a.deg, b.deg);
    for (const t of ts) {
      const r = F.fitTo((s) => V.comb(pa(s), 1 - t, pb(s), t), p, eps, { maxCvs: 400, samples: 6, start: Math.max(p + 1, Math.max(a.cvs.length, b.cvs.length)) });
      deviation = Math.max(deviation, r.deviation);
      curves.push(r.curve);
    }
  }
  return { curves, reversed, deviation, match, tol: eps };
}
