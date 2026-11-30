/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel-smlib is a library; its errors are codes (krn.err.*), the host words them. */
/**
 * convert.js — cc-kernel-smlib: a solid crossing between this engine and cc-nurbs (`lib/nurbs`, handed in by the host as `N`),
 * as EXACT data: the surface and curve records and the topology, never triangles. DOM-free.
 *
 * The two sides keep the same records (plane, cylinder, cone, sphere, torus; line, circle, ellipse) and the same topology shape
 * (lib/nurbs/brep.js), with one difference: the kernel keeps a SEAM edge on a closed face (a full cylinder's side is bounded by
 * circle, seam line, circle, seam line back) and POLE edges on a sphere; cc-nurbs keeps neither (a full cylinder's side has two
 * loops of one circle each; a whole sphere has no loop at all). `seamless` takes them out, `fromCcNurbs` needs nothing put back:
 * the kernel makes its own seams when it trims the faces.
 *
 *   sameSurface(a, b) · immaterialEdges(topology) → Set   the edges whose curve says nothing about the solid's shape
 *   seamless(topology) → { vertices, edges, faces }   those edges removed, the pieces of a face joined, loops re-linked, unused
 *       vertices dropped
 *   ccBrep(N, topology, { exactOnly }) → { brep, faces, free, fitted, dev, gap }   the solid as cc-nurbs topology, or Refused(why)
 *   exactMeasure(N, topology) → { volume, area, centroid } | null   cc-nurbs's exact measure over this solid's topology
 *   toCcNurbs(N, topology, { name, tol }) → { doc, fitted?, freeFaces?, measured? }   a cadcraft-nurbs patch set holding one solid
 *       with its `brep` topology; throws Refused(why) when the solid cannot be written that way: 'surface_other', 'edge_other' (a
 *       record the kernel could not write out: 17 points, not a curve), 'edge_off_vertex', 'edge_off_surface', 'seam' (a seam that
 *       is not between two closed loops), 'topology', 'no_topology' / 'stale_topology' (cc-nurbs's own check of the result dropped
 *       it), 'display_open' (its faces do not join into a closed mesh by the topology), 'measure' (cc-nurbs cannot measure it
 *       from the topology), or cc-nurbs's own refusal code ('face_shape', 'pole', 'detail', 'arc' …). For a solid with a fitted
 *       edge or a free-form face: fitted = { edges, dev, gap }, freeFaces, measured = cc-nurbs's own measure { volume, area,
 *       method: 'exact' | 'surface' | 'approximate', fitted, dev }
 *   fromCcNurbs(N, { doc }) → the plain data the module imports (+ `handover`: what was fitted or cut on the way); throws
 *       Refused('no_solid' | 'no_topology' | 'edge_<kind>' | 'surface_<kind>' | 'edge_fit')
 *       'no_topology': the cc-nurbs solid has no `brep` key (it was made by addSolid, thicken, a fillet tool, an import or a
 *       mesh-path Boolean): there is nothing exact to hand over, and this function does not fall back to its triangles.
 *
 * 0.12 KRN.1 phase 3 (the hand-over gaps). What crosses beside the analytic records:
 *   kernel → cc-nurbs   a `nurbs` CURVE record (an intersection curve the kernel FITTED within its body tolerance: not exact)
 *       becomes cc-nurbs's { kind: 'bspline', curve, fitted: true, dev }: `dev` is its largest distance from the surfaces of its
 *       two faces, MEASURED here at 33 places an edge. cc-nurbs measures that again whenever it measures the solid and calls the
 *       solid 'surface' only when every fitted edge is within 1e-6 mm, else 'approximate': nothing here says more than that.
 *       A `nurbs` SURFACE record becomes the face's own NURBS surface (ccSurface: the control points row by row, u outer, v
 *       inner, NOT multiplied by their weights — the gate checks both against the kernel's own points) under the record
 *       { kind: 'nurbs' }, laid out by cc-nurbs's freeform.trimFor.
 *   cc-nurbs → kernel   a `bspline` edge is sent as the module's `nurbs` curve (the piece the edge uses, cut out by knot
 *       insertion: the same curve); an `ssi` FORMULA edge is first fitted (analytic.fitSsi, 1e-6 mm) and sent as a `nurbs` curve
 *       — `handover.fitted` counts them and `handover.fitDev` is the largest measured distance of a fit from its formula; a
 *       { kind: 'nurbs' } face is sent as the module's `nurbs` surface record made from the item's own surface.
 *       The kernel cuts a closed surface along a seam and wants no curve across it. For lines and conics the module finds the
 *       crossings itself; a spline edge it leaves alone. So a spline edge that crosses the seam the module will choose for a
 *       face is cut here, at the crossing (found by bisection to rounding; the cut is knot insertion: the curve is unchanged),
 *       into two edges with a vertex between them (`handover.cuts`).
 */

export class Refused extends Error { constructor(why, vars = {}) { super(why); this.name = 'Refused'; this.why = why; this.vars = vars; } }

