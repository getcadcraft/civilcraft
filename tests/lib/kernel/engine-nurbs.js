/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel is a standalone library; its errors are codes (krn.err.*), the host words them. */
/**
 * engine-nurbs.js — cc-kernel (0.12 KRN.1 phase 2): the `nurbs` engine. It wraps cc-nurbs, HANDED IN as N (the host's own copy:
 * `import * as N from "./nurbs/index.js"`; double quotes here: a blob-linking loader reads single-quoted imports, even in comments), and optionally a mesh Boolean module M for the Booleans cc-nurbs refuses to do exactly.
 * Nothing here computes geometry: every number comes from cc-nurbs (exact topology, exact Booleans, exact measures).
 *
 *   createNurbsEngine(N, { manifold = null, tol = 0.05 }) → engine (docs/apps/kernel.md)
 * A solid is a cc-nurbs patch set holding exactly one solid (plain data; never changed in place). method: 'exact' when cc-nurbs took
 * its exact path (report.method === 'exact') or the solid carries exact topology; 'surface' (phase 3) when every face is exact and
 * some edge is a fitted intersection curve on both of its surfaces within the stated tolerance (`edgeTol`, measured `edgeDev`,
 * `fittedEdges`; `why: 'edge_fitted'`); else 'approximate' with `why` = cc-nurbs' own code. opts.require: 'exact' | 'surface'.
 *
 * 0.12 KRN.1 phase 3c (docs/apps/kernel.md "Changes to the contract" 10–15):
 *   transform(solid, matrix, { suffix })   the solid moved by a rigid motion or mirrored (cc-nurbs solid.transform: exact on the
 *                                          records); matrix = 16 numbers row by row; suffix is added to every face name
 *   feature('extrude', null, args)         a prism: { frame: { o, x, y }, loops: [[seg]], from = 0, distance, taper = 0 (radians) }
 *                                          or the form every engine takes: { profile: [curve], direction, distance }
 *   feature('revolve', null, args)         { base, axis, n, loops: [[{ p: [r, z], arc? }]], angle = 2π } or { profile: [curve], base, axis, angle }
 *                                          faces `<name>.start`, `.end`, `.side:<i>` (args.names = { start, end, sides: [name] } overrides)
 *   importSolid: format 'krn.topo'         plain exact topology (shapes.js: what feature() writes; the smlib engine's 'krn.smlib' shape)
 *   tessellate → mesh.triFace              the face row of each triangle;   faces() rows carry `base` (the name before it is made
 *                                          unique), `index` and `aka` (the other names a merged face answers to)
 *   opts.measure: false (importSolid, transform, feature) leaves the measures out of the Result (a chain of tools).
 */
import { CONTRACT, KernelError, fail, result, handle, owned, unsupported, clock, OPS, PRIMITIVES, primitiveArgs, methodMeets } from './index.js';
import * as SH from './shapes.js';

