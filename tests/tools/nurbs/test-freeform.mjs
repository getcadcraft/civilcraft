#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-freeform.mjs — cc-nurbs (0.12 KRN.1 phase 3, session krn-phase3a): the gate of the FREE-FORM path — surface–surface
 * intersection by marching (lib/nurbs/ssi.js), the measures of solids with free-form faces (freeform.js), the free-form primitive
 * (solid.slab) and the surface Boolean (sbool.js, through solid.boolean: report.method 'surface' | 'exact').
 *
 * Every expected volume is computed HERE, independently of the library: the test has its own B-spline evaluator (Cox–de Boor
 * recursion, written below) for the test surfaces, which are graphs z(x, y) over a rectangle (control points on the Greville
 * abscissae, so x = 100·u and y = 100·v exactly), and integrates them by Gauss–Legendre on every knot cell (the integrands are
 * polynomials there: the rule is exact), over a disc in the angle of the chord (x = cx + r·sin θ: analytic between knot lines) and,
 * for two surfaces that cross, slice by slice up to the root of their difference (found by bisection in the test).
 *
 *   node tools/nurbs/test-freeform.mjs [--verbose] [--json]
 */
import * as N from '../../lib/nurbs/index.js';
import * as SSI from '../../lib/nurbs/ssi.js';

const VERBOSE = process.argv.includes('--verbose'), T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const section = (name) => console.log('== ' + name);
const { solid: B, surface: S, analytic: A, construct: K, curve: C } = N, PI = Math.PI;
const table = [];
const row = (name, expected, measured, ms, extra = '') => { table.push({ case: name, expected, measured, rel: measured === null ? null : rel(measured, expected), ms, note: extra }); };

// ------------------------------------------------------------------------------------------------ the test's own mathematics
function gauss(n) { const x = [], w = []; for (let i = 0; i < n; i++) { let z = Math.cos(PI * (i + 0.75) / (n + 0.5)), pp = 1; for (let it = 0; it < 100; it++) { let p1 = 1, p2 = 0; for (let j = 0; j < n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); } pp = n * (z * p1 - p2) / (z * z - 1); const dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-16) break; } x.push(z); w.push(2 / ((1 - z * z) * pp * pp)); } return { x, w }; }
const G = gauss(12), G32 = gauss(32);
const int1 = (f, a, b, g = G) => { let s = 0; for (let i = 0; i < g.x.length; i++) s += g.w[i] * f((a + b) / 2 + (b - a) / 2 * g.x[i]); return s * (b - a) / 2; };
/** ∫ over a … b of a function that is a polynomial between the breaks (and anything smooth: `panels` equal pieces of each). */
const intPieces = (f, a, b, breaks, panels = 1, g = G) => { const xs = [a, ...breaks.filter((k) => k > a + 1e-12 && k < b - 1e-12), b].sort((p, q) => p - q); let s = 0; for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j < panels; j++) s += int1(f, xs[i] + (xs[i + 1] - xs[i]) * j / panels, xs[i] + (xs[i + 1] - xs[i]) * (j + 1) / panels, g); return s; };
/** Cox–de Boor: the value of the i-th B-spline basis function of degree p on the knots U at t (the test's own, not the library's). */
function basis(i, p, U, t) {
  if (p === 0) return (t >= U[i] && t < U[i + 1]) || (t === U[U.length - 1] && U[i] < t && t <= U[i + 1]) ? 1 : 0;
  const a = U[i + p] - U[i], b = U[i + p + 1] - U[i + 1];
  return (a > 0 ? (t - U[i]) / a * basis(i, p - 1, U, t) : 0) + (b > 0 ? (U[i + p + 1] - t) / b * basis(i + 1, p - 1, U, t) : 0);
}
/** A graph surface z(x, y) over [x0, x1] × [y0, y1]: bicubic, n × n control points on the Greville abscissae of clamped uniform knots. */
function graph(n, [x0, x1], [y0, y1], zf) {
  const U = [0, 0, 0, 0]; for (let i = 1; i <= n - 4; i++) U.push(i / (n - 3)); U.push(1, 1, 1, 1);
  const gv = []; for (let i = 0; i < n; i++) gv.push((U[i + 1] + U[i + 2] + U[i + 3]) / 3);
  const Z = gv.map((u) => gv.map((v) => zf(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v)));
  const surface = { degU: 3, degV: 3, knotsU: U.slice(), knotsV: U.slice(), cvs: gv.map((u, i) => gv.map((v, j) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, Z[i][j]])), w: null };
  const z = (x, y) => { const u = Math.min(1, Math.max(0, (x - x0) / (x1 - x0))), v = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); let s = 0; for (let i = 0; i < n; i++) { const bu = basis(i, 3, U, u); if (!bu) continue; for (let j = 0; j < n; j++) s += bu * basis(j, 3, U, v) * Z[i][j]; } return s; };
  const kx = [...new Set(U)].map((k) => x0 + (x1 - x0) * k), ky = [...new Set(U)].map((k) => y0 + (y1 - y0) * k);
  return { surface, z, kx, ky, x: [x0, x1], y: [y0, y1] };
}
const F = graph(8, [0, 100], [0, 100], (x, y) => 30 + 6 * Math.sin(x / 22) * Math.cos(y / 27) + 12 * Math.exp(-((x - 55) ** 2 + (y - 45) ** 2) / 400));
/** ∬ z over a rectangle (exact: Gauss–Legendre on every knot cell). */
const intRect = (g, [xa, xb], [ya, yb], f = (z) => z) => intPieces((x) => intPieces((y) => f(g.z(x, y), x, y), ya, yb, g.ky), xa, xb, g.kx);
/** ∬ over the disc (cx, cy, r) of f(x, y): x = cx + r·sin θ, the chord in y cut at the knot lines; θ cut where x passes a knot line. */
const intDisc = (g, cx, cy, r, f) => { const br = g.kx.filter((k) => Math.abs(k - cx) < r).map((k) => Math.asin((k - cx) / r)); return intPieces((th) => { const x = cx + r * Math.sin(th), h = r * Math.cos(th); return r * Math.cos(th) * intPieces((y) => f(x, y), cy - h, cy + h, g.ky); }, -PI / 2, PI / 2, br, 4, G32); };

