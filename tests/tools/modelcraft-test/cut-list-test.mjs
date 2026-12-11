#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cut-list-test.mjs: known answers for the cut list (0.14 MW.247; cut-list.js, lumber-sizes.js).
 *   node tools/modelcraft-test/cut-list-test.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' — ' + d : '')); };
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

const C = await imp('cut-list.js'), L = await imp('lumber-sizes.js'), M = await imp('model.js'), V = await imp('vec.js');
const IN = 0.0254;

/** A box of a × b × c meters as a group at the root, at x; → the placement id. */
function box(model, a, b, c, x = 0) {
  let iid;
  model.change('box', (m) => {
    const before = { f: new Set(m.root.faces.keys()), e: new Set(m.root.edges.keys()) };
    M.addPolygon(m.root, [[x, 0, 0], [x + a, 0, 0], [x + a, b, 0], [x, b, 0]], [0, 0, 1]);
    M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !before.f.has(k)), c);
    const sel = [...m.root.faces.keys()].filter((k) => !before.f.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !before.e.has(k)).map((id) => ({ t: 'e', id })));
    iid = m.makeGroup(m.root, sel);
  });
  return typeof iid === 'number' ? iid : [...model.root.insts.keys()].at(-1);
}
const copy = (model, iid, dx, extra = null) => {
  let id;
  model.change('copy', (m) => {
    const i = m.root.insts.get(iid);
    const mat = V.mmul(V.translation([dx, 0, 0]), extra ? V.mmul(i.m, extra) : i.m);
    id = m.place(m.root, i.def, mat);
  });
  return typeof id === 'number' ? id : [...model.root.insts.keys()].at(-1);
};
const IMP = { imperial: true, names: true, sheetMax: 0.02, stock: [8, 10, 12, 14, 16].map((f) => f * 0.3048), sheet: [4 * 0.3048, 8 * 0.3048] };
const report = (model, opts = IMP, read = {}) => C.cutReport(C.groupParts(C.readParts(model, read).parts), opts);

console.log('lumber table');
ok(L.lumberFor(1.5 * IN, 3.5 * IN)?.name === '2x4', '1.5 x 3.5 in is a 2x4');
ok(L.lumberFor(0.75 * IN, 5.5 * IN)?.name === '1x6', '0.75 x 5.5 in is a 1x6');
ok(L.lumberFor((1.5 + 1 / 32) * IN, 3.5 * IN)?.name === '2x4', '1/32 in over is still a 2x4');
ok(L.lumberFor(1.5 * IN, (3.5 + 1 / 16) * IN) === null, '1/16 in over has no name');
ok(L.lumberFor(2 * IN, 4 * IN) === null, 'a full 2 x 4 in is not a dressed size');
ok(L.LUMBER.length === 17 && new Set(L.LUMBER.map((l) => l.name)).size === 17, '17 sizes, each once');

console.log('the workbench of the acceptance steps');
const model = new M.Model(); model.units = 'in';
const a = box(model, 1.5 * IN, 3.5 * IN, 96 * IN);
const copies = [1, 2, 3].map((k) => copy(model, a, k * 10 * IN));
box(model, 0.75 * IN, 5.5 * IN, 48 * IN, 2);
let r = report(model);
ok(r.boards.length === 2 && r.sheets.length === 0, 'two lines', r.boards.length);
const two = r.boards.find((b) => b.lumber?.name === '2x4'), one = r.boards.find((b) => b.lumber?.name === '1x6');
ok(two?.count === 4 && close(two.size[2], 96 * IN), '2x4, 4, 96 in', two && two.count);
ok(one?.count === 1 && close(one.size[2], 48 * IN), '1x6, 1, 48 in');
ok(two.qty.toFixed(2) === '21.33' && one.qty.toFixed(2) === '2.00' && r.totals.volume.toFixed(2) === '23.33', 'board feet 21.33 + 2.00 = 23.33', r.totals.volume);
ok(two.basis === 'nominal', 'named lumber uses the nominal size');
r = report(model, { ...IMP, names: false });
ok(close(r.totals.volume, (4 * 1.5 * 3.5 * 96 + 0.75 * 5.5 * 48) / 144, 1e-9), 'names off: measured board feet', r.totals.volume);

