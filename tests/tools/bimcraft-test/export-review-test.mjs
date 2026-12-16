/* SPDX-License-Identifier: Apache-2.0 */
/** MW.329 export review: node tools/bimcraft-test/export-review-test.mjs (DOM-free; the writers' reports, the glb reader, left-out counts, checksum). */
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const G = await import(path.join(APP, 'glb-bim.js'));
const R = await import(path.join(APP, 'export-review.js'));
let good = 0, bad = 0;
const ok = (c, l, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c && d ? ' (' + d + ')' : '')); };

const geo = (pos, idx) => ({ getAttribute: (n) => (n === 'position' ? { array: Float32Array.from(pos) } : n === 'normal' ? { array: Float32Array.from(pos.map((_, i) => (i % 3 === 2 ? 1 : 0))) } : undefined), index: { array: Uint32Array.from(idx) }, drawRange: { start: 0, count: Infinity } });
const wall = geo([0, 0, 0, 4, 0, 0, 4, 3, 0, 0, 3, 0], [0, 1, 2, 0, 2, 3]);
const pane = geo([0, 0, 0.1, 1, 0, 0.1, 1, 1, 0.1], [0, 1, 2]);
const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, -5, 1];
const scene = { items: [{ geometry: wall, matrix: M, look: '#aeaaa3', mi: 0 }, { geometry: pane, matrix: M, look: '#c9dbe6', mi: 0 }, { geometry: pane, lines: true }, { mi: 0, look: '#fff' }], looks: { '#c9dbe6': 'glass' }, defaultColor: '#e6e3dc' };
const { bytes, stats, report } = await G.sceneGlb(scene, {});
ok(report.format === 'glb' && report.triangles === 3 && report.triangles === stats.triangles && report.objects === 2 && report.meshes === 2 && report.materials === 2, 'glb report counts', JSON.stringify(report));
ok(report.skipped.edges === 1 && report.skipped.empty === 1 && report.plainColours === 2 && report.pictures === 0 && report.units === 'm' && report.up === 'Y', 'glb report: skipped edges / empty, plain colours', JSON.stringify(report));

const back = R.readGlbMesh(bytes);
ok(back.triangles === 3 && back.objects === 2 && back.materials === 2, 'reader: same triangle count as written');
ok(back.bounds.min.join() === '10,0,-5' && back.bounds.max.join() === '14,3,-5' || (back.bounds.min[0] === 10 && back.bounds.max[0] === 14 && back.bounds.max[1] === 3), 'reader: bounds are the input bounds placed by the node matrix', JSON.stringify(back.bounds));
ok(back.colors.length === 9 && back.colors[0] > 0.5, 'reader: a colour per triangle');
ok(R.readGlbMesh(new Uint8Array(30)) === null, 'reader: not a glb → null');

// fake models: elements 1 wall, 2 furniture (hidden), 3 space, 4 shapeless door
const tri = (z) => [0, 0, z, 1, 0, z, 0, 1, z];
const bt = { positions: Float32Array.from([...tri(0), ...tri(1), ...tri(2)]), indices: Uint32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]), color: [0.5, 0.5, 0.5, 1], elems: { ids: [101, 102, 103], t0: [0, 1, 2], tn: [1, 1, 1], v0: [0, 3, 6], vn: [3, 3, 3] } };
const models = [{ mi: 0, visible: true, model: { keyBase: 100, batches: [bt], classOf: new Map([[1, 'IfcWall'], [2, 'IfcFurniture'], [3, 'IfcSpace'], [4, 'IfcDoor']]) } }];
const isOut = (k) => (k === 102 ? 'hidden' : null);
const left = R.leftOut(models, { isOut, spaces: false });
const by = Object.fromEntries(left.map((r) => [r.id, r.count]));
ok(by['hidden:IfcFurniture'] === 1 && by.spaces === 1 && by['noshape:IfcDoor'] === 1 && left.length === 3, 'left out: a hidden category, a space, a shapeless element', JSON.stringify(by));
ok(left.find((r) => r.id === 'hidden:IfcFurniture').keys[0] === 102, 'left out: keys to select');
const cats = R.categoryCounts(models, { isOut, spaces: false });
ok(cats.size === 1 && cats.get('IfcWall') === 1, 'categories: only what the file carries');
const pre = R.batchPreview(models, { isOut, spaces: false });
ok(pre.triangles === 1 && pre.bounds.max[1] === 1, 'writer-side preview: the hidden element and the space are not drawn');
const t = R.thin({ triangles: 10, tris: new Float32Array(90), colors: new Float32Array(30), bounds: null }, 4);
ok(t.simplified && t.shown === 4 && t.triangles === 10, 'thin: partial copy, true count kept');
const top = R.topRows(new Map(Array.from({ length: 13 }, (_, i) => ['C' + i, 13 - i])), 10);
ok(top.rows.length === 10 && top.more === 3 && top.rows[0][1] === 13, 'top ten with "and n more"');
ok(R.classWords('IfcFurnishingElement') === 'Furnishing element', 'class words');