const run = (f) => { const t0 = Date.now(); try { const r = f(); return { r, ms: Date.now() - t0 }; } catch (e) { return { err: e, code: e && (e.code || e.why) ? (e.code || e.why) : String(e && e.stack || e), vars: e && e.vars, ms: Date.now() - t0 }; } };
const topoOk = (doc, id) => { const br = B.solid(doc, id).brep, c = N.brep.check(br), use = new Map(); br.faces.forEach((f) => f.loops.forEach((L) => L.forEach((ce) => use.set(ce, (use.get(ce) || 0) + 1)))); let twice = true; br.edges.forEach((_, i) => { if (use.get(i + 1) !== 1 || use.get(-(i + 1)) !== 1) twice = false; }); return { ok: c.ok && twice, c, br }; };
/** The largest distance of a solid's fitted edges from BOTH surfaces of each (measured here: 40 points an edge, nearest point by the library's Newton from a global start). */
function edgeOff(doc, id) {
  const br = B.solid(doc, id).brep, its = B.facesOf(doc, id), of = br.edges.map(() => []);
  br.faces.forEach((f, k) => f.loops.forEach((L) => L.forEach((ce) => of[Math.abs(ce) - 1].push(k))));
  let worst = 0, fitted = 0;
  br.edges.forEach((e, i) => {
    if (e.c.kind !== 'bspline' || e.c.fitted === false) return;
    fitted++;
    for (const k of of[i]) { const rec = br.surfaces[br.faces[k].s], at = rec.kind === 'nurbs' ? N.freeform.uvOn(its[k].surface, e.c, e.t) : null; for (let j = 0; j <= 40; j++) { const t = e.t[0] + (e.t[1] - e.t[0]) * j / 40; worst = Math.max(worst, rec.kind === 'nurbs' ? at(t).off : A.sdist(rec, A.cpoint(e.c, t))); } }
  });
  return { worst, fitted };
}

