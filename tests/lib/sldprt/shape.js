/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library; its notes are codes (the app words them). */
/**
 * shape.js — the bodies of a transmit file (xt.js) as triangles, with cc-step's geometry and tessellator (0.12 ORS4.17).
 * Every edge is turned into points once and both its faces use the same points, so a closed solid stays closed. The
 * result is a faceted mesh: it is not exact. Surface and curve definitions follow the published XT format reference.
 *
 *   xtBodies(xt, { tol?, deadline? }) → { bodies: [body], size, tol, notes: Map(code → count), faces, failed }
 *     body = { kind: 'solid'|'sheet'|'wire'|'general', positions: number[], indices: number[], surfs: [exact | null],
 *              triFace: number[], faces, failed }
 *   Positions, sizes and the tolerance are in millimeters (the files' own unit is the meter).
 */
import * as G from '../step/geom.js';
import { edgePoints, faceTriangles, MAX_ANGLE } from '../step/tess.js';
import { SwError } from './container.js';

const { sub, add, mul, dot, cross, len, norm } = G.V3;
export const MAX_TRIANGLES = 2000000;
export const MAX_FACES = 60000, MAX_FACE_POINTS = 20000;
const MAX_CHAIN = 400000, MAX_DEPTH = 12;
const WALLS = new Set(['cylinder', 'cone', 'extrusion', 'revolution']);
const TAU = 2 * Math.PI;

/** A singly linked chain of nodes, safe against loops. */
function chain(xt, first, next, limit = MAX_CHAIN) {
  const out = [], seen = new Set();
  for (let i = first; i && !seen.has(i) && out.length < limit; ) {
    const n = xt.nodes.get(i);
    if (!n) break;
    seen.add(i); out.push(n); i = n[next];
  }
  return out;
}

const finite = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

// ---- B-splines ----------------------------------------------------------------------------------------------------------

function knotVector(xt, nurbsKnots, nurbsMult, count) {
  const k = xt.nodes.get(nurbsKnots)?.knots, m = xt.nodes.get(nurbsMult)?.mult;
  if (!k || !m || k.length < count || m.length < count) return null;
  const out = [];
  for (let i = 0; i < count; i++) {
    if (!(m[i] > 0) || m[i] > 64 || !Number.isFinite(k[i])) return null;
    for (let j = 0; j < m[i]; j++) out.push(k[i]);
    if (out.length > 100000) return null;
  }
  return out;
}

/** Control points from the flat vertex list; a rational one carries the weight as its last value, already multiplied in. */
function poles(values, count, dim, rational, space) {
  if (!values || !(count > 0) || values.length < count * dim) return null;
  const P = [], W = rational ? [] : null;
  for (let i = 0; i < count; i++) {
    const at = i * dim, w = rational ? values[at + dim - 1] : 1;
    if (!(w > 0)) return null;
    const p = [0, 0, 0];
    for (let k = 0; k < space; k++) { p[k] = values[at + k] / w; if (!Number.isFinite(p[k])) return null; }
    P.push(p);
    if (rational) W.push(w);
  }
  return { P, W };
}

/** The 3D (or, for a curve drawn in a surface's parameters, 2D with z = 0) B-spline curve of a B_CURVE node. */
function nurbsCurve(xt, node) {
  const n = xt.nodes.get(node.nurbs);
  if (!n) return null;
  const U = knotVector(xt, n.knots, n.knot_mult, n.n_knots);
  const space = n.rational ? n.vertex_dim - 1 : n.vertex_dim;
  if (!U || !(space === 2 || space === 3) || !(n.degree >= 1 && n.degree < 32) || n.n_vertices > 20000) return null;
  const q = poles(xt.nodes.get(n.bspline_vertices)?.vertices, n.n_vertices, n.vertex_dim, n.rational, space);
  if (!q || U.length !== n.n_vertices + n.degree + 1) return null;
  const c = G.bsplineCurve(n.degree, q.P, U, q.W, n.closed);
  return { ...c, space };
}

function nurbsSurface(xt, node, inTime) {
  const n = xt.nodes.get(node.nurbs);
  if (!n) return null;
  const U = knotVector(xt, n.u_knots, n.u_knot_mult, n.n_u_knots), V = knotVector(xt, n.v_knots, n.v_knot_mult, n.n_v_knots);
  const nu = n.n_u_vertices, nv = n.n_v_vertices;
  const space = n.rational ? n.vertex_dim - 1 : n.vertex_dim;
  if (!U || !V || space !== 3 || !(nu > 1 && nv > 1) || nu * nv > 200000 || !(n.u_degree >= 1 && n.v_degree >= 1 && n.u_degree < 32 && n.v_degree < 32)) return null;
  const q = poles(xt.nodes.get(n.bspline_vertices)?.vertices, nu * nv, n.vertex_dim, n.rational, 3);
  if (!q || U.length !== nu + n.u_degree + 1 || V.length !== nv + n.v_degree + 1) return null;
  // the list runs along v first: pole (i, j) is entry i * nv + j (settled by the face corners of real files lying on it)
  const P = [], W = q.W ? [] : null;
  for (let i = 0; i < nu; i++) { P.push(q.P.slice(i * nv, (i + 1) * nv)); if (W) W.push(q.W.slice(i * nv, (i + 1) * nv)); }
  const S = G.bsplineSurface(n.u_degree, n.v_degree, P, U, V, W, n.u_closed, n.v_closed);
  return Math.max(nu, nv) > 14 ? closer(S, S.swapped ? nv : nu, S.swapped ? nu : nv, inTime) : S;
}

/** A surface with many control rows (a thread's flank running many turns) with a finer first guess for the inverse:
 *  cc-step starts from at most 48 samples a side, which can land a point on the neighboring turn. */
