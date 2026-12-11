#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * soften-weld.mjs: known answers for the Soften edges panel, Weld edges and Explode curve (0.14 MW.237; soften-weld.js).
 *   node tools/modelcraft-test/soften-weld.mjs      on its own (also times a plan and a preview copy on a large cylinder)
 *   run({ok, section, APP})                         from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const S = await imp('soften-weld.js'), M = await imp('model.js'), ME = await imp('mesh.js'), V = await imp('vec.js');
  const softN = (d) => [...d.edges.values()].filter((e) => e.soft).length;
  const hiddenN = (d) => [...d.edges.values()].filter((e) => e.hidden).length;
  const ring = (n) => Array.from({ length: n }, (_, i) => [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n), 0]);
  /** A group holding an n-sided cylinder with every edge hard; → {model, iid, defId}. */
  const grouped = (pts) => {
    const model = new M.Model(); model.units = 'm';
    let iid;
    model.change('make', (m) => {
      M.addPolygon(m.root, pts, [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()][0], 2);
      for (const e of m.root.edges.values()) delete e.soft;
      iid = m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].map((id) => ({ t: 'e', id }))));
    });
    if (typeof iid !== 'number') iid = [...model.root.insts.keys()][0];
    return { model, iid, defId: model.root.insts.get(iid).def };
  };
  const soften = (g, deg, opts) => {
    const set = S.softenTargets(g.model, [], [{ t: 'i', id: g.iid }]);
    const prep = S.softenPrep(g.model, set.targets);
    return { set, prep, plan: S.softenPlan(g.model, prep, deg, opts) };
  };

  section('Soften panel: which edges turn soft (0.14 MW.237)');
  const cube = grouped([[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]]);
  for (const [deg, want] of [[0, 0], [20, 0], [90, 12], [180, 12]]) ok(soften(cube, deg).plan.soft === want, `cube at ${deg}°: ${want} of 12 edges soft`);
  const cyl = grouped(ring(24));
  ok(soften(cyl, 0).prep.edges === 72, '24-sided cylinder: 72 edges between two faces');
  for (const [deg, want] of [[0, 0], [14.9, 0], [15, 24], [20, 24], [89.9, 24], [90, 72], [180, 72]]) ok(soften(cyl, deg).plan.soft === want, `24-sided cylinder at ${deg}°: ${want} edges soft`);

  section('Soften panel: preview leaves the model alone, Apply is one undo step');
  const before = JSON.stringify(cyl.model.toJSON()), steps = cyl.model.undoStack.length, version = cyl.model.version;
  const { plan } = soften(cyl, 20);
  const shadow = S.shadowDefs(cyl.model, plan).get(cyl.defId);
  ok(softN(shadow) === 24 && softN(cyl.model.def(cyl.defId)) === 0, 'the preview copy has 24 soft edges, the model none');
  ok(M.smoothNormals(shadow).size > 0 && M.smoothNormals(cyl.model.def(cyl.defId)).size === 0, 'the preview copy shades smooth');
  ok(JSON.stringify(cyl.model.toJSON()) === before && cyl.model.undoStack.length === steps && cyl.model.version === version, 'no change to the file form, the undo stack or the version');
  cyl.model.change('Soften edges', (m) => S.writeSoften(m, plan), [...plan.byDef.keys()]);
  ok(softN(cyl.model.def(cyl.defId)) === 24 && cyl.model.undoStack.length === steps + 1, 'Apply: 24 soft edges, one undo step');
  cyl.model.undo();
  ok(softN(cyl.model.def(cyl.defId)) === 0 && JSON.stringify(cyl.model.toJSON()) === before, 'one Undo restores them');

  section('Soften panel: smooth shading off, edges in one plane, a selection of faces');
  const flat = soften(cyl, 20, { smooth: false });
  cyl.model.change('s', (m) => S.writeSoften(m, flat.plan), [cyl.defId]);
  ok(hiddenN(cyl.model.def(cyl.defId)) === 24 && softN(cyl.model.def(cyl.defId)) === 0 && M.smoothNormals(cyl.model.def(cyl.defId)).size === 0, 'smooth off: 24 hidden edges, flat shading');
  const back = soften(cyl, 0, { smooth: false });
  cyl.model.change('s', (m) => S.writeSoften(m, back.plan), [cyl.defId]);
  ok(hiddenN(cyl.model.def(cyl.defId)) === 0, 'smooth off at 0°: shown again');
  // a 2 x 1 floor drawn as two squares: the middle edge lies in one plane
  const model = new M.Model(); model.units = 'm';
  model.change('f', (m) => { M.addPolygon(m.root, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 0, 1]); M.addPolygon(m.root, [[1, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0]], [0, 0, 1]); });
  const faces = [...model.root.faces.keys()].map((id) => ({ t: 'f', id }));
  const set = S.softenTargets(model, [], faces), prep = S.softenPrep(model, set.targets);
  ok(prep.edges === 1, 'two squares sharing a side: one candidate edge from the selected faces');
  ok(S.softenPlan(model, prep, 0).soft === 1, 'in one plane, box on: soft even at 0°');
  const left = S.softenPlan(model, prep, 90, { coplanar: false });
  ok(left.soft === 0 && left.changed === 0, 'in one plane, box off: left as it is');

  section('Soften panel: a mesh object (an imported file)');
  const g = new M.Model(); g.units = 'm';
  const src = grouped(ring(24));
  const { mesh } = M.meshFromGeometry(src.model.def(src.defId));
  let mid;
  g.change('mesh', (m) => { const d = m.newMeshDef(mesh, 'imported'); mid = d.id; m.place(m.root, d.id, V.ident()); });
  const gi = [...g.root.insts.keys()][0];
  const mset = S.softenTargets(g, [], [{ t: 'i', id: gi }]), mprep = S.softenPrep(g, mset.targets);
  const sharp = (m) => { let n = 0; for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && m.hTw[h] > h && (m.hFl[h] & ME.FL_SHARP)) n++; return n; };
  ok(mprep.meshes === 1 && mprep.edges === 72 && sharp(g.def(mid).mesh) === 72, `mesh cylinder: 72 candidate edges, all sharp (${mprep.edges}, ${sharp(g.def(mid).mesh)})`);
  const mp = S.softenPlan(g, mprep, 20);
  const ms = S.shadowDefs(g, mp).get(mid);
  ok(sharp(ms.mesh) === 48 && sharp(g.def(mid).mesh) === 72, 'preview copy: 48 sharp; the mesh itself unchanged');
  g.change('s', (m) => S.writeSoften(m, mp), [mid]);
  ok(sharp(g.def(mid).mesh) === 48, 'Apply: 24 side edges no longer sharp');
  g.undo();
  ok(sharp(g.def(mid).mesh) === 72, 'one Undo restores the mesh');

  section('Weld edges and Explode curve (0.14 MW.237)');
  const lines = (pts) => {
    const m = new M.Model(); m.units = 'm';
    m.change('l', (x) => { for (const [a, b] of pts) M.addEdge(x.root, a, b); });
    return m;
  };
  const seg = (P) => P.slice(1).map((p, i) => [P[i], p]);
  const sPts = [[0, 0, 0], [1, 0, 0], [1.5, 0.5, 0], [1, 1, 0], [0.5, 1.5, 0], [1, 2, 0], [2, 2, 0]];
  const s = lines(seg(sPts));
  const w = s.change('w', (x) => S.weldEdges(x.root, [...x.root.edges.keys()]), ['root']);
  const cids = new Set([...s.root.edges.values()].map((e) => e.curve));
  ok(w.curves === 1 && w.branches === 0 && w.edges.length === 6 && cids.size === 1 && M.CURVE_ID.test([...cids][0]), 'six lines end to end: one curve');
  const info = M.curveInfo(s.root, [...cids][0]);
  ok(info.segs === 6 && !info.closed && info.verts.length === 7, 'the curve runs end to end');
  ok(S.weldEdges(s.root, [...s.root.edges.keys()]).already === 1, 'welding it again changes nothing');
  const copy = new M.Model();
  copy.load(JSON.parse(JSON.stringify(s.toJSON())));
  ok(new Set([...copy.root.edges.values()].map((e) => e.curve)).size === 1 && [...copy.root.edges.values()].every((e) => e.curve), 'the curve is kept in the file');
  // Follow me along it with a small circle across its start
  const prof = M.ngonPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.05, 12);
  s.change('c', (x) => M.addPolygon(x.root, prof, [1, 0, 0]));
  const fid = [...s.root.faces.keys()][0];
  const path6 = M.curveEdges(s.root, [...cids][0]);
  const fm = s.change('fm', (x) => M.followMe(x.root, fid, path6), ['root']);
  ok(fm.faces.length > 6 * 12 - 1 && !fm.closed, `Follow me runs along the welded curve (${fm.faces.length} faces)`);
  s.undo();
  const ex = s.change('x', (x) => S.explodeCurves(x.root, [M.curveEdges(x.root, [...cids][0])[0]]), ['root']);
  ok(ex.curves === 1 && ex.edges.length === 6 && [...s.root.edges.values()].every((e) => !e.curve), 'Explode curve: six separate lines again');

  const sq = lines(seg([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 0]]));
  const faceN = sq.root.faces.size;
  const wq = S.weldEdges(sq.root, [...sq.root.edges.keys()]);
  const qid = [...sq.root.edges.values()][0].curve;
  ok(wq.curves === 1 && M.curveInfo(sq.root, qid).closed && sq.root.faces.size === faceN, 'a closed loop: one closed curve, its face stays');
  ok(M.pushPull(sq.root, [...sq.root.faces.keys()][0], 1).ok && sq.root.faces.size === 6, 'Push/pull on the welded outline makes a box');

  const yl = lines([[[0, 0, 0], [1, 0, 0]], [[0, 0, 0], [-1, 1, 0]], [[0, 0, 0], [-1, -1, 0]]]);
  const wy = S.weldEdges(yl.root, [...yl.root.edges.keys()]);
  ok(wy.curves === 0 && wy.branches === 1 && [...yl.root.edges.values()].every((e) => !e.curve), 'a Y of three lines: one branching point, nothing welded');
  const two = lines([...seg([[0, 0, 0], [1, 0, 0], [2, 1, 0]]), ...seg([[5, 0, 0], [6, 0, 0], [7, 1, 0]]), [[10, 0, 0], [11, 0, 0]]]);
  const wt = S.weldEdges(two.root, [...two.root.edges.keys()]);
  ok(wt.curves === 2 && wt.single === 1, 'two chains and a lone line: two curves made');
  // an existing curve and a line that continues it become one
  M.addEdge(two.root, [2, 1, 0], [3, 1, 0]);
  const ids = [...two.root.edges.keys()];
  const joined = S.weldEdges(two.root, [ids[ids.length - 1], ids[0]]);
  ok(joined.curves === 1 && joined.edges.length === 3, 'a curve and the line that continues it: one curve of three');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ APP, section: (s) => console.log('\n' + s), ok: (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m); } } });
  // how long a slider step takes on a large mesh (the panel updates while dragging up to LIVE_LIMIT edges)
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const S = await imp('soften-weld.js'), M = await imp('model.js'), P = await imp('print-solid.js'), V = await imp('vec.js');
  const n = Math.round(S.LIVE_LIMIT / 3), tris = [];
  const at = (i, z) => [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n), z];
  for (let i = 0; i < n; i++) {
    tris.push({ p: [at(i, 0), at(i + 1, 0), at(i + 1, 1)] }, { p: [at(i, 0), at(i + 1, 1), at(i, 1)] });
    tris.push({ p: [[0, 0, 1], at(i, 1), at(i + 1, 1)] }, { p: [[0, 0, 0], at(i + 1, 0), at(i, 0)] });
  }
  try {
    const big = new M.Model();
    const d = big.newMeshDef(P.meshFromTris(tris.map((t) => t.p), { sharpDeg: 30 }), 'big');
    big.place(big.root, d.id, V.ident());
    const t0 = performance.now();
    const prep = S.softenPrep(big, new Map([[d.id, null]]));
    const t1 = performance.now();
    const plan = S.softenPlan(big, prep, 0, { coplanar: false });
    S.shadowDefs(big, plan);
    console.log(`\ntiming: ${prep.edges} edges: prepare ${(t1 - t0).toFixed(0)} ms, one slider step (plan + preview copy) ${(performance.now() - t1).toFixed(0)} ms`);
  } catch (e) { console.log('timing not run: ' + e.message); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
