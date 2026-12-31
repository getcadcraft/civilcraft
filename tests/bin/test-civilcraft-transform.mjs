#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-transform.mjs — s-3133: transform-fit.js (Helmert, affine, polynomial least squares; every expected number
 * worked by hand), the tables of corners in plan-tables.js, and what the dialog says when it is done. No browser.
 *   node bin/test-civilcraft-transform.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/civilcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x === undefined ? '' : ' ' + JSON.stringify(x))); } };
const near = (a, b, e = 1e-8) => Math.abs(a - b) < e;
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { fitTransform, readPairs } = await mod('transform-fit.js');
const P = (s, d) => ({ s: { x: s[0], y: s[1] }, d: { x: d[0], y: d[1] } });

// exact Helmert: scale 2, quarter turn, shift (100, 200)
const ex = [P([0, 0], [100, 200]), P([10, 0], [100, 220]), P([10, 10], [80, 220]), P([0, 10], [80, 200])];
let f = fitTransform(ex);
ok(near(f.params.scale, 2) && near(f.params.rotation, Math.PI / 2) && near(f.params.tx, 100) && near(f.params.ty, 200) && near(f.rms, 0), 'Helmert exact', f.params);
ok(near(f.apply({ x: 5, y: 5 }).x, 90) && near(f.apply({ x: 5, y: 5 }).y, 210), 'Helmert applies');

// hand-worked noisy square: corners (±1, ±1), one easting off by 0.4
const sq = [P([-1, -1], [-0.6, -1]), P([1, -1], [1, -1]), P([1, 1], [1, 1]), P([-1, 1], [-1, 1])];
f = fitTransform(sq);   // a = 7.6/8 = 0.95, b = 0.4/8 = 0.05, shift dE = 0.1
ok(near(f.params.scale, Math.hypot(0.95, 0.05)) && near(f.params.rotation, Math.atan2(0.05, 0.95)), 'Helmert least squares a, b', f.params);
const want = [[0.2, 0], [-0.1, -0.1], [0, 0], [-0.1, 0.1]];
ok(f.residuals.every((r, i) => near(r.dx, want[i][0]) && near(r.dy, want[i][1])), 'Helmert residuals by hand', f.residuals);
ok(near(f.rms, Math.sqrt(0.08 / 4)) && f.redundancy === 4 && near(f.sigma0, Math.sqrt(0.08 / 4)), 'Helmert RMS and standard error', [f.rms, f.sigma0]);
f = fitTransform(sq, { method: 'affine' });   // e = 0.1, a = 0.9, c = -0.1
ok(near(f.params.tx, 0.1) && near(f.params.a, 0.9) && near(f.params.c, -0.1) && near(f.params.b, 0) && near(f.params.d, 1), 'affine by hand', f.params);
ok(f.residuals.every((r, i) => near(r.dx, [0.1, -0.1, 0.1, -0.1][i]) && near(r.dy, 0)) && near(f.rms, 0.1) && near(f.sigma0, Math.sqrt(0.04 / 2)), 'affine residuals by hand', f.residuals);
f = fitTransform(ex, { unit: true });
ok(near(f.params.scale, 1) && f.redundancy === 5 && near(f.rms, Math.sqrt(2 * 25 )), 'scale held: each corner is half a side-diagonal short', [f.rms, f.redundancy]);

// 2nd order on a 3 x 3 grid with the centre pushed 0.9 east: the quadratic keeps 5/9 of it, corners -1/9, edges 2/9
const grid = [];
for (const y of [-1, 0, 1]) for (const x of [-1, 0, 1]) grid.push(P([x, y], [x + (x === 0 && y === 0 ? 0.9 : 0), y]));
f = fitTransform(grid, { method: 'poly2' });
ok(f.residuals.every((r, i) => near(r.dx, i === 4 ? 0.4 : i % 2 ? -0.2 : 0.1) && near(r.dy, 0)), 'poly2 residuals by hand', f.residuals.map((r) => r.dx));
ok(f.redundancy === 6, 'poly2 redundancy');
// exact recovery with survey-size coordinates
const big = (x, y) => { const u = x - 500000, v = y - 4200000; return [600000 + 1.0001 * u - 0.002 * v + 2e-7 * u * u + 1e-9 * u * u * v, 100000 + 0.002 * u + v - 3e-7 * u * v]; };
const g = [];
for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) g.push(P([500000 + i * 100, 4200000 + j * 130], big(500000 + i * 100, 4200000 + j * 130)));
f = fitTransform(g, { method: 'poly3' });
const q = f.apply({ x: 500250, y: 4200170 });
ok(near(f.rms, 0, 1e-6) && near(q.x, big(500250, 4200170)[0], 1e-6) && near(q.y, big(500250, 4200170)[1], 1e-6), 'poly3 recovers a cubic in survey coordinates', f.rms);

