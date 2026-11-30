/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * freeform.js — cc-nurbs (0.12 KRN.1 phase 3, session `krn-phase3a`): what a solid with FREE-FORM faces needs beside brep.js —
 * its measures, the (u, v) of its edges on its faces, and the topology of a patch pushed along a vector (the free-form primitive).
 * DOM-free; written from the plain definitions (no kernel's code read).
 *
 * Measures of any solid with topology (brep.js data; faces on analytic records or on { kind: 'nurbs' }, edges exact or fitted).
 *   Divergence theorem, per face in the parameters of the face's own NURBS patch (an analytic face's patch is its exact rational
 *   NURBS): with N = Su × Sv, the outward flux of a field G through the face is out · ∬_R G · N du dv over the face's region R.
 *   Green's theorem turns that into a line integral along the face's loops: with U(u, v) = ∫_{u0}^{u} f(s, v) ds,
 *   ∬_R f du dv = ∮_∂R U dv (∂R counter-clockwise in (u, v)). The loops of the topology run counter-clockwise about the OUTWARD
 *   normal, so ∮ over them is out · ∬_R. U is integrated along the direction the patch is NOT closed in (so it has one value
 *   across a seam); a patch closed in u uses V(u, v) = ∫_{v0}^{v} f dv and −∮ V du. The inner integral is Gauss–Legendre on every
 *   knot span (INNER points: exact for the polynomial integrands of a B-spline patch up to degree 4, to rounding for the rational
 *   patches of the analytic surfaces); the outer one adaptive Gauss–Legendre along each edge's own curve (QUAD_REL; QUAD_REL_FITTED
 *   along a fitted edge), the edge's
 *   point brought to (u, v) by the exact closed-form map of an analytic patch, else by Newton (ssi.nearest) along the edge.
 *   A face that holds a pole or a whole closed patch shows as a NEGATIVE raw area (its loops then bound the complement): the whole
 *   patch's integrals are added (as brep.measure does for a sphere's south pole).
 *   f: volume ⅓ P · N; area |N| (times out); first moments ½ P_k² N_k (∭ x_k dV = ∬ ½ x_k² n_k dA).
 *
 *   measure(brep, items) → { volume, area, centroid, faceArea: [per face], fitted: n, dev: the largest distance of a fitted edge
 *       from its two surfaces, measured here, method: 'exact' (no fitted edge) | 'surface' (dev ≤ SURFACE_TOL = 1e-6 mm) |
 *       'approximate' (a fitted edge further off: one through sewn points) }      throws analytic.Refuse(`measure`)
 *   uvOn(surface, edge record, [t0, t1]) → (t) => { u, v, E, p, d }   the edge's point on the patch (continuous along the edge)
 *   slabBrep(surface, vector) → { brep, surfaces: [6] }   the solid between a patch and its copy moved by the vector: both
 *       patches, four side faces (the patch's boundary curves pushed along the vector), its iso-curves as EXACT B-spline edges
 *       ({ kind: 'bspline', curve, fitted: false, dev: 0 }) and four lines
 *   isoEdge(curve) → the record of an exact B-spline edge
 *   trimFor(surface, loops, sign, tol) → { surface, trim }   a free-form face laid out on its own patch (the surface Boolean's result
 *       faces; a solid handed over from another engine)
 */
import * as S from './surface.js';
import * as C from './curve.js';
import * as K from './construct.js';
import * as V from './vec.js';
import * as A from './analytic.js';
import * as X from './ssi.js';
import * as T from './trim.js';
import * as BR from './brep.js';
import { distinctKnots, findSpan, dersBasisFuns } from './basis.js';

/** A solid with fitted edges is called 'surface' only when every fitted edge is within this of both of its faces' surfaces (mm,
 *  measured); beyond it the solid's numbers are 'approximate' (an edge through sewn points is there). As analytic.FIT_TOL. */
export const SURFACE_TOL = 1e-6;
export const QUAD_REL = 1e-13;
/** Along a FITTED edge (itself within ~1e-8 mm of its surfaces, C1 at its points) a piece is accepted at this share. */
export const QUAD_REL_FITTED = 1e-12;
export const INNER = 8;
const TAU = 2 * Math.PI;

function gauss(n) {
  const x = [], w = [];
  for (let i = 0; i < n; i++) {
    let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 1;
    for (let it = 0; it < 100; it++) { let p1 = 1, p2 = 0; for (let j = 0; j < n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); } pp = n * (z * p1 - p2) / (z * z - 1); const dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-16) break; }
    x.push(z); w.push(2 / ((1 - z * z) * pp * pp));
  }
  return { x, w };
}
const G8 = gauss(8), G16 = gauss(16);
const NF = 5;   // volume, area, three first moments
const fvec = (E) => { const N = V.cross(E.Su, E.Sv), P = E.P; return [V.dot(P, N) / 3, V.len(N), P[0] * P[0] * N[0] / 2, P[1] * P[1] * N[1] / 2, P[2] * P[2] * N[2] / 2]; };