const CC_SURFACES = ['plane', 'cylinder', 'cone', 'sphere'];
const CC_CURVES = ['line', 'circle', 'ellipse'];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** Are two surface records one and the same surface in space (whatever frame each was written in)? eps: a length (mm). */
export function sameSurface(a, b, eps = 1e-9) {
  if (!a || !b || a.kind !== b.kind) return false;
  const par = (u, v) => len(cross(u, v)) < 1e-10, near = (p, q) => len(sub(p, q)) <= eps, onAxis = (p, o, z) => len(cross(sub(p, o), z)) <= eps;
  if (a.kind === 'plane') return par(a.n, b.n) && Math.abs(dot(sub(b.o, a.o), a.n)) <= eps;
  if (a.kind === 'cylinder') return par(a.z, b.z) && onAxis(b.o, a.o, a.z) && Math.abs(a.r - b.r) <= eps;
  if (a.kind === 'cone') return near(a.o, b.o) && par(a.z, b.z) && dot(a.z, b.z) > 0 && Math.abs(a.a - b.a) <= 1e-12;
  if (a.kind === 'sphere') return near(a.o, b.o) && Math.abs(a.r - b.r) <= eps;
  if (a.kind === 'torus') return near(a.o, b.o) && par(a.z, b.z) && Math.abs(a.R - b.R) <= eps && Math.abs(a.r - b.r) <= eps;
  // two free-form records are one surface here only when they are the same data (the kernel writes one patch's record on each piece)
  if (a.kind === 'nurbs') { const eq = (p, q) => Array.isArray(p) && Array.isArray(q) && p.length === q.length && p.every((x, i) => x === q[i]); return a.du === b.du && a.dv === b.dv && eq(a.ku, b.ku) && eq(a.kv, b.kv) && eq(a.cps, b.cps) && (a.w || b.w ? eq(a.w, b.w) : true); }
  return false;
}

/** The edges that bound nothing: a seam (one face on both sides), an edge with no curve, and an edge between two faces that are
 *  pieces of one named face on one surface (the kernel cuts a closed face where it likes). Their curves say nothing about the
 *  solid's shape. → Set of edge indices. opts.names = false: pieces count whatever they are called. */
export function immaterialEdges(topo, { names = true } = {}) {
  const uses = topo.edges.map(() => []);
  topo.faces.forEach((f, fi) => { for (const loop of f.loops) for (const ce of loop) uses[Math.abs(ce) - 1].push(fi); });
  const out = new Set();
  topo.edges.forEach((e, i) => {
    const u = uses[i];
    if (!e.c || u.length !== 2) { out.add(i); return; }
    if (u[0] === u[1]) { out.add(i); return; }
    const fa = topo.faces[u[0]], fb = topo.faces[u[1]];
    if (fa.out === fb.out && (!names || fa.name === fb.name) && sameSurface(fa.s, fb.s)) out.add(i);
  });
  return out;
}

/** Seams, poles and the cuts between pieces of one face taken out: pieces become one face again, loops are re-linked round the
 *  removed edges, unused vertices are dropped. */
export function seamless(topo) {
  const drop = immaterialEdges(topo);
  // pieces joined across a dropped edge are one face
  const parent = topo.faces.map((_, i) => i), find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const uses = topo.edges.map(() => []);
  topo.faces.forEach((f, fi) => { for (const loop of f.loops) for (const ce of loop) uses[Math.abs(ce) - 1].push(fi); });
  for (const i of drop) { const u = uses[i]; if (u.length === 2 && u[0] !== u[1]) parent[find(u[0])] = find(u[1]); }
  const groups = new Map();
  topo.faces.forEach((f, fi) => { const g = find(fi); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(fi); });
  const faces = [];
  for (const members of groups.values()) {
    // every co-edge of the group, with the one that follows it in its loop
    const next = new Map(), prev = new Map();
    for (const fi of members) for (const loop of topo.faces[fi].loops) loop.forEach((ce, k) => { const nx = loop[(k + 1) % loop.length]; next.set(ce, nx); prev.set(nx, ce); });
    // a dropped edge has both its co-edges here: what came before one continues with what came after the other
    for (const ce of [...next.keys()]) {
      if (ce < 0 || !drop.has(ce - 1)) continue;
      const a = ce, b = -ce;
      if (!next.has(b)) throw new Refused('seam');
      const pa = prev.get(a), na = next.get(a), pb = prev.get(b), nb = next.get(b);
      next.delete(a); next.delete(b); prev.delete(a); prev.delete(b);
      const gone = (x) => x === a || x === b;
      if (!gone(pa) && !gone(nb)) { next.set(pa, nb); prev.set(nb, pa); }
      if (!gone(pb) && !gone(na)) { next.set(pb, na); prev.set(na, pb); }
    }
    const loops = [], seen = new Set();
    for (const start of next.keys()) {
      if (seen.has(start) || drop.has(Math.abs(start) - 1)) continue;
      const loop = []; let ce = start, guard = 0;
      while (!seen.has(ce)) { seen.add(ce); loop.push(ce); ce = next.get(ce); if (ce === undefined || ++guard > 1e6) throw new Refused('seam'); }
      if (ce !== start) throw new Refused('seam');
      loops.push(loop);
    }
    const first = topo.faces[members[0]];
    faces.push({ ...first, loops });
  }
  // renumber what is left
  const edgeAt = new Map(), vertexAt = new Map(), edges = [], vertices = [];
  const vtx = (v) => { if (!vertexAt.has(v)) { vertexAt.set(v, vertices.length); vertices.push(topo.vertices[v].slice()); } return vertexAt.get(v); };
  topo.edges.forEach((e, i) => { if (drop.has(i)) return; edgeAt.set(i, edges.length); edges.push({ c: e.c, t: e.t.slice(), v: [vtx(e.v[0]), vtx(e.v[1])] }); });
  for (const f of faces) f.loops = f.loops.map((loop) => loop.map((ce) => (ce > 0 ? 1 : -1) * (edgeAt.get(Math.abs(ce) - 1) + 1)));
  return { vertices, edges, faces };
}

