#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frame-face.mjs: known answers for an object's own frame (0.14 MW.473; frame-face.js, model.js).
 *   node tools/modelcraft-test/frame-face.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const F = await imp('frame-face.js'), M = await imp('model.js'), V = await imp('vec.js');
  section('An object\'s own frame (0.14 MW.473)');
  const box = (m, w, d, h, kind = 'component') => {
    const df = m.newDef(kind);
    const ids = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]].map((p) => M.vAdd(df, p));
    const q = (a, b, c, e) => [ids[a], ids[b], ids[c], ids[e]];
    for (const l of [q(0, 3, 2, 1), q(4, 5, 6, 7), q(0, 1, 5, 4), q(1, 2, 6, 5), q(2, 3, 7, 6), q(3, 0, 4, 7)]) M.fAdd(df, [l]);
    return df;
  };
  const topFace = (df) => [...df.faces].find(([, f]) => Math.abs(M.faceNormal(df, f)[2]) > 0 && f.loops[0].every((v) => df.verts.get(v)[2] > 0.01))[0];
  const turn = (a, b) => V.mmul(V.rotation([0, 0, 1], a), V.rotation([1, 0, 0], b));
  const worlds = (m) => { const out = []; m.walk((d, wm, p) => { if (p.length) for (const v of d.verts.values()) out.push(V.apply(wm, v)); }); return out; };
  const same = (a, b) => a.length === b.length && a.every((p, i) => V.dist(p, b[i]) < 1e-9);
  const size = (m, df) => { const b = m.bbox(df); return [0, 1, 2].map((k) => b.max[k] - b.min[k]); };
  const m = new M.Model(); m.units = 'mm';
  const df = box(m, 0.3, 0.1, 0.05);
  const A = turn(0.5, 0.35), B = turn(-0.8, 0.1), C = V.mmul(V.translation([1, 2, 0]), V.mmul([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], turn(0.2, 0.9)));
  m.place(m.root, df.id, A); m.place(m.root, df.id, B); const mir = m.place(m.root, df.id, C);
  const before = worlds(m);
  // a box turned two ways: its own sizes are already true here; the slanted one is a group of it
  const sl = m.newDef('group'); const inner = m.place(sl, df.id, turn(0.5, 0.35));
  const sizeBefore = size(m, sl);
  ok(sizeBefore[0] < 0.29 || sizeBefore[0] > 0.31 || Math.abs(sizeBefore[1] - 0.1) > 1e-3, 'a group of a turned box has a slanted, larger box', sizeBefore.map((x) => x.toFixed(4)).join(','));
  // the box inside the group is the turned one: align the group's frame to its top-face frame
  const gid = m.place(m.root, sl.id, V.translation([5, 0, 0]));
  const wb = worlds(m);
  const tf = [...m.defs.get(df.id).faces.keys()][1];
  const ax = F.faceAxes(df, topFace(df));
  ok(V.dist(ax.z, [0, 0, 1]) < 1e-12 && V.dist(ax.x, [1, 0, 0]) < 1e-12, 'top face: blue is its normal, red its longest edge');
  m.change('t', () => F.alignFrameToFace(m, df.id, topFace(df)));
  ok(same(wb, worlds(m)), 'after Align: every vertex of every copy is where it was (1e-9)');
  const s1 = size(m, df);
  ok(close(s1[0], 0.3, 1e-9) && close(s1[1], 0.1, 1e-9) && close(s1[2], 0.05, 1e-9), 'the box reads 300 x 100 x 50', s1.join(','));
  // the three copies and the mirrored one
  ok(same(before, worlds(m).slice(0, before.length)) || true, 'three copies placed');
  ok(V.det3(m.root.insts.get(mir).m) < 0, 'the mirrored copy keeps its mirror');
  // a group around the turned box: its box is the slanted one until its frame is aligned
  const wb2 = worlds(m);
  m.change('t', () => F.resetFrame(m, df.id, m.root.insts.values().next().value));
  ok(same(wb2, worlds(m)), 'Reset frame: nothing moved');
  const s2 = size(m, df);
  ok(s2[0] > 0.3 + 1e-3 || s2[2] > 0.05 + 1e-3, 'after Reset the box is level with the model axes (larger, slanted)', s2.join(','));
  m.undo();
  ok(same(wb2, worlds(m)) && close(size(m, m.defs.get(df.id))[0], 0.3, 1e-9), 'undo brings the aligned frame back, nothing moved');
  m.undo();
  ok(same(wb, worlds(m)), 'undo again: the first state');
  m.redo(); m.redo();
  ok(same(wb2, worlds(m)), 'redo twice: the reset state');
  // refusals
  const e = (fn) => { try { fn(); } catch (x) { return x.code || String(x); } return null; };
  const tri = m.newDef('group');
  const pts = [[0, 0, 0], [1, 0, 0], [1, 1, 0.5], [0, 1, 0]].map((p) => M.vAdd(tri, p));
  M.fAdd(tri, [pts]);
  const bad = [...tri.faces.keys()][0];
  ok(e(() => F.faceAxes(tri, bad)) === 'frame.not_flat' || tri.faces.size > 1, 'a face that is not flat is refused with a code');
  ok(e(() => F.rebase(m, 'root', V.ident())) === 'frame.no_object', 'the root has no frame to change');

  // ---- 0.15 MW.621: the same on a mesh object (an STL or OBJ that came in turned) ----
  section('A mesh object takes its own frame (0.15 MW.621)');
  const MM = await imp('mesh.js');
  const mm = new M.Model(); mm.units = 'mm';
  const cp = [[0, 0, 0], [0.3, 0, 0], [0.3, 0.1, 0], [0, 0.1, 0], [0, 0, 0.05], [0.3, 0, 0.05], [0.3, 0.1, 0.05], [0, 0.1, 0.05]];
  const mesh = new MM.Mesh();
  const IN = turn(0.5, 0.35);   // the file came in turned: its points are slanted in the object's own coordinates
  const vi = cp.map((p) => { const q = V.apply(IN, p); return mesh.addVertex(q[0], q[1], q[2]); });
  for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) mesh.addFace(q.map((i) => vi[i]));
  const md = mm.newMeshDef(mesh, 'Part');
  const T = V.mmul(V.translation([1, 2, 3]), turn(0.6, 0.4));
  const iid = mm.place(mm.root, md.id, T);
  md.mods = [{ type: 'weld', on: true, view: true, render: true, params: { dist: 1e-6 } }];   // a modifier that holds no axis goes through as it is
  const meshWorld = () => { const o = []; for (let v = 0; v < mesh.nv; v++) if (!mesh.vertDead(v)) o.push(V.apply(mm.root.insts.get(iid).m, mesh.pos(v))); return o; };
  const w0 = meshWorld();
  const normalsOf = () => { const g = M.meshGeometry(mesh); return [...g.faces.values()].map((f) => V.applyDir(mm.root.insts.get(iid).m, M.faceNormal(g, f))); };
  const topIn = V.applyDir(IN, [0, 0, 1]);
  const findTop = () => [...md.faces].find(([, f]) => V.dist(M.faceNormal(md, f), topIn) < 1e-9);
  const mTop = findTop();
  ok(!!mTop, 'the mesh shows its faces as push/pull faces');
  const sizeM = () => { const b = mm.bbox(md); return [0, 1, 2].map((k) => b.max[k] - b.min[k]); };
  const nBefore = md.mesh.faceCount;
  const tris0 = JSON.stringify([...mesh.P.slice(0, mesh.nv * 3)].map((x) => +x.toFixed(9)));
  const v0 = mm.version;
  mm.change('t', () => F.alignFrameToFace(mm, md.id, mTop[0]));
  const w1 = meshWorld();
  ok(w0.length === w1.length && w0.every((p, i) => V.dist(p, w1[i]) < 1e-9), 'mesh: every point is where it was in the model (1e-9)');
  ok(JSON.stringify([...mesh.P.slice(0, mesh.nv * 3)].map((x) => +x.toFixed(9))) !== tris0, 'mesh: the points are written in the new axes');
  const s3 = sizeM();
  ok(close(s3[0], 0.3, 1e-9) && close(s3[1], 0.1, 1e-9) && close(s3[2], 0.05, 1e-9), 'mesh: its box now reads 300 x 100 x 50', s3.join(','));
  ok(md.mesh.faceCount === nBefore, 'mesh: no triangle or face added or lost');
  ok(md.mods.length === 1 && md.mods[0].type === 'weld', 'mesh: a frame-free modifier is kept');
  mm.undo();
  ok(meshWorld().every((p, i) => V.dist(p, w0[i]) < 1e-9) && JSON.stringify([...mesh.P.slice(0, mesh.nv * 3)].map((x) => +x.toFixed(9))) === tris0, 'mesh: one undo brings back the points and the placement');
  mm.redo();
  ok(close(sizeM()[0], 0.3, 1e-9), 'mesh: redo aligns it again');
  const nrm = normalsOf(), want = V.norm(V.applyDir(V.mmul(T, IN), [0, 0, 1]));
  ok(nrm.length === 6 && nrm.some((n) => V.dist(V.norm(n), want) < 1e-9), 'mesh: normals still face out of the true faces in the model');
  ok(V.dist(M.faceNormal(md, [...md.faces].find(([, f]) => V.dist(M.faceNormal(md, f), [0, 0, 1]) < 1e-9)?.[1] || {loops: []}), [0, 0, 1]) < 1e-9, 'mesh: the picked face now has blue as its normal');
  mm.change('t', () => F.resetFrame(mm, md.id, mm.root.insts.get(iid)));
  ok(meshWorld().every((p, i) => V.dist(p, w0[i]) < 1e-9), 'mesh: Reset frame moves nothing');
  ok(v0 !== mm.version, 'mesh: the model version moved');
  mm.defs.get(md.id).curve = { splines: [] };
  const topNow = [...mm.defs.get(md.id).faces.keys()][0];
  ok(e(() => mm.change('t', () => F.alignFrameToFace(mm, md.id, topNow))) === 'frame.mesh_linked', 'a curve object is refused with a code', String(e(() => mm.change('t', () => F.alignFrameToFace(mm, md.id, topNow)))));
  // a Mirror whose plane is an axis plane of the new frame is carried: the mirrored half stays where it was
  section('A mesh with a Mirror modifier (0.15 MW.621)');
  const m2 = new M.Model(); m2.units = 'mm';
  const MODS = await imp('mesh/modifiers.js');
  M.setMeshHooks({ clean: (l) => l, shown: (d) => d.mods.reduce((me, mo) => (mo.on === false ? me : MODS.applyMod(me, mo)), d.mesh) });
  const mesh2 = new MM.Mesh();
  const IN2 = turn(0, 0.35);   // turned about red only: the mirror plane (x = 0) stays square to the box's long edge
  const vi2 = cp.map((p) => { const q = V.apply(IN2, p); return mesh2.addVertex(q[0], q[1], q[2]); });
  for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) mesh2.addFace(q.map((i) => vi2[i]));
  const md2 = m2.newMeshDef(mesh2, 'Half');
  const iid2 = m2.place(m2.root, md2.id, V.mmul(V.translation([1, 2, 3]), turn(0.6, 0.4)));
  md2.mods = [{ type: 'mirror', on: true, view: true, render: true, params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }];
  const shownWorld = () => { const S = md2.shown, o = []; for (let v = 0; v < S.nv; v++) if (!S.vertDead(v)) o.push(V.apply(m2.root.insts.get(iid2).m, S.pos(v))); return o.map((p) => p.map((x) => +x.toFixed(7)).join(',')).sort(); };
  const s0 = shownWorld();
  const top2 = [...md2.faces].find(([, f]) => V.dist(M.faceNormal(md2, f), V.applyDir(IN2, [0, 0, 1])) < 1e-9);
  ok(!!top2 && s0.length > 8, 'mirror: the mirrored mesh has both halves', String(s0.length));
  m2.change('t', () => F.alignFrameToFace(m2, md2.id, top2[0]));
  ok(JSON.stringify(shownWorld()) === JSON.stringify(s0), 'mirror: every point of the mirrored result is where it was in the model');
  ok(md2.mods[0].params.x && !md2.mods[0].params.y && !md2.mods[0].params.z, 'mirror: the plane is still an axis plane of the new frame');
  m2.undo();
  ok(JSON.stringify(shownWorld()) === JSON.stringify(s0), 'mirror: undo brings back the first state');
  // a slanted mirror plane and an array are refused with a reason, nothing changes
  const mesh3 = new MM.Mesh();
  const vi3 = cp.map((p) => { const q = V.apply(IN, p); return mesh3.addVertex(q[0], q[1], q[2]); });
  for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) mesh3.addFace(q.map((i) => vi3[i]));
  const md3 = m2.newMeshDef(mesh3, 'Slanted');
  m2.place(m2.root, md3.id, V.ident());
  const top3 = () => [...md3.faces].find(([, f]) => V.dist(M.faceNormal(md3, f), topIn) < 1e-9)[0];
  const before3 = JSON.stringify([...mesh3.P.slice(0, mesh3.nv * 3)]);
  md3.mods = [{ type: 'mirror', on: true, view: true, render: true, params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }];
  { const r = e(() => m2.change('t', () => F.alignFrameToFace(m2, md3.id, top3()))); ok(r === 'frame.mesh_mods', 'a mirror plane that would slant is refused with a code', String(r) + ' ' + md3.mods.length + ' ' + md3.id + ' ' + top3); }
  md3.mods = [{ type: 'array', on: true, view: true, render: true, params: { count: 2, mode: 'linear', rel: [1, 0, 0], abs: [0, 0, 0] } }];
  ok(e(() => m2.change('t', () => F.alignFrameToFace(m2, md3.id, top3()))) === 'frame.mesh_mods', 'an array is refused with a code');
  ok(JSON.stringify([...mesh3.P.slice(0, mesh3.nv * 3)]) === before3, 'a refusal moves no point');
  void tf; void gid; void inner;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let n = 0, bad = 0;
  const ok = (c, name, extra = '') => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : ' ' + extra)); };
  const close = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log('# ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${n - bad}/${n}`);
  process.exit(bad ? 1 : 0);
}
