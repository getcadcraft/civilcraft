#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-print-plate.mjs: MW.62 parts of an assembly laid on the print bed (asm-print-plate.js). node tools/partcraft-test/test-asm-print-plate.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const PL = await import(DEV + '/asm-print-plate.js'), A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// meshes in the part's axes (Y up)
const boxMesh = (x, y, z, o = [0, 0, 0]) => {
  const v = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) v.push(o[0] + a * x, o[1] + b * y, o[2] + c * z);
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
};
const merge = (...ms) => { const pos = [], idx = []; let o = 0; for (const m of ms) { pos.push(...m.positions); idx.push(...Array.from(m.indices, (i) => i + o)); o += m.positions.length / 3; } return { positions: new Float32Array(pos), indices: new Uint32Array(idx) }; };
const cyl = (r, h, n = 48) => { const pos = [], idx = []; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; pos.push(r * Math.cos(a), 0, r * Math.sin(a), r * Math.cos(a), h, r * Math.sin(a)); } pos.push(0, 0, 0, 0, h, 0); const c0 = 2 * n, c1 = 2 * n + 1;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(2 * j + 1, 2 * j, 2 * i, 2 * i + 1, 2 * j + 1, 2 * i, 2 * i, 2 * j, c0, 2 * j + 1, 2 * i + 1, c1); } return { positions: new Float32Array(pos), indices: new Uint32Array(idx) }; };
const sphere = (r, n = 16) => { const pos = [], idx = []; for (let i = 0; i <= n; i++) for (let j = 0; j < 2 * n; j++) { const th = Math.PI * i / n, ph = Math.PI * j / n; pos.push(r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) { const a = i * 2 * n + j, b = i * 2 * n + (j + 1) % (2 * n), c = a + 2 * n, d = b + 2 * n; idx.push(a, c, b, b, c, d); } return { positions: new Float32Array(pos), indices: new Uint32Array(idx) }; };
const lowZ = (m) => { let z = Infinity; for (let i = 2; i < m.positions.length; i += 3) z = Math.min(z, m.positions[i]); return z; };
const lowXY = (m) => { let x = Infinity, y = Infinity; for (let i = 0; i < m.positions.length; i += 3) { x = Math.min(x, m.positions[i]); y = Math.min(y, m.positions[i + 1]); } return [x, y]; };
const lie = (mesh, o = {}) => { const s = o.down ? { down: o.down } : PL.suggestDown(mesh); const m = PL.orientMesh(mesh, PL.downRot(s.down, o.turns || 0)); return { s, m, box: PL.boxOf(m) }; };

// ---- suggestion
{
  const b = lie(boxMesh(40, 10, 30));   // 40 wide, 10 tall (Y), 30 deep: the large 40 x 30 face goes down
  ok(b.s.kind === 'flat' && Math.abs(b.box.h - 10) < 1e-4 && Math.abs(b.s.area - 1200) < 1e-3, 'a block lies on its large face: height ' + b.box.h + ', area ' + b.s.area);
  const stand = lie(boxMesh(40, 30, 10));   // a block standing on its edge: the 40 x 30 face (normal ±Z) goes down
  ok(Math.abs(stand.box.h - 10) < 1e-4 && lowZ(stand.m) === 0 && lowXY(stand.m).every((v) => v === 0), 'a block lying on its side is turned flat; lowest Z 0, box starts at 0,0');
  // an L: 40 x 30 x 5 plate plus a 40 x 5 x 20 wall rising from its edge (Y up in the part): largest flat face = the 40 x 30 base underside (1200)
  const L = merge(boxMesh(40, 5, 30), boxMesh(40, 20, 5, [0, 5, 0]));
  const l = lie(L);
  ok(l.s.kind === 'flat' && Math.abs(l.s.area - 1200) < 1e-3 && Math.abs(l.box.h - 25) < 1e-4, 'an L lies on the larger leg: area ' + l.s.area + ', height ' + l.box.h + ' (' + l.s.reason + ')');
  // an L lying on its end: same part, the suggestion does not depend on how the mesh was placed
  const Lside = { positions: Float32Array.from(L.positions, (v, i) => (i % 3 === 1 ? L.positions[i - 1 + 0 + 0] * 0 + L.positions[i + 1] : i % 3 === 2 ? L.positions[i - 1] : v)), indices: L.indices };   // y,z swapped (a mirrored copy: still an L)
  ok(Math.abs(lie(Lside).box.h - 25) < 1e-4, 'the L turned onto its end still lies on the larger leg');
  const c = lie(cyl(10, 30));
  ok(c.s.kind === 'flat' && Math.abs(c.s.area - 0.5 * 48 * 100 * Math.sin(2 * Math.PI / 48)) < 1e-3 && Math.abs(c.box.h - 30) < 1e-4, 'a cylinder lies on an end (' + c.s.area.toFixed(1) + ' mm², height ' + c.box.h + ')');
  const sp = PL.suggestDown(sphere(10));
  ok(sp.kind === 'box' && /No flat face/.test(sp.reason), 'a sphere has no flat face: ' + sp.reason);
  const sp2 = PL.suggestDown(sphere(10));
  ok(JSON.stringify(sp2.down) === JSON.stringify(sp.down), 'the suggestion is the same every time');
  // a flat face that is not on the hull (a step inside a pocket) is not chosen: a block with a deep notch on top
  const notch = merge(boxMesh(40, 10, 30), boxMesh(10, 30, 10, [15, 10, 10]));   // a tall post on top; large faces still the bottom
  ok(Math.abs(lie(notch).box.h - 40) < 1e-4, 'a post on a base: the base lies down, not the post top');
  // tie: two equal faces, the lower height wins (a 20 x 20 x 10 plate has two 400 faces; height of both 10: same; use 10 x 20 x 20: faces 200,200,400 -> 400)
  const tie = lie(boxMesh(20, 20, 20)); ok(Math.abs(tie.box.h - 20) < 1e-4 && tie.s.kind === 'flat', 'a cube: any face, height 20');
  // turn and flip
  const base = lie(boxMesh(40, 10, 30)), t1 = lie(boxMesh(40, 10, 30), { turns: 1 });
  ok(Math.abs(base.box.w - 40) < 1e-4 && Math.abs(t1.box.w - 30) < 1e-4 && Math.abs(t1.box.d - 40) < 1e-4 && lowXY(t1.m).every((v) => Math.abs(v) < 1e-6), 'a quarter turn about Z swaps width and depth');
  const fl = lie(boxMesh(40, 10, 30), { down: base.s.down.map((v) => -v) });
  ok(Math.abs(fl.box.h - 10) < 1e-4 && lowZ(fl.m) === 0, 'flipped: the opposite face is down');
  // right-handed: no mirror (volume stays positive)
  const vol = (m) => { let v = 0; const P = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
  ok(vol(boxMesh(40, 10, 30)) > 0 && Math.abs(vol(base.m) - vol(boxMesh(40, 10, 30))) < 1e-3, 'orienting keeps the volume and handedness (' + vol(base.m).toFixed(1) + ')');
  // the natural position (-Y down) is the export's Y-up to Z-up turn
  const zr = PL.downRot([0, -1, 0]); ok(zr.every((v, i) => Math.abs(v - [1, 0, 0, 0, 0, -1, 0, 1, 0][i]) < 1e-12), 'the natural bottom (−Y) gives the export\'s Y-up → Z-up turn');
}

// ---- packing
{
  const items = [{ id: 'p1', w: 40, d: 30, count: 1 }, { id: 'p2', w: 30, d: 30, count: 1 }, { id: 'p3', w: 20, d: 20, count: 3 }];
  const r = PL.layPlates(items, { bedW: 220, bedD: 220, gap: 5, edge: 0 }), r2 = PL.layPlates(items, { bedW: 220, bedD: 220, gap: 5, edge: 0 });
  const dim = Object.fromEntries(items.map((i) => [i.id, i]));
  const boxes = (pl) => pl.map((x) => ({ x0: x.x, y0: x.y, x1: x.x + (x.turned ? dim[x.id].d : dim[x.id].w), y1: x.y + (x.turned ? dim[x.id].w : dim[x.id].d), id: x.id }));
  const apart = (pl, gap) => { const b = boxes(pl); for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const dx = Math.max(b[i].x0 - b[j].x1, b[j].x0 - b[i].x1), dy = Math.max(b[i].y0 - b[j].y1, b[j].y0 - b[i].y1); if (Math.max(dx, dy) < gap - 1e-9) return false; } return true; };
  ok(r.plates.length === 1 && r.plates[0].length === 5 && r.tooBig.length === 0, 'five copies on one plate');
  ok(r.plates.every((p) => apart(p, 5)), 'no overlap, every gap at least 5');
  ok(r.plates.every((p) => boxes(p).every((b) => b.x0 >= 0 && b.y0 >= 0 && b.x1 <= 220 && b.y1 <= 220)), 'all inside the bed');
  ok(JSON.stringify(r) === JSON.stringify(r2), 'deterministic');
  const small = PL.layPlates(items, { bedW: 60, bedD: 60, gap: 5, edge: 0 });
  ok(small.plates.length > 1 && small.plates.every((p) => apart(p, 5) && boxes(p).every((b) => b.x1 <= 60 && b.y1 <= 60)) && small.plates.flat().length === 5, 'a 60 × 60 bed: ' + small.plates.length + ' plates, all five placed, still apart');
  const tiny = PL.layPlates(items, { bedW: 20, bedD: 20, gap: 5, edge: 0 });
  ok(JSON.stringify(tiny.tooBig.sort()) === JSON.stringify(['p1', 'p2']) && tiny.plates.flat().filter((x) => x.id === 'p3').length === 3 && tiny.plates.flat().every((x) => x.id === 'p3'), 'a 20 × 20 bed: p1 and p2 too big and left out; p3 (20 × 20) placed ' + tiny.plates.length + ' plates');
  const turned = PL.layPlates([{ id: 'long', w: 100, d: 30, count: 1 }], { bedW: 50, bedD: 120, gap: 5 });
  ok(turned.plates[0][0].turned === true && turned.tooBig.length === 0, 'fits the bed only when turned a quarter: placed turned');
  const edge = PL.layPlates([{ id: 'a', w: 100, d: 100, count: 1 }], { bedW: 104, bedD: 104, gap: 5, edge: 3 });
  ok(edge.tooBig[0] === 'a', 'the edge margin counts');
  ok(PL.layPlates([], {}).plates.length === 0, 'nothing to lay');
}

// ---- files: 3MF with several objects, STL zip
const unzip = (data) => { const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), out = {}; let o = 0;
  while (o + 30 <= data.length && dv.getUint32(o, true) === 0x04034b50) { const meth = dv.getUint16(o + 8, true), cs = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), el = dv.getUint16(o + 28, true), nm = new TextDecoder().decode(data.subarray(o + 30, o + 30 + nl)); let body = data.subarray(o + 30 + nl + el, o + 30 + nl + el + cs); if (meth === 8) body = inflateRawSync(body); out[nm] = new Uint8Array(body); o += 30 + nl + el + cs; } return out; };
{
  const objs = [{ name: 'Block', mesh: lie(boxMesh(40, 10, 30)).m, x: 0, y: 0 }, { name: 'Gear <1> & "x"', mesh: lie(cyl(10, 30)).m, x: 50, y: 5 }];
  const z = unzip(PL.plate3mf(objs, { name: 'Test' })), xml = new TextDecoder().decode(z['3D/3dmodel.model']);
  const names = [...xml.matchAll(/<object id="(\d+)"[^>]*name="([^"]*)"/g)].map((m) => m[2]), items = [...xml.matchAll(/<item objectid="(\d+)" transform="([^"]*)"/g)];
  ok(names.length === 2 && names[0] === 'Block' && names[1] === 'Gear &lt;1&gt; &amp; &quot;x&quot;', '3MF: two named objects (names escaped)');
  ok(items.length === 2 && items[1][2] === '1 0 0 0 1 0 0 0 1 50 5 0' && items[0][2] === '1 0 0 0 1 0 0 0 1 0 0 0', '3MF: each object placed by its build item transform: ' + items.map((m) => m[2]).join(' | '));
  ok(/unit="millimeter"/.test(xml) && !!z['[Content_Types].xml'] && !!z['_rels/.rels'], '3MF: millimetres, content types and relationships present');
  const zs = unzip(PL.partsZip([{ name: 'Block', mesh: objs[0].mesh }, { name: 'Block', mesh: objs[1].mesh }, { name: 'a/b', mesh: objs[0].mesh }]));
  ok(JSON.stringify(Object.keys(zs)) === JSON.stringify(['Block.stl', 'Block-2.stl', 'a_b.stl']), 'STL zip: one file per part, names made safe and unique: ' + Object.keys(zs).join(', '));
  const stl = zs['Block.stl'], dv = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  ok(stl.length === 84 + 50 * dv.getUint32(80, true) && dv.getUint32(80, true) === 12, 'STL is binary with 12 triangles');
  let lo = Infinity; for (let t = 0; t < 12; t++) for (let k = 0; k < 3; k++) lo = Math.min(lo, dv.getFloat32(84 + t * 50 + 12 + k * 12 + 8, true)); ok(lo === 0, 'STL: lowest Z is 0 (Z up)');
}

