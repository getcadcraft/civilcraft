/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plane-cut.mjs — known answers for Plane cut (MW.1703: dev/mesh/plane-cut.js and dev/mesh-plane-cut-mc.js). Run by
 * bin/test-modelcraft.mjs, or on its own: node tools/modelcraft-test/plane-cut.mjs   (--big also times 200,000 faces)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cubeLists, gridLists } from './mesh.mjs';

export async function run({ ok, section, APP, big = false }) {
  const imp = (f) => import(path.join(APP, f));
  const { Mesh, FL_SHARP } = await imp('mesh.js');
  const M = await imp('model.js');
  const C = await imp('mesh/plane-cut.js');
  const U = await imp('mesh-plane-cut-mc.js');
  const PR = await imp('mesh/primitives.js');
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
  const cube = (o = [0, 0, 0], s = 1) => { const { pts, faces } = cubeLists(o, s); return Mesh.fromLists(pts, faces); };
  const cut = (m, plane, opts) => { m.begin(); const r = C.planeCut(m, plane, opts); m.end(); return r; };
  const straddles = (m, plane) => {
    const n = plane.n.map((x) => x / Math.hypot(...plane.n)), tol = C.tolerance(m) * 2;
    let bad = 0;
    for (let f = 0; f < m.nf; f++) {
      if (m.faceDead(f)) continue;
      const d = m.faceVerts(f, []).map((v) => [0, 1, 2].reduce((s, k) => s + (m.P[v * 3 + k] - plane.p[k]) * n[k], 0));
      if (d.some((x) => x > tol) && d.some((x) => x < -tol)) bad++;
    }
    return bad;
  };
  const borderLoopsOf = (m) => {
    const next = new Map();
    for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && m.hTw[h] < 0) next.set(m.hV[h], m.head(h));
    let n = 0;
    while (next.size) { let v = next.keys().next().value; n++; while (next.has(v)) { const w = next.get(v); next.delete(v); v = w; } }
    return n;
  };

  section('mesh: plane cut (MW.1703)');
  // (a) a 20 mm cube (units here are mm) cut at X = 5
  const X5 = { p: [5, 0, 0], n: [1, 0, 0] };
  const a = cube([-10, -10, -10], 20);
  cut(a, X5, { keep: 'a' });
  ok(a.info().closed && near(a.info().volume, 2000) && a.faceCount === 6, 'keep A: a closed box of 5 x 20 x 20', a.info());
  const b = cube([-10, -10, -10], 20);
  cut(b, X5, { keep: 'b' });
  ok(b.info().closed && near(b.info().volume, 6000), 'keep B: the other part, 15 x 20 x 20');
  const two = cube([-10, -10, -10], 20);
  two.begin(); const both = C.planeCutBoth(two, X5); two.end();
  ok(both.status === 'ok' && two.info().closed && both.other.info().closed && near(two.info().volume + both.other.info().volume, 8000), 'both: two closed meshes adding to 8000');
  // (b) the cut left open
  const open = cube([-10, -10, -10], 20);
  const ro = cut(open, X5, { cap: false });
  ok(!open.info().closed && borderLoopsOf(open) === 1 && ro.capped === 0 && open.faceCount === 5, 'cut not closed: one border loop on the plane');
  // (c) a torus through its axis: two discs on each half; a tube across: a ring face with its hole
  const torus = PR.makePrimitive('torus', { R: 1, r: 0.25 }), v0 = torus.info().volume;
  torus.begin(); const rt = C.planeCutBoth(torus, { p: [0, 0, 0], n: [1, 0, 0] }); torus.end();
  ok(rt.a.capped === 2 && rt.b.capped === 2 && torus.info().closed && rt.other.info().closed && near(torus.info().volume + rt.other.info().volume, v0), 'torus: each half closed by two discs', [rt.a, rt.b]);
  const tubeMesh = () => {
    const pts = [], faces = [], N = 16;
    for (const [r, z] of [[2, 0], [2, 4], [1, 0], [1, 4]]) for (let i = 0; i < N; i++) pts.push([r * Math.cos(i / N * 2 * Math.PI), r * Math.sin(i / N * 2 * Math.PI), z]);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, O0 = i, O1 = N + i, I0 = 2 * N + i, I1 = 3 * N + i, o0 = j, o1 = N + j, i0 = 2 * N + j, i1 = 3 * N + j;
      faces.push([O0, o0, o1, O1], [i0, I0, I1, i1], [O1, o1, i1, I1], [o0, O0, I0, i0]);
    }
    return Mesh.fromLists(pts, faces);
  };
  const tube = tubeMesh(), tv = tube.info().volume;
  const rr = cut(tube, { p: [0, 0, 1], n: [0, 0, 1] });
  ok(rr.capped === 2 && rr.capFaces.length === 32 && tube.info().closed && near(tube.info().volume, tv * 0.75), 'tube across: a ring with its hole, closed, volume 3/4', tube.info());
  // (d) a concave n-gon the plane crosses twice and more: no face straddles
  const comb = () => {
    const out = [[0, 0], [7, 0], [7, 5], [5, 5], [5, 2], [4, 2], [4, 5], [3, 5], [3, 2], [2, 2], [2, 5], [0, 5]];
    const n = out.length, pts = [...out.map(([x, y]) => [x, y, 0]), ...out.map(([x, y]) => [x, y, 1])];
    const faces = [[...out.keys()].reverse(), [...out.keys()].map((i) => i + n)];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, j, j + n, i + n]); }
    return Mesh.fromLists(pts, faces);
  };
  const cv = comb().info().volume;
  for (const [y, label] of [[3, 'through the teeth'], [2, 'along the notch bottoms'], [1, 'below the notches']]) {
    const m = comb(), plane = { p: [0, y, 0], n: [0, 1, 0] };
    m.begin(); const r = C.planeCutBoth(m, plane); m.end();
    ok(straddles(m, plane) === 0 && straddles(r.other, plane) === 0 && m.info().closed && r.other.info().closed && near(m.info().volume + r.other.info().volume, cv), 'concave comb ' + label + ': no face straddles, both halves closed', [m.info(), r.other.info(), cv]);
  }
  const L = comb(), Lp = { p: [3.5, 0, 0], n: [1, -0.3, 0] };
  L.begin(); const rl = C.planeCutBoth(L, Lp); L.end();
  ok(straddles(L, Lp) === 0 && straddles(rl.other, Lp) === 0 && L.info().closed && rl.other.info().closed && near(L.info().volume + rl.other.info().volume, cv), 'comb cut slanting');
  // a plane through corners (the cube's diagonal)
  const dia = cube(), dp = { p: [0, 0, 0], n: [1, -1, 0] };
  dia.begin(); const rd = C.planeCutBoth(dia, dp); dia.end();
  ok(dia.info().closed && rd.other.info().closed && near(dia.info().volume, 0.5) && near(rd.other.info().volume, 0.5) && dia.faceCount === 5, 'diagonal through corners: two prisms, no point doubled', [dia.info(), rd.other.info()]);
  // (e) a cup without lid cut through its opening (upright plane)
  const cup = () => { const c = cube([-1, -1, 0], 2); c.removeFaces([1]); return c; };
  const c1 = cup(), rc = cut(c1, { p: [0.5, 0, 0], n: [1, 0, 0] });
  ok(rc.open === 1 && rc.capped === 0 && c1.faceCount === 4, 'open cup cut upright: the U is an open chain, counted, not closed', rc);
  const thick = tubeMesh();   // a ring wall with its own opening plus one face taken away: one loop closes, the other chain stays open
  thick.removeFaces([0]);
  const rk = cut(thick, { p: [0, 0.3, 0], n: [0, 1, 0] });   // the plane runs through the missing face
  ok(rk.capped >= 1 && rk.open >= 1, 'open mesh: closed loop capped, open chain counted', rk);
  // (f) on a face, and missing
  const f1 = cube();
  ok(C.planeStatus(f1, { p: [0, 0, 1], n: [0, 0, 1] }) === 'touch' && C.planeStatus(f1, { p: [0, 0, 2], n: [0, 0, 1] }) === 'miss', 'on a face: touches; beyond: misses');
  const st = cube(); st.begin(); const rs = C.planeCut(st, { p: [0, 0, 1], n: [0, 0, 1] }); ok(!st.end() && rs.status === 'touch' && st.faceCount === 6, 'nothing removed when it only touches');
  // (g) UVs, two materials, a sharp edge
  const u = cube();
  u.addAttr('uv', 'corner', 2);
  for (let f = 0; f < 6; f++) u.faceCorners(f).forEach((h, k) => u.setAttr('uv', h, [k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0]));
  const red = u.paintIndex('#ff0000'), blue = u.paintIndex('#0000ff');
  for (let f = 0; f < 6; f++) u.fMat[f] = f < 3 ? red : blue;
  const e = u.findHe(0, 1);
  u.setEdgeFlag(e, FL_SHARP, true);
  u.begin(); const ru = C.planeCutBoth(u, { p: [0.25, 0, 0], n: [1, 0, 0] }, { cap: false }); u.end();
  const uvOk = (m) => m.hasAttr('uv') && [...Array(m.nf).keys()].filter((f) => !m.faceDead(f)).every((f) => m.faceCorners(f, []).every((h) => { const q = m.getAttr('uv', h); return q.every((x) => x >= -1e-9 && x <= 1 + 1e-9); }));
  const sharpY0 = (m) => { let n = 0; for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && m.hFl[h] & FL_SHARP && [m.hV[h], m.head(h)].every((v) => m.P[v * 3 + 1] === 0 && m.P[v * 3 + 2] === 0)) n++; return n; };
  ok(uvOk(u) && uvOk(ru.other) && new Set([...u.paints]).size === 2 && [u, ru.other].every((m) => { const s = new Set(); for (let f = 0; f < m.nf; f++) if (!m.faceDead(f)) s.add(m.facePaint(f)); return s.size === 2; }), 'UVs and both materials on both halves');
  ok(sharpY0(u) >= 1 && sharpY0(ru.other) >= 1, 'the sharp edge survives on both halves');
  const hasMid = [...Array(u.nh).keys()].some((h) => !u.heDead(h) && Math.abs(u.getAttr('uv', h)[0] - 0.25) < 1e-6);
  ok(hasMid || [...Array(u.nh).keys()].some((h) => !u.heDead(h) && Math.abs(u.getAttr('uv', h)[0] - 0.75) < 1e-6), 'new points carry blended UVs');
  // (i) selected faces only
  const g = gridLists(4, 4), gm = Mesh.fromLists(g.pts, g.faces);
  const sel = [0, 1, 2, 3];
  const rg = cut(gm, { p: [1.5, 0, 0], n: [1, 0, 0] }, { faces: sel, cap: false });
  ok(rg.status === 'ok' && near(gm.info().area, 16 - 1.5), 'selected faces only: the first row loses 1.5 of 4, the rest stays', gm.info().area);
  const half = cube(), rh = cut(half, { p: [0.5, 0, 0], n: [1, 0, 0] }, { faces: [0] });
  ok(rh.capped === 0 && rh.open >= 1 && half.faceCount === 6, 'a loop not closed within the selection is not capped', rh);
  const gb = Mesh.fromLists(g.pts, g.faces);
  gb.begin(); const rb = C.planeCutBoth(gb, { p: [1.5, 0, 0], n: [1, 0, 0] }, { faces: sel }); gb.end();
  ok(near(gb.info().area + rb.other.info().area, 16) && near(rb.other.info().area, 1.5), 'selected faces, both: the second mesh holds only side B of them', [gb.info().area, rb.other.info().area]);
  // loose points
  const lp = cube(); lp.addVertex(-3, 0, 0); lp.addVertex(3, 0, 0);
  cut(lp, { p: [0.5, 0, 0], n: [1, 0, 0] });
  ok(lp.info().loose === 1 && lp.info().closed, 'a loose point on the side that goes goes too');

  // ---- on objects of the model: (h) turned and uneven scale, (k) undo, (l) mirror, shared copies ----
  const world = (model, iid) => { const inst = model.root.insts.get(iid), d = model.def(inst.def), T = d.mesh, out = []; for (let v = 0; v < T.nv; v++) if (!T.vertDead(v)) { const m = inst.m, p = [T.P[v * 3], T.P[v * 3 + 1], T.P[v * 3 + 2]]; out.push([0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k])); } return out; };
  const model = new M.Model();
  const c30 = Math.cos(0.6), s30 = Math.sin(0.6);
  const Mx = [2 * c30, 2 * s30, 0, 0, -0.5 * s30, 0.5 * c30, 0, 0, 0, 0, 3, 0, 7, -2, 1, 1];
  const iid = model.change('add', (mm) => mm.place(mm.root, mm.newMeshDef(cube([-1, -1, -1], 2), 'Box').id, Mx));
  const vol = (i) => { const d = model.def(model.root.insts.get(i).def); return d.mesh.info().volume * 2 * 0.5 * 3; };
  const before = world(model, iid);
  const plane = { p: [7.5, -2, 1], n: [1, 0.2, 0.3] };
  const r = U.cutObjects(model, { iids: [iid], plane, keep: 'both' });
  ok(r.status === 'ok' && r.ids.length === 2 && near(vol(r.ids[0]) + vol(r.ids[1]), 24), 'turned and unevenly scaled: two closed halves whose volumes add up', r);
  const n = plane.n.map((x) => x / Math.hypot(...plane.n));
  const side = (p) => [0, 1, 2].reduce((s, k) => s + (p[k] - plane.p[k]) * n[k], 0);
  ok(world(model, r.ids[0]).every((p) => side(p) > -1e-6) && world(model, r.ids[1]).every((p) => side(p) < 1e-6), 'each half lies on its own side of the world plane');
  const all = [...world(model, r.ids[0]), ...world(model, r.ids[1])];
  ok(before.every((p) => all.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-9)), 'no jump: every old corner is where it was');
  const nameOf = (i) => { const x = model.root.insts.get(i); return x.name || model.def(x.def).name; };
  ok(nameOf(r.ids[0]) === 'Box' && nameOf(r.ids[1]) === 'Box (2)', 'names: Box and Box (2)', [nameOf(r.ids[0]), nameOf(r.ids[1])]);
  model.undo();
  ok(model.root.insts.size === 1 && model.root.insts.has(iid) && nameOf(iid) === 'Box' && model.def(model.root.insts.get(iid).def).mesh.faceCount === 6, 'one undo: one object again, its id and name');
  model.redo();
  ok(model.root.insts.size === 2 && near(vol(r.ids[0]) + vol(r.ids[1]), 24), 'redo');
  // two objects, one plane, one step; a shared mesh is cut per placement
  const m2 = new M.Model();
  const d2 = m2.change('add', (mm) => mm.newMeshDef(cube([-1, -1, -1], 2), 'C').id);
  const i1 = m2.change('add', (mm) => mm.place(mm.root, d2, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const i2 = m2.change('add', (mm) => mm.place(mm.root, d2, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5, 0, 1]));
  const r2 = U.cutObjects(m2, { iids: [i1, i2], plane: { p: [0, 0, 0], n: [1, 0, 0] } });
  const volOf = (mm, i) => mm.def(mm.root.insts.get(i).def).mesh.info().volume;
  ok(r2.status === 'ok' && near(volOf(m2, i1), 4) && near(volOf(m2, i2), 4), 'two copies cut by one plane, each its own');
  m2.undo();
  ok(near(volOf(m2, i1), 8) && near(volOf(m2, i2), 8), 'one undo step for both');
  ok(U.cutObjects(m2, { iids: [i1], plane: { p: [9, 0, 0], n: [1, 0, 0] } }).status === 'miss', 'a miss changes nothing');
  // (l) Mirror
  const m3 = new M.Model();
  const i3 = m3.change('add', (mm) => { const d = mm.newMeshDef(cube([0.5, 0, 0], 1), 'Half'); d.mods = [{ type: 'mirror', on: true, view: true, render: true, name: '', params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }]; return mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
  const d3 = () => m3.def(m3.root.insts.get(i3).def);
  ok(U.cutObjects(m3, { iids: [i3], plane: { p: [1, 0, 0], n: [1, 0, 0] } }).error === 'app.mesh.planecut.mirror' && d3().mesh.faceCount === 6, 'a cut across the mirrored axis asks for the Mirror to be applied');
  const r3 = U.cutObjects(m3, { iids: [i3], plane: { p: [0, 0, 0.5], n: [0, 0, 1] }, keep: 'both' });
  ok(r3.status === 'ok' && d3().mods.length === 1 && m3.def(m3.root.insts.get(r3.ids[1]).def).mods.length === 1 && near(d3().mesh.info().volume, 0.5), 'a cut along the mirrored axis: base mesh cut, both halves keep the Mirror', r3);
  // selected faces in edit mode pass through
  const m4 = new M.Model();
  const i4 = m4.change('add', (mm) => mm.place(mm.root, mm.newMeshDef(Mesh.fromLists(g.pts, g.faces), 'G').id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  U.cutObjects(m4, { iids: [i4], plane: { p: [1.5, 0, 0], n: [1, 0, 0] }, faces: sel });
  ok(near(m4.def(m4.root.insts.get(i4).def).mesh.info().area, 14.5), 'selected faces through the model');

  if (big) {
    // (m) about 200,000 faces
    const s = gridLists(450, 450), bm = Mesh.fromLists(s.pts, s.faces);
    let t0 = performance.now();
    cut(bm, { p: [225.5, 0, 0], n: [1, 0.3, 0] }, { cap: false });
    console.log('  ' + 450 * 450 + ' faces: cut in ' + Math.round(performance.now() - t0) + ' ms');
    const sp = PR.makePrimitive('uvsphere', { r: 1, segs: 640, rings: 320 }), faces = sp.faceCount;
    t0 = performance.now();
    sp.begin(); const rb2 = C.planeCutBoth(sp, { p: [0, 0, 1], n: [0.2, 0.1, 1] }); sp.end();
    console.log('  sphere of ' + faces + ' faces: both halves, closed, in ' + Math.round(performance.now() - t0) + ' ms');
    ok(sp.info().closed && rb2.other.info().closed, 'a big sphere cut in two is closed');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let fails = 0, n = 0;
  const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  await run({ APP, big: process.argv.includes('--big'), section: (s) => console.log(s), ok: (c, msg, extra) => { n++; if (!c) { fails++; console.log('  FAIL ' + msg, extra === undefined ? '' : JSON.stringify(extra).slice(0, 600)); } } });
  console.log((n - fails) + '/' + n + ' passed');
  process.exit(fails ? 1 : 0);
}
