#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fbx-mw.mjs — ORS5.2 (0.13, lane mw-fbx): PartCraft's FBX export (fbx-partcraft.js over cc-fbx). A part (a 20 x 10 x 5 mm block with
 * a hard edge cube-like and a round part) and an assembly (two placements of one part, one turned) are written and read back with
 * ModelCraft's own FBX reader: names, triangle count, bounding box (millimetres = the model's own numbers, Y up), the material,
 * normals (flat faces flat, hard edges split), shared geometry.
 *   node tools/partcraft-test/test-fbx-mw.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const PC = path.join(APPS, 'partcraft/dev'), MC = path.join(APPS, 'modelcraft/dev');
const imp = (d, f) => import(pathToFileURL(path.join(d, f)).href);
(await imp(MC, 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const { parseFbx } = await imp(MC, 'io/fbx-parse.js');
const { readFbxScene } = await imp(MC, 'io/fbx-import.js');
const { partFbx, assemblyFbx, withNormals } = await imp(PC, 'fbx-partcraft.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * (1 + Math.abs(b));

/** A block of w x h x d millimetres, Y up, 8 shared vertices, 12 triangles (no normals: as the built mesh). */
function block(w, h, d) {
  const positions = [];
  for (const y of [0, h]) for (const z of [0, d]) for (const x of [0, w]) positions.push(x, y, z);
  const v = (x, y, z) => y * 4 + z * 2 + x;
  const q = (a, b, c, e) => [a, b, c, a, c, e];
  const indices = [
    ...q(v(0, 0, 0), v(0, 0, 1), v(1, 0, 1), v(1, 0, 0)),   // bottom
    ...q(v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)),   // top
    ...q(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0), v(0, 1, 0)),   // z = 0
    ...q(v(0, 0, 1), v(0, 1, 1), v(1, 1, 1), v(1, 0, 1)),   // z = d
    ...q(v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1)),   // x = 0
    ...q(v(1, 0, 0), v(1, 0, 1), v(1, 1, 1), v(1, 1, 0)),   // x = w
  ];
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices) };
}
/** A flat-ish fan (a dome of 8 segments, all faces within 30 degrees of each other) to check smoothing. */
function dome() {
  const positions = [0, 1, 0], indices = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; positions.push(Math.cos(a), 0.8, Math.sin(a)); }
  for (let i = 0; i < 8; i++) indices.push(0, 1 + ((i + 1) % 8), 1 + i);
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices) };
}
const parse = async (bytes) => {
  const tree = parseFbx(bytes), sc = await readFbxScene(tree);
  const models = [...sc.objects.values()].filter((o) => o.type === 'Model'), geoms = [...sc.objects.values()].filter((o) => o.type === 'Geometry');
  const box = (list) => { const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18]; for (const V of list) for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], V[i + k]); hi[k] = Math.max(hi[k], V[i + k]); } return { lo, hi }; };
  const arr = (g, n) => g.node.children.find((c) => c.name === n)?.props[0];
  return { tree, sc, models, geoms, arr, box };
};

