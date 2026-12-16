#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-cuts.mjs — MW.782: assembly cuts (asm-cuts.js, asm-cuts-read.js): volume before and after for each copy, the file, the
 * parts list mass and the STL mesh.   node tools/partcraft-test/test-asm-cuts.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const C = await import(DEV + 'asm-cuts.js'), B = await import(DEV + 'bom.js'), D = await import(DEV + 'asm-drawing.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const vol = (m) => {
  let v = 0;
  const Q = m.positions, J = m.indices;
  for (let t = 0; t < J.length; t += 3) {
    const a = J[t] * 3, b = J[t + 1] * 3, c = J[t + 2] * 3;
    v += (Q[a] * (Q[b + 1] * Q[c + 2] - Q[b + 2] * Q[c + 1]) + Q[a + 1] * (Q[b + 2] * Q[c] - Q[b] * Q[c + 2]) + Q[a + 2] * (Q[b] * Q[c + 1] - Q[b + 1] * Q[c])) / 6;
  }
  return v;
};

const plate = P.newPart('Plate');
{ const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(plate, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 }); }
const built = K.regenerate(plate, M);
const bb = built.stats.bbox, up = [1, 2].find((k) => near(bb.max[k] - bb.min[k], 5, 1e-6));   // the plate's thickness axis
const T = (v) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...v, 1];
const off = (h, x = 0) => { const v = [x, 0, 0]; v[up] = h; return v; };
const asm = A.newAssembly('Stack');
const a = A.insertPart(asm, plate);
const b = A.insertPart(asm, null, { pid: a.part, place: T(off(-5)) });   // under the first
const c = A.insertPart(asm, null, { pid: a.part, place: T(off(0, 100)) });   // beside it
asm.parts[a.part].material = { name: 'Steel', density: 7.85 };
const builds = new Map([[a.part, built]]);
const world = A.placeAll(asm, builds).world;

// the top face of the first plate, centre of it
const n = [0, 0, 0]; n[up] = 1;
const o = [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2); o[up] = bb.max[up];
const face = { inst: a.id, plane: { kind: 'fixed', o, n } };
const cut = { id: 'c' + asm.seq++, name: 'Cut1', face, at: o, shape: 'round', d: 6, depth: null, parts: [] };
const run = C.createCutter(M);
const F = C.cutFrame(asm, builds, world, cut), reach = C.reachOf(asm, builds, world, [F[12], F[13], F[14]]);
const met = asm.instances.filter((i) => C.meets(M, built.mesh, { cut, matrix: (() => { const inv = A.rigidInverse(world.get(i.id)); const out = []; for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) out[col * 4 + row] = [0, 1, 2, 3].reduce((s, k) => s + inv[k * 4 + row] * F[col * 4 + k], 0); return out; })() }, reach)).map((i) => i.id);
ok(met.join() === [a.id, b.id].join(), 'the tool meets the two stacked plates only: ' + met);
cut.parts = met;
asm.cuts = [cut];

const hole = (d, h) => Math.PI * d * d / 4 * h;
const before = vol(built.mesh);
let r = run(asm, builds, world);
for (const i of [a, b]) ok(r.builds.has(i.id) && near(before - vol(r.builds.get(i.id).mesh), hole(6, 5), 0.1), `${i.name}: a 6 mm hole right through (${before - vol(r.builds.get(i.id)?.mesh || built.mesh)})`);
ok(!r.builds.has(c.id), 'the third copy is untouched');
ok(near(vol(built.mesh), before, 1e-9) && asm.parts[a.part].part.features.length === 2, 'the part is untouched');
ok(!r.problems.length, 'no problems');

