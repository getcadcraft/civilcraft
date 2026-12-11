#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-slice.mjs (0.14 MW.279): slice-query.js, the outlines and area of a cut: a box, a box with a hole, two pieces, a plane
 * that misses, a plane lying in a face, an open mesh, a cone, a tilted plane, the height table, the script call sliceAt.
 *   node tools/partcraft-test/test-slice.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const Q = await import(DEV + 'slice-query.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

/** A prism up the Y axis over a closed ring of [x, z] (outward faces), with holes; every triangle has its own corners. */
function prism(outer, holes, y0, y1, ring1 = null) {
  const positions = [], indices = [];
  const tri = (...p) => { for (const q of p) { indices.push(positions.length / 3); positions.push(...q); } };
  const area = (r) => r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0);
  [outer, ...holes].forEach((ring, k) => {
    // seen from above (+Y) with x right and −z up, an outer ring goes counter-clockwise when its area in (x, z) is negative
    const wantNegative = k === 0, r = (area(ring) < 0) === wantNegative ? ring : ring.slice().reverse();
    const top = ring1 && k === 0 ? ((area(ring) < 0) === wantNegative ? ring1 : ring1.slice().reverse()) : r;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], c = top[(i + 1) % r.length], d = top[i];
      tri([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]]);
      tri([a[0], y0, a[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]);
    }
  });
  return { positions, indices };
}
const rect = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const circle = (cx, cz, r, n = 64) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cz + r * Math.sin(2 * Math.PI * i / n)]);
/** Fan caps for a convex ring, so that a plane can lie in a face. */
function cap(mesh, ring, y, up) {
  for (let i = 1; i + 1 < ring.length; i++) {
    const p = [ring[0], ring[i], ring[i + 1]];
    if (!up) p.reverse();
    for (const q of p) { mesh.indices.push(mesh.positions.length / 3); mesh.positions.push(q[0], y, q[1]); }
  }
  return mesh;
}
const join = (...m) => { const positions = [], indices = []; for (const x of m) { const o = positions.length / 3; positions.push(...x.positions); indices.push(...x.indices.map((i) => i + o)); } return { positions, indices }; };
const top = (h) => Q.slicePlane({ plane: 'top', height: h });
const signed = (l) => l.reduce((s, p, i) => s + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0) / 2;

const box = cap(cap(prism(rect(0, 0, 40, 30), [], 0, 20), rect(0, 0, 40, 30), 0, false), rect(0, 0, 40, 30), 20, true);
let r = Q.slicePart(box, top(10));
ok(near(r.area, 1200) && near(r.perimeter, 140) && r.pieces === 1 && r.holes === 0 && r.open === 0 && r.nudged === 0, 'box: 1200, 140, one piece ' + JSON.stringify([r.area, r.perimeter, r.pieces, r.open]));
ok(r.loops.length === 1 && r.loops[0].length === 4, 'box: four corners, the diagonals’ midpoints dropped (' + r.loops[0]?.length + ')');
ok(near(r.size[0], 40) && near(r.size[1], 30) && near(r.centroid[0], 20) && near(r.centroid[1], -15), 'box: size 40 by 30, centroid (20, −15) in plane coordinates');
ok(Q.toWorld(r.frame, r.centroid).every((v, k) => near(v, [20, 10, 15][k])), 'box: centroid back in the model');

const holed = prism(rect(0, 0, 40, 30), [circle(20, 15, 5)], 0, 20);
r = Q.slicePart(holed, top(10));
const gon = 0.5 * 64 * 25 * Math.sin(2 * Math.PI / 64);
ok(near(r.area, 1200 - gon) && near(r.perimeter, 140 + 64 * 10 * Math.sin(Math.PI / 64)) && r.pieces === 1 && r.holes === 1, 'box with a hole: ' + r.area.toFixed(4) + ', ' + r.perimeter.toFixed(4));
ok(signed(r.loops[0]) > 0 && signed(r.loops[1]) < 0, 'outer counter-clockwise, hole clockwise');
// triangles turned inside out give the same figures
const flipped = { positions: holed.positions, indices: holed.indices.map((v, i, a) => a[i - (i % 3) + 2 - (i % 3)]) };
r = Q.slicePart(flipped, top(10));
ok(near(r.area, 1200 - gon) && r.holes === 1 && signed(r.loops[0]) > 0 && signed(r.loops[1]) < 0, 'inside-out triangles: same area, same directions');

