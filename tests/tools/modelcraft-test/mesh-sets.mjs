#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mesh-sets.mjs — Paint select and named selection sets in mesh edit (0.14; mesh/paint-select.js, mesh/sets.js), no page:
 *   node tools/modelcraft-test/mesh-sets.mjs      on its own
 *   run({ok, close, section, APP})                from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, section, APP }) {
  const L = (f) => import(pathToFileURL(path.join(APP, f)));
  const { Mesh } = await L('mesh.js'), { makePrimitive } = await L('mesh/primitives.js'), { Camera } = await L('camera.js');
  const { MeshPicker } = await L('mesh/pick.js'), { MeshSelection } = await L('mesh/select.js'), O = await L('mesh/ops.js');
  const P = await L('mesh/paint-select.js'), S = await L('mesh/sets.js');
  section('Paint select and selection sets (0.14)');

  const sphere = () => makePrimitive('uvsphere', { r: 1 });
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const cam = new Camera(); cam.setSize(800, 600);
  cam.set({ eye: [0, -6, 0.0001], target: [0, 0, 0], fov: 35, persp: true });
  const me = sphere(), pk = new MeshPicker(me, ident);
  const mid = cam.project([0, -1, 0], cam.viewProj());
  const fd = (f) => { const c = me.faceCenter(f); return c[1]; };
  const circle = { x: mid[0], y: mid[1], r: 90 };
  const front = P.brushPick(pk, cam, circle, 'face', { facing: true });
  ok(front.length > 3, 'brush: faces under the circle are taken');
  ok(front.every((f) => fd(f) < 0), 'brush with the facing option: none on the back');
  const all = P.brushPick(pk, cam, circle, 'face', { facing: false });
  ok(all.length > front.length && all.some((f) => fd(f) > 0), 'brush without it: the back faces under the circle too');
  const vf = P.brushPick(pk, cam, circle, 'vert', { facing: true }), va = P.brushPick(pk, cam, circle, 'vert', { facing: false });
  ok(vf.length > 3 && va.length > vf.length && vf.every((v) => me.P[v * 3 + 1] < 0.01), 'points: same, front only with the option');
  const ef = P.brushPick(pk, cam, circle, 'edge', { facing: true }), ea = P.brushPick(pk, cam, circle, 'edge', { facing: false });
  ok(ef.length > 3 && ea.length > ef.length, 'edges: same');
  const far = P.strokePick(pk, cam, [mid[0] - 150, mid[1]], [mid[0] + 150, mid[1]], 40, 'face', { facing: true });
  ok(far.length > 3 && far.every((f) => fd(f) < 0), 'a stroke takes the faces along its path, front only');

  const sel = new MeshSelection(me, 'face');
  P.applyPick(sel, front, 'add');
  ok(sel.faces().length === front.length, 'add: the faces are selected');
  const part = front.slice(0, 4);
  P.applyPick(sel, part, 'remove');
  ok(sel.faces().length === front.length - 4 && part.every((f) => !sel.f[f]), 'remove: those faces are unselected');

  // sets
  const pick = front.slice();
  ok(S.createSet(me, 'Top Patch', 'face', pick) === 'top-patch', 'name: capitals and spaces become a clean name');
  let ls = S.listSets(me);
  ok(ls.length === 1 && ls[0].kind === 'face' && ls[0].count === pick.length, 'create: one set of that many faces');
  ok(S.cleanName('  ') === '' && S.cleanName('!!!') === '', 'name: nothing usable is empty');
  let code = ''; try { S.createSet(me, 'top-patch', 'face', []); } catch (e) { code = e.code; }
  ok(code === 'set_exists', 'create: the same name again is refused');
  code = ''; try { S.createSet(me, '', 'face', []); } catch (e) { code = e.code; }
  ok(code === 'set_name', 'create: no name is refused');
  sel.clear(); sel.flush();
  P.applyPick(sel, S.members(me, 'top-patch'), 'set');
  ok(sel.faces().length === pick.length, 'Select: the patch is back');
  const other = all.filter((f) => !pick.includes(f)).slice(0, 5);
  S.addToSet(me, 'top-patch', other);
  ok(S.members(me, 'top-patch').length === pick.length + other.length, 'Add to selection: grows');
  S.takeFromSet(me, 'top-patch', other);
  ok(S.members(me, 'top-patch').length === pick.length, 'Take from selection: shrinks back');
  S.assignSet(me, 'top-patch', other);
  ok(S.members(me, 'top-patch').length === other.length && other.every((f) => S.members(me, 'top-patch').includes(f)), 'Assign: replaced by the new faces');
  S.assignSet(me, 'top-patch', pick);
  ok(S.renameSet(me, 'top-patch', 'Crown') === 'crown' && S.listSets(me).length === 1 && S.members(me, 'crown').length === pick.length, 'Rename: same members, new name');
  S.createSet(me, 'pts', 'vert', vf);
  ok(S.listSets(me).length === 2 && S.members(me, 'pts').length === vf.length, 'a point set beside it');

  // file round trip
  const back = Mesh.fromJSON(JSON.parse(JSON.stringify(me.toJSON())));
  const bl = S.listSets(back);
  ok(bl.length === 2 && bl.find((s) => s.name === 'crown').count === pick.length && bl.find((s) => s.name === 'pts').count === vf.length, 'file round trip: both sets come back with their members');
  // the same faces (by centre) after the round trip
  const key = (m, f) => m.faceCenter(f).map((x) => x.toFixed(5)).join();
  const a = new Set(S.members(me, 'crown').map((f) => key(me, f))), b = new Set(S.members(back, 'crown').map((f) => key(back, f)));
  ok(a.size === b.size && [...a].every((k) => b.has(k)), 'file round trip: the very same faces');

  // kept after move, extrude (old faces remain), undo
  const m2 = Mesh.fromJSON(me.toJSON());
  const mem = () => new Set(S.members(m2, 'crown').map((f) => key(m2, f)));
  const before = S.members(m2, 'crown');
  m2.begin();
  const vs = new Set(); const cs = [];
  for (const f of before) for (const h of m2.faceCorners(f, cs)) vs.add(m2.hV[h]);
  for (const v of vs) m2.setPos?.(v, m2.P[v * 3] + 0.5, m2.P[v * 3 + 1], m2.P[v * 3 + 2]);
  m2.end();
  ok(S.members(m2, 'crown').length === before.length, 'after a move: the set still has all its faces');
  const nBefore = S.members(m2, 'crown').length;
  m2.begin();
  const ex = O.extrudeRegion(m2, S.members(m2, 'crown'));
  m2.end();
  const afterEx = S.members(m2, 'crown');
  console.log('  extrude: set had ' + nBefore + ' faces, now ' + afterEx.length + ', new sides ' + ex.sides.length);
  ok(afterEx.length >= nBefore && ex.faces.every((f) => afterEx.includes(f)), 'after extrude: the pulled-out faces are in the set (' + afterEx.length + ' faces, ' + ex.sides.length + ' side faces)');
  void mem;

  // dropped when the elements are gone (what Remesh does: all faces removed, new ones added)
  const m3 = Mesh.fromJSON(me.toJSON());
  m3.begin();
  const alln = []; for (let f = 0; f < m3.nf; f++) if (!m3.faceDead(f)) alln.push(f);
  m3.removeFaces(alln);
  m3.appendMesh(sphere());
  const gone = S.dropEmpty(m3);
  m3.end();
  ok(gone.includes('crown') && gone.includes('pts') && S.listSets(m3).length === 0, 'after a rebuild: sets whose elements are gone are dropped (' + gone.join(', ') + ')');
  S.deleteSet(me, 'pts');
  ok(S.listSets(me).length === 1, 'Delete: the set is gone');
  // ---- Lasso select (0.14): the point-in-loop test and the pick ----
  const LS = await L('mesh/lasso-select.js');
  const sq = LS.makeLoop([[0, 0], [10, 0], [10, 10], [0, 10]]);
  ok(LS.inLoop(sq, 5, 5) && !LS.inLoop(sq, 15, 5) && !LS.inLoop(sq, 5, -1), 'lasso: inside and outside a square');
  const U = LS.makeLoop([[0, 0], [10, 0], [10, 10], [7, 10], [7, 3], [3, 3], [3, 10], [0, 10]]);
  ok(LS.inLoop(U, 1, 8) && LS.inLoop(U, 9, 8) && LS.inLoop(U, 5, 1) && !LS.inLoop(U, 5, 8), 'lasso: a concave loop leaves its notch out');
  const bow = LS.makeLoop([[0, 0], [10, 10], [10, 0], [0, 10]]);
  ok(LS.inLoop(bow, 8, 5) && LS.inLoop(bow, 2, 5) && !LS.inLoop(bow, 5, 2) && !LS.inLoop(bow, 5, 8), 'lasso: a self-crossing loop follows the even-odd rule');
  ok(LS.makeLoop([[0, 0], [1, 1]]) === null && LS.lassoPick(pk, cam, [[0, 0], [5, 5]], 'face').length === 0, 'lasso: fewer than 3 points picks nothing');
  ok(LS.thin([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], 2).length === 3, 'lasso: the loop is thinned to about 2 px steps');
  const ring = []; for (let i = 0; i < 40; i++) ring.push([mid[0] + 90 * Math.cos(i / 40 * 6.2832), mid[1] + 90 * Math.sin(i / 40 * 6.2832)]);
  const lf = LS.lassoPick(pk, cam, ring, 'face', { facing: true }), lb = LS.lassoPick(pk, cam, ring, 'face', { facing: false });
  ok(lf.length > 3 && lf.every((f) => fd(f) < 0), 'lasso faces, facing on: only the near side (' + lf.length + ')');
  ok(lb.length > lf.length && lb.some((f) => fd(f) > 0), 'lasso faces, facing off: the far side too (' + lb.length + ')');
  ok(LS.lassoPick(pk, cam, ring, 'vert', { facing: true }).length > 0 && LS.lassoPick(pk, cam, ring, 'edge', { facing: true }).length > 0, 'lasso: points and edges are picked too');
  // MW.588: a clicked outline is the same loop (corners kept, no thinning of far-apart corners): convex, concave, self-crossing
  const pc = LS.makeLoop(LS.thin([[10, 10], [90, 20], [80, 80], [15, 70]], 2));
  ok(pc.n === 4 && LS.inLoop(pc, 50, 50) && !LS.inLoop(pc, 5, 50) && !LS.inLoop(pc, 95, 95), 'polygon: four clicked corners (convex) hold the middle, not the outside');
  const pcc = LS.makeLoop(LS.thin([[0, 0], [100, 0], [100, 100], [60, 100], [60, 40], [40, 40], [40, 100], [0, 100]], 2));
  ok(LS.inLoop(pcc, 20, 80) && LS.inLoop(pcc, 80, 80) && LS.inLoop(pcc, 50, 20) && !LS.inLoop(pcc, 50, 80), 'polygon: a concave outline leaves its notch out');
  const pcx = LS.makeLoop(LS.thin([[0, 0], [100, 100], [100, 0], [0, 100]], 2));
  ok(LS.inLoop(pcx, 80, 50) && LS.inLoop(pcx, 20, 50) && !LS.inLoop(pcx, 50, 20) && !LS.inLoop(pcx, 50, 80), 'polygon: a self-crossing outline is even-odd');
  ok(LS.thin([[10, 10], [11, 10], [90, 20], [90, 21], [80, 80]], 2).length === 3, 'polygon: a double click (same corner twice) adds one corner');
  const lsel = new MeshSelection(me, 'face');
  P.applyPick(lsel, lf, 'set'); const n1 = lsel.faces().length;
  P.applyPick(lsel, lf.slice(0, 2), 'remove');
  ok(n1 === lf.length && lsel.faces().length === n1 - 2, 'lasso: replace then remove through applyPick');

  // ---- Take set: every set that holds a selected element, whole ----
  const m5 = sphere();
  m5.begin(); S.createSet(m5, 'top', 'face', [0, 1, 2, 3]); S.createSet(m5, 'band', 'face', [10, 11, 12, 13, 14]); S.createSet(m5, 'pt', 'vert', [0]); m5.end();
  const takeOf = (picked, kind) => S.listSets(m5).filter((s) => s.kind === kind && S.members(m5, s.name).some((x) => picked.includes(x))).map((s) => s.name);
  ok(takeOf([12], 'face').join() === 'band' && S.members(m5, 'band').length === 5, 'Take set: one face of the band finds the band, whole');
  ok(takeOf([2, 11], 'face').join() === 'band,top', 'Take set: two faces in two sets find both');
  ok(takeOf([50], 'face').length === 0 && takeOf([12], 'vert').length === 0, 'Take set: a face in no set, or a set of another kind: none');
  // undo of a set made in one step
  const m4 = sphere();
  const v0 = m4.v;
  m4.begin(); S.createSet(m4, 'x', 'face', [0, 1, 2]); m4.end();
  ok(S.listSets(m4).length === 1, 'made in one edit');
  m4.goto(v0);
  ok(S.listSets(m4).length === 0, 'undo takes the set away with its step');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  await run({ ok, section: (s) => console.log('== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
