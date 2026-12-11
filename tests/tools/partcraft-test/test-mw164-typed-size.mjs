#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw164-typed-size.mjs — MW.164: sums, fractions and units typed in PartCraft's size boxes (typed-size.js).
 *   node tools/partcraft-test/test-mw164-typed-size.mjs
 */
import fs from 'node:fs';
import { init, missing } from '../../public_html/assets/apps/partcraft/dev/i18n.js';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL('lang/en.json', DEV), 'utf8')) });
const { readSize, isFormula, MAX_TEXT } = await import('../../public_html/assets/apps/partcraft/dev/typed-size.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const is = (text, want, kind = 'length') => { const r = readSize(text, { kind }); ok(r.ok && r.value === want, `${kind} ${JSON.stringify(text)} → ${want} (got ${r.ok ? r.value : r.why})`); };
const refused = (text, why, kind = 'length') => { const r = readSize(text, { kind }); ok(!r.ok && why.test(r.why), `${kind} ${JSON.stringify(text)} refused ${why} (got ${r.ok ? r.value : r.why})`); };

// the acceptance examples
is('20+5', 25); is('(30-4)/2', 13); is('1 1/2in', 38.1); is('3 cm', 30); is('3/4', 0.75); is('25.4*2', 50.8); is('1/4in', 6.35); is('90/2', 45, 'angle'); is('2+2', 4, 'count');
// fractions and mixed numbers; 1-1/2 is a subtraction
is('1 1/2', 1.5); is('1-1/2', 0.5); is('1 - 1/2', 0.5); is('-1 1/2', -1.5); is('2 3/8"', 60.325); is('3/8in', 9.525); is('1/4 in', 6.35); is('10/1 1/2', 6.66666666666667);
// units
is('1in', 25.4); is('2"', 50.8); is('1ft', 304.8); is("1'", 304.8); is('2m', 2000); is('1\' 6"', 457.2); is('1ft 6in', 457.2); is('1ft6in', 457.2); is('1\' 6 1/2"', 469.9); is("1' 1/2\"", 317.5); is('-1\' 6"', -457.2);
is('1in + 2mm', 27.4); is('1in+2', 27.4); is('3*1in', 76.2); is('(1+1)in', 50.8); is('(2*3) cm', 60); is('100mm/4', 25); is('2”', 50.8);
is('10 × 2', 20); is('9 ÷ 3', 3); is('−5 + 8', 3); is('0.1+0.2', 0.3); is('2*-3', -6); is('--5', 5);
// the old entries
is('⌀12', 12); is('Ø 12', 12); is('R5', 5); is('r5', 5); is('12.5mm', 12.5); is('12.5 MM', 12.5); is('45°', 45, 'angle'); is('45 deg', 45, 'angle'); is('(90/2)°', 45, 'angle'); is('1e3', 1000); is('.5', 0.5); is('5.', 5); is('-7', -7); is('⌀(30-4)/2', 13);
is('0.1234567890123456', 0.1234567890123456); is('12mm', 12, 'angle'); is('12°', 12);
is('6', 6, 'count'); is('12/3', 4, 'count'); is('7*0.5', 3.5, 'number');
// refusals, in words
refused('2 +', /^Could not read '2 \+'\.$/); refused('', /Type a number/); refused('abc', /Could not read/); refused('(2', /Could not read/); refused('2)', /Could not read/); refused('1 000', /Could not read/); refused('1,5', /Could not read/); refused('1 3/2', /Could not read/); refused('2^2', /Could not read/);
refused('2in*3mm', /Units cannot be multiplied/); refused('(2mm)in', /Units cannot be multiplied/); refused('2mm in', /Units cannot be multiplied/); refused('(2mm*3mm)', /multiplied/);
refused('1in/2mm', /cannot be divided by a unit/); refused('2/(1in)', /number cannot be divided by a unit/); refused('1/0', /divide by zero/); refused('1e999', /does not give a number/); refused('1e200*1e200', /does not give a number/);
refused('90deg', /length, not an angle/); refused('1in', /degrees, not a length/, 'angle'); refused('2mm+1', /plain number, without a unit/, 'count');
refused('5/2', /^A count has to be a whole number \(it came out 2\.5\)\.$/, 'count'); refused('1in', /without a unit/, 'number');
refused('1+'.repeat(120) + '1', /too long/); ok(readSize('1+'.repeat(99) + '1').ok && MAX_TEXT === 200, 'a 199-character sum is read');
refused('('.repeat(21) + '1' + ')'.repeat(21), /brackets/); ok(readSize('('.repeat(20) + '1' + ')'.repeat(20)).ok, '20 brackets deep is read'); refused('-'.repeat(25) + '1', /brackets/);

// what goes to the parameters instead
ok(isFormula('=width/2') && isFormula('width/2', ['width']) && isFormula('width / 2') && isFormula('widht*2', ['width']), 'names and = are equations');
ok(isFormula('pi*2') && isFormula('sqrt(9)') && isFormula('2^2') && isFormula('0.5rad') && isFormula('7%3'), 'functions, pi, rad and ^ % stay with the equations');
ok(isFormula('R5', ['R5']) && !isFormula('R5', ['width']) && !isFormula('R5'), 'R5 is a radius unless the part has a parameter R5');
for (const s of ['20+5', '(30-4)/2', '1 1/2in', '3 cm', "1ft 6in", '1\' 6"', '1e3', '⌀12', '12.5 MM', '45°', '1,5', '2 +', '90 deg']) ok(!isFormula(s, ['width']), JSON.stringify(s) + ' is not an equation');

const src = fs.readFileSync(new URL('typed-size.js', DEV), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
ok(!/\beval\s*\(|\bFunction\s*\(|new\s+Function/.test(src), 'typed-size.js never uses eval or Function');
ok(missing().length === 0, 'every word is in en.json: ' + missing().join());
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
