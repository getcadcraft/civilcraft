#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-orbit-style.mjs — MW.1782: how a drag turns the view (camera.js: upright, free, around the vertical only), Level
 * view and rolled scene transitions. No page.
 *   node tools/modelcraft-test/test-orbit-style.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const { Camera, lerpCam, levelSteps } = await import(pathToFileURL(path.join(APP, 'camera.js')));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const near = (a, b, e = 1e-9) => len(sub(a, b)) < e;

// recorded from camera.js as it was before MW.1782: [dx, dy, pivot, orbitSpeed, up, eye, target]
const OLD = [
  [10,0,null,1,null,[8.012239029093504,-12.680852721353986,7.999999999999998],[0,0,1]],
  [0,10,[1,2,0.5],1,null,[8.609680257643868,-11.479573676858491,9.254647900776408],[-0.02589338440918021,0.03452451254557354,1.0783155471204824]],
  [-35,22,null,1.5,null,[11.060115394243327,-6.147356043498344,11.671638165740356],[0,0,1]],
  [200,-90,[1,2,0.5],1,[0.2,0,1],[-14.023784691567718,-6.149353547039185,-4.411611782986856],[-1.0365461582034587,3.010998422540501,0.21651819259897442]],
  [0,-400,null,1,null,[0.009931765559053781,-0.013242354078738371,-15.55293708077486],[0,0,1]],
  [0,900,[1,2,0.5],1.5,null,[-0.6075213127671888,0.8100284170229193,18.17059260072243],[-0.6174530783262409,0.8232707711016545,1.6176555199475697]],
  [17,3,null,1,null,[7.206183779979141,-12.958838448291633,8.357949537761456],[0,0,1]],
  [-60,-60,[1,2,0.5],1,null,[16.05328617493698,-7.439643644786468,-0.23600488781909412],[1.1428504953757193,-0.28675742371126445,0.48171828584815934]],
  [1,1,null,1.5,null,[8.80512908536288,-12.038463395285055,8.179491686079073],[0,0,1]],
  [500,40,[1,2,0.5],1,null,[5.689748851161901,14.10690367386444,12.65233060547619],[3.122881193245658,2.3472227352713295,1.2891842696573381]],
];
OLD.forEach(([dx, dy, p, speed, up, eye, target], i) => {
  for (const style of [undefined, 'upright']) {
    const c = new Camera(); c.orbitSpeed = speed; c.up = up;
    c.orbit(dx, dy, p, style);
    ok(JSON.stringify([c.eye, c.target, c.up]) === JSON.stringify([eye, target, null]), `upright drag ${i} (${style || 'default'}) as before`);
  }
});

