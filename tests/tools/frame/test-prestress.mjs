#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-prestress.mjs — the pretensioned beam check to ACI 318-19: lib/frame/rc-prestress.js, and how frame-concrete.js keeps its figures.
 *
 *   node tools/frame/test-prestress.mjs [--verbose]
 *
 * Every expected number is a hand calculation written out in this file, each line naming the ACI 318-19 clause it follows. The
 * clause numbers and limits have not been compared with a printed copy or a published worked example (there is none on this machine).
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const PS = await load('lib/frame/rc-prestress.js');
const FC = await load('lib/frame/frame-concrete.js');
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// the worked example: 300 × 600, f'ci 30, f'c 40, six strands 592.2 mm², fpu 1860 low relaxation, fpi 1395, e 200, losses 8 % / 20 %, L 10 m
const EX = { section: { kind: 'rect', b: 300, h: 600 }, strand: { Aps: 592.2, fpu: 1860, type: 'low', fpi: 1395, eMid: 200, eEnd: 200, db: 12.7 },
  losses: { atTransfer: 8, total: 20 }, concrete: { fci: 30, fc: 40, lambda: 1, weight: 24 }, L: 10000, loads: { selfWeight: null, wSd: 6, wL: 9 } };
const edit = (fn) => { const x = JSON.parse(JSON.stringify(EX)); fn(x); return x; };
const run = (fn = () => {}) => PS.prestressCheck(edit(fn));
const by = (r, id) => r.rows.find((q) => q.id === id);
const is = (r, id, state, value, tol, name) => { const q = by(r, id); ok(q && q.state === state && (value === undefined || (value === null ? q.value === null : near(q.value, value, tol))), name || id + ' ' + state, q ? q.state + ' ' + q.value + ' / ' + q.limit : 'no row'); };