/** A record of an exact B-spline edge (a patch's own iso-curve: in closed form, on its faces to rounding). */
export function isoEdge(curve) {
  const [a, b] = C.domain(curve);
  return { kind: 'bspline', curve, fitted: false, dev: 0, sc: Math.max(1e-12, C.arcLength(curve) / (b - a)) };
}

/** The point of an edge on a face's patch, as a function of the edge's parameter (continuous along the edge). */
export function uvOn(surface, c, [t0, t1]) {
  const W = X.wrap(surface), g = A.recognise(surface);
  if (g.rec && g.map) {
    return (t) => { const p = A.cpoint(c, t), ch = A.chart(g.rec, p), uv = A.chartToUV(g.map, g.rec, ch[0], ch[1]), E = X.evalAt(W, uv[0], uv[1]); return { u: uv[0], v: uv[1], E, p, d: A.cderiv(c, t) }; };
  }
  // a table of feet along the edge, each from the one before; a point asked for starts from the nearest entry
  const n = 32, tab = [];
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = t0 + (t1 - t0) * i / n, p = A.cpoint(c, t);
    if (!prev) { const cp = S.closestPoint(surface, p); prev = X.nearest(W, p, cp.uv || [cp.u, cp.v]); } else prev = X.nearest(W, p, [prev.u, prev.v]);
    tab.push([prev.u, prev.v]);
  }
  return (t) => {
    const i = Math.max(0, Math.min(n, Math.round((t - t0) / (t1 - t0) * n))), p = A.cpoint(c, t), r = X.nearest(W, p, tab[i]);
    return { u: r.u, v: r.v, E: r.E, p, d: A.cderiv(c, t), off: r.d };
  };
}

