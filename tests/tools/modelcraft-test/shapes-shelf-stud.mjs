#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shapes-shelf-stud.mjs — known answers for the studded brick (0.16 MW.1265): the recipe, whole studs and plates on the
 * handles, on a scale and on a typed size.
 *   node tools/modelcraft-test/shapes-shelf-stud.mjs     on its own
 *   run({ok, close, section, APP})                       from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP0 = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');

export async function run({ ok, close, section, APP = APP0 }) {
  const load = (f) => import(pathToFileURL(path.join(APP, f)));
  const S = await load('shapes-shelf.js'), P = await load('shapes-shelf-place.js'), R = await load('shapes-shelf-resize.js');
  const MD = await load('model.js'), Z = await load('scale-zones.js'), N = await load('scale-nu.js');
  section('Studded brick (0.16 MW.1265)');
  const def = S.defaultSizes('studBrick');
  const make = (o = {}) => { const s = S.makeShape('studBrick', { ...def, ...o }); return { s, c: S.solidCheck(s), p: S.studBrickPlan({ ...def, ...o }) }; };
  const box = (c) => c.bbox.max.map((v, i) => (v - c.bbox.min[i]) * 1000);
  const same = (c, mm, what) => box(c).forEach((v, i) => close(v, mm[i], 1e-6, `${what}: size ${i}`));

  const b = make();
  ok(b.c.errors.length === 0, 'brick 2 x 4 x 3: a closed outward solid');
  same(b.c, [32, 16, 11.3], 'brick 2 x 4 x 3 (9.6 mm body and 1.7 mm studs)');
  close(b.p.H * 1000, 9.6, 1e-9, 'body height 9.6 mm');
  ok(b.p.studs.length === 8 && b.p.tubes.length === 3, `8 studs and 3 tubes (${b.p.studs.length}, ${b.p.tubes.length})`);
  close(b.p.wall * 1000, 1.4, 1e-9, 'the fit 0.1 thins the 1.5 mm wall to 1.4');
  close(b.p.tubeR * 2000, 8 * Math.SQRT2 - 4.8 - 0.1, 1e-9, 'and the tube diameter by 0.1');
  ok(make({ fit: 0 }).c.volume > b.c.volume && make({ fit: 0.0005 }).c.volume < b.c.volume, 'more fit, less material');

  const plate = make({ kind: 1 }), tile = make({ kind: 2 }), slope = make({ kind: 3 }), round = make({ kind: 4 });
  for (const [n, q] of Object.entries({ plate, tile, slope, round })) ok(q.c.errors.length === 0, `${n}: closed outward solid ${q.c.errors.join()}`);
  same(plate.c, [32, 16, 4.9], 'plate: one plate high');
  same(tile.c, [32, 16, 9.6], 'tile: no studs on top');
  ok(tile.p.studs.length === 0, 'tile: 0 studs');
  same(slope.c, [32, 16, 11.3], 'slope: the same box');
  ok(slope.p.studs.length === 4 && slope.c.volume > 0, 'slope 2 x 4 x 3: studs only on the flat row');
  ok(slope.p.studs.every(([, y]) => y - slope.p.studR > -slope.p.W / 2 + slope.p.inset), 'slope: no stud on the cut');
  // the cut face is at 45 degrees from the top of the first plate
  close(slope.p.inset * 1000, 6.4, 1e-9, 'slope: cut in by the height above the first plate');
  same(round.c, [8, 8, 11.3], 'round: one stud across');
  ok(round.p.studs.length === 1 && round.s.pts.every(([x, y]) => Math.hypot(x, y) <= 0.004 + 1e-9), 'round: a cylinder with one stud');
  same(make({ bscale: 1 }).c, [64, 32, 22.6], 'scale 2x');
  same(make({ bscale: 2 }).c, [128, 64, 45.2], 'scale 4x');
  for (const o of [{ nx: 1, ny: 1 }, { nx: 1, ny: 6 }, { nx: 1, kind: 3 }, { nx: 4, ny: 2, kind: 3, plates: 12 }, { kind: 3, plates: 1 }, { nx: 16, ny: 48, plates: 36 }, { pitch: 0.002, studd: 0.04, fit: 0.0005, kind: 3, nx: 5 }, { pitch: 0.05, studd: 0.001, swall: 0.01, plates: 1 }]) {
    const q = make(o);
    ok(q.c.errors.length === 0 && Math.abs(q.c.bbox.min[2]) < 1e-9, `${JSON.stringify(o)}: closed, on the ground ${q.c.errors.join()}`);
  }
  const lim = S.clampSizes('studBrick', { nx: 99, ny: 0, plates: 99, fit: 1 });
  ok(lim.nx === 16 && lim.ny === 1 && lim.plates === 36 && lim.fit === 0.0005, 'limits: 16, 1, 36 and fit 0.5 mm');

  section('Studded brick: whole studs and plates (0.16 MW.1265)');
  const hs = P.handleSizes('studBrick');
  ok(hs.length === 3 && hs.every((h) => h.whole), 'three handles, all counting');
  ok(P.handleSizes('box').every((h) => !h.whole) && P.handleSizes('stairs').every((h) => h.k !== 'steps'), 'other shapes as before');
  ok(P.sizeFromDrag('studBrick', 'ny', def, [0.009, 0, 0], 0) === 5, 'a little over one stud (9 mm), Alt or not: 5 studs');
  ok(P.sizeFromDrag('studBrick', 'ny', def, [0.0035, 0, 0], 0) === 4, 'under half a stud: still 4');
  ok(P.sizeFromDrag('studBrick', 'plates', def, [0, 0, 0.0033], 0) === 4, 'the height handle steps in plates');
  ok(P.sizeFromDrag('studBrick', 'ny', def, [-1, 0, 0], 0) === 1, 'at least one stud');
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  close(P.keepFarEnd(I, 'studBrick', def, { ...def, ny: 5 }, 'ny')[12], 0.004, 1e-12, 'the far end stays: the placement moves half a stud');

  const place = (m, o = {}, at = I) => {
    const s = S.clampSizes('studBrick', { ...def, ...o }), d = m.newMeshDef(P.shapeMesh(S.makeShape('studBrick', s)), 'brick');
    d.shape = P.recipeOf('studBrick', s, d.mesh);
    return m.place(m.root, d.id, at);
  };
  const of = (m, iid) => { const i = m.root.insts.get(iid), d = m.def(i.def); return { i, d, s: d.shape?.sizes, b: m.bbox(d, i.m) }; };
  const scale = (m, iid, f, label = 'Scale') => { const out = []; N.scaleSelection(m, [], [{ t: 'i', id: iid }], f, [-0.016, -0.008, 0], label, out); return out.at(-1); };
  let m = new MD.Model(), id = m.change('place', (mm) => place(mm));
  const r = scale(m, id, [1.4, 1, 1]), q = of(m, id);
  ok(r.made && q.s.ny === 6 && q.s.nx === 2 && q.s.plates === 3, `1.4 along the length: 2 x 6 studs, 3 plates (${q.s.nx} x ${q.s.ny}, ${q.s.plates})`);
  close(Math.hypot(q.i.m[0], q.i.m[1], q.i.m[2]), 1, 1e-12, 'the placement is not scaled');
  close(q.b.min[0] * 1000, -16, 1e-6, 'the end that stayed put stays put');
  close((q.b.max[0] - q.b.min[0]) * 1000, 48, 1e-6, '6 studs are 48 mm');
  ok(q.d.mesh.vertexCount === S.makeShape('studBrick', q.s).pts.length, 'made again from the recipe, not stretched');
  m.undo();
  ok(of(m, id).s.ny === 4, 'one undo step');
  // a turned brick: a scale along the axes it is turned onto still counts
  m = new MD.Model(); id = m.change('place', (mm) => place(mm, {}, [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  ok(scale(m, id, [1, 1.5, 1]).made && of(m, id).s.ny === 6, 'turned a quarter: the world Y scale is the length');
  // turned by 30 degrees: an even scale counts, an uneven one shears
  const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6), turned = [c, sn, 0, 0, -sn, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  m = new MD.Model(); id = m.change('place', (mm) => place(mm, {}, turned));
  ok(scale(m, id, [2, 2, 2]).made && of(m, id).s.nx === 4 && of(m, id).s.ny === 8 && of(m, id).s.plates === 6, 'turned 30 degrees, evenly 2x: 4 x 8, 6 plates');
  const shear = scale(m, id, [2, 1, 1]);
  ok(shear.plain && !of(m, id).d.shape, 'an uneven scale of a turned brick: applied as for any mesh, the recipe dropped');
  // two placements of one brick: only the scaled one changes
  m = new MD.Model(); id = m.change('place', (mm) => place(mm));
  const id2 = m.change('copy', (mm) => mm.place(mm.root, mm.root.insts.get(id).def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.1, 0, 0, 1]));
  scale(m, id, [2, 1, 1]);
  ok(of(m, id).s.ny === 8 && of(m, id2).s.ny === 4, 'a shared brick: the other placement keeps its size');
  // typed sizes
  const type = (axis, mm) => m.change('type', (mo) => R.wholeType(mo, mo.root, id2, axis, mm / 1000));
  ok(type(0, 45).made.ny === 6, 'typed width 45 mm: 6 studs along');
  ok(type(1, 30).made.nx === 4, 'typed depth 30 mm: 4 studs across');
  ok(type(2, 11.3).made.plates === 3 && type(2, 17.7).made.plates === 5, 'typed height counts the studs on top: 11.3 is 3 plates, 17.7 is 5');
  close(of(m, id2).b.min[2], 0, 1e-12, 'it stays on the ground');
  // an edited brick is a plain mesh
  m = new MD.Model(); id = m.change('place', (mm) => place(mm));
  delete of(m, id).d.shape;
  ok(scale(m, id, [1.4, 1, 1]) === undefined && of(m, id).i.m[0] === 1.4, 'no recipe: scaled as any mesh');
  // live preview (the Scale tool): frames do not pile up and Cancel puts the brick back
  m = new MD.Model(); id = m.change('place', (mm) => place(mm));
  const defs = m.defs.size;
  m.begin();
  for (const f of [1.2, 1.6, 2]) m.preview((mm) => Z.scaleSel(mm, mm.root, [{ t: 'i', id }], [f, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), Z.zoneScope(m, m.root, [{ t: 'i', id }]));
  ok(of(m, id).s.ny === 8 && m.defs.size === defs, 'preview: the last frame only');
  m.abort();
  ok(of(m, id).s.ny === 4 && m.defs.size === defs, 'cancel puts it back');

  section('Studded brick in a scaled group (0.16 MW.1438)');
  const V = await load('vec.js'), A = await load('shapes-shelf-agent.js');
  const cube = (mm, at) => { const d = mm.newMeshDef(P.shapeMesh(S.makeShape('box', { width: 0.02, depth: 0.02, height: 0.02 })), 'box'); return mm.place(mm.root, d.id, V.translation(at)); };
  const group = (mm, ids, kind = 'group') => mm.makeGroup(mm.root, ids.map((i) => ({ t: 'i', id: i })), kind);
  // every placement below `iid`, with the matrix that takes it to the model
  const under = (mm, iid) => {
    const out = [], walk = (d, W) => { for (const i of d.insts.values()) { const c = mm.def(i.def), M = V.mmul(W, i.m); if (c.mesh) out.push({ d: c, i, b: mm.bbox(c, M), sizes: c.shape?.sizes }); else walk(c, M); } };
    const i = mm.root.insts.get(iid);
    walk(mm.def(i.def), i.m);
    return out;
  };
  const scaled = (mm, iids, f) => { const out = []; N.scaleSelection(mm, [], iids.map((i) => ({ t: 'i', id: i })), f, [0, 0, 0], 'Scale', out); return out; };
  const w = (q, k = 0) => (q.b.max[k] - q.b.min[k]) * 1000;
  const pair = (mm) => group(mm, [place(mm, {}, V.translation([0.016, 0.008, 0])), place(mm, {}, V.translation([0.048, 0.008, 0])), cube(mm, [0.08, 0.01, 0])]);
  m = new MD.Model(); let g = m.change('place', pair);
  let out = scaled(m, [g], [1.5, 1.5, 1.5]), parts = under(m, g);
  const bricks = () => parts.filter((q) => q.sizes && q.sizes.ny), blocks = () => parts.filter((q) => !q.sizes || !q.sizes.ny);
  ok(out.filter((q) => q.made).length === 2 && bricks().every((q) => q.sizes.ny === 6 && q.sizes.nx === 3), 'group of two bricks and a box, 1.5: both bricks 3 x 6 studs');
  ok(bricks().every((q) => Math.abs(Math.hypot(q.i.m[0], q.i.m[1], q.i.m[2]) - 1) < 1e-12), 'the bricks are not scaled (the stud pitch is 8 mm)');
  ok(bricks().every((q) => Math.abs(w(q) - 48) < 1e-6), '6 studs are 48 mm');
  close(bricks()[1].b.min[0] * 1000, 48, 1e-6, 'the second brick starts where the scale puts it');
  close(w(blocks()[0]), 30, 1e-6, 'the box is 1.5 times');
  close(Math.hypot(m.root.insts.get(g).m[0], m.root.insts.get(g).m[1]), 1, 1e-12, 'the group itself is not scaled');
  ok(R.wholeSay(out, (k, v) => k + ':' + v?.n) === 'sh.stud.group:2', 'the status line counts the bricks');
  m.undo(); parts = under(m, g);
  ok(bricks().every((q) => q.sizes.ny === 4) && Math.abs(w(blocks()[0]) - 20) < 1e-6, 'one undo puts it all back');
  // a group in a group
  m = new MD.Model(); g = m.change('place', (mm) => group(mm, [pair(mm), cube(mm, [0, 0.05, 0])]));
  scaled(m, [g], [1.5, 1.5, 1.5]); parts = under(m, g);
  ok(bricks().length === 2 && bricks().every((q) => q.sizes.ny === 6 && Math.abs(w(q) - 48) < 1e-6) && blocks().every((q) => Math.abs(w(q) - 30) < 1e-6), 'a group in a group: the same');
  m.undo(); parts = under(m, g);
  ok(bricks().every((q) => q.sizes.ny === 4), 'and one undo');
  // the live preview of the Scale tool, then cancel and commit
  m = new MD.Model(); g = m.change('place', (mm) => group(mm, [pair(mm)]));
  const sc = Z.zoneScope(m, m.root, [{ t: 'i', id: g }]), count = m.defs.size;
  m.begin();
  for (const f of [1.1, 1.3, 1.5]) m.preview((mm) => Z.scaleSel(mm, mm.root, [{ t: 'i', id: g }], [f, 0, 0, 0, 0, f, 0, 0, 0, 0, f, 0, 0, 0, 0, 1]), sc);
  parts = under(m, g);
  ok(m.defs.size === count && bricks().every((q) => q.sizes.ny === 6) && Math.abs(w(blocks()[0]) - 30) < 1e-6, 'preview frames do not pile up');
  m.abort(); parts = under(m, g);
  ok(m.defs.size === count && bricks().every((q) => q.sizes.ny === 4) && Math.abs(w(blocks()[0]) - 20) < 1e-6, 'cancel puts it back');
  // a component with two copies
  m = new MD.Model();
  const two = m.change('place', (mm) => { const c = group(mm, [place(mm)], 'component'); return [c, mm.place(mm.root, mm.root.insts.get(c).def, V.translation([0, 0.1, 0]))]; });
  out = scaled(m, [two[0]], [1.5, 1.5, 1.5]); parts = under(m, two[0]);
  ok(out.some((q) => q.left === 1 && q.why === 'copies') && parts[0].sizes.ny === 4 && Math.abs(w(parts[0]) - 48) < 1e-6 && Math.abs(w(under(m, two[1])[0]) - 32) < 1e-6, 'one of two copies scaled: its brick stretches, the other is untouched, and the line says so');
  m.undo();
  const before = under(m, two[1])[0].b.min[1];
  out = scaled(m, two, [1.5, 1.5, 1.5]);
  ok(out.length === 1 && out[0].made && two.every((c) => under(m, c)[0].sizes.ny === 6 && Math.abs(w(under(m, c)[0]) - 48) < 1e-6), 'both copies scaled alike: the component changes once, both follow');
  close(under(m, two[1])[0].b.min[1] * 1000, before * 1500, 1e-6, 'the second copy stands where the scale puts it');
  // paint stays on its side
  m = new MD.Model(); id = m.change('place', (mm) => place(mm));
  const top = (d) => { const me = d.mesh, n = [0, 0, 0], tb = me.bounds(), found = []; for (let f = 0; f < me.nf; f++) { me.faceNormalRaw(f, n); if (n[0] > 0 && Math.abs(n[1]) + Math.abs(n[2]) < 1e-12 && Math.abs(me.pos(me.faceVerts(f, [])[0])[0] - tb.max[0]) < 1e-9) found.push(f); } return found; };
  m.change('paint', () => { const me = of(m, id).d.mesh; for (const f of top(of(m, id).d)) me.setFaceMat(f, me.paintIndex('#ff0000')); });
  scale(m, id, [2, 1, 1]);
  const d2 = of(m, id).d;
  ok(top(d2).length > 0 && top(d2).every((f) => d2.mesh.facePaint(f) === '#ff0000') && d2.mesh.facePaint((top(d2)[0] + 1) % d2.mesh.nf) !== undefined, 'the painted end keeps its paint when the brick is made again');

  section('Assistant tools for the shelf (0.16 MW.1438)');
  m = new MD.Model(); m.units = 'mm';
  const call = (fn, a) => m.change('Assistant: x', (mm) => fn(mm, a, 'mm'));
  const added = call(A.addShape, { shape: 'studBrick', fields: { across: 2, along: 4 }, at: [0, 0] });
  ok(added.made.across === 2 && added.made.along === 4 && added.made.kind === 'brick' && added.size[0] === '32 mm', 'shape_add: a 2 x 4 brick');
  const long = call(A.resizeShape, { id: added.id, size: { x: '61mm' } });
  ok(long.made.along === 8 && long.size[0] === '64 mm' && long.line === 'made again as 2 × 8 studs, 3 plates' && long.asked.size.x === '61mm', 'shape_resize to 61 mm: 8 studs, 64 mm, and the answer says so');
  m.undo();
  const by = call(A.resizeShape, { id: added.id, factors: 1.4 });
  ok(by.made.along === 6 && by.made.across === 3 && by.made.plates === 4, 'factors 1.4: 3 x 6 studs, 4 plates, as the Scale tool gives');
  ok(A.shapeInfo(m, added.id).fields.along === 6, 'model_describe says its fields');
  ok(A.shapeList('mm').length === S.SHAPES.length && A.shapeList('mm').every((q) => q.fields.length), 'shapes_list holds every recipe of the shelf');
  const refused = (fn, a, re, what) => { let msg = ''; try { call(fn, a); } catch (e) { msg = e.message; } ok(re.test(msg), `${what}: ${msg}`); };
  refused(A.addShape, { shape: 'studBrick', fields: { wide: 2 } }, /"wide" is not a field/, 'an unknown field is refused by name');
  refused(A.addShape, { shape: 'studBrick', fields: { across: 40 } }, /across goes from 1 to 16/, 'a size the shelf refuses');
  refused(A.addShape, { shape: 'studBrick', fields: { kind: 'round', across: 2 } }, /fixed at 1/, 'a count the kind fixes');
  refused(A.addShape, { shape: 'nothing' }, /shapes_list/, 'no such shape');
  const plain = m.change('g', (mm) => group(mm, [cube(mm, [0, 0, 0])]));
  refused(A.resizeShape, { id: plain, factors: 2 }, /not a shelf shape/, 'not a shelf shape');

  await fitForAll({ ok, close, section, load });
}

/* ---------- 0.16 MW.1691: one fit for every studded brick ---------- */

async function fitForAll({ ok, close, section, load }) {
  const S = await load('shapes-shelf.js'), P = await load('shapes-shelf-place.js'), R = await load('shapes-shelf-resize.js');
  const X = await load('shapes-shelf-extra.js'), A = await load('shapes-shelf-agent.js'), MD = await load('model.js'), V = await load('vec.js');
  section('Use for all bricks (0.16 MW.1691)');
  const def = S.defaultSizes('studBrick');
  let m = new MD.Model();
  const mk = (mm, o, x, into = mm.root) => {
    const sizes = S.clampSizes('studBrick', { ...def, ...o }), d = mm.newMeshDef(P.shapeMesh(S.makeShape('studBrick', sizes)), 'brick');
    d.shape = P.recipeOf('studBrick', sizes, d.mesh);
    return mm.place(into, d.id, V.translation([x, 0, 0]));
  };
  // six bricks of three kinds: two in a group, one a copy of another
  let ids, g;
  m.change('make', (mm) => {
    ids = [mk(mm, {}, 0), mk(mm, { kind: 1 }, 0.05), mk(mm, { kind: 2 }, 0.1), mk(mm, { nx: 2, ny: 2 }, 0.15), mk(mm, { kind: 1, nx: 4 }, 0.2)];
    ids.push(mm.place(mm.root, mm.root.insts.get(ids[0]).def, V.translation([0.25, 0, 0])));   // the copy
    g = mm.makeGroup(mm.root, [{ t: 'i', id: ids[3] }, { t: 'i', id: ids[4] }], 'group');
  });
  const defOf = (path) => m.def(path.at(-1).def);
  const all = () => {
    const out = [];
    const walk = (d) => { for (const [iid, i] of d.insts) { const c = m.def(i.def); if (c.mesh) out.push({ iid, i, d: c, holder: d }); else walk(c); } };
    walk(m.root);
    return out;
  };
  /** The radius of the tube (the stud hole seen from below), read off the mesh: the points under the roof nearest a tube axis. */
  const tube = (d) => {
    const p = S.studBrickPlan(d.shape.sizes);
    if (!p.tubes.length) return null;
    const [x, y] = p.tubes[0];
    let r = 0;
    for (let v = 0; v < d.mesh.nv; v++) { const q = d.mesh.pos(v), k = Math.hypot(q[0] - x, q[1] - y); if (k <= p.tubeR + 1e-9 && Math.abs(q[2]) < 1e-9) r = Math.max(r, k); }
    return r;
  };
  const places = () => JSON.stringify(all().map((q) => [q.iid, q.i.m]));
  const fits = () => all().map((q) => +(q.d.shape.sizes.fit * 1000).toFixed(4));
  const first = all().find((q) => q.iid === ids[0]);
  first.d.mesh.setFaceMat(0, first.d.mesh.paintIndex('#ff0000'));
  const plated = all().find((q) => q.iid === ids[1]);
  for (let f = 0; f < plated.d.mesh.nf; f += 7) plated.d.mesh.setFaceMat(f, plated.d.mesh.paintIndex('#00ff00'));
  const paintOf = () => all().map((q) => Array.from({ length: q.d.mesh.nf }, (_, f) => q.d.mesh.facePaint(f) || '').join());
  const paint = paintOf(), where = places(), radius = all().map((q) => tube(q.d));
  ok(R.studBricks(m).reduce((n, q) => n + q.n, 0) === 6, 'six placed bricks are found, the grouped ones and the copy among them');
  // set 0.18 on one of them, then give it to all
  m.change('one', (mm) => R.remake(mm, { inst: mm.root.insts.get(ids[2]), d: mm.def(mm.root.insts.get(ids[2]).def), id: 'studBrick' }, { ...def, kind: 2, fit: 0.00018 }, mm.root.insts.get(ids[2]).m));
  let res;
  const n0 = m.undoStack.length;
  m.change('fit', (mm) => { res = R.fitAll(mm, 0.00018); });
  ok(res.given === 6 && res.edited === 0 && res.locked === 0, `the line counts 6 (${JSON.stringify(res)})`);
  ok(m.undoStack.length === n0 + 1, 'one undo step');
  ok(fits().every((v) => v === 0.18), 'all six have 0.18 ' + fits());
  all().forEach((q, k) => { if (radius[k] !== null) close((radius[k] - tube(q.d)) * 2000, 0.08, 1e-6, 'brick ' + k + ': the tube is 0.08 mm thinner'); });
  ok(radius.filter((r) => r !== null).length >= 4, 'tubes were measured');
  ok(places() === where, 'places unchanged');
  ok(JSON.stringify(paintOf()) === JSON.stringify(paint), 'paint unchanged, face by face');
  const a = m.root.insts.get(ids[0]), c = m.root.insts.get(ids[5]);
  ok(a.def === c.def && [...m.defs.values()].filter((d) => d.shape).length === 5, 'the copy still shares one mesh: made once, no old mesh left');
  m.undo();
  ok(fits().filter((v) => v === 0.1).length === 5 && fits().filter((v) => v === 0.18).length === 1, 'Undo: the others back to 0.1 ' + fits());
  m.undo();
  ok(fits().every((v) => v === 0.1), 'and the single change: all 0.1');
  m.redo(); m.redo();
  ok(fits().every((v) => v === 0.18), 'Redo: all 0.18');
  const again = m.undoStack.length;
  m.change('fit', (mm) => { res = R.fitAll(mm, 0.00018); });
  ok(res.given === 6 && m.undoStack.length === again, 'the same fit again changes nothing and makes no step');

  // saved and read back, the bricks are still as made
  const back = new MD.Model(); back.load(JSON.parse(JSON.stringify(m.toJSON())));
  let r2;
  back.change('fit', (mm) => { r2 = R.fitAll(mm, 0.0002); });
  ok(r2.given === 6 && !r2.edited, `after save and read the bricks still count as made: ${JSON.stringify(r2)}`);

  // a brick edited by hand (an inner point, which leaves the box and the counts alone) is left
  const hand = all().find((q) => q.iid === ids[1]), mesh = hand.d.mesh;
  const b = mesh.bounds();
  let v0 = 0;
  for (let v = 0; v < mesh.nv; v++) { const p = mesh.pos(v); if (p[0] > b.min[0] + 1e-4 && p[0] < b.max[0] - 1e-4 && p[1] > b.min[1] + 1e-4 && p[1] < b.max[1] - 1e-4) { v0 = v; break; } }
  const was = [...mesh.pos(v0)];
  mesh.setPos(v0, was[0] + 0.0002, was[1], was[2]);
  ok(P.meshSig(mesh) === hand.d.shape.sig, 'the box and counts do not show this edit');
  m.change('fit', (mm) => { res = R.fitAll(mm, 0.00025); });
  ok(res.given === 5 && res.edited === 1, `edited by hand: left and counted (${JSON.stringify(res)})`);
  ok(Math.abs(all().find((q) => q.iid === ids[1]).d.mesh.pos(v0)[0] - was[0] - 0.0002) < 1e-9, 'its edit is still there');

  // a locked folder's brick is left; a hidden one is changed; a locked group's bricks are left
  m = new MD.Model();
  m.change('make', (mm) => { ids = [mk(mm, {}, 0), mk(mm, {}, 0.05), mk(mm, {}, 0.1)]; g = mm.makeGroup(mm.root, [{ t: 'i', id: ids[2] }], 'group'); });
  const f = m.addFolder ? m.addFolder('Fixed') : null;
  const fid = typeof f === 'object' && f ? f.id : f;
  m.root.insts.get(ids[0]).folder = fid; m.root.insts.get(g).folder = fid; m.folder(fid).locked = true;
  m.root.insts.get(ids[1]).hidden = true;
  m.change('fit', (mm) => { res = R.fitAll(mm, 0.0003); });
  ok(res.given === 1 && res.locked === 2, `locked left, hidden changed (${JSON.stringify(res)})`);

  // a 2x brick stores the typed fit, not a doubled one
  m = new MD.Model();
  m.change('make', (mm) => { mk(mm, { bscale: 1 }, 0); });
  m.change('fit', (mm) => { R.fitAll(mm, 0.00015); });
  const two = all()[0].d;
  close(two.shape.sizes.fit, 0.00015, 1e-12, '2x brick: the stored fit is the typed one');
  close(S.studBrickPlan(two.shape.sizes).fit, 0.0003, 1e-12, '2x brick: the recipe scales it once');

  // the kept fit
  const box = new Map(), store = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
  ok(X.startSizes('studBrick', store).fit === 0.0001, 'no kept fit: 0.1 mm');
  X.keepStudFit(store, 0.00018);
  ok(X.startSizes('studBrick', store).fit === 0.00018 && X.startSizes('box', store).fit === undefined && S.defaultSizes('studBrick').fit === 0.0001, 'the kept fit starts studded bricks only; the recipe default stays');
  X.keepStudFit(store, 7);
  ok(X.startSizes('studBrick', store).fit === 0.0005, 'a kept value out of range is held in range');
  X.forgetStudFit(store);
  ok(X.startSizes('studBrick', store).fit === 0.0001 && X.startSizes('studBrick', null).fit === 0.0001, 'forgotten, or no store: 0.1');
  X.keepStudFit(store, 0.00018);
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  m = new MD.Model(); m.units = 'mm';
  const added = m.change('a', (mm) => A.addShape(mm, { shape: 'studBrick' }, 'mm'));
  const own = m.change('a', (mm) => A.addShape(mm, { shape: 'studBrick', fields: { fit: '0.3mm' } }, 'mm'));
  close(A.shelfShape(m, added.id).sizes.fit, 0.00018, 1e-12, 'shape_add with no fit starts from the kept one');
  close(A.shelfShape(m, own.id).sizes.fit, 0.0003, 1e-12, 'shape_add with a fit keeps it');
  if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage;

  await (async () => {
  /* ---------- 0.16 MW.1718: stud holes, a brick underside and studs alone ---------- */
  section('Stud pieces (0.16 MW.1718)');
  const C = await load('shapes-shelf-cut.js'), BG = await load('beginner.js'), SO = await load('solids.js'), ST = await load('shapes-shelf-stud.js');
  const MF = await SO.manifold(() => import(pathToFileURL(path.join(APP0, '../../../vendor/manifold-3d/current/manifold.js')).href));
  const area = (r) => 8 * r * r * Math.sin(Math.PI / 8);   // a 16-sided circle
  const piece = (id, o = {}) => { const z = { ...S.defaultSizes(id), ...o }; const s = S.makeShape(id, z); return { s, c: S.solidCheck(s), p: S.studPiecePlan(id, z) }; };
  const vol = (c, want, what) => close(c.volume / want, 1, 1e-9, what);
  const man = (s) => { const tris = []; for (const f of s.faces) for (let i = 1; i + 1 < f.length; i++) tris.push([s.pts[f[0]], s.pts[f[i]], s.pts[f[i + 1]]]); return SO.toManifold(MF, tris, [0, 0, 0], 'x'); };
  const u = 0.0002;
  for (const [nx, ny] of [[1, 1], [1, 4], [2, 2], [2, 4], [6, 8]]) {
    for (const bscale of [0, 1, 2]) {
      for (const fit of [0, 0.0001, 0.0005]) {
        const o = { nx, ny, bscale, fit }, k = [1, 2, 4][bscale], tag = `${nx}x${ny} ${k}x fit ${fit * 1000}`;
        const brick = S.studBrickPlan({ ...def, ...o, plates: 1 });
        const H = piece('studHoles', o), U = piece('studUnder', o), T = piece('studsOnly', o);
        ok(!H.c.errors.length && !U.c.errors.length && !T.c.errors.length, `${tag}: closed outward shells ${[H.c.errors, U.c.errors, T.c.errors].join()}`);
        close(H.p.holeR * 2000, (4.8 + fit * 1000) * k, 1e-9, `${tag}: hole = stud + fit`);
        vol(H.c, nx * ny * area(H.p.holeR) * (brick.studH + brick.fit + u), `${tag}: holes volume`);
        vol(T.c, nx * ny * area(brick.studR) * (brick.studH + u), `${tag}: studs volume`);
        ok(JSON.stringify(T.p.studs) === JSON.stringify(brick.studs) && T.p.studR === brick.studR, `${tag}: studs where the brick has them`);
        close(U.p.depth, brick.roofZ, 1e-12, `${tag}: hollow as deep as under a plate`);
        const cav = (brick.L - 2 * brick.wall) * (brick.W - 2 * brick.wall);
        vol(U.c, (cav - brick.tubes.length * (area(brick.tubeR) - area(brick.tubeRi))) * (brick.roofZ + u), `${tag}: hollow volume`);
        // a plain block minus the hollow is the 1-plate tile (the brick without studs); plus the studs it is the plate
        const blk = man(S.makeShape('box', { width: brick.L, depth: brick.W, height: brick.H })), cut = blk.subtract(man(U.s));
        const tile = S.solidCheck(S.makeShape('studBrick', { ...def, ...o, kind: 2, plates: 1 })).volume;
        const plateV = S.solidCheck(S.makeShape('studBrick', { ...def, ...o, kind: 1 })).volume;
        const joined = cut.add(man({ pts: T.s.pts.map(([x, y, z]) => [x, y, z + brick.H]), faces: T.s.faces }));
        if (k > 1 || fit === 0.0001) {
          close(cut.volume() / tile, 1, 2e-5, `${tag}: block minus hollow is the brick underside`);
          close(joined.volume() / plateV, 1, 2e-5, `${tag}: and with the studs, the plate`);
          close(cut.subtract(man(S.makeShape('studBrick', { ...def, ...o, kind: 2, plates: 1 }))).volume() / tile, 0, 2e-5, `${tag}: nothing outside the brick`);
        }
        blk.delete(); cut.delete(); joined.delete();
      }
    }
  }
  close(piece('studUnder', { hollow: 0.008 }).p.depth, 0.008, 1e-12, 'a typed hollow depth is used');
  close(piece('studUnder').p.wall * 1000, 1.4, 1e-9, 'wall = 1.5 - fit');
  close(piece('studsOnly', { fit: 0.0005 }).c.volume, piece('studsOnly').c.volume, 1e-15, 'the fit does not change a stud');
  ok(S.isCutter('studHoles') && S.isCutter('studUnder') && !S.isCutter('studsOnly') && !S.isCutter('studBrick'), 'two of the three are cutters');
  ok(ST.STUD_IDS.every((id) => S.SHAPES.find((d) => d.id === id).group === 'building'), 'all in Building');
  ok(P.handleSizes('studHoles').map((h) => h.k).join() === 'nx,ny' && P.handleSizes('studUnder').every((h) => h.whole), 'two counting handles');

  // placed: a hole, kept through saving, a resize, the fit for all, and Subtract and Group
  m = new MD.Model(); m.units = 'mm';
  const put = (id, fields, at) => m.change('a', (mm) => A.addShape(mm, { shape: id, fields, at }, 'mm')).id;
  const placedIds = { holes: put('studHoles', { across: 2, along: 2 }), under: put('studUnder', {}, ['50', '0']), studs: put('studsOnly', {}, ['100', '0']), box: put('box', { width: '16mm', depth: '16mm', height: '9.6mm' }, ['0', '0']) };
  const held = (model, iid) => BG.isHole(model, model.root.insts.get(iid));
  ok(held(m, placedIds.holes) && held(m, placedIds.under) && !held(m, placedIds.studs) && !held(m, placedIds.box), 'cutters are placed as holes');
  ok(A.shapeList('mm').filter((q) => q.cutter).map((q) => q.shape).join() === 'studHoles,studUnder', 'shapes_list says which are cutters');
  const reopened = new MD.Model(); reopened.restore(m.snapshot(), true);
  ok(held(reopened, placedIds.holes) && A.shelfShape(reopened, placedIds.under).id === 'studUnder', 'reopened: still shapes, cutters still holes');
  m.change('a', (mm) => A.resizeShape(mm, { id: placedIds.under, fields: { along: 6 } }, 'mm'));
  ok(held(m, placedIds.under) && A.shelfShape(m, placedIds.under).sizes.ny === 6, 'a resized cutter stays a hole');
  const res = m.change('a', (mm) => R.fitAll(mm, 0.00025));
  ok(res.given === 3 && ['holes', 'under', 'studs'].every((k) => A.shelfShape(m, placedIds[k]).sizes.fit === 0.00025) && held(m, placedIds.holes), 'the fit for all takes the three pieces');
  X.keepStudFit(store, 0.00025);
  ok(['studHoles', 'studUnder', 'studsOnly'].every((id) => X.startSizes(id, store).fit === 0.00025), 'the kept fit starts a new piece');
  ok(C.cutSplit(m, m.root, [placedIds.holes, placedIds.box])?.holes.join() === String(placedIds.holes), 'Group with a cutter cuts');
  ok(C.cutSplit(m, m.root, [placedIds.box, placedIds.studs]) === null && C.cutSplit(m, m.root, [placedIds.holes, placedIds.under]) === null, 'otherwise Group is as before');
  const before = SO.solidOp(MF, m, [], 'subtract', [placedIds.box], [placedIds.holes]);
  close(before.volume, 16e-3 * 16e-3 * 9.6e-3 - 4 * area((0.0048 + 0.00025) / 2) * (0.0017 + 0.00025), 1e-10, 'Subtract: four holes of 4.8 + fit');
  m.change('a', (mm) => BG.setHole(mm, mm.root, [placedIds.under], false));
  ok(!held(m, placedIds.under), 'a cutter can be turned solid again');
  })();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let pass = 0, fail = 0;
  const ok = (v, m) => { if (v) pass++; else { fail++; console.log('FAIL ' + m); } };
  await run({ ok, close: (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m} (got ${a}, want ${b})`), section: (s) => console.log('== ' + s) });
  console.log(`${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
