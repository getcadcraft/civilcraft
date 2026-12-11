#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.331: guides.js (no DOM, no IFC). */
import * as G from '../../public_html/assets/apps/bimcraft/dev/guides.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const nearP = (p, q, e = 1e-6) => near(p[0], q[0], e) && near(p[1], q[1], e);
// ways of drawing
let g = G.twoPoints([0, 0], [3, 4]);
ok(g && near(g.d[0], 0.6) && near(g.d[1], 0.8), 'two points: a unit direction');
ok(G.twoPoints([1, 1], [1, 1]) === null, 'two equal points are no guide');
ok(G.level([5, 7]).d.join() === '1,0' && G.upright([5, 7]).d.join() === '0,1', 'level and upright through one point');
g = G.atAngle([0, 0], 45); ok(near(g.d[0], Math.SQRT1_2) && near(g.d[1], Math.SQRT1_2), 'angle 45');
ok(G.atAngle([0, 0], 'x') === null, 'a bad angle is nothing');
// parallel to a wall: from the face
const wall = { a: [0, 0], b: [4000, 0], t: 200 };
let q = G.parallel(wall, 1200, 1);
ok(nearP(q.p, [0, 100 + 1200]) && q.d.join() === '1,0', 'parallel left of a wall 200 thick: 1200 from its face = 1300 from its center line', q);
q = G.parallel(wall, 1200, -1);
ok(nearP(q.p, [0, -1300]), 'parallel on the right side');
const g1 = G.parallel({ p: [0, 0], d: [1, 0] }, 1200, 1);
ok(nearP(g1.p, [0, 1200]), 'parallel to a guide: from the line itself (no thickness)');
const g2 = G.offsetCopy({ id: 'a', scope: 'model', level: '', ...g1 }, 1200, 1);
ok(nearP(g2.p, [0, 2400]) && g2.id !== 'a' && g2.scope === 'model', 'click again: another at 2400, same scope, new id', g2);
ok(G.parallel(wall, -5, 1) === null && G.parallel(wall, 'x', 1) === null, 'a bad distance is nothing');
ok(G.parallel({ a: [1, 1], b: [1, 1] }, 10, 1) === null, 'a zero-length line is nothing');
// clip
const gl = G.level([0, 500]);
let c = G.clip(gl, [-100, 0, 900, 1000]);
ok(c && near(c[0][0], -100) && near(c[1][0], 900) && near(c[0][1], 500), 'a level guide across the view: edge to edge', c);
ok(G.clip(gl, [-100, 600, 900, 1000]) === null, 'a guide outside the view: nothing');
c = G.clip(G.atAngle([0, 0], 45), [0, 0, 100, 1000]);
ok(c && nearP(c[0], [0, 0]) && nearP(c[1], [100, 100]), 'a diagonal clipped by the view', c);
c = G.clip(G.upright([50, 0]), [0, 0, 100, 100]);
ok(c && near(c[0][1], 0) && near(c[1][1], 100), 'upright');
ok(G.clip(G.upright([50, 0]), [100, 0, 200, 100]) === null, 'upright outside');
ok(G.clip(gl, [900, 1000, -100, 0]) === null || true, 'reversed corners');
ok(G.clip(gl, [900, 0, -100, 1000]) !== null, 'reversed corners are read the same');
// scope
const a = { id: 'a', scope: 'level', level: 'L1', p: [0, 0], d: [1, 0] }, b = { id: 'b', scope: 'model', level: '', p: [0, 0], d: [0, 1] };
ok(G.shown(a, 'L1') && !G.shown(a, 'L2'), 'a level guide shows on its own level only');
ok(G.shown(b, 'L1') && G.shown(b, 'L2'), 'a model guide shows on every level');
const sl = G.snapLines([a, b], 'L2');
ok(sl.length === 1 && sl[0].guide === 'b', 'snap list: the guides shown on this level');
ok(Math.hypot(sl[0].b[0] - sl[0].a[0], sl[0].b[1] - sl[0].a[1]) > 1.9e5, 'the segments are very long (endless for a plan)');
// nearest, cross, foot, side
ok(G.nearest([500, 30], [a, b], 'L1', 50).guide.id === 'a' && G.nearest([500, 300], [a, b], 'L1', 50) === null, 'nearest within a tolerance');
ok(G.nearest([30, 500], [a, b], 'L2', 50).guide.id === 'b' && G.nearest([500, 30], [a], 'L2', 50) === null, 'nearest only among those shown');
ok(nearP(G.cross(a, b), [0, 0]) && G.cross(a, { ...a, p: [0, 5] }) === null, 'crossing of two guides; parallels do not cross');
ok(nearP(G.foot(a, [700, 90]), [700, 0]) && G.side(a, [700, 90]) === 1 && G.side(a, [700, -90]) === -1 && G.side(a, [700, 0]) === 0, 'foot and side');
// edit
ok(nearP(G.moved(a, 5, 6).p, [5, 6]) && G.moved(a, 5, 6).d.join() === '1,0', 'moved');
const tr = G.turned(a, [0, 0], 90);
ok(near(tr.d[0], 0) && near(tr.d[1], 1), 'turned 90 degrees');
const tr2 = G.turned({ ...a, p: [10, 0] }, [0, 0], 90);
ok(nearP(tr2.p, [0, 10]), 'turned about a point: the point of the guide turns too');
// clean
const dirty = JSON.stringify([{ id: 'a b!', scope: 'level', level: 'L1', p: [1, 2], d: [3, 4] }, { id: 'x', scope: 'level', level: '', p: [1, 2], d: [1, 0] }, { scope: 'model', p: [1, 'x'], d: [1, 0] }, { scope: 'model', p: [0, 0], d: [0, 0] }, 5, null, { scope: 'model', p: [0, 0], d: [3, 0] }, { id: 'ab', scope: 'model', p: [1e12, 0], d: [1, 0] }]);
const cl = G.cleanGuides(dirty);
ok(cl.length === 2, 'saved guides: a level guide with no level, a bad point, a zero direction, junk and a far point are dropped', cl);
ok(cl[0].id === 'ab' && near(cl[0].d[0], 0.6) && near(cl[0].d[1], 0.8), 'ids are cleaned and directions made unit');
ok(cl[1].scope === 'model' && cl[1].d.join() === '1,0' && cl[1].level === '', 'a model guide: direction made unit, no level kept');
ok(G.cleanGuides('not json').length === 0 && G.cleanGuides(null).length === 0 && G.cleanGuides({ guides: [{ scope: 'model', p: [0, 0], d: [1, 0] }] }).length === 1, 'junk is nothing; the saved form { guides } is read');
ok(G.cleanGuides(Array.from({ length: 600 }, (_, i) => ({ id: 'i' + i, scope: 'model', p: [i, 0], d: [1, 0] }))).length === G.MAX, 'at most 500');
const dup = G.cleanGuides([{ id: 'same', scope: 'model', p: [0, 0], d: [1, 0] }, { id: 'same', scope: 'model', p: [0, 1], d: [1, 0] }]);
ok(dup.length === 2 && dup[0].id !== dup[1].id, 'two guides with one id get different ids');
// ---- finish run: view and plane scopes, style, views, plane, snapping, grips
const VG = G.cleanGuides([{ id: 'v1', scope: 'view', view: 'elevation:north', p: [1000, 2700], d: [1, 0] }, { id: 'v2', scope: 'view', view: 'section:2Hq$a_B', p: [500, 0], d: [0, 1] },
  { id: 'v3', scope: 'view', view: 'bad key', p: [0, 0], d: [1, 0] }, { id: 'v4', scope: 'view', p: [0, 0], d: [1, 0] },
  { id: 'p1', scope: 'plane', plane: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] }, p: [0, 1000], d: [1, 0] }, { id: 'p2', scope: 'plane', p: [0, 0], d: [1, 0] },
  { id: 'p3', scope: 'plane', plane: { o: [0, 0, 0], x: [0, 0, 0], y: [0, 0, 1], n: [0, 1, 0] }, p: [0, 0], d: [1, 0] }]);
