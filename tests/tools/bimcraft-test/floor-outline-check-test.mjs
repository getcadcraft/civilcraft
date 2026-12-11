#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** floor-outline-check-test.mjs — MW.490: picked walls joined into an outline, and the four problem kinds of checkOutline. */
import { joinEdges, outlineOf, checkOutline, wallEdge, resolveFace } from '../../public_html/assets/apps/bimcraft/dev/floor-outline.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m, JSON.stringify(d).slice(0, 300)); } };
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);
const near = (p, q, tol = 0.01) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol;
const W = (guid, a, b, t = 200) => ({ guid, a, b, t, storey: 's', bulge: 0 });
// a 5000 x 4000 room, centre lines; walls drawn end to end counter-clockwise (the joins are square at 200 thick)
const room = [W('w1', [0, 0], [5000, 0]), W('w2', [5000, 0], [5000, 4000]), W('w3', [5000, 4000], [0, 4000]), W('w4', [0, 4000], [0, 0])];
const pick = (...g) => g.map((x) => ({ wall: x, face: 'inner' }));

// join: inner faces of four walls → the clear room 4800 x 3800
let r = outlineOf(pick('w1', 'w2', 'w3', 'w4'), room);
ok(r.closed && r.points.length === 4 && !r.errors.length, 'four walls close', r);
ok(Math.abs(area(r.points) - 4800 * 3800) < 1, 'inner area is the clear room', area(r.points));
r = outlineOf([{ wall: 'w1', face: 'outer' }, { wall: 'w2', face: 'outer' }, { wall: 'w3', face: 'outer' }, { wall: 'w4', face: 'outer' }], room, [2500, 2000]);
ok(Math.abs(area(r.points) - 5200 * 4200) < 1, 'outer area', area(r.points));
r = outlineOf(['w1', 'w2', 'w3', 'w4'].map((g) => ({ wall: g, face: 'centre' })), room);
ok(Math.abs(area(r.points) - 5000 * 4000) < 1, 'centre-line area', area(r.points));
// any order of picking the same ring gives the same room; walls that run the other way too
r = outlineOf(pick('w3', 'w4', 'w1', 'w2'), [W('w1', [5000, 0], [0, 0]), room[1], room[2], W('w4', [0, 0], [0, 4000])]);
ok(r.closed && Math.abs(area(r.points) - 4800 * 3800) < 1, 'start anywhere, reversed walls', r);
// three walls: open, the two loose ends named
r = outlineOf(pick('w1', 'w2', 'w3'), room);
ok(!r.closed && r.open && r.errors.length === 0 && r.points.length === 4, 'three walls open', r);
const cp = checkOutline(r.points, { closed: false });
ok(cp.filter((p) => p.kind === 'open').length === 2, 'two open ends', cp);
// parallel neighbours are an error naming both
r = outlineOf(pick('w1', 'w3'), room);
ok(r.errors.some((e) => e.kind === 'parallel' && e.edges[0] === 1 && e.edges[1] === 2), 'parallel named', r.errors);
// walls that nearly meet join at the crossing of their lines; a crossing far past the ends is an error
const gap = [W('a', [0, 0], [4900, 0]), W('b', [5000, 100], [5000, 4000])];
let j = joinEdges(['a', 'b'].map((g) => wallEdge(gap, gap.find((x) => x.guid === g), 'centre')), { close: false });
ok(!j.errors.length && j.points.some((p) => near(p, [5000, 0])), 'near miss joins at the crossing', j);
const farw = [W('a', [0, 0], [2000, 0]), W('b', [5000, 100], [5000, 4000])];
j = joinEdges(['a', 'b'].map((g) => wallEdge(farw, farw.find((x) => x.guid === g), 'centre')), { close: false });
ok(j.errors.some((e) => e.kind === 'far'), 'far crossing is an error', j);
// curved wall refused
ok(wallEdge(room, { ...room[0], bulge: 0.5 }, 'centre').error === 'model.fl.pick.curved', 'curved refused');
ok(resolveFace('inner', room[0], [2500, 2000]) === 'left' && resolveFace('outer', room[0], [2500, 2000]) === 'right', 'inner is toward the middle');
// mixed: two walls then two clicked corners
r = outlineOf([...pick('w1', 'w2'), { p: [2500, 4000] }, { p: [0, 4000] }].map((x) => (x.wall ? { ...x, face: 'centre' } : x)), room);
ok(r.closed && r.points.length === 5 && Math.abs(area(r.points) - 5000 * 4000) < 1, 'mixed makes one outline', r);
ok(!checkOutline(r.points).length, 'mixed outline is clean', checkOutline(r.points));

// checkOutline
ok(!checkOutline([[0, 0], [4000, 0], [4000, 3000], [0, 3000]]).length, 'rectangle clean');
let c = checkOutline([[0, 0], [4000, 3000], [4000, 0], [0, 3000]]);
ok(c.length === 1 && c[0].kind === 'crosses' && near(c[0].at, [2000, 1500]) && c[0].edges.join() === '1,3', 'figure of eight', c);
c = checkOutline([[0, 0], [4000, 0], [4000, 3000], [2000, 3000], [2000, 0], [0, 0.2], [0, 3000]]);
ok(c.some((p) => p.kind === 'overlap' || p.kind === 'crosses'), 'overlap or touch found', c);
c = checkOutline([[0, 0], [4000, 0], [4000, 3000], [0, 3000], [2000, 3000]]);
ok(c.some((p) => p.kind === 'overlap' && p.edges.join() === '3,4' || p.kind === 'overlap'), 'edges laid over each other', c);
c = checkOutline([[0, 0], [50, 0], [50, 50]]);
ok(c.some((p) => p.kind === 'small'), 'small', c);
ok(checkOutline([[0, 0], [10, 0]]).some((p) => p.kind === 'small'), 'two points small');
c = checkOutline([[0, 0], [4000, 0], [4000, 0], [4000, 3000], [0, 3000]]);
ok(c.some((p) => p.kind === 'small' && p.edges), 'repeated corner is small', c);
console.log(`floor-outline-check: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
