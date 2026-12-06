#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-reverse-normal.mjs: cc-nurbs 'surface.reverseNormal' (0.13 ORS4.37, session model-13): the same surface with its other side in
 * front. Normals are negated at the same point of space, the area and the shape do not change, a trim follows (same area),
 * a face of a solid is refused, doing it twice gives the first surface back to 15 digits, and the session's argument mapping knows it.
 *   node tools/nurbs/test-reverse-normal.mjs
 */
import * as N from '../../lib/nurbs/index.js';
import { argsFor } from '../../lib/nurbs-ui/session.js';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
let doc = N.doc.newDoc();
const run = (id, a) => { const r = N.tools.run(doc, id, a); doc = r.doc; return r; };
const c1 = run('curve.points', { points: [[0, 0, 0], [500, 0, 200], [1000, 0, 0]] }).ids[0], c2 = run('curve.points', { points: [[0, 1000, 0], [500, 1000, -200], [1000, 1000, 0]] }).ids[0];
const sid = run('surface.loft', { curves: [c1, c2] }).ids[0];
const S0 = N.doc.item(doc, sid).surface, S = N.surface;
ok(argsFor('surface.reverseNormal', [{ id: sid }]).surface === sid, 'the session maps the picked surface to the command argument');
ok(N.tools.COMMANDS['surface.reverseNormal'].needs[0].kind === 'surface', 'one surface is needed');
const a0 = S.area(S0);
run('surface.reverseNormal', { surface: sid });
const S1 = N.doc.item(doc, sid).surface;
// the same point of space: S1(u, v) = S0(ua + ub - u, v), and the normal there is the opposite
const [ua, ub] = S.domainU(S0);
let worstP = 0, worstN = 0;
for (const [u, v] of [[0, 0], [0.13, 0.9], [0.5, 0.5], [0.77, 0.2], [1, 1]]) {
  const p1 = S.point(S1, u, v), p0 = S.point(S0, ua + ub - u, v);
  worstP = Math.max(worstP, Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]));
  const n1 = S.normal(S1, u, v), n0 = S.normal(S0, ua + ub - u, v);
  worstN = Math.max(worstN, Math.hypot(n1[0] + n0[0], n1[1] + n0[1], n1[2] + n0[2]));
}
ok(worstP < 1e-12, 'every sampled point is the same point of space (worst ' + worstP + ' mm)');
ok(worstN < 1e-14, 'every normal there is the opposite (worst ' + worstN + ')');
ok(near(S.area(S1), a0, 1e-9), 'the area is the same', S.area(S1) + ' vs ' + a0);
run('surface.reverseNormal', { surface: sid });
const S2 = N.doc.item(doc, sid).surface;
let worst2 = 0;
for (const [u, v] of [[0.2, 0.3], [0.6, 0.9], [0.99, 0.01]]) { const a = S.point(S2, u, v), b = S.point(S0, u, v); worst2 = Math.max(worst2, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
ok(worst2 < 1e-12, 'twice gives the first surface back (worst ' + worst2 + ' mm)');
// a trimmed surface: the hole follows, the shown area is the same
run('surface.trimCircle', { surface: sid, u: 0.3, v: 0.5, r: 0.15, hole: true });
const T0 = N.trim.area(N.doc.item(doc, sid).surface, N.doc.item(doc, sid).trim);
const hole0 = N.trim.contains(N.doc.item(doc, sid).surface, N.doc.item(doc, sid).trim, 0.3, 0.5);
run('surface.reverseNormal', { surface: sid });
const it = N.doc.item(doc, sid), T1 = N.trim.area(it.surface, it.trim);
ok(near(T1, T0, 5e-6), 'trimmed: the shown area is the same within 5e-6 (the cut mesh is rebuilt mirrored)', T1 + ' vs ' + T0);
ok(hole0 === false && N.trim.contains(it.surface, it.trim, ua + ub - 0.3, 0.5) === false && N.trim.contains(it.surface, it.trim, 0.3, 0.5) === true, 'trimmed: the hole moved with the surface (it is at the mirrored u now)');
// a face of a solid is refused
let d2 = N.doc.newDoc();
const bx = N.tools.run(d2, 'solid.box', { corner: [0, 0, 0], size: [10, 10, 10] }); d2 = bx.doc;
let code = null; try { N.tools.run(d2, 'surface.reverseNormal', { surface: bx.ids[0] }); } catch (e) { code = e.code; }
ok(code === 'nurbs.err.reverse_solid', 'a face of a solid is refused with its own message', String(code));
let code2 = null; try { N.tools.run(doc, 'surface.reverseNormal', { surface: c1 }); } catch (e) { code2 = e.code; }
ok(code2 !== null, 'a curve is refused', String(code2));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
