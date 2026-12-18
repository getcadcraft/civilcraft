/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; the app words the report. */
/**
 * from3dm.js — cc-nurbs (MW.947): a .3dm model as read by cc-3dm (read3dm) turned into an exact Surfaces patch set: NURBS curves,
 * trimmed NURBS surfaces and solids, no triangles in between. DOM-free. Our own code from the plain definitions (knot insertion,
 * degree elevation, rational circle arcs, tensor products).
 *
 *   from3dm(model, G, { tol, maxSolidFaces }) → { doc, report }
 *     model = cc-3dm's read3dm(bytes) · G = cc-3dm's geom.js (curveAt, curveDomain, sampleCurve, curveOk, surfaceOk) ·
 *     tol = how close (mm) the trim polygons follow their curves
 *     doc = a patch set (doc.js), millimetres · report = { surfaces, trimmed, curves, solids, openBodies, unstitched, meshes,
 *       failed, hidden, mitered, other, truncated }
 *
 * Exactness: NURBS, planes, revolutions, sums, extrusions (walls and flat caps), lines, arcs, polylines and poly curves are
 * written as NURBS with the same points as the file's, keeping each parameter range so the file's (u, v) trim curves stay
 * valid (a rational arc runs through its angle at a different speed, so trim points are carried across by the same formula).
 * Only the trim loops themselves are polygons in (u, v), as everywhere in cc-nurbs (trim.js). Meshes are counted, not taken.
 */
import * as C from './curve.js';
import * as S from './surface.js';
import * as T from './trim.js';
import * as D from './doc.js';
import * as SO from './solid.js';
import * as V from './vec.js';

const lin = (t, a0, a1, b0, b1) => (a1 === a0 ? b0 : b0 + (t - a0) * (b1 - b0) / (a1 - a0));
const same = (t) => t;
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ------------------------------------------------------------------------------------------- curves (homogeneous control points)

/** One end of a B-spline made clamped: the end knot inserted up to multiplicity p, what lies before it dropped. */
function clampStart(p, U, P) {
  const a = U[p];
  if (U[0] === a) return [U, P];
  U = U.slice(); P = P.slice();
  for (;;) {
    let k = p; while (k + 1 < U.length && U[k + 1] === a) k++;
    let s = 0; for (let i = k; i >= 0 && U[i] === a; i--) s++;
    if (s >= p) return [[a, ...U.slice(k - p + 1)], P.slice(k - p)];
    const Q = P.slice(0, k - p + 1);
    for (let i = k - p + 1; i <= k - s; i++) {
      const al = (a - U[i]) / (U[i + p] - U[i]);
      Q.push(P[i].map((x, d) => al * x + (1 - al) * P[i - 1][d]));
    }
    for (let i = k - s; i < P.length; i++) Q.push(P[i]);
    U.splice(k + 1, 0, a); P = Q;
  }
}
function clamp(p, U, P) {
  const [U1, P1] = clampStart(p, U, P);
  const [U2, P2] = clampStart(p, U1.map((x) => -x).reverse(), P1.slice().reverse());
  return [U2.map((x) => -x || 0).reverse(), P2.slice().reverse()];
}
/** openNURBS knots (no end knots) → the full clamped vector and control points. */
const fullKnots = (p, K, P) => clamp(p, [K[0], ...K, K[K.length - 1]], P);

const toCurve = (h) => C.cleanCurve(C.fromH(h.deg, h.knots, h.P));
const fromCurve = (c) => ({ deg: c.deg, knots: c.knots.slice(), P: C.hcvs(c) });

/** A circular arc about `o` (radial vectors x, y of length r) from angle a0 to a1, over [t0, t1]; map(t) → the arc's parameter. */
function arcData(o, x, y, a0, a1, t0, t1) {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9));
  const th = (a1 - a0) / n, h = Math.cos(th / 2), dt = (t1 - t0) / n;
  const at = (a, k) => [0, 1, 2].map((d) => o[d] + (x[d] * Math.cos(a) + y[d] * Math.sin(a)) / k);
  const pts = [], knots = [t0, t0, t0];
  for (let i = 0; i < n; i++) {
    const s = a0 + th * i;
    if (!i) pts.push({ p: at(s, 1), w: 1 });
    pts.push({ p: at(s + th / 2, h), w: h }, { p: at(s + th, 1), w: 1 });
    const e = i === n - 1 ? t1 : t0 + dt * (i + 1);
    knots.push(e, e);
  }
  knots.push(t1);
  const map = (t) => {
    let i = Math.floor((t - t0) / dt); i = Math.min(n - 1, Math.max(0, i));
    const phi = Math.min(1, Math.max(0, (t - (t0 + dt * i)) / dt)) * Math.abs(th);
    const s0 = Math.sin(phi / 2), s1 = Math.sin((Math.abs(th) - phi) / 2);
    return t0 + dt * (i + s0 / (s0 + s1));
  };
  return { deg: 2, knots, pts, map };
}