const curvePoint = (c, t) => (c.kind === 'line' ? [c.p[0] + t * c.d[0], c.p[1] + t * c.d[1], c.p[2] + t * c.d[2]]
  : [0, 1, 2].map((k) => c.c[k] + c.a * Math.cos(t) * c.x[k] + c.b * Math.sin(t) * c.y[k]));
/** The surface kinds cc-nurbs's exact topology holds: a torus too once the library handed in has it (0.12 KRN.1 phase 2). */
const ccSurfaces = (N) => (N && N.brep && typeof N.brep.torusBrep === 'function' ? [...CC_SURFACES, 'torus'] : CC_SURFACES);
/** Does the library handed in hold free-form faces and fitted edges in its topology (0.12 KRN.1 phase 3)? */
const holdsFreeform = (N) => !!(N && N.freeform && typeof N.freeform.trimFor === 'function' && typeof N.freeform.uvOn === 'function' && N.analytic && typeof N.analytic.bsplineCurve === 'function' && N.curve && N.surface);

// ------------------------------------------------------------------------------------------------ records, one shape to the other

const isNums = (a) => Array.isArray(a) && a.every((x) => typeof x === 'number' && Number.isFinite(x));
/** The module's `nurbs` curve record → a cc-nurbs NURBS curve { deg, knots, cvs, w } (control points as they are: not weighted). */
export function ccCurve(c) {
  if (!c || !Number.isInteger(c.degree) || !isNums(c.knots) || !isNums(c.cps) || c.cps.length % 3 || (c.w != null && (!isNums(c.w) || c.w.length !== c.cps.length / 3))) throw new Refused('edge_record');
  const cvs = [];
  for (let i = 0; i + 2 < c.cps.length; i += 3) cvs.push([c.cps[i], c.cps[i + 1], c.cps[i + 2]]);
  if (c.knots.length !== cvs.length + c.degree + 1) throw new Refused('edge_record');
  return { deg: c.degree, knots: c.knots.slice(), cvs, w: c.w && c.w.some((x) => x !== 1) ? c.w.slice() : null };
}
/** A cc-nurbs NURBS curve → the module's `nurbs` curve record. */
export function smCurve(curve) {
  const out = { kind: 'nurbs', degree: curve.deg, knots: curve.knots.slice(), cps: curve.cvs.flatMap((p) => [p[0], p[1], p[2]]) };
  if (curve.w) out.w = curve.w.slice();
  return out;
}
/** The module's `nurbs` surface record → a cc-nurbs surface { degU, degV, knotsU, knotsV, cvs[i][j], w }: cps run u outer, v inner
 *  (the point of control row i, column j is cps[(i · nv + j) · 3 …]); the points are not multiplied by their weights. */
export function ccSurface(s) {
  if (!s || !Number.isInteger(s.du) || !Number.isInteger(s.dv) || !isNums(s.ku) || !isNums(s.kv) || !isNums(s.cps)) throw new Refused('surface_record');
  const nu = s.ku.length - s.du - 1, nv = s.kv.length - s.dv - 1;
  if (!(nu > s.du && nv > s.dv) || s.cps.length !== nu * nv * 3 || (s.w != null && (!isNums(s.w) || s.w.length !== nu * nv))) throw new Refused('surface_record');
  const cvs = [], w = s.w && s.w.some((x) => x !== 1) ? [] : null;
  for (let i = 0; i < nu; i++) {
    const row = [], wr = [];
    for (let j = 0; j < nv; j++) { const k = (i * nv + j) * 3; row.push([s.cps[k], s.cps[k + 1], s.cps[k + 2]]); if (w) wr.push(s.w[i * nv + j]); }
    cvs.push(row); if (w) w.push(wr);
  }
  return { degU: s.du, degV: s.dv, knotsU: s.ku.slice(), knotsV: s.kv.slice(), cvs, w };
}
/** A cc-nurbs surface → the module's `nurbs` surface record. */
export function smSurface(surface) {
  const nu = surface.cvs.length, nv = surface.cvs[0].length;
  const out = { kind: 'nurbs', du: surface.degU, dv: surface.degV, nu, nv, ku: surface.knotsU.slice(), kv: surface.knotsV.slice(), cps: surface.cvs.flatMap((row) => row.flatMap((p) => [p[0], p[1], p[2]])) };
  if (surface.w) out.w = surface.w.flatMap((row) => row.slice());
  return out;
}

// ------------------------------------------------------------------------------------------------ kernel → cc-nurbs

/** A fitted edge's end may be this far from the vertex it shares (mm): the kernel joins such curves within its body tolerance
 *  (1e-5 mm by default: this line), where an exact edge is held to 1e-9. Beyond it the topology is not handed over (`edge_off_vertex`). */
export const FITTED_JOIN = 1e-5;

/** The solid as cc-nurbs topology (`brep`, lib/nurbs/brep.js), or a Refused: every face one of the analytic surfaces cc-nurbs
 *  holds, every edge that bounds something a line, circle or ellipse, and every edge END within `join` (1e-9 mm, the brief's line
 *  for "exact") of the vertex it shares: a topology whose curves do not meet where it says is not handed over as exact.
 *  Unless opts.exactOnly (and when the library handed in holds them): a `nurbs` face comes as { kind: 'nurbs' } with its surface
 *  in `free` (Map: face → cc-nurbs surface), a `nurbs` edge as a FITTED B-spline record whose `dev` is its largest distance from
 *  its faces' surfaces, measured here. → { brep, faces, free, fitted (how many edges), dev (the largest), gap (the largest
 *  distance of a fitted edge's end from its vertex) } */
