#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-plan-tables.mjs — CivilCraft: tables on the plan (plan-tables.js), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-plan-tables.mjs [--build dev|x.y] [--verbose]
 *
 * The record from an untrusted file; parcel rows against parcelArea/perimeter; a course table of a parcel with a curve against the
 * plan labels; point tables (blocks of columns, groups, chosen points, the cap at 2,000 with 50,000 points); the layout's lines and
 * texts; the project file and undo; the layers in DXF and the PDF sheet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const T = await mod('plan-tables.js');
const PC = await mod('parcels.js');
const PJ = await mod('project.js');
const SC = await mod('scene.js');
const DXF = await mod('dxf.js');
const { PointTable } = await mod('point-table.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 300))); } };

// ---- the record
ok(T.cleanPlanTable(null) === null && T.cleanPlanTable({ kind: 'x', x: 0, y: 0 }) === null && T.cleanPlanTable({ kind: 'parcels', x: NaN, y: 0 }) === null, 'junk is refused');
ok(T.cleanPlanTable({ kind: 'courses', x: 0, y: 0, source: {} }) === null, 'a course table needs a parcel');
const c = T.cleanPlanTable({ id: 'tb3', kind: 'points', x: 1, y: 2, mm: 999, rows: -5, cols: ['z', 'n', 'bogus'], source: { mode: 'sel', names: ['1', '1', 2, ''], skipped: -1 } });
ok(c.mm === 20 && c.rows === 1 && c.cols.join() === 'n,z' && c.source.names.join() === '1,2' && !('skipped' in c.source), 'clamped, columns in their own order, names cleaned', c);
ok(T.cleanPlanTable({ kind: 'parcels', x: 0, y: 0, cols: [] }).cols.join() === 'name', 'at least one column stays');
ok(T.cleanPlanTables([{ id: 'tb1', kind: 'parcels', x: 0, y: 0 }, { id: 'tb1', kind: 'parcels', x: 0, y: 0 }, { kind: 'parcels', x: 0, y: 0 }]).length === 1, 'ids are unique and required');

// ---- parcels and courses
const rect = { id: 'r1', name: 'Lot 1', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }, { x: 0, y: 200 }] };
const curve = { id: 'r2', name: 'Lot 2', pts: [{ x: 200, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100, b: 1 }, { x: 200, y: 100 }] };
const state = { parcels: [rect, curve] };
const empty = new PointTable();
const rec = (o) => T.cleanPlanTable({ id: 'tb1', x: 1000, y: 500, ...o });
let d = T.tableData(rec({ kind: 'parcels' }), { state, pointTable: empty, units: 'ft' });
ok(d.rows.length === 2 && d.rows[0].join('|') === 'Lot 1|20,000 sq ft  0.459 ac|600.00', 'parcel row: name, area, perimeter', d.rows[0]);
ok(d.cols.map((x) => x.label).join() === 'Name,Area,Perimeter (ft)', 'head', d.cols);
ok(T.tableData(rec({ kind: 'parcels', source: { ids: ['r2', 'r9'] } }), { state, pointTable: empty, units: 'm' }).rows.map((r) => r[0]).join() === 'Lot 2', 'chosen parcels only; a gone one has no row');
d = T.tableData(rec({ kind: 'courses', source: { parcel: 'r2' } }), { state, pointTable: empty, units: 'ft' });
const labels = PC.parcelLabels(curve, { units: 'ft' }).filter((x) => x.kind === 'text').map((x) => x.text);
const curved = d.rows.filter((r) => r[3] !== '');
ok(curved.length === 1 && curved[0][1] === '' && curved[0][2] === '', 'the curve row has radius, length and angle and no bearing', curved);
ok(labels.includes('R=' + curved[0][3] + '  L=' + curved[0][4] + '  Delta=' + curved[0][5]), 'the curve figures are the label\'s', [curved[0], labels]);
ok(d.rows.filter((r) => r[1] !== '').every((r) => labels.includes(r[1] + '  ' + r[2])), 'the lines\' figures are the labels\'');
ok(d.title === 'Courses of Lot 2' && T.tableData(rec({ kind: 'courses', source: { parcel: 'r7' } }), { state, pointTable: empty }).note !== '', 'title; a gone parcel is said');

