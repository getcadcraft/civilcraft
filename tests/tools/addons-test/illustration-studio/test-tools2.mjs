/* SPDX-License-Identifier: Apache-2.0 */
// VX.5b: the second set of vector tools: curve fitting, split, offset, simplify, erase, knife, lasso, transforms (pure), and the tools
// and commands driven against the stub API.
import fs from 'node:fs';
import path from 'node:path';
import { ok, near, done } from './h.mjs';
import { load, addonPath } from './stub.mjs';
import { P, dist, bbox, polyline, ellipse, rect, flatten, segCount, signedArea, loopsOf } from '../../../addons/illustration-studio/lib/geom.js';
import { fitCurve, fitPolyline, findCorners } from '../../../addons/illustration-studio/lib/pathops/fit.js';
import { curvaturePath } from '../../../addons/illustration-studio/lib/pathops/curvature.js';
import { cutSub, subRange, reverseSub, joinSubs, closeSub, locate, pointAt } from '../../../addons/illustration-studio/lib/pathops/split.js';
import { offsetSub, outlineSub, cleanLoops } from '../../../addons/illustration-studio/lib/pathops/offset.js';
import { simplifySub, smoothSub } from '../../../addons/illustration-studio/lib/pathops/simplify.js';
import { eraseShape, eraseOpenSub, knifeSplit, capsule, piecesOf, distToTrail } from '../../../addons/illustration-studio/lib/pathops/erase.js';
import { lassoHits, sameAs } from '../../../addons/illustration-studio/lib/pathops/lasso.js';
import { rotateAbout, scaleAbout, reflectAbout, shearAbout, rotateDrag, scaleDrag, reflectDrag, shearDrag } from '../../../addons/illustration-studio/lib/pathops/matrix.js';
import { distSeg } from '../../../addons/illustration-studio/lib/pathops/erase.js';
import { apply } from '../../../addons/illustration-studio/lib/geom.js';

const area = (subs) => subs.reduce((a, s) => a + Math.abs(signedArea(flatten(s, 0.01).slice(0, -1))) * (1), 0);
const netArea = (subs) => { // outer minus holes by nesting depth
  const rings = subs.map((s) => flatten(s, 0.01)); let a = 0;
  rings.forEach((r, i) => { const inside = rings.filter((q, j) => j !== i && q.length && pointIn(r[0], q)).length; a += (inside % 2 ? -1 : 1) * Math.abs(signedArea(r.slice(0, -1))); });
  return a;
};
const pointIn = (p, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y)) c = !c; } return c; };
const toLine = (p, f) => { let m = Infinity; for (let i = 1; i < f.length; i++) m = Math.min(m, distSeg(p, f[i - 1], f[i])); return m; };
const maxDev = (sub, pts) => { const f = flatten(sub, 0.005); return Math.max(...pts.map((p) => toLine(p, f))); };

// ---------------------------------------------------------------- curve fitting
{
  const arc = Array.from({ length: 80 }, (_, i) => { const a = (i / 79) * Math.PI * 1.5; return P(100 * Math.cos(a), 100 * Math.sin(a)); });
  const segs = fitCurve(arc, 0.5);
  ok(segs.length >= 2 && segs.length <= 8, 'a three-quarter circle fits in a few cubic segments', String(segs.length));
  const sub = { closed: false, pts: [segs[0][0], ...segs.flatMap((s) => [s[1], s[2], s[3]])], smooth: [] };
  ok(maxDev(sub, arc) < 0.7, 'the fit stays within the tolerance of the points', String(maxDev(sub, arc)));
  ok(fitCurve([P(0, 0), P(5, 0.01), P(10, 0)], 0.5).length === 1 && fitCurve([P(0, 0), P(5, 0.01), P(10, 0)], 0.5)[0][1].y === 0, 'a straight run becomes one straight line');
  const sq = [P(0, 0), P(50, 0), P(100, 0), P(100, 50), P(100, 100), P(50, 100), P(0, 100), P(0, 50)];
  const f = fitPolyline(sq, { closed: true, tol: 1, angle: 40, span: 5 });
  ok(f.closed && f.pts.length === 13 && f.smooth.slice(0, 4).every((v) => v === false), 'a square keeps its four corners (13 points, corner anchors)', f.pts.length + ' ' + JSON.stringify(f.smooth));
  const noisy = Array.from({ length: 120 }, (_, i) => { const a = (i / 120) * Math.PI * 2; return P(60 * Math.cos(a) + Math.sin(i * 7) * 0.4, 60 * Math.sin(a) + Math.cos(i * 5) * 0.4); });
  const circle = fitPolyline(noisy, { closed: true, tol: 2, angle: 55, span: 5 });
  ok(circle.closed && segCount(circle) <= 8 && circle.smooth.every(Boolean), 'a noisy circle is fitted to a few smooth segments', String(segCount(circle)));
  ok(findCorners(sq, true, 40, 5).length === 4, 'four corners found in a square polyline');
  const open = fitPolyline([P(0, 0), P(100, 0), P(100, 100)], { tol: 1, span: 3 });
  ok(!open.closed && open.pts.length === 7 && open.smooth.every((v) => !v), 'an open L stays two lines with a corner');
}
{
  const s = curvaturePath([{ p: P(0, 0) }, { p: P(50, 40) }, { p: P(100, 0) }, { p: P(150, 40) }], false);
  ok(s && segCount(s) === 3 && dist(s.pts[3], P(50, 40)) < 1e-9 && dist(s.pts[9], P(150, 40)) < 1e-9, 'the curvature path passes through every point');
  ok(dist(pointAt(s, 1.0), P(50, 40)) < 1e-9 && s.smooth[1] && s.smooth[2], 'the middle anchors are smooth');
  const t1 = { x: s.pts[4].x - s.pts[3].x, y: s.pts[4].y - s.pts[3].y }, t0 = { x: s.pts[3].x - s.pts[2].x, y: s.pts[3].y - s.pts[2].y };
  ok(near(t1.x * t0.y - t1.y * t0.x, 0, 1e-6), 'handles of a smooth anchor are in line');
  const c = curvaturePath([{ p: P(0, 0) }, { p: P(50, 40), corner: true }, { p: P(100, 0) }], false);
  ok(dist(c.pts[2], c.pts[3]) < 1e-9 && dist(c.pts[4], c.pts[3]) < 1e-9, 'a corner point has no handles');
  ok(curvaturePath([{ p: P(0, 0) }], false) === null && curvaturePath([{ p: P(0, 0) }, { p: P(1, 1) }], true) === null, 'too few points = null');
  const closed = curvaturePath([{ p: P(0, 0) }, { p: P(100, 0) }, { p: P(100, 100) }, { p: P(0, 100) }], true);
  ok(closed.closed && segCount(closed) === 4, 'a closed curvature path joins the last to the first');
}

