/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * unroll.js — cc-nurbs (0.14 MW.285): a developable surface (cylinder, cone, ruled strip) laid flat at true size. Our own method: the
 * surface is sampled as a grid of narrow quads along the ruling direction, every quad is two triangles, and the triangles are laid
 * flat one after another keeping every edge length (a triangle-strip development). The result is measured against the surface: the
 * largest relative change of any grid edge or diagonal is the stretch, and a surface that stretches more than `maxStretch` is refused.
 *
 *   developability(s, { samples }) → { kMax (largest |Gaussian curvature| × size²), dir ('u' | 'v': the parameter that runs ALONG a
 *     ruling, i.e. the iso-curves of the other one are straight), straightness (largest sag of a ruling ÷ its length) }
 *   unroll(s, { tol, maxStretch, trim, curves, points, spacing, approx }) → {
 *       outline (flat polyline, closed, mm), rulings (flat segments, one every `spacing` along the first edge), holes (flat loops),
 *       curves / points (carried by their surface parameters), areaSurface, areaFlat, stretch, dir, seam (closed across: cut there),
 *       approx, width, height, map }      the flat piece sits with the lower left of its box at (0, 0)
 *   toFlat(layout, u, v) → [x, y] · fromFlat(layout, [x, y]) → { u, v, d } | null   the map both ways (triangle by triangle)
 *   wrapBack(s, flatCurves, opts) → { curves, points, deviation }  curves drawn on the flat piece carried back onto the surface
 *   unrollJoined([{ surface, trim }…], opts) → { pieces, joins, apart }  each unrolled, then attached along a shared edge by a rigid move
 *   flattenApprox: unroll(s, { approx: true }): the same strip, then relaxation passes on the edge lengths; refused if it does not settle
 */
import * as C from './curve.js';
import * as V from './vec.js';
import * as F from './fit.js';
import * as S from './surface.js';
import { distinctKnots } from './basis.js';

const { fail } = C;
const RELAX = 1;   // the relaxation step (1 = each node moves by the mean correction of its edges)
const EDGE_DIRS = { u0: ['u', 0], u1: ['u', 1], v0: ['v', 0], v1: ['v', 1] };

const uniq = (s, dir) => distinctKnots(dir === 'u' ? s.knotsU : s.knotsV).map((k) => k.u);

/** Largest |K|·size² on a grid, and which parameter carries the rulings. */
export function developability(s, { samples = 9 } = {}) {
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), size = S.size(s);
  let kMax = 0;
  for (let i = 0; i <= samples; i++) for (let j = 0; j <= samples; j++) {
    const k = S.curvature(s, ua + (ub - ua) * i / samples, va + (vb - va) * j / samples).K;
    if (Number.isFinite(k) && Math.abs(k) > kMax) kMax = Math.abs(k);
  }
  // how far an iso-curve is from straight: the largest turn (radians) between neighbouring chords of 17 samples (0 for a line, even a closed one)
  const sag = (dir) => {
    let worst = 0;
    const [a, b] = dir === 'u' ? [ua, ub] : [va, vb], [c, d] = dir === 'u' ? [va, vb] : [ua, ub];
    for (let i = 0; i <= samples; i++) {
      const t = c + (d - c) * i / samples;
      const P = (x) => (dir === 'u' ? S.point(s, x, t) : S.point(s, t, x));
      let prev = null, last = P(a);
      for (let k = 1; k <= 16; k++) {
        const q = P(a + (b - a) * k / 16), e = V.sub(q, last), l = V.len(e);
        if (l < 1e-12) continue;
        const n = V.mul(e, 1 / l);
        if (prev) worst = Math.max(worst, Math.acos(Math.min(1, Math.max(-1, V.dot(prev, n)))));
        prev = n; last = q;
      }
    }
    return worst;
  };
  const su = sag('u'), sv = sag('v');
  return { kMax: kMax * size * size, dir: su <= sv ? 'u' : 'v', straightness: Math.min(su, sv), // radians of turn per sample step
     straightU: su, straightV: sv };
}

/** Where C goes in the plane, given A → B placed and the lengths to each. side +1 = left of A → B, −1 = right. */
function third(A, B, dAC, dBC, side) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-12;
  const ex = dx / L, ey = dy / L, x = (dAC * dAC - dBC * dBC + L * L) / (2 * L), y = Math.sqrt(Math.max(0, dAC * dAC - x * x));
  return [A[0] + x * ex - side * y * ey, A[1] + x * ey + side * y * ex];
}

