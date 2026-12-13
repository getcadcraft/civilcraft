#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-net.mjs: cc-nurbs control net (0.14 MW.349): controlNet, checkNet, removeSpareKnots and the three commands.
 *   node tools/nurbs/test-net.mjs
 */
import * as N from '../../lib/nurbs/index.js';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const S = N.surface, A = N.analysis, T = N.tools, C = N.curve;
const grid = (n, m, f, deg = 3) => ({
  degU: deg, degV: deg, knotsU: N.basis.clampedUniform(n, deg), knotsV: N.basis.clampedUniform(m, deg),
  cvs: Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => f(i, j))), w: null,
});
const flat = grid(6, 5, (i, j) => [i * 10, j * 10, 0]);

// net of a known bicubic patch
const bi = grid(4, 4, (i, j) => [i, j, (i * j) % 3]);
const net = A.controlNet(bi);
ok(net.degreeU === 3 && net.degreeV === 3 && net.countU === 4 && net.countV === 4 && net.points.length === 16, 'bicubic counts');
ok(net.knotsU.length === 8, 'knots');
const p = net.points.find((q) => q.i === 2 && q.j === 3);
ok(p.x === 2 && p.y === 3 && p.z === 0 && p.w === 1, 'a point', JSON.stringify(p));

// flat: no creases, nothing doubled, no spare knots
let r = A.checkNet(flat, { tol: 1e-6 });
ok(r.creases.length === 0 && r.doubled.length === 0 && r.poles.length === 0, 'flat is clean', JSON.stringify(r));

// a displaced row
const bent = grid(7, 5, (i, j) => [i * 10, j * 10, i === 3 ? 8 : 0]);
r = A.checkNet(bent, { tol: 1e-6 });
ok(r.creases.length === 1 && r.creases[0].dir === 'u' && r.creases[0].index === 3, 'displaced row found', JSON.stringify(r.creases));

// doubled point
const dbl = grid(5, 5, (i, j) => [i * 10, j * 10, 0]); dbl.cvs[2][3] = dbl.cvs[2][2].slice();
r = A.checkNet(dbl, { tol: 1e-3 });
ok(r.doubled.length === 1 && r.doubled[0].a.i === 2 && r.doubled[0].a.j === 2 && r.doubled[0].b.j === 3, 'doubled found', JSON.stringify(r.doubled));

// a pole is not a fault
const pole = grid(5, 5, (i, j) => (i === 0 ? [0, 0, 0] : [i * 10, j * 10, 0]));
r = A.checkNet(pole, { tol: 1e-3 });
ok(r.doubled.length === 0 && r.poles.length === 1 && r.poles[0].edge === 'u0', 'pole', JSON.stringify(r));

// a knot inserted on purpose is spare and goes, back to the original within 1e-9
const base = grid(5, 5, (i, j) => [i * 10, j * 10, Math.sin(i + j) * 5]);
let ins = S.insertKnot(S.insertKnot(base, 'u', 0.37, 1), 'v', 0.61, 1);
ins = S.insertKnot(ins, 'u', 0.8, 1);
r = A.checkNet(ins, { tol: 1e-9 });
ok(r.spareKnots.length === 3, 'three spare knots', JSON.stringify(r.spareKnots));
const rm = A.removeSpareKnots(ins, { tol: 1e-9 });
ok(rm.removed.length === 3 && rm.surface.cvs.length === 5 && rm.surface.cvs[0].length === 5, 'all three removed', rm.removed.length);
ok(rm.maxMovement < 1e-9 && A.maxMovement(base, rm.surface) < 1e-9, 'back to the original', rm.maxMovement);
// the original's own knots are needed: none spare
ok(A.checkNet(base, { tol: 1e-9 }).spareKnots.length === 0, 'no spare knot in a clean patch');

// rational: a knot inserted in a rational surface also goes
const rat = { ...base, w: base.cvs.map((row, i) => row.map((_, j) => 1 + 0.2 * ((i + j) % 3))) };
const rins = S.insertKnot(rat, 'v', 0.5, 1);
const rrm = A.removeSpareKnots(rins, { tol: 1e-9 });
ok(rrm.removed.length === 1 && rrm.maxMovement < 1e-9, 'rational knot removed', JSON.stringify(rrm.removed));

// commands: the doc is not changed by the reads; removal is one step
let doc = N.doc.newDoc();
const add = N.doc.add(doc, 'surface', ins, { name: 'S' }); doc = add.doc;
const before = JSON.stringify(doc);
const tn = T.run(doc, 'surface.net', { surface: add.id });
ok(tn.report.net.points.length === ins.cvs.length * ins.cvs[0].length && JSON.stringify(tn.doc) === before, 'surface.net');
const tc = T.run(doc, 'surface.net_check', { surface: add.id, tol: 1e-9 });
ok(tc.report.netCheck.spareKnots.length === 3, 'surface.net_check');
const tr = T.run(doc, 'surface.remove_spare_knots', { surface: add.id, tol: 1e-9 });
ok(tr.report.spareKnots.removed === 3 && tr.report.spareKnots.maxMovement < 1e-9 && JSON.stringify(doc) === before, 'surface.remove_spare_knots');
ok(N.doc.item(tr.doc, add.id).surface.knotsU.length === base.knotsU.length, 'knots restored in the doc');
let code = null; try { T.run(doc, 'surface.net_check', { surface: add.id, tol: 0 }); } catch (e) { code = e.code; }
ok(code === 'nurbs.err.net_option', 'bad option', code);

console.log('test-net: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