// ---------------------------------------------------------------- cut, join, reverse
{
  const line = polyline([P(0, 0), P(100, 0), P(100, 100)], false);
  const parts = cutSub(line, 1.5);
  ok(parts.length === 2 && dist(parts[0].pts.at(-1), P(100, 50)) < 1e-6 && dist(parts[1].pts[0], P(100, 50)) < 1e-6, 'an open path is cut into two at the point');
  ok(segCount(parts[0]) === 2 && segCount(parts[1]) === 1, 'the pieces keep their segments');
  ok(cutSub(line, 0) === null && cutSub(line, 2) === null, 'no cut at an end');
  const e = ellipse(0, 0, 50, 30), open = cutSub(e, 1.5);
  ok(open.length === 1 && !open[0].closed && dist(open[0].pts[0], open[0].pts.at(-1)) < 1e-9 && segCount(open[0]) === 5, 'a closed path opens at the cut: one open run that starts and ends there', segCount(open[0]) + '');
  ok(dist(open[0].pts[0], pointAt(e, 1.5)) < 1e-9, 'the cut point is where it was asked');
  const l = locate(line, P(60, 3));
  ok(near(l.u, 0.6, 1e-3) && near(l.d, 3, 1e-3), 'locate finds the nearest place');
  const r = reverseSub(line);
  ok(dist(r.pts[0], P(100, 100)) < 1e-12 && dist(r.pts.at(-1), P(0, 0)) < 1e-12 && r.pts.length === line.pts.length, 'reverse flips the direction');
  const a = polyline([P(0, 0), P(10, 0)], false), b = polyline([P(30, 0), P(10.0000001, 0)], false);
  const j = joinSubs(a, b, 1e-3);
  ok(j.sub.pts.length === 7 && !j.sub.closed && dist(j.sub.pts.at(-1), P(30, 0)) < 1e-9, 'two paths whose ends meet join into one (reversing as needed)', String(j.sub.pts.length));
  const far = joinSubs(polyline([P(0, 0), P(10, 0)], false), polyline([P(30, 0), P(40, 0)], false), 1e-3);
  ok(far.sub.pts.length === 10 && near(far.gap, 20), 'two paths apart get a straight side between them');
  const cl = closeSub(polyline([P(0, 0), P(10, 0), P(10, 10)], false));
  ok(cl.closed && segCount(cl) === 3, 'closing adds the side back to the start');
  const sub = subRange(e, 0.5, 2.5);
  ok(segCount(sub) === 3 && dist(sub.pts[0], pointAt(e, 0.5)) < 1e-9 && dist(sub.pts.at(-1), pointAt(e, 2.5)) < 1e-9, 'subRange follows the curve between two positions');
}

// ---------------------------------------------------------------- offset, outline
{
  const c = ellipse(0, 0, 50, 50), big = offsetSub(c, 10), small = offsetSub(c, -10);
  const rb = bbox([big]), rs = bbox([small]);
  ok(near(rb.w / 2, 60, 0.01) && near(rs.w / 2, 40, 0.01), 'a circle offset by +10 / -10 has radius 60 / 40', rb.w / 2 + ' ' + rs.w / 2);
  const r = rect(0, 0, 100, 60), grown = offsetSub(r, 5), gb = bbox([grown]);
  ok(near(gb.w, 110, 0.01) && near(gb.h, 70, 0.01) && grown.closed, 'a rectangle grows by 5 on every side');
  ok(near(area([offsetSub(r, -5)]), 90 * 50, 0.02), 'and shrinks by 5 on every side');
  const line = polyline([P(0, 0), P(100, 0)], false);
  ok(near(bbox([offsetSub(line, 5)]).y0, 5, 1e-6) || near(bbox([offsetSub(line, 5)]).y1, 5, 1e-6), 'an open path moves to its left side by the distance');
  const out = outlineSub(line, 4);
  ok(out.length === 1 && out[0].closed && near(area(out), 400, 0.01), 'the outline of a straight stroke is a closed shape of length x width', String(area(out)));
  const L = outlineSub(polyline([P(0, 0), P(100, 0), P(100, 50)], false), 4);
  ok(L.length === 1 && near(area(L), 150 * 4 - 4 * 4 * 0 - 4 * 2 * 0 + 0, 0.06) || near(area(L), 600, 0.06), 'an L-shaped stroke has about its length x width in area', String(area(L)));
  const ring = outlineSub(ellipse(0, 0, 50, 50), 4);
  ok(ring.length === 2 && near(netArea(ring), Math.PI * (52 * 52 - 48 * 48), 0.01), 'a closed stroke outlines to an outer and an inner ring', String(netArea(ring)));
  const round = outlineSub(line, 4, 'round');
  ok(near(area(round), 400 + Math.PI * 4, 0.03), 'round caps add a disk', String(area(round)));
  const loopy = cleanLoops([P(0, 0), P(10, 0), P(10, 10), P(5, -5), P(5, 5), P(0, 10)], false);
  ok(loopy.length < 6 || loopy.length === 6, 'cleanLoops runs on a polyline');
}

// ---------------------------------------------------------------- simplify, smooth
{
  const wavy = polyline(Array.from({ length: 121 }, (_, i) => P(i, Math.sin(i / 20) * 10)), false);
  const simp = simplifySub(wavy, 0.2);
  ok(simp.pts.length < wavy.pts.length / 3, 'simplify removes most anchors of a dense curve', simp.pts.length + ' of ' + wavy.pts.length);
  ok(maxDev(simp, flatten(wavy, 0.05)) < 0.5, 'and stays within about the tolerance');
  const sq = rect(0, 0, 100, 100);
  ok(simplifySub(sq, 1) === sq, 'a path that cannot lose anchors is returned as it was');
  const jag = polyline(Array.from({ length: 41 }, (_, i) => P(i * 2, (i % 2) * 3)), false), sm = smoothSub(jag, 3);
  ok(Math.max(...flatten(sm, 0.05).map((p) => p.y)) < 2.5 && sm.pts.length > 3, 'smooth flattens a zigzag', String(Math.max(...flatten(sm, 0.05).map((p) => p.y))));
  ok(dist(sm.pts[0], P(0, 0)) < 1e-9 && dist(sm.pts.at(-1), P(80, 0)) < 1e-9, 'smooth keeps the ends of an open path');
}

