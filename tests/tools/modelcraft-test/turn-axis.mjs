#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** turn-axis.mjs — known answers for the Rotate axis helper (0.14 MW.328). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const norm3 = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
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
  // ---- 0.15 MW.875: the ring angle from a pointer ray ----
  section('Rotate ring: angle from a pointer ray (0.15 MW.875)');
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  const n = [0, 0, 1], c = [0, 0, 0], ref = [1, 0, 0];
  // looking straight down at the ring (plane z=0) from z=10; the ray through (0,1,0) is 90°, through (-1,0,0) is 180°
  const down = (x, y) => ({ o: [x, y, 10], d: [0, 0, -1] });
  ok(near(H.ringAngle(down(1, 0), c, n, ref), 0), 'ring: pointer on the start is 0°');
  ok(near(H.ringAngle(down(0, 1), c, n, ref), Math.PI / 2), 'ring: +90° counter-clockwise');
  ok(near(Math.abs(H.ringAngle(down(-1, 0), c, n, ref)), Math.PI), 'ring: 180° behind');
  ok(near(H.ringAngle(down(0, -3), c, n, ref), -Math.PI / 2), 'ring: the radius does not matter, clockwise is negative');
  // a slanted view: still the plane angle, not the screen angle
  const sl = { o: [0, -10, 10], d: [0, 0.7071067811865476, -0.7071067811865476] };
  const hit = H.ringAngle({ o: [1, 0, 10], d: [0.0, 0.0, -1] }, [0, 0, 0], norm3([1, 1, 1]), [0.7071067811865476, -0.7071067811865476, 0]);
  ok(hit !== null && Number.isFinite(hit), 'ring: slanted axis gives an angle');
  ok(Math.abs(H.ringAngle(sl, c, [0, 0, 1], ref)) <= Math.PI, 'ring: tilted view gives an angle');
  // edge-on: the ray runs inside the plane → no stable angle
  ok(H.ringAngle({ o: [5, 0, 0.001], d: [-1, 0, 0] }, c, n, ref) === null, 'ring: seen edge-on gives null');
  ok(H.ringAngle({ o: [0, 0, -10], d: [0, 0, -1] }, c, n, ref) === null, 'ring: plane behind the eye gives null');
  // the screen fall back: centre (100,100), reference to the right; pointer below (y down) is clockwise on screen
  const vd = [0, 0, -1];   // looking down, n = +z toward the viewer
  ok(near(H.screenAngle([100, 100], [150, 100], [100, 150], n, vd), -Math.PI / 2), 'screen: below the centre, n toward viewer: clockwise = -90°');
  ok(near(H.screenAngle([100, 100], [150, 100], [100, 50], n, vd), Math.PI / 2), 'screen: above: counter-clockwise = +90°');
  ok(near(H.screenAngle([100, 100], [150, 100], [100, 150], [0, 0, -1], vd), Math.PI / 2), 'screen: n away from the viewer flips the sign');
  ok(near(H.wrapAngle(3 * Math.PI / 2), -Math.PI / 2) && near(H.wrapAngle(-Math.PI), Math.PI), 'wrapAngle');
  ok(near(H.snapAngle(0.27, false), Math.PI / 12) && near(H.snapAngle(0.27, true), 0.27), 'snap 15° unless free');
  ok(near(H.unwrapNear(-3.0, 3.0), 2 * Math.PI - 3.0), 'unwrap keeps counting past 180°');
  // the turn of a ring drag about a slanted edge keeps the edge ends
  const ea = [0, 0, 0], eb = [3, 2, 1], eu = H.axisFromEdge(ea, eb), M = H.turnMatrix(ea, eu, 0.9);
  ok(eq(H.turnAbout(eb, ea, eu, 0.9), eb) && eq(H.turnAbout(ea, ea, eu, 0.9), ea) && M.length === 16, 'slanted edge: both ends stay');
  close?.();
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let n = 0, bad = 0;
  await run({ ok: (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, close() {}, section() {}, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(n - bad + '/' + n); process.exit(bad ? 1 : 0);
}
