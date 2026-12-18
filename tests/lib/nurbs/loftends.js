/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * loftends.js — cc-nurbs (0.14 MW.408): how a loft leaves its first and last section. DOM-free. Our own construction: the end
 * derivatives of the skinning interpolation (fit.js interpolateMany takes one derivative row per control point of the
 * made-compatible sections) are chosen from the condition; the neighbour's frame comes from match.js targetFrame.
 *
 *   loftEnds(sections, { start, end, degree, params, kind }) → { surface, report }
 *     start / end = null | { kind: 'free' | 'normal' | 'direction' | 'tangent' | 'curvature', dir, surface, edge, strength = 1 }
 *       free       no condition: the result is exactly loft(sections)
 *       normal     square to the section: along the normal of the section's best-fit plane, towards the other sections
 *                  (refused when the section is not flat: nurbs.err.loft_end_flat)
 *       direction  along the vector dir
 *       tangent    the surface's cross-boundary direction at the edge `surface.edge`, away from that surface (the section must lie
 *                  on that edge: nurbs.err.loft_end_edge)
 *       curvature  tangent, then match.js matchSurface G2 on that end edge
 *       field      the caller says the direction at every point: at(point, sectionTangent) → unit vector (taken in the sense given,
 *                  towards increasing loft parameter), and `speed` (a length per unit of loft parameter) replaces strength × chord,
 *                  so that skins built side by side from parts of one section leave with the same derivative where they meet
 *     strength   speed of the surface leaving the section = strength × chord to the next section ÷ parameter span (a straight
 *                line to the next section has strength 1); 0 means free
 *   report.start / report.end = { kind, strength, dir?, gap?, angle?, dk?, rel? } — gap, angle (degrees) and curvature difference
 *     are measured on the finished surface by continuity.js across the edge, never just asked for.
 *
 * The derivative is with respect to the loft parameter, so Strength means the same for every loft.
 */
import * as B from './basis.js';
import * as C from './curve.js';
import * as S from './surface.js';
import * as K from './construct.js';
import * as G from './continuity.js';
import * as M from './match.js';
import * as V from './vec.js';

const { fail } = C;
const KINDS = ['free', 'normal', 'direction', 'tangent', 'curvature', 'field'];
const EDGE_TOL = G.TOL.g0;

function plain(spec) {
  if (!spec) return null;
  const kind = spec.kind || 'free';
  if (!KINDS.includes(kind)) fail('nurbs.err.loft_end_kind');
  const strength = spec.strength === undefined || spec.strength === null ? 1 : Number(spec.strength);
  if (!Number.isFinite(strength) || strength < 0) fail('nurbs.err.loft_end_strength');
  if (kind === 'free' || strength === 0) return null;
  if (kind === 'direction' && !(Array.isArray(spec.dir) && spec.dir.length === 3 && spec.dir.every(Number.isFinite) && V.len(spec.dir) > 1e-12)) fail('nurbs.err.loft_end_dir');
  if ((kind === 'tangent' || kind === 'curvature') && !(spec.surface && S.EDGES.includes(spec.edge))) fail('nurbs.err.loft_end_need');
  if (kind === 'field' && !(typeof spec.at === 'function' && spec.speed > 0)) fail('nurbs.err.loft_end_need');
  return { kind, strength, dir: spec.dir, surface: spec.surface, edge: spec.edge, at: spec.at, speed: spec.speed };
}

const samples = (c, n) => { const [a, b] = C.domain(c); return Array.from({ length: n + 1 }, (_, i) => C.point(c, a + (b - a) * i / n)); };
const centroid = (pts) => V.mul(pts.reduce((s, p) => V.add(s, p), [0, 0, 0]), 1 / pts.length);

/** Unit normal of the best-fit plane of a closed or open run of points (area-weighted, Newell) and how far the points lie off it. */
function planeOf(pts) {
  const c = centroid(pts);
  let n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) n = V.add(n, V.cross(V.sub(pts[i], c), V.sub(pts[(i + 1) % pts.length], c)));
  const r = Math.max(...pts.map((p) => V.dist(p, c)));
  if (!(V.len(n) > 1e-12 * Math.max(r * r, 1e-300)) || !(r > 0)) fail('nurbs.err.loft_end_flat');
  n = V.norm(n);
  const dev = Math.max(...pts.map((p) => Math.abs(V.dot(V.sub(p, c), n))));
  return { n, c, dev, r };
}

