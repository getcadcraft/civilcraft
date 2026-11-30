/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * sbool.js — cc-nurbs (0.12 KRN.1 phase 3, session `krn-phase3a`): the SURFACE BOOLEAN — a Boolean of two solids with topology
 * where at least one face is free-form (or a pair of analytic faces has no closed form here). Faces stay exact (each result face
 * lies on an input face's own surface); the new edges are marched intersection curves (ssi.js): an edge between two analytic
 * faces is put back on its closed form where analytic.js has one, any other is a fitted cubic B-spline with its measured distance
 * from both surfaces. No triangles anywhere in a decision about geometry. DOM-free; written from the plain definitions.
 *
 * Method.
 *   1. Curves. Every pair of faces (one of each solid) whose patches' boxes meet is intersected patch against patch (ssi.intersect).
 *   2. Vertices. A curve is cut where it crosses the boundary of either face. The crossing is first found in the face's (u, v)
 *      (the curve's own parameters against the face's loops as polylines), then SOLVED: the point of the boundary edge's exact curve
 *      on the other face's surface (Newton, 3 equations: edge parameter and the surface's (u, v)). So a vertex is a point of an
 *      input edge on an input surface, the same point whichever curve arrives at it. An edge that only touches the surface
 *      (EDGE_SIN) or a crossing at an input vertex is refused.
 *   3. Pieces. A piece of a curve between two vertices (or a whole closed curve) is kept when its middle is inside both faces
 *      (point in face: the nearest boundary point in the patch's (u, v), and the side of the boundary there; no outer loop needed).
 *   4. Which side is kept. At the middle of a piece on face f of solid k, the direction to the left of the edge (seen from outside
 *      k) points into the other solid or out of it by the other face's outward normal there: no ray. The piece runs with the kept
 *      region on its left. An input edge is cut at its vertices; along it inside and outside alternate, and each crossing says which
 *      way it goes (the edge's direction against the pierced face's outward normal): two crossings in a row the same way are
 *      impossible and are refused (`edge_parity`: a missed or doubled intersection is caught here, not built into a solid). Edges
 *      no curve touches take their side from their neighbours through shared vertices; a part of a solid nothing touches at all is
 *      decided by rays against the other solid's exact surfaces (closed form for an analytic face, Newton for a free-form one).
 *   5. Loops and faces. On each face the kept directed pieces chain into loops by their vertices. Loops of one face are grouped
 *      into result faces in the patch's (u, v): for two loops, the straight segment between their nearest points leaves each of
 *      them into the region or not, and the first loop it crosses on the way bounds the same region.
 *   6. Check. Every edge used once each way, loops closed, Euler–Poincaré (brep.check); else refused (`topology`).
 *
 * Refused (analytic.Refuse): everything ssi.js refuses (`tangent`, `ssi_unresolved`, `ssi_step`, `ssi_long`), `tangent` (an edge
 * touching a face), `degenerate` (a crossing at an input vertex, two crossings in one place, a piece too short), `sliver` (a piece's
 * middle on a boundary), `edge_parity`, `open_piece` (a kept piece that ends inside a face), `classify` (the rays do not agree),
 * `topology`, `seam` (a free-form result face whose patch is closed and whose loop goes round it), `face_shape`, `no_cut` and
 * `same_surface` are never returned: two solids whose faces coincide show as `tangent`.
 *
 *   boolean({ brep, items }, { brep, items }, op, { tol, edgeTol }) → { brep, items: [{ surface, trim }], from: [{ solid, face }],
 *       same: [bool], stats: { pairs, curves, pieces, fitted, exactEdges, dev (the largest fitted edge's measured distance), rays } }
 *       | { empty: true }
 */
import * as S from './surface.js';
import * as C from './curve.js';
import * as T from './trim.js';
import * as V from './vec.js';
import * as A from './analytic.js';
import * as BR from './brep.js';
import * as X from './ssi.js';
import * as FF from './freeform.js';

export const EDGE_SIN = 1e-5;
const refuse = A.refuse;
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];

function faceOf(k, i, brep, items) {
  const f = brep.faces[i], surface = items[i].surface, W = X.wrap(surface), g = A.recognise(surface), b = S.bbox(surface);
  const mid = X.evalAt(W, (W.du[0] + W.du[1]) / 2, (W.dv[0] + W.dv[1]) / 2);
  // `out` here is against the PATCH's own normal Su × Sv (the topology's is against the record's natural normal: a patch may run the other way)
  const rec0 = brep.surfaces[f.s], sg = rec0.kind === 'nurbs' ? 1 : (V.dot(V.cross(mid.Su, mid.Sv), A.normalAt(rec0, mid.P)) < 0 ? -1 : 1);
  return { k, i, f, out: f.out * sg, fout: f.out, surface, W, rec: rec0, arec: g.rec || null, map: g.rec && g.map ? g.map : null, box: [...b.min, ...b.max],
    su: Math.max(1e-12, V.len(mid.Su)), sv: Math.max(1e-12, V.len(mid.Sv)), Tu: W.cu ? W.du[1] - W.du[0] : 0, Tv: W.cv ? W.dv[1] - W.dv[0] : 0, polys: null, pieces: [] };
}
const near = (x, ref, T) => (T ? x + T * Math.round((ref - x) / T) : x);
/** The (u, v) of a point on the face's patch, in the turn nearest the reference. */
function inv(F, p, ref) {
  let uv;
  if (F.map) { const ch = A.chart(F.arec, p); uv = A.chartToUV(F.map, F.arec, ch[0], ch[1]); }
  else { const g = ref || (() => { const c = S.closestPoint(F.surface, p); return c.uv || [c.u, c.v]; })(), r = X.nearest(F.W, p, g); uv = [r.u, r.v]; }
  return ref ? [near(uv[0], ref[0], F.Tu), near(uv[1], ref[1], F.Tv)] : uv;
}
const normalOut = (F, uv) => { const E = X.evalAt(F.W, uv[0], uv[1]); return V.mul(V.norm(V.cross(E.Su, E.Sv)), F.out); };

/** A run of an edge's curve as points in the face's (u, v), continuous: [{ uv, t }]. */
function runUV(F, c, t0, t1, ts, ref) {
  const at = FF.uvOn(F.surface, c, [Math.min(t0, t1), Math.max(t0, t1)]), out = [];
  let prev = ref;
  for (const t of ts) { const q = at(t); const uv = prev ? [near(q.u, prev[0], F.Tu), near(q.v, prev[1], F.Tv)] : [q.u, q.v]; out.push({ uv, t }); prev = uv; }
  return out;
}
const fineParams = (e, tol) => BR.sampleParams(e, tol);
/** A loop of directed edge pieces [{ c, t0, t1 (run from t0 to t1), tag }] as one closed polyline in (u, v): pts[i] → pts[i + 1]. */
function polyOf(F, segs, tol) {
  const pts = [];
  let ref = null;
  for (const s of segs) {
    const lo = Math.min(s.t0, s.t1), hi = Math.max(s.t0, s.t1);
    let ts = fineParams({ c: s.c, t: [lo, hi] }, tol);
    if (s.t0 > s.t1) ts = ts.slice().reverse();
    const run = runUV(F, s.c, s.t0, s.t1, ts, ref);
    for (let i = 0; i < run.length - 1; i++) pts.push({ uv: run[i].uv, t: run[i].t, seg: s });
    ref = run[run.length - 1].uv;
  }
  pts.push({ uv: ref, t: null, seg: null });   // the closing point: the first point again, moved by the loop's turns round a closed patch
  return pts;
}
function loopPolys(F, brep, tol) {
  if (F.polys) return F.polys;
  F.polys = F.f.loops.map((loop) => polyOf(F, loop.map((ce) => { const e = brep.edges[Math.abs(ce) - 1]; return ce > 0 ? { c: e.c, t0: e.t[0], t1: e.t[1], ce } : { c: e.c, t0: e.t[1], t1: e.t[0], ce }; }), tol));
  return F.polys;
}
/** The box of a polyline in (u, v) (kept on it). */
function bbOf(P) { if (!P.bb) { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of P) { b[0] = Math.min(b[0], q.uv[0]); b[1] = Math.min(b[1], q.uv[1]); b[2] = Math.max(b[2], q.uv[0]); b[3] = Math.max(b[3], q.uv[1]); } P.bb = b; } return P.bb; }
/** The whole turns round a closed patch by which a polyline (running in whatever turn its loop started in) reaches the box lo … hi. */
function shiftsTo(F, P, lo, hi) {
  const b = bbOf(P), ks = (T, mn, mx, a, c) => { if (!T) return [0]; const out = []; for (let k = Math.ceil((a - mx) / T - 1e-9); k <= Math.floor((c - mn) / T + 1e-9); k++) out.push(k * T); return out; };
  const out = [];
  for (const a of ks(F.Tu, b[0], b[2], lo[0], hi[0])) for (const c of ks(F.Tv, b[1], b[3], lo[1], hi[1])) out.push([a, c]);
  return out;
}

/** Is a direction w at the polyline's point i on the left of the loop there (the corner rule when i is a corner)? */
function leftAt(P, i, frac, w) {
  const n = P.length - 1, d1 = (j) => { const a = P[j].uv, b = P[j + 1].uv; return [b[0] - a[0], b[1] - a[1]]; };
  if (frac > 1e-9 && frac < 1 - 1e-9) return cross2(d1(i), w) > 0;
  const j = frac <= 1e-9 ? i : (i + 1) % n, din = d1((j - 1 + n) % n), dout = d1(j % n), l1 = cross2(din, w) > 0, l2 = cross2(dout, w) > 0;
  return cross2(din, dout) >= 0 ? l1 && l2 : l1 || l2;
}
/** The nearest boundary point of the polylines to q (metric: the patch's own speeds): { d, li, i, frac, shift } or null. */
function nearestOn(F, polys, q) {
  let best = null;
  for (let li = 0; li < polys.length; li++) for (const sh of shiftsTo(F, polys[li], [q[0] - F.Tu, q[1] - F.Tv], [q[0] + F.Tu, q[1] + F.Tv])) {
    const P = polys[li], qu = (q[0] - sh[0]) * F.su, qv = (q[1] - sh[1]) * F.sv;
    for (let i = 0; i + 1 < P.length; i++) {
      const ax = P[i].uv[0] * F.su, ay = P[i].uv[1] * F.sv, bx = P[i + 1].uv[0] * F.su, by = P[i + 1].uv[1] * F.sv, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const fr = l2 > 0 ? Math.max(0, Math.min(1, ((qu - ax) * dx + (qv - ay) * dy) / l2)) : 0, d = Math.hypot(qu - ax - fr * dx, qv - ay - fr * dy);
      if (!best || d < best.d) best = { d, li, i, frac: fr, shift: sh };
    }
  }
  return best;
}
/** Point in face, in the patch's (u, v): { inside, d (the distance to the boundary, about model units) }. sign: the side of a loop the region is on. */
function inPolys(F, polys, q, sign) {
  if (!polys.length) return { inside: true, d: Infinity };
  const b = nearestOn(F, polys, q), P = polys[b.li], a = P[b.i].uv, c = P[b.i + 1].uv, g = [a[0] + (c[0] - a[0]) * b.frac + b.shift[0], a[1] + (c[1] - a[1]) * b.frac + b.shift[1]];
  const w = [(q[0] - g[0]) * F.su, (q[1] - g[1]) * F.sv], Ps = P.map((x) => ({ uv: [x.uv[0] * F.su, x.uv[1] * F.sv] }));
  return { inside: leftAt(Ps, b.i, b.frac, w) === (sign > 0), d: b.d };
}

// ------------------------------------------------------------------------------------------------ rays (only for what no curve touches)

const GRID = new WeakMap();
function gridOf(W) {
  if (GRID.has(W.s)) return GRID.get(W.s);
  const nu = Math.min(96, 6 * Math.max(1, W.s.cvs.length - W.s.degU)), nv = Math.min(96, 6 * Math.max(1, W.s.cvs[0].length - W.s.degV)), P = [];
  for (let i = 0; i <= nu; i++) { const row = []; for (let j = 0; j <= nv; j++) row.push(S.point(W.s, W.du[0] + (W.du[1] - W.du[0]) * i / nu, W.dv[0] + (W.dv[1] - W.dv[0]) * j / nv)); P.push(row); }
  const g = { nu, nv, P };
  GRID.set(W.s, g);
  return g;
}
/** Where the ray p + t·d (t > 0) meets the face's whole patch: [{ t, uv, graze }]. */
function rayPatch(F, p, d, size) {
  const out = [], W = F.W;
  const check = (t, uv) => { const E = X.evalAt(W, uv[0], uv[1]), q = V.add(p, V.mul(d, t)); if (V.dist(E.P, q) > 1e-7 * size) return; const n = V.norm(V.cross(E.Su, E.Sv)); if (!out.some((o) => Math.abs(o.t - t) <= 1e-7 * size)) out.push({ t, uv, graze: Math.abs(V.dot(n, d)) < 1e-3 }); };
  if (F.rec.kind !== 'nurbs') {
    for (const h of A.rayHits(F.rec, p, d)) { if (!(h.t > 1e-9 * size)) continue; const q = V.add(p, V.mul(d, h.t)), ch = A.chart(F.arec, q), uv = A.chartToUV(F.map, F.arec, ch[0], ch[1]); if (h.graze) out.push({ t: h.t, uv, graze: true }); else check(h.t, uv); }
    return out;
  }
  const g = gridOf(W), tri = (a, b, c, ua, ub, uc) => {
    const e1 = V.sub(b, a), e2 = V.sub(c, a), h = V.cross(d, e2), det = V.dot(e1, h);
    if (Math.abs(det) < 1e-300) return;
    const s = V.sub(p, a), u = V.dot(s, h) / det, q = V.cross(s, e1), v = V.dot(d, q) / det, t = V.dot(e2, q) / det;
    if (u < -0.05 || v < -0.05 || u + v > 1.05 || !(t > 0)) return;
    // Newton from the triangle's hit: S(u, v) = p + t·d
    let uv = [ua[0] + u * (ub[0] - ua[0]) + v * (uc[0] - ua[0]), ua[1] + u * (ub[1] - ua[1]) + v * (uc[1] - ua[1])], tt = t;
    for (let i = 0; i < 12; i++) {
      const E = X.evalAt(W, uv[0], uv[1]), r = V.sub(E.P, V.add(p, V.mul(d, tt)));
      if (V.len(r) <= 1e-11 * size) break;
      const x = V.solve([0, 1, 2].map((k) => [E.Su[k], E.Sv[k], -d[k]]), [[-r[0]], [-r[1]], [-r[2]]]);
      if (!x) return;
      uv = [uv[0] + x[0][0], uv[1] + x[1][0]]; tt += x[2][0];
    }
    if (X.inDomain(W, uv[0], uv[1]).some((x, k) => Math.abs(x - uv[k]) > 1e-9) || !(tt > 1e-9 * size)) return;
    check(tt, uv);
  };
  for (let i = 0; i < g.nu; i++) for (let j = 0; j < g.nv; j++) {
    const u0 = W.du[0] + (W.du[1] - W.du[0]) * i / g.nu, u1 = W.du[0] + (W.du[1] - W.du[0]) * (i + 1) / g.nu, v0 = W.dv[0] + (W.dv[1] - W.dv[0]) * j / g.nv, v1 = W.dv[0] + (W.dv[1] - W.dv[0]) * (j + 1) / g.nv;
    tri(g.P[i][j], g.P[i + 1][j], g.P[i + 1][j + 1], [u0, v0], [u1, v0], [u1, v1]); tri(g.P[i][j], g.P[i + 1][j + 1], g.P[i][j + 1], [u0, v0], [u1, v1], [u0, v1]);
  }
  return out;
}
const DIRS = [[0.5281, 0.3117, 0.7899], [-0.6713, 0.4409, 0.5959], [0.2087, -0.8911, 0.4031], [0.7127, 0.6211, -0.3257], [-0.3719, -0.5477, -0.7495], [0.0933, 0.7391, -0.6671], [-0.8419, -0.1873, 0.5061]].map(V.norm);

export function boolean(sa, sb, op, { tol = 0.05, edgeTol = X.EDGE_TOL } = {}) {
  const SO = [sa, sb], faces = SO.map((s, k) => s.brep.faces.map((_, i) => faceOf(k, i, s.brep, s.items)));
  let size = 0;
  for (const F of [...faces[0], ...faces[1]]) size = Math.max(size, F.W.size);
  const eps = 1e-9 * size, ptol = 1e-4 * size, margin = 1e-7 * size, keepIn = [op === 'intersect', op !== 'union'], flip = [false, op === 'subtract'];
  const stats = { pairs: 0, curves: 0, pieces: 0, fitted: 0, exactEdges: 0, dev: 0, rays: 0 };
  const polys = (F) => loopPolys(F, SO[F.k].brep, ptol);
  const inFace = (F, uv) => inPolys(F, polys(F), uv, F.out);

  function inSolid(k, p) {
    const votes = [];
    for (const d of DIRS) {
      let n = 0, bad = false;
      for (const G of faces[k]) {
        for (const h of rayPatch(G, p, d, size)) { if (h.graze) { bad = true; break; } const r = inFace(G, h.uv); if (r.d < 1e-5 * size) { bad = true; break; } if (r.inside) n++; }
        if (bad) break;
      }
      stats.rays++;
      if (!bad) votes.push(n % 2 === 1);
      if (votes.length === 3) break;
    }
    if (votes.length < 3 || votes.some((v) => v !== votes[0])) refuse('classify', { p });
    return votes[0];
  }

  // ---- result vertices and edges
  const VP = [], EN = [];   // new vertex points; new edges { c, t, v }
  const vOld = [new Map(), new Map()];
  const oldV = (k, v) => { let i = vOld[k].get(v); if (i === undefined) { i = VP.length; VP.push(SO[k].brep.vertices[v].slice()); vOld[k].set(v, i); } return i; };
  const cuts = SO.map((s) => s.brep.edges.map(() => []));   // per input edge: [{ t, v, out (the edge leaves the other solid there) }]
  const speed = (e) => A.cscale(e.c);
  /** The vertex where the edge ei of solid k pierces the face G of the other solid, near edge parameter t and (u, v) on G. */
  function pierce(k, ei, G, t, uv) {
    const e = SO[k].brep.edges[ei];
    for (let i = 0; i < 20; i++) {
      const p = A.cpoint(e.c, t), E = X.evalAt(G.W, uv[0], uv[1]), r = V.sub(p, E.P);
      if (V.len(r) <= 2e-12 * size + 1e-13) break;
      const d = A.cderiv(e.c, t), x = V.solve([0, 1, 2].map((j) => [d[j], -E.Su[j], -E.Sv[j]]), [[-r[0]], [-r[1]], [-r[2]]]);
      if (!x) refuse('tangent', { at: 'edge_face' });
      t += x[0][0]; uv = [uv[0] + x[1][0], uv[1] + x[2][0]];
      if (i === 19) return null;
    }
    const p = A.cpoint(e.c, t), d = A.cderiv(e.c, t), n = normalOut(G, uv), sin = V.dot(V.norm(d), n);
    if (Math.abs(sin) < EDGE_SIN) refuse('tangent', { at: 'edge_face', p });
    const span = speed(e);
    if (t < e.t[0] - 1e-9 || t > e.t[1] + 1e-9) return null;
    if ((t - e.t[0]) * span < 100 * margin || (e.t[1] - t) * span < 100 * margin) refuse('degenerate', { at: 'vertex_on_face', p });
    let c = cuts[k][ei].find((x) => x.G === G && Math.abs(x.t - t) * span < 100 * margin);
    if (!c) {
      if (cuts[k][ei].some((x) => Math.abs(x.t - t) * span < 100 * margin)) refuse('degenerate', { at: 'edge_on_edge', p });
      c = { t, v: VP.length, out: sin > 0, G, uv, p };
      VP.push(p); cuts[k][ei].push(c);
    }
    return c;
  }

  // ---- 1–3: curves, vertices, pieces
  for (const Fa of faces[0]) for (const Fb of faces[1]) {
    if (!(Fa.box[0] <= Fb.box[3] + eps && Fb.box[0] <= Fa.box[3] + eps && Fa.box[1] <= Fb.box[4] + eps && Fb.box[1] <= Fa.box[4] + eps && Fa.box[2] <= Fb.box[5] + eps && Fb.box[2] <= Fa.box[5] + eps)) continue;
    stats.pairs++;
    const ss = X.intersect(Fa.surface, Fb.surface);
    for (const cv of ss.curves) {
      stats.curves++;
      const pts = cv.pts, n = pts.length, segN = cv.closed ? n : n - 1, at = (i) => pts[i % n];
      // crossings of the curve with the boundary of either face: [{ s (the curve's own parameter: point index + fraction), cut }]
      const xs = [];
      for (const [F, key, G, gkey] of [[Fa, 'a', Fb, 'b'], [Fb, 'b', Fa, 'a']]) {
        const PL = polys(F), cand = [], cb = [Infinity, Infinity, -Infinity, -Infinity];
        for (const q of pts) { cb[0] = Math.min(cb[0], q[key][0]); cb[1] = Math.min(cb[1], q[key][1]); cb[2] = Math.max(cb[2], q[key][0]); cb[3] = Math.max(cb[3], q[key][1]); }
        const pad = [0.05 * (F.W.du[1] - F.W.du[0]) + F.Tu, 0.05 * (F.W.dv[1] - F.W.dv[0]) + F.Tv];
        for (let li = 0; li < PL.length; li++) for (const sh of shiftsTo(F, PL[li], [cb[0] - pad[0], cb[1] - pad[1]], [cb[2] + pad[0], cb[3] + pad[1]])) {
          const P = PL[li];
          for (let j = 0; j < segN; j++) {
            const a = at(j)[key], b = at(j + 1)[key], bq = cv.closed && j + 1 === n ? [near(b[0], a[0], F.Tu), near(b[1], a[1], F.Tv)] : b;
            const ax = a[0] - sh[0], ay = a[1] - sh[1], dx = bq[0] - a[0], dy = bq[1] - a[1];
            for (let i = 0; i + 1 < P.length; i++) {
              const c = P[i].uv, e = P[i + 1].uv, ex = e[0] - c[0], ey = e[1] - c[1], den = dx * ey - dy * ex;
              if (Math.abs(den) < 1e-300) continue;
              const s = ((c[0] - ax) * ey - (c[1] - ay) * ex) / den, r = ((c[0] - ax) * dy - (c[1] - ay) * dx) / den;
              // the curve's first and last step also count a little beyond their end (a curve that ends ON the patch's boundary)
              const lo = !cv.closed && j === 0 ? -0.02 : 0, hi = !cv.closed && j === segN - 1 ? 1.02 : 1;
              if (s < lo || s > hi || r < -1e-9 || r > 1 + 1e-9) continue;
              const sg = P[i].seg, tn = P[i + 1].t === null || P[i + 1].seg !== sg ? sg.t1 : P[i + 1].t;
              cand.push({ s: j + s, ce: sg.ce, t: P[i].t + (tn - P[i].t) * r, j });
            }
          }
        }
        for (const q of cand) {
          const A0 = at(q.j)[gkey], B0 = at(q.j + 1)[gkey], fr = Math.max(0, Math.min(1, q.s - q.j)), guess = [A0[0] + (near(B0[0], A0[0], G.Tu) - A0[0]) * fr, A0[1] + (near(B0[1], A0[1], G.Tv) - A0[1]) * fr];
          const c = pierce(F.k, Math.abs(q.ce) - 1, G, q.t, guess);
          if (!c) continue;
          // where on the curve: the foot of the vertex on the curve's polyline near the candidate
          let best = null;
          for (let j = Math.max(0, q.j - 2); j <= Math.min(segN - 1, q.j + 2); j++) { const a = at(j).p, b = at(j + 1).p, ab = V.sub(b, a), l2 = V.dot(ab, ab), f = l2 > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(c.p, a), ab) / l2)) : 0, d = V.dist(c.p, V.add(a, V.mul(ab, f))); if (!best || d < best.d) best = { d, s: j + f }; }
          if (!xs.some((x) => x.cut === c)) xs.push({ s: best.s, cut: c });
        }
      }
      xs.sort((p, q) => p.s - q.s);
      for (let i = 1; i < xs.length; i++) if (V.dist(xs[i].cut.p, xs[i - 1].cut.p) < 100 * margin) refuse('degenerate', { at: 'vertices', p: xs[i].cut.p });
      // the pieces between crossings
      const spans = [];
      if (!xs.length) spans.push({ s0: 0, s1: segN, v0: null, v1: null, whole: true });
      else {
        if (!cv.closed) { if (xs[0].s > 1e-6) spans.push({ s0: 0, s1: xs[0].s, v0: null, v1: xs[0].cut }); if (xs[xs.length - 1].s < segN - 1e-6) spans.push({ s0: xs[xs.length - 1].s, s1: segN, v0: xs[xs.length - 1].cut, v1: null }); }
        else spans.push({ s0: xs[xs.length - 1].s, s1: xs[0].s + n, v0: xs[xs.length - 1].cut, v1: xs[0].cut });
        for (let i = 0; i + 1 < xs.length; i++) spans.push({ s0: xs[i].s, s1: xs[i + 1].s, v0: xs[i].cut, v1: xs[i + 1].cut });
      }
      const exactAt = (s) => {   // the curve's own point at parameter s (between two marched points: corrected onto both surfaces)
        const j = Math.floor(s), f = s - j, P = at(j), Q = at(j + 1);
        if (f < 1e-9) return P;
        const qa = [near(Q.a[0], P.a[0], Fa.Tu), near(Q.a[1], P.a[1], Fa.Tv)], qb = [near(Q.b[0], P.b[0], Fb.Tu), near(Q.b[1], P.b[1], Fb.Tv)];
        const r = X.pointOn(Fa.W, Fb.W, { a: [P.a[0] + (qa[0] - P.a[0]) * f, P.a[1] + (qa[1] - P.a[1]) * f], b: [P.b[0] + (qb[0] - P.b[0]) * f, P.b[1] + (qb[1] - P.b[1]) * f] }, V.lerp(P.p, Q.p, f), V.norm(V.sub(Q.p, P.p)));
        if (!r) refuse('ssi_step', { at: 'piece' });
        return r;
      };
      for (const sp of spans) {
        if (!(sp.s1 - sp.s0 > 1e-9)) continue;
        const m = exactAt((sp.s0 + sp.s1) / 2), ia = inFace(Fa, m.a), ib = inFace(Fb, m.b);
        if (Math.min(ia.d, ib.d) < 10 * margin) refuse('sliver', { p: m.p });
        if (!ia.inside || !ib.inside) continue;
        if (!sp.whole && (!sp.v0 || !sp.v1)) refuse('open_piece', { p: m.p });
        if (sp.whole && !cv.closed) refuse('open_piece', { p: m.p });
        // the piece's points: its vertices and the marched points between them (none closer to a vertex than a thousandth of the piece)
        const mk = (p, ref, T0) => { const a = X.nearest(Fa.W, p, ref.a), b = X.nearest(Fb.W, p, ref.b), n1 = V.cross(a.E.Su, a.E.Sv), n2 = V.cross(b.E.Su, b.E.Sv), t = V.norm(V.cross(n1, n2)); return { p, a: [a.u, a.v], b: [b.u, b.v], T: V.dot(t, T0) < 0 ? V.mul(t, -1) : t }; };
        const inner = [];
        for (let j = Math.ceil(sp.s0 + 1e-9); j <= Math.floor(sp.s1 - 1e-9); j++) inner.push(at(j));
        let P;
        if (sp.whole) P = pts.slice();
        else {
          const len = V.dist(sp.v0.p, sp.v1.p) + inner.reduce((x, q, i) => x + (i ? V.dist(q.p, inner[i - 1].p) : 0), 0), keep = inner.filter((q) => V.dist(q.p, sp.v0.p) > 1e-3 * len && V.dist(q.p, sp.v1.p) > 1e-3 * len);
          const r0 = keep[0] || m, r1 = keep[keep.length - 1] || m;
          if (V.dist(sp.v0.p, sp.v1.p) < 1000 * margin && !keep.length) refuse('degenerate', { at: 'short_piece', p: m.p });
          P = [mk(sp.v0.p, r0, r0.T || V.sub(sp.v1.p, sp.v0.p)), ...(keep.length ? keep : [{ p: m.p, a: m.a, b: m.b, T: mk(m.p, m, V.sub(sp.v1.p, sp.v0.p)).T }]), mk(sp.v1.p, r1, r1.T || V.sub(sp.v1.p, sp.v0.p))];
        }
        // the edge: its closed form when both faces are analytic and analytic.js has the pair's curve through these points, else fitted
        let edge = null;
        const closed = !!sp.whole;
        if (Fa.rec.kind !== 'nurbs' && Fb.rec.kind !== 'nurbs') {
          const ex = BR.exactEdge(Fa.rec, Fb.rec, closed ? [...P.map((q) => q.p), P[0].p] : P.map((q) => q.p), eps, 1e-8 * size);
          if (ex) { const v0 = closed ? VP.push(A.cpoint(ex.c, ex.t[0])) - 1 : null; edge = { c: ex.c, t: ex.t, v: closed ? [v0, v0] : ex.rev ? [sp.v1.v, sp.v0.v] : [sp.v0.v, sp.v1.v] }; stats.exactEdges++; }
        }
        if (!edge) {
          const f = X.fit(Fa.W, Fb.W, P, { tol: edgeTol, closed });
          const v0 = closed ? VP.push(P[0].p.slice()) - 1 : null;
          edge = { c: A.bsplineCurve(f.curve, f.dev), t: C.domain(f.curve), v: closed ? [v0, v0] : [sp.v0.v, sp.v1.v] };
          stats.fitted++; stats.dev = Math.max(stats.dev, f.dev);
        }
        const ei = EN.length;
        EN.push(edge); stats.pieces++;
        // which way the piece runs on each face: the kept region on its left, seen from outside the result
        const tm = (edge.t[0] + edge.t[1]) / 2, pm = A.cpoint(edge.c, tm), D = A.cderiv(edge.c, tm), ua = inv(Fa, pm, m.a), ub = inv(Fb, pm, m.b), na = normalOut(Fa, ua), nb = normalOut(Fb, ub);
        const intoB = V.dot(V.cross(na, D), nb) < 0, intoA = V.dot(V.cross(nb, D), na) < 0;
        Fa.pieces.push({ e: ei, fwd: (intoB === keepIn[0]) !== flip[0], closed });
        Fb.pieces.push({ e: ei, fwd: (intoA === keepIn[1]) !== flip[1], closed });
      }
    }
  }

  // ---- 4: the input edges, cut at their vertices; inside / outside along them
  const kept = [[], []], vstat = [new Map(), new Map()];   // kept[k][ei] = [{ t0, t1, v0, v1 }] (result vertices) | null (not decided yet)
  const setV = (k, v, outside) => { const m = vstat[k]; if (m.has(v) && m.get(v) !== outside) refuse('edge_parity', { at: 'vertex' }); m.set(v, outside); };
  const parts = SO.map((s, k) => s.brep.edges.map((e, ei) => {
    const cs = cuts[k][ei].sort((p, q) => p.t - q.t);
    if (!cs.length) return null;
    for (let i = 1; i < cs.length; i++) if (cs[i].out === cs[i - 1].out) refuse('edge_parity', { at: 'edge', p: cs[i].p });
    const list = [];
    for (let j = 0; j <= cs.length; j++) list.push({ t0: j ? cs[j - 1].t : e.t[0], t1: j < cs.length ? cs[j].t : e.t[1], v0: j ? cs[j - 1].v : -1 - e.v[0], v1: j < cs.length ? cs[j].v : -1 - e.v[1], outside: j ? cs[j - 1].out : !cs[0].out });
    setV(k, e.v[0], list[0].outside); setV(k, e.v[1], list[list.length - 1].outside);
    return list;
  }));
  for (const k of [0, 1]) {
    const br = SO[k].brep, todo = br.edges.map((_, i) => i).filter((i) => !parts[k][i]);
    for (let moved = true; moved;) {
      moved = false;
      for (const i of todo) { const e = br.edges[i], a = vstat[k].get(e.v[0]), b = vstat[k].get(e.v[1]); if (a !== undefined && b === undefined) { setV(k, e.v[1], a); moved = true; } else if (b !== undefined && a === undefined) { setV(k, e.v[0], b); moved = true; } else if (a !== undefined && b !== undefined && a !== b) refuse('edge_parity', { at: 'uncut_edge' }); }
      if (!moved) { const i = todo.find((x) => vstat[k].get(br.edges[x].v[0]) === undefined); if (i !== undefined) { const e = br.edges[i]; setV(k, e.v[0], !inSolid(1 - k, A.cpoint(e.c, (e.t[0] + e.t[1]) / 2))); moved = true; } }
    }
    br.edges.forEach((e, i) => {
      const list = parts[k][i] || [{ t0: e.t[0], t1: e.t[1], v0: -1 - e.v[0], v1: -1 - e.v[1], outside: vstat[k].get(e.v[0]) }];
      kept[k][i] = list.filter((x) => x.outside !== keepIn[k]).map((x) => { const v = (y) => (y < 0 ? oldV(k, -1 - y) : y), ne = { c: e.c, t: [x.t0, x.t1], v: [v(x.v0), v(x.v1)] }; EN.push(ne); return { e: EN.length - 1, t0: x.t0, t1: x.t1 }; });
    });
  }

  // ---- 5: loops and faces
  const out = { faces: [], from: [], same: [], surfaces: [] }, nurbsTrim = new Map();
  const addFace = (F, loops, same) => { out.faces.push({ s: out.surfaces.length, out: flip[F.k] ? -F.fout : F.fout, loops }); out.surfaces.push(F.rec.kind === 'nurbs' ? { kind: 'nurbs' } : { ...F.rec }); out.from.push({ solid: F.k, face: F.i }); out.same.push(same); return out.faces.length - 1; };
  for (const k of [0, 1]) for (const F of faces[k]) {
    const br = SO[k].brep, segs = [];   // directed kept pieces on this face: { e (result edge), fwd, a, b (result vertices) }
    let whole = F.pieces.length === 0;
    for (const loop of F.f.loops) for (const ce of loop) {
      const ei = Math.abs(ce) - 1, list = kept[k][ei], e = br.edges[ei];
      if (list.length !== 1 || list[0].t0 !== e.t[0] || list[0].t1 !== e.t[1]) whole = false;
      for (const x of list) segs.push({ e: x.e, fwd: (ce > 0) !== flip[k] });
    }
    for (const p of F.pieces) segs.push({ e: p.e, fwd: p.fwd });
    if (!F.f.loops.length && !F.pieces.length) { if ((!inSolid(1 - k, X.evalAt(F.W, (F.W.du[0] + F.W.du[1]) / 2, (F.W.dv[0] + F.W.dv[1]) / 2).P)) !== keepIn[k]) addFace(F, [], true); continue; }
    if (!segs.length) continue;
    for (const s of segs) { const e = EN[s.e]; s.a = s.fwd ? e.v[0] : e.v[1]; s.b = s.fwd ? e.v[1] : e.v[0]; }
    if (whole) {   // the face as it was: its loops in its own order
      const m = new Map(); for (const loop of F.f.loops) for (const ce of loop) m.set(ce, kept[k][Math.abs(ce) - 1][0].e);
      const loops = F.f.loops.map((loop) => { const L = loop.map((ce) => (ce > 0 ? 1 : -1) * (m.get(ce) + 1)); return flip[k] ? L.reverse().map((x) => -x) : L; });
      addFace(F, loops, true);
      continue;
    }
    const from = new Map();
    for (const s of segs) { if (from.has(s.a)) refuse('topology', { at: 'vertex_fan', face: F.i, solid: k }); from.set(s.a, s); }
    const loops = [], done = new Set();
    for (const s0 of segs) {
      if (done.has(s0)) continue;
      const L = [];
      let s = s0;
      for (let guard = 0; ; guard++) { if (!s || done.has(s) || guard > segs.length) refuse('topology', { at: 'open_loop', face: F.i, solid: k }); done.add(s); L.push(s); if (s.b === s0.a) break; s = from.get(s.b); }
      loops.push(L);
    }
    // group the loops into faces, in the patch's (u, v)
    const sign = flip[k] ? -F.out : F.out, P = loops.map((L) => polyOf(F, L.map((s) => { const e = EN[s.e]; return s.fwd ? { c: e.c, t0: e.t[0], t1: e.t[1] } : { c: e.c, t0: e.t[1], t1: e.t[0] }; }), ptol));
    const parent = loops.map((_, i) => i), find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const sc = (uv) => [uv[0] * F.su, uv[1] * F.sv];
    for (let i = 0; i < loops.length; i++) for (let j = i + 1; j < loops.length; j++) {
      // the nearest pair of points of the two loops (the second in any of its turns round a closed patch)
      let best = null;
      const bi = bbOf(P[i]);
      for (const sh of shiftsTo(F, P[j], [bi[0] - F.Tu, bi[1] - F.Tv], [bi[2] + F.Tu, bi[3] + F.Tv])) for (let a = 0; a + 1 < P[i].length; a++) { const p = sc(P[i][a].uv); for (let b = 0; b + 1 < P[j].length; b++) { const q = sc([P[j][b].uv[0] + sh[0], P[j][b].uv[1] + sh[1]]), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { d, a, b, sh, p, q }; } }
      const w = [best.q[0] - best.p[0], best.q[1] - best.p[1]];
      // what the segment between them crosses first from either end (any loop, any turn)
      let first = null, last = null;
      const pu = P[i][best.a].uv, qu = [P[j][best.b].uv[0] + best.sh[0], P[j][best.b].uv[1] + best.sh[1]], slo = [Math.min(pu[0], qu[0]), Math.min(pu[1], qu[1])], shi = [Math.max(pu[0], qu[0]), Math.max(pu[1], qu[1])];
      for (let l = 0; l < loops.length; l++) for (const sh of shiftsTo(F, P[l], slo, shi)) for (let c = 0; c + 1 < P[l].length; c++) {
        if ((l === i && sh[0] === 0 && sh[1] === 0 && (c === best.a || c + 1 === best.a || (best.a === 0 && c === P[l].length - 2))) || (l === j && sh[0] === best.sh[0] && sh[1] === best.sh[1] && (c === best.b || c + 1 === best.b || (best.b === 0 && c === P[l].length - 2)))) continue;
        const u0 = sc([P[l][c].uv[0] + sh[0], P[l][c].uv[1] + sh[1]]), u1 = sc([P[l][c + 1].uv[0] + sh[0], P[l][c + 1].uv[1] + sh[1]]), ex = u1[0] - u0[0], ey = u1[1] - u0[1], den = w[0] * ey - w[1] * ex;
        if (Math.abs(den) < 1e-300) continue;
        const s = ((u0[0] - best.p[0]) * ey - (u0[1] - best.p[1]) * ex) / den, r = ((u0[0] - best.p[0]) * w[1] - (u0[1] - best.p[1]) * w[0]) / den;
        if (s <= 1e-9 || s >= 1 - 1e-9 || r < 0 || r > 1) continue;
        if (!first || s < first.s) first = { s, l };
        if (!last || s > last.s) last = { s, l };
      }
      const Ps = (l) => P[l].map((x) => ({ uv: sc(x.uv) }));
      if (leftAt(Ps(i), best.a, 0, w) === (sign > 0)) parent[find(i)] = find(first ? first.l : j);
      if (leftAt(Ps(j), best.b, 0, [-w[0], -w[1]]) === (sign > 0)) parent[find(j)] = find(last ? last.l : i);
    }
    const groups = new Map();
    loops.forEach((L, i) => { const g = find(i); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); });
    for (const g of groups.values()) {
      const fi = addFace(F, g.map((i) => loops[i].map((s) => (s.fwd ? 1 : -1) * (s.e + 1))), false);
      if (F.rec.kind === 'nurbs') nurbsTrim.set(fi, { F, loops: g.map((i) => loops[i]) });
    }
  }
  if (!out.faces.length) return { empty: true };

  // ---- 6: the topology, checked; then the faces laid out (analytic faces by brep.toFaces, free-form ones on their own patch)
  const used = new Map(), vertices = [], vi = (v) => { let i = used.get(v); if (i === undefined) { i = vertices.length; vertices.push(VP[v]); used.set(v, i); } return i; };
  const eUsed = new Map(), edges = [];
  for (const f of out.faces) f.loops = f.loops.map((L) => L.map((ce) => { const e = Math.abs(ce) - 1; let i = eUsed.get(e); if (i === undefined) { i = edges.length; const x = EN[e]; edges.push({ c: x.c, t: [x.t[0], x.t[1]], v: [vi(x.v[0]), vi(x.v[1])] }); eUsed.set(e, i); } return (ce > 0 ? 1 : -1) * (i + 1); }));
  const brep = { v: 1, surfaces: out.surfaces, vertices, edges, faces: out.faces };
  const chk = BR.check(brep);
  if (!chk.ok) refuse('topology', { at: 'check', badEdges: chk.badEdges, openLoops: chk.openLoops, euler: chk.euler });
  const reuse = new Map();
  out.same.forEach((yes, i) => { if (yes) { const it = SO[out.from[i].solid].items[out.from[i].face]; reuse.set(i, { surface: it.surface, trim: it.trim || null }); } });
  for (const [fi, x] of nurbsTrim) {
    const F = x.F, sign = flip[F.k] ? -F.out : F.out;
    reuse.set(fi, FF.trimFor(F.surface, x.loops.map((L) => L.map((s) => ({ c: EN[s.e].c, t: EN[s.e].t, fwd: s.fwd }))), sign, tol));
  }
  const laid = BR.toFaces(brep, { tol, reuse });
  return { brep: laid.brep, items: laid.items, from: out.from, same: out.same, stats };
}
