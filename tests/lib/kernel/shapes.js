/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel is a standalone library; a refusal is a code (ShapeRefuse.why), the host words it. */
/**
 * shapes.js — cc-kernel (0.12 KRN.1 phase 3c): exact solids written as PLAIN TOPOLOGY, the hand-over shape both exact engines
 * read (`importSolid` format 'krn.topo'; the `smlib` engine's 'krn.smlib' is the same shape). Planes, cylinders, cones, spheres
 * and tori bounded by lines and circles; nothing is tessellated or fitted. DOM-free, no imports. Written from the plain
 * definitions of the shapes (a prism, a solid of revolution); no kernel's code was read. Moved here from PartCraft's
 * krn-tools.js (phase 3b), so that no host writes topology itself; the `nurbs` engine's feature('extrude' | 'revolve') calls it.
 *
 *   topo = { vertices: [[x, y, z]], edges: [{ c: curve, t: [t0, t1], v: [a, b] }],
 *            faces: [{ name, aka?: [name], s: surface, out: ±1, loops: [[±(edge + 1)]] }], box: { min, max } }
 *   surface records: plane { o, x, y, n } · cylinder { o, x, y, z, r } · cone { o (apex), x, y, z, a (half angle) }
 *     · sphere { o, x, y, z, r } · torus { o, x, y, z, R, r }     curve records: line { p, d } · circle { c, x, y, a, b }
 *   A loop runs counter-clockwise about the face's OUTWARD normal; out = 1 when that is the record's natural normal.
 *
 *   prism(group, frame, z0, h, name, { d0 = 0, d1 = 0 })
 *       group = { outer: { segs, circleCcw: true }, holes: [{ segs, circleCcw: false }] }: closed loops in the frame's plane,
 *         the outer one counter-clockwise, holes clockwise (the material is on the LEFT of every segment).
 *         seg = { type: 'line', a, b } | { type: 'arc', a, b, c, r, mid } | { type: 'circle', c, r } (2-D points)
 *       frame = { o, x, y, n }; the solid runs from z0 to z0 + h along n.   name(kind, seg) → a face's name; kind 'start' | 'end' | 'side'
 *       d0, d1 (a TAPERED prism): how far the section is drawn in from the profile at z0 and at z0 + h (negative = out), linear
 *         between. A line then sweeps a tilted plane and an arc a cone; corners between lines are mitred; an arc must meet its
 *         neighbours tangentially (else the side between them would be a conic the records do not hold: refused `taper_profile`).
 *       lean (a SHEARED prism, 0.16): a world vector square to n, how far the section moves sideways per unit of height; level z
 *         is the outline moved by z · lean. Loops of lines only (every side stays a plane); an arc or a circle would sweep an
 *         elliptic cylinder, which the records do not hold: refused `lean_round`. Not together with a taper.
 *   revolved(loops, A, U, N, name, { angle = 2π })
 *       loops = [poly, …]: closed polygons of (r, z) points in the half plane r ≥ 0, the first counter-clockwise, holes clockwise
 *         (material on the left). poly[i] = { p: [r, z], arc?: { c: [r, z], ccw } }: the segment from poly[i] to poly[i + 1] is a
 *         line, or the arc about c. A = a point of the axis (z = 0), U = its direction, N = a unit vector square to U (r at angle 0).
 *       angle < 2π: a partial turn from the profile's own plane, counter-clockwise about U, with two flat caps.
 *       name(i, loop) → the name of the face segment i of that loop sweeps; name('start' | 'end') → a cap's name
 *   moveTopo(topo, M, suffix = '')   a copy moved by M (16 numbers row by row; orthonormal 3 × 3: a rigid motion, or a reflection
 *       when its determinant is −1), every face name (and aka) + suffix
 *   mergeTopo([topo])                several closed shells as one solid's topology (shells that do not touch)
 *   boxOf(vertices, edges, faces) → { min, max }
 * ShapeRefuse(why, vars): a shape this file does not write. Codes: depth · profile · spline_side · taper_profile · taper_collapse ·
 *   profile_crosses_axis · revolve_arc (a spindle) · revolve_angle · matrix.
 */
