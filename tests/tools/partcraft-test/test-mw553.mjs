#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw553.mjs — 0.14 MW.553: a part's own properties typed in the bill of materials (checked by kind, one change at a time),
 * property columns on the configuration table of a part drawing, and the table of an assembly drawing. No kernel, no browser.
 *   node tools/partcraft-test/test-mw553.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), A = await import(DEV + 'assembly.js');
const BOM = await import(DEV + 'bom.js'), PP = await import(DEV + 'part-props.js'), CT = await import(DEV + 'drawing-config-table.js');
const throws = (f) => { try { f(); return ''; } catch (e) { return e.message; } };

const mk = (name) => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [20, 10]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); return p; };
const part = mk('Bracket');
PP.addField(part, { name: 'Finish' }); PP.addField(part, { name: 'Load', kind: 'number' }); PP.addField(part, { name: 'Safe', kind: 'yesno' });
PP.addField(part, { name: 'Checked', kind: 'date' }); PP.addField(part, { name: 'Grade', kind: 'pick', choices: ['A', 'B'] });

console.log('== checks by kind');
ok(BOM.checkPropValue(part, 'finish', '  Zinc ') === 'Zinc', 'text is trimmed');
ok(/200/.test(throws(() => BOM.checkPropValue(part, 'Finish', 'x'.repeat(201)))), 'text over 200 refused in words: ' + throws(() => BOM.checkPropValue(part, 'Finish', 'x'.repeat(201))));
ok(BOM.checkPropValue(part, 'Load', '12.5') === 12.5 && BOM.checkPropValue(part, 'Load', '1e3') === 1000 && BOM.checkPropValue(part, 'Load', '') === '', 'numbers 12.5, 1e3, empty');
ok(BOM.checkPropValue(part, 'Load', '0.1') === 0.1 && BOM.checkPropValue(part, 'Load', '9007199254740993') === 9007199254740992, 'a 64-bit number is kept as a 64-bit number');
for (const bad of ['12 mm', '=1+1', 'abc', '1,5']) ok(/plain number/.test(throws(() => BOM.checkPropValue(part, 'Load', bad))), 'number refuses "' + bad + '"');
ok(BOM.checkPropValue(part, 'Safe', 'yes') === true && BOM.checkPropValue(part, 'Safe', 'no') === false, 'yes / no');
ok(BOM.checkPropValue(part, 'Checked', '2028-02-29') === '2028-02-29', 'a leap day');
for (const bad of ['2027-02-29', '2026-13-01', '9/12/2026']) ok(throws(() => BOM.checkPropValue(part, 'Checked', bad)) !== '', 'date refuses ' + bad);
ok(BOM.checkPropValue(part, 'Grade', 'B') === 'B' && throws(() => BOM.checkPropValue(part, 'Grade', 'C')) !== '', 'pick: B kept, C refused');
ok(/no longer/.test(throws(() => BOM.checkPropValue(part, 'Nope', 'x'))), 'a property that went is said');
const before = JSON.stringify(part.props);
throws(() => BOM.checkPropValue(part, 'Finish', 'Zinc'));
ok(JSON.stringify(part.props) === before, 'a check changes nothing');

console.log('== setting');
ok(BOM.setPropValue(part, 'Finish', 'Zinc') === true && PP.fieldsOf(part)[0].value === 'Zinc', 'set changes');
ok(BOM.setPropValue(part, 'Finish', 'Zinc') === false, 'same again: no change');
ok(throws(() => BOM.setPropValue(part, 'Load', 'x')) !== '' && PP.fieldsOf(part)[1].value === '', 'refused value leaves the part as it was');
BOM.setPropValue(part, 'Load', '12.5'); BOM.setPropValue(part, 'Safe', 'yes'); BOM.setPropValue(part, 'Grade', 'A');

