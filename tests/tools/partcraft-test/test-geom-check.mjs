#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-geom-check.mjs — 0.14 MW.228: geom-check.js (Check geometry) on made meshes; also writes the STL fixtures of the browser run
 * (fixtures/gc-*.stl). Cases: a clean box and a box with a boss; two cubes through each other; a loose small shell; a box with a
 * triangle missing and one flipped (read as a file: repaired, the report kept); an open box (a side missing: the rim); an OPEN mesh
 * and a flipped face fed straight in; a fold; a sliver; an inside-out shell; timing of the quick part on 500 000 triangles.
 *   node tools/partcraft-test/test-geom-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const G = await import(DEV + 'geom-check.js');
const MI = await import(DEV + 'meshimport.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

// a box as 12 triangles, outward, corners x0..x1 etc.
function box(x0, y0, z0, x1, y1, z1) {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return f.map((t) => t.map((i) => c[i]));
}
const mesh = (tris) => { const P = new Float64Array(tris.length * 9), I = new Uint32Array(tris.length * 3); tris.forEach((t, i) => t.forEach((p, k) => { P.set(p, i * 9 + k * 3); I[i * 3 + k] = i * 3 + k; })); return { positions: P, indices: I }; };
const kinds = (r) => Object.fromEntries(r.faults.map((f) => [f.kind, f.count]));
const stl = (tris) => { const b = Buffer.alloc(84 + 50 * tris.length); b.write('gc fixture', 0); b.writeUInt32LE(tris.length, 80); tris.forEach((t, i) => { const o = 84 + 50 * i; for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) b.writeFloatLE(t[j][a], o + 12 + 12 * j + 4 * a); }); return b; };
const FX = path.join(HERE, 'fixtures');
const save = (n, tris) => fs.writeFileSync(path.join(FX, n), stl(tris));

// 1 clean box, 10 × 20 × 30
let r = G.checkBody(mesh(box(0, 0, 0, 10, 20, 30)));
ok(r.closed && r.faults.length === 0 && near(r.volume, 6000), 'clean box: closed, no faults, volume 6000 (' + r.volume + ')');
// the same with shared points (indexed)
{ const P = [0, 0, 0, 10, 0, 0, 10, 20, 0, 0, 20, 0, 0, 0, 30, 10, 0, 30, 10, 20, 30, 0, 20, 30], I = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  r = G.checkBody({ positions: Float64Array.from(P), indices: Uint32Array.from(I) }, { welded: true });
  ok(r.closed && !r.faults.length && near(r.volume, 6000), 'indexed box (welded: true) clean'); }

// 2 two cubes through each other as one shell: cube A 0..10, cube B 5..15 (offset in all axes), faces of both in one mesh
const cross = [...box(0, 0, 0, 10, 10, 10), ...box(5, 5, 5, 15, 15, 15)];
r = G.checkBody(mesh(cross));
ok(kinds(r).selfcross > 0 && r.faults.find((f) => f.kind === 'selfcross').tris.length > 0, 'two cubes through each other: crossing faces ' + kinds(r).selfcross);
ok(kinds(r).loose === 1, 'those two cubes are two pieces: loose 1 (they are not joined by an edge)');
save('gc-crossing-cubes.stl', cross);

// 3 a loose small shell inside a box
const loose = [...box(0, 0, 0, 20, 20, 20), ...box(8, 8, 8, 10, 10, 10)];
r = G.checkBody(mesh(loose));
ok(kinds(r).loose === 1 && !kinds(r).selfcross, 'loose small shell: loose 1, no crossing (' + JSON.stringify(kinds(r)) + ')');
ok(near(r.volume, 8000 + 8) , 'volume adds the small shell (' + r.volume + '): a shell inside a solid reads as inverted only when turned in');
save('gc-loose-shell.stl', loose);

