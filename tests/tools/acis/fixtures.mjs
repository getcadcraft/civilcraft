/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fixtures.mjs — hand-made ACIS solids for cc-acis' tests (0.7 D7.25), written from docs/ACIS-READER.md § 2–4 (our own
 * writer: SAT text and SAB bytes from the same records), each with the volume / area it must come out at.
 *
 *   SOLIDS: { name: () => ({ b: Brep, volume?, area?, closed, note }) }
 *   brep.sat(version?) → string      brep.sab() → Uint8Array
 *
 * Also the input of tools/acis/oda-fixture.sh (the ODA File Converter re-saves these as SAB in every DWG version).
 */

export const P = (i) => ({ p: i });
export const I = (n) => ({ i: n });
const W = (w) => ({ w });                       // a word (logical or identifier), SAB: logical tag if it is one
const S = (s) => ({ s });                       // a string (SAT: @n text from 700; SAB tag 7)
const POS = (v) => ({ pos: v }), VEC = (v) => ({ vec: v });
const OPEN = { open: true }, CLOSE = { close: true };
const TRUEW = new Set(['reversed', 'double', 'in', 'reverse_v', 'T']);
const FALSEW = new Set(['forward', 'single', 'out', 'forward_v', 'F']);
const INF = W('I');

export class Brep {
  constructor(version = 700) { this.v = version; this.recs = []; }
  /** a record; `topo` = an entity with the 700+ extra pointer (topology and geometry) */
  add(name, fields = [], topo = true) { this.recs.push({ name, fields, topo }); return this.recs.length - 1; }
  set(i, fields) { this.recs[i].fields = fields; }
  head(r) {
    if (r.name === 'transform') return this.v >= 700 ? [P(-1), I(-1)] : [P(-1)];
    return this.v >= 700 ? [P(-1), I(-1), ...(r.topo ? [P(-1)] : [])] : [P(-1)];
  }
  sat() {
    const num = (x) => (Object.is(x, -0) ? '0' : String(x));
    const tok = (f) => {
      if (typeof f === 'number') return num(f);
      if (f.p !== undefined) return '$' + f.p;
      if (f.i !== undefined) return String(f.i);
      if (f.w !== undefined) return f.w;
      if (f.s !== undefined) return this.v >= 700 ? '@' + f.s.length + ' ' + f.s : f.s;
      if (f.pos) return f.pos.map(num).join(' ');
      if (f.vec) return f.vec.map(num).join(' ');
      if (f.open) return '{';
      if (f.close) return '}';
      if (f.f !== undefined) return 'F ' + num(f.f);
      throw new Error('field ' + JSON.stringify(f));
    };
    const date = 'Fri Oct 23 12:00:00 2026';
    const L = (t) => t.length + ' ' + t;
    let s = this.v + ' 0 1 0\n' + [L('CadCraft'), L('ACIS ' + (this.v / 100).toFixed(1)), L(date)].join(' ') + '\n' + '1 9.9999999999999995e-007 1e-010\n';
    for (const r of this.recs) s += [r.name, ...this.head(r), ...r.fields].map((f) => (typeof f === 'string' ? f : tok(f))).join(' ') + ' #\n';
    return s + 'End-of-ACIS-data\n';
  }
  sab() {
    const out = [];
    const u8 = (...b) => out.push(...b);
    const i32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n, true); out.push(...b); };
    const f64 = (x) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x, true); out.push(...b); };
    const str = (tag, s) => { u8(tag, s.length); for (const c of s) u8(c.charCodeAt(0)); };
    for (const c of 'ACIS BinaryFile') u8(c.charCodeAt(0));
    i32(this.v); i32(0); i32(1); i32(0);
    str(7, 'CadCraft'); str(7, 'ACIS ' + (this.v / 100).toFixed(1)); str(7, 'Fri Oct 23 12:00:00 2026');
    u8(6); f64(1); u8(6); f64(1e-6); u8(6); f64(1e-10);
    const field = (f) => {
      if (typeof f === 'number') { u8(6); f64(f); return; }
      if (f.p !== undefined) { u8(12); i32(f.p); return; }
      if (f.i !== undefined) { u8(4); i32(f.i); return; }
      if (f.w !== undefined) {
        if (f.w === 'I') { u8(11); return; }
        if (TRUEW.has(f.w)) { u8(10); return; }
        if (FALSEW.has(f.w)) { u8(11); return; }
        str(7, f.w); return;
      }
      if (f.s !== undefined) { str(7, f.s); return; }
      if (f.pos) { u8(19); for (const x of f.pos) f64(x); return; }
      if (f.vec) { u8(20); for (const x of f.vec) f64(x); return; }
      if (f.open) { u8(15); return; }
      if (f.close) { u8(16); return; }
      if (f.f !== undefined) { u8(10); u8(6); f64(f.f); return; }
      throw new Error('field ' + JSON.stringify(f));
    };
    for (const r of this.recs) {
      const parts = r.name.split('-');
      for (let k = 0; k < parts.length - 1; k++) str(14, parts[k]);
      str(13, parts[parts.length - 1]);
      for (const f of [...this.head(r), ...r.fields]) field(typeof f === 'string' ? W(f) : f);
      u8(17);
    }
    str(13, 'End-of-ACIS-data');
    return Uint8Array.from(out);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// building a solid: body, lump, shell, then faces with loops of coedges on shared edges

