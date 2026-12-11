/* SPDX-License-Identifier: Apache-2.0 */
// node lib/tables/test/formula-test.mjs — formula columns (MW.203): the reader, the units, the errors, a loop, totals. Every expected value is worked out beside it.
import { cleanFormulas, withFormulas, checkFormula, namesOf, describeError, MAX_FORMULAS } from '../formula.js';
import { applyLayout, toSheet } from '../table.js';

let good = 0, bad = 0;
const ok = (c, label, detail = '') => { if (c) good++; else { bad++; console.log('  FAIL ' + label + (detail !== '' ? ' (' + JSON.stringify(detail) + ')' : '')); } };
const same = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, [a, b]);

// three doors, mm: 900 x 2100, 750 x 2000, 1200 x 2400
const T = {
  key: 'doors', title: 'Doors', head: ['Mark', 'Width (mm)', 'Height (mm)', 'Count', 'Fire rating'],
  cols: [{ id: 'mark', kind: 'text' }, { id: 'width', kind: 'length', sum: false }, { id: 'height', kind: 'length', sum: false }, { id: 'count', kind: 'count' }, { id: 'prop-firerating', kind: 'text', prop: 'FireRating' }],
  rows: [['D1', '900', '2100', '1', 'EI30'], ['D2', '750', '2000', '1', ''], ['D3', '1200', '2400', '2', '60']],
  vals: [[null, 900, 2100, 1, null], [null, 750, 2000, 1, null], [null, 1200, 2400, 2, null]], ids: [[1], [2], [3]], total: ['Count: 3'], note: '',
};
const fmt = { count: (n) => String(n), length: (n) => n + ' mm', area: (n) => (n / 1e6).toFixed(2) + ' m²', volume: (n) => (n / 1e9).toFixed(3) + ' m³' };
const run = (...f) => withFormulas(T, f.map((x, i) => ({ id: 'f' + i, label: x.label || 'F' + i, ...x })), { fmt });
const col = (r, i = 0) => r.table.rows.map((row) => row[T.head.length + i]);
const val = (r, i = 0) => r.table.vals.map((row) => row[T.head.length + i]);
const kind = (r, i = 0) => r.table.cols[T.head.length + i].kind;
const err = (expr) => checkFormula(T, { label: 'X', expr }).error;
const say = (expr) => describeError(err(expr));

// the brief's two columns
let r = run({ label: 'Area', expr: 'width * height' }, { label: 'Check', expr: 'if(width < 0.8, "narrow", "ok")' });
same(col(r, 0), ['1.89 m²', '1.50 m²', '2.88 m²'], 'areas in m²');
same(val(r, 0), [1890000, 1500000, 2880000], 'areas in mm²');
ok(kind(r, 0) === 'area' && kind(r, 1) === 'text', 'kinds', [kind(r, 0), kind(r, 1)]);
same(col(r, 1), ['ok', 'narrow', 'ok'], 'a plain number beside a length is in metres');
same(r.table.total, ['Count: 3', '', '', '', '', '6.27 m²', ''], 'the schedule’s own total gets the sum: 1.89 + 1.50 + 2.88');
ok(r.table.totalVals[5] === 6270000, 'and the number', r.table.totalVals);
ok(r.errors.length === 0 && T.head.length === 5 && T.total.length === 1, 'the table given is left alone', r.errors);

// the unit a plain number is read in belongs to the formula
same(col(run({ expr: 'if(width < 800, "narrow", "ok")', unit: 'mm' })), ['ok', 'narrow', 'ok'], 'in mm');
same(col(run({ expr: 'if(width < 2.5, "narrow", "ok")', unit: 'ft' })), ['ok', 'narrow', 'ok'], 'in feet: 2.5 ft = 762');
same(col(run({ expr: 'if(width < 800 * mm, 1, 0)' })), ['0', '1', '0'], 'a unit written as a name');
same(col(run({ expr: 'width + 0.1' })), ['1000 mm', '850 mm', '1300 mm'], 'adding 0.1 m');
same(col(run({ expr: 'max(width, 1)' })), ['1000 mm', '1000 mm', '1200 mm'], 'max with a plain number');
same(col(run({ expr: 'min(1, width, 0.8)' })), ['800 mm', '750 mm', '800 mm'], 'min with the number first');
// units algebra
ok(kind(run({ expr: 'width * height * 0.04' })) === 'area', 'a factor keeps the power');
ok(kind(run({ expr: 'width * height * width' })) === 'volume', 'volume');
ok(kind(run({ expr: 'width * height / width' })) === 'length', 'divide takes a power off');
ok(kind(run({ expr: 'width / height' })) === 'number' && col(run({ expr: 'round(width / height, 2)' }))[0] === '0.43', 'a ratio: 900/2100 = 0.4286');
ok(kind(run({ expr: 'width ^ 2' })) === 'area', 'squared');
ok(kind(run({ expr: 'count + count' })) === 'count' && kind(run({ expr: 'count * 2' })) === 'number', 'a count stays a count only added');
same(col(run({ expr: 'round(width * height * 0.6, 1)' })), ['1.10 m²', '0.90 m²', '1.70 m²'], 'glazed area 1.134, 0.9, 1.728 m² to one place');
same(col(run({ expr: 'abs(width - height)' })), ['1200 mm', '1250 mm', '1200 mm'], 'abs');
same(col(run({ expr: '[Width] * 2', unit: 'm' })), ['1800 mm', '1500 mm', '2400 mm'], 'a heading in brackets, without its unit');
same(col(run({ expr: 'mark = "d2"' })), ['No', 'Yes', 'No'], 'words compare without case');
same(col(run({ expr: 'if([Fire rating] = "", "none", FireRating)' })), ['EI30', 'none', '60'], 'a property by heading and by name');
same(col(run({ expr: 'FireRating * 2' })), ['not a number', '', '120'], 'a property used as a number; empty stays empty');
same(col(run({ expr: 'width / (count - 1)' })), ['÷0', '÷0', '1200 mm'], 'divide by nothing');
same(col(run({ expr: 'count * 1.5', decimals: 2 })), ['1.50', '1.50', '3.00'], 'decimals');
// an earlier formula
r = run({ label: 'Area', expr: 'width * height' }, { label: 'Glazed', expr: 'Area * 0.6' }, { label: 'Big', expr: 'if(Area > 2, "big", "")' });
same(col(r, 1), ['1.13 m²', '0.90 m²', '1.73 m²'], 'uses the formula above');
same(col(r, 2), ['', '', 'big'], 'a plain number beside an area is m²');
same(namesOf(r.table).slice(-3), ['Area', 'Glazed', 'Big'], 'names');

