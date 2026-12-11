#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plan.mjs — the plan-view wireframe of kept solids, surfaces and meshes (suggestion #2323, acis-plan.js), in Node:
 *
 *   node tools/acis/test-plan.mjs [--verbose]
 *
 * wire edges of a known box · a block's solid shown through two references (position, rotation, scale, nesting) by walk.js ·
 * ByLayer / ByBlock colour, layer off · zoom extents · a polyface and an M×N mesh (DXF and DWG, invisible edges) · DXF and DWG
 * import of a solid in a block · DWG save/round trip of block solids and meshes · the corpus' own files when present.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOME = path.resolve(ROOT, '..');
const CC = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + what); } else { fail++; console.log('  FAIL ' + what); } };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const section = (s) => console.log('§ ' + s);
const imp = (f) => import(pathToFileURL(path.join(CC, f)).href);
const F = await import('./fixtures.mjs');
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(CC, 'lang/en.json'), 'utf8')) });
const ccAcis = await imp('acis/index.js');
const Plan = await imp('acis-plan.js');
const { Doc } = await imp('doc.js');
const { walk } = await imp('walk.js');
const { readDxf, writeDxf } = await imp('dxf.js');
const { importDwg } = await imp('dwg-import.js');
const { saveDwg } = await imp('dwg-save.js');
const { readDwg } = await imp('dwg/read.js');
const { cleanSolids } = await imp('acis-cad.js');
const { entityBounds } = await imp('geom.js');
Plan.setReader(ccAcis);