function closer(S, nu, nv, inTime) {
  const MAX = 60000;
  let a = Math.max(24, 4 * nu), b = Math.max(24, 4 * nv);
  if (a * b > MAX) { const k = Math.sqrt(MAX / (a * b)); a = Math.max(12, Math.floor(a * k)); b = Math.max(12, Math.floor(b * k)); }
  let grid = null;
  const samples = () => {
    if (grid) return grid;
    grid = [];
    for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) {
      const u = S.ru[0] + (S.ru[1] - S.ru[0]) * i / a, v = S.rv[0] + (S.rv[1] - S.rv[0]) * j / b;
      grid.push([u, v, S.at(u, v)]);
    }
    return grid;
  };
  const off = (uv, q) => len(sub(S.at(uv[0], uv[1]), q));
  let last = null;
  const project = (q, hint) => {
    inTime();
    // the neighbor of the point asked about last is nearly always right: taken only when it lands on the point itself
    for (const from of [hint, last]) {
      if (!from) continue;
      const r = S.project(q, from);
      if (off(r, q) < 1e-3) { last = r; return r; }
    }
    const best = [];
    for (const s of samples()) {
      const d = (s[2][0] - q[0]) ** 2 + (s[2][1] - q[1]) ** 2 + (s[2][2] - q[2]) ** 2;
      if (best.length < 3 || d < best[2].d) { best.push({ d, s }); best.sort((x, y) => x.d - y.d); if (best.length > 3) best.pop(); }
    }
    let uv = null, od = Infinity;
    for (const { s } of best) { const r = S.project(q, [s[0], s[1]]), d = off(r, q); if (d < od) { od = d; uv = r; } if (od < 1e-6) break; }
    last = uv;
    return uv;
  };
  return { ...S, project };
}

/** The parameter on a curve nearest a point: sampling, then a shrinking three-point search (for curves with no inverse). */
function polySearch(at, [lo, hi], q) {
  const m = 128, span = hi - lo || 1;
  let best = lo, bd = Infinity;
  for (let k = 0; k <= m; k++) { const t = lo + span * k / m, d = len(sub(at(t), q)); if (d < bd) { bd = d; best = t; } }
  let step = span / m;
  for (let i = 0; i < 80 && step > 1e-13 * Math.abs(span); i++) {
    const l = Math.max(lo, best - step), r = Math.min(hi, best + step);
    const dl = len(sub(at(l), q)), dr = len(sub(at(r), q));
    if (dl < bd && dl <= dr) { bd = dl; best = l; } else if (dr < bd) { bd = dr; best = r; } else step /= 2;
  }
  return best;
}

// ---- the model's geometry, built on demand --------------------------------------------------------------------------

