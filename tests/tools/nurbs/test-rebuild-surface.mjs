#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-rebuild-surface.mjs — MW.1035: Rebuild surface by spans or control points, kept only within a tolerance.
 *  node tools/nurbs/test-rebuild-surface.mjs */
import * as S from '../../lib/nurbs/surface.js';
import * as V from '../../lib/nurbs/vec.js';
import * as K from '../../lib/nurbs/construct.js';
import * as Dc from '../../lib/nurbs/doc.js';
import * as T from '../../lib/nurbs/tools.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const code = (f) => { try { f(); return ''; } catch (e) { return e.code || String(e); } };
const wave = (n, z0, a) => Array.from({ length: n }, (_, i) => [i * 100 / (n - 1), a * Math.sin(i * 0.7) * 10 + a * 2 * Math.cos(i * 0.3), z0]);
function loftDoc(nc = 24, nz = 5) {
  let d = Dc.newDoc();
  for (let k = 0; k < nz; k++) d = T.run(d, 'curve.points', { points: wave(nc, k * 15, 1 + 0.3 * k), degree: 3 }).doc;
  const r = T.run(d, 'surface.loft', { curves: d.items.map((i) => i.id) });
  return { doc: r.doc, id: r.ids[0], s: Dc.item(r.doc, r.ids[0]).surface };
}
const L = loftDoc(), s = L.s;
const brute = (a, b, n = 200) => { let m = 0; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) m = Math.max(m, V.dist(S.point(a, i / n, j / n), S.point(b, i / n, j / n))); return m; };
const s01 = S.reparam(s);

// 2: by spans: points = spans + degree; the report names both sizes; distance within the tolerance
let r = T.run(L.doc, 'surface.rebuild', { surface: L.id, by: 'spans', nu: 6, nv: 4, du: 3, dv: 3, tol: 0 });
let rp = r.report.rebuildSurface, ns = Dc.item(r.doc, L.id).surface;
ok(rp.nu === 9 && rp.nv === 7 && ns.cvs.length === 9 && ns.cvs[0].length === 7 && rp.spansU === 6 && rp.spansV === 4, 'spans 6 x 4 degree 3 gives 9 x 7 control points');
ok(rp.was.nu === s.cvs.length && rp.was.nv === s.cvs[0].length && rp.tol === null && rp.deviation > 0, 'report holds the old size and a distance, no tolerance');
ok(r.report.deviation === rp.deviation, 'report.deviation kept for old readers');
const dev64 = rp.deviation;
r = T.run(L.doc, 'surface.rebuild', { surface: L.id, by: 'spans', nu: 6, nv: 4, tol: Math.ceil(dev64 * 1.5 * 1e6) / 1e6 });
ok(r.report.rebuildSurface.tol > 0 && r.report.rebuildSurface.deviation <= r.report.rebuildSurface.tol, 'a tolerance that fits: rebuilt');
// refusal leaves the document identical
const before = JSON.stringify(L.doc);
let e; try { T.run(L.doc, 'surface.rebuild', { surface: L.id, by: 'spans', nu: 1, nv: 1, tol: 1e-4 }); } catch (x) { e = x; }
ok(e && e.code === 'nurbs.err.rebuild_surface_tol' && e.vars && e.vars.mm > 1e-4 && e.vars.tol === 1e-4, 'refused with both numbers');
ok(JSON.stringify(L.doc) === before, 'the document is untouched by a refusal');
// measure never under brute force 200 x 200 (three fixtures)
const fixtures = [[L.s, 6, 4], [loftDoc(10, 3).s, 3, 2], [loftDoc(30, 6).s, 8, 5]];
for (const [f, a, b] of fixtures) {
  const q = K.rebuildSurface(f, { by: 'spans', nu: a, nv: b });
  const bf = brute(S.reparam(f), q.surface);
  ok(q.report.rebuildSurface.deviation >= bf - 1e-9, `measure ${q.report.rebuildSurface.deviation} not under brute force ${bf}`);
}
// 3: fewest within a tolerance
const cnt = (t) => { const q = K.rebuildSurface(s, { method: 'tolerance', tol: t }); return [q.surface.cvs.length * q.surface.cvs[0].length, q.report.rebuildSurface.deviation]; };
const [c05, d05] = cnt(0.05), [c5, d5] = cnt(0.5);
ok(d05 <= 0.05 && d5 <= 0.5 && c5 <= c05, `fewest within tolerance: ${c05} pts at ${d05}, ${c5} pts at ${d5}`);
ok(code(() => K.rebuildSurface(s, { method: 'tolerance', tol: 0 })) === 'nurbs.err.rebuild_surface_tolerance', 'tolerance method needs tol > 0');
// 4: old call unchanged
const old = K.rebuild(s, 8, 8, 3, 3).surface, nw = Dc.item(T.run(L.doc, 'surface.rebuild', { surface: L.id, nu: 8, nv: 8, du: 3, dv: 3 }).doc, L.id).surface;
ok(JSON.stringify(old.cvs) === JSON.stringify(nw.cvs) && JSON.stringify(old.knotsU) === JSON.stringify(nw.knotsU), 'four old options give exactly the old surface');
const nw2 = Dc.item(T.run(L.doc, 'surface.rebuild', { surface: L.id, method: 'count', by: 'points', nu: 8, nv: 8, tol: 0 }).doc, L.id).surface;
ok(JSON.stringify(old.cvs) === JSON.stringify(nw2.cvs), 'points 8 x 8 with every new option at its default: same control points');
// 5: flat rectangle 1 x 1 spans degree 1
const flat = S.fromHGrid(1, 1, [0, 0, 1, 1], [0, 0, 1, 1], [[[0, 0, 0, 1], [0, 30, 0, 1]], [[40, 0, 0, 1], [40, 30, 0, 1]]]);
{
  const q = K.rebuildSurface(flat, { by: 'spans', nu: 1, nv: 1, du: 1, dv: 1, tol: 1e-9 });
  ok(q.report.rebuildSurface.deviation < 1e-9 && q.surface.cvs.length === 2, 'flat rectangle at 1 x 1 spans degree 1: distance 0, accepted');
}
// 6: degree 5 with 2 spans = 7; degree 3 with 3 points refused
ok(K.rebuildSurface(s, { by: 'spans', nu: 2, nv: 2, du: 5, dv: 5 }).surface.cvs.length === 7, 'degree 5, 2 spans: 7 control points');
ok(code(() => T.run(L.doc, 'surface.rebuild', { surface: L.id, by: 'points', nu: 3, nv: 3, du: 3, dv: 3, tol: 0, method: 'count' })) === 'nurbs.err.rebuild_surface_points', 'degree 3 with 3 points refused');
// 7: trimmed (domain 0..1): trim kept
const tr = T.run(L.doc, 'surface.trimCircle', { surface: L.id, u: 0.5, v: 0.5, r: 0.2, hole: true });
const tr2 = T.run(tr.doc, 'surface.rebuild', { surface: L.id, by: 'spans', nu: 6, nv: 4, tol: 0 });
ok(JSON.stringify(Dc.item(tr2.doc, L.id).trim) === JSON.stringify(Dc.item(tr.doc, L.id).trim) && Dc.item(tr2.doc, L.id).trim, 'a trimmed surface keeps its trim after a rebuild');
console.log(`rebuild-surface: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
