#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-export-mesh.mjs: MW.169 a part or an assembly as GLB, OBJ and PLY (export-mesh.js). node tools/partcraft-test/test-export-mesh.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const M = await import(DEV + '/export-mesh.js'), F = await import(DEV + '/render-finishes.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const text = (b) => new TextDecoder().decode(b);

const boxMesh = (x, y, z) => {
  const v = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) v.push(a * x, b * y, c * z);
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
};
const volume = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I[t + k] * 3); s += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[p + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; } return s; };
/** Every edge used once each way: the surface is closed. */
const closed = (I) => { const e = new Set(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const key = I[t + k] + '>' + I[t + (k + 1) % 3]; if (e.has(key)) return false; e.add(key); } return [...e].every((k) => e.has(k.split('>').reverse().join('>'))); };

const readGlb = (g) => {
  const dv = new DataView(g.buffer, g.byteOffset, g.byteLength), jl = dv.getUint32(12, true), bin = g.slice(28 + jl);
  ok(dv.getUint32(0, true) === 0x46546c67 && dv.getUint32(4, true) === 2 && dv.getUint32(8, true) === g.length && dv.getUint32(16, true) === 0x4e4f534a && dv.getUint32(24 + jl, true) === 0x004e4942 && jl % 4 === 0 && bin.length % 4 === 0, 'GLB header and chunks');
  const J = JSON.parse(text(g.subarray(20, 20 + jl)));
  const read = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = a.count * (a.type === 'VEC3' ? 3 : 1), b = bin.slice(v.byteOffset, v.byteOffset + n * 4).buffer; return a.componentType === 5126 ? new Float32Array(b) : new Uint32Array(b); };
  ok(J.buffers[0].byteLength === bin.length && J.bufferViews.reduce((s, v) => s + v.byteLength, 0) === bin.length, 'GLB buffer views fill the BIN chunk');
  return { J, read };
};
const readObj = (s) => {
  const lines = s.split('\n'), of = (k) => lines.filter((l) => l.startsWith(k + ' ')).map((l) => l.slice(k.length + 1));
  return { lines, o: of('o'), v: of('v').map((l) => l.split(' ').map(Number)), vn: of('vn').map((l) => l.split(' ').map(Number)), f: of('f').map((l) => l.split(' ').map((c) => c.split('//').map(Number))), usemtl: of('usemtl'), mtllib: of('mtllib') };
};
const readZip = (z) => { const out = {}, dv = new DataView(z.buffer, z.byteOffset, z.byteLength); let at = 0; while (dv.getUint32(at, true) === 0x04034b50) { const n = dv.getUint32(at + 18, true), l = dv.getUint16(at + 26, true); out[text(z.subarray(at + 30, at + 30 + l))] = text(z.subarray(at + 30 + l, at + 30 + l + n)); at += 30 + l + n; } return out; };
const readPly = (b) => {
  const end = text(b.subarray(0, 4000)).indexOf('end_header\n') + 11, head = text(b.subarray(0, end)).split('\n');
  const count = (k) => Number(head.find((l) => l.startsWith('element ' + k + ' ')).split(' ')[2]), nv = count('vertex'), nf = count('face');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), P = [], C = [], I = [];
  let at = end;
  for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P.push(dv.getFloat64(at, true)); at += 8; } C.push([b[at], b[at + 1], b[at + 2]]); at += 3; }
  for (let i = 0; i < nf; i++) { ok(b[at] === 3, 'PLY face of three'); at++; for (let k = 0; k < 3; k++) { I.push(dv.getInt32(at, true)); at += 4; } }
  return { head, nv, nf, P, C, I, left: b.length - at };
};

