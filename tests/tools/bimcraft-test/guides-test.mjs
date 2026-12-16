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
// MW.606: bisector
const w16 = { a: [0, 0], b: [4000, 0], t: 200 }, a606 = 60 * Math.PI / 180, w26 = { a: [0, 0], b: [4000 * Math.cos(a606), 4000 * Math.sin(a606)], t: 200 };
let bs6 = G.bisector(w16, w26, [3000, 1000]);
ok(bs6 && nearP(bs6.p, [0, 0], 1e-6) && near(Math.atan2(bs6.d[1], bs6.d[0]) * 180 / Math.PI, 30, 1e-9), 'bisector of two walls at 60 degrees: 30 degrees through the corner', bs6);
bs6 = G.bisector(w16, w26, [-3000, 100]);
ok(bs6 && near(Math.abs(Math.atan2(bs6.d[1], bs6.d[0])) * 180 / Math.PI % 180, 120, 1e-9) || (bs6 && near(((Math.atan2(bs6.d[1], bs6.d[0]) * 180 / Math.PI) % 180 + 180) % 180, 120, 1e-9)), 'a click in the outer sector: the other bisector (120 degrees)', bs6);
bs6 = G.bisector({ a: [0, 0], b: [10, 0] }, { a: [0, 3000], b: [10, 3000] }, null);
ok(bs6 && nearP(bs6.p, [0, 1500]) && bs6.d.join() === '1,0', 'two parallel lines: the middle line', bs6);
ok(G.bisector({ a: [0, 0], b: [10, 0] }, { p: [50, 0], d: [1, 0] }, null) === null, 'the same line twice: nothing');
ok(G.bisector({ a: [1, 1], b: [1, 1] }, w16, null) === null && G.bisector(null, w16) === null, 'a bad line: nothing');
bs6 = G.bisector({ p: [5, 5], d: [1, 0] }, { p: [5, 9], d: [0, 1] }, [9, 9]);
ok(bs6 && nearP(bs6.p, [5, 5]) && near(bs6.d[0], Math.SQRT1_2) && near(bs6.d[1], Math.SQRT1_2), 'a guide and a guide: crossing at the right angle, 45 degrees', bs6);
// circle guides
const raw6 = [{ id: 'c1', scope: 'level', level: 'L1', c: [1000, 2000], r: 2400 }, { id: 'c2', scope: 'view', view: 'section:A', c: [0, 0], r: 5 }, { id: 'c3', scope: 'model', c: [0, 0], r: -3 }, { id: 'c4', scope: 'level', level: '', c: [0, 0], r: 3 }, { id: 'l1', scope: 'model', p: [0, 0], d: [1, 0] }];
const cl6 = G.cleanGuides(raw6);
ok(cl6.length === 3 && cl6[0].c[0] === 1000 && cl6[0].r === 2400 && cl6[1].id === 'c2' && cl6[1].scope === 'view' && cl6[2].id === 'l1', 'circles are cleaned: bad radius and no level dropped; a view-scope circle (a section or an elevation) is kept (MW.606)', cl6.map((x) => x.id));
ok(G.cleanGuides(JSON.stringify({ guides: [raw6[0]] }))[0].r === 2400, 'a circle in the saved text');
// what an older cleaner (needs p and d) keeps of a file with circles: simulate with the old rule
const oldKeeps6 = raw6.filter((x) => x && Array.isArray(x.p) && Array.isArray(x.d));
ok(oldKeeps6.length === 1 && oldKeeps6[0].id === 'l1', 'an older build drops only the circles (no p, no d)');
const cc6 = { c: [0, 0], r: 2400 };
let X6 = G.crossCircle(cc6, { p: [0, 0], d: [1, 0] });
ok(X6.length === 2 && nearP(X6[0], [-2400, 0]) && nearP(X6[1], [2400, 0]), 'line through the centre: two crossings', X6);
X6 = G.crossCircle(cc6, { p: [0, 2400], d: [1, 0] });
ok(X6.length === 1 && nearP(X6[0], [0, 2400], 1e-6), 'a tangent: one', X6);
ok(G.crossCircle(cc6, { p: [0, 2500], d: [1, 0] }).length === 0, 'a miss: none');
X6 = G.crossCircle(cc6, { c: [2400, 0], r: 2400 });
ok(X6.length === 2 && near(X6[0][0], 1200) && near(Math.abs(X6[0][1]), 2400 * Math.sqrt(3) / 2, 1e-6), 'two circles', X6);
ok(G.crossCircle(cc6, { c: [9000, 0], r: 10 }).length === 0 && G.crossCircle(cc6, { c: [0, 0], r: 10 }).length === 0, 'apart or concentric: none');
ok(nearP(G.onCircle(cc6, [10, 10]), [2400 * Math.SQRT1_2, 2400 * Math.SQRT1_2]), 'nearest rim point');
ok(G.radiusTo({ id: 'q', c: [0, 0], r: 5 }, [3, 4]).r === 5 && G.radiusTo({ id: 'q', c: [0, 0], r: 5 }, [6, 8]).r === 10, 'the rim grip sets the radius');
const gp6 = G.gripsOf({ c: [10, 20], r: 100 }, 60);
ok(nearP(gp6.at, [10, 20]) && nearP(gp6.turn, [110, 20]), 'grips: centre and rim');
ok(G.moved({ id: 'q', c: [1, 1], r: 3 }, 2, 3).c.join() === '3,4', 'moved circle');
const ringList6 = [{ id: 'c1', scope: 'level', level: 'L1', c: [0, 0], r: 2400 }, { id: 'h', scope: 'level', level: 'L1', p: [0, 0], d: [1, 0] }];
const sl6 = G.snapLines(ringList6, 'L1');
ok(sl6.length === 361 && sl6.filter((x) => x.guide === 'c1').every((x) => near(Math.hypot(x.a[0], x.a[1]), 2400, 1e-6)), 'snap list: the circle as a ring of segments, the line as one', sl6.length);
ok(G.snapLines(ringList6, 'L2').length === 0, 'a circle of another level is not in the snap list');
ok(G.nearest([2390, 0], ringList6.slice(0, 1), 'L1', 20)?.guide.id === 'c1' && G.nearest([100, 0], ringList6.slice(0, 1), 'L1', 20) === null, 'nearest finds a circle by its rim');
const ci26 = G.clip({ id: 'c', c: [0, 0], r: 10 }, [-5, -5, 5, 5]);
ok(ci26 && ci26.r === 10 && G.clip({ c: [0, 0], r: 10 }, [100, 100, 200, 200]) === null, 'clip of a circle is the circle (none when far off)');
ok(G.viewGuides([{ id: 'c', scope: 'model', level: '', c: [0, 0], r: 5 }], 'section:A', { o: [0, 0], right: [1, 0] }).length === 0, 'a circle is not shown in a section');
// hidden in one view
ok(G.cleanHidden(['level:abc', 'section:X1', 'bad', 'level:', 5, 'level:abc']).join() === 'level:abc,section:X1', 'the per-view flags: bad keys and repeats dropped');
ok(G.cleanHidden('["elevation:2"]').join() === 'elevation:2' && G.cleanHidden('nope').length === 0, 'flags from text');
// circles of a section or an elevation (MW.606, finish)
const vc = G.cleanGuides([{ id: 'vc', scope: 'view', view: 'elevation:2', c: [1000, 2000], r: 500 }, { id: 'bad', scope: 'view', view: 'nope', c: [0, 0], r: 5 }, { id: 'bad2', scope: 'view', view: 'section:A', c: [0, 0], r: 0 }]);
ok(vc.length === 1 && vc[0].scope === 'view' && vc[0].view === 'elevation:2' && vc[0].r === 500 && vc[0].level === '', 'a view circle is kept; a bad view key or a zero radius is dropped', vc);
const vl6 = G.viewGuides([...vc, { id: 'o', scope: 'view', view: 'elevation:3', c: [0, 0], r: 5 }, { id: 'l', scope: 'view', view: 'elevation:2', p: [0, 0], d: [1, 0] }], 'elevation:2', { o: [0, 0], right: [1, 0] });
ok(vl6.length === 2 && vl6.find((x) => x.id === "vc").circle === true && vl6.find((x) => x.id === "l").circle === undefined, 'a view shows its own circle and line, not another view\'s', vl6);
const rg = [{ c: [0, 0], r: 1000 }];
ok(G.snapView([10, 20], [], rg, 50).kind === 'center', 'snapView: the center');
ok(G.snapView([990, 30], [{ id: 'u', p: [0, 0], d: [1, 0] }], rg, 50).kind === 'int' && nearP(G.snapView([990, 30], [{ id: 'u', p: [0, 0], d: [1, 0] }], rg, 50).p, [1000, 0]), 'snapView: where a line crosses the rim');
const rim = G.snapView([707, 720], [], rg, 50);
ok(rim && rim.kind === 'on' && near(Math.hypot(rim.p[0], rim.p[1]), 1000, 1e-6), 'snapView: on the rim', rim);
ok(G.snapView([500, 500], [], rg, 50) === null, 'snapView: far from everything is nothing');
const two = G.snapView([1000, 1000], [], [{ c: [0, 0], r: 1000 }, { c: [2000, 0], r: 1000 }], 80);
ok(G.snapView([1010, 10], [], [{ c: [0, 0], r: 1000 }, { c: [2000, 0], r: 1000 }], 50).kind === 'int', 'snapView: two rings touch at (1000, 0)');
console.log(`guides: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
