#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-corbel.mjs — the corbel check (MW.1055, ACI 318-19 16.5) against figures worked by hand, the scope, the least horizontal force, the hardened
 * surface, cleaning of saved data and the drawing.
 *   node tools/detailcraft-test/test-corbel.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { BARS } = await load('rebar.js'), K = await load('corbel.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const get = (r, id) => r.checks.find((c) => c.id === id);
const base = { d: 450, bw: 400, h: 500, h1: 300, av: 150, Vu: 300, Nuc: 60, fc: 35, fy: 420, mainN: 3, mainBar: '#6', tieN: 3, tieBar: '#3', bl: 150, bb: 300, proj: 300, cover: 40 };

let r = K.checkCorbel(base), f = r.figures;
const A6 = BARS.get('#6').area, A3 = BARS.get('#3').area;
ok(near(get(r, 'scope').demand, 1 / 3, 1e-9) && get(r, 'scope').status === 'ok', 'av/d = 150/450 = 0.333');
ok(!get(r, 'nuc-raised') && near(f.Nuc, 60, 1e-9), 'Nuc 60 = 0.2 Vu is not raised');
ok(near(get(r, 'shear-max').capacity, 823.5, 0.01), 'shear limit 0.75 × 1,098 kN = 823.5 (' + get(r, 'shear-max').capacity + ')');
ok(near(f.Avf, 300000 / (0.75 * 420 * 1.4), 1e-6) && near(f.Avf, 680.3, 0.05), 'Avf = 300,000 / (0.75·420·1.4) = 680.3 (' + f.Avf + ')');
ok(near(f.Mu, 48, 1e-9), 'Mu = 300·0.150 + 60·0.050 = 48 kN·m');
ok(near(f.Af, 343.2, 0.5), 'Af ≈ 343 mm² (' + f.Af + ')');
// the quadratic's answer carries Mu back
{ const a = f.Af * 420 / (0.85 * 35 * 400); ok(near(0.75 * f.Af * 420 * (450 - a / 2), 48e6, 50), 'Af puts back Mu 48 kN·m, a = ' + a); }
ok(near(f.An, 60000 / (0.75 * 420), 1e-9) && near(f.An, 190.5, 0.05), 'An = 190.5');
ok(near(f.Asc, 2 / 3 * f.Avf + f.An, 1e-9) && near(f.Asc, 644.0, 0.05), 'Asc = (2/3)·680.3 + 190.5 = 644.0 governs (' + f.Asc + ')');
ok(near(0.04 * 35 / 420 * 400 * 450, 600, 1e-9) && f.Asc > 600 && f.Asc > f.Af + f.An, 'least amount 600 and Af + An 533.8 are smaller');
ok(near(f.Ah, 0.5 * (f.Asc - f.An), 1e-9) && near(f.Ah, 226.8, 0.05), 'Ah = 0.5(644.0 − 190.5) = 226.8 from the REQUIRED Asc');
ok(near(get(r, 'main-steel').capacity, 3 * A6, 1e-9) && get(r, 'main-steel').status === 'ok', '3 No. 19 pass: ' + 3 * A6);
ok(near(get(r, 'ties').capacity, 6 * A3, 1e-9) && get(r, 'ties').status === 'ok', '3 No. 10 closed ties pass: ' + 6 * A3);
ok(near(get(r, 'bearing').capacity, 0.65 * 0.85 * 35 * 45000 / 1000, 1e-9) && near(get(r, 'bearing').capacity, 870.2, 0.05) && get(r, 'bearing').status === 'ok', 'bearing 870.2 kN');
ok(get(r, 'outer-depth').status === 'ok' && near(get(r, 'outer-depth').capacity, 250, 1e-9), 'h1 300 less 50 = 250 ≥ 225');
ok(['anchorage', 'column', 'seismic'].every((k) => get(r, 'not-' + k)?.status === 'note'), 'three not-checked notes');
ok(r.checks.every((c) => c.status !== 'fail'), 'all pass');
// raw numbers, only vars rounded
ok(get(r, 'main-steel').demand === f.Asc && get(r, 'main-steel').vars.req === Math.round(f.Asc), 'demand raw, vars rounded');

// two bars fail, 568 mm²
r = K.checkCorbel({ ...base, mainN: 2 });
ok(get(r, 'main-steel').status === 'fail' && near(get(r, 'main-steel').capacity, 2 * A6, 1e-9), 'two No. 19 bars fail');
// ties: one bar of tie fails
ok(K.checkCorbel({ ...base, tieN: 1 }).checks.find((c) => c.id === 'ties').status === 'fail', 'one tie fails (142 < 226.8)');
// outer depth
ok(get(K.checkCorbel({ ...base, h1: 250 }), 'outer-depth').status === 'fail' && near(get(K.checkCorbel({ ...base, h1: 250 }), 'outer-depth').capacity, 200, 1e-9), 'h1 250: 200 < 225 fails');
ok(get(K.checkCorbel({ ...base, h1: 300 }), 'outer-depth').status === 'ok', 'h1 300 passes');
// scope
r = K.checkCorbel({ ...base, av: 500 });
ok(r.checks.length === 1 && r.checks[0].id === 'scope' && r.checks[0].status === 'fail' && !get(r, 'main-steel') && !get(r, 'ties'), 'av 500: outside the method, no steel lines');
r = K.checkCorbel({ ...base, Nuc: 400 });
ok(r.checks.length === 1 && r.checks[0].status === 'fail', 'Nuc above Vu: outside the method');
// least horizontal force
r = K.checkCorbel({ ...base, Nuc: 20 });
ok(near(r.figures.Nuc, 60, 1e-9) && get(r, 'nuc-raised')?.vars.typed === 20 && get(r, 'nuc-raised').vars.used === 60, 'Nuc 20 raised to 60 and said so');
r = K.checkCorbel({ ...base, Nuc: 20, prevented: true });
ok(near(r.figures.Nuc, 20, 1e-9) && !get(r, 'nuc-raised') && near(r.figures.An, 20000 / (0.75 * 420), 1e-9), 'tension prevented: Nuc 20 as typed (An = 63.5)');
// hardened surface
r = K.checkCorbel({ ...base, surface: 'hardened' });
ok(near(r.figures.Avf, 952.4, 0.05) && get(r, 'shear-max').status === 'note', 'hardened: μ 1.0, Avf = 952.4, shear limit a note');
r = K.checkCorbel({ ...base, lambda: 0.75 });
ok(get(r, 'shear-max').status === 'note' && near(r.figures.mu, 1.05, 1e-9), 'lightweight: limit a note, μ = 1.4λ');
// d from h, cover, bar
r = K.checkCorbel({ ...base, d: undefined });
ok(near(r.figures.d, 500 - 40 - BARS.get('#6').db / 2, 1e-9), 'd = h − cover − half bar = ' + r.figures.d);
ok(near(r.figures.Asc, 644.0, 0.1), 'goal figure 644 holds with the typed cover (' + r.figures.Asc + ')');
// bearing fail and edge note
ok(get(K.checkCorbel({ ...base, bl: 50, bb: 50, Vu: 300 }), 'bearing').status === 'fail', 'small plate fails bearing');
ok(get(K.checkCorbel({ ...base, proj: 200 }), 'bearing-edge')?.status === 'note', 'plate past the straight bars: a note');
// Af cannot be found for a tiny section
ok(K.bendingSteel(1e12, 450, 400, 35, 420) === Infinity, 'bending beyond the section: Infinity');

// cleaning
ok(Array.isArray(K.cleanCorbels(undefined)) && K.cleanCorbels(undefined).length === 0 && K.cleanCorbels([]).length === 0, 'no corbels: empty list');
const cl = K.cleanCorbels([{ id: 'a b', name: '  X\n', bw: -5, mainBar: '#99', mainN: 2.6, surface: 'x', prevented: 'yes' }, { id: 'cb2' }, { id: 'cb2' }]);
ok(cl.length === 3 && cl[0].id === 'cb1' && cl[0].name === 'X' && cl[0].bw === 400 && cl[0].mainBar === '#6' && cl[0].mainN === 3 && cl[0].surface === 'monolithic' && cl[0].prevented === false, 'clean: clamps and defaults');
ok(new Set(cl.map((x) => x.id)).size === 3, 'clean: ids unique');
ok(JSON.stringify(K.cleanCorbels(cl)) === JSON.stringify(cl), 'clean is idempotent');

// model: a file with no corbel saves as before; one with a corbel keeps it
const M = await load('model.js');
{
  const m0 = new M.Model(), m1 = new M.Model();
  const t0 = m0.toJSON();
  const again = new M.Model(); again.load(t0);
  ok(!('corbels' in again.state) && !t0.includes('corbels'), 'a model with no corbel writes no corbels key');
  ok(again.toJSON() === t0, 'and saves exactly as before (' + t0.length + ' chars)');
  m1.load(JSON.stringify({ ...JSON.parse(t0), corbels: [{ ...base, id: 'cb1', name: 'C1' }] }));
  ok(m1.state.corbels?.length === 1 && m1.state.corbels[0].av === 150, 'a saved corbel loads');
  const back = new M.Model(); back.load(m1.toJSON());
  ok(JSON.stringify(back.state.corbels) === JSON.stringify(m1.state.corbels), 'saved and opened: the corbel is back');
}
// the drawing
const dr = K.corbelDrawing({ ...base }, K.checkCorbel(base));
ok(dr.paths.length > 8 && dr.circles.length === 3 && dr.texts.some((t) => t.s === '400 wide') && dr.texts.some((t) => t.s === 'h 500') && dr.texts.some((t) => t.s === 'av 150') && dr.texts.some((t) => /Vu 300/.test(t.s)), 'drawing: paths, 3 bar dots, 400 wide, h 500, av 150, Vu');
ok(dr.paths.filter((p) => p.k === 'tie').length === 3, 'drawing: three tie lines');
ok(dr.paths.every((p) => !/NaN|undefined/.test(p.d)) && dr.texts.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y)), 'drawing: no NaN');
console.log(`corbel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