/** A file curve as { deg, knots, P (homogeneous), map(file parameter) → NURBS parameter }, over the curve's own domain. */
function curveData(G, c) {
  const dom = G.curveDomain(c);
  switch (c.cls) {
    case 'nurbsCurve': {
      const size = c.dim + (c.rat ? 1 : 0), P = [];
      for (let i = 0; i < c.n; i++) {
        const q = c.cvs.subarray(i * size, i * size + size), w = c.rat ? q[c.dim] : 1;
        P.push([q[0], c.dim > 1 ? q[1] : 0, c.dim > 2 ? q[2] : 0, w]);
      }
      const [knots, Q] = fullKnots(c.order - 1, Array.from(c.knots), P);
      return { deg: c.order - 1, knots, P: Q, map: same };
    }
    case 'lineCurve': return { deg: 1, knots: [dom[0], dom[0], dom[1], dom[1]], P: [[...c.a, 1], [...c.b, 1]], map: same };
    case 'polylineCurve': {
      const n = c.pts.length;
      const up = c.t.length === n && c.t.every((t, i) => !i || t > c.t[i - 1]);
      const t = up ? c.t : c.pts.map((_, i) => lin(i, 0, n - 1, dom[0], dom[1] > dom[0] ? dom[1] : dom[0] + 1));
      return { deg: 1, knots: [t[0], ...t, t[n - 1]], P: c.pts.map((p) => [p[0], p[1], p[2], 1]), map: same };
    }
    case 'arcCurve': {
      const { o, x, y } = c.plane, r = c.radius;
      const a = arcData(o, V.mul(x, r), V.mul(y, r), c.angle[0], c.angle[1], dom[0], dom[1]);
      return { deg: 2, knots: a.knots, P: a.pts.map(({ p, w }) => [p[0] * w, p[1] * w, p[2] * w, w]), map: a.map };
    }
    case 'polyCurve': {
      const parts = c.segs.map((s, i) => {
        const d = curveData(G, s), sd = G.curveDomain(s), t0 = c.t[i], t1 = c.t[i + 1];
        const knots = d.knots.map((k) => lin(k, sd[0], sd[1], t0, t1));
        for (let k = 0; k <= d.deg; k++) { knots[k] = t0; knots[knots.length - 1 - k] = t1; }
        return { d: { deg: d.deg, knots, P: d.P }, map: (t) => lin(d.map(lin(t, t0, t1, sd[0], sd[1])), sd[0], sd[1], t0, t1) };
      });
      const deg = Math.max(...parts.map((x) => x.d.deg));
      let knots = null, P = null;
      for (const { d } of parts) {
        const e = d.deg < deg ? fromCurve(C.elevate(toCurve(d), deg - d.deg, { removeKnots: false })) : d;
        if (!P) { knots = e.knots.slice(0, -1); P = e.P.slice(); continue; }
        const k = P[P.length - 1][3] / e.P[0][3];   // one weight at the shared point (a segment's weights may be scaled together)
        knots.push(...e.knots.slice(deg + 1, -1));
        P.push(...e.P.slice(1).map((q) => q.map((v) => v * k)));
      }
      knots.push(c.t[c.t.length - 1]);
      const map = (t) => { let i = 0; while (i < parts.length - 1 && t > c.t[i + 1]) i++; return parts[i].map(t); };
      return { deg, knots, P, map };
    }
    default: throw new Error('curve ' + c.cls);
  }
}

// ----------------------------------------------------------------------------------------------------------------- surfaces