// 4 box with a triangle removed and one flipped: as a file it is repaired and the report is kept
const damaged = box(0, 0, 0, 10, 10, 10).slice(); damaged.splice(3, 1); damaged[7] = [damaged[7][0], damaged[7][2], damaged[7][1]];
save('gc-hole-flip.stl', damaged);
{
  const rd = await MI.readMeshFile(new Uint8Array(fs.readFileSync(path.join(FX, 'gc-hole-flip.stl'))), 'gc-hole-flip.stl');
  const fixed = MI.repairMesh(rd);
  ok(fixed.report.closed && fixed.report.holesFilled === 1 && fixed.report.flipped === 1, 'file with a hole and a flipped face opens closed: holes filled 1, flipped 1 (' + JSON.stringify([fixed.report.holesFilled, fixed.report.flipped]) + ')');
  r = G.checkBody(fixed, { welded: true });
  ok(r.closed && !r.faults.length && near(r.volume, 1000), 'and checks clean after the repair, volume 1000 (' + r.volume + ')');
  const direct = G.checkBody(mesh(damaged));
  ok(!direct.closed && kinds(direct).open === 3 && kinds(direct).flipped > 0, 'the same mesh fed straight in: open + flipped reported (' + JSON.stringify(kinds(direct)) + ')');
  ok(direct.faults.find((f) => f.kind === 'open').loops.length === 1, 'one rim (loop) around the missing triangle');
}

// 5 a box that cannot be closed. One whole flat side missing is filled by the repair (a flat rim is a hole it closes), so two sides
// that meet are left out: the rim bends and is too wide to fill
const openBox = box(0, 0, 0, 10, 10, 10).filter((t, i) => i > 1 && i !== 4 && i !== 5);   // bottom and front gone
save('gc-open-box.stl', openBox);
{
  const rd = await MI.readMeshFile(new Uint8Array(fs.readFileSync(path.join(FX, 'gc-open-box.stl'))), 'gc-open-box.stl');
  const fixed = MI.repairMesh(rd);
  ok(!fixed.report.closed, 'open box stays open after repair (holes left ' + fixed.report.holesLeft + ', filled ' + fixed.report.holesFilled + ')');
  r = G.checkBody(fixed, { welded: true });
  const o = r.faults.find((f) => f.kind === 'open');
  ok(o && o.loops.length === 1 && near(o.loops[0].length, 60, 1e-4) && o.loops[0].edges.length === o.loops[0].count, 'its opening: one rim 60 long, edges to paint ' + (o && o.loops[0].length));
}

// 6 an open mesh and a flipped face fed to checkBody (the app cannot hold such a body)
{ const flip = box(0, 0, 0, 10, 10, 10); flip[2] = [flip[2][0], flip[2][2], flip[2][1]];
  r = G.checkBody(mesh(flip)); ok(r.closed && kinds(r).flipped > 0 && r.volume === null, 'flipped face: reported, closed but no volume claimed (' + JSON.stringify(kinds(r)) + ')');
  const allFlip = box(0, 0, 0, 10, 10, 10).map((t) => [t[0], t[2], t[1]]);
  r = G.checkBody(mesh(allFlip)); ok(kinds(r).inverted === 1, 'a box turned inside out: inverted 1'); }

// 7 non-manifold: a fin of a third face on an edge
{ const t = box(0, 0, 0, 10, 10, 10); t.push([[0, 0, 0], [10, 0, 0], [5, -5, -5]]);
  r = G.checkBody(mesh(t)); ok(kinds(r).nonmanifold >= 1, 'a face added on a shared edge: nonmanifold ' + kinds(r).nonmanifold); }