// ---- points
const pts = Array.from({ length: 100 }, (_, i) => ({ n: String(i + 1), x: 1000 + i, y: 2000 + i, z: i === 3 ? null : 10 + i / 8, d: i % 4 ? 'GRD' : 'EP' }));
const table = PointTable.from(pts);
d = T.tableData(rec({ kind: 'points' }), { state, pointTable: table });
ok(d.rows.length === 100 && d.rows[0].join('|') === '1|2000.000|1000.000|10.000|EP' && d.rows[3][3] === '' && d.note === '', '100 rows, the figures of the points', d.rows[0]);
let L = T.layoutPlanTable(rec({ kind: 'points', rows: 40 }), d, 1);
ok(L.items.filter((x) => x.text === 'Number').length === 3 && L.items.filter((x) => x.text === '100').length === 1, 'three blocks of columns, each with a head row');
ok(L.items.every((x) => x.layer === 'V-NODE-TABL') && L.items.filter((x) => x.kind === 'text').length === 1 + 15 + 500 - 1, 'texts: title, heads, cells (one empty)', L.items.filter((x) => x.kind === 'text').length);
ok(L.items.filter((x) => x.kind === 'poly').every((x) => x.pts.every((p) => p.x >= L.box.minX - 1e-9 && p.x <= L.box.maxX + 1e-9 && p.y >= L.box.minY - 1e-9 && p.y <= L.box.maxY + 1e-9)), 'the lines stay in the box');
ok(L.box.minX === 1000 && L.box.maxY === 500, 'the place is the top left corner');
const L2 = T.layoutPlanTable(rec({ kind: 'points', rows: 40, mm: 4 }), d, 1);
ok(Math.abs(L2.h / L.h - 2) < 1e-9, 'twice the text height, twice the table');
const groups = [{ id: 'pg1', name: 'Edges', rules: { code: 'EP' }, include: [], exclude: [] }];
d = T.tableData(rec({ kind: 'points', source: { mode: 'group', group: 'pg1' } }), { state: { pointGroups: groups }, pointTable: table });
ok(d.rows.length === 25 && d.rows.every((r) => r[4] === 'EP') && d.title === 'Point table: Edges', 'a group: its points only');
d = T.tableData(rec({ kind: 'points', source: { mode: 'sel', names: ['7', '2', 'zz'] } }), { state, pointTable: table });
ok(d.rows.map((r) => r[0]).join() === '2,7', 'chosen points, in the list\'s order');
const big = PointTable.from(Array.from({ length: 50000 }, (_, i) => ({ n: String(i + 1), x: i, y: i, z: 1, d: '' })));
const t0 = performance.now();
d = T.tableData(rec({ kind: 'points' }), { state, pointTable: big });
L = T.layoutPlanTable(rec({ kind: 'points' }), d, 1);
const ms = performance.now() - t0;
ok(d.rows.length === 2000 && d.more === 48000 && d.note === 'Points not shown: 48,000' && d.rows[1999][0] === '2000', 'the cap and the line under it', d.note);
console.log('  50,000 points: table and layout in ' + ms.toFixed(0) + ' ms, ' + L.items.length + ' items');

// ---- the project file, undo, export layers
const p = new PJ.Project();
p.change('parcel', (s) => { s.parcels = [rect]; });
const id = p.nextId('tb');
p.change('table', (s) => { s.planTables = [T.cleanPlanTable({ id, kind: 'parcels', x: 5, y: 6 })]; });
const file = JSON.parse(JSON.stringify(p.toJSON()));
ok(file.planTables?.length === 1, 'the table is in the file');
const q = PJ.Project.fromJSON(file).project;
ok(q.state.planTables.length === 1 && q.state.planTables[0].x === 5 && q.nextId('tb') !== id, 'read back, and the next id is new');
p.change('move', (s) => { s.planTables[0].x = 50; });
p.undo();
ok(p.state.planTables[0].x === 5, 'undo takes the move back');
p.undo();
ok(!(p.state.planTables || []).length, 'undo takes the table away');
ok(['V-PROP-TABL', 'V-NODE-TABL'].every((n) => SC.LAYERS.some((l) => l.name === n)), 'the layers are listed');
const scene = { items: T.layoutPlanTable(rec({ kind: 'parcels' }), T.tableData(rec({ kind: 'parcels' }), { state, pointTable: empty }), 2).items };
const out = DXF.writeDxf({ units: 'ft', layers: SC.LAYERS.map((l) => ({ name: l.name, color: l.aci })), entities: SC.toDxfEntities(scene, 1) }).text;
ok(out.includes('V-PROP-TABL') && out.includes('Lot 1'), 'DXF has the table on its layer');

const { writeDwg } = await mod('dwg-write.js');
const dwg = writeDwg({ units: 'ft', layers: SC.LAYERS.map((l) => ({ name: l.name, color: l.aci })), entities: SC.toDxfEntities(scene, 1) });
ok(dwg.bytes.length > 1000 && dwg.report.layers.some((l) => (l.name || l) === 'V-PROP-TABL'), 'DWG has the table layer', dwg.report.layers);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
