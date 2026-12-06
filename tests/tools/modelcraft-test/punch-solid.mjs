#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * punch-solid.mjs — known answers for Punch (0.13 MW.107; punch-solid.js). Lengths in metres.
 *   node tools/modelcraft-test/punch-solid.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boxTris } from './wood-joint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const P = await import(pathToFileURL(path.join(APP, 'punch-solid.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Punch (0.13 MW.107)');
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const vol = (tris, o = [0, 0, 0]) => { let v = 0; for (const t of tris) { const [a, b, c] = t.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
  const tol = 1e-9;
  const slab = (ext = {}) => boxTris([-0.5, -0.5, 0], [0.5, 0.5, 0.1], ext);   // 1 x 1 x 0.1
  // a 0.2 x 0.2 prism standing along each axis: its shadow along that axis is 0.04
  const prismZ = (z0, z1, ext) => boxTris([-0.1, -0.1, z0], [0.1, 0.1, z1], ext);
  for (const [ax, name] of [['z', 'Z'], ['x', 'X'], ['y', 'Y']]) {
    const sw = (p) => (ax === 'z' ? p : ax === 'x' ? [p[2], p[0], p[1]] : [p[1], p[2], p[0]]);   // a cyclic turn of z into the axis
    const tt = slab().map((t) => t.map(sw)), pt = prismZ(0.3, 0.5).map((t) => t.map(sw));
    const r = P.punchThrough(M, pt, tt, { axis: ax });
    ok(r.ok && closed(r.tris), `axis ${name}: result closed`);
    ok(r.ok && close(vol(r.tris), 1 * 1 * 0.1 - 0.04 * 0.1, tol) && vol(r.tris) > 0, `axis ${name}: volume = slab less shadow x thickness`);
    ok(r.ok && close(r.stats.removed, 0.004, tol) && r.stats.pieces === 1, `axis ${name}: stats removed and one piece`);
  }
  // above, below, inside: the same result
  const base = P.punchThrough(M, prismZ(0.3, 0.5), slab(), { axis: 'z' });
  for (const [z0, z1, w] of [[-0.6, -0.3, 'below'], [0.02, 0.05, 'inside'], [-0.05, 0.2, 'across one face']]) {
    const r = P.punchThrough(M, prismZ(z0, z1), slab(), { axis: 'z' });
    ok(r.ok && close(vol(r.tris), vol(base.tris), tol) && closed(r.tris), `punch ${w}: same result`);
  }
  // gap: the 0.2 square grown by 0.05 all round with round corners
  let r = P.punchThrough(M, prismZ(0.3, 0.5), slab(), { axis: 'z', gap: 0.05 });
  const area = 0.04 + 4 * 0.2 * 0.05 + Math.PI * 0.05 * 0.05;
  ok(r.ok && Math.abs(r.stats.removed / 0.1 - area) < 2e-4 && closed(r.tris), 'gap 0.05: shadow grown all round (round corners)');
  // a ring (a tube) as the punch: a ring cut, the plug a loose piece
  const tube = (() => { const a = M.Manifold.cylinder(0.3, 0.2, 0.2, 64, true).subtract(M.Manifold.cylinder(0.4, 0.1, 0.1, 64, true)); const g = a.getMesh(); const out = []; for (let i = 0; i < g.triVerts.length; i += 3) out.push([0, 1, 2].map((k) => { const v = g.triVerts[i + k]; return [g.vertProperties[v * g.numProp], g.vertProperties[v * g.numProp + 1], g.vertProperties[v * g.numProp + 2] + 0.5]; })); return out; })();
  r = P.punchThrough(M, tube, slab(), { axis: 'z' });
  ok(r.ok && r.stats.pieces === 2 && closed(r.tris), 'ring punch: two pieces (the plug stays)');
  ok(r.ok && vol(r.tris) > 0.1 * (1 - Math.PI * 0.2 * 0.2 * 0.97) - 1e-3 && vol(r.tris) < 0.1 - 0.1 * Math.PI * (0.04 - 0.01) * 0.95 + 1e-3 + 0.1 * Math.PI * 0.01, 'ring punch: volume is the slab less the ring');
  // miss
  r = P.punchThrough(M, boxTris([2, 2, 0.3], [2.2, 2.2, 0.5]), slab(), { axis: 'z' });
  ok(!r.ok && r.code === 'miss', 'shadow beside the slab: miss');
  r = P.punchThrough(M, prismZ(0.3, 0.5), boxTris([0.05, 0.05, 0], [0.25, 0.25, 0.1]), { axis: 'z' });
  ok(r.ok, 'shadow on a corner of a small block: cuts');
  // nothing left: a punch wider than the slab
  r = P.punchThrough(M, boxTris([-2, -2, 0.3], [2, 2, 0.5]), slab(), { axis: 'z' });
  ok(!r.ok && r.code === 'nothing-left', 'punch wider than the slab: nothing-left');
  // not solid, too fine, bad
  r = P.punchThrough(M, prismZ(0.3, 0.5).slice(2), slab(), { axis: 'z' });
  ok(!r.ok && r.code === 'not-solid', 'an open punch: not-solid');
  r = P.punchThrough(M, new Array(200001).fill(prismZ(0.3, 0.5)[0]), slab(), { axis: 'z' });
  ok(!r.ok && r.code === 'too-fine', 'over 200000 triangles: too-fine');
  r = P.punchThrough(M, prismZ(0.3, 0.5), slab(), { axis: 'w' });
  ok(!r.ok && r.code === 'bad', 'a wrong axis: bad');
  // far from the origin (1e6): exact sizes kept on the 1 µm grid
  const at = [1e6, -1e6, 5e5];
  r = P.punchThrough(M, prismZ(0.3, 0.5, { at }), slab({ at }), { axis: 'z' });
  ok(r.ok && closed(r.tris) && close(r.stats.removed, 0.004, 1e-6), 'slab at 1e6: removed volume exact to 1e-6');
  const xs = r.ok ? r.tris.flat().map((p) => p[0]) : [0];
  ok(r.ok && close(Math.max(...xs) - Math.min(...xs), 1, 1e-6), 'slab at 1e6: width 1 kept');
  ok(r.ok && r.tris.flat().every((p) => p.every((x) => Math.abs(x * 1e6 - Math.round(x * 1e6)) < 1e-3)), 'slab at 1e6: corners on the 1 µm grid');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log(s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
