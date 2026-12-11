#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-variables.mjs: the model's variables (0.14 MW.274; variables.js, the name lookup of lencalc.js, units.js).
 *   node tools/modelcraft-test/test-variables.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' — ' + d : '')); };
const close = (a, b, tol = 1e-12) => Math.abs(a - b) <= tol;

const I = await imp('i18n.js');
I.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const V = await imp('variables.js'), U = await imp('units.js'), C = await imp('lencalc.js'), M = await imp('model.js');
const IN = 0.0254;

console.log('== names');
const C0 = U.variableContext('mm');
for (const n of ['width', 'shelf', 'half', 'ancho', 'Höhe', 'ширина', '幅', '_a1', 'side_2']) ok(V.nameProblem(n, C0.isUnit) === null, `"${n}" is a name`, V.nameProblem(n, C0.isUnit));
for (const n of ['m', 'mm', 'MM', 'ft', 'in', 'cm', 'km', 'yd', 'mil', 'e3', 'x3', 'x', 'abs', 'floor']) ok(V.nameProblem(n, C0.isUnit) === 'unit', `"${n}" is refused (reads as something else)`, V.nameProblem(n, C0.isUnit));
for (const n of ['2a', 'a b', 'a-b', 'a.b', '=a']) ok(V.nameProblem(n, C0.isUnit) === 'chars', `"${n}" is refused (characters)`);
ok(V.nameKey('Café') === V.nameKey('CAFÉ'), 'names compare without case and Unicode-normalized');

console.log('== dependency order, loops, unknown names');
const atom = U.lengthAtom('mm'), opt = { plain: 0.001 };
let r = V.evalAll([{ name: 'inner', text: 'half - shelf' }, { name: 'half', text: 'width/2' }, { name: 'width', text: '2.4m' }, { name: 'shelf', text: '18mm' }, { name: 'n', text: '3' }], atom, opt);
ok(!r.errors.size && close(r.values.get('inner').value, 1.182) && r.values.get('inner').unit === 1, 'used before defined: resolved in order', JSON.stringify([...r.values]));
ok(r.values.get('n').unit === 0 && r.values.get('n').value === 3, 'a plain number stays a number (not scaled by the model unit)');
r = V.evalAll([{ name: 'a', text: 'b*2' }, { name: 'b', text: 'a/2' }, { name: 'c', text: 'a+1' }, { name: 'd', text: 'nothing+1' }, { name: 'e', text: 'e+1' }], atom, opt);
ok(r.errors.get('a').code === 'loop' && r.errors.get('b').code === 'loop' && r.errors.get('e').code === 'loop', 'loops are found, also a name using itself');
ok(r.errors.get('c').code === 'broken' && r.errors.get('d').code === 'name' && r.errors.get('d').text === 'nothing', 'one that uses a looped one has no value; an unknown name is named');
const chain = Array.from({ length: 1500 }, (_, i) => ({ name: 'v' + i, text: i ? `v${i - 1}+1` : '0' })).reverse();
r = V.evalAll(chain, atom, opt);
ok(!r.errors.size && r.values.get('v1499').value === 1499, 'a chain of 1500 does not overflow');

console.log('== the calculator with the lookup (millimeters)');
const vars = [{ name: 'width', text: '2.4m' }, { name: 'shelf', text: '18mm' }, { name: 'count', text: '3' }];
const names = U.variableNames(vars, 'mm');
U.setLengthNames(() => names);
ok(close(U.parseLength('=width/2', 'mm'), 1.2), '=width/2 → 1.2 m');
ok(close(U.parseLength('width-2*shelf', 'mm'), 2.364), 'width-2*shelf → 2.364 m');
ok(close(U.parseLength('WIDTH', 'mm'), 2.4), 'one name alone, any case');
let v = U.parseValue('=width/2,shelf*10', 'mm');
ok(v.kind === 'list' && close(v.vs[0], 1.2) && close(v.vs[1], 0.18), '=width/2,shelf*10 → 1.2 m, 180 mm', JSON.stringify(v));
v = U.parseValue('<width,0,=shelf>', 'mm');
ok(v.kind === 'rel' && close(v.p[0], 2.4) && close(v.p[2], 0.018), 'in an offset too');
ok(close(U.parseLength('count*shelf', 'mm'), 0.054) && close(U.parseLength('count+1m', 'mm'), 1.003), 'a number multiplies, and adds as model units');
v = U.parseValue('=count', 'mm');
ok(v.num === 3, '=count is the number 3 for angles and factors', JSON.stringify(v));
v = U.parseValue('width*shelf', 'mm');
ok(v.kind === 'error' && /area/.test(v.message), 'length times length is refused', JSON.stringify(v));
v = U.parseValue('=widht/2', 'mm');
ok(v.kind === 'error' && v.message.includes('no variable called widht') && v.message.includes('width'), 'unknown name: named, with the closest', v.message);
v = U.parseValue('widht,shelf', 'mm');
ok(v.kind === 'error' && v.message.includes('widht'), 'also in a pair', JSON.stringify(v));
ok(U.parseValue('3x', 'mm').kind === 'array' && U.parseValue('*3', 'mm').kind === 'array' && U.parseValue('/3', 'mm').kind === 'divide' && U.parseValue('24s', 'mm').kind === 'sides', '3x *3 /3 24s keep their meaning');
ok(close(U.parseLength('2*450mm', 'mm'), 0.9) && close(U.parseLength('=2*450mm', 'mm'), 0.9) && close(U.parseLength('=3m', 'mm'), 3), 'ordinary lengths, with or without =');
ok(close(U.parseLength('round(width/7)', 'mm'), Math.round(2.4 / 7)), 'functions still work around a name', U.parseLength('round(width/7)', 'mm'));