function patchQuad(surface) {
  const W = X.wrap(surface), s = surface, G = s.w ? G16 : (Math.max(s.degU, s.degV) <= 4 ? G8 : G16);
  // the direction of the inner integral: one the patch is not closed in; of two open ones, the one with fewer knot spans
  const nsp = (kn, p) => kn.length - 2 * p - 1, fewerV = nsp(s.knotsV, s.degV) < nsp(s.knotsU, s.degU);
  const along = W.cu && !W.cv ? 'v' : W.cv && !W.cu ? 'u' : fewerV ? 'v' : 'u';
  const kn = distinctKnots(along === 'u' ? s.knotsU : s.knotsV).map((k) => k.u), dom = along === 'u' ? W.du : W.dv;
  const spans = kn.filter((k) => k >= dom[0] - 1e-14 && k <= dom[1] + 1e-14);
  // The inner integral's Gauss points on a WHOLE knot span are the same for every call: their basis functions (and first
  // derivatives) along the inner direction are kept; a call then needs the basis along the other direction once, and fresh basis
  // functions only for the one span the upper limit falls in.
  const pI = along === 'u' ? s.degU : s.degV, pO = along === 'u' ? s.degV : s.degU, UI = along === 'u' ? s.knotsU : s.knotsV, UO = along === 'u' ? s.knotsV : s.knotsU;
  const nI = (along === 'u' ? s.cvs.length : s.cvs[0].length) - 1, nO = (along === 'u' ? s.cvs[0].length : s.cvs.length) - 1;
  const bas = (n, p, U, x) => { const k = findSpan(n, p, x, U); return { k, N: dersBasisFuns(k, x, p, Math.min(1, p), U) }; };
  /** f = (⅓ P·N, |N|, ½ P_k² N_k) at the point with these bases (bi along the inner direction, bo along the other). */
  const fAt = (bi, bo) => {
    let x = 0, y = 0, z = 0, w = 0, xi = 0, yi = 0, zi = 0, wi = 0, xo = 0, yo = 0, zo = 0, wo = 0;
    for (let a = 0; a <= pI; a++) {
      const A0 = bi.N[0][a], A1 = pI ? bi.N[1][a] : 0, ia = bi.k - pI + a;
      for (let b = 0; b <= pO; b++) {
        const B0 = bo.N[0][b], B1 = pO ? bo.N[1][b] : 0, ob = bo.k - pO + b, q = along === 'u' ? s.cvs[ia][ob] : s.cvs[ob][ia], wt = s.w ? (along === 'u' ? s.w[ia][ob] : s.w[ob][ia]) : 1;
        const f = A0 * B0 * wt, fi = A1 * B0 * wt, fo = A0 * B1 * wt;
        x += f * q[0]; y += f * q[1]; z += f * q[2]; w += f; xi += fi * q[0]; yi += fi * q[1]; zi += fi * q[2]; wi += fi; xo += fo * q[0]; yo += fo * q[1]; zo += fo * q[2]; wo += fo;
      }
    }
    const P = [x / w, y / w, z / w], Di = [(xi - wi * P[0]) / w, (yi - wi * P[1]) / w, (zi - wi * P[2]) / w], Do = [(xo - wo * P[0]) / w, (yo - wo * P[1]) / w, (zo - wo * P[2]) / w];
    const N = along === 'u' ? V.cross(Di, Do) : V.cross(Do, Di);   // Su × Sv
    return [V.dot(P, N) / 3, V.len(N), P[0] * P[0] * N[0] / 2, P[1] * P[1] * N[1] / 2, P[2] * P[2] * N[2] / 2];
  };
  const full = [];   // per span: the bases at its Gauss points
  for (let i = 0; i + 1 < spans.length; i++) { const h = (spans[i + 1] - spans[i]) / 2, m = (spans[i] + spans[i + 1]) / 2; full.push(G.x.map((gx) => bas(nI, pI, UI, m + h * gx))); }
  const piece = (a, b, bo, acc, i) => {
    const h = (b - a) / 2, m = (a + b) / 2, whole = a === spans[i] && b === spans[i + 1];
    for (let g = 0; g < G.x.length; g++) { const f = fAt(whole ? full[i][g] : bas(nI, pI, UI, m + h * G.x[g]), bo); for (let k = 0; k < NF; k++) acc[k] += G.w[g] * h * f[k]; }
  };
  /** ∫ from ref (a knot; default: the start of the domain) to x of f along the inner direction, at `other`. */
  const inner = (x, other, ref = dom[0]) => {
    const acc = new Array(NF).fill(0), xi = along === 'u' ? X.inDomain(W, x, W.dv[0])[0] : X.inDomain(W, W.du[0], x)[1];
    const oc = along === 'u' ? X.inDomain(W, W.du[0], other)[1] : X.inDomain(W, other, W.dv[0])[0], bo = bas(nO, pO, UO, oc);
    if (xi >= ref) { for (let i = 0; i + 1 < spans.length && spans[i] < xi; i++) if (spans[i + 1] > ref) piece(Math.max(spans[i], ref), Math.min(spans[i + 1], xi), bo, acc, i); }
    else { const neg = new Array(NF).fill(0); for (let i = 0; i + 1 < spans.length && spans[i] < ref; i++) if (spans[i + 1] > xi) piece(Math.max(spans[i], xi), Math.min(spans[i + 1], ref), bo, neg, i); for (let k = 0; k < NF; k++) acc[k] = -neg[k]; }
    return acc;
  };
  /** The knot nearest x: where a loop's inner integrals may start from instead of the domain's start (an open patch only: there
   *  ∮ g(v) dv = 0 round any loop for any g, so each loop may measure its U from its own constant). */
  const refNear = (x) => (W.cu || W.cv ? dom[0] : spans.reduce((b, k) => (Math.abs(k - x) < Math.abs(b - x) ? k : b), spans[0]));
  const whole = () => {
    const od = along === 'u' ? W.dv : W.du, okn = distinctKnots(along === 'u' ? s.knotsV : s.knotsU).map((k) => k.u).filter((k) => k >= od[0] - 1e-14 && k <= od[1] + 1e-14), acc = new Array(NF).fill(0);
    for (let j = 0; j + 1 < okn.length; j++) {
      const h = (okn[j + 1] - okn[j]) / 2, m = (okn[j] + okn[j + 1]) / 2;
      for (let i = 0; i < G.x.length; i++) { const row = inner(dom[1], m + h * G.x[i]); for (let k = 0; k < NF; k++) acc[k] += G.w[i] * h * row[k]; }
    }
    return acc;
  };
  return { W, along, inner, whole, refNear };
}

