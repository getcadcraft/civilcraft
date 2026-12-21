#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mesh-up.mjs: MW.1142 the Up axis of mesh files (mesh-up.js, export-mesh.js, export.js STL) and the Facets grades (export-chord.js). node tools/partcraft-test/test-mesh-up.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const en = JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8'));
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: en });
const M = await import(DEV + '/export-mesh.js'), U = await import(DEV + '/mesh-up.js'), X = await import(DEV + '/export.js'), C = await import(DEV + '/export-chord.js');
const LIB = path.resolve(DEV, '../../../../../lib/meshfmt');
const { readVrml } = await import(LIB + '/read-vrml.js'), { readAmf } = await import(LIB + '/read-amf.js'), { measure } = await import(LIB + '/core.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const text = (b) => new TextDecoder().decode(b);
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// a part that is not symmetric: 10 wide (x), 40 high (Y, the part's up), 25 deep (z), its corner at (3, 0, 7); one corner cut keeps it from any mirror symmetry
const box = (x0, y0, z0, x, y, z) => {
  const v = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) v.push(x0 + a * x, y0 + b * y, z0 + c * z);
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
};
const volume = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I[t + k] * 3); s += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[p + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; } return s; };
const closed = (I) => { const e = new Set(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const key = I[t + k] + '>' + I[t + (k + 1) % 3]; if (e.has(key)) return false; e.add(key); } return [...e].every((k) => e.has(k.split('>').reverse().join('>'))); };
const bounds = (P) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi, size: hi.map((v, k) => v - lo[k]) }; };
const readStl = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = dv.getUint32(80, true), P = [], I = []; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { for (let c = 0; c < 3; c++) P.push(dv.getFloat32(84 + t * 50 + 12 + k * 12 + c * 4, true)); I.push(t * 3 + k); } return { P, I, n }; };
const readObj = (s) => { const L = s.split('\n'); return { v: L.filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number)), vn: L.filter((l) => l.startsWith('vn ')).map((l) => l.slice(3).split(' ').map(Number)), f: L.filter((l) => l.startsWith('f ')).map((l) => l.slice(2).split(' ').map((c) => Number(c.split('//')[0]) - 1)) }; };
const readPly = (b) => { const end = text(b.subarray(0, 4000)).indexOf('end_header\n') + 11, head = text(b.subarray(0, end)), nv = Number(/element vertex (\d+)/.exec(head)[1]), nf = Number(/element face (\d+)/.exec(head)[1]); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), P = [], I = []; let at = end; for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P.push(dv.getFloat64(at, true)); at += 8; } at += 3; } for (let i = 0; i < nf; i++) { at++; for (let k = 0; k < 3; k++) { I.push(dv.getInt32(at, true)); at += 4; } } return { P, I, head }; };

const mesh = box(3, 0, 7, 10, 40, 25), V0 = 10 * 40 * 25;
const part = { name: 'Block', studies: { render: { finish: 'paint-gloss', color: '#ff8000' } } };
const scene = M.partScene(part, mesh, 'file');

// ---- the table and the turn
ok(U.upFor('stl', 'auto') === 'z' && U.upFor('obj', 'auto') === 'y' && U.upFor('glb', 'z') === 'y' && U.upFor('3mf', 'y') === 'z' && U.upFor('ply', 'z') === 'z' && U.upFor('stl', 'y') === 'y', 'upFor: the table, GLB and 3MF fixed');
ok(U.isFixed('glb') && U.isFixed('3mf') && !U.isFixed('stl') && !U.isFixed('obj') && !U.isFixed('wrl'), 'isFixed');
{
  const z = U.turnToZ(3, 5, 7), back = U.turnToY(...z);
  ok(z.join() === '3,-7,5' && back.join() === '3,5,7', 'turnToZ (x,y,z) → (x,−z,y) and back');
  const t = U.turnMesh(mesh);
  ok(near(volume(t.positions, t.indices), V0) && closed(t.indices), 'a turned mesh keeps its volume sign (a turn, never a mirror)');
  ok(U.turnScene(scene).objects[0].matrix.join() === U.Z_TURN.join(), 'turnScene on an unplaced object: the turn');
}

