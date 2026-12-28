#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-beginner-arrange.mjs: Beginner arranging in Node (no browser): align with and without "centres" (Ctrl/Cmd), mirror across
 * one shape, and resizing a Shapes shelf shape from the middle.
 *   node tools/modelcraft-test/test-beginner-arrange.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const load = (f) => import(path.join(APP, f));
const { Model } = await load('model.js');
const B = await load('beginner.js');
const P = await load('shapes-shelf-place.js');
const S = await load('shapes-shelf.js');
const V = await load('vec.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const mid = (b, k) => (b.min[k] + b.max[k]) / 2;

/** A plate and two cylinders of different widths, spread in all three directions. */
function scene() {
  const m = new Model();
  const ids = m.change('s', (mm) => [[3, 2, 0.25, 0, 0, 0], [1, 1, 1, 0.055, 0.004, 0], [0.5, 0.5, 1, 0.09, -0.006, 0.008]].map(([sx, sy, sz, x, y, z], i) => {
    const d = B.buildShape(mm, i ? 'cylinder' : 'box', mm.uniqueName('S'));
    return mm.place(mm.root, d.id, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
  }));
  return { m, ids, box: (id) => B.placementBox(m, m.root, id), boxes: () => ids.map((id) => B.placementBox(m, m.root, id)) };
}

// align: without centres the rule is the same side on both; with centres each moving box's middle goes to the reference's side
for (const anchored of [false, true]) for (const axis of [0, 1, 2]) for (const where of ['min', 'mid', 'max']) for (const centres of [false, true]) {
  const s = scene(), before = s.boxes(), anchor = anchored ? s.ids[0] : null;
  const ref = anchored ? [before[0]] : before;
  const lo = Math.min(...ref.map((b) => b.min[axis])), hi = Math.max(...ref.map((b) => b.max[axis]));
  const target = where === 'min' ? lo : where === 'max' ? hi : (lo + hi) / 2;
  s.m.change('a', (mm) => B.align(mm, mm.root, s.ids, axis, where, centres ? { anchor, centres } : { anchor }));
  const after = s.boxes(), tag = [anchored ? 'one shape' : 'selection', axis, where, centres ? 'centres' : 'sides'].join(' ');
  after.forEach((b, i) => {
    if (anchored && !i) return ok(JSON.stringify(b) === JSON.stringify(before[0]), tag + ': the kept shape stays');
    const got = centres || where === 'mid' ? mid(b, axis) : b[where][axis];
    ok(near(got, target), tag + ': shape ' + i + ' at ' + got + ', wanted ' + target);
    ok([0, 1, 2].every((k) => k === axis || (near(b.min[k], before[i].min[k]) && near(b.max[k], before[i].max[k]))), tag + ': the other axes stay');
  });
}

// mirror across one shape
for (const axis of [0, 1, 2]) for (const copy of [false, true]) {
  const s = scene(), before = s.boxes(), anchor = s.ids[1], c = mid(before[1], axis), n0 = s.m.root.insts.size, steps = s.m.undoStack.length;
  const out = s.m.change('m', (mm) => B.mirrorAcross(mm, mm.root, s.ids, axis, { anchor, copy }), [s.m.root.id]);
  const tag = 'mirror ' + axis + (copy ? ' copy' : ' flip');
  ok(out.length === 2 && !out.some((x) => x.id === anchor), tag + ': two mirrored, never the anchor');
  ok(s.m.root.insts.size === n0 + (copy ? 2 : 0), tag + ': placements');
  ok(JSON.stringify(s.box(anchor)) === JSON.stringify(before[1]), tag + ': the chosen shape does not change');
  [0, 2].forEach((i, j) => {
    const b = s.box(out[j].id);
    ok(near(b.min[axis], 2 * c - before[i].max[axis]) && near(b.max[axis], 2 * c - before[i].min[axis]), tag + ': shape ' + i + ' mirrored across the middle');
    if (copy) ok(JSON.stringify(s.box(s.ids[i])) === JSON.stringify(before[i]), tag + ': the original stays');
    if (copy) ok(s.m.root.insts.get(out[j].id).def === s.m.root.insts.get(s.ids[i]).def, tag + ': the copy shares its definition, as Flipped copy does');
  });
  ok(s.m.undoStack.length === steps + 1, tag + ': one undo step');
  s.m.undo();
  ok(s.m.root.insts.size === n0 && JSON.stringify(s.ids.map((id) => B.placementBox(s.m, s.m.root, id))) === JSON.stringify(before), tag + ': one Undo takes it back');
}
{ const s = scene(); ok(!B.mirrorAcross(s.m, s.m.root, [s.ids[0]], 0, { anchor: s.ids[0] }).length && !B.mirrorAcross(s.m, s.m.root, s.ids, 0, { anchor: 9999 }).length, 'mirror: nothing without another shape or with a chosen shape that is not there'); }

// from the middle: the middle stays for every shelf shape and size, turned and scaled; the dragged handle follows the pointer
const turned = [0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 0.3, -0.2, 0.1, 1];
let checked = 0;
for (const { id } of S.SHAPES) for (const h of P.handleSizes(id)) {
  const from = S.defaultSizes(id), rate = P.middleRate(id, from, h.k);
  const to = S.clampSizes(id, { ...from, [h.k]: from[h.k] * 1.3 });
  const A = P.shapeMesh(S.makeShape(id, from)), C = P.shapeMesh(S.makeShape(id, to));
  const at = P.keepMiddle(turned, A, C), p = V.apply(turned, P.meshMiddle(A)), q = V.apply(at, P.meshMiddle(C));
  ok([0, 1, 2].every((i) => near(p[i], q[i])), 'middle kept: ' + id + ' ' + h.k);
  if (!rate) continue;
  const i = h.dir === 'z' ? 2 : h.dir === 'y' ? 1 : 0;
  const off = (s) => P.handlePoint(id, s, h.k)[i] - P.meshMiddle(P.shapeMesh(S.makeShape(id, s)))[i];
  const drag = [0, 0, 0]; drag[i] = from[h.k] * 0.1;
  const v = P.sizeFromDrag(id, h.k, from, drag, 0, rate);
  if (v <= h.param.min || v >= h.param.max) continue;
  const moved = off(S.clampSizes(id, { ...from, [h.k]: v })) - off(from);
  ok(Math.abs(moved - drag[i]) < Math.abs(drag[i]) * 0.02, 'handle follows the pointer: ' + id + ' ' + h.k + ' moved ' + moved + ' for ' + drag[i] + ' (rate ' + rate + ')');
  checked++;
}
ok(checked > 20, 'handles checked: ' + checked);
ok(near(P.middleRate('box', S.defaultSizes('box'), 'height'), 0.5) && near(P.middleRate('box', S.defaultSizes('box'), 'width'), 0.5) && near(P.middleRate('cylinder', S.defaultSizes('cylinder'), 'radius'), 1), 'rates: box height and width 0.5, cylinder radius 1');
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ok(!P.loadFromMiddle(store) && P.saveFromMiddle(store, true) && P.loadFromMiddle(store) && P.saveFromMiddle(store, false) && !P.loadFromMiddle(store) && !P.loadFromMiddle(null), 'the switch: off at the start, remembered');

// sides and centers that catch while dragging (align-catch.js)
{
  const C = await load('align-catch.js');
  const box = (x0, y0, x1, y1, z1 = 10) => ({ min: [x0, y0, 0], max: [x1, y1, z1] });
  const moving = box(0, 0, 10, 10), other = { id: 'o', ...box(50, 30, 70, 50) };
  const run = (delta, opts = {}) => C.alignCatch(moving, [other], delta, { tol: 1, ...opts });
  let h = run([50.6, 3, 0]);
  ok(h && h.delta[0] === 50 && h.delta[1] === 3 && h.axes.length === 1 && h.axes[0].mine === 'min' && h.axes[0].theirs === 'min', 'left side to left side: exact');
  h = run([69.4, 3, 0]);
  ok(h && h.delta[0] === 70 && h.axes[0].theirs === 'max', 'left side to the right side');
  h = C.alignCatch(moving, [{ id: 'w', ...box(50, 30, 80, 50) }], [64.5, 3, 0], { tol: 1 });
  ok(h && h.delta[0] === 65 && h.axes[0].mine === 'min' && h.axes[0].theirs === 'mid', 'left side to the center');
  h = run([55.3, 34.8, 0]);
  ok(h && h.delta[0] === 55 && h.delta[1] === 35 && h.axes.map((x) => x.mine + x.theirs).join() === 'midmid,midmid', 'centers both ways, on two axes');
  ok(h.axes[0].a[0] === 60 && h.axes[0].b[0] === 60 && h.axes[0].a[1] < 30 && h.axes[0].b[1] > 49, 'the line lies at x = 60 and runs past both boxes');
  ok(run([33, 3, 0]) === null, 'none past the tolerance');
  ok(run([50.6, 3, 0], { tol: 0.5 }) === null, 'a smaller tolerance catches less');
  h = run([3, 0.5, 0]);
  ok(h === null, 'an axis that does not move is left alone');
  h = run([50.6, 30.4, 0], { axes: [0] });
  ok(h && h.delta[0] === 50 && h.delta[1] === 30.4, 'only the axes asked for');
  h = run([50.6, 0, 0.5], { axes: [2] });
  ok(h && h.delta[2] === 0, 'up and down too');
  const many = Array.from({ length: 300 }, (_, i) => ({ id: 'f' + i, ...box(1000 + i * 50, 0, 1010 + i * 50, 10) }));
  ok(C.alignCatch(moving, [...many, other], [50.6, 3, 0], { tol: 1 }).axes[0].id === 'o', 'more than 200 objects: the nearest ones are looked at');
}

console.log(`beginner arranging: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
