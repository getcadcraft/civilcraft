#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * uv-second.mjs — 0.14 MW.141: ModelCraft's second UV set for baked light (mesh/uv.js: overlaps, makeSecondSet, checkSet,
 * copy and remove, the `layer` option, the exact margin), and the set kept in the model file. Run by mesh.mjs (§ mesh of
 * bin/test-modelcraft.mjs) or on its own: node tools/modelcraft-test/uv-second.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, section, APP }) {
  const U = await import(path.join(APP, 'mesh/uv.js'));
  const P = await import(path.join(APP, 'mesh/primitives.js'));
  const { Mesh, FL_SEAM } = await import(path.join(APP, 'mesh.js'));
  const M = await import(path.join(APP, 'model.js'));
  const cube = () => P.makePrimitive('cube', { size: 1 });
  const bare = (name, o = {}) => { const m = P.makePrimitive(name, o); if (m.hasAttr('uv')) m.removeAttr('uv'); return m; };
  const bytes = (m, name) => Buffer.from(m.attrArray(name).slice(0, m.nh * 2).buffer).toString('base64');
  const seams = (m) => { let s = ''; for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && m.hFl[h] & FL_SEAM) s += h + ' '; return s; };
  /** The least distance between corners-boxes of the islands, and of any island to the square's edge. */
  const gaps = (m, layer = 'uv.1') => {
    const a = m.attrArray(layer), boxes = U.uvIslands(m, null, { layer }).map((fs) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const f of fs) for (const h of m.faceCorners(f, [])) { b[0] = Math.min(b[0], a[h * 2]); b[1] = Math.min(b[1], a[h * 2 + 1]); b[2] = Math.max(b[2], a[h * 2]); b[3] = Math.max(b[3], a[h * 2 + 1]); } return b; });
    let between = Infinity, edge = Infinity;
    boxes.forEach((p, i) => { edge = Math.min(edge, p[0], p[1], 1 - p[2], 1 - p[3]); for (const q of boxes.slice(i + 1)) between = Math.min(between, Math.max(q[0] - p[2], p[0] - q[2], q[1] - p[3], p[1] - q[3])); });
    return { between, edge };
  };
  /** A mesh of separate unit squares with the UVs given. */
  const squares = (uvs) => {
    const pts = [], faces = [];
    uvs.forEach((_, i) => { const o = pts.length; pts.push([2 * i, 0, 0], [2 * i + 1, 0, 0], [2 * i + 1, 1, 0], [2 * i, 1, 0]); faces.push([o, o + 1, o + 2, o + 3]); });
    const m = Mesh.fromLists(pts, faces);
    m.addAttr('uv', 'corner', 2);
    uvs.forEach((q, f) => m.faceCorners(f, []).forEach((h, k) => m.setUV(h, q[k][0], q[k][1])));
    return m;
  };
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

  section('mesh: a second UV set for baked light (0.14 MW.141)');
  ok(U.overlaps(squares([sq(0, 0, 0.4), sq(0.5, 0, 0.4)])).length === 0, 'two squares apart: no overlap');
  ok(U.overlaps(squares([sq(0, 0, 0.4), sq(0.4, 0, 0.4)])).length === 0, 'two squares that only touch: no overlap');
  ok(JSON.stringify(U.overlaps(squares([sq(0, 0, 0.4), sq(0.2, 0.2, 0.4)]))) === '[[0,1]]', 'two squares partly over each other: one pair');
  ok(U.overlaps(squares([sq(0, 0, 0.8), sq(0.2, 0.2, 0.1)])).length === 1, 'a square inside another: one pair');
  ok(U.overlaps(squares([sq(0, 0, 0.4), sq(0.399, 0, 0.4)])).length === 1, 'an overlap one thousandth deep is found');
  ok(U.overlaps(squares([sq(0, 0, 0.5), sq(0, 0, 0.5), sq(0, 0, 0.5)])).length === 3, 'three stacked: three pairs');
  ok(U.trisOverlap([0, 0, 1, 0, 0, 1], [0.2, 0.2, 1, 1, 0.2, 1]) && !U.trisOverlap([0, 0, 1, 0, 0, 1], [1, 0, 1, 1, 0, 1]), 'triangles: crossing is overlap, a shared edge is not');

  // the stacked cube: six faces projected onto one square
  const m = cube();
  U.projectBox(m);
  const first = bytes(m, 'uv');
  ok(U.overlaps(m).length > 0, 'a box-projected cube: its faces lie over each other');
  const r = U.makeSecondSet(m, { size: 1024, marginPx: 4 });
  const c = U.checkSet(m, 'uv.1');
  ok(r.islands === 6 && c.islands === 6 && r.overlaps === 0 && c.overlaps === 0 && c.outside === 0 && c.empty === 0 && r.from === 'first', 'made: six islands, no overlaps, all inside 0…1', JSON.stringify([r, c]));
  ok(r.used > 0.4 && r.used <= 1, 'used share is a share of the square (' + r.used.toFixed(3) + ')');
  ok(bytes(m, 'uv') === first, 'the first set is byte-equal before and after');
  let g = gaps(m);
  ok(g.between >= 4 / 1024 && g.edge >= 4 / 1024 - 1e-7, 'margin 4 of 1024 kept between islands and to the edge', JSON.stringify(g));
  U.makeSecondSet(m, { size: 1024, marginPx: 16 });
  const g16 = gaps(m);
  ok(g16.between >= 16 / 1024 && g16.edge >= 16 / 1024 - 1e-7 && g16.between > g.between, 'margin 16: wider, at least 16/1024', JSON.stringify(g16));
  const area = (f) => { const a = m.attrArray('uv.1'), cs = m.faceCorners(f, []); let s = 0; for (let i = 0; i < cs.length; i++) { const p = cs[i], q = cs[(i + 1) % cs.length]; s += a[p * 2] * a[q * 2 + 1] - a[q * 2] * a[p * 2 + 1]; } return Math.abs(s) / 2; };
  ok([0, 1, 2, 3, 4, 5].every((f) => Math.abs(area(f) / area(0) - 1) < 1e-5), 'one texel size: six equal faces, six equal areas');

  // move one island over another: one overlap
  { const a = m.attrArray('uv.1'), box = (f) => m.faceCorners(f, []).reduce((s, h) => [s[0] + a[h * 2] / 4, s[1] + a[h * 2 + 1] / 4], [0, 0]);
    const p = box(0), q = box(1);
    for (const h of m.faceCorners(1, [])) m.setAttr('uv.1', h, [a[h * 2] + p[0] - q[0] + 0.01, a[h * 2 + 1] + p[1] - q[1]]);
    ok(U.checkSet(m, 'uv.1').overlaps === 1, 'an island moved over another: Check reports one overlap');
    for (const h of m.faceCorners(1, [])) m.setAttr('uv.1', h, [a[h * 2] + 2, a[h * 2 + 1]]);
    ok(U.checkSet(m, 'uv.1').outside === 1, 'an island moved out of the square: one face outside'); }

  ok(U.removeSecondSet(m) && !m.hasAttr('uv.1') && bytes(m, 'uv') === first && !U.removeSecondSet(m), 'Remove: the second set goes, the first untouched');
  ok(U.copyFirstToSecond(m) === 24 && bytes(m, 'uv.1') === first, 'Copy from first: the same numbers');

  // no UVs at all
  for (const [name, o] of [['cube'], ['uvsphere'], ['torus'], ['cylinder'], ['cone']]) {
    const n = bare(name, o || {});
    U.markSeams(n, [n.fHe[0]]);
    const was = seams(n);
    const rr = U.makeSecondSet(n, {}), cc = U.checkSet(n, 'uv.1');
    ok(rr.from === 'unwrap' && !n.hasAttr('uv') && cc.overlaps === 0 && cc.outside === 0 && cc.empty === 0 && cc.used > 0.2 && seams(n) === was, `a ${name} with no UVs: unwrapped into set 2 only, no overlaps, its seams as they were`, JSON.stringify([rr, cc]));
  }
  // first sets that cannot be used as they are
  for (const name of ['uvsphere', 'cylinder', 'cube']) {
    const n = P.makePrimitive(name, {});
    U.projectView(n, null, (p) => [p[0], p[2]]);   // seen from the side: front and back stacked, side faces squashed
    const rr = U.makeSecondSet(n, {}), cc = U.checkSet(n, 'uv.1');
    ok(rr.overlaps === 0 && cc.outside === 0 && cc.empty === 0, `a ${name} projected from the side (stacked and squashed faces): no overlaps, every face has room`, JSON.stringify([rr, cc]));
  }
  { const n = squares([[[0, 0], [1, 1], [1, 0], [0, 1]]]);   // a face folded over itself
    U.makeSecondSet(n, {}); const cc = U.checkSet(n, 'uv.1'); ok(cc.overlaps === 0 && cc.empty === 0, 'a face folded over itself in set 1 is laid flat in set 2'); }
  { const n = cube(); let code = ''; try { U.makeSecondSet(n, { size: 64, marginPx: 40 }); } catch (e) { code = e.code; } ok(code === 'uv_range', 'a margin over a tenth of the picture is refused'); }
  { const pts = [], faces = []; for (let i = 0; i < 400; i++) { const o = pts.length; pts.push([2 * i, 0, 0], [2 * i + 1, 0, 0], [2 * i, 1, 0]); faces.push([o, o + 1, o + 2]); }
    let code = ''; try { U.makeSecondSet(Mesh.fromLists(pts, faces), { size: 160, marginPx: 16 }); } catch (e) { code = e.code; } ok(code === 'uv_margin', '400 islands cannot keep a tenth of the square each: it says so'); }

  // the layer option leaves the default as it was
  { const a = cube(), b = cube();
    U.seamsFromSharp(a); U.seamsFromSharp(b);
    U.unwrap(a, null, { method: 'conformal' }); U.unwrap(b, null, { method: 'conformal', layer: 'uv' });
    ok(bytes(a, 'uv') === bytes(b, 'uv') && U.uvIslands(a).length === 6 && !a.hasAttr('uv.1'), 'with no layer named, unwrap writes the first set as before');
    const before = bytes(a, 'uv');
    U.unwrap(a, null, { layer: 'uv.1' }); U.pack(a, null, { layer: 'uv.1', margin: 0.05 }); U.projectBox(a, null, { layer: 'uv.1' });
    ok(bytes(a, 'uv') === before && U.uvIslands(a, null, { layer: 'uv.1' }).length > 0 && U.stretch(a, 'angle', { layer: 'uv.1' }).every((x) => x < 1e-6), 'unwrap, pack, project and stretch on the second set leave the first alone'); }

  // one undo step, and the model file keeps it
  { const model = new M.Model();
    const d = model.change('cube', (x) => { const n = cube(); U.projectBox(n); const def = x.newMeshDef(n, 'Crate'); x.place(x.root, def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return def; });
    const mesh = () => model.def(d.id).mesh;
    model.meshEdit(d.id, 'make', (me) => U.makeSecondSet(me, {}));
    const made = bytes(mesh(), 'uv.1');
    const back = M.Model.fromJSON ? M.Model.fromJSON(JSON.parse(JSON.stringify(model.toJSON()))) : null;
    const kept = back ? [...back.defs.values()].find((x) => x.mesh)?.mesh : Mesh.fromJSON(JSON.parse(JSON.stringify(mesh().toJSON())));
    ok(kept?.hasAttr('uv.1') && bytes(kept, 'uv.1') === made, 'saved and opened again: the second set is kept');
    model.undo(); ok(!mesh().hasAttr('uv.1'), 'undo takes Make back'); model.redo();
    model.meshEdit(d.id, 'remove', (me) => U.removeSecondSet(me));
    ok(!mesh().hasAttr('uv.1'), 'removed');
    model.undo(); ok(mesh().hasAttr('uv.1') && bytes(mesh(), 'uv.1') === made, 'undo after Remove brings the set back'); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  (await import(path.join(APP, 'i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  let pass = 0, fail = 0;
  const ok = (c, what, d) => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (d ? ' — ' + d : '')); } };
  await run({ ok, section: (s) => console.log(s), APP });
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
