#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-table.js: MW.493 lane 1, the configurations table of an assembly (asm-table.js). node tools/partcraft-test/test-asm-table.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), TB = await import(DEV + 'asm-table.js'), CFG = await import(DEV + 'asm-config.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { if (!re.test(e.message)) console.log('  got: ' + e.message); return re.test(e.message); } };
const front = { kind: 'base', name: 'front' };

const sized = () => { const p = P.newPart('Spacer'); p.params = { vars: [{ name: 'w', expr: '10' }], links: [] }; p.configs = { rows: [{ name: 'narrow', values: { w: 10 } }, { name: 'wide', values: { w: 20 } }], active: 'narrow' }; return p; };
const asm = A.newAssembly('T');
const plate = A.insertPart(asm, P.newPart('Plate'));
const cover = A.insertPart(asm, P.newPart('Cover'));
const spacer = A.insertPart(asm, sized());
const hinge = A.addJoint(asm, 'revolute', { inst: plate.id, plane: front }, { inst: cover.id, plane: front }, { angle: 0 });
hinge.limits = { min: 0, max: 120 };
const rigid = A.addJoint(asm, 'rigid', { inst: plate.id, plane: front }, { inst: spacer.id, plane: front });

const cIn = TB.addColumn(asm, { kind: 'in', inst: cover.id });
const cCfg = TB.addColumn(asm, { kind: 'cfg', inst: spacer.id });
const cAng = TB.addColumn(asm, { kind: 'joint', joint: hinge.id, key: 'angle' });
ok(TB.addColumn(asm, { kind: 'in', inst: cover.id }) === cIn && asm.table.cols.length === 3, 'a column is added once');
ok(throws(() => TB.addColumn(asm, { kind: 'cfg', inst: cover.id }), /no configurations/), 'a part with one configuration has no Configuration column');
ok(throws(() => TB.addColumn(asm, { kind: 'joint', joint: rigid.id, key: 'angle' }), /no value called/), 'a rigid joint has no value column');

const withCover = TB.addRowFromNow(asm, 'With cover');
ok(withCover.cells[cIn.id] === true && withCover.cells[cCfg.id] === '', 'a row from the assembly as it is');
ok(withCover.cells[cAng.id] === 0 && asm.table.use === withCover.id, 'the joint value is read; the new row is the one in use');
const open = TB.addRow(asm, 'Open');
TB.setCell(asm, open.id, cIn.id, 'no'); TB.setCell(asm, open.id, cAng.id, '90'); TB.setCell(asm, open.id, cCfg.id, 'wide');
ok(open.cells[cIn.id] === false && open.cells[cAng.id] === 90, 'typed text is read by the column (no, 90)');
ok(throws(() => TB.addRow(asm, 'open'), /already called/), 'a row name in use is refused (any case)');

ok(TB.checkTable(asm).length === 0, 'both rows pass their checks');
const ch = TB.applyRow(asm, open.id);
ok(cover.out === true && hinge.angle === 90 && ch.length === 3, 'Open: cover out, hinge 90 (' + ch.length + ' changes)');
ok(asm.parts[spacer.part].cfg?.name === 'wide', 'the spacer is in its wide configuration (asm-config setConfig)');
ok(TB.rowInUse(asm) === open.id && asm.table.use === open.id, 'the row in use is Open');
ok(TB.heldOffJoints(asm).has(hinge.id) && /Cover<1> is out/.test(TB.heldOffJoints(asm).get(hinge.id)) && !TB.heldOffJoints(asm).has(rigid.id), 'the hinge is held off with the reason; the other joint holds');
ok(asm.joints.length === 2, 'joints are held off, not deleted');
TB.applyRow(asm, withCover.id);
ok(!cover.out && hinge.angle === 0 && TB.heldOffJoints(asm).size === 0, 'With cover: cover back, joints hold again');
ok(!asm.parts[spacer.part].cfg?.name, 'spacer back as saved');
ok(TB.rowInUse(asm) === withCover.id, 'row in use follows');
hinge.angle = 33;
ok(TB.rowInUse(asm) === null, 'a hand change leaves no row in use');

// checks name the cell
TB.setCell(asm, open.id, cCfg.id, 'giant');
let bad = TB.checkTable(asm);
ok(bad.length === 1 && /Open \/ Spacer<1> \| Configuration/.test(bad[0].cell) && /no configuration called "giant"/.test(bad[0].reason), 'an unknown configuration name is refused with the cell named');
ok(throws(() => TB.applyRow(asm, open.id), /Cell Open \/ Spacer<1> \| Configuration: Spacer<1> has no configuration called "giant"/) && !cover.out, 'a refused row changes nothing');
TB.setCell(asm, open.id, cCfg.id, 'wide');
TB.setCell(asm, open.id, cAng.id, '200');
bad = TB.checkTable(asm);
ok(bad.length === 1 && /Outside the limits of Revolute1 \(0 to 120\)/.test(bad[0].reason), 'a value outside the joint limits is refused');
TB.setCell(asm, open.id, cAng.id, 'abc');
ok(/is not a number/.test(TB.checkTable(asm)[0].reason), 'text in a value cell is refused');
TB.setCell(asm, open.id, cAng.id, '90,5');
ok(open.cells[cAng.id] === 90.5, 'a decimal comma is read');
TB.setCell(asm, open.id, cAng.id, '90'); TB.setCell(asm, open.id, cIn.id, 'maybe');
ok(/not In or Out/.test(TB.checkTable(asm)[0].reason), 'a wrong In word is refused');
TB.setCell(asm, open.id, cIn.id, 'no');