function makeGeometry(xt, reach, tol, deadline) {
  const inTime = () => { if (Date.now() > deadline) throw new SwError('ccsw.err.too_slow', {}); };
  const surfaces = new Map(), curves = new Map();

  /** A surface node → { S: a cc-step surface, flip: its natural normal is the reverse of S's du × dv, foot(p) } | null. */
  function surface(id, depth = 0) {
    let r = surfaces.get(id);
    if (r !== undefined) return r;
    surfaces.set(id, null);                                                // a surface that leads back to itself ends here
    const n = xt.nodes.get(id);
    if (n && depth < MAX_DEPTH) {
      try { r = build(n, depth + 1); } catch (e) { if (e instanceof SwError) throw e; r = null; }
    }
    r = r || null;
    if (r) r.foot ||= (p, hint) => { const uv = r.S.project(p, hint); return r.S.at(uv[0], uv[1]); };
    surfaces.set(id, r);
    return r;
  }

  const frame = (o, z, x) => { const Z = norm(z), X = norm(x); return { o: [...o], x: X, y: cross(Z, X), z: Z }; };

  function build(n, depth) {
    switch (n.name) {
      case 'PLANE': return { S: G.plane(frame(n.pvec, n.normal, n.x_axis)), flip: false };
      case 'CYLINDER': return n.radius > 0 ? { S: G.cylinder(frame(n.pvec, n.axis, n.x_axis), n.radius), flip: false } : null;
      case 'CONE': {
        if (!(Math.abs(n.cos_half_angle) > 1e-9)) return null;
        return { S: G.cone(frame(n.pvec, n.axis, n.x_axis), n.radius, Math.atan2(n.sin_half_angle, n.cos_half_angle)), flip: false };
      }
      case 'SPHERE': return n.radius > 0 ? { S: G.sphere(frame(n.centre, n.axis, n.x_axis), n.radius), flip: false } : null;
      case 'TORUS': return n.minor_radius > 0 ? { S: G.torus(frame(n.centre, n.axis, n.x_axis), n.major_radius, n.minor_radius), flip: false } : null;
      case 'B_SURFACE': { const S = nurbsSurface(xt, n, inTime); return S ? { S, flip: !!S.swapped } : null; }
      case 'OFFSET_SURF': {
        const base = surface(n.surface, depth);
        if (!base || !Number.isFinite(n.offset)) return null;
        // the offset runs along the underlying surface's normal, its sense taken into account
        const under = xt.nodes.get(n.surface);
        const k = (under.sense === '-' ? -1 : 1) * (base.flip ? -1 : 1);
        return { S: G.offset(base.S, k * n.offset), flip: base.flip };
      }
      case 'SWEPT_SURF': {
        const c = profile(n.section, depth);
        return c ? { S: G.extrusion(c, norm(n.sweep)), flip: false } : null;
      }
      case 'SPUN_SURF': {
        let c = profile(n.profile, depth);
        if (!c) return null;
        if (c.kind === 'line') {
          const ax = norm(n.axis), off = (p) => { const d = sub(p, n.base); return len(sub(d, mul(ax, dot(d, ax)))); };
          const line = c, ts = [0, reach, -reach].find((t) => off(line.at(t)) > 1e-6 * reach) ?? 0;
          c = { ...line, range: [ts, ts + 1] };
        }
        // XT runs u along the profile and v round the axis; cc-step the other way round, so the normal is reversed
        return { S: G.revolution(c, n.base, n.axis), flip: true };
      }
      case 'BLENDED_EDGE': return blend(n, depth);
      default: return null;
    }
  }

  /** A curve used as the profile of a swept or spun surface: it needs a range and a way back from a point. */
  function profile(id, depth) {
    const c = curve(id, depth);
    if (!c || !c.at) return null;
    if (c.kind === 'line') return { ...c, range: [-reach, reach] };
    return c.range ? c : null;
  }

  // ---- rolling ball blends ---------------------------------------------------------------------------------------------

  /** The nearest point of a blend's supporting "surface": a real surface, or, for a cliff edge blend, the edge curve. */
  function support(id, depth) {
    const n = xt.nodes.get(id);
    if (!n) return null;
    if (n.name === 'BLENDED_EDGE' && n.range && n.range[0] === 0 && n.range[1] === 0) {
      const c = polyOf(n.spine, depth);
      return c ? (p) => c.nearest(p).p : null;
    }
    const s = surface(id, depth);
    return s ? (p) => s.foot(p) : null;
  }

  /** The spine of a blend as a fine polyline that can be searched. */
  function polyOf(id, depth) {
    const c = curve(id, depth);
    if (!c) return null;
    let pts;
    if (c.kind === 'chart') pts = c.pts;
    else {
      const range = c.kind === 'line' ? [-reach, reach] : c.range;
      if (!range) return null;
      const m = c.kind === 'line' ? 1 : 192;
      pts = Array.from({ length: m + 1 }, (_, i) => c.at(range[0] + (range[1] - range[0]) * i / m));
    }
    return pts.length > 1 ? polyIndex(pts, c.refine || null) : null;
  }

  function blend(n, depth) {
    const r = Math.abs(n.range?.[0]);
    if (!(r > 0) || n.blend_type !== 'R') return null;                     // a cliff edge's own record is only a support
    const f0 = support(n.surface?.[0], depth), f1 = support(n.surface?.[1], depth);
    const spine = polyOf(n.spine, depth);
    if (!f0 || !f1 || !spine) return null;
    const reversed = xt.nodes.get(n.spine)?.sense === '-';
    /** The cross section at spine parameter u: centre, the two contact directions and the angle between them. */
    const memo = new Map();
    const section = (u) => {
      let s = memo.get(u);
      if (s) return s;
      const C = spine.at(u);
      const a = sub(f0(C), C), b = sub(f1(C), C);
      const A = norm(reversed ? b : a), B = norm(reversed ? a : b);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot(A, B))));
      const perp = norm(sub(B, mul(A, dot(A, B))));
      s = { C, A, perp, angle };
      if (memo.size > 20000) memo.clear();
      memo.set(u, s);
      return s;
    };
    const at = (u, v) => { const s = section(u), t = v * s.angle; return add(s.C, add(mul(s.A, r * Math.cos(t)), mul(s.perp, r * Math.sin(t)))); };
    const project = (q) => {
      const u = spine.nearest(q).t;
      const s = section(u), d = sub(q, s.C);
      return [u, Math.atan2(dot(d, s.perp), dot(d, s.A)) / (s.angle || 1)];
    };
    const mid = section((spine.t0 + spine.t1) / 2);
    const S = {
      kind: 'offset', at, project, periodU: spine.period, periodV: 0, singular: () => null, flat: false,
      scale: [1, Math.max(1e-9, r * (mid.angle || 1))], ru: [spine.t0, spine.t1], rv: [0, 1],
      // what cc-step's grid reads: a step along the spine and across the arc
      P: { length: Math.max(6, Math.min(48, Math.ceil((spine.t1 - spine.t0) / Math.max(r * MAX_ANGLE * 4, 1e-12) / 3))), 0: { length: Math.max(4, Math.ceil((mid.angle || 1) / MAX_ANGLE / 3)) } },
    };
    return { S, flip: true, blend: { spine, supports: [f0, f1], r } };            // settled by the shared edges of real files
  }

  // ---- curves -------------------------------------------------------------------------------------------------------------

  /** A curve node → { kind, at, range?, period, project?, r?, refine? } with parameters of its own | null. */
  function curve(id, depth = 0) {
    let r = curves.get(id);
    if (r !== undefined) return r;
    curves.set(id, null);
    const n = xt.nodes.get(id);
    if (n && depth < MAX_DEPTH) {
      try { r = buildCurve(n, depth + 1); } catch (e) { if (e instanceof SwError) throw e; r = null; }
    }
    curves.set(id, r || null);
    return r || null;
  }

  function buildCurve(n, depth) {
    switch (n.name) {
      case 'LINE': return finite(n.pvec) && finite(n.direction) ? G.line(n.pvec, n.direction) : null;
      case 'CIRCLE': return n.radius > 0 ? G.circle(frame(n.centre, n.normal, n.x_axis), n.radius) : null;
      case 'ELLIPSE': return n.major_radius > 0 && n.minor_radius > 0 ? G.ellipse(frame(n.centre, n.normal, n.x_axis), n.major_radius, n.minor_radius) : null;
      case 'B_CURVE': { const c = nurbsCurve(xt, n); return c && c.space === 3 ? c : null; }
      case 'TRIMMED_CURVE': {
        const base = curve(n.basis_curve, depth);
        return base ? { ...base, trim: [n.point_1, n.point_2], basisSense: xt.nodes.get(n.basis_curve)?.sense } : null;
      }
      case 'INTERSECTION': return intersection(n, depth);
      case 'SP_CURVE': return spCurve(n, depth);
      default: return null;
    }
  }

  function spCurve(n, depth) {
    const s = surface(n.surface, depth), two = xt.nodes.get(n.b_curve);
    const c = two && two.name === 'B_CURVE' ? nurbsCurve(xt, two) : null;
    if (!s || !c || c.space !== 2) return null;
    const under = xt.nodes.get(n.surface)?.name;
    // the 2D curve is in XT's own parameters; these surfaces' are the same as cc-step's, the others are not mapped
    if (!['PLANE', 'CYLINDER', 'CONE', 'SPHERE', 'TORUS', 'B_SURFACE'].includes(under)) return null;
    const swapped = !!s.S.swapped;
    const at = (t) => { const q = c.at(t); return swapped ? s.S.at(q[1], q[0]) : s.S.at(q[0], q[1]); };
    return { kind: 'bspline', at, range: c.range, period: c.period, project: (q) => polySearch(at, c.range, q) };
  }

  /** An intersection curve: the chart's points (they lie on both surfaces), made denser with points pulled back onto them. */
  function intersection(n, depth) {
    const chart = xt.nodes.get(n.chart);
    const raw = (chart?.hvec || []).filter(finite);
    if (raw.length < 2 || raw.length > 20000) return null;
    const ids = n.surface || [];
    // each side: the nearest point and the normal there, for a Newton step onto both at once
    const sides = ids.map((sid) => side(sid, depth)).filter(Boolean);
    const refine = (p) => {
      inTime();
      if (!sides.length) return p;
      let q = p;
      for (let it = 0; it < 6; it++) {
        const A = sides[0](q), B = sides[1] ? sides[1](q) : null;
        if (!A) return p;
        let step;
        const ra = dot(sub(A.foot, q), A.n);
        if (!B) step = mul(A.n, ra);
        else {
          const rb = dot(sub(B.foot, q), B.n), c = dot(A.n, B.n), det = 1 - c * c;
          if (det > 1e-4) step = add(mul(A.n, (ra - c * rb) / det), mul(B.n, (rb - c * ra) / det));
          else step = mul(add(sub(A.foot, q), sub(B.foot, q)), 0.5);          // the surfaces touch: half way to each
        }
        q = add(q, step);
        if (len(step) < 1e-10 * reach) break;
      }
      return len(sub(q, p)) <= 0.6 * span ? q : p;                             // a step that runs away is not taken
    };
    let span = 0;
    for (let i = 1; i < raw.length; i++) span = Math.max(span, len(sub(raw[i], raw[i - 1])));
    // split every span until its middle (pulled onto the surfaces) is within the tolerance of the chord
    const pts = [raw[0]];
    const split = (a, b, level) => {
      if (level < 7 && pts.length < 6000) {
        const half = mul(add(a, b), 0.5), m = refine(half);
        const off = len(sub(m, half)), long = len(sub(b, a));
        if (off > tol * 0.5 || (level < 2 && long > 4 * tol && off > tol * 0.05)) { split(a, m, level + 1); split(m, b, level + 1); return; }
      }
      pts.push(b);
    };
    for (let i = 1; i < raw.length; i++) split(raw[i - 1], raw[i], 0);
    const closed = len(sub(pts[0], pts[pts.length - 1])) <= tol * 0.1;
    const poly = polyIndex(pts, refine);
    return { kind: 'chart', pts, closed, refine, at: poly.at, range: [poly.t0, poly.t1], period: poly.period, project: (q) => poly.nearest(q).t };
  }

  /** One surface of an intersection as (point) → { foot, n }; a blend boundary stands for the line where the blend ends. */
  function side(sid, depth) {
    const n = xt.nodes.get(sid);
    if (!n) return null;
    if (n.name === 'BLEND_BOUND') return null;                             // handled by the other side's pull
    const s = surface(sid, depth);
    if (!s) return null;
    return (p) => {
      const uv = s.S.project(p), foot = s.S.at(uv[0], uv[1]);
      let nn = sub(p, foot);
      const hu = 1e-6 * Math.max(1e-3, (s.S.ru ? s.S.ru[1] - s.S.ru[0] : 1)), hv = 1e-6 * Math.max(1e-3, (s.S.rv ? s.S.rv[1] - s.S.rv[0] : 1));
      const Su = sub(s.S.at(uv[0] + hu, uv[1]), s.S.at(uv[0] - hu, uv[1])), Sv = sub(s.S.at(uv[0], uv[1] + hv), s.S.at(uv[0], uv[1] - hv));
      const g = cross(Su, Sv);
      if (len(g) > 0) nn = norm(g); else if (len(nn) > 0) nn = norm(nn); else return null;
      return { foot, n: nn };
    };
  }

  /** A curve given in a blend's own parameters that is either one of its two contact lines (v constant 0 or 1) or one of
   *  its cross sections (u constant): walked on the blend from one end to the other. The blend's parameter along its spine
   *  is not reproduced, so a place along the spine is found from the end points, and other curves of this kind are not read. */
  function alongBlend(cid, a, b, tolerance) {
    let n = xt.nodes.get(cid);
    if (n?.name === 'TRIMMED_CURVE') n = xt.nodes.get(n.basis_curve);
    if (n?.name !== 'SP_CURVE') return null;
    const s = surface(n.surface), two = xt.nodes.get(n.b_curve);
    const c = two ? nurbsCurve(xt, two) : null;
    if (!s?.blend || !c || c.space !== 2) return null;
    const q = [0, 0.5, 1].map((f) => c.at(c.range[0] + (c.range[1] - c.range[0]) * f));
    const still = (k) => Math.abs(q[0][k] - q[1][k]) < 1e-6 && Math.abs(q[0][k] - q[2][k]) < 1e-6;
    const ua = s.S.project(a), ub = s.S.project(b);
    let from, to;
    if (still(1) && (Math.abs(q[0][1]) < 1e-6 || Math.abs(q[0][1] - 1) < 1e-6)) {   // along a contact line
      const v = Math.round(q[0][1]), P = s.S.periodU;
      let u1 = ub[0];
      if (P) u1 = ua[0] + (((u1 - ua[0] + P / 2) % P) + P) % P - P / 2;            // the short way round
      from = [ua[0], v]; to = [u1, v];
    } else if (still(0)) {                                                          // a cross section
      const u = ua[0];
      from = [u, ua[1]]; to = [u, ub[1]];
    } else return null;
    const mix = (t) => s.S.at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
    // both ends must really lie on that line
    if (!(len(sub(mix(0), a)) <= 20 * tolerance && len(sub(mix(1), b)) <= 20 * tolerance)) return null;
    const pts = edgePoints({ kind: 'bspline', period: 0, range: [0, 1], at: mix, project: (p) => (len(sub(p, a)) <= len(sub(p, b)) ? 0 : 1) }, a, b, true, tolerance);
    return pts.length >= 2 ? pts : null;
  }

  return { surface, curve, alongBlend };
}

