#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part13-sketch.mjs — 0.13 ORS4.22 (session part-13): more ways to draw rectangles, circles, polygons and slots, the
 * midpoint line, sketch chamfers and endless construction lines (sketch-shapes.js). Answers are checked against closed forms,
 * the solver must accept each shape with no conflict or redundant relation and keep it where it was drawn, and the closed
 * shapes are extruded on the mesh kernel.
 *   node tools/partcraft-test/test-part13-sketch.mjs [--verbose]     (or runPart13SketchTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runPart13SketchTests({ ok, section, M = null }) {
  const S = await import(DEV + 'sketch.js');
  const SH = await import(DEV + 'sketch-shapes.js');
  const T = await import(DEV + 'sketch-tools.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  const P = await import(DEV + 'part.js');
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message || String(e); } };
  const PI = Math.PI;
  const clean = (sk) => { const r = solveSketch(sk); return r.ok && !r.conflicts.length && !r.redundant.length ? r : null; };
  const area = (sk, n = 1440) => { const pr = S.profile(sk, n); return pr.error ? NaN : Math.abs(S.loopArea(pr.loops[0])); };
  const loops = (sk) => { const pr = S.profile(sk, 360); return pr.error ? -1 : pr.loops.length; };
  const ofType = (sk, type) => sk.entities.filter((e) => e.type === type && !e.construction);
  const unmoved = (sk, before) => sk.entities.every((e) => e.type !== 'point' || !before[e.id] || dist(before[e.id], [e.x, e.y]) < 1e-9);
  const snap = (sk) => Object.fromEntries(sk.entities.filter((e) => e.type === 'point').map((e) => [e.id, [e.x, e.y]]));

  section('ORS4.22: rectangles (centre, three points, rounded)');
  {
    const sk = S.newSketch(), r = SH.addCenterRect(sk, [10, 5], [40, 25]);
    const before = snap(sk), sol = clean(sk);
    ok(sol && unmoved(sk, before), 'centre rectangle: the solver takes it as drawn, nothing conflicts');
    ok(near(area(sk), 60 * 40, 1e-6), 'centre (10, 5) to corner (40, 25) is 60 × 40 (area ' + area(sk) + ')');
    S.addConstraint(sk, 'coincident', [r.centre, S.ORIGIN]);
    clean(sk);
    const xs = ofType(sk, 'line').flatMap((l) => [S.pointXY(sk, l.p1)[0], S.pointXY(sk, l.p2)[0]]);
    ok(near(Math.min(...xs), -30, 1e-7) && near(Math.max(...xs), 30, 1e-7), 'its centre point drives it: moved onto the origin it stays symmetric (−30 … 30)');
    ok(throws(() => SH.addCenterRect(S.newSketch(), [0, 0], [5, 0])) !== null, 'a flat centre rectangle is refused in words');
  }
  {
    const sk = S.newSketch(), a = [0, 0], b = [30 * Math.cos(PI / 6), 30 * Math.sin(PI / 6)];
    SH.add3PointRect(sk, a, b, [-5, 20]);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'three-point rectangle at 30°: taken as drawn');
    const h = Math.abs(-5 * -Math.sin(PI / 6) + 20 * Math.cos(PI / 6));
    ok(near(area(sk), 30 * h, 1e-6), 'its area is the side × the third point\'s distance from it (' + (30 * h).toFixed(6) + ')');
    const l = ofType(sk, 'line'), dir = (e) => { const p = S.pointXY(sk, e.p1), q = S.pointXY(sk, e.p2); return Math.atan2(q[1] - p[1], q[0] - p[0]); };
    ok(near(Math.abs(Math.sin(dir(l[0]) - dir(l[1]))), 1, 1e-12), 'its sides meet at right angles');
    ok(clean(sk).dof === 5, 'five freedoms left: where, which way, width, height');
  }
  {
    const sk = S.newSketch(), r = SH.addRoundedRect(sk, [0, 0], [50, 30], 5);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'rounded rectangle: taken as drawn');
    ok(near(area(sk, 5760), 50 * 30 - (4 - PI) * 25, 1e-3), 'area = w·h − (4 − π)·r² (' + area(sk, 5760).toFixed(4) + ')');
    ok(sk.constraints.filter((k) => k.type === 'radius').length === 1 && sk.constraints.filter((k) => k.type === 'equal').length === 3, 'one radius drives all four corners (three Equal)');
    const rad = sk.constraints.find((k) => k.type === 'radius'); rad.value = 8; clean(sk);
    ok(r.arcs.every((id) => near(S.radiusOf(sk, S.byId(sk, id)), 8, 1e-7)), 'changing that radius to 8 changes every corner');
    ok(throws(() => SH.addRoundedRect(S.newSketch(), [0, 0], [20, 10], 5)) !== null, 'a radius of half the short side is refused');
  }

  section('ORS4.22: circles (two points, three points, tangent to three)');
  {
    const g = SH.circle2P([2, 3], [12, 3]);
    ok(near(g.c[0], 7) && near(g.c[1], 3) && near(g.r, 5), 'two points are a diameter');
    const g3 = SH.circle3P([0, 0], [10, 0], [0, 10]);
    ok(near(g3.c[0], 5) && near(g3.c[1], 5) && near(g3.r, Math.SQRT2 * 5, 1e-12), 'three points: the circle through them');
    ok(SH.circle3P([0, 0], [1, 1], [2, 2]) === null, 'three points in a line: no circle');
    const big = SH.circle3P([1e6, 1e6], [1e6 + 3, 1e6], [1e6, 1e6 + 4]);
    ok(near(big.r, 2.5, 1e-9), 'three points a million units from the origin keep 15 digits (r = 2.5 ± 1e-9)');
  }
  {
    // a 3-4-5 triangle: its incircle has r = 1, centre (1, 1)
    const sk = S.newSketch();
    const a = S.addLine(sk, [0, 0], [4, 0]), b = S.addLine(sk, [4, 0], [0, 3]), c = S.addLine(sk, [0, 3], [0, 0]);
    const picks = [{ id: a.id, at: [1, 0] }, { id: b.id, at: [2.2, 1.4] }, { id: c.id, at: [0, 1] }];
    const g = SH.tangentCircle(sk, picks);
    ok(g && near(g.c[0], 1, 1e-10) && near(g.c[1], 1, 1e-10) && near(g.r, 1, 1e-10), 'tangent to three sides of a 3-4-5 triangle, clicked inside: the incircle (1, 1), r 1');
    const g2 = SH.tangentCircle(sk, [{ id: a.id, at: [3.2, 0] }, { id: b.id, at: [4.9, -0.67] }, { id: c.id, at: [0, -3.1] }]);
    ok(g2 && near(g2.c[0], 3, 1e-9) && near(g2.c[1], -3, 1e-9) && near(g2.r, 3, 1e-9), 'clicked below the 4-long side: the excircle there, (3, −3), r 3');
    SH.addTangentCircle(sk, picks);
    ok(clean(sk), 'its three tangent relations solve cleanly');
  }
  {
    const sk = S.newSketch();
    const c1 = S.addCircle(sk, [0, 0], 10), c2 = S.addCircle(sk, [30, 0], 10), l = S.addLine(sk, [-20, -10], [50, -10]);
    const g = SH.tangentCircle(sk, [{ id: c1.id, at: [7, 7] }, { id: c2.id, at: [23, 7] }, { id: l.id, at: [15, -10] }]);
    ok(g && near(g.c[0], 15, 1e-9) && near(Math.hypot(g.c[0], g.c[1]), 10 + g.r, 1e-9) && near(g.c[1] + 10, g.r, 1e-9), 'tangent to two circles and a line: touches each (centre on x = 15)');
  }

  section('ORS4.22: polygons (on a side, around a circle)');
  {
    const sk = S.newSketch(), r = SH.addPolygonOnEdge(sk, [0, 0], [10, 0], 6);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'hexagon on a side: taken as drawn');
    ok(near(area(sk), 3 * Math.sqrt(3) / 2 * 100, 1e-7), 'area of a hexagon of side 10 (' + area(sk).toFixed(6) + ')');
    const l0 = S.byId(sk, r.lines[0]);
    ok(dist(S.pointXY(sk, l0.p1), [0, 0]) < 1e-12 && dist(S.pointXY(sk, l0.p2), [10, 0]) < 1e-9, 'its first side is exactly the one drawn');
    ok(ofType(sk, 'line').every((e) => S.pointXY(sk, e.p1)[1] >= -1e-9), 'and it lies on the left of that side');
  }
  {
    const sk = S.newSketch(), r = SH.addPolygonAround(sk, [0, 0], [0, 10], 6);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'hexagon around a circle: taken as drawn');
    ok(near(area(sk), 6 * 100 * Math.tan(PI / 6), 1e-7), 'area = n·a²·tan(π/n) for apothem a = 10');
    ok(clean(sk).dof === 4, 'four freedoms left: centre, size, turn');
    const circ = S.byId(sk, r.circle);
    ok(circ.construction && near(circ.r, 10), 'the circle is construction, radius = the apothem');
  }

  section('ORS4.22: slots (overall, from the middle, along an arc)');
  {
    const sk = S.newSketch(); SH.addSlotOverall(sk, [0, 0], [40, 0], 10);
    ok(clean(sk), 'overall slot: solves cleanly');
    const xs = sk.entities.filter((e) => e.type === 'point').map((e) => e.x);
    const pr = S.profile(sk, 2880), pts = pr.loops[0];
    ok(near(Math.min(...pts.map((p) => p[0])), 0, 1e-6) && near(Math.max(...pts.map((p) => p[0])), 40, 1e-6), 'tips at 0 and 40 (overall length 40)');
    ok(near(area(sk, 5760), 30 * 10 + PI * 25, 1e-3), 'area = (L − w)·w + π·(w/2)²');
    ok(xs.length && throws(() => SH.addSlotOverall(S.newSketch(), [0, 0], [8, 0], 10)) !== null, 'shorter than its width: refused');
  }
  {
    const sk = S.newSketch(), r = SH.addSlotFromCentre(sk, [5, 5], [20, 5], 6);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'slot from its middle: taken as drawn');
    ok(near(S.byId(sk, r.middle).x, 5) && near(S.pointXY(sk, r.centres[0])[0], -10, 1e-12), 'the other centre mirrors the clicked one about the middle');
    ok(loops(sk) === 1, 'one closed profile (the construction axis is left out)');
  }
  {
    const sk = S.newSketch(), r = SH.addArcSlot(sk, [0, 0], [20, 0], [0, 20], 4, true);
    const before = snap(sk), sol = clean(sk);
    ok(sol && unmoved(sk, before), 'arc slot, a quarter turn of radius 20, width 4: taken as drawn');
    ok(near(area(sk, 5760), PI / 4 * (22 * 22 - 18 * 18) + PI * 4, 1e-2), 'area = the ring piece + one whole end circle (' + area(sk, 5760).toFixed(4) + ')');
    ok(sol.dof === 6, 'six freedoms: centre, radius, width, start and end angle');
    const sk2 = S.newSketch(); SH.addArcSlot(sk2, [0, 0], [20, 0], [0, 20], 4, false);
    ok(near(area(sk2, 5760), 3 * PI / 4 * (22 * 22 - 18 * 18) + PI * 4, 2e-2), 'drawn the other way round it takes the other three quarters');
    ok(throws(() => SH.addArcSlot(S.newSketch(), [0, 0], [20, 0], [20, 1], 4)) !== null, 'ends closer than the width: refused');
    ok(r.caps.length === 2, 'two half-circle ends');
  }

  section('ORS4.22: midpoint line and sketch chamfers');
  {
    const sk = S.newSketch(), r = SH.addMidLine(sk, [3, 4], [13, 4]);
    ok(clean(sk) && near(S.pointXY(sk, r.p1)[0], -7) && near(S.byId(sk, r.middle).x, 3), 'midpoint line: from (−7, 4) to (13, 4), its middle point kept by a Midpoint relation');
  }
  const square = () => { const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [20, 10]); return { sk, corner: S.byId(sk, r.lines[1]).p1, lines: r.lines }; };
  {
    const { sk, corner } = square();
    SH.chamferCorner(sk, corner, 3, 3);
    const before = snap(sk);
    ok(clean(sk) && unmoved(sk, before), 'equal-distance chamfer: solves as drawn');
    ok(near(area(sk), 200 - 4.5, 1e-9), 'cuts a 3 × 3 triangle off (area 195.5)');
  }
  {
    const { sk, corner, lines } = square();
    SH.chamferCorner(sk, corner, 2, 5, lines[0]);
    ok(near(area(sk), 200 - 5, 1e-9), 'two distances: 2 along the bottom side, 5 up the right side (area 195)');
    const cut = sk.entities[sk.entities.length - 1];
    ok(near(dist(S.pointXY(sk, cut.p1), S.pointXY(sk, cut.p2)), Math.hypot(2, 5), 1e-12), 'the chamfer line is √29 long');
  }
  {
    const { sk, corner, lines } = square();
    SH.chamferAngle(sk, corner, 4, 30, lines[0]);
    const d2 = 4 * Math.tan(PI / 6);
    ok(near(area(sk), 200 - 4 * d2 / 2, 1e-9), 'distance 4 and 30° on a right angle: the other side is 4·tan 30°');
    ok(throws(() => { const q = square(); SH.chamferAngle(q.sk, q.corner, 4, 95); }) !== null, 'an angle that cannot close the corner is refused');
    ok(throws(() => { const q = square(); SH.chamferCorner(q.sk, q.corner, 25, 2); }) !== null, 'a distance longer than the side is refused');
  }

  section('ORS4.22: endless construction lines');
  {
    const sk = S.newSketch(), l = SH.addXLine(sk, [2, 3], [1, 1]);
    const e = S.byId(sk, l.id);
    ok(e.construction && e.endless, 'an endless line is construction, marked endless');
    ok(loops(sk) === 0 || S.profile(sk).error, 'it makes no profile');
    const seg = SH.clipEndless([2, 3], [3, 4], [-10, -10, 10, 10]);
    ok(seg && near(seg[0][0], -10) && near(seg[0][1], -9) && near(seg[1][0], 9) && near(seg[1][1], 10), 'clipped to a view box: from edge to edge');
    ok(SH.clipEndless([0, 20], [1, 20], [-10, -10, 10, 10]) === null, 'a line that misses the view is not drawn');
    const sk2 = S.newSketch();
    const a = S.addLine(sk2, [0, 0], [10, 0]), b = S.addLine(sk2, [0, 0], [0, 10]);
    const bi = SH.bisector(sk2, a.id, b.id, [5, 5]);
    ok(near(bi.dir[0], Math.SQRT1_2, 1e-12) && near(bi.dir[1], Math.SQRT1_2, 1e-12) && near(bi.p[0], 0) && near(bi.p[1], 0), 'bisector of two perpendicular lines toward (5, 5): 45° through the corner');
    const bi2 = SH.bisector(sk2, a.id, b.id, [5, -5]);
    ok(near(Math.abs(bi2.dir[0]), Math.SQRT1_2, 1e-12) && bi2.dir[0] * bi2.dir[1] < 0, 'toward (5, −5): the other bisector');
    const c = S.addCircle(sk2, [0, 0], 5);
    const tg = SH.tangentAt(sk2, c.id, [10, 0]);
    ok(near(tg.p[0], 5) && near(Math.abs(tg.dir[1]), 1), 'tangent of a circle at the pick nearest (10, 0): vertical through (5, 0)');
    const x = SH.addXLine(sk2, tg.p, tg.dir);
    S.addConstraint(sk2, 'tangent', [x.id, c.id]);
    ok(clean(sk2), 'with its tangent relation it solves cleanly');
    const part = P.newPart(); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = sk;
    ok(P.uses013(part) && P.fileVersion(part) === 8, 'a part with an endless line saves as version 8 (0.12.1 would draw it as a short line)');
  }
  {
    const sk3 = S.newSketch(); SH.addRoundedRect(sk3, [0, 0], [20, 10], 2); SH.addArcSlot(sk3, [40, 0], [50, 0], [40, 10], 2);
    const part3 = P.newPart(); P.addFeature(part3, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = sk3;
    ok(!P.uses013(part3), 'the new shapes alone are plain lines and arcs: no newer file version needed');
  }
  // ------------------------------------------------------------------------------------------------ ORS4.23
  const E = await import(DEV + 'sketch-edit.js');
  section('ORS4.23: move, copy, rotate and scale by typed values');
  {
    const sk = S.newSketch(), r = S.addRect(sk, [0, 0], [20, 10]);
    S.addConstraint(sk, 'distance', [r.lines[0]], 20);
    const out = E.transform(sk, r.lines, { move: [5, -3] });
    ok(clean(sk) && near(area(sk), 200, 1e-9) && near(Math.min(...sk.entities.filter((e) => e.type === 'point').map((e) => e.x)), 5, 1e-12), 'move by (5, −3): same rectangle, now from x = 5');
    ok(out.dropped === 0, 'its own relations go with it (nothing dropped)');
    const out2 = E.transform(sk, r.lines, { rotate: 90, about: [5, -3] });
    const hv = sk.constraints.filter((k) => k.type === 'horizontal' || k.type === 'vertical');
    ok(clean(sk) && near(area(sk), 200, 1e-9) && hv.length === 4 && out2.dropped === 0, 'a quarter turn swaps Horizontal and Vertical and keeps them (it still solves)');
    const xs = sk.entities.filter((e) => e.type === 'point').map((e) => e.x);
    ok(near(Math.max(...xs) - Math.min(...xs), 10, 1e-9), 'and it now stands 10 wide');
    const out3 = E.transform(sk, r.lines, { rotate: 30 });
    ok(clean(sk) && near(area(sk), 200, 1e-9) && out3.dropped === 4, 'turned 30°: the four Horizontal / Vertical relations cannot hold and are dropped (4), the area stays');
    E.transform(sk, r.lines, { scale: 2.5 });
    const dim = sk.constraints.find((k) => k.type === 'distance');
    ok(clean(sk) && near(area(sk), 200 * 6.25, 1e-7) && near(dim.value, 50, 1e-12), 'scaled 2.5: area × 6.25 and its 20 dimension becomes 50');
  }
  {
    const sk = S.newSketch(), c = S.addCircle(sk, [0, 0], 5), l = S.addLine(sk, [10, 0], [20, 0]);
    S.addConstraint(sk, 'radius', [c.id], 5);
    const before = sk.entities.length;
    const out = E.transform(sk, [c.id], { move: [30, 0], copy: true });
    const circles = sk.entities.filter((e) => e.type === 'circle');
    ok(circles.length === 2 && near(S.pointXY(sk, circles[1].c)[0], 30) && near(S.pointXY(sk, circles[0].c)[0], 0) && sk.entities.length > before && out.made.length, 'copy moved by (30, 0): the original stays, the copy is at x = 30');
    ok(sk.constraints.filter((k) => k.type === 'radius').length === 2 && clean(sk), 'the copy carries its own radius dimension');
    S.addConstraint(sk, 'coincident', [l.p1, c.id]);
    const out2 = E.transform(sk, [l.id], { move: [0, 5] });
    ok(out2.dropped === 1, 'moving a line held onto a circle drops that one relation (it would pull it back)');
    ok(throws(() => E.transform(sk, [], { move: [1, 0] })) !== null && throws(() => E.transform(sk, [c.id], { scale: 0 })) !== null, 'nothing selected or a scale of 0: refused in words');
  }
  section('ORS4.23: split, divide, chain, open ends, tie ends');
  {
    const sk = S.newSketch(), l = S.addLine(sk, [0, 0], [10, 0]); S.addConstraint(sk, 'horizontal', [l.id]); S.addConstraint(sk, 'distance', [l.id], 10);
    const r = E.splitAt(sk, l.id, [4, 1]);
    const [a, b] = r.made.map((id) => S.byId(sk, id));
    ok(near(S.pointXY(sk, a.p2)[0], 4) && near(S.pointXY(sk, b.p1)[0], 4) && r.dropped === 1, 'split a line at (4, 1): pieces 0-4 and 4-10, its length dimension dropped (1)');
    ok(clean(sk) && sk.constraints.some((k) => k.type === 'parallel'), 'the pieces stay joined and in line (Parallel through their shared end), and solve');
    const arc = S.addArc(sk, [0, 20], [10, 20], [-10, 20]);
    const ra = E.splitAt(sk, arc.id, [0, 35]);
    const [p, q] = ra.made.map((id) => S.byId(sk, id));
    ok(near(S.pointXY(sk, p.e)[0], 0, 1e-9) && near(S.pointXY(sk, p.e)[1], 30, 1e-9) && q.c === p.c && clean(sk), 'split a half circle at the top: two quarter arcs on the same center');
    ok(throws(() => E.splitAt(sk, l.id, [-1, 0])) !== null, 'a split past an end is refused');
  }
  {
    const sk = S.newSketch(), l = S.addLine(sk, [0, 0], [12, 0]), c = S.addCircle(sk, [30, 0], 5);
    const r = E.divide(sk, l.id, 4), rc = E.divide(sk, c.id, 6);
    ok(r.made.length === 3 && r.made.map((id) => S.byId(sk, id).x).join(',') === '3,6,9', 'divide a 12 line in 4: points at 3, 6, 9');
    ok(rc.made.length === 6 && clean(sk), 'divide a circle in 6: six points held on it, solves');
  }
  {
    const sk = S.newSketch();
    const a = S.addLine(sk, [0, 0], [10, 0]), b = S.addLine(sk, [10, 0], [10, 10]), c = S.addLine(sk, [10, 10], [0.0004, 10.0003]);
    S.addLine(sk, [50, 50], [60, 50]);
    ok(E.selectChain(sk, [b.id]).filter((id) => [a.id, b.id, c.id].includes(id)).length === 3 && E.selectChain(sk, [b.id]).length === 3, 'select chain from the middle line: the three joined lines, not the one apart');
    const chk = E.profileCheck(sk);
    ok(chk.loose.length === 4 && chk.branches.length === 0, 'profile check: four open ends (two of the open chain, two of the lone line)');
    const t1 = E.tieEnds(sk, 0.001);
    ok(t1.tied === 0, 'ties nothing within 0.001 (the gap is 0.0005)');
    const sk2 = S.newSketch();
    S.addLine(sk2, [0, 0], [10, 0]); S.addLine(sk2, [10.0005, 0], [10, 10]); S.addLine(sk2, [10, 10], [0, 10]); S.addLine(sk2, [0, 10], [0, 0.0004]);
    ok(S.profile(sk2).error, 'four lines with two tiny gaps make no profile');
    const t3 = E.tieEnds(sk2, 0.01);
    ok(t3.tied === 2 && clean(sk2) && !S.profile(sk2).error && E.profileCheck(sk2).loose.length === 0, 'tie ends within 0.01: two pairs joined, the solver closes them, a profile again');
    const sk3 = S.newSketch(); S.addLine(sk3, [0, 0], [10, 0]); S.addLine(sk3, [10, 0], [10, 10]); S.addLine(sk3, [10, 0], [20, 0]);
    ok(E.profileCheck(sk3).branches.length === 1 && E.profileCheck(sk3).branches[0].n === 3, 'three ends at one place: one branch, named');
  }
  section('ORS4.23: relations for geometry that came without any');
  {
    const sk = S.newSketch();   // as a DXF arrives: separate points, no relations, one line a hair off level
    S.addLine(sk, [0, 0], [20, 0.00001]); S.addLine(sk, [20, 0.00001], [20, 10]);
    S.addArc(sk, [10, 10], [20, 10], [0, 10]);
    S.addLine(sk, [0, 10], [0, 0]);
    const found = E.missingRelations(sk);
    const n = (type) => found.filter((f) => f.type === type).length;
    ok(n('coincident') === 4 && n('horizontal') === 1 && n('vertical') === 2 && n('tangent') === 2, `found ${n('coincident')} coincident, ${n('horizontal')} horizontal, ${n('vertical')} vertical, ${n('tangent')} tangent (4, 1, 2, 2)`);
    const added = E.addRelations(sk, found);
    ok(added.skipped === 0 && clean(sk) && !S.profile(sk).error, 'added as one step they solve cleanly and close the profile');
    ok(E.missingRelations(sk).length === 0, 'asked again: nothing more to add');
  }
  {
    const sk = S.newSketch();
    const a = S.addLine(sk, [0, 0], [10, 0.2]), b = S.addLine(sk, [0, 5], [10, 5.1]), v = S.addLine(sk, [20, 0], [20.3, 10]);
    const c1 = S.addCircle(sk, [50, 0], 5), c2 = S.addCircle(sk, [50.1, 0], 3), c3 = S.addCircle(sk, [58, 0], 3.05), p = S.addPoint(sk, 5, 0.1);
    ok(E.fitRelation(sk, [a.id]) === 'horizontal' && E.fitRelation(sk, [v.id]) === 'vertical', 'one line: horizontal or vertical, whichever is nearer');
    ok(E.fitRelation(sk, [a.id, b.id]) === 'parallel' && E.fitRelation(sk, [a.id, v.id]) === 'perpendicular', 'two lines: parallel or perpendicular');
    ok(E.fitRelation(sk, [c1.id, c2.id]) === 'concentric' && E.fitRelation(sk, [c1.id, c3.id]) === 'tangent', 'two circles: concentric when the centers nearly meet, tangent when they nearly touch');
    ok(E.fitRelation(sk, [p, a.id]) === 'midpoint', 'a point near the middle of a line: midpoint');
  }

  // ------------------------------------------------------------------------------------------------ ORS4.24
  const FR = await import(DEV + 'sketch-from.js');
  const SPL = await import(DEV + 'sketch-spline.js');
  section('ORS4.23: trim by dragging across pieces');
  {
    const ED2 = await import(DEV + 'sketch-edit.js');
    const sk = S.newSketch();
    S.addLine(sk, [0, 0], [30, 0]); S.addLine(sk, [10, -10], [10, 10]); S.addLine(sk, [20, -10], [20, 10]);
    const stroke = [[4, -3], [15, 3], [26, -3]];
    const hits = ED2.strokeCrossings(sk, stroke);
    ok(hits.length === 4, 'a zigzag stroke across a # of lines crosses four pieces (' + hits.length + ')');
    const r = ED2.trimAlong(sk, stroke);
    const L = ofType(sk, 'line').map((l) => [S.pointXY(sk, l.p1), S.pointXY(sk, l.p2)]);
    const horiz = L.filter(([a, b]) => near(a[1], 0, 1e-9) && near(b[1], 0, 1e-9));
    const vert = L.filter(([a, b]) => near(a[0], b[0], 1e-9));
    ok(r.trimmed === 4 && horiz.length === 1 && near(Math.min(horiz[0][0][0], horiz[0][1][0]), 10, 1e-9) && near(Math.max(horiz[0][0][0], horiz[0][1][0]), 20, 1e-9),
      'all four go in one change: the horizontal line keeps only 10…20');
    ok(vert.length === 2 && vert.every(([a, b]) => near(Math.max(a[1], b[1]), 0, 1e-9) && near(Math.min(a[1], b[1]), -10, 1e-9)), 'the two upright lines keep their lower halves (−10…0)');
    ok(throws(() => ED2.trimAlong(sk, [[100, 100], [110, 110]])) !== null, 'a stroke that crosses nothing says so and changes nothing');
    const sk2 = S.newSketch(); S.addCircle(sk2, [0, 0], 10); S.addLine(sk2, [-20, 0], [20, 0]);
    const r2 = ED2.trimAlong(sk2, [[0, 5], [0, 15], [5, 15]]);
    ok(r2.trimmed === 1 && sk2.entities.some((e) => e.type === 'arc') && !sk2.entities.some((e) => e.type === 'circle'), 'a stroke across the top of a circle cut by a line leaves the lower half arc');
  }

  section('ORS4.23: spline points and end directions');
  {
    const ED3 = await import(DEV + 'sketch-edit.js');
    const SP = await import(DEV + 'sketch-spline.js');
    // control spline: knot insertion keeps the curve exactly
    const sk = S.newSketch(), r = S.addSpline(sk, [[0, 0], [10, 20], [30, 25], [45, 5], [60, 10]], { kind: 'control' });
    const e = S.byId(sk, r.id), c0 = S.splineCurve(sk, e), [lo, hi] = SP.domain(c0);
    const samplesOf = (c) => { const [a, b] = SP.domain(c); return Array.from({ length: 201 }, (_, i) => SP.pointAt(c, a + (b - a) * i / 200)); };
    const before = samplesOf(c0);
    const mid = SP.pointAt(c0, lo + (hi - lo) * 0.37);
    const q = ED3.addSplinePoint(sk, r.id, [mid[0] + 0.5, mid[1] - 0.5]);
    const c1 = S.splineCurve(sk, e), after = samplesOf(c1);
    ok(q.kind === 'control' && e.pts.length === 6 && !SP.knotProblem(e.knots, 6), 'a control spline takes one more control point (knot inserted, knots stored and valid)');
    // the same curve: every old sample lies on the new curve (closest-point distance)
    let worst = 0;
    for (const p of before) { const u = SP.closestParam(c1, p); worst = Math.max(worst, dist(SP.pointAt(c1, u), p)); }
    ok(worst < 1e-9, 'and the curve has not moved (worst ' + worst.toExponential(2) + ' mm over 201 points)');
    // rational control spline
    const skw = S.newSketch(), rw = S.addSpline(skw, [[0, 0], [10, 10], [20, 0]], { kind: 'control', deg: 2, w: [1, Math.SQRT1_2, 1] });
    const cw0 = S.splineCurve(skw, S.byId(skw, rw.id)), bw = samplesOf(cw0);
    ED3.addSplinePoint(skw, rw.id, SP.pointAt(cw0, 0.5 * (SP.domain(cw0)[0] + SP.domain(cw0)[1])));
    const cw1 = S.splineCurve(skw, S.byId(skw, rw.id));
    let ww = 0; for (const p of bw) ww = Math.max(ww, dist(SP.pointAt(cw1, SP.closestParam(cw1, p)), p));
    ok(S.byId(skw, rw.id).pts.length === 4 && S.byId(skw, rw.id).w.length === 4 && ww < 1e-9, 'a weighted (rational) one too: same circle arc after (' + ww.toExponential(2) + ')');
    // fit spline: the new point sits between the two it falls between, and the curve still passes through all old points
    const skf = S.newSketch(), rf = S.addSpline(skf, [[0, 0], [20, 10], [40, 0], [60, 10]], { kind: 'fit' });
    const ef = S.byId(skf, rf.id), oldPts = ef.pts.map((p) => S.pointXY(skf, p));
    const cf = S.splineCurve(skf, ef), at = SP.pointAt(cf, SP.closestParam(cf, [30, 6]));
    ED3.addSplinePoint(skf, rf.id, [30, 6]);
    ok(ef.pts.length === 5 && dist(S.pointXY(skf, ef.pts[2]), at) < 1e-12, 'a fit spline gets a fit point on the curve between its 2nd and 3rd points');
    const cf2 = S.splineCurve(skf, ef);
    ok(oldPts.every((p) => dist(SP.pointAt(cf2, SP.closestParam(cf2, p)), p) < 1e-9), 'and still passes through every point it had');
    ok(throws(() => ED3.addSplinePoint(skf, rf.id, [20, 10])) !== null, 'a click on an existing point is refused in words');
    // end directions
    ED3.setSplineEnd(skf, rf.id, 's', 90);
    const tS = S.splineEndTangent(skf, ef, 's');
    ok(near(tS[0], 0, 1e-12) && near(tS[1], 1, 1e-12), 'the start set to 90° leaves straight up');
    const cf3 = S.splineCurve(skf, ef), d1 = SP.derivsAt(cf3, SP.domain(cf3)[0], 1)[1];
    ok(Math.abs(d1[0]) < 1e-9 * Math.hypot(...d1) && d1[1] > 0, 'the curve itself leaves at 90° (its first derivative points up)');
    ED3.setSplineEnd(skf, rf.id, 's', null);
    ok(ef.a0 === undefined, 'empty sets the end free again');
    const back = S.readSketch(JSON.parse(JSON.stringify(sk)));
    ok(JSON.stringify(back.entities.find((x) => x.type === 'spline').knots) === JSON.stringify(e.knots), 'the inserted knots are kept through save and open');
  }

  section('ORS4.24: NACA four-digit airfoils and coordinate files');
  {
    const p = FR.naca4('0012', 40);
    const tmax = Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]));
    ok(near(tmax, 0.12, 2e-4), `NACA 0012: thickest 12 % of the chord (${(tmax * 100).toFixed(3)} %, sampled)`);
    ok(near(p[0][0], 1, 1e-15) && near(p[0][1], 0, 1e-15) && near(p.at(-1)[1], 0, 1e-15), 'its trailing edge is closed (both ends at (1, 0))');
    ok(near(FR.nacaThickness(0.12, 0.3), 0.06002, 3e-5), 'half-thickness at 30 % chord ' + FR.nacaThickness(0.12, 0.3).toFixed(6) + ' (published 0.06002 for the open trailing edge; this is the closed-edge form)');
    const c = FR.naca4('2412', 40);
    const top = c.slice(0, 41), at40 = top.reduce((b, q) => (Math.abs(q[0] - 0.4) < Math.abs(b[0] - 0.4) ? q : b));
    ok(at40[1] > 0.07 && at40[1] < 0.1, 'NACA 2412 is cambered: its top at 40 % chord is ' + at40[1].toFixed(4));
    ok(throws(() => FR.naca4('24')) !== null && throws(() => FR.naca4('2400')) !== null && FR.nacaParams('NACA 4415')?.t === 0.15, 'a code that is not four digits with a thickness is refused; "NACA 4415" is read');
    const sk = S.newSketch(), r = FR.addAirfoil(sk, p, [10, 0], 200, 0);
    ok(clean(sk) && r.points === 81, 'as a sketch: one fit spline through 81 points, its ends tied, solves');
    const pr = S.profile(sk, 2880);
    const A = pr.error ? NaN : Math.abs(S.loopArea(pr.loops[0]));
    const exact = 1.2 * (0.2969 * 2 / 3 - 0.126 / 2 - 0.3516 / 3 + 0.2843 / 4 - 0.1036 / 5);   // ∫ 2·y_t dx, chord 1
    ok(Math.abs(A / 40000 - exact) / exact < 2e-4, `a closed profile: area ${(A / 40000).toFixed(6)} c² (the thickness formula's exact integral ${exact.toFixed(6)})`);
    const e = sk.entities.find((x) => x.type === 'spline'), bs = S.splineCurve(sk, e);
    let worst = 0;
    for (const [u0, u1] of SPL.spans(bs)) for (let i = 1; i < 8; i++) { const q = SPL.pointAt(bs, u0 + (u1 - u0) * i / 8); const x = (q[0] - 10) / 200; if (x > 0.02 && x < 0.98) worst = Math.max(worst, Math.abs(Math.abs(q[1] / 200) - FR.nacaThickness(0.12, x))); }
    ok(worst < 2e-5, `between its points the spline stays within ${(worst * 200).toExponential(1)} mm of the formula on a 200 mm chord (2 % to 98 % chord)`);
  }
  {
    const selig = 'NACA 0012 test\n 1.0 0.00126\n 0.5 0.0529\n 0.0 0.0\n 0.5 -0.0529\n 1.0 -0.00126\n';
    const q = FR.readAirfoil(selig);
    ok(q.length === 5 && near(q[2][0], 0) && near(q[0][0], 1), 'a Selig file: five points, LE at the origin, chord 1');
    const led = 'Lednicer test\n 3. 3.\n\n 0.0 0.0\n 0.5 0.05\n 1.0 0.0\n\n 0.0 0.0\n 0.5 -0.04\n 1.0 0.0\n';
    const l = FR.readAirfoil(led);
    ok(l.length === 5 && near(l[0][0], 1) && near(l[1][1], 0.05) && near(l[3][1], -0.04), 'a Lednicer file: upper block reversed, then the lower block, the LE once');
    ok(throws(() => FR.readAirfoil('hello\n1 2\n')) !== null, 'a file with too few coordinate lines is refused in words');
    const sk = S.newSketch(), r = FR.addAirfoil(sk, q, [0, 0], 100, 5);
    ok(r.made.length === 2 && clean(sk), 'an open trailing edge (0.126 % apart) is closed with a straight line');
  }
  section('ORS4.24: formula curves');
  {
    const f = { x: '20*cos(t)', y: '10*sin(t)', t0: 0, t1: 360, n: 72 };
    const sk = S.newSketch(), r = FR.addFormulaCurve(sk, f, [5, 5]);
    ok(r.closed && r.points === 72 && clean(sk), 'x = 20·cos t, y = 10·sin t, t 0…360 (degrees): a closed fit spline through 72 points, solves');
    ok(Math.abs(area(sk, 2880) - PI * 200) / (PI * 200) < 1e-4, `it encloses the ellipse's π·a·b = ${(PI * 200).toFixed(4)} (${area(sk, 2880).toFixed(4)})`);
    const e = sk.entities.find((x) => x.type === 'spline');
    ok(e.formula && e.formula.x === '20*cos(t)' && e.formula.at[0] === 5, 'the spline remembers its formula and where it was put');
    const back = S.readSketch(JSON.parse(JSON.stringify(sk)));
    ok(back.entities.find((x) => x.type === 'spline').formula?.y === '10*sin(t)', 'and keeps it through save and open');
    const r2 = FR.replaceFormulaCurve(sk, e.id, { ...e.formula, y: '20*sin(t)' });
    ok(r2.closed && Math.abs(area(sk, 2880) - PI * 400) / (PI * 400) < 1e-4 && sk.entities.filter((x) => x.type === 'spline').length === 1, 'changed to y = 20·sin t it becomes the circle of radius 20 (one curve, not two)');
    ok(/t/.test(throws(() => FR.formulaPoints({ x: 't/(t-90)', y: 't', t0: 0, t1: 180, n: 2 })) || ''), 'a formula that divides by zero inside its range is refused and says at which t');
    ok(throws(() => FR.formulaPoints({ x: 'u', y: 't', t0: 0, t1: 1, n: 4 })) !== null, 'a formula with another name than t is refused');
    const part = P.newPart(); P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = sk;
    ok(P.fileVersion(part) === 8, 'a part with a formula curve saves as version 8 (0.12.1 would drop the formula)');
  }

  section('ORS4.24: SVG drawings as sketch curves (exact: lines, arcs, Beziers, rational ellipse pieces)');
  {
    const V = await import(DEV + 'sketch-svg.js');
    const SP = await import(DEV + 'sketch-spline.js');
    const doc = (body, root = 'width="100mm" height="50mm" viewBox="0 0 100 50"') => `<?xml version="1.0"?>\n<!-- a test -->\n<svg xmlns="http://www.w3.org/2000/svg" ${root}>${body}</svg>`;
    const put = (text, at = [0, 0], w = null) => { const sk = S.newSketch(), d = V.readSvg(text), r = V.addSvg(sk, d, at, w); return { sk, d, r }; };
    const bb = (sk) => S.bounds(sk);
    {
      const { sk, d, r } = put(doc('<rect x="0" y="0" width="100" height="50"/>'));
      ok(near(d.size.w, 100, 1e-12) && near(d.size.h, 50, 1e-12) && d.unit === 'file', 'width="100mm" with viewBox 0 0 100 50: read as 100 × 50 mm, the size shown before it goes in');
      ok(r.made.line === 4 && r.loops === 1 && near(area(sk), 5000, 1e-9), 'a rect is four lines sharing their corners: one closed loop of 5000 mm²');
    }
    {
      const { sk, r } = put(doc('<rect x="10" y="5" width="60" height="30" rx="5"/>'));
      ok(r.made.arc === 4 && r.made.line === 4 && r.loops === 1, 'a rounded rect (rx 5) is four lines and four sketch arcs, one loop');
      ok(near(area(sk, 7200), 60 * 30 - (4 - PI) * 25, 1e-3), 'its area is w·h − (4 − π)·r² = ' + (60 * 30 - (4 - PI) * 25).toFixed(4) + ' (' + area(sk, 7200).toFixed(4) + ')');
      const arcs = sk.entities.filter((e) => e.type === 'arc').map((a) => S.arcAngles(sk, a));
      ok(arcs.every((a) => near(a.r, 5, 1e-12) && near(a.sweep, PI / 2, 1e-12)), 'each corner arc has radius 5 and turns 90° (to 15 digits)');
    }
    {
      const { sk, r } = put(doc('<g transform="translate(50 25) scale(2)"><circle cx="0" cy="0" r="10"/></g>'));
      const c = sk.entities.find((e) => e.type === 'circle');
      ok(r.made.circle === 1 && near(c.r, 20, 1e-12), 'a circle r 10 in a group scaled 2: one sketch circle of radius 20');
    }
    {
      const { sk, r } = put(doc('<ellipse cx="50" cy="25" rx="40" ry="20" transform="rotate(30 50 25)"/>'));
      const sps = sk.entities.filter((e) => e.type === 'spline');
      ok(r.made.spline === 4 && sps.every((e) => e.kind === 'control' && e.deg === 2 && e.w && near(e.w[1], Math.SQRT1_2, 1e-15)), 'an ellipse (40 × 20, turned 30°) is four rational quadratic splines, middle weight cos 45°');
      // every point of each piece lies on the turned ellipse: exact, not traced
      const c = sps.map((e) => S.splineCurve(sk, e));
      const ctr = (() => { const b = bb(sk); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; })();
      let worst = 0;
      for (const cv of c) { const [u0, u1] = SP.domain(cv); for (let i = 0; i <= 50; i++) { const p = SP.pointAt(cv, u0 + (u1 - u0) * i / 50); const x = p[0] - ctr[0], y = p[1] - ctr[1]; const a = PI / 6; const xr = x * Math.cos(a) - y * Math.sin(a), yr = x * Math.sin(a) + y * Math.cos(a); worst = Math.max(worst, Math.abs(xr * xr / 1600 + yr * yr / 400 - 1)); } }
      ok(worst < 1e-12, 'every point of the four pieces is on the ellipse (worst error ' + worst.toExponential(2) + ' in x²/a² + y²/b² − 1; the SVG y-down is flipped, so the turn reads −30°)');
      ok(r.loops === 1 && near(area(sk, 7200), PI * 800, 1e-2), 'one closed loop of π·40·20 = ' + (PI * 800).toFixed(4) + ' (' + area(sk, 7200).toFixed(4) + ')');
    }
    {
      const { sk, r } = put(doc('<path d="M 10 40 C 10 10 40 10 40 40 Z"/>'));
      ok(r.made.spline === 1 && r.made.line === 1 && r.loops === 1, 'a cubic Bezier closed by Z: one control spline (degree 3, its own four poles) and one line, a closed loop');
      const sp = sk.entities.find((e) => e.type === 'spline');
      ok(!sp.deg && sp.kind === 'control' && sp.pts.length === 4, 'the spline is the Bezier itself: degree 3 on the file\'s poles');
      // area of the cubic Bezier with poles (0,0) (0,30) (30,30) (30,0) above its chord: 3/20·(…) = 0.6·30·30·… exact = 540
      ok(near(area(sk, 14400), 540, 1e-2), 'its area is the Bezier\'s exact 540 mm² (' + area(sk, 14400).toFixed(4) + ')');
    }
    {
      const { sk, d } = put(doc('<path d="m10,10 h20 v20 h-20 z m40 0 l10 0 10 10 -10 0z"/>', ''));
      ok(near(d.size.w, 60 * 25.4 / 96, 1e-12), 'no width and no viewBox: user units are CSS pixels, 96 to the inch (60 px = ' + (60 * 25.4 / 96).toFixed(4) + ' mm)');
      ok(S.profile(sk, 64).loops?.length === 2, 'relative moves, H and V, and implicit repeated l: two closed loops');
    }
    {
      const { r } = put(doc('<path d="M0,0 a5,5 0 105,5"/>'));
      ok(r.made.arc === 1, 'arc flags written together ("0 105,5") are read as large 1, sweep 0, to 5,5');
    }
    {
      const { sk, d } = put(doc('<defs><circle id="h" r="4"/></defs><use href="#h" x="30" y="10"/><use xlink:href="#h" x="60" y="10"/><text x="1" y="1">label</text><circle r="3" style="display:none"/><image href="x.png"/>'));
      ok(sk.entities.filter((e) => e.type === 'circle').length === 2, 'what <defs> holds is drawn only by <use> (twice here); a hidden circle is left out');
      ok(d.textSkipped.size === 1 && d.skipped.image === 1, 'a picture is left out and counted; a text with no font size is counted with its reason (0.14 MW.543)');
    }
    {
      const { sk, r } = put(doc('<rect width="100" height="50"/><rect x="0" y="0" width="10" height="5"/>'), [10, 20], 200);
      const b = bb(sk);
      ok(near(r.scale, 2, 1e-15) && near(b.x0, 10, 1e-12) && near(b.y0, 20, 1e-12) && near(b.x1, 210, 1e-12) && near(b.y1, 120, 1e-12), 'a width of 200 scales the 100 mm drawing ×2 evenly; its lower-left corner lands on the click (10, 20)');
      const small = sk.entities.filter((e) => e.type === 'line').map((l) => [S.pointXY(sk, l.p1), S.pointXY(sk, l.p2)]).filter(([a, q]) => Math.max(a[1], q[1]) > 119 && Math.min(a[0], q[0]) < 11 && dist(a, q) < 25);
      ok(small.length >= 1, 'y is flipped: the small rect at the top-left of the SVG is at the top-left of the sketch');
    }
    {
      const { sk, r } = put(doc('<circle cx="50" cy="25" r="10" transform="matrix(2 0 0 1 -50 0)"/>'));
      ok(r.made.spline === 4 && r.made.circle === 0 && near(area(sk, 7200), PI * 200, 1e-2), 'a circle stretched 2 × 1 is no longer round: an ellipse of exact pieces, area π·20·10');
    }
    ok(/svg/i.test(throws(() => V.readSvg('<html><body>no</body></html>')) || ''), 'a file with no <svg> element is refused in words');
    ok(throws(() => V.readSvg(doc('<text>only words</text>'))) !== null, 'an SVG with nothing to draw is refused');
    ok(near(V.parseTransform('translate(5) rotate(90)').reduce((s, v, i) => s + Math.abs(v - [0, 1, -1, 0, 5, 0][i]), 0), 0, 1e-15), 'transform lists apply left to right');
    {
      // 0.14 MW.216: placing with a width, a turn and flips. A 40 × 20 drawing: a line along the bottom and left, and one quarter
      // arc of radius 10 about (30, 10) from (40, 10) to (30, 20), as the sketch (y up) sees it.
      const d = V.readSvg(doc('<path d="M0,0 V20 H40"/><path d="M40,10 A10,10 0 0 0 30,0"/>', 'width="40mm" height="20mm" viewBox="0 0 40 20"'));
      ok(near(d.size.w, 40, 1e-12) && near(d.size.h, 20, 1e-12), 'MW.216 test drawing reads as 40 × 20 mm');
      const at = [7, -3];
      const probe = (width, angle, fh, fv) => {
        const sk = S.newSketch(), r = V.addSvg(sk, d, at, width, { angle, flipH: fh, flipV: fv });
        const arc = sk.entities.find((e) => e.type === 'arc');
        return { sk, r, M: V.placeTransform(d, at, width, angle, fh, fv), arc, a: S.arcAngles(sk, arc), c: S.pointXY(sk, arc.c) };
      };
      const base = probe(null, 0, false, false);
      const mid0 = (() => { const m = base.a.a0 + base.a.sweep / 2; return [base.c[0] + base.a.r * Math.cos(m) - at[0], base.c[1] + base.a.r * Math.sin(m) - at[1]]; })();
      ok(near(base.a.r, 10, 1e-9) && near(base.a.sweep, PI / 2, 1e-9), 'MW.216 unturned: radius 10, a quarter turn');
      for (const [name, width, angle, fh, fv] of [['own size', null, 0, false, false], ['width 80', 80, 0, false, false], ['width 80 turned 90', 80, 90, false, false], ['turned -90', 40, -90, false, false], ['turned 180', 40, 180, false, false], ['free angle 33', 55, 33, false, false], ['mirrored left-right', 40, 0, true, false], ['mirrored top-bottom', 40, 0, false, true], ['mirrored and turned 90', 80, 90, true, false], ['mirrored and turned 217', 60, 217, false, true]]) {
        const p = probe(width, angle, fh, fv), k = (width ?? 40) / 40;
        const mc = V.ap(p.M, [30, 10]);
        ok(near(p.c[0], mc[0], 1e-9) && near(p.c[1], mc[1], 1e-9) && near(p.a.r, 10 * k, 1e-9), `MW.216 ${name}: the arc's center and radius are where the preview's map puts them`);
        const m = p.a.a0 + p.a.sweep / 2, got = [p.c[0] + p.a.r * Math.cos(m), p.c[1] + p.a.r * Math.sin(m)];
        const want = V.ap(p.M, [30 + 10 * Math.SQRT1_2, 10 + (mid0[1] > 10 ? 1 : -1) * 10 * Math.SQRT1_2]);
        ok(near(p.a.sweep, PI / 2, 1e-9) && near(got[0], want[0], 1e-8) && near(got[1], want[1], 1e-8), `MW.216 ${name}: the arc still turns the right way (its middle is the mapped middle, sweep 90°)`);
        const b = V.boundsOf(d.curves.map((q) => (q.k === 'line' ? { k: 'line', a: V.ap(p.M, q.a), b: V.ap(p.M, q.b) } : { k: 'ell', c: V.ap(p.M, q.c), u: [p.M[0] * q.u[0] + p.M[2] * q.u[1], p.M[1] * q.u[0] + p.M[3] * q.u[1]], v: [p.M[0] * q.v[0] + p.M[2] * q.v[1], p.M[1] * q.v[0] + p.M[3] * q.v[1]], t0: q.t0, t1: q.t1 })));
        ok(near(b.x0, at[0], 1e-9) && near(b.y0, at[1], 1e-9), `MW.216 ${name}: the lower-left corner of what is drawn is at the click`);
        ok(p.r.made.arc === 1 && p.r.made.line === base.r.made.line, `MW.216 ${name}: the same curves as unturned`);
      }
      const q = probe(80, 90, false, false);
      ok(near(S.bounds(q.sk).x1 - at[0], 40, 1e-9), 'MW.216 turned 90°, an 80 mm drawing is 40 mm across');
      ok(throws(() => V.placeTransform(d, at, 0)) !== null && throws(() => V.addSvg(S.newSketch(), d, at, -5)) !== null, 'MW.216 a width of zero or less is refused');
      // the preview outline: inside the drawing's box and within the point budget, also for thousands of curves
      const inside = (o, dd) => o.every((l) => l.length >= 2 && l.every(([x, y]) => x >= -1e-9 && x <= dd.size.w + 1e-9 && y >= -1e-9 && y <= dd.size.h + 1e-9));
      const count = (o) => o.reduce((n, l) => n + l.length, 0);
      const small = V.outlineOf(d);
      ok(inside(small, d) && count(small) < 100, 'MW.216 a small drawing: its outline stays inside its box (' + count(small) + ' points)');
      let body = '';
      for (let i = 0; i < 3000; i++) body += `<circle cx="${5 + (i % 60) * 10}" cy="${5 + Math.floor(i / 60) * 10}" r="4"/>`;
      for (let i = 0; i < 3000; i++) body += `<path d="M${i % 600},600 C${i % 600},620 ${i % 600 + 5},620 ${i % 600 + 5},600"/>`;
      const big = V.readSvg(doc(body, 'width="600mm" height="620mm" viewBox="0 0 600 620"'));
      const o = V.outlineOf(big);
      ok(big.count === 6000 && inside(o, big) && count(o) <= 4000 && count(o) > 3000, `MW.216 6,000 curves: outline thinned to ${count(o)} points in ${o.length} pieces, inside the box`);
      const ys = o.map((l) => l[0][1]);
      ok(Math.max(...ys) - Math.min(...ys) > big.size.h * 0.9, 'MW.216 the thinned outline still reaches from the top of the drawing to the bottom');
      ok(count(V.outlineOf(big, { maxPts: 500 })) <= 500, 'MW.216 a smaller budget is kept');
      const long = V.readSvg(doc('<polyline points="' + Array.from({ length: 9000 }, (_, i) => (i % 900) + ',' + (i % 7)).join(' ') + '"/>'));
      const lo = V.outlineOf(long);
      ok(lo.length === 1 && count(lo) <= 4000, 'MW.216 one very long line is thinned as one piece (' + count(lo) + ' points)');
    }
  }

  if (M) {
    section('ORS4.22: the new shapes extrude on the mesh kernel');
    const K = await import(DEV + 'kernel.js');
    const V = await import(DEV + 'sketch-svg.js');   // ORS4.24
    const shapes = [
      ['SVG drawing (a rounded rect and a stretched ellipse)', (sk) => V.addSvg(sk, V.readSvg('<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="30mm" viewBox="0 0 60 30"><rect width="60" height="30" rx="5"/><ellipse cx="30" cy="15" rx="10" ry="5" transform="rotate(20 30 15)"/></svg>'), [0, 0]), 60 * 30 - (4 - PI) * 25 - PI * 50],
      ['rounded rectangle', (sk) => SH.addRoundedRect(sk, [0, 0], [40, 20], 4), 40 * 20 - (4 - PI) * 16],
      ['arc slot', (sk) => SH.addArcSlot(sk, [0, 0], [30, 0], [0, 30], 6), PI / 4 * (33 * 33 - 27 * 27) + PI * 9],
      ['polygon around a circle', (sk) => SH.addPolygonAround(sk, [0, 0], [0, 10], 8), 8 * 100 * Math.tan(PI / 8)],
    ];
    for (const [name, make, a] of shapes) {
      const part = P.newPart(); part.resolution = 256;
      const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
      make(f.sketch); solveSketch(f.sketch);
      const ex = P.addFeature(part, 'extrude', { sketch: f.id, depth: 5 });
      let vol = NaN;
      try { const r = K.regenerate(part, M, { checkpoints: false }); if (r.results.get(ex.id).status === 'ok') vol = r.stats.volume; } catch { /* stays NaN */ }
      ok(Math.abs(vol - 5 * a) < 5 * a * 2e-3, name + ': extruded 5 → volume ' + (Number.isFinite(vol) ? vol.toFixed(3) : 'none') + ' (expected ' + (5 * a).toFixed(3) + ', mesh within 0.2 %)');
    }
  }
  // ------------------------------------------------------------------------------------------------ 0.16 MW.1017
  section('MW.1017: Midpoint for arcs and between two curves');
  {
    const E = await import(DEV + 'sketch-edit.js');
    const SC = await import(DEV + 'script.js');
    const met = (sk, a, b) => dist(S.middleOf(sk, S.byId(sk, a)), S.middleOf(sk, S.byId(sk, b)));
    const solve = (sk) => solveSketch(sk);
    const arcOf = (sk, deg0, deg1, c = [0, 0], r = 20) => S.addArc(sk, c, [c[0] + r * Math.cos(deg0 * PI / 180), c[1] + r * Math.sin(deg0 * PI / 180)], [c[0] + r * Math.cos(deg1 * PI / 180), c[1] + r * Math.sin(deg1 * PI / 180)]);
    {
      const sk = S.newSketch(), a = S.addLine(sk, [0, 0], [40, 0]), b = S.addLine(sk, [10, 10], [30, 30]);
      const before = solve(sk).dof;
      ok(E.fitRelation(sk, [a.id, b.id]) !== 'midpoint', 'middles far apart: the proposal of before stays');
      S.addConstraint(sk, 'midpoint', [a.id, b.id]);
      const r = solve(sk);
      ok(r.ok && met(sk, a.id, b.id) < 1e-7, 'two lines: the middles meet');
      ok(before - r.dof === 2, 'two lines: two freedoms fewer (' + before + ' -> ' + r.dof + ')');
      ok(E.fitRelation(sk, [a.id, b.id]) === 'midpoint', 'middles together: Midpoint is proposed first');
      S.addConstraint(sk, 'midpoint', [b.id, a.id]);
      const r2 = solve(sk);
      ok(r2.redundant.length > 0, 'the same Midpoint twice is reported as redundant (' + r2.redundant.join() + ')');
    }
    {
      const sk = S.newSketch(), a = arcOf(sk, 0, 90), p = S.addPoint(sk, 3, 25);
      for (const q of [a.c, a.s, a.e]) S.addConstraint(sk, 'fix', [q]);
      S.addConstraint(sk, 'midpoint', [p, a.id]);
      let r = solve(sk);
      let at = S.pointXY(sk, p);
      ok(r.ok && near(at[0], 20 * Math.SQRT1_2, 1e-6) && near(at[1], 20 * Math.SQRT1_2, 1e-6), 'point and arc 0-90: the point is at 45 degrees (' + at + ')');
      const e = S.byId(sk, a.e); e.x = 0; e.y = -20;   // the arc now ends at 270 degrees
      sk.constraints.find((k) => k.type === 'fix' && k.refs[0] === a.e).value = [0, -20];
      r = solve(sk); at = S.pointXY(sk, p);
      ok(r.ok && near(at[0], -20 * Math.SQRT1_2, 1e-6) && near(at[1], 20 * Math.SQRT1_2, 1e-6), 'a 270 degree sweep: the point is at 135, on the drawn arc (' + at + ')');
      ok(throws(() => S.addConstraint(sk, 'midpoint', [a.c, a.id])) === null && !S.applicable(sk, [a.c, a.id]).includes('midpoint'), 'the arc\'s own centre is not offered');
    }
    {
      const sk = S.newSketch(), l = S.addLine(sk, [30, 0], [50, 10]), a = arcOf(sk, 20, 140);
      S.addConstraint(sk, 'midpoint', [a.id, l.id]);
      ok(solve(sk).ok && met(sk, l.id, a.id) < 1e-7, 'a line and an arc: the middles meet');
      const b = arcOf(sk, 200, 300, [60, 40], 12);
      S.addConstraint(sk, 'midpoint', [a.id, b.id]);
      ok(solve(sk).ok && met(sk, a.id, b.id) < 1e-7 && met(sk, l.id, a.id) < 1e-7, 'two arcs: the middles meet');
      const P2 = P.newPart(); P.addFeature(P2, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = sk;
      ok(P.fileVersion(P2) === 136 && P.VERSION >= 136, 'the file says version 136');
      const back = S.readSketch(JSON.parse(JSON.stringify(sk)));
      ok(back.constraints.filter((k) => k.type === 'midpoint').length === 2 && solve(back).ok, 'written and read back, both hold');
      const { text } = SC.partToScript(P2), read = SC.scriptToPart(text);
      const sk2 = (read.part || read).features.find((f) => f.type === 'sketch').sketch;
      ok(sk2.constraints.filter((k) => k.type === 'midpoint').length === 2, 'the part script writes them and reads them back');
    }
    {
      const sk = S.newSketch(), c = S.addCircle(sk, [0, 0], 10), p = S.addPoint(sk, 3, 3), l = S.addLine(sk, [20, 0], [30, 0]);
      ok(!S.applicable(sk, [p, c.id]).includes('midpoint') && !S.applicable(sk, [l.id, c.id]).includes('midpoint'), 'a full circle: Midpoint is not offered');
      ok(throws(() => S.addConstraint(sk, 'midpoint', [p, c.id])) === 'model.sketch.midpoint_needs', 'and is refused with the words');
      const P2 = P.newPart(); P.addFeature(P2, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = sk;
      const text = SC.partToScript(P2).text.trimEnd() + '\n  midpoint ' + p + ' ' + c.id + '\n';
      let said = '';
      try { const r = SC.scriptToPart(text); said = (r.errors || []).map((x) => x.message).join(); } catch (e) { said = (e.errors || []).map((x) => x.message).join() || e.message; }
      ok(said === 'model.sketch.midpoint_needs', 'typed in a script it is refused with the words (' + said + ')');
      const pl = S.newSketch(), q = S.addPoint(pl, 1, 1), m = S.addLine(pl, [0, 0], [10, 0]);
      S.addConstraint(pl, 'midpoint', [q, m.id]);
      const P3 = P.newPart(); P.addFeature(P3, 'sketch', { plane: { kind: 'base', name: 'top' } }).sketch = pl;
      ok(!P.usesCurveMidpoint(P3), 'a point and a line alone needs no newer version');
      const z = S.newSketch(), za = S.addLine(z, [5, 5], [5, 5]), zb = arcOf(z, 10, 10.0000001);
      S.addConstraint(z, 'midpoint', [za.id, zb.id]);
      const rz = solve(z);
      ok(z.entities.every((e) => e.type !== 'point' || (Number.isFinite(e.x) && Number.isFinite(e.y))) && !!rz, 'a zero-length line and a near-zero arc: no division by zero');
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  let M = null;
  if (!process.argv.includes('--no-kernel')) {
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    M = await Module(); M.setup();
  }
  await runPart13SketchTests({ ok, section, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
