#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** viewport-3d-test.mjs — MW.504 lane 1: the projection of a 3D viewport for each view and scale (node tools/cadcraft-test/viewport-3d-test.mjs). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/viewport3d.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const vp = (o) => ({ x: 100, y: 50, cx: 10, cy: 20, s: 0.1, ...o });

// plan = the plan viewport's own mapping
{ const P = V.viewportProjection(vp({})); const r = V.project(P, { x: 30, y: 25, z: 7 });
  ok(near(r.x, 100 + 0.1 * 20) && near(r.y, 50 + 0.1 * 5), 'plan maps like a plan viewport'); ok(near(r.d, 7), 'plan depth is z'); }
// front at 1:10: x along X, paper y is z; a box edge of 80 long is 8 on paper
{ const P = V.viewportProjection(vp({ view: 'front' }));
  const a = V.project(P, { x: 10, y: 0, z: 0 }), b = V.project(P, { x: 90, y: 0, z: 0 }), c = V.project(P, { x: 10, y: 5, z: 40 });
  ok(near(Math.hypot(b.x - a.x, b.y - a.y), 8), 'front: 80 units = 8 mm at 1:10'); ok(near(c.y - a.y, 4), 'front: z up the paper');
  ok(near(V.project(P, { x: 10, y: -5, z: 0 }).d - a.d, 5), 'front: the eye is at -Y (nearer = larger depth)'); }
// the other sides
{ const R = V.project(V.viewportProjection(vp({ view: 'right' })), { x: 10, y: 120, z: 0 });
  ok(near(R.x, 100 + 0.1 * 100), 'right: +Y goes right'); 
  const L = V.project(V.viewportProjection(vp({ view: 'left' })), { x: 10, y: 120, z: 0 }); ok(near(L.x, 100 - 0.1 * 100), 'left: +Y goes left');
  const B = V.project(V.viewportProjection(vp({ view: 'back' })), { x: 110, y: 20, z: 0 }); ok(near(B.x, 100 - 10), 'back: +X goes left'); }
// iso: orthonormal, vertical stays vertical, unit z scaled by sqrt(2/3)
for (const k of ['iso-sw', 'iso-se', 'iso-ne', 'iso-nw']) {
  const b = V.viewBasis({ view: k }); const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  ok(near(dot(b.right, b.up), 0) && near(dot(b.right, b.dir), 0) && near(dot(b.up, b.dir), 0), k + ' orthogonal');
  const P = V.viewportProjection(vp({ view: k })); const o = V.project(P, { x: 10, y: 20, z: 0 }), z = V.project(P, { x: 10, y: 20, z: 100 });
  ok(near(o.x, 100) && near(o.y, 50) && near(z.x, 100) && near(z.y - o.y, 10 * Math.sqrt(2 / 3)), k + ' vertical');
}
// scale and twist
{ const P = V.viewportProjection(vp({ view: 'front', s: 0.5, tw: Math.PI / 2 })); const r = V.project(P, { x: 12, y: 0, z: 0 });
  ok(near(r.x, 100) && near(r.y, 50 + 1), 'twist 90° turns the view'); }
// custom, bad data
{ const P = V.viewportProjection(vp({ view: 'custom', vdir: [0, 0, 0] })); ok(near(V.project(P, { x: 30, y: 25 }).x, 102), 'zero custom direction = plan');
  const b = V.viewBasis({ view: 'custom', vdir: [0, 0, -1], vup: [0, 0, 1] }); ok(Number.isFinite(b.right[0]) && near(Math.hypot(...b.right), 1), 'up parallel to direction is repaired');
  ok(V.normView('bogus') === 'plan' && V.normStyle('x') === 'hidden' && V.normStyle('shaded') === 'shaded', 'normalisers');
  ok(Number.isFinite(V.viewportProjection({ view: 'front', s: NaN, x: 0, y: 0 }).m[0][0]), 'bad scale survives'); }
// from a file's direction
ok(V.viewFromDirection({ x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }) === 'front', 'dir -Y is front');
ok(V.viewFromDirection([0, 0, 1]) === 'plan' && V.viewFromDirection([1, 1, 1]) === 'iso-ne' && V.viewFromDirection([1, 2, 3]) === 'custom', 'dir to view');
ok(V.viewFromDirection([0, 0, 1], [1, 0, 0]) === 'custom', 'a turned plan is custom');
// fields
{ const e = { type: 'viewport', view: 'front' }; V.setViewFields(e, { view: 'plan', style: 'hidden' }); ok(!('view' in e) && !('style' in e), 'defaults leave a file as before');
  V.setViewFields(e, { view: 'custom', vdir: [0, 0, 3], style: 'shaded-edges' }); ok(e.view === 'custom' && near(e.vdir[2], 1) && e.style === 'shaded-edges', 'custom kept, unit');
  V.setViewFields(e, { view: 'iso-ne' }); ok(!e.vdir && e.view === 'iso-ne', 'named view drops the kept direction'); }
console.log(`viewport-3d-test: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