console.log('turned and nested');
model.change('turn', (m) => { const i = m.root.insts.get(copies[1]); i.m = V.mmul(V.rotation([1, 2, 3], (37 * Math.PI) / 180), i.m); });
r = report(model);
ok(r.boards.length === 2 && r.boards.find((b) => b.lumber?.name === '2x4').count === 4, 'one 2x4 turned 37 degrees stays in the line', r.boards.map((b) => b.count + ' ' + b.size.map((v) => v / IN)));
const turned = C.readParts(model).parts.find((p) => p.ref.id === copies[1]);
ok(close(turned.size[0], 1.5 * IN, 1e-9) && close(turned.size[2], 96 * IN, 1e-9), 'its box is in its own axes');
const sel = report(model, IMP, { ids: [a, copies[0]], path: [] });
ok(sel.totals.pieces === 2, 'a selection lists only what is selected');
{
  const m2 = new M.Model(); m2.units = 'in';
  const x = box(m2, 1.5 * IN, 3.5 * IN, 96 * IN), y = box(m2, 1.5 * IN, 3.5 * IN, 96 * IN, 1);
  m2.change('folder', (m) => { m.makeGroup(m.root, [{ t: 'i', id: x }, { t: 'i', id: y }]); });
  const p = C.readParts(m2);
  ok(p.parts.length === 2 && p.parts[0].ref.path.length === 1, 'a group holding only groups is a folder', p.parts.length);
  const lines = C.groupParts(p.parts);
  ok(lines.length === 1 && lines[0].count === 2, 'two boards made apart, same size, automatic names: one line');
  m2.def(m2.root.insts.values().next().value.def).insts.values().next().value.name = 'Leg';
  ok(C.groupParts(C.readParts(m2).parts).length === 2, 'two separate boards with different names are two lines');
  m2.change('hide', (m) => { m.def([...m.root.insts.values()][0].def).insts.values().next().value.hidden = true; });
  ok(C.readParts(m2).parts.length === 1, 'a hidden board is not listed');
}
{
  const m3 = new M.Model(); m3.units = 'in';
  const inner = box(m3, 0.75 * IN, 1.5 * IN, 12 * IN);
  let outer;
  m3.change('mixed', (m) => {
    M.addPolygon(m.root, [[1, 0, 0], [1 + 1.5 * IN, 0, 0], [1 + 1.5 * IN, 3.5 * IN, 0], [1, 3.5 * IN, 0]], [0, 0, 1]);
    M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 24 * IN);
    outer = m.makeGroup(m.root, [{ t: 'i', id: inner }, ...[...m.root.faces.keys()].map((id) => ({ t: 'f', id })), ...[...m.root.edges.keys()].map((id) => ({ t: 'e', id }))]);
  });
  ok(C.readParts(m3).parts.length === 1, 'a board with a group in it is one part');
  const deep = C.readParts(m3, { inside: 1 }).parts;
  ok(deep.length === 2 && deep.some((p) => close(p.size[2], 24 * IN)) && deep.some((p) => close(p.size[2], 12 * IN)), 'Look inside groups: its own board and the one inside', deep.map((p) => p.size.map((v) => v / IN)).join(' / '));
}
{
  const m4 = new M.Model(); m4.units = 'in';
  box(m4, 1.5 * IN, 3.5 * IN, 96 * IN);
  const paint = box(m4, 1.5 * IN, 3.5 * IN, 96 * IN, 1);
  m4.change('paint', (m) => M.paintInstance(m.root, paint, '#b98552'));
  ok(C.groupParts(C.readParts(m4).parts).length === 2, 'another material is another line');
  r = report(m4, { ...IMP, priceLumber: 2 });
  ok(r.materials.length === 2 && close(r.materials[0].volume, 16 / 3) && close(r.totals.cost, 2 * 32 / 3), 'totals per material and overall', r.totals.cost);
}

