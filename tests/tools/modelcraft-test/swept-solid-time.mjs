#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * swept-solid-time.mjs — how long Swept solid takes near its triangle cap (0.14 MW.122). Heavy: run it on a workstation.
 *   node swept-solid-time.mjs [<app dir> [<manifold.js>]]
 * A ball of about 20,000 and one of about 60,000 triangles, slid by its own radius and turned 30 degrees about a line beside it.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.resolve(process.argv[2] || path.join(ROOT, 'public_html/assets/apps/modelcraft/dev'));
const MF = path.resolve(process.argv[3] || path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const W = await import(pathToFileURL(path.join(APP, 'swept-solid.js')));
const M = await (await import(pathToFileURL(MF))).default();
M.setup();
const ball = (segments) => {
  const g = M.Manifold.sphere(0.05, segments).getMesh(), P = (i) => [0, 1, 2].map((k) => g.vertProperties[i * g.numProp + k]);
  const out = [];
  for (let i = 0; i < g.triVerts.length; i += 3) out.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]);
  return out;
};
for (const segments of [200, 344]) {
  const tris = ball(segments);
  for (const [name, job] of [['slide 50 mm', () => W.slideSolid(M, tris, [0.05, 0.01, 0])], ['turn 30 deg', () => W.turnSolid(M, tris, [0.1, 0, 0], [0, 0, 1], 30)]]) {
    const t0 = Date.now();
    let r;
    try { r = job(); } catch (e) { r = { ok: false, code: 'threw ' + (e?.message || e) }; }
    console.log(`${tris.length} triangles, ${name}: ${r.ok ? `${r.tris.length} triangles out${r.steps ? `, ${r.steps} steps` : ''}` : r.code}, ${Date.now() - t0} ms, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
  }
}