// ---- MW.215: one file per part as STL, 3MF, OBJ, GLB; print-list.txt; what was saved before is unchanged
{
  const UI = await import(DEV + '/asm-print-ui.js'), X = await import(DEV + '/export.js'), { createHash } = await import('node:crypto');
  const hash = (d) => createHash('sha256').update(d).digest('hex').slice(0, 16), text = (d) => new TextDecoder().decode(d);
  const asm = A.newAssembly('Gearbox'), a = A.insertPart(asm, P.newPart('Block')), b = A.insertPart(asm, P.newPart('Plate')), c = A.insertPart(asm, P.newPart('Cube'));
  A.insertPart(asm, null, { pid: c.part });
  const m = { [a.part]: boxMesh(40, 10, 30), [b.part]: boxMesh(50, 4, 20), [c.part]: boxMesh(20, 20, 20) };
  const plan = UI.planFor(asm, (pid) => m[pid]);
  // hashes taken from the code before MW.215, same input
  ok(hash(UI.filesFor(plan, 'Gearbox', '3mf').data) === '823068a648a76ddc', 'plates 3MF: byte for byte as before');
  // 0.16 MW.1113: Fill one plate with one part: the others are left out, the file keeps 'placed'
  UI.setFill(a.part);
  const fl = UI.planFor(asm, (pid) => m[pid]);
  ok(fl.fill === a.part && fl.plates.length === 1 && fl.plates[0].length === 31 && fl.plates[0].every((it) => it.id === a.part) && fl.copyCount === 31, 'fill one plate with the block: 31 copies, the other parts left out');
  const ff = UI.filesFor(fl, 'Gearbox', '3mf'), fx = text(unzip(ff.data)['3D/3dmodel.model']);
  ok((fx.match(/<object /g) || []).length === 31 && /name="Block 31"/.test(fx) && !/name="Plate/.test(fx) && !/name="Cube/.test(fx), 'fill: 31 objects named Block 1 … Block 31, no other part');
  ok(asm.print === undefined || asm.print.copies !== 'fill', 'fill is not kept in the assembly file');
  UI.setFill(null);
  ok(hash(UI.filesFor(UI.planFor(asm, (pid) => m[pid]), 'Gearbox', '3mf').data) === '823068a648a76ddc', 'after fill is off the plates are byte for byte as before');
  const old = unzip(UI.filesFor(plan, 'Gearbox', 'stl').data);
  ok([old['Block.stl'], old['Plate.stl'], old['Cube.stl']].map(hash).join() === '6777ec4dbf95ecf8,27028fe764f99966,f58ba35ef069ae31', 'one STL per part: each file byte for byte as before');
  for (const f of PL.PART_FORMATS) {
    const z = unzip(UI.filesFor(plan, 'Gearbox', f, 'parts').data);
    ok(Object.keys(z).join() === ['Block', 'Plate', 'Cube'].map((n) => n + '.' + f).concat('print-list.txt').join(), f + ' zip: ' + Object.keys(z).join(', '));
    const list = text(z['print-list.txt']).trim().split('\r\n');
    ok(list.length === 3 && list[0] === 'Block.' + f + ': print 1; 40 × 30 × 10 mm (w × d × h)' && list[2] === 'Cube.' + f + ': print 2; 20 × 20 × 20 mm (w × d × h)', f + ' print-list.txt: ' + list.join(' | '));
  }
  asm.print = { ...PL.PRINT_DEFAULTS(), copies: 'one' };
  ok(/Cube\.obj: print 1;/.test(text(unzip(UI.filesFor(UI.planFor(asm, (pid) => m[pid]), 'g', 'obj', 'parts').data)['print-list.txt'])), 'One of each part: the list says print 1');

  const mf = unzip(unzip(UI.filesFor(plan, 'g', '3mf', 'parts').data)['Cube.3mf']), xml = text(mf['3D/3dmodel.model']);
  ok((xml.match(/<object /g) || []).length === 1 && (xml.match(/<vertex /g) || []).length === 8 && (xml.match(/<triangle /g) || []).length === 12, '3MF per part: one object, 8 vertices, 12 triangles');

  const mesh = lie(cyl(10, 30)).m;
  const obj = X.objText(mesh, 'Pin\nv 9 9 9'), lines = obj.split('\n'), v = lines.filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number)), fc = lines.filter((l) => l.startsWith('f ')).map((l) => l.slice(2).split(' ').map(Number));
  ok(v.length === mesh.positions.length / 3 && fc.length === mesh.indices.length / 3 && fc.every((q, t) => q.every((i, k) => i === mesh.indices[t * 3 + k] + 1)), 'OBJ read back: ' + v.length + ' vertices, ' + fc.length + ' faces (a new line in a name adds none)');
  ok(v.every((p, i) => p.every((x, k) => Math.abs(x - mesh.positions[i * 3 + k]) < 1e-6)) && /# millimeters, Z up/.test(obj), 'OBJ: millimeters, the vertices as the part lies');

  const readGlb = (g) => { const dv = new DataView(g.buffer, g.byteOffset, g.byteLength), jl = dv.getUint32(12, true), bl = dv.getUint32(20 + jl, true);
    return { dv, jl, bl, json: JSON.parse(text(g.subarray(20, 20 + jl))), bin: g.subarray(28 + jl, 28 + jl + bl) }; };
  const own = { positions: mesh.positions, indices: mesh.indices };
  for (const nm of ['C', 'Cy', 'Cyl', 'Cyli']) {   // every padding length of the JSON chunk
    const g = X.glbBinary(own, nm, { color: '#ff8000' }), r = readGlb(g);
    ok(r.dv.getUint32(0, true) === 0x46546c67 && r.dv.getUint32(4, true) === 2 && r.dv.getUint32(8, true) === g.length && r.jl % 4 === 0 && r.bl % 4 === 0 && 28 + r.jl + r.bl === g.length
      && r.dv.getUint32(16, true) === 0x4e4f534a && r.dv.getUint32(24 + r.jl, true) === 0x004e4942, 'GLB ' + nm + ': header, chunk types and lengths (multiples of 4)');
  }
  const g = readGlb(X.glbBinary(own, 'Pin', { color: '#ff8000' })), J = g.json, [ap, an, ai] = J.accessors;
  ok(ap.count === an.count && ai.count === mesh.indices.length && J.buffers[0].byteLength === g.bl && J.bufferViews.reduce((s, q) => s + q.byteLength, 0) === g.bl && g.bl === ap.count * 24 + ai.count * 4, 'GLB: accessor counts and buffer views fill the BIN chunk (' + ap.count + ' vertices, ' + ai.count + ' indices)');
  const pos = new Float32Array(g.bin.slice(0, ap.count * 12).buffer), ind = new Uint32Array(g.bin.slice(ap.count * 24).buffer);
  const bb = PL.boxOf(mesh), near = (x, y) => Math.abs(x - y) < 1e-7;
  ok([[ap.max[0], bb.w / 1000], [ap.max[1], bb.h / 1000], [ap.min[2], -bb.d / 1000], [ap.min[0], 0], [ap.min[1], 0], [ap.max[2], 0]].every(([x, y]) => near(x, y)), 'GLB box is the mesh\'s in meters, Y up: ' + ap.min + ' … ' + ap.max);
  ok([0, 1, 2].every((k) => Math.min(...pos.filter((_, i) => i % 3 === k)) === ap.min[k] && Math.max(...pos.filter((_, i) => i % 3 === k)) === ap.max[k]) && ind.every((i) => i < ap.count), 'GLB: min and max are the data\'s own; indices in range');
  const vol = (P3, I3) => { let s = 0; for (let t = 0; t < I3.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I3[t + k] * 3); s += (P3[p] * (P3[q + 1] * P3[r + 2] - P3[q + 2] * P3[r + 1]) - P3[p + 1] * (P3[q] * P3[r + 2] - P3[q + 2] * P3[r]) + P3[p + 2] * (P3[q] * P3[r + 1] - P3[q + 1] * P3[r])) / 6; } return s; };
  ok(Math.abs(vol(pos, ind) * 1e9 - vol(mesh.positions, mesh.indices)) < 1e-2 && vol(pos, ind) > 0, 'GLB: same volume, not mirrored');
  const nor = new Float32Array(g.bin.slice(ap.count * 12, ap.count * 24).buffer);
  let axis = 0, side = 0; for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]); if (Math.abs(l - 1) > 1e-5) { axis = -1e9; break; } if (Math.abs(Math.abs(nor[i + 1]) - 1) < 1e-5) axis++; else if (Math.abs(nor[i + 1]) < 1e-5) side++; }
  ok(axis === 98 && side === 96, 'GLB normals: unit length, the ends and the side keep a sharp edge (' + axis + ' end, ' + side + ' side)');
  const col = J.materials[0].pbrMetallicRoughness.baseColorFactor;
  ok(col[0] === 1 && Math.abs(col[1] - 0.215861) < 1e-5 && col[2] === 0 && col[3] === 1, 'GLB color: #ff8000 as linear ' + col);

  // names Windows can create
  const w = Object.keys(unzip(PL.partsZip(['CON', 'nul.2', 'Lid. . ', '...', 'con-rod', 'a:b*?'].map((name) => ({ name, mesh })), 'obj')));
  ok(w.join() === '_CON.obj,_nul.2.obj,Lid.obj,part.obj,con-rod.obj,a_b_.obj', 'Windows-safe names: ' + w.join(', '));

  // the part's color: a copy's own color, else the view's tint of its first placement
  const e = () => PL.printParts(asm, { buildPart: (pid) => m[pid] });
  ok(e().map((x) => x.color).join() === '#c8ced6,#b9c7d9,#d6cbb9', 'colors without a choice: the view\'s tints ' + e().map((x) => x.color));
  asm.instances[3].color = '#112233';
  ok(e()[2].color === '#112233', 'a copy\'s own color wins');

  // bodies of one part: only the body's own vertices, left where they are
  const both = merge(boxMesh(10, 10, 10), boxMesh(5, 20, 5, [30, 0, 0]));
  const bz = unzip(UI.bodiesZip([{ name: 'Boss', color: '#00ff00', mesh: { positions: both.positions, indices: both.indices.slice(0, 36) } }, { name: 'Pin', mesh: { positions: both.positions, indices: both.indices.slice(36) } }], 'Two', 'obj').data);
  const pv = text(bz['Pin.obj']).split('\n').filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number));
  ok(Object.keys(bz).join() === 'Boss.obj,Pin.obj,print-list.txt' && pv.length === 8 && Math.min(...pv.map((p) => p[0])) === 30 && Math.max(...pv.map((p) => p[2])) === 20, 'bodies: two files, 8 vertices each, in place and Z up');
  ok(/Pin\.obj: print 1; 5 × 5 × 20 mm/.test(text(bz['print-list.txt'])), 'bodies list: ' + text(bz['print-list.txt']).trim());
}