console.log('The worked example');
{
  const r = run(), F = r.figures;
  // A = 300 × 600 = 180 000 mm²; S = 300 × 600² / 6 = 18.0e6 mm³; self weight 24 × 0.18 = 4.32 kN/m
  ok(near(F.St, 18e6, 1) && near(F.Sb, 18e6, 1) && near(F.selfWeight, 4.32, 1e-9), 'S = 18.0e6 mm³, self weight 4.32 kN/m');
  // Pi = 592.2 × 1395 × 0.92 = 760 029 N; Pe = 592.2 × 1395 × 0.80 = 660 895 N
  ok(near(F.Pi, 760030, 5) && near(F.Pe, 660895, 10), 'Pi 760.03 kN, Pe 660.90 kN', F.Pi + ' ' + F.Pe);
  // M = w L² / 8: 4.32 → 54.0, 6 → 75.0, 9 → 112.5 kN·m
  ok(near(F.Msw, 54e6, 1) && near(F.Msd, 75e6, 1) && near(F.ML, 112.5e6, 1), 'Msw 54.0, Msd 75.0, ML 112.5 kN·m');
  // Table 20.3.2.5.1: min(0.94 × 0.90 × 1860 = 1573.6, 0.80 × 1860 = 1488)
  is(r, 'strand', 'ok', 1395, 1e-9);
  ok(near(by(r, 'strand').limit, 1488, 1e-9), 'strand limit 1488 MPa');
  // 24.5.3: -P/A = -4.222; P e/S = 8.445; Msw/S = 3.0
  is(r, 'transfer-mid-top', 'ok', 1.22, 0.006);       // -4.222 + 8.445 - 3.0; limit 0.25 √30 = 1.369
  ok(near(by(r, 'transfer-mid-top').limit, 1.369, 0.001), 'midspan tension limit 1.37');
  is(r, 'transfer-mid-bottom', 'ok', -9.667, 0.006);  // -4.222 - 8.445 + 3.0; limit -0.60 × 30 = -18
  is(r, 'transfer-end-top', 'look', 4.222, 0.006);    // -4.222 + 8.445; limit 0.50 √30 = 2.739
  ok(near(by(r, 'transfer-end-top').limit, 2.739, 0.001) && by(r, 'transfer-end-top').why === 'bonded', 'end tension over 2.74: bonded reinforcement');
  is(r, 'transfer-end-bottom', 'ok', -12.667, 0.006);
  ok(near(by(r, 'transfer-end-bottom').limit, -21, 1e-9), 'end compression limit 0.70 × 30');
  // 24.5.4.1: Pe/A = 3.6716, Pe e/S = 7.3433; sustained 129e6/18e6 = 7.1667; total 241.5e6/18e6 = 13.4167
  is(r, 'service-sus-top', 'ok', -3.495, 0.006);
  is(r, 'service-sus-bottom', 'ok', -3.848, 0.006);   // -3.672 - 7.343 + 7.167
  is(r, 'service-total-top', 'ok', -9.746, 0.006);
  ok(near(by(r, 'service-sus-top').limit, -18, 1e-9) && near(by(r, 'service-total-top').limit, -24, 1e-9), '0.45 f′c and 0.60 f′c');
  // 24.5.2.1: ft = -3.672 - 7.343 + 13.417 = 2.401 ≤ 0.62 √40 = 3.921
  is(r, 'class', 'ok', 2.401, 0.006);
  ok(r.klass === 'U' && near(by(r, 'class').limit, 3.921, 0.001), 'class U');
  // β1 = 0.85 - 0.05 × 12/7 = 0.7643; ρp = 592.2 / (300 × 500) = 0.003948
  ok(near(F.beta1, 0.7643, 5e-5) && near(F.rho, 0.003948, 1e-9) && near(F.dp, 500, 1e-9), 'β1 0.7643, ρp 0.003948, dp 500');
  // 20.3.2.3.1: fps = 1860 (1 - 0.28/0.7643 × 0.003948 × 1860/40) = 1734.9
  ok(near(F.fps, 1734.9, 0.1), 'fps 1734.9', F.fps);
  // a = 592.2 × 1734.9 / (0.85 × 40 × 300) = 100.7; c = 131.76; εt = 0.003 (500 - c)/c = 0.00839
  ok(near(F.a, 100.73, 0.1) && near(F.epsT, 0.00839, 2e-5) && F.phi === 0.9, 'a 100.7, εt 0.0084, φ 0.9', F.a + ' ' + F.epsT);
  // φMn = 0.9 × 592.2 × 1734.9 × (500 - 100.7/2) = 415.8 kN·m; Mu = 1.2 × 129 + 1.6 × 112.5 = 334.8 (1.4 D = 180.6)
  is(r, 'strength', 'ok', 415.8, 0.1);
  ok(near(by(r, 'strength').limit, 334.8, 0.01), 'Mu 334.8');
  // 9.6.2.1: fr = 0.62 √40 = 3.921; Mcr = 18e6 (3.921 + 3.672 + 7.343) = 268.85; 1.2 Mcr = 322.6
  is(r, 'least', 'ok', 415.8, 0.1);
  ok(near(by(r, 'least').limit, 322.6, 0.1) && by(r, 'least').why === 'no-waiver', '1.2 Mcr 322.6, no waiver', by(r, 'least').limit);
  // 25.4.8.1: fse = 1116; lt = 1116 × 12.7 / 21 = 674.9; ld = lt + (1734.9 - 1116) × 12.7 / 7 = 1797.8
  ok(near(F.fse, 1116, 1e-9), 'fse 1116');
  is(r, 'transfer-length', 'ok', 674.9, 0.1);
  is(r, 'development-length', 'ok', 1797.8, 0.5);
  for (const id of ['shear', 'torsion', 'deflection', 'end-zone']) is(r, id, 'not-checked', null);
  ok(r.ok, 'no failed row');
  ok(PS.prestressProblems(r, { t: (k) => k }).map((q) => q.id).join() === 'concrete.prestress:transfer-end-top', 'one problem: the end tension to look at');
  const T = PS.prestressTable(r, (k) => k);
  ok(T.rows.length === r.rows.length + 2 && T.rows.every((x) => x.length === T.head.length), 'the report table has a line per row');
}

