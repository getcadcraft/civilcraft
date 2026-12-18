#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-render-fixture.mjs: the small model with glass and a glowing panel that the command line render is checked with
 * (MW.938), written by ModelCraft's own model.   node tools/modelcraft-test/make-render-fixture.mjs [out.modelcraft]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from '../cli/headless/apps.mjs';

export async function makeFixture(out) {
  const [M, C, G, S] = await Promise.all(['model.js', 'camera.js', 'shading/graph.js', 'shading/doc.js'].map((f) => load('modelcraft', f)));
  const model = new M.Model(), table = new S.MaterialTable();
  const graph = G.newGraph('Glow');
  Object.assign(G.outputNode(graph).values, { base_color: '#000000', emission_color: '#ff9a3c', emission_luminance: 4000 });
  const glow = table.create('Glow', graph);
  const box = (x, y, z, sx, sy, sz, paint) => {
    const d = model.newDef('group');
    const P = (i, j, k) => [x + i * sx, y + j * sy, z + k * sz];
    for (const f of [[[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
      [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]], [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]]]) M.addPolygon(d, f.map((q) => P(...q)));
    // every face turned to look outward (a glowing face gives its light from the front only)
    const mid = [x + sx / 2, y + sy / 2, z + sz / 2];
    M.reverseFaces(d, [...d.faces].filter(([, f]) => { const n = M.faceNormal(d, f), q = d.verts.get(M.faceTris(d, f)[0][0]); return n.reduce((t, v, k) => t + v * (q[k] - mid[k]), 0) < 0; }).map(([id]) => id));
    M.paintFaces(d, [...d.faces.keys()], paint);
    model.place(model.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  };
  model.change('fixture', () => {
    box(-1.6, 0, 0, 1, 1, 1, 'mat:glass-clear');   // glass in front of the red block
    box(-1.5, 1.6, 0, 0.8, 0.5, 1.4, '#c0392b');
    box(0.2, 0.9, 0, 0.8, 0.12, 1.2, 'mat:' + glow);   // the glowing panel
    box(1.2, 0.2, 0, 0.6, 0.6, 0.6, '#e6e3dc');
  });
  const cam = new C.Camera();
  cam.set({ eye: [0.4, -5.2, 2.4], target: [0, 0.6, 0.5], fov: 35, persp: true });
  const j = JSON.parse(JSON.stringify(model.toJSON()));
  j.materials = table.toJSON();
  j.view = { cam: cam.toJSON(), style: { mode: 'shaded' }, render: { sky: 'overcast', exposure: -1 } };
  fs.writeFileSync(out, JSON.stringify(j));
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await makeFixture(process.argv[2] || 'render-glass-glow.modelcraft'));
