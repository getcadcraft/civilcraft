#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part-props.mjs — 0.14 MW.146: a person's own properties on a part (part-props.js): every kind, the limits, pick
 * validation, a choice taken away, the field file, part file and script round trips, files without the key unchanged, and the
 * parts list (number / description fallback, field columns, CSV). No kernel, no browser.
 *   node tools/partcraft-test/test-part-props.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const refused = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message) || (console.log('    said: ' + e.message), false); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js');
const PP = await import(DEV + 'part-props.js');
const SC = await import(DEV + 'script.js');
const S = await import(DEV + 'sketch.js');
const BOM = await import(DEV + 'bom.js');
const PL = await import(DEV + 'asm-parts-list.js');
const A = await import(DEV + 'assembly.js');
const DR = await import(DEV + 'drawing-items-draw.js');

const CH = ['Raw', 'Anodised', 'Painted'];
const mk = (name = 'T') => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [20, 10]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); return p; };
const reopen = (p) => P.readPart(JSON.parse(P.toJSON(p)));

console.log('== files without the key');
const plain = mk();
const before = P.toJSON(reopen(plain));   // a saved file
ok(!before.includes('"props"') && P.toJSON(P.readPart(JSON.parse(before))) === before, 'a part with no fields has no key and saves byte for byte');
for (const f of fs.readdirSync(DEV + 'samples').filter((x) => x.endsWith('.partcraft.json'))) {
  const once = P.toJSON(P.readPart(JSON.parse(fs.readFileSync(DEV + 'samples/' + f, 'utf8'))));
  ok(!JSON.parse(once).props && P.toJSON(P.readPart(JSON.parse(once))) === once, 'sample ' + f + ' unchanged');
}

console.log('== every kind, and the limits');
const p = mk();
const num = PP.addField(p, { name: 'Part number' });
const fin = PP.addField(p, { name: 'Finish', kind: 'pick', choices: [...CH, '', '  '] });
const wt = PP.addField(p, { name: 'Weight', kind: 'number' });
const yn = PP.addField(p, { name: 'Bought', kind: 'yesno' });
const dt = PP.addField(p, { name: 'Checked', kind: 'date' });
ok(PP.fieldsOf(p).length === 5 && fin.choices.join() === CH.join() && num.value === '' && yn.value === false, 'five fields, empty; blank choices dropped');
ok(refused(() => PP.addField(p, { name: 'finish' }), /already has a field/), 'names are unique without regard to case');
ok(refused(() => PP.addField(p, { name: '  ' }), /needs a name/) && refused(() => PP.addField(p, { name: 'x'.repeat(41) }), /40 characters/), 'name 1 to 40');
PP.setValue(p, num.id, '  AB-7 ');
ok(PP.fieldById(p, num.id).value === 'AB-7' && refused(() => PP.setValue(p, num.id, 'x'.repeat(201)), /200/), 'text is trimmed, 200 at most');
PP.setValue(p, wt.id, '0.1');
ok(PP.fieldById(p, wt.id).value === 0.1, 'a number is a number');
PP.setValue(p, wt.id, 0.1 + 0.2);
ok(PP.fieldById(reopen(p), wt.id).value === 0.30000000000000004, '64-bit value kept through the file');
for (const bad of ['12 mm', '1+2', 'Infinity', '0x10', '1,5', NaN]) ok(refused(() => PP.setValue(p, wt.id, bad), /plain number/), 'refused number ' + bad);
PP.setValue(p, dt.id, '2024-02-29');
ok(refused(() => PP.setValue(p, dt.id, '2025-02-29'), /year-month-day/) && refused(() => PP.setValue(p, dt.id, '1/2/2025'), /year-month-day/), 'a date is a real YYYY-MM-DD');
PP.setValue(p, yn.id, true);
ok(refused(() => PP.setValue(p, yn.id, 'yes'), /yes or no/), 'yes or no is a tick');
ok(refused(() => PP.setValue(p, fin.id, 'Blue'), /not one of its choices/) && refused(() => PP.setValue(p, fin.id, 'anodised'), /not one of/), 'a pick must be a choice, exactly');
ok(refused(() => PP.setChoices(p, fin.id, ['Raw', 'raw ']), /twice/) && refused(() => PP.setChoices(p, fin.id, Array.from({ length: 61 }, (_, i) => 'c' + i)), /60 choices/) && refused(() => PP.setChoices(p, fin.id, ['x'.repeat(61)]), /60 characters/), 'choice limits');
const full = mk(); for (let i = 0; i < 100; i++) PP.addField(full, { name: 'F' + i });
ok(refused(() => PP.addField(full, { name: 'one more' }), /100 fields/) && refused(() => PP.readProps({ fields: Array.from({ length: 101 }, (_, i) => ({ name: 'F' + i, kind: 'text' })) }), /100 fields/), '100 fields at most');