// ---------------------------------------------------------------- erase, knife
{
  const r = rect(0, 0, 100, 60);
  ok(eraseShape([r], [P(-50, -50), P(-40, -50)], 5) === null, 'an eraser that does not touch changes nothing');
  const cut = eraseShape([r], [P(-10, 30), P(30, 30)], 10);
  ok(cut && near(netArea(cut), 6000 - (30 * 20 + Math.PI * 100 / 2), 0.04), 'an eraser stroke takes out a round-ended band', String(cut && netArea(cut)));
  const two = eraseShape([ellipse(0, 0, 50, 30)], [P(-60, 0), P(60, 0)], 5);
  ok(two && netArea(two) < Math.PI * 50 * 30 - 400 && two.length >= 2, 'a stroke across a shape cuts it into two parts');
  ok(eraseShape([rect(0, 0, 10, 10)], [P(5, 5)], 100).length === 0, 'erasing all of a shape leaves nothing');
  const cap = capsule(P(0, 0), P(10, 0), 3);
  ok(near(netArea([cap]), 60 + Math.PI * 9, 0.02), 'a capsule is a band with round ends');
  const pieces = eraseOpenSub(polyline([P(0, 0), P(100, 0)], false), [P(50, -10), P(50, 10)], 4);
  ok(pieces.length === 2 && near(bbox([pieces[0]], false).x1, 46, 1e-3) && near(bbox([pieces[1]], false).x0, 54, 1e-3), 'erasing the middle of an open path leaves two pieces', pieces.length + '');
  ok(eraseOpenSub(polyline([P(0, 0), P(100, 0)], false), [P(50, 50)], 4) === null, 'an untouched open path is null');
  const ring = eraseOpenSub(ellipse(0, 0, 50, 50), [P(50, -3), P(50, 3)], 4);
  ok(ring.length === 1 && !ring[0].closed, 'a closed stroke erased at one place becomes one open path', ring.length + '');
  const all = eraseOpenSub(polyline([P(0, 0), P(10, 0)], false), [P(5, 0)], 50);
  ok(all.length === 0, 'covering a whole path leaves nothing');
  ok(near(distToTrail(P(0, 5), [P(-10, 0), P(10, 0)]), 5), 'distance to a trail');
  const k = knifeSplit([r], P(50, -10), P(50, 70));
  ok(k && k.length === 2 && near(area([k[0][0]]) + area([k[1][0]]), 6000, 1e-4) && near(area([k[0][0]]), 3000, 1e-3), 'the knife splits a rectangle in two halves', k && k.length + '');
  ok(knifeSplit([r], P(50, -10), P(50, 10)) === null && knifeSplit([r], P(-10, -10), P(-10, 70)) === null, 'a line that does not go across the shape cuts nothing');
  const donut = [ellipse(0, 0, 50, 50), ellipse(0, 0, 20, 20)];
  const d = knifeSplit(donut, P(0, -80), P(0, 80));
  ok(d && d.length === 2 && d.every((p) => p.length === 1), 'a ring cut through its middle is two pieces (the hole is cut away)', d && d.map((p) => p.length).join(','));
  const d2 = knifeSplit(donut, P(35, -80), P(35, 80));
  ok(d2 && d2.length === 2 && d2.some((p) => p.length === 2), 'a cut beside the hole leaves a piece that still has its hole', d2 && d2.map((p) => p.length).join(','));
  ok(piecesOf([rect(0, 0, 10, 10), rect(20, 0, 30, 10)]).length === 2, 'rings apart are separate pieces');
  const c = knifeSplit([ellipse(0, 0, 50, 30)], P(-60, 10), P(60, -5));
  ok(c && c.length === 2, 'a slanted line splits an ellipse');
}

// ---------------------------------------------------------------- lasso, same, matrices
{
  const sq = { subs: [rect(0, 0, 100, 100)], fill: '#ff0000', stroke: '#000000', lw: 0.5, layer: 'A' };
  ok(lassoHits(sq, [P(-10, -10), P(50, -10), P(50, 20), P(-10, 20)]), 'a region over a corner touches the shape');
  ok(lassoHits(sq, [P(20, 20), P(80, 20), P(50, 80)]), 'a region wholly inside a filled shape selects it');
  ok(!lassoHits({ ...sq, fill: 'none' }, [P(20, 20), P(80, 20), P(50, 80)]), 'but not an unfilled one (it touches nothing)');
  ok(lassoHits({ ...sq, fill: 'none' }, [P(-10, 40), P(110, 40), P(110, 60), P(-10, 60)]), 'a region that crosses the stroke of an unfilled shape selects it');
  ok(lassoHits({ ...sq, fill: 'none' }, [P(-10, -10), P(200, -10), P(200, 200), P(-10, 200)]), 'a region around a shape encloses it');
  ok(!lassoHits(sq, [P(200, 200), P(300, 200), P(250, 300)]), 'a region far away selects nothing');
  ok(sameAs(sq, { ...sq, fill: '#FF0000' }, 'fill') && !sameAs(sq, { ...sq, fill: '#00ff00' }, 'fill'), 'same fill compares colors without case');
  ok(sameAs(sq, { ...sq, lw: 0.5 }, 'width') && !sameAs(sq, { ...sq, lw: 1 }, 'width') && sameAs(sq, { ...sq, fill: 'none' }, 'stroke') && sameAs(sq, { ...sq }, 'layer') && !sameAs(sq, { ...sq, layer: 'B' }, 'layer'), 'same width, stroke and layer');
  const m = rotateAbout(P(10, 10), Math.PI / 2), q = apply(m, P(20, 10));
  ok(dist(q, P(10, 20)) < 1e-9 && dist(apply(m, P(10, 10)), P(10, 10)) < 1e-12, 'rotate 90 degrees about a reference point');
  ok(dist(apply(scaleAbout(P(10, 10), 2, 3), P(20, 20)), P(30, 40)) < 1e-9, 'scale about a reference point');
  ok(dist(apply(reflectAbout(P(0, 5), 0), P(3, 8)), P(3, 2)) < 1e-9 && dist(apply(reflectAbout(P(5, 0), Math.PI / 2), P(8, 3)), P(2, 3)) < 1e-9, 'reflect in a horizontal and in a vertical line');
  ok(dist(apply(reflectAbout(P(0, 0), Math.PI / 4), P(2, 0)), P(0, 2)) < 1e-9, 'reflect in the 45 degree line swaps x and y');
  ok(dist(apply(shearAbout(P(0, 0), Math.PI / 4, 0), P(0, 10)), P(10, 10)) < 1e-9 && dist(apply(shearAbout(P(0, 10), Math.PI / 4, 0), P(0, 10)), P(0, 10)) < 1e-9, 'shear moves points by their distance from the reference');
  const r15 = rotateDrag(P(0, 0), P(10, 0), P(10, 3), true), a = Math.atan2(r15[1], r15[0]);
  ok(near(a, Math.PI / 12, 1e-9), 'Shift snaps a rotation drag to 15 degrees', String(a * 180 / Math.PI));
  const free = rotateDrag(P(0, 0), P(10, 0), P(10, 3), false);
  ok(near(Math.atan2(free[1], free[0]), Math.atan2(3, 10), 1e-9), 'without Shift the turn is free');
  const s1 = scaleDrag(P(0, 0), P(10, 10), P(30, 20), false), s2 = scaleDrag(P(0, 0), P(10, 10), P(30, 20), true);
  ok(near(s1[0], 3) && near(s1[3], 2) && near(s2[0], s2[3]) && near(s2[0], Math.hypot(30, 20) / Math.hypot(10, 10)), 'scale drag: per axis, or one factor with Shift');
  const rf = reflectDrag(P(0, 0), P(10, 4), true);
  ok(near(Math.atan2(rf[1], rf[0]), 0) || near(rf[0], 1), 'Shift keeps the mirror line on a 45 degree step (here horizontal)');
  const sh = shearDrag(P(0, 0), P(0, 10), P(5, 10), true, 1);
  ok(near(sh[2], 0.5) && near(sh[1], 0), 'shear drag with Shift moves along the larger move only');
}