export function ccBrep(N, topo, { join = 1e-9, exactOnly = false } = {}) {
  if (!N || !N.brep) throw new Refused('no_nurbs_library');
  const kinds = ccSurfaces(N), wide = !exactOnly && holdsFreeform(N);
  for (const f of topo.faces) {
    if (!kinds.includes(f.s.kind) && !(wide && f.s.kind === 'nurbs')) throw new Refused('surface_' + f.s.kind);
    if (f.out !== 1 && f.out !== -1) throw new Refused('topology');
  }
  const t = seamless(topo), A = N.analytic;
  let fitted = 0, gap = 0;
  const edges = t.edges.map((e) => {
    if (CC_CURVES.includes(e.c.kind)) {
      for (const k of [0, 1]) { const p = curvePoint(e.c, e.t[k]), v = t.vertices[e.v[k]]; if (len(sub(p, v)) > join) throw new Refused('edge_off_vertex', { gap: len(sub(p, v)) }); }
      return e;
    }
    if (!(wide && e.c.kind === 'nurbs')) throw new Refused('edge_' + e.c.kind);
    let curve;
    try { curve = N.curve.cleanCurve(ccCurve(e.c), { maxCvs: 4096 }); } catch (err) { if (err instanceof Refused) throw err; throw new Refused('edge_record'); }
    const [a, b] = N.curve.domain(curve), eps = 1e-12 * (1 + Math.abs(b - a));
    if (!(e.t[0] >= a - eps && e.t[1] <= b + eps && e.t[1] > e.t[0])) throw new Refused('edge_span');
    const tt = [Math.max(a, e.t[0]), Math.min(b, e.t[1])], rec = A.bsplineCurve(curve, 0);
    for (const k of [0, 1]) { const g = len(sub(A.cpoint(rec, tt[k]), t.vertices[e.v[k]])); if (g > FITTED_JOIN) throw new Refused('edge_off_vertex', { gap: g, fitted: true }); if (g > gap) gap = g; }
    fitted++;
    return { c: rec, t: tt, v: e.v };
  });
  // the faces: a free-form one keeps its own surface, unless cc-nurbs recognises that surface as one of its analytic ones (its
  // own rule, 1e-9 of the size; its untrusted-input check would not take such a face as free-form): then the record it reads
  const free = new Map(), surfaces = [], faces = [];
  t.faces.forEach((f, i) => {
    let rec = f.s, out = f.out;
    if (rec.kind === 'nurbs') {
      let surface;
      try { surface = N.surface.cleanSurface(ccSurface(rec)); } catch (err) { if (err instanceof Refused) throw err; throw new Refused('surface_record'); }
      const g = A.recognise(surface);
      if (g.rec && g.map) {
        // `out` was against the patch's own normal Su × Sv; the record has its own natural normal
        const [ua, ub] = N.surface.domainU(surface), [va, vb] = N.surface.domainV(surface), D = N.surface.derivs(surface, ua + (ub - ua) * 0.37, va + (vb - va) * 0.41, 1);
        if (dot(cross(D[1][0], D[0][1]), A.normalAt(g.rec, D[0][0])) < 0) out = -out;
        rec = g.rec;
      } else { free.set(i, surface); rec = { kind: 'nurbs' }; }
    }
    surfaces.push(rec); faces.push({ s: i, out, loops: f.loops });
  });
  const brep = { v: 1, surfaces, vertices: t.vertices, edges, faces };
  if (!N.brep.check(brep).ok) throw new Refused('topology');
  // how far each fitted edge is from the surfaces of the faces it bounds: measured, and written into its record
  let dev = 0;
  if (fitted) {
    const users = edges.map(() => new Set());
    faces.forEach((f, k) => f.loops.forEach((L) => L.forEach((ce) => users[Math.abs(ce) - 1].add(k))));
    edges.forEach((e, i) => {
      if (e.c.kind !== 'bspline') return;
      let d = 0;
      for (const k of users[i]) {
        const at = free.has(k) ? N.freeform.uvOn(free.get(k), e.c, e.t) : null;
        for (let j = 0; j < 33; j++) { const tj = e.t[0] + (e.t[1] - e.t[0]) * (j + 0.37) / 33, x = at ? at(tj).off : A.sdist(surfaces[k], A.cpoint(e.c, tj)); if (!(x <= d)) d = x; }
      }
      if (!Number.isFinite(d)) throw new Refused('edge_off_surface');
      e.c.dev = d; if (d > dev) dev = d;
    });
  }
  return { brep, faces: t.faces, free, fitted, dev, gap };
}

/** Volume, area and centroid by cc-nurbs's EXACT measure (line integrals along the exact edge curves, no triangles, no fitted trim
 *  curves) over this solid's topology → { volume, area, centroid } | null when the solid cannot be written as cc-nurbs topology
 *  or the library's measure does not give finite numbers. `why` on the returned null is not kept: ask ccBrep for the reason. */
