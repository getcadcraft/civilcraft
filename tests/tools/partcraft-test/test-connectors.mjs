#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-connectors.mjs — connector frame maths (connectors.js): placements, flip, turn, offset, frame to frame, snap kind, lost reference. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const C = await import(DEV + '/connectors.js');
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let f = C.frame({ place: { kind: 'face', o: [1, 2, 3], n: [0, 0, 2] } });
ok(near(f.o, [1, 2, 3]) && near(f.z, [0, 0, 1]), 'face frame');
ok(near(dot(f.x, f.y) ? [1] : [0], [0]) && near(f.z, require_cross(f.x, f.y)), 'right hand');
function require_cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
f = C.frame({ place: { kind: 'axis', o: [0, 0, 0], d: [1, 0, 0] }, offset: 5 });
ok(near(f.o, [5, 0, 0]) && near(f.z, [1, 0, 0]), 'axis + offset');
f = C.frame({ place: { kind: 'axis', o: [0, 0, 0], d: [1, 0, 0] }, flip: true, offset: 5 });
ok(near(f.o, [-5, 0, 0]) && near(f.z, [-1, 0, 0]) && near(require_cross(f.x, f.y), f.z), 'flip');
f = C.frame({ place: { kind: 'vertex', p: [4, 4, 4] } });
ok(near(f.o, [4, 4, 4]) && near(f.z, [0, 0, 1]), 'vertex');
f = C.frame({ place: { kind: 'edge', a: [0, 0, 0], b: [10, 0, 0] } });
ok(near(f.o, [5, 0, 0]) && near(f.z, [1, 0, 0]), 'edge middle, along edge');
f = C.frame({ place: { kind: 'edge', a: [0, 0, 0], b: [10, 0, 0], n: [0, 1, 0] } });
ok(near(f.z, [0, 1, 0]), 'edge with a face normal');
f = C.frame({ place: { kind: 'typed', origin: [1, 1, 1], angles: [0, 90] } });
ok(near(f.z, [1, 0, 0]), 'typed angles');
const t0 = C.frame({ place: { kind: 'vertex', p: [0, 0, 0] } }), t1 = C.frame({ place: { kind: 'vertex', p: [0, 0, 0] }, turn: 90 });
ok(near(t1.x, t0.y) && near(t1.z, t0.z), 'turn 90 about Z');
// frame to frame: B (identity) moves so its connector meets A's, Z against Z
const fa = C.frame({ place: { kind: 'face', o: [10, 0, 0], n: [1, 0, 0] } }), fb = C.frame({ place: { kind: 'face', o: [0, 0, 0], n: [0, 0, 1] } });
const T = C.align(fa, fb), fw = C.toWorld(fb, T);
ok(near(fw.o, fa.o) && near(fw.z, [-1, 0, 0]) && near(fw.x, fa.x), 'align opposed');
const T2 = C.align(fa, fb, false), fw2 = C.toWorld(fb, T2);
ok(near(fw2.o, fa.o) && near(fw2.z, fa.z), 'align same direction');
ok(C.snapKindFirst({ kind: 'revolute' }) === 'revolute' && C.snapKindFirst({}) === 'rigid' && C.snapKindFirst({ kind: 'weld' }) === 'rigid', 'snap kind');
const lost = C.resolve({ place: { kind: 'vertex', p: [1, 0, 0] } }, null);
ok(lost.lost === true, 'lost flagged');
const kept = C.resolve({ place: { kind: 'vertex', p: [1, 0, 0] } }, { kind: 'vertex', p: [2, 0, 0] });
const gone = { ...kept, lost: true };
ok(near(C.frameOf(gone).o, [2, 0, 0]), 'lost keeps last frame');
console.log(fails ? `${fails} FAILED of ${n}` : `ok ${n} checks`); process.exit(fails ? 1 : 0);