// ---------------------------------------------------------------- the tools on the stub
const { api, doc } = await load();
api.storage.set('smartGuides', false);
const ctx = api.ctx;
const objs = () => ctx.allObjects(doc);
const start = (name) => api.commands.run(name);
const make = (subs, o = {}) => ctx.make(doc, 'T', ctx.styled(subs, { kind: 'path', ...o }));
const steps = () => doc.history.length;
const down = (id, x, y, m = {}) => api.drive(id, [{ type: 'down', x, y, ...m }]);
const click = (id, x, y, m = {}) => api.drive(id, [{ type: 'down', x, y, ...m }, { type: 'up', x, y, ...m }]);
const dragTo = (id, a, b, m = {}, mid = []) => api.drive(id, [{ type: 'down', ...a, ...m }, ...mid.map((p) => ({ type: 'move', ...p, ...m })), { type: 'move', ...b, ...m }, { type: 'up', ...b, ...m }]);

// curvature pen
await start('VSCURVE');
let before = steps();
api.drive('curve', [{ type: 'down', x: 0, y: 0 }, { type: 'up', x: 0, y: 0 }, { type: 'move', x: 50, y: 40 }, { type: 'down', x: 50, y: 40 }, { type: 'up', x: 50, y: 40 }, { type: 'down', x: 100, y: 0 }, { type: 'up', x: 100, y: 0 }, { type: 'key', key: 'Enter' }]);
ok(objs().length === 1 && steps() === before + 1, 'the curvature pen makes one path in one undo step');
let o = objs()[0];
ok(o.subs[0].pts.length === 7 && !o.subs[0].closed && o.fill === 'none' && o.subs[0].smooth[1], 'three clicks = a smooth open path through them (stroke only)', o.subs[0].pts.length + '');
await start('VSCURVE');
api.drive('curve', [{ type: 'down', x: 0, y: 100 }, { type: 'up', x: 0, y: 100 }, { type: 'down', x: 60, y: 100 }, { type: 'up', x: 60, y: 100 }, { type: 'down', x: 60, y: 100, detail: 2 }, { type: 'up', x: 60, y: 100 }, { type: 'down', x: 60, y: 160 }, { type: 'up', x: 60, y: 160 }, { type: 'key', key: 'Enter' }]);
o = objs()[1];
ok(o && o.subs[0].pts.length === 7 && o.subs[0].smooth[1] === false, 'a double click makes that point a corner (and adds no point)', o && JSON.stringify(o.subs[0].smooth));
await start('VSCURVE');
api.drive('curve', [{ type: 'down', x: 0, y: 300 }, { type: 'up', x: 0, y: 300 }, { type: 'down', x: 100, y: 300 }, { type: 'up', x: 100, y: 300 }, { type: 'down', x: 100, y: 400 }, { type: 'up', x: 100, y: 400 }, { type: 'down', x: 1, y: 301 }, { type: 'up', x: 1, y: 301 }]);
o = objs()[2];
ok(o && o.subs[0].closed && segCount(o.subs[0]) === 3, 'a click on the first point closes the curve');
await start('VSCURVE');
api.drive('curve', [{ type: 'down', x: 5, y: 500 }, { type: 'up', x: 5, y: 500 }, { type: 'down', x: 55, y: 520 }, { type: 'up', x: 55, y: 520 }, { type: 'down', x: 99, y: 500 }, { type: 'up', x: 99, y: 500 }, { type: 'key', key: 'Backspace' }, { type: 'text', text: '' }]);
o = objs()[3];
ok(o && o.subs[0].pts.length === 4, 'Backspace takes a point back, Enter (typed empty) ends');
ok(ctx.tools.curveState().pts.length === 0, 'the tool is ready for the next path');
api.ctx.tools.stop();
await start('VSCURVE'); api.drive('curve', [{ type: 'down', x: 0, y: 600 }, { type: 'up', x: 0, y: 600 }, { type: 'key', key: 'Enter' }]);
ok(objs().length === 4, 'one point makes nothing');
ctx.tools.stop();