console.log('== a choice taken away');
PP.setValue(p, fin.id, 'Anodised');
PP.setChoices(p, fin.id, ['Raw', 'Painted']);
ok(PP.fieldById(p, fin.id).value === 'Anodised' && PP.fieldById(p, fin.id).stale === true, 'the value stays, marked no longer offered');
ok(PP.fieldById(reopen(p), fin.id).stale === true, 'and survives save and open');
PP.setValue(p, fin.id, 'Anodised');
ok(PP.fieldById(p, fin.id).stale === true, 'setting what it already holds changes nothing');
PP.setValue(p, fin.id, 'Painted');
ok(!PP.fieldById(p, fin.id).stale && refused(() => PP.setValue(p, fin.id, 'Anodised'), /not one of/), 'changed: it cannot be chosen again');

console.log('== rename, kind, order, remove');
PP.renameField(p, fin.id, 'Surface');
ok(PP.fieldById(p, fin.id).name === 'Surface' && refused(() => PP.renameField(p, fin.id, 'weight'), /already has/), 'rename');
PP.renameField(p, fin.id, 'Finish');
PP.setKind(p, wt.id, 'text'); ok(PP.fieldById(p, wt.id).value === '0.30000000000000004', 'number to text keeps it');
PP.setKind(p, wt.id, 'date'); ok(PP.fieldById(p, wt.id).value === '', 'a value that does not fit is cleared');
PP.setKind(p, num.id, 'pick'); ok(PP.fieldById(p, num.id).stale === true && PP.fieldById(p, num.id).value === 'AB-7', 'text to pick list keeps the words');
PP.setChoices(p, num.id, ['AB-7']); ok(!PP.fieldById(p, num.id).stale, 'offering it again clears the mark');
PP.setKind(p, num.id, 'text');
ok(PP.moveField(p, fin.id, -1) && PP.fieldsOf(p)[0].name === 'Finish' && !PP.moveField(p, fin.id, -1), 'move');
PP.removeField(p, wt.id);
ok(PP.fieldsOf(p).length === 4, 'remove');
const one = mk(); PP.removeField(one, PP.addField(one, { name: 'a' }).id);
ok(!('props' in one), 'the last field removed takes the key with it');