export class ShapeRefuse extends Error { constructor(why, vars = {}) { super(why); this.name = 'ShapeRefuse'; this.why = why; this.vars = vars; } }
const refuse = (why, vars) => { throw new ShapeRefuse(why, vars); };
const TAU = 2 * Math.PI;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const norm = (a) => { const l = len(a); return l > 0 ? mul(a, 1 / l) : refuse('profile'); };
const wrap = (a) => a - TAU * Math.floor(a / TAU);

export function boxOf(vertices, edges, faces = []) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const put = (p, r = 0) => { for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k] - r); max[k] = Math.max(max[k], p[k] + r); } };
  for (const p of vertices) put(p);
  for (const e of edges) if (e.c.kind === 'circle') put(e.c.c, e.c.a);
  for (const f of faces) if (f.s.kind === 'sphere') put(f.s.o, f.s.r); else if (f.s.kind === 'torus') put(f.s.o, f.s.R + f.s.r);
  return { min, max };
}

/** The sweep of an arc segment: its turning sense (1 counter-clockwise), start angle and swept angle. */
function arcOf(s) {
  const aa = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), am = Math.atan2(s.mid[1] - s.c[1], s.mid[0] - s.c[0]), ab = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]);
  const sg = wrap(am - aa) < wrap(ab - aa) ? 1 : -1;   // counter-clockwise when the middle point comes before the end going that way
  return { sg, aa, sweep: wrap(sg * (ab - aa)) || TAU };
}

/** A loop drawn in by d (material on the left of every segment): each segment's own offset, corners mitred or tangent. */
function drawnIn(segs, d, scale) {
  const m = segs.length, eps = 1e-9 * scale;
  const geo = segs.map((s) => {
    if (s.type === 'line') { const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], L = Math.hypot(dx, dy); if (!(L > 0)) refuse('profile'); return { line: true, t: [dx / L, dy / L], nl: [-dy / L, dx / L], L }; }
    if (s.type === 'arc') { const a = arcOf(s), r = s.r - a.sg * d; if (!(r > eps)) refuse('taper_collapse'); return { line: false, ...a, r }; }
    return refuse('spline_side');
  });
  // the left normal of a segment at one of its ends (an arc's points to its centre when it turns counter-clockwise)
  const nAt = (i, end) => { const g = geo[i], s = segs[i]; if (g.line) return g.nl; const p = end ? s.b : s.a, v = [(s.c[0] - p[0]) / s.r, (s.c[1] - p[1]) / s.r]; return [v[0] * g.sg, v[1] * g.sg]; };
  const pts = segs.map((s, i) => {
    if (d === 0) return s.a;                                                                  // not drawn in: the profile's own corner
    const h = (i + m - 1) % m, n1 = nAt(h, true), n2 = nAt(i, false), c = n1[0] * n2[0] + n1[1] * n2[1];
    if (Math.abs(c - 1) <= 1e-9) return [s.a[0] + d * n2[0], s.a[1] + d * n2[1]];           // tangent: the point moves along the common normal
    if (!geo[h].line || !geo[i].line) refuse('taper_profile');
    if (1 + c < 1e-9) refuse('taper_profile');                                                // a cusp: the offset lines never meet
    return [s.a[0] + d * (n1[0] + n2[0]) / (1 + c), s.a[1] + d * (n1[1] + n2[1]) / (1 + c)];  // two lines: the mitre point
  });
  segs.forEach((s, i) => {
    if (!geo[i].line) return;
    const a = pts[i], b = pts[(i + 1) % m], l = (b[0] - a[0]) * geo[i].t[0] + (b[1] - a[1]) * geo[i].t[1];
    if (!(l > eps)) refuse('taper_collapse');
    geo[i].len = l;
  });
  return { pts, geo };
}