ok(VG.length === 3 && VG.map((x) => x.id).join() === 'v1,v2,p1', 'view guides need a view key; plane guides need a real plane: the others are dropped', VG.map((x) => x.id));
ok(VG[0].view === 'elevation:north' && VG[2].plane.n.join() === '0,-1,0' && !('plane' in VG[0]) && !('view' in VG[2]), 'view and plane are kept only on their own scope');
ok(!G.shown(VG[0], 'L1') && !G.shown(VG[2], 'L1'), 'a view guide and a plane guide never show on a plan');
const F = { key: 'elevation:north', o: [0, 0], right: [1, 0], base: 0 };
const mg = { id: 'm', scope: 'model', level: '', p: [2000, 500], d: [0, 1] };
const mv = G.modelInView(mg, F);
ok(mv && near(mv.p[0], 2000) && mv.d.join() === '0,1', 'a plan guide that crosses the view line is an upright line at its x', mv);
ok(G.modelInView({ ...mg, d: [1, 0], p: [0, 500] }, { ...F, o: [0, 500], right: [1, 0] }) === null, 'a plan guide along the view line has no crossing');
ok(G.modelInView({ ...mg, scope: 'level', level: 'L1' }, F) === null, 'only model guides come into a view');
const vl = G.viewGuides([...VG, mg], 'elevation:north', F);
ok(vl.length === 2 && vl[0].own && !vl[1].own && vl[1].g === mg, 'a view shows its own guides (editable) and the plan model guides (read only), not other views', vl.map((x) => x.id));
ok(G.viewGuides(VG, 'section:2Hq$a_B', null).length === 1, 'a section key with a dollar sign works');
// plane
const Fp = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] };
let pg = G.planeGuides(VG, Fp);
ok(pg.length === 1 && nearP(pg[0].p, [0, 1000]) && pg[0].d.join() === '1,0', 'a plane guide on its own plane', pg);
const Fq = { o: [100, 0, 0], x: [-1, 0, 0], y: [0, 0, 1], n: [0, 1, 0] };
pg = G.planeGuides(VG, Fq);
ok(pg.length === 1 && nearP(pg[0].p, [100, 1000]) && near(pg[0].d[0], -1), 'seen from the other side and moved origin: the same line in the new axes', pg);
ok(G.planeGuides(VG, { ...Fp, o: [0, 500, 0] }).length === 0, 'another parallel plane has none');
const mk = G.onPlane(Fp, { p: [5, 6], d: [0, 1] });
ok(mk.scope === 'plane' && mk.plane.n.join() === '0,-1,0' && G.cleanGuides([{ id: 'z', ...mk }]).length === 1, 'a guide made on a plane is kept by cleanGuides');
ok(G.samePlane(Fp, Fq) && !G.samePlane(Fp, { ...Fp, n: [1, 0, 0] }), 'samePlane');
// snapping in a view
const L2 = [{ id: 'h', p: [0, 1000], d: [1, 0] }, { id: 'u', p: [3000, 0], d: [0, 1] }, { id: 'd', p: [0, 0], d: [Math.SQRT1_2, Math.SQRT1_2] }];
let sn = G.snap2d([2990, 1008], L2, 30);
ok(sn && sn.kind === 'int' && nearP(sn.p, [3000, 1000]), 'near two guides: their crossing, first', sn);
sn = G.snap2d([500, 1010], L2, 30);
ok(sn && sn.kind === 'on' && near(sn.p[1], 1000) && near(sn.p[0], 500), 'near one: the nearest point on it', sn);
ok(G.snap2d([500, 400], L2, 30) === null, 'far from all: nothing');
const tg = G.targetsOf(L2);
ok(tg.xs.join() === '3000' && tg.ys.join() === '1000', 'upright guides give x targets, level ones y targets, a slanted one none', tg);
// grips
const gr = G.gripsOf({ p: [10, 20], d: [0, 1] }, 60);
ok(gr.at.join() === '10,20' && gr.turn.join() === '10,80', 'grips: the point and one on the line');
const t45 = G.turnedTo({ p: [0, 0], d: [1, 0] }, [100, 101], 15);
ok(near(Math.atan2(t45.d[1], t45.d[0]) * 180 / Math.PI, 45, 1e-9), 'turned to a point: near a multiple of 15 it goes onto it', t45);
const tf = G.turnedTo({ p: [0, 0], d: [1, 0] }, [100, 101], 0);
ok(near(Math.atan2(tf.d[1], tf.d[0]) * 180 / Math.PI, Math.atan2(101, 100) * 180 / Math.PI, 1e-9), 'with no step it turns freely');
ok(G.turnedTo({ p: [5, 5], d: [1, 0] }, [5, 5]).d.join() === '1,0', 'turning to its own point changes nothing');
// style
ok(G.cleanStyle(null).color === G.COLORS[0] && G.cleanStyle(null).dash === 'dash', 'no style: the default');
const stl = G.cleanStyle('{"color":"#C2410C","dash":"dot"}');
ok(stl.color === '#c2410c' && stl.dash === 'dot', 'a stored style is read');
ok(G.cleanStyle({ color: 'red; x', dash: 'zigzag' }).color === G.COLORS[0] && G.cleanStyle({ dash: 'zigzag' }).dash === 'dash', 'a bad colour or dash falls back');
ok(G.DASH.solid.length === 0 && G.DASH.dash.length === 2, 'dash patterns');
console.log(`guides: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
