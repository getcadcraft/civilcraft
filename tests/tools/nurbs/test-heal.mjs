#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-heal.mjs — cc-nurbs MW.1187: heal exact faces and wires (lib/nurbs/heal.js). Every faulty input is built here from the
 * library's own primitives: a box as loose faces with gaps, a face turned inside out, a loop with a gap, a sliver edge, curves.
 *   node tools/nurbs/test-heal.mjs [--verbose]        ends with "N passed, M failed"
 */
import * as N from '../../lib/nurbs/index.js';
import * as H from '../../lib/nurbs/heal.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const { construct: K, brep: BR, solid: SO } = N;

/** The six faces of a box [a,b,c] as quads (planar patches), each pulled in by `inset` mm on its own plane. */
function boxFaces(a = 100, b = 100, c = 100, inset = 0) {
  const p = (i, j, k) => [a * i, b * j, c * k];
  const q = [
    [p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)],
    [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)],
    [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)],
  ];
  return q.map((c4) => {
    if (inset) { const m = c4.reduce((s, x) => s.map((v, i) => v + x[i] / 4), [0, 0, 0]); c4 = c4.map((x) => x.map((v, i) => v + (Math.abs(m[i] - v) > 1e-9 ? Math.sign(m[i] - v) * inset : 0))); }
    return { surface: K.planarPatch(c4) };
  });
}
const turn = (it) => ({ surface: N.surface.swap(it.surface) });
const V = 100 * 100 * 100;

