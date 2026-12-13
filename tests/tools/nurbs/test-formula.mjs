#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-formula.mjs — MW.424 curve.formula: the reader, the helix against its closed form, refusals, file round trip, named numbers. */
import * as N from '../../lib/nurbs/index.js';
import * as C from '../../lib/nurbs/curve.js';
import * as V from '../../lib/nurbs/vec.js';
import * as FM from '../../lib/nurbs/formula.js';
import * as D from '../../lib/nurbs/doc.js';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x ?? ''); } };
const code = (f) => { try { f(); return null; } catch (e) { return e; } };
const ev = (s, t = 0, n = {}) => FM.compile(s, n).eval(t);
ok(ev('1+2*3') === 7 && ev('-2^2') === -4 && ev('2^3^2') === 512 && ev('(1+2)*3') === 9, 'precedence');
ok(Math.abs(ev('sin(pi/2)') - 1) < 1e-15 && Math.abs(ev('atan2(1,1)') - Math.PI / 4) < 1e-15 && ev('max(2,t)', 5) === 5, 'functions, radians');
ok(ev('r*t', 2, { r: 30 }) === 60 && ev('1.5e1') === 15, 'names, numbers');
for (const [s, c] of [['1+', 'nurbs.err.formula_syntax'], ['foo(1)', 'nurbs.err.formula_func'], ['q', 'nurbs.err.formula_name'], ['sin(1,2)', 'nurbs.err.formula_args'], ['1;2', 'nurbs.err.formula_char'], ['', 'nurbs.err.formula_empty'], ['('.repeat(60) + '1' + ')'.repeat(60), 'nurbs.err.formula_deep'], ['1'.repeat(600), 'nurbs.err.formula_long'], ['constructor(1)', 'nurbs.err.formula_func'], ['toString', 'nurbs.err.formula_name']]) {
  const e = code(() => FM.compile(s)); ok(e && e.code === c, 'refused: ' + s.slice(0, 12), e && e.code);
}
ok(JSON.stringify(FM.parseNames('r = 30; k = r*2')) === '{"r":30,"k":60}', 'names text');
ok(code(() => FM.parseNames('pi = 3')).code === 'nurbs.err.formula_names', 'reserved name');
// helix, pitch grows
const base = { x: '20*cos(t)', y: '20*sin(t)', z: '2*t + 0.05*t^2', t0: '0', t1: '6*pi', names: '', tol: 0.01 };
const r = FM.curveFromFormulas(base), c = r.curve, [a, b] = C.domain(c), T1 = 6 * Math.PI;
ok(r.report.formula.error <= 0.01, 'error under tolerance', r.report.formula.error);
const e = C.endsOf(c);
ok(V.dist(e.start, [20, 0, 0]) < 1e-9, 'start exact', e.start);
ok(V.dist(e.end, [20 * Math.cos(T1), 20 * Math.sin(T1), 2 * T1 + 0.05 * T1 * T1]) < 1e-9 && Math.abs(e.end[2] - 55.46) < 0.01, 'end exact', e.end);
let worst = 0;
for (let i = 0; i <= 200; i++) { const t = T1 * i / 200, p = C.point(c, a + (b - a) * i / 200); worst = Math.max(worst, V.dist(p, [20 * Math.cos(t), 20 * Math.sin(t), 2 * t + 0.05 * t * t])); }
ok(worst <= 0.01, '200 points on the closed form', worst);
// closed curve
const circ = FM.curveFromFormulas({ ...base, z: '0', t1: '2*pi' });
ok(!!circ.report.formula.closed && V.dist(C.endsOf(circ.curve).start, C.endsOf(circ.curve).end) === 0, 'closed comes out closed');
// refusals name t
let e1 = code(() => FM.curveFromFormulas({ ...base, x: '1/t', t0: '-1', t1: '1' }));
ok(e1 && e1.code === 'nurbs.err.formula_nonfinite' && Math.abs(e1.vars.t) < 1e-9, '1/t at 0 refused with t', e1 && e1.vars);
e1 = code(() => FM.curveFromFormulas({ ...base, x: '1/(t-0.3141)', t0: '-1', t1: '1' }));
ok(e1 && (e1.code === 'nurbs.err.formula_jump' || e1.code === 'nurbs.err.formula_nonfinite') && Math.abs(e1.vars.t - 0.3141) < 0.01, 'pole between samples refused near t', e1 && e1.vars);
e1 = code(() => FM.curveFromFormulas({ ...base, x: 'sqrt(t-1)', t0: '0', t1: '2' }));
ok(e1 && e1.code === 'nurbs.err.formula_nonfinite' && e1.vars.t < 1, 'sqrt of negative refused', e1 && e1.vars);
ok(code(() => FM.curveFromFormulas({ ...base, t0: '3', t1: '1' })).code === 'nurbs.err.formula_range', 'range');
// the command, kept formulas, named numbers, file round trip
let doc = D.newDoc();
const run = N.tools.run(doc, 'curve.formula', { ...base, x: 'r*cos(t)', names: 'r = 20' });
const id = run.ids[0], it = D.item(run.doc, id);
ok(it.formula && it.formula.x === 'r*cos(t)' && it.formula.names === 'r = 20', 'formulas kept');
const run2 = N.tools.run(run.doc, 'curve.formula', { ...base, x: 'r*cos(t)', names: 'r = 30', curve: id });
ok(run2.doc.items.length === 1 && Math.abs(C.endsOf(D.item(run2.doc, id).curve).start[0] - 30) < 1e-9, 'named number change rebuilds in place');
const back = D.fromJSON(D.toJSON(run2.doc));
ok(back.items[0].formula.names === 'r = 30' && C.sameCurve(back.items[0].curve, D.item(run2.doc, id).curve), 'file round trip');
ok(D.fromJSON(D.toJSON(D.add(D.newDoc(), 'curve', C.line([0, 0, 0], [1, 0, 0])).doc)).items[0].formula === undefined, 'older files unchanged');
const edited = N.tools.run(run2.doc, 'curve.elevate', { curves: [id], by: 1 });
ok(D.item(edited.doc, id).formula === undefined, 'hand edit drops the formula');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
