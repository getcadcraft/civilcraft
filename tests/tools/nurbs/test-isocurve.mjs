#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-isocurve.mjs: cc-nurbs 'surface.isocurve' (0.13 MW.118): a curve of a surface at a typed share of its domain, kept as a curve.
 * Pins: "along u" gives a curve that RUNS in u (v fixed); points lie on the surface to 1e-9; a known line and a known circle;
 * count/ends shares; both; bad at / count / dir throw; the doc passed in is unchanged; trimmed flag; the session maps the surface.
 *   node tools/nurbs/test-isocurve.mjs
 */
import * as N from '../../lib/nurbs/index.js';
import { argsFor } from '../../lib/nurbs-ui/session.js';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const S = N.surface, C = N.curve, T = N.tools;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const throws = (f) => { try { f(); } catch (e) { return e.code || 'other'; } return null; };
let doc = N.doc.newDoc();
const run = (id, a) => { const r = T.run(doc, id, a); doc = r.doc; return r; };

// plane patch: loft of two straight lines (known answers)
const c1 = run('curve.points', { points: [[0, 0, 0], [100, 0, 0]], degree: 1 }).ids[0], c2 = run('curve.points', { points: [[0, 50, 0], [100, 50, 0]], degree: 1 }).ids[0];
const sid = run('surface.ruled', { curves: [c1, c2] }).ids[0];
const s = N.doc.item(doc, sid).surface;
const [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
const before = JSON.stringify(doc);

// one curve, both directions: on the surface, and the direction pinned
for (const dir of ['u', 'v']) {
  const r = T.run(doc, 'surface.isocurve', { surface: sid, dir, at: 0.3 });
  const c = N.doc.item(r.doc, r.ids[0]).curve;
  let worst = 0;
  for (let k = 0; k <= 10; k++) {
    const f = k / 10;
    const p = C.point(c, c.knots[0] + (c.knots[c.knots.length - 1] - c.knots[0]) * f);
    const q = dir === 'u' ? S.point(s, ua + (ub - ua) * f, va + (vb - va) * 0.3) : S.point(s, ua + (ub - ua) * 0.3, va + (vb - va) * f);
    worst = Math.max(worst, dist(p, q));
  }
  ok(worst < 1e-9, 'along ' + dir + ': points lie on the surface at the typed place, running in ' + dir, 'worst ' + worst);
  ok(r.report.isocurve.count === 1 && r.report.isocurve.trimmed === false && r.ids.length === 1, 'one curve, report says one, not trimmed (' + dir + ')');
  ok(N.doc.item(r.doc, r.ids[0]).kind === 'curve', 'a free curve item');
}
// plane: along u at 0.3 is the straight line y = 15 from x = 0 to 100 (or reversed in the parametrisation of the loft)
{
  const rr0 = T.run(doc, 'surface.isocurve', { surface: sid, dir: 'u', at: 0.3 }), c = N.doc.item(rr0.doc, rr0.ids[0]).curve;
  const a = C.point(c, c.knots[0]), b = C.point(c, c.knots[c.knots.length - 1]);
  ok(near(a[1], b[1]) && Math.abs(a[1] - 15) < 1e-9 && Math.abs(Math.abs(a[0] - b[0]) - 100) < 1e-9 && Math.abs(a[2]) < 1e-9, 'plane: a straight line at y = 15, 100 long', JSON.stringify([a, b]));
  function near(x, y) { return Math.abs(x - y) < 1e-9; }
}
ok(JSON.stringify(doc) === before, 'the doc passed in is unchanged');

// count and ends
{
  const xs = (r) => r.ids.map((id) => { const c = N.doc.item(r.doc, id).curve; return C.point(c, c.knots[0]); });
  const r5 = T.run(doc, 'surface.isocurve', { surface: sid, dir: 'u', count: 5, ends: false });
  ok(r5.ids.length === 5, 'five curves, edges off');
  const ys = xs(r5).map((p) => p[1]).sort((a, b) => a - b);
  ok(ys.every((y, i) => Math.abs(y - 50 * (i + 1) / 6) < 1e-9), 'shares i/(count+1)', ys.join(','));
  const e5 = T.run(doc, 'surface.isocurve', { surface: sid, dir: 'u', count: 5, ends: true });
  const ye = xs(e5).map((p) => p[1]).sort((a, b) => a - b);
  ok(ye.every((y, i) => Math.abs(y - 12.5 * i) < 1e-9), 'edges on: shares i/(count-1), first and last on the edges', ye.join(','));
  ok(T.run(doc, 'surface.isocurve', { surface: sid, dir: 'both', count: 3 }).ids.length === 6, 'both, three: six curves');
  ok(T.run(doc, 'surface.isocurve', { surface: sid, dir: 'u', at: 1 }).ids.length === 1 && T.run(doc, 'surface.isocurve', { surface: sid, dir: 'v', at: 0 }).ids.length === 1, 'at 0 and at 1 are allowed');
}
// errors
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, at: 1.5 })) === 'nurbs.err.iso_at', 'at 1.5 refused');
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, at: -0.1 })) === 'nurbs.err.iso_at', 'at -0.1 refused');
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, at: NaN })) === 'nurbs.err.iso_at', 'at NaN refused');
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, at: '0.5' })) === 'nurbs.err.iso_at', 'at as text refused');
for (const count of [0, 65, 2.5, NaN]) ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, count })) === 'nurbs.err.iso_count', 'count ' + count + ' refused');
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: sid, dir: 'w' })) === 'nurbs.err.iso_dir', 'bad direction refused');
ok(throws(() => T.run(doc, 'surface.isocurve', { surface: c1 })) === 'nurbs.err.no_item', 'a curve is not a surface');
ok(T.run(doc, 'surface.isocurve', { surface: sid, count: 64 }).ids.length === 64, 'count 64 allowed');

