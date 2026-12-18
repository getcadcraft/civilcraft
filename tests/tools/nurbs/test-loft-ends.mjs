#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-loft-ends.mjs — cc-nurbs loft end conditions (lib/nurbs/loftends.js, 0.14 MW.408).
 *   node tools/nurbs/test-loft-ends.mjs
 * Free is byte-for-byte the old loft; normal leaves square to the section (cross derivative parallel to the plane normal at 9
 * points); tangent meets an extruded and a revolved neighbour within 0.05°; curvature reports a smaller curvature difference than
 * tangent; strength 0 is free; the two refusals and the command (options, link, report) are codes.
 */
import * as C from '../../lib/nurbs/curve.js';
import * as F from '../../lib/nurbs/fit.js';
import * as S from '../../lib/nurbs/surface.js';
import * as K from '../../lib/nurbs/construct.js';
import * as V from '../../lib/nurbs/vec.js';
import * as L from '../../lib/nurbs/loftends.js';
import * as N from '../../lib/nurbs/index.js';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x ?? ''); } };
const throwsCode = (f, code) => { try { f(); return false; } catch (e) { return e.code === code; } };
const DEG = 180 / Math.PI;

// 1. free = the old loft, exactly
const c0 = C.circle([0, 0, 0], [0, 0, 1], 20), c1 = C.circle([0, 0, 50], [0, 0, 1], 10), c2 = C.circle([0, 0, 50], [0, 0, 1], 20);
{
  const old = K.loft([c0, c2]).surface;
  const a = L.loftEnds([c0, c2]).surface, b = L.loftEnds([c0, c2], { start: { kind: 'free' }, end: { kind: 'free' } }).surface;
  ok(JSON.stringify(a) === JSON.stringify(old) && JSON.stringify(b) === JSON.stringify(old), 'free = old loft byte for byte');
  const z = L.loftEnds([c0, c1], { start: { kind: 'normal', strength: 0 } }).surface;
  ok(JSON.stringify(z) === JSON.stringify(K.loft([c0, c1]).surface), 'strength 0 = free');
}
// 2. normal: leaves straight up, a bell not a cone
{
  const r = L.loftEnds([c0, c1], { start: { kind: 'normal' } }), s = r.surface;
  let worst = 0, cone = 0;
  const cone0 = K.loft([c0, c1]).surface;
  for (let i = 0; i < 9; i++) {
    const u = (i + 0.5) / 9, d = S.derivs(s, u, 0, 1)[0][1], d2 = S.derivs(cone0, u, 0, 1)[0][1];
    worst = Math.max(worst, V.angle(d, [0, 0, 1]) * DEG); cone = Math.max(cone, V.angle(d2, [0, 0, 1]) * DEG);
  }
  ok(worst < 1e-6, 'normal: cross derivative parallel to the plane normal at 9 points', worst);
  ok(cone > 5, 'the cone really leaves at an angle', cone);
  ok(r.report.start.kind === 'normal' && r.report.end.kind === 'free', 'report names the choice');
  const e = L.loftEnds([c0, c1], { end: { kind: 'normal' } }).surface, de = S.derivs(e, 0.3, 1, 1)[0][1];
  ok(V.angle(de, [0, 0, 1]) * DEG < 1e-6, 'normal at the end runs on in the same sense', de);
  // direction along x tilts the leave
  const t = L.loftEnds([c0, c1], { start: { kind: 'direction', dir: [0, 0, 2] } }).surface, dt = S.derivs(t, 0.3, 0, 1)[0][1];
  ok(V.angle(dt, [0, 0, 1]) * DEG < 1e-6, 'direction: along the typed vector', dt);
  // strength scales the speed, not the direction
  const a1 = S.derivs(L.loftEnds([c0, c1], { start: { kind: 'normal', strength: 1 } }).surface, 0.3, 0, 1)[0][1], a2 = S.derivs(L.loftEnds([c0, c1], { start: { kind: 'normal', strength: 2 } }).surface, 0.3, 0, 1)[0][1];
  ok(Math.abs(V.len(a2) / V.len(a1) - 2) < 1e-9, 'strength 2 doubles the leaving speed', V.len(a2) / V.len(a1));
}
// 3. tangent and curvature: an extruded neighbour, a revolved neighbour
const spl = (z) => F.interpolate([[0, 0, z], [10, 8, z], [25, 3, z], [40, 12, z], [55, 0, z]], 3);
const neighbours = [];
{
  const ext = K.extrude(spl(0), [0, 0, -30]).surface;
  neighbours.push({ name: 'extruded', surf: ext, edge: 'v1', far: spl(40) });
  const prof = F.interpolate([[20, 0, 0], [24, 0, 12], [30, 0, 25], [28, 0, 40]], 3);
  const rev = K.revolve(prof, [0, 0, 0], [0, 0, 1]).surface;
  neighbours.push({ name: 'revolved', surf: rev, edge: 'u1', far: C.circle([0, 0, 80], [0, 0, 1], 15) });
}
for (const nb of neighbours) {
  const sec = S.edgeCurve(nb.surf, nb.edge);
  const t = L.loftEnds([sec, nb.far], { start: { kind: 'tangent', surface: nb.surf, edge: nb.edge } });
  ok(t.report.start.angle < 0.05, nb.name + ': tangent angle under 0.05°', t.report.start.angle);
  ok(t.report.start.gap < 1e-6, nb.name + ': tangent gap', t.report.start.gap);
  const k = L.loftEnds([sec, nb.far], { start: { kind: 'curvature', surface: nb.surf, edge: nb.edge } });
  ok(k.report.start.angle < 0.05, nb.name + ': curvature keeps the angle', k.report.start.angle);
  ok(k.report.start.dk < t.report.start.dk || k.report.start.dk < 1e-9, nb.name + ': curvature difference smaller than tangent (or both zero)', [k.report.start.dk, t.report.start.dk]);
  // at the other end of the loft too
  const e = L.loftEnds([nb.far, sec], { end: { kind: 'tangent', surface: nb.surf, edge: nb.edge } });
  ok(e.report.end.angle < 0.05, nb.name + ': tangent at the end', e.report.end.angle);
  console.log(nb.name, 'tangent', t.report.start.angle.toExponential(2), 'dk', t.report.start.dk.toExponential(2), '| curvature', k.report.start.angle.toExponential(2), 'dk', k.report.start.dk.toExponential(2));
}
// 4. refusals
{
  const bent = F.interpolate([[20, 0, 0], [0, 20, 5], [-20, 0, 0], [0, -20, 8]], 3);
  ok(throwsCode(() => L.loftEnds([bent, c1], { start: { kind: 'normal' } }), 'nurbs.err.loft_end_flat'), 'not flat: refused');
  const nb = neighbours[0];
  ok(throwsCode(() => L.loftEnds([c0, nb.far], { start: { kind: 'tangent', surface: nb.surf, edge: nb.edge } }), 'nurbs.err.loft_end_edge'), 'section not on the edge: refused');
  ok(throwsCode(() => L.loftEnds([c0, c1], { start: { kind: 'sideways' } }), 'nurbs.err.loft_end_kind'), 'unknown kind');
  ok(throwsCode(() => L.loftEnds([c0, c1], { start: { kind: 'normal', strength: -1 } }), 'nurbs.err.loft_end_strength'), 'negative strength');
}
// 5. the command: options, link, report; the old call still works
{
  let d = N.doc.newDoc();
  const add = (g) => { const r = N.doc.add(d, 'curve', g, {}); d = r.doc; return r.id; };
  const a = add(c0), b = add(c1);
  const old = N.tools.run(d, 'surface.loft', { curves: [a, b] });
  ok(old.ids.length === 1 && !old.report.start || old.report.start.kind === 'free', 'old call works');
  const r = N.tools.run(d, 'surface.loft', { curves: [a, b], start: { kind: 'normal' } });
  ok(r.report.start.kind === 'normal', 'command: start normal reported');
  const flat = N.tools.run(d, 'surface.loft', { curves: [a, b], startKind: 'normal', startStrength: 1 });
  ok(flat.report.start.kind === 'normal', 'command: flat panel options');
  // tangent through the document: the link lists the edge
  const nb = neighbours[0];
  let e = N.doc.newDoc();
  const sx = N.doc.add(e, 'surface', nb.surf, {}); e = sx.doc;
  const cc = N.tools.run(e, 'curve.edges', { surfaces: [sx.id] });
  void cc;
  const sec = N.doc.add(e, 'curve', S.edgeCurve(nb.surf, nb.edge), {}); e = sec.doc;
  const far = N.doc.add(e, 'curve', nb.far, {}); e = far.doc;
  const t = N.tools.run(e, 'surface.loft', { curves: [sec.id, far.id], start: { kind: 'tangent', surface: sx.id, edge: nb.edge } });
  ok(t.doc.links.some((l) => l.a === t.ids[0] && l.edgeA === 'v0' && l.b === sx.id && l.edgeB === nb.edge), 'command: continuity linked');
  ok(t.report.start.angle < 0.05, 'command: angle reported', t.report.start.angle);
  ok(JSON.parse(JSON.stringify(t.doc)).links.length === 1, 'doc round-trips');
}
// 6. field (MW.942): the caller says the direction at every point; skins of neighboring pieces then share their edge
{
  const seg = (a, b) => C.polyline([a, b]);
  const lo = [seg([-10, -10, 0], [10, -10, 0]), seg([10, -10, 0], [10, 10, 0])], hi = [seg([-20, -20, 40], [20, -20, 40]), seg([20, -20, 40], [20, 20, 40])];
  const up = { kind: 'field', speed: 60, at: () => [0, 0, 1] };
  const [a, b] = [0, 1].map((i) => L.loftEnds([lo[i], hi[i]], { start: up, params: [0, 1] }).surface);
  ok(V.angle(S.derivs(a, 0.3, 0, 1)[0][1], [0, 0, 1]) * DEG < 1e-6, 'field: leaves along the given direction');
  ok([0, 0.3, 0.7, 1].every((v) => V.dist(S.point(a, 1, v), S.point(b, 0, v)) < 1e-9), 'field: two neighboring pieces meet edge to edge');
  ok(throwsCode(() => L.loftEnds([lo[0], hi[0]], { start: { kind: 'field', speed: 60 } }), 'nurbs.err.loft_end_need'), 'field without a direction: refused');
}
// 7. PartCraft's loft with guide curves (loft-guided.js): the guided corner lies on the face, a guide off a section is refused
{
  const { loftGuided } = await import('../../public_html/assets/apps/partcraft/dev/loft-guided.js');
  const PN = await import('../../public_html/assets/apps/partcraft/dev/nurbs/index.js');
  const sq = (z) => [[-10, -10], [10, -10], [10, 10], [-10, 10]].map((p, i, q) => ({ kind: 'line', a: [...p, z], b: [...q[(i + 1) % 4], z] }));
  const bow = (off) => ({ name: 'Guide', f: (v) => [10 + off + 8 * Math.sin(Math.PI * v), 10, 50 * v], breaks: [] });
  const r = loftGuided(PN, { sections: [sq(0), sq(50)], guides: [bow(0)] });
  ok(r.dev < 1e-4 && r.topo.faces.length === 6 && r.topo.edges.length === 12, 'guided: six faces, twelve edges, within 0.0001 mm of the guide', r.dev);
  const reach = r.topo.edges.map((x) => Math.max(...x.c.cps.filter((_, i) => i % 3 === 0)));
  ok(reach.filter((x) => x > 10.001).length === 1 && Math.abs(Math.max(...reach) - 18) < 0.05, 'guided: one bowed edge, out to x = 18', reach);
  let why = null;
  try { loftGuided(PN, { sections: [sq(0), sq(50)], guides: [bow(1)], names: ['Sketch1', 'Sketch2'] }); } catch (x) { why = x; }
  ok(why && why.code === 'gap' && why.vars.section === 'Sketch1' && why.vars.gap === 1 && why.vars.guide === 'Guide', 'guide 1 mm off: refused with the section and the gap', why && JSON.stringify(why.vars));
}
console.log(fail ? 'FAILED ' + fail + ' (passed ' + pass + ')' : 'ok ' + pass);
process.exit(fail ? 1 : 0);