// ---- STL: as each format expects = today's bytes (Z up); Y up = the model's own numbers
{
  const zUp = (x, y, z) => [x, -z, y];   // what export.js did before MW.1142
  const a = X.stlBinary(mesh, 'b'), n = readStl(a), want = [...mesh.indices].flatMap((i) => zUp(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]));
  ok(n.n === 12 && n.P.every((v, i) => v === Math.fround(want[i])), 'STL as each format expects: Z up exactly as before');
  ok(text(a.subarray(0, 22)) === 'PartCraft binary STL b', 'STL header unchanged');
  const y = readStl(X.stlBinary(mesh, 'b', { up: 'y' })), bz = bounds(n.P), by = bounds(y.P);
  ok(near(bz.size[2], 40) && near(by.size[1], 40), 'STL: 40 mm along Z (Z up), along Y (Y up)');
  ok(near(volume(y.P, y.I), V0, 1e-3) && near(volume(n.P, n.I), V0, 1e-3), 'STL: volume positive and equal in both');
  U.upPref.get = () => 'y';
  const viaPref = readStl(X.stlBinary(mesh, 'b'));
  ok(viaPref.P.every((v, i) => v === y.P[i]), 'STL follows the setting when no axis is passed');
  U.upPref.get = () => 'auto';
}

// ---- OBJ, PLY, VRML, AMF: auto = Y (today); Z up = 40 mm along Z, solid closed and right way out
const placed = { unit: 'mm' };
for (const kind of ['obj', 'ply', 'wrl', 'amf']) {
  const auto = M.writeMesh(kind, scene, 'Block', placed), expl = M.writeMesh(kind, scene, 'Block', { ...placed, up: 'y' }), z = M.writeMesh(kind, scene, 'Block', { ...placed, up: 'z' });
  ok(Buffer.from(auto.data).equals(Buffer.from(expl.data)) && auto.up === 'y', kind + ': As each format expects is the Y up file');
  let Pa, Ia, Pz, Iz;
  if (kind === 'obj') { const a = readObj(text(auto.data)), b = readObj(text(z.data)); Pa = a.v.flat(); Ia = a.f.flat(); Pz = b.v.flat(); Iz = b.f.flat(); ok(/millimeters, Z up/.test(text(z.data)) && /millimeters, Y up/.test(text(auto.data)), 'OBJ header names the axis'); ok(b.vn.every((n) => near(Math.hypot(...n), 1, 1e-5)), 'OBJ normals stay unit length'); }
  else if (kind === 'ply') { const a = readPly(auto.data), b = readPly(z.data); Pa = a.P; Ia = a.I; Pz = b.P; Iz = b.I; ok(/Z up/.test(b.head), 'PLY header names the axis'); }
  else { const rd = kind === 'wrl' ? readVrml : readAmf, a = await rd(auto.data), b = await rd(z.data); const flat = (s) => { const P = [], I = []; let off = 0; for (const m of s.meshes) { P.push(...m.P); I.push(...Array.from(m.idx, (i) => i + off)); off += m.P.length / 3; } return [P, I]; }; [Pa, Ia] = flat(a); [Pz, Iz] = flat(b); }
  const ba = bounds(Pa), bz = bounds(Pz);
  ok(near(ba.size[1], 40) && near(bz.size[2], 40) && near(bz.size[0], 10) && near(bz.size[1], 25), kind + ': 40 mm along Y by default, along Z when Z up — ' + bz.size);
  ok(near(volume(Pz, Iz), V0, 1e-3) && near(volume(Pa, Ia), V0, 1e-3) && closed(Iz), kind + ': Z up is closed, volume positive and equal (' + volume(Pz, Iz) + ')');
  // a known corner: the model's (3, 0, 7) is at (3, −7, 0) when turned; the lowest point of Y becomes the lowest of Z
  ok(near(bz.lo[0], 3) && near(bz.lo[1], -32) && near(bz.lo[2], 0), kind + ': known corner (3, -32, 0) — ' + bz.lo);
}
// the setting is read when no axis is passed
U.upPref.get = () => 'z';
{
  const r = M.writeMesh('ply', scene, 'Block'), g = M.writeMesh('glb', scene, 'Block'), gy = M.writeMesh('glb', scene, 'Block', { up: 'y' });
  ok(r.up === 'z' && /Z up/.test(text(r.data.subarray(0, 200))), 'PLY follows the setting');
  ok(g.up === 'y' && Buffer.from(g.data).equals(Buffer.from(gy.data)), 'GLB: Y up whatever is chosen');
  ok(/always Y up/.test(U.upWords('glb')) && /always Z up/.test(U.upWords('3mf', 'y')) && U.upWords('stl') === 'Z up.' && U.upWords('stl', 'y') === 'Y up.' && U.upSay('wrl') === '', 'status words: GLB and 3MF say their rule; STL names its axis');
}
U.upPref.get = () => 'auto';

