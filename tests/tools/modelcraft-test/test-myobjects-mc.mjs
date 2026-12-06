#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.13 PO.3: ModelCraft's bodyPolys (my-objects-mc.js): an object file's body (millimetres) as polygons in metres. DOM-free.
import { bodyPolys } from '../../public_html/assets/apps/modelcraft/dev/my-objects-mc.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const box = bodyPolys({ type: 'box', x: -215.9, y: -381, z: 558.8, w: 431.8, d: 381, h: 304.8 });
ok(box && box.length === 6 && box.every((p) => p.loops[0].length === 4), 'a box is six quads');
const all = box.flatMap((p) => p.loops[0]);
const r = (v) => Math.round(v * 1e9) / 1e9;
ok(r(Math.min(...all.map((p) => p[0]))) === -0.2159 && r(Math.max(...all.map((p) => p[0]))) === 0.2159, 'x runs -0.2159 to 0.2159 m');
ok(r(Math.min(...all.map((p) => p[1]))) === -0.381 && r(Math.max(...all.map((p) => p[1]))) === 0, 'y runs -0.381 to 0 m');
ok(r(Math.min(...all.map((p) => p[2]))) === 0.5588 && r(Math.max(...all.map((p) => p[2]))) === 0.8636, 'z runs 0.5588 to 0.8636 m');
// outward: every quad's normal points away from the box centre
const cen = [0, -0.1905, 0.7112];
const sub = (a, b) => a.map((x, i) => x - b[i]), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
ok(box.every((p) => { const [a, b, c] = p.loops[0]; return dot(cr(sub(b, a), sub(c, a)), sub(a, cen)) > 0; }), 'every face looks outward');
const mesh = bodyPolys({ type: 'mesh', positions: [0, 0, 0, 1000, 0, 0, 0, 1000, 0, 0, 0, 1000], indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3] });
ok(mesh && mesh.length === 4 && mesh[0].loops[0][1][1] === 1, 'a mesh is its triangles, 1000 mm = 1 m');
const bad = bodyPolys({ type: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 7, 0, 1, 2] });
ok(bad && bad.length === 1, 'a triangle with an index out of range is skipped, the rest kept');
ok(bodyPolys(null) === null && bodyPolys({}) === null && bodyPolys({ type: 'box', w: 0, d: 1, h: 1 }) === null && bodyPolys({ type: 'mesh', positions: [], indices: [] }) === null, 'no body, an empty or zero-size one gives null');
ok(bodyPolys({ type: 'mesh', positions: new Array(9).fill(0), indices: new Array(600003).fill(0) }) === null, 'over 200,000 triangles gives null');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
