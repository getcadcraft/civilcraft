#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-frames-fixture.mjs: the small models the command line's animation frames are checked with (MW.1370), written by
 * ModelCraft's own model and timeline maths: a house with the camera keyed from one side to the other over two seconds, a
 * block keyed to move 2 m along X over one second, three saved scenes with no keys, and neither.
 *   node tools/modelcraft-test/make-frames-fixture.mjs [folder]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from '../cli/headless/apps.mjs';

export async function makeFrameFixtures(dir) {
  const [M, C, A] = await Promise.all(['model.js', 'camera.js', 'render/anim.js'].map((f) => load('modelcraft', f)));
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const model = new M.Model();
  let mover = null;
  const box = (x, y, z, sx, sy, sz, paint) => {
    const d = model.newDef('group');
    const P = (i, j, k) => [x + i * sx, y + j * sy, z + k * sz];
    for (const f of [[[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
      [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]], [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]]]) M.addPolygon(d, f.map((q) => P(...q)));
    M.paintFaces(d, [...d.faces.keys()], paint);
    return model.place(model.root, d.id, ID.slice());
  };
  model.change('fixture', () => {
    box(-2, 0, 0, 4, 3, 2.5, '#d9c9a3');        // the house
    box(-2.2, -0.2, 2.5, 4.4, 3.4, 0.4, '#8a3324');   // its roof slab
    box(-1.4, -0.05, 0, 0.9, 0.05, 1.9, '#3b4a5a');   // the door
    box(0.6, -0.05, 1, 0.9, 0.05, 0.8, '#7fb2d6');    // a window
    mover = box(-1.6, -1.6, 0, 0.6, 0.6, 0.6, '#1f7a3a');   // the block that can move
  });
  const moverId = typeof mover === 'object' ? mover.id : mover;
  const camera = (eye, target = [0, 1.2, 1.2]) => { const c = new C.Camera(); c.set({ eye, target, fov: 40, persp: true }); return c.toJSON(); };
  const left = camera([-8, -8, 3.5]), right = camera([8, -8, 3.5]), front = camera([0, -11, 2.5]);
  const base = JSON.parse(JSON.stringify(model.toJSON()));
  const view = (cam) => ({ cam, style: { mode: 'shaded' }, render: { sky: 'overcast', exposure: -1 } });
  const write = (name, extra) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify({ ...base, view: view(left), ...extra })); return f; };

  let fly = A.emptyAnim(2, 24);
  fly = A.setCameraKey(fly, 0, left);
  fly = A.setCameraKey(fly, 2, right);
  let move = A.emptyAnim(1, 24);
  const moved = ID.slice(); moved[12] = 2;
  move = A.setObjectKey(move, [moverId], 'Block', 0, ID.slice());
  move = A.setObjectKey(move, [moverId], 'Block', 1, moved);
  const scenes = [['Left', left], ['Front', front], ['Right', right]].map(([name, cam]) => ({ name, cam, style: { mode: 'shaded' } }));
  return {
    house: write('house.modelcraft', { anim: fly }),
    mover: write('mover.modelcraft', { anim: move, view: view(front) }),
    scenes: write('three-scenes.modelcraft', { scenes }),
    still: write('still.modelcraft', {}),
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await makeFrameFixtures(process.argv[2] || '.'));
