#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * convex-hull.mjs — known answers for Wrap (0.13 MW.105; convex-hull.js).
 *   node tools/modelcraft-test/convex-hull.mjs      on its own
 *   run({ok, close, section, APP})                   from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

export async function run({ ok, close, section, APP }) {
  const H = await import(pathToFileURL(path.join(APP, 'convex-hull.js')));
  section('Wrap: convex hull and box (0.13 MW.105)');
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const cubeCorners = []; for (const x of [0, 2]) for (const y of [0, 2]) for (const z of [0, 2]) cubeCorners.push(x, y, z);

  // a cube with points inside and on faces and edges
  const cube = cubeCorners.slice();
  cube.push(1, 1, 1, 0.5, 0.5, 0.5, 1, 1, 0, 1, 0, 1, 0, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 0, 0, 0, 1, 0, 2, 2, 1, 0.3, 0.9, 2, 2, 2, 2);
  let r = H.hullTris(cube);
  ok(r.ok && r.tris.length === 12 && r.stats.triangles === 12, 'cube with extra points: 12 triangles');
  ok(r.ok && r.stats.pointsOnHull === 8, 'cube: 8 corners (' + r.stats?.pointsOnHull + ')');
  ok(r.ok && close(r.stats.volume, 8, 1e-9) && closed(r.tris), 'cube: volume 8, closed');
  ok(r.ok && r.stats.size.every((v) => close(v, 2)), 'cube: size 2 2 2');
  // a mid-edge point first in the list must not become a corner
  r = H.hullTris([1, 0, 0, ...cubeCorners]);
  ok(r.ok && r.tris.length === 12 && r.stats.pointsOnHull === 8, 'a point on an edge is not a corner');
  // tetrahedron
  r = H.hullTris([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  ok(r.ok && r.tris.length === 4 && close(r.stats.volume, 1 / 6, 1e-12) && closed(r.tris), 'tetrahedron: 4 triangles, volume 1/6');
  // random points
  const rnd = mulberry(12345), pts = [];
  for (let i = 0; i < 2000; i++) pts.push(rnd() * 10 - 5, rnd() * 6 - 3, rnd() * 4);
  r = H.hullTris(pts);
  ok(r.ok && closed(r.tris) && r.stats.volume > 0, '2000 random points: closed, positive volume ' + r.stats?.volume?.toFixed(2));
  let inside = true;
  if (r.ok) {
    const planes = r.tris.map(([a, b, c]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n); n = n.map((q) => q / l); return { n, d: n[0] * a[0] + n[1] * a[1] + n[2] * a[2] }; });
    const eps = 1e-7 * 15;
    for (let i = 0; i < pts.length; i += 3) for (const p of planes) if (p.n[0] * pts[i] + p.n[1] * pts[i + 1] + p.n[2] * pts[i + 2] - p.d > eps) { inside = false; break; }
  }
  ok(inside, 'every input point inside or on the hull');
  // sphere plus cylinder: volume against the formula
  const sp = [], N = 24, M = 48;
  for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) { const th = Math.PI * i / N, ph = 2 * Math.PI * j / M; sp.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)); }
  r = H.hullTris(sp);
  ok(r.ok && Math.abs(r.stats.volume / (4 / 3 * Math.PI) - 1) < 0.01 && closed(r.tris), 'sphere: volume within 1 % of 4/3 pi (' + r.stats?.volume?.toFixed(4) + ')');
  const cy = [];
  for (let j = 0; j < 96; j++) { const ph = 2 * Math.PI * j / 96; for (const z of [0, 3]) cy.push(2 * Math.cos(ph), 2 * Math.sin(ph), z); }
  cy.push(0, 0, 1.5, 0, 0, 0, 0, 0, 3, 1, 0, 0);
  r = H.hullTris(cy);
  ok(r.ok && Math.abs(r.stats.volume / (Math.PI * 4 * 3) - 1) < 0.01 && closed(r.tris), 'cylinder: volume within 1 % of pi r2 h');
  ok(r.ok && r.stats.triangles === 2 * 94 + 96 * 2, 'cylinder: both ends are one fan of 94 triangles, 192 for the side (' + r.stats?.triangles + ')');
  // dome on a cylinder: sphere half sunk in the top
  const dome = cy.slice();
  for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) { const th = Math.PI * i / N, ph = 2 * Math.PI * j / M; dome.push(1.5 * Math.sin(th) * Math.cos(ph), 1.5 * Math.sin(th) * Math.sin(ph), 3 + 1.5 * Math.cos(th)); }
  r = H.hullTris(dome);
  ok(r.ok && r.stats.size[2] > 4.49 && r.stats.size[2] < 4.51 && closed(r.tris), 'sphere sunk in a cylinder: one closed solid, height 4.5');
  // refusals
  ok(H.hullTris([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.5, 0]).code === 'flat', 'a plane: flat');
  ok(H.hullTris([0, 0, 0, 1, 1, 1, 2, 2, 2]).code === 'line', 'a line: line');
  ok(H.hullTris([1, 1, 1, 1, 1, 1, 1, 1, 1]).code === 'point', 'one point: point');
  ok(H.hullTris([]).code === 'empty', 'nothing: empty');
  const many = new Array(3 * (H.MAX_POINTS + 1)); for (let i = 0; i <= H.MAX_POINTS; i++) { many[3 * i] = i; many[3 * i + 1] = (i * 7) % 13; many[3 * i + 2] = (i * 3) % 5; }
  ok(H.hullTris(many).code === 'too-many', 'over MAX_POINTS: too-many');
  // welding: a million copies count once
  const dup = cubeCorners.concat(cubeCorners, cubeCorners.map((v) => v + 1e-12));
  r = H.hullTris(dup);
  ok(r.ok && r.stats.pointsWelded === 8 && r.stats.pointsIn === 24, 'equal points are welded (24 in, 8 kept)');
  // box
  let b = H.boxTris([0, 0, 0, 3, 1, 2, 1, 1, 1]);
  ok(b.ok && b.tris.length === 12 && close(b.stats.volume, 6, 1e-12) && closed(b.tris), 'box: 12 triangles, volume 3 x 1 x 2, closed');
  b = H.boxTris([0, 0, 0, 3, 1, 2], 2);
  ok(b.ok && b.stats.size.every((v, i) => close(v, [7, 5, 6][i])) && close(b.stats.volume, 210, 1e-9), 'box with margin 2: 4 larger each way');
  ok(H.boxTris([0, 0, 0, 3, 1, 0]).code === 'flat' && H.boxTris([0, 0, 0, 3, 1, 0], 1).ok, 'box: flat selection refused at margin 0, fine with a margin');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } }, close: (a, b, t = 1e-6) => Math.abs(a - b) <= t, section: (s) => console.log('== ' + s), APP });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
