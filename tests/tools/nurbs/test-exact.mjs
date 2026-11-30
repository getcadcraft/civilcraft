#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-exact.mjs — cc-nurbs 0.12 KRN.1 phase 1 (session krn-phase1): analytic surface records, exact topology, exact Booleans and
 * exact measures. The K.1 Boolean parts (docs/0.12-KERNEL-SPEC.md § 4; tools/partcraft-test/smlib-spike/k1.cpp) are built with the
 * library's own primitives and Booleans on the EXACT path and compared against closed forms derived here.
 *
 *   node tools/nurbs/test-exact.mjs [--verbose] [--json] [--full]      (--json: the gate table as one JSON line at the end;
 *       --full: holes-100 once more with the sewn display check on every step, ~40 s)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../lib/nurbs/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const code = (f) => { try { f(); return null; } catch (e) { return e && e.code ? e.code : String(e); } };
const section = (name) => console.log('== ' + name);
const PI = Math.PI, { solid: B, analytic: A, brep: BR, construct: K, curve: C, surface: S } = N;
const GATE = 1e-9;   // the gate: relative error against the closed form

const mod = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await (mod.default || mod)(); M.setup();

const box = (d, x, y, z, a, b, c) => B.box(d, { corner: [x, y, z], size: [a, b, c] });
const cyl = (d, x, y, z, r, h, axis = [0, 0, 1]) => B.cylinder(d, { base: [x, y, z], radius: r, height: h, axis });
const bool = (r, tool, op, opts) => B.boolean(null, tool.doc, r.id, tool.id, op, opts);   // null: no mesh engine is handed over on the exact path

/** Topology counted here, apart from the library's own check: every edge once each way, loops closed, shells, Euler–Poincaré. */
function topology(br) {
  const use = br.edges.map(() => [0, 0]), par = br.faces.map((_, i) => i), find = (a) => { while (par[a] !== a) a = par[a]; return a; }, first = new Map();
  let L = 0, open = 0;
  br.faces.forEach((f, fi) => f.loops.forEach((loop) => {
    L++;
    loop.forEach((ce, k) => {
      const e = Math.abs(ce) - 1, nx = loop[(k + 1) % loop.length], en = br.edges[Math.abs(nx) - 1];
      use[e][ce > 0 ? 0 : 1]++;
      if ((ce > 0 ? br.edges[e].v[1] : br.edges[e].v[0]) !== (nx > 0 ? en.v[0] : en.v[1])) open++;
      if (first.has(e)) par[find(fi)] = find(first.get(e)); else first.set(e, fi);
    });
  }));
  const shells = new Set(br.faces.map((_, i) => find(i))).size, Vn = br.vertices.length, E = br.edges.length, F = br.faces.length;
  return { twice: use.every((u) => u[0] === 1 && u[1] === 1), open, shells, V: Vn, E, F, L, euler: Vn - E + F - (L - F) };
}

// ------------------------------------------------------------------------------------------------ analytic records
section('analytic');
{
  let d = box(N.doc.newDoc(), 1, 2, 3, 10, 20, 30).doc;
  d = B.cylinder(d, { base: [5, 5, 0], axis: [1, 1, 0], radius: 3, height: 9 }).doc;
  d = B.sphere(d, { center: [1, 2, 3], radius: 7 }).doc;
  const kinds = d.items.map((it) => A.recognise(it.surface).kind).join(',');
  ok(kinds === 'plane,plane,plane,plane,plane,plane,cylinder,plane,plane,sphere', 'box, cylinder and sphere faces are recognised', kinds);
  ok(d.items.every((it) => !!A.recognise(it.surface).map), 'each with its exact (u, v) map');
  const cyR = A.recognise(d.items[6].surface).rec, spR = A.recognise(d.items[9].surface).rec;
  ok(Math.abs(cyR.r - 3) < 1e-12 && Math.abs(Math.abs(cyR.z[0]) - Math.SQRT1_2) < 1e-12 && Math.abs(spR.r - 7) < 1e-12 && Math.hypot(spR.o[0] - 1, spR.o[1] - 2, spR.o[2] - 3) < 1e-12, 'radius, axis and centre to rounding', cyR.r + ' ' + spR.r);
  const cases = [
    ['extruded circle', K.extrude(C.circle([1, 2, 3], [0, 1, 1], 4), [0, 3, 3]).surface, 'cylinder'],
    ['extruded arc', K.extrude(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 0.3, 2.1), [0, 0, 5]).surface, 'cylinder'],
    ['revolved line (parallel)', K.revolve(C.line([3, 0, 0], [3, 0, 6]), [0, 0, 0], [0, 0, 1]).surface, 'cylinder'],
    ['revolved line (slanted)', K.revolve(C.line([5, 0, 0], [2, 0, 6]), [0, 0, 0], [0, 0, 1]).surface, 'cone'],
    ['revolved line (to the apex)', K.revolve(C.line([0, 0, 0], [2, 0, 6]), [0, 0, 0], [0, 0, 1], 2).surface, 'cone'],
    ['ruled between two circles', K.ruled(C.circle([0, 0, 0], [0, 0, 1], 3), C.circle([0, 0, 5], [0, 0, 1], 1)).surface, 'cone'],
    ['revolved half circle', K.revolve(C.arc([1, 1, 1], [1, 0, 0], [0, 0, 1], 5, -PI / 2, PI / 2), [1, 1, 1], [0, 0, 1]).surface, 'sphere'],
    ['revolved quarter arc, part turn', K.revolve(C.arc([0, 0, 0], [1, 0, 0], [0, 0, 1], 5, 0.2, 1.1), [0, 0, 0], [0, 0, 1], 2.5).surface, 'sphere'],
    ['extruded line', K.extrude(C.line([0, 0, 0], [4, 1, 0]), [0, 0, 3]).surface, 'plane'],
    ['revolved circle off the axis (torus)', K.revolve(C.arc([10, 0, 0], [1, 0, 0], [0, 0, 1], 2, 0, 2 * PI), [0, 0, 0], [0, 0, 1]).surface, 'torus'],   // phase 2: a torus is an analytic class (was 'other')
    ['oblique extrusion of a circle', K.extrude(C.circle([0, 0, 0], [0, 0, 1], 4), [1, 0, 3]).surface, 'other'],
    ['a lofted free-form', K.loft([C.line([0, 0, 0], [10, 0, 0]), C.polyline([[0, 5, 0], [5, 5, 3], [10, 5, 0]]), C.line([0, 10, 1], [10, 10, 2])], { degree: 2 }).surface, 'other'],
  ];
  for (const [name, s, want] of cases) {
    const g = A.recognise(s);
    ok(g.kind === want, name + ' → ' + want, g.kind);
    if (!g.map) continue;
    // the map against the NURBS itself, at points the recogniser did not use
    let worst = 0, back = 0;
    const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
    for (const fu of [0, 0.013, 0.26, 0.5, 0.749, 1]) for (const fv of [0, 0.2, 0.51, 0.77, 1]) {
      const u = ua + (ub - ua) * fu, v = va + (vb - va) * fv, [a, b] = A.uvToChart(g.map, g.rec, u, v), P = S.point(s, u, v);
      worst = Math.max(worst, Math.hypot(...A.at(g.rec, a, b).map((x, i) => x - P[i])));
      const [u2, v2] = A.chartToUV(g.map, g.rec, a, b), Q = S.point(s, u2, v2);
      back = Math.max(back, Math.hypot(...Q.map((x, i) => x - P[i])));
    }
    ok(worst < 1e-9 * S.size(s) && back < 1e-9 * S.size(s), name + ': (u, v) ↔ analytic parameters to 1e-9 of the size', worst.toExponential(1) + ' / ' + back.toExponential(1));
  }
  // exact curves as rational NURBS
  const el = A.ellipse([1, 2, 3], [1, 0, 0], [0, Math.SQRT1_2, Math.SQRT1_2], 5, 2), nc = A.toNurbs(el, 0.4, 3.9);
  let off = 0;
  for (let i = 0; i <= 20; i++) { const P = C.point(nc, i / 20); off = Math.max(off, A.cdist(el, P)); }
  ok(off < 1e-12 && Math.hypot(...C.point(nc, 0).map((x, i) => x - A.cpoint(el, 0.4)[i])) < 1e-12, 'an ellipse arc as an exact rational NURBS', off.toExponential(1));
}

// ------------------------------------------------------------------------------------------------ primitives
section('primitives: topology and exact measures');
{
  const bx = box(N.doc.newDoc(), 1, 2, 3, 10, 20, 30), mb = B.measure(bx.doc, bx.id), tb = topology(B.solid(bx.doc, bx.id).brep);
  ok(bx.report.exact && tb.twice && tb.V === 8 && tb.E === 12 && tb.F === 6 && tb.euler === 2, 'box: 8 vertices, 12 edges, 6 faces, every edge once each way');
  ok(rel(mb.volume, 6000) < 1e-14 && rel(mb.area, 2200) < 1e-14 && Math.hypot(mb.centroid[0] - 6, mb.centroid[1] - 12, mb.centroid[2] - 18) < 1e-12, 'box: volume, area, centroid', mb.volume + ' ' + mb.area);
  const cy = B.cylinder(N.doc.newDoc(), { base: [5, 5, 1], axis: [1, 1, 0], radius: 3, height: 9 }), mc = B.measure(cy.doc, cy.id), tc = topology(B.solid(cy.doc, cy.id).brep);
  ok(cy.report.exact && tc.twice && tc.E === 2 && tc.F === 3 && tc.L === 4 && tc.euler === 2, 'cylinder: two circles, three faces');
  ok(rel(mc.volume, PI * 81) < 1e-13 && rel(mc.area, 2 * PI * 9 + 2 * PI * 3 * 9) < 1e-13 && Math.hypot(mc.centroid[0] - (5 + 4.5 * Math.SQRT1_2), mc.centroid[1] - (5 + 4.5 * Math.SQRT1_2), mc.centroid[2] - 1) < 1e-12, 'cylinder: π r² h, 2π r² + 2π r h, centroid on the axis', mc.volume + '');
  const sp = B.sphere(N.doc.newDoc(), { center: [1, 2, 3], radius: 7 }), ms = B.measure(sp.doc, sp.id), ts = topology(B.solid(sp.doc, sp.id).brep);
  ok(sp.report.exact && ts.F === 1 && ts.E === 0 && ts.euler === 2, 'sphere: one face, no edge (Euler 2)');
  ok(rel(ms.volume, 4 / 3 * PI * 343) < 1e-13 && rel(ms.area, 4 * PI * 49) < 1e-13 && Math.hypot(ms.centroid[0] - 1, ms.centroid[1] - 2, ms.centroid[2] - 3) < 1e-12, 'sphere: 4/3 π r³, 4π r²', ms.volume + '');
  const co = B.cone(N.doc.newDoc(), { base: [1, 2, 3], radius: 10, height: 30 }), mo = B.measure(co.doc, co.id);
  ok(co.report.exact && co.report.closed && rel(mo.volume, PI * 100 * 30 / 3) < 1e-13 && rel(mo.area, PI * 100 + PI * 10 * Math.hypot(10, 30)) < 1e-13 && Math.abs(mo.centroid[2] - (3 + 30 / 4)) < 1e-12, 'cone: π r² h / 3, π r² + π r s, centroid a quarter up', mo.volume + '');
  const fr = B.cone(N.doc.newDoc(), { radius: 10, radius2: 4, height: 30 }), mf = B.measure(fr.doc, fr.id);
  ok(fr.report.exact && rel(mf.volume, PI * 30 / 3 * (100 + 40 + 16)) < 1e-13 && topology(B.solid(fr.doc, fr.id).brep).euler === 2, 'frustum: π h (R² + R r + r²) / 3', mf.volume + '');
  // the old numbers of the primitives are untouched: the polygon caps are the same inscribed polygons as before
  ok(cy.report.closed && cy.report.volume < PI * 81 && rel(cy.report.volume, PI * 81) < 1e-2, 'the cylinder still sews closed from its polygon trims (inscribed, within the chord tolerance, as before)', cy.report.volume + '');
}