console.log('sheet goods');
const ms = new M.Model(); ms.units = 'in';
box(ms, 0.75 * IN, 24 * IN, 48 * IN);
r = report(ms, { ...IMP, priceSheet: 40 });
ok(r.sheets.length === 1 && r.boards.length === 0 && C.areaText(r.sheets[0].area, true) === '8', '0.75 x 24 x 48: a sheet of 8 sq ft');
ok(r.buy[0].count === 1 && r.totals.cost === 40, 'one 4 x 8 sheet, priced per sheet');
ok(report(ms, { ...IMP, sheetMax: 0.018 }).boards.length === 1, 'a lower thickness limit makes it a board');

console.log('stock, waste, price');
r = report(model, { ...IMP, waste: 10, priceLumber: 1.5 });
const s24 = r.sticks.filter((s) => s.lumber?.name === '2x4'), s16 = r.sticks.filter((s) => s.lumber?.name === '1x6');
ok(s24.length === 1 && close(s24[0].stock, 8 * 0.3048) && s24[0].count === 4, '4 x 96 in: four 8 ft sticks');
ok(s16.length === 1 && s16[0].count === 1 && close(s16[0].stock, 8 * 0.3048), '48 in: one 8 ft stick');
ok(close(r.totals.volumeWaste, (70 / 3) * 1.1) && close(r.totals.cost, (70 / 3) * 1.1 * 1.5), 'waste 10 % and price per board foot', r.totals.cost);
ok(report(model, { ...IMP }).totals.cost === null, 'no price, no cost');
{
  const lines = [{ size: [1.5 * IN, 3.5 * IN, 60 * IN], name: '', material: null, count: 2, parts: [] }, { size: [1.5 * IN, 3.5 * IN, 36 * IN], name: '', material: null, count: 2, parts: [] }, { size: [1.5 * IN, 3.5 * IN, 200 * IN], name: '', material: null, count: 1, parts: [] }];
  const q = C.cutReport(lines, IMP);
  ok(q.sticks.length === 1 && q.sticks[0].count === 2 && close(q.sticks[0].stock, 8 * 0.3048), 'first fit: 60+36 and 60+36 on two 8 ft sticks', JSON.stringify(q.sticks.map((s) => [s.stock / 0.3048, s.count])));
  ok(q.over.length === 1 && close(q.over[0].length, 200 * IN), 'a piece longer than every stock length is named');
}

console.log('metric');
r = report(model, { ...IMP, imperial: false, names: false, stock: [2.4, 3] });
ok(r.boards.every((b) => !b.lumber && b.basis === 'measured'), 'no names unless ticked');
ok(close(r.totals.volume, (4 * 1.5 * 3.5 * 96 + 0.75 * 5.5 * 48) * IN ** 3), 'cubic meters, measured', r.totals.volume);
ok(r.sticks.some((s) => s.stock === 3 && s.count === 4), '2438.4 mm pieces go on 3 m stock');
ok(report(model, { ...IMP, imperial: false, names: true }).boards.some((b) => b.lumber?.name === '2x4' && b.basis === 'measured'), 'ticked: names, volume still measured');
ok(C.namesByDefault('in') && C.namesByDefault('ft-in') && !C.namesByDefault('mm') && C.isImperial('in') && !C.isImperial('m'), 'which units name lumber by themselves');

console.log('CSV');
r = report(model, { ...IMP, waste: 0, priceLumber: 1 });
const csv = C.cutCsv(r, { length: (v) => (v / IN).toFixed(2), tr: (k) => k, matName: () => '=cmd, "x"' });
const lines = csv.replace(/^﻿/, '').split('\r\n');
ok(csv.startsWith('﻿') && csv.endsWith('\r\n'), 'BOM and CRLF');
ok(lines.includes('2x4,,"\'=cmd, ""x""",4,1.50,3.50,96.00,21.33,cutl.basis.nominal'), 'the 2x4 line, quoted, no formula', lines[2]);
ok(lines.some((l) => l.startsWith('cutl.total,5,23.33,23.33,0,0,23.33')), 'the total line', lines.at(-2));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