/** Adaptive Gauss–Legendre (8 points) of a vector function on a … b: a piece is accepted when its two halves agree with it. */
function adapt(f, a, b, whole, scale, depth, rel = QUAD_REL) {
  const m = (a + b) / 2, l = gl(f, a, m), r = gl(f, m, b);
  let ok = true;
  for (let k = 0; k < NF; k++) if (Math.abs(l[k] + r[k] - whole[k]) > rel * scale[k]) ok = false;
  if (ok || depth >= 14) return l.map((x, k) => x + r[k]);
  const L = adapt(f, a, m, l, scale, depth + 1, rel), R = adapt(f, m, b, r, scale, depth + 1, rel);
  return L.map((x, k) => x + R[k]);
}
function gl(f, a, b) {
  const h = (b - a) / 2, m = (a + b) / 2, acc = new Array(NF).fill(0);
  for (let i = 0; i < 8; i++) { const y = f(m + h * G8.x[i]); for (let k = 0; k < NF; k++) acc[k] += G8.w[i] * h * y[k]; }
  return acc;
}
/** Where an edge's curve is not smooth in its parameter, and pieces short enough for the quadrature to start from. */
function breaks(e) {
  const [t0, t1] = e.t, out = [t0];
  if (e.c.kind === 'bspline') {
    // an exact B-spline edge: every knot (the curve is a polynomial between them). A fitted one (a C1 cubic with a knot at every
    // marched point, a thousand of them): about 64 pieces that start at knots; the adaptive rule does the rest
    const ks = distinctKnots(e.c.curve.knots).map((k) => k.u).filter((k) => k > t0 + 1e-12 && k < t1 - 1e-12), step = e.c.fitted === false ? 1 : Math.max(1, Math.ceil(ks.length / 64));
    for (let i = step - 1; i < ks.length; i += step) out.push(ks[i]);
  }
  else if (e.c.kind !== 'line') { const n = Math.max(1, Math.ceil((t1 - t0) / (TAU / 16))); for (let i = 1; i < n; i++) out.push(t0 + (t1 - t0) * i / n); }
  out.push(t1);
  return out;
}

