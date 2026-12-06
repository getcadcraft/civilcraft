#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-stereo-view.mjs: the two eyes of the red and cyan 3D view (0.13 MW.44). node tools/modelcraft-test/test-stereo-view.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const D = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const { Camera } = await import(pathToFileURL(D + '/camera.js'));
const { stereoEyes, defaultStereo, invertRigid } = await import(pathToFileURL(D + '/stereo-view.js'));
const { mmul } = await import(pathToFileURL(D + '/vec.js'));
let pass = 0, fail = 0;
const ok = (c, w, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + w + ' ' + d); } };
const cam = new Camera(); cam.eye = [10, -4, 3]; cam.target = [0, 0, 1]; cam.setSize(800, 600); cam.clip(20);
const ax = cam.axes();
const ndcX = (eye, p) => { const m = mmul(eye.proj, eye.view); const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w; };
const at = (d, side = 0) => [0, 1, 2].map((i) => cam.eye[i] - ax.z[i] * d + ax.x[i] * side);
const d0 = defaultStereo(cam);
ok(Math.abs(d0.focus - cam.distance) < 1e-12 && Math.abs(d0.eye - cam.distance / 30) < 1e-12 && !d0.on && d0.tone === 'grey', 'defaults');
const e = stereoEyes(cam, { eye: d0.eye, focus: d0.focus });
const F = d0.focus, px = 2 / cam.w;   // one pixel in NDC
// on the axis at the focus: same x in both eyes (and the middle camera: 0)
ok(Math.abs(ndcX(e.left, at(F)) - ndcX(e.right, at(F))) < 1e-9, 'focus point same x', ndcX(e.left, at(F)) + ' ' + ndcX(e.right, at(F)));
ok(Math.abs(ndcX(e.left, at(F, 0.7)) - ndcX(e.right, at(F, 0.7))) < 1e-9, 'focus plane off-axis point same x');
// nearer: left eye's x is larger (red right of cyan); farther: smaller
const near = at(F * 0.6), far = at(F * 2);
ok(ndcX(e.left, near) > ndcX(e.right, near), 'near: left eye further right');
ok(ndcX(e.left, far) < ndcX(e.right, far), 'far: left eye further left');
// size: shift of a point at distance d is eye * (1/d - 1/F) * f_x / ... in NDC: parallax = eye * proj00 * (1/F - 1/d), left minus right is positive when d<F
for (const d of [F * 0.6, F * 2, F * 5]) {
  const want = e.eye * (2 / (2 * F * Math.tan(cam.fov * Math.PI / 360) * cam.aspect)) * (F / d - 1);   // eye / wF * (F/d - 1) ... in NDC
  const got = ndcX(e.left, at(d)) - ndcX(e.right, at(d));
  ok(Math.abs(got - want) < 1e-9, 'parallax size at ' + d.toFixed(2), got + ' vs ' + want);
}
// eye 0: equal matrices, and equal to the middle camera's
const z = stereoEyes(cam, { eye: 0, focus: F });
ok(z.left.proj.every((v, i) => Math.abs(v - z.right.proj[i]) < 1e-12) && z.left.view.every((v, i) => Math.abs(v - z.right.view[i]) < 1e-12), 'eye 0: equal');
ok(z.left.proj.every((v, i) => Math.abs(v - cam.proj()[i]) < 1e-9), 'eye 0: same as the middle camera');
ok(z.left.view.every((v, i) => Math.abs(v - cam.view()[i]) < 1e-9), 'eye 0: same view');
// top and bottom equal for both eyes; eyes move along the right vector only
ok(e.left.proj[5] === e.right.proj[5] && e.left.proj[9] === e.right.proj[9], 'top and bottom planes equal');
const camPos = (v) => { const r = invertRigid(v); return [r[12], r[13], r[14]]; };
const dl = camPos(e.left.view).map((x, i) => x - cam.eye[i]), dr = camPos(e.right.view).map((x, i) => x - cam.eye[i]);
ok(dl.every((x, i) => Math.abs(x + ax.x[i] * e.eye / 2) < 1e-9) && dr.every((x, i) => Math.abs(x - ax.x[i] * e.eye / 2) < 1e-9), 'eyes sit half the distance along right');
ok(e.left.view.slice(0, 3).every((v, i) => v === cam.view()[i]), 'no toe-in (same rotation)');
// a different focus moves the zero plane
const e2 = stereoEyes(cam, { eye: d0.eye, focus: F * 2 });
ok(Math.abs(ndcX(e2.left, far) - ndcX(e2.right, far)) < 1e-9 && Math.abs(ndcX(e2.left, at(F)) - ndcX(e2.right, at(F))) > 1e-4, 'focus moves the zero plane');
console.log(`stereo-view: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