// ------------------------------------------------------------------------------------------------ the gate
section('gate: the K.1 Boolean parts, exact path, against closed forms');
const TABLE = [];
/** One gate part: build() → the last Boolean's result. want: { volume, area?, genus, shells? }. */
function gate(name, want, build, { limit = GATE, seconds = null } = {}) {
  const t0 = performance.now();
  let r = null, err = null;
  try { r = build(); } catch (e) { err = e; }
  const ms = performance.now() - t0, row = { part: name, expected: want.volume, measured: null, rel: null, ms: Math.round(ms), pass: false };
  TABLE.push(row);
  if (!r) { ok(false, name + ': built on the exact path', err && (err.code || err.message) + ' ' + JSON.stringify(err.vars || {})); return null; }
  const R = r.report, br = B.solid(r.doc, r.id).brep, before = fail;
  row.measured = R.volume; row.rel = rel(R.volume, want.volume);
  ok(R.method === 'exact', name + ': report.method is exact', R.method + ' ' + (R.why || ''));
  ok(row.rel < limit, name + ': volume within ' + limit + ' of the closed form', R.volume + ' vs ' + want.volume + ' (' + row.rel.toExponential(2) + ')');
  if (want.area != null) ok(rel(R.area, want.area) < limit, name + ': area within ' + limit, R.area + ' vs ' + want.area + ' (' + rel(R.area, want.area).toExponential(2) + ')');
  if (want.centroid) ok(Math.hypot(...R.centroid.map((x, i) => x - want.centroid[i])) < 1e-9 * R.size, name + ': centroid', JSON.stringify(R.centroid));
  if (!br) { ok(false, name + ': the result carries its topology'); return r; }
  const tp = topology(br), shells = want.shells || 1;
  ok(tp.twice && tp.open === 0, name + ': every edge used exactly twice, once each way; loops closed', JSON.stringify(tp));
  ok(tp.shells === shells && tp.euler === 2 * (shells - want.genus), name + ': Euler–Poincaré, genus ' + want.genus + (shells > 1 ? ', ' + shells + ' shells' : ''), 'V ' + tp.V + ' E ' + tp.E + ' F ' + tp.F + ' L ' + tp.L + ' → ' + tp.euler);
  ok(BR.check(br).ok && R.genus === want.genus, name + ': the library\'s own check agrees', 'genus ' + R.genus);
  // the file: JSON and back, the topology survives the untrusted-input check and measures the same
  const back = N.doc.fromJSON(N.doc.toJSON(r.doc)), sb = B.solid(back, r.id), mb = B.measure(back, r.id);
  ok(!!(sb && sb.brep) && !!mb && rel(mb.volume, R.volume) < 1e-13, name + ': survives toJSON → fromJSON with the same volume', mb ? String(mb.volume) : 'topology dropped');
  // the polygon trims still tessellate closed, and STEP writes one closed shell
  ok(R.closedAgain === true && R.openAgain === 0, name + ': the polygon trims sew closed', 'open ' + R.openAgain);
  ok(rel(R.volumeAgain, want.volume) < 0.02, name + ': the sewn display mesh is the same solid within its chord tolerance', R.volumeAgain + '');
  const st = N.step.writeStepReport(r.doc, { time: '2026-11-24T00:00:00' }), ss = st.solids.find((x) => x.id === r.id);
  // phase 2: a solid with a void is one BREP_WITH_VOIDS of its outer shell and an oriented void shell (was: one CLOSED_SHELL holding both)
  const nShell = (st.text.match(/[^_]CLOSED_SHELL\(/g) || []).length, nBrep = (st.text.match(/MANIFOLD_SOLID_BREP\(/g) || []).length, nVoid = (st.text.match(/BREP_WITH_VOIDS\(/g) || []).length;
  ok(!!ss && ss.closed === true && (/void/.test(name) ? nShell === 2 && nVoid === 1 && nBrep === 0 : nShell === shells && nBrep === shells), name + ': STEP writes it as one closed shell (a void: a BREP_WITH_VOIDS)', JSON.stringify(ss && { closed: ss.closed, why: ss.why }));
  if (seconds != null) ok(ms < seconds * 1000, name + ': under ' + seconds + ' s', (ms / 1000).toFixed(2) + ' s');
  row.pass = fail === before;
  return r;
}
{
  // plate: 100 × 60 × 10 minus four through holes Ø 8
  gate('plate', { volume: 100 * 60 * 10 - 4 * PI * 4 * 4 * 10, area: 2 * (100 * 60 + 100 * 10 + 60 * 10) - 8 * PI * 16 + 4 * 2 * PI * 4 * 10, genus: 4, centroid: [50, 30, 5] }, () => {
    let r = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 10);
    for (const hx of [20, 80]) for (const hy of [15, 45]) r = bool(r, cyl(r.doc, hx, hy, -5, 4, 20), 'subtract');
    return r;
  });
  // bracket-touch: a 20 × 20 × 30 box standing on the top face of a 60 × 40 × 10 box (coplanar union)
  gate('bracket-touch', { volume: 60 * 40 * 10 + 20 * 20 * 30, area: 2 * (60 * 40 + 60 * 10 + 40 * 10) + 4 * 20 * 30, genus: 0 }, () => {
    const a = box(N.doc.newDoc(), 0, 0, 0, 60, 40, 10);
    return bool(a, box(a.doc, 10, 10, 10, 20, 20, 30), 'union');
  });
  // bracket: an L of two boxes sharing three face planes, then a Ø 10 cross hole through the upright
  // L section (x, z): (0,0) (60,0) (60,10) (10,10) (10,50) (0,50) — area 60·10 + 10·40, perimeter 60 + 10 + 50 + 40 + 10 + 50; depth 40
  gate('bracket', { volume: (60 * 10 + 10 * 40) * 40 - PI * 25 * 10, area: 2 * (60 * 10 + 10 * 40) + (60 + 10 + 50 + 40 + 10 + 50) * 40 - 2 * PI * 25 + 2 * PI * 5 * 10, genus: 1 }, () => {
    const a = box(N.doc.newDoc(), 0, 0, 0, 60, 40, 10), u = bool(a, box(a.doc, 0, 0, 0, 10, 40, 50), 'union');
    ok(u.report.method === 'exact' && rel(u.report.volume, 40000) < GATE && u.report.faces === 8, 'bracket: the union alone is exact, its coplanar faces joined (8 faces)', u.report.volume + ' ' + u.report.faces);
    return bool(u, cyl(u.doc, -5, 20, 30, 5, 20, [1, 0, 0]), 'subtract');
  });
  // flush-pocket: a 30 × 20 × 4 pocket whose top is flush with the plate's top (coplanar subtract)
  gate('flush-pocket', { volume: 100 * 60 * 10 - 30 * 20 * 4, area: 2 * (100 * 60 + 100 * 10 + 60 * 10) + 2 * (30 + 20) * 4, genus: 0 }, () => {
    const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 10);
    return bool(a, box(a.doc, 30, 20, 6, 30, 20, 4), 'subtract');
  });
  // shaft: a flange r 20 × 10 and a coaxial shaft r 10 × 60 standing on its face
  // area: flange bottom π 20², its rim 2π 20·10, its top ring π (20² − 10²), the shaft's wall 2π 10·60, its top π 10²
  gate('shaft', { volume: PI * 400 * 10 + PI * 100 * 60, area: PI * 400 + 2 * PI * 20 * 10 + PI * (400 - 100) + 2 * PI * 10 * 60 + PI * 100, genus: 0, centroid: [0, 0, (PI * 4000 * 5 + PI * 6000 * 40) / (PI * 10000)] }, () => {
    const a = cyl(N.doc.newDoc(), 0, 0, 0, 20, 10);
    return bool(a, cyl(a.doc, 0, 0, 10, 10, 60), 'union');
  });
  // holes-100: 100 hole subtractions in a row from one 200 × 200 × 10 plate (10 × 10 grid of Ø 8). Timed: the 100 primitives and the
  // 100 exact Booleans (topology check and exact measures every step); the sewn display check (`verify`) once, on the last result —
  // sewing the polygon trims of a face with 100 holes costs ~0.4 s a time and is the display's work, not the Boolean's. With
  // --full the chain is run again with that check on every step (the default of solid.boolean) and timed too.
  const holes = (verifyAll) => {
    let r = box(N.doc.newDoc(), 0, 0, 0, 200, 200, 10), tB = 0, notExact = 0, notClosed = 0;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const c = cyl(r.doc, 10 + 20 * i, 10 + 20 * j, -5, 4, 20), t = performance.now(), last = i === 9 && j === 9;
      r = bool(r, c, 'subtract', { verify: verifyAll || last }); tB += performance.now() - t;
      if (r.report.method !== 'exact') notExact++;
      if ((verifyAll || last) && !r.report.closedAgain) notClosed++;
    }
    return { r, tB, notExact, notClosed };
  };
  gate('holes-100', { volume: 200 * 200 * 10 - 100 * PI * 16 * 10, area: 2 * (200 * 200 + 2 * 200 * 10) - 200 * PI * 16 + 100 * 2 * PI * 4 * 10, genus: 100, centroid: [100, 100, 5] }, () => {
    const h = holes(false);
    ok(h.notExact === 0, 'holes-100: every one of the 100 steps is exact', h.notExact + ' not exact');
    console.log('  holes-100: the 100 Booleans alone ' + (h.tB / 1000).toFixed(2) + ' s');
    return h.r;
  }, { seconds: 5 });
  if (process.argv.includes('--full')) {
    const t0 = performance.now(), h = holes(true), ms = performance.now() - t0;
    ok(h.notExact === 0 && h.notClosed === 0 && rel(h.r.report.volume, 200 * 200 * 10 - 100 * PI * 16 * 10) < GATE, 'holes-100 with the display check on every step: all exact, all sew closed', h.notExact + ' / ' + h.notClosed);
    console.log('  holes-100 with the sewn display check on every step: ' + (ms / 1000).toFixed(2) + ' s (not the gate\'s number)');
  }
  // sphere cases. Sphere r 15 centred 10 under the top face z = 40 of a 100 × 60 × 40 box: the cap above the plane has height h = 5,
  // volume π h² (3 r − h) / 3, curved area 2π r h; the circle in the plane has radius² r² − 10²
  const r = 15, dd = 10, h = r - dd, cap = PI * h * h * (3 * r - h) / 3, capArea = 2 * PI * r * h, disc = PI * (r * r - dd * dd), Vs = 4 / 3 * PI * r ** 3, As = 4 * PI * r * r, Vb = 100 * 60 * 40, Ab = 2 * (6000 + 4000 + 2400);
  const ball = () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 40); return [a, B.sphere(a.doc, { center: [50, 30, 30], radius: r })]; };
  gate('box − sphere (through a face)', { volume: Vb - (Vs - cap), area: Ab - disc + (As - capArea), genus: 0 }, () => { const [a, s] = ball(); return bool(a, s, 'subtract'); });
  gate('box ∩ sphere', { volume: Vs - cap, area: As - capArea + disc, genus: 0 }, () => { const [a, s] = ball(); return bool(a, s, 'intersect'); });
  gate('box ∪ sphere', { volume: Vb + cap, area: Ab - disc + capArea, genus: 0 }, () => { const [a, s] = ball(); return bool(a, s, 'union'); });
  gate('sphere − box', { volume: cap, area: capArea + disc, genus: 0 }, () => { const [a, s] = ball(); return B.boolean(null, s.doc, s.id, a.id, 'subtract'); });
  gate('box − sphere (inside: a void)', { volume: Vb - 4 / 3 * PI * 1000, area: Ab + 4 * PI * 100, genus: 0, shells: 2 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 40); return bool(a, B.sphere(a.doc, { center: [50, 30, 20], radius: 10 }), 'subtract'); });
  // an eighth of a ball off a corner: three great circles meeting at the sphere's points on the box's edges
  gate('box − sphere (on a corner)', { volume: Vb - 4 / 3 * PI * 8000 / 8, area: Ab - 3 * PI * 400 / 4 + 4 * PI * 400 / 8, genus: 0 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 40); return bool(a, B.sphere(a.doc, { center: [100, 60, 40], radius: 20 }), 'subtract'); });
  // cone cases. A cone r 10, h 30 cut by the plane z = 10: the frustum left has radii 10 and 20/3, height 10
  const R1 = 10, R2 = 20 / 3;
  gate('cone ∩ box (plane–cone circle)', { volume: PI * 10 / 3 * (R1 * R1 + R1 * R2 + R2 * R2), area: PI * R1 * R1 + PI * R2 * R2 + PI * (R1 + R2) * Math.hypot(10, R1 - R2), genus: 0 }, () => { const a = B.cone(N.doc.newDoc(), { base: [0, 0, 0], radius: 10, height: 30 }); return bool(a, box(a.doc, -50, -50, -10, 100, 100, 20), 'intersect'); });
  gate('cone − box (the apex cut off)', { volume: PI * 10 / 3 * (R1 * R1 + R1 * R2 + R2 * R2), genus: 0 }, () => { const a = B.cone(N.doc.newDoc(), { base: [0, 0, 0], radius: 10, height: 30 }); return bool(a, box(a.doc, -50, -50, 10, 100, 100, 50), 'subtract'); });
  // A cone cut obliquely (plane–cone ellipse): the apex piece is a cone over the ellipse, volume = ellipse area × d / 3 with d the
  // apex's distance to the plane. Half angle α (tan α = 8 / 30), axis leaning β = 20° from the plane's normal, d = 15. In the plane of
  // the axis and the normal the two rulings make β ∓ α with the normal and reach the plane at s± = d / cos(β ∓ α); the major axis
  // joins those points (law of cosines, angle 2α between them); the minor semi-axis is sin α · √(s₊ s₋) (the cone's width at the
  // middle point: (c·z)² / cos²α − |c|² with c the middle of the two points, worked out below from the same two lengths).
  const al = Math.atan(8 / 30), be = 20 * PI / 180, d0 = 15, sP = d0 / Math.cos(be - al), sM = d0 / Math.cos(be + al);
  const aE = Math.sqrt(sP * sP + sM * sM - 2 * sP * sM * Math.cos(2 * al)) / 2;
  const cz = (sP + sM) / 2 * Math.cos(al), c2 = (sP * sP + sM * sM + 2 * sP * sM * Math.cos(2 * al)) / 4, bE = Math.sqrt(cz * cz / Math.cos(al) ** 2 - c2);
  // and the same volume a second way, with no ellipse in it: ∫ over the directions inside the cone of (d / (n·ω))³ / 3 (Gauss–Legendre
  // in the angle from the axis, the periodic rectangle rule round it)
  let Vnum = 0;
  { const gx = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363], gw = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763], nt = 256, np = 8;
    for (let p = 0; p < np; p++) for (let i = 0; i < 4; i++) for (const sg of [-1, 1]) { const ps = al * (p + 0.5 + sg * gx[i] / 2) / np, w = gw[i] * al / np / 2; let ring = 0; for (let j = 0; j < nt; j++) ring += (d0 / (Math.cos(be) * Math.cos(ps) + Math.sin(be) * Math.sin(ps) * Math.cos(2 * PI * j / nt))) ** 3 / 3; Vnum += w * Math.sin(ps) * ring * 2 * PI / nt; } }
  ok(rel(PI * aE * bE * d0 / 3, Vnum) < 1e-12 && Math.abs(bE - Math.sin(al) * Math.sqrt(sP * sM)) < 1e-12, 'the oblique cone piece: closed form π a b d / 3 agrees with the direct integral', (PI * aE * bE * d0 / 3) + ' vs ' + Vnum);
  gate('cone ∩ box (plane–cone ellipse)', { volume: PI * aE * bE * d0 / 3, genus: 0 }, () => {
    const ax = [Math.sin(be), 0, Math.cos(be)], a = B.cone(N.doc.newDoc(), { base: [-30 * ax[0], 0, 30 - 30 * ax[2]], axis: ax, radius: 8, height: 30 });   // apex at (0, 0, 30)
    return bool(a, box(a.doc, -100, -100, 15, 200, 200, 100), 'intersect');
  });
}

