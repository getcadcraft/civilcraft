#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-contours.mjs — contours.js (MW.57): known answers. node tools/modelcraft-test/test-contours.mjs */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/modelcraft/dev');
const C = await import(path.join(APP, 'contours.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const close = (a, b, e) => Math.abs(a - b) <= e;

// a box w×d×h at the origin as triangles (outward not needed)
function box(w, d, h, topless = false) {
  const p = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]];
  const q = [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  if (!topless) q.push([4, 5, 6, 7]);
  const t = [];
  for (const f of q) { t.push([p[f[0]], p[f[1]], p[f[2]]], [p[f[0]], p[f[2]], p[f[3]]]); }
  return t;
}
const area = (pts, u = 0, v = 1) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[u] * b[v] - b[u] * a[v]; } return Math.abs(s) / 2; };
const bbox = (pts) => [0, 1, 2].map((c) => [Math.min(...pts.map((p) => p[c])), Math.max(...pts.map((p) => p[c]))]);

// 1. box 100×60×50, spacing 10 from the lowest: 10…40, each a closed rectangle 100×60 at its height
let L = C.sliceLevels(box(100, 60, 50), { axis: 'z', spacing: 10, first: 'lowest' });
ok(L.map((l) => l.level).join() === '10,20,30,40', 'box levels ' + L.map((l) => l.level));
ok(L.every((l) => l.loops.length === 1 && l.loops[0].closed && close(area(l.loops[0].pts), 6000, 1e-9) && bbox(l.loops[0].pts)[2][0] === l.level), 'box rectangles 100×60 at their height');
ok(L.every((l) => l.loops[0].pts.length === 4 || l.loops[0].pts.length >= 4), 'box loop has corners');
// 1b. a level exactly on the top face and on the floor
L = C.sliceLevels(box(100, 60, 50), { axis: 'z', levels: [50, 0, 25] });
ok(L[0].loops.length === 1 && L[0].loops[0].closed && close(area(L[0].loops[0].pts), 6000, 1e-9), 'level exactly on the top face: one closed rectangle');
ok(L[1].loops.length === 0, 'level exactly on the floor: nothing (the plane counts as just above)');
ok(L[2].loops.length === 1, 'mid level one loop');
// along X and Y
L = C.sliceLevels(box(100, 60, 50), { axis: 'x', spacing: 25, first: 'lowest' });
ok(L.map((l) => l.level).join() === '25,50,75' && L.every((l) => l.loops.length === 1 && close(area(l.loops[0].pts, 1, 2), 3000, 1e-9)), 'cuts along X: 60×50 sections');
L = C.sliceLevels(box(100, 60, 50), { axis: 'y', spacing: 30, first: 'lowest' });
ok(L.length === 1 && close(area(L[0].loops[0].pts, 0, 2), 5000, 1e-9), 'cuts along Y');

// 2. sphere r 50
function uvSphere(r, nu, nv, c = [0, 0, 0]) {
  const P = [], T = [];
  const pt = (i, j) => { const th = Math.PI * j / nv, ph = 2 * Math.PI * (i % nu) / nu; return [c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.sin(th) * Math.sin(ph), c[2] + r * Math.cos(th)]; };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = pt(i, j), b = pt(i + 1, j), cc = pt(i + 1, j + 1), d = pt(i, j + 1);
    if (j > 0) T.push([a, b, cc]); if (j < nv - 1) T.push([a, cc, d]);
  }
  return T;
}
const sph = uvSphere(50, 96, 48);
L = C.sliceLevels(sph, { axis: 'z', spacing: 10, levels: [0, 10, 20, 30, 40] });
let worst = 0;
for (const l of L) { ok(l.loops.length === 1 && l.loops[0].closed, 'sphere level ' + l.level + ' one closed loop'); const R = Math.sqrt(2500 - l.level * l.level); for (const p of l.loops[0].pts) worst = Math.max(worst, Math.abs(Math.hypot(p[0], p[1]) - R)); }
ok(worst < 0.1, 'sphere radii within ' + worst.toFixed(4) + ' of sqrt(50²−z²) (r 50, 96×48)');
console.log('sphere: largest radius error ' + worst.toFixed(4) + ' (it is inside: the mesh chords)');

// 3. torus lying flat, cut along X: levels through the hole give two loops
function torus(R, r, nu, nv) {
  const P = (i, j) => { const u = 2 * Math.PI * (i % nu) / nu, v = 2 * Math.PI * (j % nv) / nv; return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]; };
  const T = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); T.push([a, b, c], [a, c, d]); }
  return T;
}
const tor = torus(40, 10, 64, 24);
L = C.sliceLevels(tor, { axis: 'x', levels: [0.37, 10.37, 20.37, 30.37, 45.37] });
ok(L.slice(0, 3).every((l) => l.loops.length === 2 && l.loops.every((x) => x.closed)), 'torus: levels through the hole give two loops: ' + L.map((l) => l.loops.length));
ok(L[4].loops.length === 1, 'torus: a level through the tube outside the hole gives one loop');
L = C.sliceLevels(tor, { axis: 'z', levels: [0.01] });
ok(L[0].loops.length === 2, 'torus flat cut at height: two circles (outer, inner)');