export function exactMeasure(N, topo) {
  try {
    const { brep } = ccBrep(N, topo, { exactOnly: true });
    if (typeof N.brep.measurable === 'function' && !N.brep.measurable(brep)) return null;
    const m = N.brep.measure(brep);
    if (!m || !Number.isFinite(m.volume) || !(m.volume > 0) || !Number.isFinite(m.area) || !m.centroid || !m.centroid.every(Number.isFinite)) return null;
    return { volume: m.volume, area: m.area, centroid: m.centroid.slice() };
  } catch (e) { return null; }
}

/** A loop of a face on a patch closed in one direction, turned so that it starts at a vertex on the patch's seam when it has one
 *  there (cc-nurbs's freeform.trimFor lays the band between two loops out from where they meet the seam). */
function fromSeam(N, surface, brep, loop) {
  const W = N.ssi && typeof N.ssi.wrap === 'function' ? N.ssi.wrap(surface) : null;
  if (!W || (!W.cu && !W.cv) || loop.length < 2) return loop;
  const k = W.cu ? 0 : 1, dom = k ? W.dv : W.du, span = dom[1] - dom[0];
  for (let i = 0; i < loop.length; i++) {
    const ce = loop[i], e = brep.edges[Math.abs(ce) - 1], p = brep.vertices[ce > 0 ? e.v[0] : e.v[1]];
    const cp = N.surface.closestPoint(surface, p), uv = cp.uv || [cp.u, cp.v];
    if (Math.min(Math.abs(uv[k] - dom[0]), Math.abs(uv[k] - dom[1])) <= 1e-9 * span) return [...loop.slice(i), ...loop.slice(0, i)];
  }
  return loop;
}

export function toCcNurbs(N, topo, { name = '', tol } = {}) {
  if (!N || !N.brep || !N.solid || !N.doc) throw new Refused('no_nurbs_library');
  const { brep, faces: tFaces, free, fitted, dev, gap } = ccBrep(N, topo);
  const t = { faces: tFaces }, mixed = free.size > 0 || fitted > 0;
  const chord = typeof tol === 'number' && tol > 0 ? tol : N.solid.TOL;
  let made;
  try {
    // a free-form face is laid out on its own patch (cc-nurbs's toFaces lays out the analytic ones)
    let reuse = null;
    if (free.size) {
      reuse = new Map();
      for (const [i, surface] of free) {
        const f = brep.faces[i];
        f.loops = f.loops.map((L) => fromSeam(N, surface, brep, L));
        reuse.set(i, N.freeform.trimFor(surface, f.loops.map((L) => L.map((ce) => { const e = brep.edges[Math.abs(ce) - 1]; return { c: e.c, t: e.t, fwd: ce > 0 }; })), f.out, chord));
      }
    }
    const laid = N.brep.toFaces(brep, reuse ? { tol: chord, reuse } : { tol: chord });
    if (mixed) {
      // As cc-nurbs's own Booleans finish a result that carries topology: the items, the topology with their fingerprints, and
      // the display check — the faces' polygon trims joined BY THE TOPOLOGY into one closed mesh (solid.sew with `brep`); a
      // solid that could not be drawn is refused (`display_open`, cc-nurbs's own word for it), not handed over.
      const items = laid.items.map((it, i) => ({ id: 's' + (i + 1), name: typeof t.faces[i].name === 'string' ? t.faces[i].name : '', kind: 'surface', surface: it.surface, ...(it.trim ? { trim: it.trim } : {}), ...(Array.isArray(t.faces[i].aka) && t.faces[i].aka.length ? { aka: t.faces[i].aka.slice() } : {}) }));
      const withTopology = { ...N.brep.withSig(laid.brep, items), tol: chord };
      let sewn = null;
      try { sewn = N.solid.sew(items, { tol: chord, brep: withTopology }); } catch (e) { sewn = null; }
      if (!sewn || !sewn.closed) throw new Refused('display_open', sewn ? { openEdges: sewn.openEdges, nonManifold: sewn.nonManifold } : {});
      made = { doc: { ...N.doc.newDoc(), items, solids: [{ id: 'b1', name: typeof name === 'string' ? name : '', faces: items.map((i) => i.id), brep: withTopology }] }, id: 'b1' };
    } else {
    const r = N.solid.addFaces(N.doc.newDoc(), laid.items.map((it, i) => ({ surface: it.surface, trim: it.trim, name: t.faces[i].name, aka: t.faces[i].aka })), name, chord);
    const its = N.solid.facesOf(r.doc, r.id);
    const withTopology = N.brep.withSig(laid.brep, its);
    made = { doc: { ...r.doc, solids: r.doc.solids.map((b) => (b.id === r.id ? { ...b, brep: withTopology } : b)) }, id: r.id };
    }
  } catch (e) {
    if (e instanceof Refused) throw e;
    if (e && typeof e.why === 'string') throw new Refused(e.why);          // analytic.Refuse: a face cannot be laid out in one patch
    if (e && typeof e.code === 'string') throw new Refused(e.code.replace(/^nurbs\.err\./, ''));
    throw e;
  }
  // through cc-nurbs's own untrusted-input check: the topology is kept only when it is the topology of exactly these faces
  const doc = N.doc.cleanDoc(JSON.parse(JSON.stringify(made.doc)));
  const why = N.solid.exactWhy(doc, made.id);
  // a solid with a free-form face or a fitted edge is no EXACT solid in cc-nurbs (it says which), and that is what it is handed
  // over as; anything else means its check did not keep the topology
  if (why && !(mixed && (why === 'surface_other' || why === 'edge_fitted') && N.solid.topologyOf(doc, made.id))) throw new Refused(why);
  if (!mixed) return { doc };
  // and cc-nurbs must be able to MEASURE it from that topology (its measureAny: 'exact', 'surface' or 'approximate' by what it
  // finds, the fitted edges' distance measured again there); a solid it cannot measure would arrive as a sewn mesh's numbers
  let m = null;
  try { m = typeof N.solid.measureAny === 'function' ? N.solid.measureAny(doc, made.id) : null; } catch (e) { if (!(e && (typeof e.why === 'string' || typeof e.code === 'string'))) throw e; }
  if (!m || !Number.isFinite(m.volume) || !(m.volume > 0)) throw new Refused('measure');
  return { doc, fitted: { edges: fitted, dev, gap }, freeFaces: free.size, measured: { volume: m.volume, area: m.area, method: m.method, fitted: m.fitted, dev: m.dev } };
}