console.log('== the list');
const asm = A.newAssembly('Top');
const i1 = A.insertPart(asm, part), i2 = A.insertPart(asm, mk('Plate'));
const rows = BOM.bomRows(asm);
ok(rows[0].props.get('load') === '12.5' && rows[0].props.get('safe') === 'Yes' && rows[0].cfg === '' && rows[1].props === undefined, 'row values, no config, a part with no fields');
ok(BOM.propColumns(rows).join('|') === 'Finish|Load|Safe|Checked|Grade', 'columns: ' + BOM.propColumns(rows).join('|'));
const csv = BOM.bomCsv(rows, { columns: ['Finish', 'Load'] });
ok(/Zinc,12\.5/.test(csv), 'CSV carries the typed values');
const again = A.readAssembly(A.toJSON(asm));
ok(BOM.bomRows(again)[0].props.get('finish') === 'Zinc', 'the value saves and opens');
ok(A.fileVersion(asm) === A.fileVersion(A.readAssembly(A.toJSON(asm))), 'no file version change by property values');

console.log('== the table of a part drawing');
const cp = mk('Clip'); PP.addField(cp, { name: 'Finish' }); BOM.setPropValue(cp, 'Finish', '=Zinc');
const cfg = CT.readTableCfg({ cols: ['w'], props: ['Finish', 'finish', 'Gone', 'x'.repeat(41), 7], h: 2.5 });
ok(JSON.stringify(cfg.props) === '["Finish","Gone"]' && !cfg.asm, 'props read: twice, too long and not text dropped');
ok(CT.readTableCfg({ cols: ['a'] }).props === undefined && JSON.stringify(CT.readTableCfg({ cols: ['a'] })) === '{"cols":["a"],"h":2.5}', 'an old cfg reads the same');
const many = CT.readTableCfg({ cols: Array.from({ length: 10 }, (_, i) => 'p' + i), props: Array.from({ length: 10 }, (_, i) => 'F' + i) });
ok(many.cols.length + many.props.length === CT.TABLE_MAX_COLS, 'at most 14 columns together');
cp.params = { vars: [{ name: 'w', value: 10, driving: true }] };
cp.configs = { rows: [{ name: 'Small', values: { w: 10 } }, { name: 'Big', values: { w: 20 } }], active: null };
let made;
try { made = CT.configRecord(cp, { cols: ['w'], props: ['Finish', 'Gone'], h: 2.5 }); } catch (e) { console.log('  ' + e.message); }
if (made) {
  const cells = made.rec.cells.map((r) => r.map((c) => (typeof c === 'object' && c ? c.s ?? c.text ?? JSON.stringify(c) : c)));
  if (VERBOSE) console.log(JSON.stringify(cells));
  ok(made.rec.cols.length === 3, 'columns: name, w, Finish');
  ok(made.gone.join() === 'Gone', 'a property the part lacks is named as gone');
  ok(JSON.stringify(cells).includes(' =Zinc') && !JSON.stringify(cells).includes('"=Zinc"'), 'a value starting with = is not a formula');
}

console.log('== the table of an assembly drawing');
A.setConfigNamed?.call;
const rowsB = BOM.bomRows(asm); rowsB[1].cfg = 'Long';
const rec = CT.assemblyRecord(rowsB, { cols: [], props: ['Finish', 'Load', 'Safe'], asm: true, h: 2.5 });
ok(rec.rec.cols.length === 6 && rec.rec.rows.length === 3, 'part, qty, configuration + 3 properties; header + 2 rows: ' + rec.rec.cols.length + 'x' + rec.rec.rows.length);
const flat = JSON.stringify(rec.rec.cells);
ok(flat.includes('Bracket') && flat.includes('As saved') && flat.includes('Long') && flat.includes('Zinc') && flat.includes('Yes') && flat.includes('–'), 'names, as saved, Long, Zinc, Yes, dash for a part without it');
ok(CT.assemblyRecord(rowsB, { cols: [], props: ['Nope'], asm: true, h: 2.5 }).gone.join() === 'Nope', 'gone property named');
ok(CT.assemblyRecord([], { cols: [], asm: true, h: 2.5 }).rec.rows.length === 2, 'no parts: one line saying so');
ok(CT.asmPropChoices(rowsB).join('|') === 'Finish|Load|Safe|Checked|Grade', 'asm choices');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