console.log('== feet and inches');
U.setLengthNames(null);
const fv = [{ name: 'wall', text: "12' 6 1/2\"" }, { name: 'stud', text: '1 1/2"' }, { name: 'gap', text: '16' }];
const fnames = U.variableNames(fv, 'ft-in');
U.setLengthNames(() => fnames);
ok(close(U.parseLength('wall-2*stud', 'ft-in'), (150.5 - 3) * IN), "wall-2*stud in feet and inches");
ok(close(U.parseLength('=gap+stud', 'ft-in'), 17.5 * IN), 'a bare-number variable added to a length is inches');
ok(close(U.parseLength("12'-wall/2", 'ft-in'), (144 - 75.25) * IN), "12'-wall/2", U.parseLength("12'-wall/2", 'ft-in'));

console.log('== no variables: as before');
U.setLengthNames(null);
ok(U.parseLength('width', 'mm') === null && U.parseValue('width', 'mm') === null, 'a word is still not a length');
v = U.parseValue('=width', 'mm');
ok(v.kind === 'error' && v.message.includes('no variable called width'), 'with = it is named in the refusal', JSON.stringify(v));
const plainCalc = C.calc('width', () => null);
ok(!plainCalc.ok && plainCalc.code === 'length' && !('number' in C.calc('2', () => ({ value: 2, unit: false }))), 'lencalc without a lookup is unchanged');

console.log('== changes to the list');
const ctx = U.variableContext('mm');
let list = [];
for (const [n, t] of [['width', '2.4m'], ['shelf', '=18mm'], ['half', 'width/2']]) { const x = V.addVariable(list, n, t, ctx); ok(x.ok, `add ${n}`, JSON.stringify(x)); list = x.vars; }
ok(list[1].text === '18mm', 'a leading = is not kept');
let x = V.setText(list, 'width', 'half*2', ctx);
ok(!x.ok && x.code === 'loop', 'width = half*2 is refused as a loop', JSON.stringify(x));
ok(V.addVariable(list, 'WIDTH', '1', ctx).code === 'exists' && V.addVariable(list, 'mm', '1', ctx).code === 'badname_unit' && V.addVariable(list, 'q', 'nope', ctx).code === 'name', 'taken, a unit, unknown name');
x = V.renameVariable(list, 'width', 'breite', ctx);
ok(x.ok && x.vars[2].text === 'breite/2', 'a rename rewrites other values', JSON.stringify(x.vars));
ok(V.usedIn('=width/2,shelf*10', list).join() === 'width,shelf', 'usedIn');
ok(V.toCsv(list.slice(0, 2)) === 'width,2.4m\nshelf,18mm', 'CSV: two lines');
const rows = V.parseCsv('name,value\n"half","width/2"\nwidth\t3m\nmm,1\nloop,loop\nin2,"6 1/2"""\nlater,deep*2\ndeep;width');
let m = V.importRows([{ name: 'width', text: '2.4m' }], rows, ctx);
ok(m.changed === 1 && m.added === 4 && m.skipped.map((s) => s.name).join() === 'mm,loop', 'import: rows in any order; bad ones left out', JSON.stringify(m));
ok(m.vars.find((q) => q.name === 'in2').text === '6 1/2"', 'quoted inch mark');

console.log('== the file');
const model = new M.Model();
ok(!('variables' in model.toJSON()), 'no variables: no key');
model.change('v', (mm) => { mm.variables = list; }, []);
const j = JSON.parse(JSON.stringify(model.toJSON()));
const b = new M.Model(); b.load(j);
ok(JSON.stringify(b.variables) === JSON.stringify(list), 'saved and opened');
model.undo();
ok(model.variables.length === 0, 'undo takes them back');
model.redo();
ok(model.variables.length === 3, 'redo');
b.load({ ...j, variables: [{ name: '1bad', text: '1' }, { name: 'a', text: 5 }, null, { name: 'ok', text: '1' }, { name: 'OK', text: '2' }] });
ok(b.variables.length === 1 && b.variables[0].name === 'ok', 'a file is checked on open');
b.reset();
ok(b.variables.length === 0, 'New starts with none');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
