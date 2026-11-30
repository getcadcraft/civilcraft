/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * tess.js — cc-sc: triangles for an exact .sc body record, closed where the body is closed.
 *
 * Every edge is sampled once, on its own parameter, and both faces beside it use those points (and the record's vertex
 * points at its ends), so the faces meet without cracks. Each face is triangulated in its surface's (u, v): its loops come
 * from the record's pcurves at the edge's samples (each point then put exactly under its 3D point by Newton), a
 * constrained Delaunay triangulation, then points are added inside until the surface is within the chord tolerance of
 * every triangle and the normals turn less than the angle limit. The triangles are an approximation of the exact surfaces;
 * the record itself stays untouched in 64-bit.
 *
 *   tolerancesFor(solid, quality = 1) → { chord (mm), angle (radians) }
 *   tessellate(solid, { chord, angle }) → { positions: Float64Array, indices: Uint32Array, triFace: Int32Array,
 *       edgeSegs: Float32Array, segEdge: Int32Array, faces, failed: [{ face, surface, code, vars }],
 *       gap: { edgeOnFace (mm, farthest a boundary point lies from its face's surface), vertex (mm, farthest an edge's end
 *       is from its vertex), over (edge uses beyond the file's own tolerance) } }
 */
import { curveEval, surfaceEval, pcurveEval, ScError, fail, sub, cross, dot, len, dist } from './eval.js';
import { CDT } from './cdt.js';

export const ANGLE = Math.PI / 30;          // 6 degrees: 60 segments a full turn
export const CHORD_MAX = 0.2, CHORD_MIN = 0.001, CHORD_REL = 2e-4;
const MAX_EDGE_POINTS = 6000, MAX_FACE_POINTS = 400000;   // a face that needs more is said to be coarser than asked (gap.capped)

/** The chord tolerance for a body: 1/5000 of its size, between 0.001 mm and 0.2 mm. quality > 1 is finer. */
export function tolerancesFor(solid, quality = 1) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const see = (p) => { for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } };
  for (const v of solid.vertices) see(v.point);
  for (const e of solid.edges) { const c = e.nurbs || e.curve; for (const p of c.points || []) see(p); for (const h of c.homogeneous || []) see([h[0] / h[3], h[1] / h[3], h[2] / h[3]]); }
  // a circle held as a circle reaches a radius round its center; a sphere or torus with no edge of its own size likewise
  const ball = (o, r) => { see([o[0] - r, o[1] - r, o[2] - r]); see([o[0] + r, o[1] + r, o[2] + r]); };
  for (const e of solid.edges) if (!e.nurbs && (e.curve.kind === 'circle' || e.curve.kind === 'ellipse')) ball(e.curve.frame.origin, e.curve.radius || Math.max(...e.curve.radii));
  for (const f of solid.faces) if (!f.nurbs && (f.surface.kind === 'sphere' || f.surface.kind === 'torus')) ball(f.surface.frame.origin, f.surface.kind === 'sphere' ? f.surface.radius : f.surface.major_radius + f.surface.minor_radius);
  const size = Number.isFinite(lo[0]) ? dist(lo, hi) : 100;
  return { chord: Math.max(CHORD_MIN, Math.min(CHORD_MAX, size * CHORD_REL)) / quality, angle: ANGLE / Math.sqrt(quality) };
}

const normalAt = (S, u, v) => {
  const r = S.d(u, v);
  const x = r[4] * r[8] - r[5] * r[7], y = r[5] * r[6] - r[3] * r[8], z = r[3] * r[7] - r[4] * r[6], l = Math.hypot(x, y, z);
  const scale = Math.hypot(r[3], r[4], r[5]) * Math.hypot(r[6], r[7], r[8]);
  return l > 1e-9 * scale && l > 0 ? [x / l, y / l, z / l] : null;
};
const turned = (a, b, cosLim) => a && b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < cosLim;

/** Parameters along an edge: split until the chord, the curve's turn and each neighbor face's turn are within limits. */
function sampleEdge(C, [t0, t1], line, uses, chord, angle) {
  const cosLim = Math.cos(angle);
  if (line && uses.every((u) => u.S.planar)) return [t0, t1];
  const start = [t0];
  const inner = (C.breaks || []).filter((b) => b > t0 + (t1 - t0) * 1e-9 && b < t1 - (t1 - t0) * 1e-9);
  const marks = [t0, ...(inner.length < 256 ? inner : []), t1];
  const per = line ? 1 : Math.max(2, Math.ceil(4 / (marks.length - 1)));
  for (let i = 0; i + 1 < marks.length; i++) for (let k = 1; k <= per; k++) start.push(k === per ? marks[i + 1] : marks[i] + (marks[i + 1] - marks[i]) * k / per);
  const info = (t) => ({ t, p: C.at(t), n: uses.map((u) => { if (u.S.planar) return null; const q = u.pc.at(t); return normalAt(u.S, q[0], q[1]); }) });
  const out = [info(start[0])];
  let count = start.length;
  const split = (a, b, depth) => {
    const m = info((a.t + b.t) / 2);
    const ab = sub(b.p, a.p), am = sub(m.p, a.p), mb = sub(b.p, m.p);
    const L = len(ab), h = L > 0 ? len(cross(am, ab)) / L : len(am);
    let bad = h > chord;
    const la = len(am), lb = len(mb);
    if (!bad && la > chord * 0.5 && lb > chord * 0.5 && dot(am, mb) / (la * lb) < cosLim) bad = true;
    if (!bad && L > chord * 2) for (let i = 0; i < uses.length && !bad; i++) bad = turned(a.n[i], m.n[i], cosLim) || turned(m.n[i], b.n[i], cosLim) || turned(a.n[i], b.n[i], cosLim);
    if (bad && depth < 12 && count < MAX_EDGE_POINTS) { count++; split(a, m, depth + 1); split(m, b, depth + 1); } else out.push(b);
  };
  let prev = out[0];
  for (let i = 1; i < start.length; i++) { const next = info(start[i]); split(prev, next, 0); prev = next; }
  return out.map((x) => x.t);
}

export function tessellate(solid, { chord, angle } = tolerancesFor(solid)) {
  const verts = [];                       // global points [x, y, z]: the record's vertices first
  for (const v of solid.vertices) verts.push(v.point);
  const failed = [];
  const surfaces = new Array(solid.faces.length), why = new Array(solid.faces.length);
  solid.faces.forEach((f, i) => { try { surfaces[i] = surfaceEval(f.nurbs || f.surface); } catch (e) { why[i] = e; } });
  const uses = solid.edges.map(() => []);
  solid.faces.forEach((f, fi) => {
    if (!surfaces[fi]) return;
    for (const l of f.loops) if (l.kind === 'edges') for (const u of l.edges) uses[u.edge].push({ S: surfaces[fi], pc: pcurveEval(u.pcurve) });
  });
  let vertexGap = 0;
  const edges = solid.edges.map((e, i) => {
    try {
      const C = curveEval(e.nurbs || e.curve);
      const ts = sampleEdge(C, e.interval, !e.nurbs && e.curve.kind === 'line', uses[i], chord, angle);
      if (e.vertices[0] === e.vertices[1] && ts.length < 4) { const [a, b] = e.interval; ts.splice(0, ts.length, a, a + (b - a) / 3, a + 2 * (b - a) / 3, b); }
      const pts = ts.map((t) => C.at(t));
      const g0 = dist(pts[0], solid.vertices[e.vertices[0]].point), g1 = dist(pts[pts.length - 1], solid.vertices[e.vertices[1]].point);
      vertexGap = Math.max(vertexGap, g0, g1);
      // a curve that does not reach its vertices is not this edge's curve
      if (Math.max(g0, g1) > Math.max(0.01, 20 * (e.tolerance + solid.vertices[e.vertices[0]].tolerance + solid.vertices[e.vertices[1]].tolerance))) fail('ccsc.err.edge_off', { off: Number(Math.max(g0, g1).toPrecision(3)) });
      const ids = [e.vertices[0]];
      for (let k = 1; k + 1 < pts.length; k++) { ids.push(verts.length); verts.push(pts[k]); }
      ids.push(e.vertices[1]);
      return { ts, ids };
    } catch (err) { return { err }; }
  });

  const tris = [], triFace = [];
  const gap = { edgeOnFace: 0, vertex: vertexGap, over: 0, capped: 0 };
  solid.faces.forEach((face, fi) => {
    const mark = verts.length;
    try {
      if (!surfaces[fi]) throw why[fi];
      for (const t of faceTriangles(solid, face, surfaces[fi], edges, verts, { chord, angle, gap })) { tris.push(t[0], t[1], t[2]); triFace.push(fi); }
    } catch (err) {
      verts.length = mark;
      failed.push({ face: fi, surface: face.surface.kind, code: err instanceof ScError ? err.code : 'ccsc.err.triangulate', vars: err instanceof ScError ? err.vars : { why: String(err && err.message).slice(0, 80) } });
    }
  });

  // faces that the solid's shell uses against the surface's normal are turned over, so every normal points out
  const forward = new Int8Array(solid.faces.length);
  const outer = new Set();
  for (let r = 1; r < solid.regions.length; r++) if (!solid.regions[r].void) for (const s of solid.regions[r].shells) outer.add(s);
  solid.shells.forEach((sh, si) => { if (sh.kind === 'faces') for (const o of sh.faces) if (!forward[o.face] || outer.has(si)) forward[o.face] = o.forward ? 1 : -1; });
  for (let t = 0; t < triFace.length; t++) if (forward[triFace[t]] < 0) { const a = tris[3 * t + 1]; tris[3 * t + 1] = tris[3 * t + 2]; tris[3 * t + 2] = a; }

  // keep only the points a triangle uses
  const remap = new Int32Array(verts.length).fill(-1);
  const indices = new Uint32Array(tris.length);
  let n = 0;
  for (let i = 0; i < tris.length; i++) { const v = tris[i]; if (remap[v] < 0) remap[v] = n++; indices[i] = remap[v]; }
  const positions = new Float64Array(n * 3);
  for (let v = 0; v < verts.length; v++) { const k = remap[v]; if (k >= 0) { positions[3 * k] = verts[v][0]; positions[3 * k + 1] = verts[v][1]; positions[3 * k + 2] = verts[v][2]; } }

  const segs = [], segEdge = [];
  edges.forEach((e, i) => {
    if (e.err) return;
    // an edge a face uses twice is a seam: not an outline
    const u = solid.edges[i].uses;
    if (u.length === 2 && u[0].face === u[1].face) return;
    for (let k = 0; k + 1 < e.ids.length; k++) { segs.push(...verts[e.ids[k]], ...verts[e.ids[k + 1]]); segEdge.push(i); }
  });
  return { positions, indices, triFace: Int32Array.from(triFace), edgeSegs: Float32Array.from(segs), segEdge: Int32Array.from(segEdge), faces: solid.faces.length, failed, gap };
}

/** One face's triangles as global point numbers, counter-clockwise about the surface's own normal. */
function faceTriangles(solid, face, S, edges, verts, { chord, angle, gap }) {
  const cosLim = Math.cos(Math.min(1.2, angle * 2));
  const loops = [], singles = [];
  let own = 0;
  for (const l of face.loops) {
    if (l.kind === 'vertex') { singles.push(l.vertex); continue; }
    const pts = [];
    let hint = null;
    for (const use of l.edges) {
      const e = edges[use.edge], rec = solid.edges[use.edge];
      if (e.err) throw e.err;
      const pc = pcurveEval(use.pcurve), n = e.ts.length, tol = Math.max(rec.tolerance, solid.tolerance);
      for (let k = 0; k < n; k++) {
        const j = use.forward ? k : n - 1 - k, id = e.ids[j], P = verts[id];
        let [u, v] = pc.at(e.ts[j]);
        const r = S.d(u, v);
        let d = Math.hypot(r[0] - P[0], r[1] - P[1], r[2] - P[2]);
        // put the point exactly under P (the pcurve may be a fit); refused when it wanders from the pcurve
        if (d > 1e-9) {
          const q = S.planar ? S.project(P) : S.project(P, u, v);
          if (q && q.dist <= d) {
            const a = S.at(q.u, q.v), b = S.at(u, v);
            if (dist(a, b) <= 2 * d + 1e-6) { u = q.u; v = q.v; d = q.dist; }
          }
        }
        if (d > gap.edgeOnFace) gap.edgeOnFace = d;
        if (d > Math.max(2 * tol, 2e-3)) gap.over++;
        if (d > Math.max(0.5, 100 * tol)) fail('ccsc.err.edge_off_face', { off: Number(d.toPrecision(3)) });
        pts.push({ id, u, v, first: k === 0, last: k === n - 1 });
        hint = pts.length;
      }
    }
    own += hint ? 1 : 0;
    loops.push(pts);
  }
  if (!loops.length) fail('ccsc.err.triangulate', { why: 'no-loop' });

  // metric: how long one unit of u and of v is on this face
  let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
  const widen = (p) => { if (p.u < umin) umin = p.u; if (p.u > umax) umax = p.u; if (p.v < vmin) vmin = p.v; if (p.v > vmax) vmax = p.v; };
  loops[0].forEach(widen);
  // a loop on a closed surface may sit whole periods away from the face's first loop: bring it beside it
  const mean = (l, k) => l.reduce((a, p) => a + p[k], 0) / l.length;
  let big = 0, bigA = -1;
  loops.forEach((l, i) => { const us = l.map((p) => p.u), vs = l.map((p) => p.v); const a = (Math.max(...us) - Math.min(...us)) * (Math.max(...vs) - Math.min(...vs)); if (a > bigA) { bigA = a; big = i; } });
  umin = vmin = Infinity; umax = vmax = -Infinity;
  loops[big].forEach(widen);
  for (let i = 0; i < loops.length; i++) {
    if (i === big) continue;
    for (const [k, per, lo, hi] of [['u', S.periodU, umin, umax], ['v', S.periodV, vmin, vmax]]) {
      if (!per) continue;
      const turns = Math.round(((lo + hi) / 2 - mean(loops[i], k)) / per);
      if (turns) for (const p of loops[i]) p[k] += turns * per;
    }
    loops[i].forEach(widen);
  }
  let su = 0, sv = 0, m = 0;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const r = S.d(umin + (umax - umin) * (i + 0.13) / 4.26, vmin + (vmax - vmin) * (j + 0.13) / 4.26);
    su += Math.hypot(r[3], r[4], r[5]); sv += Math.hypot(r[6], r[7], r[8]); m++;
  }
  su = su / m || 1; sv = sv / m || 1;
  const du = (umax - umin) * su, dv = (vmax - vmin) * sv, diag = Math.hypot(du, dv) || 1;

  const cdt = new CDT([0, 0, du || 1, dv || 1]);
  const ids = [-1, -1, -1], uvs = [null, null, null];   // per CDT vertex: global id and (u, v)
  const put = (u, v, id) => {
    const k = cdt.insert((u - umin) * su, (v - vmin) * sv);
    if (k === ids.length) { ids.push(id); uvs.push([u, v]); }
    return k;
  };

  // a loop that comes back to a vertex (a pinch) must come back to the very same (u, v), not one a rounding away
  const visits = new Map();
  for (const pts of loops) for (const p of pts) {
    const seen = visits.get(p.id);
    if (!seen) { visits.set(p.id, [p]); continue; }
    const same = seen.find((q) => Math.hypot((p.u - q.u) * su, (p.v - q.v) * sv) <= 1e-7 * diag);
    if (same) { p.u = same.u; p.v = same.v; } else seen.push(p);
  }

  // boundary points: where two edges meet at one vertex their (u, v) agree, except across a pole or a closing seam
  const rings = loops.map((pts) => {
    const ring = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if (p.last && q.first && p.id === q.id && Math.hypot((p.u - q.u) * su, (p.v - q.v) * sv) <= Math.max(1e-7 * diag, 2e-3)) continue;
      ring.push(p);
    }
    return ring;
  });
  const order = [];
  rings.forEach((r, i) => r.forEach((p, j) => order.push([i, j])));
  // inserted in a scattered order: walking and flips stay short
  const at = rings.map((r) => new Array(r.length));
  const step = coprime(order.length);
  for (let k = 0, j = 0; k < order.length; k++, j = (j + step) % order.length) { const [a, b] = order[j]; const p = rings[a][b]; at[a][b] = put(p.u, p.v, p.id); }

  // a doubly curved face needs points inside from the start: the rows and columns its curvature asks for
  if (!S.planar) {
    const lines = (along) => {
      const lo = along === 'u' ? umin : vmin, hi = along === 'u' ? umax : vmax;
      let best = [lo, hi];
      for (const f of [0.07, 0.5, 0.93]) {
        const o = along === 'u' ? vmin + (vmax - vmin) * f : umin + (umax - umin) * f;
        const C = { at: (t) => (along === 'u' ? S.at(t, o) : S.at(o, t)), breaks: along === 'u' ? S.breaksU : S.breaksV };
        const side = { S, pc: { at: (t) => (along === 'u' ? [t, o] : [o, t]) } };
        if (!(hi > lo)) return [lo];
        const ts = sampleEdge(C, [lo, hi], false, [side], chord, angle);
        if (ts.length > best.length) best = ts;
      }
      // spans the sampling started with but did not need are not curvature
      return flat(S, along, best, umin, umax, vmin, vmax, chord, angle) ? [lo, hi] : best;
    };
    const U = lines('u'), V = lines('v');
    // too many rows and columns for the cap: thinned evenly (never left out), and said
    const thin = (a, k) => a.filter((_, i) => i === 0 || i === a.length - 1 || i % k === 0);
    const over = Math.max(0, U.length - 2) * Math.max(0, V.length - 2) / MAX_FACE_POINTS;
    if (over > 1) { const k = Math.ceil(Math.sqrt(over)); U.splice(0, U.length, ...thin(U, k)); V.splice(0, V.length, ...thin(V, k)); gap.capped++; }
    if (U.length > 2 && V.length > 2) {
      const poly = rings.map((r) => r.map((p) => [(p.u - umin) * su, (p.v - vmin) * sv]));
      const cu = du / (U.length - 1), cv = dv / (V.length - 1), near = 0.35 * Math.min(cu, cv);
      const within = ringTest(poly, dv || 1, near);
      for (let i = 1; i + 1 < U.length; i++) for (let j = 1; j + 1 < V.length; j++) {
        const x = (U[i] - umin) * su, y = (V[j] - vmin) * sv;
        if (!within(x, y)) continue;
        const k = cdt.locate(x, y);
        if (k.vertex >= 0) continue;
        const id = verts.length;
        verts.push(S.at(U[i], V[j]));
        put(U[i], V[j], id);
      }
    }
  }
  at.forEach((ring) => { for (let j = 0; j < ring.length; j++) cdt.constrain(ring[j], ring[(j + 1) % ring.length]); });
  for (const vertex of singles) {
    const P = verts[vertex], q = S.project(P);
    let u = q.u, v = q.v;
    if (S.periodU) u += S.periodU * Math.round(((umin + umax) / 2 - u) / S.periodU);
    if (S.periodV) v += S.periodV * Math.round(((vmin + vmax) / 2 - v) / S.periodV);
    if (u > umin && u < umax && v > vmin && v < vmax) put(u, v, vertex);
  }
  cdt.classify();
  cdt.relax();

  if (!S.planar && refine(cdt, S, verts, ids, uvs, put, { chord, cosLim, su, sv, umin, vmin })) gap.capped++;

  const out = [];
  for (let t = 0; t < cdt.count; t++) {
    if (!cdt.inside[t]) continue;
    const a = ids[cdt.V[3 * t]], b = ids[cdt.V[3 * t + 1]], c = ids[cdt.V[3 * t + 2]];
    if (a < 0 || b < 0 || c < 0) fail('ccsc.err.triangulate', { why: 'open-loop' });
    if (a !== b && b !== c && c !== a) out.push([a, b, c]);   // two corners on one point: a pole's closed side
  }
  if (!out.length) fail('ccsc.err.triangulate', { why: 'empty' });
  return out;
}