/** A polyline searched by parameter (length along it) and by nearest point; `refine` pulls a point onto the true curve. */
function polyIndex(pts, refine) {
  const T = [0];
  for (let i = 1; i < pts.length; i++) T.push(T[i - 1] + len(sub(pts[i], pts[i - 1])));
  const total = T[T.length - 1] || 1;
  const closed = len(sub(pts[0], pts[pts.length - 1])) <= 1e-9 * total;
  const smooth = (t, pull) => {
    if (closed) t = ((t % total) + total) % total;
    let i;
    if (t <= 0) i = 1; else if (t >= total) i = pts.length - 1;
    else { let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } i = hi; }
    const a = pts[i - 1], b = pts[i], d = T[i] - T[i - 1];
    const f = d > 0 ? (t - T[i - 1]) / d : 0;                                // past an open end the last span runs on
    // a smooth curve through the neighbours (Catmull-Rom), so the section of a blend does not kink between points
    const p = i >= 2 ? pts[i - 2] : closed ? pts[pts.length - 2] : sub(mul(a, 2), b);
    const q = i + 1 < pts.length ? pts[i + 1] : closed ? pts[1] : sub(mul(b, 2), a);
    if (!(f > 0 && f < 1)) return add(a, mul(sub(b, a), f));
    const f2 = f * f, f3 = f2 * f;
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * a[k] + (b[k] - p[k]) * f + (2 * p[k] - 5 * a[k] + 4 * b[k] - q[k]) * f2 + (3 * a[k] - p[k] - 3 * b[k] + q[k]) * f3);
    return pull && refine ? refine(out) : out;
  };
  const at = (t) => smooth(t, true);
  const nearest = (x) => {
    let bt = 0, bd = Infinity, bi = 1;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], d = sub(pts[i], a), l2 = dot(d, d);
      let f = l2 > 0 ? dot(sub(x, a), d) / l2 : 0;
      if (i > 1 || closed) f = Math.max(0, f);
      if (i < pts.length - 1 || closed) f = Math.min(1, f);
      const e = len(sub(add(a, mul(d, f)), x));
      if (e < bd) { bd = e; bi = i; bt = T[i - 1] + f * (T[i] - T[i - 1]); }
    }
    // then on the smooth curve itself, narrowing in around the chord's best
    let step = Math.max((T[bi] - T[bi - 1]) / 2, total * 1e-9);
    let best = bt, d0 = len(sub(smooth(best, false), x));
    for (let it = 0; it < 40 && step > total * 1e-9; it++) {
      const l = smooth(best - step, false), r = smooth(best + step, false), dl = len(sub(l, x)), dr = len(sub(r, x));
      if (dl < d0 && dl <= dr) { best -= step; d0 = dl; } else if (dr < d0) { best += step; d0 = dr; } else step /= 2;
    }
    return { t: best, p: at(best), d: d0 };
  };
  return { at, nearest, t0: 0, t1: total, period: closed ? total : 0, pts };
}

