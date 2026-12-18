#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw1012-bom.mjs — MW.1012: the parts list sorted, filtered, with rows of your own; CSV and the file round trip. No kernel.
 *   node tools/partcraft-test/test-mw1012-bom.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), BOM = await import(DEV + '/bom.js');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));
const throws = (fn, m) => { try { fn(); ok(false, m); } catch { ok(true, m); } };

// sortRows, filterRows
const row = (item, o) => ({ item, qty: 1, number: '', name: '', description: '', supplier: '', material: '', massEach: null, ...o });
const R = [row(1, { name: 'bolt M6', qty: 10, massEach: 9, material: 'Steel', props: new Map([['len', '100']]) }), row(2, { name: 'Arm', qty: 9, massEach: 10, material: 'Steel', number: 'P10', props: new Map([['len', '9']]) }),
  row(3, { name: 'plate 10', number: 'P9', supplier: 'Acme' }), row(4, { name: 'plate 9', qty: 2, description: 'cover' }), row(5, { name: 'arm', massEach: 1 })];
const items = (l) => l.map((r) => r.item);
const s = (col, dir = 1) => items(BOM.sortRows(R, { col, dir }));
eq(s('name'), [2, 5, 1, 4, 3], 'name A to Z: case ignored, 9 before 10, equal names keep their order');
eq(s('name', -1), [3, 4, 1, 2, 5], 'name Z to A: equal names still keep their order');
eq(s('qty'), [3, 5, 4, 2, 1], 'quantity as numbers, stable');
eq(s('massEach'), [5, 1, 2, 3, 4], 'mass as numbers, empties last');
eq(s('massEach', -1), [2, 1, 5, 3, 4], 'mass descending, empties still last');
eq(s('number'), [3, 2, 1, 4, 5], 'part number numeric text, empties last');
eq(s('number', -1), [2, 3, 1, 4, 5], 'part number descending, empties last');
eq(s('description'), [4, 1, 2, 3, 5], 'description'); eq(s('supplier'), [3, 1, 2, 4, 5], 'supplier'); eq(s('material'), [1, 2, 3, 4, 5], 'material');
eq(s('p:len'), [2, 1, 3, 4, 5], 'own column by number'); eq(s('item', -1), [5, 4, 3, 2, 1], 'item');
eq(items(BOM.sortRows(R, {})), [1, 2, 3, 4, 5], 'no column: as given'); ok(BOM.sortRows(R, {}) !== R && R[0].item === 1, 'a new array, rows unchanged');
eq(items(BOM.filterRows(R, 'steel m6')), [1], 'every word, case ignored'); eq(items(BOM.filterRows(R, '  ')), [1, 2, 3, 4, 5], 'empty text: all');
eq(items(BOM.filterRows(R, '100', ['len'])), [1], 'own column searched when shown'); eq(items(BOM.filterRows(R, '100')), [], 'and not when not shown');

// cleanExtra and editing
const clean = BOM.cleanExtra([{ id: 'x1', qty: 0.2, unit: 'kg'.repeat(20), name: 'G'.repeat(200) }, { id: 'x1', qty: 1 }, { id: 'y', qty: 1 }, { id: 'x2', qty: -1 }, { id: 'x3', qty: 1e7 }, { id: 'x4', qty: 1.2345 }, { id: 'x5', qty: 1, name: 5 }, null, { id: 'x6', qty: 0 }]);
eq(clean.map((r) => r.id), ['x1', 'x6'], 'malformed rows dropped');
ok(clean[0].unit.length === 12 && clean[0].name.length === 120, 'lengths cut');
eq(BOM.cleanExtra(Array.from({ length: 300 }, (_, k) => ({ id: 'x' + (k + 1), qty: 1 }))).length, 200, 'at most 200');
eq(BOM.cleanExtra('no'), [], 'not a list');