console.log('Limits just under and just over');
{
  // strand: 1488 is the limit (low relaxation)
  is(run((x) => { x.strand.fpi = 1488; }), 'strand', 'ok');
  is(run((x) => { x.strand.fpi = 1489; }), 'strand', 'fail');
  // stress relieved: min(0.94 × 1581 = 1486.1, 1488); bar: min(0.94 × 0.80 × 1860 = 1398.7, 1488)
  is(run((x) => { x.strand.type = 'relieved'; x.strand.fpi = 1486; }), 'strand', 'ok');
  is(run((x) => { x.strand.type = 'relieved'; x.strand.fpi = 1487; }), 'strand', 'fail');
  is(run((x) => { x.strand.type = 'bar'; x.strand.fpi = 1398; }), 'strand', 'ok');
  is(run((x) => { x.strand.type = 'bar'; x.strand.fpi = 1399; }), 'strand', 'fail');
  // midspan top tension = 1.2222 MPa at transfer; 0.25 √f′ci = 1.2222 → f′ci = 23.90
  is(run((x) => { x.concrete.fci = 24; }), 'transfer-mid-top', 'ok');
  is(run((x) => { x.concrete.fci = 23.8; }), 'transfer-mid-top', 'look');
  // end top tension 4.2224; 0.50 √f′ci = 4.2224 → f′ci = 71.31
  is(run((x) => { x.concrete.fci = 72; }), 'transfer-end-top', 'ok');
  is(run((x) => { x.concrete.fci = 71; }), 'transfer-end-top', 'look');
  // end bottom compression 12.667; 0.70 f′ci = 12.667 → f′ci = 18.10
  is(run((x) => { x.concrete.fci = 18.2; }), 'transfer-end-bottom', 'ok');
  is(run((x) => { x.concrete.fci = 18; }), 'transfer-end-bottom', 'fail');
  // midspan bottom 9.667; 0.60 f′ci → f′ci = 16.11
  is(run((x) => { x.concrete.fci = 16.2; }), 'transfer-mid-bottom', 'ok');
  is(run((x) => { x.concrete.fci = 16; }), 'transfer-mid-bottom', 'fail');
  // service compression, top total 9.746: 0.60 f′c → f′c = 16.24 (clamp is 17, so load it instead): wL 40 → top = 3.672 - 7.343 + (129+500)/18 = 31.27 > 24
  is(run((x) => { x.loads.wL = 40; }), 'service-total-top', 'fail');
  // sustained top: 3.672 - ... wSd 40: M = 554e6 → top = -3.672 + 7.343 - 30.78 = -27.1 > 18
  is(run((x) => { x.loads.wSd = 40; }), 'service-sus-top', 'fail');
}

console.log('Class U, T and C');
{
  // ft = -11.015 + (129 + 12.5 wL) / 18; U to 3.921 (wL 11.19), T to 6.325 (wL 14.65)
  ok(run((x) => { x.loads.wL = 11.1; }).klass === 'U', 'U just under');
  const t = run((x) => { x.loads.wL = 11.3; });
  ok(t.klass === 'T' && by(t, 'class').why === 'class-t' && by(t, 'service-total-top').state === 'ok', 'T just over');
  ok(run((x) => { x.loads.wL = 14.6; }).klass === 'T', 'T just under 1.0 √f′c');
  const cc = run((x) => { x.loads.wL = 14.8; });
  ok(cc.klass === 'C' && by(cc, 'class').state === 'look' && by(cc, 'service-total-top').state === 'look' && by(cc, 'service-total-top').why === 'cracked', 'C: the stress rows are to look at');
}

console.log('The acceptance changes');
{
  // wL 20: Mu = 1.2 × 129 + 1.6 × 250 = 554.8 > 415.8
  const r = run((x) => { x.loads.wL = 20; });
  is(r, 'strength', 'fail', 415.8, 0.1);
  ok(near(by(r, 'strength').limit, 554.8, 0.01) && !r.ok && r.klass === 'C', 'Mu 554.8, class C');
  ok(PS.prestressProblems(r).some((q) => q.id === 'concrete.prestress:strength' && q.severity === 'error'), 'listed as a problem');
  ok(PS.cleanPrestress(edit((x) => { x.losses.total = 55; })).losses.total === 50, 'total loss 55 → 50');
  // fpi 800, total 45 %: fse = 440 < 930
  const low = run((x) => { x.strand.fpi = 800; x.losses.total = 45; });
  is(low, 'strength', 'not-checked', null);
  is(low, 'least', 'not-checked', null);
  is(low, 'development-length', 'not-checked', null);
  ok(by(low, 'strength').why === 'low-fse' && low.figures.fps === null && low.figures.phiMn === null, 'never a number');
}