// ---- millimeters ---------------------------------------------------------------------------------------------------------

/** A copy of the model with every length in millimeters. cc-step's tessellator has tolerances meant for millimeters (in the
 *  file's meters a small face's triangles stay folded), so the lengths are changed before any geometry is made. */
function inMillimeters(xt, k) {
  const times = (p) => (Array.isArray(p) ? p.map((x) => (x === null ? null : x * k)) : p === null || p === undefined ? p : p * k);
  const FIELDS = {
    POINT: ['pvec'], LINE: ['pvec'], CIRCLE: ['centre', 'radius'], ELLIPSE: ['centre', 'major_radius', 'minor_radius'], PLANE: ['pvec'],
    CYLINDER: ['pvec', 'radius'], CONE: ['pvec', 'radius'], SPHERE: ['centre', 'radius'], TORUS: ['centre', 'major_radius', 'minor_radius'],
    OFFSET_SURF: ['offset'], SPUN_SURF: ['base'], BLENDED_EDGE: ['range'], TRIMMED_CURVE: ['point_1', 'point_2'], VERTEX: ['tolerance'], EDGE: ['tolerance'],
  };
  const nodes = new Map(), listed = new Map();                             // vertex list → how to change it
  for (const n of xt.nodes.values()) {
    const f = FIELDS[n.name];
    let m = n;
    if (f) { m = { ...n }; for (const key of f) m[key] = times(n[key]); }
    else if (n.name === 'CHART' || n.name === 'LIMIT') m = { ...n, hvec: (n.hvec || []).map(times) };
    nodes.set(m.i, m);
  }
  // B-spline control points: all of a 3D curve's or surface's coordinates (not a weight); for a curve drawn in a surface's
  // parameters, only the parameters that are lengths on that surface
  const parametric = new Map();
  for (const n of xt.nodes.values()) if (n.name === 'SP_CURVE') {
    const on = xt.nodes.get(n.surface)?.name;
    parametric.set(n.b_curve, on === 'PLANE' ? [0, 1] : on === 'CYLINDER' || on === 'CONE' ? [1] : []);
  }
  for (const n of xt.nodes.values()) {
    if (n.name !== 'B_CURVE' && n.name !== 'B_SURFACE') continue;
    const u = xt.nodes.get(n.nurbs);
    if (u) listed.set(u.bspline_vertices, { dim: u.vertex_dim, at: parametric.get(n.i) || [0, 1, 2].slice(0, u.rational ? u.vertex_dim - 1 : u.vertex_dim) });
  }
  for (const [id, how] of listed) {
    const n = nodes.get(id);
    if (!n?.vertices || !(how.dim > 0)) continue;
    nodes.set(id, { ...n, vertices: n.vertices.map((x, j) => (how.at.includes(j % how.dim) ? x * k : x)) });
  }
  return { ...xt, nodes };
}

