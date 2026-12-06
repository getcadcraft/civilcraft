#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-expect.mjs — MW.52: what a part must stay true to (expect.js): every kind, every comparison, the tolerance, expressions of
 * the parameters, "not measured", limits and damaged lists; the part file (written only when used, an older file byte-identical,
 * file version unchanged) and the pcscript `expect` statement (parse, write, exact round trip, errors with line numbers, nothing
 * replaced). Built in Node with manifold-3d (the mesh kernel); the page is checked in browser-expect.mjs, the command line in
 * test-expect-cli.mjs.
 *   node tools/partcraft-test/test-expect.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const X = await import(DEV + 'expect.js');
const SC = await import(DEV + 'script.js');
const PP = await import(DEV + 'params-part.js');
const K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const BOX = `pcscript 1
part "Box"
param width = 100
sketch Sketch1
  on top
  point p1 0, 0
  point p2 100, 0
  point p3 100, 40
  point p4 0, 40
  line l1 p1 p2
  line l2 p2 p3
  line l3 p3 p4
  line l4 p4 p1
  coincident p1 O
  horizontal l1
  horizontal l3
  vertical l2
  vertical l4
  distance l1 = width
  distance l2 40
extrude Extrude1
  sketch Sketch1
  depth 10
`;
const EXPECTS = `
expect size x <= 120
expect volume between 39000, 41000
expect bodies = 1
`;
const build = (part) => K.regenerate(part, M);
const load = (text) => SC.scriptToPart(text).part;
const run = (part) => X.evaluateExpects(part, build(part));
const setWidth = (part, w) => { part.params.vars.find((v) => v.name === 'width').expr = String(w); PP.applyPartParams(part); };