/** True when no sampled line across the face really bends in this direction. */
function flat(S, along, ts, umin, umax, vmin, vmax, chord, angle) {
  const cosLim = Math.cos(angle / 4);
  for (const f of [0.07, 0.31, 0.5, 0.69, 0.93]) {
    const o = along === 'u' ? vmin + (vmax - vmin) * f : umin + (umax - umin) * f;
    const at = (t) => (along === 'u' ? S.at(t, o) : S.at(o, t));
    const nAt = (t) => (along === 'u' ? normalAt(S, t, o) : normalAt(S, o, t));
    const a = at(ts[0]), b = at(ts[ts.length - 1]), ab = sub(b, a), L = len(ab), n0 = nAt(ts[0]);
    for (const t of ts) {
      const p = at(t), h = L > 0 ? len(cross(sub(p, a), ab)) / L : dist(p, a);
      if (h > chord / 4 || turned(n0, nAt(t), cosLim)) return false;
    }
  }
  return true;
}

function coprime(n) {
  if (n < 3) return 1;
  let s = Math.max(1, Math.round(n * 0.618));
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (gcd(s, n) !== 1) s++;
  return s % n;
}

/** A test for points against the rings: inside (even-odd) and at least `near` from every ring segment. Segments are kept
 *  in rows, so a point only meets the ones at its height. */