export function prism(group, frame, z0, h, name, { d0 = 0, d1 = 0, lean = null } = {}) {
  if (!(h > 0)) refuse('depth');
  const n = frame.n, vertices = [], edges = [], faces = [], taper = d0 !== 0 || d1 !== 0;
  if (lean && (taper || [group.outer, ...group.holes].some((l) => l.segs.some((s) => s.type !== 'line')))) refuse('lean_round');
  // the way the outline travels per unit of height: the normal, or the normal plus the lean
  const rise = lean ? add(n, lean) : n, riseLen = lean ? len(rise) : 1, u = lean ? mul(rise, 1 / riseLen) : n;
  const W = (p, z) => add(add(add(frame.o, mul(frame.x, p[0])), mul(frame.y, p[1])), mul(rise, z));
  const dir = (d) => add(mul(frame.x, d[0]), mul(frame.y, d[1]));
  const vtx = (p) => { vertices.push(p); return vertices.length - 1; };
  const edge = (c, t, v) => { edges.push({ c, t, v }); return edges.length; };   // the co-edge number (index + 1)
  let scale = 1;
  for (const loop of [group.outer, ...group.holes]) for (const s of loop.segs) for (const p of [s.a, s.b, s.c]) if (p) scale = Math.max(scale, Math.abs(p[0]), Math.abs(p[1]));
  /** The surface a circle of radius r0 at z0 and r1 at z0 + h about c sweeps: a cylinder, or the cone through both. */
  const round = (c, r0, r1) => {
    if (Math.abs(r1 - r0) <= 1e-12 * scale) return { kind: 'cylinder', o: W(c, z0), x: frame.x, y: frame.y, z: n, r: r0 };
    const k = (r1 - r0) / h, up = k > 0, za = z0 - r0 / k;
    return { kind: 'cone', o: W(c, za), x: frame.x, y: up ? frame.y : mul(frame.y, -1), z: up ? n : mul(n, -1), a: Math.atan(Math.abs(k)) };
  };
  const startLoops = [], endLoops = [];
  for (const loop of [group.outer, ...group.holes]) {
    const segs = loop.segs;
    if (segs.length === 1 && segs[0].type === 'circle') {
      // a whole circle: one closed edge at each end, one vertex each, no seam
      const s = segs[0], sg = loop.circleCcw ? 1 : -1, r0 = s.r - sg * d0, r1 = s.r - sg * d1;
      if (!(r0 > 1e-9 * scale) || !(r1 > 1e-9 * scale)) refuse('taper_collapse');
      const vb = vtx(W([s.c[0] + r0, s.c[1]], z0)), vt = vtx(W([s.c[0] + r1, s.c[1]], z0 + h));
      const x = frame.x, y = mul(frame.y, sg);
      const eb = edge({ kind: 'circle', c: W(s.c, z0), x, y, a: r0, b: r0 }, [0, TAU], [vb, vb]);
      const et = edge({ kind: 'circle', c: W(s.c, z0 + h), x, y, a: r1, b: r1 }, [0, TAU], [vt, vt]);
      faces.push({ name: name('side', s), s: round(s.c, r0, r1), out: sg, loops: [[eb], [-et]] });
      startLoops.push([-eb]); endLoops.push([et]);
      continue;
    }
    if (segs.length < 2) refuse('profile');
    if (segs.some((s) => s.type === 'circle')) refuse('profile');
    const m = segs.length, lo = drawnIn(segs, d0, scale), hi = taper ? drawnIn(segs, d1, scale) : lo;
    const vb = lo.pts.map((p) => vtx(W(p, z0))), vt = hi.pts.map((p) => vtx(W(p, z0 + h)));
    const ev = segs.map((s, i) => {
      if (!taper) return edge({ kind: 'line', p: vertices[vb[i]], d: u }, [0, h * riseLen], [vb[i], vt[i]]);
      const dd = sub(vertices[vt[i]], vertices[vb[i]]), L = len(dd);
      return edge({ kind: 'line', p: vertices[vb[i]], d: mul(dd, 1 / L) }, [0, L], [vb[i], vt[i]]);
    });
    const eb = [], et = [];
    segs.forEach((s, i) => {
      const j = (i + 1) % m, g = lo.geo[i], gh = hi.geo[i];
      if (s.type === 'line') {
        const d = dir(g.t);
        eb.push(edge({ kind: 'line', p: vertices[vb[i]], d }, [0, g.len], [vb[i], vb[j]]));
        et.push(edge({ kind: 'line', p: vertices[vt[i]], d }, [0, gh.len], [vt[i], vt[j]]));
        // the plane through the bottom edge and the top edge: square to the frame when the prism is not tapered
        const y = taper ? norm(add(mul(dir(g.nl), d1 - d0), mul(n, h))) : lean ? norm(sub(u, mul(d, dot(u, d)))) : n;
        faces.push({ name: name('side', s), s: { kind: 'plane', o: vertices[vb[i]], x: d, y, n: cross(d, y) }, out: 1, loops: [[eb[i], ev[j], -et[i], -ev[i]]] });
      } else {
        const t0 = g.sg * g.aa, x = frame.x, y = mul(frame.y, g.sg);
        eb.push(edge({ kind: 'circle', c: W(s.c, z0), x, y, a: g.r, b: g.r }, [t0, t0 + g.sweep], [vb[i], vb[j]]));
        et.push(edge({ kind: 'circle', c: W(s.c, z0 + h), x, y, a: gh.r, b: gh.r }, [t0, t0 + g.sweep], [vt[i], vt[j]]));
        faces.push({ name: name('side', s), s: round(s.c, g.r, gh.r), out: g.sg, loops: [[eb[i], ev[j], -et[i], -ev[i]]] });
      }
    });
    startLoops.push(eb.slice().reverse().map((e) => -e)); endLoops.push(et.slice());
  }
  const cap = (z) => ({ kind: 'plane', o: W([0, 0], z), x: frame.x, y: frame.y, n });
  faces.push({ name: name('start'), s: cap(z0), out: -1, loops: startLoops });
  faces.push({ name: name('end'), s: cap(z0 + h), out: 1, loops: endLoops });
  return { vertices, edges, faces, box: boxOf(vertices, edges, faces) };
}

