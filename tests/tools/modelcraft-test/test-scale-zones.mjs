#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-scale-zones.mjs — known answers for protected zones when scaling (scale-zones.js).
 *
 *   node tools/modelcraft-test/test-scale-zones.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
const M = await imp('model.js'), S = await imp('scale-nu.js'), Z = await imp('scale-zones.js'), V = await imp('vec.js');

let pass = 0, failed = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { failed++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

/** A prism: outline at z 0, pushed up by h; `hole` = [cx, cy, r] cut through (24 sides). */
function prism(def, x0, y0, x1, y1, h, hole) {
  M.addPolygon(def, [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], [0, 0, 1]);
  const base = [...def.faces.keys()].at(-1);
  if (hole) {
    const [cx, cy, r] = hole, pts = [];
    for (let i = 0; i < 24; i++) pts.push([cx + r * Math.cos((i * Math.PI) / 12), cy + r * Math.sin((i * Math.PI) / 12), 0]);
    M.addPolygon(def, pts, [0, 0, 1]);
    const disc = [...def.faces].find(([id, f]) => id !== base && f.loops[0].length === 24);
    def.faces.delete(disc[0]);
  }
  M.pushPull(def, [...def.faces].find(([, f]) => f.loops[0].length === 4)[0], h);
}
/** mm */
const mm = (v) => v / 1000;
const box = (m, def) => { const b = m.bbox(def, V.ident()); return b; };
/** The hole's vertices (those within 4 mm of the plate's mid line and away from its ends) → {cx, dx, dy}. */
function holeOf(pts) {
  const h = pts.filter((p) => p[1] > mm(10) && p[1] < mm(30));
  const xs = h.map((p) => p[0]), ys = h.map((p) => p[1]);
  return { n: h.length, cx: (Math.min(...xs) + Math.max(...xs)) / 2, dx: Math.max(...xs) - Math.min(...xs), dy: Math.max(...ys) - Math.min(...ys) };
}

/** A plate group 100 × 40 × 10 with a 6 mm hole at x 85, and a zone group round the hole. */
function setup({ zone = true, zbox = [78, 13, 92, 27] } = {}) {
  const m = new M.Model();
  let plate, zid;
  m.change('plate', (mm_) => {
    prism(mm_.root, 0, 0, mm(100), mm(40), mm(10), [mm(85), mm(20), mm(3)]);
    plate = mm_.makeGroup(mm_.root, [...mm_.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group');
  });
  m.change('zone', (mm_) => {
    prism(mm_.root, mm(zbox[0]), mm(zbox[1]), mm(zbox[2]), mm(zbox[3]), mm(10));
    zid = mm_.makeGroup(mm_.root, [...mm_.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group');
    Z.setZone(mm_.root, [zid], zone);
  });
  return { m, plate, zid };
}
const platePts = (m, plate) => { const i = m.root.insts.get(plate); return [...m.def(i.def).verts.values()].map((p) => V.apply(i.m, p)); };
const sel = (iid) => [{ t: 'i', id: iid }];
const scale2 = (m, s, fs = [2, 1, 1]) => S.scaleSelection(m, [], s, fs, [0, 0, 0], 'Scale');
const info = (m, plate) => M.solidInfo(m.def(m.root.insts.get(plate).def));

console.log('a plate with a zone round its hole, 2× along its length');
{
  const { m, plate, zid } = setup();
  scale2(m, sel(plate));
  const P = platePts(m, plate), h = holeOf(P);
  ok(near(Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0])), mm(200)), 'the plate is 200 long');
  ok(near(h.dx, mm(6)) && near(h.dy, mm(6)), 'the hole is still 6 mm and round', `${h.dx * 1000} × ${h.dy * 1000}`);
  ok(near(h.cx, mm(170)), 'and sits at twice its distance from the anchor', String(h.cx * 1000));
  const i = info(m, plate);
  ok(i.closed, 'the plate is still a closed solid', JSON.stringify(i));
  const zb = m.bbox(m.def(m.root.insts.get(zid).def), m.root.insts.get(zid).m);
  ok(near(zb.min[0], mm(163)) && near(zb.max[0], mm(177)), 'the zone went with the hole and kept its size');
  m.undo();
  const h0 = holeOf(platePts(m, plate));
  ok(near(h0.cx, mm(85)) && near(h0.dx, mm(6)) && near(box(m, m.root).max[0], mm(100)), 'one undo takes the scale back');
  m.redo();
  ok(near(holeOf(platePts(m, plate)).cx, mm(170)), 'redo');
  // save and open
  const back = new M.Model();
  back.load(JSON.parse(JSON.stringify(m.toJSON())));
  ok([...back.root.insts.values()].filter((x) => x.zone === true).length === 1, 'saved and opened, the zone is still a zone');
}

console.log('the zone switched off');
{
  const { m, plate } = setup({ zone: false });
  scale2(m, sel(plate));
  const h = holeOf(platePts(m, plate));
  ok(near(h.dx, mm(12)) && near(h.dy, mm(6)) && near(h.cx, mm(170)), 'the hole stretches, as before', `${h.dx * 1000} × ${h.dy * 1000}`);
}

console.log('loose geometry (the plate is not a group)');
{
  const m = new M.Model();
  let zid;
  m.change('plate', (mm_) => prism(mm_.root, 0, 0, mm(100), mm(40), mm(10), [mm(85), mm(20), mm(3)]));
  const faces = [...m.root.faces.keys()].map((id) => ({ t: 'f', id }));
  m.change('zone', (mm_) => {
    const d = mm_.newDef('group');
    prism(d, mm(78), mm(13), mm(92), mm(27), mm(10));
    zid = mm_.place(mm_.root, d.id, V.ident());
    Z.setZone(mm_.root, [zid], true);
  });
  scale2(m, faces);
  const h = holeOf([...m.root.verts.values()]);
  ok(near(h.dx, mm(6)) && near(h.dy, mm(6)) && near(h.cx, mm(170)) && M.solidInfo(m.root).closed, 'the hole keeps its size in loose faces too');
}

console.log('a zone across the plate: edges are cut at its box');
{
  const { m, plate } = setup({ zbox: [75, -5, 95, 45] });
  scale2(m, sel(plate));
  const P = platePts(m, plate), xs = [...new Set(P.filter((p) => near(p[1], 0) && near(p[2], 0)).map((p) => Math.round(p[0] * 1e6) / 1000))].sort((a, b) => a - b);
  ok(JSON.stringify(xs) === '[0,160,180,200]', 'the long edge is cut where the zone crosses it, and the part inside stays 20 long', JSON.stringify(xs));
  ok(info(m, plate).closed && near(holeOf(P).dx, mm(6)), 'still closed, hole still 6');
}

console.log('a zone that reaches nothing; overlapping zones; too small; a component used twice');
{
  const a = setup({ zbox: [300, 0, 320, 20] }), b = setup({ zone: false });
  scale2(a.m, sel(a.plate)); scale2(b.m, sel(b.plate));
  ok(JSON.stringify(platePts(a.m, a.plate)) === JSON.stringify(platePts(b.m, b.plate)) && near(a.m.bbox(a.m.def(a.m.root.insts.get(a.zid).def), a.m.root.insts.get(a.zid).m).min[0], mm(300)), 'it changes nothing and stays where it is');
}
{
  const { m, plate, zid } = setup();
  m.change('second', (mm_) => { const i = mm_.root.insts.get(zid); const id = mm_.place(mm_.root, i.def, V.mmul(V.translation([mm(5), 0, 0]), i.m)); Z.setZone(mm_.root, [id], true); });
  const before = JSON.stringify(m.toJSON()), steps = m.undoStack.length;
  let said = '';
  try { scale2(m, sel(plate)); } catch (e) { said = e.message; }
  ok(/overlap/.test(said) && JSON.stringify(m.toJSON()) === before && m.undoStack.length === steps, 'overlapping zones are refused in words and nothing changes', said);
}
{
  const { m, plate } = setup();
  let said = '';
  try { scale2(m, sel(plate), [0.05, 1, 1]); } catch (e) { said = e.message; }
  ok(/too_small|shrink/.test(said) && near(box(m, m.root).max[0], mm(100)), 'shrinking into the zone is refused', said);
  scale2(m, sel(plate), [0.6, 1, 1]);
  const h = holeOf(platePts(m, plate));
  ok(near(h.dx, mm(6)) && near(h.cx, mm(51)) && info(m, plate).closed, 'a smaller factor that leaves room works');
}
{
  const { m, plate } = setup();
  let other;
  m.change('copy', (mm_) => { const i = mm_.root.insts.get(plate); mm_.def(i.def).kind = 'component'; other = mm_.place(mm_.root, i.def, V.mmul(V.translation([0, mm(100), 0]), i.m)); });
  scale2(m, sel(plate));
  ok(near(holeOf(platePts(m, plate)).cx, mm(170)) && near(box(m, m.def(m.root.insts.get(other).def)).max[0], mm(100)), 'only the scaled copy changes');
}

console.log(`\n${pass} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