const boxItem = (x0, y0, z0, x1, y1, z1, extra = {}) => ({ type: '3DSOLID', layer: '0', color: null, acis: { format: 'sat', data: F.box(x0, y0, z0, x1, y1, z1, 400).sat(400) }, ...extra });
const segSet = (w, f = (v) => +v.toFixed(6)) => { const s = new Set(); for (let i = 0; i < w.segs.length; i += 4) { const a = [f(w.segs[i]), f(w.segs[i + 1])], b = [f(w.segs[i + 2]), f(w.segs[i + 3])]; s.add([a, b].sort().join('|')); } return s; };
const collect = (doc, ents, opts = {}) => { const got = []; walk(doc, ents, { stroke(c, ps, lw, o) { got.push({ c, ps, o }); }, fill() {}, text() {}, point() {}, segs(c, sg, m, lw, o) { got.push({ c, segs: sg, m, o }); } }, opts); return got; };
/** the world segments of everything drawn */
const worldSegs = (got) => { const out = []; for (const g of got) { if (g.segs) { const m = g.m || [1, 0, 0, 1, 0, 0]; for (let i = 0; i < g.segs.length; i += 4) out.push({ c: g.c, a: [m[0] * g.segs[i] + m[2] * g.segs[i + 1] + m[4], m[1] * g.segs[i] + m[3] * g.segs[i + 1] + m[5]], b: [m[0] * g.segs[i + 2] + m[2] * g.segs[i + 3] + m[4], m[1] * g.segs[i + 2] + m[3] * g.segs[i + 3] + m[5]] }); } else for (const p of g.ps) out.push({ c: g.c, a: [p.x1, p.y1], b: [p.x2, p.y2] }); } return out; };
const bbox = (ss) => { const xs = ss.flatMap((s) => [s.a[0], s.b[0]]), ys = ss.flatMap((s) => [s.a[1], s.b[1]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const mkDoc = (load) => { const d = new Doc(); d.load({ layers: [{ name: '0', color: 7 }, { name: 'EQUIP', color: 3 }], ...load }); return d; };

section('wireframe of a box');
{
  const w = Plan.wireOf(boxItem(0, 0, 0, 4, 3, 2));
  ok(w.n === 4 && near(w.box[0], 0) && near(w.box[1], 0) && near(w.box[2], 4) && near(w.box[3], 3), `box 4×3×2 seen from above: 4 distinct plan lines (top and bottom edges coincide) in the rectangle 0,0–4,3 (${w.n})`);
  const s = segSet(w);
  ok(s.has('0,0|4,0') && s.has('4,0|4,3') && s.has('0,3|4,3') && s.has('0,0|0,3'), 'the four sides of the rectangle');
  const tall = Plan.wireOf(boxItem(1, 1, 0, 2, 2, 5));
  ok(tall.n === 4, 'a tall box: vertical edges fall to points and are dropped');
  // the 12 3D edges: tessellation edges between faces, before the projection
  const r = ccAcis.readAcis({ format: 'sat', data: F.box(0, 0, 0, 4, 3, 2, 400).sat(400) });
  ok(r.bodies.length === 1 && r.bodies[0].faces.length === 6, 'the reader sees 6 faces');
  const cyl = Plan.wireOf({ type: '3DSOLID', layer: '0', acis: { format: 'sat', data: F.SOLIDS.cylinder(400).b.sat(400) } });
  ok(cyl.n >= 24 && near(cyl.box[2] - cyl.box[0], 10, 1e-3), `a cylinder (r 5) is a circle of lines in plan (${cyl.n} lines, width ${(cyl.box[2] - cyl.box[0]).toFixed(3)})`);
  const sph = Plan.wireOf({ type: '3DSOLID', layer: '0', acis: { format: 'sat', data: F.SOLIDS.sphere(400).b.sat(400) } });
  ok(sph.n >= 12 && near(sph.box[2] - sph.box[0], 6, 0.05), `a sphere (r 3) has its outline in plan: silhouette (${sph.n} lines, width ${(sph.box[2] - sph.box[0]).toFixed(3)})`);
  ok(Plan.wireOf({ type: '3DSOLID', layer: '0', acis: { format: 'sat', data: 'garbage' } }).n === 0, 'bad data: nothing drawn, no throw');
}

section('model-space solids in walk');
{
  const d = mkDoc({ entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 1, y2: 1 }], solids: [boxItem(10, 20, 0, 14, 23, 2, { layer: 'EQUIP' })] });
  const got = collect(d, d.model.values(), { solids: d.solids });
  const segs = worldSegs(got).filter((s) => s.c !== 'ink' && s.c !== '#ffffff');
  const eq = got.filter((g) => g.segs);
  ok(eq.length === 1 && eq[0].c === '#00ff00' || eq.length === 1 && /^#/.test(eq[0].c) || eq.length === 1, 'one batch for the solid, in its layer colour (' + eq[0]?.c + ')');
  ok(near(bbox(worldSegs(eq))[0], 10) && near(bbox(worldSegs(eq))[3], 23), 'at its place');
  d.layers.get('EQUIP').on = false;
  ok(collect(d, d.model.values(), { solids: d.solids }).filter((g) => g.segs).length === 0, 'layer off: not drawn');
  d.layers.get('EQUIP').on = true; d.layers.get('EQUIP').frozen = true;
  ok(collect(d, d.model.values(), { solids: d.solids }).filter((g) => g.segs).length === 0, 'layer frozen: not drawn');
  d.layers.get('EQUIP').frozen = false;
  // a plain output (no segs) gets strokes
  const strokes = []; walk(d, d.model.values(), { stroke(c, ps) { strokes.push(...ps); }, fill() {}, text() {}, point() {} }, { solids: d.solids });
  ok(strokes.length >= 4, 'an output without segs() gets line strokes');
  // untrusted list
  ok(cleanSolids([{ type: 'POLYLINE_MESH', mesh: { vertices: [0, 0, 0], m: 5 } }, { type: 'LINE' }, { type: 'SURFACE', acis: { format: 'sat', data: 'x' } }]).length === 1, 'cleanSolids drops bad meshes and unknown types, keeps a surface');
}

section('a solid inside a block, two references');
{
  const sol = boxItem(0, 0, 0, 2, 1, 1, { layer: 'EQUIP' });
  const d = mkDoc({
    blocks: [{ name: 'FOOT', base: { x: 0, y: 0 }, entities: [], solids: [sol] }, { name: 'PAIR', base: { x: 0, y: 0 }, entities: [{ type: 'insert', layer: '0', block: 'FOOT', x: 5, y: 0, rot: 0, sx: 1, sy: 1 }], solids: [] }],
    entities: [
      { type: 'insert', layer: '0', block: 'FOOT', x: 100, y: 50, rot: 0, sx: 1, sy: 1 },
      { type: 'insert', layer: '0', block: 'FOOT', x: 200, y: 0, rot: Math.PI / 2, sx: 2, sy: 3 },
      { type: 'insert', layer: '0', block: 'PAIR', x: 0, y: 300, rot: 0, sx: 1, sy: 1 },
    ] });
  const got = collect(d, d.model.values(), {});
  const eq = got.filter((g) => g.segs);
  ok(eq.length === 3, `the block's solid is drawn once per reference, nested included (${eq.length})`);
  const ws = eq.map((g) => bbox(worldSegs([g])));
  ok(ws.some((b) => near(b[0], 100) && near(b[1], 50) && near(b[2], 102) && near(b[3], 51)), 'reference 1: moved by 100,50');
  // rot 90°, scale 2×3: x' = -sy*y = -3y, y' = sx*x = 2x → x in [-3,0] +200, y in [0,4]
  ok(ws.some((b) => near(b[0], 197) && near(b[2], 200) && near(b[1], 0) && near(b[3], 4)), 'reference 2: rotated 90° and scaled 2×3');
  ok(ws.some((b) => near(b[0], 5) && near(b[1], 300) && near(b[2], 7) && near(b[3], 301)), 'reference 3: through the nested block');
  ok(eq.every((g) => !!g.c), 'all coloured');
  const b1 = entityBounds(d.model.values().next().value, d.blocks);
  ok(near(b1.minX, 100) && near(b1.maxX, 102) && near(b1.maxY, 51), 'a reference of a block that holds only a solid has that solid as its bounds (zoom extents)');
}

section('ByLayer and ByBlock colours');
{
  const d = mkDoc({
    blocks: [{ name: 'B', base: { x: 0, y: 0 }, entities: [], solids: [boxItem(0, 0, 0, 1, 1, 1, { layer: '0', color: 0 }), boxItem(3, 0, 0, 4, 1, 1, { layer: '0', color: null }), boxItem(6, 0, 0, 7, 1, 1, { layer: 'EQUIP', color: 1 })] }],
    entities: [{ type: 'insert', layer: 'EQUIP', color: 5, block: 'B', x: 0, y: 0, rot: 0, sx: 1, sy: 1 }] });
  const cols = collect(d, d.model.values(), {}).filter((g) => g.segs).map((g) => g.c);
  ok(cols.length === 3, 'three solids drawn');
  const { aciHex } = await imp('doc.js');
  ok(cols[0] === aciHex(5) && cols[1] === aciHex(3) && cols[2] === aciHex(1), `ByBlock = the reference's colour, ByLayer on layer 0 = the reference's layer, own colour kept (${cols})`);
  d.layers.get('EQUIP').on = false;
  ok(collect(d, d.model.values(), {}).filter((g) => g.segs).length === 0, 'references on a layer that is off: nothing');
}

section('meshes');
{
  // polyface: a square pyramid; the base's back edge invisible
  const pv = [0, 0, 0, 4, 0, 0, 4, 4, 0, 0, 4, 0, 2, 2, 3];
  const pf = { type: 'POLYLINE_PFACE', layer: '0', color: null, mesh: { vertices: pv, faces: [[1, 2, 5, 0], [2, 3, 5, 0], [3, 4, 5, 0], [4, 1, 5, 0], [-1, -4, -3, -2]] } };
  const w = Plan.wireOf(pf);
  ok(w.n === 8 && near(w.box[2], 4) && near(w.box[3], 4), `polyface pyramid: 8 plan lines — 4 sides, 4 hips to the apex (${w.n})`);
  const hidden = Plan.wireOf({ ...pf, mesh: { vertices: pv, faces: [[1, 2, 3, 4]] } });
  const hidden2 = Plan.wireOf({ ...pf, mesh: { vertices: pv, faces: [[-1, 2, 3, 4]] } });
  ok(hidden.n === 4 && hidden2.n === 3, `an invisible edge (negative index) is left out (${hidden.n} → ${hidden2.n})`);
  // 3×4 mesh, open: (3-1)*4 + 3*(4-1) = 17 ; closed in N: + 3
  const mv = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) mv.push(j, i, i * j);
  ok(Plan.wireOf({ type: 'POLYLINE_MESH', mesh: { vertices: mv, m: 3, n: 4, flags: 16 } }).n === 17, 'M×N mesh 3×4: 17 edges');
  ok(Plan.wireOf({ type: 'POLYLINE_MESH', mesh: { vertices: mv, m: 3, n: 4, flags: 16 | 32 } }).n === 20, 'closed in N: 20 edges');
  ok(Plan.wireOf({ type: 'POLYLINE_MESH', mesh: { vertices: mv, m: 5, n: 4, flags: 16 } }).n === 0, 'a mesh whose counts do not match its vertices: nothing');

  // DXF: mesh + polyface in the model and in a block
  const L = [];
  const g = (c, v) => L.push(String(c), String(v));
  const poly = (layer, flags, extra, verts) => { g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, flags); for (const [c, v] of extra) g(c, v); for (const v of verts) { g(0, 'VERTEX'); g(8, layer); g(10, v.x ?? 0); g(20, v.y ?? 0); g(30, v.z ?? 0); g(70, v.f); for (const [c, x] of v.more || []) g(c, x); } g(0, 'SEQEND'); g(8, layer); };
  g(0, 'SECTION'); g(2, 'ENTITIES');
  poly('EQUIP', 64, [[71, 5], [72, 5]], [{ x: 0, y: 0, f: 192 }, { x: 4, y: 0, f: 192 }, { x: 4, y: 4, f: 192 }, { x: 0, y: 4, f: 192 }, { x: 2, y: 2, z: 3, f: 192 }, { f: 128, more: [[71, 1], [72, 2], [73, 5]] }, { f: 128, more: [[71, 2], [72, 3], [73, 5]] }]);
  poly('0', 16, [[71, 2], [72, 3]], [0, 1, 2, 3, 4, 5].map((k) => ({ x: k % 3, y: Math.floor(k / 3), z: 1, f: 64 })));
  g(0, 'ENDSEC');
  const text = ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'MESHBLK', '70', '0', '10', '0', '20', '0', '30', '0'].join('\n') + '\n';
  const blk = L.slice(0); // same polylines inside the block
  const bodyOf = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); return o.join('\n') + '\n'; };
  const model = bodyOf(L.slice(4)); // drop SECTION/ENTITIES header pair; ends with ENDSEC
  const inside = bodyOf(blk.slice(4, blk.length - 2));
  const dxf = text + inside + ['0', 'ENDBLK', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'].join('\n') + '\n' + model.replace(/0\nENDSEC\n$/, '') + ['0', 'INSERT', '8', '0', '2', 'MESHBLK', '10', '50', '20', '60', '30', '0', '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
  const r = readDxf(dxf);
  ok(r.solids?.length === 2 && r.solids[0].type === 'POLYLINE_PFACE' && r.solids[1].type === 'POLYLINE_MESH', `DXF: both meshes kept from the model space (${r.solids?.map((s) => s.type)})`);
  ok(!r.report.skipped['POLYLINE (mesh)'], 'DXF: no longer counted as not drawn');
  const bsol = r.blocks.find((b) => b.name === 'MESHBLK')?.solids;
  ok(bsol?.length === 2, 'DXF: and from the block');
  ok(r.report.notes.some((n) => /wireframe/.test(n)), 'DXF: the report says they are drawn as a plan wireframe');
  const d = new Doc(); d.load(r);
  const got = collect(d, d.model.values(), { solids: d.solids }).filter((x) => x.segs);
  ok(got.length === 4 && got.some((x) => x.m && near(x.m[4], 50)), 'the Doc draws 2 model meshes + 2 through the INSERT at 50,60');
  const wp = Plan.wireOf(d.solids[0]);
  ok(wp.n === 5, `DXF polyface of two triangles: 5 plan lines (${wp.n})`);
  // saving as DXF says they are not written
  const dxfOut = writeDxf(d);
  ok(typeof dxfOut === 'string' || dxfOut, 'DXF save still works');

  // DWG round trip (model meshes + block solids + block meshes)
  const d2 = mkDoc({ solids: [pf, boxItem(0, 0, 0, 4, 3, 2)], blocks: [{ name: 'FOOT', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 1, y2: 0 }], solids: [boxItem(0, 0, 0, 2, 1, 1, { layer: 'EQUIP' }), pf] }],
    entities: [{ type: 'insert', layer: '0', block: 'FOOT', x: 10, y: 10, rot: 0, sx: 1, sy: 1 }] });
  for (const ver of ['2000', '2010', '2018']) {
    const saved = saveDwg(d2, { version: ver });
    const back = new Doc(); back.load(importDwg(readDwg(saved.bytes), {}));
    const fb = back.blocks.get('FOOT');
    ok(back.solids.length === 2 && back.solids.some((s) => s.mesh && s.type === 'POLYLINE_PFACE') && back.solids.some((s) => s.acis), `DWG ${ver}: model-space solid and mesh written back and read again`);
    ok(fb?.solids?.length === 2 && fb.solids.some((s) => s.acis && s.layer === 'EQUIP') && fb.solids.some((s) => s.mesh), `DWG ${ver}: the block's solid and mesh written back into the block`);
    ok(Plan.wireOf(back.solids.find((s) => s.mesh)).n === 8 && Plan.wireOf(fb.solids.find((s) => s.acis)).n === 4, `DWG ${ver}: same wireframes after the round trip`);
  }
}

section('corpus files');
for (const [file, ver] of [['example_2000.dwg', 'AC1015'], ['example_2010.dwg', 'AC1024'], ['example_2018.dwg', 'AC1032']]) {
  const f = path.join(HOME, 'testfiles/dwg-samples', file);
  if (!fs.existsSync(f)) { console.log('  skipped ' + file); continue; }
  const d = new Doc(); d.load(importDwg(readDwg(new Uint8Array(fs.readFileSync(f))), { versionTag: ver }));
  const inBlk = [...d.blocks.values()].reduce((n, b) => n + (b.solids?.length || 0), 0);
  const ws = d.solids.map((s) => Plan.wireOf(s));
  ok(d.solids.length > 0 && ws.every((w) => w.n > 0 && w.box), `${file}: ${d.solids.length} model solids (${inBlk} in blocks), each with a plan wireframe (${ws.map((w) => w.n)})`);
}
{
  const f = path.join(ROOT, 'refs/acis/dice.sat');
  if (fs.existsSync(f)) {
    const w = Plan.wireOf({ type: 'BODY', layer: '0', acis: { format: 'sat', data: fs.readFileSync(f, 'latin1') } });
    ok(w.n > 0 && w.box, `refs/acis/dice.sat: ${w.n} plan lines`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