console.log('== a hand-edited file and a script');
const raw = JSON.parse(P.toJSON(p));
raw.props.fields.find((f) => f.name === 'Finish').value = 'Blue';
ok(refused(() => P.readPart(raw), /Finish cannot be "Blue"/), 'a hand-edited value is refused in words');
ok(P.fileVersion(p) === P.fileVersion(mk()), 'no file version change');
const text = SC.partToScript(p).text;
ok(/^props json \{/m.test(text), 'the script has a props line');
const back = SC.scriptToPart(text);
ok(JSON.stringify((back.part || back).props) === JSON.stringify(p.props), 'and reads back the same');
ok(refused(() => SC.scriptToPart(text.replace('"value":"Painted"', '"value":"Blue"')), /Finish cannot be "Blue"/), 'a script that sets Blue is refused in words');

console.log('== the field file');
const tpl = PP.propsTemplate(p.props);
ok(!/AB-7|"value"|2024-02-29/.test(tpl) && JSON.parse(tpl).cadcraft === 'part-property-fields' && JSON.parse(tpl).v === 1, 'names, kinds and choices, no values');
const q = mk();
const r = PP.loadTemplate(q, PP.readTemplate(tpl));
ok(r.added.length === 4 && PP.fieldsOf(q).every((f) => f.value === '' || f.value === false), 'the same four fields appear, empty');
const own = mk();
PP.addField(own, { name: 'part NUMBER' }); PP.setValue(own, 'u1', 'keep me');
PP.addField(own, { name: 'Bought', kind: 'text' });
PP.addField(own, { name: 'Mine' });
const r2 = PP.loadTemplate(own, PP.readTemplate(tpl));
ok(PP.fieldById(own, 'u1').value === 'keep me' && r2.kept.length === 1 && r2.mismatched.join() === 'Bought' && r2.added.length === 2 && PP.fieldsOf(own).some((f) => f.name === 'Mine'), 'values kept, another kind listed, nothing removed');
ok(refused(() => PP.readTemplate('{'), /not a field file/) && refused(() => PP.readTemplate('{"a":1}'), /not a field file/) && refused(() => PP.readTemplate(tpl.replace('"v": 1', '"v": 2')), /newer/), 'a bad or newer field file is refused');

console.log('== the parts list');
const a1 = mk('Bracket'), a2 = mk('Plate');
for (const [part, nr, finish] of [[a1, 'AB-1', 'Anodised'], [a2, 'AB-2', 'Painted']]) {
  PP.addField(part, { name: 'Part number' }); PP.addField(part, { name: 'Description' }); PP.addField(part, { name: 'Finish', kind: 'pick', choices: CH });
  PP.setValue(part, 'u1', nr); PP.setValue(part, 'u2', part.name + ' text'); PP.setValue(part, 'u3', finish);
}
const asm = A.newAssembly('Asm');
A.insertPart(asm, a1); A.insertPart(asm, a2); A.insertPart(asm, mk('Bare'));
const rows = BOM.bomRows(asm);
ok(rows.map((x) => x.number).join() === 'AB-1,AB-2,' && rows[0].description === 'Bracket text', 'number and description come from the part\'s fields');
asm.parts[rows[0].pid].number = 'TYPED';
ok(BOM.bomRows(asm)[0].number === 'TYPED' && BOM.bomRows(asm)[1].number === 'AB-2', 'the assembly\'s typed number wins');
ok(BOM.propColumns(rows).join() === 'Part number,Description,Finish' && BOM.propCell(rows[1], 'finish') === 'Painted' && BOM.propCell(rows[2], 'Finish') === '', 'field names offered; a part without one is empty');
const csv = BOM.bomCsv(rows, { columns: ['Finish'] }).split('\r\n');
ok(csv[0].endsWith(',Finish') && csv[1].endsWith(',Anodised') && csv[2].endsWith(',Painted') && csv[3].endsWith(',') && new Set(csv.slice(0, 5).map((l) => l.split(',').length)).size === 1, 'CSV has the column');
ok(BOM.bomCsv(rows) === BOM.bomCsv(rows, { columns: [] }) && BOM.bomCsv(rows).split('\r\n')[0] === '﻿' + BOM.BOM_HEADER.map((h) => BOM.csvCell(h)).join(','), 'no columns chosen: the CSV as before');
const pl = PL.newPartsList();
PL.setPropColumn(pl, 'Finish', true);
const listed = PL.partsRows(pl, rows);
ok(PL.listCols(pl).at(-1) === 'p:Finish' && listed.map((x) => x['p:Finish']).join() === 'Anodised,Painted,', 'the drawing list has the column');
const rec = DR.partsRecord(listed, PL.listCols(pl));
ok(JSON.stringify(rec).includes('"Finish"') && JSON.stringify(rec).includes('"Anodised"'), 'and draws it, headed by the field name');
ok(PL.readPartsList(JSON.parse(JSON.stringify(pl))).props.join() === 'Finish' && !PL.readPartsList({ order: [] }).props, 'the choice is kept with the drawing');
PL.setPropColumn(pl, 'finish', false);
ok(!pl.props, 'taken off, no key left');
const again = A.readAssembly(JSON.parse(A.toJSON(asm)));
ok(BOM.bomRows(again)[1].number === 'AB-2' && BOM.propCell(BOM.bomRows(again)[1], 'Finish') === 'Painted', 'an assembly file keeps the fields of its parts');

console.log('\n== MW.1021: codes in braces and worked-out properties');
{
  const PC = await import(DEV + 'prop-codes.js');
  const look = (k) => (Object.hasOwn({ a: '1', b: '{a}' }, k) ? { a: '1', b: '{a}' }[k] : null);
  ok(PC.fillCodes('{a} {x} {b} {{a}} {', look) === '1 {x} {a} {1} {', 'known codes filled once, unknown left, nested: the inner one, a lone brace stays');
  ok(PC.fillCodes('{__proto__} {constructor} {toString}', look) === '{__proto__} {constructor} {toString}', 'hostile names come back as typed');
  ok(PC.fillNote('{dia}12 {a} {widht} {square} {\\H0.7x;{a}} \\{a\\}', look) === 'Ø12 1 \\{widht\\} \\{square\\} {\\H0.7x;1} \\{a\\}', 'a note: diameter sign, unknown and symbol names keep their braces');

  const w = mk('Plate');
  w.params = { vars: [{ name: 'width', expr: '120' }, { name: 'height', expr: '80' }, { name: 'thickness', expr: '3' }], links: [] };
  const make = (name, line) => { const f = PP.addField(w, { name, kind: 'formula' }); PP.setValue(w, f.id, line); return f; };
  const cut = make('Cut size', '{width} x {height} x {thickness}'), area = make('Blank area', '{width*height/1e6} m2'), steel = make('Order', '{prop:Cut size} steel'), bare = make('Bare', '{cut size}; {widht}; {__proto__}; {constructor}');
  const say = (f) => PP.valueTextOf(w, f);
  ok(say(cut) === '120 x 80 x 3' && say(area) === '0.0096 m2' && say(steel) === '120 x 80 x 3 steel', 'worked out: ' + [say(cut), say(area), say(steel)].join(' | '));
  ok(say(bare) === '120 x 80 x 3; {widht}; {__proto__}; {constructor}', 'a bare property name; a slip and hostile names stay');
  w.params.vars[0].expr = '150';
  ok(say(cut) === '150 x 80 x 3' && say(steel) === '150 x 80 x 3 steel', 'follows a parameter');
  w.sizeUnits = { unit: 'in' };
  ok(say(cut) === '5.9055 x 3.1496 x 0.1181' && say(area) === '0.012 m2', 'lengths in the part unit, a sum as a bare number: ' + say(cut));
  delete w.sizeUnits;
  const long = make('Long', 'x'.repeat(200));
  ok(say(long).length === 200 && refused(() => PP.setValue(w, long.id, 'x'.repeat(201)), /200/), 'a 200 character line, and no longer');
  const a = make('A', '{B}'), b = make('B', 'see {prop:A}'), me = make('Me', '{Me}{Me}'), user = make('User', '{A}!');
  ok(say(a) === 'Circular' && say(b) === 'Circular' && say(me) === 'Circular' && say(user) === 'Circular!' && say(cut) === '150 x 80 x 3', 'a circle says so; the others still work');
  PP.removeField(w, long.id);
  let prev = make('N0', '{width}');
  for (let i = 1; PP.fieldsOf(w).length < 100; i++) prev = make('N' + i, `{N${i - 1}}{N${i - 1}}{N${i - 1}}{N${i - 1}}`);
  const t0 = Date.now();
  ok(say(prev).length <= 500 && Date.now() - t0 < 5000, 'a chain that multiplies stays short and quick');
  for (const f of PP.fieldsOf(w).filter((x) => /^N\d/.test(x.name))) PP.removeField(w, f.id);
  PP.renameField(w, cut.id, 'Cut');
  ok(say(steel) === '{prop:Cut size} steel', 'a renamed property is not followed: the code shows as typed');
  PP.renameField(w, cut.id, 'Cut size');
  const back = reopen(w);
  ok(JSON.parse(P.toJSON(w)).version === 143 && PP.fieldsOf(back)[0].kind === 'formula' && PP.valueTextOf(back, PP.fieldsOf(back)[0]) === '150 x 80 x 3', 'file version 143; reads back');
  ok(JSON.parse(P.toJSON(mk())).version < 143, 'a part without one keeps its version');
  const pn = make('Part number', 'P-{width}');
  ok(PP.standardText(w, 'number') === 'P-150', 'a worked-out part number is worked out');
  const asm2 = A.newAssembly('a'); A.insertPart(asm2, w, 'plate');
  const row = BOM.bomRows(asm2)[0];
  ok(row.props.get('cut size') === '150 x 80 x 3' && row.number === 'P-150', 'and in the bill of materials');
  ok(BOM.propField(w, 'Cut size') === null && refused(() => BOM.setPropValue(w, 'Cut size', 'x'), /worked out/), 'not typed in the list');
  PP.setKind(w, pn.id, 'text');
  ok(pn.value === 'P-{width}', 'turned into text it keeps the line');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