function grid(s, dir, { tol, across = null, along = null }) {
  // dir: the parameter ALONG a ruling. B = that parameter, A = the other (across the rulings)
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
  const aDir = dir === 'u' ? 'v' : 'u';
  const split = (a, b, knots, per, cap) => {
    const out = [];
    for (let i = 0; i + 1 < knots.length; i++) for (let k = 0; k < per; k++) out.push(knots[i] + (knots[i + 1] - knots[i]) * k / per);
    out.push(knots[knots.length - 1]);
    void a; void b; void cap;
    return out;
  };
  const kA = uniq(s, aDir), kB = uniq(s, dir);
  const A = across || split(0, 0, kA, Math.max(8, Math.min(120, Math.ceil(240 / Math.max(1, kA.length - 1)))), 600);
  const B = along || split(0, 0, kB, 6, 64);
  void tol; void ua; void ub; void va; void vb;
  return { dir, aDir, A, B };
}

const uvOf = (g, a, b) => (g.dir === 'v' ? [g.A[a], g.B[b]] : [g.B[b], g.A[a]]);

function lay(s, g, { relax = 0 }) {
  const na = g.A.length, nb = g.B.length;
  const P3 = Array.from({ length: na }, (_, a) => Array.from({ length: nb }, (_, b) => { const [u, v] = uvOf(g, a, b); return S.point(s, u, v); }));
  const d = (p, q) => V.dist(P3[p[0]][p[1]], P3[q[0]][q[1]]);
  // rulings run along B: (u, v) with dir 'v' (B = v): x = u (across), y = v (along) is a right-handed pair; dir 'u' is mirrored
  const side = g.dir === 'v' ? -1 : 1;
  const Fl = Array.from({ length: na }, () => new Array(nb));
  Fl[0][0] = [0, 0];
  for (let b = 1; b < nb; b++) Fl[0][b] = [0, Fl[0][b - 1][1] + d([0, b - 1], [0, b])];
  for (let a = 0; a + 1 < na; a++) {
    Fl[a + 1][0] = third(Fl[a][0], Fl[a][1], d([a, 0], [a + 1, 0]), d([a, 1], [a + 1, 0]), side);
    for (let b = 0; b + 1 < nb; b++) Fl[a + 1][b + 1] = third(Fl[a + 1][b], Fl[a][b + 1], d([a + 1, b], [a + 1, b + 1]), d([a, b + 1], [a + 1, b + 1]), side);
  }
  if (relax > 0) {   // the doubly curved case starts from the flat shadow of the patch (best-fit plane): its distortion is small and spread
    const n = na * nb, cen = [0, 0, 0];
    for (const r of P3) for (const p of r) for (let i = 0; i < 3; i++) cen[i] += p[i] / n;
    const Cm = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const r of P3) for (const p of r) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Cm[i][j] += (p[i] - cen[i]) * (p[j] - cen[j]);
    const power = (M, skip) => {
      let x = [0.577, 0.5, 0.3];
      if (skip) x = V.sub(x, V.mul(skip, V.dot(x, skip)));
      for (let k = 0; k < 60; k++) {
        let y = [0, 1, 2].map((i) => M[i][0] * x[0] + M[i][1] * x[1] + M[i][2] * x[2]);
        if (skip) y = V.sub(y, V.mul(skip, V.dot(y, skip)));
        const l = V.len(y) || 1; x = V.mul(y, 1 / l);
      }
      return x;
    };
    const e1 = power(Cm, null), e2 = V.norm(V.sub(power(Cm, e1), V.mul(e1, 0)));
    for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) { const q = V.sub(P3[a][b], cen); Fl[a][b] = [V.dot(q, e1), side * V.dot(q, e2)]; }
  }
  // edges to measure: the four sides of every cell and one diagonal; the other diagonal measures how doubly curved the cell is
  const edges = [];
  for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) {
    if (a + 1 < na) edges.push([a, b, a + 1, b]);
    if (b + 1 < nb) edges.push([a, b, a, b + 1]);
    if (a + 1 < na && b + 1 < nb) { edges.push([a, b, a + 1, b + 1]); edges.push([a + 1, b, a, b + 1]); }
  }
  const len = edges.map((e) => d([e[0], e[1]], [e[2], e[3]]));
  const stretchOf = () => {
    let m = 0;
    edges.forEach((e, i) => { if (len[i] < 1e-12) return; const f = Math.hypot(Fl[e[2]][e[3]][0] - Fl[e[0]][e[1]][0], Fl[e[2]][e[3]][1] - Fl[e[0]][e[1]][1]); m = Math.max(m, Math.abs(f / len[i] - 1)); });
    return m;
  };
  const first = stretchOf();
  let history = [first], best = { st: relax > 0 ? stretchOf() : Infinity, Fl: null };
  if (relax > 0) best.Fl = Fl.map((r) => r.map((p) => [p[0], p[1]]));
  for (let it = 0; it < relax; it++) {
    const dx = Fl.map((r) => r.map(() => [0, 0])), cnt = Fl.map((r) => r.map(() => 0));
    edges.forEach((e, i) => {
      const p = Fl[e[0]][e[1]], q = Fl[e[2]][e[3]], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-12, k = 0.5 * RELAX * (L - len[i]) / L;
      dx[e[0]][e[1]][0] += k * (q[0] - p[0]); dx[e[0]][e[1]][1] += k * (q[1] - p[1]); cnt[e[0]][e[1]]++;
      dx[e[2]][e[3]][0] -= k * (q[0] - p[0]); dx[e[2]][e[3]][1] -= k * (q[1] - p[1]); cnt[e[2]][e[3]]++;
    });
    for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) if (cnt[a][b]) { Fl[a][b][0] += dx[a][b][0] / cnt[a][b]; Fl[a][b][1] += dx[a][b][1] / cnt[a][b]; }
    if (it % 10 === 9) {   // the passes settle the average, not the worst edge: keep the best state seen
      const st = stretchOf(); history.push(st);
      if (st < best.st) best = { st, Fl: Fl.map((r) => r.map((p) => [p[0], p[1]])) };
    }
  }
  if (relax > 0 && best.Fl && best.st < stretchOf()) for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) Fl[a][b] = best.Fl[a][b];
  return { P3, Fl, stretch: stretchOf(), first, history };
}