console.log('Typed section, flange, lengths, lines');
{
  const a = run(), b = run((x) => { x.section = { kind: 'typed', b: 300, h: 600, A: 180000, I: 5.4e9, yb: 300, bw: 300, hf: 0 }; });
  ok(JSON.stringify(a.rows) === JSON.stringify(b.rows) && a.klass === b.klass, 'the typed rectangle gives the same table');
  // flange: b 1200, bw 200, hf 50: ρp = 592.2/(1200 × 500) = 0.000987; fps = 1860 (1 - 0.36635 × 0.000987 × 46.5) = 1828.73; T = 1 082 973
  // a = T/(0.85 × 40 × 1200) = 26.5 < hf → not flanged. With Aps 2000: ρp 0.003333; fps = 1860 (1 - 0.36635 × 0.003333 × 46.5) = 1754.38; T = 3 508 760
  // a = 86.0 > 50: Cf = 34 × 1000 × 50 = 1 700 000; web a = (3 508 760 - 1 700 000)/(34 × 200) = 265.99
  const T = run((x) => { x.section = { kind: 'typed', b: 1200, h: 600, A: 170000, I: 6e9, yb: 300, bw: 200, hf: 50 }; x.strand.Aps = 2000; });
  ok(T.figures.flanged && near(T.figures.a, 265.99, 0.1), 'flanged branch: web a 266', T.figures.a);
  // Mn = 1 808 760 × (500 - 133.0) + 1 700 000 × 475 = 663.8e6 + 807.5e6 = 1471.3 kN·m; c = a/β1 = 348.0; εt = 0.00131 → φ 0.65
  ok(by(T, 'strength').why === 'flanged' && by(T, 'strength').state === 'look' && near(by(T, 'strength').value, 0.65 * 1471.3, 1), 'φMn of the flanged section, to look at', by(T, 'strength').value);
  is(run((x) => { x.L = 3500; x.loads.wL = 9; }), 'development-length', 'look', 1797.8, 0.5);
  is(run((x) => { x.L = 3600; }), 'development-length', 'ok');
  is(run((x) => { x.strand.type = 'bar'; x.strand.fpi = 1300; }), 'transfer-length', 'not-checked', null);
  // a typed self weight replaces the one from A
  ok(near(run((x) => { x.loads.selfWeight = 10; }).figures.Msw, 125e6, 1), 'typed self weight');
}

console.log('Clamps, absent and bad figures');
{
  ok(PS.cleanPrestress(undefined) === null && PS.cleanPrestress(null) === null && PS.cleanPrestress('x') === null && PS.cleanPrestress([1]) === null && PS.prestressCheck(null).ok === false, 'absent and bad types → null');
  const d = PS.cleanPrestress({});
  ok(d.section.A === 180000 && d.strand.fpi === null && d.strand.eEnd === null && d.strand.db === 12.7 && d.losses.total === 20 && d.L === 10000 && PS.prestressCheck({}).figures.fpi === 1395, 'the starting figures: fpi 0.75 fpu, ends as midspan');
  const k = PS.cleanPrestress({ strand: { fpu: 9999, eMid: 1e9, Aps: -5, fpi: 'abc', type: 'x' }, losses: { atTransfer: 90, total: 1 }, concrete: { fc: 0, weight: 999 }, L: -1, section: { b: 'q' } });
  ok(k.strand.fpu === 2100 && k.strand.eMid === 300 && k.strand.Aps === 10 && k.strand.fpi === null && k.strand.type === 'low' && k.losses.atTransfer === 30 && k.losses.total === 30 && k.concrete.fc === 17 && k.concrete.weight === 30 && k.L === 1000 && k.section.b === 300, 'every figure clamped', JSON.stringify(k));
  ok(JSON.stringify(PS.cleanPrestress(k)) === JSON.stringify(k), 'cleaning is stable');
}

console.log('Kept with the concrete settings');
{
  const bare = FC.cleanConcrete({ mat: { fc: 30 } });
  ok(!('prestress' in bare), 'a model without figures cleans as before');
  const kept = FC.cleanConcrete({ prestress: EX });
  ok(kept.prestress && JSON.stringify(FC.cleanConcrete(JSON.parse(JSON.stringify(kept))).prestress) === JSON.stringify(PS.cleanPrestress(EX)), 'saved and read back');
  const tables = FC.concreteTables({ concrete: kept, prestress: PS.prestressCheck(kept.prestress) }, (x) => x);
  ok(tables.some((x) => x.title === 'frame.ps.title'), 'in the report tables');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