// cylinder: revolve a line around z: the curve that runs round it is a circle of radius 20; the other direction is a line of the height
{
  let d2 = N.doc.newDoc();
  const l = T.run(d2, 'curve.points', { points: [[20, 0, 0], [20, 0, 50]], degree: 1 }); d2 = l.doc;
  const cy = T.run(d2, 'surface.revolve', { curves: [l.ids[0]], origin: [0, 0, 0], axis: [0, 0, 1], angle: 360 }); d2 = cy.doc;
  const cs = N.doc.item(d2, cy.ids[0]).surface, [pa, pb] = S.domainU(cs), [qa, qb] = S.domainV(cs);
  // which parameter goes round? the one along which the radius stays 20 and z stays fixed
  const p0 = S.point(cs, pa, qa), pu = S.point(cs, pb, qa), roundU = Math.abs(pu[2] - p0[2]) < 1e-9;
  const around = roundU ? 'u' : 'v', up = roundU ? 'v' : 'u';
  const rc = T.run(d2, 'surface.isocurve', { surface: cy.ids[0], dir: around, at: 0.4 }), cc = N.doc.item(rc.doc, rc.ids[0]).curve;
  let worst = 0, zs = [];
  for (let k = 0; k <= 40; k++) { const p = C.point(cc, cc.knots[0] + (cc.knots[cc.knots.length - 1] - cc.knots[0]) * k / 40); worst = Math.max(worst, Math.abs(Math.hypot(p[0], p[1]) - 20)); zs.push(p[2]); }
  ok(worst < 1e-9, 'cylinder: the curve round it is a circle of radius 20', 'worst ' + worst);
  ok(Math.max(...zs) - Math.min(...zs) < 1e-9 && Math.abs(zs[0] - 20) < 1e-9, 'at 0.4 of the height 50 it sits at z = 20', zs[0]);
  const rl = T.run(d2, 'surface.isocurve', { surface: cy.ids[0], dir: up, at: 0.25 }), lc = N.doc.item(rl.doc, rl.ids[0]).curve;
  const a = C.point(lc, lc.knots[0]), b = C.point(lc, lc.knots[lc.knots.length - 1]);
  ok(Math.abs(dist(a, b) - 50) < 1e-9 && Math.abs(Math.hypot(a[0], a[1]) - 20) < 1e-9, 'cylinder: the other way is a line of the height');
}

// trimmed flag, and a face of a solid is allowed (the solid does not change)
{
  const tr = run('surface.trimRect', { surface: sid, u0: 0.2, u1: 0.8, v0: 0.2, v1: 0.8 });
  const r = T.run(doc, 'surface.isocurve', { surface: sid, at: 0.1 });
  ok(r.report.isocurve.trimmed === true && r.ids.length === 1, 'trimmed surface: curve made, trimmed true');
  const c = N.doc.item(r.doc, r.ids[0]).curve;
  ok(Math.abs(C.point(c, c.knots[0])[1] - 5) < 1e-9 || Math.abs(C.point(c, c.knots[0])[0] - 10) < 1e-9, 'over the whole surface under the trim (the 0.1 place is outside the kept part)');
  let d3 = N.doc.newDoc(); const bx = N.solid.box(d3, { corner: [0, 0, 0], size: [10, 10, 10] }); d3 = bx.doc;
  const face = N.solid.solid(d3, bx.id).faces[0], snap = JSON.stringify(d3.solids || null);
  const rr = T.run(d3, 'surface.isocurve', { surface: face, at: 0.5 });
  ok(rr.ids.length === 1 && JSON.stringify(rr.doc.solids || null) === snap, 'a face of a solid is allowed; the solid is unchanged');
}
ok(argsFor('surface.isocurve', [{ id: sid }], { dir: 'u' }).surface === sid, 'the session maps the picked surface');
ok(T.COMMANDS['surface.isocurve'].needs[0].kind === 'surface', 'one surface is needed');

console.log(`test-isocurve: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
