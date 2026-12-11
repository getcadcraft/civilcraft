#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * float-view.mjs — the state of the floating views (0.14 MW.156; float-view-mc.js), with a made-up window and view: no page.
 *   node tools/modelcraft-test/float-view.mjs      on its own
 *   run({ok, close, section, APP})                 from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const F = await import(pathToFileURL(path.join(APP, 'float-view-mc.js')));
  const { Camera } = await import(pathToFileURL(path.join(APP, 'camera.js')));
  section('Floating views (0.14 MW.156)');

  let stamp = 1, draws = [], said = [], blocked = false, size = { w: 300, h: 600 };
  const view = { floats: null, invalidate() {}, sceneStamp: () => String(stamp), renderFloatTo: (j, ctx, o) => draws.push({ j, o, ctx }) };
  const cam = new Camera(); cam.setSize(800, 600);
  const wins = [];
  const makeWindow = (slot, api) => {
    const w = { open: () => !blocked, close: () => { api.gone(); }, closeByHand: () => api.gone(), surface: () => ({ ctx: 'ctx' + slot, w: size.w, h: size.h, pr: 1 }), retitle() {}, window: () => null, api };
    wins[slot] = w; return w;
  };
  const t = (k, v = {}) => k + (v.n !== undefined ? ':' + v.n : '');
  const V = F.createFloatViews({ view, cam, bbox: () => ({ min: [0, 0, 0], max: [4, 2, 1] }), t, say: (s) => said.push(s), makeWindow });

  ok(V.toJSON() === null && V.list().length === 0, 'none to start, and nothing for the file');
  ok(V.open() === 0 && view.floats === V, 'open: slot 0, and the view is hooked');
  ok(JSON.stringify(V.camera(0).eye) === JSON.stringify(cam.eye), 'it starts as a copy of the main camera');
  V.camera(0).orbit(40, 0);
  ok(JSON.stringify(V.camera(0).eye) !== JSON.stringify(cam.eye), 'turning it leaves the main camera alone');
  ok(V.open('top') === 1 && V.camera(1).persp === false, 'a Top view is parallel');
  ok(close(V.camera(1).target[0], 2) && V.camera(1).eye[2] > 1, 'and fitted to the model from above');
  ok(V.open('persp') === 2, 'a third opens');
  said = [];
  ok(V.open() === -1 && V.list().length === 3 && said[0] === 'ui.float.limit:3', 'a fourth is refused in words');

  ok(V.draw() === 3, 'first draw draws all three');
  ok(draws[0].o.w === 300 && draws[0].o.h === 600 && draws[0].o.mode === '', 'at the window size, in the main style');
  ok(V.draw() === 0, 'nothing moved: nothing is drawn');
  V.camera(1).pan(10, 0);
  draws = [];
  ok(V.draw() === 1 && draws[0].ctx === 'ctx1', 'a camera move makes only that view stale');
  stamp++;
  ok(V.draw() === 3, 'a model change makes all stale');
  wins[2].api.setMode(wins[2].api.view(), 'wire');
  draws = [];
  ok(V.draw() === 1 && draws[0].o.mode === 'wire', 'a style change redraws that one');
  size = { w: 200, h: 600 };
  ok(V.draw() === 3, 'a new size redraws');

  wins[0].api.rename(wins[0].api.view(), '  From the back\n  ');
  const kept = V.toJSON();
  ok(kept.length === 3 && kept[0].name === 'From the back' && kept[2].mode === 'wire' && kept[1].cam.persp === false, 'the file keeps names, styles and cameras');
  ok(!('height' in kept[0].cam), 'derived values are not kept');

  ok(V.close(1) && V.list().length === 2, 'Put back closes one');
  wins[0].closeByHand();
  ok(V.list().length === 1, "closing the window by hand is the same");
  ok(V.close(1) === false, 'closing an empty slot does nothing');

  V.fromJSON(JSON.parse(JSON.stringify(kept)));
  ok(V.list().length === 0 && V.pending === 3 && view.floats === null, 'opening a file closes what is open and leaves its views waiting');
  ok(JSON.stringify(V.toJSON()) === JSON.stringify(kept), 'saving before opening them keeps them');
  const r = V.openPending();
  ok(r.opened === 3 && r.left === 0, 'one call opens them');
  ok(JSON.stringify(V.toJSON()) === JSON.stringify(kept), 'with the same cameras, names and styles');

  V.fromJSON(kept);
  blocked = true; said = [];
  const b = V.openPending();
  ok(b.opened === 0 && b.left === 3 && said[0] === 'ui.float.blocked', 'a blocked pop-up is said, and the views keep waiting');
  ok(V.open() === -1 && V.list().length === 0, 'a blocked new view leaves no slot taken');
  blocked = false;

  const bad = F.cleanFloats([null, 5, {}, { cam: { eye: [1, 2, 3], target: [1, 2, 3] } }, { cam: { eye: [1, 'x', 3], target: [0, 0, 0] } },
    { name: 'x'.repeat(500), mode: 'nope', cam: { eye: [1, 2, 3], target: [0, 0, 0], fov: 900, up: [0, 0, 0] } }, { cam: { eye: [Infinity, 0, 0], target: [0, 0, 0] } }]);
  ok(bad.length === 1 && bad[0].name.length === 60 && bad[0].mode === '' && bad[0].cam.fov === 35 && !bad[0].cam.up, 'a file with wrong entries: only checked values come in');
  ok(F.cleanFloats('x').length === 0 && F.cleanFloats(undefined).length === 0, 'no list: none');
  V.fromJSON(null);
  ok(V.pending === 0 && V.toJSON() === null, 'a new model: none');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  await run({ ok, close: (a, b, tol = 1e-6) => Math.abs(a - b) <= tol, section: (s) => console.log('== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
