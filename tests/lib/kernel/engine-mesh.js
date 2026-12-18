/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel is a standalone library; its errors are codes (krn.err.*), the host words them. */
/**
 * engine-mesh.js — cc-kernel (0.12 KRN.1 phase 2): the `mesh` engine. It wraps a mesh Boolean module M HANDED IN (manifold-3d, set up
 * by the host: `const M = await Module(); M.setup()`), today's default kernel. Everything is triangles within the chord tolerance:
 * every Result says method 'approximate' and carries the tolerance; nothing here is called exact.
 *
 * Named faces: a solid carries the SURFACE RECORDS of what made it (the record shape of the hosts' face namer: plane { n, o },
 * cylinder { axis: { o, d }, r }, cone { axis: { o (apex), d }, k }, sphere { c, r }, torus { axis, R, r }, each with a name), a
 * primitive its own, a Boolean's result both inputs'. faces() matches the result's triangles to those records (a host's own namer
 * — `namedFaces(mesh, triTool, toolSurfs, opts)` — when one is handed in, else the plain matching below: a triangle is on the first
 * record all three of its corners lie on within the tolerance) and edges() lists the borders between the matched faces.
 *
 *   createMeshEngine(M, { namedFaces = null, tol = 0.05, regenerate = null }) → engine (docs/apps/kernel.md)
 *
 * With the host's own feature rebuild handed in (regenerate(part, M, opts), PartCraft's kernel.js), the engine also builds a whole
 * part: engine.build(part, opts), the host's result as it is. Without one, build() is unsupported.
 */
import { CONTRACT, fail, result, handle, owned, unsupported, clock, OPS, PRIMITIVES, primitiveArgs } from './index.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a); return l > 0 ? mul(a, 1 / l) : [0, 0, 0]; };
const perp = (n) => norm(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
/** Segments round a circle of radius r so the chord stays within tol (8 … 720). */
const segs = (r, tol) => Math.max(8, Math.min(720, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - tol / r)))));
const radial = (p, ax) => { const v = sub(p, ax.o), h = dot(v, ax.d); return [len(sub(v, mul(ax.d, h))), h]; };
/** Signed distance of p from a surface record (how far a corner is from the exact face). */
function off(s, p) {
  if (s.type === 'plane') return dot(sub(p, s.o), s.n);
  if (s.type === 'sphere') return len(sub(p, s.c)) - s.r;
  const [rho, h] = radial(p, s.axis);
  if (s.type === 'cylinder') return rho - s.r;
  if (s.type === 'cone') return (rho - h * s.k) / Math.hypot(1, s.k);
  if (s.type === 'torus') return Math.hypot(rho - s.R, h) - s.r;
  return Infinity;
}