/**
 * faces: [{ surface: [name, fields], reversed?, double?, loops: [[{ e: edgeKey, rev }]] }]
 * edges: { key: { v0, v1 (point keys), curve: [name, fields] | null, rev?, t0?, t1? } }   points: { key: [x, y, z] }
 */
export function solid({ faces, edges, points, version = 700, transform = null }) {
  const B = new Brep(version);
  const body = B.add('body'), lump = B.add('lump'), shell = B.add('shell');
  const tr = transform ? B.add('transform', [...transform.rows.flat(), ...transform.t, transform.s, W('rotate'), W('no_reflect'), W('no_shear')]) : -1;
  B.set(body, [P(lump), P(-1), P(tr)]);
  B.set(lump, [P(-1), P(shell), P(body)]);
  const faceIdx = faces.map(() => B.add('face'));
  B.set(shell, [P(-1), P(-1), P(faceIdx[0]), P(-1), P(lump)]);
  // points and vertices
  const pIdx = {}, vIdx = {};
  for (const k of Object.keys(points)) { pIdx[k] = B.add('point', [POS(points[k])]); vIdx[k] = B.add('vertex'); }
  const eIdx = {}, coOf = {};
  for (const k of Object.keys(edges)) {
    const e = edges[k];
    const c = e.curve ? B.add(e.curve[0], e.curve[1]) : -1;
    eIdx[k] = B.add('edge');
    e._curve = c;
    coOf[k] = [];
  }
  faces.forEach((f, fi) => {
    const s = B.add(f.surface[0], f.surface[1]);
    const loopIdx = f.loops.map(() => B.add('loop'));
    f.loops.forEach((L, li) => {
      const co = L.map(() => B.add('coedge'));
      L.forEach((c, k) => { c._i = co[k]; c._loop = loopIdx[li]; c._next = co[(k + 1) % co.length]; c._prev = co[(k - 1 + co.length) % co.length]; coOf[c.e].push(c); });
      B.set(loopIdx[li], [P(li + 1 < loopIdx.length ? loopIdx[li + 1] : -1), P(co[0]), P(faceIdx[fi])]);
    });
    B.set(faceIdx[fi], [P(fi + 1 < faceIdx.length ? faceIdx[fi + 1] : -1), P(loopIdx[0] ?? -1), P(shell), P(-1), P(s), W(f.reversed ? 'reversed' : 'forward'), W(f.double ? 'double' : 'single'), ...(f.double ? [W('out')] : [])]);
  });
  for (const k of Object.keys(edges)) {
    const e = edges[k], cs = coOf[k];
    cs.forEach((c, j) => {
      const partner = cs.length > 1 ? cs[(j + 1) % cs.length]._i : -1;
      B.set(c._i, [P(c._next), P(c._prev), P(partner), P(eIdx[k]), W(c.rev ? 'reversed' : 'forward'), P(c._loop), P(-1)]);
    });
    const params = version >= 700;
    B.set(eIdx[k], [P(vIdx[e.v0]), ...(params ? [e.t0 ?? 0] : []), P(vIdx[e.v1]), ...(params ? [e.t1 ?? 1] : []), P(cs[0]?._i ?? -1), P(e._curve), W(e.rev ? 'reversed' : 'forward'), ...(params ? [S('unknown')] : [])]);
  }
  // each vertex points at an edge that uses it
  for (const k of Object.keys(points)) {
    const ek = Object.keys(edges).find((q) => edges[q].v0 === k || edges[q].v1 === k);
    B.set(vIdx[k], [P(ek ? eIdx[ek] : -1), P(pIdx[k])]);
  }
  return B;
}