function ringTest(rings, height, near) {
  const n = Math.max(1, Math.min(2048, Math.ceil(height / Math.max(near, height / 2048))));
  const h = height / n || 1, rows = Array.from({ length: n }, () => []);
  const row = (y) => Math.max(0, Math.min(n - 1, Math.floor(y / h)));
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const s = [r[j][0], r[j][1], r[i][0], r[i][1]];
    for (let k = row(Math.min(s[1], s[3]) - near), e = row(Math.max(s[1], s[3]) + near); k <= e; k++) rows[k].push(s);
  }
  return (x, y) => {
    let inside = false;
    for (const [ax, ay, bx, by] of rows[row(y)]) {
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) inside = !inside;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
      if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 < near * near) return false;
    }
    return inside;
  };
}

/** Add points inside until the surface stays within the chord tolerance of every triangle. */
function refine(cdt, S, verts, ids, uvs, put, { chord, cosLim, su, sv, umin, vmin }) {
  let added = 0;
  const normals = new Map();
  const nOf = (k) => { let n = normals.get(k); if (n === undefined) { n = normalAt(S, uvs[k][0], uvs[k][1]); normals.set(k, n); } return n; };
  for (let pass = 0; pass < 24; pass++) {
    const wanted = [];
    for (let t = 0; t < cdt.count; t++) {
      if (!cdt.inside[t] || cdt.fine[t]) continue;
      const k = [cdt.V[3 * t], cdt.V[3 * t + 1], cdt.V[3 * t + 2]];
      if (k.some((i) => ids[i] < 0)) continue;
      const P = k.map((i) => verts[ids[i]]);
      const L = [dist(P[1], P[2]), dist(P[2], P[0]), dist(P[0], P[1])];
      const longest = Math.max(...L);
      if (longest < 4 * chord) { cdt.fine[t] = 1; continue; }
      const nrm = cross(sub(P[1], P[0]), sub(P[2], P[0])), area2 = len(nrm);
      const off = (u, v) => {
        const q = S.at(u, v);
        if (area2 > 1e-9 * longest * longest) return Math.abs(dot(sub(q, P[0]), nrm)) / area2;
        const i = L.indexOf(longest), a = P[(i + 1) % 3], e = sub(P[(i + 2) % 3], a);
        return len(cross(sub(q, a), e)) / (len(e) || 1);
      };
      const U = k.map((i) => uvs[i][0]), V = k.map((i) => uvs[i][1]);
      let bad = off((U[0] + U[1] + U[2]) / 3, (V[0] + V[1] + V[2]) / 3) > chord;
      for (let e = 0; e < 3 && !bad; e++) {
        const a = (e + 1) % 3, b = (e + 2) % 3;
        bad = off((U[a] + U[b]) / 2, (V[a] + V[b]) / 2) > chord;
        if (!bad && L[e] > 8 * chord) bad = turned(nOf(k[a]), nOf(k[b]), cosLim);
      }
      if (!bad) { cdt.fine[t] = 1; continue; }
      // split the longest edge that is not a boundary segment (those are the neighbor's too), else the middle
      let pick = -1;
      for (let e = 0; e < 3; e++) if (!cdt.C[3 * t + e] && (pick < 0 || L[e] > L[pick])) pick = e;
      if (pick >= 0 && L[pick] > 0.5 * longest) { const a = (pick + 1) % 3, b = (pick + 2) % 3; wanted.push([(U[a] + U[b]) / 2, (V[a] + V[b]) / 2]); }
      else wanted.push([(U[0] + U[1] + U[2]) / 3, (V[0] + V[1] + V[2]) / 3]);
    }
    if (!wanted.length) return false;
    for (const [u, v] of wanted) {
      if (added >= MAX_FACE_POINTS) return true;
      const x = (u - umin) * su, y = (v - vmin) * sv;
      let at;
      try { at = cdt.locate(x, y); } catch { continue; }
      if (at.vertex >= 0 || !cdt.inside[at.t] || (at.edge >= 0 && cdt.C[3 * at.t + at.edge])) continue;
      const P = S.at(u, v), tv = [0, 1, 2].map((i) => cdt.V[3 * at.t + i]);
      if (tv.some((i) => ids[i] >= 0 && dist(verts[ids[i]], P) < 2 * chord)) continue;
      const id = verts.length;
      verts.push(P);
      put(u, v, id);
      added++;
    }
  }
  return false;
}