section('measuring: every kind');
{
  const part = load(BOX);
  const b = build(part);
  const all = X.measureFor(X.EXPECT_KINDS, b, { density: 2.7 });
  ok(near(all.volume, 40000, 1e-6), `volume of the 100 x 40 x 10 box: ${all.volume}`);
  ok(near(all.area, 2 * (4000 + 1000 + 400), 1e-6), `area ${all.area}`);
  const sizes = [all['size x'], all['size y'], all['size z']].sort((p, q) => p - q);
  ok(near(sizes[0], 10, 1e-6) && near(sizes[1], 40, 1e-6) && near(sizes[2], 100, 1e-6), `sizes along the three axes: ${sizes}`);
  ok(near(all.mass, 40000 * 2.7 / 1000, 1e-9), `mass with 2.7 g/cm3: ${all.mass} g`);
  ok(all.bodies === 1, 'bodies 1');
  ok(near(all.wall, 10, 1e-4), `wall of a solid block = its thinnest direction: ${all.wall}`);
  ok(X.measureFor(['mass'], b, {}).mass === null && X.measureFor(['mass'], b, { density: 0 }).mass === null, 'mass without a density is null (not measured)');
  ok(Object.keys(X.measureFor(['volume'], b)).join() === 'volume', 'only the kinds asked for are measured (no wall unless asked)');
  ok(X.measureFor(X.EXPECT_KINDS, null).volume === null && X.measureFor(['size x'], { stats: null })['size x'] === null, 'no solid: nothing measured');
  ok(X.measureFor(['bodies'], { stats: { bodies: 3, volume: 1, area: 1, bbox: null } }).bodies === 3, 'bodies counted from the build');
}
section('wall: a hollow box with 2 mm walls');
{
  const outer = M.Manifold.cube([20, 20, 20], true), inner = M.Manifold.cube([16, 16, 16], true);
  const h = outer.subtract(inner).getMesh();
  const mesh = { positions: Float64Array.from({ length: h.vertProperties.length / h.numProp * 3 }, (_, i) => h.vertProperties[Math.floor(i / 3) * h.numProp + (i % 3)]), indices: h.triVerts };
  const built = { mesh, stats: { volume: 8000 - 4096, area: 0, bbox: null, bodies: 1 } };
  const w = X.measureFor(['wall'], built).wall;
  ok(near(w, 2, 1e-3), `thinnest wall 2 mm measured: ${w}`);
  const r = X.checkExpects([{ id: 'e1', kind: 'wall', op: '>=', value: 3 }], { wall: w }, new Map());
  ok(r[0].ok === false && /Expected wall >= 3, it is 2/.test(r[0].text), `wall >= 3 fails with the measured 2: "${r[0].text}"`);
  ok(X.checkExpects([{ id: 'e1', kind: 'wall', op: '>=', value: 1.2 }], { wall: w }, new Map())[0].ok === true, 'wall >= 1.2 holds');
}
section('comparisons, tolerance, expressions, not measured');
{
  const c = (e, v, vars = new Map()) => X.checkExpects([{ id: 'e1', ...e }], { [e.kind]: v }, vars)[0];
  ok(c({ kind: 'volume', op: '<', value: 10 }, 9.99).ok && !c({ kind: 'volume', op: '<', value: 10 }, 10).ok, '< is strict');
  ok(c({ kind: 'volume', op: '<=', value: 10 }, 10).ok && !c({ kind: 'volume', op: '<=', value: 10 }, 10.001).ok, '<= includes the limit');
  ok(c({ kind: 'volume', op: '<=', value: 100 }, 100.00000000001).ok, '<= forgives a rounding error of 1e-9');
  ok(c({ kind: 'volume', op: '>', value: 10 }, 10.5).ok && !c({ kind: 'volume', op: '>', value: 10 }, 10).ok, '> is strict');
  ok(c({ kind: 'volume', op: '>=', value: 10 }, 10).ok && !c({ kind: 'volume', op: '>=', value: 10 }, 9.9).ok, '>= includes the limit');
  ok(c({ kind: 'area', op: '=', value: 100 }, 100.00000001).ok && !c({ kind: 'area', op: '=', value: 100 }, 100.01).ok, '= uses the default tolerance (0.000001 of the number)');
  ok(c({ kind: 'area', op: '=', value: 100, tol: 0.05 }, 100.04).ok && !c({ kind: 'area', op: '=', value: 100, tol: 0.05 }, 100.06).ok, '= within a given tolerance');
  ok(c({ kind: 'volume', op: 'between', value: 39000, value2: 41000 }, 40000).ok && c({ kind: 'volume', op: 'between', value: 39000, value2: 41000 }, 39000).ok && !c({ kind: 'volume', op: 'between', value: 39000, value2: 41000 }, 41001).ok, 'between: ends included');
  ok(c({ kind: 'volume', op: 'between', value: 41000, value2: 39000 }, 40000).ok, 'between takes its limits in either order');
  const vars = new Map([['width', 100]]);
  ok(c({ kind: 'size x', op: '<=', expr: 'width + 20' }, 120, vars).ok && !c({ kind: 'size x', op: '<=', expr: 'width + 20' }, 120.1, vars).ok, 'expression of a parameter on the right');
  ok(c({ kind: 'size x', op: '<=', expr: '5cm + 0' }, 50).ok, 'units in an expression (5cm = 50 mm)');
  ok(c({ kind: 'volume', op: 'between', expr: 'width * 10', value2: 2000 }, 1500, vars).ok, 'between with an expression on one side');
  const bad = c({ kind: 'size x', op: '<=', expr: 'nosuch + 1' }, 5, vars);
  ok(bad.ok === false && /Cannot check/.test(bad.text), `an expression that cannot be worked out fails in words: "${bad.text}"`);
  const nm = X.checkExpects([{ id: 'e1', kind: 'mass', op: '<=', value: 50 }], { mass: null }, new Map())[0];
  ok(nm.ok === null && /not measured/.test(nm.text) && /density/.test(nm.text), `mass without a material: "${nm.text}" (not a failure, not a tick)`);
  ok(X.failed([nm]).length === 0, 'not measured is not in the failed list');
  const f = c({ kind: 'size x', op: '<=', value: 120 }, 150);
  ok(f.text === 'Expected size x <= 120, it is 150', `failure text: "${f.text}"`);
  ok(X.describe({ kind: 'volume', op: 'between', value: 39000, value2: 41000 }) === 'volume between 39000 and 41000', 'describe: between');
  ok(X.describe({ kind: 'size x', op: '<=', expr: 'width + 20' }, vars) === 'size x <= width + 20 (120)', 'describe: expression with its value');
}
section('the list: limits and damaged entries');
{
  const many = Array.from({ length: 130 }, () => ({ kind: 'volume', op: '>', value: 1 }));
  const r = X.cleanExpects(many);
  ok(r.list.length === 100 && r.warnings.length === 1, 'at most 100, said once');
  ok(new Set(r.list.map((e) => e.id)).size === 100, 'every one has its own id');
  const d = X.cleanExpects([{ kind: 'colour', op: '=', value: 1 }, { kind: 'volume', op: '~', value: 1 }, { kind: 'volume', op: '>', value: 'x' }, { kind: 'volume', op: 'between', value: 1 }, { kind: 'volume', op: '>', expr: '(((' }, { kind: 'area', op: '>', value: 1e15 }, { kind: 'area', op: '=', value: 1, tol: -1 }, null, 5, { id: 'a', kind: 'area', op: '>', value: 1, note: 'x'.repeat(500) }, { id: 'a', kind: 'area', op: '<', value: 2 }]);
  ok(d.list.length === 2 && d.warnings.length === 7, `damaged entries dropped with a warning each (${d.list.length} kept, ${d.warnings.length} warnings)`);
  ok(d.list[0].note.length === 200 && d.list[0].id === 'a' && d.list[1].id !== 'a', 'note cut at 200; a repeated id renamed');
  ok(X.cleanExpects('x').list.length === 0 && X.cleanExpects(undefined).list.length === 0, 'a list that is not a list is empty');
  ok(!('tol' in X.cleanExpects([{ kind: 'area', op: '>', value: 1, tol: 3 }]).list[0]), 'tol only kept on =');
}
section('the part file');
{
  const part = load(BOX);
  const before = P.toJSON(part);
  ok(!('expects' in JSON.parse(before)), 'a part without expectations writes no expects key');
  ok(P.toJSON(P.readPart(JSON.parse(before))) === before, 'a part saved before this build opens and saves byte-identical');
  const v0 = P.fileVersion(part);
  const withE = load(BOX + EXPECTS);
  ok(P.fileVersion(withE) === v0, `file version unchanged (${v0}): an older PartCraft opens it and ignores expects`);
  const j = JSON.parse(P.toJSON(withE));
  ok(j.expects.length === 3 && j.expects[0].kind === 'size x', 'three expectations in the file');
  const back = P.readPart(j);
  ok(P.toJSON(back) === P.toJSON(withE), 'file round trip is exact');
  const bad = JSON.parse(P.toJSON(withE)); bad.expects.push({ kind: 'colour', op: '=', value: 1 }, 'junk');
  ok(P.readPart(bad).expects.length === 3, 'a damaged entry in a file is dropped, the part opens');
  const empty = JSON.parse(P.toJSON(withE)); empty.expects = [];
  ok(!('expects' in P.readPart(empty)) && !('expects' in JSON.parse(P.toJSON(P.readPart(empty)))), 'an empty list is not kept');
}
section('acceptance 1 and 2: the box, width 150');
{
  const part = load(BOX + EXPECTS);
  let r = run(part);
  ok(r.length === 3 && r.every((x) => x.ok === true), 'size x <= 120; volume between 39000, 41000; bodies = 1: all met');
  const xOf = (r0, k) => r0.find((x) => x.expect.kind === k);
  setWidth(part, 150);
  r = run(part);
  const sx = xOf(r, 'size x'), vol = xOf(r, 'volume');
  const built = build(part);
  ok([...built.results.values()].every((x) => x.status === 'ok'), 'width 150: the part still builds');
  ok(sx.ok === false && /it is 150/.test(sx.text) && /<= 120/.test(sx.text), `size x fails: "${sx.text}"`);
  ok(vol.ok === false && near(vol.value, 60000, 1e-6), `volume fails: ${vol.value}`);
  ok(xOf(r, 'bodies').ok === true, 'bodies still met');
  setWidth(part, 100);
  ok(run(part).every((x) => x.ok === true), 'width back to 100: ticks again');
  { const b2 = build(part); ok(X.evaluateExpects(part, b2) === X.evaluateExpects(part, b2), 'the result is cached per rebuild'); }
}
section('acceptance 3: expression of the parameters');
{
  const part = load(BOX + '\nexpect size x <= width + 20\n');
  ok(part.expects[0].expr === 'width + 20', 'parsed as an expression');
  for (const w of [60, 100, 500]) { setWidth(part, w); ok(run(part)[0].ok === true, `passes at width ${w}`); }
}
section('script: write, round trip, errors');
{
  const part = load(BOX + EXPECTS);
  const t1 = SC.partToScript(part).text;
  const lines = t1.split('\n').filter((l) => /^expect /.test(l));
  ok(lines.join('|') === 'expect size x <= 120|expect volume between 39000, 41000|expect bodies = 1', `three expect lines written: ${lines.join(' | ')}`);
  ok(t1.indexOf('expect size x') > t1.indexOf('extrude Extrude1'), 'written after the features');
  const again = SC.scriptToPart(t1).part;
  ok(SC.partToScript(again).text === t1 && P.toJSON(again) === P.toJSON(part), 'part -> script -> part is exact');
  const rich = load(BOX + '\nexpect area = 5400 within 0.5\n  note Printed in PETG\n  id big\nexpect wall >= 1.2\n  id w2\nexpect mass <= 50\n');
  ok(rich.expects[0].tol === 0.5 && rich.expects[0].note === 'Printed in PETG' && rich.expects[0].id === 'big', 'within, note and id read');
  const t2 = SC.partToScript(rich).text;
  ok(/expect area = 5400 within 0.5\n  id big\n  note Printed in PETG/.test(t2), 'within, id and note written');
  ok(P.toJSON(SC.scriptToPart(t2).part) === P.toJSON(rich), 'rich expectations round trip exactly');
  const withBetween = load(BOX + '\nexpect volume between width * 300, 41000\n');
  ok(withBetween.expects[0].expr === 'width * 300' && withBetween.expects[0].value2 === 41000, 'between with an expression and a number');
  const errs = (text) => { try { SC.scriptToPart(text); return null; } catch (e) { return e.errors || [{ message: e.message }]; } };
  let e = errs(BOX + '\nexpect colour = red\n');
  ok(e && e.length === 1 && e[0].line === BOX.split('\n').length + 1 && /colour/.test(e[0].message), `expect colour = red: an error with its line number (line ${e && e[0].line}: ${e && e[0].message})`);
  e = errs(BOX + '\nexpect size x\n'); ok(e && /expect needs/.test(e[0].message), 'a line with no comparison');
  e = errs(BOX + '\nexpect size x <= \n'); ok(e && e[0].line, 'no right side');
  e = errs(BOX + '\nexpect size x <= nosuch\n'); ok(e && /nosuch/.test(e[0].message), 'an unknown name in the expression');
  e = errs(BOX + '\nexpect volume between 1\n'); ok(e && /between needs/.test(e[0].message), 'between with one value');
  e = errs(BOX + '\nexpect area = 1 within -2\n'); ok(e && /within/.test(e[0].message), 'a bad tolerance');
  e = errs(BOX + '\nexpect area > 1\n  colour red\n'); ok(e && /no setting/.test(e[0].message), 'an unknown setting');
  e = errs(BOX + '\nexpect area > 1\n  id a b\n'); ok(e, 'a bad id');
  const many = BOX + Array.from({ length: 101 }, () => '\nexpect area > 1').join('');
  e = errs(many); ok(e && /100/.test(e[0].message), 'more than 100 refused');
  ok(SC.looksLikeScript('expect area > 1\n') === true, 'a file that starts with expect looks like a script');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
