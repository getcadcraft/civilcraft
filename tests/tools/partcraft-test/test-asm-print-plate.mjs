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
console.log(`\ntest-asm-print-plate: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