function shoelace(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }

/** The grid's border as one closed flat loop (a = 0 side along B, last B along A, back, and the first B row back). */
function border(g, Fl) {
  const na = g.A.length, nb = g.B.length, out = [];
  for (let b = 0; b < nb; b++) out.push(Fl[0][b]);
  for (let a = 1; a < na; a++) out.push(Fl[a][nb - 1]);
  for (let b = nb - 2; b >= 0; b--) out.push(Fl[na - 1][b]);
  for (let a = na - 2; a > 0; a--) out.push(Fl[a][0]);
  return out;
}

function locate(arr, t) { // the cell of sorted array arr holding t, and the share in it
  let lo = 0, hi = arr.length - 1;
  if (t <= arr[0]) return [0, 0];
  if (t >= arr[hi]) return [hi - 1, 1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= t) lo = m; else hi = m; }
  return [lo, (t - arr[lo]) / (arr[hi] - arr[lo])];
}

/** (u, v) → flat, by the triangle of the grid that holds it (the cell is split from (a, b) to (a + 1, b + 1)). */
export function toFlat(L, u, v) {
  const g = L.grid, pa = g.dir === 'v' ? u : v, pb = g.dir === 'v' ? v : u;
  const [a, fa] = locate(g.A, pa), [b, fb] = locate(g.B, pb), F = L.flat;
  const p00 = F[a][b], p11 = F[a + 1][b + 1];
  // lower triangle (a, b), (a + 1, b), (a + 1, b + 1) when fa ≥ fb, else (a, b), (a + 1, b + 1), (a, b + 1)
  const pa1 = F[a + 1][b], pb1 = F[a][b + 1];
  return fa >= fb
    ? [p00[0] + (pa1[0] - p00[0]) * (fa - fb) + (p11[0] - p00[0]) * fb, p00[1] + (pa1[1] - p00[1]) * (fa - fb) + (p11[1] - p00[1]) * fb]
    : [p00[0] + (p11[0] - p00[0]) * fa + (pb1[0] - p00[0]) * (fb - fa), p00[1] + (p11[1] - p00[1]) * fa + (pb1[1] - p00[1]) * (fb - fa)];
}