// ------------------------------------------------------------------------------------------------ the tee: exact since phase 2
section('tee (crossing cylinders): exact since phase 2; the mesh path, asked for by name, is what it was');
{
  const mk = () => { const a = cyl(N.doc.newDoc(), 0, 0, -50, 10, 100), b = cyl(a.doc, -50, 0, 0, 10, 100, [1, 0, 0]); return [b.doc, a.id, b.id]; };
  const [d, a, b] = mk(), steinmetz = 2 * PI * 100 * 100 - 16 / 3 * 1000;
  const t0 = performance.now(), r = B.boolean(M, d, a, b, 'union'), ms = performance.now() - t0;
  // phase 1 pinned the refusal here (method mesh, why pair_cylinder_cylinder); phase 2 builds the curve (two ellipses): exact
  ok(r.report.method === 'exact' && rel(r.report.volume, steinmetz) < 1e-7, 'tee: method exact, 2π r² L − 16 r³ / 3 to 1e-7', r.report.method + ' ' + (r.report.why || '') + ' ' + rel(r.report.volume, steinmetz).toExponential(2));
  const old = B.boolean(M, d, a, b, 'union', { method: 'mesh' });
  ok(old.report.method === 'mesh' && old.report.why === 'forced', 'tee: the mesh path is still there when asked for by name', old.report.method + ' ' + old.report.why);
  // the mesh path's numbers for this part (the library before 0.12, measured 2026-11-24 from the apps' copy): volume 57410.60985427548, 6 faces,
  // re-sewn: not closed, 17 open edges. The mesh path is unchanged, so they must still be exactly these.
  ok(old.report.volume === 57410.60985427548 && old.report.faces === 6 && old.report.closedAgain === false && old.report.openAgain === 17, 'tee by the mesh path: the result of before 0.12 to the digit (volume, faces, and its re-sewn faces still do not close: 17 open edges)', old.report.volume + ' ' + old.report.faces + ' ' + old.report.closedAgain + ' ' + old.report.openAgain);
  ok(rel(old.report.volume, steinmetz) < 0.03, 'tee by the mesh path: within its 3 % of the closed form', old.report.volume + ' vs ' + steinmetz + ' (' + rel(old.report.volume, steinmetz).toExponential(2) + ')');
  ok(!B.solid(old.doc, old.id).brep && B.exactWhy(old.doc, old.id) === 'no_topology', 'tee by the mesh path: a result that does not re-sew claims no topology');
  let noEngine = null;
  try { noEngine = B.boolean(null, d, a, b, 'union').report.method; } catch (e) { noEngine = e.code; }
  ok(noEngine === 'exact', 'tee without the mesh engine: exact (was nurbs.err.bool_engine with why pair_cylinder_cylinder)', String(noEngine));
  TABLE.push({ part: 'tee (crossing cylinders)', expected: steinmetz, measured: r.report.volume, rel: rel(r.report.volume, steinmetz), ms: Math.round(ms), pass: r.report.method === 'exact' && rel(r.report.volume, steinmetz) < 1e-7 });
  // pairs with no closed form here are refused before any work
  const refuse = (name, why, f) => { const [dd, x, y] = f(); const rr = B.boolean(M, dd, x, y, 'subtract'); ok(rr.report.method === 'mesh' && rr.report.why === why, name + ' → mesh, why ' + why, rr.report.method + ' ' + rr.report.why); };
  // phase 2: these two were refused in phase 1 (pair_cylinder_sphere, conic_open) and are exact now
  { const s = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 20 }), c = cyl(s.doc, 5, 0, -40, 6, 80), rr = B.boolean(null, c.doc, s.id, c.id, 'subtract'); ok(rr.report.method === 'exact', 'a cylinder across a sphere, off its centre → exact (was mesh, pair_cylinder_sphere)', rr.report.method); }
  { const c = B.cone(N.doc.newDoc(), { radius: 20, height: 40 }), x = box(c.doc, 5, -50, -10, 100, 100, 100), rr = B.boolean(null, x.doc, c.id, x.id, 'subtract'); ok(rr.report.method === 'exact', 'a plane along a cone\'s side (hyperbola) → exact (was mesh, conic_open)', rr.report.method); }
  refuse('two cones crossing', 'pair_cone_cone', () => { const p = B.cone(N.doc.newDoc(), { base: [0, 0, 0], axis: [0, 0, 1], radius: 10, radius2: 4, height: 20 }), q = B.cone(p.doc, { base: [-15, 0, 8], axis: [1, 0, 0.2], radius: 6, radius2: 3, height: 30 }); return [q.doc, p.id, q.id]; });
  refuse('a cylinder touching a face along a line', 'tangent', () => { const x = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 20), c = cyl(x.doc, -10, 30, 25, 5, 120, [1, 0, 0]); return [c.doc, x.id, c.id]; });
  // a solid whose faces are not all analytic, or that carries no topology
  { const x = box(N.doc.newDoc(), 0, 0, 0, 10, 10, 10), y = box(x.doc, 5, 5, 5, 10, 10, 10); const bare = { ...y.doc, solids: y.doc.solids.map((s) => ({ id: s.id, name: s.name, faces: s.faces })) };
    const rr = B.boolean(M, bare, x.id, y.id, 'union'); ok(rr.report.method === 'mesh' && rr.report.why === 'no_topology', 'solids without the topology key (an older file) → mesh, why no_topology', rr.report.why);
    const forced = B.boolean(M, y.doc, x.id, y.id, 'union', { method: 'mesh' }), ex = B.boolean(M, y.doc, x.id, y.id, 'union');
    ok(forced.report.method === 'mesh' && forced.report.why === 'forced' && ex.report.method === 'exact' && rel(ex.report.volume, 1875) < GATE, 'opts.method mesh forces the old path; without it the same call is exact', forced.report.volume + ' / ' + ex.report.volume); }
}