console.log('== 1. loose faces sewn within a distance');
{
  const f = boxFaces(100, 100, 100, 0.01);
  const a = H.healFaces(f, { join: 0.05 });
  ok(a.ok && a.closed, 'join 0.05: closed', JSON.stringify(a.report));
  ok(a.report.freeBefore > 0 && a.report.freeAfter === 0, 'free edges before > 0, after 0', `${a.report.freeBefore} → ${a.report.freeAfter}`);
  ok(a.report.sewn === a.report.freeBefore, 'sewn counts the edges sewn', String(a.report.sewn));
  ok(a.brep && BR.check(a.brep).ok, 'one solid with valid topology');
  ok(Math.abs(a.report.volumeAfter - V) / V < 1e-3, 'volume is the box\'s', String(a.report.volumeAfter));
  ok(a.report.joinDist === 0.05 && a.report.shellsClosed === 1 && a.report.validBefore === false && a.report.validAfter === true, 'report fields');
  ok(a.method === 'exact' || a.method === 'surface', 'method named', a.method);
  const b = H.healFaces(f, { join: 0.001 });
  ok(b.ok && !b.closed && b.report.sewn === 0 && b.report.freeAfter > 0 && b.brep === null, 'join 0.001: nothing sewn, open, free edges counted', JSON.stringify(b.report).slice(0, 200));
  ok(b.report.freeEdges.length > 0 && b.report.freeEdges[0].a.length === 3, 'free edges listed with their points');
  const five = H.healFaces(f.slice(0, 5), { join: 0.05 });
  ok(five.ok && !five.closed && five.items.length === 5 && five.report.freeEdges.length > 0, 'five faces: one open shell, no face made up', String(five.report.freeAfter));
}
console.log('== 2. faces and shells turned');
{
  const f = boxFaces();
  const a = H.healFaces(f.map((x, i) => (i === 3 ? turn(x) : x)), { join: 0.05 });
  ok(a.ok && a.closed && a.report.facesTurned === 1 && a.report.shellsTurned === 0, 'one face turned', JSON.stringify(a.report).slice(0, 220));
  ok(near(a.report.volumeAfter, V, 1e-6) && a.brep && BR.check(a.brep).ok, 'valid, the box\'s volume');
  const w = H.healFaces(f.map(turn), { join: 0.05 });
  ok(w.ok && w.closed && w.report.shellsTurned === 1 && w.report.facesTurned === 0, 'whole body inside out: shellsTurned 1', JSON.stringify(w.report).slice(0, 220));
  ok(near(w.report.volumeAfter, V, 1e-6), 'its volume is positive');
}
console.log('== 3. edge loops closed and turned');
{
  const sq = (g, rev) => {
    const pts = [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]];
    const L = pts.map((p, i) => [p, pts[(i + 1) % 4]]);
    L[3] = [pts[3], [0, g, 0]];   // the last edge stops short: a gap
    return rev ? L.slice().reverse().map(([a, b]) => [b, a]) : L;
  };
  const surface = K.planarPatch([[-10, -10, 0], [110, -10, 0], [110, 110, 0], [-10, 110, 0]]);
  const a = H.healFaces([{ surface, outline: sq(0.01) }], { join: 0.05 });
  ok(a.ok && a.report.loopsClosed === 1, 'a 0.01 gap in the outline: loopsClosed 1', JSON.stringify(a.report).slice(0, 160));
  ok(a.items[0].trim && a.items[0].trim.outer.length === 4, 'the face has a four-point outline');
  const down = H.healFaces([{ surface, outline: sq(0.01, true) }], { join: 0.05 });
  ok(down.ok && down.items[0].trim, 'reversed pieces with a gap still make the face');
  const flat = [[0, 0, 0], [0, 100, 0], [100, 100, 0], [100, 0, 0]].map((p, i, a2) => [p, a2[(i + 1) % 4]]);
  const r = H.healFaces([{ surface, outline: flat }], { join: 0.05 });
  ok(r.ok && r.report.loopsTurned === 1, 'a loop that runs the wrong way: loopsTurned 1', JSON.stringify(r.report).slice(0, 160));
  const wide = H.healFaces([{ surface, outline: sq(1) }], { join: 0.05 });
  ok(wide.ok && wide.report.loopsClosed === 0 && wide.report.openLoops === 1, 'a 1 mm gap stays open and is reported');
}
console.log('== 4. an edge under the sliver size');
{
  const ring = [[0, 0], [100, 0], [100, 50], [100, 50.0005], [0, 100]];
  const H0 = 20, top = (p) => [p[0], p[1], H0], bot = (p) => [p[0], p[1], 0];
  const hull = (pts, z) => {
    const s = K.planarPatch([[-1, -1, z], [101, -1, z], [101, 101, z], [-1, 101, z]]);
    return { surface: s, trim: N.trim.addLoop(s, null, pts.map((p) => [(p[0] + 1) / 102, (p[1] + 1) / 102])) };
  };
  const faces = [hull(ring, 0), hull(ring, H0)];
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; faces.push({ surface: K.planarPatch([bot(a), bot(b), top(b), top(a)]) }); }
  const before = H.healFaces(faces, { join: 0.0001 });
  ok(!before.ok && before.code === 'invalid' && before.items === faces, 'without sliver removal the faces give no valid topology (refused, input untouched)', JSON.stringify(before.report).slice(0, 200));
  const a = H.healFaces(faces, { join: 0.05, sliver: 0.01 });
  ok(a.ok && a.closed && a.report.smallEdges >= 1 && a.report.facesDropped === 1, 'sliver 0.01: the tiny edge is removed with its face', JSON.stringify(a.report).slice(0, 240));
  ok(a.brep && BR.check(a.brep).ok && a.items.length === 6, 'the faces still meet, the check passes', String(a.items && a.items.length));
  ok(near(a.report.volumeAfter, a.report.volumeBefore, 1e-3), 'volume unchanged within the sliver');
}
console.log('== 5. curves on their own');
{
  const L = [[[0, 0, 0], [100, 0, 0]], [[100.01, 0, 0], [100, 100, 0]], [[100, 100.01, 0], [0, 100, 0]], [[0, 0.01, 0], [0, 100.01, 0]]];
  const a = H.healWires(L, { join: 0.05 })   // the last line runs the other way round;
  ok(a.loops.length === 1 && a.open.length === 0, 'one closed loop');
  ok(a.report.joined === 4 && a.report.reversed === 1 && a.report.closed === 1, 'joined 4, reversed 1', JSON.stringify(a.report));
  const gap = [[[0, 0, 0], [100, 0, 0]], [[100, 0, 0], [100, 100, 0]], [[100, 100, 0], [0, 100, 0]], [[0, 100, 0], [0, 1, 0]]];
  const b = H.healWires(gap, { join: 0.05 });
  ok(b.loops.length === 0 && b.open.length === 1 && b.report.gaps.length === 1, 'a 1 mm gap: open');
  ok(near(b.report.gaps[0].dist, 1, 1e-9) && b.report.gaps[0].a.length === 3 && b.report.gaps[0].b.length === 3, 'the gap and its two ends are in the report');
}
console.log('== 6. refusals and sound bodies');
{
  const f = boxFaces();
  const r = H.healFaces(f, { join: 5 });
  ok(!r.ok && r.code === 'join' && r.items === f, 'join over the limit: code join, input untouched');
  ok(!H.healFaces(f, { join: -1 }).ok, 'a bad figure is refused');
  const d0 = SO.box({ items: [], links: [] }, { size: [100, 100, 100] });
  const its = SO.facesOf(d0.doc, d0.id).map((i) => ({ surface: i.surface }));
  const top = SO.topologyOf(d0.doc, d0.id);
  const sound = H.healFaces(its, { join: 0.05, brep: top });
  const r0 = sound.report;
  ok(sound.ok && sound.closed && r0.loopsClosed + r0.loopsTurned + r0.facesTurned + r0.shellsTurned + r0.smallEdges + r0.sewn + r0.shellsClosed === 0, 'a valid body: every count 0', JSON.stringify(r0).slice(0, 200));
  ok(sound.items === its && sound.brep === top && sound.method === 'exact', 'returned as it came, method exact');
  ok(r0.validBefore && r0.validAfter && near(r0.volumeBefore, V, 1e-3), 'valid before and after');
  const cy = SO.cylinder({ items: [], links: [] }, { radius: 20, height: 50 });
  const cr = H.healSolid(cy.doc, cy.id, { join: null, sliver: 0.01 });
  ok(cr.ok && cr.changed === false && cr.report.smallEdges + cr.report.facesDropped + cr.report.sewn + cr.report.facesTurned === 0 && cr.method === 'exact', 'a sound cylinder (curved faces, trimmed caps) with sliver 0.01: returned as it came, every count 0', JSON.stringify(cr.report).slice(0, 120));
  const hs = H.healSolid(d0.doc, d0.id, { join: 0.05 });
  ok(hs.ok && hs.changed === false && hs.doc === d0.doc, 'healSolid of a sound solid: the doc untouched');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