// ---- edges and faces ---------------------------------------------------------------------------------------------------

function vertexPoint(xt, id) {
  const v = id ? xt.nodes.get(id) : null;
  const p = v ? xt.nodes.get(v.point)?.pvec : null;
  return finite(p) ? p : null;
}

function makeEdges(xt, geo, tol, note) {
  const cache = new Map();
  /** The points along the edge from its start vertex to its end vertex (the positive fin's direction), or null. */
  return (edgeId) => {
    if (cache.has(edgeId)) return cache.get(edgeId);
    let pts = null;
    const e = xt.nodes.get(edgeId);
    if (e) {
      const fins = chain(xt, e.fin, 'other', 64);
      const pos = fins.find((f) => f.sense === '+'), neg = fins.find((f) => f.sense === '-');
      const end = vertexPoint(xt, pos?.vertex), start = vertexPoint(xt, neg?.vertex);
      // a tolerant edge has no curve of its own: each fin carries one on its face's surface. The positive fin's runs with
      // the edge; when it cannot be followed the other fin's is tried
      const choices = e.curve ? [{ cid: e.curve, flip: false }]
        : [pos, ...fins.filter((x) => x !== pos)].filter((f) => f?.curve).map((f) => ({ cid: f.curve, flip: f.sense === '-' }));
      let node = null;
      for (const { cid, flip } of choices) {
        node = xt.nodes.get(cid);
        if (!node) continue;
        const c = geo.curve(cid);
        // the way the edge runs along the curve's own parameter
        let forward = node.name === 'TRIMMED_CURVE' ? xt.nodes.get(node.basis_curve)?.sense !== '-' : node.sense !== '-';
        if (flip) forward = !forward;
        let a = start, b = end;
        if (!a && !b && node.name === 'TRIMMED_CURVE') { a = node.point_1; b = node.point_2; if (flip) [a, b] = [b, a]; }
        if (c) pts = samplePoints(c, a, b, forward, tol, node);
        else if (a && b) pts = geo.alongBlend(cid, a, b, tol);
        if (pts) break;
      }
      if (!pts && start && end && len(sub(start, end)) > tol * 1e-3) { pts = [start, end]; note(node ? 'ccsw.note.curve_chord' : 'ccsw.note.edge_no_curve'); }
      else if (!pts) note('ccsw.note.edge_lost');
    }
    cache.set(edgeId, pts);
    return pts;
  };
}

function samplePoints(c, a, b, forward, tol, node) {
  const ring = !a || !b;                                                   // a closed edge with no vertices
  if (c.kind === 'line') return ring ? null : [a, b];
  if (c.kind === 'chart') {
    const total = c.range[1] - c.range[0], P = c.pts;
    if (ring) { const out = P.slice(); return forward ? out : out.reverse(); }
    let t0 = c.project(a), t1 = c.project(b);
    if (c.period) {
      const same = len(sub(a, b)) <= tol * 1e-3;
      if (forward) { let d = (((t1 - t0) % total) + total) % total; if (same || d < 1e-12 * total) d = same ? total : d; t1 = t0 + d; }
      else { let d = (((t0 - t1) % total) + total) % total; if (same || d < 1e-12 * total) d = same ? total : d; t1 = t0 - d; }
    }
    // the stored points between the two ends, in order
    const cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + len(sub(P[i], P[i - 1])));
    const inner = [];
    const lo = Math.min(t0, t1), hi = Math.max(t0, t1), eps = 1e-7 * total;
    for (let turn = c.period ? -2 : 0; turn <= (c.period ? 2 : 0); turn++) {
      for (let i = 0; i < P.length - (c.period ? 1 : 0); i++) { const t = cum[i] + turn * total; if (t > lo + eps && t < hi - eps) inner.push([t, P[i]]); }
    }
    inner.sort((x, y) => (t1 >= t0 ? x[0] - y[0] : y[0] - x[0]));
    const out = [a];
    for (const [, p] of inner) if (len(sub(p, out[out.length - 1])) > tol * 1e-3) out.push(p);
    if (out.length > 1 && len(sub(out[out.length - 1], b)) <= tol * 1e-3) out.pop();
    out.push(b);
    return out;
  }
  const range = c.range;
  if (ring) {
    if (!range) return null;
    const p = c.at(range[0]);
    const pts = edgePoints(c.kind === 'bspline' ? { ...c, period: 0 } : c, p, p, forward, tol);
    return pts.length > 2 ? pts : null;
  }
  const pts = edgePoints(c, a, b, forward, tol);
  return pts.length >= 2 ? pts : null;
}