ok(fitTransform(ex.slice(0, 2), { method: 'affine' }).error === 'few' && fitTransform(grid.slice(0, 5), { method: 'poly2' }).error === 'few', 'too few pairs');
ok(fitTransform([P([0, 0], [0, 0]), P([1, 1], [1, 1]), P([2, 2], [2, 2])], { method: 'affine' }).error === 'singular', 'control points on a line');
const at = (n) => ({ 101: { x: 1, y: 2 }, 201: { x: 3, y: 4 } })[n] || null;
const r = readPairs('101 201\n101, 5000, 3000\n# note\n10 20 30 40\n999 201\n1 2\n', at);
ok(r.pairs.length === 3 && r.pairs[1].d.x === 5000 && r.pairs[2].line === 4 && r.bad.join() === '5,6', 'pair lines', r);

// a table of an object's corners
const T = await mod('plan-tables.js');
const rec = T.cleanPlanTable({ id: 'tb1', kind: 'points', x: 0, y: 0, source: { mode: 'shape', shape: { kind: 'parcel', id: 'r1' } } });
ok(rec && rec.source.shape.id === 'r1', 'a corner table record is kept');
const data = T.tableData(rec, { state: { parcels: [{ id: 'r1', name: 'Lot 1', pts: [{ x: 1, y: 2 }, { x: 11, y: 2 }, { x: 11, y: 12 }] }] }, pointTable: null });
ok(data.rows.length === 3 && data.rows[1][0] === '2' && data.rows[1][1] === '2.000' && data.rows[1][2] === '11.000' && data.title === 'Coordinates: Lot 1', 'corners: number, northing, easting', data);
ok(T.tableData(rec, { state: {}, pointTable: null }).note.length > 0, 'a gone object is said');

// the dialog, pressed through a stand-in for the page (only what transform-fit-ui.js asks of an element): the status line names what moved
{
  const { createTransformFit } = await mod('transform-fit-ui.js');
  const { PointTable } = await mod('point-table.js');
  const el = (tag, attrs, ...kids) => {
    const e = { value: tag === 'select' ? kids[0].value : '', ...attrs, on: {}, append: (...k) => { kids.push(...k); }, replaceChildren: (...k) => { kids = k; }, remove() {}, focus() {}, showModal() {},
      addEventListener: (name, fn) => { e.on[name] = fn; }, close: () => e.on.close?.(), all: () => [e, ...kids.flatMap((k) => k?.all?.() || [])],
      querySelector: () => e.all().find((k) => k.type === 'radio' && k.checked) || null };
    return e;
  };
  /** Transform by the pairs 0 0 → 1000 2000 and 100 0 → 1100 2000: these points picked, this object selected, mode = the point choice pressed (if any). */
  const run = ({ picked = [], sel = null, mode = null } = {}) => {
    const table = new PointTable().append([[0, 0], [100, 0], [100, 50], [0, 50]].map(([x, y], i) => ({ n: String(i + 1), x, y, z: 10, d: '' })));
    const state = { parcels: [{ id: 'r1', name: 'Lot 1', pts: [{ x: 1, y: 2 }, { x: 11, y: 2 }, { x: 11, y: 12 }] }] };
    const project = { pointTable: table, state, editPointTable: (label, fn) => fn({ setXY: (xs, ys) => table.setXY(xs, ys) }, state) };
    let dlg = null, said = '';
    createTransformFit({ root: { querySelector: () => null, append: (d) => { dlg = d; } }, el, project: () => project, say: (m) => { said = m; }, selected: () => sel, picked: () => new Set(picked), redraw() {}, refocus() {} }).command('transform-points');
    const part = (name) => dlg.all().find((k) => name in k);
    const area = part('data-xf-pairs');
    area.value = '0 0 1000 2000\n100 0 1100 2000';
    area.oninput();
    if (mode) for (const k of dlg.all()) if (k.type === 'radio') k.checked = k.value === mode;
    part('data-xf-apply').onclick();
    return { said, x: table.map((q) => q.x), lot: state.parcels[0].pts[0].x };
  };
  const lot = { kind: 'parcel', id: 'r1' }, rms = ' RMS of the control pairs 0.0000.';
  let d = run();
  ok(d.said === 'Transformed 4 points.' + rms && d.x.join() === '1000,1100,1100,1000' && d.lot === 1, 'all points, nothing selected: only the points are named', d);
  d = run({ picked: ['2'] });
  ok(d.said === 'Transformed 1 point.' + rms && d.x.join() === '0,1100,100,0', 'one selected point', d);
  d = run({ sel: lot });
  ok(d.said === 'Transformed Lot 1.' + rms && d.x.join() === '0,100,100,0' && d.lot === 1001, 'a parcel alone: no points are named', d);
  d = run({ sel: lot, mode: 'all' });
  ok(d.said === 'Transformed 4 points and Lot 1.' + rms && d.x[0] === 1000 && d.lot === 1001, 'points and a parcel', d);
  d = run({ sel: lot, picked: ['2'] });
  ok(d.said === 'Transformed 1 point and Lot 1.' + rms && d.x[1] === 1100 && d.lot === 1001, 'one point and a parcel', d);
  ok(!I18N.missing().length, 'every word asked for is in en.json', I18N.missing());
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