// CSV out and in, comma and tab
const csv = TB.toCSV(asm);
ok(csv.split('\r\n')[0] === 'Name,Cover<1> | In,Spacer<1> | Configuration,Revolute1 | angle', 'CSV header: ' + csv.split('\r\n')[0]);
ok(csv.split('\r\n')[2] === 'Open,Out,wide,90', 'CSV row: ' + csv.split('\r\n')[2]);
const tabbed = csv.replace(/,/g, '\t').replace('wide\t90', 'wide\t45');   // a spreadsheet gives tabs; one cell changed
const got = TB.installCSV(asm, tabbed);
ok(got.rows.length === 2 && got.problems.length === 0 && asm.table.rows[1].cells[cAng.id] === 45 && asm.table.rows[0].cells[cAng.id] === 0, 'tab-separated text comes back with the one cell changed');
ok(asm.table.rows[1].name === 'Open' && asm.table.rows[1].cells[cIn.id] === false, 'names and In words are read');
const semi = csv.replace(/,/g, ';');
ok(TB.fromCSV(asm, semi).rows[1].cells[cAng.id] === 90, 'semicolon separated text is read too');
const wrong = tabbed.replace('wide', 'huge');
TB.installCSV(asm, wrong);
bad = TB.checkTable(asm);
ok(bad.length === 1 && /Open \/ Spacer<1> \| Configuration/.test(bad[0].cell) && /"huge"/.test(bad[0].reason), 'pasted wrong name: refused with the cell named');
const quoted = TB.splitCSV('a,"b, ""c""",d\r\n1,2,3\r\n');
ok(JSON.stringify(quoted) === JSON.stringify([['a', 'b, "c"', 'd'], ['1', '2', '3']]), 'quotes and doubled quotes');
const unk = TB.fromCSV(asm, 'Name,Ghost<1> | In\r\nX,no\r\n');
ok(unk.problems.length === 1 && unk.cols.length === 0, 'a column naming no part here is a problem and is left out');

// out parts: copies follow; part gone
asm.patterns = [{ id: 'a1', name: 'P', source: spacer.id, kind: 'linear', count: 2, copies: ['iX'] }];
spacer.out = true;
ok(TB.outSet(asm).has('iX') && TB.outSet(asm).has(spacer.id), 'the copies of a part that is out are out too');
asm.patterns = []; delete spacer.out;
ok(throws(() => TB.addColumn(asm, { kind: 'in', inst: 'nope' }), /not in the assembly/), 'a part that is not there is refused');
ok(TB.groundOut(asm) === false && (plate.out = true, TB.groundOut(asm) === true), 'the fixed part being out is told');
delete plate.out;
// lane 3: what follows the row (placing, parts list, file)
{
  const BOM = await import(DEV + 'bom.js'), OUT = await import(DEV + 'asm-out.js');
  const row = TB.addRow(asm, 'Cover out', { [cIn.id]: false });
  ok(TB.checkTable(asm, row.id).length === 0, 'the Open row has no refusals');
  const before = BOM.bomRows(asm, new Map()).length;
  TB.applyRow(asm, row.id);
  ok(BOM.bomRows(asm, new Map()).length === before - 1, 'the parts list loses the part that is out');
  const pl = A.placeAll(asm, new Map(), { solve: false });
  ok(pl.problems.some((p) => p.heldOff === 1), 'the joint of a part that is out is held off, said once');
  ok(TB.heldOffJoints(asm).get(hinge.id)?.includes('Cover'), 'the joints list gets the reason');
  ok(A.fileVersion(asm) === 18, 'a file with a table is version 18');
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.table.rows.length === asm.table.rows.length && back.table.use === asm.table.use && back.instances.find((i) => i.id === cover.id).out === true, 'table, row in use and out flag survive a save and open');
  ok(back.seq > Math.max(...back.table.cols.map((c) => +c.id.slice(1)), ...back.table.rows.map((r) => +r.id.slice(1))), 'new ids do not clash with the table ids');
  ok(throws(() => A.readAssembly(JSON.stringify({ ...JSON.parse(A.toJSON(asm)), version: 19 })), /newer|version/i), 'an older reader refuses a newer file with the usual message');
  ok(OUT.readTable({ cols: [{ id: 'c1', kind: 'in', inst: 'zz' }], rows: [] }, new Set(['i1']), new Set()) === null, 'a column of a part that is gone is dropped on reading');
  TB.applyRow(asm, TB.addRowFromNow(asm, 'Back').id); delete cover.out; TB.setCell(asm, row.id, cIn.id, true);
}
A.removeInstance(asm, cover.id);
ok(!asm.table.cols.some((c) => c.inst === cover.id), 'removing a part takes its columns');
ok(TB.checkTable(asm).some((x) => /not in the assembly any more/.test(x.reason)), 'the column of the removed hinge is named by the check');
ok(TB.dropGone(asm) === 1, 'dropGone removes the column of the joint that went');
const nRows = asm.table.rows.length;
TB.deleteRow(asm, asm.table.rows[0].id);
ok(asm.table.rows.length === nRows - 1, 'a row is deleted');

console.log(`test-asm-table: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
