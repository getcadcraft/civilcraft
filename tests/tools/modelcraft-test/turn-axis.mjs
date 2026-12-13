#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** turn-axis.mjs — known answers for the Rotate axis helper (0.14 MW.328). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function run({ ok, close, section, APP }) {
  const H = await import(pathToFileURL(path.join(APP, 'turn-axis.js')));
  section('Rotate: axis from an edge or two points (0.14 MW.328)');
  const eq = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-9;
  // a hinge along the back edge (y=2, z=0, x from 0 to 4); the point (1,0,0) swings 90° up
  const d = H.axisFromEdge([0, 2, 0], [4, 2, 0]);
  ok(eq(d, [1, 0, 0]), 'edge direction is a unit vector');
  ok(eq(H.turnAbout([1, 0, 0], [0, 2, 0], d, Math.PI / 2), [1, 2, 2]) || eq(H.turnAbout([1, 0, 0], [0, 2, 0], d, Math.PI / 2), [1, 2, -2]) , 'a point 2 m in front of the hinge stands 2 m up or down, 90°');
  ok(eq(H.turnAbout([1, 0, 0], [0, 2, 0], d, Math.PI / 2), [1, 2, -2]), 'right hand: +90° about +x sends -y offset to -z');
  ok(eq(H.turnAbout([3, 2, 0], [0, 2, 0], d, 1.2), [3, 2, 0]), 'a point on the axis stays');
  // two points along a diagonal; the two ends stay, a third point keeps its distance to the axis
  const a = [0, 0, 0], b = [2, 2, 2], u = H.axisFromPoints(a, b);
  ok(Math.abs(Math.hypot(...u) - 1) < 1e-12, 'two points: unit direction');
  ok(eq(H.turnAbout(b, a, u, 0.7), b), 'point on the diagonal stays');
  const p = [1, 0, 0], q = H.turnAbout(p, a, u, 2.1);
  const cd = (v) => { const t = v[0] * u[0] + v[1] * u[1] + v[2] * u[2]; return Math.hypot(v[0] - t * u[0], v[1] - t * u[1], v[2] - t * u[2]); };
  ok(Math.abs(cd(p) - cd(q)) < 1e-9, 'distance to the diagonal is kept');
  ok(eq(H.turnAbout(q, a, u, -2.1), p), 'turn back returns the point');
  ok(H.axisFromEdge([1, 1, 1], [1, 1, 1]) === null, 'zero-length edge gives no axis');
  close?.();
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let n = 0, bad = 0;
  await run({ ok: (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, close() {}, section() {}, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(n - bad + '/' + n); process.exit(bad ? 1 : 0);
}