// ---- an assembly saved as OBJ with Z up: the parts stand where they stood, turned as one
{
  const a = box(0, 0, 0, 10, 20, 10), world = new Map([['i1', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], ['i2', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 30, 5, 12, 1]]]);
  const asm = { name: 'Pair', parts: { p: { name: 'Cube', part: { name: 'Cube' } } }, instances: [{ id: 'i1', part: 'p', name: 'A' }, { id: 'i2', part: 'p', name: 'B' }] };
  const sc = M.assemblyScene(asm, new Map([['p', { mesh: a }]]), world, 'Pair');
  const y = readObj(text(M.writeMesh('obj', sc, 'Pair', { up: 'y' }).data)), z = readObj(text(M.writeMesh('obj', sc, 'Pair', { up: 'z' }).data));
  ok(y.v.length === 16 && z.v.length === 16 && y.v.every((p, i) => near(z.v[i][0], p[0]) && near(z.v[i][1], -p[2]) && near(z.v[i][2], p[1])), 'assembly OBJ Z up: every point is the placed Y up point turned (x, −z, y)');
  const dist = (P, i, j) => Math.hypot(...P[i].map((c, k) => c - P[j][k]));
  ok(near(dist(y.v, 0, 8), dist(z.v, 0, 8), 1e-9), 'the distance between the two copies is unchanged');
  ok(volume(z.v.flat(), z.f.flat().slice(0, 36)) > 0, 'a copy stays right way out');
}

// ---- Facets: the grades are chord tolerances; Own tolerance is the typed one
ok(C.FACET_GRADES.coarse === 0.2 && C.FACET_GRADES.normal === 0.05 && C.FACET_GRADES.fine === 0.01, 'grades 0.2, 0.05 and 0.01 mm');
ok(C.effectiveChord(null, '') === null && C.effectiveChord('0.3', '') === 0.3 && C.effectiveChord(0.3, 'fine') === 0.01 && C.effectiveChord(null, 'bogus') === null, 'effectiveChord: own value unless a grade is chosen');
ok(C.countFor(0.01, 10) > C.countFor(0.2, 10) && C.countFor(0.05, 10) > C.countFor(0.2, 10), 'Fine asks for more facets than Coarse (10 mm radius: ' + C.countFor(0.2, 10) + ', ' + C.countFor(0.05, 10) + ', ' + C.countFor(0.01, 10) + ')');

// ---- words
const keys = Object.keys(en).filter((k) => k.startsWith('mw1142.') && !en['@context']?.[k]);
ok(keys.length === 0, 'every mw1142 key has its note: ' + keys.join());
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