r = Q.slicePart(join(box, prism(rect(60, 0, 10, 10), [], 0, 20)), top(5));
ok(r.pieces === 2 && r.holes === 0 && near(r.area, 1300) && near(r.perimeter, 180), 'two separate pieces');
r = Q.slicePart(prism(rect(0, 0, 40, 30), [rect(5, 5, 20, 20), rect(10, 10, 5, 5)], 0, 20), top(5));
ok(r.holes === 1 && r.pieces === 2 && near(r.area, 1200 - 400 + 25), 'an island inside a hole counts as material');

r = Q.slicePart(box, top(25));
ok(r.area === 0 && r.loops.length === 0 && r.pieces === 0 && r.open === 0 && r.centroid === null, 'a plane that misses');
for (const h of [0, 20]) {
  r = Q.slicePart(box, top(h));
  ok(near(r.area, 1200) && r.loops.length === 1 && r.nudged !== 0 && Math.abs(r.nudged) < 1e-3 && r.open === 0, `a plane in a face (${h}): one outline, moved by ${r.nudged}`);
}
// a step: the plane on the shoulder takes what is just below
const step = join(cap(cap(prism(rect(0, 0, 20, 20), [], 0, 10), rect(0, 0, 20, 20), 0, false), rect(0, 0, 20, 20), 10, true));
r = Q.slicePart(step, top(10));
ok(near(r.area, 400) && r.nudged < 0, 'top face: taken just below');

const open = { positions: box.positions.slice(), indices: box.indices.slice(6) };   // one wall gone
r = Q.slicePart(open, top(10));
ok(r.open > 0 && r.area === 0 && r.loops.length === 0, 'an open mesh: counted in open, no area (' + r.open + ')');

const cone = prism(circle(0, 0, 10, 96), [], 0, 20, circle(0, 0, 0.001, 96));
const areas = Q.sliceHeights(1, 19, 3).map((h) => Q.slicePart(cone, top(h)).area);
ok(areas.every((a, i) => a > 0 && (i === 0 || a < areas[i - 1])), 'a cone: the areas fall with height');

r = Q.slicePart(box, Q.slicePlane({ normal: [1, 1, 0], point: [20, 10, 0], height: 0 }));
ok(near(r.area, 20 * Math.SQRT2 * 30, 1e-6), 'a plane at 45°: ' + r.area.toFixed(4));
r = Q.slicePart(box, Q.slicePlane({ plane: 'front', height: 15 }));
ok(near(r.area, 40 * 20) && near(r.centroid[0], 20) && near(r.centroid[1], 10), 'front plane: x = X, y = Y');
r = Q.slicePart(box, Q.slicePlane({ plane: 'right', height: 15 }));
ok(near(r.area, 30 * 20) && near(r.centroid[0], -15) && near(r.centroid[1], 10), 'right plane: x = −Z, y = Y');
const far = { positions: box.positions.map((v, i) => v + (i % 3 === 0 ? 1e6 : 0)), indices: box.indices };
ok(near(Q.slicePart(far, top(10)).area, 1200, 1e-4), 'a part far from the origin');

ok(Q.sliceHeights(0, 20, 5).join() === '0,5,10,15,20', 'heights 0 to 20 step 5: five');
ok(Q.sliceHeights(0, 499, 1).length === 500 && throws(() => Q.sliceHeights(0, 500, 1)) && throws(() => Q.sliceHeights(0, 5, 0)) && throws(() => Q.sliceHeights(5, 0, 1)), 'at most 500 rows; a step above zero, from not above to');
ok(throws(() => Q.slicePlane({ plane: 'side' })) && throws(() => Q.slicePlane({ normal: [0, 0, 0] })) && throws(() => Q.slicePlane({ height: NaN })), 'bad planes are refused');

// the script call
const { makeRuntime } = await import(DEV + 'cs-all.js');
const lines = [];
const rt = makeRuntime({ onPrint: (s) => lines.push(String(s)) });
const res = await rt.run(`m = meshBox(40, 30, 20)
s = sliceAt(m, 10, 'front')
fprintf('%.6f %.6f %d %d %d\\n', s.area, s.perimeter, s.pieces, s.holes, s.open)
a = sliceAt(m, 15, 'top')
fprintf('%.6f\\n', a.area)
b = sliceAt(m, 0, [0 0 2], [0 0 5])
fprintf('%.6f %d\\n', b.area, size(b.loops{1}, 1))`, { lang: 'craft' });
const out = lines.join('');
ok(res.ok !== false && out.includes('1200.000000 140.000000 1 0 0') && out.includes('800.000000') && out.includes('1200.000000 4'), 'sliceAt in a script: ' + JSON.stringify(res.error?.message || out));

console.log(`test-slice: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