// ------------------------------------------------------------------------------------------------ 1. marching
section('surface–surface intersection by marching (ssi.js)');
{
  // a cylinder (as its exact rational patch) against an oblique plane: an ellipse, every point checked against both closed forms
  const cyl = A.revPatch({ kind: 'cylinder', o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], r: 10 }, [0, 2 * PI, -20, 20]).surface;
  const plane = A.planePatch({ kind: 'plane', o: [0, 0, 5], x: [1 / Math.hypot(1, 0.3), 0, 0.3 / Math.hypot(1, 0.3)], y: [0, 1, 0], n: [-0.3 / Math.hypot(1, 0.3), 0, 1 / Math.hypot(1, 0.3)] }, [-30, 30, -30, 30]).surface;
  const t = run(() => SSI.intersect(cyl, plane)), r = t.r;
  ok(r && r.curves.length === 1 && r.curves[0].closed, 'cylinder ∩ oblique plane: one closed curve (the march wraps the cylinder\'s seam and closes on its start)', t.err ? t.code : r.curves[0].pts.length + ' points, ' + t.ms + ' ms');
  let off = 0; for (const q of r.curves[0].pts) off = Math.max(off, Math.abs(Math.hypot(q.p[0], q.p[1]) - 10), Math.abs(q.p[2] - 5 - 0.3 * q.p[0]) / Math.hypot(1, 0.3));
  ok(off < SSI.POINT_TOL, 'every marched point on BOTH surfaces to 1e-9 mm (measured against the cylinder\'s and the plane\'s own equations)', off.toExponential(2) + ' mm');
  const f = SSI.fit(r.Wa, r.Wb, r.curves[0].pts, { closed: true });
  let foff = 0; const [fa, fb] = C.domain(f.curve); for (let i = 0; i <= 4000; i++) { const p = C.point(f.curve, fa + (fb - fa) * i / 4000); foff = Math.max(foff, Math.abs(Math.hypot(p[0], p[1]) - 10), Math.abs(p[2] - 5 - 0.3 * p[0]) / Math.hypot(1, 0.3)); }
  ok(foff <= 2 * SSI.EDGE_TOL && f.dev <= SSI.EDGE_TOL * 1.0001, 'the fitted edge: within the edge tolerance of both surfaces, measured here at 4001 points against the closed forms', 'record says ' + f.dev.toExponential(2) + ', measured ' + foff.toExponential(2) + ' mm, ' + f.curve.cvs.length + ' control points');
  // the length of the ellipse against its closed form (complete elliptic integral by the test's own quadrature)
  const a = 10 * Math.hypot(1, 0.3), want = int1((s) => Math.hypot(a * Math.sin(s), 10 * Math.cos(s)), 0, PI / 2, G32) * 4, len = C.arcLength(f.curve);
  ok(rel(len, want) < 1e-9, 'its length is the ellipse\'s', len + ' vs ' + want + ' rel ' + rel(len, want).toExponential(2));
  // a B-spline graph against a vertical plane: from boundary to boundary, z along it = the test's own evaluator
  const p2 = A.planePatch({ kind: 'plane', o: [37, 0, 0], x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0] }, [-10, 110, 0, 70]).surface;
  const t2 = run(() => SSI.intersect(F.surface, p2)), c2 = t2.r && t2.r.curves[0];
  ok(t2.r && t2.r.curves.length === 1 && !c2.closed && c2.ends.every((e) => e && e.surf === 0 && e.dir === 'v'), 'B-spline surface ∩ plane x = 37: one curve from the patch\'s v = 0 boundary to its v = 1 boundary (both ends solved ON the boundary)', t2.err ? t2.code : c2.pts.length + ' points, ' + t2.ms + ' ms');
  let off2 = 0; for (const q of c2.pts) off2 = Math.max(off2, Math.abs(q.p[0] - 37), Math.abs(q.p[2] - F.z(37, q.p[1])));
  ok(off2 < SSI.POINT_TOL && Math.abs(c2.pts[0].p[1]) < 1e-9 && Math.abs(c2.pts[c2.pts.length - 1].p[1] - 100) < 1e-9, 'its points against the test\'s own evaluator of the surface, and its ends at y = 0 and y = 100', off2.toExponential(2) + ' mm');
  // the summit of the bump (found here by Newton on the test's evaluator's gradient): planes just below it give ever smaller closed loops
  let sx = 55, sy = 45; for (let i = 0; i < 60; i++) { const h = 1e-4, gx = (F.z(sx + h, sy) - F.z(sx - h, sy)) / (2 * h), gy = (F.z(sx, sy + h) - F.z(sx, sy - h)) / (2 * h), hxx = (F.z(sx + h, sy) - 2 * F.z(sx, sy) + F.z(sx - h, sy)) / (h * h), hyy = (F.z(sx, sy + h) - 2 * F.z(sx, sy) + F.z(sx, sy - h)) / (h * h); sx -= gx / hxx; sy -= gy / hyy; }
  const top = F.z(sx, sy), hplane = (z) => A.planePatch({ kind: 'plane', o: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, [-10, 110, -10, 110]).surface;
  const leaf = S.size(F.surface) / SSI.SEED_DIV;
  let smallest = null; const loops = [];
  for (const dz of [2, 0.2, 0.02, 2e-3, 2e-4, 2e-5, 2e-6]) {
    const t3 = run(() => SSI.intersect(F.surface, hplane(top - dz)));
    // the closed loop round the summit (a plane further down also cuts other parts of the surface): the one whose box holds (sx, sy)
    const cl = (t3.r ? t3.r.curves.filter((c) => c.closed) : []).map((c) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of c.pts) { x0 = Math.min(x0, q.p[0]); x1 = Math.max(x1, q.p[0]); y0 = Math.min(y0, q.p[1]); y1 = Math.max(y1, q.p[1]); } return { c, x0, x1, y0, y1 }; }).filter((b) => sx > b.x0 && sx < b.x1 && sy > b.y0 && sy < b.y1);
    const dia = cl.length === 1 ? cl[0].x1 - cl[0].x0 : null;
    loops.push({ dz, found: cl.length === 1, dia, refused: t3.err ? t3.code : null, ms: t3.ms });
    if (dia !== null) smallest = dia;
    ok(cl.length === 1 || !!(t3.err && t3.err.why), 'a plane ' + dz + ' mm below the summit: the closed loop round it is found, or the intersection is refused (never an empty answer)', t3.err ? 'refused: ' + t3.code : cl.length === 1 ? 'loop ' + dia.toExponential(2) + ' mm across, ' + cl[0].c.pts.length + ' points, ' + t3.ms + ' ms' : 'MISSED: ' + t3.r.curves.length + ' curves, none round the summit');
  }
  ok(smallest !== null && smallest < leaf / 4, 'isolated loops far smaller than the start search\'s leaf size are found', 'leaf ' + leaf.toFixed(3) + ' mm; smallest loop marched ' + smallest.toExponential(2) + ' mm across');
  console.log('  loops below the summit (z = ' + top.toFixed(6) + '): ' + loops.map((l) => l.dz + ' mm → ' + (l.found ? l.dia.toExponential(2) + ' mm' : 'refused ' + l.refused)).join(' · '));
  // tangent contact: the plane AT the summit touches the surface in one point: refused, with a code
  const t4 = run(() => SSI.intersect(F.surface, hplane(top)));
  ok(!!(t4.err && ['tangent', 'ssi_unresolved'].includes(t4.err.why)), 'a plane touching the surface at its summit is refused with a code (tangent | ssi_unresolved)', t4.err ? t4.code + ' in ' + t4.ms + ' ms' : 'NOT refused: ' + t4.r.curves.length + ' curves');
  // a branch point: a saddle surface z = x·y / 20 against the plane z = 0 (the curves x = 0 and y = 0 cross at the origin)
  const sad = graph(6, [-30, 30], [-30, 30], (x, y) => x * y / 20), t5 = run(() => SSI.intersect(sad.surface, A.planePatch({ kind: 'plane', o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, [-40, 40, -40, 40]).surface));
  ok(!!(t5.err && t5.err.why === 'tangent'), 'a branch point (a saddle cut through its centre) is refused: tangent', t5.err ? t5.code + ' in ' + t5.ms + ' ms' : 'NOT refused');
  // two B-spline surfaces that do not meet: no curve, and proved so (not refused)
  const far = graph(6, [0, 100], [0, 100], (x, y) => 70 + 0.05 * x + 2 * Math.sin(y / 20)), t6 = run(() => SSI.intersect(F.surface, far.surface));
  ok(t6.r && t6.r.curves.length === 0, 'two B-spline surfaces 20 mm apart: no curve (their cells\' boxes are apart)', t6.err ? t6.code : t6.r.stats.leafPairs + ' leaf pairs');
}