/** A face's loop: its fins' edges strung together in the order of the fin ring. */
function loopPoints(xt, loop, edgeAt) {
  const first = loop.fin;
  const fins = chain(xt, first, 'forward', 20000);
  const out = [];
  const used = new Map();
  let seam2 = -1;
  for (const f of fins) {
    if (!f.edge) continue;                                                   // an isolated vertex
    const pts = edgeAt(f.edge);
    if (!pts) continue;
    if (used.has(f.edge) && seam2 < 0) seam2 = Math.max(0, out.length - 1);
    used.set(f.edge, true);
    const run = f.sense === '-' ? pts.slice().reverse() : pts;
    for (let k = 0; k < run.length - 1; k++) out.push(run[k]);
    // the last point is the next fin's first; it is kept only when the next one starts somewhere else
    const next = xt.nodes.get(f.forward);
    const nextPts = next?.edge ? edgeAt(next.edge) : null;
    const head = nextPts ? (next.sense === '-' ? nextPts[nextPts.length - 1] : nextPts[0]) : null;
    const tail = run[run.length - 1];
    if (!head || len(sub(head, tail)) > 1e-4) out.push(tail);
  }
  return { pts: out, seam2 };
}

/** A surface of revolution that is a whole closed face (no loops): its domain is all the way round, between the two places
 *  its profile meets the axis. cc-step knows the domain of a spline patch, so the surface is shown to it as one. */
function wholeSpun(S, n) {
  const a = n.start_param, b = n.end_param;
  if (!(Number.isFinite(a) && Number.isFinite(b) && a !== b)) return S;
  const side = { length: 12 };
  return { ...S, kind: 'bspline', ru: [0, TAU], rv: [Math.min(a, b), Math.max(a, b)], P: { length: 12, 0: side } };
}

/** Two boundaries that each run all the way round are joined by cc-step along a seam from the first point of one to the
 *  other. When that point is the foot of a straight edge along the surface, the seam lies on the edge and the face folds. So
 *  each such loop is turned to start where it comes nearest the other, in the middle of that stretch. */
function seamStarts(S, loops) {
  const P = S.periodU;
  const round = [];
  for (const l of loops) {
    if (l.seam2 >= 0 || l.pts.length < 4) continue;
    const uv = l.pts.map((p) => S.project(p));
    let total = 0;
    for (let i = 0; i < uv.length; i++) { const d = uv[(i + 1) % uv.length][0] - uv[i][0]; total += d - Math.round(d / P) * P; }
    if (Math.abs(Math.round(total / P)) === 1) round.push({ l, v: uv.map((q) => q[1]) });
  }
  if (round.length !== 2) return;
  const mean = (r) => r.v.reduce((a, b) => a + b, 0) / r.v.length;
  for (const [me, other] of [[round[0], round[1]], [round[1], round[0]]]) {
    const up = mean(other) > mean(me);
    const edge = up ? Math.max(...me.v) : Math.min(...me.v);
    const n = me.v.length, span = Math.max(...me.v) - Math.min(...me.v);
    const near = (i) => Math.abs(me.v[i] - edge) <= Math.max(span * 1e-3, 1e-9);
    // the longest run of points on that side, and its middle
    let best = -1, length = 0;
    for (let i = 0; i < n; i++) {
      if (!near(i) || near((i - 1 + n) % n)) continue;
      let k = 1;
      while (k < n && near((i + k) % n)) k++;
      if (k > length) { length = k; best = (i + (k >> 1)) % n; }
    }
    if (best > 0) me.l.pts = [...me.l.pts.slice(best), ...me.l.pts.slice(0, best)];
  }
}

const areaOf = (r) => r.tris.reduce((sum, [a, b, c]) => sum + len(cross(sub(r.pos[b], r.pos[a]), sub(r.pos[c], r.pos[a]))) / 2, 0);

/** A face's elementary surface as plain numbers (what PartCraft keeps with an imported body), or null. */
function exactSurf(n, k) {
  if (!n) return null;
  const P = (p) => mul(p, k);
  if (n.name === 'PLANE') return { type: 'plane', n: norm(n.normal), o: P(n.pvec) };
  if (n.name === 'CYLINDER' && n.radius > 0) return { type: 'cylinder', o: P(n.pvec), d: norm(n.axis), r: n.radius * k };
  if (n.name === 'SPHERE' && n.radius > 0) return { type: 'sphere', c: P(n.centre), r: n.radius * k };
  if (n.name === 'TORUS' && n.major_radius > 0 && n.minor_radius > 0) return { type: 'torus', c: P(n.centre), d: norm(n.axis), R: n.major_radius * k, r: n.minor_radius * k };
  if (n.name === 'CONE' && Math.abs(n.cos_half_angle) > 1e-9) {
    const g = n.sin_half_angle / n.cos_half_angle;
    if (!(Math.abs(g) > 1e-12)) return null;
    const z = norm(n.axis), apex = add(n.pvec, mul(z, -n.radius / g));
    return { type: 'cone', o: P(apex), d: g > 0 ? z : mul(z, -1), k: Math.abs(g) };
  }
  return null;
}

