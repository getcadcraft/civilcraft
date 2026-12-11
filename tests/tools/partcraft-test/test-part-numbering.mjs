#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part-numbering.mjs — 0.14 MW.170: part numbers given from one scheme (part-numbering.js), the supplier of a part,
 * the CSV, the drawing's Supplier column, untrusted files and files without the new keys. No kernel, no browser.
 *   node tools/partcraft-test/test-part-numbering.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const A = await import(DEV + 'assembly.js');
const BOM = await import(DEV + 'bom.js');
const PN = await import(DEV + 'part-numbering.js');
const PL = await import(DEV + 'asm-parts-list.js');
const SUB = await import(DEV + 'asm-sub.js');

const mk = (name) => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [20, 10]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); return p; };
const five = () => { const asm = A.newAssembly('Five'); const pids = ['Base', 'Arm', 'Pin', 'Cap', 'Foot'].map((n) => A.insertPart(asm, mk(n)).part); return { asm, pids }; };
const rowsPids = (asm) => BOM.bomRows(asm).map((r) => r.pid);
const numbers = (asm) => BOM.bomRows(asm).map((r) => r.number);
const scheme = (o = {}) => ({ prefix: 'PRJ-', digits: 4, next: 1, suffix: '', auto: false, ...o });

console.log('== a file without the new things');
{
  const { asm } = five();
  const text = A.toJSON(asm);
  const again = A.readAssembly(text);
  ok(!('numbering' in again) && Object.values(again.parts).every((p) => !('supplier' in p) && !('number' in p)), 'no scheme, no supplier added on open');
  ok(A.toJSON(again) === A.toJSON(A.readAssembly(A.toJSON(again))) && !/"numbering"|"supplier"/.test(A.toJSON(again)), 'saves without the new keys, the same text again');
}

console.log('== the scheme');
{
  ok(PN.formatNumber(scheme({ suffix: '-A' }), 1) === 'PRJ-0001-A', 'PRJ-0001-A');
  ok(PN.formatNumber(scheme({ digits: 1 }), 12) === 'PRJ-12', 'more digits than asked are written in full');
  const { asm, pids } = five();
  asm.numbering = scheme({ digits: 1, next: 8 });
  asm.parts[pids[0]].number = 'prj-9';
  ok(PN.nextNumber(asm) === 'PRJ-8' && PN.nextNumber(asm) === 'PRJ-10' && asm.numbering.next === 11, 'a used number is skipped (any case); past the digits it goes on with more');
  asm.numbering = scheme({ prefix: 'x'.repeat(20), suffix: 'y'.repeat(20), digits: 1 });
  ok(PN.nextNumber(asm) === null && PN.peekNumber(asm) === null && asm.numbering.next === 1, 'a number over 40 characters is not given, and next stays');
  ok(PN.nextNumber(A.newAssembly('n')) === null, 'no scheme, no number');
}

console.log('== give all');
{
  const { asm, pids } = five();
  asm.numbering = scheme();
  asm.parts[pids[2]].number = 'PRJ-0002';
  A.insertPart(asm, null, { pid: pids[0] });   // a second copy of one part
  const given = PN.giveNumbers(asm, rowsPids(asm));
  ok(given.length === 4 && given.map((g) => g.number).join() === 'PRJ-0001,PRJ-0003,PRJ-0004,PRJ-0005', 'four given in list order, round the typed one');
  ok(numbers(asm).join() === 'PRJ-0001,PRJ-0003,PRJ-0002,PRJ-0004,PRJ-0005' && asm.numbering.next === 6, 'the typed one keeps its number; next is 6');
  ok(PN.giveNumbers(asm, rowsPids(asm)).length === 0, 'again: nothing to give');
  const back = A.readAssembly(A.toJSON(asm));
  ok(JSON.stringify(back.numbering) === JSON.stringify(asm.numbering) && numbers(back).join() === numbers(asm).join(), 'scheme and numbers survive save and open');
  // a part's own Part number field is a number it has
  const own = five();
  own.asm.numbering = scheme();
  own.asm.parts[own.pids[0]].part.props = { fields: [{ id: 'u1', name: 'Part number', kind: 'text', value: 'PRJ-0001' }] };
  const g = PN.giveNumbers(own.asm, rowsPids(own.asm));
  ok(g.length === 4 && g[0].number === 'PRJ-0002' && own.asm.parts[own.pids[0]].number === undefined, 'a number from the part\'s own field is left and not given again');
}