const cart = (q) => [q[0] / q[3], q[1] / q[3], q[2] / q[3]];
/** A grid of { p, w } → a cc-nurbs surface. */
const grid = (degU, degV, knotsU, knotsV, g) => ({ degU, degV, knotsU, knotsV, cvs: g.map((r) => r.map((x) => x.p)), w: g.map((r) => r.map((x) => x.w)) });
const bilinear = (ku, kv, corner) => grid(1, 1, [ku[0], ku[0], ku[1], ku[1]], [kv[0], kv[0], kv[1], kv[1]], [0, 1].map((i) => [0, 1].map((j) => ({ p: corner(i, j), w: 1 }))));

/** A file surface as { s: cc-nurbs surface, mu, mv (the file's (u, v) → the surface's) }. */
function surfaceData(G, s) {
  switch (s.cls) {
    case 'nurbsSurface': {
      const size = s.dim + (s.rat ? 1 : 0), [nu, nv] = s.n, pu = s.order[0] - 1, pv = s.order[1] - 1;
      let rows = [];
      for (let i = 0; i < nu; i++) {
        const row = [];
        for (let j = 0; j < nv; j++) { const o = (i * nv + j) * size; row.push([s.cvs[o], s.cvs[o + 1], s.dim > 2 ? s.cvs[o + 2] : 0, s.rat ? s.cvs[o + s.dim] : 1]); }
        rows.push(row);
      }
      let kv = null;
      rows = rows.map((r) => { const [k, Q] = fullKnots(pv, Array.from(s.knots[1]), r); kv = k; return Q; });
      let ku = null;
      const cols = rows[0].map((_, j) => { const [k, Q] = fullKnots(pu, Array.from(s.knots[0]), rows.map((r) => r[j])); ku = k; return Q; });
      const g = cols[0].map((_, i) => cols.map((c) => ({ p: cart(c[i]), w: c[i][3] })));
      return { s: grid(pu, pv, ku, kv, g), mu: same, mv: same };
    }
    case 'planeSurface':
      return { s: bilinear(s.domain[0], s.domain[1], (i, j) => G.surfaceAt(s, s.domain[0][i], s.domain[1][j])), mu: same, mv: same };
    case 'sumSurface': {
      const a = curveData(G, s.curves[0]), b = curveData(G, s.curves[1]);
      const g = a.P.map((p) => b.P.map((q) => ({ p: V.add(V.add(cart(p), cart(q)), s.base), w: p[3] * q[3] })));
      return { s: grid(a.deg, b.deg, a.knots, b.knots, g), mu: a.map, mv: b.map };
    }
    case 'revSurface': {
      const prof = curveData(G, s.curve);
      const [o, e] = s.axis, z = V.norm(V.sub(e, o));
      let ring = null;
      const cols = prof.P.map((q) => {
        const p = cart(q), f = V.add(o, V.mul(z, V.dot(V.sub(p, o), z))), x = V.sub(p, f);
        ring = arcData(f, x, V.cross(z, x), s.angle[0], s.angle[1], s.t[0], s.t[1]);
        return ring.pts.map((r) => ({ p: r.p, w: r.w * q[3] }));
      });
      const g = ring.pts.map((_, i) => cols.map((c) => c[i]));   // u = angle, v = profile
      if (!s.transposed) return { s: grid(2, prof.deg, ring.knots, prof.knots, g), mu: ring.map, mv: prof.map };
      return { s: grid(prof.deg, 2, prof.knots, ring.knots, cols), mu: prof.map, mv: ring.map };
    }
    default: throw new Error('surface ' + s.cls);
  }
}

// ------------------------------------------------------------------------------------------------------------------- trims

const shoelace = (L) => { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/** A loop that is the patch's own edge (all round it) is no trim. */
function wholeDomain(s, L) {
  const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s), eu = (ub - ua) * 1e-7, ev = (vb - va) * 1e-7;
  return Math.abs(shoelace(L)) > 0.999999 * (ub - ua) * (vb - va) && L.every(([u, v]) => u - ua < eu || ub - u < eu || v - va < ev || vb - v < ev);
}