// geometry records (the fields of docs § 4; the ENTITY head is added by the writer)
const interval = () => [INF, INF];
export const plane = (root, normal, udir) => ['plane-surface', [POS(root), VEC(normal), VEC(udir), W('forward_v'), ...interval(), ...interval()]];
export const cone = (centre, axis, major, ratio, sin, cos) => ['cone-surface', [POS(centre), VEC(axis), VEC(major), ratio, ...interval(), sin, cos, Math.hypot(...major), W('forward'), ...interval(), ...interval()]];
export const sphere = (centre, r, origin = [1, 0, 0], pole = [0, 0, 1]) => ['sphere-surface', [POS(centre), r, VEC(origin), VEC(pole), W('forward_v'), ...interval(), ...interval()]];
export const torus = (centre, axis, R, r, origin = [1, 0, 0]) => ['torus-surface', [POS(centre), VEC(axis), R, r, VEC(origin), W('forward_v'), ...interval(), ...interval()]];
export const straight = (root, dir) => ['straight-curve', [POS(root), VEC(dir), ...interval()]];
export const ellipse = (centre, normal, major, ratio = 1) => ['ellipse-curve', [POS(centre), VEC(normal), VEC(major), ratio, ...interval()]];
/** an exactsur B-spline surface (nubs): degrees, knots [[value, multiplicity]…] each way, control points u-major */
export const splineSurface = (du, dv, ku, kv, ctrl) => ['spline-surface', [W('forward'), OPEN, W('exactsur'), W('nubs'), I(du), I(dv), W('open'), W('open'), W('none'), W('none'), I(ku.length), I(kv.length),
  ...ku.flatMap(([x, m]) => [x, I(m)]), ...kv.flatMap(([x, m]) => [x, I(m)]), ...ctrl.flatMap((p) => p), 0, CLOSE, ...interval(), ...interval()]];
/** an exactcur intcurve (nubs) */
export const intcurve = (deg, knots, ctrl) => ['intcurve-curve', [W('forward'), OPEN, W('exactcur'), W('nubs'), I(deg), W('open'), I(knots.length), ...knots.flatMap(([x, m]) => [x, I(m)]), ...ctrl.flatMap((p) => p), 0, CLOSE, ...interval()]];

// ---------------------------------------------------------------------------------------------------------------------
// the solids

