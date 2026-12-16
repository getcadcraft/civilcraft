#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-poles.mjs — cc-nurbs MW.772: moving picked control points along u, v, n, x, y, z (tools.js surface.movePoles) and the panel
 * session's picks and Undo. Numbers are checked against closed forms (the Bernstein weights of a flat bicubic).
 *
 *   node tools/nurbs/test-poles.mjs [--verbose]
 */
import * as N from '../../lib/nurbs/index.js';
import { Session } from '../../lib/nurbs-ui/session.js';
import { NURBS_KEYS } from './lang.mjs';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const near = (a, b, e = 1e-12) => Math.abs(a - b) <= e;
const vec = (a, b, e = 1e-12) => a.every((x, i) => near(x, b[i], e));
const code = (f) => { try { f(); return null; } catch (e) { return e && e.code ? e.code : String(e); } };
const run = (doc, args) => N.tools.run(doc, 'surface.movePoles', args);

// a flat bicubic 4 x 4 net, 30 x 30 mm, u along X and v along Y
const flat = { degU: 3, degV: 3, knotsU: [0, 0, 0, 0, 1, 1, 1, 1], knotsV: [0, 0, 0, 0, 1, 1, 1, 1], cvs: [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => [10 * i, 10 * j, 0])), w: null };
const made = N.doc.add(N.doc.newDoc(), 'surface', flat, { name: 'Flat' });
const doc = made.doc, id = made.id;
const net = (d) => N.doc.item(d, id).surface.cvs;

{
  const before = JSON.stringify(doc);
  const r = run(doc, { surface: id, poles: [[1, 1]], dir: 'n', distance: 10 });
  ok(vec(net(r.doc)[1][1], [10, 10, 10]), 'n: a middle pole of a flat surface goes to z = 10', String(net(r.doc)[1][1]));
  ok(JSON.stringify(doc) === before, 'the set before is unchanged (Undo returns it exactly)');
  // the largest Bernstein product of the pole (1, 1) is (4/9)² at u = v = 1/3
  ok(near(r.report.poles.max, 10 * 16 / 81, 1e-9), 'the surface moved at most 10 * 16/81', String(r.report.poles.max));
  ok(r.report.poles.moved === 1 && net(r.doc)[2][2][2] === 0, 'only the picked pole moved');
}
{
  const u = run(doc, { surface: id, poles: [[1, 1]], dir: 'u', distance: 4 }), v = run(doc, { surface: id, poles: [[1, 1]], dir: 'v', distance: -4 });
  ok(vec(net(u.doc)[1][1], [14, 10, 0]) && vec(net(v.doc)[1][1], [10, 6, 0]), 'u and v follow the net');
  ok(vec(net(run(doc, { surface: id, poles: [[3, 0]], dir: 'u', distance: 2 }).doc)[3][0], [32, 0, 0]), 'u at the last row: from the one neighbour');
  ok(vec(net(run(doc, { surface: id, poles: [[1, 1]], dir: 'z', distance: 3 }).doc)[1][1], [10, 10, 3]), 'z');
}
{
  // two neighbours picked: the directions are read before either moves
  const bent = run(doc, { surface: id, poles: [[1, 1]], dir: 'n', distance: 10 }).doc;
  const two = net(run(bent, { surface: id, poles: [[1, 1], [2, 1]], dir: 'u', distance: 1 }).doc);
  const d11 = [20 - 0, 0, 0 - 0], d21 = [30 - 10, 0, 0 - 10];
  const unit = (d) => d.map((x) => x / Math.hypot(...d));
  ok(vec(two[1][1], [10 + unit(d11)[0], 10, 10], 1e-12), 'first of two: direction from the net as it was');
  ok(vec(two[2][1], [20 + unit(d21)[0], 10, unit(d21)[2]], 1e-12), 'second of two: direction from the net as it was');
}
{
  // weights stay; a trim stays
  const w = flat.cvs.map((row) => row.map(() => 1)); w[1][1] = 2;
  const a = N.doc.add(N.doc.newDoc(), 'surface', { ...flat, w }, { name: 'R' });
  const t = N.tools.run(a.doc, 'surface.trimCircle', { surface: a.id, u: 0.5, v: 0.5, r: 0.2, hole: true }).doc;
  const r = N.doc.item(run(t, { surface: a.id, poles: [[1, 1]], dir: 'n', distance: 5 }).doc, a.id);
  ok(r.surface.w[1][1] === 2 && r.surface.cvs[1][1][2] === 5, 'the weight is unchanged');
  ok(JSON.stringify(r.trim) === JSON.stringify(N.doc.item(t, a.id).trim) && r.trim.holes.length === 1, 'the hole is kept (it lives in u, v)');
}
{
  // a cone: the whole first row is the tip
  const cone = { degU: 1, degV: 1, knotsU: [0, 0, 1, 1], knotsV: [0, 0, 0.5, 1, 1], cvs: [[[0, 0, 10], [0, 0, 10], [0, 0, 10]], [[5, 0, 0], [0, 5, 0], [-5, 0, 0]]], w: null };
  const c = N.doc.add(N.doc.newDoc(), 'surface', cone, { name: 'C' });
  const r = run(c.doc, { surface: c.id, poles: [[0, 1]], dir: 'z', distance: 2 }), k = N.doc.item(r.doc, c.id).surface.cvs;
  ok(k[0].every((p) => vec(p, [0, 0, 12])) && r.report.poles.moved === 3, 'poles that coincide move together');
  const v = N.doc.item(run(c.doc, { surface: c.id, poles: [[0, 0]], dir: 'n', distance: 1 }).doc, c.id).surface.cvs;
  ok(v[0].every((p) => vec(p, v[0][0])), 'along N the tip stays one point');
  ok(code(() => run(c.doc, { surface: c.id, poles: [[0, 0]], dir: 'v', distance: 1 })) === 'nurbs.err.pole_dir', 'no v direction along a collapsed row: said');
}
{
  const box = N.tools.run(N.doc.newDoc(), 'solid.box', { size: [10, 10, 10] });
  ok(code(() => run(box.doc, { surface: box.ids[0], poles: [[0, 0]], dir: 'x', distance: 1 })) === 'nurbs.err.pole_solid', 'a face of a solid is refused');
  ok(code(() => run(doc, { surface: id, poles: [], dir: 'x', distance: 1 })) === 'nurbs.err.pole_none', 'nothing picked');
  ok(code(() => run(doc, { surface: id, poles: [[4, 0]], dir: 'x', distance: 1 })) === 'nurbs.err.pole_bad', 'no such pole');
  ok(code(() => run(doc, { surface: id, poles: [[0, 0]], dir: 'x', distance: NaN })) === 'nurbs.err.pole_value', 'not a number');
  for (const k of ['cmd.move_poles', 'err.pole_none', 'err.pole_bad', 'err.pole_value', 'err.pole_dir', 'err.pole_solid']) ok(!!NURBS_KEYS['nurbs.' + k], 'words: nurbs.' + k);
}
{
  const S = new Session(N, { doc });
  S.pickPole(id, 1, 1); S.pickPole(id, 2, 2, true);
  ok(S.poles.list.length === 2, 'Shift adds a pick');
  S.pickPole(id, 2, 2, true);
  ok(S.poles.list.length === 1, 'Shift on a picked point drops it');
  const before = JSON.stringify(S.doc);
  ok(S.movePoles('n', 10, 'Move').ok && net(S.doc)[1][1][2] === 10, 'the session moves the pick');
  S.undo();
  ok(JSON.stringify(S.doc) === before && !S.canUndo, 'one Undo step, back exactly');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