/** The fractions along each edge both of its trims are cut at, so neighbouring faces meet point for point. */
function edgeFractions(G, b, tol3, uvTol) {
  const out = b.E.map(() => []);
  b.E.forEach((e, i) => {
    const c = e.c3i >= 0 ? b.c3[e.c3i] : null;
    if (!c || !G.curveOk(c)) return;
    const [p0, p1] = e.proxy, { ts } = G.sampleCurve(c, tol3, [p0, p1], { maxDepth: 12, minPieces: 2 });
    for (const t of ts) { const x = (t - p0) / ((p1 - p0) || 1); out[i].push(e.rev ? 1 - x : x); }
  });
  b.T.forEach((t) => {
    const c = b.c2[t.c2i];
    if (t.ei < 0 || !out[t.ei] || !G.curveOk(c)) return;
    const [q0, q1] = t.proxy, { ts } = G.sampleCurve(c, uvTol(t), [q0, q1], { maxDepth: 10 });
    for (const x of ts) { let f = (x - q0) / ((q1 - q0) || 1); if (t.rev) f = 1 - f; out[t.ei].push(t.rev3d ? 1 - f : f); }
  });
  return out.map((l) => {
    l.sort((a, c) => a - c);
    const u = [];
    for (const x of l) if (!u.length || x - u[u.length - 1] > 1e-6) u.push(Math.min(1, Math.max(0, x)));
    if (u.length) { u[0] = 0; u[u.length - 1] = 1; }
    return u;
  });
}

/** One face's loops in the surface's (u, v) → a trim, null for the whole patch; throws when a trim curve cannot be read. */
function faceTrim(G, b, f, sd, fr, uvTolOf) {
  const outer = [], holes = [];
  const [ua, ub] = S.domainU(sd.s), [va, vb] = S.domainV(sd.s), wu = (ub - ua) * 0.05, wv = (vb - va) * 0.05;
  for (const li of f.li) {
    const L = b.L[li];
    if (L.type !== 1 && L.type !== 2) continue;
    const loop = [];
    for (const ti of L.ti) {
      const t = b.T[ti], c = b.c2[t.c2i];
      if (!G.curveOk(c)) throw new Error('trim curve');
      const [q0, q1] = t.proxy;
      let f01 = t.ei >= 0 && fr[t.ei] && fr[t.ei].length > 1 ? fr[t.ei] : null;
      if (f01) { if (t.rev3d) f01 = f01.map((x) => 1 - x).reverse(); } else {
        f01 = G.sampleCurve(c, uvTolOf(t), [q0, q1]).ts.map((x) => (x - q0) / ((q1 - q0) || 1));
        if (t.rev) f01 = f01.map((x) => 1 - x).reverse();
      }
      for (let k = 0; k < f01.length - 1; k++) {
        const p = G.curveAt(c, t.rev ? q1 - f01[k] * (q1 - q0) : q0 + f01[k] * (q1 - q0));
        let uv = [sd.mu(p[0]), sd.mv(p[1])];
        // the (u, v) of the 3D edge's own point, so both faces of an edge are cut at the same places in space (the two 2D curves need
        // not run at the same speed); kept only when it stays beside the file's trim curve (not across a seam)
        const e = t.ei >= 0 ? b.E[t.ei] : null, c3 = e && e.c3i >= 0 ? b.c3[e.c3i] : null;
        if (c3 && fr[t.ei] && fr[t.ei].length > 1 && G.curveOk(c3)) {
          const g = t.rev3d ? 1 - f01[k] : f01[k], [p0, p1] = e.proxy, q = G.curveAt(c3, p0 + (e.rev ? 1 - g : g) * (p1 - p0));
          const r = S.closestPoint(sd.s, q, { uv0: uv });
          if (Math.abs(r.u - uv[0]) < wu && Math.abs(r.v - uv[1]) < wv && r.d <= V.dist(S.point(sd.s, uv[0], uv[1]), q)) uv = [r.u, r.v];
        }
        loop.push(uv);
      }
    }
    const eps = 1e-12, clean = loop.filter((p, i) => { const q = loop[(i + loop.length - 1) % loop.length]; return Math.abs(p[0] - q[0]) > eps || Math.abs(p[1] - q[1]) > eps; });
    if (clean.length >= 3) (L.type === 1 ? outer : holes).push(clean.length > T.MAX_LOOP_POINTS ? clean.filter((_, i) => i % Math.ceil(clean.length / T.MAX_LOOP_POINTS) === 0) : clean);
  }
  const o = outer[0] && !wholeDomain(sd.s, outer[0]) ? outer[0] : null;
  return T.cleanTrim({ outer: o, holes }, sd.s);
}

// ------------------------------------------------------------------------------------------------------------------- the model

export const internals = { surfaceData, curveData };   // for tools/3dm/test.mjs