/** flat → (u, v) by the triangle that holds the point; null outside the piece. d = 0 here (the point is on the grid's own triangle). */
export function fromFlat(L, [x, y], { slack = 1e-9 } = {}) {
  const g = L.grid, F = L.flat, na = g.A.length, nb = g.B.length;
  // a coarse reject: the box of the piece
  if (x < L.box[0] - slack || x > L.box[2] + slack || y < L.box[1] - slack || y > L.box[3] + slack) return null;
  const tri = (p, q, r) => {
    const d = (q[1] - r[1]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[1] - r[1]);
    if (Math.abs(d) < 1e-18) return null;
    const l1 = ((q[1] - r[1]) * (x - r[0]) + (r[0] - q[0]) * (y - r[1])) / d, l2 = ((r[1] - p[1]) * (x - r[0]) + (p[0] - r[0]) * (y - r[1])) / d, l3 = 1 - l1 - l2;
    return l1 >= -slack && l2 >= -slack && l3 >= -slack ? [l1, l2, l3] : null;
  };
  for (let a = 0; a + 1 < na; a++) for (let b = 0; b + 1 < nb; b++) {
    const c = [F[a][b], F[a + 1][b], F[a + 1][b + 1], F[a][b + 1]];
    const xs = c.map((q) => q[0]), ys = c.map((q) => q[1]);
    if (x < Math.min(...xs) - slack || x > Math.max(...xs) + slack || y < Math.min(...ys) - slack || y > Math.max(...ys) + slack) continue;
    let w = tri(c[0], c[1], c[2]), ids = [[a, b], [a + 1, b], [a + 1, b + 1]];
    if (!w) { w = tri(c[0], c[2], c[3]); ids = [[a, b], [a + 1, b + 1], [a, b + 1]]; }
    if (!w) continue;
    const pa = ids.reduce((s, id, k) => s + g.A[id[0]] * w[k], 0), pb = ids.reduce((s, id, k) => s + g.B[id[1]] * w[k], 0);
    const [u, v] = g.dir === 'v' ? [pa, pb] : [pb, pa];
    return { u, v, d: 0 };
  }
  return null;
}

const toCurve = (pts, tol, closed = false) => {
  const P = pts.map((p) => [p[0], p[1], 0]);
  if (closed && V.dist(P[0], P[P.length - 1]) > 1e-9) P.push([...P[0]]);
  return F.curveFromPolyline(P, tol).curve;
};