export function createMeshEngine(M, { namedFaces = null, tol: defTol = 0.05, regenerate = null } = {}) {
  if (!M || !M.Manifold || !M.Mesh) fail('krn.err.args', { arg: 'M' });
  const id = 'mesh', store = new Map();
  let next = 1;
  const keep = (m, surfs, tol, name) => { const n = next++; store.set(n, { m, surfs, tol, name: name || '' }); return handle(id, n); };
  const get = (solid) => owned(store, id, solid);
  /** The frame whose z is n, at o, as the module's transform takes it: a 4 × 4 matrix, column by column. */
  const frame = (n, o) => { const z = norm(n), x = perp(z), y = cross(z, x); return [...x, 0, ...y, 0, ...z, 0, ...o, 1]; };
  function meshOf(m) {
    const g = m.getMesh(), np = g.numProp, nv = g.vertProperties.length / np, positions = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = g.vertProperties[i * np + k];
    return { positions, indices: Uint32Array.from(g.triVerts) };
  }
  function numbers(s) {
    const { positions: P, indices: I } = meshOf(s.m);
    let v = 0, a = 0;
    const c = [0, 0, 0];
    for (let t = 0; t < I.length; t += 3) {
      const p = [0, 1, 2].map((j) => [P[I[t + j] * 3], P[I[t + j] * 3 + 1], P[I[t + j] * 3 + 2]]), d = dot(p[0], cross(p[1], p[2])) / 6;
      v += d; a += len(cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2;
      for (let k = 0; k < 3; k++) c[k] += d * (p[0][k] + p[1][k] + p[2][k]) / 4;
    }
    return { volume: v, area: a, centroid: v ? c.map((x) => x / v) : [0, 0, 0], triangles: I.length / 3, tol: s.tol };
  }
  /** Each triangle's surface record (−1: none), by the corners' distance: within tol outside, tol + the chord sag inside. */
  function match(s, mesh) {
    const { positions: P, indices: I } = mesh, nt = I.length / 3, triFace = new Int32Array(nt).fill(-1), tol = s.tol;
    for (let t = 0; t < nt; t++) {
      const p = [0, 1, 2].map((j) => [P[I[t * 3 + j] * 3], P[I[t * 3 + j] * 3 + 1], P[I[t * 3 + j] * 3 + 2]]), nt3 = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
      let best = -1, bd = Infinity;
      for (let k = 0; k < s.surfs.length; k++) {
        const r = s.surfs[k];
        if (r.type === 'plane' && Math.abs(dot(nt3, r.n)) < 0.9) continue;
        if ((r.type === 'cylinder' || r.type === 'cone') && Math.abs(dot(nt3, r.axis.d)) > 0.999) continue;
        const d = Math.max(...p.map((q) => Math.abs(off(r, q))));
        if (d <= 4 * tol && d < bd) { bd = d; best = k; }
      }
      triFace[t] = best;
    }
    return triFace;
  }
  function tables(s) {
    const mesh = meshOf(s.m);
    if (namedFaces) { const r = namedFaces(mesh, new Int32Array(mesh.indices.length / 3), [s.surfs], {}); return { mesh, triFace: r.triFace, faces: r.faces, edges: r.edges }; }
    const { positions: P, indices: I } = mesh, triFace = match(s, mesh), area = s.surfs.map(() => 0), at = s.surfs.map(() => null), big = s.surfs.map(() => 0);
    const pt = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    for (let t = 0; t < triFace.length; t++) {
      const f = triFace[t];
      if (f < 0) continue;
      const p = [pt(I[t * 3]), pt(I[t * 3 + 1]), pt(I[t * 3 + 2])], a = len(cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2;
      area[f] += a;
      if (a > big[f]) { big[f] = a; at[f] = mul(add(add(p[0], p[1]), p[2]), 1 / 3); }
    }
    const faces = [], rowOf = new Map();
    s.surfs.forEach((r, k) => { if (!at[k]) return; rowOf.set(k, faces.length); const { name, type, n, o, axis, r: rad, k: kk, c, R } = r; faces.push(JSON.parse(JSON.stringify({ name, type, n, o, axis, r: rad, k: kk, c, R, area: area[k], at: at[k] }))); });
    // borders: mesh edges between triangles of two different faces, gathered per pair of faces
    const half = new Map(), groups = new Map();
    for (let t = 0; t < triFace.length; t++) for (let j = 0; j < 3; j++) {
      const a = I[t * 3 + j], b = I[t * 3 + (j + 1) % 3], key = a < b ? a + ':' + b : b + ':' + a, o = half.get(key);
      if (o === undefined) { half.set(key, t); continue; }
      const fa = triFace[o], fb = triFace[t];
      if (fa === fb || fa < 0 || fb < 0) continue;
      const g = (fa < fb ? fa : fb) + '|' + (fa < fb ? fb : fa);
      let l = groups.get(g); if (!l) groups.set(g, l = []); l.push([a, b]);
    }
    const edges = [];
    for (const [g, list] of groups) {
      const [ka, kb] = g.split('|').map(Number), ra = s.surfs[ka], rb = s.surfs[kb], names = [ra.name, rb.name].sort();
      let length = 0, far = 0, ends = [pt(list[0][0]), pt(list[0][1])];
      const mid = [0, 0, 0];
      for (const [a, b] of list) { const pa = pt(a), pb = pt(b), l = len(sub(pb, pa)); length += l; for (let k = 0; k < 3; k++) mid[k] += (pa[k] + pb[k]) / 2 * l; }
      for (const [a] of list) for (const [, b] of list) { const d = len(sub(pt(a), pt(b))); if (d > far) { far = d; ends = [pt(a), pt(b)]; } }
      const row = { faces: names, key: names.join('|'), at: length ? mul(mid, 1 / length) : ends[0], a: ends[0], b: ends[1], len: length, type: ra.type === 'plane' && rb.type === 'plane' ? 'line' : 'curve' };
      // a plane square to a turned surface's axis, or any plane through a sphere: a circle (its centre and radius from the records)
      const [pl, tu] = ra.type === 'plane' ? [ra, rb] : [rb, ra];
      if (pl.type === 'plane' && tu.type === 'sphere') { const d = dot(sub(tu.c, pl.o), pl.n); if (Math.abs(d) < tu.r) { row.type = 'circle'; row.circ = { c: sub(tu.c, mul(pl.n, d)), n: pl.n.slice(), r: Math.sqrt(tu.r * tu.r - d * d) }; } }
      if (pl.type === 'plane' && (tu.type === 'cylinder' || tu.type === 'cone') && Math.abs(dot(pl.n, tu.axis.d)) > 1 - 1e-9) {
        const h = dot(sub(pl.o, tu.axis.o), tu.axis.d);
        row.type = 'circle'; row.circ = { c: add(tu.axis.o, mul(tu.axis.d, h)), n: tu.axis.d.slice(), r: tu.type === 'cylinder' ? tu.r : Math.abs(h) * tu.k };
      }
      edges.push(row);
    }
    return { mesh, triFace, faces, edges };
  }
  /** A primitive's solid and its surface records (names: the caller's `faces`, else <name>.<part>). */
  function make(kind, a, tol, nm, given) {
    const names = (parts) => parts.map((p, i) => (given && typeof given[i] === 'string' ? given[i] : nm + '.' + p));
    if (kind === 'box') {
      const [x, y, z] = a.corner, [dx, dy, dz] = a.size, n = names(['x0', 'x1', 'y0', 'y1', 'z0', 'z1']);
      return { m: M.Manifold.cube(a.size).translate(a.corner), surfs: [
        { name: n[0], type: 'plane', n: [-1, 0, 0], o: [x, y, z] }, { name: n[1], type: 'plane', n: [1, 0, 0], o: [x + dx, y, z] },
        { name: n[2], type: 'plane', n: [0, -1, 0], o: [x, y, z] }, { name: n[3], type: 'plane', n: [0, 1, 0], o: [x, y + dy, z] },
        { name: n[4], type: 'plane', n: [0, 0, -1], o: [x, y, z] }, { name: n[5], type: 'plane', n: [0, 0, 1], o: [x, y, z + dz] }] };
    }
    if (kind === 'sphere') { const n = names(['side']); return { m: M.Manifold.sphere(a.radius, segs(a.radius, tol)).translate(a.center), surfs: [{ name: n[0], type: 'sphere', c: a.center.slice(), r: a.radius }] }; }
    const d = norm(a.axis);
    if (kind === 'cylinder' || kind === 'cone') {
      const r2 = kind === 'cone' ? a.radius2 : a.radius, top = add(a.base, mul(d, a.height)), n = names(['side', 'start', 'end']);
      const m = M.Manifold.cylinder(a.height, a.radius, r2, segs(Math.max(a.radius, r2), tol)).transform(frame(d, a.base));
      const side = kind === 'cylinder' ? { name: n[0], type: 'cylinder', axis: { o: a.base.slice(), d }, r: a.radius }
        : (() => { const k = Math.abs(a.radius - r2) / a.height, wide = a.radius > r2, apex = wide ? add(a.base, mul(d, a.radius / k)) : sub(a.base, mul(d, a.radius / k)); return { name: n[0], type: 'cone', axis: { o: apex, d: wide ? mul(d, -1) : d }, k }; })();
      return { m, surfs: [side, ...(a.radius > 0 ? [{ name: n[1], type: 'plane', n: mul(d, -1), o: a.base.slice() }] : []), ...(r2 > 0 ? [{ name: n[2], type: 'plane', n: d, o: top }] : [])] };
    }
    // torus: a circle in the half plane (radius, height) turned round the height axis
    const k = segs(a.minor, tol), ring = [], n = names(['side']);
    for (let i = 0; i < k; i++) { const t = 2 * Math.PI * i / k; ring.push([a.major + a.minor * Math.cos(t), a.minor * Math.sin(t)]); }
    return { m: M.Manifold.revolve([ring], segs(a.major + a.minor, tol)).transform(frame(d, a.center)), surfs: [{ name: n[0], type: 'torus', axis: { o: a.center.slice(), d }, R: a.major, r: a.minor }] };
  }

  const engine = {
    id, kernel: 'mesh', contract: CONTRACT, loaded: true,
    caps: {
      loaded: true, async: false,
      primitives: { box: 'approximate', cylinder: 'approximate', cone: 'approximate', sphere: 'approximate', torus: 'approximate' },
      surfaces: { plane: 'approximate', cylinder: 'approximate', cone: 'approximate', sphere: 'approximate', torus: 'approximate', nurbs: 'approximate' },
      boolean: 'approximate', measure: 'approximate', tessellate: 'approximate', faces: 'approximate', edges: 'approximate', stepWrite: 'none', stepRead: 'none',
      features: [], exports: ['mesh'], imports: ['mesh'],
    },
    ready: () => Promise.resolve(engine),
    build(part, opts = {}) { return regenerate ? regenerate(part, M, opts) : unsupported('build'); },
    primitive(kind, args = {}, opts = {}) {
      const t0 = clock();
      if (!PRIMITIVES.includes(kind)) unsupported('primitives.' + kind);
      if (opts.require === 'exact') fail('krn.err.not_exact', { why: 'mesh' });
      const a = primitiveArgs(kind, args), tol = opts.tol || defTol, nm = typeof args.name === 'string' && args.name ? args.name : 'm' + next;
      let made;
      try { made = make(kind, a, tol, nm, Array.isArray(args.faces) ? args.faces : null); } catch (e) { fail('krn.err.failed', { cause: String(e && e.message || e), vars: {} }); }
      const s = { m: made.m, surfs: made.surfs, tol, name: nm }, num = numbers(s);
      return result(id, 'approximate', t0, { solid: keep(s.m, s.surfs, tol, nm), kind, faces: s.surfs.length, ...num });
    },
    boolean(a, b, op, opts = {}) {
      const t0 = clock(), sa = get(a), sb = get(b);
      if (!OPS.includes(op)) fail('krn.err.args', { arg: 'op' });
      if (sa === sb) fail('krn.err.args', { arg: 'b' });
      if (opts.require === 'exact') fail('krn.err.not_exact', { why: 'mesh' });
      let m;
      try { m = op === 'union' ? sa.m.add(sb.m) : op === 'subtract' ? sa.m.subtract(sb.m) : sa.m.intersect(sb.m); } catch (e) { fail('krn.err.failed', { cause: String(e && e.message || e), vars: {} }); }
      if (m.isEmpty()) { m.delete?.(); fail('krn.err.failed', { cause: 'krn.empty', vars: { op } }); }
      const s = { m, surfs: [...sa.surfs, ...sb.surfs], tol: Math.max(sa.tol, sb.tol), name: opts.name || sa.name }, num = numbers(s);
      return result(id, 'approximate', t0, { solid: keep(s.m, s.surfs, s.tol, s.name), op, ...num });
    },
    tessellate(solid) { const t0 = clock(), s = get(solid), mesh = meshOf(s.m), num = numbers(s); return result(id, 'approximate', t0, { mesh, closed: true, triangles: num.triangles, volume: num.volume, area: num.area, tol: s.tol }); },
    measure(solid, opts = {}) { const t0 = clock(), s = get(solid); if (opts.require === 'exact') fail('krn.err.not_exact', { why: 'mesh' }); return result(id, 'approximate', t0, numbers(s)); },
    faces(solid) { const t0 = clock(), s = get(solid), tb = tables(s); return result(id, 'approximate', t0, { faces: tb.faces, triFace: tb.triFace, unmatched: tb.triFace.reduce((n, f) => n + (f < 0 ? 1 : 0), 0), tol: s.tol }); },
    edges(solid) { const t0 = clock(), s = get(solid); return result(id, 'approximate', t0, { edges: tables(s).edges, tol: s.tol }); },
    toStep() { return unsupported('stepWrite'); },
    fromStep() { return unsupported('stepRead'); },
    exportSolid(solid, opts = {}) {
      const s = get(solid), num = numbers(s), as = opts.as || engine.caps.exports;
      if (!as.includes('mesh')) fail('krn.err.no_format', { from: id });
      return { format: 'krn-solid', v: 1, engine: id, name: s.name, mesh: { ...meshOf(s.m), tol: s.tol }, faces: s.surfs.map((r) => ({ ...r })), measured: { volume: num.volume, area: num.area, method: 'approximate' } };
    },
    importSolid(data, opts = {}) {
      const t0 = clock();
      if (!data || data.format !== 'krn-solid') fail('krn.err.args', { arg: 'data' });
      if (!data.mesh) fail('krn.err.no_format', { to: id });
      if (opts.require === 'exact') fail('krn.err.not_exact', { why: 'mesh' });
      let m;
      try {
        const mesh = new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(data.mesh.positions), triVerts: Uint32Array.from(data.mesh.indices) });
        if (typeof mesh.merge === 'function') mesh.merge();
        m = new M.Manifold(mesh);
      } catch (e) { fail('krn.err.failed', { cause: String(e && e.message || e), vars: {} }); }
      // the source's face rows are surface records: the result's triangles can be named by them
      const surfs = Array.isArray(data.faces) ? data.faces.filter((r) => r && typeof r.name === 'string' && typeof r.type === 'string' && r.type !== 'other').map((r) => ({ ...r })) : [];
      const s = { m, surfs, tol: data.mesh.tol || opts.tol || defTol, name: data.name || '' }, num = numbers(s);
      return result(id, 'approximate', t0, { solid: keep(m, surfs, s.tol, s.name), via: 'mesh', ...num });
    },
    dispose(solid) {
      const drop = (n) => { const s = store.get(n); if (s) { try { s.m.delete?.(); } catch { /* already gone */ } store.delete(n); } };
      if (solid === undefined) for (const n of [...store.keys()]) drop(n); else if (solid && solid.engine === id) drop(solid.n);
    },
  };
  return engine;
}
