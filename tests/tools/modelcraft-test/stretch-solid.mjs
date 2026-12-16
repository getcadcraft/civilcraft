#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stretch-solid.mjs — known answers for Stretch (0.15 MW.893; stretch-solid.js). Lengths in metres.
 *   node tools/modelcraft-test/stretch-solid.mjs      on its own
 *   run({ok, close, section, APP})                    from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const X = await import(pathToFileURL(path.join(APP, 'stretch-solid.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Stretch (0.15 MW.893)');
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const vol = (tris) => { let v = 0; for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return v; };
  const range = (tris, k) => { let lo = Infinity, hi = -Infinity; for (const t of tris) for (const p of t) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return [lo, hi]; };
  const toTris = (man) => { const g = man.getMesh(), out = []; for (let i = 0; i < g.triVerts.length; i += 3) out.push([0, 1, 2].map((k) => { const v = g.triVerts[i + k]; return [g.vertProperties[v * g.numProp], g.vertProperties[v * g.numProp + 1], g.vertProperties[v * g.numProp + 2]]; })); return out; };
  // a bar 100 x 20 x 10 mm, five 6 mm holes at 10 mm pitch through its height (z), the middle one at x = 0
  const bar = (holes = [-0.02, -0.01, 0, 0.01, 0.02]) => {
    let b = M.Manifold.cube([0.1, 0.02, 0.01], true);
    for (const x of holes) b = b.subtract(M.Manifold.cylinder(0.02, 0.003, 0.003, 48, true).translate([x, 0, 0]));
    return toTris(b);
  };
  const T = bar(), V0 = vol(T);
  // one slice: 10 mm of the bar with the middle hole
  const oneSlice = M.Manifold.cube([0.01, 0.02, 0.01]).translate([-0.005, -0.01, -0.005]).subtract(M.Manifold.cylinder(0.02, 0.003, 0.003, 48, true)).volume();
  ok(V0 > 0, 'bar with five holes has a volume');
  // 1. Repeat: cuts 10 mm apart round the middle hole, new length 50
  let r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0.05, fill: 'repeat' });
  ok(r.ok && closed(r.tris), 'repeat: one closed solid' + (r.ok ? '' : ' (' + r.code + ')'));
  ok(r.ok && close(range(r.tris, 0)[1] - range(r.tris, 0)[0], 0.14, 1e-6), 'repeat: overall length 140 mm');
  ok(r.ok && close(vol(r.tris), V0 + 4 * oneSlice, 1e-9) && r.stats.repeats === 5 && r.stats.rest === 0, 'repeat: volume = old + 4 slices, five repeats, nothing plain: ' + (r.ok ? vol(r.tris) : ''));
  ok(r.ok && close(range(r.tris, 1)[1] - range(r.tris, 1)[0], 0.02, 1e-9) && close(range(r.tris, 2)[1] - range(r.tris, 2)[0], 0.01, 1e-9), 'repeat: width and height unchanged');
  // 2. Draw out
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0.05, fill: 'extend' });
  const plainV = 0.05 * 0.02 * 0.01;
  ok(r.ok && closed(r.tris) && close(range(r.tris, 0)[1] - range(r.tris, 0)[0], 0.14, 1e-6), 'draw out: closed, length 140 mm');
  ok(r.ok && close(vol(r.tris), V0 - oneSlice + plainV, 1e-9), 'draw out: volume = old − slice + plain bar 50 long (no holes between the cuts)');
  // 3. Plain over a slice with two holes, length as it is
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.015, at1: 0.005, fill: 'plain' });
  ok(r.ok && closed(r.tris) && close(range(r.tris, 0)[1] - range(r.tris, 0)[0], 0.1, 1e-6), 'plain: length stays 100 mm');
  const hole = M.Manifold.cylinder(0.02, 0.003, 0.003, 48, true).intersect(M.Manifold.cube([0.1, 0.02, 0.01], true)).volume();
  ok(r.ok && close(vol(r.tris), V0 + 2 * hole, 1e-9), 'plain: the two holes inside the slice are gone (volume = old + 2 holes)');
  // 4. sections differ: cuts through a hole -> repeat refused, draw out works; 0 joins; negative refused
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.0015, at1: 0.0095, length: 0.05, fill: 'repeat' });
  ok(!r.ok && r.code === 'sections', 'repeat with different sections is refused (sections)');
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.0015, at1: 0.0095, length: 0.05, fill: 'extend' });
  ok(r.ok && closed(r.tris), 'draw out with different sections works');
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0, fill: 'extend' });
  ok(r.ok && closed(r.tris) && close(range(r.tris, 0)[1] - range(r.tris, 0)[0], 0.09, 1e-6), 'length 0 joins the ends: 90 mm');
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: -0.01, fill: 'extend' });
  ok(!r.ok && r.code === 'length', 'a negative length is refused');
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: 0.005, at1: -0.005, length: 0.01 });
  ok(!r.ok && r.code === 'planes', 'cuts the wrong way round are refused');
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: 0.06, at1: 0.07, length: 0.01 });
  ok(!r.ok && r.code === 'planes', 'cuts outside the solid are refused');
  // a rest: length 55 mm = 5 repeats + 5 mm plain
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0.055, fill: 'repeat' });
  ok(r.ok && r.stats.repeats === 5 && close(r.stats.rest, 0.005, 1e-9) && close(vol(r.tris), V0 + 4 * oneSlice + 0.005 * 0.02 * 0.01, 1e-9), 'repeat 55: five repeats and 5 mm plain');
  // shorter than the slice
  r = X.stretchTris(M, T, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0.004, fill: 'repeat' });
  ok(r.ok && r.stats.repeats === 0 && close(range(r.tris, 0)[1] - range(r.tris, 0)[0], 0.094, 1e-6), 'repeat shorter than one slice: all plain, 94 mm');
  // slanted axis on a turned bar
  const turn = (tris, a) => tris.map((t) => t.map(([x, y, z]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]));
  const a = 0.5, Tt = turn(T, a), ax = [Math.cos(a), Math.sin(a), 0];
  r = X.stretchTris(M, Tt, { axis: ax, at0: -0.005, at1: 0.005, length: 0.05, fill: 'repeat' });
  ok(r.ok && closed(r.tris) && close(vol(r.tris), V0 + 4 * oneSlice, 1e-8), 'turned bar, slanted axis: repeat works, volume right' + (r.ok ? '' : ' ' + r.code));
  // other axes: the bar stood on end (z) and along y
  const Ty = T.map((t) => t.map(([x, y, z]) => [z, x, y]));
  r = X.stretchTris(M, Ty, { axis: [0, 1, 0], at0: -0.005, at1: 0.005, length: 0.05, fill: 'repeat' });
  ok(r.ok && closed(r.tris) && close(vol(r.tris), V0 + 4 * oneSlice, 1e-9), 'along the green axis: repeat works');
  r = X.stretchTris(M, Ty, { axis: [0, -1, 0], at0: -0.005, at1: 0.005, length: 0.05, fill: 'repeat' });
  ok(r.ok && closed(r.tris) && close(vol(r.tris), V0 + 4 * oneSlice, 1e-9), 'against the green axis: repeat works' + (r.ok ? '' : ' ' + r.code + ' ' + vol(r.tris)));
  // a U shape: two arms cut on one side of the planes
  const U = toTris(M.Manifold.cube([0.1, 0.03, 0.01], true).subtract(M.Manifold.cube([0.06, 0.01, 0.02], true).translate([0.02, 0.0, 0])));
  r = X.stretchTris(M, U, { axis: [1, 0, 0], at0: -0.03, at1: -0.02, length: 0.04, fill: 'extend' });
  ok(r.ok && closed(r.tris), 'a U shape: stretched at the closed end, one closed piece');
  // an open solid
  const open = T.slice(1);
  r = X.stretchTris(M, open, { axis: [1, 0, 0], at0: -0.005, at1: 0.005, length: 0.05 });
  ok(!r.ok && r.code === 'open', 'an open mesh is refused');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
  await run({ ok, close: (a, b, e = 1e-9) => Math.abs(a - b) <= e, section: (s) => console.log(s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