export function revolved(loops, A, U, N, name, { angle = TAU } = {}) {
  if (!Array.isArray(loops[0])) loops = [loops];                    // one polygon handed in bare (the phase 3b signature)
  if (!(angle > 0) || angle > TAU * (1 + 1e-12)) refuse('revolve_angle');
  const full = Math.abs(angle - TAU) <= 1e-12 * TAU, Wd = cross(U, N), vertices = [], edges = [], faces = [];
  let scale = 1;
  for (const poly of loops) for (const q of poly) scale = Math.max(scale, Math.abs(q.p[0]), Math.abs(q.p[1]));
  const eps = 1e-9 * scale, onAxis = (p) => Math.abs(p[0]) <= eps;
  if (loops.some((poly) => poly.some((q) => q.p[0] < -eps))) refuse('profile_crosses_axis');
  const Nt = add(mul(N, Math.cos(angle)), mul(Wd, Math.sin(angle)));  // r's direction at the far end of the turn
  const at = (p, Nd) => add(add(A, mul(U, p[1])), mul(Nd, p[0]));
  const vtx = (p) => { vertices.push(p); return vertices.length - 1; };
  const edge = (c, t, v) => { edges.push({ c, t, v }); return edges.length; };
  /** The surface a profile segment sweeps and which way the solid lies (as in a full turn: the angle does not change it). */
  const surface = (p, q, arc) => {
    const dr = q[0] - p[0], dz = q[1] - p[1];
    if (arc) {
      const ra = Math.hypot(p[0] - arc.c[0], p[1] - arc.c[1]), o = add(A, mul(U, arc.c[1]));
      if (Math.abs(arc.c[0]) <= eps) return { s: { kind: 'sphere', o, x: N, y: Wd, z: U, r: ra }, out: arc.ccw ? 1 : -1 };
      if (arc.c[0] > ra + eps) return { s: { kind: 'torus', o, x: N, y: Wd, z: U, R: arc.c[0], r: ra }, out: arc.ccw ? 1 : -1 };
      return refuse('revolve_arc');   // a spindle: the arc crosses the axis side of its own centre
    }
    if (Math.abs(dz) <= eps) return { s: { kind: 'plane', o: add(A, mul(U, p[1])), x: N, y: Wd, n: U }, out: dr > 0 ? -1 : 1 };
    if (Math.abs(dr) <= eps) return { s: { kind: 'cylinder', o: A, x: N, y: Wd, z: U, r: p[0] }, out: dz > 0 ? 1 : -1 };
    const up = dr / dz > 0, za = p[1] - p[0] * dz / dr, a = Math.atan(Math.abs(dr / dz));
    // the nappe that opens the way r grows; the frame stays right-handed. outward = dz·N − dr·U against the natural normal cos a·N − sin a·z
    return { s: { kind: 'cone', o: add(A, mul(U, za)), x: N, y: up ? Wd : mul(Wd, -1), z: up ? U : mul(U, -1), a }, out: (dz * Math.cos(a) + dr * Math.sin(a) * (up ? 1 : -1)) > 0 ? 1 : -1 };
  };
  const startLoops = [], endLoops = [];
  loops.forEach((poly, li) => {
    const m = poly.length;
    // each corner off the axis sweeps a circle (one closed edge, one vertex) or, in a partial turn, an arc between two vertices
    const cor = poly.map((q) => {
      if (onAxis(q.p)) { if (full) return { arc: 0 }; const v = vtx(at([0, q.p[1]], N)); return { v0: v, v1: v, arc: 0 }; }
      const c = { kind: 'circle', c: add(A, mul(U, q.p[1])), x: N, y: Wd, a: q.p[0], b: q.p[0] };
      if (full) { const v = vtx(at(q.p, N)); return { v0: v, v1: v, arc: edge(c, [0, TAU], [v, v]) }; }
      const v0 = vtx(at(q.p, N)), v1 = vtx(at(q.p, Nt));
      return { v0, v1, arc: edge(c, [0, angle], [v0, v1]) };
    });
    const e0 = [], e1 = [];   // a partial turn: each segment as an edge of the start cap and of the end cap
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, p = poly[i].p, q = poly[j].p, arc = poly[i].arc, axial = onAxis(p) && onAxis(q) && !arc;
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= eps) refuse('profile');
      if (!full) {
        const mk = (Nd, va, vb) => {
          if (!arc) { const a3 = at(p, Nd), d = sub(at(q, Nd), a3), L = len(d); return edge({ kind: 'line', p: a3, d: mul(d, 1 / L) }, [0, L], [va, vb]); }
          const sg = arc.ccw ? 1 : -1, ra = Math.hypot(p[0] - arc.c[0], p[1] - arc.c[1]), aa = Math.atan2(p[1] - arc.c[1], p[0] - arc.c[0]), ab = Math.atan2(q[1] - arc.c[1], q[0] - arc.c[0]);
          return edge({ kind: 'circle', c: at(arc.c, Nd), x: Nd, y: mul(U, sg), a: ra, b: ra }, [sg * aa, sg * aa + (wrap(sg * (ab - aa)) || TAU)], [va, vb]);
        };
        e0.push(mk(N, cor[i].v0, cor[j].v0));
        e1.push(axial ? e0[i] : mk(Nt, cor[i].v1, cor[j].v1));   // a segment along the axis is one edge, shared by the two caps
      }
      if (axial) continue;                                         // … and sweeps nothing
      const sf = surface(p, q, arc);
      const fl = full ? [...(cor[i].arc ? [[cor[i].arc]] : []), ...(cor[j].arc ? [[-cor[j].arc]] : [])]
        : [[...(cor[i].arc ? [cor[i].arc] : []), e1[i], ...(cor[j].arc ? [-cor[j].arc] : []), -e0[i]]];
      faces.push({ name: name(i, li), s: sf.s, out: sf.out, loops: fl });
    }
    if (!full) { startLoops.push(e0.slice()); endLoops.push(e1.slice().reverse().map((e) => -e)); }
  });
  if (!faces.length) refuse('profile');
  if (!full) {
    // the caps: the profile's own plane (outward = against the turn) and that plane turned by the angle
    faces.push({ name: name('start'), s: { kind: 'plane', o: A, x: N, y: U, n: cross(N, U) }, out: 1, loops: startLoops });
    faces.push({ name: name('end'), s: { kind: 'plane', o: A, x: Nt, y: mul(U, -1), n: cross(Nt, mul(U, -1)) }, out: 1, loops: endLoops });
  }
  return { vertices, edges, faces, box: boxOf(vertices, edges, faces) };
}