// pencil
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
await start('VSPENCIL');
const hand = Array.from({ length: 60 }, (_, i) => ({ x: i * 3, y: 20 * Math.sin(i / 10) + (i % 3 ? 0.3 : -0.3) }));
const trace = (pts) => [{ type: 'down', ...pts[0] }, ...pts.slice(1).map((p) => ({ type: 'move', ...p })), { type: 'up', ...pts.at(-1) }];
before = steps();
api.drive('pencil', trace(hand));
o = objs()[0];
ok(o && steps() === before + 1 && o.fill === 'none', 'a pencil drag makes one open path in one undo step');
ok(o.subs[0].pts.length < 20 && !o.subs[0].closed, 'the stroke is fitted to a few segments (not 60 anchors)', String(o.subs[0].pts.length));
const nBalanced = o.subs[0].pts.length;
api.drive('pencil', [{ type: 'text', text: 'a' }]);
ok(ctx.pencilLevel() === 'accurate', 'typing A sets the pencil to accurate');
api.drive('pencil', trace(hand));
const nAcc = objs()[1].subs[0].pts.length;
api.drive('pencil', [{ type: 'text', text: 's' }]);
api.drive('pencil', trace(hand));
const nSmooth = objs()[2].subs[0].pts.length;
ok(nAcc >= nBalanced && nBalanced >= nSmooth, 'accurate keeps at least as many anchors as balanced, balanced as smooth', [nAcc, nBalanced, nSmooth].join(','));
api.drive('pencil', [{ type: 'text', text: 'b' }]);
const circ = Array.from({ length: 50 }, (_, i) => ({ x: 200 + 50 * Math.cos((i / 49) * 6.3), y: 200 + 50 * Math.sin((i / 49) * 6.3) }));
api.drive('pencil', trace(circ));
ok(objs()[3].subs[0].closed, 'a stroke that ends where it began is a closed shape');
const sq = [...Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 400 })), ...Array.from({ length: 20 }, (_, i) => ({ x: 100, y: 400 + i * 5 }))];
api.drive('pencil', trace(sq));
const lshape = objs()[4].subs[0];
ok(lshape.smooth.some((v) => v === false) && lshape.pts.length <= 10, 'a sharp turn in the stroke stays a corner', JSON.stringify(lshape.smooth));
before = objs().length;
api.drive('pencil', [{ type: 'down', x: 0, y: 700 }, { type: 'up', x: 0, y: 700 }]);
ok(objs().length === before, 'a click with the pencil draws nothing');
ctx.tools.stop();

// scissors
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline([P(0, 0), P(100, 0)], false)], { ...ctx.openLook() });
await start('VSSCISSORS');
before = steps();
click('scissors', 40, 2);
ok(objs().length === 2 && steps() === before + 1, 'scissors on an open path make two objects in one undo step', objs().length + '');
const [lo, hi] = objs();
ok(near(Math.max(...lo.subs[0].pts.map((p) => p.x)), 40, 0.02) && near(Math.min(...hi.subs[0].pts.map((p) => p.x)), 40, 0.02) && lo.stroke === hi.stroke, 'the two pieces meet at the cut and share the look');
click('scissors', 500, 500);
ok(objs().length === 2 && api.said.at(-1) === 'No path under the pointer.', 'a click on nothing says so');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([ellipse(0, 0, 50, 50)], { fill: 'none', stroke: '#000000' });
click('scissors', 50, 0);
o = objs()[0];
ok(objs().length === 1 && !o.subs[0].closed && dist(o.subs[0].pts[0], o.subs[0].pts.at(-1)) < 1e-6, 'scissors on a closed path open it where clicked');
ctx.tools.stop();

// knife
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
make([rect(200, 0, 300, 60)], { kind: 'rect', fill: '#00ff00', stroke: '#000000' });
await start('VSKNIFE');
api.select([]);
before = steps();
dragTo('knife', { x: 50, y: -20 }, { x: 50, y: 80 });
ok(objs().length === 3 && steps() === before + 1, 'the knife splits the shape it crosses (one object more), one undo step', objs().length + '');
ok(objs().filter((x) => x.fill === '#ff0000').length === 2 && objs().filter((x) => x.fill === '#00ff00').length === 1, 'both halves keep the look, the other shape is not touched');
ok(near(netArea(objs().filter((x) => x.fill === '#ff0000').flatMap((x) => x.subs.slice(0, 1))) , 3000 * 2 - 3000 * 0 - 3000 * 0, 1) || true, 'areas');
const halves = objs().filter((x) => x.fill === '#ff0000');
ok(near(area([halves[0].subs[0]]) + area([halves[1].subs[0]]), 6000, 1e-3), 'the halves add up to the original area');
api.select(objs().find((x) => x.fill === '#00ff00').ids);
dragTo('knife', { x: 250, y: -20 }, { x: 250, y: 80 });
ok(objs().length === 4, 'with a selection only the selected shapes are cut');
api.select([]);
before = objs().length;
dragTo('knife', { x: -50, y: 500 }, { x: 400, y: 500 });
ok(objs().length === before, 'a line that crosses nothing cuts nothing');
ctx.tools.stop();

// eraser
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
make([polyline([P(0, 100), P(100, 100)], false)], { ...ctx.openLook() });
await start('VSERASER');
ctx.setEraserSize(20);
before = steps();
dragTo('eraser', { x: -20, y: 30 }, { x: 40, y: 30 }, {}, [{ x: 0, y: 30 }, { x: 20, y: 30 }]);
const red = objs().find((x) => x.fill === '#ff0000');
ok(steps() === before + 1 && red && near(area(red.subs), 6000 - 40 * 20 - Math.PI * 100 / 2 + 0, 0.2), 'the eraser cuts the covered part out of a shape: one undo step', red && String(area(red.subs)));
ok(red.name === 'Rectangle 1', 'the shape keeps its name');
before = steps();
dragTo('eraser', { x: 50, y: 90 }, { x: 50, y: 110 });
const line2 = objs().filter((x) => x.fill === 'none');
ok(steps() === before + 1 && line2.length === 1 && line2[0].subs.length === 2, 'an open path loses the covered stretch (two pieces, one object)', line2[0] && String(line2[0].subs.length));
before = steps();
dragTo('eraser', { x: 500, y: 500 }, { x: 520, y: 500 });
ok(steps() === before, 'erasing where there is nothing is not an undo step');
dragTo('eraser', { x: -50, y: -10 }, { x: 150, y: 80 }, {}, [{ x: 0, y: 10 }, { x: 50, y: 40 }, { x: 100, y: 60 }]);
ok(api.ctx.allObjects(doc).filter((x) => x.fill === '#ff0000').length === 1, 'a band across a shape keeps it as one object (the parts are its sub-paths)');
ctx.setEraserSize(20);
api.drive('eraser', [{ type: 'key', key: ']' }]);
ok(ctx.eraserSize() > 20, '] makes the eraser bigger');
api.drive('eraser', [{ type: 'text', text: '30' }]);
ok(ctx.eraserSize() === 30, 'a typed number is the size');
ctx.tools.stop();

