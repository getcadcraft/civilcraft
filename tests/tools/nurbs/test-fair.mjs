#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fair.mjs: cc-nurbs 'surface.fair' (0.15 ORS4.37, churn model-civil): a surface smoothed within a tolerance, with the measured
 * roughness before and after. A wavy sheet gets smoother and stays within the tolerance (measured independently here), the edges do
 * not move, a plane and a tolerance of nothing change nothing, a face of a solid is refused, and the session maps its picks.
 *   node tools/nurbs/test-fair.mjs
 */
import * as N from '../../lib/nurbs/index.js';
import { argsFor } from '../../lib/nurbs-ui/session.js';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const S = N.surface, AN = N.analysis;
// a 9 x 9 net on a gentle dome with a little deterministic noise
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5;
const net = (noise) => ({ degU: 3, degV: 3, knotsU: [0, 0, 0, 0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1, 1, 1, 1], knotsV: [0, 0, 0, 0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1, 1, 1, 1], w: null,
  cvs: Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => [i * 100, j * 100, 50 * Math.sin(i / 8 * Math.PI) * Math.sin(j / 8 * Math.PI) + (i % 8 && j % 8 ? noise * rnd() : 0)])) });
const rough = net(8);
const r = AN.fairSurface(rough, { tol: 2, passes: 40 });
ok(r.report.after < r.report.before, 'roughness falls', r.report.before + ' -> ' + r.report.after);
ok(r.report.reduced > 0.2, 'by a good share (' + (r.report.reduced * 100).toFixed(1) + ' %)');
ok(r.report.moved <= 2 + 1e-9, 'moved at most the tolerance (report ' + r.report.moved + ')');
// independent check of the distance: same parameters, dense grid
const a = S.reparam(rough), b = S.reparam(r.surface);
let worst = 0;
for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) worst = Math.max(worst, Math.hypot(...S.point(a, i / 60, j / 60).map((x, k) => x - S.point(b, i / 60, j / 60)[k])));
ok(worst <= 2 + 1e-6, 'an independent grid agrees: worst ' + worst.toFixed(4) + ' mm');
ok(Math.abs(AN.roughness(rough) - r.report.before) < 1e-9 && Math.abs(AN.roughness(r.surface) - r.report.after) < 1e-9, 'the report numbers are the roughness of the two surfaces');
let edge = 0; const n = 9;
for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i === 0 || j === 0 || i === n - 1 || j === n - 1) edge = Math.max(edge, Math.hypot(...rough.cvs[i][j].map((x, k) => x - r.surface.cvs[i][j][k])));
ok(edge === 0, 'the edge control points did not move');
ok(r.surface.knotsU.join() === rough.knotsU.join() && r.surface.degU === 3, 'degree and knots are kept');
// a looser tolerance gets at least as smooth; a tighter one moves less
const loose = AN.fairSurface(rough, { tol: 6 }).report, tight = AN.fairSurface(rough, { tol: 0.5 }).report;
ok(loose.after <= r.report.after + 1e-9 && tight.moved <= 0.5 + 1e-9 && tight.after >= r.report.after - 1e-9, 'looser = smoother, tighter = moves less', loose.after + ' ' + r.report.after + ' ' + tight.after);
ok(tight.stopped === 'tolerance', 'a tight tolerance says it stopped on the tolerance', tight.stopped);
const few = AN.fairSurface(rough, { tol: 50, passes: 2 }).report;
ok(few.passes === 2 && few.stopped === 'passes', 'the pass limit is kept and said');
// a plane: nothing to gain
const flat = { ...net(0), cvs: net(0).cvs.map((row) => row.map((p) => [p[0], p[1], 0])) };
const f = AN.fairSurface(flat, { tol: 1 });
ok(f.report.passes === 0 && f.report.moved === 0 && f.report.stopped === 'converged', 'a plane stays as it is');
// the command through the document, one undo step is the host's; the doc keeps the id
let doc = N.doc.newDoc();
const add = N.doc.add(doc, 'surface', rough, { name: 'Wavy' }); doc = add.doc;
const run = N.tools.run(doc, 'surface.fair', { surface: add.id, tol: 2, passes: 40 });
ok(run.report.fair && run.report.fair.after < run.report.fair.before, 'the command reports before and after');
ok(N.doc.item(run.doc, add.id).surface.cvs[4][4][2] !== rough.cvs[4][4][2], 'the surface in the document is the faired one');
ok(N.doc.item(doc, add.id).surface.cvs[4][4][2] === rough.cvs[4][4][2], 'the old document is not changed');
ok(argsFor('surface.fair', [{ id: add.id }]).surface === add.id, 'the session maps the picked surface');
ok(N.tools.COMMANDS['surface.fair'].needs[0].kind === 'surface', 'one surface is needed');
// refusals
const throws = (fn) => { try { fn(); return null; } catch (e) { return e.key || e.code || e.message; } };
ok(/fair_tol/.test(throws(() => AN.fairSurface(rough, { tol: 0 })) || ''), 'tolerance 0 refused');
ok(/fair_passes/.test(throws(() => AN.fairSurface(rough, { passes: 0 })) || ''), 'passes 0 refused');
ok(/fair_small/.test(throws(() => AN.fairSurface({ ...rough, degU: 1, degV: 1, knotsU: [0, 0, 1, 1], knotsV: [0, 0, 1, 1], cvs: [[[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]]] })) || ''), 'a 2 by 2 net refused');
// a face of a solid is refused
let d2 = N.doc.newDoc();
const bx = N.tools.run(d2, 'solid.box', { corner: [0, 0, 0], size: [10, 10, 10] }); d2 = bx.doc;
let code = null; try { N.tools.run(d2, 'surface.fair', { surface: bx.ids[0], tol: 1, passes: 5 }); } catch (e) { code = e.code; }
ok(code === 'nurbs.err.fair_solid', 'a face of a solid is refused', String(code));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