/** a polyhedron: faces as lists of point keys, anticlockwise seen from outside */
function polyhedron(points, faceKeys, version) {
  const edges = {}, faces = [];
  const ekey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  for (const fk of faceKeys) {
    const loop = [];
    for (let i = 0; i < fk.length; i++) {
      const a = fk[i], b = fk[(i + 1) % fk.length], k = ekey(a, b);
      if (!edges[k]) { const pa = points[a < b ? a : b], pb = points[a < b ? b : a]; edges[k] = { v0: a < b ? a : b, v1: a < b ? b : a, curve: straight(pa, pb.map((x, j) => x - pa[j])), t0: 0, t1: 1 }; }
      loop.push({ e: k, rev: edges[k].v0 !== a });
    }
    const p0 = points[fk[0]], p1 = points[fk[1]], p2 = points[fk[2]];
    const u = p1.map((x, j) => x - p0[j]), v = p2.map((x, j) => x - p0[j]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ln = Math.hypot(...n), lu = Math.hypot(...u);
    faces.push({ surface: plane(p0, n.map((x) => x / ln), u.map((x) => x / lu)), loops: [loop] });
  }
  return solid({ faces, edges, points, version });
}

export function box(x0, y0, z0, x1, y1, z1, version = 700) {
  const pts = { a: [x0, y0, z0], b: [x1, y0, z0], c: [x1, y1, z0], d: [x0, y1, z0], e: [x0, y0, z1], f: [x1, y0, z1], g: [x1, y1, z1], h: [x0, y1, z1] };
  return polyhedron(pts, [['a', 'd', 'c', 'b'], ['e', 'f', 'g', 'h'], ['a', 'b', 'f', 'e'], ['b', 'c', 'g', 'f'], ['c', 'd', 'h', 'g'], ['d', 'a', 'e', 'h']], version);
}

/** a cylinder or frustum on the z axis: radius r0 at z0, r1 at z1 (r1 = 0: a cone with its apex) */
export function frustum(r0, r1, z0, z1, version = 700, coneSign = 1) {
  const h = z1 - z0, L = Math.hypot(h, r1 - r0);
  const points = { b: [r0, 0, z0], ...(r1 > 0 ? { t: [r1, 0, z1] } : {}) };
  const edges = { eb: { v0: 'b', v1: 'b', curve: ellipse([0, 0, z0], [0, 0, 1], [r0, 0, 0]), t0: 0, t1: 2 * Math.PI } };
  if (r1 > 0) edges.et = { v0: 't', v1: 't', curve: ellipse([0, 0, z1], [0, 0, 1], [r1, 0, 0]), t0: 0, t1: 2 * Math.PI };
  const faces = [
    { surface: plane([0, 0, z0], [0, 0, -1], [1, 0, 0]), loops: [[{ e: 'eb', rev: true }]] },
    { surface: cone([0, 0, z0], [0, 0, 1], [r0, 0, 0], 1, coneSign * (r1 - r0) / L, h / L), loops: r1 > 0 ? [[{ e: 'eb', rev: false }], [{ e: 'et', rev: true }]] : [[{ e: 'eb', rev: false }]] },
  ];
  if (r1 > 0) faces.push({ surface: plane([0, 0, z1], [0, 0, 1], [1, 0, 0]), loops: [[{ e: 'et', rev: false }]] });
  return solid({ faces, edges, points, version });
}

export const fullSphere = (r, version = 700) => solid({ faces: [{ surface: sphere([0, 0, 0], r), loops: [] }], edges: {}, points: {}, version });
export const fullTorus = (R, r, version = 700) => solid({ faces: [{ surface: torus([0, 0, 0], [0, 0, 1], R, r), loops: [] }], edges: {}, points: {}, version });

/** the upper half of a sphere on the z = 0 plane */
export function hemisphere(r, version = 700) {
  return solid({
    points: { a: [r, 0, 0] },
    edges: { eq: { v0: 'a', v1: 'a', curve: ellipse([0, 0, 0], [0, 0, 1], [r, 0, 0]), t0: 0, t1: 2 * Math.PI } },
    faces: [
      { surface: sphere([0, 0, 0], r), loops: [[{ e: 'eq', rev: false }]] },
      { surface: plane([0, 0, 0], [0, 0, -1], [1, 0, 0]), loops: [[{ e: 'eq', rev: true }]] },
    ],
    version,
  });
}

/** a box with a round hole through it along z (the hole's wall a reversed cylinder face) */
export function boxWithHole(s, r, h, version = 700) {
  const pts = { a: [-s, -s, 0], b: [s, -s, 0], c: [s, s, 0], d: [-s, s, 0], e: [-s, -s, h], f: [s, -s, h], g: [s, s, h], k: [-s, s, h], p: [r, 0, 0], q: [r, 0, h] };
  // the six planar faces (bottom and top with the hole) and the wall
  const P4 = { a: pts.a, b: pts.b, c: pts.c, d: pts.d, e: pts.e, f: pts.f, g: pts.g, h: pts.k, p: pts.p, q: pts.q };
  const edges = {}, faces = [];
  const st = (a, b) => { const k = a + '_' + b; edges[k] = { v0: a, v1: b, curve: straight(P4[a], P4[b].map((x, j) => x - P4[a][j])), t0: 0, t1: 1 }; return k; };
  const E = { ab: st('a', 'b'), bc: st('b', 'c'), cd: st('c', 'd'), da: st('d', 'a'), ef: st('e', 'f'), fg: st('f', 'g'), gh: st('g', 'h'), he: st('h', 'e'), ae: st('a', 'e'), bf: st('b', 'f'), cg: st('c', 'g'), dh: st('d', 'h') };
  edges.cb = { v0: 'p', v1: 'p', curve: ellipse([0, 0, 0], [0, 0, 1], [r, 0, 0]), t0: 0, t1: 2 * Math.PI };
  edges.ct = { v0: 'q', v1: 'q', curve: ellipse([0, 0, h], [0, 0, 1], [r, 0, 0]), t0: 0, t1: 2 * Math.PI };
  const F = (a, rev) => ({ e: a, rev });
  faces.push({ surface: plane([0, 0, 0], [0, 0, -1], [1, 0, 0]), loops: [[F(E.da, true), F(E.cd, true), F(E.bc, true), F(E.ab, true)], [F('cb', false)]] });
  faces.push({ surface: plane([0, 0, h], [0, 0, 1], [1, 0, 0]), loops: [[F(E.ef, false), F(E.fg, false), F(E.gh, false), F(E.he, false)], [F('ct', true)]] });
  faces.push({ surface: plane(P4.a, [0, -1, 0], [1, 0, 0]), loops: [[F(E.ab, false), F(E.bf, false), F(E.ef, true), F(E.ae, true)]] });
  faces.push({ surface: plane(P4.b, [1, 0, 0], [0, 1, 0]), loops: [[F(E.bc, false), F(E.cg, false), F(E.fg, true), F(E.bf, true)]] });
  faces.push({ surface: plane(P4.c, [0, 1, 0], [-1, 0, 0]), loops: [[F(E.cd, false), F(E.dh, false), F(E.gh, true), F(E.cg, true)]] });
  faces.push({ surface: plane(P4.d, [-1, 0, 0], [0, -1, 0]), loops: [[F(E.da, false), F(E.ae, false), F(E.he, true), F(E.dh, true)]] });
  faces.push({ surface: cone([0, 0, 0], [0, 0, 1], [r, 0, 0], 1, 0, 1), reversed: true, loops: [[F('cb', true)], [F('ct', false)]] });
  return solid({ faces, edges, points: P4, version });
}

/** one face on a bicubic exactsur patch (a sheet), its four edges intcurves along the patch's sides */
export function splinePatch(version = 700) {
  const C = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) C.push([i * 10 / 3, j * 10 / 3, (i === 1 || i === 2) && (j === 1 || j === 2) ? 3 : 0]);
  const k = [[0, 3], [1, 3]];
  const row = (i) => [0, 1, 2, 3].map((j) => C[i * 4 + j]), col = (j) => [0, 1, 2, 3].map((i) => C[i * 4 + j]);
  const pts = { a: C[0], b: C[12], c: C[15], d: C[3] };
  const edges = {
    ab: { v0: 'a', v1: 'b', curve: intcurve(3, k, col(0)), t0: 0, t1: 1 },
    bc: { v0: 'b', v1: 'c', curve: intcurve(3, k, row(3)), t0: 0, t1: 1 },
    dc: { v0: 'd', v1: 'c', curve: intcurve(3, k, col(3)), t0: 0, t1: 1 },
    ad: { v0: 'a', v1: 'd', curve: intcurve(3, k, row(0)), t0: 0, t1: 1 },
  };
  return solid({
    points: pts, edges, version,
    faces: [{ surface: splineSurface(3, 3, k, k, C), double: true, loops: [[{ e: 'ab', rev: false }, { e: 'bc', rev: false }, { e: 'dc', rev: true }, { e: 'ad', rev: true }]] }],
  });
}