// ------------------------------------------------------------------------------------------------ more exact cases
section('more exact cases (closed forms)');
{
  const more = (name, want, build) => {
    let r; try { r = build(); } catch (e) { ok(false, name, (e.code || e.message) + ' ' + JSON.stringify(e.vars || {})); return; }
    const R = r.report, tp = B.solid(r.doc, r.id).brep ? topology(B.solid(r.doc, r.id).brep) : null;
    ok(R.method === 'exact' && rel(R.volume, want.volume) < GATE && !!tp && tp.twice && tp.euler === 2 * ((want.shells || 1) - want.genus) && R.closedAgain === true, name + ': exact, ' + GATE + ', topology, sews closed', R.method + ' ' + (R.why || '') + ' ' + rel(R.volume, want.volume).toExponential(2) + ' sew ' + R.closedAgain + (tp ? ' euler ' + tp.euler : ''));
    if (want.area != null) ok(rel(R.area, want.area) < GATE, name + ': area', rel(R.area, want.area).toExponential(2));
  };
  const two = () => { const a = box(N.doc.newDoc(), 0, 0, 0, 10, 10, 10); return [a, box(a.doc, 5, 5, 5, 10, 10, 10)]; };
  more('two boxes overlapping at a corner, union', { volume: 2000 - 125, area: 1200 - 6 * 25 + 0, genus: 0 }, () => { const [a, b] = two(); return bool(a, b, 'union'); });
  more('… subtract (a corner notch)', { volume: 1000 - 125, area: 600, genus: 0 }, () => { const [a, b] = two(); return bool(a, b, 'subtract'); });
  more('… intersect', { volume: 125, area: 150, genus: 0 }, () => { const [a, b] = two(); return bool(a, b, 'intersect'); });
  more('two boxes apart, union (two shells)', { volume: 2000, area: 1200, genus: 0, shells: 2 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 10, 10, 10); return bool(a, box(a.doc, 50, 0, 0, 10, 10, 10), 'union'); });
  more('a half-round groove (plane–cylinder: two lines)', { volume: 100 * 60 * 20 - PI * 25 / 2 * 100, area: 2 * (6000 + 2000 + 1200) - 10 * 100 + PI * 5 * 100 - PI * 25, genus: 0 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 20); return bool(a, cyl(a.doc, -10, 30, 20, 5, 120, [1, 0, 0]), 'subtract'); });
  more('a half-round rib', { volume: 100 * 60 * 20 + PI * 25 / 2 * 80, genus: 0 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 20); return bool(a, cyl(a.doc, 10, 30, 20, 5, 80, [1, 0, 0]), 'union'); });
  more('a blind hole', { volume: 100 * 60 * 20 - PI * 16 * 12, area: 2 * (6000 + 2000 + 1200) + 2 * PI * 4 * 12, genus: 0 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 20); return bool(a, cyl(a.doc, 30, 30, 8, 4, 30), 'subtract'); });
  more('a boss on a face (coplanar cap)', { volume: 100 * 60 * 20 + PI * 16 * 12, area: 2 * (6000 + 2000 + 1200) + 2 * PI * 4 * 12, genus: 0 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 20); return bool(a, cyl(a.doc, 30, 30, 20, 4, 12), 'union'); });
  more('two cylinders of one radius stacked (one cylinder face)', { volume: PI * 100 * 30, area: 2 * PI * 100 + 2 * PI * 10 * 30, genus: 0 }, () => { const a = cyl(N.doc.newDoc(), 0, 0, 0, 10, 10); const r = bool(a, cyl(a.doc, 0, 0, 10, 10, 20), 'union'); ok(r.report.faces === 3, 'stacked cylinders: the two walls are one face (3 faces)', String(r.report.faces)); return r; });
  more('a collar round a shaft (coaxial)', { volume: PI * 100 * 30 + PI * 300 * 10, genus: 0 }, () => { const a = cyl(N.doc.newDoc(), 0, 0, 0, 10, 30); return bool(a, cyl(a.doc, 0, 0, 10, 20, 10), 'union'); });
  { const r = 4, d = 5, lens = 2 * (r * r * Math.acos(d / 2 / r) - d / 2 * Math.sqrt(r * r - d * d / 4));   // two circles r apart d: the lens they share
    more('two overlapping holes (parallel cylinders: two lines)', { volume: 60000 - (2 * PI * 16 - lens) * 10, genus: 1 }, () => { let x = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 10); for (const hx of [40, 45]) x = bool(x, cyl(x.doc, hx, 30, -5, 4, 20), 'subtract'); return x; }); }
  { const t = 0.3;   // a hole leaning 0.3 rad: its section across the plate is an ellipse, its length through it 10 / cos
    more('a slanted through hole (plane–cylinder ellipses)', { volume: 60000 - PI * 16 * 10 / Math.cos(t), area: 2 * (6000 + 1000 + 600) - 2 * PI * 16 / Math.cos(t) + 2 * PI * 4 * 10 / Math.cos(t), genus: 1 }, () => { const a = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 10); return bool(a, cyl(a.doc, 50 - 20 * Math.sin(t), 30, 5 - 20 * Math.cos(t), 4, 40, [Math.sin(t), 0, Math.cos(t)]), 'subtract'); }); }
  { const t = 0.4;   // a leaning cylinder cut by a plane: the piece under it has the axis length up to the plane
    more('a cylinder cut obliquely', { volume: PI * 25 * 12 / Math.cos(t), genus: 0 }, () => { const a = cyl(N.doc.newDoc(), 0, 0, 0, 5, 60, [Math.sin(t), 0, Math.cos(t)]); return bool(a, box(a.doc, -100, -100, -100, 200, 200, 112), 'intersect'); }); }
  { const R = 10, d = 12, hc = R - d / 2, lens = 2 * PI * hc * hc * (3 * R - hc) / 3, Vs = 4 / 3 * PI * 1000;   // two equal balls: the lens is two caps of height R − d/2
    for (const [op, v] of [['union', 2 * Vs - lens], ['subtract', Vs - lens], ['intersect', lens]]) more('sphere ' + op + ' sphere', { volume: v, genus: 0 }, () => { const a = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: R }); return bool(a, B.sphere(a.doc, { center: [d, 0, 0], radius: R }), op); }); }
  { const R = 25, r = 10, Vsc = 4 * PI / 3 * (R ** 3 - (R * R - r * r) ** 1.5), Vs = 4 / 3 * PI * R ** 3, Vc = PI * r * r * 80;   // a ball drilled through its centre
    for (const [op, v, g] of [['union', Vs + Vc - Vsc, 0], ['subtract', Vs - Vsc, 1], ['intersect', Vsc, 0]]) more('sphere ' + op + ' coaxial cylinder', { volume: v, genus: g }, () => { const a = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: R }); return bool(a, cyl(a.doc, 0, 0, -40, r, 80), op); }); }
  more('a frustum drilled along its axis (cone–cylinder coaxial)', { volume: PI * 30 / 3 * (100 + 40 + 16) - PI * 4 * 30, genus: 1 }, () => { const a = B.cone(N.doc.newDoc(), { radius: 10, radius2: 4, height: 30 }); return bool(a, cyl(a.doc, 0, 0, -5, 2, 40), 'subtract'); });
  ok(code(() => { const a = box(N.doc.newDoc(), 0, 0, 0, 10, 10, 10); bool(a, box(a.doc, 50, 0, 0, 10, 10, 10), 'intersect'); }) === 'nurbs.err.bool_empty', 'two boxes apart, intersect: refused as empty (exact path)');
}

