#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.1120: the handles of the sketch tools Move, Copy and Rotate (sketch-gizmo.js) with numbers.  node tools/partcraft-test/test-sketch-gizmo.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const G = await import(DEV + 'sketch-gizmo.js');
const S = await import(DEV + 'sketch.js');
const ED = await import(DEV + 'sketch-edit.js');
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('  FAIL ' + m); } };
const near = (a, b, m, e = 1e-9) => ok(Math.abs(a - b) <= e, m + ' (' + a + ' vs ' + b + ')');

// parts: fixed size on screen
const p1 = G.gizmoParts([20, 10], 1), p4 = G.gizmoParts([20, 10], 4);
near(p1.x.to[0] - 20, G.PX.arrow, 'arrow length at scale 1');
near(p4.x.to[0] - 20, G.PX.arrow / 4, 'arrow length at scale 4 is the same on the screen');
near(p4.ring.r * 4, G.PX.ring, 'ring radius on the screen');
ok(p1.y.to[0] === 20 && p1.y.to[1] > 10, 'Y arrow points up');

// hit order and misses
const P = G.gizmoParts([0, 0], 1);
ok(G.hitGizmo(P, [0, 0], 3) === 'pivot', 'pivot');
ok(G.hitGizmo(P, [2, 2], 3) === 'pivot', 'pivot before arrows');
ok(G.hitGizmo(P, [40, 0], 3) === 'x', 'X arrow');
ok(G.hitGizmo(P, [0, 40], 3) === 'y', 'Y arrow');
ok(G.hitGizmo(P, [G.PX.squareAt, G.PX.squareAt], 3) === 'free', 'square');
ok(G.hitGizmo(P, [G.PX.squareAt, G.PX.squareAt - G.PX.square + 1], 0) === 'free', 'square inside');
ok(G.hitGizmo(P, [G.PX.ring * Math.cos(2), G.PX.ring * Math.sin(2)], 3) === 'ring', 'ring');
ok(G.hitGizmo(P, [G.PX.ring + 1, 0], 3) === 'x', 'arrow before the ring where they cross');
ok(G.hitGizmo(P, [200, 200], 3) === null, 'miss');
ok(G.hitGizmo(P, [30, 30 + 60], 3) === null, 'miss 2');
// a square drawn on the ring would win over the ring
const wide = G.gizmoParts([0, 0], 1); wide.square.c = [wide.ring.r, 0]; wide.square.half = 5;
ok(G.hitGizmo(wide, [wide.ring.r, 4], 1) === 'free', 'square before ring');

// drags
let d = G.dragMove('x', [5, 5], [35, 12]); ok(d[0] === 30 && d[1] === 0, 'x only');
d = G.dragMove('y', [5, 5], [35, 12]); ok(d[0] === 0 && d[1] === 7, 'y only');
d = G.dragMove('free', [5, 5], [35, 12]); ok(d[0] === 30 && d[1] === 7, 'free both');

// turn: 15° steps, ccw, free, across 180
const o = [0, 0], at = (deg, r = 50) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
near(G.dragTurn(o, at(0), at(90)), 90, 'quarter turn ccw');
near(G.dragTurn(o, at(0), at(-90)), -90, 'quarter turn cw');
near(G.dragTurn(o, at(0), at(22)), 15, '22° rounds to 15');
near(G.dragTurn(o, at(0), at(23)), 30, '23° rounds to 30');
near(G.dragTurn(o, at(0), at(22.3), { free: true }), 22.3, 'Shift frees the angle', 1e-9);
near(G.dragTurn([10, 10], [60, 10], [10, 60]), 90, 'about another pivot');
near(G.dragTurn(o, at(170), at(-170)), 15, 'across 180 the short way');
near(G.dragTurn(o, at(170), at(-170), { prev: 10 }), 15, 'continuous: prev 10 stays 20');
near(G.dragTurn(o, at(170), at(-170), { prev: 170 }), 15, 'prev 170 at the same hand place (170 → -170) near 20 unwrapped to 20');
near(G.dragTurn(o, at(0), at(-175), { prev: 175, free: true }), 185, 'continuous: 175 → 185, not -175');
near(G.dragTurn(o, at(0), at(175), { prev: -175, free: true }), -185, 'continuous the other way');
ok(!Object.is(G.dragTurn(o, at(0), at(1)), -0), 'no negative zero');

// the box middle
const sk = S.newSketch();
ok(sk, 'a sketch');
const r = S.addRect(sk, [0, 0], [40, 20]);
const mid = G.selMiddle(sk, r.lines);
ok(mid && mid[0] === 20 && mid[1] === 10, 'middle of a 40 × 20 rectangle is 20, 10');
ok(G.ownIds(sk, r.lines).size >= 8, 'own ids: lines and points');
const dd = G.snapDelta('x', [20, 10], [55, 33]); ok(dd[0] === 35 && dd[1] === 0, 'snap along X');
const df = G.snapDelta('free', [20, 10], [55, 33]); ok(df[0] === 35 && df[1] === 23, 'snap of the square');

// a gizmo move is the same as transform called directly
const a = S.newSketch(), b = S.newSketch();
const ra = S.addRect(a, [0, 0], [40, 20]), rb = S.addRect(b, [0, 0], [40, 20]);
const mv = G.dragMove('x', [20, 10], [50, 14]);
ED.transform(a, ra.lines, { move: mv });
ED.transform(b, rb.lines, { move: [30, 0] });
ok(JSON.stringify(a.entities) === JSON.stringify(b.entities), 'gizmo move = transform');
const ca = S.newSketch(); const rc = S.addRect(ca, [0, 0], [40, 20]);
ED.transform(ca, rc.lines, { rotate: G.dragTurn([0, 0], [50, 0], at(31), {}), about: [0, 0] });
const q = S.pointXY(ca, S.byId(ca, rc.lines[0]).p2); near(Math.hypot(q[0], q[1]), 40, 'turned about the corner keeps the radius', 1e-9);
near(Math.atan2(q[1], q[0]) * 180 / Math.PI, 30, 'turned 30°', 1e-9);
console.log(bad ? `sketch gizmo: ${bad} of ${n} FAILED` : `sketch gizmo: ${n} checks ok`);
process.exit(bad ? 1 : 0);