export function createNurbsEngine(N, { manifold = null, tol: defTol = 0.05 } = {}) {
  if (!N || !N.solid || !N.brep || !N.analytic || !N.step || !N.doc) fail('krn.err.args', { arg: 'N' });
  const id = 'nurbs', store = new Map();
  let next = 1;
  const B = N.solid, A = N.analytic;
  const keep = (doc, sid) => { const n = next++; store.set(n, { doc, id: sid }); return handle(id, n); };
  const get = (solid) => owned(store, id, solid);
  /** cc-nurbs' own errors become krn.err.failed with the cause; anything else is a bug and passes through. */
  const run = (f) => { try { return f(); } catch (e) { if (e instanceof KernelError) throw e; if (e && typeof e.code === 'string') fail('krn.err.failed', { cause: e.code, vars: e.vars || {} }); throw e; } };
  const exactOf = (s) => (B.exactWhy(s.doc, s.id) ? null : B.measure(s.doc, s.id));
  /** opts.require ('exact' | 'surface') against what a call came out as: krn.err.not_exact with the reason when it is not met. */
  const need = (opts, method, why) => { if (opts && opts.require && !methodMeets(method, opts.require)) fail('krn.err.not_exact', { why: why || (method === 'surface' ? 'edge_fitted' : 'approximate'), method }); };
  /** The numbers of a solid: exact when it carries topology, else from its sewn mesh (and why). */
  function numbers(s, tol) {
    const sol = B.solid(s.doc, s.id), m = exactOf(s);
    if (m) { const c = N.brep.check(sol.brep); return { method: 'exact', volume: m.volume, area: m.area, centroid: m.centroid, faces: sol.faces.length, edges: c.E, vertices: c.V, shells: c.shells, genus: c.genus }; }
    // phase 3: a solid with free-form faces or fitted edges that carries topology is measured from it (cc-nurbs measureAny): 'exact'
    // when no edge is fitted, 'surface' when every fitted edge is within 1e-6 mm of both of its surfaces (measured), else as before
    const any = typeof B.measureAny === 'function' ? B.measureAny(s.doc, s.id) : null;
    if (any && any.method !== 'approximate') { const c = N.brep.check(sol.brep); return { method: any.method, ...(any.method === 'surface' ? { why: 'edge_fitted', edgeDev: any.dev, fittedEdges: any.fitted } : {}), volume: any.volume, area: any.area, centroid: any.centroid, faces: sol.faces.length, edges: c.E, vertices: c.V, shells: c.shells, genus: c.genus }; }
    // a solid with topology whose fitted edges are further than 1e-6 mm from their faces (edges through sewn points, another kernel's
    // fitted curves): still measured from the topology (better than the 0.05 mm mesh), and said to be approximate with the distance
    if (any) return { method: 'approximate', why: 'edge_fitted', tol, edgeDev: any.dev, fittedEdges: any.fitted, volume: any.volume, area: any.area, centroid: any.centroid, faces: sol.faces.length };
    const sw = B.sew(B.facesOf(s.doc, s.id), { tol }), why = B.exactWhy(s.doc, s.id) || 'measure';
    return { method: 'approximate', why, tol, volume: sw.volume, area: sw.area, centroid: null, faces: sol.faces.length };
  }
  /** What a made or imported solid's Result carries: its numbers, or (opts.measure === false, an exact solid) only what it is. */
  const numbersOr = (s, opts) => (opts && opts.measure === false && !B.exactWhy(s.doc, s.id) ? { method: 'exact', faces: B.solid(s.doc, s.id).faces.length } : numbers(s, (opts && opts.tol) || defTol));
  /** Plain exact topology (shapes.js) as a cc-nurbs solid: the faces laid out from the records, then through cc-nurbs' own check. */
  function fromTopo(topo, name, tol) {
    if (!topo || !Array.isArray(topo.vertices) || !Array.isArray(topo.edges) || !Array.isArray(topo.faces) || !topo.faces.length) fail('krn.err.args', { arg: 'data' });
    const KINDS = ['plane', 'cylinder', 'cone', 'sphere', 'torus'], CURVES = ['line', 'circle', 'ellipse'];
    for (const f of topo.faces) if (!f || !f.s || !KINDS.includes(f.s.kind)) fail('krn.err.failed', { cause: 'surface_' + (f && f.s && f.s.kind), vars: {} });
    for (const e of topo.edges) if (!e || !e.c || !CURVES.includes(e.c.kind)) fail('krn.err.failed', { cause: 'edge_' + (e && e.c && e.c.kind), vars: {} });
    const brep = { v: 1, surfaces: topo.faces.map((f) => f.s), vertices: topo.vertices, edges: topo.edges.map(({ c, t, v }) => ({ c, t, v })), faces: topo.faces.map((f, i) => ({ s: i, out: f.out, loops: f.loops })) };
    if (!N.brep.check(brep).ok) fail('krn.err.failed', { cause: 'topology', vars: {} });
    let made;
    try {
      const laid = N.brep.toFaces(brep, { tol });
      const r = B.addFaces(N.doc.newDoc(), laid.items.map((it, i) => ({ surface: it.surface, trim: it.trim, name: typeof topo.faces[i].name === 'string' ? topo.faces[i].name : '', aka: topo.faces[i].aka })), typeof name === 'string' ? name : '', tol);
      const its = B.facesOf(r.doc, r.id);
      made = { doc: { ...r.doc, solids: r.doc.solids.map((b) => (b.id === r.id ? { ...b, brep: { ...N.brep.withSig(laid.brep, its), tol } } : b)) }, id: r.id };
    } catch (e) {
      if (e instanceof KernelError) throw e;
      if (e && typeof e.why === 'string') fail('krn.err.failed', { cause: e.why, vars: e.vars || {} });   // analytic.Refuse: a face cannot be laid out
      if (e && typeof e.code === 'string') fail('krn.err.failed', { cause: e.code, vars: e.vars || {} });
      throw e;
    }
    // cc-nurbs keeps the topology only when it is the topology of exactly these faces (its untrusted-input check)
    const doc = run(() => N.doc.cleanDoc(made.doc)), why = B.exactWhy(doc, made.id);
    if (why) fail('krn.err.failed', { cause: why, vars: {} });
    return { doc, id: made.id };
  }
  const shape = (f) => { try { return f(); } catch (e) { if (e instanceof SH.ShapeRefuse) fail('krn.err.failed', { cause: e.why, vars: e.vars || {} }); throw e; } };
  // ---- a profile given as 3-D curves ({ kind: 'line', a, b } | { kind: 'arc', c, x, y, r, t0, t1 } | { kind: 'circle', c, x, y, r }): the form every engine takes
  const v3 = (p, arg) => { if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) fail('krn.err.args', { arg }); return p; };
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vunit = (a, arg) => { const l = Math.hypot(a[0], a[1], a[2]); if (!(l > 0)) fail('krn.err.args', { arg }); return [a[0] / l, a[1] / l, a[2] / l]; };
  const vperp = (d) => { const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]); return vunit(vcross(d, ax <= ay && ax <= az ? [1, 0, 0] : ay <= az ? [0, 1, 0] : [0, 0, 1])); };
  /** The curves as 2-D pieces under `to2` (a point → [u, v]); each piece { a, b, c?, r?, mid?, whole? }; their plane is checked by `off`. */
  function pieces(profile, to2, off, scale) {
    if (!Array.isArray(profile) || !profile.length) fail('krn.err.args', { arg: 'profile' });
    const on = (p) => { if (Math.abs(off(p)) > 1e-9 * scale) fail('krn.err.args', { arg: 'profile', why: 'plane' }); return to2(p); };
    return profile.map((c) => {
      if (c && c.kind === 'line') return { a: on(v3(c.a, 'profile')), b: on(v3(c.b, 'profile')) };
      if (c && (c.kind === 'arc' || c.kind === 'circle')) {
        const o = v3(c.c, 'profile'), x = vunit(v3(c.x, 'profile'), 'profile'), y = vunit(v3(c.y, 'profile'), 'profile'), r = c.r;
        if (!(r > 0)) fail('krn.err.args', { arg: 'profile' });
        const at = (t) => [o[0] + r * (Math.cos(t) * x[0] + Math.sin(t) * y[0]), o[1] + r * (Math.cos(t) * x[1] + Math.sin(t) * y[1]), o[2] + r * (Math.cos(t) * x[2] + Math.sin(t) * y[2])];
        if (c.kind === 'circle') { on(at(1)); on(at(2.5)); return { whole: true, c: on(o), r, a: on(at(0)), b: on(at(0)) }; }
        if (!(c.t1 > c.t0) || c.t1 - c.t0 > 2 * Math.PI * (1 + 1e-12)) fail('krn.err.args', { arg: 'profile' });
        return { a: on(at(c.t0)), b: on(at(c.t1)), c: on(o), r, mid: on(at((c.t0 + c.t1) / 2)) };
      }
      return fail('krn.err.args', { arg: 'profile' });
    });
  }
  /** Pieces head to tail as one closed loop, counter-clockwise (reversed when they run the other way). */
  function closedLoop(ps, scale) {
    if (ps.length === 1 && ps[0].whole) return ps;
    if (ps.some((q) => q.whole)) fail('krn.err.args', { arg: 'profile' });
    for (let i = 0; i < ps.length; i++) { const q = ps[(i + 1) % ps.length]; if (Math.hypot(ps[i].b[0] - q.a[0], ps[i].b[1] - q.a[1]) > 1e-9 * scale) fail('krn.err.args', { arg: 'profile', why: 'open' }); }
    let area = 0;
    for (const q of ps) { const pts = q.mid ? [q.a, q.mid, q.b] : [q.a, q.b]; for (let i = 0; i + 1 < pts.length; i++) area += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]; }
    return area >= 0 ? ps : ps.slice().reverse().map((q) => ({ ...q, a: q.b, b: q.a }));
  }
  const sizeOf = (profile) => { let m = 1; for (const c of profile || []) for (const p of [c && c.a, c && c.b, c && c.c]) if (Array.isArray(p)) m = Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])); return m; };
  function extrudeTopo(args, tag) {
    const names = args.names || {};
    let frame, loops, z0 = Number.isFinite(args.from) ? args.from : 0;
    if (args.frame) {
      const x = vunit(v3(args.frame.x, 'frame'), 'frame'), y = vunit(v3(args.frame.y, 'frame'), 'frame');
      if (Math.abs(vdot(x, y)) > 1e-12) fail('krn.err.args', { arg: 'frame' });
      frame = { o: v3(args.frame.o, 'frame'), x, y, n: vcross(x, y) };
      if (!Array.isArray(args.loops) || !args.loops.length) fail('krn.err.args', { arg: 'loops' });
      loops = args.loops;
    } else {
      const n = vunit(v3(args.direction, 'direction'), 'direction'), sc = sizeOf(args.profile), first = args.profile && args.profile[0];
      const o = first && (first.kind === 'line' ? first.a : first.c);
      const x = vperp(n), y = vcross(n, x);
      frame = { o: v3(o, 'profile'), x, y, n };
      const ps = closedLoop(pieces(args.profile, (p) => [vdot(vsub(p, frame.o), x), vdot(vsub(p, frame.o), y)], (p) => vdot(vsub(p, frame.o), n), sc), sc);
      loops = [ps.map((q) => (q.whole ? { type: 'circle', c: q.c, r: q.r } : q.mid ? { type: 'arc', a: q.a, b: q.b, c: q.c, r: q.r, mid: q.mid } : { type: 'line', a: q.a, b: q.b }))];
    }
    if (!(Number.isFinite(args.distance) && args.distance > 0)) fail('krn.err.args', { arg: 'distance' });
    const taper = args.taper === undefined ? 0 : args.taper;
    if (!(Number.isFinite(taper) && Math.abs(taper) < Math.PI / 2)) fail('krn.err.args', { arg: 'taper' });
    let k = 0;
    const idx = new Map();
    for (const L of loops) for (const sg of L) idx.set(sg, k++);
    const group = { outer: { segs: loops[0], circleCcw: true }, holes: loops.slice(1).map((segs) => ({ segs, circleCcw: false })) };
    const name = (kind, sg) => (kind === 'side' ? (names.sides && names.sides[idx.get(sg)]) || `${tag}.side:${idx.get(sg)}` : names[kind] || `${tag}.${kind}`);
    // a taper leans the sides in about the frame's own plane (z = 0): the section is drawn in by z · tan(taper)
    const tn = Math.tan(taper);
    return shape(() => SH.prism(group, frame, z0, args.distance, name, taper ? { d0: z0 * tn, d1: (z0 + args.distance) * tn } : {}));
  }
  function revolveTopo(args, tag) {
    const names = args.names || {}, A0 = v3(args.base, 'base'), U = vunit(v3(args.axis, 'axis'), 'axis');
    const angle = args.angle === undefined ? 2 * Math.PI : args.angle;
    if (!(Number.isFinite(angle) && angle > 0 && angle <= 2 * Math.PI * (1 + 1e-12))) fail('krn.err.args', { arg: 'angle' });
    let Nd, loops;
    if (Array.isArray(args.loops)) {
      Nd = vunit(v3(args.n, 'n'), 'n');
      if (Math.abs(vdot(Nd, U)) > 1e-12) fail('krn.err.args', { arg: 'n' });
      loops = args.loops;
    } else {
      const sc = sizeOf(args.profile);
      // r's direction: from the axis to the first point of the profile that is off it
      const rad = (p) => { const d = vsub(p, A0), h = vdot(d, U); return [d[0] - h * U[0], d[1] - h * U[1], d[2] - h * U[2]]; };
      let seed = null;
      for (const c of args.profile || []) for (const p of [c && c.a, c && c.b, c && c.c]) if (!seed && Array.isArray(p) && p.length === 3 && Math.hypot(...rad(p)) > 1e-9 * sc) seed = rad(p);
      if (!seed) fail('krn.err.args', { arg: 'profile' });
      Nd = vunit(seed, 'profile');
      const Wd = vcross(U, Nd);
      const ps = closedLoop(pieces(args.profile, (p) => [vdot(vsub(p, A0), Nd), vdot(vsub(p, A0), U)], (p) => vdot(vsub(p, A0), Wd), sc), sc);
      if (ps[0].whole) fail('krn.err.failed', { cause: 'revolve_circle', vars: {} });
      const w = (a) => a - 2 * Math.PI * Math.floor(a / (2 * Math.PI));
      loops = [ps.map((q) => {
        if (!q.mid) return { p: q.a };
        const aa = Math.atan2(q.a[1] - q.c[1], q.a[0] - q.c[0]), am = Math.atan2(q.mid[1] - q.c[1], q.mid[0] - q.c[0]), ab = Math.atan2(q.b[1] - q.c[1], q.b[0] - q.c[0]);
        return { p: q.a, arc: { c: q.c, ccw: w(am - aa) < w(ab - aa) } };
      })];
    }
    let k = 0;
    const base = loops.map((L) => { const b = k; k += L.length; return b; });
    const name = (i, li) => (typeof i === 'string' ? names[i] || `${tag}.${i}` : (names.sides && names.sides[base[li || 0] + i]) || `${tag}.side:${base[li || 0] + i}`);
    return shape(() => SH.revolved(loops, A0, U, Nd, name, { angle }));
  }
  /** A patch set holding only the solid `sid` of doc (its faces, fresh ids from `prefix`). */
  function isolate(doc, sid, prefix = 's') {
    const sol = B.solid(doc, sid), map = new Map(sol.faces.map((f, i) => [f, prefix + (i + 1)]));
    const items = sol.faces.map((f) => ({ ...doc.items.find((it) => it.id === f), id: map.get(f) }));
    return { doc: { ...N.doc.newDoc(), items, solids: [{ ...sol, id: prefix + 'b', faces: items.map((i) => i.id) }] }, id: prefix + 'b' };
  }
  const together = (list) => {
    const parts = list.map((s, i) => isolate(s.doc, s.id, 'k' + i + '_'));
    return { doc: { ...N.doc.newDoc(), items: parts.flatMap((p) => p.doc.items), solids: parts.flatMap((p) => p.doc.solids) }, ids: parts.map((p) => p.id) };
  };
  const recRow = (rec) => {
    if (rec.kind === 'plane') return { type: 'plane', n: rec.n.slice(), o: rec.o.slice() };
    if (rec.kind === 'cylinder') return { type: 'cylinder', axis: { o: rec.o.slice(), d: rec.z.slice() }, r: rec.r };
    if (rec.kind === 'cone') return { type: 'cone', axis: { o: rec.o.slice(), d: rec.z.slice() }, k: Math.tan(rec.a) };
    if (rec.kind === 'sphere') return { type: 'sphere', c: rec.o.slice(), r: rec.r };
    if (rec.kind === 'torus') return { type: 'torus', axis: { o: rec.o.slice(), d: rec.z.slice() }, R: rec.R, r: rec.r };
    return { type: 'other' };
  };
  function faceRows(s, tol) {
    const sol = B.solid(s.doc, s.id), its = B.facesOf(s.doc, s.id), exact = !B.exactWhy(s.doc, s.id), m = exact ? exactOf(s) : null, seen = new Set();
    const name = (it, k) => { let nm = it.name || 'f' + (k + 1); while (seen.has(nm)) nm += '.' + (k + 1); seen.add(nm); return nm; };
    // base (phase 3c): the name before it is made unique (several faces may share it); aka: the other names a merged face answers to
    const more = (it, k) => ({ base: it.name || 'f' + (k + 1), index: k, ...(Array.isArray(it.aka) && it.aka.length ? { aka: it.aka.slice() } : {}) });
    return { exact: !!m, rows: its.map((it, k) => {
      const nm = name(it, k);
      if (m) {
        const f = sol.brep.faces[k], rec = sol.brep.surfaces[f.s], row = recRow(rec), e0 = f.loops.length ? sol.brep.edges[Math.abs(f.loops[0][0]) - 1] : null;
        if (row.type === 'plane' && f.out < 0) row.n = row.n.map((x) => -x);   // a plane row's normal points out of the solid
        return { name: nm, ...row, area: m.faceArea[k], at: e0 ? A.cpoint(e0.c, (e0.t[0] + e0.t[1]) / 2) : A.at(rec, 0.3, 0.2), ...more(it, k) };
      }
      const g = A.recognise(it.surface), [ua, ub] = N.surface.domainU(it.surface), [va, vb] = N.surface.domainV(it.surface);
      return { name: nm, ...(g.rec ? recRow(g.rec) : { type: 'other' }), area: N.trim.area(it.surface, it.trim || null, { tol }), at: N.surface.point(it.surface, (ua + ub) / 2, (va + vb) / 2), ...more(it, k) };
    }) };
  }
  function edgeRows(s, names) {
    const sol = B.solid(s.doc, s.id), br = sol.brep, of = br.edges.map(() => []);
    br.faces.forEach((f, k) => f.loops.forEach((L) => L.forEach((ce) => of[Math.abs(ce) - 1].push(names[k]))));
    const count = new Map();
    return br.edges.map((e, i) => {
      const c = e.c, fs = of[i].slice().sort(), base = fs.join('|'), n = count.get(base) || 0;
      count.set(base, n + 1);
      let len = 0;   // the curve's length: closed form for a line and a circle, else Gauss–Legendre (8 points) on 16 pieces of |C'|
      if (c.kind === 'line') len = e.t[1] - e.t[0]; else if (c.kind === 'circle') len = c.a * (e.t[1] - e.t[0]); else {
        const GX = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363], GW = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763], P = 16, h = (e.t[1] - e.t[0]) / P / 2;
        for (let p = 0; p < P; p++) { const mid = e.t[0] + (2 * p + 1) * h; for (let j = 0; j < 4; j++) for (const sg of [-1, 1]) len += GW[j] * h * Math.hypot(...A.cderiv(c, mid + sg * h * GX[j])); }
      }
      const row = { faces: fs, key: base + (n ? '#' + n : ''), at: A.cpoint(c, (e.t[0] + e.t[1]) / 2), a: A.cpoint(c, e.t[0]), b: A.cpoint(c, e.t[1]), len, type: c.kind === 'line' ? 'line' : c.kind === 'circle' ? 'circle' : 'curve' };
      if (c.kind === 'circle') row.circ = { c: c.c.slice(), n: A.cnormal(c), r: c.a };
      if (c.kind === 'bspline' && c.fitted !== false) { row.fitted = true; row.dev = c.dev || 0; }   // a fitted edge says so, with the distance its record carries
      return row;
    });
  }

  const engine = {
    id, kernel: 'exact', contract: CONTRACT, loaded: true,
    caps: {
      loaded: true, async: false,
      primitives: { box: 'exact', cylinder: 'exact', cone: 'exact', sphere: 'exact', torus: 'exact' },
      // a Boolean between these classes is exact where cc-nurbs has the pair's curve (docs/apps/nurbs.md lists the pairs it refuses);
      // a free-form face always takes the mesh path
      // (phase 3) a free-form face: 'approximate' is the level's word; a Boolean on one comes out 'surface' (faces exact, edges
      // marched and fitted) whenever cc-nurbs' surface path can do it, with no mesh module needed — each Result says what it was
      surfaces: { plane: 'exact', cylinder: 'exact', cone: 'exact', sphere: 'exact', torus: 'exact', nurbs: manifold || N.sbool || N.ssi ? 'approximate' : 'none' },
      boolean: 'exact', measure: 'exact', tessellate: 'approximate', faces: 'exact', edges: 'exact', stepWrite: 'exact', stepRead: 'exact',
      features: ['extrude', 'revolve'], transform: 'exact', heal: 'exact', exports: ['krn.nurbs', 'krn.topo', 'step', 'mesh'], imports: ['krn.nurbs', 'krn.topo', 'step'],
    },
    ready: () => Promise.resolve(engine),
    primitive(kind, args = {}, opts = {}) {
      const t0 = clock();
      if (!PRIMITIVES.includes(kind)) unsupported('primitives.' + kind);
      const a = primitiveArgs(kind, args), r = run(() => B[kind](N.doc.newDoc(), { ...a, tol: opts.tol || defTol, name: typeof args.name === 'string' ? args.name : '' }));
      const s = { doc: r.doc, id: r.id }, num = numbers(s, opts.tol || defTol);
      need(opts, num.method, num.why);
      return result(id, num.method, t0, { solid: keep(s.doc, s.id), kind, ...num });
    },
    boolean(a, b, op, opts = {}) {
      const t0 = clock(), sa = get(a), sb = get(b), tol = opts.tol || defTol;
      if (!OPS.includes(op)) fail('krn.err.args', { arg: 'op' });
      if (a === b || sa === sb) fail('krn.err.args', { arg: 'b' });
      const all = together([sa, sb]);
      let r;
      try { r = B.boolean(opts.require ? null : manifold, all.doc, all.ids[0], all.ids[1], op, { tol, name: typeof opts.name === 'string' ? opts.name : '', verify: opts.display !== false, ...(opts.edgeTol ? { edgeTol: opts.edgeTol } : {}) }); } catch (e) {
        // without a mesh module (or with require) cc-nurbs says why it could not be exact (and why the surface path, when it was tried, could not either)
        if (e && e.code === 'nurbs.err.bool_engine') { const v = e.vars || {}, more = v.surfaceWhy ? { surfaceWhy: v.surfaceWhy } : {}; fail(opts.require || manifold ? 'krn.err.not_exact' : 'krn.err.unsupported', opts.require || manifold ? { why: v.why, ...more } : { cap: 'boolean', why: v.why, ...more }); }
        if (e && typeof e.code === 'string') fail('krn.err.failed', { cause: e.code, vars: e.vars || {} });
        throw e;
      }
      // cc-nurbs says 'exact' (every face and edge in closed form), 'surface' (phase 3: faces exact, some edge a fitted intersection
      // curve on both surfaces within edgeTol, measured: edgeDev) or 'mesh'
      const rep = r.report, method = rep.method === 'exact' ? 'exact' : rep.method === 'surface' ? 'surface' : 'approximate', one = isolate(r.doc, r.id);
      need(opts, method, method === 'surface' ? 'edge_fitted' : rep.why);
      return result(id, method, t0, {
        solid: keep(one.doc, one.id), op, volume: rep.volume, area: rep.area, faces: rep.faces, tol,
        ...(method !== 'approximate' ? { centroid: rep.centroid, edges: rep.edges, vertices: rep.vertices, shells: rep.shells, genus: rep.genus, deviation: 0 } : { why: rep.why, deviation: rep.deviation, residual: rep.residual, ...(rep.surfaceWhy ? { surfaceWhy: rep.surfaceWhy } : {}) }),
        ...(method === 'surface' ? { why: 'edge_fitted', edgeTol: rep.edgeTol, edgeDev: rep.edgeDev, fittedEdges: rep.fittedEdges, pointTol: rep.pointTol } : {}),
        display: { closed: rep.closedAgain, volume: rep.volumeAgain, triangles: rep.triangles },
      });
    },
    tessellate(solid, opts = {}) {
      const t0 = clock(), s = get(solid), tol = opts.tol || defTol, m = run(() => B.mesh(s.doc, s.id, { tol }));
      return result(id, 'approximate', t0, { mesh: { positions: m.positions, indices: m.indices, ...(m.triFace ? { triFace: m.triFace } : {}) }, closed: m.report.closed, triangles: m.report.triangles, volume: m.report.volume, area: m.report.area, tol, joined: m.report.joined });
    },
    measure(solid, opts = {}) {
      const t0 = clock(), num = run(() => numbers(get(solid), opts.tol || defTol));
      need(opts, num.method, num.why);
      return result(id, num.method, t0, num);
    },
    faces(solid, opts = {}) { const t0 = clock(), f = run(() => faceRows(get(solid), opts.tol || defTol)); return result(id, f.exact ? 'exact' : 'approximate', t0, { faces: f.rows }); },
    edges(solid, opts = {}) {
      const t0 = clock(), s = get(solid), f = run(() => faceRows(s, opts.tol || defTol));
      // an edge table needs the topology: an exact solid's, or (phase 3) one with free-form faces or fitted edges that is at least 'surface'
      const any = f.exact ? null : (typeof B.measureAny === 'function' ? run(() => B.measureAny(s.doc, s.id)) : null), method = f.exact ? 'exact' : any && any.method !== 'approximate' ? any.method : null;
      if (!method) fail('krn.err.not_exact', { why: B.exactWhy(s.doc, s.id) || 'measure' });
      need(opts, method, 'edge_fitted');
      return result(id, method, t0, { edges: run(() => edgeRows(s, f.rows.map((r) => r.name))) });
    },
    toStep(solids, opts = {}) {
      const t0 = clock(), list = (Array.isArray(solids) ? solids : [solids]).map(get);
      if (!list.length) fail('krn.err.args', { arg: 'solids' });
      const all = together(list), out = run(() => N.step.writeStepReport(all.doc, { name: opts.name || 'solid', tol: opts.tol || defTol, time: opts.time || null }));
      const exact = out.solids.length === list.length && out.solids.every((x) => x.closed && x.curves === 'exact');
      // 'surface' (phase 3): every solid written from its topology (no polyline edge) and itself at least 'surface' (its fitted edges
      // within 1e-6 mm of their faces, measured): the file then holds the faces exactly and those curves
      const surf = !exact && out.solids.length === list.length && out.solids.every((x) => x.closed && x.curves !== 'polyline') && list.every((x) => run(() => numbers(x, opts.tol || defTol)).method !== 'approximate');
      const method = exact ? 'exact' : surf ? 'surface' : 'approximate';
      if (opts.require && !methodMeets(method, opts.require)) fail('krn.err.not_exact', { why: (out.solids.find((x) => !x.closed || x.curves !== 'exact') || {}).why || (surf ? 'edge_fitted' : 'polyline_edges'), method });
      return result(id, method, t0, { text: out.text, solids: out.solids });
    },
    fromStep(text, opts = {}) {
      const t0 = clock(), doc = run(() => N.step.readStep(text)), sols = B.solids(doc);
      if (!sols.length) fail('krn.err.failed', { cause: 'nurbs.err.step_empty', vars: {} });
      const ones = sols.map((b) => isolate(doc, b.id));
      // each solid as it reads back: exact topology, or (phase 3) free-form faces with edges on them ('surface'), else approximate
      const ms = ones.map((one) => (!B.exactWhy(one.doc, one.id) ? 'exact' : (() => { const a = typeof B.measureAny === 'function' ? run(() => B.measureAny(one.doc, one.id)) : null; return a && a.method !== 'approximate' ? a.method : 'approximate'; })()));
      const method = ms.every((x) => x === 'exact') ? 'exact' : ms.every((x) => x !== 'approximate') ? 'surface' : 'approximate';
      if (opts.require && !methodMeets(method, opts.require)) fail('krn.err.not_exact', { why: ones.some((one) => !B.topologyOf(one.doc, one.id)) ? 'no_topology' : 'edge_fitted', method });
      return result(id, method, t0, { solids: ones.map((one) => keep(one.doc, one.id)), count: ones.length });
    },
    exportSolid(solid, opts = {}) {
      const s = get(solid), as = opts.as || engine.caps.exports, tol = opts.tol || defTol, num = numbers(s, tol), one = isolate(s.doc, s.id);
      const out = { format: 'krn-solid', v: 1, engine: id, name: B.solid(s.doc, s.id).name || '', measured: { volume: num.volume, area: num.area, method: num.method } };
      if (as.includes('krn.nurbs')) out['krn.nurbs'] = { doc: JSON.parse(N.doc.toJSON(one.doc)) };
      if (as.includes('krn.topo')) {
        // plain exact topology (shapes.js's shape), for a solid whose every face is analytic and every edge a line, circle or ellipse;
        // any other solid leaves the key out and says why
        const br = B.topologyOf(s.doc, s.id), why = B.exactWhy(s.doc, s.id) || (br && br.edges.some((e) => !['line', 'circle', 'ellipse'].includes(e.c.kind)) ? 'edge_formula' : null);
        if (br && !why) { const its = B.facesOf(s.doc, s.id); out['krn.topo'] = { v: 1, vertices: br.vertices.map((p) => p.slice()), edges: br.edges.map((e) => ({ c: e.c, t: e.t.slice(), v: e.v.slice() })), faces: br.faces.map((f, k) => ({ name: its[k].name || 'f' + (k + 1), ...(Array.isArray(its[k].aka) && its[k].aka.length ? { aka: its[k].aka.slice() } : {}), s: br.surfaces[f.s], out: f.out, loops: f.loops.map((L) => L.slice()) })) }; }
        else out.notes = { ...(out.notes || {}), 'krn.topo': why || 'no_topology' };
      }
      if (as.includes('step')) out.step = run(() => N.step.writeStep(one.doc, { name: out.name || 'solid', tol }));
      if (as.includes('mesh')) { const m = run(() => B.mesh(s.doc, s.id, { tol })); out.mesh = { positions: m.positions, indices: m.indices, tol }; out.faces = faceRows(s, tol).rows; }
      return out;
    },
    importSolid(data, opts = {}) {
      const t0 = clock();
      if (!data || data.format !== 'krn-solid') fail('krn.err.args', { arg: 'data' });
      const via = (opts.prefer || engine.caps.imports).find((f) => engine.caps.imports.includes(f) && data[f] != null);
      if (!via) fail('krn.err.no_format', { to: id });
      let s;
      if (via === 'krn.topo') s = fromTopo(data['krn.topo'], data.name, opts.tol || defTol);
      else if (via === 'krn.nurbs') {
        const doc = run(() => N.doc.cleanDoc(data['krn.nurbs'].doc)), sols = B.solids(doc);
        if (sols.length !== 1) fail('krn.err.args', { arg: 'data' });
        s = isolate(doc, sols[0].id);
      } else {
        const doc = run(() => N.step.readStep(data.step)), sols = B.solids(doc);
        if (!sols.length) fail('krn.err.failed', { cause: 'nurbs.err.step_empty', vars: {} });
        s = isolate(doc, sols[0].id);
      }
      const num = run(() => numbersOr(s, opts));
      need(opts, num.method, num.why);
      return result(id, num.method, t0, { solid: keep(s.doc, s.id), via, ...num });
    },
    /** 0.12 phase 3c. The solid moved by a rigid motion, or mirrored: exact (cc-nurbs maps the records; nothing is fitted again). */
    transform(solid, matrix, opts = {}) {
      const t0 = clock(), s = get(solid);
      let r;
      try { r = B.transform(s.doc, s.id, matrix, { tol: opts.tol || defTol }); } catch (e) {
        if (e && e.code === 'nurbs.err.transform') { if (e.vars && e.vars.why === 'matrix') fail('krn.err.args', { arg: 'matrix' }); unsupported('transform.mirror'); }
        if (e && typeof e.code === 'string') fail('krn.err.failed', { cause: e.code, vars: e.vars || {} });
        throw e;
      }
      let doc = r.doc;
      if (typeof opts.suffix === 'string' && opts.suffix) { const mine = new Set(B.solid(doc, r.id).faces); doc = { ...doc, items: doc.items.map((it) => (mine.has(it.id) ? { ...it, name: (it.name || '') + opts.suffix, ...(it.aka ? { aka: it.aka.map((a) => a + opts.suffix) } : {}) } : it)) }; }
      const one = { doc, id: r.id }, num = run(() => numbersOr(one, opts));
      need(opts, num.method, num.why);
      return result(id, num.method, t0, { solid: keep(one.doc, one.id), ...num });
    },
    /** MW.1187. The solid's faces healed (cc-nurbs heal.js): sewn within opts.join, loops closed and turned, faces turned, tiny edges
     *  (opts.sliver) removed. Result { solid, report }; refused (krn.err.failed, cause 'half' | 'invalid' | 'join') with the input untouched. */
    heal(solid, opts = {}) {
      const t0 = clock(), s = get(solid);
      if (!N.heal) unsupported('heal');
      const r = run(() => N.heal.healSolid(s.doc, s.id, { join: opts.join === undefined ? null : opts.join, sliver: opts.sliver || 0, flip: opts.flip !== false, closeLoops: opts.closeLoops !== false, tol: opts.tol || defTol }));
      if (!r.ok) fail('krn.err.failed', { cause: r.code, vars: { report: r.report } });
      const one = { doc: r.doc, id: r.id }, num = run(() => numbersOr(one, opts));
      need(opts, num.method, num.why);
      return result(id, num.method, t0, { solid: r.changed ? keep(one.doc, one.id) : solid, report: r.report, closed: r.closed, ...num });
    },
    /** 0.12 phase 3c. 'extrude' and 'revolve' make a new solid (solid = null) from a profile: exact topology (shapes.js). */
    feature(name, solid, args = {}, opts = {}) {
      const t0 = clock();
      if (!engine.caps.features.includes(name)) unsupported('features.' + name);
      if (!args || typeof args !== 'object') fail('krn.err.args', { arg: 'args' });
      const tag = typeof args.name === 'string' && args.name ? args.name : name;
      const topo = name === 'extrude' ? extrudeTopo(args, tag) : revolveTopo(args, tag);
      const s = fromTopo(topo, tag, opts.tol || defTol), num = run(() => numbersOr(s, opts));
      need(opts, num.method, num.why);
      return result(id, num.method, t0, { solid: keep(s.doc, s.id), ...num });
    },
    dispose(solid) { if (solid === undefined) store.clear(); else if (solid && solid.engine === id) store.delete(solid.n); },
    /** Not part of the contract: the cc-nurbs patch set behind a handle (a host that shows the faces in its own Surfaces panel). */
    docOf(solid) { const s = get(solid); return { doc: s.doc, id: s.id }; },
    /** Not part of the contract either: a handle for a solid of a patch set the host already holds (no copy through a file). */
    adopt(doc, sid) { if (!doc || !B.solid(doc, sid)) fail('krn.err.args', { arg: 'id' }); const one = isolate(doc, sid); return keep(one.doc, one.id); },
  };
  return engine;
}
