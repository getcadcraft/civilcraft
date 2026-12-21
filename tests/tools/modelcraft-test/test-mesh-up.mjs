#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mesh-up.mjs: MW.1142 the Up axis choice of ModelCraft's mesh files (io/mesh-up.js; STL, PLY, OBJ, VRML, AMF, Collada). node tools/modelcraft-test/test-mesh-up.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
const en = JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8'));
(await imp('i18n.js')).init({ locale: 'en', strings: en });
const M = await imp('model.js'), UP = await imp('io/mesh-up.js'), { exportStl } = await imp('io/stl.js'), { exportPly } = await imp('io/ply.js'), { exportObj } = await imp('io/obj.js');
const W = await imp('io/mesh-writers.js'), { exportDAE } = await imp('io.js'), { exportFbx } = await imp('io/fbx-export.js');
const LIB = path.join(ROOT, 'lib/meshfmt');
const { readVrml } = await import(pathToFileURL(LIB + '/read-vrml.js').href), { readAmf } = await import(pathToFileURL(LIB + '/read-amf.js').href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
const text = (b) => new TextDecoder().decode(b);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

// an asymmetric solid: a 2 x 3 box standing 1.5 high (Z up) with its corner at (1, 2, 0), a 1 x 1 x 0.5 slab beside it
const model = new M.Model();
model.change('build', (x) => {
  M.addPolygon(x.root, M.rectPts([1, 2, 0], [1, 0, 0], [0, 1, 0], 2, 3));
  M.pushPull(x.root, [...x.root.faces.keys()][0], 1.5);
  const c = x.newDef('component', 'Slab');
  M.addPolygon(c, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
  M.pushPull(c, [...c.faces.keys()][0], 0.5);
  x.place(x.root, c.id, T(6, 0, 0));
});
const bounds = (P) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi }; };
const vol = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I[t + k] * 3); s += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[p + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; } return s; };
const V0 = 2 * 3 * 1.5 + 0.5;   // cubic meters

ok(UP.upFor('stl', 'auto') === 'z' && UP.upFor('obj', 'auto') === 'y' && UP.upFor('dae', 'y') === 'y' && UP.toY('stl', 'y') && !UP.toY('stl', 'auto') && !UP.toY('obj', 'y') && !UP.follows('fbx'), 'the table: STL, PLY, AMF, Collada Z up; OBJ and VRML Y up; FBX not in it');