const box = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 10]); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: f.id, depth: 5 }); return part; };
const asm = A.newAssembly('Machine');
for (const [n, fast] of [['Screw', true], ['Base', false], ['Lid', false]]) { const i = A.insertPart(asm, box(n)); asm.parts[i.part].name = n; asm.parts[i.part].material = { name: 'Steel', density: 8 }; if (fast) asm.parts[i.part].fastener = { kind: 'screw', by: 'hand' }; }
const builds = new Map(Object.keys(asm.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));
const old = A.toJSON(asm);
ok(!old.includes('bomExtra'), 'no rows of your own: no new field');
eq(A.toJSON(A.readAssembly(old)), A.toJSON(A.readAssembly(A.toJSON(A.readAssembly(old)))), 'an older file reads and writes the same');
const x = BOM.addExtra(asm);
eq([x.id, x.qty], ['x1', 1], 'a new row');
ok(BOM.setExtra(asm, 'x1', 'name', 'Grease') && BOM.setExtra(asm, 'x1', 'qty', '0,2') && BOM.setExtra(asm, 'x1', 'unit', 'kg'), 'typed');
ok(!BOM.setExtra(asm, 'x1', 'qty', '0.2'), 'the same value is no change');
for (const bad of ['', 'abc', '-1', '1.2345', '2e6', '1000001']) throws(() => BOM.setExtra(asm, 'x1', 'qty', bad), 'quantity refused: "' + bad + '"');
eq(asm.bomExtra[0].qty, 0.2, 'refused quantities change nothing');
const back = A.readAssembly(A.toJSON(asm));
eq(back.bomExtra, asm.bomExtra, 'file round trip');
eq(BOM.bomRows(back, builds).length, 3, 'other callers do not get the rows of your own');
eq(BOM.bomRows(back, builds, { raw: true, extra: true }).length, 3, 'nor does raw');
const all = BOM.bomRows(back, builds, { extra: true });
eq(all.map((r) => [r.item, r.name, !!r.own]), [[1, 'Screw', false], [2, 'Base', false], [3, 'Lid', false], [4, 'Grease', true]], 'numbered after the parts');
eq(BOM.fastenerView(all, '').rows.map((r) => r.name), ['Screw', 'Base', 'Lid', 'Grease'], 'as listed');
const g = BOM.fastenerView(all, 'group');
eq([g.rows.map((r) => r.item + r.name), g.from], [['1Base', '2Lid', '3Screw', '4Grease'], 2], 'grouped: own rows last');
eq(BOM.fastenerView(all, 'omit').rows.map((r) => r.item + r.name), ['1Base', '2Lid', '3Grease'], 'left out');
const gs = BOM.viewRows(g, { sort: { col: 'name', dir: -1 } });
eq([gs.rows.map((r) => r.item + r.name), gs.from], [['2Lid', '1Base', '3Screw', '4Grease'], 2], 'sorted inside each group, numbers unchanged');
eq(BOM.viewRows(g, { text: 'grease' }).from, -1, 'no fastener shown: no heading');

const csv = (rows, o) => BOM.bomCsv(rows, o).replace(/^﻿/, '').trim().split('\r\n');
const c = csv(all);
ok(c[0].endsWith('Mass total (g),Unit'), 'Unit is the last column');
eq(c[4], '4,0.2,,Grease,,,,,,,,kg', 'the own row');
eq(c[5], ',3,,Total,,,,,,,24,', 'total of the parts only');
BOM.setExtra(back, 'x1', 'unit', '');
ok(csv(BOM.bomRows(back, builds, { extra: true }))[0].endsWith('Mass total (g)'), 'no unit: no Unit column');
BOM.setExtra(back, 'x1', 'name', '=1+1');
ok(csv(BOM.bomRows(back, builds, { extra: true }))[4].includes(",'=1+1,"), 'formula text guarded');
BOM.removeExtra(back, 'x1');
ok(back.bomExtra === undefined && !A.toJSON(back).includes('bomExtra'), 'removing the last row removes the field');
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