// ---- a part: one box with a painted color
const mesh = boxMesh(40, 20, 10);
const part = { name: 'Block', studies: { render: { finish: 'paint-gloss', color: '#ff8000' } } };
const scene = M.partScene(part, mesh, 'file');
ok(scene.objects.length === 1 && scene.objects[0].name === 'Block' && scene.objects[0].color === '#ff8000', 'part: one object, its name and color');
{
  const r = M.writeMesh('glb', scene, 'Block'), { J, read } = readGlb(r.data), prim = J.meshes[0].primitives[0];
  ok(r.ext === 'glb' && r.triangles === 12 && J.nodes.length === 1 && J.nodes[0].name === 'Block' && !J.nodes[0].matrix, 'GLB part: one named node, no transform');
  const P = read(prim.attributes.POSITION), I = read(prim.indices), a = J.accessors[prim.attributes.POSITION];
  ok(a.count === 24 && J.accessors[prim.indices].count === 36 && Math.abs(a.max[0] - 0.04) < 1e-8 && Math.abs(a.max[1] - 0.02) < 1e-8 && Math.abs(a.max[2] - 0.01) < 1e-8, 'GLB: 40 × 20 × 10 mm is 0.04 × 0.02 × 0.01 m, Y up: ' + a.max);
  const welded = new Map(), W = Array.from(I, (i) => { const k = [0, 1, 2].map((q) => P[i * 3 + q]).join(); if (!welded.has(k)) welded.set(k, welded.size); return welded.get(k); });
  ok(welded.size === 8 && closed(W) && Math.abs(volume(P, I) * 1e9 - 8000) < 1e-2, 'GLB: welded by place it is the same closed solid');
  const c = J.materials[0].pbrMetallicRoughness.baseColorFactor;
  ok(c[0] === 1 && Math.abs(c[1] - 0.215861) < 1e-5 && c[2] === 0, 'GLB color linear: ' + c);
}
{
  const r = M.writeMesh('obj', scene, 'Block'), o = readObj(text(r.data));
  ok(r.ext === 'obj' && !o.mtllib.length && !o.usemtl.length, 'OBJ with one color: the .obj alone, no material');
  ok(o.o.join() === 'Block' && o.v.length === 8 && o.f.length === 12 && o.vn.length === 6, `OBJ: 8 v, 12 f, 6 flat normals (${o.v.length}, ${o.f.length}, ${o.vn.length})`);
  const I = o.f.flatMap((f) => f.map((c) => c[0] - 1));
  ok(closed(I) && Math.abs(volume(o.v.flat(), I) - 8000) < 1e-9 && Math.max(...o.v.map((v) => v[0])) === 40 && Math.max(...o.v.map((v) => v[1])) === 20, 'OBJ: millimeters, Y up, closed, not mirrored');
  ok(o.f.every((f) => f.every((c) => c[1] >= 1 && c[1] <= o.vn.length)), 'OBJ normal indices in range');
}
{
  const r = M.writeMesh('ply', scene, 'Block'), p = readPly(r.data);
  ok(r.ext === 'ply' && p.head[1] === 'format binary_little_endian 1.0' && p.nv === 8 && p.nf === 12 && p.left === 0, 'PLY header counts match the body');
  ok(closed(p.I) && Math.abs(volume(p.P, p.I) - 8000) < 1e-9 && p.C.every((c) => c.join() === '255,128,0'), 'PLY: closed, mm, the part color on every vertex');
  const { readPly: theirs } = await import(path.resolve(DEV, '../../modelcraft/dev/io/ply.js'));
  const back = theirs(r.data);
  ok(back.vertices === 8 && back.faces === 12 && back.colors, 'PLY: ModelCraft\'s reader reads it');
}

// ---- an assembly: three copies (two alike), one hidden
const asm = { name: 'Pair', parts: { a: { name: 'Plate', part: { name: 'Plate', studies: { render: { finish: 'paint-gloss', color: '#00aa00' } } } }, b: { name: 'Pin', part: { name: 'Pin', material: null } } },
  instances: [{ id: 'i1', part: 'a', name: 'Plate 1' }, { id: 'i2', part: 'a', name: 'Plate 2', color: '#0000ff' }, { id: 'i3', part: 'b', name: 'Pin 1', hidden: true }] };
