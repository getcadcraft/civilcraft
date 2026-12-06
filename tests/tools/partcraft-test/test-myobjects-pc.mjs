#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.13 PO.3: PartCraft's bodyMesh (my-objects-pc.js) and the repair report on it: a box is 12 outward triangles, closed, volume w*d*h. DOM-free.
import { bodyMesh } from '../../public_html/assets/apps/partcraft/dev/my-objects-pc.js';
import * as MI from '../../public_html/assets/apps/partcraft/dev/meshimport.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const m = bodyMesh({ type: 'box', x: -215.9, y: -381, z: 558.8, w: 431.8, d: 381, h: 304.8 });
ok(m && m.indices.length === 36 && m.positions.length === 24, 'a box is 8 points, 12 triangles');
let vol = 0; const P = m.positions, I = m.indices;
for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
ok(Math.abs(vol / (431.8 * 381 * 304.8) - 1) < 1e-12, 'signed volume is w x d x h (outward faces)', vol);
ok(MI.repairMesh(m).report.closed === true, 'the box is a closed solid to the repair');
const tet = bodyMesh({ type: 'mesh', positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3] });
ok(tet && tet.indices.length === 12 && MI.repairMesh(tet).report.closed === true, 'a closed mesh is kept and closed');
const open = bodyMesh({ type: 'mesh', positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 2, 1, 0, 1, 3] });
ok(open && MI.repairMesh(open).report.closed === false, 'an open mesh reports not closed');
const bad = bodyMesh({ type: 'mesh', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 9, 0, 1, 2] });
ok(bad && bad.indices.length === 3, 'a triangle with an index out of range is dropped');
ok(bodyMesh(null) === null && bodyMesh({ type: 'box', w: 0, d: 1, h: 1 }) === null && bodyMesh({ type: 'mesh', positions: [0, NaN, 0], indices: [0, 0, 0] }) === null, 'no body, zero size or a NaN gives null');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
