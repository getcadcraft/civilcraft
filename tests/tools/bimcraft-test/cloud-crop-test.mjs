#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// cloud-crop-test.mjs — the crop box of a point cloud (cloud-crop.js) and its saved form on a 3D view (views-bim.js). Pure Node, no browser.
//   node tools/bimcraft-test/cloud-crop-test.mjs
import { keeps, normalizeCrop, fitBounds, unionBounds, moveFace, encodeCrop, decodeCrop, boxToModel, modelToBox, NO_CROP } from '../../public_html/assets/apps/bimcraft/dev/cloud-crop.js';
import { slicePoints } from '../../public_html/assets/apps/bimcraft/dev/cloud-slice.js';
import { encodeView, decodeView } from '../../public_html/assets/apps/bimcraft/dev/views-bim.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

// a box off keeps everything; on, only what is inside (edges count)
const box = normalizeCrop({ on: true, center: [10, 20, 1], size: [4, 2, 2], angle: 0 });
ok(keeps({ ...box, on: false }, [1e6, 0, 0]), 'off keeps all');
ok(keeps(box, [10, 20, 1]) && keeps(box, [12, 21, 2]) && !keeps(box, [12.01, 20, 1]) && !keeps(box, [10, 21.01, 1]) && !keeps(box, [10, 20, 2.01]), 'axis-aligned box');
// hide inside is the opposite, for every point
for (const p of [[10, 20, 1], [0, 0, 0], [12, 21, 2], [13, 20, 1]]) ok(keeps({ ...box, hideInside: true }, p) === !keeps(box, p), 'hide inside is the opposite ' + p);
// turned 30°: the long axis points 30° from X
const t30 = { ...box, angle: 30 }, c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
ok(keeps(t30, [10 + 1.9 * c, 20 + 1.9 * s, 1]), 'inside along the turned long axis');
ok(!keeps(t30, [10 + 2.1 * c, 20 + 2.1 * s, 1]), 'outside along the turned long axis');
ok(!keeps(t30, [10 + 1.9, 20, 1]) || keeps(box, [11.9, 20, 1]), 'the unturned corner differs');
ok(keeps(box, [11.9, 20.9, 1]) && !keeps(t30, [11.9, 20.9, 1]), 'a point the box kept before the turn is cut after it');
ok(keeps(t30, [10 - 0.9 * s, 20 + 0.9 * c, 1]) && !keeps(t30, [10 - 1.1 * s, 20 + 1.1 * c, 1]), 'the short axis, turned');
// the matrices agree with keeps and are inverses
for (const ang of [0, 30, 90, -45, 179]) {
  const b = { ...box, angle: ang }, M = boxToModel(b), I = modelToBox(b);
  const p = [11.3, 20.4, 1.2], q = apply(I, p), back = apply(M, q);
  ok(near(back[0], p[0]) && near(back[1], p[1]) && near(back[2], p[2]), 'inverse at ' + ang);
  ok((Math.abs(q[0]) <= 2 && Math.abs(q[1]) <= 1 && Math.abs(q[2]) <= 1) === keeps(b, p), 'matrix and keeps agree at ' + ang);
}
// far from the origin (a national grid) keeps its millimetres
const far = normalizeCrop({ on: true, center: [4.6e5, 5.2e6, 100], size: [10, 10, 10], angle: 37 });
ok(keeps(far, [4.6e5 + 4.9 * Math.cos(37 * Math.PI / 180), 5.2e6 + 4.9 * Math.sin(37 * Math.PI / 180), 100]) && !keeps(far, [4.6e5 + 5.1 * Math.cos(37 * Math.PI / 180), 5.2e6 + 5.1 * Math.sin(37 * Math.PI / 180), 100]), 'far from the origin');
// fit to a box and to elements (the union of their boxes plus a margin)
const u = unionBounds([{ min: [0, 0, 0], max: [5, 0.2, 3] }, { min: [5, 0, 0], max: [5.2, 4, 3] }, null, { min: [NaN, 0, 0], max: [1, 1, 1] }]);
ok(u.min.join() === '0,0,0' && u.max.join() === '5.2,4,3', 'union skips bad boxes');
const f = fitBounds(u.min, u.max, 0.3);
ok(f.on && f.angle === 0 && near(f.center[0], 2.6) && near(f.size[0], 5.8) && near(f.size[1], 4.6) && near(f.size[2], 3.6), 'fit adds the margin');
ok(keeps(f, [0, 0, 0]) && keeps(f, [5.2, 4, 3]) && !keeps(f, [-0.31, 0, 0]), 'the fitted box wraps the elements');
ok(unionBounds([]) === null, 'no elements, no box');
// moving a face keeps the opposite one where it was, also when turned
for (const ang of [0, 30]) {
  const b = { ...box, angle: ang }, m = moveFace(b, 0, 1, 1), M = boxToModel(b);
  const lo = apply(boxToModel(m), [-m.size[0] / 2, 0, 0]), was = apply(M, [-2, 0, 0]);
  ok(near(m.size[0], 3) && near(lo[0], was[0]) && near(lo[1], was[1]), 'the far face stays at angle ' + ang);
}
ok(moveFace(box, 1, -1, 5).size[1] >= 0.01, 'a face cannot cross the other');
// the saved form and reading a file without one
const enc = encodeCrop({ ...box, angle: 30, hideInside: true });
const dec = decodeCrop(enc);
ok(dec && dec.on && dec.hideInside && dec.angle === 30 && dec.center.join() === '10,20,1' && dec.size.join() === '4,2,2', 'round trip ' + enc);
ok(decodeCrop('') === null && decodeCrop(undefined) === null && decodeCrop('1 2 3') === null && decodeCrop('0 0 0 0 1 1 0 1 0') === null && decodeCrop('0 0 0 1 1 1 NaN 1 0') === null && decodeCrop('0 0 0 1e12 1 1 0 1 0') === null, 'bad text gives none');
ok(normalizeCrop(null).on === false && normalizeCrop(undefined).size.join() === NO_CROP.size.join(), 'a missing box is the plain one');
ok(normalizeCrop({ angle: 190 }).angle === -170 && normalizeCrop({ size: [0, -3, 1] }).size[0] === 0.01 && normalizeCrop({ size: [0, -3, 1] }).size[1] === 3, 'normalised');
// a view saved before has no crop: its text is the old seven numbers and still reads
ok(decodeView(encodeView({ pos: [1, 2, 3], dir: [0, 1, 0], fov: 50 })).crop === undefined, 'an old view has no crop');
// 0.15 MW.627: the plan slice is cut by the box. Cloud positions are the plan's own here (identity), the box is 4 x 2 x 2 about (10, 20, 1) at plan z 1200 +- 50.
{
  const pos = new Float32Array([10, 20, 1200, 11.9, 20.9, 1210, 12.5, 20, 1200, 10, 22, 1200, 10, 20, 1500]);
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const toBox = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -10, -20, -1200, 1];
  const all = slicePoints(pos, 5, I, { cutZ: 1200, thick: 100 });
  ok(all.n === 4, 'with no box the slice has the four points at the cut height');
  const cut = slicePoints(pos, 5, I, { cutZ: 1200, thick: 100, box: { m: toBox, half: [2, 1.5, 100], hide: false } });
  ok(cut.n === 2 && cut.xy[0] === 10 && near(cut.xy[2], 11.9, 1e-5), 'a box keeps only the points inside it (' + cut.n + ')');
  const out = slicePoints(pos, 5, I, { cutZ: 1200, thick: 100, box: { m: toBox, half: [2, 1.5, 100], hide: true } });
  ok(out.n === 2 && out.xy[0] === 12.5, 'hide inside keeps only the points outside it');
  ok(slicePoints(pos, 5, I, { cutZ: 1200, thick: 100, box: null }).n === 4, 'no box = every point');
}
console.log(`cloud-crop-test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