// ------------------------------------------------------------------------------------------------ cc-nurbs → kernel

/** opts.frames: Map(face index → { z, turn }) — a SPHERE face written on another frame of the same sphere (axis z; its first
 *  loop turned to start `turn` co-edges on): see sphereFrames. */
export function fromCcNurbs(N, data, { frames = null } = {}) {
  const doc = data && data.doc, solid = doc && Array.isArray(doc.solids) ? doc.solids[0] : null;
  if (!solid) throw new Refused('no_solid');
  const brep = solid.brep;
  if (!brep || !Array.isArray(brep.faces)) throw new Refused('no_topology');
  const items = solid.faces.map((fid) => doc.items.find((i) => i.id === fid) || null);
  const raw = items.map((it, k) => (it && it.name) || 'f' + k), seen = new Map();
  for (const n of raw) seen.set(n, (seen.get(n) || 0) + 1);
  // cc-nurbs gives every face of a primitive the solid's name: a name shared by several faces gets the face's number
  const names = raw.map((n, k) => (seen.get(n) > 1 ? n + '.f' + k : n));
  const handover = { fitted: 0, fitDev: 0, splineEdges: 0, freeFaces: 0, cuts: 0, reframed: 0 };
  const wide = holdsFreeform(N);
  const curves = [];   // per edge: its cc-nurbs curve when it is sent as a spline, else null
  const edges = brep.edges.map((e, ei) => {
    const c = e.c, kind = c && c.kind;
    curves[ei] = null;
    if (CC_CURVES.includes(kind)) return { c, t: e.t.slice(), v: e.v.slice() };
    if (!wide || (kind !== 'bspline' && kind !== 'ssi')) throw new Refused('edge_' + kind);
    let curve;
    try {
      if (kind === 'ssi') {
        // a formula curve: the module has no such record. Fitted within analytic.FIT_TOL (1e-6 mm) of the formula, measured
        const f = N.analytic.fitSsi(c, e.t[0], e.t[1]);
        if (!f || !f.curve || !(f.dev <= N.analytic.FIT_TOL)) throw new Refused('edge_fit', { dev: f && f.dev });
        curve = f.curve; handover.fitted++; if (f.dev > handover.fitDev) handover.fitDev = f.dev;
      } else {
        // the piece of the curve the edge uses, as a curve of its own (the module takes a spline edge whole)
        curve = N.curve.cleanCurve(c.curve, { maxCvs: 4096 });
        const [a, b] = N.curve.domain(curve), eps = 1e-12 * (1 + Math.abs(b - a));
        if (e.t[0] < a - eps || e.t[1] > b + eps) throw new Refused('edge_span');
        if (e.t[0] > a + eps || e.t[1] < b - eps) curve = N.curve.segment(curve, e.t[0], e.t[1]);
        if (c.fitted !== false) { handover.splineEdges++; }
      }
    } catch (err) { if (err instanceof Refused) throw err; if (err && typeof err.code === 'string') throw new Refused(err.code.replace(/^nurbs\.err\./, '')); if (err && typeof err.why === 'string') throw new Refused(err.why); throw err; }
    curves[ei] = curve;
    return { c: smCurve(curve), t: N.curve.domain(curve), v: e.v.slice() };
  });
  const faces = brep.faces.map((f, k) => {
    let rec = brep.surfaces[f.s];
    if (rec && rec.kind === 'nurbs') {
      if (!wide || !items[k] || !items[k].surface) throw new Refused('surface_nurbs');
      rec = smSurface(items[k].surface); handover.freeFaces++;
    }
    return { name: names[k], ...(items[k] && Array.isArray(items[k].aka) && items[k].aka.length ? { aka: items[k].aka.slice() } : {}), s: rec, out: f.out, loops: f.loops.map((L) => L.slice()) };
  });
  const vertices = brep.vertices.map((p) => p.slice());
  if (frames) for (const [k, fr] of frames) {
    const f = faces[k];
    if (!f || f.s.kind !== 'sphere' || !fr || !Array.isArray(fr.z)) continue;
    const z = unit(fr.z), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z));
    f.s = { ...f.s, x, y: cross(z, x), z };
    if (fr.turn && f.loops.length) { const L = f.loops[0], q = fr.turn % L.length; f.loops[0] = [...L.slice(q), ...L.slice(0, q)]; }
    handover.reframed++;
  }
  if (curves.some(Boolean)) cutAtSeams(N, vertices, edges, faces, curves, handover);
  return { vertices, edges, faces, handover };
}

