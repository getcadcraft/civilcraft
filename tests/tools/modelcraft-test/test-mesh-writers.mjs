#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mesh-writers.mjs — MW.1087: ModelCraft writes VRML and AMF (io/mesh-writers.js), read back with the shared readers.   node tools/modelcraft-test/test-mesh-writers.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(DEV, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const { Model } = await imp('model.js'), P = await imp('mesh/primitives.js'), W = await imp('io/mesh-writers.js'), R = await imp('io/meshfmt/index.js');
const { importScene } = await imp('io/meshfmt-import.js');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (d !== undefined ? ' — ' + d : '')); } };
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const m = new Model();
m.change('two', (x) => {
  const a = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Cube'), b = x.newMeshDef(P.makePrimitive('cube', { size: 0.5 }), 'Small');
  const i1 = x.place(x.root, a.id, I), i2 = x.place(x.root, b.id, at(2, 0, 0));
  x.root.insts.get(i1).color = '#ff0000'; x.root.insts.get(i2).color = '#0000ff';
});
const objs = W.meshObjects(m);
ok(objs.length === 2 && objs.map((o) => o.name).join() === 'Cube,Small' && objs[0].color === '#ff0000' && objs[1].color === '#0000ff', 'two top-level solids: two objects with their names and colors', JSON.stringify(objs.map((o) => [o.name, o.color])));
const bbox = (s) => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const k of s.meshes) for (let i = 0; i < k.P.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], k.P[i + a]); mx[a] = Math.max(mx[a], k.P[i + a]); } return { mn, mx }; };
const U = (t) => new TextEncoder().encode(t);
// meters, Z up in the model; VRML is Y up, the unit is meters
const v = W.exportVrml(m, { name: 'Pair' }), vs = await R.readMeshFormat('a.wrl', U(v.text));
ok(v.text.startsWith('#VRML V2.0 utf8') && v.report.objects === 2 && vs.meshes.length === 2, 'VRML: two shapes', v.report.objects);
{ const b = bbox(vs), size = [0, 1, 2].map((a) => b.mx[a] - b.mn[a]);   // Y up: 2.75 m wide in x, 1 m high in y, 1 m deep
  ok(Math.abs(size[0] - 2.75) < 1e-6 && Math.abs(size[1] - 1) < 1e-6 && Math.abs(size[2] - 1) < 1e-6, 'VRML size 2.75 x 1 x 1 m', size.join()); }
// back in through the importer: two solids, the same size
const A = new Model(); let rep;
A.change('in', (x) => { const r = importScene(x, vs, 'Pair'); rep = r.report; x.place(x.root, r.def.id, I); });
ok(rep.meshes === 2, 'import: two meshes', rep.meshes);
const bb = A.bbox(); ok(bb && Math.abs(bb.max[0] - bb.min[0] - 2.75) < 1e-6 && Math.abs(bb.max[2] - bb.min[2] - 1) < 1e-6, 'import: Z up again, 2.75 x 1 m', JSON.stringify(bb));
// AMF in millimeters
const a = W.exportAmf(m, { name: 'Pair' }), as = await R.readMeshFormat('a.amf', U(a.text));
ok(/unit="millimeter"/.test(a.text) && as.meshes.length === 2 && Math.abs(bbox(as).mx[0] - 2250) < 1e-6 && Math.abs(as.unit - 0.001) < 1e-12, 'AMF: two objects in millimeters (2250)', bbox(as).mx.join());
ok(Math.round(as.meshes[0].faceColors[0] * 255) === 255 && Math.round(as.meshes[1].faceColors[2] * 255) === 255, 'AMF colors');
const B = new Model(); B.change('in', (x) => { const r = importScene(x, as, 'Pair'); x.place(x.root, r.def.id, I); });
const bb2 = B.bbox(); ok(bb2 && Math.abs(bb2.max[0] - bb2.min[0] - 2.75) < 1e-6, 'AMF imported: 2.75 m wide again', JSON.stringify(bb2));
// faces drawn loose in the model: one more object, 'Model'
{ const M = await imp('model.js'); const L = new Model(); L.change('box', (x) => { M.addPolygon(x.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 3)); M.pushPull(x.root, [...x.root.faces.keys()][0], 1.5); });
  const o = W.meshObjects(L); ok(o.length === 1 && o[0].name === 'Model' && o[0].color === null && o[0].indices.length / 3 >= 12, 'loose faces: one object named Model, no color', JSON.stringify(o.map((q) => [q.name, q.indices.length / 3]))); }