export function measure(brep, items) {
  const tot = new Array(NF).fill(0), faceArea = [];
  // the fitted edges' distance from their two surfaces is MEASURED here (33 places an edge, between its knots), not read from the
  // record: an edge fitted through sewn points (phase 2: within the sewing's tolerance) and a marched one (ssi.js: ~1e-8 mm) are told
  // apart by the number, and a file cannot claim what its curves do not hold
  let fitted = 0, dev = 0;
  const users = brep.edges.map(() => []);
  brep.faces.forEach((f, k) => f.loops.forEach((L) => L.forEach((ce) => users[Math.abs(ce) - 1].push(k))));
  brep.edges.forEach((e, i) => {
    if (e.c.kind !== 'bspline' || e.c.fitted === false) return;
    fitted++;
    for (const k of new Set(users[i])) {
      const rec = brep.surfaces[brep.faces[k].s], at = rec.kind === 'nurbs' ? uvOn(items[k].surface, e.c, e.t) : null;
      for (let j = 0; j < 33; j++) { const t = e.t[0] + (e.t[1] - e.t[0]) * (j + 0.37) / 33, d = at ? at(t).off : A.sdist(rec, A.cpoint(e.c, t)); if (d > dev) dev = d; }
    }
  });
  // the sizes the quadrature's acceptance is relative to
  const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const it of items) { const b = S.bbox(it.surface); for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], b.min[k]); bb[k + 3] = Math.max(bb[k + 3], b.max[k]); } }
  const L = Math.max(1e-9, Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2])), R = Math.max(...bb.map(Math.abs), L);
  const scale = [R * L * L, L * L, R * R * L * L, R * R * L * L, R * R * L * L];
  brep.faces.forEach((f, k) => {
    const Q = patchQuad(items[k].surface), raw = new Array(NF).fill(0), rec = brep.surfaces[f.s];
    // the topology's `out` is against the record's natural normal; the integrals here run in the patch's own (u, v): its normal Su × Sv
    let po = f.out;
    if (rec.kind !== 'nurbs') { const W = Q.W, E = X.evalAt(W, (W.du[0] + W.du[1]) / 2, (W.dv[0] + W.dv[1]) / 2); if (V.dot(V.cross(E.Su, E.Sv), A.normalAt(rec, E.P)) < 0) po = -po; }
    for (const loop of f.loops) { let ref = null; for (const ce of loop) {
      const e = brep.edges[Math.abs(ce) - 1], sg = ce > 0 ? 1 : -1, at = uvOn(items[k].surface, e.c, e.t);
      if (ref === null) { const q0 = at((e.t[0] + e.t[1]) / 2); ref = Q.refNear(Q.along === 'u' ? q0.u : q0.v); }
      const fn = (t) => {
        const q = at(t), E = q.E, a = V.dot(E.Su, E.Su), b = V.dot(E.Su, E.Sv), c = V.dot(E.Sv, E.Sv), g1 = V.dot(q.d, E.Su), g2 = V.dot(q.d, E.Sv), det = a * c - b * b;
        if (!(Math.abs(det) > 1e-300)) return new Array(NF).fill(0);   // a pole: the edge passes a point where the patch has no (u, v) speed
        const du = (g1 * c - g2 * b) / det, dv = (a * g2 - b * g1) / det;
        if (Q.along === 'u') { if (Math.abs(dv) < 1e-300) return new Array(NF).fill(0); const U = Q.inner(q.u, q.v, ref); return U.map((x) => x * dv); }
        if (Math.abs(du) < 1e-300) return new Array(NF).fill(0);
        const Vv = Q.inner(q.v, q.u, ref);
        return Vv.map((x) => -x * du);
      };
      const br = breaks(e), rel = e.c.kind === 'bspline' && e.c.fitted !== false ? QUAD_REL_FITTED : QUAD_REL;
      for (let i = 0; i + 1 < br.length; i++) { const part = adapt(fn, br[i], br[i + 1], gl(fn, br[i], br[i + 1]), scale, 0, rel); for (let j = 0; j < NF; j++) raw[j] += sg * part[j]; }
    } }
    // ∬_R f = out · (∮ over the loops as the topology runs them); a negative area: the loops bound the complement on this patch
    const reg = raw.map((x) => x * po);
    if (!f.loops.length || reg[1] < -1e-9 * L * L) {
      const w = Q.whole();
      for (let j = 0; j < NF; j++) reg[j] += w[j];
      if (reg[1] < -1e-9 * L * L) A.refuse('measure', { face: k });
    }
    faceArea.push(reg[1]);
    tot[0] += po * reg[0]; tot[1] += reg[1];
    for (let j = 2; j < NF; j++) tot[j] += po * reg[j];
  });
  if (!(tot[0] > 0) || !tot.every(Number.isFinite)) A.refuse('measure', { volume: tot[0] });
  return { volume: tot[0], area: tot[1], centroid: [tot[2] / tot[0], tot[3] / tot[0], tot[4] / tot[0]], faceArea, fitted, dev, method: !fitted ? 'exact' : dev <= SURFACE_TOL ? 'surface' : 'approximate' };
}