/**
 * A sphere has no axis of its own, but the kernel's sphere has one, with two poles and a seam, and its trimming refuses some
 * faces on some frames (measured: a ball with a pocket in its side is refused with both poles on the face and taken with a pole
 * inside the pocket; status 1001, no trail). Every frame describes the SAME sphere, so when the module refuses a sphere face
 * (`import_trim`) the hand-over may offer it again on another: first an axis through the middle of each of the face's loops (a
 * pole inside a hole, off the face), then the record's own x and y and two skew ones; each with the first loop started at its
 * first four co-edges (the seam goes through that start). → [{ z, turn }], the plain data's face `k` being a sphere, else [].
 * Whether a frame is taken is the kernel's answer; the solid that results is checked like any other (it must stitch closed, and
 * its volume is compared with the source's).
 */
export function sphereFrames(plain, k) {
  const f = plain && plain.faces && plain.faces[k];
  if (!f || !f.s || f.s.kind !== 'sphere' || !f.loops.length) return [];
  const o = f.s.o, axes = [];
  for (const L of f.loops) {
    const m = [0, 0, 0]; let n = 0;
    for (const ce of L) {
      const e = plain.edges[Math.abs(ce) - 1];
      if (e.c.kind === 'nurbs') { for (let i = 0; i + 2 < e.c.cps.length; i += 3) { m[0] += e.c.cps[i]; m[1] += e.c.cps[i + 1]; m[2] += e.c.cps[i + 2]; n++; } continue; }
      for (let i = 0; i < 8; i++) { const p = curvePoint(e.c, e.t[0] + (e.t[1] - e.t[0]) * (i + 0.5) / 8); m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; n++; }
    }
    const d = n ? sub([m[0] / n, m[1] / n, m[2] / n], o) : [0, 0, 0];
    if (len(d) > 1e-6 * f.s.r) axes.push(unit(d));
  }
  const x = unit(f.s.x), y = unit(f.s.y), z = cross(x, y), mix = (a, b, c) => unit([0, 1, 2].map((q) => a * x[q] + b * y[q] + c * z[q]));
  axes.push(x, y, mix(0.3, 0.7, 0.648), mix(-0.61, 0.35, 0.71));
  const out = [], turns = Math.min(4, f.loops[0].length);
  for (const ax of axes) for (let q = 0; q < turns; q++) out.push({ z: ax, turn: q });
  return out;
}

const TURNED = ['cylinder', 'cone', 'sphere', 'torus'];
const unit = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * The module (bind_import.cpp) builds a closed surface with its seam through the START OF THE FACE'S FIRST CURVE (the half-plane
 * through the record's axis on that point's side; the record's own x when that point is on the axis) and cuts every line and
 * conic that crosses it; a spline edge it takes whole. Here the same seam is worked out for every such face that has a spline
 * edge, and each spline edge is cut where it crosses: a vertex is added and the edge becomes two (knot insertion: the same
 * curve). When the face has a line or conic to start from, its loops are turned so that one comes first (the order of a face's
 * loops and where a loop starts say nothing about the solid). Changes vertices, edges, faces and curves in place.
 */
