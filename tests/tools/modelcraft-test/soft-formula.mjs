#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * soft-formula.mjs — ModelCraft's formula shapes (dev/soft/formula.js) and material insides (dev/shading/inside.js, the record
 * render/pt-pack.js makes of them): the reader (precedence, functions, errors with their place, nothing but its inputs),
 * a typed sphere against the ball piece, the ready formulas closed in their boxes, the assistant's shape, save and load.
 *   node tools/modelcraft-test/soft-formula.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (s) => console.log('\n== ' + s);

const I18N = await import(path.join(APP, 'i18n.js'));
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const F = await import(path.join(APP, 'soft/formula.js'));
const S = await import(path.join(APP, 'soft/field.js'));
const { softMesh } = await import(path.join(APP, 'soft/soft-mesh.js'));
const M = await import(path.join(APP, 'model.js'));
M.MESH_HOOKS.cleanSoft = S.cleanSoft;   // as the page registers it

const val = (text, x = 0, y = 0, z = 0, p = []) => { const r = F.readFormula(text); return r.ok ? r.make(p)(x, y, z) : r.error.code; };
const near = (a, b) => Math.abs(a - b) < 1e-9;

section('reader');
ok(val('1 + 2 * 3') === 7 && val('(1 + 2) * 3') === 9, 'precedence');
ok(val('2^3^2') === 512 && val('-2^2') === -4 && val('2^-1') === 0.5 && val('8/4/2') === 1 && val('5-2-1') === 2, 'powers, signs, left to right');
ok(val('x + 2*y - z', 1, 2, 3) === 2, 'x y z');
ok(near(val('sin(pi/2) + cos(0) + tan(0)'), 2) && val('abs(-3) + floor(2.9)') === 5, 'one value functions');
ok(near(val('sqrt(16) + exp(0) + log(1)'), 5), 'roots and logs');
ok(val('min(3, 1, 2)') === 1 && val('max(3, 1, 2)') === 3 && val('mod(-1, 3)') === 2 && val('pow(2, 5)') === 32, 'min max mod pow');
ok(val('clamp(5, 0, 2)') === 2 && val('mix(2, 4, 0.5)') === 3 && val('smoothstep(0, 1, 0.5)') === 0.5, 'clamp mix smoothstep');
ok(val('length(3, 4, 0)') === 5, 'length');
const n = val('noise(x, y, z)', 0.3, 1.7, 2.2);
ok(n >= -1 && n <= 1 && n === val('noise(x, y, z)', 0.3, 1.7, 2.2), 'noise is steady and in -1..1');
ok(val('.5 + 1e-1') === 0.6, 'numbers');
const named = F.readFormula('length(x,y,z) - r + amp * r');
ok(named.ok && named.names.join() === 'r,amp', 'parameters are found once, in order');
ok(named.make([2, 0.5])(0, 0, 5) === 4, 'and take their values');
const err = (t) => F.readFormula(t).error;
ok(err('').code === 'empty' && err('x +').code === 'end' && err('x + $').code === 'char' && err('x + $').pos === 5, 'errors say where');
ok(err('(x').code === 'expected' && err('(x').name === ')' && err('x y').code === 'char' && err('x y').pos === 3, 'missing bracket, trailing text');
ok(err('foo(1)').code === 'unknown' && err('foo(1)').name === 'foo' && err('sin(1, 2)').code === 'args' && err('min(1)').code === 'args' && err('1..2').code === 'char', 'unknown function, wrong count');