// 8 sliver and folded faces
{ const t = box(0, 0, 0, 10, 10, 10); t.push([[20, 0, 0], [30, 0, 0], [25, 0, 0]]);
  r = G.checkBody(mesh(t), { minSize: 0.01 }); ok(kinds(r).sliver === 1 && r.faults.find((f) => f.kind === 'sliver').worst === 0, 'a face of no area: sliver 1');
  // a fold: two triangles sharing an edge, laid back on each other
  const fold = mesh([[[0, 0, 0], [10, 0, 0], [0, 10, 0]], [[10, 0, 0], [0, 0, 0], [0, 10, 0.05]]]);
  r = G.checkBody(fold); ok(kinds(r).fold === 1, 'faces folded back on a neighbour (under 1°): fold 1 (' + JSON.stringify(kinds(r)) + ')'); }

// 9 box with a boss (a clean body with a feature): volume right
{ const b = [...box(0, 0, 0, 20, 20, 10)]; // not welded to a boss at the top: build as one shell with a real union is out of scope here
  r = G.checkBody(mesh(b)); ok(near(r.volume, 4000), 'plain block volume 4000'); }

// 10 timing of the quick part on 500 000 triangles (an indexed grid-shaped closed surface: a torus-like sheet closed by wrapping)
{ const n = 500, m = 500, nv = n * m, P = new Float64Array(nv * 3), I = new Uint32Array(n * m * 6);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const u = i / n * 2 * Math.PI, v = j / m * 2 * Math.PI, R = 10 + 3 * Math.cos(v); P.set([R * Math.cos(u), R * Math.sin(u), 3 * Math.sin(v)], (i * m + j) * 3); }
  let k = 0; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = ((i + 1) % n) * m + j, c = ((i + 1) % n) * m + (j + 1) % m, d = i * m + (j + 1) % m; I.set([a, b, c, a, c, d], k); k += 6; }
  const body = { positions: P, indices: I };
  G.checkBody({ positions: P.subarray(0, 300), indices: Uint32Array.of(0, 1, 2) }, { quick: true, welded: true });
  const t0 = performance.now(); r = G.checkBody(body, { quick: true, welded: true }); const ms = performance.now() - t0;
  console.log('     quick part, ' + I.length / 3 + ' triangles: ' + ms.toFixed(0) + ' ms (limit set in geom-check.js: ' + G.QUICK_MAX_TRIS + ' triangles)');
  ok(r.closed && !r.faults.length, 'the 500 000 triangle torus is closed and clean');
  ok(ms < 5000, 'quick part finishes (' + ms.toFixed(0) + ' ms)');
}


// 11. (0.16 MW.1141) groupByTag: every triangle of a fault is counted by its tag, not only the first LIST_MAX
{
  const n = 2600, P = new Float64Array(n * 9), I = new Uint32Array(n * 3);
  for (let i = 0; i < n; i++) { P.set([i * 10, 0, 0, i * 10 + 1e-5, 0, 0, i * 10, 1e-5, 0], i * 9); I.set([i * 3, i * 3 + 1, i * 3 + 2], i * 3); }
  const r = G.checkBody({ positions: P, indices: I }, { quick: false, welded: true, minSize: 0.01 });
  const sl = r.faults.find((f) => f.kind === 'sliver');
  ok(sl && sl.count === n && sl.tris.length === G.LIST_MAX, 'sliver: count ' + (sl && sl.count) + ' listed ' + (sl && sl.tris.length) + ' (LIST_MAX unchanged)');
  const groups = G.groupByTag(sl, (t) => (t % 4 === 3 ? -1 : t % 4));
  ok(groups.length === 4 && groups.reduce((a, g) => a + g.count, 0) === n, 'groups count every triangle: ' + groups.map((g) => g.tag + ':' + g.count).join(' '));
  ok(groups[groups.length - 1].tag === null && groups[groups.length - 1].count === n / 4, 'untagged triangles are one group, last');
  ok(groups.every((g) => g.tris.length <= G.LIST_MAX) && groups.every((g) => g.tris.every((t) => (g.tag === null ? t % 4 === 3 : t % 4 === g.tag))), 'each group lists only its own triangles');
  ok(!('allTris' in JSON.parse(JSON.stringify(sl))), 'the full set is not part of the plain fault');
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