/** a REGION: one planar face, two-sided, with a square hole */
export function region(version = 700) {
  const pts = { a: [0, 0, 0], b: [8, 0, 0], c: [8, 5, 0], d: [0, 5, 0], e: [2, 2, 0], f: [2, 3, 0], g: [3, 3, 0], h: [3, 2, 0] };
  const edges = {};
  const st = (a, b) => { edges[a + b] = { v0: a, v1: b, curve: straight(pts[a], pts[b].map((x, j) => x - pts[a][j])), t0: 0, t1: 1 }; return { e: a + b, rev: false }; };
  return solid({
    points: pts, edges, version,
    faces: [{ surface: plane([0, 0, 0], [0, 0, 1], [1, 0, 0]), double: true, loops: [[st('a', 'b'), st('b', 'c'), st('c', 'd'), st('d', 'a')], [st('e', 'f'), st('f', 'g'), st('g', 'h'), st('h', 'e')]] }],
  });
}

/** the area of the bicubic patch above, by a fine sum (the test's truth) */
function patchArea() {
  const C = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) C.push([i * 10 / 3, j * 10 / 3, (i === 1 || i === 2) && (j === 1 || j === 2) ? 3 : 0]);
  const bern = (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const at = (u, v) => { const a = bern(u), b = bern(v); const p = [0, 0, 0]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 3; k++) p[k] += a[i] * b[j] * C[i * 4 + j][k]; return p; };
  const N = 400; let A = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const p = at(i / N, j / N), q = at((i + 1) / N, j / N), r = at(i / N, (j + 1) / N), s = at((i + 1) / N, (j + 1) / N);
    const tri = (a, b, c) => { const u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
    A += tri(p, q, s) + tri(p, s, r);
  }
  return A;
}

