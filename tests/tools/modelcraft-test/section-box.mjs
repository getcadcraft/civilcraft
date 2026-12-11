#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * section-box.mjs: known answers for the section box (0.14 MW.317; section-box.js and the model's key for it).
 *   node tools/modelcraft-test/section-box.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const I18N = await imp('i18n.js');
  if (!I18N.t('app.gmod.bad').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const M = await imp('model.js'), B = await imp('section-box.js');
  section('section box (0.14 MW.317)');

  const b0 = B.cleanBox({ on: true, min: [0, 0, 0], max: [4, 2, 3], turn: 0 });
  ok(b0 && B.boxContains(b0, [2, 1, 1]) && !B.boxContains(b0, [5, 1, 1]) && !B.boxContains(b0, [2, 1, 3.5]), 'point inside / outside the straight box');
  ok(B.cleanBox({ on: true, min: [0, 0, 0], max: [0, 2, 3] }) === null && B.cleanBox(null) === null && B.cleanBox({ min: [0, 0], max: [1, 1] }) === null, 'a flat, missing or short box is refused');

  // turned a quarter: local x runs along world y
  const bt = B.cleanBox({ on: true, min: [0, 0, 0], max: [4, 2, 3], turn: Math.PI / 2 });
  ok(B.boxContains(bt, [-1, 2, 1]) && !B.boxContains(bt, [2, 1, 1]), 'a turned box: world (-1,2) is inside, (2,1) is not');
  ok(B.boxCorners(bt).every((p) => B.boxContains(bt, p, 1e-9)), 'all eight corners lie on the turned box');
  const pl = B.clipPlanes(bt);
  ok(pl.length === 6 && [[-1, 2, 1], [-0.1, 0.1, 0.1]].every((p) => pl.every((q) => q.n[0] * p[0] + q.n[1] * p[1] + q.n[2] * p[2] + q.c >= -1e-9)), 'the six planes keep an inside point');
  ok([[2, 1, 1], [-1, 2, 5]].every((p) => pl.some((q) => q.n[0] * p[0] + q.n[1] * p[1] + q.n[2] * p[2] + q.c < 0)), 'an outside point is cut by at least one plane');

  // faces never cross
  const lo = B.dragFace(b0, 1, -100), hi = B.dragFace(b0, 0, 100);
  ok(lo.max[0] > lo.min[0] && close(lo.max[0] - lo.min[0], B.MIN_GAP, 1e-12), 'the +x face stops before the -x face');
  ok(hi.min[0] < hi.max[0], 'the -x face stops before the +x face');
  ok(B.dragFace(b0, 5, -1).max[2] === 2 && B.dragFace(b0, 0, 1).min[0] === -1, 'dragging by the outward normal: top down 1 = z 2; -x face out 1 = x -1');
  ok(B.dragFace(b0, 1, NaN).max[0] === 4, 'a bad distance changes nothing');

  // turn keeps the centre
  const t2 = B.turnBox(b0, 0.5);
  const c0 = B.toWorld(b0, [2, 1, 1.5]), c1 = B.toWorld(t2, t2.min.map((v, i) => (v + t2.max[i]) / 2));
  ok(close(c0[0], c1[0], 1e-9) && close(c0[1], c1[1], 1e-9) && close(c0[2], c1[2], 1e-9), 'turning keeps the box centre');

  // fit
  const pts = B.bboxCorners({ min: [1, 1, 0], max: [3, 2, 5] });
  const fit = B.fitBox(pts, 0, 0.02);
  ok(pts.every((p) => B.boxContains(fit, p)) && close(fit.min[0], 1 - 0.1, 1e-9) && close(fit.max[2], 5.1, 1e-9), 'fit encloses the points with a margin of 2% of the largest side');
  const rf = B.resetFace(B.dragFace(fit, 5, -3), 5, pts, 0.02);
  ok(close(rf.max[2], fit.max[2], 1e-9), 'a face reset goes back to the extent');

  // model: file, older file, scenes, undo
  const m = new M.Model();
  m.change('box', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); });
  ok(!('sectionBox' in m.toJSON()) && m.activeBox() === null, 'no box: nothing written');
  m.setSectionBox({ on: true, min: [0, 0, 0], max: [1, 1, 0.5], turn: 0 });
  ok(m.activeBox() && JSON.parse(JSON.stringify(m.toJSON())).sectionBox.max[2] === 0.5, 'the box is written');
  const m2 = new M.Model(); m2.load(JSON.parse(JSON.stringify(m.toJSON())));
  ok(m2.activeBox() && m2.sectionBox.max[2] === 0.5, 'round trip keeps the box');
  const old = JSON.parse(JSON.stringify(m.toJSON())); delete old.sectionBox;
  const m3 = new M.Model(); m3.load(old);
  ok(m3.sectionBox === null && m3.activeBox() === null, 'an older file without the key has no box');
  // the box wins over a plane
  const sid = m.change('plane', (mm) => mm.addSection([0, 0, 0.2], [0, 0, 1]), []);
  ok(m.activeCut() === null && m.activeBox(), 'with the box on the plane cut is off');
  m.setSectionBox({ ...m.sectionBox, on: false });
  ok(m.activeCut() && m.activeCut().id === sid && m.activeBox() === null, 'box off: the plane shows again');
  // scenes
  m.setSectionBox({ on: true, min: [0, 0, 0], max: [1, 1, 0.5], turn: 0 });
  const v1 = m.captureVis();
  m.setSectionBox({ ...m.sectionBox, on: false });
  const v2 = m.captureVis();
  const sc = [{ name: 'A', cam: { eye: [3, 3, 3], target: [0, 0, 0] }, vis: v1 }, { name: 'B', cam: { eye: [3, 3, 3], target: [0, 0, 0] }, vis: v2 }].map(M.cleanScene);
  ok(sc[0].vis.box.on && !sc[1].vis.box.on, 'scenes keep the box state through the file check');
  m.applyVis(sc[0].vis); ok(!!m.activeBox(), 'scene A: cut');
  m.applyVis(sc[1].vis); ok(!m.activeBox(), 'scene B: whole');
  m.applyVis(sc[0].vis); ok(!!m.activeBox(), 'scene A again: cut');
  m.applyVis({ insts: [], tags: [], section: null, cuts: true }); ok(!m.activeBox() && m.sectionBox, 'a scene with no box shows the model whole and keeps the box');
  // undo
  m.setSectionBox({ on: true, min: [0, 0, 0], max: [1, 1, 0.5], turn: 0 });
  m.setSectionBox(B.dragFace(m.sectionBox, 5, -0.25));
  ok(close(m.sectionBox.max[2], 0.25, 1e-12), 'dragged');
  m.undo(); ok(close(m.sectionBox.max[2], 0.5, 1e-12), 'undo puts the face back');
  m.redo(); ok(close(m.sectionBox.max[2], 0.25, 1e-12), 'redo');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