console.log('== number new parts');
{
  const { asm } = five();
  asm.numbering = scheme({ next: 6 });
  let had = new Set(Object.keys(asm.parts));
  A.insertPart(asm, mk('New'));
  ok(PN.numberNewParts(asm, had).length === 0, 'auto off: nothing');
  asm.numbering.auto = true;
  had = new Set(Object.keys(asm.parts));
  const inst = A.insertPart(asm, mk('Newer'));
  ok(PN.numberNewParts(asm, had).map((x) => x.number).join() === 'PRJ-0006' && asm.parts[inst.part].number === 'PRJ-0006', 'auto on: the new part only');
  had = new Set(Object.keys(asm.parts));
  A.insertPart(asm, null, { pid: inst.part });
  ok(PN.numberNewParts(asm, had).length === 0 && asm.numbering.next === 7, 'a second copy takes no number');
  had = new Set(Object.keys(asm.parts));
  const src = five().asm;
  SUB.insertSub(asm, src, {});
  ok(PN.numberNewParts(asm, had).length === 0, 'parts that come with a sub-assembly are left');
}

console.log('== untrusted scheme');
{
  const { asm } = five();
  const open = (numbering) => A.readAssembly(JSON.stringify({ ...JSON.parse(A.toJSON(asm)), numbering })).numbering;
  ok([null, 5, 'x', [], {}].every((v) => open(v) === undefined), 'not a scheme: dropped, the assembly opens');
  const b = open({ prefix: 'a\u0000b'.padEnd(60, 'c'), digits: 99, next: -3, suffix: 7, auto: 'yes', extra: 1 });
  ok(b.prefix.length === 20 && !b.prefix.includes('\u0000') && b.digits === 4 && b.next === 1 && b.suffix === '' && b.auto === false && !('extra' in b), 'bad values take their defaults');
  ok(open({ digits: 8, next: 0 }).next === 0 && open({ digits: 0 }).digits === 4 && open({ next: 1.5 }).next === 1, 'limits');
}

console.log('== supplier, parts list, CSV');
{
  const { asm, pids } = five();
  ok(BOM.readPartProps({ supplier: '  Acme\u0007  ' }).supplier === 'Acme' && BOM.readPartProps({ supplier: 'x'.repeat(90) }).supplier.length === 60 && !('supplier' in BOM.readPartProps({ supplier: '  ' })), 'cleaned, 60 at most, empty dropped');
  asm.parts[pids[0]].supplier = '=Bolts, "R" Us';
  const back = A.readAssembly(A.toJSON(asm));
  const rows = BOM.bomRows(back);
  ok(rows[0].supplier === '=Bolts, "R" Us' && rows[1].supplier === '', 'bomRows carries it');
  const csv = BOM.bomCsv(rows).split('\r\n');
  ok(BOM.BOM_HEADER.indexOf('Supplier') === BOM.BOM_HEADER.indexOf('Description') + 1, 'Supplier is after Description');
  ok(csv[1].includes(',"\'=Bolts, ""R"" Us",'), 'quoting and the formula guard hold');
  ok(csv.at(-2).split(',').length === BOM.BOM_HEADER.length && csv[2].split(',').length === BOM.BOM_HEADER.length, 'every line has every column');
  const tree = SUB.bomTreeCsv(SUB.bomTree(back, new Map(), 'top')).split('\r\n');
  ok(tree[0].includes(',Description,Supplier,') && tree[1].includes('Bolts'), 'the list with sub-assemblies has it too');
  const pl = PL.newPartsList();
  ok(!pl.cols.includes('supplier'), 'the drawing list does not show Supplier unless asked');
  PL.setColumn(pl, 'supplier', true);
  ok(pl.cols.indexOf('supplier') === pl.cols.indexOf('name') + 1 && PL.partsRows(pl, rows)[0].supplier === '=Bolts, "R" Us', 'ticked: the column and its words');
  PL.setPartText(pl, pids[0], 'supplier', 'Typed on the sheet', rows);
  ok(PL.partsRows(pl, rows)[0].supplier === 'Typed on the sheet' && PL.readPartsList(JSON.parse(JSON.stringify(pl))).edits[pids[0]].supplier === 'Typed on the sheet', 'typed over on the drawing wins and is kept');
  back.parts[pids[1]].number = 'A-1'; back.parts[pids[3]].number = 'a-1'; back.parts[pids[4]].number = 'A-2';
  ok([...PN.sharedNumbers(BOM.bomRows(back))].sort().join() === [pids[1], pids[3]].sort().join(), 'a number two parts have marks both');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
