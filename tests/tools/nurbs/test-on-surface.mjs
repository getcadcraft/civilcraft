#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-on-surface.mjs — 0.15 MW.755: a curve drawn on a surface (lib/nurbs/onsurface.js) and its offset along the surface. Distances are
 * measured: to the surface; on a cylinder and a plane against the unrolled (flat) geometry, where the offset distance is exact.
 *
 *   node tools/nurbs/test-on-surface.mjs
 */
import * as N from '../../lib/nurbs/index.js';
import * as V from '../../lib/nurbs/vec.js';
import { Session } from '../../lib/nurbs-ui/session.js';

const C = N.curve, S = N.surface, ON = N.onSurface;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const throwsCode = (fn, code, m) => { try { fn(); ok(false, m, 'nothing thrown'); } catch (e) { ok(e.code === code, m, e.code || e.message); } };
const samples = (c, n = 400) => { const [a, b] = C.domain(c); return Array.from({ length: n + 1 }, (_, i) => C.point(c, a + (b - a) * i / n)); };
const offSurface = (s, c) => Math.max(...samples(c, 300).map((p) => S.closestPoint(s, p).d));
const ends = (c) => C.endsOf(c);

// a free-form loft, a flat rectangle 100 × 60, a cylinder R30 (half and whole), a ball
const spline = (z, k) => N.fit.interpolate([[0, 0, z], [20, k, z], [40, -k, z], [60, 0, z]], 3);
const loft = N.construct.ruled(spline(0, 6), spline(40, -8)).surface;
const flat = N.construct.ruled(C.line([0, 0, 0], [100, 0, 0]), C.line([0, 60, 0], [100, 60, 0])).surface;
const half = N.construct.revolve(C.line([30, 0, 0], [30, 0, 80]), [0, 0, 0], [0, 0, 1], Math.PI).surface;
const whole = N.construct.revolve(C.line([30, 0, 0], [30, 0, 80]), [0, 0, 0], [0, 0, 1], 2 * Math.PI).surface;
const ball = N.construct.revolve(C.arc([0, 0, 0], [0, 0, -1], [1, 0, 0], 25, 0, Math.PI), [0, 0, 0], [0, 0, 1], 2 * Math.PI).surface;

// ---- the curve lies on the surface, through the places clicked
for (const [name, s] of [['loft', loft], ['cylinder', half], ['ball', ball]]) {
  const uv = [[0.2, 0.3], [0.45, 0.7], [0.7, 0.35], [0.8, 0.65]].map(([a, b]) => { const u = S.domainU(s), v = S.domainV(s); return [u[0] + a * (u[1] - u[0]) * (name === 'ball' ? 0.5 : 1), v[0] + b * (v[1] - v[0])]; });
  const r = ON.fitOnSurface(s, uv, { tol: 0.01 });
  const d = offSurface(s, r.curve);
  ok(d <= 0.01 && r.deviation <= 0.01, name + ': curve within 0.01 of the surface', d);
  ok(uv.every((q) => C.closestParam(r.curve, S.point(s, q[0], q[1])).d <= 0.01), name + ': passes through every place clicked');
  const fine = ON.fitOnSurface(s, uv, { tol: 0.0001 });
  ok(offSurface(s, fine.curve) <= 0.0001, name + ': a tighter tolerance is held', offSurface(s, fine.curve));
  const loop = ON.fitOnSurface(s, uv, { tol: 0.01, closed: true });
  const e = ends(loop.curve);
  ok(V.dist(e.start, e.end) < 1e-9 && offSurface(s, loop.curve) <= 0.01, name + ': a closed curve closes and stays on');
  const [a, b] = C.domain(loop.curve);
  ok(V.dot(V.norm(C.derivs(loop.curve, a, 1)[1]), V.norm(C.derivs(loop.curve, b, 1)[1])) > 0.99999, name + ': closed curve has no corner at its first point');
}
// a path that would swing past an edge is eased in, and still goes through every point
{
  const uv = [[0.02, 0.1], [0.001, 0.5], [0.02, 0.9], [0.9, 0.95], [0.999, 0.5]];
  const r = ON.fitOnSurface(flat, uv, { tol: 0.01 });
  ok(samples(r.curve, 600).every((p) => p[0] >= -0.011 && p[0] <= 100.011 && p[1] >= -0.011 && p[1] <= 60.011), 'near the edge: the curve stays inside the surface');
}