const nearT = (x, ref, T) => (T ? x + T * Math.round((ref - x) / T) : x);
/**
 * A free-form face laid out on its own patch: { surface, trim } — the face's loops as polygons in the patch's (u, v), sampled from
 * the edges (brep.sampleParams at tol, more where a step that is straight in (u, v) leaves the edge by more than tol / 8).
 * loops: [[{ c, t: [t0, t1], fwd }]] (each loop's directed edges, in order); sign: 1 when the face's region is on the LEFT of its
 * loops in (u, v) (out against the patch's own normal Su × Sv). On a patch closed in one direction a face between two loops that
 * each go once round it is laid out as the band between them (each must start on the patch's seam: a loop's first vertex there);
 * any other loop round a closed patch is refused (`seam`). Throws analytic.Refuse(`seam` | `face_shape`).
 */
export function trimFor(surface, loops, sign, tol) {
  const W = X.wrap(surface), Tu = W.cu ? W.du[1] - W.du[0] : 0, Tv = W.cv ? W.dv[1] - W.dv[0] : 0, eu = 1e-6 * (W.du[1] - W.du[0]), ev = 1e-6 * (W.dv[1] - W.dv[0]);
  const rings = loops.map((L) => {
    const ring = [];
    let ref = null;
    for (const s of L) {
      let ts = BR.sampleParams({ c: s.c, t: s.t }, tol);
      const at = uvOn(surface, s.c, s.t);
      for (let round = 0; round < 10; round++) {
        const more = [];
        for (let i = 0; i + 1 < ts.length; i++) {
          const a = at(ts[i]), b = at(ts[i + 1]), tm = (ts[i] + ts[i + 1]) / 2, um = [(a.u + nearT(b.u, a.u, Tu)) / 2, (a.v + nearT(b.v, a.v, Tv)) / 2];
          if (V.dist(X.evalAt(W, um[0], um[1]).P, A.cpoint(s.c, tm)) > tol / 8) more.push(tm);
        }
        if (!more.length || ts.length + more.length > T.MAX_LOOP_POINTS / 2) break;
        ts = [...ts, ...more].sort((x, y) => x - y);
      }
      if (!s.fwd) ts = ts.slice().reverse();
      for (let i = 0; i < ts.length; i++) {
        const q = at(ts[i]), uv = ref ? [nearT(q.u, ref[0], Tu), nearT(q.v, ref[1], Tv)] : [q.u, q.v];
        if (i < ts.length - 1) ring.push(uv);
        ref = uv;
      }
    }
    return { pts: ring, end: ref, wind: [Tu ? Math.round((ref[0] - ring[0][0]) / Tu) : 0, Tv ? Math.round((ref[1] - ring[0][1]) / Tv) : 0] };
  });
  const area = (R) => { let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const closedOnes = rings.filter((r) => !r.wind[0] && !r.wind[1]), round = rings.filter((r) => r.wind[0] || r.wind[1]);
  let outer = null;
  const holes = closedOnes.filter((r) => area(r.pts) * sign <= 0).map((r) => r.pts), outers = closedOnes.filter((r) => area(r.pts) * sign > 0);
  if (round.length) {
    // the band between two loops that each go once round the closed direction, opposite ways, both starting on the patch's seam
    const k = round[0].wind[0] ? 0 : 1, dom = k ? W.dv : W.du, e = k ? ev : eu;
    if (round.length !== 2 || outers.length || round.some((r) => Math.abs(r.wind[k]) !== 1 || r.wind[1 - k] !== 0) || round[0].wind[k] === round[1].wind[k]) A.refuse('seam', { loops: round.length });
    const chain = (r) => { const pts = [...r.pts, r.end], base = Math.min(pts[0][k], pts[pts.length - 1][k]), sh = dom[0] - base; if (Math.abs(sh - (k ? Tv : Tu) * Math.round(sh / (k ? Tv : Tu))) > 1e3 * e) A.refuse('seam', { at: 'start' }); return pts.map((q) => { const o = q.slice(); o[k] = Math.min(dom[1], Math.max(dom[0], q[k] + (k ? Tv : Tu) * Math.round(sh / (k ? Tv : Tu)))); return o; }); };
    outer = [...chain(round[0]), ...chain(round[1])];
  } else {
    if (outers.length !== 1) A.refuse('face_shape', { outer: outers.length });
    outer = outers[0].pts;
  }
  const clampUV = (R) => R.map(([u, v]) => X.inDomain(W, u, v));
  let trim;
  try { trim = T.cleanTrim({ outer: round.length ? outer : clampUV(outer), holes: holes.map(clampUV) }, surface); } catch { A.refuse('face_shape'); }
  if (trim && trim.outer && !trim.holes.length && T.wholePatch(surface, trim.outer)) trim = null;
  return { surface, trim };
}

/** The record of a face's surface as the topology keeps it: its analytic record when it is recognised with its map, else free-form. */
export const recOf = (surface) => { const g = A.recognise(surface); return g.rec && g.map ? g.rec : { kind: 'nurbs' }; };

export function slabBrep(surface, vector) {
  const s = surface, d = vector.slice(), h = V.len(d), [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  const move = (p) => V.add(p, d), top = { ...s, cvs: s.cvs.map((r) => r.map(move)) };
  const mid = S.derivs(s, (ua + ub) / 2, (va + vb) / 2, 1), sgn = V.dot(V.cross(mid[1][0], mid[0][1]), d) > 0 ? 1 : -1;
  const names = ['v0', 'u1', 'v1', 'u0'], cur = names.map((n) => S.edgeCurve(s, n)), curT = cur.map((c) => ({ ...c, cvs: c.cvs.map(move) }));
  const corner = [[ua, va], [ub, va], [ub, vb], [ua, vb]].map(([u, v]) => S.point(s, u, v));   // c00, c10, c11, c01
  const vertices = [...corner, ...corner.map(move)];
  // the edges' ends: v0: c00 → c10, u1: c10 → c11, v1: c01 → c11, u0: c00 → c01
  const ends = [[0, 1], [1, 2], [3, 2], [0, 3]];
  const edges = [
    ...cur.map((c, i) => ({ c: isoEdge(c), t: C.domain(c), v: ends[i] })),
    ...curT.map((c, i) => ({ c: isoEdge(c), t: C.domain(c), v: ends[i].map((x) => x + 4) })),
    ...corner.map((p, i) => ({ c: A.line(p, d), t: [0, h], v: [i, i + 4] })),
  ];
  const E = (i) => i + 1, ET = (i) => i + 5, VL = (i) => i + 9;   // co-edges (1-based) of the bottom curves, the top curves, the lines
  const nat = (f) => [f(0), f(1), -f(2), -f(3)], rev = (L) => L.slice().reverse().map((x) => -x);
  const sides = cur.map((c) => K.extrude(c, d).surface), surfaces = [s, top, ...sides];
  // a side over the edge a → b: bottom curve, the line at b, the top curve back, the line at a back (counter-clockwise about C' × d)
  const sideLoop = (i) => [E(i), VL(ends[i][1]), -ET(i), -VL(ends[i][0])];
  // the bottom patch looks away from the vector when its natural normal is on the vector's side
  const bottom = sgn > 0 ? rev(nat(E)) : nat(E), topLoop = sgn > 0 ? nat(ET) : rev(nat(ET));
  const faces = [{ s: 0, out: -sgn, loops: [bottom] }, { s: 1, out: sgn, loops: [topLoop] }];
  for (let i = 0; i < 4; i++) {
    // each bottom curve is used once each way: the side takes the way the bottom patch does not
    const usedFwd = bottom.includes(E(i)), natural = !usedFwd;
    faces.push({ s: 2 + i, out: natural ? 1 : -1, loops: [natural ? sideLoop(i) : rev(sideLoop(i))] });
  }
  return { brep: { v: 1, surfaces: surfaces.map(recOf), vertices, edges, faces }, surfaces };
}