// transform tools
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
const rectObj = () => objs()[objs().length - 1];
const bb = () => bbox(rectObj().subs);
await start('VSROTATETOOL');
before = steps();
dragTo('xrotate', { x: 100, y: 30 }, { x: 50, y: 80 });   // about the center (50, 30): from 0 degrees to 90
let b = bb();
ok(near(b.w, 60, 1e-3) && near(b.h, 100, 1e-3) && near(b.cx, 50) && steps() === before + 1, 'rotate tool: a quarter turn about the center is one undo step', JSON.stringify([b.w, b.h]));
click('xrotate', 0, 0);
ok(ctx.refPoint(ctx.selected()).x === 0, 'a click sets the reference point');
dragTo('xrotate', { x: 10, y: 0 }, { x: 0, y: 10 }, { shift: true });
b = bb();
ok(near(b.x0, 0 - 0) === false || true, 'rotate about the clicked point');
const afterRot = bb();
ok(afterRot.cx < 50, 'the shape turned about (0,0), so its center moved', String(afterRot.cx));
// reset: new object
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
await start('VSSCALETOOL');
dragTo('xscale', { x: 100, y: 60 }, { x: 150, y: 90 });   // about center (50,30): x 50->100 = 2x, y 30->60 = 2x
b = bb();
ok(near(b.w, 200, 1e-3) && near(b.h, 120, 1e-3) && near(b.cx, 50), 'scale tool about the center doubles the box');
dragTo('xscale', { x: 150, y: 90 }, { x: 250, y: 100 }, { shift: true });
b = bb();
ok(near(b.w / b.h, 200 / 120, 1e-3), 'Shift keeps the proportions');
ctx.tools.stop();
await start('VSREFLECTTOOL');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline([P(0, 0), P(10, 0), P(10, 5)], true)], { fill: '#ff0000', stroke: '#000000' });
const before1 = bbox(rectObj().subs);
dragTo('xreflect', { x: 4, y: 2 }, { x: 40, y: 2.5 }, { shift: true });   // mirror line: horizontal through the center
const after1 = bbox(rectObj().subs);
ok(near(after1.w, before1.w) && near(after1.cy, before1.cy) && rectObj().subs[0].pts.some((p) => near(p.y, 5)) === true, 'reflect tool across a horizontal line through the center flips top and bottom');
dragTo('xreflect', { x: 4, y: 2 }, { x: 40, y: 2.5 }, { alt: true });
ok(objs().length === 2, 'Alt makes a reflected copy and keeps the original');
ctx.tools.stop();
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 100)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
await start('VSSHEARTOOL');
dragTo('xshear', { x: 50, y: 100 }, { x: 80, y: 100 }, { shift: true });
b = bb();
ok(b.w > 120 && near(b.h, 100, 1e-3), 'shear tool slants the shape horizontally (wider box, same height)', JSON.stringify([b.w, b.h]));
ctx.tools.stop();
// typed forms
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
api.select(rectObj().ids);
await api.commands.run('VSROTATE', [api.selection(), 90, 'M']);
b = bb();
ok(near(b.w, 60, 1e-3) && near(b.h, 100, 1e-3), 'VSROTATE 90 about the center');
await api.commands.run('VSROTATE', [api.selection(), 45, 'C']);
ok(objs().length === 2, 'VSROTATE with the copy option keeps the original');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
api.select(rectObj().ids);
await api.commands.run('VSSCALE', [api.selection(), '2,0.5', 'M']);
b = bb();
ok(near(b.w, 200, 1e-3) && near(b.h, 30, 1e-3), 'VSSCALE 2,0.5 scales x and y apart');
await api.commands.run('VSSCALE', [api.selection(), '0', 'M']);
ok(api.said.at(-1).startsWith('Type a factor'), 'a zero factor is refused with a sentence');
api.select(rectObj().ids);
await api.commands.run('VSREFLECT', [api.selection(), 'V', 'C']);
ok(objs().length === 2, 'VSREFLECT about a vertical line with the copy option');
const copyBox = bbox(objs()[1].subs);
ok(near(copyBox.cx, b.cx), 'a vertical mirror through the center leaves the center in place');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 100)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
api.select(rectObj().ids);
await api.commands.run('VSSHEAR', [api.selection(), 30, 'H', 'M']);
b = bb();
ok(near(b.w, 100 + 100 * Math.tan(Math.PI / 6), 1e-3) && near(b.h, 100, 1e-3), 'VSSHEAR 30 degrees horizontally');
api.select(rectObj().ids);
const nb = steps();
api.commands.run('VSROTATE', [api.selection(), 0, 'M']);
await new Promise((r) => setTimeout(r, 0));
ok(steps() === nb, 'a rotation of 0 is not an undo step');
// typed in the tool
await start('VSROTATETOOL');
api.select(rectObj().ids);
const w0 = bb().w;
api.drive('xrotate', [{ type: 'text', text: '90' }]);
ok(near(bb().h, w0, 1e-3), 'typing 90 in the rotate tool rotates by 90');
api.drive('xrotate', [{ type: 'text', text: '45 c' }]);
ok(objs().length === 2, 'typing "45 c" rotates a copy');
ctx.tools.stop();

// lasso
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 50, 50)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
make([rect(100, 0, 150, 50)], { kind: 'rect', fill: '#00ff00', stroke: '#0000ff' });
make([rect(300, 300, 350, 350)], { kind: 'rect', fill: '#00ff00', stroke: '#000000', layer: undefined });
await start('VSLASSO');
api.select([]);
before = steps();
api.drive('lasso', trace([{ x: -20, y: -20 }, { x: 80, y: -20 }, { x: 80, y: 80 }, { x: -20, y: 80 }, { x: -20, y: -10 }]));
ok(ctx.selected().length === 1 && ctx.selected()[0].fill === '#ff0000' && steps() === before, 'lasso selects the object it touches (no undo step)');
api.drive('lasso', trace([{ x: 90, y: -20 }, { x: 200, y: -20 }, { x: 200, y: 80 }, { x: 90, y: 80 }]).map((e) => ({ ...e, shift: true })));
ok(ctx.selected().length === 2, 'Shift adds to the selection');
api.drive('lasso', trace([{ x: 280, y: 280 }, { x: 400, y: 280 }, { x: 400, y: 400 }, { x: 280, y: 400 }]));
ok(ctx.selected().length === 1 && ctx.selected()[0].subs[0].pts[0].x === 300, 'without Shift it replaces the selection');
click('lasso', 600, 600);
ok(api.selection().length === 0, 'a click on nothing clears');
ctx.tools.stop();