export function unroll(s, { tol = 0.01, maxStretch = 0.01, trim = null, curves = [], points = [], spacing = 0, approx = false, dir = null, samples = 9, relaxPasses = 300 } = {}) {
  const dv = developability(s, { samples });
  const d = dir === 'u' || dir === 'v' ? dir : dv.dir;
  let g = grid(s, d, { tol });
  const first = lay(s, g, { relax: 0 });
  let L = first;
  if (first.stretch > maxStretch) {
    if (!approx) fail('nurbs.err.unroll_not_developable', { stretch: first.stretch, pct: (first.stretch * 100).toFixed(1), k: dv.kMax });
    // a coarse grid settles much faster than the fine one: 32 across × 12 along, then relaxed
    const dA = d === 'u' ? S.domainV(s) : S.domainU(s), dB = d === 'u' ? S.domainU(s) : S.domainV(s);
    const lin = (x, n) => Array.from({ length: n + 1 }, (_, i) => x[0] + (x[1] - x[0]) * i / n);
    g = grid(s, d, { tol, across: lin(dA, 32), along: lin(dB, 12) });
    L = lay(s, g, { relax: relaxPasses });
    const h = L.history;
    if (!Number.isFinite(L.stretch) || L.stretch > 0.5 || false) fail('nurbs.err.unroll_no_converge', { stretch: L.stretch, pct: (L.stretch * 100).toFixed(1) });
  }
  const { Fl } = L;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of Fl) for (const p of r) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const flat = Fl.map((r) => r.map((p) => [p[0] - x0, p[1] - y0]));
  const lay2 = { grid: g, flat, box: [0, 0, x1 - x0, y1 - y0] };
  const outline = border(g, flat);
  const closedAcross = V.dist(L.P3[0][0], L.P3[g.A.length - 1][0]) < 1e-6 * Math.max(1, S.size(s)) && V.dist(L.P3[0][g.B.length - 1], L.P3[g.A.length - 1][g.B.length - 1]) < 1e-6 * Math.max(1, S.size(s));
  // flat area: the cells' own triangles (so a surface whose outline folds back does not cancel itself)
  let areaFlat = 0;
  for (let a = 0; a + 1 < g.A.length; a++) for (let b = 0; b + 1 < g.B.length; b++) {
    areaFlat += Math.abs(shoelace([flat[a][b], flat[a + 1][b], flat[a + 1][b + 1]])) + Math.abs(shoelace([flat[a][b], flat[a + 1][b + 1], flat[a][b + 1]]));
  }
  const areaSurface = S.area(s);
  // fold lines: one every `spacing` along the first row, as straight segments to the same place on the last row
  const rulings = [];
  if (spacing > 0) {
    const cum = [0];
    for (let a = 1; a < g.A.length; a++) cum.push(cum[a - 1] + Math.hypot(flat[a][0][0] - flat[a - 1][0][0], flat[a][0][1] - flat[a - 1][0][1]));
    const last = g.B.length - 1, mix = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    let a = 0;
    for (let at = spacing; at < cum[cum.length - 1] - 1e-6 && rulings.length < 2000; at += spacing) {
      while (a + 2 < cum.length && cum[a + 1] < at) a++;
      const f = (at - cum[a]) / ((cum[a + 1] - cum[a]) || 1);
      rulings.push([mix(flat[a][0], flat[a + 1][0], f), mix(flat[a][last], flat[a + 1][last], f)]);
    }
  }
  const mapUV = (u, v) => toFlat(lay2, u, v);
  const mapLoop = (loop) => loop.map(([u, v]) => mapUV(u, v));
  const holes = trim && trim.holes ? trim.holes.map(mapLoop) : [];
  const outer = trim && trim.outer ? mapLoop(trim.outer) : null;
  const out = { outline: outer || outline, edge: outline, holes, rulings, areaSurface, areaFlat, stretch: L.stretch, stretchStrip: first.stretch, dir: d, seam: closedAcross, approx: first.stretch > maxStretch,
    kMax: dv.kMax, width: x1 - x0, height: y1 - y0, curves: [], points: [], map: lay2 };
  // curves and points carried by their surface parameters
  for (const c of curves) {
    const [a, b] = C.domain(c), n = Math.max(24, Math.ceil(C.arcLength(c) / Math.max(tol * 20, 1e-3)));
    const pts = []; let worst = 0, uv0 = null;
    for (let i = 0; i <= Math.min(n, 400); i++) {
      const p = C.point(c, a + (b - a) * i / Math.min(n, 400)), r = S.closestPoint(s, p, { uv0 });
      uv0 = [r.u, r.v]; worst = Math.max(worst, r.d); pts.push(mapUV(r.u, r.v));
    }
    out.curves.push({ points: pts, offSurface: worst });
  }
  for (const p of points) { const r = S.closestPoint(s, p); out.points.push({ flat: mapUV(r.u, r.v), uv: [r.u, r.v], d: r.d }); }
  out.fit = (pts, closed = false) => toCurve(pts, tol, closed);
  return out;
}

/** Curves drawn on the flat piece → onto the surface. flatCurves are 3-D curves (z ignored) in the unrolled piece's own frame. */
export function wrapBack(s, flatCurves, opts = {}) {
  const L = opts.layout || unroll(s, opts).map, tol = opts.tol || 0.01, outC = [], pts = [];
  let dev = 0;
  for (const c of flatCurves) {
    const [a, b] = C.domain(c), n = Math.min(600, Math.max(48, Math.ceil(C.arcLength(c) / Math.max(tol * 10, 1e-3))));
    const q = [];
    for (let i = 0; i <= n; i++) {
      const p = C.point(c, a + (b - a) * i / n), r = fromFlat(L, [p[0], p[1]]);
      if (!r) fail('nurbs.err.wrap_outside', { at: [p[0], p[1]] });
      q.push(S.point(s, r.u, r.v));
    }
    const curve = F.curveFromPolyline(q, tol).curve;
    // the fitted curve against the surface: the largest distance
    let w = 0;
    const [ca, cb] = C.domain(curve);
    for (let i = 0; i <= 64; i++) w = Math.max(w, S.closestPoint(s, C.point(curve, ca + (cb - ca) * i / 64)).d);
    dev = Math.max(dev, w); outC.push({ curve, deviation: w, arc: C.arcLength(curve) });
    pts.push(q);
  }
  return { curves: outC, points: pts, deviation: dev };
}

const edgePts = (g, F, e) => {
  const na = g.A.length, nb = g.B.length, [d, end] = EDGE_DIRS[e];
  // 'u0'/'u1': u fixed; the edge runs along v
  const acrossFixed = d === g.aDir; // the fixed parameter is the across one → the edge is a ruling
  const out = [];
  if (acrossFixed) { const a = end ? na - 1 : 0; for (let b = 0; b < nb; b++) out.push(F[a][b]); }
  else { const b = end ? nb - 1 : 0; for (let a = 0; a < na; a++) out.push(F[a][b]); }
  return out;
};