// ---- parts of an assembly
{
  const asm = A.newAssembly('Gearbox'), mk = (n) => P.newPart(n);
  const blk = A.insertPart(asm, mk('Block')), br = A.insertPart(asm, mk('Bracket')), cy = A.insertPart(asm, mk('Cylinder'));
  const cy2 = A.insertPart(asm, null, { pid: cy.part }), cy3 = A.insertPart(asm, null, { pid: cy.part });
  const meshes = { [blk.part]: boxMesh(40, 10, 30), [br.part]: boxMesh(40, 5, 30), [cy.part]: cyl(10, 30) };
  const list = PL.printParts(asm, { buildPart: (pid) => meshes[pid] });
  ok(list.length === 3 && list.map((e) => e.count).join() === '1,1,3' && list[2].name === 'Cylinder', 'three parts with counts 1, 1, 3');
  cy3.hidden = true;
  ok(PL.printParts(asm, { buildPart: (pid) => meshes[pid] })[2].count === 2, 'a hidden (suppressed) placement is not counted');
  cy.hidden = cy2.hidden = true;
  ok(PL.printParts(asm, { buildPart: (pid) => meshes[pid] }).length === 2, 'a part with every placement hidden is not listed');
  // a copy of the same part under another id (the same part and configuration) is one entry
  const dup = A.insertPart(asm, mk('Block')); asm.parts[dup.part].part = JSON.parse(JSON.stringify(asm.parts[blk.part].part)); asm.parts[dup.part].name = 'Block';
  const l2 = PL.printParts(asm, { buildPart: (pid) => meshes[pid] || boxMesh(1, 1, 1) });
  ok(l2.length === 2 && l2[0].count === 2 && l2[0].pids.length === 2, 'the same part under two ids is one entry (' + l2[0].count + ' copies)');
  // a sub-assembly's parts are listed (its members are placements like any other)
  const SUB = await import(DEV + '/asm-sub.js'), src = A.newAssembly('Sub'), sp = A.insertPart(src, mk('Pin')), sp2 = A.insertPart(src, null, { pid: sp.part });
  const host = A.newAssembly('Host'), hb = A.insertPart(host, mk('Plate'));
  SUB.insertSub(host, JSON.parse(A.toJSON(src)));
  const pm = {}; for (const pid of Object.keys(host.parts)) pm[pid] = boxMesh(5, 5, 5);
  const hl = PL.printParts(host, { buildPart: (pid) => pm[pid] });
  ok(hl.length === 2 && hl.find((e) => e.name === 'Pin')?.count === 2 && host.subs?.length === 1, 'a sub-assembly\'s parts are listed with their copies: ' + hl.map((e) => e.name + ' ×' + e.count).join(', '));
  // round trip of asm.print
  asm.print = { bed: [180, 200], gap: 7, copies: 'one', parts: { [br.part]: { down: [0, 0, 1], turns: 1, skip: false }, [cy.part]: { skip: true } } };
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.print.bed[0] === 180 && back.print.gap === 7 && back.print.copies === 'one' && back.print.parts[br.part].turns === 1 && back.print.parts[br.part].down.join() === '0,0,1' && back.print.parts[cy.part].skip === true, 'asm.print survives save and open');
  ok(A.fileVersion(asm) === A.fileVersion(Object.assign({}, asm, { print: undefined })), 'the key does not change the file version');
  const raw = JSON.parse(A.toJSON(asm)); raw.print = { bed: [-5, 1e9], gap: 'x', copies: 'many', parts: { p999: { skip: true }, [br.part]: { down: [0, 0, 0], turns: 'a' }, evil: { skip: true } } };
  const cleaned = A.readAssembly(raw).print;
  ok(cleaned.bed[0] === 220 && cleaned.gap === 5 && cleaned.copies === 'placed' && Object.keys(cleaned.parts).length === 0, 'a bad print block is read as defaults (untrusted data)');
  const raw2 = JSON.parse(A.toJSON(asm)); delete raw2.print; ok(A.readAssembly(raw2).print === undefined, 'no print key: none');
  // an older reader ignores the key: it builds the assembly from the keys it knows
  const known = ['format', 'version', 'name', 'seq', 'parts', 'instances', 'joints', 'views']; const old = Object.fromEntries(Object.entries(JSON.parse(A.toJSON(asm))).filter(([k]) => known.includes(k)));
  ok(!('print' in old) && A.readAssembly(JSON.stringify(old)).instances.length === asm.instances.length, 'a file without the key (what an older reader keeps) opens the same');
}