// ------------------------------------------------------------------------------------------------ 2. the free-form primitive and its measures
section('the free-form primitive (solid.slab) and exact measures of free-form faces');
let doc = N.doc.newDoc(), slab;
{
  const t = run(() => B.slab(doc, { surface: F.surface, vector: [0, 0, -60], name: 'slab' }));
  slab = t.r; doc = slab.doc;
  const m = B.measureAny(doc, slab.id), tp = topoOk(doc, slab.id), want = 100 * 100 * 60;
  ok(slab.report.exact && tp.ok && tp.c.F === 6 && tp.c.E === 12 && tp.c.V === 8 && tp.c.genus === 0, 'slab: 6 faces, 12 edges, 8 vertices, every edge once each way, Euler–Poincaré', JSON.stringify(tp.c));
  ok(m && m.method === 'exact' && m.fitted === 0 && rel(m.volume, want) < 1e-12, 'slab straight down: volume = footprint × height, exact (no fitted edge)', m.volume + ' vs ' + want + ' rel ' + rel(m.volume, want).toExponential(2));
  // its area: the two patches (∬ √(1 + zx² + zy²), the test's own evaluator and central differences … replaced by an exact form: the
  // side faces are plane regions under the boundary curves: ∫ (z − (z − 60)) = 60 × 100 each; the patches by the library-independent sum
  const h = 1e-5, dA = (x, y) => Math.hypot(1, (F.z(x + h, y) - F.z(x - h, y)) / (2 * h), (F.z(x, y + h) - F.z(x, y - h)) / (2 * h));
  const patch = intPieces((x) => intPieces((y) => dA(x, y), 0, 100, F.ky, 2), 0, 100, F.kx, 2), wantA = 2 * patch + 4 * 6000;
  ok(rel(m.area, wantA) < 1e-8, 'slab: area (the test differentiates its own evaluator numerically: 1e-8)', m.area + ' vs ' + wantA + ' rel ' + rel(m.area, wantA).toExponential(2));
  const cz = (intRect(F, [0, 100], [0, 100], (z) => (z * z - (z - 60) ** 2) / 2)) / want;
  ok(Math.abs(m.centroid[2] - cz) < 1e-9 && Math.abs(m.centroid[0] - 50) < 1e-9, 'slab: centroid', m.centroid.map((x) => x.toFixed(9)).join(', ') + ' (z expected ' + cz.toFixed(9) + ')');
  row('slab (patch pushed 60 mm down)', want, m.volume, t.ms, 'exact: no fitted edge');
  // an oblique vector: the volume is the flux of the vector through the patch = ∬ (−zx·dx − zy·dy + dz), by the test's evaluator
  const d = [7, -4, -40], t2 = run(() => B.slab(N.doc.newDoc(), { surface: F.surface, vector: d })), m2 = B.measureAny(t2.r.doc, t2.r.id);
  const flux = Math.abs(intPieces((x) => intPieces((y) => -d[0] * (F.z(x + h, y) - F.z(x - h, y)) / (2 * h) - d[1] * (F.z(x, y + h) - F.z(x, y - h)) / (2 * h) + d[2], 0, 100, F.ky, 2), 0, 100, F.kx, 2));
  ok(m2 && rel(m2.volume, flux) < 1e-8, 'slab along an oblique vector: volume = the vector\'s flux through the patch', m2.volume + ' vs ' + flux + ' rel ' + rel(m2.volume, flux).toExponential(2));
  const back = N.doc.fromJSON(N.doc.toJSON(doc)), mb = B.measureAny(back, slab.id);
  ok(!!B.topologyOf(back, slab.id) && mb && mb.volume === m.volume && mb.method === 'exact' && B.exactWhy(back, slab.id) === 'surface_other', 'through JSON: the topology is kept (untrusted-input check), the exact B-spline edges stay exact, the volume is the same', B.exactWhy(back, slab.id));
  ok(B.measure(doc, slab.id) === null, 'solid.measure (analytic faces only) still answers null for a free-form solid: measureAny is the new call');
}