// 4. open mesh: box without its top, cuts along X are open
const open = box(100, 60, 50, true);
L = C.sliceLevels(open, { axis: 'x', spacing: 25, first: 'lowest' });
ok(L.every((l) => l.loops.length === 1 && !l.loops[0].closed), 'open box: cuts along X are open chains');
// join: ends are 60 apart on the missing top
let J = C.joinOpen(L[0].loops, 1);
ok(J.open === 1 && J.loops.length === 1, 'join within 1: stays open');
J = C.joinOpen(L[0].loops, 61);
ok(J.open === 0 && J.loops.length === 1 && J.loops[0].closed && close(area(J.loops[0].pts, 1, 2), 3000, 1e-9), 'join within 61: closed rectangle');
// two chains joined end to end
const a = { pts: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], closed: false }, b = { pts: [[1, 1, 0.0005], [0, 1, 0], [0, 0.0004, 0]], closed: false };
J = C.joinOpen([a, b], 0.01);
ok(J.open === 0 && J.loops.length === 1 && J.loops[0].closed && J.loops[0].pts.length === 6, 'two chains join into one closed loop');

// 5. lay flat: nesting kept, numbers 1…n, on the ground, in rows
const ring = C.sliceLevels(tor, { axis: 'z', levels: [0.01, 3, 6] });
const flat = C.layFlat(ring, 5, { axis: 'z' });
ok(flat.length === 3 && flat.map((f) => f.n).join() === '1,2,3', 'lay flat: numbers 1…n');
ok(flat.every((f) => f.loops.every((l) => l.pts.every((p) => p[2] === 0))), 'lay flat: on the ground');
const inner = (f) => { const [A, B] = f.loops.map((l) => bbox(l.pts)).sort((x, y) => (y[0][1] - y[0][0]) - (x[0][1] - x[0][0])); return A[0][0] <= B[0][0] && A[0][1] >= B[0][1] && A[1][0] <= B[1][0] && A[1][1] >= B[1][1]; };
ok(flat.every((f) => f.loops.length === 2 && inner(f)), 'lay flat: the hole stays inside its outline');
const boxes = flat.map((f) => f.box);
let hit = false; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const p = boxes[i], q = boxes[j]; if (p.min[0] < q.max[0] && q.min[0] < p.max[0] && p.min[1] < q.max[1] && q.min[1] < p.max[1]) hit = true; }
ok(!hit, 'lay flat: pieces do not overlap');
const rows = C.layFlat(C.sliceLevels(box(100, 60, 50), { axis: 'z', spacing: 1, first: 'lowest' }), 5);
ok(rows.length === 49 && new Set(rows.map((r) => r.box.min[1])).size > 1, 'lay flat: 49 pieces wrap into rows (' + new Set(rows.map((r) => r.box.min[1])).size + ')');
// x axis flat: (y, z) plane
const fx = C.layFlat(C.sliceLevels(box(100, 60, 50), { axis: 'x', spacing: 50, first: 'lowest' }), 5, { axis: 'x' });
ok(fx.length === 1 && close(fx[0].box.max[0] - fx[0].box.min[0], 60, 1e-9), 'lay flat from an X cut uses the y–z plane');

// 6. the limit and spacing
try { C.sliceLevels(box(100, 60, 50), { axis: 'z', spacing: 0.001, first: 'lowest' }); ok(false, 'limit refused'); } catch (e) { ok(e.code === 'too_many' && e.count === 49999, 'spacing 0.001 refused with the count: ' + e.count); }
try { C.sliceLevels(box(1, 1, 1), { spacing: 0 }); ok(false, 'spacing 0 refused'); } catch (e) { ok(e.code === 'spacing', 'spacing 0 refused'); }
ok(C.planLevels(box(100, 60, 50), { spacing: 10, first: 5 }).levels.join() === '5,15,25,35,45', 'first 5, spacing 10');
ok(C.sliceLevels([], { spacing: 1 }).length === 0, 'no triangles: no levels');
// progress / stop
let calls = 0; const R = C.sliceLevels(sph, { spacing: 10, first: 'lowest', progress: () => { calls++; }, stop: () => true });
ok(calls >= 1 && R.length === 0, 'stop ends the run');
// the sources are unchanged
const src = box(1, 1, 1); const before = JSON.stringify(src); C.sliceLevels(src, { spacing: 0.25, first: 'lowest' }); ok(JSON.stringify(src) === before, 'the triangles are not changed');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