const turned = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 100, 50, 25, 1];   // 90° about Y, then moved
const world = new Map([['i1', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], ['i2', turned], ['i3', turned]]);
const builds = new Map([['a', { mesh }], ['b', { mesh: boxMesh(5, 5, 5) }]]);
const as = M.assemblyScene(asm, builds, world, 'Pair');
ok(as.objects.map((o) => o.name).join() === 'Plate 1,Plate 2', 'assembly: the hidden copy is left out');
ok(as.objects[0].color === '#00aa00' && as.objects[1].color === '#0000ff', 'assembly: finish color, and a copy\'s own color wins');
{
  const r = M.writeMesh('glb', as, 'Pair'), { J, read } = readGlb(r.data);
  ok(r.triangles === 24 && J.nodes.length === 2 && J.nodes.map((n) => n.name).join() === 'Plate 1,Plate 2' && J.scenes[0].nodes.join() === '0,1', 'GLB assembly: two named nodes');
  ok(!J.nodes[0].matrix && J.nodes[1].matrix.slice(12, 15).map((v) => Math.round(v * 1e6)).join() === '100000,50000,25000' && J.nodes[1].matrix[2] === -1, 'GLB: placement kept, translation in meters');
  ok(J.accessors.length === 3 && J.meshes.length === 2 && J.materials.length === 2 && J.meshes[0].primitives[0].attributes.POSITION === J.meshes[1].primitives[0].attributes.POSITION, 'GLB: one set of numbers shared by the two copies, a material each');
  ok(read(J.meshes[0].primitives[0].indices).length === 36, 'GLB: indices read back');
}
{
  const r = M.writeMesh('obj', as, 'My pair'), z = readZip(r.data);
  ok(r.ext === 'zip' && Object.keys(z).sort().join() === 'My_pair.mtl,My_pair.obj', 'OBJ assembly: a zip of .obj and .mtl: ' + Object.keys(z));
  const o = readObj(z['My_pair.obj']);
  ok(o.mtllib.join() === 'My_pair.mtl' && o.o.join() === 'Plate 1,Plate 2' && o.v.length === 16 && o.f.length === 24 && o.usemtl.join() === 'color_00aa00,color_0000ff', 'OBJ assembly: v, f and usemtl');
  ok(/newmtl color_00aa00\nKd 0\.000000 0\.666667 0\.000000/.test(z['My_pair.mtl']) && /newmtl color_0000ff\n/.test(z['My_pair.mtl']), 'MTL colors');
  const I = o.f.flatMap((f) => f.map((c) => c[0] - 1)), second = o.v.slice(8);
  ok(closed(I) && Math.abs(volume(o.v.flat(), I) - 16000) < 1e-6 && Math.min(...second.map((v) => v[0])) === 100 && Math.max(...second.map((v) => v[0])) === 110 && Math.min(...second.map((v) => v[2])) === -15, 'OBJ: the second copy is turned and moved');
  const used = new Set(o.f.flatMap((f) => f.map((c) => c[1])));
  ok(used.size === o.vn.length && o.vn.every((n) => Math.abs(Math.hypot(...n) - 1) < 1e-5), 'OBJ: unit normals, every one used');
}
{
  const p = readPly(M.writeMesh('ply', as, 'Pair').data);
  ok(p.nv === 16 && p.nf === 24 && p.left === 0 && closed(p.I) && p.C[0].join() === '0,170,0' && p.C[15].join() === '0,0,255' && p.head.filter((l) => l.startsWith('comment object')).length === 2, 'PLY assembly');
}
{
  const mirror = M.assemblyScene({ name: 'M', parts: asm.parts, instances: [{ id: 'm', part: 'a', name: 'M' }] }, builds, new Map([['m', [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]]]), 'M');
  const p = readPly(M.writeMesh('ply', mirror).data);
  ok(volume(p.P, p.I) > 7999, 'a mirrored placement stays outward');
}
// ---- a part with no material still gets the plain color; names cannot break an OBJ
ok(M.partScene({ name: 'x\nv 1 1 1' }, mesh).objects[0].color === F.resolveAppearance({}).color && !/\nv 1 1 1\n/.test(text(M.writeMesh('obj', M.partScene({ name: 'x\nv 1 1 1' }, mesh)).data)), 'neutral color; a line break in a name does not add a line');
{
  const A = await import(DEV + '/agents.js');
  for (const k of ['obj', 'glb', 'ply']) { const x = await A.exportBytes({ mesh }, k, 'Block', part); ok(x.ext === k && x.bytes.length > 100 && A.EXPORT_KINDS[k], 'assistants: ' + k); }
}

