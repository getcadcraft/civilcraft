#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scale-each.mjs — known answers for Scale each (0.13 MW.66; scale-each.js).
 *   node tools/modelcraft-test/scale-each.mjs      on its own
 *   run({ok, close, section, APP})                 from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const E = await imp('scale-each.js'), M = await imp('model.js');
  section('Scale each (0.13 MW.66)');
  const objs = (n) => Array.from({ length: n }, (_, i) => ({ id: 'o' + i, box: { min: [i * 10, 0, 0], max: [i * 10 + 2, 2, 4] }, origin: [i * 10, 0, 0] }));
  const fs = (plan) => plan.map((p) => p.factors[0]);
  let p = E.scaleEachPlan(objs(3), { mode: 'same', from: '50%' });
  ok(p.length === 3 && fs(p).every((f) => f === 0.5) && JSON.stringify(p[1].anchor) === '[11,1,2]', 'same: one factor each, anchored at each box middle');
  const a = fs(E.scaleEachPlan(objs(10), { mode: 'random', from: 0.6, to: 1.4, seed: 7 }));
  const b = fs(E.scaleEachPlan(objs(10), { mode: 'random', from: 0.6, to: 1.4, seed: 7 }));
  const c = fs(E.scaleEachPlan(objs(10), { mode: 'random', from: 0.6, to: 1.4, seed: 8 }));
  ok(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) !== JSON.stringify(c), 'random: a seed repeats, another seed differs');
  ok(a.every((f) => f >= 0.6 && f <= 1.4) && new Set(a).size > 5, 'random: inside the two factors, sizes differ');
  p = E.scaleEachPlan(objs(5), { mode: 'gradient', from: 0.5, to: 1.5, direction: [[0, 1, 2], [40, 1, 2]] });
  ok(fs(p).every((f, i) => close(f, 0.5 + i * 0.25)), 'gradient along a direction: rises evenly, first = from, last = to');
  p = E.scaleEachPlan(objs(5), { mode: 'gradient', from: 0.5, to: 1.5, direction: [[40, 1, 2], [0, 1, 2]] });
  ok(close(fs(p)[0], 1.5) && close(fs(p)[4], 0.5), 'the other way round: the order follows the direction');
  p = E.scaleEachPlan(objs(5), { mode: 'gradient', from: 0.5, to: 1.5, radial: [21, 1, 2] });
  ok(close(fs(p)[2], 0.5) && close(fs(p)[0], 1.5) && close(fs(p)[4], 1.5), 'radial: smallest in the middle');
  p = E.scaleEachPlan(objs(2), { mode: 'same', from: 2, axes: 'height', anchor: 'base' });
  ok(JSON.stringify(p[0].factors) === '[1,1,2]' && JSON.stringify(p[0].anchor) === '[1,1,0]', 'height only, about the middle of the base');
  p = E.scaleEachPlan(objs(2), { mode: 'same', from: 2, anchor: 'origin' });
  ok(JSON.stringify(p[1].anchor) === '[10,0,0]', 'own origin anchor');
  let bad = 0;
  for (const o of [{ from: 0 }, { from: '-1' }, { from: 'big' }, { from: 1, to: 'x', mode: 'random' }, { mode: 'gradient', from: 1, to: 2 }]) { try { E.scaleEachPlan(objs(2), o); } catch { bad++; } }
  ok(bad === 5, 'zero, negative, words and a gradient with no direction are refused');

  const box = (m, x0, dz = 4) => {
    M.addPolygon(m.root, [[x0, 0, 0], [x0 + 2, 0, 0], [x0 + 2, 2, 0], [x0, 2, 0]], [0, 0, 1]);
    const top = [...m.root.faces].find(([, f]) => f.loops[0].every((v) => m.root.verts.get(v)[2] === 0 && m.root.verts.get(v)[0] >= x0 && m.root.verts.get(v)[0] <= x0 + 2));
    M.pushPull(m.root, top[0], dz);
  };
  const bx = (m, id) => { const i = m.root.insts.get(id); return m.bbox(m.def(i.def), i.m); };
  {
    const m = new M.Model(); const ids = [];
    for (let k = 0; k < 4; k++) {
      m.change('box', (mm) => box(mm, k * 10));
      const before = new Set(mm_ids(m));
      ids.push(m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group')));
      void before;
    }
    const sel = ids.map((id) => ({ t: 'i', id }));
    const mid = (id) => { const b = bx(m, id); return [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2); };
    const mids0 = ids.map(mid), n0 = m.undoStack.length;
    const r = E.scaleEach(m, [], sel, { mode: 'same', from: 0.5 }, 'Scale each');
    ok(r.n === 4 && m.undoStack.length === n0 + 1, 'four groups, one undo step');
    ok(ids.every((id, i) => close(bx(m, id).max[0] - bx(m, id).min[0], 1) && mid(id).every((v, k) => close(v, mids0[i][k]))), 'each half size, middles unchanged');
    m.undo();
    ok(ids.every((id) => close(bx(m, id).max[0] - bx(m, id).min[0], 2)), 'one undo: all back');
    E.scaleEach(m, [], sel, { mode: 'same', from: 2, axes: 'height', anchor: 'base' }, 'x');
    ok(ids.every((id) => close(bx(m, id).min[2], 0) && close(bx(m, id).max[2], 8) && close(bx(m, id).max[0] - bx(m, id).min[0], 2)), 'height only about the base: footprint kept, stands on the ground');
    // preview then abort leaves the model as it was
    m.undo();
    const { objects } = E.eachObjects(m, [], sel);
    E.scaleEachPreview(m, [], objects, { mode: 'same', from: 3 });
    ok(close(bx(m, ids[0]).max[0] - bx(m, ids[0]).min[0], 6), 'preview shows the new size');
    m.abort();
    ok(close(bx(m, ids[0]).max[0] - bx(m, ids[0]).min[0], 2) && m.undoStack.length === n0, 'Cancel (abort) puts it back and adds no undo step');
  }
  {
    // two placements of one component: scale one, the other stays
    const m = new M.Model();
    m.change('box', (mm) => box(mm, 0));
    const id1 = m.change('comp', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'component'));
    const defId = m.root.insts.get(id1).def;
    const id2 = m.change('place', (mm) => mm.place(mm.root, defId, M.translationM ? M.translationM([10, 0, 0]) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1]));
    const dv = JSON.stringify([...m.def(defId).verts.values()]);
    E.scaleEach(m, [], [{ t: 'i', id: id1 }], { mode: 'same', from: 2 }, 'x');
    ok(close(bx(m, id1).max[0] - bx(m, id1).min[0], 4) && close(bx(m, id2).max[0] - bx(m, id2).min[0], 2), 'two placements of one component: only the selected one doubled');
    ok(JSON.stringify([...m.def(defId).verts.values()]) === dv, 'the component definition is not touched');
  }
  {
    // loose solids: connected closed solids are objects; loose faces are counted and left out
    const m = new M.Model();
    m.change('b1', (mm) => box(mm, 0)); m.change('b2', (mm) => box(mm, 10));
    const all = [...m.root.faces.keys()].map((id) => ({ t: 'f', id }));
    const { objects, loose } = E.eachObjects(m, [], all);
    ok(objects.length === 2 && loose === 0, 'two loose boxes: two objects');
    const r = E.scaleEach(m, [], all, { mode: 'same', from: 0.5 }, 'x');
    const info = M.solidInfo(m.root);
    ok(r.n === 2 && info.closed && close(info.volume, 2 * 16 * 0.5 ** 3, 1e-9), `both boxes halved, still closed solids (volume ${info.volume.toFixed(4)})`);
    const one = [{ t: 'f', id: all[0].id }, { t: 'f', id: all[1].id }];
    const n0 = m.undoStack.length;
    const r2 = E.scaleEach(m, [], one, { mode: 'same', from: 0.5 }, 'x');
    ok(r2.n === 0 && r2.loose === 2 && m.undoStack.length === n0, 'faces that are not a closed solid: nothing scaled, counted as loose, no undo step');
  }
}

function mm_ids(m) { return [...m.root.insts.keys()]; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg); } };
  await run({ ok, close: (x, y, t = 1e-6) => Math.abs(x - y) <= t, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