section('hostile input');
for (const t of ['constructor(1)', '__proto__(1)', 'x.constructor', 'x["a"]', 'this;', 'x=1', 'while(1){}', '`x`', 'globalThis.process', 'eval(1)', 'Function("x")', 'import("fs")', 'x => x']) ok(!F.readFormula(t).ok, 'refused: ' + t);
const proto = F.readFormula('__proto__ + constructor + toString');
ok(proto.ok && proto.names.length === 3 && proto.make([1, 2, 3])(0, 0, 0) === 6, 'such names are only parameters');
ok(err('('.repeat(500) + 'x' + ')'.repeat(500)).code === 'deep' || err('('.repeat(500) + 'x' + ')'.repeat(500)).code === 'long', 'deep brackets stop');
ok(err('-'.repeat(900) + 'x').code === 'deep' && err('x'.repeat(2000)).code === 'long' && err('x+'.repeat(450) + 'x').code === 'big', 'long chains and texts stop');
ok(err('a+b+c+d+e+f+g+h+i+j+k+l+m').code === 'names', 'twelve parameters at most');
ok(val('1/0') === 1e30 && val('-1/0') === -1e30 && val('sqrt(-1)') === 1e30, 'never NaN or endless');
ok(F.readFormula(42).ok === false && F.readFormula(null).ok === false, 'not text');

section('the field and its skin');
const formula = (made, half = 1, more = {}) => ({ id: 1, type: 'formula', p: [0, 0, 0], half: [half, half, half], ...made, ...more });
const soft = (shapes, fineness = 96, blend = 0) => S.cleanSoft({ blend, fineness, shapes });
const vf = softMesh(soft([formula({ expr: 'length(x, y, z) - r', scale: 1, params: [{ name: 'r', value: 0.7, min: 0, max: 1 }] })])).info();
const vb = softMesh(soft([{ id: 1, type: 'ball', p: [0, 0, 0], r: 0.7 }])).info();
ok(vf.closed && Math.abs(vf.volume / vb.volume - 1) < 0.01, 'a typed sphere has the ball piece volume: ' + vf.volume + ' ' + vb.volume);
for (const id of F.STARTERS) {
  const s = soft([formula(F.starter(id, 1))], 64), I = softMesh(s).info();
  ok(I.closed && !I.boundary && I.volume > 0.2 && I.volume < 8.01, id + ' meshes closed inside its box: ' + I.volume);
}
ok(softMesh(soft([formula({ expr: '-1', scale: 1, params: [] })], 32)).info().volume > 7.9, 'everywhere solid = the box, closed');
ok(softMesh(soft([formula({ expr: '((', scale: 1, params: [] })], 32)).faceCount === 0, 'a formula that cannot be read is empty');
const both = softMesh(soft([{ id: 2, type: 'ball', p: [0, 0, 0], r: 0.7 }, formula({ expr: 'length(x,y,z) - 0.5', scale: 1, params: [] }, 1, { p: [0.9, 0, 0] })], 64, 0.2)).info();
const cut = softMesh(soft([{ id: 2, type: 'ball', p: [0, 0, 0], r: 0.7 }, formula({ expr: 'length(x,y,z) - 0.5', scale: 1, params: [] }, 1, { p: [0.7, 0, 0], op: 'carve' })], 64)).info();
ok(both.closed && both.volume > vb.volume && cut.closed && cut.volume < vb.volume, 'it blends with a ball and carves one');
const turned = S.fieldOf(soft([formula({ expr: 'length(x - 1, y, z) - 0.2', scale: 1, params: [] }, 2, { p: [5, 0, 0], rot: [0, 0, 90] })]));
ok(turned(5, 1, 0) < 0 && turned(6, 0, 0) > 0, 'x y z are the box\'s own, turned with it');
const dirty = S.cleanSoft({ shapes: [{ type: 'formula', expr: 'x'.repeat(5000), scale: -4, params: [{ name: 'a b', value: 1 }, { name: 'r', value: NaN }, { name: 'r' }, null] }] }).shapes[0];
ok(dirty.expr.length === 1000 && dirty.scale === 1e-6 && dirty.params.length === 1 && dirty.params[0].value === 1, 'a file is checked');

