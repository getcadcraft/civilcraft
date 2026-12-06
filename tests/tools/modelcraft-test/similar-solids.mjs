#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * similar-solids.mjs — known answers for Select similar solids (0.13 MW.110; similar-solids.js). Lengths in metres.
 *   node tools/modelcraft-test/similar-solids.mjs      on its own
 *   run({ok, close, section, APP})                     from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boxTris } from './wood-joint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const S = await import(pathToFileURL(path.join(APP, 'similar-solids.js')));
  section('Select similar solids (0.13 MW.110)');
  const mv = (tris, f) => tris.map((t) => t.map(f));
  // a turn by three arbitrary angles (Z, then X, then Y) and a move
  const turn = (a, b, c, at = [0.7, -0.3, 1.9]) => (p) => {
    let [x, y, z] = p;
    [x, y] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
    [z, x] = [z * Math.cos(c) - x * Math.sin(c), z * Math.sin(c) + x * Math.cos(c)];
    return [x + at[0], y + at[1], z + at[2]];
  };
  const b1 = boxTris([0, 0, 0], [0.03, 0.02, 0.01]);
  const m1 = S.measureTris(b1);
  ok(close(m1.volume, 6e-6, 1e-15) && close(m1.area, 2 * (0.03 * 0.02 + 0.03 * 0.01 + 0.02 * 0.01), 1e-15), 'box 30 x 20 x 10: volume and area');
  ok(m1.sizes.length === 3 && m1.sizes[0] >= m1.sizes[1] && m1.sizes[1] >= m1.sizes[2], 'sizes largest first');
  ok(close(m1.longest, 0.03, 1e-15) && close(m1.box[0], 0.03, 1e-15), 'box and longest as it stands');
  // turned by three arbitrary angles: sizes, volume and area equal to 1e-9 relative
  const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));
  for (const [a, b, c] of [[0.64, 1.1, -0.4], [2.2, 0.3, 4.9], [-1.3, 2.9, 0.05]]) {
    const m = S.measureTris(mv(b1, turn(a, b, c)));
    ok(m.sizes.every((s, k) => rel(s, m1.sizes[k]) < 1e-9) && rel(m.volume, m1.volume) < 1e-9 && rel(m.area, m1.area) < 1e-9, `turned (${a}, ${b}, ${c}): same volume, area and sizes (1e-9)`);
    ok(S.alike(m1, m, 0.1), `turned (${a}, ${b}, ${c}): alike at 0.1`);
  }
  ok(close(S.measureTris(mv(b1, turn(0.64, 0, 0))).longest, 0.03 * Math.cos(0.64) + 0.02 * Math.sin(0.64), 1e-12), 'longest of a box turned 0.64 about Z is the box round it as it stands (it changes; sizes do not)');
  // drawn again with the other diagonal in every face
  const other = (() => { const P = (x, y, z) => [x * 0.03, y * 0.02, z * 0.01]; const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((p) => P(...p));
    const q = (a, b, c, d) => [[v[b], v[c], v[d]], [v[b], v[d], v[a]]];
    return [...q(0, 3, 2, 1), ...q(4, 5, 6, 7), ...q(0, 1, 5, 4), ...q(2, 3, 7, 6), ...q(1, 2, 6, 5), ...q(3, 0, 4, 7)]; })();
  ok(S.alike(m1, S.measureTris(other), 0.1) && rel(S.measureTris(other).sizes[0], m1.sizes[0]) < 1e-12, 'drawn with other triangulation: alike at 0.1');
  // 12 high: not alike at 0.1, alike at 25; at 5 not
  const m12 = S.measureTris(boxTris([0, 0, 0], [0.03, 0.02, 0.012]));
  ok(!S.alike(m1, m12, 0.1) && S.alike(m1, m12, 25) && !S.alike(m1, m12, 5), '30 x 20 x 12: not alike at 0.1 and 5, alike at 25');
  ok(S.alike(m12, m1, 25) && !S.alike(m12, m1, 0.1), 'alike is symmetric');
  // scaled copy
  const m2x = S.measureTris(mv(b1, (p) => [p[0] * 2, p[1] * 2, p[2] * 2]));
  ok(!S.alike(m1, m2x, 0.1) && !S.alike(m1, m2x, 25) && S.alike(m1, m2x, 60), 'scaled by 2: not alike at 0.1 or 25');
  ok(close(m2x.sizes[0], 2 * m1.sizes[0], 1e-12), 'scaled by 2: sizes double');
  // an L, and its mirror image (x -> -x, winding turned back)
  const Lpoly = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3]];
  const Lsolid = (mirror) => {
    const sx = mirror ? -1 : 1, t = [], z0 = 0, z1 = 0.5, k = 0.01;
    const P = (x, y, z) => [x * sx * k, y * k, z * k];
    const tri = (a, b, c) => t.push(mirror ? [a, c, b] : [a, b, c]);
    for (const [lo, hi] of [[[0, 0], [3, 1]], [[0, 1], [1, 3]]]) {
      const [x0, y0] = lo, [x1, y1] = hi;
      tri(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1)); tri(P(x0, y0, z1), P(x1, y1, z1), P(x0, y1, z1));
      tri(P(x0, y0, z0), P(x1, y1, z0), P(x1, y0, z0)); tri(P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0));
    }
    for (let i = 0; i < Lpoly.length; i++) { const [ax, ay] = Lpoly[i], [bx, by] = Lpoly[(i + 1) % Lpoly.length]; tri(P(ax, ay, z0), P(bx, by, z0), P(bx, by, z1)); tri(P(ax, ay, z0), P(bx, by, z1), P(ax, ay, z1)); }
    return t;
  };
  const mL = S.measureTris(Lsolid(false)), mLm = S.measureTris(Lsolid(true));
  ok(mL && mLm && mL.volume > 0 && close(mL.volume, mLm.volume, 1e-15), 'L and its mirror: same positive volume');
  ok(S.alike(mL, mLm, 0.1), 'mirrored L is alike (the measures cannot tell it apart)');
  ok(!S.alike(mL, m1, 25), 'L is not alike a box');
  // degenerate
  ok(S.measureTris([]) === null && S.measureTris(null) === null, 'no triangles: not a solid (null)');
  ok(S.measureTris([[[0, 0, 0], [1, 0, 0], [0, 1, 0]]]) === null, 'one flat triangle: no volume, null');
  ok(!S.alike(null, m1, 50) && !S.alike(m1, null, 50), 'alike(null, ...) is false');
  // findAlike
  const all = [{ id: 'a', m: m1 }, { id: 'b', m: S.measureTris(mv(b1, turn(0.64, 0, 0))) }, { id: 'c', m: S.measureTris(mv(b1, turn(0, 1.5707963267948966, 0))) },
    { id: 'd', m: S.measureTris(other) }, { id: 'e', m: m12 }, { id: 'f', m: m2x }, { id: 'g', m: null }];
  let ids = S.findAlike([all[0]], all, 0.1);
  ok(ids.join() === 'a,b,c,d', `findAlike at 0.1: a, b, c, d (${ids})`);
  ids = S.findAlike([all[0]], all, 25);
  ok(ids.join() === 'a,b,c,d,e', `findAlike at 25: adds the 12 high one (${ids})`);
  ok(S.findAlike([all[4]], all, 0.1).join() === 'e', 'findAlike: a lone seed finds itself');
  ok(S.findAlike([all[6]], all, 5).length === 0, 'findAlike: a seed with no figures finds nothing');
  // findBySize
  const vol1 = m1.volume;
  ok(S.findBySize(all, { by: 'volume', max: vol1 + 1e-12 }).join() === 'a,b,c,d', 'volume, smaller than: the 30 x 20 x 10 ones only');
  ok(S.findBySize(all, { by: 'volume', min: vol1 + 1e-9 }).join() === 'e,f', 'volume, larger than: the 12 high and the scaled');
  ok(S.findBySize(all, { by: 'volume', min: 5e-6, max: 7e-6 }).join() === 'a,b,c,d', 'volume, between');
  ok(S.findBySize(all, { by: 'longest', min: 0.025, max: 0.035 }).join() === 'a,c,d,e', 'longest side, between 25 and 35: the box turned 0.64 about Z stands 36 long and is out');
  ok(S.findBySize(all, { by: 'longest', min: 0.025, max: 0.037 }).join() === 'a,b,c,d,e', 'longest side, between 25 and 37: it is in; the scaled one (60) and the one with no figures are not');
  ok(S.findBySize(all, { by: 'longest', min: 0.05 }).join() === 'f', 'longest side, larger than');
  ok(S.findBySize(all, { by: 'longest', max: 0.031 }).join() === 'a,c,d,e', 'longest side, smaller than');
  // 5000 placements of one definition: measured once
  let calls = 0;
  const tris = b1;
  const R = S.makeMeasurer();
  const items = Array.from({ length: 5000 }, (_, i) => ({ id: i, key: S.scaleKey('def1', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i, 0, 0, 1]), tris: () => { calls++; return tris; } }));
  const res = items.map((it) => R.measure(it));
  ok(calls === 1 && R.calls === 1 && res.every((r) => r === res[0]), '5000 placements of one definition: measured once');
  ok(S.scaleKey('d', [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]) !== S.scaleKey('d', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 'a different scale is a different key');
  ok(S.scaleKey('d', [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 5, 5, 5, 1]) === S.scaleKey('d', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 'a turn does not change the key');
  // far from the origin
  const far = S.measureTris(mv(b1, (p) => [p[0] + 1e6, p[1] - 2e6, p[2] + 3e6]));
  ok(rel(far.volume, m1.volume) < 1e-6 && rel(far.sizes[0], m1.sizes[0]) < 1e-6, 'solid 1000 km from the origin: figures kept (1e-6)');
  // the eigenvalues
  const ev = S.eigenSym3([[2, 0, 0], [0, 5, 0], [0, 0, 1]]);
  ok(ev.join() === '5,2,1', 'eigenSym3 of a diagonal matrix, largest first');
  const e2 = S.eigenSym3([[2, 1, 0], [1, 2, 0], [0, 0, 4]]);
  ok(close(e2[0], 4, 1e-12) && close(e2[1], 3, 1e-12) && close(e2[2], 1, 1e-12), 'eigenSym3 [[2,1,0],[1,2,0],[0,0,4]] = 4, 3, 1');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log(s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
