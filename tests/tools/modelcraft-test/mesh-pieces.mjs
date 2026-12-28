/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mesh-pieces.mjs — known answers for Separate loose pieces, Separate selection and Combine meshes (0.15:
 * dev/mesh/pieces.js and dev/mesh-parts-mc.js). Run by mesh.mjs, or on its own: node tools/modelcraft-test/mesh-pieces.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cubeLists } from './mesh.mjs';

export async function run({ ok, section, APP }) {
  const imp = (f) => import(path.join(APP, f));
  const { Mesh, FL_SHARP } = await imp('mesh.js');
  const M = await imp('model.js');
  const P = await imp('mesh/pieces.js');
  const UI = await imp('mesh-parts-mc.js');
  const cube = (o, paint) => { const { pts, faces } = cubeLists(o); const m = Mesh.fromLists(pts, faces); if (paint) { const i = m.paintIndex(paint); for (let f = 0; f < m.nf; f++) m.fMat[f] = i; } return m; };
  const at = (x, sx = 1) => [sx, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

  section('mesh: split into loose pieces, join several (0.15)');
  const three = P.joinMeshes([{ mesh: cube([0, 0, 0], '#ff0000'), m: at(0) }, { mesh: cube([0, 0, 0], '#00ff00'), m: at(3) }, { mesh: cube([0, 0, 0]), m: at(6), paint: '#0000ff' }]);
  ok(three.faceCount === 18 && three.vertexCount === 24 && three.paints.length === 3 && Math.abs(three.info().volume - 3) < 1e-12, 'three cubes joined: 18 faces, 24 points, 3 paints, volume 3');
  ok(P.pieceFaces(three).length === 3 && P.pieceFaces(three).every((g) => g.length === 6), 'three loose pieces of 6 faces');
  const s = P.splitMesh(three);
  ok(s.count === 3 && s.meshes.every((m) => m.faceCount === 6 && m.vertexCount === 8 && m.paints.length === 1 && m.info().closed), 'split: three closed cubes, each with only its own paint');
  ok(s.meshes.map((m) => m.facePaint(0)).join() === '#ff0000,#00ff00,#0000ff' && s.meshes[1].bounds().min[0] === 3, 'paints and places are kept');
  ok(P.splitMesh(three, 2).meshes === null && P.splitMesh(three, 2).count === 3, 'over the limit: the count, and nothing built');
  const one = cube([0, 0, 0]); one.addVertex(9, 9, 9);
  ok(P.splitMesh(one).count === 1 && P.splitMesh(one).meshes[0].vertexCount === 9, 'one piece stays one; a loose point stays with it');

  // layers: UVs and sharp edges follow their faces
  const uv = cube([0, 0, 0]); uv.addAttr('uv', 'corner', 2); const cs = uv.faceCorners(1);
  cs.forEach((h, k) => uv.setAttr('uv', h, [k / 4, 0.5])); uv.hFl[cs[0]] |= FL_SHARP; uv.hFl[uv.hTw[cs[0]]] |= FL_SHARP;
  const top = P.takeFaces(uv, [1]);
  ok(top.faceCount === 1 && top.vertexCount === 4 && top.faceCorners(0).map((h) => top.attrArray('uv')[h * 2]).join() === '0,0.25,0.5,0.75' && (top.hFl[top.faceCorners(0)[0]] & FL_SHARP) !== 0, 'take one face: its UVs and sharp edge come with it');
  // a mirrored part still faces out, with each corner's UV on the same point and the sharp edge on the same two points
  const flip = P.joinMeshes([{ mesh: uv, m: at(0, -1) }]);
  const byPoint = (m) => { const o = []; for (const h of m.faceCorners(1)) o.push([Math.abs(m.P[m.hV[h] * 3]), m.P[m.hV[h] * 3 + 1], m.attrArray('uv')[h * 2]].join(' ')); return o.sort().join(';'); };
  const sharp = (m) => { const o = []; for (let h = 0; h < m.nh; h++) if (m.hFl[h] & FL_SHARP) o.push([m.hV[h], m.head(h)].map((v) => [Math.abs(m.P[v * 3]), m.P[v * 3 + 1], m.P[v * 3 + 2]].join(' ')).sort().join('|')); return [...new Set(o)].join(';'); };
  ok(Math.abs(flip.info().volume - 1) < 1e-12 && byPoint(flip) === byPoint(uv) && sharp(flip) === sharp(uv), 'mirrored: volume +1, UVs and sharp edge on the same points');
  // colors: a part without them is white, not black
  const col = cube([0, 0, 0]); col.addAttr('color', 'corner', 4, 'f32', 1); for (let h = 0; h < col.nh; h++) col.setAttr('color', h, [1, 0, 0, 1]);
  const mix = P.joinMeshes([{ mesh: cube([0, 0, 0]), m: at(0) }, { mesh: col, m: at(2) }]);
  const c0 = mix.faceCorners(0)[0], c1 = mix.faceCorners(6)[0];
  ok(mix.getAttr('color', c0).join() === '1,1,1,1' && mix.getAttr('color', c1).join() === '1,0,0,1', 'colors: white where a part had none');

  // the commands on a model: one undo step each
  const model = new M.Model();
  const place = (x, color) => { const d = model.change('add', (mm) => { const def = mm.newMeshDef(cube([0, 0, 0]), 'Cube'); const iid = mm.place(mm.root, def.id, at(x)); if (color) mm.root.insts.get(iid).color = color; return iid; }); return d; };
  const ids = [place(0, '#ff0000'), place(3, '#00ff00'), place(6, '#00ff00')];
  const said = [];
  const host = { path: [], sel: ids.map((id) => ({ t: 'i', id })), setSel(x) { this.sel = x; } };
  const ui = UI.mountMeshParts({ model, host, print: (x) => said.push(x), ask: async () => 'apply', settle() {}, refresh() {} });
  const insts = () => [...model.root.insts.values()];
  const steps = model.undoStack.length;
  ok(await ui.combine() && insts().length === 1 && model.undoStack.length === steps + 1, 'combine: three placements become one, one undo step');
  const joined = model.def(insts()[0].def).mesh;
  ok(joined.faceCount === 18 && joined.paints.length === 2 && !insts()[0].color && joined.bounds().max[0] === 7, 'combine: placement paints went onto the faces; places kept');
  ok(ui.separate() && insts().length === 3, 'separate: three objects');
  ok(insts().map((i) => model.def(i.def).name).join() === 'Cube 1,Cube 2,Cube 3' || insts().map((i) => model.def(i.def).name).every((n, k) => n.endsWith(' ' + (k + 1))), 'separate: numbered names');
  ok(insts().map((i) => model.def(i.def).mesh.facePaint(0)).join() === '#ff0000,#00ff00,#00ff00', 'separate: materials kept');
  model.undo();
  ok(insts().length === 1 && model.def(insts()[0].def).mesh.faceCount === 18, 'undo: one object again');
  host.sel = [{ t: 'i', id: [...model.root.insts.keys()][0] }];
  // Separate selection, with a stand-in for the mesh edit tool
  const def = model.def(insts()[0].def);
  let picked = P.pieceFaces(def.mesh)[0];
  const tool = { path: [host.sel[0].id], get mesh() { return def.mesh; }, sel: { faces: () => picked, fit() {}, clear() {} }, selChanged() {} };
  ok(ui.separateSelection(tool) && insts().length === 2 && def.mesh.faceCount === 12 && model.def(insts()[1].def).mesh.faceCount === 6, 'separate selection: a new object of 6 faces, 12 stay');
  model.undo();
  ok(insts().length === 1 && model.def(insts()[0].def).mesh.faceCount === 18, 'undo: the faces are back and the new object gone');
  model.redo();
  ok(insts().length === 2 && model.def(insts()[0].def).mesh.faceCount === 12, 'redo');
  picked = []; said.length = 0;
  ok(!ui.separateSelection(tool) && said.length === 1, 'no faces selected: refused, and said');

  // holes (MW.704): the mark goes through Separate, Separate selection and Combine
  section('mesh: holes stay holes through Separate and Combine');
  const B = await imp('beginner.js');
  const fresh = (...shapes) => {
    const mm = new M.Model(), pid = shapes.map(([id, x]) => mm.change('add', (q) => q.place(q.root, B.buildShape(q, id, id).id, at(x))));
    const out = [], h = { path: [], sel: pid.map((id) => ({ t: 'i', id })), setSel(v) { this.sel = v; } };
    let answer = 'solid', asked = 0;
    const u = UI.mountMeshParts({ model: mm, host: h, print: (v) => out.push(v), ask: async () => { asked++; return answer; }, settle() {}, refresh() {} });
    const all = () => [...mm.root.insts.values()];
    return { mm, h, u, out, all, holes: () => all().map((i) => B.isHole(mm, i)).join(), selectAll: () => { h.sel = [...mm.root.insts.keys()].map((id) => ({ t: 'i', id })); }, say: (v) => { answer = v; }, asked: () => asked };
  };
  const two = fresh(['hole-cylinder', 0], ['hole-cylinder', 0.05]);
  ok(two.u.takes(two.h.sel.map((x) => x.id), true) && await two.u.combine() && two.all().length === 1 && two.holes() === 'true' && two.asked() === 0, 'two ready-made hole cylinders: one hole, not asked');
  const hm = two.mm.def(two.all()[0].def).mesh;
  ok(hm && hm.paints.length === 0 && two.all()[0].color === B.HOLE_COLOR && hm.info().closed, 'the hole mesh is closed and gray by its mark, not by face paint');
  ok(two.u.separate() && two.all().length === 2 && two.holes() === 'true,true' && /separated_holes|Separated into 2 holes/.test(two.out.at(-1)), 'separate: two holes');
  const before = two.mm.undoStack.length;
  two.mm.undo();
  ok(two.all().length === 1 && two.holes() === 'true' && two.mm.undoStack.length === before - 1, 'undo: one hole again');
  two.mm.redo();
  ok(two.all().length === 2 && two.holes() === 'true,true', 'redo: two holes');
  two.mm.undo();
  const back = new M.Model();
  back.load(JSON.parse(two.mm.snapshot()));
  ok([...back.root.insts.values()].every((i) => B.isHole(back, i)), 'saved and opened again: the mesh is still a hole');
  two.selectAll();
  two.mm.change('solid', (q) => B.setHole(q, q.root, two.h.sel.map((x) => x.id), false));
  ok(two.holes() === 'false' && !two.all()[0].color, 'Make it solid leaves no gray behind');
  const solo = fresh(['hole-cylinder', 0]), was = solo.mm.undoStack.length, defs = solo.mm.defs.size;
  ok(!solo.u.separate() && solo.out.length === 1 && solo.mm.undoStack.length === was && solo.mm.defs.size === defs, 'a single ready-made hole: nothing to separate, nothing changes');
  const both = fresh(['hole-box', 0], ['box', 0.05]);
  both.say('cancel');
  ok(!await both.u.combine() && both.asked() === 1 && both.all().length === 2 && both.holes() === 'true,false', 'a hole and a solid: asked; Cancel leaves them');
  both.say('hole');
  ok(await both.u.combine() && both.all().length === 1 && both.holes() === 'true' && both.mm.def(both.all()[0].def).mesh.paints.length === 0, 'pick hole: one gray hole');
  both.mm.undo(); both.selectAll(); both.say('solid');
  ok(await both.u.combine() && both.all().length === 1 && both.holes() === 'false' && !both.all()[0].color && !both.mm.def(both.all()[0].def).mesh.paints.includes(B.HOLE_COLOR), 'pick solid: one solid without the hole gray');
  both.selectAll();
  ok(both.u.separate() && both.holes() === 'false,false', 'and its pieces are solids');
  const sel = fresh(['hole-box', 0], ['hole-box', 0.05]);
  await sel.u.combine();
  const sd = sel.mm.def(sel.all()[0].def);
  const stool = { path: [sel.h.sel[0].id], get mesh() { return sd.mesh; }, sel: { faces: () => P.pieceFaces(sd.mesh)[0], fit() {}, clear() {} }, selChanged() {} };
  ok(sel.u.separateSelection(stool) && sel.all().length === 2 && sel.holes() === 'true,true', 'separate selection from a hole: both holes');
  const plain = fresh(['box', 0], ['box', 0.05]);
  ok(!await plain.u.combine() && plain.all().length === 2 && !plain.u.takes(plain.h.sel.map((x) => x.id), true), 'ready-made solid shapes alone are refused as before');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  await run({ ok, section: (s) => console.log(s), APP });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