// ------------------------------------------------------------------------------------------------ 3. the surface Boolean
section('the surface Boolean: free-form faces, marched edges (report.method)');
const bool = (d, a, b, op, opts = {}) => run(() => B.boolean(null, d, a, b, op, { keep: true, ...opts }));
/** The checks every surface-path result gets; → the report or null. */
function checkResult(name, t, want, gate, { faces = null, genus = 0, method = 'surface' } = {}) {
  if (t.err) { ok(false, name + ': runs on the surface path', t.code + ' ' + JSON.stringify(t.vars || {})); row(name, want, null, t.ms, 'FAILED: ' + t.code + ' ' + JSON.stringify(t.vars || {})); return null; }
  const rep = t.r.report, tp = topoOk(t.r.doc, t.r.id), eo = edgeOff(t.r.doc, t.r.id);
  ok(rep.method === method && rep.path === 'surface', name + ': method ' + method + ' (path: surface)', rep.method + ', exact path refused: ' + rep.exactWhy);
  ok(rel(rep.volume, want) < gate, name + ': volume to ' + gate.toExponential(0), rep.volume + ' vs ' + want + ' rel ' + rel(rep.volume, want).toExponential(2));
  ok(tp.ok && tp.c.genus === genus && (faces === null || tp.c.F === faces), name + ': every edge once each way, Euler–Poincaré, genus ' + genus + (faces === null ? '' : ', ' + faces + ' faces'), JSON.stringify(tp.c));
  if (method === 'surface') ok(rep.fittedEdges === eo.fitted && rep.fittedEdges > 0 && eo.worst <= 2 * rep.edgeTol && rep.edgeDev <= rep.edgeTol * 1.0001, name + ': fitted edges on both surfaces within the stated tolerance (measured here)', rep.fittedEdges + ' fitted, report ' + rep.edgeDev.toExponential(2) + ' mm, measured ' + eo.worst.toExponential(2) + ' mm, stated ' + rep.edgeTol + ' mm');
  else ok(rep.fittedEdges === 0 && eo.fitted === 0, name + ': no fitted edge');
  ok(rep.closedAgain === true && Math.abs(rep.volumeAgain - rep.volume) < 2 * rep.area * rep.tol, name + ': the display mesh closes and holds the volume within its tolerance', 'mesh ' + rep.volumeAgain);
  const j = N.doc.fromJSON(N.doc.toJSON(t.r.doc)), mj = B.measureAny(j, t.r.id);
  ok(mj && rel(mj.volume, rep.volume) < 1e-12 && mj.method === method, name + ': through JSON the topology and the volume stay');
  row(name, want, rep.volume, t.ms, rep.method + ', ' + rep.fittedEdges + ' fitted edges, measured dev ' + (rep.edgeDev || 0).toExponential(1) + ' mm');
  return t.r;
}
const I1 = intRect(F, [0, 100], [0, 100]);
let block = null;
{
  // (a) a B-spline face cut by a plane, straight: the slab ∩ a half space x < 37
  const b = B.box(doc, { corner: [-10, -10, -100], size: [47, 120, 200] });
  checkResult('slab ∩ half space x < 37 (plane across the B-spline face)', bool(b.doc, slab.id, b.id, 'intersect'), 37 * 100 * 60, 1e-7, { faces: 6 });
  // (b) a B-spline face cut by a plane, from below: what is left above z = 10 is the volume under the surface: ∬ z − 10
  const c = B.box(doc, { corner: [-10, -10, -100], size: [120, 120, 110] });
  const r = checkResult('block: slab − half space z < 10 (volume under the B-spline face: ∬ z − 10)', bool(c.doc, slab.id, c.id, 'subtract'), I1 - 10 * 1e4, 1e-7, { faces: 6 });
  if (r) { doc = r.doc; block = r.id; }
}
if (block) {
  // (c), (d) a cylinder through the B-spline face: a closed inner loop on it; inputs that already carry fitted edges
  const cyl = B.cylinder(doc, { base: [50, 50, -20], axis: [0, 0, 1], radius: 15, height: 120 });
  const D = intDisc(F, 50, 50, 15, (x, y) => F.z(x, y) - 10);
  checkResult('block ∩ cylinder r 15 (∬ z − 10 over the disc)', bool(cyl.doc, block, cyl.id, 'intersect'), D, 1e-7, { faces: 3 });
  checkResult('block − cylinder r 15 (a hole through the B-spline face: a closed inner loop)', bool(cyl.doc, block, cyl.id, 'subtract'), I1 - 10 * 1e4 - D, 1e-7, { faces: 7, genus: 1 });
  checkResult('block ∪ cylinder r 15', bool(cyl.doc, block, cyl.id, 'union'), I1 - 10 * 1e4 + PI * 225 * 120 - D, 1e-7, { faces: 10 });
  // (e) a cylinder ACROSS the block, through two of its (plane-like free-form) sides and under the B-spline face: no closed form anywhere
  const cx = B.cylinder(doc, { base: [-20, 30, 17], axis: [1, 0, 0], radius: 5, height: 140 });
  // the cylinder stays below the surface (asserted here), so what it removes is the cylinder's own piece inside the block: π r² · 100
  let clear = Infinity; for (let i = 0; i <= 200; i++) for (let j = -40; j <= 40; j++) clear = Math.min(clear, F.z(i / 2, 30 + j * 0.125) - (17 + Math.sqrt(Math.max(0, 25 - (j * 0.125) ** 2))));
  ok(clear > 0.5, '(the test\'s own check: the cross cylinder stays under the B-spline face)', 'clearance ' + clear.toFixed(3) + ' mm');
  checkResult('block − cylinder across it (through two free-form side faces)', bool(cx.doc, block, cx.id, 'subtract'), I1 - 10 * 1e4 - PI * 25 * 100, 1e-7, { faces: 7, genus: 1 });
}
{
  // (f) TWO B-SPLINE SURFACES CROSSING: slab A (under F) ∩ slab B (above G, over [20, 80]²): the part with G < z < F
  const Gs = graph(7, [20, 80], [20, 80], (x, y) => 14 + 0.9 * (x - 20) + 2 * Math.sin(y / 15) + 1.5 * Math.cos(x / 9));
  const sb = B.slab(doc, { surface: Gs.surface, vector: [0, 0, 60], name: 'upper' });
  // the test's own expected volume: for each y the root x*(y) of F − G (one root: asserted), ∫ (F − G) up to it
  const dif = (x, y) => F.z(x, y) - Gs.z(x, y), kxs = [...F.kx, ...Gs.kx], kys = [...F.ky, ...Gs.ky];
  let single = true;
  const rootOf = (y) => { let n = 0, a = 20, b = 80; for (let i = 0; i < 240; i++) { const x0 = 20 + i / 4, x1 = x0 + 0.25; if (dif(x0, y) > 0 !== dif(x1, y) > 0) { n++; a = x0; b = x1; } } if (n !== 1 || !(dif(20, y) > 0)) single = false; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (dif(m, y) > 0) a = m; else b = m; } return (a + b) / 2; };
  const want = intPieces((y) => { const xr = rootOf(y); return intPieces((x) => dif(x, y), 20, xr, kxs); }, 20, 80, kys, 16);
  ok(single, '(the test\'s own check: F − G has exactly one root across every slice, and F > G at x = 20)');
  let lo = Infinity, hi = -Infinity; for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const d = dif(20 + i, 20 + j); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  ok(lo > -59 && hi < 59, '(the test\'s own check: the two slabs\' other faces stay clear of the crossing)', 'F − G in ' + lo.toFixed(2) + ' … ' + hi.toFixed(2));
  checkResult('two B-spline surfaces crossing: slab under F ∩ slab over G (∬ max(F − G, 0))', bool(sb.doc, slab.id, sb.id, 'intersect'), want, 1e-7, { faces: 5 });
}