/** a closed solid whose top is a bilinear exactsur patch (corner (10, 10) raised by 4), bottom at z = −2: volume 300 */
export function warpedBox(version = 700) {
  const C = [[0, 0, 0], [0, 10, 0], [10, 0, 0], [10, 10, 4]];   // u-major: (u0 v0) (u0 v1) (u1 v0) (u1 v1)
  const pts = { a: C[0], b: C[2], c: C[3], d: C[1], A: [0, 0, -2], B: [10, 0, -2], Cc: [10, 10, -2], D: [0, 10, -2] };
  const edges = {};
  const st = (a, b) => { const k = a + b; edges[k] = { v0: a, v1: b, curve: straight(pts[a], pts[b].map((x, j) => x - pts[a][j])), t0: 0, t1: 1 }; return k; };
  const e = { ab: st('a', 'b'), bc: st('b', 'c'), dc: st('d', 'c'), ad: st('a', 'd'), AB: st('A', 'B'), BC: st('B', 'Cc'), DC: st('D', 'Cc'), AD: st('A', 'D'), Aa: st('A', 'a'), Bb: st('B', 'b'), Cc: st('Cc', 'c'), Dd: st('D', 'd') };
  const F = (k, rev) => ({ e: k, rev });
  return solid({
    points: pts, edges, version,
    faces: [
      { surface: splineSurface(1, 1, [[0, 1], [1, 1]], [[0, 1], [1, 1]], C), loops: [[F(e.ab, false), F(e.bc, false), F(e.dc, true), F(e.ad, true)]] },
      { surface: plane([0, 0, -2], [0, 0, -1], [1, 0, 0]), loops: [[F(e.AD, false), F(e.DC, false), F(e.BC, true), F(e.AB, true)]] },
      { surface: plane([0, 0, -2], [0, -1, 0], [1, 0, 0]), loops: [[F(e.AB, false), F(e.Bb, false), F(e.ab, true), F(e.Aa, true)]] },
      { surface: plane([10, 0, -2], [1, 0, 0], [0, 1, 0]), loops: [[F(e.BC, false), F(e.Cc, false), F(e.bc, true), F(e.Bb, true)]] },
      { surface: plane([10, 10, -2], [0, 1, 0], [-1, 0, 0]), loops: [[F(e.DC, true), F(e.Dd, false), F(e.dc, false), F(e.Cc, true)]] },
      { surface: plane([0, 10, -2], [-1, 0, 0], [0, -1, 0]), loops: [[F(e.AD, true), F(e.Aa, false), F(e.ad, false), F(e.Dd, true)]] },
    ],
  });
}

