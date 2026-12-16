/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view-lod.mjs — MW.716: levels of detail for heavy objects in the 3D view (view-lod.js): the swap rule and the job that makes
 * the copies. On its own:   node tools/modelcraft-test/view-lod.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function run({ ok, section, APP }) {
  const { pickLevel, screenPx, lodJob, LOD_QUALITIES, LOD_GAP } = await import(pathToFileURL(path.join(APP, 'view-lod.js')).href);
  section('view levels of detail (MW.716)');

  const [t1, t2] = LOD_QUALITIES.balanced;
  ok('large on screen: the full object', pickLevel(0, t1 * 3, 'balanced') === 0 && pickLevel(2, Infinity, 'balanced') === 0);
  ok('small: level 1, smaller: level 2', pickLevel(0, (t1 + t2) / 2, 'balanced') === 1 && pickLevel(0, t2 / 4, 'balanced') === 2);
  ok('inside the gap the level stays, from either side', [t1 * (1 - LOD_GAP / 2), t1 * (1 + LOD_GAP / 2)].every((px) => pickLevel(0, px, 'balanced') === 0 && pickLevel(1, px, 'balanced') === 1));
  ok('past the gap it changes', pickLevel(0, t1 * (1 - LOD_GAP) - 1, 'balanced') === 1 && pickLevel(1, t1 * (1 + LOD_GAP) + 1, 'balanced') === 0 && pickLevel(2, t2 * (1 + LOD_GAP) + 1, 'balanced') === 1);
  ok('off, and no more levels than were made', pickLevel(2, 1, 'off') === 0 && pickLevel(0, 1, 'balanced', 1) === 1 && pickLevel(0, 1, 'balanced', 0) === 0);
  ok('a later quality swaps later', pickLevel(0, 450, 'fine') === 0 && pickLevel(0, 450, 'balanced') === 1 && pickLevel(0, 700, 'fast') === 1);

  const cam = { persp: true, eye: [0, 0, 10], pixelSize: (p) => (10 - p[2]) / 1000 };
  ok('size on screen: diameter over metres per pixel', Math.abs(screenPx([0, 0, 0], 1, cam) - 200) < 1e-9);
  ok('the eye inside the sphere: the full object', screenPx([0, 0, 9.5], 1, cam) === Infinity);

  // a UV sphere as the view holds it: indexed plain faces, two colours
  const sphere = (nu, nv) => {
    const pos = [], col = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = (j / nv) * Math.PI, b = (i / nu) * 2 * Math.PI;
      pos.push(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)); uv.push(i / nu, j / nv);
      col.push(...(j < nv / 2 ? [1, 0, 0] : [0, 0, 1]));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; if (j) idx.push(a, b, a + 1); if (j < nv - 1) idx.push(a + 1, b, b + 1); }
    return { positions: Float32Array.from(pos), colors: Float32Array.from(col), uvs: null, indices: Uint32Array.from(idx), uv };
  };
  const s = sphere(120, 80), full = s.indices.length / 3;
  const r = lodJob({ parts: [s] });
  ok('two levels, each with fewer triangles', r.levels.length === 2 && r.levels[0].tris <= full * 0.3 && r.levels[1].tris <= full * 0.1, `${full} → ${r.levels.map((l) => l.tris)}`);
  for (const [n, l] of r.levels.entries()) {
    const P = l.parts[0].positions;
    let off = 0, colours = new Set(), bad = 0;
    for (let i = 0; i < P.length; i += 3) {
      off = Math.max(off, Math.abs(Math.hypot(P[i], P[i + 1], P[i + 2]) - 1));
      const N = l.parts[0].normals;
      if (!(N[i] * P[i] + N[i + 1] * P[i + 1] + N[i + 2] * P[i + 2] > 0.8)) bad++;
      colours.add(l.parts[0].colors.slice(i, i + 3).join());
    }
    ok(`level ${n + 1}: stays on the surface, normals out, only the two colours`, off < 0.05 && bad === 0 && colours.size === 2, `off ${off.toFixed(4)} bad ${bad}`);
    ok(`level ${n + 1}: hard lines are few (a smooth ball; the colour border is soft)`, l.edges.length / 6 < l.tris / 4, `${l.edges.length / 6}`);
  }
  ok('every edge kept when the full object draws them all', lodJob({ parts: [s], allEdges: true }).levels[0].edges.length / 6 > r.levels[0].tris);
  const tex = { positions: new Float32Array(s.indices.length * 3), colors: new Float32Array(s.indices.length * 3).fill(1), uvs: new Float32Array(s.indices.length * 2), indices: null };
  s.indices.forEach((v, c) => { tex.positions.set(s.positions.subarray(v * 3, v * 3 + 3), c * 3); tex.uvs[c * 2] = s.uv[v * 2]; tex.uvs[c * 2 + 1] = s.uv[v * 2 + 1]; });
  const t = lodJob({ parts: [tex] });
  ok('a textured part keeps its UVs, inside 0 to 1', t.levels.length > 0 && t.levels[0].parts[0].uvs?.length === t.levels[0].parts[0].positions.length / 3 * 2 && t.levels[0].parts[0].uvs.every((x) => x >= -1e-6 && x <= 1 + 1e-6));
  const many = { ...s, colors: Float32Array.from(s.colors, (_, i) => (i * 7919 % 1000) / 1000) };
  ok('a painted object (many colours) gets no copies', lodJob({ parts: [many] }).levels.length === 0);
  ok('a cancelled job returns nothing', lodJob({ parts: [s] }, { cancelled: () => true }).levels.length === 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let bad = 0, n = 0;
  const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  await run({ APP, section: (s) => console.log('# ' + s), ok: (name, v, extra = '') => { n++; if (!v) { bad++; console.log('FAIL ' + name + ' ' + extra); } } });
  console.log(`${n - bad} of ${n} passed`);
  process.exit(bad ? 1 : 0);
}
