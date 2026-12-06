#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-walls.mjs — 0.13 MW.36: PartCraft's copy of print-walls.js (wallThickness) on hand cases:
 * a plate of known thickness (value within 1e-6), a block with a 0.5 mm rib (one thin place, thinnest 0.5; limit 0.4 → none),
 * a block alone (thinnest 10), an open mesh (nothing measured), and the copies byte-identical to ModelCraft's.
 *   node tools/partcraft-test/test-print-walls.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(REPO, 'public_html/assets/apps');
const DEV = path.join(APPS, 'partcraft/dev/');
const W = await import(DEV + 'print-walls.js'), PR = await import(DEV + 'print3d.js');
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

function box(x0, y0, z0, x1, y1, z1) {   // 12 triangles, outward, CCW
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return f.map((t) => ({ p: t.map((i) => v[i]) }));
}
const mesh = (tris) => PR.weld(PR.meshFromTriangles(tris));

const plate = W.wallThickness(mesh(box(0, 0, 0, 40, 40, 2.5)), { min: 0.8 });
ok(Math.abs(plate.thinnest - 2.5) < 1e-6 && plate.regions.length === 0, `plate 2.5 mm thick: thinnest ${plate.thinnest}, no thin places`);
ok(plate.thin.length === 0 && !plate.decimated, 'plate: nothing thin, every face measured');

const alone = W.wallThickness(mesh(box(0, 0, 0, 40, 40, 10)), { min: 0.8 });
ok(Math.abs(alone.thinnest - 10) < 1e-6 || Math.abs(alone.thinnest - 40) < 1e-6 && false, `block alone: thinnest ${alone.thinnest} (10 mm)`);

// block 40 × 40 × 10 with a rib 0.5 thick, 10 tall on top (a union written as a closed L-section prism: block + rib as one shell)
const ribMesh = (t) => {
  const pr = [[0, 0], [40, 0], [40, 10], [20 + t / 2, 10], [20 + t / 2, 20], [20 - t / 2, 20], [20 - t / 2, 10], [0, 10]];   // profile in XZ, extruded along Y 0..40
  const tris = [], n = pr.length;
  const P = (i, y) => [pr[i][0], y, pr[i][1]];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tris.push({ p: [P(i, 0), P(j, 0), P(j, 40)] }, { p: [P(i, 0), P(j, 40), P(i, 40)] }); }
  // end caps: fan-free triangulation of the profile (it is a block plus a rib: two convex pieces)
  const cap = (y, flip) => {
    const q = [[0, 1, 2], [0, 2, 3], [0, 3, 6], [0, 6, 7], [3, 4, 5], [3, 5, 6]];   // ear pieces over the profile
    for (const [a, b, c] of q) tris.push({ p: (flip ? [c, b, a] : [a, b, c]).map((i) => P(i, y)) });
  };
  cap(0, true); cap(40, false); for (const t of tris) t.p.reverse();
  return mesh(tris);
};
const rib = ribMesh(0.5), rep = PR.printCheck(rib, {});
ok(rep.problems.length === 0, `rib mesh is closed and sound (problems: ${rep.problems.map((p) => p.kind).join(',') || 'none'})`);
const r1 = W.wallThickness(rib, { min: 0.8 });
ok(r1.regions.length === 2 && Math.abs(r1.thinnest - 0.5) < 1e-6, `rib 0.5, limit 0.8: ${r1.regions.length} thin places (one per rib face), thinnest ${r1.thinnest}`);
ok(r1.thin.length >= 2, `the rib's faces are the thin triangles (${r1.thin.length})`);
const r2 = W.wallThickness(rib, { min: 0.4 });
ok(r2.regions.length === 0 && Math.abs(r2.thinnest - 0.5) < 1e-6, 'limit 0.4: nothing thin, thinnest 0.5');
const r3 = W.wallThickness(ribMesh(1.0), { min: 0.8 });
let near = 0; for (const v of r3.values) if (v >= 0.8 && v < 1.2) near++;
ok(r3.regions.length === 0 && near >= 2, `rib 1.0, limit 0.8: not thin, ${near} triangles under 1.2 (orange)`);

const open = mesh(box(0, 0, 0, 10, 10, 10).slice(2));
const ro = W.wallThickness(open, { min: 0.8 });
ok(PR.printCheck(open, {}).problems.some((p) => p.kind === 'open') && ro.regions.length === 0, 'open mesh: the print check calls it open (the app skips the wall check), no thin place claimed');

for (const f of ['print-walls.js', 'print-geom.js', 'bvh.js']) ok(fs.readFileSync(path.join(APPS, 'modelcraft/dev', f)).equals(fs.readFileSync(path.join(DEV, f))), `${f}: PartCraft's copy is byte-identical`);
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