// ------------------------------------------------------------------------------------------------ 4. an analytic surface as a NURBS, down the free-form path
section('a NURBS-represented analytic surface forced down the free-form path, against the closed-form path');
{
  // a cylinder's patch (r 50, axis y) with its degree raised: the same surface to rounding, not recognised as a cylinder any more
  const arc = C.arc([0, 0, 0], [1, 0, 0], [0, 0, 1], 50, PI / 3, 2 * PI / 3), patch = K.extrude(arc, [0, 80, 0]).surface, raised = S.elevate(patch, 'u', 1);
  ok(A.recognise(patch).kind === 'cylinder' && A.recognise(raised).kind === 'other', 'the patch is a cylinder; with its degree raised it is not recognised (free-form to the library)');
  let dev = 0; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 4; j++) { const p = S.point(raised, i / 20, j / 4); dev = Math.max(dev, Math.abs(Math.hypot(p[0], p[2]) - 50)); }
  ok(dev < 1e-12, 'the raised patch is the cylinder to rounding (measured)', dev.toExponential(2));
  let d = N.doc.newDoc();
  const sl = B.slab(d, { surface: raised, vector: [0, 0, -30], name: 'cap' }); d = sl.doc;
  const cut = B.box(d, { corner: [-40, -10, -10], size: [80, 100, 55] }); d = cut.doc;   // everything below z = 45
  // closed form: the circular segment above z = 45, 80 long: (R² acos(d / R) − d √(R² − d²)) · 80
  const seg = (50 * 50 * Math.acos(45 / 50) - 45 * Math.sqrt(2500 - 2025)) * 80;
  const free = checkResult('cylinder-as-NURBS cap − half space z < 45 (free-form path)', bool(d, sl.id, cut.id, 'subtract'), seg, 1e-7, { faces: 4 });
  // the same solid on the closed-form path: a cylinder ∩ a box, the exact engine
  let e = N.doc.newDoc();
  const cy = B.cylinder(e, { base: [0, 0, 0], axis: [0, 1, 0], radius: 50, height: 80 }); e = cy.doc;
  const bx = B.box(e, { corner: [-40, -10, 45], size: [80, 100, 20] }); e = bx.doc;
  const ex = run(() => B.boolean(null, e, cy.id, bx.id, 'intersect', { keep: true }));
  ok(ex.r && ex.r.report.method === 'exact' && !ex.r.report.path && rel(ex.r.report.volume, seg) < 1e-12, 'the closed-form path gives the same part exactly', ex.err ? ex.code : ex.r.report.volume + ' rel ' + rel(ex.r.report.volume, seg).toExponential(2));
  if (free && ex.r) ok(rel(free.report.volume, ex.r.report.volume) < 1e-7, 'free-form path against closed-form path: the same volume to 1e-7', free.report.volume + ' vs ' + ex.r.report.volume + ' rel ' + rel(free.report.volume, ex.r.report.volume).toExponential(2));
  // tangent contact, at solid level: the half space z < 50 touches the cap along its top line: refused, never a solid
  let g = N.doc.newDoc();
  const s2 = B.slab(g, { surface: raised, vector: [0, 0, -30] }); g = s2.doc;
  const tb = B.box(g, { corner: [-40, -10, 50], size: [80, 100, 20] }); g = tb.doc;
  const tz = bool(g, s2.id, tb.id, 'subtract');
  ok(!!tz.err && tz.code === 'nurbs.err.bool_engine' && tz.vars.why === 'surface_other' && ['tangent', 'ssi_unresolved', 'sliver', 'degenerate'].includes(tz.vars.surfaceWhy), 'a box touching the cap along its top line: refused with the reason (no mesh engine handed in: nurbs.err.bool_engine)', tz.err ? JSON.stringify(tz.vars) : 'NOT refused: volume ' + tz.r.report.volume);
  table.push({ case: 'tangent contact (box on the cap\'s top line)', expected: 'refused', measured: tz.err ? 'refused: ' + tz.vars.surfaceWhy : 'NOT refused', rel: null, ms: tz.ms, note: '' });
  // analytic solids forced down the surface path keep their closed-form edges: exact
  let q = N.doc.newDoc();
  const bq = B.box(q, { corner: [0, 0, 0], size: [100, 60, 10] }); q = bq.doc;
  const cq = B.cylinder(q, { base: [30, 30, -5], axis: [0, 0, 1], radius: 8, height: 20 }); q = cq.doc;
  const fq = run(() => B.boolean(null, q, bq.id, cq.id, 'subtract', { keep: true, method: 'surface' }));
  checkResult('box − cylinder, asked for by name on the surface path (edges put back on their closed forms)', fq, 60000 - PI * 64 * 10, 1e-9, { faces: 7, genus: 1, method: 'exact' });
}

console.log('\n  case                                                                              expected              measured              rel        ms');
for (const r of table) console.log('  ' + r.case.padEnd(82) + String(r.expected).padEnd(22) + String(r.measured).padEnd(22) + (r.rel === null ? '—' : r.rel.toExponential(2)).padEnd(11) + r.ms + (r.note ? '   ' + r.note : ''));
if (process.argv.includes('--json')) console.log(JSON.stringify(table));
console.log('\nfreeform: ' + pass + ' passed, ' + fail + ' failed (' + ((Date.now() - T0) / 1000).toFixed(1) + ' s)');
process.exit(fail ? 1 : 0);