/** Is M (16 numbers, row by row) a rigid motion (1) or a reflection (−1)? Anything else is refused. */
export function motionKind(M) {
  if (!Array.isArray(M) || M.length !== 16 || !M.every((x) => typeof x === 'number' && Number.isFinite(x))) refuse('matrix');
  const R = [[M[0], M[1], M[2]], [M[4], M[5], M[6]], [M[8], M[9], M[10]]];
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) if (Math.abs(dot(R[i], R[j]) - (i === j ? 1 : 0)) > 1e-12) refuse('matrix');
  return dot(R[0], cross(R[1], R[2])) < 0 ? -1 : 1;
}

export function moveTopo(topo, M, suffix = '') {
  const mirror = motionKind(M) < 0;
  const P = (p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
  const D = (d) => [M[0] * d[0] + M[1] * d[1] + M[2] * d[2], M[4] * d[0] + M[5] * d[1] + M[6] * d[2], M[8] * d[0] + M[9] * d[1] + M[10] * d[2]];
  const Dm = (d) => mul(D(d), mirror ? -1 : 1);
  const curve = (c) => {
    if (c.kind === 'line') return { kind: 'line', p: P(c.p), d: D(c.d) };
    if (c.kind === 'circle' || c.kind === 'ellipse') return { ...c, c: P(c.c), x: D(c.x), y: D(c.y) };
    return refuse('matrix', { curve: c.kind });
  };
  // a reflection keeps every frame right-handed: x′ = Rx, y′ = −Ry, so x′ × y′ = R(x × y) and the natural normal is the mirrored one
  const surf = (s) => {
    if (s.kind === 'plane') return { kind: 'plane', o: P(s.o), x: D(s.x), y: Dm(s.y), n: D(s.n) };
    if (['cylinder', 'cone', 'sphere', 'torus'].includes(s.kind)) return { ...s, o: P(s.o), x: D(s.x), y: Dm(s.y), z: D(s.z) };
    return refuse('matrix', { surface: s.kind });
  };
  const vertices = topo.vertices.map(P);
  const edges = topo.edges.map((e) => ({ c: curve(e.c), t: e.t.slice(), v: e.v.slice() }));
  const faces = topo.faces.map((f) => ({ name: f.name + suffix, ...(f.aka && f.aka.length ? { aka: f.aka.map((a) => a + suffix) } : {}), s: surf(f.s), out: f.out, loops: f.loops.map((L) => (mirror ? L.slice().reverse().map((ce) => -ce) : L.slice())) }));
  return { vertices, edges, faces, box: boxOf(vertices, edges, faces) };
}

export function mergeTopo(list) {
  if (list.length === 1) return list[0];
  const out = { vertices: [], edges: [], faces: [], box: { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] } };
  for (const tp of list) {
    const v0 = out.vertices.length, e0 = out.edges.length;
    for (const p of tp.vertices) out.vertices.push(p);
    for (const e of tp.edges) out.edges.push({ c: e.c, t: e.t, v: [e.v[0] + v0, e.v[1] + v0] });
    for (const fc of tp.faces) out.faces.push({ ...fc, loops: fc.loops.map((L) => L.map((ce) => (ce > 0 ? ce + e0 : ce - e0))) });
    const b = tp.box || boxOf(tp.vertices, tp.edges, tp.faces);
    for (let k = 0; k < 3; k++) { out.box.min[k] = Math.min(out.box.min[k], b.min[k]); out.box.max[k] = Math.max(out.box.max[k], b.max[k]); }
  }
  return out;
}