// ---- end matching
{
  const u = S.domainU(half), v = S.domainV(half), at = (a, b) => [u[0] + a * (u[1] - u[0]), v[0] + b * (v[1] - v[0])];
  const first = ON.fitOnSurface(half, [at(0.2, 0.2), at(0.3, 0.4), at(0.4, 0.45)], { tol: 0.001 }).curve;
  for (const [side, to] of [['start', 'end'], ['end', 'start'], ['start', 'start'], ['end', 'end']]) {
    const clicks = side === 'start' ? [at(0.55, 0.6), at(0.7, 0.7)] : [at(0.55, 0.6), at(0.7, 0.3)];
    for (const cont of ['G0', 'G1']) {
      const r = ON.fitOnSurface(half, clicks, { tol: 0.001, [side]: { curve: first, end: to, cont } });
      const mine = ends(r.curve)[side], theirs = ends(first)[to];
      ok(V.dist(mine, theirs) < 1e-3, `match ${side} to ${to} ${cont}: same place`, V.dist(mine, theirs));
      if (cont !== 'G1') continue;
      const [a, b] = C.domain(r.curve), [c, d] = C.domain(first);
      const t1 = V.norm(C.derivs(r.curve, side === 'start' ? a : b, 1)[1]), t2 = V.norm(C.derivs(first, to === 'start' ? c : d, 1)[1]);
      const want = (side === 'start') === (to === 'end') ? 1 : -1;
      const ang = Math.acos(Math.min(1, V.dot(t1, t2) * want)) * 180 / Math.PI;
      ok(ang < 0.2, `match ${side} to ${to} G1: same direction`, ang);
    }
  }
  const away = C.line(S.point(half, ...at(0.5, 0.5)), [200, 200, 200]);
  throwsCode(() => ON.fitOnSurface(half, [at(0.1, 0.1), at(0.2, 0.2)], { start: { curve: away, end: 'start', cont: 'G1' } }), 'nurbs.err.onsurf_tangent', 'a curve leaving the surface cannot be matched in direction');
  throwsCode(() => ON.fitOnSurface(half, [at(0.1, 0.1), at(0.2, 0.2)], { start: { curve: away, end: 'end', cont: 'G0' } }), 'nurbs.err.onsurf_off', 'an end off the surface is refused');
}