// ------------------------------------------------------------------------------------------------ phase 2: non-conic curves, the torus
section('phase 2 gate: crossing cylinders, off-axis and open-conic pairs, the torus (1e-7; closed forms derived here)');
{
  // Gauss–Legendre, 64 points (for the volumes that are an integral of an elementary integrand: independent of the library)
  const gx = [], gw = [];
  for (let i = 0; i < 64; i++) { let z = Math.cos(PI * (i + 0.75) / 64.5), pp = 1; for (let it = 0; it < 100; it++) { let p1 = 1, p2 = 0; for (let j = 0; j < 64; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1); } pp = 64 * (z * p1 - p2) / (z * z - 1); const dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-16) break; } gx.push(z); gw.push(2 / ((1 - z * z) * pp * pp)); }
  const int1 = (f, a, b) => { let s = 0; for (let i = 0; i < 64; i++) s += gw[i] * f((a + b) / 2 + (b - a) / 2 * gx[i]); return s * (b - a) / 2; };
  const disc = (f, r) => int1((s) => s * (int1((p) => f(s * Math.cos(p), s * Math.sin(p)), 0, PI) + int1((p) => f(s * Math.cos(p), s * Math.sin(p)), PI, 2 * PI)), 0, r);
  const G2 = 1e-7, cone = (d) => B.cone(d, { base: [0, 0, 0], axis: [0, 0, 1], radius: 10, radius2: 0, height: 20 }), VC = PI * 100 * 20 / 3;
  const gate2 = (name, want, build, kinds) => {
    const t0 = performance.now();
    let r; try { r = build(); } catch (e) { ok(false, name, (e.code || e.message) + ' ' + JSON.stringify(e.vars || {})); TABLE.push({ part: name, expected: want.volume, measured: null, rel: null, ms: 0, pass: false }); return null; }
    const ms = performance.now() - t0, R = r.report, br = B.solid(r.doc, r.id).brep, tp = br ? topology(br) : null, e = rel(R.volume, want.volume);
    ok(R.method === 'exact' && e < G2, name + ': exact, volume to 1e-7', R.method + ' ' + (R.why || '') + ' ' + R.volume + ' vs ' + want.volume + ' rel ' + e.toExponential(2));
    ok(!!tp && tp.twice && tp.open === 0 && tp.euler === 2 * ((want.shells || 1) - want.genus) && BR.check(br).ok && R.genus === want.genus, name + ': every edge twice, Euler–Poincaré, genus ' + want.genus, tp ? 'V ' + tp.V + ' E ' + tp.E + ' F ' + tp.F + ' L ' + tp.L + ' euler ' + tp.euler : 'no topology');
    if (kinds) ok(br.edges.map((x) => x.c.kind + (x.c.mode ? ':' + x.c.mode : '')).sort().join() === kinds, name + ': edge curves ' + kinds, br.edges.map((x) => x.c.kind + (x.c.mode ? ':' + x.c.mode : '')).sort().join());
    if (want.area != null) ok(rel(R.area, want.area) < G2, name + ': area', rel(R.area, want.area).toExponential(2));
    ok(R.closedAgain === true && R.openAgain === 0 && rel(R.volumeAgain, want.volume) < 0.02, name + ': the display mesh, joined by the topology, closes and holds the volume within its tolerance', 'open ' + R.openAgain + ' vol ' + R.volumeAgain);
    const back = N.doc.fromJSON(N.doc.toJSON(r.doc)), mb = B.measure(back, r.id);
    ok(!!mb && rel(mb.volume, R.volume) < 1e-12, name + ': the topology (formula curves and all) survives toJSON → fromJSON', mb ? String(mb.volume) : 'dropped');
    // every edge point on both of its faces' surfaces (the meaning of exact for a curve that is not a conic: 1e-9 mm)
    let off = 0;
    br.faces.forEach((f) => f.loops.forEach((L) => L.forEach((ce) => { const ed = br.edges[Math.abs(ce) - 1]; for (let i = 0; i <= 16; i++) off = Math.max(off, A.sdist(br.surfaces[f.s], A.cpoint(ed.c, ed.t[0] + (ed.t[1] - ed.t[0]) * i / 16))); })));
    ok(off < 1e-9, name + ': every edge point on both of its surfaces to 1e-9 mm', off.toExponential(1) + ' mm');
    TABLE.push({ part: name, expected: want.volume, measured: R.volume, rel: e, ms: Math.round(ms), pass: R.method === 'exact' && e < G2 });
    return r;
  };
  const two = (r2) => { const a = cyl(N.doc.newDoc(), 0, 0, -50, 10, 100); return [a, cyl(a.doc, -50, 0, 0, r2, 100, [1, 0, 0])]; };
  // Steinmetz: two equal cylinders at right angles share 16 r³ / 3; their surface there is 16 r²
  gate2('Steinmetz (equal cylinders ∩)', { volume: 16 / 3 * 1000, area: 1600, genus: 0 }, () => { const [a, b] = two(10); return bool(a, b, 'intersect'); }, 'ellipse,ellipse,ellipse,ellipse');
  // unequal cylinders r < R, axes meeting at right angles: the shared volume is 8 ∫0^r √(r² − x²) √(R² − x²) dx (x = r sin p)
  const vu = 8 * int1((p) => 36 * Math.cos(p) ** 2 * Math.sqrt(100 - 36 * Math.sin(p) ** 2), 0, PI / 2);
  gate2('cross hole r 6 through r 10 (−)', { volume: PI * 100 * 100 - vu, genus: 1 }, () => { const [a, b] = two(6); return bool(a, b, 'subtract'); }, 'circle,circle,ssi:full,ssi:full');
  gate2('unequal cylinders ∩', { volume: vu, genus: 0 }, () => { const [a, b] = two(6); return bool(a, b, 'intersect'); }, 'ssi:full,ssi:full');
  // a thin cylinder that only cuts into the side of a thick one (its axis 8 off): ONE closed curve through both roots ('loop').
  // The notch: each point (y, z) of the thin cylinder's disc with |y| < R lies on a chord 2 √(R² − y²) of the thick one.
  {
    // y from 3 to 10 (the thin disc reaches y = 13, the thick cylinder ends at 10): 4 ∫ √(R² − y²) √(r² − (y − 8)²) dy; the integrand has a
    // square-root end at y = 10 and at y = 3: y = 3 + 7 sin² p removes the first, the second is smooth after it (√(R² − y²) ~ cos p)
    const f = (p) => { const y = 3 + 7 * Math.sin(p) ** 2; return 4 * Math.sqrt(Math.max(0, 100 - y * y)) * Math.sqrt(Math.max(0, 25 - (y - 8) ** 2)) * 14 * Math.sin(p) * Math.cos(p); };
    let notch = 0; for (let i = 0; i < 64; i++) notch += int1(f, PI / 2 * i / 64, PI / 2 * (i + 1) / 64);
    gate2('a thin cylinder cutting into the side of a thick one (−)', { volume: PI * 100 * 60 - notch, genus: 0 }, () => { const a = cyl(N.doc.newDoc(), 0, 0, -30, 10, 60); return bool(a, cyl(a.doc, -30, 8, 0, 5, 60, [1, 0, 0]), 'subtract'); }, 'circle,circle,ssi:loop');
  }
  // sphere R 10, cylinder r 4 with its axis 3 from the centre: ∬ 2 √(R² − ρ²) over the cylinder's disc
  const vs = disc((x, y) => 2 * Math.sqrt(100 - (3 + x) ** 2 - y * y), 4);
  gate2('sphere − cylinder off its axis', { volume: 4 / 3 * PI * 1000 - vs, genus: 1 }, () => { const a = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 10 }); return bool(a, cyl(a.doc, 3, 0, -20, 4, 40), 'subtract'); }, 'ssi:full,ssi:full');
  gate2('sphere ∩ cylinder off its axis', { volume: vs, genus: 0 }, () => { const a = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 10 }); return bool(a, cyl(a.doc, 3, 0, -20, 4, 40), 'intersect'); }, 'ssi:full,ssi:full');
  // cone (R 10, H 20) beyond the plane x = 4: ∬ H (1 − ρ / R) over the circular segment (the closed form is in tools/kernel/test.mjs too)
  { const R0 = 10, H = 20, d = 4, p0 = Math.acos(d / R0), seg = R0 * R0 * p0 - d * Math.sqrt(R0 * R0 - d * d), J = 2 / 3 * R0 ** 3 * p0 - d ** 3 / 3 * (Math.tan(p0) / Math.cos(p0) + Math.log(1 / Math.cos(p0) + Math.tan(p0))), vh = H * (seg - J / R0);
    gate2('cone ∩ half space (hyperbola)', { volume: vh, genus: 0 }, () => { const a = cone(N.doc.newDoc()); return bool(a, box(a.doc, d, -20, -5, 30, 40, 40), 'intersect'); }, 'circle,line,ssi:open');
    gate2('cone − half space (hyperbola)', { volume: VC - vh, genus: 0 }, () => { const a = cone(N.doc.newDoc()); return bool(a, box(a.doc, d, -20, -5, 30, 40, 40), 'subtract'); }, 'circle,line,ssi:open'); }
  // a plane parallel to one ruling (a parabola): the cone tilted by its half angle so that the ruling is upright, cut by x = c
  { const al = Math.atan(0.5), ax = [Math.sin(al), 0, Math.cos(al)], mk = () => { const a = B.cone(N.doc.newDoc(), { base: [0, 0, 0], axis: ax, radius: 10, radius2: 0, height: 20 }); return [a, box(a.doc, 2, -40, -40, 60, 80, 80)]; };
    const [a, b] = mk(), whole = bool(a, b, 'intersect'), [a2, b2] = mk(), rest = bool(a2, b2, 'subtract');
    ok(whole.report.method === 'exact' && rest.report.method === 'exact' && B.solid(whole.doc, whole.id).brep.edges.some((e) => e.c.kind === 'ssi' && e.c.mode === 'open' && Math.abs(e.c.hi - e.c.lo - 2 * PI) < 1e-9), 'a plane parallel to a cone\'s ruling: exact, the curve is the open ssi of all rulings but one (a parabola)', whole.report.method + ' ' + (whole.report.why || ''));
    ok(rel(whole.report.volume + rest.report.volume, VC) < 1e-12, 'parabola: the two pieces add up to the cone (1e-12)', (whole.report.volume + rest.report.volume) + ' vs ' + VC);
    // the piece beyond the plane, by slices square to the cone's axis: each a circular segment (closed form), integrated along the axis
    const n = [Math.cos(al), 0, -Math.sin(al)], apex = [20 * ax[0], 0, 20 * ax[2]];   // in the cone's frame (apex origin, axis w from apex to base): x = apex_x − w·ax_x + u·n_x …
    const segA = (rr, dd) => (dd >= rr ? 0 : dd <= -rr ? PI * rr * rr : rr * rr * Math.acos(dd / rr) - dd * Math.sqrt(rr * rr - dd * dd));
    const f = (w) => { const rr = w / 2, dd = (2 - (apex[0] - w * ax[0])) / n[0]; return segA(rr, dd); };   // slice at distance w from the apex: radius w tan a = w / 2; the plane x = 2 is at u = dd along n
    const w0 = (apex[0] - 2) / (ax[0] + n[0] / 2);   // up to there the whole slice is beyond the plane (the apex is): π (w/2)² each
    let vp = PI * w0 ** 3 / 12; { const m = 64; for (let i = 0; i < m; i++) { const g = (q) => { const w = w0 + (20 - w0) * q * q; return f(w) * 2 * (20 - w0) * q; }; vp += int1(g, i / m, (i + 1) / m); } }
    ok(rel(whole.report.volume, vp) < 1e-7, 'parabola: the piece beyond the plane against its slices (segments integrated along the axis), 1e-7', whole.report.volume + ' vs ' + vp + ' rel ' + rel(whole.report.volume, vp).toExponential(2));
    TABLE.push({ part: 'cone ∩ half space (parabola)', expected: vp, measured: whole.report.volume, rel: rel(whole.report.volume, vp), ms: 0, pass: whole.report.method === 'exact' && rel(whole.report.volume, vp) < 1e-7 }); }
  // a plane through the apex: half the cone; two planes through the axis: a quarter
  gate2('cone ∩ half space through the apex', { volume: VC / 2, genus: 0 }, () => { const a = cone(N.doc.newDoc()); return bool(a, box(a.doc, 0, -20, -5, 30, 40, 40), 'intersect'); }, 'circle,line,line,line');
  gate2('a quarter cone (two planes through the axis)', { volume: VC / 4, genus: 0 }, () => { const a = cone(N.doc.newDoc()); return bool(a, box(a.doc, 0, 0, -5, 30, 40, 40), 'intersect'); });
  // a hole r 2 across the cone's axis at height 5: ∬ (the cone's chord 2 √(ρ(z)² − y²)) over the hole's disc
  const vch = disc((y, z) => 2 * Math.sqrt((10 * (1 - (5 + z) / 20)) ** 2 - y * y), 2);
  gate2('cone − hole across its axis (cylinder–cone)', { volume: VC - vch, genus: 1 }, () => { const a = cone(N.doc.newDoc()); return bool(a, cyl(a.doc, -20, 0, 5, 2, 40, [1, 0, 0]), 'subtract'); }, 'circle,ssi:full,ssi:full');
  // the torus (R 30, r 10): 2π² R r², area 4π² R r; above z = 4: ∫ π [(R + w)² − (R − w)²] dz; inside a coaxial cylinder: ∫ 2π ρ · 2 √(r² − (ρ − R)²) dρ
  { const TR = 30, Tr = 10, VT = 2 * PI * PI * TR * Tr * Tr, t = B.torus(N.doc.newDoc(), { major: TR, minor: Tr }), m = B.measure(t.doc, t.id), chk = BR.check(B.solid(t.doc, t.id).brep);
    ok(A.recognise(t.doc.items[0].surface).kind === 'torus' && t.report.exact === true && chk.ok && chk.genus === 1 && chk.F === 1 && chk.E === 0, 'torus: one face, no edge, genus 1', JSON.stringify({ F: chk.F, E: chk.E, genus: chk.genus }));
    ok(rel(m.volume, VT) < 1e-12 && rel(m.area, 4 * PI * PI * TR * Tr) < 1e-12 && Math.hypot(...m.centroid) < 1e-9, 'torus: 2π² R r², 4π² R r, centroid at its centre', m.volume + ' ' + m.area);
    const sw = B.mesh(t.doc, t.id); ok(sw.report.closed && sw.report.joined === 'topology' && rel(sw.report.volume, VT) < 0.01, 'torus: its display mesh closes (both seams)', sw.report.joined + ' ' + sw.report.volume);
    const Fz = (z) => (z * Math.sqrt(Tr * Tr - z * z) + Tr * Tr * Math.asin(z / Tr)) / 2, above = 4 * PI * TR * (Fz(Tr) - Fz(4));
    const Fu = (u) => TR * (u * Math.sqrt(Tr * Tr - u * u) + Tr * Tr * Math.asin(u / Tr)) / 2 - (Tr * Tr - u * u) ** 1.5 / 3, inside = 4 * PI * (Fu(4) - Fu(-Tr));
    const tor = (d) => B.torus(d, { major: TR, minor: Tr });
    gate2('torus ∩ half space above z = 4', { volume: above, genus: 1 }, () => { const a = tor(N.doc.newDoc()); return bool(a, box(a.doc, -50, -50, 4, 100, 100, 20), 'intersect'); }, 'circle,circle');
    gate2('torus − half space above z = 4', { volume: VT - above, genus: 1 }, () => { const a = tor(N.doc.newDoc()); return bool(a, box(a.doc, -50, -50, 4, 100, 100, 20), 'subtract'); }, 'circle,circle');
    gate2('torus ∩ coaxial cylinder', { volume: inside, genus: 1 }, () => { const a = tor(N.doc.newDoc()); return bool(a, cyl(a.doc, 0, 0, -20, 34, 40), 'intersect'); }, 'circle,circle');
    gate2('torus − coaxial cylinder', { volume: VT - inside, genus: 1 }, () => { const a = tor(N.doc.newDoc()); return bool(a, cyl(a.doc, 0, 0, -20, 34, 40), 'subtract'); }, 'circle,circle');
    // not built, and said: a plane through the axis cuts the torus in circles of the tube; the result's face goes round the tube
    { const a = tor(N.doc.newDoc()), x = box(a.doc, 0, -50, -20, 100, 100, 40), rr = B.boolean(M, x.doc, a.id, x.id, 'intersect'); ok(rr.report.method === 'mesh' && rr.report.why === 'face_shape', 'half a torus (a plane through its axis) → mesh, why face_shape (a face round the tube is not laid out yet)', rr.report.method + ' ' + rr.report.why); }
    { const a = tor(N.doc.newDoc()), x = box(a.doc, -50, -50, -3, 100, 100, 6), y = B.cylinder(x.doc, { base: [25, 0, -30], axis: [0.2, 0, 1], radius: 3, height: 60 }), rr = B.boolean(M, y.doc, a.id, y.id, 'subtract'); ok(rr.report.method === 'mesh' && rr.report.why === 'pair_cylinder_torus', 'a slanted hole through a torus → mesh, why pair_cylinder_torus (a quartic curve: no closed form here)', rr.report.method + ' ' + rr.report.why); void x; }
  }
  // singular points are found and refused: Viviani's curve (a cylinder through the sphere's centre line, touching the sphere), near-equal crossing cylinders
  const sing = (name, why, f) => { const [dd, x, y] = f(); let got; try { B.boolean(null, dd, x, y, 'subtract'); got = 'exact'; } catch (e) { got = e.vars && e.vars.why; } ok(got === why, name + ' → refused, why ' + why, String(got)); };
  sing('Viviani (a cylinder of half the sphere\'s radius touching it from inside)', 'tangent', () => { const s = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 10 }), c = cyl(s.doc, 5, 0, -20, 5, 40); return [c.doc, s.id, c.id]; });
  { const a = cyl(N.doc.newDoc(), 0, 0, -50, 10, 100), c = cyl(a.doc, -50, 1e-6, 0, 10, 100, [1, 0, 0]); let got; try { B.boolean(null, c.doc, a.id, c.id, 'subtract'); got = 'exact'; } catch (e) { got = e.vars && e.vars.why; }
    ok(['tangent', 'degenerate', 'sliver'].includes(got), 'two cylinders of one radius whose axes miss by 1e-7 of it (the two curves all but touch) → refused with a code, never guessed', String(got)); }
  sing('a cylinder through a cone\'s apex', 'apex', () => { const c = cone(N.doc.newDoc()), h = cyl(c.doc, -20, 0, 22, 2, 40, [1, 0, 0]); return [h.doc, c.id, h.id]; });
}

