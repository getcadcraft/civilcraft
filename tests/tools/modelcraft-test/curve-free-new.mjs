#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** curve-free-new.mjs — MW.469: addPoint (mesh/curve.js) with the "free handles on new points" switch on and off.  node tools/modelcraft-test/curve-free-new.mjs */
import { addPoint, fromPoints, handles } from '../../public_html/assets/apps/modelcraft/dev/mesh/curve.js';
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
const sp = fromPoints([[0, 0, 0], [10, 0, 0]]);
const mk = (p) => ({ p, hl: p.slice(), hr: p.slice(), h: 'auto', w: 1, radius: 1, tilt: 0 });
const drag = [15, 8, 0];
const smooth = handles(addPoint(sp, 2, mk([20, 5, 0]))).points[2];
const off = addPoint(sp, 2, mk([20, 5, 0]), { free: false, drag });
ok(off.points[2].h === 'auto', 'off: the point stays smooth (auto)');
ok(sp.points.length === 2, 'the input spline is not changed');
const on = addPoint(sp, 2, mk([20, 5, 0]), { free: true, drag });
const q = on.points[2];
ok(q.h === 'free', 'on: handle type free');
ok(near(q.hr, drag), 'on: the pulled handle is at the pointer');
ok(near(q.hl, smooth.hl), 'on: the other handle has the smooth direction and length', JSON.stringify([q.hl, smooth.hl]));
const front = addPoint(sp, 0, mk([-10, 4, 0]), { free: true, drag: [-12, 9, 0], inFront: true });
ok(front.points[0].h === 'free' && near(front.points[0].hl, [-12, 9, 0]), 'on, in front: the incoming handle is the pulled one');
const noDrag = addPoint(sp, 2, mk([20, 5, 0]), { free: true });
ok(noDrag.points[2].h === 'free' && near(noDrag.points[2].hr, smooth.hr), 'on, a plain click: free with the smooth handles');
const poly = { ...sp, type: 'poly' };
ok(addPoint(poly, 2, mk([20, 5, 0]), { free: true, drag }).points[2].h === 'auto', 'a non-Bézier spline is not given handles');
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
