/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * analytic.js — cc-nurbs (0.12 KRN.1 phase 1, session `krn-phase1`): ANALYTIC surface and curve records. A face of an exact solid
 * (brep.js) lies on a plane, cylinder, cone or sphere; its edges are lines, circles and ellipses. This module holds those records,
 * recognises them from a NURBS surface, gives the exact map between a patch's (u, v) and the analytic parameters, and intersects
 * them in closed form. DOM-free; written from the plain definitions (no kernel's code read).
 *
 * Records (plain JSON; x, y, z, n, d are unit vectors, x ⟂ y):
 *   plane    { kind, o, x, y, n = x × y }                    P(a, b) = o + a·x + b·y                       natural normal n
 *   cylinder { kind, o, x, y, z = x × y, r }                 P(θ, h) = o + r·e(θ) + h·z,  e = cos θ·x + sin θ·y   normal e
 *   cone     { kind, o (apex), x, y, z, a (half angle) }     P(θ, s) = o + s·(cos a·z + sin a·e(θ)), s ≥ 0 (one nappe)   normal cos a·e − sin a·z
 *   sphere   { kind, o, x, y, z, r }                         P(θ, φ) = o + r·(cos φ·e(θ) + sin φ·z)         normal outward
 *   line     { kind, p, d }                                  C(t) = p + t·d (t = length)
 *   circle | ellipse { kind, c, x, y, a, b }                 C(t) = c + a·cos t·x + b·sin t·y (a circle has a = b)
 *
 * The (u, v) map. The library's exact arcs (curve.arc, The NURBS Book A7.1) are rational quadratics of n equal pieces; inside a
 * piece of sweep δ, with τ the piece's own 0…1 parameter and ψ the angle from the piece's middle, tan(ψ/2) = tan(δ/4)·(2τ − 1)
 * (from the half-angle form of the rational quadratic: y / (w + x) with weights 1, cos(δ/2), 1). So the angle of a point is a closed
 * form of its parameter and back; a straight direction is linear. `recognise` returns that map with the record.
 *
 *   REL = 1e-9 (recognition, relative to the surface's size) · ANG = 1e-9 rad (parallel / perpendicular)
 *   recognise(surface) → { kind: 'plane' | 'cylinder' | 'cone' | 'sphere' | 'other', rec?, map? }   (cached per surface object; a plane
 *       whose patch is not a parallelogram has no map)
 *   uvToChart(map, rec, u, v) → [a, b] · chartToUV(map, rec, a, b) → [u, v]   (a, b = the analytic parameters above; θ unwrapped into the patch)
 *   planePatch(rec, [x0, x1, y0, y1]) · revPatch(rec, [θa, θb, w0, w1]) → { surface, map }   exact NURBS patches of a record (w = h, s or φ)
 *   at(rec, a, b) · chart(rec, p) → [a, b] · normalAt(rec, p) · project(rec, p) · sdist(rec, p) (distance to the surface)
 *   sameSurface(r1, r2, eps) → 0 | 1 (same, normals agree) | −1 (same, normals opposite)
 *   cpoint(c, t) · cderiv(c, t) · cparam(c, p) · cdist(c, p) · cnormal(c) · sameCurve(c1, c2, eps) · segDist(c, t0, t1, p) · cbox(c, t0, t1)
 *   toNurbs(c, t0, t1) → the exact (rational) NURBS curve of an edge
 *   intersectSS(s1, s2, eps) → { same: ±1 } | { curves: [curve] }     throws Refuse(why) for a pair that has no closed form here
 *   intersectCC(c1, c2, eps) → { same: true } | { pts: [{ p, t1, t2, tangent }] }   (whole curves; throws Refuse('conic_pair'))
 *   rayHits(rec, p, d) → [{ t, graze }]    Refuse — an internal refusal with a `why` code (solid.js turns it into the mesh path)
 *
 * 0.12 KRN.1 phase 2 (session `krn-phase2`):
 *   torus    { kind, o (centre), x, y, z, R (major), r (minor), pc? }   P(θ, φ) = o + (R + r·cos φ)·e(θ) + r·sin φ·z   normal cos φ·e + sin φ·z
 *            (pc: the middle of the φ range a face's chart uses, φ in (pc − π, pc + π]; absent = 0)
 *   ssi      { kind, a (cylinder | cone: the surface the curve is parametrised on), b (plane | cylinder | cone | sphere), sg, mode, … , sc }
 *            an intersection curve that is NOT a conic, kept as its formula: the point at θ is where a's ruling at θ meets b —
 *            a linear (plane) or quadratic equation in the distance s along the ruling, root (−B + sg·√D) / A.
 *            mode 'full': t = θ, every ruling meets b, one closed curve per root (period 2π);
 *            mode 'loop': the rulings θ in [m − d, m + d] meet b; θ = m + d·cos t, root sign = sign(sin t): ONE closed curve through both
 *                         roots, smooth in t at the two turning rulings (period 2π);
 *            mode 'open': b a plane, a a cone: t = θ in (lo, hi), the parabola or hyperbola branch on the cone's nappe (not periodic).
 *            sc = the largest |dC/dt| (a length per unit t, as a circle's radius).
 *   bspline  { kind, curve (a NURBS curve of curve.js), fitted: true, dev, sc }   an edge between faces that are not both analytic: a
 *            curve FITTED through points of the sewn edge, dev = its measured distance from them (never called exact)
 *   period(c) → 2π | 0 · cscale(c) · sval(rec, p) (signed implicit value)
 *   intersectSS also: two equal cylinders whose axes meet (two ellipses); crossing cylinders, cylinder–sphere off the axis,
 *       cylinder–cone, cone–sphere off the axis (ssi curves); plane–cone parabola / hyperbola (ssi, open); a plane through a cone's apex
 *       (two lines); plane–torus (square to the axis or through it) and coaxial cylinder / cone / sphere–torus (circles).
 *       Refuse: `tangent` (the surfaces touch: the curve has a singular point), `ssi_open` (a cylinder parallel to a cone's ruling),
 *       `apex` (a curve through a cone's apex), `pair_cone_cone`, `pair_*_torus` (no closed form here).
 *   intersectCC with an ssi curve: the zeros of one surface's implicit value along the other curve (bracketed on a fixed sampling,
 *       then bisected to rounding; a double zero is reported as `tangent`), each kept only when it lies on the ssi curve's own branch.
 *
 * 0.12 KRN.1 phase 3 (robustness pass): the zeros above are no longer bracketed on a fixed sampling but ISOLATED BY SUBDIVISION with
 *   derivative bounds (`zerosSub`, where its guarantee is stated): the discriminant D(θ) of a ruling against a quadric (a trigonometric
 *   polynomial of degree ≤ 4: bounds from its coefficients), the implicit value along a conic (|∇sval| ≤ 1, speed ≤ the larger radius,
 *   second derivative from `hbound`), and a ray against a torus. An ssi curve against an ssi curve has no proven bound: stated there.
 *   New refusals: `zero_parity` (the crossings found cannot be all of them: an odd number round a closed curve), `zero_bound` (two
 *   values of the function differ by more than the proven bound used to rule zeros out allows: an error in the bound, not seen).
 *   hbound(rec, p, s) → a bound of the second derivative of sval within s of p
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as K from './construct.js';
import * as F from './fit.js';
import * as V from './vec.js';

/** Recognition tolerance, relative to the surface's size: a NURBS patch within 1e-9 of its size of a quadric IS that quadric here
 *  (exact constructions are right to ~1e-15; 1e-9 leaves room for data that went through a file with 10 digits). */
export const REL = 1e-9;
/** Two directions closer than this angle (radians) are parallel: over a part's size the lines then stay within REL of it (the same
 *  budget as the distance tolerance); 64-bit cross products of unit vectors carry ~1e-16, far below. */
export const ANG = 1e-9;
const TAU = 2 * Math.PI;

export class Refuse extends Error { constructor(why, vars = {}) { super(why); this.why = why; this.vars = vars; } }
export const refuse = (why, vars) => { throw new Refuse(why, vars); };

const e3 = (r, th) => V.comb(r.x, Math.cos(th), r.y, Math.sin(th));

// ------------------------------------------------------------------------------------------------ curves

export const line = (p, d) => ({ kind: 'line', p: p.slice(), d: V.norm(d) });
export const circle = (c, x, y, r) => ({ kind: 'circle', c: c.slice(), x: x.slice(), y: y.slice(), a: r, b: r });
export const ellipse = (c, x, y, a, b) => ({ kind: 'ellipse', c: c.slice(), x: x.slice(), y: y.slice(), a, b });
export const cnormal = (c) => V.cross(c.x, c.y);
/** 2π for a closed curve (its parameter is an angle), 0 for a line, an open ssi curve or a fitted edge. */
export const period = (c) => (c.kind === 'circle' || c.kind === 'ellipse' || (c.kind === 'ssi' && c.mode !== 'open') ? TAU : 0);
/** Length per unit of parameter, at most (a line: 1; a conic: its larger radius). */
export const cscale = (c) => (c.kind === 'line' ? 1 : c.kind === 'ssi' || c.kind === 'bspline' ? c.sc : Math.max(c.a, c.b));
const wrapPi = (x) => x - TAU * Math.round(x / TAU);
/** A parameter a share f of the way through the curve's own range (for sampling a whole curve). */
function tAt(c, f) {
  if (c.kind === 'bspline') { const [a, b] = C.domain(c.curve); return a + (b - a) * f; }
  if (c.kind === 'ssi' && c.mode === 'open') return c.lo + (c.hi - c.lo) * (0.2 + 0.6 * f);
  return c.kind === 'line' ? (f - 0.5) * 100 : TAU * f;
}

// ---- ssi: the point of a ruled surface's ruling θ on another surface (the formula an edge keeps)
function ssiRuling(a, th) {
  const e = e3(a, th), f = V.cross(a.z, e);
  if (a.kind === 'cylinder') return { p0: [a.o[0] + a.r * e[0], a.o[1] + a.r * e[1], a.o[2] + a.r * e[2]], dir: a.z, f };
  const ca = Math.cos(a.a), sa = Math.sin(a.a);
  return { p0: a.o, dir: [ca * a.z[0] + sa * e[0], ca * a.z[1] + sa * e[1], ca * a.z[2] + sa * e[2]], f };
}
/** A·s² + 2B·s + C = 0 for the points p + s·d of a sphere, cylinder or cone (the cone: both nappes) → [A, B, C, scale]. */
function quad(r, p, d) {
  const q = V.sub(p, r.o);
  if (r.kind === 'sphere') return [1, V.dot(q, d), V.dot(q, q) - r.r * r.r, r.r * r.r];
  const dz = V.dot(d, r.z), qz = V.dot(q, r.z);
  if (r.kind === 'cylinder') return [1 - dz * dz, V.dot(q, d) - qz * dz, V.dot(q, q) - qz * qz - r.r * r.r, r.r * r.r];
  const c2 = Math.cos(r.a) ** 2;   // (q·z)² = cos²a·|q|², on the nappe q·z > 0
  return [dz * dz - c2, qz * dz - c2 * V.dot(q, d), qz * qz - c2 * V.dot(q, q), Math.max(V.dot(q, q), 1e-300) * c2];
}
/** Where the ruling R of a meets b, root sg: { s, D (the discriminant; 1 for a plane), ok (a real point of both surfaces) }. */
function ssiS(a, b, R, sg) {
  if (b.kind === 'plane') { const s = V.dot(V.sub(b.o, R.p0), b.n) / V.dot(R.dir, b.n); return { s, D: 1, ok: Number.isFinite(s) && (a.kind !== 'cone' || s > 0) }; }
  const [A, B, Cc] = quad(b, R.p0, R.dir), D = B * B - A * Cc, s = (-B + sg * Math.sqrt(Math.max(0, D))) / A;
  let ok = D >= 0 && Number.isFinite(s) && (a.kind !== 'cone' || s > 0);
  if (ok && b.kind === 'cone') ok = V.dot(V.sub(V.add(R.p0, V.mul(R.dir, s)), b.o), b.z) > 0;
  return { s, D, ok };
}
/**
 * 0.12 KRN.1 phase 3. A 'loop' curve near its two turning rulings (θ = m ± d, where D = 0): there the point is −B/A ± √D/A, and D
 * computed as B² − A·C keeps an absolute error of ~1e-16 of its size, which the square root turns into ~1e-8 of the curve's size
 * (measured: 3.4e-7 mm on a 60 mm part, three times the Boolean's distance tolerance; vertices on the turning rulings then moved
 * with the last bit of m and d). So D is taken in a form that is exactly 0 at the turning rulings and loses nothing near them:
 * with φ = θ − m = d·cos t, D is a trigonometric polynomial of degree ≤ 4 in φ (see ssiCurves) = P(cos φ) + sin φ·U(cos φ), and
 * both P and U vanish at cos d (D(±d) = 0), so D = (cos φ − cos d)·Q(φ), Q = P₁(cos φ) + sin φ·U₁(cos φ) (the quotients), and
 *   cos φ − cos d = 2·sin(d·cos²(t/2))·sin(d·sin²(t/2))     (no cancellation; 0 only at t = 0 and π)
 * → { r: cos d, p: P₁'s coefficients, u: U₁'s } or null when the form does not give D back (then the plain B² − A·C is used).
 * Kept beside the record, not in it (a record stays the plain JSON it was).
 */
const loopForms = new WeakMap();
function loopForm(c) {
  let F = loopForms.get(c);
  if (F !== undefined) return F;
  F = null;
  if (c.b.kind !== 'plane' && c.d > 1e-6 && c.d < Math.PI - 1e-3) {
    const Dof = (th) => { const R = ssiRuling(c.a, th), [A, B, Cc] = quad(c.b, R.p0, R.dir); return B * B - A * Cc; };
    const M = 16, Ds = [], al = [0, 0, 0, 0, 0], be = [0, 0, 0, 0, 0];
    let scale = 0, high = 0;
    for (let j = 0; j < M; j++) { Ds.push(Dof(c.m + TAU * j / M)); al[0] += Ds[j] / M; scale = Math.max(scale, Math.abs(Ds[j])); }
    for (let q = 1; q < M / 2; q++) {
      let cq = 0, sq = 0;
      for (let j = 0; j < M; j++) { cq += Ds[j] * Math.cos(TAU * q * j / M); sq += Ds[j] * Math.sin(TAU * q * j / M); }
      if (q <= 4) { al[q] = cq * 2 / M; be[q] = sq * 2 / M; } else high = Math.max(high, Math.hypot(cq, sq) * 2 / M);
    }
    // cos kφ = T_k(cos φ), sin kφ = sin φ·U_(k−1)(cos φ): P and U in powers of cos φ, highest first, each divided by (cos φ − cos d)
    const P = [8 * al[4], 4 * al[3], 2 * al[2] - 8 * al[4], al[1] - 3 * al[3], al[0] - al[2] + al[4]], U = [8 * be[4], 4 * be[3], 2 * be[2] - 4 * be[4], be[1] - be[3]];
    const r = Math.cos(c.d), div = (a) => { const b = [a[0]]; for (let i = 1; i < a.length - 1; i++) b.push(a[i] + r * b[i - 1]); return b; };
    const G = { r, p: div(P), u: div(U) };
    // the check: the form gives D back between the turning rulings, and stays positive there
    let good = high <= 1e-10 * scale;
    for (let i = 1; i < 12 && good; i++) { const ph = c.d * Math.cos(Math.PI * i / 12), v = loopD(G, c.d, Math.PI * i / 12); if (!(v > 0) || Math.abs(v - Dof(c.m + ph)) > 1e-9 * scale) good = false; }
    if (good) F = G;
  }
  loopForms.set(c, F);
  return F;
}
/** D of a loop curve at its parameter t, from the form above. */
function loopD(G, d, t) {
  const ph = d * Math.cos(t), cp = Math.cos(ph), sp = Math.sin(ph), ch = Math.cos(t / 2), sh = Math.sin(t / 2);
  let P1 = 0, U1 = 0;
  for (const k of G.p) P1 = P1 * cp + k;
  for (const k of G.u) U1 = U1 * cp + k;
  return 2 * Math.sin(d * ch * ch) * Math.sin(d * sh * sh) * (P1 + sp * U1);
}
function ssiEval(c, t, deriv) {
  let th = t, sg = c.sg, dth = 1, G = null;
  if (c.mode === 'loop') { const st = Math.sin(t); th = c.m + c.d * Math.cos(t); dth = -c.d * st; sg = st >= 0 ? 1 : -1; G = loopForm(c); }
  const R = ssiRuling(c.a, th);
  let s;
  if (G) { const [A, B] = quad(c.b, R.p0, R.dir); s = (-B + sg * Math.sqrt(Math.max(0, loopD(G, c.d, t)))) / A; } else s = ssiS(c.a, c.b, R, sg).s;
  const P = [R.p0[0] + s * R.dir[0], R.p0[1] + s * R.dir[1], R.p0[2] + s * R.dir[2]];
  if (!deriv) return P;
  // dP = P_θ dθ + dir ds stays on b: n_b · dP = 0 gives ds. Where the ruling is tangent to b (a 'loop' curve's two turning points) both
  // n_b · dir and dθ/dt vanish: there the derivative is taken by a central difference of the formula (h = 1e-5, error ~1e-10 of the size)
  const k = c.a.kind === 'cylinder' ? c.a.r : s * Math.sin(c.a.a), nb = normalAt(c.b, P), den = V.dot(nb, R.dir);
  if (Math.abs(den) < 1e-6) { const h = 1e-5; return V.mul(V.sub(ssiEval(c, t + h), ssiEval(c, t - h)), 1 / (2 * h)); }
  const ds = -k * V.dot(nb, R.f) / den * dth;
  return [k * dth * R.f[0] + ds * R.dir[0], k * dth * R.f[1] + ds * R.dir[1], k * dth * R.f[2] + ds * R.dir[2]];
}
function ssiParam(c, p) {
  const th = chart(c.a, p)[0];
  let t;
  if (c.mode === 'full') t = th;
  else if (c.mode === 'open') t = th + TAU * Math.ceil((c.lo - th) / TAU);
  else { const tau = Math.acos(Math.max(-1, Math.min(1, wrapPi(th - c.m) / c.d))); t = V.dist(ssiEval(c, tau), p) <= V.dist(ssiEval(c, TAU - tau), p) ? tau : TAU - tau; }
  for (let i = 0; i < 5; i++) {   // the nearest point: Gauss–Newton on |C(t) − p|²
    const D = ssiEval(c, t, true), dd = V.dot(D, D);
    if (!(dd > 1e-300)) break;
    const dt = V.dot(V.sub(p, ssiEval(c, t)), D) / dd;
    if (!Number.isFinite(dt)) break;
    t += Math.max(-0.3, Math.min(0.3, dt));
    if (c.mode === 'open') t = Math.max(c.lo + 1e-9, Math.min(c.hi - 1e-9, t));
    if (Math.abs(dt) < 1e-15) break;
  }
  return t;
}
/** An ssi record finished: its speed scale. */
function ssiMake(x) {
  const c = { kind: 'ssi', sc: 1, ...x };
  let sc = 0;
  for (let i = 0; i < 24; i++) sc = Math.max(sc, V.len(ssiEval(c, tAt(c, (i + 0.5) / 24), true)));
  c.sc = sc > 0 && Number.isFinite(sc) ? sc : 1;
  return c;
}
export const ssiCurve = ssiMake;   // (brep.cleanBrep rebuilds an untrusted record through it)
/** A fitted edge record from a NURBS curve. */
export function bsplineCurve(curve, dev = 0) {
  const [a, b] = C.domain(curve);
  return { kind: 'bspline', curve, fitted: true, dev, sc: Math.max(1e-12, C.arcLength(curve) / (b - a)) };
}

export function cpoint(c, t) {
  if (c.kind === 'line') return [c.p[0] + t * c.d[0], c.p[1] + t * c.d[1], c.p[2] + t * c.d[2]];
  if (c.kind === 'ssi') return ssiEval(c, t, false);
  if (c.kind === 'bspline') return C.point(c.curve, t);
  const ca = c.a * Math.cos(t), sb = c.b * Math.sin(t);
  return [c.c[0] + ca * c.x[0] + sb * c.y[0], c.c[1] + ca * c.x[1] + sb * c.y[1], c.c[2] + ca * c.x[2] + sb * c.y[2]];
}
export function cderiv(c, t) {
  if (c.kind === 'line') return c.d;
  if (c.kind === 'ssi') return ssiEval(c, t, true);
  if (c.kind === 'bspline') return C.derivs(c.curve, t, 1)[1];
  const sa = -c.a * Math.sin(t), cb = c.b * Math.cos(t);
  return [sa * c.x[0] + cb * c.y[0], sa * c.x[1] + cb * c.y[1], sa * c.x[2] + cb * c.y[2]];
}
/** The parameter of the curve's point nearest p (a conic: the exact angle for a point on it; refined for an ellipse). */
export function cparam(c, p) {
  if (c.kind === 'ssi') return ssiParam(c, p);
  if (c.kind === 'bspline') return C.closestParam(c.curve, p).u;
  const q = V.sub(p, c.kind === 'line' ? c.p : c.c);
  if (c.kind === 'line') return V.dot(q, c.d);
  let t = Math.atan2(V.dot(q, c.y) / c.b, V.dot(q, c.x) / c.a);
  if (c.a !== c.b) for (let i = 0; i < 6; i++) {   // Newton on (C − p)·C' = 0
    const P = cpoint(c, t), D = cderiv(c, t), D2 = V.sub(c.c, P), g = V.dot(V.sub(P, p), D), h = V.dot(D, D) + V.dot(V.sub(P, p), D2);
    if (!(Math.abs(h) > 1e-300)) break;
    const dt = g / h; t -= dt;
    if (Math.abs(dt) < 1e-15) break;
  }
  return t;
}
export const cdist = (c, p) => V.dist(cpoint(c, cparam(c, p)), p);
/** t moved by whole turns into [t0 − slack, t1 + slack] (a conic), or null when it is outside. */
export function inRange(c, t, t0, t1, slack) {
  if (period(c)) { t += TAU * Math.ceil((t0 - slack - t) / TAU); }
  return t >= t0 - slack && t <= t1 + slack ? t : null;
}
/** Distance from p to the piece t0…t1 of the curve. */
export function segDist(c, t0, t1, p) {
  let t = cparam(c, p);
  if (period(c)) t += TAU * Math.ceil((t0 - t) / TAU);
  if (t < t0 || t > t1) return Math.min(V.dist(cpoint(c, t0), p), V.dist(cpoint(c, t1), p));
  return V.dist(cpoint(c, t), p);
}
/** The exact box of the piece lo…hi: [x0, y0, z0, x1, y1, z1] (a conic's extremes along each axis are where its derivative is 0).
 *  An ssi or fitted curve: the box of its points every 1/64 turn (or 1/16 of a knot span), grown by a quarter of the longest step
 *  (more than the sag of a step no longer than twice the radius of curvature). */
export function cbox(c, lo, hi) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const put = (p) => { for (let k = 0; k < 3; k++) { if (p[k] < b[k]) b[k] = p[k]; if (p[k] > b[k + 3]) b[k + 3] = p[k]; } };
  put(cpoint(c, lo)); put(cpoint(c, hi));
  if (c.kind === 'ssi' || c.kind === 'bspline') {
    const n = c.kind === 'ssi' ? Math.max(2, Math.ceil((hi - lo) / (TAU / 64))) : Math.max(8, 16 * c.curve.cvs.length);
    let prev = cpoint(c, lo), step = 0;
    for (let i = 1; i <= n; i++) { const p = cpoint(c, lo + (hi - lo) * i / n); put(p); step = Math.max(step, V.dist(p, prev)); prev = p; }
    for (let k = 0; k < 3; k++) { b[k] -= step / 4; b[k + 3] += step / 4; }
    return b;
  }
  if (c.kind !== 'line') for (let k = 0; k < 3; k++) {
    const t = Math.atan2(c.b * c.y[k], c.a * c.x[k]);
    for (const x of [t, t + Math.PI]) { const y = inRange(c, x, lo, hi, 0); if (y !== null) put(cpoint(c, y)); }
  }
  return b;
}
export function sameCurve(c1, c2, eps) {
  if (c1.kind === 'ssi' || c2.kind === 'ssi' || c1.kind === 'bspline' || c2.kind === 'bspline') {
    // formula and fitted curves: one curve when points of each lie on the other (they are whole closed curves or whole branches)
    if (c1.kind !== c2.kind) return false;
    if (c1 === c2) return true;
    if (c1.kind === 'ssi' && c1.mode !== c2.mode) return false;
    for (const f of [0.13, 0.41, 0.77]) if (cdist(c1, cpoint(c2, tAt(c2, f))) > eps) return false;
    return cdist(c2, cpoint(c1, tAt(c1, 0.29))) <= eps;
  }
  if ((c1.kind === 'line') !== (c2.kind === 'line')) return false;
  if (c1.kind === 'line') return V.len(V.cross(c1.d, c2.d)) < ANG && cdist(c1, c2.p) < eps && cdist(c1, cpoint(c2, eps * 1e9)) < 2 * eps;   // eps·1e9 = the part's size
  if (V.dist(c1.c, c2.c) > eps || Math.abs(Math.max(c1.a, c1.b) - Math.max(c2.a, c2.b)) > eps || Math.abs(Math.min(c1.a, c1.b) - Math.min(c2.a, c2.b)) > eps) return false;
  return cdist(c1, cpoint(c2, 0)) < eps && cdist(c1, cpoint(c2, 1.3)) < eps && cdist(c1, cpoint(c2, 2.9)) < eps && cdist(c1, cpoint(c2, 4.6)) < eps;
}
/** The exact NURBS of the piece t0…t1 (curve.js line / arc; an ellipse is the unit circle's arc under the affine map, weights kept). */
export const FIT_TOL = 1e-6;   // mm: an ssi curve written to a file is a B-spline within this of its formula (measured, returned as `dev`)
/** The piece t0…t1 of an ssi curve as a cubic B-spline fitted to FIT_TOL: { curve, dev }. */
export function fitSsi(c, t0, t1, tol = FIT_TOL) {
  const r = F.fitTo((x) => cpoint(c, t0 + (t1 - t0) * x), 3, tol, { maxCvs: 400, samples: 4, start: Math.max(8, Math.ceil((t1 - t0) * 6)) });
  return { curve: r.curve, dev: r.deviation };
}
export function toNurbs(c, t0, t1) {
  if (c.kind === 'line') return C.line(cpoint(c, t0), cpoint(c, t1));
  if (c.kind === 'ssi') return fitSsi(c, t0, t1).curve;
  if (c.kind === 'bspline') { const [a, b] = C.domain(c.curve); return t0 <= a && t1 >= b ? c.curve : C.segment(c.curve, t0, t1); }
  if (c.a === c.b) return C.arc(c.c, c.x, c.y, c.a, t0, t1);
  const u = C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, t0, t1);
  return { ...u, cvs: u.cvs.map((q) => V.add(c.c, V.comb(c.x, c.a * q[0], c.y, c.b * q[1]))) };
}

// ------------------------------------------------------------------------------------------------ surfaces

export function at(r, a, b) {
  if (r.kind === 'plane') return V.add(r.o, V.comb(r.x, a, r.y, b));
  if (r.kind === 'cylinder') return V.add(r.o, V.comb(e3(r, a), r.r, r.z, b));
  if (r.kind === 'cone') return V.add(r.o, V.comb(r.z, b * Math.cos(r.a), e3(r, a), b * Math.sin(r.a)));
  if (r.kind === 'torus') return V.add(r.o, V.comb(e3(r, a), r.R + r.r * Math.cos(b), r.z, r.r * Math.sin(b)));
  return V.add(r.o, V.comb(e3(r, a), r.r * Math.cos(b), r.z, r.r * Math.sin(b)));
}
export function chart(r, p) {
  const q = V.sub(p, r.o);
  if (r.kind === 'plane') return [V.dot(q, r.x), V.dot(q, r.y)];
  const h = V.dot(q, r.z), qx = V.dot(q, r.x), qy = V.dot(q, r.y), th = Math.atan2(qy, qx);
  if (r.kind === 'cylinder') return [th, h];
  if (r.kind === 'cone') return [th, h * Math.cos(r.a) + Math.hypot(qx, qy) * Math.sin(r.a)];
  if (r.kind === 'torus') { const pc = r.pc || 0; return [th, pc + wrapPi(Math.atan2(h, Math.hypot(qx, qy) - r.R) - pc)]; }
  return [th, Math.atan2(h, Math.hypot(qx, qy))];
}
export function normalAt(r, p) {
  if (r.kind === 'plane') return r.n;
  const q = V.sub(p, r.o);
  if (r.kind === 'sphere') return V.norm(q);
  const e = V.norm(V.sub(q, V.mul(r.z, V.dot(q, r.z))));
  if (r.kind === 'cylinder') return e;
  if (r.kind === 'torus') return V.norm(V.sub(q, V.mul(e, r.R)));
  return V.comb(e, Math.cos(r.a), r.z, -Math.sin(r.a));
}
/** The signed value of the surface's implicit function at p: 0 on it, a distance off it (the cone: to its nappe's ruling line). */
export function sval(r, p) {
  const q = V.sub(p, r.o);
  if (r.kind === 'plane') return V.dot(q, r.n);
  if (r.kind === 'sphere') return V.len(q) - r.r;
  const h = V.dot(q, r.z), rho = V.len(V.sub(q, V.mul(r.z, h)));
  if (r.kind === 'cylinder') return rho - r.r;
  if (r.kind === 'torus') return Math.hypot(rho - r.R, h) - r.r;
  return rho * Math.cos(r.a) - h * Math.sin(r.a);
}
/** Distance from p to the surface (≥ 0). */
export function sdist(r, p) {
  const q = V.sub(p, r.o);
  if (r.kind === 'plane') return Math.abs(V.dot(q, r.n));
  if (r.kind === 'sphere') return Math.abs(V.len(q) - r.r);
  const h = V.dot(q, r.z), rho = V.len(V.sub(q, V.mul(r.z, h)));
  if (r.kind === 'cylinder') return Math.abs(rho - r.r);
  if (r.kind === 'torus') return Math.abs(Math.hypot(rho - r.R, h) - r.r);
  const s = h * Math.cos(r.a) + rho * Math.sin(r.a);
  return s < 0 ? V.len(q) : Math.abs(rho * Math.cos(r.a) - h * Math.sin(r.a));
}
/** The nearest point of the surface. */
export function project(r, p) {
  if (r.kind === 'plane') return V.sub(p, V.mul(r.n, V.dot(V.sub(p, r.o), r.n)));
  const [a, b] = chart(r, p);
  return at(r, a, r.kind === 'cone' ? Math.max(0, b) : b);
}

/** Are two records one surface? 1: yes, natural normals agree; −1: yes, normals opposite (two planes facing each other); 0: no. */
export function sameSurface(r1, r2, eps) {
  if (r1.kind !== r2.kind) return 0;
  if (r1.kind === 'plane') {
    if (V.len(V.cross(r1.n, r2.n)) > ANG || Math.abs(V.dot(V.sub(r2.o, r1.o), r1.n)) > eps) return 0;
    return V.dot(r1.n, r2.n) > 0 ? 1 : -1;
  }
  if (r1.kind === 'sphere') return V.dist(r1.o, r2.o) <= eps && Math.abs(r1.r - r2.r) <= eps ? 1 : 0;
  if (V.len(V.cross(r1.z, r2.z)) > ANG) return 0;
  if (r1.kind === 'torus') return V.dist(r1.o, r2.o) <= eps && Math.abs(r1.R - r2.R) <= eps && Math.abs(r1.r - r2.r) <= eps ? 1 : 0;
  const q = V.sub(r2.o, r1.o), off = V.len(V.sub(q, V.mul(r1.z, V.dot(q, r1.z))));
  if (r1.kind === 'cylinder') return off <= eps && Math.abs(r1.r - r2.r) <= eps ? 1 : 0;
  return V.len(q) <= eps && V.dot(r1.z, r2.z) > 0 && Math.abs(r1.a - r2.a) <= ANG ? 1 : 0;
}

/** A ray p + t·d against the whole surface: every t (any sign), `graze` when the ray touches rather than crosses. */
export function rayHits(r, p, d) {
  const out = [];
  if (r.kind === 'plane') {
    const dn = V.dot(d, r.n), h = V.dot(V.sub(r.o, p), r.n);
    if (Math.abs(dn) < 1e-9) { if (Math.abs(h) < 1e-9) out.push({ t: 0, graze: true }); return out; }
    out.push({ t: h / dn, graze: Math.abs(dn) < 1e-6 });
    return out;
  }
  const q = V.sub(p, r.o);
  if (r.kind === 'torus') {
    // a quartic in t: its zeros on the stretch of the ray inside the torus's bounding sphere are isolated by subdivision (zerosSub: none
    // is missed) and bisected to rounding; a double zero (the ray touches) comes back as a graze
    const dl = V.len(d), u = V.mul(d, 1 / dl), tc = -V.dot(q, u), L = r.R + r.r, off2 = V.dot(q, q) - tc * tc;
    if (off2 > L * L) return out;
    const half = Math.sqrt(L * L - off2) + 1e-6 * L, uz = V.dot(u, r.z), qu = V.dot(q, u), qz = V.dot(q, r.z), qq = V.dot(q, q);
    // along a unit-speed line the implicit value changes by at most 1 per unit, and its second derivative is at most the larger of
    // 1 / (distance from the tube's core circle) and 1 / (distance from the axis) (hbound, written out here for the line's points:
    // hh = height over the torus's plane, rho = distance from its axis, dc = distance from the core circle)
    let lt = NaN, hh = 0, rho = 0, dc = 0;
    const put = (t) => { if (t === lt) return; lt = t; hh = qz + t * uz; rho = Math.sqrt(Math.max(0, qq + 2 * t * qu + t * t - hh * hh)); dc = Math.hypot(rho - r.R, hh); };
    const fv = (t) => { put(t); return dc - r.r; };
    const dv = (t) => { put(t); return ((rho - r.R) * (qu + t - hh * uz) / rho + hh * uz) / dc; };   // ∇sval · u
    const l2 = (m, w) => { put(m); const s = w / 2; return dc > s && rho > s ? Math.max(1 / (dc - s), 1 / (rho - s)) : Infinity; };
    for (const z of zerosSub(fv, dv, tc - half, tc + half, { n: 8, L: 1, l2, tolF: 1e-9 * L, wrap: false, wMin: Math.max(4e-9 * L, 2e-12 * half) })) {
      const hp = V.add(p, V.mul(u, z.t));
      out.push({ t: z.t / dl, graze: z.tangent || Math.abs(V.dot(normalAt(r, hp), u)) < 1e-6 });
    }
    return out;
  }
  const [A, B, Cc, scale] = quad(r, p, d);
  if (Math.abs(A) < 1e-12) { if (Math.abs(B) > 1e-12) out.push({ t: -Cc / (2 * B), graze: true }); return out; }
  const disc = B * B - A * Cc, lim = 1e-9 * Math.max(B * B, Math.abs(A) * scale);
  if (disc < -lim) return out;
  if (disc <= lim) { out.push({ t: -B / A, graze: true }); return out; }
  const sq = Math.sqrt(disc);
  for (const t of [(-B - sq) / A, (-B + sq) / A]) {
    if (r.kind === 'cone' && V.dot(V.add(q, V.mul(d, t)), r.z) <= 0) continue;
    out.push({ t, graze: false });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ surface–surface, closed form

const RANK = { plane: 0, cylinder: 1, cone: 2, sphere: 3, torus: 4 };

/** A bound of the second derivative of sval (the norm of its Hessian) at every point within s of p. sval is a signed distance (to the
 *  plane, the sphere, the cylinder, the torus; for the cone cos a × the distance from the axis, less a linear term), and the second
 *  derivatives of a distance are the curvatures of its level surfaces: 1 / (distance from the centre, the axis, the tube's core
 *  circle). Infinity where the ball reaches the centre, the axis or the core circle (no bound: the caller subdivides on). */
export function hbound(r, p, s) {
  if (r.kind === 'plane') return 0;
  const q = V.sub(p, r.o);
  if (r.kind === 'sphere') { const d = V.len(q) - s; return d > 0 ? 1 / d : Infinity; }
  const h = V.dot(q, r.z), rho0 = V.len(V.sub(q, V.mul(r.z, h))), rho = rho0 - s;
  if (!(rho > 0)) return Infinity;
  if (r.kind === 'cylinder') return 1 / rho;
  if (r.kind === 'cone') return Math.cos(r.a) / rho;
  const d = Math.hypot(rho0 - r.R, h) - s;   // torus: 1/d across the tube, |ρ − R| / (d·ρ) ≤ 1/ρ round the axis
  return d > 0 ? Math.max(1 / d, 1 / rho) : Infinity;
}

/**
 * 0.12 KRN.1 phase 3. The zeros of f on lo … hi, isolated by SUBDIVISION with derivative bounds (this replaces the fixed sampling):
 *   L   a Lipschitz bound of f: |f(s) − f(t)| ≤ L·|s − t| (a number, or a function (a, m, b) → the bound on the cell a … b)
 *   df  the derivative of f
 *   l2  (m, w) → a bound of |f''| on the cell of width w about m, Infinity where none is known; null: no bound at all
 * A cell a … b of width w with middle m (Taylor about m: |f(t) − f(m)| ≤ |f'(m)|·w/2 + l2·w²/8 =: T on the cell):
 *   1. |f(m)| > L·w/2, or |f(m)| > T  → NO zero in the cell;
 *   2. |f'(m)| > l2·w/2               → f' does not vanish on the cell, f is strictly monotone: exactly ONE zero when its end values
 *                                        differ in sign (found by Newton steps kept inside the bracket, to rounding), none otherwise;
 *   3. |f(m)| + T ≤ tolF              → the whole cell is within tolF of zero: ONE crossing when its end values differ in sign,
 *                                        else a touch (`tangent`);
 *   4. none of these, and w > wMin    → halved;
 *   5. none of these, and w ≤ wMin    → a sign change is one zero (bisected to rounding); else, where the end slopes allow a minimum
 *                                        of |f| in the cell, the minimum is found (golden section): two zeros when f changes sign
 *                                        there, a double zero (`tangent`) when it is within tolF of zero.
 * Then zeros closer together than 2·wMin, and touching cells of rule 3, are ONE zero: a crossing when an odd number of crossings
 * is among them, else a touch (`tangent`). And two neighbouring crossings between which |f| never leaves tolF are one touch (the
 * dip between them is inside the tolerance: one value at their middle rules this out for all other pairs).
 * GUARANTEE, with true bounds L and l2: every zero of f is reported (a zero lies in no cell rule 1 dropped), and every zero
 * reported as a plain crossing under rule 2 is alone in a cell where f is monotone. What is NOT separated: zeros closer together
 * than 2·wMin (reported as one crossing or one touch, as above); and under rule 5 |f| is taken as having one minimum in a cell that
 * small, so an even number of zeros inside one such cell with |f| above tolF between them goes unreported. An exact zero value
 * counts as positive: a zero on a cell's end is found from the cell where the sign changes; a touch at an exact zero from below
 * shows as two crossings at one place and is merged into the touch it is.
 * With l2 = null (no second-derivative bound) only rules 1, 4 and 5 apply and the guarantee is rule 1's alone: no zero outside the
 * cells of width wMin that were kept.
 * Consistency, checked on every call (a failure REFUSES, it does not return what was found):
 *   `zero_bound`   three values of one cell differ by more than a PROVEN L allows (the bound handed in is not a bound). With
 *                  l2 = null, where L is only measured, such a cell is not refused: rule 1 is not applied to it and it is halved;
 *   `zero_parity`  the number of crossings is odd round a period, or does not match the signs of f at lo and hi;
 *   `tangent`      more than MAX_CELLS cells were needed: f stays within the bounds of zero along a stretch with no bound to end it
 *                  (the curve runs along the surface).
 */
const MAX_CELLS = 20000;
function zerosSub(f, df, lo, hi, { n, L, l2 = null, tolF, wrap, wMin }) {
  const raw = [], sgn = (x) => (x >= 0 ? 1 : -1), Lof = typeof L === 'function' ? L : null, stack = [], G = 0.3819660112501051;
  const e0 = 1e-15 * Math.max(Math.abs(lo), Math.abs(hi), hi - lo);
  const bis = (a, b, sa) => { for (let k = 0; k < 100; k++) { const m = (a + b) / 2; if (m === a || m === b) break; const fm = f(m); if (fm === 0) return m; if (sgn(fm) === sa) a = m; else b = m; } return (a + b) / 2; };
  // the one zero of a monotone cell: Newton steps while they stay inside the bracket (which every value narrows), a halving when one
  // leaves it; once a step is shorter than e0 the bracket is closed to 2·e0 round it, and what is left is BISECTED TO ROUNDING as
  // every other zero is (the last two numbers between which f changes sign: an ssi curve's turning ruling needs exactly that,
  // its points there go as the square root of what is left of D)
  const newton = (a, b, sa) => {
    let x = (a + b) / 2;
    for (let k = 0; k < 40 && b - a > 2 * e0; k++) {
      const fx = f(x);
      if (fx === 0) return x;
      if (sgn(fx) === sa) a = x; else b = x;
      let nx = x - fx / df(x);
      if (!(nx > a && nx < b)) nx = (a + b) / 2;
      else if (Math.abs(nx - x) <= e0) {
        const xl = nx - e0, xr = nx + e0;
        if (xl > a) { if (sgn(f(xl)) === sa) a = xl; else b = xl; }
        if (xr < b && xr > a) { if (sgn(f(xr)) === sa) a = xr; else b = xr; }
        if (b - a <= 2 * e0 * (1 + 1e-9)) break;
        nx = (a + b) / 2;
      }
      x = nx;
    }
    return bis(a, b, sa);
  };
  /** The minimum of sg·f on a … b (golden section; stops early once it is below −tolF): [t, value]. */
  const lowest = (a, b, sg) => {
    let x0 = a, x1 = b, xa = x0 + G * (x1 - x0), xb = x1 - G * (x1 - x0), ga = sg * f(xa), gb = sg * f(xb);
    for (let k = 0; k < 80 && x1 - x0 > 1e-14 * (Math.abs(x0) + Math.abs(x1) + 1e-300); k++) {
      if (ga < gb) { x1 = xb; xb = xa; gb = ga; xa = x0 + G * (x1 - x0); ga = sg * f(xa); } else { x0 = xa; xa = xb; ga = gb; xb = x1 - G * (x1 - x0); gb = sg * f(xb); }
      if (Math.min(ga, gb) < -tolF) break;
    }
    return ga < gb ? [xa, ga] : [xb, gb];
  };
  const h = (hi - lo) / n, f0 = f(lo);
  let ta = lo, fa0 = f0, fEnd = f0, cells = 0;
  for (let i = 1; i <= n; i++) { const tb = i === n ? hi : lo + h * i, fb = wrap && i === n ? f0 : f(tb); stack.push([ta, tb, fa0, fb]); ta = tb; fa0 = fb; fEnd = fb; }
  // raw zeros: { t, x: 1 a crossing | 0 a touch, flat?: [a, b, |f(m)|] the cell of rule 3 }
  while (stack.length) {
    const [a, b, fa, fb] = stack.pop(), w = b - a, m = (a + b) / 2, fm = f(m), am = Math.abs(fm), lim = (Lof ? Lof(a, m, b) : L) * w / 2, sa = sgn(fa), sb = sgn(fb);
    if (++cells > MAX_CELLS) refuse('tangent', { at: 'zeros' });
    // the bound against the cell's own three values. A proven bound (l2 given) that fails this is an error: refused. A measured one
    // (l2 = null) that fails it is not used on this cell: the cell is halved instead, down to wMin
    const off = Math.abs(fm - fa) > lim * (1 + 1e-6) + 1e-3 * tolF || Math.abs(fm - fb) > lim * (1 + 1e-6) + 1e-3 * tolF;
    if (off && l2) refuse('zero_bound', { at: 'zeros' });
    // (the margins: a bound that is exactly attained, e.g. a touch on the very end of a cell of a circle against a plane, must not
    // be passed by the rounding of f, ~1e-15 of the size, or of f', ~1e-15 of L: a thousandth of tolF and 1e-10 of L are far above both)
    const mf = 1e-3 * tolF;
    if (am > lim + mf && !off) continue;                                                                      // 1
    if (l2) {
      const d = Math.abs(df(m)), c2 = l2(m, w);
      if (c2 < Infinity) {
        const T = d * w / 2 + c2 * w * w / 8;
        if (am > T + mf) continue;                                                                            // 1
        if (d > c2 * w / 2 + 2e-10 * lim / w) { if (sa !== sb) raw.push({ t: newton(a, b, sa), x: 1 }); continue; }   // 2
        if (am + T <= tolF) { raw.push(sa !== sb ? { t: bis(a, b, sa), x: 1, flat: [a, b, 0] } : { t: m, x: 0, flat: [a, b, am] }); continue; }   // 3
      }
    }
    if (w > wMin && m > a && m < b) { stack.push([a, m, fa, fm], [m, b, fm, fb]); continue; }                   // 4
    if (sa !== sb) { raw.push({ t: bis(a, b, sa), x: 1 }); continue; }                                         // 5
    if (sgn(fm) !== sa) { raw.push({ t: bis(a, m, sa), x: 1 }, { t: bis(m, b, -sa), x: 1 }); continue; }
    if (sa * df(a) > 0 || sa * df(b) < 0) continue;   // |f| grows from a, or still falls at b: its minimum is not in this cell
    const [tm, gm] = lowest(a, b, sa);
    if (gm < -tolF) raw.push({ t: bis(a, tm, sa), x: 1 }, { t: bis(tm, b, -sa), x: 1 }); else if (gm <= tolF) raw.push({ t: tm, x: 0 });
  }
  if (raw.reduce((k, z) => k + z.x, 0) % 2 !== (wrap || sgn(f0) === sgn(fEnd) ? 0 : 1)) refuse('zero_parity', { at: 'zeros' });
  // zeros closer than 2·wMin, and touching cells of rule 3, are one zero (round a period the end of the range is its start)
  const span = hi - lo, near = (q, z, shift) => z.t + shift - q.t <= 2 * wMin || (!!q.flat && !!z.flat && z.flat[0] + shift <= q.flat[1] + 1e-9 * w0), w0 = span / n, groups = [];
  for (const z of raw) if (wrap && z.t >= hi - 1e-12) z.t = lo;
  raw.sort((x, y) => x.t - y.t);
  for (const z of raw) { const g = groups[groups.length - 1]; if (g && near(g[g.length - 1], z, 0)) g.push(z); else groups.push([z]); }
  // round a period the last group may run on into the first: its zeros are then counted from the start of the range (t − span)
  if (wrap && groups.length > 1 && near(groups[groups.length - 1][groups[groups.length - 1].length - 1], groups[0][0], span)) {
    const tail = groups.pop();
    for (const z of tail) { z.t -= span; if (z.flat) { z.flat[0] -= span; z.flat[1] -= span; } }
    groups[0] = [...tail, ...groups[0]];
  }
  let res = groups.map((g) => {
    const cr = g.filter((z) => z.x);
    if (cr.length % 2) return { t: cr[(cr.length - 1) / 2].t, tangent: false };
    // a touch: where |f| is least (looked for in the flattest cell of rule 3), or the middle of an even number of crossings at one place
    const touch = g.find((z) => !z.x && !z.flat), flats = g.filter((z) => z.flat && !z.x);
    if (touch) return { t: touch.t, tangent: true };
    if (flats.length) { const best = flats.reduce((p, z) => (z.flat[2] < p.flat[2] ? z : p)); return { t: lowest(best.flat[0], best.flat[1], sgn(f(best.t)))[0], tangent: true }; }
    return { t: (g[0].t + g[g.length - 1].t) / 2, tangent: true };
  });
  for (const z of res) if (z.t < lo && wrap) z.t += span;
  res.sort((x, y) => x.t - y.t);
  // two neighbouring crossings with |f| inside tolF all the way between them: one touch
  for (let i = 0; i < res.length && res.length > 1; i++) {
    const j = (i + 1) % res.length, q = res[i], z = res[j];
    if ((j === 0 && !wrap) || q.tangent || z.tangent) continue;
    const zt = j === 0 ? z.t + span : z.t, mid = (q.t + zt) / 2, fmid = f(mid);
    if (Math.abs(fmid) > tolF) continue;
    const [tm, gm] = lowest(q.t, zt, -sgn(fmid));   // the largest |f| between them
    if (-gm > tolF) continue;
    const t = wrap && tm >= hi ? tm - span : tm;
    res.splice(i, 1, { t, tangent: true }); res.splice(j > i ? j : 0, 1);
    res.sort((x, y) => x.t - y.t); i = -1;
  }
  return res.sort((x, y) => x.t - y.t);
}

/**
 * The sampled search zerosSub replaced, kept for one case only: a discriminant that is NOT the trigonometric polynomial its
 * algebra says (ssiCurves checks; it has not happened). The zeros of f on lo … hi: n equal steps; a sign change is bisected to
 * rounding; where |f| has a minimum of one sign between two
 * samples the minimum is found (golden section) and is a double zero when it is within tolF of zero (`tangent`), two zeros when f
 * changes sign there. wrap: the range is one period (the minimum test runs across its end). Two zeros closer than a step that do not
 * show as a minimum on the sampling are not found: the callers' own checks (every edge used twice, Euler–Poincaré) catch what follows.
 */
function zeros(f, lo, hi, n, tolF, wrap) {
  const h = (hi - lo) / n, ts = [], fs = [], out = [];
  for (let i = -1; i <= n + 1; i++) { const t = lo + h * i; ts.push(t); fs.push((i < 0 || i > n) && !wrap ? NaN : f(t)); }
  const bis = (a, b, fa) => { for (let k = 0; k < 100; k++) { const m = (a + b) / 2; if (m === a || m === b) break; const fm = f(m); if (fm === 0) return m; if ((fm > 0) === (fa > 0)) a = m; else b = m; } return (a + b) / 2; };
  for (let i = 1; i <= n; i++) {   // the step ts[i] … ts[i + 1] (ts[1] = lo)
    const a = fs[i], b = fs[i + 1];
    if (a === 0) { out.push({ t: ts[i], tangent: false }); continue; }
    if (a * b < 0) { out.push({ t: bis(ts[i], ts[i + 1], a), tangent: false }); continue; }
    const p = fs[i - 1];
    if (!(Math.abs(a) <= Math.abs(p) && Math.abs(a) < Math.abs(b) && a * p > 0 && a * b > 0)) continue;   // NaN (no neighbour) fails
    const sg = a > 0 ? 1 : -1, g = 0.3819660112501051;
    let x0 = ts[i - 1], x1 = ts[i + 1], xa = x0 + g * (x1 - x0), xb = x1 - g * (x1 - x0), fa = sg * f(xa), fb = sg * f(xb);
    for (let k = 0; k < 80 && x1 - x0 > 1e-14 * (Math.abs(x0) + Math.abs(x1) + 1e-300); k++) {
      if (fa < fb) { x1 = xb; xb = xa; fb = fa; xa = x0 + g * (x1 - x0); fa = sg * f(xa); } else { x0 = xa; xa = xb; fa = fb; xb = x1 - g * (x1 - x0); fb = sg * f(xb); }
      if (Math.min(fa, fb) < -tolF) break;
    }
    const tm = fa < fb ? xa : xb, fm = Math.min(fa, fb);
    if (fm < -tolF) { out.push({ t: bis(ts[i - 1], tm, a), tangent: false }, { t: bis(tm, ts[i + 1], -a), tangent: false }); } else if (fm <= tolF) out.push({ t: tm, tangent: true });
  }
  return out.filter((z) => z.t >= lo - 1e-12 && z.t < hi + (wrap ? -1e-12 : 1e-12)).sort((x, y) => x.t - y.t);
}

/** The ssi curves of a ruled surface a (cylinder or cone) and b (cylinder, cone or sphere): which rulings meet b, with which roots. */
function ssiCurves(a, b, eps, k) {
  const A0 = quad(b, ssiRuling(a, 0).p0, ssiRuling(a, 0).dir)[0];
  if (a.kind === 'cylinder' && Math.abs(A0) < 1e-9) refuse('ssi_open', { pair: k });   // the cylinder runs along a ruling of the cone
  const N = 720, st = [];
  let Dmax = 0;
  const Dof = (th) => { const R = ssiRuling(a, th), [A, B, Cc] = quad(b, R.p0, R.dir); return B * B - A * Cc; };
  for (let i = 0; i < N; i++) { const th = TAU * i / N, R = ssiRuling(a, th), m = ssiS(a, b, R, -1), p = ssiS(a, b, R, 1); st.push({ D: m.D, vm: m.ok, vp: p.ok }); Dmax = Math.max(Dmax, Math.abs(m.D)); }
  const tolD = 1e-9 * Dmax;
  // a point where the curve passes through a cone's apex is singular (the surface has no normal there)
  for (const c of [a, b]) if (c.kind === 'cone' && sdist(c === a ? b : a, c.o) <= eps) refuse('apex', { pair: k });
  // D is a trigonometric polynomial in θ: against a sphere, cylinder or cone the ruling's A, B, C are polynomials of degree ≤ 2 in
  // (cos θ, sin θ), so D = B² − A·C has degree ≤ 4 (2 for a cylinder's rulings). Its coefficients come from 16 equal samples (exact for
  // degree < 8; the harmonics 5 … 7 must vanish, which checks the claim), and they bound its derivatives for good:
  // |D'| ≤ Σ k·|c_k|, |D''| ≤ Σ k²·|c_k|. zerosSub then isolates every zero (rulings tangent to b closer than 1e-7 rad are one).
  const M = 16, Ds = [], ck = [], sk = [];
  for (let j = 0; j < M; j++) Ds.push(Dof(TAU * j / M));
  let L1 = 0, L2 = 0, high = 0;
  for (let q = 1; q < M / 2; q++) {
    let cq = 0, sq = 0;
    for (let j = 0; j < M; j++) { cq += Ds[j] * Math.cos(TAU * q * j / M); sq += Ds[j] * Math.sin(TAU * q * j / M); }
    cq *= 2 / M; sq *= 2 / M;
    if (q <= 4) { ck.push(cq); sk.push(sq); L1 += q * Math.hypot(cq, sq); L2 += q * q * Math.hypot(cq, sq); } else high = Math.max(high, Math.hypot(cq, sq));
  }
  const dD = (th) => { let d = 0; for (let q = 1; q <= 4; q++) d += q * (sk[q - 1] * Math.cos(q * th) - ck[q - 1] * Math.sin(q * th)); return d; };
  const zs = high <= 1e-10 * Dmax
    ? zerosSub(Dof, dD, 0, TAU, { n: 16, L: L1 * (1 + 1e-9), l2: () => L2 * (1 + 1e-9), tolF: tolD, wrap: true, wMin: 1e-7 })
    : zeros(Dof, 0, TAU, N, tolD, true);
  if (zs.some((z) => z.tangent)) refuse('tangent', { pair: k });   // the surfaces touch: a singular point of the curve (or one point)
  const mk = (x) => ssiMake({ a, b, ...x });
  if (!zs.length) {
    if (!(st[0].D > 0)) return [];
    const allM = st.every((s) => s.vm), allP = st.every((s) => s.vp), noM = st.every((s) => !s.vm), noP = st.every((s) => !s.vp);
    if (!((allM || noM) && (allP || noP))) refuse('apex', { pair: k });
    return [...(allM ? [mk({ sg: -1, mode: 'full' })] : []), ...(allP ? [mk({ sg: 1, mode: 'full' })] : [])];
  }
  if (zs.length % 2) refuse('tangent', { pair: k });
  const out = [];
  for (let i = 0; i < zs.length; i++) {
    const lo = zs[i].t, hi = i + 1 < zs.length ? zs[i + 1].t : zs[0].t + TAU, mid = (lo + hi) / 2;
    if (!(Dof(mid) > 0)) continue;
    if (hi - lo < 1e-6) refuse('tangent', { pair: k });
    const R = ssiRuling(a, mid), vm = ssiS(a, b, R, -1).ok, vp = ssiS(a, b, R, 1).ok;
    if (vm !== vp) refuse('apex', { pair: k });
    if (vm) out.push(mk({ sg: 1, mode: 'loop', m: mid, d: (hi - lo) / 2 }));
  }
  return out;
}
/** Two circles' or a line's and a circle's meeting points in a half plane (ρ ≥ 0, h): the profiles of coaxial surfaces of revolution. */
function profileHits(P, Q, eps) {
  // P, Q: { c: [ρ, h], r } (a circle) or { p: [ρ, h], d: [dρ, dh] } (a line); → [[ρ, h]] with ρ > eps; throws 'tangent' where they touch
  const out = [];
  if (P.d && Q.d) return out;
  if (P.d || Q.d) {
    const L = P.d ? P : Q, Cq = P.d ? Q : P, w = [L.p[0] - Cq.c[0], L.p[1] - Cq.c[1]], b = w[0] * L.d[0] + w[1] * L.d[1], c = w[0] * w[0] + w[1] * w[1] - Cq.r * Cq.r, D = b * b - c;
    if (Math.abs(D) <= 2 * eps * Cq.r) { if (L.p[0] - b * L.d[0] > eps) refuse('tangent'); return out; }
    if (D < 0) return out;
    for (const t of [-b - Math.sqrt(D), -b + Math.sqrt(D)]) if (!L.ray || t > eps) out.push([L.p[0] + t * L.d[0], L.p[1] + t * L.d[1]]);
  } else {
    const dx = Q.c[0] - P.c[0], dy = Q.c[1] - P.c[1], D = Math.hypot(dx, dy);
    if (D <= eps) return out;
    if (Math.abs(D - P.r - Q.r) <= eps || Math.abs(D - Math.abs(P.r - Q.r)) <= eps) { const t = P.r / D * (D > Math.abs(P.r - Q.r) + eps ? 1 : Math.sign(P.r - Q.r) || 1); if (P.c[0] + dx * t > eps) refuse('tangent'); return out; }
    if (D > P.r + Q.r || D < Math.abs(P.r - Q.r)) return out;
    const x = (D * D + P.r * P.r - Q.r * Q.r) / (2 * D), y = Math.sqrt(Math.max(0, P.r * P.r - x * x));
    for (const s of [1, -1]) out.push([P.c[0] + (dx * x - s * dy * y) / D, P.c[1] + (dy * x + s * dx * y) / D]);
  }
  return out.filter((q) => q[0] > eps);
}
/** The axis point of r nearest q, and q's offset from the axis. */
function offAxis(r, q) { const w = V.sub(q, r.o), h = V.dot(w, r.z), foot = V.add(r.o, V.mul(r.z, h)); return { h, foot, rho: V.dist(q, foot) }; }
const parallel = (a, b) => V.len(V.cross(a, b)) < ANG;

export function intersectSS(s1, s2, eps) {
  const same = sameSurface(s1, s2, eps);
  if (same) return { same };
  if (RANK[s1.kind] > RANK[s2.kind]) return intersectSS(s2, s1, eps);
  const k = s1.kind + '_' + s2.kind;
  if (s1.kind === 'plane') {
    const n = s1.n;
    if (s2.kind === 'plane') {
      const cr = V.cross(n, s2.n), l = V.len(cr);
      if (l < ANG) return { curves: [] };
      const d = V.mul(cr, 1 / l), u = V.cross(d, n);
      return { curves: [line(V.add(s1.o, V.mul(u, V.dot(V.sub(s2.o, s1.o), s2.n) / V.dot(u, s2.n))), d)] };
    }
    if (s2.kind === 'sphere') {
      const dd = V.dot(V.sub(s2.o, s1.o), n);
      if (Math.abs(dd) >= s2.r - eps) return { curves: [] };   // apart, or touching in one point: no curve
      const x = V.perp(n);
      return { curves: [circle(V.sub(s2.o, V.mul(n, dd)), x, V.cross(n, x), Math.sqrt(s2.r * s2.r - dd * dd))] };
    }
    const cz = V.dot(s2.z, n), sz = V.len(V.cross(s2.z, n));
    if (s2.kind === 'torus') {
      const h0 = V.dot(V.sub(s1.o, s2.o), n) / (Math.abs(cz) > 0.5 ? cz : 1);
      if (sz < ANG) {   // square to the axis: two circles about it
        if (Math.abs(h0) >= s2.r + eps) return { curves: [] };
        if (Math.abs(Math.abs(h0) - s2.r) <= eps) refuse('tangent', { pair: k });
        const w = Math.sqrt(s2.r * s2.r - h0 * h0), c = V.add(s2.o, V.mul(s2.z, h0));
        if (s2.R - w <= eps) refuse('tangent', { pair: k });
        return { curves: [circle(c, s2.x, s2.y, s2.R + w), circle(c, s2.x, s2.y, s2.R - w)] };
      }
      if (Math.abs(cz) < ANG && Math.abs(V.dot(V.sub(s2.o, s1.o), n)) <= eps) {   // through the axis: the two circles of the tube
        const u = V.norm(V.cross(n, s2.z));
        return { curves: [circle(V.add(s2.o, V.mul(u, s2.R)), u, s2.z, s2.r), circle(V.sub(s2.o, V.mul(u, s2.R)), V.mul(u, -1), s2.z, s2.r)] };
      }
      return refuse('pair_' + k);   // a quartic (spiric) section, or Villarceau's circles: not built
    }
    if (s2.kind === 'cylinder') {
      if (sz < ANG) return { curves: [circle(V.add(s2.o, V.mul(s2.z, V.dot(V.sub(s1.o, s2.o), n) / cz)), s2.x, s2.y, s2.r)] };
      if (Math.abs(cz) < ANG) {   // the axis runs along the plane: two rulings, one (tangent: refused) or none
        const dd = V.dot(V.sub(s2.o, s1.o), n);
        if (Math.abs(dd) > s2.r + eps) return { curves: [] };
        if (Math.abs(Math.abs(dd) - s2.r) <= eps) refuse('tangent', { pair: k });
        const foot = V.sub(s2.o, V.mul(n, dd)), w = V.norm(V.cross(s2.z, n)), off = Math.sqrt(s2.r * s2.r - dd * dd);
        return { curves: [line(V.add(foot, V.mul(w, off)), s2.z), line(V.sub(foot, V.mul(w, off)), s2.z)] };
      }
      const c = V.add(s2.o, V.mul(s2.z, V.dot(V.sub(s1.o, s2.o), n) / cz)), m = V.norm(V.cross(n, s2.z)), M = V.norm(V.cross(m, n));
      return { curves: [ellipse(c, M, m, s2.r / Math.abs(cz), s2.r)] };
    }
    // plane – cone
    const hp = V.dot(V.sub(s1.o, s2.o), n);
    const ca = Math.cos(s2.a), sa = Math.sin(s2.a);
    // along the cone's ruling θ the plane is met at s = hp / den(θ), den = cos a·(z·n) + sin a·(e(θ)·n) = cos a·cz + sin a·sz·cos(θ − θn)
    const thn = Math.atan2(V.dot(n, s2.y), V.dot(n, s2.x)), kap = sz < ANG ? Infinity : -ca * cz / (sa * sz);
    if (Math.abs(hp) <= eps) {
      // through the apex: the two rulings in the plane (lines; exact.js makes the apex a vertex on them), one ruling the plane touches
      // along (refused), or the apex alone
      if (Math.abs(kap) > 1 + 1e-9) return { curves: [] };
      if (Math.abs(kap) > 1 - 1e-9) refuse('tangent', { pair: k });
      const ph = Math.acos(kap);
      return { curves: [thn + ph, thn - ph].map((th) => line(s2.o, V.comb(s2.z, ca, e3(s2, th), sa))) };
    }
    if (sz < ANG) {
      const h = hp / cz;
      return { curves: h > eps ? [circle(V.add(s2.o, V.mul(s2.z, h)), s2.x, s2.y, h * Math.tan(s2.a))] : [] };
    }
    if (!(Math.abs(cz) > Math.sin(s2.a) + 1e-9)) {
      // a parabola (the plane is parallel to one ruling: |kap| = 1) or one branch of a hyperbola: the rulings θ whose den has hp's sign
      let lo, hi;
      if (Math.abs(kap) > 1 - 1e-9) { const th0 = kap > 0 ? thn : thn + Math.PI; if ((kap > 0 ? -1 : 1) * hp < 0) return { curves: [] }; lo = th0; hi = th0 + TAU; }
      else { const ph = Math.acos(kap); if (hp > 0) { lo = thn - ph; hi = thn + ph; } else { lo = thn + ph; hi = thn + TAU - ph; } }
      return { curves: [ssiMake({ a: s2, b: s1, sg: 1, mode: 'open', lo, hi })] };
    }
    const e = V.norm(V.sub(n, V.mul(s2.z, cz))), sn = V.dot(e, n);
    const sp = hp / (ca * cz + sa * sn), sm = hp / (ca * cz - sa * sn);
    if (!(sp > 0 && sm > 0)) return { curves: [] };   // the other nappe
    const P1 = V.add(s2.o, V.mul(V.comb(s2.z, ca, e, sa), sp)), P2 = V.add(s2.o, V.mul(V.comb(s2.z, ca, e, -sa), sm));
    const c = V.lerp(P1, P2, 0.5), hc = V.dot(V.sub(c, s2.o), s2.z), b2 = hc * hc / (ca * ca) - V.dot(V.sub(c, s2.o), V.sub(c, s2.o));
    return { curves: [ellipse(c, V.norm(V.sub(P1, P2)), V.norm(V.cross(s2.z, e)), V.dist(P1, P2) / 2, Math.sqrt(Math.max(0, b2)))] };
  }
  if (s1.kind === 'cylinder' && s2.kind === 'cylinder') {
    if (!parallel(s1.z, s2.z)) {
      // crossing cylinders. Equal radii and axes that meet: the curve is two ellipses in the planes that halve the angle between the
      // axes (a point c + α·u + β·m of the plane of u = the axes' bisector and m = z1 × z2 is at distance² α²·sin²γ + β² from either
      // axis, γ = half the angle between them); they cross each other on the line through c along m. Anything else: an ssi curve on
      // the thinner cylinder (the formula), or refused where the cylinders touch.
      const m = V.norm(V.cross(s1.z, s2.z)), gap = V.dot(V.sub(s2.o, s1.o), m);
      if (Math.abs(s1.r - s2.r) <= eps && Math.abs(gap) <= eps) {
        const w0 = V.sub(s2.o, s1.o), zz = V.dot(s1.z, s2.z), t1 = (V.dot(w0, s1.z) - V.dot(w0, s2.z) * zz) / (1 - zz * zz), c = V.add(s1.o, V.mul(s1.z, t1));
        return { curves: [1, -1].map((sg) => { const u = V.norm(V.comb(s1.z, 1, s2.z, sg)), sin = V.len(V.cross(u, s1.z)); return ellipse(c, u, m, s1.r / sin, s1.r); }) };
      }
      const [a, b] = s1.r <= s2.r ? [s1, s2] : [s2, s1];
      return { curves: ssiCurves(a, b, eps, k) };
    }
    const q = V.sub(s2.o, s1.o), w = V.sub(q, V.mul(s1.z, V.dot(q, s1.z))), D = V.len(w);
    if (D <= eps) return { curves: [] };   // one axis, different radii
    if (D > s1.r + s2.r + eps || D < Math.abs(s1.r - s2.r) - eps) return { curves: [] };
    if (Math.abs(D - s1.r - s2.r) <= eps || Math.abs(D - Math.abs(s1.r - s2.r)) <= eps) refuse('tangent', { pair: k });
    const x = (D * D + s1.r * s1.r - s2.r * s2.r) / (2 * D), h = Math.sqrt(Math.max(0, s1.r * s1.r - x * x)), u = V.mul(w, 1 / D), t = V.cross(s1.z, u);
    const m = V.add(s1.o, V.mul(u, x));
    return { curves: [line(V.add(m, V.mul(t, h)), s1.z), line(V.sub(m, V.mul(t, h)), s1.z)] };
  }
  if (s1.kind === 'cylinder' && s2.kind === 'sphere') {
    const f = offAxis(s1, s2.o);
    if (f.rho > eps) { if (f.rho > s1.r + s2.r + eps) return { curves: [] }; return { curves: ssiCurves(s1, s2, eps, k) }; }
    if (s2.r < s1.r - eps) return { curves: [] };
    if (Math.abs(s2.r - s1.r) <= eps) refuse('tangent', { pair: k });
    const hh = Math.sqrt(s2.r * s2.r - s1.r * s1.r);
    return { curves: [circle(V.add(s2.o, V.mul(s1.z, hh)), s1.x, s1.y, s1.r), circle(V.sub(s2.o, V.mul(s1.z, hh)), s1.x, s1.y, s1.r)] };
  }
  if (s1.kind === 'cylinder' && s2.kind === 'cone') {
    if (!parallel(s1.z, s2.z) || offAxis(s1, s2.o).rho > eps) return { curves: ssiCurves(s1, s2, eps, k) };
    return { curves: [circle(V.add(s2.o, V.mul(s2.z, s1.r / Math.tan(s2.a))), s2.x, s2.y, s1.r)] };
  }
  if (s2.kind === 'torus') {
    // coaxial with the torus: both are turned profiles in the half plane (ρ, h) about one axis; where the profiles meet, a circle
    if (s1.kind === 'torus' || (s1.kind !== 'sphere' && !parallel(s1.z, s2.z)) || offAxis(s2, s1.o).rho > eps) refuse('pair_' + k);
    const h1 = V.dot(V.sub(s1.o, s2.o), s2.z), sg = s1.kind === 'sphere' ? 1 : (V.dot(s1.z, s2.z) > 0 ? 1 : -1);
    const P = s1.kind === 'cylinder' ? { p: [s1.r, 0], d: [0, 1] } : s1.kind === 'sphere' ? { c: [0, h1], r: s1.r } : { p: [0, h1], d: [Math.sin(s1.a), sg * Math.cos(s1.a)], ray: true };
    let hits;
    try { hits = profileHits(P, { c: [s2.R, 0], r: s2.r }, eps); } catch (e) { if (e instanceof Refuse) refuse(e.why, { pair: k }); throw e; }
    return { curves: hits.map(([rho, h]) => circle(V.add(s2.o, V.mul(s2.z, h)), s2.x, s2.y, rho)) };
  }
  if (s1.kind === 'cone' && s2.kind === 'sphere') {
    const f = offAxis(s1, s2.o);
    if (f.rho > eps) return { curves: ssiCurves(s1, s2, eps, k) };
    const ca = Math.cos(s1.a), sa = Math.sin(s1.a), disc = s2.r * s2.r - f.h * f.h * sa * sa;
    if (f.h > 0 && Math.abs(s2.r - f.h * sa) <= eps) refuse('tangent', { pair: k });
    if (disc < 0) return { curves: [] };
    const out = [];
    for (const s of [f.h * ca - Math.sqrt(disc), f.h * ca + Math.sqrt(disc)]) if (s > eps) out.push(circle(V.add(s1.o, V.mul(s1.z, s * ca)), s1.x, s1.y, s * sa));
    return { curves: out };
  }
  if (s1.kind === 'cone' && s2.kind === 'cone') {
    if (!parallel(s1.z, s2.z) || offAxis(s1, s2.o).rho > eps) refuse('pair_' + k);
    const sg = V.dot(s1.z, s2.z) > 0 ? 1 : -1, h2 = V.dot(V.sub(s2.o, s1.o), s1.z), t1 = Math.tan(s1.a), t2 = Math.tan(s2.a), den = t1 - sg * t2;
    if (Math.abs(den) < 1e-12) return { curves: [] };
    const h = -sg * h2 * t2 / den;
    return { curves: h > eps && sg * (h - h2) > eps ? [circle(V.add(s1.o, V.mul(s1.z, h)), s1.x, s1.y, h * t1)] : [] };
  }
  // sphere – sphere
  const q = V.sub(s2.o, s1.o), D = V.len(q);
  if (D <= eps || D >= s1.r + s2.r - eps || D <= Math.abs(s1.r - s2.r) + eps) return { curves: [] };
  const xx = (D * D + s1.r * s1.r - s2.r * s2.r) / (2 * D), n = V.mul(q, 1 / D), x = V.perp(n);
  return { curves: [circle(V.add(s1.o, V.mul(n, xx)), x, V.cross(n, x), Math.sqrt(Math.max(0, s1.r * s1.r - xx * xx)))] };
}

// ------------------------------------------------------------------------------------------------ curve–curve, closed form

function lineConic(l, k, eps) {
  const n = cnormal(k), dn = V.dot(l.d, n), out = [];
  if (Math.abs(dn) > 1e-9) {
    const t = V.dot(V.sub(k.c, l.p), n) / dn, p = cpoint(l, t), t2 = cparam(k, p);
    if (V.dist(cpoint(k, t2), p) <= eps) out.push({ p, t1: t, t2, tangent: false });
    return out;
  }
  if (Math.abs(V.dot(V.sub(l.p, k.c), n)) > eps) return out;
  const q = V.sub(l.p, k.c), P0 = [V.dot(q, k.x) / k.a, V.dot(q, k.y) / k.b], D = [V.dot(l.d, k.x) / k.a, V.dot(l.d, k.y) / k.b];
  const A = D[0] * D[0] + D[1] * D[1], ts = -(P0[0] * D[0] + P0[1] * D[1]) / A, h = Math.hypot(P0[0] + ts * D[0], P0[1] + ts * D[1]), es = eps / Math.min(k.a, k.b);
  if (h > 1 + es) return out;
  const put = (t, tangent) => { const p = cpoint(l, t); out.push({ p, t1: t, t2: Math.atan2(P0[1] + t * D[1], P0[0] + t * D[0]), tangent }); };
  if (h >= 1 - es) { put(ts, true); return out; }
  const dt = Math.sqrt((1 - h * h) / A);
  put(ts - dt, false); put(ts + dt, false);
  return out;
}

/** Curve–curve where one is an ssi curve Y = a ∩ b: the points of the other curve X on the one of a, b that X does not lie on, kept
 *  when they are on Y's own branch (X and Y meet on a common surface in every use here; a line X is solved in closed form). */
function numericCC(c1, c2, eps) {
  const swap = c1.kind === 'ssi' && c2.kind !== 'ssi', X = swap ? c2 : c1, Y = swap ? c1 : c2;
  // which of Y's two surfaces X lies on: three of its points (a line: beside its own point, on both sides, a step short enough to stay on
  // a cone's nappe — a line that only touches the surface there passes too, and comes back as a tangent crossing)
  const ts = X.kind === 'line' ? [-1e-3 * Y.sc, 0, 1e-3 * Y.sc] : [0.17, 0.45, 0.83].map((f) => tAt(X, f)), lim = Math.max(100 * eps, X.kind === 'line' ? 1e-5 * Y.sc : 0);
  const onS = (rec) => ts.every((t) => sdist(rec, cpoint(X, t)) <= lim);
  const other = !onS(Y.b) ? Y.b : !onS(Y.a) ? Y.a : null;
  if (!other) return { pts: [] };
  let roots;
  if (X.kind === 'line') roots = rayHits(other, X.p, X.d).map((h) => ({ t: h.t, tangent: h.graze }));
  else {
    const [lo, hi] = period(X) ? [0, TAU] : X.kind === 'ssi' ? [X.lo + 1e-7, X.hi - 1e-7] : C.domain(X.curve);
    let lt = NaN, lp = null;
    const pt = (t) => { if (t !== lt) { lt = t; lp = cpoint(X, t); } return lp; };
    const fv = (t) => sval(other, pt(t)), dv = (t) => V.dot(normalAt(other, pt(t)), cderiv(X, t));   // ∇sval = the normal
    if (X.kind === 'ssi') {
      // an ssi curve along another: NO proven bound. Its speed is taken as twice the largest of the cell's two ends and middle (a
      // measured value, not a bound: where the cell's own three values contradict it zerosSub drops no part of that cell and
      // halves it), there is no second-derivative bound, and the cells kept go down to 1/4096 of the range. What holds: two
      // crossings closer than 1/4096 of the range with no minimum of |f| showing between them are not separated, and a pair of
      // crossings inside a cell whose three values happen to agree with a speed that is in truth more than twice the measured
      // one is missed. exact.js's own checks (`zero_parity` across a face's boundary, every edge used twice) are what stands behind.
      const memo = new Map(), speed = (t) => { let v = memo.get(t); if (v === undefined) { v = V.len(cderiv(X, t)); memo.set(t, Number.isFinite(v) ? v : Infinity); } return memo.get(t); };
      roots = zerosSub(fv, dv, lo, hi, { n: 32, L: (a, m, b) => 2 * Math.max(speed(a), speed(m), speed(b)), l2: null, tolF: eps, wrap: !!period(X), wMin: (hi - lo) / 4096 });
    } else {
      // a circle or an ellipse: its speed and its acceleration are at most its larger radius, |∇sval| ≤ 1, so L = the larger radius and
      // |f''| ≤ speed² × (the surface's second-derivative bound near the cell) + acceleration. Cells go down to 4·eps of arc.
      const sp = cscale(X);
      roots = zerosSub(fv, dv, lo, hi, { n: 8, L: sp, l2: (m, w) => sp * sp * hbound(other, pt(m), sp * w / 2) + sp, tolF: eps, wrap: true, wMin: Math.max(4 * eps / sp, 1e-12) });
    }
  }
  const pts = [];
  for (const r of roots) {
    const p = cpoint(X, r.t), t2 = cparam(Y, p);
    if (Y.mode === 'open' && !(t2 > Y.lo && t2 < Y.hi)) continue;
    if (!(V.dist(cpoint(Y, t2), p) <= 4 * eps)) continue;
    const tangent = r.tangent || V.len(V.cross(V.norm(cderiv(X, r.t)), V.norm(cderiv(Y, t2)))) < 1e-6;
    pts.push(swap ? { p, t1: t2, t2: r.t, tangent } : { p, t1: r.t, t2, tangent });
  }
  return { pts };
}

export function intersectCC(c1, c2, eps) {
  if (c1.kind === 'bspline' || c2.kind === 'bspline') refuse('surface_other');
  if (sameCurve(c1, c2, eps)) return { same: true };
  if (c1.kind === 'ssi' || c2.kind === 'ssi') return numericCC(c1, c2, eps);
  const L1 = c1.kind === 'line', L2 = c2.kind === 'line';
  if (L1 && L2) {
    const cr = V.cross(c1.d, c2.d), n2 = V.dot(cr, cr);
    if (n2 < ANG * ANG) return { pts: [] };
    const w = V.sub(c2.p, c1.p), t1 = V.dot(V.cross(w, c2.d), cr) / n2, t2 = V.dot(V.cross(w, c1.d), cr) / n2, p1 = cpoint(c1, t1), p2 = cpoint(c2, t2);
    return { pts: V.dist(p1, p2) <= eps ? [{ p: V.lerp(p1, p2, 0.5), t1, t2, tangent: false }] : [] };
  }
  if (L1) return { pts: lineConic(c1, c2, eps) };
  if (L2) return { pts: lineConic(c2, c1, eps).map((x) => ({ p: x.p, t1: x.t2, t2: x.t1, tangent: x.tangent })) };
  const n1 = cnormal(c1), n2 = cnormal(c2), cr = V.cross(n1, n2), l = V.len(cr);
  if (l < ANG) {
    if (Math.abs(V.dot(V.sub(c2.c, c1.c), n1)) > eps) return { pts: [] };
    const D = V.dist(c1.c, c2.c);
    if (D > Math.max(c1.a, c1.b) + Math.max(c2.a, c2.b) + eps) return { pts: [] };
    if (c1.a !== c1.b || c2.a !== c2.b) refuse('conic_pair');   // two ellipses (or an ellipse and a circle) in one plane: a quartic, not built
    const r1 = c1.a, r2 = c2.a;
    if (D <= eps || D < Math.abs(r1 - r2) - eps) return { pts: [] };
    const u = V.mul(V.sub(c2.c, c1.c), 1 / D), t = V.cross(n1, u), xx = (D * D + r1 * r1 - r2 * r2) / (2 * D);
    const touch = Math.abs(D - r1 - r2) <= eps || Math.abs(D - Math.abs(r1 - r2)) <= eps;
    const hs = touch ? [0] : (() => { const h = Math.sqrt(Math.max(0, r1 * r1 - xx * xx)); return [h, -h]; })();
    return { pts: hs.map((h) => { const p = V.add(c1.c, V.comb(u, touch ? Math.sign(xx) * r1 : xx, t, h)); return { p, t1: cparam(c1, p), t2: cparam(c2, p), tangent: touch }; }) };
  }
  const d = V.mul(cr, 1 / l), u = V.cross(d, n1), L = line(V.add(c1.c, V.mul(u, V.dot(V.sub(c2.c, c1.c), n2) / V.dot(u, n2))), d);
  const pts = [];
  for (const x of lineConic(L, c1, eps)) {
    const t2 = cparam(c2, x.p);
    if (V.dist(cpoint(c2, t2), x.p) <= eps) pts.push({ p: x.p, t1: x.t2, t2, tangent: x.tangent });
  }
  return { pts };
}

// ------------------------------------------------------------------------------------------------ the exact arc map

/** Angle (from the arc's start) at parameter u of an n-piece A7.1 arc of the given sweep over the knot range dom. */
export function arcTheta(A, u) {
  const dth = A.sweep / A.n, x = (u - A.dom[0]) / (A.dom[1] - A.dom[0]) * A.n, k = Math.min(A.n - 1, Math.max(0, Math.floor(x)));
  return (k + 0.5) * dth + 2 * Math.atan(Math.tan(dth / 4) * (2 * (x - k) - 1));
}
/** The parameter of the angle th (from the arc's start). */
export function arcParam(A, th) {
  const dth = A.sweep / A.n, k = Math.min(A.n - 1, Math.max(0, Math.floor(th / dth)));
  const tau = (1 + Math.tan((th - (k + 0.5) * dth) / 2) / Math.tan(dth / 4)) / 2;
  return A.dom[0] + (A.dom[1] - A.dom[0]) * (k + tau) / A.n;
}

/** Is the curve an A7.1 circular arc? → { c, x, y, n (normal), r, sweep, n: pieces, dom } with C = c + r(cos θ·x + sin θ·y), or null. */
function arcOf(cv, tol) {
  if (cv.deg !== 2 || !cv.w) return null;
  const m = cv.cvs.length, n = (m - 1) / 2, U = cv.knots;
  if (m < 3 || m % 2 === 0 || U.length !== m + 3) return null;
  const a = U[0], b = U[U.length - 1], kt = 1e-12 * Math.max(1, Math.abs(b - a));
  for (let i = 1; i < n; i++) { const want = a + (b - a) * i / n; if (Math.abs(U[1 + 2 * i] - want) > kt || Math.abs(U[2 + 2 * i] - want) > kt) return null; }
  const w0 = cv.w[0], q = cv.w[1] / w0;
  if (!(q > 0 && q < 1)) return null;
  for (let i = 0; i < m; i++) if (Math.abs(cv.w[i] / w0 - (i % 2 ? q : 1)) > 1e-12) return null;
  const dth = 2 * Math.acos(q), [P0, P1, P2] = cv.cvs, r = V.dist(P0, P1) / Math.tan(dth / 2);
  if (!(r > tol)) return null;
  const c = V.add(P1, V.mul(V.norm(V.sub(V.lerp(P0, P2, 0.5), P1)), r / q));
  const x = V.norm(V.sub(P0, c)), nn = V.norm(V.cross(V.sub(P0, c), V.sub(P2, c))), y = V.cross(nn, x);
  for (let i = 0; i < m; i++) {
    const th = i / 2 * dth, rr = i % 2 ? r / q : r;
    if (V.dist(cv.cvs[i], V.add(c, V.comb(x, rr * Math.cos(th), y, rr * Math.sin(th)))) > tol) return null;
  }
  return { c, x, y, nrm: nn, r, sweep: n * dth, n, dom: [a, b] };
}
const col = (s, j) => ({ deg: s.degU, knots: s.knotsU, cvs: s.cvs.map((row) => row[j]), w: s.w ? s.w.map((row) => row[j]) : null });
const rowOf = (s, i) => ({ deg: s.degV, knots: s.knotsV, cvs: s.cvs[i], w: s.w ? s.w[i] : null });
const amap = (A) => ({ sweep: A.sweep, n: A.n, dom: A.dom });

function recLineArc(s, swap, tol) {
  // u: an arc, v: straight between two coaxial arcs with one start direction (extrude, ruled, a revolved line)
  if (s.degV !== 1 || s.cvs[0].length !== 2) return null;
  if (s.w) for (const row of s.w) if (Math.abs(row[0] - row[1]) > 1e-12 * row[0]) return null;
  const c0 = col(s, 0), c1 = col(s, 1), A0 = arcOf(c0, tol), A1 = arcOf(c1, tol);
  const point = (c) => (c.cvs.every((p) => V.dist(p, c.cvs[0]) <= tol) ? c.cvs[0] : null);
  const A = A0 || A1;
  if (!A) return null;
  const dom = S.domainV(s);
  if (A0 && A1) {
    if (V.dot(A0.nrm, A1.nrm) < 1 - 1e-12 || V.dot(A0.x, A1.x) < 1 - 1e-12 || Math.abs(A0.sweep - A1.sweep) > 1e-12 || A0.n !== A1.n) return null;
    const dc = V.sub(A1.c, A0.c), H = V.dot(dc, A0.nrm);
    if (V.len(V.sub(dc, V.mul(A0.nrm, H))) > tol) return null;
    if (Math.abs(A0.r - A1.r) <= tol) {
      if (Math.abs(H) <= tol) return null;
      const rec = { kind: 'cylinder', o: A0.c, x: A0.x, y: A0.y, z: A0.nrm, r: A0.r };
      return { kind: 'cylinder', rec, map: { type: 'rev', swap, ath: amap(A0), th0: 0, dir: 1, lin: [0, H], dom } };
    }
    if (Math.abs(H) <= tol) return null;   // a flat ring: a plane (found before this), no map
    const ha = -A0.r * H / (A1.r - A0.r), o = V.add(A0.c, V.mul(A0.nrm, ha)), far = A0.r > A1.r ? A0 : A1, z = V.norm(V.sub(far.c, o));
    const a = Math.atan2(far.r, V.dist(far.c, o)), dir = V.dot(z, A0.nrm) > 0 ? 1 : -1;
    const sOf = (X) => V.dot(V.sub(X.c, o), z) / Math.cos(a);
    if (sOf(A0) < -tol || sOf(A1) < -tol) return null;   // the patch crosses the apex: two nappes
    const rec = { kind: 'cone', o, x: A0.x, y: V.cross(z, A0.x), z, a };
    return { kind: 'cone', rec, map: { type: 'rev', swap, ath: amap(A0), th0: 0, dir, lin: [Math.max(0, sOf(A0)), Math.max(0, sOf(A1))], dom } };
  }
  const apex = point(A0 ? c1 : c0);
  if (!apex) return null;
  const q = V.sub(apex, A.c), H = V.dot(q, A.nrm);
  if (V.len(V.sub(q, V.mul(A.nrm, H))) > tol || Math.abs(H) <= tol) return null;
  const z = V.norm(V.sub(A.c, apex)), a = Math.atan2(A.r, Math.abs(H)), dir = V.dot(z, A.nrm) > 0 ? 1 : -1, sA = Math.abs(H) / Math.cos(a);
  const rec = { kind: 'cone', o: apex, x: A.x, y: V.cross(z, A.x), z, a };
  return { kind: 'cone', rec, map: { type: 'rev', swap, ath: amap(A), th0: 0, dir, lin: A0 ? [sA, 0] : [0, sA], dom } };
}

function recSphere(s, swap, tol) {
  // u: the profile arc (a meridian), v: the turn round the axis
  if (s.degU !== 2 || s.degV !== 2 || !s.w) return null;
  const A = arcOf(col(s, 0), tol);
  if (!A) return null;
  let Bq = null;
  for (let i = 0; i < s.cvs.length && !Bq; i += 2) { const row = rowOf(s, i); const b = arcOf({ ...row, w: row.w.map((x) => x / row.w[0]) }, tol); if (b && b.r > 0.05 * A.r) Bq = b; }
  if (!Bq) return null;
  const z = Bq.nrm, q = V.sub(A.c, Bq.c), off = V.sub(q, V.mul(z, V.dot(q, z))), Rm = V.len(off);
  if (Math.abs(V.dot(A.nrm, z)) > 1e-9) return null;
  const x = Bq.x, y = V.cross(z, x);
  if (Math.abs(V.dot(A.x, y)) > 1e-9 || Math.abs(V.dot(A.y, y)) > 1e-9) return null;
  const ph0 = Math.atan2(V.dot(A.x, z), V.dot(A.x, x)), sig = V.dot(V.cross(A.x, A.y), y) < 0 ? 1 : -1;   // the meridian turns from x towards z
  if (Rm > tol) {
    // 0.12 KRN.1 phase 2: the profile circle's centre is off the axis, on the patch's own start direction: a torus (a ring: R > r)
    if (Math.abs(V.dot(off, y)) > tol || V.dot(off, x) < 0 || !(Rm > A.r + tol)) return null;
    const rec = { kind: 'torus', o: V.sub(A.c, off), x, y, z, R: Rm, r: A.r };
    return { kind: 'torus', rec, map: { type: 'sph', swap, ath: amap(Bq), th0: 0, dir: 1, aph: amap(A), ph0, sig } };
  }
  const rec = { kind: 'sphere', o: A.c, x, y, z, r: A.r };
  return { kind: 'sphere', rec, map: { type: 'sph', swap, ath: amap(Bq), th0: 0, dir: 1, aph: amap(A), ph0, sig } };
}

export function uvToChart(map, rec, u, v) {
  if (map.type === 'affine') { const p = V.add(map.o, V.comb(map.eu, (u - map.du[0]) / (map.du[1] - map.du[0]), map.ev, (v - map.dv[0]) / (map.dv[1] - map.dv[0]))); return chart(rec, p); }
  const arcFirst = (map.type === 'rev') !== !!map.swap;   // a turned line: the arc runs in u; a sphere: the turn runs in v
  const pt = arcFirst ? u : v, pw = arcFirst ? v : u, th = map.th0 + map.dir * arcTheta(map.ath, pt);
  if (map.type === 'rev') return [th, map.lin[0] + (map.lin[1] - map.lin[0]) * (pw - map.dom[0]) / (map.dom[1] - map.dom[0])];
  return [th, map.ph0 + map.sig * arcTheta(map.aph, pw)];
}
/** (a, b) → (u, v). For a turned surface, a = θ is first brought into the patch's own turn (th0 … th0 + dir·sweep). */
export function chartToUV(map, rec, a, b) {
  if (map.type === 'affine') {
    const q = V.sub(at(rec, a, b), map.o), g11 = V.dot(map.eu, map.eu), g12 = V.dot(map.eu, map.ev), g22 = V.dot(map.ev, map.ev), b1 = V.dot(q, map.eu), b2 = V.dot(q, map.ev), det = g11 * g22 - g12 * g12;
    return [map.du[0] + (map.du[1] - map.du[0]) * (b1 * g22 - b2 * g12) / det, map.dv[0] + (map.dv[1] - map.dv[0]) * (b2 * g11 - b1 * g12) / det];
  }
  let d = (a - map.th0) * map.dir;
  const sw = map.ath.sweep, slack = 1e-9;
  if (d < -slack || d > sw + slack) d -= TAU * Math.floor(d / TAU);   // an angle already inside the patch's turn stays (its end is not its start)
  d = Math.min(sw, Math.max(0, d));
  const pt = arcParam(map.ath, d);
  let e = map.type === 'rev' ? 0 : (b - map.ph0) * map.sig;
  if (rec.kind === 'torus' && (e < -slack || e > map.aph.sweep + slack)) e -= TAU * Math.floor(e / TAU);   // a torus's φ turns too
  const pw = map.type === 'rev' ? map.dom[0] + (map.dom[1] - map.dom[0]) * (b - map.lin[0]) / (map.lin[1] - map.lin[0])
    : arcParam(map.aph, Math.min(map.aph.sweep, Math.max(0, e)));
  return (map.type === 'rev') !== !!map.swap ? [pt, pw] : [pw, pt];
}

const cache = new WeakMap();
/** What a NURBS surface is, with its record and its exact (u, v) map; checked against the surface itself on a grid. */
export function recognise(s) {
  if (cache.has(s)) return cache.get(s);
  const out = recogniseNow(s);
  cache.set(s, out);
  return out;
}
function recogniseNow(s) {
  const other = { kind: 'other' };
  let size;
  try { size = S.size(s); } catch { return other; }
  const tol = REL * size, flat = s.cvs.flat(), [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  // a plane: every control point in one plane
  const p00 = s.cvs[0][0], p10 = s.cvs[s.cvs.length - 1][0], p01 = s.cvs[0][s.cvs[0].length - 1], nrm = V.cross(V.sub(p10, p00), V.sub(p01, p00));
  if (V.len(nrm) > 1e-12 * size * size) {
    const n = V.norm(nrm);
    if (flat.every((p) => Math.abs(V.dot(V.sub(p, p00), n)) <= tol)) {
      const x = V.norm(V.sub(p10, p00)), rec = { kind: 'plane', o: p00.slice(), x, y: V.cross(n, x), n };
      const p11 = s.cvs[s.cvs.length - 1][s.cvs[0].length - 1];
      const para = s.degU === 1 && s.degV === 1 && flat.length === 4 && !s.w && V.dist(V.add(p10, p01), V.add(p00, p11)) <= tol;
      return para ? { kind: 'plane', rec, map: { type: 'affine', o: p00.slice(), eu: V.sub(p10, p00), ev: V.sub(p01, p00), du: [ua, ub], dv: [va, vb] } } : { kind: 'plane', rec };
    }
  }
  let got = null;
  try { got = recLineArc(s, false, tol) || recLineArc(S.swap(s), true, tol) || recSphere(s, false, tol) || recSphere(S.swap(s), true, tol); } catch { got = null; }
  if (!got) return other;
  // the check: the record and the map give the surface's own points
  for (const fu of [0.07, 0.31, 0.5, 0.83]) for (const fv of [0.11, 0.42, 0.66, 0.93]) {
    const u = ua + (ub - ua) * fu, v = va + (vb - va) * fv, [a, b] = uvToChart(got.map, got.rec, u, v);
    if (V.dist(at(got.rec, a, b), S.point(s, u, v)) > tol) return other;
    const back = chartToUV(got.map, got.rec, a, b);
    if (Math.abs(back[0] - u) > 1e-9 * (ub - ua) || Math.abs(back[1] - v) > 1e-9 * (vb - va)) return other;
  }
  return got;
}

// ------------------------------------------------------------------------------------------------ exact patches of a record

export function planePatch(rec, [x0, x1, y0, y1]) {
  const P = (a, b) => at(rec, a, b), surface = K.planarPatch([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
  return { surface, map: { type: 'affine', o: P(x0, y0), eu: V.sub(P(x1, y0), P(x0, y0)), ev: V.sub(P(x0, y1), P(x0, y0)), du: [0, 1], dv: [0, 1] } };
}
/** The patch θa…θb (at most one turn) × w0…w1 of a cylinder (w = h), cone (w = s ≥ 0) or sphere (w = φ). */
export function revPatch(rec, [ta, tb, w0, w1]) {
  const sweep = tb - ta, X = e3(rec, ta), Y = V.cross(rec.z, X);
  let surface, map;
  if (rec.kind === 'cylinder') {
    surface = K.extrude(C.arc(V.add(rec.o, V.mul(rec.z, w0)), X, Y, rec.r, 0, sweep), V.mul(rec.z, w1 - w0)).surface;
    map = { type: 'rev', swap: false, ath: { sweep, n: (surface.cvs.length - 1) / 2, dom: [0, 1] }, th0: ta, dir: 1, lin: [w0, w1], dom: [0, 1] };
  } else if (rec.kind === 'cone') {
    surface = K.revolve(C.line(at(rec, ta, w0), at(rec, ta, w1)), rec.o, rec.z, sweep).surface;
    map = { type: 'rev', swap: true, ath: { sweep, n: (surface.cvs[0].length - 1) / 2, dom: [0, 1] }, th0: ta, dir: 1, lin: [w0, w1], dom: [0, 1] };
  } else {
    surface = K.revolve(C.arc(rec.kind === 'torus' ? V.add(rec.o, V.mul(X, rec.R)) : rec.o, X, rec.z, rec.r, w0, w1), rec.o, rec.z, sweep).surface;
    map = { type: 'sph', swap: false, ath: { sweep, n: (surface.cvs[0].length - 1) / 2, dom: [0, 1] }, th0: ta, dir: 1, aph: { sweep: w1 - w0, n: (surface.cvs.length - 1) / 2, dom: [0, 1] }, ph0: w0, sig: 1 };
  }
  return { surface, map };
}