// ------------------------------------------------------------------------------------------------ phase 2: topology wherever a closed solid is made
section('phase 2: topology found from faces that close (solid.make, the mesh path, thicken, a fillet, STEP, IGES)');
{
  const bare = (r) => { const d = { ...r.doc }; delete d.solids; return d; };
  // solid.make of a primitive's faces, its topology thrown away first: found again from the faces, exact
  for (const [name, mk, want, E] of [['box', () => box(N.doc.newDoc(), 0, 0, 0, 10, 20, 30), 6000, 12], ['cylinder', () => cyl(N.doc.newDoc(), 0, 0, 0, 5, 20), PI * 25 * 20, 4], ['sphere', () => B.sphere(N.doc.newDoc(), { radius: 5 }), 4 / 3 * PI * 125, 0]]) {
    const d = bare(mk()), r = B.addSolid(d, d.items.map((i) => i.id)), m = B.measure(r.doc, r.id);
    ok(r.report.topology && r.report.topology.ok && r.report.topology.fitted === 0 && r.report.topology.edges === E && B.exactWhy(r.doc, r.id) === null && !!m && rel(m.volume, want) < GATE, 'solid.make of a ' + name + '\'s faces: topology found, every edge its exact curve, volume to 1e-9', JSON.stringify(r.report.topology) + ' ' + (m && m.volume));
  }
  // the mesh path's result gets topology; where its faces are analytic the edges are the exact curves, and the next Boolean is exact
  { const a = box(N.doc.newDoc(), 0, 0, 0, 40, 40, 10), c = cyl(a.doc, 20, 20, -5, 5, 20), u = B.boolean(M, c.doc, a.id, c.id, 'subtract', { method: 'mesh' }), m = B.measure(u.doc, u.id), want = 16000 - PI * 250;
    ok(u.report.method === 'mesh' && u.report.topology.ok && u.report.topology.fitted === 0 && !!m && rel(m.volume, want) < GATE, 'a mesh-path box − cylinder: its topology found, its exact volume the closed form (the mesh path\'s own number is ' + u.report.volume.toFixed(3) + ')', (m && m.volume) + ' vs ' + want);
    const h = cyl(u.doc, 8, 8, -5, 2, 20), r = B.boolean(null, h.doc, u.id, h.id, 'subtract');
    ok(r.report.method === 'exact' && rel(r.report.volume, want - PI * 40) < GATE, '… and the next Boolean on it is exact', r.report.method + ' ' + rel(r.report.volume, want - PI * 40).toExponential(2));
    const off = B.boolean(M, c.doc, a.id, c.id, 'subtract', { method: 'mesh', topology: false });
    ok(!B.solid(off.doc, off.id).brep && off.report.volume === u.report.volume, 'topology: false leaves the mesh path\'s result as it was before phase 2', String(off.report.volume)); }
  // a fillet: planes with exact line edges, the fillet face free-form with fitted edges; said so, drawn by the topology, written with it
  { const b = box(N.doc.newDoc(), 0, 0, 0, 50, 50, 50), it = b.doc.items, r = N.tools.run(b.doc, 'solid.fillet', { solid: b.id, a: it[1].id, b: it[2].id, radius: 5 }, { manifold: M }), sid = B.solids(r.doc)[0].id, br = B.solid(r.doc, sid).brep;
    ok(!!br && br.edges.filter((e) => e.c.kind === 'line').length === 11 && br.edges.filter((e) => e.c.kind === 'bspline' && e.c.fitted).length === 4 && br.surfaces.filter((x) => x.kind === 'nurbs').length === 1, 'a filleted box: 11 exact lines, 4 fitted edges round the fillet face (marked fitted), one free-form face', br ? br.edges.map((e) => e.c.kind[0]).join('') : 'no topology');
    ok(B.exactWhy(r.doc, sid) === 'surface_other' && B.measure(r.doc, sid) === null, 'a solid with a free-form face is not called exact (exactWhy surface_other, no exact measure)', String(B.exactWhy(r.doc, sid)));
    const m = B.mesh(r.doc, sid), want = 125000 - 50 * 25 * (1 - PI / 4);
    ok(m.report.joined === 'topology' && m.report.closed && rel(m.report.volume, want) < 1e-3, 'its display mesh is joined by the topology and closes', m.report.joined + ' ' + rel(m.report.volume, want).toExponential(2));
    const back = N.doc.fromJSON(N.doc.toJSON(r.doc)); ok(!!B.solid(back, sid).brep, 'the fitted topology survives toJSON → fromJSON (checked as untrusted input at the sewing\'s tolerance)');
    const st = N.step.writeStepReport(r.doc), ss = st.solids[0];
    ok(ss.closed && ss.curves === 'fitted' && ss.fittedEdges === 4 && (st.text.match(/=LINE\(/g) || []).length === 11 && (st.text.match(/=PLANE\(/g) || []).length === 6 && !/POLYLINE/.test(st.text), 'STEP: 6 PLANE, 11 LINE, the fillet a B-spline surface with 4 fitted B-spline edges; the report says fitted, not exact', JSON.stringify({ curves: ss.curves, fittedEdges: ss.fittedEdges })); }
  // thicken: an offset surface and ruled walls are free-form faces: topology with fitted edges
  { const s = K.loft([C.line([0, 0, 0], [10, 0, 0]), C.polyline([[0, 5, 0], [5, 5, 3], [10, 5, 0]]), C.line([0, 10, 1], [10, 10, 2])], { degree: 2 }).surface, d = N.doc.add(N.doc.newDoc(), 'surface', s), r = N.blend.thicken(d.doc, d.id, { thickness: 1 }), br = B.solid(r.doc, r.id).brep, m = B.mesh(r.doc, r.id);
    ok(!!br && BR.check(br).ok && br.edges.every((e) => e.c.kind === 'bspline' || e.c.kind === 'line') && m.report.joined === 'topology' && m.report.closed, 'a thickened free-form surface: topology found (fitted edges), display mesh joined by it', br ? br.edges.length + ' edges' : 'no topology'); }
  // STEP and IGES in: the file's topology (STEP) or the faces sewn again (IGES)
  { const a = box(N.doc.newDoc(), 0, 0, 0, 40, 40, 10), r = bool(a, cyl(a.doc, 20, 20, -5, 5, 20), 'subtract'), want = 16000 - PI * 250;
    const back = N.step.readStep(N.step.writeStep(r.doc)), sb = B.solids(back)[0], mb = sb && B.measure(back, sb.id);
    ok(!!sb && !!sb.brep && B.exactWhy(back, sb.id) === null && !!mb && rel(mb.volume, want) < GATE && sb.brep.edges.filter((e) => e.c.kind === 'circle').length === 2, 'STEP out and in: exact topology again (true edge curves), the volume to 1e-9', mb ? String(mb.volume) : 'no topology');
    const ig = N.iges.readIges(N.iges.writeIges(r.doc)), si = B.solids(ig)[0], mi = si && B.measure(ig, si.id);
    ok(!!si && !!si.brep && !!mi && rel(mi.volume, want) < GATE, 'IGES out and in: topology found from the faces, the volume to 1e-9', si && si.brep ? String(mi && mi.volume) : 'no topology: ' + (si ? B.exactWhy(ig, si.id) : 'no solid')); }
  // a file from another writer's hand: bounds named FACE_BOUND only, a cylinder bounded circle – seam – circle – seam, radians
  { const a = cyl(N.doc.newDoc(), 0, 0, 0, 5, 20), txt = N.step.writeStep(a.doc), back = N.step.readStep(txt.replace(/FACE_OUTER_BOUND/g, 'FACE_BOUND')), sb = B.solids(back)[0];
    ok(!!sb && !!sb.brep && rel(B.measure(back, sb.id).volume, PI * 25 * 20) < GATE, 'a cylinder read back with FACE_BOUND for every bound: exact topology', sb && sb.brep ? 'ok' : 'no topology'); }
}

// ------------------------------------------------------------------------------------------------ shared points, the (u, v) curve
section('edges in (u, v), shared boundary points');
{
  const a = B.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 10 }), r = bool(a, B.sphere(a.doc, { center: [12, 0, 0], radius: 10 }), 'intersect');
  const fs = B.facesOf(r.doc, r.id), br = B.solid(r.doc, r.id).brep;
  const pts = fs.map((f) => [f.trim.outer, ...f.trim.holes].filter(Boolean).flat().map((q) => S.point(f.surface, q[0], q[1])));
  let worst = 0;
  for (const p of pts[0]) { let best = Infinity; for (const q of pts[1]) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); worst = Math.max(worst, best); }
  ok(pts[0].length === pts[1].length && worst < 1e-9, 'the two faces of an edge take the same points from it (polygon trims)', pts[0].length + ' points, worst ' + worst.toExponential(1));
  let off = 0, on = 0;
  br.faces.forEach((f, k) => f.loops.forEach((loop) => loop.forEach((ce) => { const e = br.edges[Math.abs(ce) - 1]; for (let i = 0; i <= 10; i++) { const t = e.t[0] + (e.t[1] - e.t[0]) * (i + 0.5) / 11, uv = BR.pcurve(br, fs[k].surface, ce, t), P = S.point(fs[k].surface, uv[0], uv[1]), Q = A.cpoint(e.c, t); off = Math.max(off, Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2])); on++; } })));
  ok(on > 0 && off < 1e-11, 'an edge\'s curve in each face\'s (u, v) (the exact map) is the edge\'s 3-D curve', on + ' points, worst ' + off.toExponential(1));
  const m = B.mesh(r.doc, r.id);
  ok(m.report.closed && m.indices.length > 0, 'solid.mesh() of an exact solid is closed');
}