// ---- MW.810: position, tangent and curvature
{
  const curvAt = (c, end) => { const [a, b] = C.domain(c); return C.curvatureVector(c, end === 'start' ? a : b); };
  const bent = (mine, theirs) => V.dist(mine, theirs) / V.len(theirs);
  let worst = 0;
  for (const [name, s] of [['loft', loft], ['cylinder', half], ['ball', ball], ['plane', flat]]) {
    const u = S.domainU(s), v = S.domainV(s), half2 = name === 'ball' ? 0.5 : 1, at = (a, b) => [u[0] + a * (u[1] - u[0]) * half2, v[0] + b * (v[1] - v[0])];
    for (const tol of [0.01, 0.0001]) {
      const first = ON.fitOnSurface(s, [at(0.2, 0.25), at(0.3, 0.5), at(0.45, 0.45)], { tol }).curve;
      for (const [side, to] of [['start', 'end'], ['end', 'start'], ['start', 'start'], ['end', 'end']]) {
        const clicks = side === 'start' ? [at(0.6, 0.6), at(0.75, 0.7)] : [at(0.6, 0.6), at(0.75, 0.3)];
        const m = { curve: first, end: to, cont: 'G2' };
        const r = ON.fitOnSurface(s, clicks, { tol, [side]: m });
        const mine = curvAt(r.curve, side), theirs = curvAt(first, to), rel = V.len(theirs) * 100 > 1e-4 ? bent(mine, theirs) : V.len(mine);
        worst = Math.max(worst, rel);
        ok(rel < 0.01, `${name} ${tol} ${side} to ${to} G2: curvature within 1 %`, rel);
        ok(V.dist(ends(r.curve)[side], ends(first)[to]) < 1e-3 && offSurface(s, r.curve) <= tol, `${name} ${tol} ${side} to ${to} G2: same place, stays on`, offSurface(s, r.curve));
        ok(r.joints?.length === 1 && r.joints[0].side === side && r.joints[0].percent < 1, `${name} G2: the joint is reported`, JSON.stringify(r.joints));
      }
      const g1 = ON.fitOnSurface(s, [at(0.6, 0.6), at(0.75, 0.7)], { tol, start: { curve: first, end: 'end', cont: 'G1' } });
      ok(!g1.joints, `${name}: no joint report without a curvature match`);
    }
    // both ends at once, only two places (one stretch carries both)
    const one = ON.fitOnSurface(s, [at(0.1, 0.2), at(0.2, 0.4), at(0.3, 0.45)], { tol: 0.001 }).curve;
    const two = ON.fitOnSurface(s, [at(0.7, 0.5), at(0.8, 0.3), at(0.9, 0.35)], { tol: 0.001 }).curve;
    const b = ON.fitOnSurface(s, [at(0.3, 0.45), at(0.7, 0.5)], { tol: 0.001, start: { curve: one, end: 'end', cont: 'G2' }, end: { curve: two, end: 'start', cont: 'G2' } });
    const near = (x, y) => (V.len(y) > 1e-5 ? bent(x, y) < 0.01 : V.dist(x, y) < 1e-5);
    ok(b.joints.length === 2 && near(curvAt(b.curve, 'start'), curvAt(one, 'end')) && near(curvAt(b.curve, 'end'), curvAt(two, 'start')) && offSurface(s, b.curve) <= 0.001, name + ': both ends matched at once', JSON.stringify(b.joints));
  }
  console.log('  G2: worst curvature difference ' + (100 * worst).toFixed(4) + ' %');
  // a curve the surface cannot follow: straight across a round wall, or bending out of a flat one
  // tangent to the half cylinder at 45°, but straight where the wall bends with radius 30
  const u = S.domainU(half), v = S.domainV(half), r45 = 30 * Math.SQRT1_2, p = [r45, r45, 40];
  const across = C.line([r45 + 10, r45 - 10, 40], p);
  const q = S.closestPoint(half, p);
  const go = (cont) => {
    for (const hh of [0.3, 0.7]) { try { return ON.fitOnSurface(half, [[q.u, q.v], [u[0] + hh * (u[1] - u[0]), v[0] + 0.6 * (v[1] - v[0])]], { start: { curve: across, end: 'end', cont } }); } catch (e) { if (e.code !== 'nurbs.err.onsurf_runs_off' || hh === 0.7) throw e; } }
  };
  ok(go('G1').length > 0, 'the line is matched in direction');
  throwsCode(() => go('G2'), 'nurbs.err.onsurf_curv', 'a straight line across a round wall cannot be matched in curvature');
  const lifting = C.arc([20, 30, 20], [0, 0, -1], [1, 0, 0], 20, 0, 1);   // starts on the flat at (20, 30, 0) and curls up out of it
  const up = C.endsOf(lifting).start;
  ok(Math.abs(up[2]) < 1e-9, 'the test arc starts on the flat', up.join());
  throwsCode(() => ON.fitOnSurface(flat, [ON.uvAt(flat, up), [0.8, 0.8]], { start: { curve: lifting, end: 'start', cont: 'G2' } }), 'nurbs.err.onsurf_curv', 'an arc curling out of a flat face is refused');
  const inPlane = C.arc([20, 30, 0], [1, 0, 0], [0, 1, 0], 20, 0, 1);   // the same circle lying in the face
  const ip = ON.fitOnSurface(flat, [[0.2, 0.9], [0.1, 0.95]], { start: { curve: inPlane, end: 'end', cont: 'G2' } });
  ok(Math.abs(V.len(curvAt(ip.curve, 'start')) - 1 / 20) < 0.0005, 'a circle lying in the face is followed: radius 20', V.len(curvAt(ip.curve, 'start')));
  // the record keeps the condition: move a point, save and reopen, undo
  let d = N.doc.newDoc();
  const x = N.doc.add(d, 'surface', loft, { name: 'Loft' }); d = x.doc;
  const a = N.tools.run(d, 'curve.onSurface', { surface: x.id, uv: [[0.1, 0.2], [0.2, 0.5], [0.35, 0.5]] }); d = a.doc;
  const sess = new Session(N, { doc: d });
  sess.start('curve.onSurface');
  sess.setOnSurface({ surface: x.id }, [[0.6, 0.6], [0.8, 0.7]], [S.point(loft, 0.6, 0.6), S.point(loft, 0.8, 0.7)]);
  sess.setOption('startTo', a.ids[0] + '.end');
  ok(!sess.setOption('startMatch', 'G2'), 'session: the third choice is accepted');
  const r = sess.run('Curve on surface');
  ok(r.ok && r.report.onSurface.joints.length === 1, 'session: made with a curvature match', JSON.stringify(r.error));
  const id = r.ids[0], before = JSON.stringify(N.doc.item(sess.doc, id));
  const m = sess.moveOnPoint(id, N.doc.item(sess.doc, id).on.uv.length - 1, [0.85, 0.5]);
  const moved = N.doc.item(sess.doc, id), prior = N.doc.item(sess.doc, a.ids[0]);
  ok(m.ok && moved.on.startMatch === 'G2' && bent(curvAt(moved.curve, 'start'), curvAt(prior.curve, 'end')) < 0.01, 'a dragged point keeps the curvature match', JSON.stringify(m.error));
  ok(N.doc.item(N.doc.fromJSON(N.doc.toJSON(sess.doc)), id).on.startMatch === 'G2', 'saved and reopened: still a curvature match');
  sess.undo();
  ok(JSON.stringify(N.doc.item(sess.doc, id)) === before, 'undo gives the matched curve back');
  ok(ON.cleanOn({ surface: 's1', uv: [[0, 0], [1, 1]], startTo: 'c1.end', startMatch: 'G1' }).startMatch === 'G1', 'an older record reads as before');
}