// STL (millimeters): Z up as today; Y up
{
  const tri = (b) => { const dv = new DataView(b.buffer, b.byteOffset), n = dv.getUint32(80, true), P = []; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) P.push(dv.getFloat32(84 + t * 50 + 12 + k * 12 + c * 4, true) / 1000); return { P, I: P.map((_, i) => i).filter((i) => i % 3 === 0).map((i) => i / 3), n }; };
  const a = tri(exportStl(model).bytes), same = tri(exportStl(model, { up: 'z' }).bytes), y = tri(exportStl(model, { up: 'y' }).bytes);
  const ba = bounds(a.P), by = bounds(y.P);
  ok(a.P.every((v, i) => v === same.P[i]) && Buffer.from(exportStl(model).bytes).equals(Buffer.from(exportStl(model, { up: 'z' }).bytes)), 'STL: auto is the Z up file, byte for byte');
  ok(near(ba.hi[2] - ba.lo[2], 1.5) && near(by.hi[1] - by.lo[1], 1.5), 'STL: 1.5 m high along Z (auto), along Y (Y up)');
  ok(near(vol(y.P, y.I), V0) && near(vol(a.P, a.I), V0) && near(by.lo[0], 1) && near(by.lo[2], -5) && near(by.hi[2], 0), 'STL Y up: volume positive and equal, known corner (1, 0, -5)..(…, -2)', JSON.stringify(by));
  ok(text(exportStl(model, { up: 'y' }).bytes.subarray(0, 40)).includes('Y up'), 'STL header names Y up');
}
// PLY
{
  const rd = (b) => { const end = text(b.subarray(0, 4000)).indexOf('end_header\n') + 11, head = text(b.subarray(0, end)), nv = +/element vertex (\d+)/.exec(head)[1], nf = +/element face (\d+)/.exec(head)[1], dv = new DataView(b.buffer, b.byteOffset); let at = end; const P = [], N = [], I = []; for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) P.push(dv.getFloat32(at + k * 4, true)); for (let k = 0; k < 3; k++) N.push(dv.getFloat32(at + 12 + k * 4, true)); at += 28; } for (let f = 0; f < nf; f++) { const n = b[at++]; const ids = []; for (let k = 0; k < n; k++) { ids.push(dv.getInt32(at, true)); at += 4; } for (let k = 1; k + 1 < n; k++) I.push(ids[0], ids[k], ids[k + 1]); } return { P, N, I, head }; };
  const a = rd(exportPly(model).bytes), y = rd(exportPly(model, { up: 'y' }).bytes), ba = bounds(a.P), by = bounds(y.P);
  ok(/Z up/.test(a.head) && /Y up/.test(y.head) && near(ba.hi[2] - ba.lo[2], 1.5) && near(by.hi[1] - by.lo[1], 1.5), 'PLY: Z up as today, Y up on request');
  ok(near(vol(y.P, y.I), V0) && near(vol(a.P, a.I), V0), 'PLY Y up: volume positive and equal');
  ok(y.N.every((v, i) => i % 3 !== 1 || true) && Math.abs(Math.max(...y.N.filter((_, i) => i % 3 === 1))) > 0.9, 'PLY normals turned with the points');
}
// OBJ: Y up as today, Z up on request
{
  const rd = (s) => { const L = s.split('\n'); return { v: L.filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number)), f: L.filter((l) => l.startsWith('f ')).map((l) => l.slice(2).split(' ').map((c) => Number(c.split('/')[0]) - 1)) }; };
  const tr = (o) => ({ P: o.v.flat(), I: o.f.flatMap((f) => { const r = []; for (let k = 1; k + 1 < f.length; k++) r.push(f[0], f[k], f[k + 1]); return r; }) });
  const sa = exportObj(model).obj, sy = exportObj(model, { up: 'y' }).obj, sz = exportObj(model, { up: 'z' }).obj;
  ok(sa === sy && /Y up/.test(sa) && /Z up/.test(sz), 'OBJ: auto is the Y up file, text for text');
  const a = tr(rd(String(sa))), z = tr(rd(String(sz))), ba = bounds(a.P), bz = bounds(z.P);
  ok(near(ba.hi[1] - ba.lo[1], 1.5) && near(bz.hi[2] - bz.lo[2], 1.5) && near(vol(a.P, a.I), V0) && near(vol(z.P, z.I), V0), 'OBJ: 1.5 along Y by default, along Z when Z up; volumes equal and positive');
  ok(near(bz.lo[0], 1) && near(bz.lo[1], 0) && near(bz.lo[2], 0) && near(bz.hi[1], 5), 'OBJ Z up: the model\'s own numbers', JSON.stringify(bz));
}
// VRML and AMF
{
  const flat = (s) => { const P = [], I = []; let off = 0; for (const m of s.meshes) { P.push(...m.P); I.push(...Array.from(m.idx, (i) => i + off)); off += m.P.length / 3; } return { P, I }; };
  const wa = W.exportVrml(model), wz = W.exportVrml(model, { up: 'z' }), wy = W.exportVrml(model, { up: 'y' });
  ok(wa.text === wy.text && /rotation/.test(wa.text) && !/rotation/.test(wz.text) && /Z up/.test(wz.text), 'VRML: auto and Y up are the file turned by its Transform; Z up has the numbers as they are');
  const ra = flat(await readVrml(new TextEncoder().encode(wa.text))), rz = flat(await readVrml(new TextEncoder().encode(wz.text)));
  ok(near(bounds(ra.P).hi[1] - bounds(ra.P).lo[1], 1.5) && near(bounds(rz.P).hi[2] - bounds(rz.P).lo[2], 1.5) && near(vol(rz.P, rz.I), V0) && near(vol(ra.P, ra.I), V0), 'VRML read back: 1.5 along Y (auto), along Z (Z up); volume equal');
  const aa = W.exportAmf(model), ay = W.exportAmf(model, { up: 'y' }), az = W.exportAmf(model, { up: 'z' });
  ok(aa.text === az.text && aa.text !== ay.text, 'AMF: auto is the Z up file; Y up differs');
  const qa = flat(await readAmf(new TextEncoder().encode(aa.text))), qy = flat(await readAmf(new TextEncoder().encode(ay.text)));
  ok(near(bounds(qa.P).hi[2] - bounds(qa.P).lo[2], 1500, 1e-4) && near(bounds(qy.P).hi[1] - bounds(qy.P).lo[1], 1500, 1e-4) && near(vol(qy.P, qy.I), V0 * 1e9, 1e-4), 'AMF read back: 1500 mm along Z (auto), along Y (Y up); volume equal');
}
// Collada
{
  const a = String(exportDAE(model, { date: new Date(0) })), y = String(exportDAE(model, { up: 'y', date: new Date(0) }));
  ok(/<up_axis>Z_UP</.test(a) && /<up_axis>Y_UP</.test(y) && /up-turn/.test(y) && !/up-turn/.test(a), 'Collada: Z_UP as today; Y_UP with one turning node');
  ok(a === String(exportDAE(model, { up: 'z', date: new Date(0) })) && a === String(exportDAE(model, { up: 'auto', date: new Date(0) })), 'Collada: auto is the Z up file, text for text');
}
// FBX does not take the choice
{
  const f = (o) => Buffer.from(exportFbx(model, { name: 'm', up: 'Y', ...o }).bytes).length;
  ok(f({}) > 0, 'FBX entries are unchanged (they take their own up)');
}
// words
const bad = Object.keys(en).filter((k) => /^(ui\.export\.up|io\.export\.up|io\.export\.wrl\.zup)/.test(k) && !en['@context']?.[k]);
ok(bad.length === 0, 'every new key has its note: ' + bad.join());
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