// ---- 0.16 MW.1113: fillPlate, one part as many times as fit
{
  const fp = (w, d, o = {}) => PL.fillPlate({ w, d }, { bedW: 220, bedD: 220, gap: 5, ...o });
  // an independent count: k rows upright (full width), the rest of the depth in turned rows; counted by walking along the bed, not by the formula
  const along = (len, s, gap) => { let c = 0, x = 0; while (x + s <= len + 1e-9) { c++; x += s + gap; } return c; };
  const indep = (w, d, W, D, gap) => {
    let best = Math.max(along(W, w, gap) * along(D, d, gap), along(W, d, gap) * along(D, w, gap));
    for (const [aw, ad, bw, bd] of [[w, d, d, w], [d, w, w, d]]) for (let k = 1; k <= along(D, ad, gap); k++) {
      const used = k * (ad + gap), left = D - used; best = Math.max(best, k * along(W, aw, gap) + (left > 0 ? along(W, bw, gap) * along(left, bd, gap) : 0));
    }
    return best;
  };
  const g = fp(40, 30);
  ok(g.items.length === 31 && indep(40, 30, 220, 220, 5) === 31, 'the 40 x 30 block: 31 copies, counted the long way too (' + g.items.length + ')');
  ok(g.items.filter((i) => i.turned).length === 6 && g.rows === 6, 'five rows upright and one row of six turned: ' + g.items.filter((i) => i.turned).length + ' turned, ' + g.rows + ' rows');
  ok(Math.max(along(220, 40, 5) * along(220, 30, 5), along(220, 30, 5) * along(220, 40, 5)) === 30, 'all one way gives 30');
  ok(fp(30, 30).items.length === 36, '30 x 30 on 220 with gap 5 gives 36');
  ok(fp(230, 10).items.length === 0 && fp(230, 10, { bedW: 300, bedD: 220 }).items.length === indep(230, 10, 300, 220, 5), 'a part 230 x 10: none on 220 x 220; on 300 x 220 the count found by hand (' + fp(230, 10, { bedW: 300, bedD: 220 }).items.length + ')');
  ok(fp(230, 10, { bedW: 300, bedD: 220 }).items.every((i) => !i.turned) && fp(10, 230, { bedW: 300, bedD: 220 }).items.every((i) => i.turned), 'a part is turned only when it does not fit upright');
  ok(fp(230, 230).items.length === 0 && fp(300, 5).items.length === 0, 'a copy larger than the bed both ways gives none');
  ok(fp(40, 30, { most: 7 }).items.length === 7 && fp(40, 30).items[0].copy === 1 && fp(40, 30).items[30].copy === 31, 'most caps the count; copies are numbered');
  ok(JSON.stringify(fp(40, 30)) === JSON.stringify(fp(40, 30)), 'the answer is always the same');
  // a typed number: the first n in row order, never more than fit
  const full = fp(40, 30).items, first12 = full.slice(0, 12);
  ok(first12.every((it, i) => it.y === full[i].y) && first12[0].x === 0 && first12[0].y === 0 && Math.max(...first12.map((i) => i.y)) <= full[12].y, '12 typed: the first twelve in row order, from the corner');
  // the printing window's plan: typed number, only-fit note, round bed, the file
  const UIc = await import(DEV + '/print-copies-ui.js');
  const block = boxMesh(40, 10, 30);   // 40 wide, 10 tall (Y), 30 deep: lies on its large face
  const set = { bed: [220, 220], round: false, gap: 5, down: null, turns: 0, copies: 'fit', n: 12 };
  const pf = UIc.copiesPlan(block, set), p12 = UIc.copiesPlan(block, { ...set, copies: 'n', n: 12 }), p99 = UIc.copiesPlan(block, { ...set, copies: 'n', n: 99 });
  ok(pf.shown === 31 && p12.shown === 12 && !p12.only && p99.shown === 31 && p99.only && p99.fit === 31, 'window plan: as many as fit 31, typed 12 gives 12, typed 99 gives 31 and says only 31 fit');
  const big = UIc.copiesPlan(boxMesh(230, 10, 230), set);
  ok(big.tooBig && big.shown === 0, 'a copy too big for the bed: none, flagged');
  const rd = UIc.copiesPlan(block, { ...set, bed: [200, 200], round: true });
  ok(rd.round && rd.items.every((it) => { const w = it.turned ? rd.box.d : rd.box.w, d = it.turned ? rd.box.w : rd.box.d; return [[it.x, it.y], [it.x + w, it.y], [it.x, it.y + d], [it.x + w, it.y + d]].every(([x, y]) => Math.hypot(x - 100, y - 100) <= 100 + 1e-6); }), 'a round bed: every copy inside the circle (' + rd.shown + ')');
  const file = UIc.copiesFile(pf, 'Block', 'Block');
  const xml = Buffer.from(unzip(file.data)['3D/3dmodel.model']).toString('utf8');
  ok(file.name === 'Block x31.3mf' && (xml.match(/<object /g) || []).length === 31 && /name="Block 31"/.test(xml), '3MF: one object for each of the 31 copies, named Block 1 … Block 31, file Block x31.3mf');
}
// no two boxes closer than the gap, none outside the bed, 200 random sizes with a fixed seed
{
  let seed = 20261219; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let bad = 0, total = 0;
  for (let n = 0; n < 200; n++) {
    const w = 5 + rnd() * 120, d = 5 + rnd() * 120, gap = Math.round(rnd() * 12), bedW = 100 + rnd() * 200, bedD = 100 + rnd() * 200, edge = rnd() < 0.2 ? 3 : 0;
    const r = PL.fillPlate({ w, d }, { bedW, bedD, gap, edge });
    const bx = r.items.map((it) => ({ x0: it.x, y0: it.y, x1: it.x + (it.turned ? d : w), y1: it.y + (it.turned ? w : d) }));
    total += bx.length;
    for (let i = 0; i < bx.length; i++) {
      const a = bx[i];
      if (a.x0 < edge - 1e-9 || a.y0 < edge - 1e-9 || a.x1 > bedW - edge + 1e-9 || a.y1 > bedD - edge + 1e-9) bad++;
      for (let j = i + 1; j < bx.length; j++) { const b = bx[j]; if (Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1) < gap - 1e-9) bad++; }
    }
    const best = Math.max(along2(bedW - 2 * edge, w, gap) * along2(bedD - 2 * edge, d, gap), along2(bedW - 2 * edge, d, gap) * along2(bedD - 2 * edge, w, gap));
    if (r.items.length < best) bad++;
  }
  ok(bad === 0 && total > 500, '200 random sizes: none outside the bed, none closer than the gap, never fewer than all one way (' + total + ' boxes)');
  function along2(len, s, gap) { let c = 0, x = 0; while (x + s <= len + 1e-9) { c++; x += s + gap; } return c; }
}
console.log(`\ntest-asm-print-plate: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