// ---- 0.14 MW.319: 3MF keeps the colors there are (one gathering: threeMfObjects)
{
  const X = await import(DEV + '/export.js'), AD = await import(DEV + '/asm-drawing.js');
  const model = (b) => { const z = readZip(b); return z['3D/3dmodel.model']; };
  const count = (s, re) => (s.match(re) || []).length;
  const b1 = boxMesh(10, 10, 10);
  const two = { positions: Float32Array.from([...b1.positions, ...b1.positions.map((v, i) => v + (i % 3 === 0 ? 20 : 0))]), indices: Uint32Array.from([...b1.indices, ...b1.indices.map((v) => v + 8)]), triFace: Int32Array.from([...Array(12).fill(0), ...Array(12).fill(1)]) };
  const regen = { faceBody: ['f1', 'f2'] }, plain = { name: 'Two', features: [] }, tint = { name: 'Two', features: [], studies: { render: { finish: 'paint-gloss', color: '#ff8000' } } };
  ok(M.threeMfObjects(plain, regen, two, 'Two') === null, 'no chosen color: no objects (the file stays as before)');
  const same = X.threeMf(two, 'Two'), again = X.threeMf(two, 'Two', { objects: M.threeMfObjects(plain, regen, two, 'Two') });
  ok(same.length === again.length && same.every((b, i) => b === again[i]), 'no color: byte for byte the old file');
  const objs = M.threeMfObjects(tint, regen, two, 'Two');
  ok(objs.length === 2 && objs.every((o) => o.color === '#ff8000' && o.indices.length === 36 && o.positions.length === 24), 'a tinted two-body part: two objects, each its own points, the finish color');
  const m = model(X.threeMf(two, 'Two', { objects: objs }));
  ok(count(m, /<object /g) === 2 && count(m, /<base /g) === 1 && count(m, /pid="1" pindex="0"/g) === 2 && count(m, /<triangle /g) === 24, '3MF read back: two objects, one base, 24 triangles');
  ok(M.threeMfObjects(tint, regen, { ...two, triFace: Int32Array.from(Array(24).fill(0)) }, 'Two').length === 1, 'one body: one object');
  const sq = boxMesh(5, 5, 5), I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const parts = new Map([['a', { name: 'A', mesh: sq, color: '#ff0000' }], ['b', { name: 'B<&>', mesh: sq, color: '#00ff00' }], ['c', { name: 'C', mesh: sq, color: '#0000ff' }]]);
  const am = model(AD.assembly3mf('Asm', parts, ['a', 'b', 'c', 'a'].map((pid) => ({ pid, matrix: I4 }))));
  ok(count(am, /<object /g) === 3 && count(am, /<base /g) === 3 && count(am, /<item /g) === 4 && am.includes('name="B&lt;&amp;&gt;"'), 'assembly: three colored named objects, one base each, four placements');
  const pm = new Map([['a', { name: 'A', mesh: sq }]]), items = [{ pid: 'a', matrix: I4 }];
  const old = model(AD.assembly3mf('Asm', pm, items));
  ok(!old.includes('basematerials') && !old.includes('pid='), 'assembly without colors: no materials');
  const own = model(AD.assembly3mf('Asm', pm, [{ pid: 'a', matrix: I4 }, { pid: 'a', matrix: I4, color: '#123456' }]));
  ok(count(own, /<object /g) === 2 && count(own, /<base /g) === 1, 'a copy with its own color is an object of its own');
}

console.log(`test-export-mesh: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