export const SOLIDS = {
  box: (v) => ({ b: box(0, 0, 0, 4, 3, 2, v), volume: 24, closed: true }),
  cylinder: (v) => ({ b: frustum(5, 5, 0, 10, v), volume: Math.PI * 250, closed: true }),
  frustum: (v) => ({ b: frustum(5, 2, 0, 6, v), volume: Math.PI * 6 / 3 * (25 + 10 + 4), closed: true }),
  cone: (v) => ({ b: frustum(4, 0, 0, 9, v), volume: Math.PI * 16 * 9 / 3, closed: true }),
  sphere: (v) => ({ b: fullSphere(3, v), volume: 4 / 3 * Math.PI * 27, closed: true }),
  hemisphere: (v) => ({ b: hemisphere(3, v), volume: 2 / 3 * Math.PI * 27, closed: true }),
  torus: (v) => ({ b: fullTorus(5, 1.5, v), volume: 2 * Math.PI * Math.PI * 5 * 1.5 * 1.5, closed: true }),
  boxWithHole: (v) => ({ b: boxWithHole(4, 1.5, 3, v), volume: 64 * 3 - Math.PI * 2.25 * 3, closed: true }),
  splinePatch: (v) => ({ b: splinePatch(v), area: patchArea(), closed: false }),
  region: (v) => ({ b: region(v), area: 39, closed: false }),
};

// node tools/acis/fixtures.mjs --write <dir>: every solid as SAT 400 (what an R2000 DXF carries) for oda-fixture.sh
if (process.argv[2] === '--write' && process.argv[3]) {
  const fs = await import('node:fs');
  fs.mkdirSync(process.argv[3], { recursive: true });
  for (const [name, f] of Object.entries(SOLIDS)) fs.writeFileSync(process.argv[3] + '/' + name + '.sat', f(400).b.sat(400), 'latin1');
}

/**
 * A drawing (doc.load input) with one solid in a block, referenced three times: turned a quarter, mirrored, and nested in
 * another block (MW.770). The solid is a box off the block's origin and longer than wide, so a wrong turn or mirror shows.
 * Its layer is 0 and its colour ByBlock: each reference gives both.
 */
export function blockDrawing() {
  const solidItem = { type: '3DSOLID', layer: '0', color: 0, acis: { format: 'sat', data: box(100, 0, 0, 500, 200, 150).sat() } };
  const at = (block, x, y, more = {}) => ({ type: 'insert', block, x, y, sx: 1, sy: 1, rot: 0, layer: '0', ...more });
  return {
    layers: [{ name: 'RED', color: 1 }, { name: 'GREEN', color: 3 }],
    blocks: [
      { name: 'PART', base: { x: 0, y: 0 }, entities: [], solids: [solidItem] },
      { name: 'NEST', base: { x: 0, y: 0 }, entities: [at('PART', 0, 300)] },
    ],
    entities: [
      at('PART', 1000, 0, { rot: Math.PI / 2, color: 5 }),
      at('PART', 2000, 0, { sx: -1, layer: 'RED' }),
      at('NEST', 3000, 0, { layer: 'GREEN', z: 250 }),
      { type: 'line', layer: '0', x1: 0, y1: 0, x2: 4000, y2: 0 },
    ],
  };
}