// errors, in words
r = run({ label: 'Area', expr: 'width * height' }, { label: 'Wrong', expr: 'width + Area' });
same(col(r, 1), ['units?', 'units?', 'units?'], 'the cell shows the word');
ok(r.errors.length === 1 && describeError(r.errors[0].error) === 'adds a length to an area', 'adds a length to an area', r.errors);
ok(r.table.total[6] === '', 'no total for a wrong column');
ok(say('width < height * width') === 'compares a length with an area', 'compare', say('width < height * width'));
ok(say('width - width * width') === 'subtracts an area from a length', 'subtract');
ok(say('width + count') === 'adds a length to a count', 'count is not a length', say('width + count'));
ok(say('mark * 2') === 'it does arithmetic with words', 'words');
ok(err('width * width * width * width').code === 'power' && err('1 / width').code === 'power', 'powers refused');
ok(err('nothing + 1').code === 'unknown' && err('width +').code === 'syntax' && err('').code === 'empty', 'unknown, syntax, empty');
ok(err('sqrt(width)').code === 'unsupported' && err('eval("1")').code === 'unsupported' && err('width & mark').code === 'unsupported', 'only what is listed');
ok(err('if(width < 1, "a", width)').code === 'ifmix' && err('if(mark, 1, 2)').code === 'iftest' && err('if(1, 2)').code === 'args', 'if');
ok(err('constructor').code === 'unknown' && err('__proto__').code === 'unknown' && err('toString').code === 'unknown', 'no way into the program’s own objects');
ok(err('X * 2').code === 'loop', 'a formula naming itself', err('X * 2'));
r = run({ label: 'A', expr: 'B + 1' }, { label: 'B', expr: 'width' });
ok(r.errors[0].error.code === 'loop', 'naming a formula below is refused', r.errors);
r = run({ label: 'A', expr: 'width + Area' }, { label: 'B', expr: 'A * 2' });
ok(r.errors[1].error.code === 'badref', 'a formula on a wrong one', r.errors);

// the saved record
let c = cleanFormulas([{ label: ' Area ', expr: 'width*height', unit: 'mm', decimals: 3, junk: 1 }, { label: 'Bad', expr: 'width +' }, { label: '', expr: '1' }, { label: 'area', expr: '2' }]);
same(c.formulas, [{ id: 'area', label: 'Area', expr: 'width*height', unit: 'mm', decimals: 3 }], 'cleaned');
same(c.errors.map((e) => e.code), ['syntax', 'nolabel', 'twice'], 'errors named');
c = cleanFormulas([{ label: 'A', expr: 'B' }, { label: 'B', expr: 'C + 1' }, { label: 'C', expr: 'A' }, { label: 'D', expr: 'width' }]);
ok(c.formulas.length === 1 && c.errors.every((e) => e.code === 'loop') && c.errors.length === 3, 'a loop is refused', c);
ok(cleanFormulas(Array.from({ length: 20 }, (_, i) => ({ label: 'f' + i, expr: '1' }))).formulas.length === MAX_FORMULAS, 'at most ' + MAX_FORMULAS);
ok(cleanFormulas('nonsense').formulas.length === 0 && cleanFormulas(null).errors.length === 0, 'never throws');

// totals and the workbook through the engine
r = run({ label: 'Area', expr: 'width * height' }, { label: 'Ratio', expr: 'width / height' });
let laid = applyLayout(r.table, { totals: 'grand' }, { fmt });
const tot = laid.lines.at(-1);
ok(tot.cells[5] === '6.27 m²' && tot.vals[5] === 6270000 && tot.vals[6] === null, 'grand total sums an area, not a ratio', tot);
laid = applyLayout(r.table, {}, { fmt });
ok(laid.lines.at(-1).vals[5] === 6270000, 'the schedule’s own total carries the number', laid.lines.at(-1));
const sheet = toSheet(laid, { convert: { area: (n) => n / 1e6, number: (n) => n } });
ok(sheet.rows[1][5].v === 1.89 && sheet.rows.at(-1)[5].v === 6.27 && typeof sheet.rows[1][6].v === 'number', 'number cells in the workbook', [sheet.rows[1], sheet.rows.at(-1)]);

console.log(good + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