// nothing: refused with words
const E = new Model(); const none = W.exportVrml(E), none2 = W.exportAmf(E);
ok(none.text === null && none2.text === null && none.report.objects === 0, 'an empty model gives no file');
const { t } = await imp('i18n.js'); ok(/no surface to write/.test(t('io.export.mesh.nothing')), 'the refusal is worded');
// .scad script (MW.1195): a box, a cylinder, and one cube component placed three times, each its own color
{
  const mdir = process.env.MANIFOLD_DIR || path.resolve(DEV, '../../../vendor/manifold-3d/current');
  const modm = await import(path.join(mdir, 'manifold.js')); const MF = await (modm.default || modm)(); MF.setup();
  const rz = (deg, x, y, z) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1]; };
  const S = new Model();
  S.change('s', (x) => {
    const box = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Box'), cyl = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.2, h: 1 }), 'Round');
    const comp = x.newMeshDef(P.makePrimitive('cube', { size: 0.5 }), 'Post'); x.defs.get(comp.id).kind = 'component';
    x.place(x.root, box.id, I); x.place(x.root, cyl.id, at(3, 0, 0));
    ['#ff0000', '#00ff00', '#0000ff'].forEach((col, k) => { const id = x.place(x.root, comp.id, rz(k * 90, 6 + k, k, 0)); x.root.insts.get(id).color = col; });
  });
  const r = W.exportScad(S, { name: 'Test set' });
  ok(r.text && r.report.objects === 3 && r.report.calls === 5 && r.report.open === 0, 'scad: box, cylinder, one component module and three calls', JSON.stringify(r.report));
  ok((r.text.match(/^module /gm) || []).length === 3 && (r.text.match(/multmatrix/g) || []).length === 3, 'scad: three modules, three multmatrix calls');
  ok(/^\/\/ Test set\n\/\/ millimeters, Z up\n/.test(r.text) && /color\(\[1, 0, 0\]\) multmatrix/.test(r.text) && /color\(\[0, 0, 1\]\) multmatrix/.test(r.text), 'scad: header comments, each copy painted at its call');
  const rs = await R.readMeshFormat('a.scad', U(r.text), { manifold: MF }), bsb = bbox(rs);
  const ex = S.bbox();   // meters
  ok(Math.abs(bsb.mx[0] - bsb.mn[0] - (ex.max[0] - ex.min[0]) * 1000) < 1e-3 && Math.abs(bsb.mx[1] - bsb.mn[1] - (ex.max[1] - ex.min[1]) * 1000) < 1e-3 && Math.abs(bsb.mx[2] - bsb.mn[2] - (ex.max[2] - ex.min[2]) * 1000) < 1e-3, 'scad: read back, the same overall size within 0.001 mm', JSON.stringify(bsb) + JSON.stringify(ex));
  ok(Math.abs(bsb.mn[0] - ex.min[0] * 1000) < 1e-3 && Math.abs(bsb.mn[1] - ex.min[1] * 1000) < 1e-3, 'scad: the turned copies land where the model puts them (no mirror)');
  const back = new Model(); let ov = 0; back.change('in', (x) => { const q = importScene(x, rs, 'Set'); x.place(x.root, q.def.id, I); });
  ok(back.bbox() && Math.abs(back.bbox().max[0] - ex.max[0]) < 1e-6, 'scad: imported into an empty model, same extent');
  void ov;
  const L = new Model(); { const M = await imp('model.js'); L.change('sheet', (x) => { M.addPolygon(x.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 3)); }); }
  const lo = W.exportScad(L, {}); ok(lo.text && lo.report.open === 1 && /OPEN/.test(lo.text), 'scad: loose faces are written and counted open', JSON.stringify(lo.report));
  ok(W.exportScad(new Model()).text === null, 'scad: an empty model gives no file');
}
// ---- 0.16 MW.1714: the unit of mesh files
{
  const { exportStl, readStl, importStl } = await imp('io/stl.js'), { exportObj, readObj, importObj } = await imp('io/obj.js'), { exportGltf } = await imp('io/gltf-write.js'), PR = await imp('print3d.js');
  const C = new Model(); C.change('b', (x) => { const a = x.newMeshDef(P.makePrimitive('cube', { size: 2 }), 'Box'); x.place(x.root, a.id, I); });
  const wide = (p) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return hi - lo; };
  const near = (a, b) => Math.abs(a - b) < 1e-4 * Math.max(1, b);
  const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
  ok(same(exportStl(C).bytes, exportStl(C, { unit: 'auto' }).bytes) && same(exportStl(C).bytes, exportStl(C, { unit: 'mm' }).bytes) && String(exportObj(C).obj) === String(exportObj(C, { unit: 'm' }).obj) && W.exportVrml(C).text === W.exportVrml(C, { unit: 'm' }).text && W.exportAmf(C).text === W.exportAmf(C, { unit: 'mm' }).text && same(exportGltf(C).bytes, exportGltf(C, { unit: 'm' }).bytes), 'mw1714 each format\'s own unit is its default, byte for byte');
  for (const [u, size] of [['mm', 2000], ['m', 2], ['in', 2 / 0.0254]]) {
    const st = readStl(exportStl(C, { unit: u }).bytes), ob = await readObj(String(exportObj(C, { unit: u }).obj));
    ok(near(wide(st.positions), size) && st.unit === u, 'mw1714 STL ' + u, wide(st.positions) + ' ' + st.unit);
    ok(near(wide(ob.positions), size) && ob.unit === u, 'mw1714 OBJ ' + u, wide(ob.positions) + ' ' + ob.unit);
    for (const [name, out] of [['wrl', W.exportVrml(C, { unit: u })], ['amf', W.exportAmf(C, { unit: u })]]) {
      const back = await R.readMeshFormat('a.' + name, U(out.text)), bb = bbox(back), k = back.unit || 1;
      ok(near((bb.mx[0] - bb.mn[0]) * k, 2), 'mw1714 ' + name + ' ' + u + ': 2 m again', (bb.mx[0] - bb.mn[0]) * k);
    }
    const back = new Model(); back.change('in', (x) => { const r = importStl(x, st, 'Box', { unit: st.unit || 'mm' }); x.place(x.root, r.def.id, I); });
    const back2 = new Model(); back2.change('in', (x) => { const r = importObj(x, ob, 'Box'); x.place(x.root, r.def.id, I); });
    const s1 = back.bbox(), s2 = back2.bbox();
    ok(near(s1.max[0] - s1.min[0], 2) && near(s2.max[0] - s2.min[0], 2), 'mw1714 ' + u + ' STL and OBJ read back at true size', (s1.max[0] - s1.min[0]) + ' ' + (s2.max[0] - s2.min[0]));
    const mesh = { positions: [0, 0, 0, 1000, 0, 0, 0, 1000, 0], indices: [0, 1, 2] }, z = PR.threeMF(mesh, { unit: u });
    ok(Buffer.from(z).toString('latin1').includes('<model unit="' + { mm: 'millimeter', m: 'meter', in: 'inch' }[u] + '"'), 'mw1714 3MF ' + u);
  }
  const J = (b) => { const d = new DataView(b.buffer, b.byteOffset); return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + d.getUint32(12, true)))); };
  const gm = J(exportGltf(C).bytes), gmm = J(exportGltf(C, { unit: 'mm' }).bytes), pos = (j) => j.accessors[j.meshes[0].primitives[0].attributes.POSITION];
  ok(near(pos(gm).max[0] - pos(gm).min[0], 2) && near(pos(gmm).max[0] - pos(gmm).min[0], 2000) && !gm.asset.extras && gmm.asset.extras.unit === 'millimeter', 'mw1714 glTF meters, and millimeters with the note');
}

console.log(`mesh-writers: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
