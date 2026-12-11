#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.358: part-units.js — show/read round trips for each unit and style, bare numbers in the part's unit, the file field.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const PU = await import(path.join(DEV, 'part-units.js'));
const { readUnits } = await import(path.join(DEV, 'drawing-units.js'));
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const frac = { unit: 'in', style: 'fraction', step: 16 }, dec = { unit: 'in' }, ftin = { unit: 'ftin', style: 'fraction', step: 16 };
for (const [u, name] of [[frac, 'fraction'], [dec, 'decimal'], [ftin, 'ftin']]) {
  for (const mm of [0, 25.4, 38.1, 50.8, 12.7, 6.35, 304.8, 914.4]) {
    const back = PU.read(PU.show(mm, 'length', u), 'length', u);
    ok(back.ok && near(back.value, mm), `${name}: ${mm} → ${PU.show(mm, 'length', u)} → ${back.value}`);
  }
  ok(PU.read('2', 'length', u).value === 50.8, name + ': bare 2 is two inches');
  ok(PU.read('1 1/2', 'length', u).value === 38.1, name + ': 1 1/2');
  ok(PU.read('0.5', 'length', u).value === 12.7, name + ': 0.5');
  ok(PU.read('10mm', 'length', u).value === 10, name + ': 10mm is exact');
  ok(PU.read('3/8in', 'length', u).value === 9.525, name + ': 3/8in');
  ok(PU.read('1in + 2', 'length', u).value === 76.2, name + ': 1in + 2');
  ok(PU.read('2*3', 'length', u).value === 152.4, name + ': 2*3');
  ok(PU.read('90', 'angle', u).value === 90 && PU.read('4', 'count', u).value === 4, name + ': angles and counts are not scaled');
}
ok(PU.read('2', 'length', null).value === 2 && PU.read('2in', 'length', null).value === 50.8, 'millimeters: a bare number is mm');
ok(PU.show(10, 'length', { unit: 'in', style: 'fraction', step: 64 }) === '25/64"', 'step 64: 10 mm is 25/64"');
ok(PU.show(10, 'length', dec) === '0.3937' && PU.show(25.4, 'angle', dec) === '25.4', 'decimal; non-lengths as is');
ok(PU.label(50.8, frac) === '2"' && PU.label(50.8, dec) === '2"' && PU.label(5, null) === null, 'labels');
ok(PU.read('2"', 'length', frac).value === 50.8, 'the inch mark');
ok(readUnits({ unit: 'in', style: 'fraction', step: 16 }).step === 16 && PU.unitsFor('mm') === null && PU.choiceOf(frac) === 'infrac', 'choices');
const P = await import(path.join(DEV, 'part.js'));
const p = P.newPart(); p.sizeUnits = frac;
ok(JSON.parse(P.toJSON(p)).sizeUnits.unit === 'in' && P.readPart(P.toJSON(p)).sizeUnits.step === 16, 'file round trip');
const old = JSON.parse(P.toJSON(P.newPart()));
ok(!('sizeUnits' in old) && P.readPart(JSON.stringify(old)).sizeUnits === undefined, 'a file without the key is millimeters');
ok(JSON.parse(P.toJSON(p)).version === JSON.parse(P.toJSON(P.newPart())).version, 'no file version change');
const mm0 = JSON.stringify(P.newPart().features); p.sizeUnits = null; ok(mm0 === '[]', 'unit change touches no feature');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