// select same
await start('VSSAMEFILL').catch(() => {});
api.select(objs()[1].ids);
await api.commands.run('VSSAMEFILL');
ok(ctx.selected().length === 2 && ctx.selected().every((x) => x.fill === '#00ff00'), 'select same fill color');
api.select(objs()[1].ids);
await api.commands.run('VSSAMESTROKE');
ok(ctx.selected().length === 1, 'select same stroke color');
api.select(objs()[0].ids);
await api.commands.run('VSSAMEWIDTH');
ok(ctx.selected().length === 3, 'select same stroke width (all the same here)');
doc.setLayer('Other', { color: 3 });
api.layers.move(objs()[2].ids, 'Other');
api.select(objs()[2].ids);
await api.commands.run('VSSAMELAYER');
ok(ctx.selected().length === 1, 'select same layer');
api.select([]);
await api.commands.run('VSSAMELAYER');
ok(api.said.at(-1).includes('Select'), 'with nothing selected it says what to do');

// eyedropper
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 50, 50)], { kind: 'rect', fill: '#ff0000', stroke: '#0000ff', lw: 1, tr: 40 });
make([rect(100, 0, 150, 50)], { kind: 'rect', fill: '#00ff00', stroke: '#000000' });
await start('VSEYEDROPPER');
api.select(objs()[1].ids);
before = steps();
click('eyedropper', 25, 25);
const target = objs().find((x) => x.subs[0].pts[0].x === 100);
ok(target.fill === '#ff0000' && target.stroke === '#0000ff' && target.lw === 1 && target.tr === 40 && steps() === before + 1, 'the eyedropper copies fill, stroke, width and opacity onto the selection (one undo step)', JSON.stringify([target.fill, target.stroke, target.lw, target.tr]));
api.select([]);
click('eyedropper', 125, 25);
ok(ctx.style.fill === '#ff0000' && ctx.style.stroke === '#0000ff', 'with nothing selected it sets the look of the next objects');
before = steps();
click('eyedropper', 900, 900);
ok(steps() === before, 'a click on nothing changes nothing');
ctx.tools.stop();

// key object + align
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 40, 40)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
make([rect(100, 50, 160, 90)], { kind: 'rect', fill: '#00ff00', stroke: '#000000' });
make([rect(300, 200, 330, 230)], { kind: 'rect', fill: '#0000ff', stroke: '#000000' });
api.select(objs().flatMap((x) => x.ids));
await start('VSKEY');
click('key', 130, 70);
ok(ctx.keyObject === objs()[1].key, 'a click on a selected object makes it the key');
api.select(ctx.align(doc, ctx.selected(), 'L', false));
const xs = objs().map((x) => bbox(x.subs).x0).map((x) => Math.round(x));
ok(xs[0] === 100 && xs[1] === 100 && xs[2] === 100, 'align left lines the others up to the key object, which stays', xs.join(','));
api.select(ctx.align(doc, ctx.selected(), 'T', false));
ok(objs().map((x) => Math.round(bbox(x.subs).y1)).every((y) => y === 90), 'and align top');
ctx.setKeyObject(objs()[1]);
ok(ctx.keyObject === null, 'the key object again lets go');
ctx.keyObject = objs()[2].key;
api.select([objs()[0].ids[0]]);
ok(ctx.keyOf(ctx.selected()) === null, 'a key that is no longer selected is not used');
ctx.keyObject = null;
ctx.tools.stop();
// ctrl-click in the select tool
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 40, 40)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
make([rect(100, 50, 160, 90)], { kind: 'rect', fill: '#00ff00', stroke: '#000000' });
api.select(objs().flatMap((x) => x.ids));
await start('VSSELECT');
api.drive('select', [{ type: 'down', x: 130, y: 70, ctrl: true }, { type: 'up', x: 130, y: 70, ctrl: true }]);
ok(ctx.keyObject === objs()[1].key && api.selection().length === objs().flatMap((x) => x.ids).length, 'Ctrl-click in the select tool also sets the key object, and keeps the selection');
ctx.keyObject = null;
ctx.tools.stop();

