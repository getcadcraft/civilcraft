#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-stands-on.mjs — known answers for a component that stands on a face and fits it (0.14 MW.518: stands-on.js, stands-fit.js,
 * the "stands" setting in model.js). Hand-worked: a face tilted 17° has the component's back axis equal to its normal to 1e-9.
 *   node tools/modelcraft-test/test-stands-on.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUILD = process.argv.includes('--build') ? process.argv[process.argv.indexOf('--build') + 1] : 'dev';
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft', BUILD);
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const vnear = (a, b, tol = 1e-9) => a.every((x, i) => near(x, b[i], tol));

const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const S = await imp('stands-on.js'), F = await imp('stands-fit.js'), M = await imp('model.js'), V = await imp('vec.js'), D = await imp('dynamic.js'), INF = await imp('infer.js');
const det = (c) => V.dot(V.cross(c[0], c[1]), c[2]);
const UP = [0, 0, 1], RED = [1, 0, 0];

// ---- the frame ----
{
  const a = (17 * Math.PI) / 180, n = [Math.sin(a), 0, Math.cos(a)];   // a face tilted 17° from level
  const f = S.frameOn(n, UP, 'z', RED);
  ok('sloped: back axis = normal', vnear(f.cols[2], n), JSON.stringify(f.cols[2]));
  ok('sloped: right-handed', near(det(f.cols), 1));
  // the component's up (its y, as z is the back) is the blue direction projected in the face: (-sin·cos, 0, sin²... ) worked by hand
  const u = [-Math.sin(a) * Math.cos(a), 0, 1 - Math.cos(a) ** 2];
  const un = V.norm(u);
  ok('sloped: y is blue kept in the face', vnear(f.cols[1], un) && near(V.dot(f.cols[1], n), 0));
  const w = S.frameOn([0, -1, 0], UP, 'y', RED);   // an upright wall facing -y, standing on its green low side
  ok('wall: back axis = normal, up axis = blue exactly', vnear(w.cols[1], [0, -1, 0], 0) && vnear(w.cols[2], [0, 0, 1], 0) && near(det(w.cols), 1));
  ok('wall: x = y × z', vnear(w.cols[0], [-1, 0, 0], 0));
  const w2 = S.frameOn([1, 0, 0], UP, 'z', RED);   // back = bottom on a wall facing +x: its y goes up
  ok('wall, back bottom: y up, z out', vnear(w2.cols[1], [0, 0, 1], 0) && vnear(w2.cols[2], [1, 0, 0], 0) && near(det(w2.cols), 1));
  const fl = S.frameOn([0, 0, 1], UP, 'z', RED);   // level floor: red along red
  ok('level: x along red, z = normal', vnear(fl.cols[0], [1, 0, 0]) && vnear(fl.cols[2], [0, 0, 1]) && near(det(fl.cols), 1) && fl.level);
  const fl2 = S.frameOn([0, 0, 1], UP, 'x', [0, 1, 0]);
  ok('level, back x: det 1', near(det(fl2.cols), 1) && vnear(fl2.cols[0], [0, 0, 1]));
  for (const back of ['x', 'y', 'z']) for (const n of [[0.3, -0.5, 0.8], [0, 0, -1], [1, 0, 0]]) {
    const nn = V.norm(n), g = S.frameOn(nn, UP, back, RED);
    ok('frame ' + back + ' ' + n, near(det(g.cols), 1) && vnear(g.cols[{ x: 0, y: 1, z: 2 }[back]], nn) && g.cols.every((c) => near(V.len(c), 1)) && near(V.dot(g.cols[0], g.cols[1]), 0) && near(V.dot(g.cols[1], g.cols[2]), 0));
  }
}
// ---- the kinds filter (0.5°) ----
{
  const t = (deg) => { const a = (deg * Math.PI) / 180; return [Math.cos(a), 0, Math.sin(a)]; };   // a normal this far above level... 0 = vertical wall facing +x
  ok('upright: wall yes', S.faceOk('upright', t(0), UP) && S.faceOk('upright', t(0.4), UP));
  ok('upright: 0.6° tilt no, floor no', !S.faceOk('upright', t(0.6), UP) && !S.faceOk('upright', [0, 0, 1], UP));
  ok('level: floor, ceiling, 0.4° yes; 0.6° no; wall no', S.faceOk('level', [0, 0, -1], UP) && S.faceOk('level', t(89.6), UP) && !S.faceOk('level', t(89.4), UP) && !S.faceOk('level', t(0), UP));
  ok('any: all', S.faceOk('any', t(33), UP));
}
// ---- the matrix ----
{
  const box = { min: [0, 0, 0], max: [0.6, 0.02, 0.9] };
  const st = { on: 'upright', back: 'y', fit: false, margin: 0 };
  const hit = [1, 2, 3], n = [0, -1, 0];
  const Mx = S.standMatrix(box, st, n, UP, RED, hit);
  const anchor = V.apply(Mx, [0.3, 0, 0.45]);   // the middle of the back side
  ok('matrix: back middle on the hit', vnear(anchor, hit), JSON.stringify(anchor));
  ok('matrix: its green +y points off the wall... back normal', vnear(V.applyDir(Mx, [0, 1, 0]), n));
  ok('matrix: det +1 rigid', near(V.det3(Mx), 1));
}
// ---- the face rectangle ----
{
  const sq = (x0, y0, x1, y1) => [[[x0, y0, 0], [x1, y0, 0], [x1, y1, 0]], [[x0, y0, 0], [x1, y1, 0], [x0, y1, 0]]];
  const r = S.faceRect(sq(0, 0, 4, 2.7), [1, 1, 0], [1, 0, 0], [0, 1, 0]);
  ok('rect 4 x 2.7', r.exact && near(r.u1 - r.u0, 4) && near(r.v1 - r.v0, 2.7) && vnear(r.centre, [2, 1.35, 0]));
  const L = [...sq(0, 0, 4, 1), ...sq(0, 1, 1, 3)];   // an L: a 4 x 1 foot and a 1 x 2 stem
  const a = S.faceRect(L, [0.5, 0.5, 0], [1, 0, 0], [0, 1, 0]);
  ok('L, click in the corner: 4 x 1 or 1 x 3, the larger (4)', !a.exact && near((a.u1 - a.u0) * (a.v1 - a.v0), 4), JSON.stringify(a));
  const b = S.faceRect(L, [0.5, 2, 0], [1, 0, 0], [0, 1, 0]);
  ok('L, click in the stem: 1 x 3', near(b.u1 - b.u0, 1) && near(b.v1 - b.v0, 3) && near(b.v0, 0), JSON.stringify(b));
  const fz = S.fitSize({ min: [0, 0, 0], max: [0.6, 0.02, 0.9] }, { on: 'upright', back: 'y', fit: true, margin: 0.05 },
    S.frameOn([0, -1, 0], UP, 'y', RED), sq(0, 0, 4, 2.7).map((t) => t.map(([x, y]) => [x, 0, y])), [1, 0, 1]);
  ok('fit 4 x 2.7 less 0.05: 3.9 x 2.6, thickness kept', fz && near(fz.size[0], 3.9) && near(fz.size[2], 2.6) && near(fz.size[1], 0.02), JSON.stringify(fz?.size));
  ok('margin too big: null', S.fitSize({ min: [0, 0, 0], max: [1, 1, 1] }, { on: 'any', back: 'y', fit: true, margin: 2 }, S.frameOn([0, -1, 0], UP, 'y', RED), sq(0, 0, 4, 2.7).map((t) => t.map(([x, y]) => [x, 0, y])), [1, 0, 1]) === null);
}
// ---- the setting in the file ----
const build = () => {
  const m = new M.Model();
  // the wall: a 4 x 0.2 x 2.7 box as a group at the root
  m.change('wall', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [4, 0, 0], [4, 0.2, 0], [0, 0.2, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2.7); });
  const wallId = m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group', 'Wall'));
  return { m, wallId };
};
{
  const { m, wallId } = build();
  // the panel: two parts (a slab spanning it, a small knob in the middle) made a component
  const mk = (x0, y0, z0, x1, y1, z1, name) => m.change(name, (mm) => {
    const keep = new Set(mm.root.faces.keys());
    M.addPolygon(mm.root, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, 1]);
    const f = [...mm.root.faces.keys()].filter((k) => !keep.has(k)).at(-1);
    M.pushPull(mm.root, f, z1 - z0);
    const fs2 = [...mm.root.faces.keys()].filter((k) => !keep.has(k));
    return mm.makeGroup(mm.root, fs2.map((k) => ({ t: 'f', id: k })), 'group', name);
  });
  const a = mk(10, 0, 0, 10.6, 0.02, 0.9, 'Slab'), b = mk(10.25, 0.02, 0.4, 10.35, 0.04, 0.5, 'Knob');
  const compIid = m.change('comp', (mm) => mm.makeGroup(mm.root, [{ t: 'i', id: a }, { t: 'i', id: b }], 'component', 'Panel'));
  const defId = m.root.insts.get(compIid).def;
  m.change('set', (mm) => { mm.def(defId).stands = S.cleanStands({ on: 'upright', back: 'y', fit: true, margin: 0.05 }); });
  ok('setting kept on the definition', S.standsOf(m, m.def(defId)).margin === 0.05);
  const j = JSON.parse(JSON.stringify(m.toJSON()));
  const m2 = new M.Model(); m2.load(j);
  ok('setting round-trips through the file', J(S.standsOf(m2, m2.def(defId))) === J({ on: 'upright', back: 'y', fit: true, margin: 0.05 }));
  const bad = JSON.parse(JSON.stringify(j)); bad.defs.find((d) => d.id === defId).stands = { on: 'sideways', back: 'q', margin: -3 };
  const m3 = new M.Model(); m3.load(bad);
  ok('a bad setting is dropped', S.standsOf(m3, m3.def(defId)) === null);
  ok('a definition without the setting is as before', S.standsOf(m, m.def(m.root.insts.get(wallId).def)) === null);
  // ---- place it on the wall's front face (y = 0, normal -y) and fit; then lengthen the wall and fit again ----
  const sc = INF.sceneOf(m);
  const eye = [2, -10, 1.3], ray = { o: eye, d: V.norm(V.sub([2, 0, 1.3], eye)) };
  const hit = sc.hit(ray, () => true);
  ok('the ray finds the wall face', hit && near(hit.p[1], 0, 1e-9) && vnear(V.norm(hit.f.n), [0, -1, 0]) || (hit && vnear(V.norm(hit.f.n), [0, 1, 0])), JSON.stringify(hit && hit.p));
  let N = V.norm(hit.f.n); if (V.dot(N, V.sub(eye, hit.p)) < 0) N = V.mul(N, -1);
  const st = S.standsOf(m, m.def(defId)), frame = S.frameOn(N, UP, st.back, RED), src = m.def(defId);
  const sbox = m.bbox(src), fz = S.fitSize(sbox, st, frame, hit.f.tris, hit.p);
  ok('fit on the wall: 3.9 x 2.6 (wall 4 x 2.7, margin 0.05)', fz && near(fz.size[0], 3.9, 1e-9) && near(fz.size[2], 2.6, 1e-9) && near(fz.size[1], sbox.max[1] - sbox.min[1]), J(fz?.size));
  const iid = m.change('place', (mm) => {
    const nd = D.stretchDef(mm, src, fz.size, 'Panel fitted');
    const Mx = S.standMatrix(mm.bbox(nd), st, N, UP, RED, fz.centre);
    return mm.place(mm.root, nd.id, Mx);
  }, []);
  const placed = m.def(m.root.insts.get(iid).def);
  const pb = m.bbox(placed);
  ok('fitted copy: size 3.9 x 2.6 (knob kept its size)', near(pb.max[0] - pb.min[0], 3.9, 1e-9) && near(pb.max[2] - pb.min[2], 2.6, 1e-9));
  const knob = [...placed.insts.values()].map((i) => m.bbox(m.def(i.def), i.m)).filter((bb) => bb.max[0] - bb.min[0] < 0.2)[0];
  ok('fixed part keeps its size 0.1', knob && near(knob.max[0] - knob.min[0], 0.1, 1e-9), J(knob));
  const w = V.mmul(m.root.insts.get(iid).m, V.IDENT), wb = V.apply(w, [0, pb.min[1], 0]);
  ok('lies on the wall plane y = 0', near(V.apply(m.root.insts.get(iid).m, [(pb.min[0] + pb.max[0]) / 2, pb.min[1], 0])[1], 0, 1e-9));
  // the wall grows: lengthen it by 1 (move the +x end face) then refit
  m.change('grow', (mm) => { const d = mm.def(m.root.insts.get(wallId).def); for (const [id, p] of d.verts) if (p[0] > 3.9) p[0] += 1; });
  const r = F.refit(m, [], iid, INF.sceneOf(m));
  ok('fit again takes the new size 4.9 x 2.6', r.ok && near(r.size[0], 4.9, 1e-9) && near(r.size[2], 2.6, 1e-9), J(r));
  const pb2 = m.bbox(m.def(m.root.insts.get(iid).def));
  ok('after refit: sized 4.9, and still on the wall', near(pb2.max[0] - pb2.min[0], 4.9, 1e-9) && near(V.apply(m.root.insts.get(iid).m, [(pb2.min[0] + pb2.max[0]) / 2, pb2.min[1], 0])[1], 0, 1e-9));
  const nv = m.version;
  const gone = F.refit(m, [], 'nope', INF.sceneOf(m));
  ok('fit again with nothing there: refused, no change', !gone.ok && m.version === nv);
  // ---- a mirrored group: the wall inside a group mirrored in x; the eye side decides, the frame is still right-handed ----
  const mm2 = build();
  const mir = mm2.m.change('mirror', (mm) => { const i = mm.root.insts.get(mm2.wallId); i.m = V.mmul([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], i.m); });
  const sc2 = INF.sceneOf(mm2.m), eye2 = [-2, -10, 1.3], hit2 = sc2.hit({ o: eye2, d: V.norm(V.sub([-2, 0, 1.3], eye2)) }, () => true);
  let N2 = V.norm(hit2.f.n); if (V.dot(N2, V.sub(eye2, hit2.p)) < 0) N2 = V.mul(N2, -1);
  const f2 = S.frameOn(N2, UP, 'y', RED);
  ok('mirrored group: normal faces the eye, frame right-handed', V.dot(N2, V.sub(eye2, hit2.p)) > 0 && near(det(f2.cols), 1) && vnear(f2.cols[1], N2));
}
// ---- 0.16: components that cut their own opening (openings.js) ----
{
  const O = await imp('openings.js');
  const m = new M.Model();
  // a wall 6 x 0.2 x 2.7 m, its long sides at y = 0 and y = 0.2
  m.change('wall', (x) => { M.addPolygon(x.root, [[0, 0, 0], [6, 0, 0], [6, 0.2, 0], [0, 0.2, 0]]); const [fid, f] = [...x.root.faces][0]; M.pushPull(x.root, fid, M.faceNormal(x.root, f)[2] > 0 ? 2.7 : -2.7); x.root.faces.forEach((g) => { g.color = '#aa5533'; }); });
  const stat = (d) => `${d.verts.size} ${d.edges.size} ${d.faces.size} ${[...d.faces.values()].reduce((s, f) => s + f.loops.length - 1, 0)}`;
  const shape = (d) => J([[...d.verts.values()].map((p) => p.map((v) => +v.toFixed(6)).join()).sort(), [...d.faces].map(([id, f]) => [id, f.color, f.loops.length])]);
  const whole = shape(m.root);
  const closed = (d) => { const c = new Map(); for (const f of d.faces.values()) for (const l of f.loops) l.forEach((a, i) => { const b = l[(i + 1) % l.length], k = a < b ? a + '|' + b : b + '|' + a; c.set(k, (c.get(k) || []).concat(a < b ? 1 : -1)); }); return [...c.values()].every((v) => v.length === 2 && v[0] + v[1] === 0); };
  const holeBox = (d) => { const b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const r of d.cuts || []) for (const v of r.front) d.verts.get(v).forEach((c, k) => { b[0][k] = Math.min(b[0][k], c); b[1][k] = Math.max(b[1][k], c); }); return b; };
  let win, iid;
  // a 900 x 1200 window, 100 deep, standing on its low green side; placed turned half round so its front faces out of the wall (-y)
  const turned = (x, y, z) => [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  m.change('place', (x) => {
    win = x.newDef('component', 'Window');
    M.addPolygon(win, [[0, -0.1, 0], [0.9, -0.1, 0], [0.9, -0.1, 1.2], [0, -0.1, 1.2]]);
    M.addPolygon(win, [[0, 0, 0], [0.9, 0, 0], [0.9, 0, 1.2], [0, 0, 1.2]]);
    win.stands = { on: 'upright', back: 'y', fit: false, margin: 0, cut: 'back' };
    iid = x.place(x.root, win.id, turned(2, -0.1, 0.8));
  });
  const state = () => O.openingState(m, [iid]).state;
  ok('opening: placed, one hole through (2 loops, 4 side faces), closed', stat(m.root) === '16 24 10 2' && closed(m.root) && state() === 'cut', stat(m.root) + ' ' + state());
  ok('opening: 900 x 1200 at x 1.1..2', vnear(holeBox(m.root)[0], [1.1, 0, 0.8]) && vnear(holeBox(m.root)[1], [2, 0, 2]), J(holeBox(m.root)));
  ok('opening: side faces take the wall color', m.root.cuts[0].jambs.every((f) => m.root.faces.get(f).color === '#aa5533'));
  const own = O.ownedOf(m.root);
  ok('opening: 8 corners, 12 edges, 4 faces owned', own.verts.size === 8 && own.edges.size === 12 && own.faces.size === 4);
  const sc = INF.sceneOf(m);
  ok('opening: the scene marks them owned', sc.faces.filter((f) => f.owned).length === 4 && sc.edges.filter((e) => e.owned).length === 12);
  m.change('move', (x) => { x.root.insts.get(iid).m[12] += 0.5; });
  ok('opening: moved 500, hole moved and the old place whole', stat(m.root) === '16 24 10 2' && vnear(holeBox(m.root)[0], [1.6, 0, 0.8]) && closed(m.root), J(holeBox(m.root)));
  const depth = m.undoStack.length;
  m.change('width', (x) => { const i = x.root.insts.get(iid); i.def = D.stretchDef(x, x.def(i.def), [1.2, 0.1, 1.2], 'W2').id; });
  const hb = holeBox(m.root);
  ok('opening: width 1200, the hole is 1200, one undo step', near(hb[1][0] - hb[0][0], 1.2) && near(hb[1][2] - hb[0][2], 1.2) && m.undoStack.length === depth + 1 && closed(m.root), J(hb));
  m.change('delete', (x) => { x.root.insts.delete(iid); });
  ok('opening: window deleted, the wall as it was (corners, faces, colors)', shape(m.root) === whole && !m.root.cuts, stat(m.root));
  m.undo();
  ok('opening: undo brings window and hole', m.root.insts.has(iid) && stat(m.root) === '16 24 10 2');
  const file = m.toJSON(), m2 = new M.Model(); m2.load(file);
  m2.change('delete', (x) => { x.root.insts.delete(iid); });
  ok('opening: saved, opened and deleted: whole again', shape(m2.root) === whole, stat(m2.root));
  // a drag (preview, then commit) is one step and the hole follows at the end
  const n = m.undoStack.length;
  m.begin(); m.preview((x) => { x.root.insts.get(iid).m[12] += 1; }); m.commit('drag');
  ok('opening: preview and commit', m.undoStack.length === n + 1 && near(holeBox(m.root)[0][0], 2.3, 1e-9) && stat(m.root) === '16 24 10 2', J(holeBox(m.root)));
  // a second copy on the other side of the wall cuts there
  m.change('copy', (x) => { x.place(x.root, x.root.insts.get(iid).def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4.5, 0.3, 0.8, 1]); });
  ok('opening: a copy cuts its own', stat(m.root) === '24 36 14 4' && m.root.cuts.length === 2 && closed(m.root), stat(m.root));
  // onto the first one: refused; away again: cut
  const other = [...m.root.insts.keys()].find((k) => k !== iid);
  m.change('onto', (x) => { x.root.insts.get(other).m[12] = x.root.insts.get(iid).m[12] - 0.6; });
  ok('opening: overlapping another opening is not cut', m.root.cuts.length === 1 && O.openingState(m, [other]).state === 'edge' && closed(m.root), J(O.openingState(m, [other])));
  // off the face: the wall closes
  m.change('lift', (x) => { x.root.insts.delete(other); x.root.insts.get(iid).m[13] -= 0.5; });
  ok('opening: lifted off the wall, the wall is whole', shape(m.root) === whole && state() === 'none', state());
  // pushed 60 mm into the wall it still cuts from the face
  m.change('recess', (x) => { x.root.insts.get(iid).m[13] += 0.56; });
  ok('opening: recessed into the wall, still cut at the face', state() === 'cut' && near(holeBox(m.root)[0][1], 0), state());
  // grouping wall and window, then deleting the window inside the group
  m.change('group', (x) => { x.makeGroup(x.root, [...x.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([{ t: 'i', id: iid }]), 'group'); });
  const g = () => m.def([...m.root.insts.values()][0].def);
  ok('opening: grouped with its wall, the hole stays owned', g().cuts?.length === 1 && stat(g()) === '16 24 10 2', stat(g()));
  m.change('delete in group', (x) => { x.def(g().id).insts.clear(); });
  ok('opening: deleted inside the group, whole', stat(g()) === '8 12 6 0', stat(g()));
  // the back face pulled out: the hole stays lined, and closes on the thicker wall
  {
    const t = new M.Model(); t.load(file);
    const back = [...t.root.faces].find(([, f]) => f.loops.length === 2 && near(t.root.verts.get(f.loops[0][0])[1], 0.2))[0];
    t.change('thicker', (x) => { M.pushPull(x.root, back, 0.1); });
    ok('opening: wall pulled thicker, the hole goes through', t.root.cuts?.length === 1 && stat(t.root) === '16 24 10 2' && closed(t.root), stat(t.root));
    t.change('delete', (x) => { x.root.insts.delete(iid); });
    ok('opening: then deleted, whole', stat(t.root) === '8 12 6 0' && closed(t.root), stat(t.root));
  }
  // a marked face: an outline inside the back keeps its margins at another width
  const d = m.newDef('component', 'Marked');
  M.addPolygon(d, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]);
  const inner = m.newDef('component', 'x'); M.addPolygon(inner, [[0.1, 0, 0.2], [0.9, 0, 0.2], [0.9, 0, 0.8], [0.1, 0, 0.8]]);
  const mark = O.markFrom(m, d, { back: 'y' }, inner, [...inner.faces.keys()][0]);
  d.dyn = { src: d.id, size: [2, 0, 1] };
  const loop = O.outlineOf(m, d, { back: 'y', cut: mark }), xs = loop.map((p) => p[0]);
  ok('opening: marked face keeps its margins', near(Math.min(...xs), 0.1) && near(Math.max(...xs), 0.9), J(loop));
  ok('opening: the setting is kept clean', O.cleanCut({ loop: [[0, 0, 0]] }) === null && S.cleanStands({ on: 'any', cut: 'back' }).cut === 'back' && S.cleanStands({ on: 'any', cut: mark }).cut.loop.length === 4 && !('cut' in S.cleanStands({ on: 'any', cut: 'x' })));
  // a single sheet: a hole and no side faces; a solid too thick is left alone
  const sh = new M.Model();
  sh.change('s', (x) => { M.addPolygon(x.root, [[0, 0, 0], [4, 0, 0], [4, 0, 3], [0, 0, 3]]); const w = x.newDef('component', 'w'); M.addPolygon(w, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]); w.stands = { on: 'any', back: 'y', cut: 'back' }; x.place(x.root, w.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1]); });
  ok('opening: a single sheet gets a hole without side faces', stat(sh.root) === '8 8 1 1' || [...sh.root.faces.values()].some((f) => f.loops.length === 2) && sh.root.cuts[0].jambs.length === 0, stat(sh.root));
}
function J(x) { return JSON.stringify(x); }
console.log(`stands-on: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