const rigid = (p0, p1, q0, q1, mirror) => { // move so q0 → p0 and q1 on the ray p0 → p1; mirror flips about the segment first
  const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - Math.atan2(q1[1] - q0[1], q1[0] - q0[0]);
  return (pt) => {
    let x = pt[0] - q0[0], y = pt[1] - q0[1];
    if (mirror) { const a = Math.atan2(q1[1] - q0[1], q1[0] - q0[0]), c = Math.cos(-a), s2 = Math.sin(-a); const rx = x * c - y * s2, ry = x * s2 + y * c; const bx = rx, by = -ry; const c2 = Math.cos(a), s3 = Math.sin(a); x = bx * c2 - by * s3; y = bx * s3 + by * c2; }
    const c = Math.cos(ang), s2 = Math.sin(ang);
    return [p0[0] + x * c - y * s2, p0[1] + x * s2 + y * c];
  };
};

/** Several surfaces that meet along edges: each unrolled, then attached along a shared edge; edges whose lengths disagree stay apart. */
export function unrollJoined(items, opts = {}) {
  const tol = opts.tol || 0.01, pieces = items.map((it) => ({ ...unroll(it.surface, { ...opts, trim: it.trim || null }), surface: it.surface }));
  const placed = new Set([0]), joins = [], apart = [];
  const centroid = (pc) => { const o = pc.edge; return [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length]; };
  const move = (pc, fn) => { const m = (p) => fn(p); pc.outline = pc.outline.map(m); pc.edge = pc.edge.map(m); pc.holes = pc.holes.map((h) => h.map(m)); pc.rulings = pc.rulings.map((r) => r.map(m)); pc.map.flat = pc.map.flat.map((r) => r.map(m)); };
  let progress = true;
  while (progress && placed.size < pieces.length) {
    progress = false;
    for (let j = 0; j < pieces.length; j++) {
      if (placed.has(j)) continue;
      let done = false;
      for (const i of [...placed]) {
        for (const ea of Object.keys(EDGE_DIRS)) for (const eb of Object.keys(EDGE_DIRS)) {
          if (done) continue;
          const ca = S.edgeCurve(pieces[i].surface, ea), cb = S.edgeCurve(pieces[j].surface, eb);
          const same = C.sameCurve(ca, cb, tol * 5), rev = !same && C.sameCurve(ca, C.reverse(cb), tol * 5);
          if (!same && !rev) continue;
          const pa = edgePts(pieces[i].map.grid, pieces[i].map.flat, ea), pb = edgePts(pieces[j].map.grid, pieces[j].map.flat, eb);
          const la = pa.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - pa[k - 1][0], p[1] - pa[k - 1][1]) : 0), 0), lb = pb.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - pb[k - 1][0], p[1] - pb[k - 1][1]) : 0), 0);
          done = true;
          if (Math.abs(la - lb) > tol * 5 + 1e-3 * la) { apart.push({ a: i, b: j, edgeA: ea, edgeB: eb, lengthA: la, lengthB: lb }); continue; }
          const b0 = rev ? pb[pb.length - 1] : pb[0], b1 = rev ? pb[0] : pb[pb.length - 1];
          const cA = centroid(pieces[i]), nrm = [-(pa[pa.length - 1][1] - pa[0][1]), pa[pa.length - 1][0] - pa[0][0]];
          const sideA = Math.sign((cA[0] - pa[0][0]) * nrm[0] + (cA[1] - pa[0][1]) * nrm[1]);
          let fn = rigid(pa[0], pa[pa.length - 1], b0, b1, false);
          const cB = fn(centroid(pieces[j]));
          if (Math.sign((cB[0] - pa[0][0]) * nrm[0] + (cB[1] - pa[0][1]) * nrm[1]) === sideA) fn = rigid(pa[0], pa[pa.length - 1], b0, b1, true);
          move(pieces[j], fn);
          joins.push({ a: i, b: j, edgeA: ea, edgeB: eb, length: la });
          placed.add(j); progress = true;
        }
        if (done) break;
      }
    }
  }
  items.forEach((_, j) => { if (!placed.has(j) && !apart.some((x) => x.b === j)) apart.push({ a: null, b: j }); });
  return { pieces, joins, apart };
}

export const edgeOfGrid = edgePts;