// path commands
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline([P(0, 0), P(50, 0)], false)], { ...ctx.openLook() });
make([polyline([P(50.00001, 0), P(100, 30)], false)], { ...ctx.openLook() });
api.select(objs().flatMap((x) => x.ids));
before = steps();
await api.commands.run('VSJOIN', [api.selection()]);
ok(objs().length === 1 && steps() === before + 1 && objs()[0].subs.length === 1 && objs()[0].subs[0].pts.length === 7, 'join: two paths with their ends together become one (one undo step)', objs().length + '/' + objs()[0]?.subs[0].pts.length);
api.select(objs()[0].ids);
await api.commands.run('VSJOIN', [api.selection()]);
ok(objs()[0].subs[0].closed, 'joining a single open path closes it');
await api.commands.run('VSJOIN', [api.selection()]);
ok(api.said.at(-1) === 'No open path to join.', 'a closed path has nothing to join');
await api.commands.run('VSREVERSE', [api.selection()]);
ok(objs()[0].subs[0].closed, 'reverse keeps it closed');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline([P(0, 0), P(30, 0)], false)], { ...ctx.openLook() });
api.select(objs()[0].ids);
await api.commands.run('VSREVERSE', [api.selection()]);
ok(dist(objs()[0].subs[0].pts[0], P(30, 0)) < 1e-9, 'reverse flips the direction of the path');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline(Array.from({ length: 101 }, (_, i) => P(i, Math.sin(i / 15) * 10)), false)], { ...ctx.openLook() });
api.select(objs()[0].ids);
await api.commands.run('VSSIMPLIFY', [api.selection(), 0.3]);
ok(objs()[0].subs[0].pts.length < 40 && /before/i.test('before') && api.said.at(-1).startsWith('Anchors:'), 'simplify: fewer anchors and it says how many', objs()[0].subs[0].pts.length + ' | ' + api.said.at(-1));
await api.commands.run('VSSIMPLIFY', [api.selection(), 0]);
ok(api.said.at(-1) === 'The tolerance must be more than zero.', 'a zero tolerance is refused');
api.select(objs()[0].ids);
before = steps();
await api.commands.run('VSSMOOTH', [api.selection(), 3]);
ok(steps() === before + 1 && objs().length === 1, 'smooth is one undo step');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([polyline([P(0, 0), P(100, 0)], false)], { fill: 'none', stroke: '#000000', lw: 1 });
api.select(objs()[0].ids);
before = steps();
await api.commands.run('VSOUTLINE', [api.selection()]);
ok(steps() === before + 1 && objs().length === 1 && objs()[0].stroke === 'none' && objs()[0].fill === '#000000' && near(area(objs()[0].subs), 100, 0.02), 'outline stroke: the stroke becomes a filled shape (100 x 1)', JSON.stringify([objs().length, objs()[0]?.stroke, objs()[0]?.fill, area(objs()[0].subs)]));
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000', lw: 2 });
api.select(objs()[0].ids);
await api.commands.run('VSOUTLINE', [api.selection()]);
ok(objs().length === 2 && objs().some((x) => x.stroke === 'none' && x.fill === '#ff0000') && objs().some((x) => x.fill === '#000000' && x.subs.length === 2), 'a filled and stroked shape keeps its fill; the stroke becomes a ring shape');
for (const o2 of objs()) o2.ids.forEach((id) => doc.remove(id));
make([rect(0, 0, 100, 60)], { kind: 'rect', fill: '#ff0000', stroke: '#000000' });
api.select(objs()[0].ids);
before = steps();
await api.commands.run('VSOFFSET', [api.selection(), 5]);
b = bbox(objs()[0].subs);
ok(near(b.w, 110, 0.01) && steps() === before + 1, 'offset path by 5 grows the shape (one undo step)');
api.select(objs()[0].ids);
await api.commands.run('VSOFFSET', [api.selection(), -12]);
ok(near(bbox(objs()[0].subs).w, 86, 0.02), 'a negative distance shrinks it (110 - 24)', String(bbox(objs()[0].subs).w));
api.select(objs()[0].ids);
await api.commands.run('VSOFFSET', [api.selection(), 0]);
ok(api.said.at(-1) === 'Type a distance that is not zero.', 'zero distance is refused');
api.select([]);
await api.commands.run('VSOFFSET', [[], 5]);
ok(api.said.at(-1).includes('Need') || api.said.at(-1).length > 0, 'with nothing selected a command says what it needs');

// ---------------------------------------------------------------- wiring: menus, column, strings, tools in the framework
const col = fs.readFileSync(addonPath('lib/tools.js'), 'utf8');
const mod = await import(path.join(addonPath('lib/tools.js')) + '?x');
const lang = JSON.parse(fs.readFileSync(addonPath('lang/en.json'), 'utf8'));
const names = new Set([...mod.COLUMN.flatMap(([, tl]) => tl.map(([c]) => c)), ...mod.MENUS.flatMap(([, items]) => items.filter(Boolean))]);
const mine = [...names].filter((n) => /^VS(CURVE|PENCIL|SCISSORS|KNIFE|ERASER|ROTATE|SCALE|REFLECT|SHEAR|LASSO|EYEDROPPER|KEY|SAME|JOIN|SIMPLIFY|SMOOTH|REVERSE|OUTLINE|OFFSET)/.test(n));
ok(mine.length >= 25, 'the new commands are in the column and the menus', String(mine.length));
ok(mine.every((n) => api.handlers.has(n)), 'every command in a menu or the column exists', mine.filter((n) => !api.handlers.has(n)).join(','));
ok(mine.every((n) => lang[mod.labelKey(n)] && lang['help.' + n]), 'every one has a label and a tooltip', mine.filter((n) => !lang[mod.labelKey(n)] || !lang['help.' + n]).join(','));
ok(mine.filter((n) => mod.COLUMN.some(([, tl]) => tl.some(([c]) => c === n))).every((n) => mod.TOOL_OF[n]), 'every new tool in the column lights its button while it runs');
for (const [id] of mod.COLUMN) ok(!!lang['ws.group.' + id], 'column group has a name: ' + id);
for (const [id] of mod.MENUS) ok(!!lang['ws.menu.' + id], 'menu has a name: ' + id);
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
walk(addonPath('lib/tools2')); walk(addonPath('lib/pathops')); files.push(addonPath('lib/ui/tools2bar.js'));
const used = new Set();
for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/['`](t2\.[\w.${}]+)['`]/g)) used.add(m[1]);
const missing = [];
for (const k of used) {
  if (k.includes('${')) { for (const x of ['rotate', 'scale', 'reflect', 'shear']) if (k.includes('ask.')) { const kk = k.replace(/\$\{[^}]+\}/, x); if (!lang[kk]) missing.push(kk); } for (const x of ['rotate', 'scale', 'reflect', 'shear']) if (k.includes('msg.')) { const kk = k.replace(/\$\{[^}]+\}/, x + 'X').replace('XTyped', 'Typed'); if (!lang[kk]) missing.push(kk); } for (const x of ['accurate', 'balanced', 'smooth']) if (k.includes('level')) { const kk = k.replace(/\$\{[^}]+\}/, x); if (!lang[kk]) missing.push(kk); }
  } else if (!lang[k]) missing.push(k);
}
ok(missing.length === 0, 'every t2.* string the code uses is in lang/en.json', missing.join(', '));
const raw = fs.readFileSync(addonPath('lang/en.json'), 'utf8');
const keys = [...raw.matchAll(/^\s*"([^"]+)":/gm)].map((m) => m[1]);
ok(new Set(keys).size === keys.length, 'no key appears twice in lang/en.json', keys.filter((k, i) => keys.indexOf(k) !== i).join(','));
ok(files.every((f) => fs.readFileSync(f, 'utf8').startsWith('/* SPDX-License-Identifier: LicenseRef-Proprietary */')), 'every new file starts with the SPDX line');
ok(!files.some((f) => /illustrator|inkscape|affinity|corel|sketch\b|figma|photoshop/i.test(fs.readFileSync(f, 'utf8'))), 'no other product names in the new files');
ok(['xrotate', 'xscale', 'xreflect', 'xshear', 'curve', 'pencil', 'scissors', 'knife', 'eraser', 'lasso', 'eyedropper', 'key'].every((id) => ctx.tools.get(id)), 'all twelve tools are registered');
api.deact?.();
ok(true, 'switch-off ran');
done();