// ---- offset along the surface: exact answers on the unrolled cylinder and the plane
const unroll = (p) => [30 * Math.atan2(p[1], p[0]), p[2]];
for (const [name, s, map] of [['plane', flat, (p) => [p[0], p[1]]], ['cylinder', half, unroll]]) {
  const u = S.domainU(s), v = S.domainV(s), at = (a, b) => [u[0] + a * (u[1] - u[0]), v[0] + b * (v[1] - v[0])];
  for (const closed of [false, true]) {
    const base = ON.fitOnSurface(s, [at(0.3, 0.3), at(0.7, 0.3), at(0.7, 0.7), at(0.3, 0.7)], { tol: 0.001, closed }).curve;
    for (const d of [5, -5]) {
      const r = ON.offsetOnSurface(s, base, d, { tol: 0.001 });
      const B = samples(base, 6000).map(map);
      const dist = (q) => Math.min(...B.slice(1).map((b, i) => { const a = B[i], x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y, t = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / l)) : 0; return Math.hypot(a[0] + t * x - q[0], a[1] + t * y - q[1]); }));
      const inner = samples(r.curve, 200).slice(closed ? 0 : 1, closed ? undefined : -1);
      const worst = Math.max(...inner.map((p) => Math.abs(dist(map(p)) - 5)));
      ok(worst < 0.005, `${name} ${closed ? 'closed' : 'open'} offset ${d}: 5 mm everywhere along the surface`, worst);
      ok(offSurface(s, r.curve) <= 0.001, `${name} offset ${d}: on the surface`);
    }
    // the side: positive is to the left of travel, seen from the front
    if (!closed) {
      const r = ON.offsetOnSurface(s, base, 2, { tol: 0.001 });
      const p = C.point(base, C.domain(base)[0]), q = C.point(r.curve, C.domain(r.curve)[0]), t = V.norm(C.derivs(base, C.domain(base)[0], 1)[1]);
      const uv = S.closestPoint(s, p);
      ok(V.dot(V.cross(S.normal(s, uv.u, uv.v), t), V.sub(q, p)) > 0, name + ': a positive distance goes left');
    }
  }
}