cut.d = 10; r = run(asm, builds, world);
ok(near(before - vol(r.builds.get(a.id).mesh), hole(10, 5), 0.2), 'diameter edited to 10');
cut.d = 6; cut.depth = 2; r = run(asm, builds, world);
ok(near(r.removed.get(a.id), hole(6, 2), 0.05) && !r.builds.has(b.id), '2 mm deep: only the top plate');
cut.depth = null;
Object.assign(cut, { shape: 'slot', length: 12, width: 4, angle: 30 }); r = run(asm, builds, world);
ok(near(r.removed.get(a.id), (8 * 4 + Math.PI * 4) * 5, 0.1), 'slot 12 × 4: ' + r.removed.get(a.id));
Object.assign(cut, { shape: 'rect', length: 8, width: 3 }); r = run(asm, builds, world);
ok(near(r.removed.get(a.id), 120, 1e-3), 'rectangle 8 × 3: ' + r.removed.get(a.id));
Object.assign(cut, { shape: 'round', d: 6 }); r = run(asm, builds, world);

// the file
const json = A.toJSON(asm), back = A.readAssembly(json);
ok(JSON.parse(json).version === 29 && back.cuts?.length === 1 && back.cuts[0].parts.length === 2 && back.cuts[0].d === 6, 'saved and read back');
ok(back.seq > +back.cuts[0].id.slice(1), 'ids go on past the cut');
ok(run(back, builds, A.placeAll(back, builds).world).removed.size === 2, 'the cut is there after reopening');
// a face picked by clicking names a feature of the part, not a fixed plane: it must be read back too (Undo and reopen read the file)
const picked = JSON.parse(json); picked.cuts[0].face.plane = { kind: 'face', feature: plate.features[1].id, face: 'end' };
ok(A.readAssembly(picked).cuts?.length === 1, 'a cut on a picked face is read back');
const plain = A.readAssembly(json); delete plain.cuts;
ok(JSON.parse(A.toJSON(plain)).version < 29 && !('cuts' in JSON.parse(A.toJSON(plain))), 'without a cut the file is as before');

// parts list mass, STL mesh, a removed copy
r = run(asm, builds, world);
builds.cutRemoved = r.removed;
const row = B.bomRows(asm, builds)[0];
ok(near(row.massTotal, B.massOf(3 * built.stats.volume - r.removed.get(a.id) - r.removed.get(b.id), 7.85), 1e-9), 'parts list mass is the cut mass: ' + row.massTotal);
const stl = D.assemblyMesh(asm.instances.map((i) => ({ mesh: (r.builds.get(i.id) || built).mesh, matrix: world.get(i.id) })));
ok(near(vol(stl), 3 * before - 2 * hole(6, 5), 0.3), 'the STL mesh holds the holes: ' + vol(stl));

// the clash check looks at the cut copies: a 4 mm pin through the hole clashes with the whole plates only
{
  const pin = P.newPart('Pin');
  const sk = S.newSketch(); S.addCircle(sk, [20, 15], 2);
  const s = P.addFeature(pin, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(pin, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10 });
  const pn = A.insertPart(asm, pin, { place: T(off(-5)) });
  const bs = new Map([...builds, [pn.part, K.regenerate(pin, M)]]), w = A.placeAll(asm, bs).world;
  const cutOnes = run(asm, bs, w).builds;
  const clashes = (opts) => A.interference(asm, bs, w, M, opts).filter((x) => JSON.stringify(x).includes(`"${pn.id}"`)).length;
  ok(clashes({}) === 2 && clashes({ cut: cutOnes }) === 0, `the pin clashes with the whole plates, not the cut ones (${clashes({})}, ${clashes({ cut: cutOnes })})`);
  A.removeInstance(asm, pn.id);
}

// an open mesh is refused, a cut that leaves nothing is refused
const open = { ...built, mesh: { positions: built.mesh.positions, indices: built.mesh.indices.slice(3) } };
ok(run(asm, new Map([[a.part, open]]), world).problems.some((p) => p.code === 'open'), 'an open mesh is refused');
cut.d = 200; ok(run(asm, builds, world).problems.some((p) => p.code === 'empty'), 'nothing left is refused'); cut.d = 6;

A.removeInstance(asm, b.id);
ok(asm.cuts[0].parts.join() === a.id, 'a removed copy leaves the cut');
A.removeInstance(asm, a.id);
ok(!asm.cuts, 'removing the faced copy removes the cut');

console.log(`asm cuts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