// the bytes downloaded are the bytes reviewed: one buffer, one hash
const h1 = await R.sha256Hex(bytes), h2 = crypto.createHash('sha256').update(bytes).digest('hex');
ok(h1 === h2, 'sha256Hex equals node crypto sha256');
const gltf = G.glbToGltf(bytes);
ok(gltf && (await R.sha256Hex(gltf)) === crypto.createHash('sha256').update(gltf).digest('hex'), 'sha256 of the .gltf bytes');
ok(R.readGlbMesh(bytes).triangles === R.readGlbMesh(bytes.slice()).triangles, 'reading back leaves the buffer as it was');
// MW.668: OBJ + MTL and binary STL over the same per-element batches
const X = await import(path.join(APP, 'mesh-export-bim.js'));
const Z = await import(path.join(APP, 'print3d.js'));
// two closed cubes of 10 m, 1 m, one colour each; a space that must not be written
const cube = (x, s) => [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]].flatMap(([a,b,c]) => [x + a * s, b * s, c * s]);
const faces = [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7];
const cubeBt = (id, x, s, color) => ({ positions: Float32Array.from(cube(x, s)), indices: Uint32Array.from(faces), color, elems: { ids: [id], t0: [0], tn: [12], v0: [0], vn: [8] } });
const house = [{ mi: 0, visible: true, model: { keyBase: 0, batches: [cubeBt(1, 0, 10, [1, 0, 0, 1]), cubeBt(2, 20, 1, [0, 0, 1, 0.5]), cubeBt(3, 40, 1, [0, 1, 0, 1])], classOf: new Map([[1, 'IfcWallStandardCase'], [2, 'IfcDoor'], [3, 'IfcSpace']]) },
  ifc: null }];
const G1 = await X.gatherMesh(house, { lift: 0 });
ok(G1.report.elements === 2 && G1.report.triangles === 24 && G1.elements.map((e) => e.group).join() === 'Wall_1,Door_2', 'mesh: two elements named by kind, the space left out', G1.elements.map((e) => e.group).join());
const O = X.objFiles(G1.elements, { base: 'My house' });
const lines = O.obj.split('\n');
ok(lines.includes('mtllib My_house.mtl') && lines.filter((l) => l.startsWith('g ')).join() === 'g Wall_1,g Door_2' && lines.filter((l) => l.startsWith('f ')).length === 24 && lines.filter((l) => l.startsWith('v ')).length === 16, 'obj: mtllib, groups, 24 faces, 16 corners');
ok(lines.includes('usemtl Colour_ff0000') && lines.includes('usemtl Colour_0000ff_a50'), 'obj: usemtl per material');
ok(O.mtl.includes('newmtl Colour_ff0000\nKd 1 0 0\nillum 1\n') && O.mtl.includes('newmtl Colour_0000ff_a50\nKd 0 0 1\nillum 1\nd 0.5'), 'mtl: colours and opacity', O.mtl);
const faceNums = lines.filter((l) => l.startsWith('f ')).flatMap((l) => l.slice(2).split(' ').map(Number));
ok(Math.min(...faceNums) === 1 && Math.max(...faceNums) === 16, 'obj: face numbers run over all groups');
ok(X.objFiles(G1.elements, { unit: 'mm', up: 'z' }).obj.includes('v 10000 -10000 10000'), 'obj: millimetres and Z up turn the corner (10, 10, 10)');
const zip = X.objZip(G1.elements, { base: 'h' }).bytes;
ok(zip[0] === 0x50 && zip[1] === 0x4b && new TextDecoder().decode(zip).includes('h.mtl'), 'obj: zipped with its mtl');
const S = X.stlFile(G1.elements, { scale: 200 });
const dv = new DataView(S.bytes.buffer);
ok(dv.getUint32(80, true) === 24 && S.bytes.length === 84 + 24 * 50 && S.triangles === 24, 'stl: 24 triangles, exact length');
ok(Math.abs(S.size[0] - 105) < 1e-9 && Math.abs(S.size[1] - 50) < 1e-9 && Math.abs(S.size[2] - 50) < 1e-9, 'stl: 21 m × 10 m × 10 m at 1:200 is 105 × 50 × 50 mm', S.size.join());
let vol = 0;
for (let t = 0; t < 24; t++) { const p = [0, 1, 2].map((v) => [0, 1, 2].map((k) => dv.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true))); const [a, b, c] = p; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
ok(Math.abs(vol - (50 ** 3 + 5 ** 3)) < 0.5, 'stl: closed shells facing out (volume)', String(vol));
ok(Z.stlBinary && X.stlFile(G1.elements, {}).size[0] === 21000, 'stl: no scale is 1:1');
const only = await X.gatherMesh(house, { lift: 0, isOut: (k) => (k === 2 ? null : 'unpicked') });
ok(only.report.elements === 1 && only.report.triangles === 12 && only.elements[0].group === 'Door_2', 'selection: only the picked element is written');
ok(Object.keys(Object.fromEntries(R.leftOut(house, { isOut: (k) => (k === 2 ? null : 'unpicked') }).map((r) => [r.id, r.count]))).includes('unpicked:IfcWallStandardCase'), 'selection: the review names what was not picked');
let big = null; try { await X.gatherMesh(house, { lift: 0, maxTriangles: 10 }); } catch (e) { big = e; }
ok(big?.code === 'too_big' && big.triangles === 24, 'a choice over the cap is refused with its size');
console.log(`\nexport-review: ${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
