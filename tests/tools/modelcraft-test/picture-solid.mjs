#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * picture-solid.mjs — known answers for Picture to print (0.13 MW.95; picture-solid.js).
 *   node tools/modelcraft-test/picture-solid.mjs      on its own
 *   run({ok, close, section, APP})                    from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const P = await imp('picture-solid.js'), PS = await imp('print-solid.js'), S = await imp('solids.js');
  const MF = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Picture to print (0.13 MW.95)');
  const ramp = (w, h) => { const v = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = x / (w - 1); return v; };
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const check = (tris) => {   // every edge twice, once each way; volume positive
    const e = new Map(); let vol = 0;
    for (const [a, b, c] of tris) {
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    let bad = 0;
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    return { bad, vol };
  };
  const g = P.pictureGrid(ramp(101, 76), 101, 76, { cols: 101, deep: 'dark' });
  ok(g.cols === 101 && g.rows === 76 && close(g.t[0], 1, 1e-6) && close(g.t[100], 0, 1e-6), 'ramp grid: dark is thick, ends 1 and 0');
  const flat = { width: 100, tMin: 0.8, tMax: 3, shape: 'flat' };
  let r = P.pictureSolid(g, flat);
  const zAt = (tris, x) => Math.max(...tris.flatMap((t) => t.filter((p) => close(p[0], x, 1e-6)).map((p) => p[2])));
  ok(close(zAt(r.tris, 0), 3, 1e-6) && close(zAt(r.tris, 100), 0.8, 1e-6), 'ramp: 3 mm at the left edge, 0.8 mm at the right');
  ok(close(r.stats.width, 100, 1e-9) && close(r.stats.height, 75, 1e-6) && close(r.stats.depth, 3, 1e-6), 'flat: 100 wide, picture height from the pictures shape, 3 deep');
  let c = check(r.tris);
  ok(c.bad === 0 && c.vol > 0, 'flat: closed (every edge once each way), volume positive: ' + c.vol.toFixed(1));
  ok(close(c.vol, 100 * 75 * (0.8 + 3) / 2, 100 * 75 * 0.05), 'flat: volume near plate area times mean thickness');
  ok(r.stats.triangles === r.tris.length && r.tris.length <= P.MAX_TRIS, 'flat: triangle count ' + r.tris.length + ' within the limit');
  const gl = P.pictureGrid(ramp(101, 76), 101, 76, { cols: 101, deep: 'light' });
  r = P.pictureSolid(gl, flat);
  ok(close(zAt(r.tris, 0), 0.8, 1e-6) && close(zAt(r.tris, 100), 3, 1e-6), 'light is thick: the reverse');
  // frame
  r = P.pictureSolid(g, { ...flat, frame: { width: 5, thickness: 3 } });
  c = check(r.tris);
  ok(c.bad === 0 && c.vol > 0 && close(r.stats.width, 100, 1e-9), 'frame: closed, plate stays 100 wide (picture inside is 90)');
  ok(close(zAt(r.tris, 100), 3, 1e-6) && close(zAt(r.tris, 96), 3, 1e-6), 'frame: thick at the right border (ramp thin there)');
  // curved
  for (const a of [90, 180, 270, 360]) {
    r = P.pictureSolid(g, { ...flat, shape: 'curved', angle: a });
    c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0, 'curved ' + a + ': closed, volume positive ' + c.vol.toFixed(0));
    const rIn = 100 / (a * Math.PI / 180);
    const rad = r.tris.flatMap((t) => t.map((p) => Math.hypot(p[0], p[1])));
    ok(close(Math.min(...rad), rIn, 1e-6) && Math.max(...rad) <= rIn + 3 + 1e-6, 'curved ' + a + ': inside radius width / angle, picture outside');
    if (a === 360) {
      const vs = new Set(r.tris.flatMap((t) => t.map(key)));
      ok(vs.size === 100 * 76 * 2, '360: first and last column are the same points (' + vs.size + ' vertices)');
    }
  }
  // curved 180 with end walls: each end has a wall
  r = P.pictureSolid(g, { ...flat, shape: 'curved', angle: 180 });
  ok(r.tris.some((t) => t.every((p) => close(p[1], 0, 1e-9))) , '180: end wall present');
  // foot
  r = P.pictureSolid(g, { ...flat, foot: { depth: 8, length: 6 }, union: (ts) => PS.booleanTris(MF, ts, [], 'union') });
  c = check(r.tris);
  ok(c.bad === 0 && c.vol > 0 && close(r.stats.depth, 8, 1e-6), 'foot: one closed solid, 8 deep, volume ' + c.vol.toFixed(0));
  // refusals
  const rej = (f, code) => { try { f(); return null; } catch (e) { return e.code; } };
  ok(rej(() => P.pictureSolid(g, { ...flat, tMin: 0.2 }), 'tmin') === 'tmin', 'thinnest 0.2 refused');
  ok(rej(() => P.pictureSolid(g, { ...flat, tMax: 0.8 }), 'trange') === 'trange', 'thickest not above thinnest refused');
  ok(rej(() => P.pictureSolid(g, { ...flat, width: 5 })) === 'cell', 'cells under 0.1 mm refused');
  ok(rej(() => P.pictureSolid(g, { ...flat, shape: 'curved', angle: 20 })) === 'angle' && rej(() => P.pictureSolid(g, { ...flat, shape: 'curved', angle: 400 })) === 'angle', 'angle outside 30...360 refused');
  ok(rej(() => P.pictureSolid(g, { ...flat, shape: 'curved', angle: 360, width: 20, tMax: 5 })) === 'tight', 'a curve tighter than the thickness refused');
  ok(rej(() => P.pictureSolid(g, { ...flat, foot: { depth: 2, length: 5 }, union: () => [] })) === 'foot', 'a foot not deeper than the plate refused');
  // limits
  const big = P.pictureGrid(new Float32Array(400 * 300).fill(0.5), 400, 300, { cols: 400 });
  ok(rej(() => P.pictureSolid(big, { ...flat, width: 200, shape: 'curved', angle: 180 })) === 'size', 'a 400x300 curved grid is over the triangle limit');
  const mc = P.maxCols(0.75, 'curved');
  const mg = P.pictureGrid(new Float32Array(400 * 300).fill(0.5), 400, 300, { cols: mc });
  ok(P.pictureSolid(mg, { ...flat, width: 200, shape: 'curved', angle: 180 }).tris.length <= P.MAX_TRIS, 'maxCols(curved) = ' + mc + ' fits');
  const mf = P.maxCols(0.75, 'flat');
  const mg2 = P.pictureGrid(new Float32Array(600 * 450).fill(0.5), 600, 450, { cols: mf });
  ok(P.pictureSolid(mg2, { ...flat, width: 200 }).tris.length <= P.MAX_TRIS && mf >= 200, 'maxCols(flat) = ' + mf + ' fits (200 x 150 is fine)');
  // area average
  const chk = new Float32Array(8 * 8); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) chk[y * 8 + x] = (x + y) % 2;
  const ga = P.pictureGrid(chk, 8, 8, { cols: 2, deep: 'light' });
  ok(ga.cols === 2 && ga.rows === 2 && [...ga.t].every((v) => close(v, 0.5, 1e-6)), 'checkerboard to 2x2: every point is the average 0.5, not a picked pixel');
  const gs = P.pictureGrid(chk, 8, 8, { cols: 4, deep: 'light' });
  ok([...gs.t].every((v) => close(v, 0.5, 0.2)) && gs.cols === 4, 'checkerboard to 4x4 stays near the average');
  const small = P.pictureGrid(new Float32Array(30 * 20).fill(0.3), 30, 20, { cols: 500 });
  ok(small.cols === 30 && small.rows === 20, 'cols are cut to the picture width');
  const sm = P.pictureGrid(ramp(11, 11).map((v, k) => (k === 60 ? 1 : 0)), 11, 11, { cols: 11, smooth: 1, deep: 'light' });
  ok(sm.t[60] < 0.2 && sm.t[61] > 0, 'smoothing spreads a single bright point');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('# ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