section('the model and the assistant');
{
  const A = await import(path.join(APP, 'agents.js'));
  const model = new M.Model();
  let made;
  model.change('t', (m) => { made = A.addFormulaShape(m, { ready: 'gyroid', half: 1, at: [2, 0, 0] }); });
  ok(model.def(made.def).soft.shapes[0].type === 'formula' && model.root.insts.get(made.instance).m[12] === 2, 'a new soft object');
  model.change('t', (m) => { A.addFormulaShape(m, { instance: made.instance, expr: 'length(x,y,z) - q', half: 0.5, at: [0, 0, 1], op: 'carve', params: { q: 0.3 } }); });
  const sh = model.def(made.def).soft.shapes;
  ok(sh.length === 2 && sh[1].op === 'carve' && sh[1].params[0].value === 0.3, 'joined to it');
  let said = '';
  try { model.change('t', (m) => A.addFormulaShape(m, { expr: 'x +', half: 1, at: [0, 0, 0] })); } catch (e) { said = e.message; }
  ok(/character 4/.test(said), 'a bad formula is refused with its place: ' + said);
  const back = new M.Model();
  back.load(JSON.parse(JSON.stringify(model.toJSON())));
  const b = back.def(made.def)?.soft;
  ok(b && b.shapes.length === 2 && b.shapes[1].expr === 'length(x,y,z) - q' && b.shapes[1].params[0].value === 0.3, 'saved and read back');
}

section('material insides');
{
  const I = await import(path.join(APP, 'shading/inside.js'));
  const P = await import(path.join(APP, 'render/pt-pack.js'));
  const { MaterialTable } = await import(path.join(APP, 'shading/doc.js'));
  ok(I.INSIDE_PRESETS.length === 6 && I.INSIDE_PRESETS.every((p) => p.inside), 'six presets');
  ok(I.cleanInside(null) === null && I.cleanInside({ tint: null, fog: 0, glow: 0 }) === null && I.cleanInside({ tint: 'red', glow: 9 }).tint === '#ffffff' && I.cleanInside({ glow: 9 }).glow === 1, 'a file is checked');
  const base = { base_color: [0.8, 0.8, 0.8], specular_ior: 1.5 };
  const thin = P.recordFrom(P.withInside(base, I.cleanInside({ tint: '#808080', tintDepth: 0.01 })));
  const deep = P.recordFrom(P.withInside(base, I.cleanInside({ tint: '#808080', tintDepth: 0.1 })));
  ok(thin[11] === 1 && thin[60] > 0 && Math.abs(thin[60] / deep[60] - 10) < 1e-4, 'tint absorbs by the distance inside');
  ok(Math.abs(Math.exp(-deep[60] * 0.1) - deep[12]) < 1e-5, 'and gives the tint color at its depth');
  const fog = P.recordFrom(P.withInside(base, I.cleanInside({ fog: 0.05, fogColor: '#ffffff' })));
  ok(Math.abs(fog[69] - 20) < 1e-4 && fog[11] === 1 && fog[48] > 0.9, 'fog scatters once per mean distance');
  const wax = P.recordFrom(P.withInside(base, I.cleanInside({ glow: 0.5, glowDepth: 0.02 })));
  ok(wax[11] === 0 && wax[70] === 0.5 && Math.abs(wax[71] - 0.02) < 1e-7 && wax[69] === 0, 'glow leaves the body opaque');
  const plain = P.recordFrom(base);
  ok(plain[69] === 0 && plain[70] === 0 && P.withInside(base, null) === base, 'no inside = as before');
  ok(P.bakeKey({ look: 'mat:mabcdefgh', open: true }) === 'mat:mabcdefgh|open' && P.bakeKey({ look: '#ff0000', open: true }) === '#ff0000', 'an open body has its own key');
  const T = new MaterialTable(), id = T.create('Glass');
  T.setInside(id, I.INSIDE_PRESETS[0].inside);
  ok(T.entry(id).inside.tint === '#58a98c' && T.entry(id).glass >= 0.6 && T.entry(id).color === '#58a98c', 'the views show a flat tint');
  const T2 = new MaterialTable();
  T2.load(JSON.parse(JSON.stringify(T.toJSON())));
  ok(T2.get(id).inside.tintDepth === 0.05 && T2.get(T2.duplicate(id)).inside.tint === '#58a98c', 'saved with the material and copied with it');
  T2.setInside(id, null);
  ok(!T2.get(id).inside, 'taken away again');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
