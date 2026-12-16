/* SPDX-License-Identifier: Apache-2.0 */
// node tools/bimcraft-test/mass-faces-test.mjs   (MW.594 lane 1 kernel; no browser, no IFC)
import * as F from '../../public_html/assets/apps/bimcraft/dev/mass-faces.js';
let bad = 0;
const ok = (c, l, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c ? ' ' + JSON.stringify(d) : '')); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const throws = (f) => { try { f(); return null; } catch (e) { return e.key || e.message; } };
const box = { pts: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]], z0: 0, h: 9600 };
let m = F.measure(box, 3200);
ok(near(m.footprint_m2, 80) && near(m.volume_m3, 768) && m.floors === 3 && near(m.gross_m2, 240), 'box measures', m);
const up = F.moveFace(box, 'top', 3000); m = F.measure(up, 3200);
ok(up.h === 12600 && m.floors === 4 && near(m.gross_m2, 320) && near(m.volume_m3, 1008), 'top up 3 m: 4 floors, 320 m2', m);
ok(throws(() => F.moveFace(box, 'top', -9600)) === 'model.err.massface.flat', 'top to nothing refused');
const out = F.moveFace(box, 1, 2000);   // edge 1 = x=10000 side
ok(near(F.measure(out).footprint_m2, 96) && out.pts[1][0] === 12000 && out.pts[2][0] === 12000, 'side out 2 m: footprint 96 m2', out.pts);
const inn = F.moveFace(box, 0, -1000);
ok(near(F.measure(inn).footprint_m2, 70), 'side in 1 m: 70 m2');
ok(throws(() => F.moveFace(box, 1, -10000)) !== null, 'side through the far wall refused');
ok(F.moveFace(box, 'bottom', 1000).h === 10600 && F.moveFace(box, 'bottom', 1000).z0 === -1000, 'bottom down');
// L footprint: 12 x 10 with a 6 x 5 corner cut away, area 90
const L = { pts: [[0, 0], [12000, 0], [12000, 5000], [6000, 5000], [6000, 10000], [0, 10000]], z0: 0, h: 6400 };
ok(near(F.measure(L, 3200).footprint_m2, 90), 'L area 90');
const L2 = F.moveFace(L, 3, 3000);   // edge 3: (6000,5000)->(6000,10000), outward +x
ok(near(F.measure(L2).footprint_m2, 105) && L2.pts[2][0] === 12000 || L2.pts[3][0] === 9000, 'L inner face out', L2.pts);
ok(throws(() => F.moveFace(L, 3, -7000)) !== null, 'L inner face pushed through the far wall refused');
const L3 = F.moveFace(L, 2, 2000);   // edge 2: (12000,5000)->(6000,5000), outward +y: moves into the notch
ok(near(F.measure(L3).footprint_m2, 90 + 12) || near(F.measure(L3).footprint_m2, 102), 'L notch edge up 2 m', F.measure(L3));
// pulled block
const bay = F.pullBlock(box, 1, { u0: 2000, u1: 6000, v0: 0, v1: 9600 }, 4000);   // full height: stays one prism
ok(bay.bodies.length === 1 && bay.bodies[0].pts.length === 8 && near(F.measure(bay).volume_m3, 768 + 4 * 4 * 9.6), 'full-height bay: one prism, volume adds', F.measure(bay));
const blk = F.pullBlock(box, 1, { u0: 2000, u1: 6000, v0: 3200, v1: 6400 }, 4000);
m = F.measure(blk, 3200);
ok(blk.bodies.length === 2 && near(m.volume_m3, 768 + 4 * 4 * 3.2) && near(m.gross_m2, 240 + 16), 'partial-height block: two bodies, volume and GFA add', m);
ok(F.bodyFaces(blk.bodies[1]).length === 6, 'block has 6 faces');
const nt = F.pushRegion(box, 1, { u0: 2000, u1: 6000 }, 1500);
ok(near(F.measure(nt).volume_m3, 768 - 1.5 * 4 * 9.6), 'pushed notch removes volume');
ok(throws(() => F.pullBlock(box, 1, { u0: 9000, u1: 12000 }, 1000)) === 'model.err.massface.region', 'region off the edge refused');
// 3D drag (mass-drag.js): the face a ray hits, the drag and the Ctrl drag
const D = await import('../../public_html/assets/apps/bimcraft/dev/mass-drag.js');
let h = D.pickFace(box, [5000, 4000, 20000], [0, 0, -1]);
ok(h && h.face === 'top' && near(h.point[2], 9600), 'ray from above hits the roof', h);
h = D.pickFace(box, [20000, 4000, 4000], [-1, 0, 0]);
ok(h && h.face === 1 && near(h.point[0], 10000), 'ray from the side hits side 2 (the near one)', h);
ok(D.pickFace(box, [20000, 40000, 4000], [-1, 0, 0]) === null, 'a ray past the mass hits nothing');
ok(near(D.alongNormal([15000, -5000, 4000], [-1000, 5000, 0], [10000, 0, 4000], [1, 0, 0]), 4000), 'distance along the normal under the pointer');
ok(D.alongNormal([5000, 4000, 20000], [0, 0, -1], [5000, 4000, 9600], [0, 0, 1]) === null, 'looking straight down the normal: no distance');
let g = D.dragSolid(box, 0, 1, 2500);
ok(g.bodies.length === 1 && g.bodies[0].pts[1][0] === 12500 && g.bodies[0].pts[2][0] === 12500, 'drag side exactly 2.5 m, neighbours follow', g.bodies[0].pts);
let c = D.dragSolid(box, 0, 1, 3000, true); m = F.measure(c, 3200);
ok(c.bodies.length === 2 && near(m.volume_m3, 768 + 8 * 3 * 9.6) && near(m.gross_m2, 240 + 72), 'Ctrl drag a side: a new block', m);
ok(D.dragSolid(box, 0, 'top', 3200, true).bodies[1].z0 === 9600, 'Ctrl drag the roof: a block on top');
ok(throws(() => D.dragSolid(box, 0, 1, -100, true)) === 'model.err.massface.dist', 'a copy cannot be pulled inward');
ok(D.dragSolid(c, 0, 1, 1000).bodies[1].pts.every((q) => q[0] >= 11000), 'the block standing on a moved face goes with it');
ok(D.dragSolid(D.dragSolid(box, 0, 'top', 3200, true), 0, 'top', 1000).bodies[1].z0 === 10600, 'a block on the roof goes up with it');
ok(throws(() => D.dragSolid(c, 1, c.bodies[1].pts.findIndex((q, i, P) => q[0] === 10000 && P[(i + 1) % 4][0] === 10000), 500)) === 'model.err.massface.shape', 'a block pushed into the mass is refused');
ok(throws(() => D.dragSolid(box, 0, 1, -10000)) !== null, 'side dragged through the far wall refused');
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