// ---- refusals
{
  const u = S.domainU(whole), v = S.domainV(whole);
  // the angle direction is whichever one closes on itself
  const T = ON.traits(whole), k = T.closedU ? 0 : 1, at = (a, h) => { const q = []; q[k] = (k ? v : u)[0] + a * ((k ? v : u)[1] - (k ? v : u)[0]); q[1 - k] = (k ? u : v)[0] + h * ((k ? u : v)[1] - (k ? u : v)[0]); return q; };
  ok(T.closedU !== T.closedV, 'whole cylinder: one direction closes');
  throwsCode(() => ON.fitOnSurface(whole, [at(0.05, 0.3), at(0.9, 0.5)]), 'nurbs.err.onsurf_seam', 'across the seam is refused');
  ok(offSurface(whole, ON.fitOnSurface(whole, [at(0.1, 0.3), at(0.5, 0.5), at(0.9, 0.4)]).curve) <= 0.01, 'the long way round on one side is fine');
  const B = ON.traits(ball);
  ok(B.poles.length === 2, 'ball has two poles', B.poles.length);
  const bu = S.domainU(ball), bv = S.domainV(ball), k2 = B.closedU ? 0 : 1, ang = [bu, bv][k2], lat = [bu, bv][1 - k2];
  const q = (a, h) => { const x = []; x[k2] = ang[0] + a * (ang[1] - ang[0]); x[1 - k2] = lat[0] + h * (lat[1] - lat[0]); return x; };
  throwsCode(() => ON.fitOnSurface(ball, [q(0.2, 0.5), q(0.3, 0)]), 'nurbs.err.onsurf_pole', 'a point on a pole is refused');
  throwsCode(() => ON.fitOnSurface(flat, [[0.2, 0.2], [0.2, 0.2]]), 'nurbs.err.onsurf_same', 'two points in one place are refused');
  const small = ON.fitOnSurface(flat, [[0.05, 0.1], [0.9, 0.1]]).curve;
  throwsCode(() => ON.offsetOnSurface(flat, small, -20), 'nurbs.err.onsurf_offset_off', 'an offset past the edge is refused');
  const tight = ON.fitOnSurface(flat, [[0.4, 0.4], [0.5, 0.4], [0.5, 0.5], [0.4, 0.5]], { closed: true }).curve;
  throwsCode(() => ON.offsetOnSurface(flat, tight, 9), 'nurbs.err.onsurf_offset_fold', 'an offset larger than the bends is refused');
}

// ---- the command, the session (one undo step per step), save and reopen, trim
{
  let d = N.doc.newDoc();
  const x = N.doc.add(d, 'surface', loft, { name: 'Loft' }); d = x.doc;
  const s = new Session(N, { doc: d });
  const uv = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];
  s.start('curve.onSurface');
  s.setOnSurface({ surface: x.id }, uv, uv.map((q) => S.point(loft, ...q)));
  s.setOption('closed', 'true');
  const r = s.run('Curve on surface');
  ok(r.ok && s.past.length === 1, 'session: the curve is one undo step', JSON.stringify(r.error));
  const id = r.ids[0];
  const m = s.moveOnPoint(id, 2, [0.8, 0.75]);
  ok(m.ok && s.past.length === 2, 'moving a point is one undo step', JSON.stringify(m.error));
  const moved = N.doc.item(s.doc, id);
  ok(moved.on.uv[2][0] === 0.8 && offSurface(loft, moved.curve) <= 0.01 && C.closestParam(moved.curve, S.point(loft, 0.8, 0.75)).d <= 0.01, 'moved point: on the surface, through the new place');
  const again = N.doc.fromJSON(N.doc.toJSON(s.doc));
  ok(JSON.stringify(N.doc.item(again, id)) === JSON.stringify(moved), 'saved and reopened: same curve, same points');
  s.start('curve.offsetSurface'); s.pick({ id });
  ok(s.picks.length === 2, 'offset: the curve brings its surface');
  s.setOption('distance', '3');
  const o = s.run('Offset');
  ok(o.ok && s.past.length === 3, 'offset is one undo step', JSON.stringify(o.error));
  s.start('surface.trimCurve'); s.pick({ id: x.id }); s.pick({ id: o.ids[0] });
  const tr = s.run('Trim');
  ok(tr.ok && N.doc.item(s.doc, x.id).trim, 'the offset curve trims the surface', JSON.stringify(tr.error));
  s.undo(); s.undo(); s.undo();
  ok(N.doc.item(s.doc, id).on.uv[2][0] === 0.7, 'undo gives the point back');
  s.undo();
  ok(!N.doc.item(s.doc, id), 'undo takes the curve out');
  const rep = N.doc.replace(again, id, C.line([0, 0, 0], [1, 0, 0]));
  ok(!N.doc.item(rep, id).on, 'a curve edited another way is no longer a curve on a surface');
  ok(N.onSurface.cleanOn({ surface: '../x', uv }) === null && !N.onSurface.cleanOn({ surface: 's1', uv: [[1, 'a'], [2, 3]] }).uv, 'a broken record in a file is dropped');
  // a part face handed over as a surface is added in the same step
  const f = N.tools.run(N.doc.newDoc(), 'curve.onSurface', { face: { surface: flat, name: 'Face 1' }, uv: [[0.2, 0.2], [0.8, 0.8]] });
  ok(f.doc.items.length === 2 && f.doc.items[0].kind === 'surface' && f.doc.items[1].on.surface === f.doc.items[0].id && f.report.onSurface.face, 'a face is added with the curve');
}

console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