// free: the eye's distance, the pivot's distances and a square frame hold over 1,000 steps; over the top; a curved drag rolls
for (const pivot of [null, [2, -1, 0.5]]) {
  const c = new Camera(); c.orbitStyle = 'free';
  const d0 = c.distance, c0 = pivot || c.target.slice(), e0 = len(sub(c.eye, c0));
  let worst = 0, under = false;
  for (let i = 0; i < 1000; i++) {
    c.orbit(9 * Math.cos(i / 7) + 1, 9 * Math.sin(i / 11) - 2, pivot);
    const { x, y, z } = c.axes();
    worst = Math.max(worst, Math.abs(c.distance - d0), Math.abs(len(sub(c.eye, c0)) - e0), Math.abs(len(c.up) - 1), Math.abs(dot(c.up, z)), Math.abs(dot(x, y)));
    if (y[2] < -0.5) under = true;
  }
  ok(worst < 1e-8, `free 1,000 steps ${pivot ? 'about a point' : 'about the target'}: distance and frame hold (${worst})`);
  ok(under, 'free: the view goes past the pole (screen up points down)');
}
{
  const c = new Camera(); c.eye = [0, -10, 0]; c.target = [0, 0, 0]; c.orbitStyle = 'free';
  c.orbit(30, 0); ok(c.eye[0] < 0 && Math.abs(c.eye[2]) < 1e-12, 'free: a drag to the right turns as upright does');
  c.eye = [0, -10, 0]; c.up = null; c.orbit(0, 30); ok(c.eye[2] > 0, 'free: a drag down lifts the eye, as upright does');
  c.eye = [0, -10, 0]; c.up = null;
  for (let i = 0; i < 72; i++) c.orbit(12 * Math.cos(i / 12 * Math.PI), 12 * Math.sin(i / 12 * Math.PI));
  ok(Math.abs(c.axes().x[2]) > 0.05, 'free: a circular drag rolls the horizon');
  c.orbit(0, 0); ok(c.up, 'a drag of nothing keeps the roll');

  // level view: the eye and the target hold, the horizon comes back
  const eye = c.eye.slice(), target = c.target.slice(), step = levelSteps(c);
  step(0.5); ok(c.up && near(c.eye, eye), 'level: half way keeps the eye');
  step(1); ok(c.up === null && near(c.eye, eye) && near(c.target, target) && Math.abs(c.axes().x[2]) < 1e-12 && c.axes().y[2] >= 0, 'level: blue up again, eye and target held');
  ok(levelSteps(c) === null, 'level: nothing to do on a level view');
}

// vertical: the up and down part is ignored, the eye's height and the tilt hold
for (const pivot of [null, [3, 4, 2]]) {
  const c = new Camera(); c.orbitStyle = 'vertical';
  const z = c.eye[2], tz = c.target[2], tilt = c.axes().z[2], eye = c.eye.slice();
  c.orbit(0, 250, pivot); ok(near(c.eye, eye), 'vertical: a straight up-and-down drag does nothing');
  for (let i = 0; i < 100; i++) c.orbit(13, -40 + i, pivot);
  ok(c.eye[2] === z && c.target[2] === tz && Math.abs(c.axes().z[2] - tilt) < 1e-12 && !near(c.eye, eye, 0.1), `vertical: eye height and tilt hold ${pivot ? 'about a point' : ''}`);
  const u = new Camera(), v = new Camera();
  u.orbit(40, 0, pivot); v.orbit(40, 17, pivot, 'vertical');
  ok(near(u.eye, v.eye, 1e-9) && near(u.target, v.target, 1e-9), 'vertical: the sideways part turns as upright does');
}

// a saved rolled camera: toJSON / set keep it; a transition turns up the short way and arrives exactly
{
  const c = new Camera(); c.orbitStyle = 'free';
  c.orbit(80, 0); c.orbit(0, 90); c.orbit(-70, -20);
  const rolled = c.toJSON(), flat = new Camera().toJSON(), back = new Camera();
  back.set(rolled); ok(near(back.axes().y, c.axes().y) && !('orbitStyle' in rolled), 'scenes: the roll is saved, the style is not');
  for (const [a, b, name] of [[flat, rolled, 'to rolled'], [rolled, flat, 'from rolled']]) {
    const m = lerpCam(a, b, 0.5), k = new Camera(); k.set(m);
    ok(m.up && Math.abs(len(m.up) - 1) < 1e-9 && Math.abs(dot(m.up, k.axes().z)) < 1e-9, `lerp ${name}: a unit up square to the view half way`);
    const end = lerpCam(a, b, 1);
    ok(JSON.stringify(end.up) === JSON.stringify(b.up), `lerp ${name}: arrives as saved`);
  }
  ok(!('up' in lerpCam(flat, { ...flat, eye: [1, 2, 3] }, 0.5)), 'lerp between level cameras is as before (no up)');
  const flip = { ...flat, up: new Camera().axes().y.map((v) => -v) };
  ok(lerpCam(flat, flip, 0.5).up.every(Number.isFinite), 'lerp: opposite ups stay finite');
}

console.log(`test-orbit-style: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