// ------------------------------------------------------------------------------------------------ untrusted input
section('the topology key is untrusted input');
{
  let r = box(N.doc.newDoc(), 0, 0, 0, 100, 60, 10);
  r = bool(r, cyl(r.doc, 20, 15, -5, 4, 20), 'subtract');
  const good = JSON.parse(N.doc.toJSON(r.doc)), has = (j) => { const d = N.doc.cleanDoc(j); return { solid: d.solids && d.solids.length === 1 && d.solids[0].faces.length === 7, brep: !!(d.solids && d.solids[0].brep) }; };
  ok(has(good).brep, 'a good file keeps its topology');
  const twist = (name, f) => { const j = JSON.parse(JSON.stringify(good)); f(j.solids[0].brep, j); let h; const c = code(() => { h = has(j); }); ok(c === null && h.solid && !h.brep, 'tampered (' + name + '): topology dropped, the solid and its faces stay', c || JSON.stringify(h)); };
  twist('a vertex moved', (b) => { b.vertices[0][0] += 0.5; });
  twist('an edge\'s radius changed', (b) => { const e = b.edges.find((x) => x.c.kind === 'circle'); e.c.a = e.c.b = 4.5; });
  twist('a co-edge turned round', (b) => { b.faces[0].loops[0][0] *= -1; });
  twist('a co-edge pointing nowhere', (b) => { b.faces[0].loops[0][0] = 9999; });
  twist('a loop removed', (b) => { b.faces.find((f) => f.loops.length > 1).loops.pop(); });
  twist('a face on another surface', (b) => { b.faces[0].s = (b.faces[0].s + 1) % b.surfaces.length; });
  twist('a surface record that is not a unit frame', (b) => { b.surfaces[0].x = [2, 0, 0]; });
  twist('not numbers', (b) => { b.vertices[1] = ['x', null, {}]; });
  twist('junk', (b, j) => { j.solids[0].brep = 'junk'; });
  twist('a newer version of the key', (b) => { b.v = 2; });
  twist('too many vertices', (b) => { b.vertices = new Array(BR.MAX_VERTICES + 1).fill([0, 0, 0]); });
  twist('the fingerprint of other faces', (b) => { b.sig[2] = (b.sig[2] + 1) >>> 0; });
  twist('a face\'s polygon trim edited by hand', (b, j) => { const it = j.items.find((i) => i.trim && i.trim.holes.length); it.trim.holes[0][0][0] += 0.01; });
  // an older reader: it does not know the key, and the file opens as before
  const old = JSON.parse(JSON.stringify(good)); delete old.solids[0].brep;
  ok(has(old).solid && B.sew(B.facesOf(N.doc.cleanDoc(old), r.id), { tol: 0.05 }).closed, 'without the key the file opens as before: the faces with their polygon trims, closed');
  // edited after it was read: the topology is not trusted any more
  const face = B.facesOf(r.doc, r.id).find((f) => f.trim), moved = N.doc.setTrim(r.doc, face.id, { outer: null, holes: face.trim.holes.map((h) => h.map((q) => [q[0] + 1e-6, q[1]])) });
  ok(B.exactWhy(moved, r.id) === 'stale_topology' && B.measure(moved, r.id) === null, 'a face edited outside the Boolean: the solid is no longer exact (stale_topology)');
  const c2 = cyl(moved, 80, 45, -5, 4, 20), rr = B.boolean(M, c2.doc, r.id, c2.id, 'subtract');
  ok(rr.report.method === 'mesh' && rr.report.why === 'stale_topology', '… and a Boolean on it takes the mesh path and says so', rr.report.method + ' ' + rr.report.why);
  ok(code(() => B.boolean(null, r.doc, r.id, 'zz', 'union')) === 'nurbs.err.no_solid' && code(() => B.boolean(null, r.doc, r.id, r.id, 'union')) === 'nurbs.err.bool_same' && code(() => B.boolean(null, r.doc, r.id, r.id, 'xor')) === 'nurbs.err.bool_op', 'wrong calls are refused with the same codes as before');
  // keep: the inputs stay
  const k0 = box(N.doc.newDoc(), 0, 0, 0, 10, 10, 10), k1 = box(k0.doc, 5, 5, 5, 10, 10, 10), kept = B.boolean(null, k1.doc, k0.id, k1.id, 'union', { keep: true, name: 'both' });
  ok(B.solids(kept.doc).length === 3 && B.solid(kept.doc, kept.id).name === 'both' && B.exactWhy(kept.doc, k0.id) === null, 'keep and name work on the exact path');
}