console.log('== normals');
{
  const b = withNormals(block(20, 10, 5));
  ok(b.positions.length / 3 === 24 && b.indices.length === 36, 'a block with hard edges: 24 vertices (8 corners split three ways), 12 triangles', String(b.positions.length / 3));
  let flat = true;
  for (let t = 0; t < 12; t++) { const n = [0, 1, 2].map((k) => b.normals.slice(b.indices[t * 3 + k] * 3, b.indices[t * 3 + k] * 3 + 3)); if (!(n[0].every((x, i) => near(x, n[1][i]) && near(x, n[2][i])))) flat = false; if (Math.abs(Math.hypot(...n[0]) - 1) > 1e-9) flat = false; }
  ok(flat, 'every face keeps one unit normal');
  const d = withNormals(dome());
  ok(d.positions.length / 3 === 9, 'a dome whose faces are within 30 degrees is smoothed: 9 vertices, not 24', String(d.positions.length / 3));
  ok(b.positions.every((x) => Math.abs(x) <= 0.02 + 1e-12), 'positions in metres (20 mm = 0.02 m)');
}
console.log('== a part');
{
  const mesh = block(20, 10, 5);
  const { bytes, report } = partFbx({ name: 'Bracket', material: { name: 'Steel' } }, { mesh }, { name: 'bracket' });
  const r = await parse(bytes);
  ok(r.tree.binary && r.tree.version === 7400, 'binary 7400');
  ok(report.triangles === 12 && report.meshes === 1 && report.nodes === 1 && report.materials === 1, 'report', JSON.stringify(report));
  ok(r.models.length === 1 && r.models[0].name === 'Bracket' && r.models[0].sub === 'Mesh', 'one named mesh node');
  ok(r.sc.settings.up === 1 && near(r.sc.settings.unit, 0.1), 'Y up; UnitScaleFactor 0.1 = millimetres');
  const V = r.arr(r.geoms[0], 'Vertices');
  const bx = r.box([V]);
  ok(bx.lo.join() === '0,0,0' && bx.hi.join() === '20,10,5', 'the numbers are the model\'s own millimetres: box 20 x 10 x 5', JSON.stringify(bx));
  ok(r.arr(r.geoms[0], 'PolygonVertexIndex').length === 36, '12 triangles');
  const mat = [...r.sc.objects.values()].find((o) => o.type === 'Material');
  ok(mat && mat.name === 'Steel', 'the part\'s material is named', mat && mat.name);
  const nl = r.geoms[0].node.children.find((c) => c.name === 'LayerElementNormal');
  ok(nl && nl.children.find((c) => c.name === 'Normals').props[0].length === 36 * 3, 'normals by polygon vertex');
  let threw = false; try { partFbx({}, {}, {}); } catch { threw = true; }
  ok(threw, 'a part with no solid is refused');
}
console.log('== an assembly');
{
  const a = { name: 'Frame', parts: { p1: { name: 'Bracket', part: { name: 'Bracket', material: { name: 'Steel' } } }, p2: { name: 'Plate' } }, instances: [{ id: 'i1', part: 'p1', name: 'Bracket 1' }, { id: 'i2', part: 'p1', name: 'Bracket 2' }, { id: 'i3', part: 'p2', name: 'Plate 1' }] };
  const builds = new Map([['p1', { mesh: block(20, 10, 5) }], ['p2', { mesh: block(100, 2, 50) }]]);
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const RY = (t) => [Math.cos(t), 0, -Math.sin(t), 0, 0, 1, 0, 0, Math.sin(t), 0, Math.cos(t), 0, 0, 0, 0, 1];
  const world = new Map([['i1', T(0, 0, 0)], ['i2', (() => { const m = RY(Math.PI / 2); m[12] = 100; m[13] = 0; m[14] = 0; return m; })()], ['i3', T(0, -2, 0)]]);
  const { bytes, report } = assemblyFbx(a, builds, world, { name: 'frame' });
  const r = await parse(bytes);
  ok(report.nodes === 4 && report.meshes === 2 && report.triangles === 24 && report.materials === 2, 'report: root + 3 placements, 2 geometries', JSON.stringify(report));
  ok(r.models.map((m) => m.name).join() === 'Frame,Bracket 1,Bracket 2,Plate 1', 'names and order', r.models.map((m) => m.name).join());
  ok(r.geoms.length === 2, 'a part used twice is one Geometry');
  const cons = r.tree.root.children.find((c) => c.name === 'Connections').children.filter((c) => c.props[0] === 'OO');
  const bracketGeom = r.geoms.find((g) => g.name === 'Bracket');
  ok(cons.filter((c) => String(c.props[1]) === bracketGeom.id).length === 2, 'both brackets connect to the one Geometry');
  const root = r.models[0];
  ok(r.models.slice(1).every((m) => m.parents[0] === root || m.parents.some((p) => p.id === root.id)), 'placements sit under the assembly node');
  // the turned bracket's node: translation 100 mm, rotation 90 degrees about Y (Y up kept)
  const m2 = r.models[2];
  const lt = m2.props['Lcl Translation'], lr = m2.props['Lcl Rotation'];
  ok(near(lt[0], 100, 1e-9) && near(lt[1], 0) && near(lt[2], 0), 'turned bracket: Lcl Translation 100, 0, 0 (mm)', JSON.stringify(lt));
  ok(near(Math.abs(lr[1]), 90, 1e-9), 'turned bracket: Lcl Rotation 90 degrees about Y', JSON.stringify(lr));
  const m3 = r.models[3].props['Lcl Translation'];
  ok(near(m3[1], -2), 'plate: Lcl Translation y -2 mm', JSON.stringify(m3));
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