function endRows(side, spec, { cs, H, t }) {
  const last = cs.length - 1, k = side === 'start' ? 0 : last, o = side === 'start' ? 1 : last - 1;
  const c = cs[k], cvs = H[k], w = cvs.map((q) => q[3]);
  const cK = centroid(cvs.map((q) => q.slice(0, 3).map((x) => x / q[3]))), cO = centroid(H[o].map((q) => q.slice(0, 3).map((x) => x / q[3])));
  const along = side === 'start' ? V.sub(cO, cK) : V.sub(cK, cO);
  const mag = spec.strength * V.dist(cK, cO) / Math.abs(t[k] - t[o]);
  const sec = samples(c, 64);
  let rows, info = {};
  if (spec.kind === 'normal') {
    const P = planeOf(sec);
    if (P.dev > 1e-3 * P.r + 1e-9) fail('nurbs.err.loft_end_flat');
    const n = V.dot(P.n, along) < 0 ? V.mul(P.n, -1) : P.n;
    rows = w.map((wi) => V.mul(n, mag * wi)); info = { dir: n };
  } else if (spec.kind === 'direction') {
    const d = V.norm(spec.dir);
    rows = w.map((wi) => V.mul(d, mag * wi)); info = { dir: d };
  } else {
    // tangent | curvature: the section must lie on the neighbour's edge; the wanted derivative follows the edge's cross direction
    // field: the caller gives the direction at every point of the section
    const field = spec.kind === 'field', tc = field ? null : S.edgeCurve(spec.surface, spec.edge);
    if (tc) for (const p of samples(c, 32)) if (V.dist(C.closestParam(tc, p).point, p) > EDGE_TOL) fail('nurbs.err.loft_end_edge');
    const n = cvs.length, U = c.knots, p = c.deg, gre = B.greville(U, p, n);
    const A = gre.map((g) => {
      const span = B.findSpan(n - 1, p, g, U), N = B.basisFuns(span, g, p, U), row = new Array(n).fill(0);
      N.forEach((v, j) => { row[span - p + j] = v; });
      return row;
    });
    const sign = side === 'start' ? 1 : -1;   // at the end the surface runs towards the neighbour
    const want = gre.map((g, j) => {
      const pt = C.point(c, g);
      const wg = A[j].reduce((s, v, i) => s + v * w[i], 0);   // rational sections: the homogeneous derivative carries the weight
      if (field) return V.mul(spec.at(pt, C.tangent(c, g)), spec.speed * wg);
      return V.mul(M.targetFrame(spec.surface, spec.edge, tc, pt).d, sign * mag * wg);
    });
    rows = V.solve(A, want);
    if (!rows) fail('nurbs.err.fit_singular');
  }
  return { rows, info };
}

export function loftEnds(sections, { start = null, end = null, degree = 3, params = null, kind = 'chord' } = {}) {
  const sa = plain(start), sb = plain(end);
  const opts = { degree, params, kind };
  const info = { start: null, end: null };
  if (sa) opts.d0 = (ctx) => { const r = endRows('start', sa, ctx); info.start = r.info; return r.rows; };
  if (sb) opts.d1 = (ctx) => { const r = endRows('end', sb, ctx); info.end = r.info; return r.rows; };
  const r = K.loft(sections, opts);
  let surface = r.surface;
  const report = { ...r.report, start: { kind: 'free' }, end: { kind: 'free' } };
  for (const [side, spec] of [['start', sa], ['end', sb]]) {
    if (!spec) continue;
    const name = side === 'start' ? 'v0' : 'v1';
    if (spec.kind === 'curvature') surface = M.matchSurface(surface, name, spec.surface, spec.edge, { continuity: 'G2' }).surface;
  }
  for (const [side, spec] of [['start', sa], ['end', sb]]) {
    if (!spec) continue;
    const name = side === 'start' ? 'v0' : 'v1', rep = { kind: spec.kind, strength: spec.strength, ...(info[side] || {}) };
    if (spec.kind === 'tangent' || spec.kind === 'curvature') {
      const m = G.surfaceEdge(surface, name, spec.surface, spec.edge);
      Object.assign(rep, { gap: m.gap, angle: m.angle, dk: m.dk.max, rel: m.rel, measured: m.cls });
    }
    report[side] = rep;
  }
  return { surface, report };
}
