#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-compare.mjs — Compare with a file (0.14 MW.147; compare.js): identical meshes, a cube against a cube 1 mm larger
 * (1 mm on the faces, √3 at the corners), a bored hole made bigger, a boss missing either way, an open mesh, alignment by
 * translation and by swapped axes, units, the verdict formula and the time on about 200,000 triangles.
 *   node tools/partcraft-test/test-compare.mjs [--big]      (--big: the 200,000 triangle timing)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const C = await import(DEV + 'compare.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const near = (a, b, e) => Math.abs(a - b) <= e;
const mesh = (s) => { const g = s.getMesh(); return { positions: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
const cube = (x, y, z, at = [0, 0, 0]) => M.Manifold.cube([x, y, z]).translate(at);
const cyl = (h, r, at, n = 64) => M.Manifold.cylinder(h, r, r, n).translate(at);
const plate = (d) => cube(60, 40, 5).subtract(cyl(9, d / 2, [15, 20, -2])).subtract(cyl(9, 3, [45, 20, -2]));

console.log('== the same shape');
{
  const a = mesh(plate(6)), r = C.compareMeshes(a, a, { view: true });
  ok(r.same && r.dist.maxAB < 1e-6 && r.dist.maxBA < 1e-6 && r.diff.volume === 0 && r.dist.over === 0, 'identical meshes: the same, distance 0');
  ok(r.a.closed && r.b.closed && near(r.a.volume, 60 * 40 * 5 - 2 * 5 * 32 * 9 * Math.sin(2 * Math.PI / 64), 0.01), 'volume of the plate: ' + r.a.volume.toFixed(4));
  ok(r.view.a.side.every((s) => s === 0), 'view: every piece within tolerance');
  ok(near(r.facetTolA, 3 * (1 - Math.cos(Math.PI / 64)), 4e-4), `facet tolerance ${r.facetTolA.toFixed(5)} for a Ø6 hole in 64 facets (true ${(3 * (1 - Math.cos(Math.PI / 64))).toFixed(5)})`);
  ok(C.compareMeshes(mesh(cube(10, 10, 10)), mesh(cube(10, 10, 10))).facetTolA === 0, 'a cube has no facet tolerance');
}

console.log('== a cube against a cube 1 mm larger all round');
{
  const a = mesh(cube(10, 10, 10)), b = mesh(cube(12, 12, 12, [-1, -1, -1])), r = C.compareMeshes(a, b);
  ok(near(r.dist.maxAB, 1, 1e-9), 'from the small cube: 1 mm (' + r.dist.maxAB + ')');
  ok(near(r.dist.maxBA, Math.sqrt(3), 1e-9), 'from the large cube: √3 at its corners (' + r.dist.maxBA + ')');
  ok(r.dist.onlyA.max === 0 && near(r.dist.onlyB.max, Math.sqrt(3), 1e-9) && r.perVertexA.every((d) => d < 0), 'the small one lies inside: material only in the other');
  ok(!r.same && near(r.diff.volume, 728, 1e-9) && near(r.dist.over, 1, 1e-12), 'not the same, volume +728, all of the surface beyond');
}

console.log('== a hole from 6 to 8 mm');
{
  const r = C.compareMeshes(mesh(plate(8)), mesh(plate(6)), { view: true });
  ok(!r.same && near(r.dist.maxAB, 1, 0.01) && near(r.dist.maxBA, 1, 0.01), `largest distance about 1 mm (${r.dist.maxAB.toFixed(4)}, ${r.dist.maxBA.toFixed(4)})`);
  ok(near(r.diff.volume, Math.PI * (16 - 9) * 5, 0.2), `volume difference ${r.diff.volume.toFixed(3)} ≈ the ring ${(Math.PI * 35).toFixed(3)}`);
  ok(near(r.dist.onlyB.max, 1, 0.01) && r.dist.onlyA.max === 0, 'the ring is material only in the other');
  const v = r.view.a;
  let wall = 0, colored = 0, elsewhere = 0;
  for (let t = 0; t < v.d.length; t++) {
    const c = [0, 1, 2].map((k) => (v.positions[t * 9 + k] + v.positions[t * 9 + 3 + k] + v.positions[t * 9 + 6 + k]) / 3), rr = Math.hypot(c[0] - 15, c[1] - 20);
    if (rr < 4.01 && c[2] > 0.1 && c[2] < 4.9) { wall++; if (v.side[t] === -1) colored++; } else if (rr > 5 && v.side[t]) elsewhere++;
  }
  ok(wall > 0 && colored === wall && elsewhere === 0, `view: the hole's wall is marked (${colored}/${wall}), nothing else`);
}

console.log('== a boss');
{
  const base = cube(60, 40, 5), boss = base.add(cyl(8, 6, [30, 20, 4]));
  const has = C.compareMeshes(mesh(boss), mesh(base)), lacks = C.compareMeshes(mesh(base), mesh(boss));
  ok(!has.same && near(has.dist.onlyA.max, 7, 0.01) && has.dist.onlyB.max === 0, 'the open part has the boss: only in the open part, 7 mm');
  ok(!lacks.same && near(lacks.dist.onlyB.max, 7, 0.01) && lacks.dist.onlyA.max === 0, 'the file has the boss: only in the other file, 7 mm');
}

console.log('== an open mesh');
{
  const a = mesh(cube(10, 10, 10)), open = { positions: a.positions, indices: a.indices.slice(0, -3) };
  const r = C.compareMeshes(a, open);
  ok(r.a.closed && !r.b.closed && r.b.volume === null && r.diff.volume === null && r.diff.centre === null, 'open: no volume, no centre');
  ok(r.dist.signedA === false && r.dist.signedB === true, 'against an open mesh inside / outside is not said');
}

console.log('== alignment');
{
  const L = mesh(cube(40, 10, 5).add(cube(8, 30, 5)).subtract(cyl(9, 2, [30, 5, -2])));
  const moved = C.moveMesh(L, { r: C.TURNS[0], t: [50, 0, 0] });
  ok(!C.compareMeshes(L, moved).same, 'moved 50 mm: not the same');
  const m = C.alignBySizeAndCentre(L, moved);
  ok(m && !m.turned && near(m.distance, 50, 1e-9) && near(m.t[0], -50, 1e-9) && C.compareMeshes(L, C.moveMesh(moved, m)).same, 'aligned by a 50 mm move: the same');
  ok(C.TURNS.length === 24 && new Set(C.TURNS.map(String)).size === 24, '24 turns');
  let good = 0;
  for (const r of C.TURNS) { const other = C.moveMesh(L, { r, t: [3, -7, 11] }), mm = C.alignBySizeAndCentre(L, other); if (mm && C.compareMeshes(L, C.moveMesh(other, mm)).same) good++; }
  ok(good === 24, `all 24 turns brought back (${good})`);
  ok(C.alignBySizeAndCentre(L, mesh(cube(41, 30, 5))) === null, 'other sizes: no move');
}

console.log('== units and the up axis');
{
  const a = mesh(cube(40, 20, 10));
  const inches = { positions: a.positions.map((v) => v / 25.4), indices: a.indices };
  const zFile = C.placeMesh(inches, 25.4, 'y');
  ok(C.compareMeshes(a, zFile).same, 'a file in inches read as inch: the same');
  const wrong = C.compareMeshes(a, C.placeMesh(inches, 1, 'y'));
  ok(!wrong.same && near(wrong.a.size[0] / wrong.b.size[0], 25.4, 1e-9), 'read as mm: not the same, sizes 25.4 apart');
  const t = C.placeMesh(a, 1, 'z');
  ok(near(C.compareMeshes(t, t).a.size[1], 10, 1e-12), 'Z-up file: its height becomes Y');
}

console.log('== the verdict: distances and volume');
{
  // a plate 0.04 mm thicker: every distance within 0.05, volume 40 mm³ more, area ≈ 2072 → 0.05 × area = 103.6: the same
  const a = mesh(cube(40, 25, 2)), b = mesh(cube(40, 25, 2.04));
  const r = C.compareMeshes(a, b);
  ok(r.same && Math.abs(r.diff.volume) <= 0.05 * Math.max(r.a.area, r.b.area), '0.04 mm thicker: the same within 0.05');
  ok(!C.compareMeshes(a, b, { tol: 0.03 }).same, 'not within 0.03');
}

if (process.argv.includes('--big')) {
  console.log('== about 200,000 triangles each');
  const s = mesh(M.Manifold.sphere(50, 632));
  const t0 = Date.now(), r = C.compareMeshes(s, C.moveMesh(s, { r: C.TURNS[0], t: [0.01, 0, 0] }), { view: true });
  ok(r.same, `${r.a.triangles} triangles against ${r.b.triangles}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