/** The box of the model's vertices and circles: what the tolerance is measured against. */
function modelSize(xt) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let n = 0;
  const see = (p) => { n++; for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } };
  for (const node of xt.nodes.values()) {
    if (node.name === 'VERTEX') { const p = vertexPoint(xt, node.i); if (p) see(p); }
    if (node.name === 'EDGE' && node.curve) {
      const c = xt.nodes.get(node.curve);
      if (c?.name === 'CIRCLE') for (let k = 0; k < 3; k++) for (const s of [c.radius, -c.radius]) { const p = [...c.centre]; p[k] += s; see(p); }
    }
    if (node.name === 'SPHERE') for (let k = 0; k < 3; k++) for (const s of [node.radius, -node.radius]) { const p = [...node.centre]; p[k] += s; see(p); }
  }
  const size = n > 1 ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
  return size > 0 && size < 1e9 ? size : 100;
}

const BODY_KINDS = { 1: 'solid', 2: 'wire', 3: 'sheet', 6: 'general' };

export function xtBodies(raw, options = {}) {
  // a node can lack what its kind should have (a file can say so): whatever that trips over is said to be damage
  try { return bodiesOf(raw, options); } catch (e) { if (e instanceof SwError) throw e; throw new SwError('ccsw.err.damaged', {}); }
}

function bodiesOf(raw, { tol = null, deadline = Date.now() + 120000 }) {
  const xt = inMillimeters(raw, 1000);                                      // the files' unit is the meter
  const size = modelSize(xt);
  if (tol === null) tol = Math.max(size * 4e-4, 1e-4);
  const notes = new Map();
  const note = (k) => notes.set(k, (notes.get(k) || 0) + 1);
  const geo = makeGeometry(xt, size * 2, tol, deadline);
  const edgeAt = makeEdges(xt, geo, tol, note);
  // each face's body through its shell and region
  const byBody = new Map();
  let faceCount = 0;
  for (const n of xt.nodes.values()) {
    if (n.name !== 'FACE') continue;
    const shell = xt.nodes.get(n.shell) || xt.nodes.get(n.front_shell);
    const region = xt.nodes.get(shell?.region);
    const bodyId = region?.body || shell?.body || 0;
    if (!byBody.has(bodyId)) byBody.set(bodyId, []);
    byBody.get(bodyId).push(n);
    if (++faceCount > MAX_FACES) throw new SwError('ccsw.err.too_many_faces', { max: MAX_FACES });
  }
  const bodies = [];
  let faces = 0, failed = 0, triangles = 0;
  for (const [bodyId, list] of byBody) {
    const b = xt.nodes.get(bodyId);
    const body = { kind: BODY_KINDS[b?.body_type] || 'general', positions: [], indices: [], surfs: [], triFace: [], faceInfo: [], faces: 0, failed: 0, failedKinds: {} };
    for (const face of list) {
      if (Date.now() > deadline) throw new SwError('ccsw.err.too_slow', {});
      body.faces++; faces++;
      const snode = xt.nodes.get(face.surface);
      const loops = [];
      for (const loop of chain(xt, face.loop, 'next', 20000)) {
        if (Date.now() > deadline) throw new SwError('ccsw.err.too_slow', {});
        const lp = loopPoints(xt, loop, edgeAt);
        if (lp.pts.length >= 2) loops.push({ pts: lp.pts, outer: false, dir: 1, seam2: lp.seam2 });
      }
      let r = null, s = null;
      if (snode && loops.reduce((a, l) => a + l.pts.length, 0) <= MAX_FACE_POINTS) {
        s = geo.surface(face.surface);
        if (s) {
          // the face normal runs with the surface's natural one when the two sense flags agree
          const same = (face.sense === snode.sense) !== s.flip;
          const S = !loops.length && s.S.kind === 'revolution' ? wholeSpun(s.S, snode) : s.S;
          if (loops.length > 1 && S.periodU) seamStarts(S, loops);
          // `same` is already against S.at's own du × dv (s.flip carries a swapped B-spline); since FX.622 the tessellator turns a swapped
          // surface's sense itself, so it is handed the sense against the file's surface, as a STEP face gives it
          const make = (rounds) => { try { return faceTriangles(S, loops, { sameSense: same !== !!S.swapped, tol, flipRounds: rounds }); } catch (e) { if (e instanceof SwError) throw e; return null; } };
          r = make(WALLS.has(s.S.kind) ? 600 : 12);
          // a long narrow face (a thread's flank) can keep triangles that cut across its turns after the usual flips: said
          // by the tessellator as coarse. It is made again with the flips run out, and the smaller result is kept
          if (r?.notes.includes('step.face_coarse') && !WALLS.has(s.S.kind)) {
            const again = make(600);
            if (again?.tris.length && areaOf(again) < areaOf(r)) r = again;
          }
        }
      }
      if (!r || !r.tris.length) {
        body.failed++; failed++;
        const why = snode ? snode.name : 'none';
        body.failedKinds[why] = (body.failedKinds[why] || 0) + 1;
        note(s ? 'ccsw.note.face_failed' : 'ccsw.note.face_surface');
        continue;
      }
      for (const code of r.notes) note(code);
      const base = body.positions.length / 3, fi = body.surfs.length;
      for (const p of r.pos) body.positions.push(p[0], p[1], p[2]);
      for (const t of r.tris) { body.indices.push(base + t[0], base + t[1], base + t[2]); body.triFace.push(fi); }
      body.surfs.push(exactSurf(snode, 1));
      body.faceInfo.push({ surface: snode.name, loops: loops.length, node: face.i });
      triangles += r.tris.length;
      if (triangles > MAX_TRIANGLES) throw new SwError('ccsw.err.too_many_triangles', { max: MAX_TRIANGLES });
    }
    bodies.push(body);
  }
  return { bodies, size, tol, notes, faces, failed };
}
