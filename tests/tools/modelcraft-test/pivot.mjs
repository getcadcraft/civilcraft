#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** pivot.mjs: known answers for a placement's turning point (MW.1014): the maths (dev/pivot.js) and the file (model.js). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function run({ ok, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const P = await imp('pivot.js'), V = await imp('vec.js'), M = await imp('model.js');
  const eq = (p, q, e = 1e-9) => !!p && p.length === q.length && p.every((x, i) => Math.abs(x - q[i]) < e);
  const bb = { min: [0, 0, 0], max: [0.2, 0.1, 0.01] };
  ok(eq(P.defaultPivot(bb), [0.1, 0.05, 0]), 'default: the middle of the bottom of the box');
  ok(eq(P.pivotIn({ m: V.ident() }, bb), [0.1, 0.05, 0]), 'standing at the origin it reads 100, 50, 0 mm');
  const at = (m) => ({ m, pivot: [0.2, 0.1, 0.01] });
  ok(eq(P.pivotIn(at(V.translation([1, 2, 3])), bb), [1.2, 2.1, 3.01]), 'it follows a move');
  ok(eq(P.pivotIn(at(V.rotation([0, 0, 1], Math.PI / 2)), bb), [-0.1, 0.2, 0.01]), 'it follows a turn');
  ok(eq(P.pivotIn(at(V.scaling(2)), bb), [0.4, 0.2, 0.02]), 'it follows a scale');
  const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  ok(eq(P.pivotIn(at(mirror), bb), [-0.2, 0.1, 0.01]), 'it follows a mirror');
  const messy = V.mmul(V.translation([3, -4, 5]), V.mmul(V.rotation([1, 2, 3], 0.7), V.mmul(mirror, V.scaling(0.001))));
  const want = [12.5, -7.25, 0.125], local = P.setPivotFrom({ m: messy }, want);
  ok(eq(P.pivotIn({ m: messy, pivot: local }, bb), want), 'typed point round trip through turn, mirror and a small scale');
  const inst = { m: messy }, moved = P.moveTo(inst, bb, [1, 2, -3]);
  ok(eq(P.pivotIn({ m: moved }, bb), [1, 2, -3]), 'moveTo lands the pivot within 1e-9');
  ok(moved.every((x, i) => (i >= 12 && i <= 14) || x === messy[i]), 'moveTo changes only the place');
  // hand-worked: pivot at the middle of the left edge (0, 0.05, 0), 90° about blue: the corner (0.2, 0, 0) goes to (0.05, 0.25, 0)
  const side = { m: V.ident(), pivot: [0, 0.05, 0] };
  const turned = { m: P.turnAbout(side, bb, [0, 0, 1], Math.PI / 2), pivot: side.pivot };
  ok(eq(P.pivotIn(turned, bb), [0, 0.05, 0]), 'turnAbout leaves the pivot in place');
  ok(eq(V.apply(turned.m, [0.2, 0, 0]), [0.05, 0.25, 0]), 'turnAbout turns a corner to the hand-worked point');
  let why = '';
  try { P.setPivotFrom({ m: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, [1, 1, 1]); } catch (e) { why = e.message; }
  ok(why === 'm3d.pivot.flat' || why.includes('scaled to nothing'), 'a placement squashed flat is refused (in words in the app: ' + why + ')');
  // the file: written only when set; three finite numbers are kept, anything else dropped
  const model = new M.Model();
  model.change('box', (m) => { M.addPolygon(m.root, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 1); });
  let iid;
  model.change('group', (m) => { iid = m.makeGroup(m.root, [...[...m.root.faces.keys()].map((id) => ({ t: 'f', id })), ...[...m.root.edges.keys()].map((id) => ({ t: 'e', id }))], 'group'); });
  const plain = model.snap().s;
  ok(!plain.includes('"pivot"'), 'no pivot set: nothing new in the file');
  model.change('pivot', (m) => { m.root.insts.get(iid).pivot = [0.25, 0.5, 0.75]; });
  const saved = JSON.parse(model.snap().s);
  const read = (value) => {
    const j = structuredClone(saved);
    const find = (o) => { if (o && typeof o === 'object') { if (o.pivot && o.def) o.pivot = value; Object.values(o).forEach(find); } };
    find(j);
    const n = new M.Model(); n.load(j);
    return n.root.insts.get(iid).pivot;
  };
  ok(eq(read([0.25, 0.5, 0.75]), [0.25, 0.5, 0.75]), 'save and read keeps the pivot');
  ok([[1, 2], [1, 2, 'x'], [1, 2, null], 'abc', {}, [1, 2, 3, 4]].every((v) => read(v) === undefined), 'reader drops anything that is not three finite numbers');
  const copy = M.copySel(model.root, [{ t: 'i', id: iid }]);
  ok(eq(model.root.insts.get(copy[0].id).pivot, [0.25, 0.5, 0.75]), 'a copy of the placement keeps it');
  // the faint markers: the open group's own shown placements with a turning point set
  const stub = (m, pivot, extra = {}) => ({ m, pivot, def: 1, ...extra });
  const off = { hiddenTags: () => new Set(['Off']) };
  const insts = new Map([[1, stub(V.translation([1, 0, 0]), [0, 1, 0])], [2, stub(V.ident())], [3, stub(V.ident(), [0, 0, 0], { hidden: true })], [4, stub(V.ident(), [0, 0, 0], { tag: 'Off' })]]);
  const marks = P.ownPivots(off, { def: { insts }, m: V.translation([0, 0, 5]) });
  ok(marks.length === 1 && marks[0].iid === 1 && eq(marks[0].at, [1, 1, 5]), 'ownPivots: only shown placements with a set point, in world coordinates');
  const many = new Map(); for (let i = 0; i < 600; i++) many.set(i, stub(V.ident(), [0, 0, 0]));
  ok(P.ownPivots(off, { def: { insts: many }, m: V.ident() }).length === 500, 'ownPivots: 500 at most');
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let n = 0, bad = 0;
  await run({ ok: (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(n - bad + '/' + n); process.exit(bad ? 1 : 0);
}