export function from3dm(model, G, { tol = 0.01, maxSolidFaces = 500 } = {}) {
  const report = { surfaces: 0, trimmed: 0, curves: 0, solids: 0, openBodies: 0, unstitched: 0, meshes: 0, failed: 0, hidden: 0, mitered: 0, other: 0, truncated: false };
  const items = [], bodies = [];
  const toMm = model.units.metres * 1000 || 1;
  const fileTol = tol / toMm;
  let cvTotal = 0, ns = 0, nc = 0;

  const place = (M) => (p) => [0, 1, 2].map((r) => (M[r * 4] * p[0] + M[r * 4 + 1] * p[1] + M[r * 4 + 2] * p[2] + M[r * 4 + 3]) * toMm);
  const room = (n) => { if (items.length >= D.CAPS.items || cvTotal + n > D.CAPS.cvs) { report.truncated = true; return false; } cvTotal += n; return true; };
  const putSurface = (M, name, s, trim) => {
    const at = place(M);
    const moved = S.cleanSurface({ ...s, cvs: s.cvs.map((r) => r.map(at)) });
    if (!room(moved.cvs.length * moved.cvs[0].length)) return null;
    const id = 's' + ++ns;
    items.push({ id, name, kind: 'surface', surface: moved, ...(trim ? { trim } : {}) });
    report.surfaces++; if (trim) report.trimmed++;
    return id;
  };
  const putCurve = (M, name, c) => {
    const at = place(M);
    const d = curveData(G, c), raw = toCurve(d);
    const moved = C.cleanCurve({ ...raw, cvs: raw.cvs.map(at) });
    if (!room(moved.cvs.length)) return;
    items.push({ id: 'c' + ++nc, name, kind: 'curve', curve: moved });
    report.curves++;
  };
  const body = (ids, name, closed) => {
    if (!ids.length) return;
    if (closed) bodies.push({ ids, name }); else if (ids.length > 1) report.openBodies++;
  };

  const brep = (M, name, b) => {
    const data = b.S.map((s) => { if (!s || !G.surfaceOk(s)) return null; try { return surfaceData(G, s); } catch { return null; } });
    const dom2 = (si) => { const d = data[si]; return d ? Math.max(d.s.knotsU[d.s.knotsU.length - 1] - d.s.knotsU[0], d.s.knotsV[d.s.knotsV.length - 1] - d.s.knotsV[0]) : 1; };
    const faceOfTrim = (t) => { const l = b.L[t.li]; return l ? b.F[l.fi] : null; };
    const uvTolOf = (t) => { const f = faceOfTrim(t); return dom2(f ? f.si : 0) * 5e-4; };
    // the tolerance for the 3D edges: the asked one, but never finer than a ten-thousandth of the body
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of b.V) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const size = lo[0] <= hi[0] ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
    const fr = edgeFractions(G, b, Math.max(fileTol, size * 1e-4), uvTolOf);
    const ids = [];
    let all = b.F.length > 0;
    for (const f of b.F) {
      const sd = data[f.si];
      let id = null;
      if (sd) { try { id = putSurface(M, name, sd.s, f.li.length ? faceTrim(G, b, f, sd, fr, uvTolOf) : null); } catch { id = null; } }
      if (id) ids.push(id); else { all = false; report.failed++; }
    }
    // closed: every edge is used by two trims
    const uses = b.E.map(() => 0);
    for (const t of b.T) if (t.ei >= 0 && t.ei < uses.length) uses[t.ei]++;
    body(ids, name, all && !!b.F[0]?.li.length && uses.every((n) => n !== 1));
  };

  const extrusion = (M, name, e) => {
    const profiles = e.count > 1 && e.profile && e.profile.cls === 'polyCurve' ? e.profile.segs : e.profile ? [e.profile] : [];
    const Tz = V.norm(V.sub(e.path[1], e.path[0])), X = V.norm(V.cross(V.norm(e.up), Tz)), Y = V.cross(Tz, X);
    if (!profiles.length || !profiles.every((p) => G.curveOk(p)) || !(V.len(X) > 0.5)) { report.failed++; return; }
    if (e.mitered) report.mitered++;
    const ends = e.t.map((s) => V.add(e.path[0], V.mul(V.sub(e.path[1], e.path[0]), s)));
    const at = (O, q) => [0, 1, 2].map((k) => O[k] + q[0] * X[k] + q[1] * Y[k]);
    const ids = [], loops = [];
    let allClosed = true;
    // a wall per smooth piece of the profile: a rectangle gives four flat faces, not one folded one
    const pieces = (c) => (c.cls === 'polyCurve' ? c.segs.flatMap(pieces) : c.cls === 'polylineCurve' ? c.pts.slice(1).map((q, i) => ({ cls: 'lineCurve', a: c.pts[i], b: q, t: [0, 1] })) : [c]);
    for (const pc of profiles) {
      const c = toCurve(curveData(G, pc));
      for (const piece of pieces(pc)) {
        const d = curveData(G, piece);
        const g = d.P.map((q) => { const p = cart(q); return ends.map((O) => ({ p: at(O, p), w: q[3] })); });
        let id = null;
        try { id = putSurface(M, name, grid(d.deg, 1, d.knots, [0, 0, 1, 1], g), null); } catch { id = null; }   // a piece of no length
        if (id) ids.push(id); else { report.failed++; allClosed = false; }
      }
      const { pts } = G.sampleCurve(pc, fileTol);
      const closed = pts.length > 3 && V.dist(C.point(c, C.domain(c)[0]), C.point(c, C.domain(c)[1])) < Math.max(fileTol, 1e-9);
      if (closed) loops.push(pts.slice(0, -1).map((p) => [p[0], p[1]])); else allClosed = false;
    }
    const capped = loops.length === profiles.length && (e.oldCaps || e.cap[0] || e.cap[1]);
    if (capped) {
      const all = loops.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
      const kx = [Math.min(...xs), Math.max(...xs)], ky = [Math.min(...ys), Math.max(...ys)];
      for (const end of [0, 1]) {
        if (!e.cap[end] && !e.oldCaps) { allClosed = false; continue; }
        const s = bilinear(kx, ky, (i, j) => at(ends[end], [kx[i], ky[j]]));
        let id = null;
        try { id = putSurface(M, name, s, T.cleanTrim({ outer: loops[0], holes: loops.slice(1) }, s)); } catch { id = null; }
        if (id) ids.push(id); else { report.failed++; allClosed = false; }
      }
    }
    body(ids, name, capped && allClosed);
  };

  const blockOf = new Map();
  for (const bl of model.blocks.values()) for (const id of bl.objects) blockOf.set(id, bl.id);
  const byId = new Map(model.objects.map((o) => [o.attrs.id, o]));
  const off = (a) => !a.visible || a.mode === 1 || (model.layers[a.layer] && (!model.layers[a.layer].visible || model.layers[a.layer].shownByParent === false));
  const walk = (o, M, depth, label) => {
    const { attrs, geom: g } = o;
    if (off(attrs)) { report.hidden++; return; }
    const name = attrs.name || label || '';
    const before = items.length;
    try {
      if (g.unread) report.other++;
      else if (g.cls === 'brep') brep(M, name, g);
      else if (g.cls === 'extrusion') extrusion(M, name, g);
      else if (['nurbsSurface', 'planeSurface', 'revSurface', 'sumSurface'].includes(g.cls)) { if (!G.surfaceOk(g)) report.failed++; else putSurface(M, name, surfaceData(G, g).s, null); }
      else if (['nurbsCurve', 'lineCurve', 'polylineCurve', 'arcCurve', 'polyCurve'].includes(g.cls)) { if (!G.curveOk(g)) report.failed++; else putCurve(M, name, g); }
      else if (g.cls === 'mesh') report.meshes++;
      else if (g.cls === 'instanceRef') {
        const bl = model.blocks.get(g.idef);
        if (!bl || depth >= 16) { report.other++; return; }
        const M2 = new Array(16);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += M[i * 4 + k] * g.xform[k * 4 + j]; M2[i * 4 + j] = s; }
        for (const id of bl.objects) { const x = byId.get(id); if (x) walk(x, M2, depth + 1, name || bl.name); }
      } else report.other++;
    } catch { if (items.length === before) report.failed++; }
  };
  for (const o of model.objects) if (o.attrs.mode !== 3 && !blockOf.has(o.attrs.id)) walk(o, I4, 0, '');

  let doc = D.cleanDoc({ ...D.newDoc(), items });
  for (const b of bodies) {
    if (b.ids.length > maxSolidFaces) { report.unstitched++; continue; }
    try { doc = SO.addSolid(doc, b.ids, { name: b.name, tol: Math.max(SO.TOL, tol * 2) }).doc; report.solids++; }
    catch { report.unstitched++; }
  }
  return { doc, report };
}