// ================================================================================================ 0.12 KRN.1 phase 3
// REGRESSIONS of the robustness pass (session krn-phase3). Every case below was found by tools/nurbs/random-exact.mjs (2,000 random
// pairs, seed 1; the pair's index is given) or by comparing the old sampled zero search with the new subdivision on random curves.
// Expectations are closed forms, identities between the three operations (V(A − B) + V(A ∩ B) = V(A), V(A ∪ B) + V(A ∩ B) =
// V(A) + V(B)), or a brute-force count made here; none is a number taken from the library.
section('phase 3 regressions: zeros isolated by subdivision, ssi loops at their turning rulings');
{
  const TAU = 2 * PI, frustum = (r1, r2, h) => PI * h * (r1 * r1 + r1 * r2 + r2 * r2) / 3, V3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  /** One Boolean on the exact path: its report, or { method: 'refused', why } (a refusal must fail its line, not end the run). */
  const one = (mk, op) => { try { const [a, b] = mk(); return bool(a, b, op).report; } catch (e) { return { method: 'refused', volume: NaN, why: e && e.vars && e.vars.why ? e.vars.why : e && e.code ? e.code : String(e) }; } };
  const three = (mk) => { const out = {}; for (const op of ['union', 'subtract', 'intersect']) { try { const [a, b] = mk(); const r = bool(a, b, op); out[op] = r.report.method === 'exact' ? r.report.volume : NaN; } catch (e) { out[op] = NaN; out.err = (out.err || '') + ' ' + op + ':' + (e && e.vars && e.vars.why ? e.vars.why : e && e.code ? e.code : e); } } return out; };

  // R1 — two crossings 0.056 rad apart on an elongated ellipse (34.2 × 9.9): the fixed 96 samples a turn of phase 2 stepped over
  // both and returned none. The ellipse lies on the cylinder; the cone's implicit value along it, counted on 400,000 points, changes sign twice.
  {
    const cy = { kind: 'cylinder', o: [-10.437917914241552, 15.691756019368768, -12.913739066570997], x: [0, -0.48031740141537926, -0.8770947462489885], y: [-0.8536470350836955, 0.45683649685633404, -0.2501742485405892], z: [0.5208519362475441, 0.7487293296229353, -0.4100215256173437], r: 9.858114514732733 };
    const co = { kind: 'cone', o: [-4.961291216313839, -17.321488494053483, 1.8504667188972235], x: [-0.09028443234777313, 0, 0.9959160211963861], y: [0.198849424772592, -0.9798642492496706, 0.018026627804127376], z: [0.9758625044253157, 0.1996648517951501, 0.08846648752138338], a: 1.2052237930707634 };
    const Y = A.ssiCurve({ a: cy, b: co, sg: 1, mode: 'full' });
    const X = A.ellipse([-21.114277143259997, 0.34439387659376486, -4.509168027325694], [0.7389477158518041, 0.6179212021117908, -0.26856965803701804], [-0.18156709138950256, 0.5664941869815806, 0.8038144857119919], 34.24024295122837, 9.858114514732733);
    const brute = []; let prev = A.sval(co, A.cpoint(X, 0));
    for (let k = 1; k <= 400000; k++) { const t = TAU * k / 400000, v = A.sval(co, A.cpoint(X, t)); if ((v >= 0) !== (prev >= 0)) brute.push(t); prev = v; }
    const got = A.intersectCC(Y, X, 1e-7).pts.map((q) => ({ ...q, t: q.t2 - TAU * Math.floor(q.t2 / TAU) })).sort((a, b) => a.t - b.t);
    ok(brute.length === 2 && brute[1] - brute[0] < 0.06, 'R1: by brute force the ellipse crosses the cone twice, 0.056 rad apart', brute.map((t) => t.toFixed(5)).join(', '));
    ok(got.length === 2 && got.every((q, i) => !q.tangent && Math.abs(q.t - brute[i]) < 2e-5 && A.sdist(co, q.p) < 1e-9 && A.sdist(cy, q.p) < 1e-9), 'R1: curve–curve finds both crossings (phase 2: none), on both surfaces to 1e-9', got.map((q) => q.t.toFixed(6)).join(', '));
  }

  // R2 — a tangent ruling at θ = 0 exactly: the old search dropped a zero found at the end of the period and refused the pair as
  // `tangent`. The cylinder (r 5, along x) and the cone meet in one closed loop.
  {
    const cy = { kind: 'cylinder', o: [-15, -5, 0], x: [0, 0, 1], y: [0, -1, 0], z: [1, 0, 0], r: 5 }, co = { kind: 'cone', o: [-5, -15, -15], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1], a: Math.atan2(1, 2) };
    let res = null; const c = code(() => { res = A.intersectSS(cy, co, 1e-7); });
    const cv = res && res.curves.length === 1 ? res.curves[0] : null;
    let worst = 0; if (cv) for (let i = 0; i < 400; i++) { const q = A.cpoint(cv, TAU * i / 400); worst = Math.max(worst, A.sdist(cy, q), A.sdist(co, q)); }
    ok(c === null && !!cv && cv.kind === 'ssi' && cv.mode === 'loop' && worst < 1e-9 && V3(A.cpoint(cv, 0), A.cpoint(cv, TAU)) < 1e-12, 'R2: a turning ruling at θ = 0: one closed loop on both surfaces (phase 2: refused as tangent)', (c || '') + ' worst ' + worst.toExponential(2));
  }

  // R3 — a touch exactly at the start of a circle's period (pair 798): the base circle of a frustum touches the plane z = −10, and
  // so the hyperbola the plane cuts from the cone, in one point at the circle's t = 0. It must come back as ONE touch at that point.
  {
    const co = { kind: 'cone', o: [-15, -85, 0], x: [0, 0, -1], y: [-1, 0, 0], z: [0, 1, 0], a: Math.atan2(5, 35) }, pl = { kind: 'plane', o: [-15, -10, -10], x: [0, 1, 0], y: [1, 0, 0], n: [0, 0, -1] };
    const hyp = A.intersectSS(pl, co, 1e-7).curves[0], circ = A.circle([-15, -15, 0], [0, 0, -1], [-1, 0, 0], 10), r = A.intersectCC(hyp, circ, 1e-7);
    ok(hyp.kind === 'ssi' && hyp.mode === 'open' && r.pts.length === 1 && r.pts[0].tangent && V3(r.pts[0].p, [-15, -15, -10]) < 1e-9, 'R3: a circle touching a hyperbola at its own t = 0: one touch at (−15, −15, −10)', JSON.stringify(r.pts.map((q) => [q.p, q.tangent])));
    const v = three(() => { const a = box(N.doc.newDoc(), -15, -10, -10, 15, 15, 30); return [a, B.cone(a.doc, { base: [-15, -15, 0], axis: [0, 1, 0], radius: 10, radius2: 15, height: 35 })]; });
    ok(Math.abs(v.subtract + v.intersect - 6750) / 6750 < GATE && Math.abs(v.union + v.intersect - 6750 - frustum(10, 15, 35)) / 6750 < GATE, 'R3: pair 798 (box, frustum touching its face): all three exact, V(A − B) + V(A ∩ B) = V(A), V(A ∪ B) + V(A ∩ B) = V(A) + V(B)', JSON.stringify(v));
  }

  // R4 — an ssi loop at its turning rulings (pair 368: a frustum and a cylinder across it, both mirrored in the plane x = 5, so the loop
  // turns exactly ON that plane). D = B² − A·C lost its last digits there and the square root made 1e-7 mm of it (x − 5 was 3.4e-7
  // at t = 1e-7, where 2.4e-7 is right; a vertex on the turning ruling moved with the last bit of the loop's record). Now the
  // loop leaves the plane in proportion to t, and passes through its turning points exactly.
  {
    const cy = { kind: 'cylinder', o: [5, 10, 5], x: [0, 1, 0], y: [0, 0, -1], z: [-1, 0, 0], r: 10 }, co = { kind: 'cone', o: [5, 5, -25], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], a: Math.atan2(5, 35) };
    const loops = A.intersectSS(cy, co, 1e-7).curves;
    let worst = 0, onPlane = 0;
    for (const c of loops) { const k = (A.cpoint(c, 1e-3)[0] - 5) / 1e-3; onPlane = Math.max(onPlane, Math.abs(A.cpoint(c, 0)[0] - 5), Math.abs(A.cpoint(c, PI)[0] - 5)); for (const t of [1e-8, 1e-7, 1e-6, 1e-5]) worst = Math.max(worst, Math.abs((A.cpoint(c, t)[0] - 5) / t / k - 1)); }
    ok(loops.length === 2 && loops.every((c) => c.mode === 'loop') && onPlane < 1e-12 && worst < 1e-5, 'R4: both loops turn on the mirror plane (to 1e-12) and leave it in proportion to t from t = 1e-8 on (to 1e-5; phase 2: 42 % off at 1e-7)', 'on plane ' + onPlane.toExponential(2) + ', worst ' + worst.toExponential(2));
    // the volume left of the frustum: V(frustum) − ∫∫ over the cylinder's disc of the chord of the cone inside x = 0 … 5, the inner
    // integral in closed form, the outer by 5-point Gauss on 20,000 panels (converged to 1e-11 between 20,000 and 200,000 panels)
    const Fu = (u, r) => (u * Math.sqrt(Math.max(0, r * r - u * u)) + r * r * Math.asin(Math.max(-1, Math.min(1, u / r)))) / 2;
    const inner = (z) => { const r = 5 + (z - 10) / 7, w = Math.sqrt(Math.max(0, 100 - (z - 5) ** 2)), u0 = Math.max(-r, 5 - w), u1 = Math.min(r, 5 + w), c = r > 5 ? Math.sqrt(r * r - 25) : 0; if (u1 <= u0) return 0; let sum = 0; const seg = (a, b, flat) => { if (b > a) sum += flat ? 5 * (b - a) : Fu(b, r) - Fu(a, r); }; seg(u0, Math.min(u1, -c), false); seg(Math.max(u0, -c), Math.min(u1, c), true); seg(Math.max(u0, c), u1, false); return sum; };
    const gx = [-0.906179845938664, -0.538469310105683, 0, 0.538469310105683, 0.906179845938664], gw = [0.236926885056189, 0.478628670499366, 0.568888888888889, 0.478628670499366, 0.236926885056189];
    let cut = 0; for (let i = 0; i < 20000; i++) { const h = 5 / 20000, m = 10 + h * (i + 0.5); for (let k = 0; k < 5; k++) cut += gw[k] * inner(m + gx[k] * h / 2) * h / 2; }
    const want = frustum(5, 10, 35) - cut, mk = () => { const a = B.cone(N.doc.newDoc(), { base: [5, 5, 10], axis: [0, 0, 1], radius: 5, radius2: 10, height: 35 }); return [a, B.cylinder(a.doc, { base: [5, 10, 5], axis: [-1, 0, 0], radius: 10, height: 5 })]; };
    const sub = one(mk, 'subtract'), uni = one(mk, 'union');
    ok(sub.method === 'exact' && rel(sub.volume, want) < GATE, 'R4: pair 368, frustum − cylinder across it: the volume against the quadrature', sub.method + ' ' + (sub.why || '') + ' ' + sub.volume + ' vs ' + want);
    ok(uni.method === 'exact' && Math.abs(uni.volume - sub.volume - 500 * PI) / (500 * PI) < GATE, 'R4: … and V(A ∪ B) − V(A − B) = V(B) = 500 π', uni.method + ' ' + (uni.why || '') + ' ' + (uni.volume - sub.volume));
  }

  // R5 — pairs the phase 2 engine refused as `sliver` because of those 1e-7 mm at a turning ruling (or, 424, at a touch): now exact.
  {
    const v14 = three(() => { const a = B.sphere(N.doc.newDoc(), { center: [-8.386399399023503, 3.5042700497433543, -8.931009087245911], radius: 18.94597202911973 }); return [a, B.cone(a.doc, { base: [-8.806775130797178, -3.4634938649833202, 3.885261984542012], axis: [-0.5511371328080773, 0.2933820091952137, -0.7811369006266898], radius: 12.880437910556793, radius2: 18.739027451723814, height: 9.398200527764857 })]; });
    const VA = 4 / 3 * PI * 18.94597202911973 ** 3, VB = frustum(12.880437910556793, 18.739027451723814, 9.398200527764857);
    ok(Math.abs(v14.subtract + v14.intersect - VA) / VA < GATE && Math.abs(v14.union + v14.intersect - VA - VB) / (VA + VB) < GATE, 'R5: pair 14 (sphere, frustum, generic): all three exact (phase 2: all three sliver), both identities hold', JSON.stringify(v14));
    const v478 = three(() => { const a = B.cone(N.doc.newDoc(), { base: [-5, 0, -10], axis: [1, 0, 0], radius: 15, radius2: 10, height: 40 }); return [a, B.cylinder(a.doc, { base: [5, 10, -10], axis: [0, 0, -1], radius: 5, height: 15 })]; });
    const WA = frustum(15, 10, 40), WB = PI * 25 * 15;
    ok(Math.abs(v478.subtract + v478.intersect - WA) / WA < 1e-14 && Math.abs(v478.union + v478.intersect - WA - WB) / (WA + WB) < 1e-14, 'R5: pair 478 (frustum, cylinder through its wall): both identities to 1e-14 (phase 2: 1.0e-13)', JSON.stringify(v478));
    const r424 = one(() => { const a = B.cone(N.doc.newDoc(), { base: [0, -10, -10], axis: [0, 0, 1], radius: 15, radius2: 10, height: 15 }); return [a, box(a.doc, 10, 0, 10, 25, 30, 20)]; }, 'subtract');
    ok(r424.method === 'exact' && rel(r424.volume, frustum(15, 10, 15)) < GATE, 'R5: pair 424 (a box that does not reach the frustum): A − B = A exactly (phase 2: sliver)', r424.method + ' ' + (r424.why || '') + ' ' + r424.volume);
  }

  // R7 — pair 747: two cylinders across each other, the thin one's axis ON the thick one's surface. Its exact intersection was
  // 4289.085224773836 in phase 2: 6.4e-5 mm³ (1.5e-8 of the volume, fifteen times this gate's tolerance) off the true value, the
  // same 1e-7 mm at the loop's turning rulings as R4. True value: ∫ over z = −5 … 10 of √(400 − (z − 15)²) · (w + min(10, w)) dz,
  // w = √(225 − (z + 5)²) (the chord of the thick cylinder × the chord of the thin one cut at y = 25), by 5-point Gauss on 2 × 2,000
  // panels in u with z = a + (b − a)·sin²(π u / 2) (the square-root ends become smooth; 200, 2,000 and 20,000 panels agree to 1e-14).
  {
    const f = (z) => { const w = Math.sqrt(Math.max(0, 225 - (z + 5) ** 2)); return Math.sqrt(Math.max(0, 400 - (z - 15) ** 2)) * (w + Math.min(10, w)); };
    const gx = [-0.906179845938664, -0.538469310105683, 0, 0.538469310105683, 0.906179845938664], gw = [0.236926885056189, 0.478628670499366, 0.568888888888889, 0.478628670499366, 0.236926885056189];
    const piece = (a, b, n) => { let sum = 0; const h = 1 / n; for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const u = h * (i + 0.5) + gx[k] * h / 2, sn = Math.sin(PI * u / 2), cs = Math.cos(PI * u / 2); sum += gw[k] * h / 2 * f(a + (b - a) * sn * sn) * (b - a) * PI * sn * cs; } return sum; };
    const kink = -5 + Math.sqrt(125), want = piece(-5, kink, 2000) + piece(kink, 10, 2000);
    const mk = () => { const a = cyl(N.doc.newDoc(), 10, 15, -5, 15, 40, [1, 0, 0]); return [a, cyl(a.doc, 10, -15, 15, 20, 40, [0, 1, 0])]; };
    const x = one(mk, 'intersect'), sb = one(mk, 'subtract');
    ok(x.method === 'exact' && rel(x.volume, want) < GATE, 'R7: pair 747, two cylinders across each other: the intersection against the quadrature (phase 2: 1.5e-8 off)', x.method + ' ' + (x.why || '') + ' ' + x.volume + ' vs ' + want + ' rel ' + rel(x.volume, want).toExponential(2));
    ok(sb.method === 'exact' && rel(sb.volume, PI * 225 * 40 - want) < GATE, 'R7: … and A − B = V(A) − that', sb.method + ' ' + (sb.why || '') + ' ' + sb.volume);
  }

  // R6 — a ray against a torus (the quartic's zeros by subdivision): closed-form hits through the middle, one graze where it touches.
  {
    const T = { kind: 'torus', o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], R: 25, r: 10 };
    const h = A.rayHits(T, [-100, 0, 0], [1, 0, 0]), want = [65, 85, 115, 135];
    ok(h.length === 4 && h.every((x, i) => !x.graze && Math.abs(x.t - want[i]) < 1e-11), 'R6: a ray along a diameter of a torus: t = 100 ∓ (R ± r) to 1e-11', h.map((x) => x.t).join(', '));
    const g = A.rayHits(T, [35, 0, -30], [0, 0, 1]), g2 = A.rayHits({ ...T, x: [0, 0, 1], y: [0, -1, 0], z: [1, 0, 0], o: [10, 15, 5] }, [10, -20, 10], [0, 0, 1]);
    ok(g.length === 1 && g[0].graze && Math.abs(g[0].t - 30) < 1e-6 && g2.length === 1 && g2[0].graze, 'R6: a ray touching the outer equator, and one touching the tube from inside the hole: ONE graze each (phase 2: three for the second)', JSON.stringify([g, g2]));
    const s = A.rayHits(T, [3, -50, 4], [0, 1, 0]);
    ok(s.length === 4 && s.every((x) => !x.graze && Math.abs(A.sval(T, [3, -50 + x.t, 4])) < 1e-12), 'R6: a skew ray: four hits, each on the torus to 1e-12', s.map((x) => x.t.toFixed(9)).join(', '));
  }
}

// ------------------------------------------------------------------------------------------------ the table
console.log('\n  part                                 expected            measured            rel. error   time   result');
for (const r of TABLE) console.log('  ' + r.part.padEnd(36) + ' ' + String(r.expected).padEnd(19) + ' ' + String(r.measured).padEnd(19) + ' ' + (r.rel == null ? '—' : r.rel.toExponential(2)).padEnd(12) + ' ' + (r.ms + ' ms').padEnd(8) + (r.pass ? (r.mesh ? 'refused to mesh (as required)' : 'pass') : 'FAIL'));
if (process.argv.includes('--json')) console.log(JSON.stringify(TABLE));
console.log('\nexact: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