function cutAtSeams(N, vertices, edges, faces, curves, handover) {
  const C = N.curve;
  // the size the module measures "on the axis" against: the box of every edge's samples (ends and 16 steps; a spline's control points)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], put = (p) => { for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } };
  edges.forEach((e, i) => {
    if (curves[i]) { for (const p of curves[i].cvs) put(p); return; }
    const n = e.c.kind === 'line' ? 1 : 16;
    for (let k = 0; k <= n; k++) put(curvePoint(e.c, e.t[0] + (e.t[1] - e.t[0]) * k / n));
  });
  const size = len(sub(hi, lo)) > 0 ? len(sub(hi, lo)) : 1;
  const at = (i, t) => (curves[i] ? C.point(curves[i], t) : curvePoint(edges[i].c, t));
  const startOf = (ce) => { const i = Math.abs(ce) - 1; return at(i, ce > 0 ? edges[i].t[0] : edges[i].t[1]); };
  const cuts = edges.map(() => []);
  for (const f of faces) {
    if (!TURNED.includes(f.s.kind) || !f.loops.length || !f.loops.some((L) => L.some((ce) => curves[Math.abs(ce) - 1]))) continue;
    const o = f.s.o, x = unit(f.s.x), y = unit(f.s.y), z = cross(x, y);
    const radial = (p) => { const q = sub(p, o), h = dot(q, z); return [q[0] - h * z[0], q[1] - h * z[1], q[2] - h * z[2]]; };
    if (curves[Math.abs(f.loops[0][0]) - 1]) {
      let found = null;
      f.loops.forEach((L, li) => L.forEach((ce, k) => { if (!found && !curves[Math.abs(ce) - 1] && len(radial(startOf(ce))) > 1e-9 * size) found = [li, k]; }));
      if (found) { const L = f.loops[found[0]], turned = [...L.slice(found[1]), ...L.slice(0, found[1])]; f.loops = [turned, ...f.loops.filter((_, li) => li !== found[0])]; }
    }
    const rad = radial(startOf(f.loops[0][0]));
    let sx = x, sy = y;
    if (len(rad) > 1e-9 * size) { sx = unit(rad); sy = cross(z, sx); }
    for (const L of f.loops) for (const ce of L) {
      const i = Math.abs(ce) - 1, cv = curves[i];
      if (!cv) continue;
      const [t0, t1] = edges[i].t, eps = 1e-9 * (t1 - t0);
      const w = (t) => dot(sub(C.point(cv, t), o), sy), u = (t) => dot(sub(C.point(cv, t), o), sx);
      // every knot span in steps short enough that the curve cannot leave and return across the half-plane unseen
      const ks = [...new Set(cv.knots.filter((k) => k > t0 && k < t1))].sort((a, b) => a - b), stops = [t0, ...ks, t1];
      let ta = t0, wa = w(t0);
      for (let q = 0; q + 1 < stops.length; q++) for (let j = 1; j <= 8; j++) {
        const tb = j === 8 ? stops[q + 1] : stops[q] + (stops[q + 1] - stops[q]) * j / 8, wb = w(tb);
        if ((wa < 0 && wb > 0) || (wa > 0 && wb < 0)) {
          let a = ta, b = tb, wl = wa;
          for (let k = 0; k < 80; k++) { const m = (a + b) / 2, wm = w(m); if ((wl < 0) === (wm < 0)) { a = m; wl = wm; } else b = m; }
          const t = (a + b) / 2;
          if (u(t) > 0 && t > t0 + eps && t < t1 - eps) cuts[i].push(t);
        } else if (wb === 0 && tb < t1 && u(tb) > 0) cuts[i].push(tb);
        ta = tb; wa = wb;
      }
    }
  }
  if (!cuts.some((c) => c.length)) return;
  const pieces = edges.map(() => null), out = [], outCurves = [];
  edges.forEach((e, i) => {
    const span = e.t[1] - e.t[0], ts = cuts[i].sort((a, b) => a - b).filter((t, k, all) => k === 0 || t - all[k - 1] > 1e-9 * span);
    if (!ts.length) { pieces[i] = [out.length]; out.push(e); outCurves.push(curves[i]); return; }
    let cur = curves[i], va = e.v[0];
    const ids = [];
    for (const t of ts) {
      const [left, right] = C.split(cur, t), vn = vertices.length;
      vertices.push(C.point(curves[i], t));
      ids.push(out.length); out.push({ c: smCurve(left), t: C.domain(left), v: [va, vn] }); outCurves.push(left);
      cur = right; va = vn; handover.cuts++;
    }
    ids.push(out.length); out.push({ c: smCurve(cur), t: C.domain(cur), v: [va, e.v[1]] }); outCurves.push(cur);
    pieces[i] = ids;
  });
  for (const f of faces) f.loops = f.loops.map((L) => L.flatMap((ce) => { const ids = pieces[Math.abs(ce) - 1]; return ce > 0 ? ids.map((k) => k + 1) : ids.slice().reverse().map((k) => -(k + 1)); }));
  edges.length = 0; for (const e of out) edges.push(e);
  curves.length = 0; for (const c of outCurves) curves.push(c);
}

// ------------------------------------------------------------------------------------------------ a solid moved or mirrored (0.12 phase 3c)

/**
 * Plain topology moved by M (16 numbers row by row; orthonormal 3 × 3: a rigid motion, or a reflection when the determinant is −1).
 * Analytic records only (a spline curve or a free-form face is refused: `transform_spline`). A reflection keeps every frame
 * right-handed (x′ = Rx, y′ = −Ry) and turns every loop the other way round. Every face name (and aka) + suffix.
 */
export function movedTopology(topo, M, suffix = '') {
  if (!Array.isArray(M) || M.length !== 16 || !M.every((x) => typeof x === 'number' && Number.isFinite(x))) throw new Refused('matrix');
  const R = [[M[0], M[1], M[2]], [M[4], M[5], M[6]], [M[8], M[9], M[10]]];
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) if (Math.abs(dot(R[i], R[j]) - (i === j ? 1 : 0)) > 1e-12) throw new Refused('matrix');
  const mirror = dot(R[0], cross(R[1], R[2])) < 0;
  const P = (p) => [dot(R[0], p) + M[3], dot(R[1], p) + M[7], dot(R[2], p) + M[11]], D = (d) => [dot(R[0], d), dot(R[1], d), dot(R[2], d)];
  const Dm = (d) => { const q = D(d); return mirror ? [-q[0], -q[1], -q[2]] : q; };
  const curve = (c) => {
    if (c.kind === 'line') return { kind: 'line', p: P(c.p), d: D(c.d) };
    if (c.kind === 'circle' || c.kind === 'ellipse') return { ...c, c: P(c.c), x: D(c.x), y: D(c.y) };
    throw new Refused('transform_spline', { curve: c.kind });
  };
  const surf = (r) => {
    if (r.kind === 'plane') { const x = D(r.x), y = Dm(r.y); return { ...r, o: P(r.o), x, y, n: D(r.n), ...(r.z ? { z: D(r.z) } : {}) }; }
    if (['cylinder', 'cone', 'sphere', 'torus'].includes(r.kind)) return { ...r, o: P(r.o), x: D(r.x), y: Dm(r.y), z: D(r.z) };
    throw new Refused('transform_spline', { surface: r.kind });
  };
  return {
    vertices: topo.vertices.map(P),
    edges: topo.edges.map((e) => ({ c: e.c ? curve(e.c) : e.c, t: e.t.slice(), v: e.v.slice() })),
    faces: topo.faces.map((f) => ({ name: (f.name || '') + suffix, ...(Array.isArray(f.aka) && f.aka.length ? { aka: f.aka.map((a) => a + suffix) } : {}), s: surf(f.s), out: f.out, loops: f.loops.map((L) => (mirror ? L.slice().reverse().map((ce) => -ce) : L.slice())) })),
  };
}
