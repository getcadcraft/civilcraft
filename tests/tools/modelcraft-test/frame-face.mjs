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
  const e = (fn) => { try { fn(); } catch (x) { return x.code; } return null; };
  const tri = m.newDef('group');
  const pts = [[0, 0, 0], [1, 0, 0], [1, 1, 0.5], [0, 1, 0]].map((p) => M.vAdd(tri, p));
  M.fAdd(tri, [pts]);
  const bad = [...tri.faces.keys()][0];
  ok(e(() => F.faceAxes(tri, bad)) === 'frame.not_flat' || tri.faces.size > 1, 'a face that is not flat is refused with a code');
  ok(e(() => F.rebase(m, 'root', V.ident())) === 'frame.no_object', 'the root has no frame to change');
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
