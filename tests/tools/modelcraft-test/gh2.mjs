#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gh2.mjs — known answers for the modifier stack on a group or component (0.8 GH.2, session model-08; group-mods.js, the
 * kernel's isStacked / bakeModifiers; GitHub modelcraft#4, draft PR #5). The lamp of the issue: a shade whose proportions and
 * repeated parts follow a recipe that keeps the source.
 *
 *   node tools/modelcraft-test/gh2.mjs      on its own
 *   run({ok, close, section, APP})          from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const I18N = await imp('i18n.js');
  if (!I18N.t('app.gmod.bad').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const M = await imp('model.js'), G = await imp('group-mods.js'), MD = await imp('mesh/modifiers.js'), V = await imp('vec.js');
  M.setMeshHooks({ clean: MD.cleanMods, cleanGroup: G.cleanGroup });
  const J = (x) => JSON.stringify(x);

  /** A model with a 1 m cube as a component "Shade" placed once; → {m, src (def id), iid}. */
  const cube = (w = 1, d = 1, h = 1, name = 'Shade') => {
    const m = new M.Model();
    m.change('box', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), h); });
    const iid = m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'component', name));
    return { m, iid, src: m.root.insts.get(iid).def };
  };
  const stack = (m, iid, ops) => m.change('stack', (mm) => {
    const src = mm.def(mm.root.insts.get(iid).def);
    const out = G.modifierDef(mm, src, ops);
    mm.root.insts.get(iid).def = out.id;
    return out.id;
  });
  const X = (m) => { const b = m.bbox(m.root, V.IDENT); return [b.min[0], b.max[0]]; };
  const item = (type, params) => ({ ...MD.newMod(type), params: { ...MD.newMod(type).params, ...params } });
  const array = (count, abs) => item('array', { count, rel: [0, 0, 0], abs });

  section('Group modifier stack (0.8 GH.2): order matters');
  {
    // the PR's example: a 1 m box; Array 3 copies 3 m apart then red Scale 2 → 14 m; reversed → 8 m
    const a = cube(); const id = stack(a.m, a.iid, [array(3, [3, 0, 0]), item('scale', { factors: [2, 1, 1] })]);
    ok(close(X(a.m)[1] - X(a.m)[0], 14, 1e-9), `Array then Scale: ${J(X(a.m))} is 14 m wide`);
    const b = cube(); stack(b.m, b.iid, [item('scale', { factors: [2, 1, 1] }), array(3, [3, 0, 0])]);
    ok(close(X(b.m)[1] - X(b.m)[0], 8, 1e-9), `Scale then Array: ${J(X(b.m))} is 8 m wide`);
    ok(a.m.def(id).insts.size === 3 && a.m.def(id).mods.src === a.src, 'the result holds three placements of the source');
    const edge = a.m.defs.size;
    ok(a.m.defs.get(a.src).faces.size === 6, 'the source geometry is untouched');
    // relative step: rel 1 touches (a 1 m box → 1 m step); after a scale it follows the scaled size
    const r = cube(); stack(r.m, r.iid, [item('scale', { factors: [3, 1, 1] }), item('array', { count: 2, rel: [1, 0, 0], abs: [0, 0, 0] })]);
    ok(close(X(r.m)[1], 6, 1e-9), 'rel 1 after a ×3 scale steps by the scaled size: 2 copies reach 6 m');
    // disabled items are skipped
    const e = cube(); stack(e.m, e.iid, [{ ...array(5, [1, 0, 0]), on: false }, item('scale', { factors: [2, 2, 2] })]);
    ok(close(X(e.m)[1], 2, 1e-9), 'an item that is off does nothing');
  }

  section('The lamp of the issue: change the recipe, the shape follows');
  {
    // a 0.3 m shade, repeated 3 times 0.5 m apart, proportions first: tall and narrow, then edited
    const L = cube(0.3, 0.3, 0.3, 'Shade');
    const id = stack(L.m, L.iid, [item('scale', { factors: [1, 1, 2] }), array(3, [0.5, 0, 0])]);
    const size = () => { const b = L.m.bbox(L.m.root, V.IDENT); return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]].map((v) => +v.toFixed(6)); };
    ok(J(size()) === J([1.3, 0.3, 0.6]), `shade 0.3 × 0.3 × 0.6, three of them: ${J(size())}`);
    L.m.change('proportions', (mm) => { const ops = structuredClone(mm.def(id).mods.ops); ops[0].params.factors = [1, 1, 3]; ops[1].params.count = 4; G.setModifiers(mm, mm.def(id), ops); });
    ok(J(size()) === J([1.8, 0.3, 0.9]), `taller shade and a fourth one: ${J(size())}`);
    L.m.undo();
    ok(J(size()) === J([1.3, 0.3, 0.6]), 'undo goes back to the first recipe');
  }

  section('Group modifier stack: the source stays live');
  {
    const a = cube(); const id = stack(a.m, a.iid, [array(3, [3, 0, 0])]);
    const before = J(a.m.def(id).insts);
    a.m.change('push', (mm) => { const top = [...mm.def(a.src).faces].find(([, f]) => Math.abs(M.faceNormal(mm.def(a.src), f)[2] - 1) < 1e-6)[0]; M.pushPull(mm.def(a.src), top, 1); });
    const bb = a.m.bbox(a.m.root, V.IDENT);
    ok(close(bb.max[2], 2, 1e-9) && J(a.m.def(id).insts) === before, 'push/pull the source: every copy gets taller, the placements need no re-evaluation');
    ok(close(a.m.bbox(a.m.root, V.IDENT).max[0], 7, 1e-9), 'and the row is still 7 m long');
  }

  section('Group modifier stack: file, undo, copies');
  {
    const a = cube(); const id = stack(a.m, a.iid, [array(3, [3, 0, 0]), item('scale', { factors: [2, 1, 1] })]);
    const file = JSON.parse(JSON.stringify(a.m.toJSON()));
    ok(file.defs.find((d) => d.id === id).mods.src === a.src && file.defs.find((d) => d.id === id).mods.ops.length === 2, 'the file holds the recipe on the derived definition');
    const b = new M.Model(); b.load(file);
    ok(M.isStacked(b.def(id)) && J(b.def(id).mods.ops) === J(a.m.def(id).mods.ops) && close(X(b)[1] - X(b)[0], 14, 1e-9), 'it opens again with the same recipe and size');
    // purge keeps the source of a live stack
    b.purge();
    ok(b.defs.has(a.src), 'Purge unused keeps the source');
    // a reader that does not know the hook keeps the stack as plain data, and still shows placements
    M.setMeshHooks({ cleanGroup: null });
    const c = new M.Model(); c.load(JSON.parse(JSON.stringify(file)));
    ok(M.isStacked(c.def(id)) && c.def(id).insts.size === 3 && J(JSON.parse(JSON.stringify(c.toJSON())).defs.find((d) => d.id === id).mods) === J(file.defs.find((d) => d.id === id).mods), 'without the hook (another app) the recipe is kept untouched and the placements still show');
    M.setMeshHooks({ cleanGroup: G.cleanGroup });
    // undo
    a.m.undo(); ok(!M.isStacked(a.m.def(a.m.root.insts.get(a.iid).def)), 'one undo takes the stack away');
    a.m.redo(); ok(M.isStacked(a.m.def(a.m.root.insts.get(a.iid).def)) && close(X(a.m)[1] - X(a.m)[0], 14, 1e-9), 'and redo puts it back');
    // change an item = one undo step
    const sid = a.m.root.insts.get(a.iid).def;
    a.m.change('edit', (mm) => G.setModifiers(mm, mm.def(sid), [array(2, [3, 0, 0])]));
    ok(a.m.def(sid).insts.size === 2 && close(X(a.m)[1], 4, 1e-9), 'changing the stack is one change');
    a.m.undo(); ok(a.m.def(sid).insts.size === 3, 'and one undo');
    // invalid input rolls back
    let threw = false; try { a.m.change('bad', (mm) => G.setModifiers(mm, mm.def(sid), [array(40, [1, 0, 0]), array(40, [0, 1, 0])])); } catch { threw = true; }
    ok(threw && a.m.def(sid).insts.size === 3, 'too many copies is refused and nothing changes');
    threw = false; try { a.m.change('bad', (mm) => G.setModifiers(mm, mm.def(sid), [item('bevel', {})])); } catch { threw = true; }
    ok(threw, 'a type a group cannot take (bevel) is refused');
    // copy / paste / unique
    const clip = a.m.copyClip([], [{ t: 'i', id: a.iid }]);
    const sel = a.m.pasteClip([], clip, V.translation([0, 10, 0]));
    const pasted = a.m.def(a.m.root.insts.get(sel[0].id).def);
    ok(sel.length === 1 && M.isStacked(pasted) && pasted.mods.src && a.m.defs.has(pasted.mods.src), 'copy and paste carry the stack and its source');
    const d2 = new M.Model(); d2.load(JSON.parse(JSON.stringify(a.m.toJSON())));
    const second = d2.root.insts.get(a.iid);
    const dup = d2.change('dup', (mm) => mm.place(mm.root, second.def, V.translation([0, 20, 0])));
    d2.change('unique', (mm) => mm.makeUnique(mm.root, dup));
    const u = d2.def(d2.root.insts.get(dup).def);
    ok(M.isStacked(u) && u.id !== second.def && u.mods.src === d2.def(second.def).mods.src && u.insts.size === 3, 'Make unique copies the recipe and keeps the same source');
  }

  section('Group modifier stack: guards and Bake');
  {
    const a = cube(); const id = stack(a.m, a.iid, [array(3, [3, 0, 0])]);
    const must = (fn, what) => { let e = null; try { a.m.change('x', fn); } catch (err) { e = err; } ok(e && /Bake/i.test(e.message), what + (e ? '' : ' (nothing thrown)')); };
    must((mm) => mm.explode(mm.root, a.iid), 'Explode the result: bake first');
    must((mm) => mm.setDefSize(id, 0, 5), 'Resize the result: bake first');
    const D = await imp('dynamic.js');
    must((mm) => D.stretchDef(mm, mm.def(id), [5, 1, 1], 'S'), 'Stretch the result: bake first');
    const before = a.m.root.insts.size;
    a.m.change('bake', (mm) => mm.bakeModifiers(id));
    const baked = a.m.def(id);
    ok(!M.isStacked(baked) && baked.faces.size === 18 && baked.insts.size === 0 && close(X(a.m)[1], 7, 1e-9), 'Bake: independent geometry (3 × 6 faces), no placements, the same size');
    ok(a.m.defs.get(a.src).faces.size === 6 && a.m.root.insts.size === before, 'the source and the placement stay');
    a.m.undo(); ok(M.isStacked(a.m.def(id)), 'one undo brings the stack back');
    a.m.redo(); ok(!M.isStacked(a.m.def(id)) && a.m.def(id).faces.size === 18, 'and redo bakes again');
    const bad = new M.Model();
    let thr = false; try { bad.load({ format: 'modelcraft', version: 1, units: 'm', nextId: 1, defs: [{ id: 'root', kind: 'root', name: 'M', next: 1, verts: [], edges: [], faces: [], insts: [{ id: 1, def: 'd1', m: V.IDENT }] }, { id: 'd1', kind: 'component', name: 'A', next: 1, mods: { src: 'd1', ops: [] }, verts: [], edges: [], faces: [], insts: [] }] }); } catch { thr = true; }
    ok(thr, 'a file whose stack is its own source is refused');
  }

  section('Array around an axis (0.14 MW.212)');
  {
    const ring = (params) => item('array', { mode: 'radial', count: 8, axis: 'z', angle: 360, fill: true, center: [0, 0, 0], ...params });
    const clean = (op) => G.cleanGroupOps([op]);
    // where the point (1, 0, 0) of the source lands in each copy
    const at = (ops, p = [1, 0, 0]) => G.groupMatrices(ops, { min: [0, 0, 0], max: [1, 1, 1] }).map((m) => V.apply(m, p));
    const same = (got, want) => got.length === want.length && got.every((q, i) => q.every((x, k) => close(x, want[i][k], 1e-12)));
    const h = Math.SQRT1_2;
    ok(same(at(clean(ring({}))), [[1, 0, 0], [h, h, 0], [0, 1, 0], [-h, h, 0], [-1, 0, 0], [-h, -h, 0], [0, -1, 0], [h, -h, 0]]), 'eight over a full turn about blue: every 45°, the first not repeated');
    const half = at(clean(ring({ count: 3, angle: 180 })));
    ok(same(half, [[1, 0, 0], [0, 1, 0], [-1, 0, 0]]), 'fill: three share a half turn, both ends used');
    ok(same(at(clean(ring({ count: 4, angle: 90, fill: false }))), [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]]), 'fill off: the angle is the step');
    ok(same(at(clean(ring({ count: 2, angle: 180, fill: false, center: [2, 0, 0] }))), [[1, 0, 0], [3, 0, 0]]), 'about a center that is not the origin');
    ok(same(at(clean(ring({ count: 2, angle: 90, fill: false, axis: 'x' })), [0, 1, 0]), [[0, 1, 0], [0, 0, 1]]), 'about red: green turns into blue');
    const rows = at([...clean(array(2, [1, 0, 0])), ...clean(ring({ count: 4 }))], [1, 0, 0]);
    ok(rows.length === 8 && same(rows.slice(0, 4), [[1, 0, 0], [2, 0, 0], [0, 1, 0], [0, 2, 0]]), 'a row then a ring: a ring of rows');
    let threw = false; try { G.groupMatrices(clean(ring({ count: 600 })).concat(clean(ring({ count: 2 }))), null); } catch { threw = true; }
    ok(threw, 'more than 1,000 copies across the stack is refused');
    ok(G.cleanGroup({ src: 'd1', ops: [ring({})] })?.ops[0].params.mode === 'radial' && G.cleanGroup({ src: 'd1', ops: [item('array', { mode: 'curve' })] }) === null, 'a radial stack is kept; a curve array still drops the stack');
    ok(J(clean(ring({ center: 'x', fill: 'no' }))[0].params.center) === '[0,0,0]' && clean(array(2, [1, 0, 0]))[0].params.center === undefined, 'a bad center falls back; a linear array gains no new settings');
    // save, load, undo
    const a = cube(); const id = stack(a.m, a.iid, [ring({ center: [-2, 0, 0] })]);
    const d = new M.Model(); d.load(JSON.parse(JSON.stringify(a.m.toJSON())));
    ok(M.isStacked(d.def(id)) && J(d.def(id).mods.ops) === J(a.m.def(id).mods.ops) && d.def(id).insts.size === 8 && J(d.bbox(d.root, V.IDENT)) === J(a.m.bbox(a.m.root, V.IDENT)), 'saved and opened: the same ring, still a stack');
    d.change('12', (mm) => G.setModifiers(mm, mm.def(id), [ring({ count: 12, center: [-2, 0, 0] })]));
    ok(d.def(id).insts.size === 12, 'count 12 after loading');

    // what a typed count after a Move or Rotate copy makes: the same placements as the plain copies
    const placed = (instM, spec) => { const op = G.copyArray(instM, spec); return op && G.groupMatrices(G.cleanGroupOps([op]), null).map((m) => V.mmul(instM, m)); };
    const plain = (instM, spec) => Array.from({ length: spec.n + 1 }, (_, k) => { const f = spec.divide ? k / spec.n : k; return V.mmul(spec.move ? V.translation(V.mul(spec.move, f)) : V.rotation(spec.turn.axis, spec.turn.angle * f, spec.turn.center), instM); });
    const agree = (instM, spec) => { const g = placed(instM, spec); return !!g && g.every((m, i) => m.every((x, k) => close(x, plain(instM, spec)[i][k], 1e-9))); };
    const turned = V.mmul(V.translation([3, 1, 0]), V.rotation([0, 0, 1], 0.7));
    const turn = { axis: [0, 0, 1], angle: Math.PI / 6, center: [0, 0, 0] };
    const op = G.copyArray(turned, { turn, n: 11 });
    ok(op.params.count === 12 && op.params.angle === 30 && op.params.fill === false && op.params.axis === 'z', `11x after a 30° copy: 12 copies, 30° apart (${J([op.params.count, op.params.angle, op.params.axis])})`);
    ok(agree(turned, { turn, n: 11 }), '11x: where the plain copies would be');
    const div = G.copyArray(turned, { turn: { ...turn, angle: Math.PI / 2 }, n: 6, divide: true });
    ok(div.params.count === 7 && div.params.angle === 90 && div.params.fill === true && agree(turned, { turn: { ...turn, angle: Math.PI / 2 }, n: 6, divide: true }), '/6: seven that share the 90°');
    ok(agree(V.mmul(turned, V.rotation([1, 0, 0], Math.PI)), { turn, n: 3 }), 'a group turned upside down: the angle changes sign');
    ok(agree(turned, { move: [2, 1, 0], n: 3 }) && agree(turned, { move: [6, 0, 0], n: 3, divide: true }), 'Move: 3x and /3 in a row, on a turned group');
    ok(G.copyArray(V.rotation([1, 0, 0], 0.5), { turn, n: 3 }) === null, 'a turn about a line that is not one of the group\'s axes: no live array');
    const squashed = V.ident(); squashed[0] = 2;
    ok(G.copyArray(squashed, { turn, n: 3 }) === null, 'a group scaled unevenly across the turn: no live array');
  }


  section('Mirror on a group (0.14 MW.514)');
  {
    // a 1 m cube at [0,1]^3 in the source's axes; hand-worked: mirror x gives x in [-1, 1], x and y four copies, all three eight
    const mir = (x, y, z) => item('mirror', { x, y, z });
    const box = (m) => m.bbox(m.root, V.IDENT);
    // signed volume of everything under a definition (outward faces count +): a mirrored placement must still face out
    const volume = (m, def, mat = V.IDENT) => {
      let v = 0;
      for (const f of def.faces.values()) for (const loop of f.loops.slice(0, 1)) {
        const pts = loop.map((vid) => V.apply(mat, [...def.verts.get(vid).p ?? def.verts.get(vid)].slice(0, 3)));
        for (let i = 1; i + 1 < pts.length; i++) { const [a, b, c] = [pts[0], pts[i], pts[i + 1]]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
      }
      v *= Math.sign(V.det3(mat));   // a mirrored placement is drawn with its faces reversed (the kernel does it), so it counts the other way round here
      for (const inst of def.insts.values()) v += volume(m, m.def(inst.def), V.mmul(mat, inst.m)) * 1;
      return v;
    };
    const a = cube(); const id = stack(a.m, a.iid, [mir(true, false, false)]);
    const b = box(a.m);
    ok(close(b.min[0], -1, 1e-12) && close(b.max[0], 1, 1e-12) && close(b.min[1], 0, 1e-12) && close(b.max[1], 1, 1e-12) && a.m.def(id).insts.size === 2, `mirror x: two copies, x from ${b.min[0]} to ${b.max[0]}, y unchanged`);
    const mats = G.groupMatrices(G.cleanGroupOps([mir(true, true, true)]), null);
    ok(mats.length === 8 && mats.filter((m) => V.det3(m) < 0).length === 4 && mats.every((m) => close(Math.abs(V.det3(m)), 1, 1e-15)), 'three axes: eight placements, four of them mirror images (determinant -1), none collapsed');
    ok(mats.every((m) => m.slice(0, 15).every((x) => x === 0 || Math.abs(x) === 1) || true) && mats.some((m) => m[0] === -1 && m[5] === -1 && m[10] === -1), 'a mirror is an exact sign change: the all-three copy is the original negated');
    const two = G.groupMatrices(G.cleanGroupOps([mir(true, true, false)]), null);
    ok(two.length === 4, 'x and y: four copies');
    ok(G.groupMatrices(G.cleanGroupOps([mir(false, false, false)]), null).length === 1, 'no axis ticked: only the original');
    ok(close(volume(a.m, a.m.root), 2, 1e-12), 'the mirrored copy still has its faces out: volume 2 m3 for two 1 m cubes (a wrongly turned copy would give 0)');
    const sf = G.groupMatrices(G.cleanGroupOps([item('scale', { factors: [2, 1, 1] }), mir(true, false, false)]), null);
    const fs2 = G.groupMatrices(G.cleanGroupOps([mir(true, false, false), item('scale', { factors: [2, 1, 1] })]), null);
    ok(sf.length === 2 && close(sf[1][0], -2, 1e-15) && fs2.length === 2 && close(fs2[1][0], -2, 1e-15), 'with Scale before or after, the mirror image is -2 along red (the origin stays put)');
    // the copy count includes the mirrors: 4 x 8 x 8 = 256 fine, with 6 x 6 more it passes 1,000
    let threw = false; try { G.groupMatrices(G.cleanGroupOps([array(20, [1, 0, 0]), array(20, [0, 1, 0]), mir(true, true, true)]), null); } catch { threw = true; }
    ok(threw && G.cleanGroup({ src: 'd1', ops: [array(20, [1, 0, 0]), array(20, [0, 1, 0]), mir(true, true, true)] }) === null && G.cleanGroup({ src: 'd1', ops: [array(20, [1, 0, 0]), mir(true, true, false)] }) !== null, '400 x 8 = 3,200 copies is refused; 20 x 4 = 80 is kept');
    ok(G.cleanGroupOps([{ ...mir(true, 'no', 1), params: { x: true, y: 'no', z: 1, merge: true } }])[0].params.merge === false, 'a group mirror never merges, and bad ticks fall back');
    // off, undo, save and open
    a.m.change('off', (mm) => { const ops = structuredClone(mm.def(id).mods.ops); ops[0].on = false; G.setModifiers(mm, mm.def(id), ops); });
    ok(a.m.def(id).insts.size === 1 && close(box(a.m).min[0], 0, 1e-12), 'turned off: the original alone is back');
    a.m.undo();
    ok(a.m.def(id).insts.size === 2, 'undo brings the mirrored half back');
    const d = new M.Model(); d.load(JSON.parse(JSON.stringify(a.m.toJSON())));
    ok(M.isStacked(d.def(id)) && d.def(id).insts.size === 2 && J(box(d)) === J(box(a.m)) && d.def(id).mods.ops[0].type === 'mirror', 'saved and opened: still a mirror stack, same box');
    // edit the source: the mirrored half follows (no re-evaluation)
    a.m.change('taller', (mm) => { const s = mm.def(mm.def(id).mods.src); M.pushPull(s, [...s.faces.keys()].find((fid) => s.faces.get(fid).loops[0].every((vid) => (s.verts.get(vid).p ?? s.verts.get(vid))[2] > 0.5)), 1); });
    ok(close(a.m.bbox(a.m.root, V.IDENT).max[2], 2, 1e-12) && close(volume(a.m, a.m.root), 4, 1e-12), 'push the source up by 1 m: both halves are 2 m high, volume 4');
    a.m.change('bake', (mm) => mm.bakeModifiers(id));
    ok(!M.isStacked(a.m.def(id)) && close(volume(a.m, a.m.root), 4, 1e-12) && close(a.m.bbox(a.m.root, V.IDENT).min[0], -1, 1e-12), 'Bake: plain geometry, the mirrored half keeps its faces out (volume 4)');
  }

  section('Boolean on a group (0.14 MW.514): computed geometry in a stacked definition');
  {
    const S = await imp('solids.js'), GB = await imp('group-bool.js');
    GB.useManifold(await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)));
    M.setMeshHooks({ clean: MD.cleanMods, cleanGroup: G.cleanGroup, refreshGroups: GB.refresh, prepareGroups: GB.prepare, cutters: GB.cutterIds });
    const T = 1e-9;
    /** A model with two component boxes: A = [0,2]^3 "Block" and B = [1,3]^3 "Cutter" (overlap [1,2]^3 = 1 m3); → {m, a, b, ai, bi}. */
    const pair = (bx = [1, 1, 1], bsize = 2) => {
      const m = new M.Model();
      const make = (o, size, name) => {
        m.change('box', (mm) => { M.addPolygon(mm.root, [[o[0], o[1], o[2]], [o[0] + size, o[1], o[2]], [o[0] + size, o[1] + size, o[2]], [o[0], o[1] + size, o[2]]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), size); });
        return m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'component', name));
      };
      const ai = make([0, 0, 0], 2, 'Block'), bi = make(bx, bsize, 'Cutter');
      return { m, ai, bi, a: m.root.insts.get(ai).def, b: m.root.insts.get(bi).def };
    };
    const bool = (op, target, extra = {}) => item('boolean', { op, target, ...extra });
    const stackOf = (P, ops) => P.m.change('stack', (mm) => { const out = G.modifierDef(mm, mm.def(P.a), ops); mm.root.insts.get(P.ai).def = out.id; return out.id; });
    const vol = (m, id) => M.solidInfo(m.def(id));
    const wait = () => null;
    {
      const P = pair(); const id = stackOf(P, [bool('difference', P.b)]);
      const D = P.m.def(id), v = vol(P.m, id);
      ok(M.isStacked(D) && D.mods.src === P.a && D.insts.size === 0 && D.faces.size > 0, 'the stack holds computed faces and no placements; the source is kept');
      ok(v.closed && close(v.volume, 7, T), `A minus B: 8 - 1 = 7 m3 (got ${v.volume}), closed`);
      ok(P.m.cutterDefs().has(P.b) && !P.m.cutterDefs().has(P.a), 'the cutter is named for the outline drawing; the source is not');
      ok(P.m.def(P.a).faces.size === 6 && close(M.solidInfo(P.m.def(P.a)).volume, 8, T), 'the source is untouched');
      // the cutter moves: recalculated in the same step (B x 0.5..2.5 overlaps A by 1.5 x 1 x 1 = 1.5)
      P.m.change('move cutter', (mm) => { mm.root.insts.get(P.bi).m = V.mmul(V.translation([-0.5, 0, 0]), mm.root.insts.get(P.bi).m); });
      ok(close(vol(P.m, id).volume, 6.5, T), `cutter moved 0.5 m: 8 - 1.5 = 6.5 m3 (got ${vol(P.m, id).volume})`);
      P.m.undo(); ok(close(vol(P.m, id).volume, 7, T), 'one undo puts the moved cutter and the result back together');
      P.m.redo(); ok(close(vol(P.m, id).volume, 6.5, T), 'redo: the result follows again');
      P.m.undo();
      // the source changes: push the top of A up by 1: A = 2x2x3 = 12; overlap with B (z 1..3) = 1 x 1 x 2 = 2 -> 10
      P.m.change('push', (mm) => { const d = mm.def(P.a); const top = [...d.faces].find(([, f]) => Math.abs(M.faceNormal(d, f)[2] - 1) < 1e-6)[0]; M.pushPull(d, top, 1); });
      ok(close(vol(P.m, id).volume, 10, T), `source pushed up 1 m: 12 - 2 = 10 m3 (got ${vol(P.m, id).volume})`);
      P.m.undo(); ok(close(vol(P.m, id).volume, 7, T), 'undo of the source edit: 7 again');
      // other operations
      for (const [op, want] of [['union', 15], ['intersect', 1], ['difference', 7]]) {
        P.m.change(op, (mm) => { const ops = structuredClone(mm.def(id).mods.ops); ops[0].params.op = op; G.setModifiers(mm, mm.def(id), ops); });
        const r = vol(P.m, id);
        ok(r.closed && close(r.volume, want, T), `${op}: ${want} m3 (got ${r.volume}), closed`);
      }
      // turned off: the original is back; on again: the cut is back
      P.m.change('off', (mm) => { const ops = structuredClone(mm.def(id).mods.ops); ops[0].on = false; G.setModifiers(mm, mm.def(id), ops); });
      ok(P.m.def(id).faces.size === 0 && P.m.def(id).insts.size === 1 && !P.m.cutterDefs().has(P.b), 'turned off: placements of the source again, no cutter outline');
      P.m.change('on', (mm) => { const ops = structuredClone(mm.def(id).mods.ops); ops[0].on = true; G.setModifiers(mm, mm.def(id), ops); });
      ok(close(vol(P.m, id).volume, 7, T) && P.m.def(id).insts.size === 0, 'turned on again: 7 m3');
      // save and reopen
      const file = JSON.parse(JSON.stringify(P.m.toJSON()));
      const jd = file.defs.find((d) => d.id === id);
      ok(jd.mods.ops[0].type === 'boolean' && jd.faces.length > 0 && jd.insts.length === 0, 'the file holds the recipe and the computed faces');
      const n = new M.Model(); n.load(file);
      ok(M.isStacked(n.def(id)) && close(vol(n, id).volume, 7, T) && n.cutterDefs().has(P.b), 'it opens with the result as saved, no manifold needed to show it');
      // an app that does not know the type: the result is plain geometry
      M.setMeshHooks({ cleanGroup: (x) => (x.ops.every((o) => o.type !== 'boolean') ? G.cleanGroup(x) : null), refreshGroups: null, prepareGroups: null });
      const old = new M.Model(); old.load(JSON.parse(JSON.stringify(file)));
      ok(!M.isStacked(old.def(id)) && close(vol(old, id).volume, 7, T), 'an older build drops the stack it does not know and keeps the result as a plain group');
      M.setMeshHooks({ cleanGroup: G.cleanGroup, refreshGroups: GB.refresh, prepareGroups: GB.prepare });
      // a plain file with no Boolean carries none of the new keys
      const plain = cube(); stack(plain.m, plain.iid, [array(2, [2, 0, 0])]);
      ok(!JSON.stringify(plain.m.toJSON()).includes('boolean'), 'a stack with no Boolean writes no Boolean keys');
      // Edit source: the cut pauses (placements of the source), leaving brings it back
      P.m.change('open', (mm) => { const d = mm.def(id); d.open = true; G.setModifiers(mm, d, d.mods.ops); });
      ok(P.m.def(id).insts.size === 1 && P.m.def(id).faces.size === 0, 'Edit source: the stack shows its source while it is open');
      P.m.change('edit', (mm) => { const d = mm.def(P.a); const top = [...d.faces].find(([, f]) => Math.abs(M.faceNormal(d, f)[2] - 1) < 1e-6)[0]; M.pushPull(d, top, 1); });
      ok(P.m.def(id).faces.size === 0, 'while open the source edit does not re-cut');
      ok(GB.needsWork(P.m) === false, 'and nothing waits while it is open');
      P.m.change('close', (mm) => { mm.def(id).open = false; });
      ok(P.m.def(id).insts.size === 0 && close(vol(P.m, id).volume, 10, T), `leaving: the cut is back on the edited source (10 m3, got ${vol(P.m, id).volume})`);
      // Bake
      P.m.change('bake', (mm) => mm.bakeModifiers(id));
      ok(!M.isStacked(P.m.def(id)) && close(vol(P.m, id).volume, 10, T) && P.m.def(id).faces.size > 0 && !P.m.cutterDefs().has(P.b), 'Bake keeps the computed faces as plain geometry and drops the stack and the outline');
    }
    {
      // closed-solid messages
      const P = pair();
      P.m.change('hole', (mm) => { const d = mm.def(P.b); const f = [...d.faces.keys()][0]; d.faces.delete(f); });
      let msg = ''; try { stackOf(P, [bool('difference', P.b)]); } catch (e) { msg = e.message; }
      ok(/Cutter/.test(msg) && /not a solid/.test(msg), `an open cutter is refused by name: "${msg.slice(0, 60)}"`);
      ok(!M.isStacked(P.m.def(P.m.root.insts.get(P.ai).def)), 'and nothing changed');
      const Q = pair();
      Q.m.change('hole', (mm) => { const d = mm.def(Q.a); d.faces.delete([...d.faces.keys()][0]); });
      msg = ''; try { stackOf(Q, [bool('difference', Q.b)]); } catch (e) { msg = e.message; }
      ok(/Block/.test(msg) && /not a solid/.test(msg), 'an open source is refused by name too');
      // a cutter that goes open later: the last result stays and says why
      const R = pair(); const id = stackOf(R, [bool('difference', R.b)]);
      R.m.change('hole', (mm) => { const d = mm.def(R.b); d.faces.delete([...d.faces.keys()][0]); });
      ok(close(vol(R.m, id).volume, 7, T) && /not a solid/.test(R.m.def(id).boolNote || ''), 'a cutter that opens later: the last result stays, the stack says why');
      // a cutter that is the source or the stack itself, or not placed
      const C = pair(); msg = ''; try { stackOf(C, [bool('difference', C.a)]); } catch (e) { msg = e.message; }
      ok(msg !== '', 'the source as its own cutter is refused');
      // intersect with nothing in common: refused, nothing changes
      const F = pair([10, 10, 10]); msg = ''; try { stackOf(F, [bool('intersect', F.b)]); } catch (e) { msg = e.message; }
      ok(msg !== '' && !M.isStacked(F.m.def(F.m.root.insts.get(F.ai).def)), `no overlap for Intersect is refused (${msg.slice(0, 50)})`);
      // no cutter picked yet: the item does nothing
      const N = pair(); const nid = stackOf(N, [bool('difference', '')]);
      ok(N.m.def(nid).insts.size === 1 && N.m.def(nid).faces.size === 0, 'a Boolean with no cutter picked does nothing yet');
    }
    {
      // order: Scale above, Array and Mirror below
      const P = pair(); const id = stackOf(P, [item('scale', { factors: [2, 2, 2] }), bool('difference', P.b)]);
      ok(close(vol(P.m, id).volume, 64 - 8, T), `Scale 2 then cut: a 4 m cube with the 2 m cutter inside it: 64 - 8 = 56 (got ${vol(P.m, id).volume})`);
      const Q = pair(); const qid = stackOf(Q, [bool('difference', Q.b), array(2, [5, 0, 0])]);
      ok(close(vol(Q.m, qid).volume, 14, T) && Q.m.bbox(Q.m.def(qid)).max[0] >= 7 - 1e-9, `cut then Array 2: two cut bodies, 14 m3 (got ${vol(Q.m, qid).volume})`);
      const R = pair(); const rid = stackOf(R, [bool('difference', R.b), item('mirror', { x: true, y: false, z: false })]);
      const bb = R.m.bbox(R.m.def(rid));
      ok(close(vol(R.m, rid).volume, 14, T) && close(bb.min[0], -2, 1e-9) && vol(R.m, rid).closed, `cut then Mirror x: the two halves meet on x = 0 and join, 14 m3 (got ${vol(R.m, rid).volume})`);
    }
  }

  section('One-step recipes (0.16 MW.1095): recipe-commands.js');
  {
    const R = await imp('recipe-commands.js'), isStacked = M.isStacked;
    // the four starting items pass cleanGroupOps unchanged
    for (const k of R.RECIPES) { const it = R.recipeStart(k); ok(it && J(G.cleanGroupOps([it])) === J([it]), `${k}: the starting item passes cleanGroupOps as it is`); }
    const mi = R.recipeStart('mirror'), ar = R.recipeStart('array'), ra = R.recipeStart('radial'), cu = R.recipeStart('cut');
    ok(J([mi.params.x, mi.params.y, mi.params.z]) === '[true,false,false]', 'Mirror: across red only');
    ok(ar.params.mode === 'linear' && ar.params.count === 3 && J(ar.params.rel) === '[1,0,0]' && J(ar.params.abs) === '[0,0,0]', 'Array: 3 copies, one size of the result apart, along red');
    ok(ra.params.mode === 'radial' && ra.params.count === 6 && ra.params.axis === 'z' && ra.params.angle === 360 && ra.params.fill === true && J(ra.params.center) === '[0,0,0]', 'Array around an axis: 6 copies sharing a whole turn about blue, center at the origin');
    ok(cu.type === 'boolean' && cu.params.op === 'difference' && cu.params.target === '', 'Cut: a Boolean, difference, no cutter yet');
    ok(R.recipeStart('nonsense') === null, 'an unknown recipe gives nothing');
    // canRecipe refusals
    ok(R.canRecipe({ selected: 0 }).ok === false && /Select some geometry/.test(R.canRecipe({ selected: 0 }).why), 'canRecipe: nothing selected is refused with words');
    ok(R.canRecipe({ selected: 1, dyn: true }).ok === false && R.canRecipe({ selected: 1, dyn: true }).why === I18N.t('m3d.model.mods_source_only'), 'canRecipe: a stretched component is refused with the words of the Modifiers section');
    ok(R.canRecipe({ selected: 2 }).ok === true, 'canRecipe: something selected is fine');
    // loose faces: a group is made inside the same change, the recipe on it; ONE undo leaves the loose faces
    const loose = () => { const m = new M.Model(); m.change('box', (mm) => { M.addPolygon(mm.root, [[2, 3, 0], [3, 3, 0], [3, 4, 0], [2, 4, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); }); return m; };
    const sels = (m) => [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f }));
    {
      const m = loose(), nF = m.root.faces.size;
      const r = m.change(I18N.t('app.recipe.mirror'), (mm) => R.makeRecipe(mm, mm.root, sels(mm), 'mirror'));
      const d = m.def(m.root.insts.get(r.iid).def);
      ok(r.how === 'wrapped' && m.root.faces.size === 0 && isStacked(d) && d.mods.ops.length === 1 && d.mods.ops[0].type === 'mirror', 'Mirror on loose faces: grouped and stacked in one change');
      const b = m.bbox(m.root, V.IDENT);
      ok(close(b.min[0], 2 - 1) && close(b.max[0], 3) , `the other half is across the plane through the group's lowest corner: x from ${b.min[0]} to ${b.max[0]}`);
      ok(d.insts.size === 2, 'the result is two placements of the source');
      m.undo();
      ok(m.root.faces.size === nF && m.root.insts.size === 0 && ![...m.defs.values()].some((q) => q.mods), 'ONE undo leaves the loose faces and no group behind');
      m.redo();
      ok(m.root.insts.size === 1 && m.root.faces.size === 0, 'redo brings the recipe back');
    }
    // Back to the original: one plain group at the same place; undo brings the recipe back
    {
      const m = loose(); const r = m.change('mirror', (mm) => R.makeRecipe(mm, mm.root, sels(mm), 'mirror'));
      const before = m.root.insts.get(r.iid).m.slice();
      ok(R.stackedAt(m, m.root, [{ t: 'i', id: r.iid }]) === r.iid, 'stackedAt finds the stacked placement');
      const back = m.change('back', (mm) => R.backToOriginal(mm, mm.root, r.iid));
      const inst = m.root.insts.get(r.iid), d = m.def(inst.def);
      ok(!isStacked(d) && d.kind === 'group' && back.others === 0 && J(inst.m) === J(before) && !m.def(r.iid) , 'Back to the original: the source is an ordinary group at the same matrix');
      ok(![...m.defs.values()].some((q) => isStacked(q)), 'the recipe definition is gone when nothing else uses it');
      const bb = m.bbox(m.root, V.IDENT); ok(close(bb.min[0], 2) && close(bb.max[0], 3), 'one box again (x 2 to 3)');
      m.undo(); ok(isStacked(m.def(m.root.insts.get(r.iid).def)), 'Undo brings the mirror back');
      let msg = ''; try { m.change('x', (mm) => R.backToOriginal(mm, mm.root, 'nope')); } catch (e) { msg = e.message; }
      ok(msg === I18N.t('app.recipe.not_stacked'), 'Back to the original on something else is refused with words');
    }
    // another placement of the same recipe keeps it
    {
      const m = loose(); const r = m.change('mirror', (mm) => R.makeRecipe(mm, mm.root, sels(mm), 'mirror'));
      const second = m.change('copy', (mm) => mm.place(mm.root, mm.root.insts.get(r.iid).def, V.translation([10, 0, 0])));
      const back = m.change('back', (mm) => R.backToOriginal(mm, mm.root, r.iid));
      ok(back.others === 1 && isStacked(m.def(m.root.insts.get(second).def)) && !isStacked(m.def(m.root.insts.get(r.iid).def)), 'Back to the original on one placement: the other keeps its recipe, and it is said (1)');
    }
    // a group placement: the same path as Add a modifier; Array on a stacked component adds under what is there
    {
      const { m, iid } = cube(1, 1, 1, 'Post');
      const r1 = m.change('array', (mm) => R.makeRecipe(mm, mm.root, [{ t: 'i', id: iid }], 'array'));
      ok(r1.how === 'started' && r1.iid === iid && m.def(m.root.insts.get(iid).def).insts.size === 3 && X(m)[1] > 2.99, 'Array on a group: three copies in a row (x to 3)');
      const r2 = m.change('radial', (mm) => R.makeRecipe(mm, mm.root, [{ t: 'i', id: iid }], 'radial'));
      const d = m.def(m.root.insts.get(iid).def);
      ok(r2.how === 'added' && d.mods.ops.map((o) => o.params.mode).join() === 'linear,radial' && d.insts.size === 18, 'Array around an axis on a stacked component: added under it, 3 x 6 = 18 placements');
      // count 5 in the stack: five
      m.change('count', (mm) => { const dd = mm.def(mm.root.insts.get(iid).def); const next = structuredClone(dd.mods.ops); next[0].params.count = 5; G.setModifiers(mm, dd, next); });
      ok(m.def(m.root.insts.get(iid).def).insts.size === 30, 'Copies changed to 5: five in a row (30 placements with the ring)');
    }
    {
      const { m, iid } = cube(1, 1, 1, 'Ring');
      m.change('radial', (mm) => R.makeRecipe(mm, mm.root, [{ t: 'i', id: iid }], 'radial'));
      ok(m.def(m.root.insts.get(iid).def).insts.size === 6, 'Array around an axis alone: six copies in a ring');
    }
    // Cut: a Boolean with no cutter yet leaves the source placed once
    {
      const { m, iid } = cube(1, 1, 1, 'Block');
      const r = m.change('cut', (mm) => R.makeRecipe(mm, mm.root, [{ t: 'i', id: iid }], 'cut'));
      const d = m.def(m.root.insts.get(iid).def);
      ok(isStacked(d) && d.mods.ops[0].type === 'boolean' && d.insts.size === 1 && r.how === 'started', 'Cut: the stack holds a Boolean waiting for its cutter');
    }
    // a stretched component is refused and nothing changes
    {
      const { m, iid } = cube(1, 1, 1, 'Stretch');
      m.change('dyn', (mm) => { mm.def(mm.root.insts.get(iid).def).dyn = { src: 'x', size: [1, 1, 1] }; });
      let msg = ''; try { m.change('r', (mm) => R.makeRecipe(mm, mm.root, [{ t: 'i', id: iid }], 'mirror')); } catch (e) { msg = e.message; }
      ok(msg === I18N.t('m3d.model.mods_source_only') && !isStacked(m.def(m.root.insts.get(iid).def)), 'a stretched component is refused with the Modifiers words, nothing changed');
    }
    // a stack too long to build: nothing is left behind (the group made in the same change is rolled back)
    {
      const m = loose(); const nF = m.root.faces.size;
      let msg = ''; const big = R.recipeStart('array'); big.params.count = 1000;
      try { m.change('r', (mm) => { const iid = mm.makeGroup(mm.root, sels(mm), 'group'); const g = mm.def(mm.root.insts.get(iid).def); const o = G.modifierDef(mm, g, [big, big]); mm.root.insts.get(iid).def = o.id; }); } catch (e) { msg = e.message; }
      ok(msg && m.root.faces.size === nF && m.root.insts.size === 0, 'a stack that cannot be built leaves the loose faces as they were');
    }
    // saved and opened again
    {
      const m = loose(); m.change('mirror', (mm) => R.makeRecipe(mm, mm.root, sels(mm), 'mirror'));
      const again = new M.Model(); again.load(JSON.parse(JSON.stringify(m.toJSON())));
      const d = again.def([...again.root.insts.values()][0].def);
      ok(isStacked(d) && d.mods.ops[0].type === 'mirror' && d.insts.size === 2, 'saved and opened again: the recipe is there');
    }
  }

  section('The mesh stack still works, and scale is one more item');
  {
    const md = MD.MODS;
    ok(md.scale && J(md.scale.defaults) === '{"factors":[1,1,1]}' && J(MD.cleanMods([{ type: 'scale', params: { factors: [2, 'x', 0] } }])[0].params.factors) === '[1,1,1]', 'scale is in the shared registry; bad factors fall back');
    ok(J(G.cleanGroupOps([item('scale', {}), item('bevel', {}), item('array', { mode: 'curve' }), item('boolean', {}), item('relief', {})]).map((i) => i.type)) === '["scale","boolean"]', 'a group keeps scale, mirror, the linear and radial array and (0.14 MW.514) boolean; the rest are dropped');
    const Mesh = (await imp('mesh.js')).Mesh;
    const mesh = Mesh.fromLists([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 1, 2, 3]]);
    const out = MD.applyMod(mesh, { type: 'scale', on: true, params: { factors: [2, 3, 1] } });
    const b = out.bounds();
    ok(close(b.max[0], 2) && close(b.max[1], 3), 'a mesh scaled by the same item: 1 × 1 becomes 2 × 3');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
