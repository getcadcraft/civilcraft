#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dapped.mjs — the dapped beam end check (MW.1413) against two examples worked by hand below (every intermediate written out), each line at its
 * limit, the two units, cleaning of saved data and the drawing.
 *   node tools/detailcraft-test/test-dapped.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const K = await load('dapped.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 5e-4) => Math.abs(a - b) <= tol;
const get = (r, id) => r.checks.find((c) => c.id === id) || r.limits.find((c) => c.id === id);
const IN = 25.4, IN2 = 645.16, KIP = 4.4482216152605;
const ratios = (r) => r.checks.map((c) => c.ratio);

// ---- example 1, psi and inches -----------------------------------------------------------------------------------------------------------------
// bw 16, h 28, nib dn 16, ln 8, plate 4 long at 4 from the end, a 8, nib bars run 54 past the corner, cover 1.5; Vu 100,000 lb, Nu 20,000 lb;
// fc' 5,000, fy 60,000, lambda 1; nib bars 5 #6 (0.44 in² each, db 0.75), hanger 6 #4 of 2 legs, level ties 3 #4, upright ties 3 #4 (0.20 in², db 0.5)
//   d    = 16 - 1.5 - 0.75/2 = 14.125            Nu   = max(20,000, 0.2 × 100,000) = 20,000
//   Af   = 100,000 × 8 / (0.75 × 60,000 × 14.125) = 800,000 / 635,625 = 1.258604      An = 20,000 / 45,000 = 0.444444
//   As   = 1.703048 needed, 5 × 0.44 = 2.2 given                                       ratio 0.774113
//   mu = 1.4      Avf = 100,000 / (45,000 × 1.4) = 1.587302      2/3 Avf + An = 1.058201 + 0.444444 = 1.502646     /2.2 = 0.683021
//   Ac = 16 × 14.125 = 226     min(0.2 × 5,000 = 1,000, 480 + 400 = 880, 1,600) × 226 = 198,880    × 0.75 = 149,160    Vu/ = 0.670421
//   Ah = 0.5 × max(1.258604, 1.058201) = 0.629302 against 3 × 2 × 0.2 = 1.2            ratio 0.524418
//   direct shear line = the greatest of 0.683021, 0.670421, 0.524418
//   Ash  = 100,000 / 45,000 = 2.222222 against 6 × 2 × 0.2 = 2.4                       ratio 0.925926
//   sqrt(5,000) = 70.710678    Vc = 2 × 70.710678 × 226 = 31,961.23    Av fy = Ah fy = 1.2 × 60,000 = 72,000
//   phiVn = 0.75 × (72,000 + 72,000 + 31,961.23) = 131,970.9          100,000 / 131,970.9 = 0.757743
//   each way at least (100,000/0.75 - 31,961.23) / 2 = 50,686.05      / 72,000 = 0.703973
//   bearing 0.65 × 0.85 × 5,000 × (4 × 16 = 64) = 176,800             100,000 / 176,800 = 0.565611
//   h - d = 13.875 > 12 so psi_t 1.3     ld = 60,000 × 1.3 × 0.75 / (25 × 70.710678) = 58,500 / 1,767.767 = 33.0926 against 54 - 14.125 = 39.875   0.829908
//   hook: psi_c = 5,000/15,000 + 0.6 = 0.933333     ldh = 60,000 × 1.6 × 1.25 × 0.933333 / (55 × 70.710678) × 0.5^1.5 = 28.7986 × 0.353553 = 10.1818
//   available (28 - 16) + (4 + 8 - 8) - 1.5 = 14.5                    ratio 0.702194
{
  const r = K.checkDapped(K.DEFAULTS_US), f = r.figures;
  ok(near(f.d / IN, 14.125, 1e-9) && near(f.Nu / KIP, 20, 1e-6), 'US d and Nu');
  ok(near(f.Af / IN2, 1.258604, 1e-6) && near(f.An / IN2, 0.444444, 1e-6) && near(f.Avf / IN2, 1.587302, 1e-6) && near(f.Ah / IN2, 0.629302, 1e-6) && near(f.Ash / IN2, 2.222222, 1e-6), 'US steel areas');
  ok(near(f.ldNib / IN, 33.0926, 1e-4) && near(f.ldHan / IN, 10.1818, 1e-4), 'US lengths ' + f.ldNib / IN + ' ' + f.ldHan / IN);
  const want = { 'nib-steel': 0.774113, 'direct-shear': 0.683021, hanger: 0.925926, 'nib-diagonal': 0.757743, bearing: 0.565611, anchorage: 0.829908 };
  for (const [id, w] of Object.entries(want)) ok(near(get(r, id).ratio, w, 2e-6) && get(r, id).status === 'ok', `US ${id} ${get(r, id).ratio} = ${w}`);
  ok(r.checks.length === 6 && r.checks.every((c) => c.clause && c.vars.formula), 'six lines, each with a clause and a formula');
  ok(get(r, 'nib-depth').status === 'ok' && get(r, 'span-depth').status === 'ok' && near(get(r, 'span-depth').ratio, 8 / 14.125, 1e-9), 'limits of the method pass');
  const q = get(r, 'nib-diagonal').q;
  ok(near(q.Vc[0] / KIP, 31.96123, 1e-4) && near(q.cap[0] / KIP, 131.9709, 1e-3) && near(q.half[0] / KIP, 50.68605, 1e-4), 'US nib diagonal forces');
}

// ---- example 2, MPa and mm ---------------------------------------------------------------------------------------------------------------------
// The same formulas; the psi coefficients are converted exactly (1 psi = 0.006894757 MPa, its root 0.0830348).
// bw 400, h 700, dn 400, ln 200, plate 100 long at 100, a 200, bars 1,350 past the corner, cover 40; Vu 450 kN, Nu 90 kN; fc' 35, fy 420
// #6: 283.8704 mm², db 19.05.  #4: 129.032 mm², db 12.7
//   d = 400 - 40 - 9.525 = 350.475        Nu = max(90, 90) = 90
//   Af = 450,000 × 200 / (0.75 × 420 × 350.475) = 90,000,000 / 110,399.6 = 815.220     An = 90,000 / 315 = 285.714
//   As = 1,100.935 needed, 5 × 283.8704 = 1,419.352 given                               ratio 0.775661
//   Avf = 450,000 / (315 × 1.4) = 1,020.408      2/3 Avf + An = 680.272 + 285.714 = 965.986    / 1,419.352 = 0.680582
//   Ac = 400 × 350.475 = 140,190    480 psi = 3.30948 MPa, + 0.08 × 35 = 6.10948 (under 0.2 fc' = 7 and 1,600 psi = 11.03)
//   0.75 × 6.10948 × 140,190 = 642,367 N      450,000 / 642,367 = 0.700534   ← greatest of the direct shear line
//   Ah = 0.5 × max(815.220, 680.272) = 407.610 against 774.192                          0.526497
//   Ash = 450,000 / 315 = 1,428.571 against 6 × 2 × 129.032 = 1,548.384                 0.922621
//   2 × 0.0830348 = 0.166070, × sqrt(35) = 5.916080 → 0.982479 MPa     Vc = 137,734 N      Av fy = 774.192 × 420 = 325,161
//   phiVn = 0.75 × (650,321 + 137,734) = 591,041      450,000 / 591,041 = 0.761368
//   each way (600,000 - 137,734) / 2 = 231,133 / 325,161 = 0.710826
//   bearing 0.65 × 0.85 × 35 × (100 × 400) = 773,500     450,000 / 773,500 = 0.581771
//   h - d = 349.525 > 304.8 so 1.3      ld = 420 / (25 × 0.0830348 × 5.916080 = 12.28097) × 1.3 × 19.05 = 846.95      available 1,350 - 350.475 = 999.525   0.847345
//   psi_c = 35 / 103.4214 + 0.6 = 0.938420      ldh = 262.00 mm (10.3151 in)     available 300 + 100 - 40 = 360      0.727778
{
  const r = K.checkDapped(K.DEFAULTS_SI), f = r.figures;
  ok(near(f.d, 350.475, 1e-9) && near(f.Af, 815.220, 1e-3) && near(f.An, 285.714, 1e-3) && near(f.Avf, 1020.408, 1e-3) && near(f.Ah, 407.610, 1e-3) && near(f.Ash, 1428.571, 1e-3), 'SI steel areas ' + JSON.stringify(f));
  ok(near(f.ldNib, 846.95, 0.02) && near(f.ldHan, 262.0, 0.02), 'SI lengths ' + f.ldNib + ' ' + f.ldHan);
  const want = { 'nib-steel': 0.775661, 'direct-shear': 0.700534, hanger: 0.922621, 'nib-diagonal': 0.761368, bearing: 0.581771, anchorage: 0.847345 };
  for (const [id, w] of Object.entries(want)) ok(near(get(r, id).ratio, w, 5e-6) && get(r, id).status === 'ok', `SI ${id} ${get(r, id).ratio} = ${w}`);
}

// ---- units: what is shown changes, the figures and ratios do not ------------------------------------------------------------------------------
{
  const a = ratios(K.checkDapped(K.DEFAULTS_US)), b = ratios(K.checkDapped({ ...K.DEFAULTS_US, units: 'si' }));
  ok(a.every((x, i) => x === b[i]), 'switching the shown units leaves every ratio the same');
  ok(K.num(152.4, 'length', 'us') === '6' && K.num(152.4, 'length', 'si') === '152.4' && K.num(K.KN_KIP * 100, 'force', 'us') === '100', 'shown figures');
  ok(near(K.fromShown(K.toShown(34.47, 'stress', 'us'), 'stress', 'us'), 34.47, 1e-9) && near(K.fromShown(6, 'length', 'us'), 152.4, 1e-9), 'there and back');
}

// ---- each line alone at its limit --------------------------------------------------------------------------------------------------------------
{
  const base = K.DEFAULTS_US;
  const at = (id, key, lo, hi) => {   // the value of `key` where line `id` crosses 1, by halving
    const f = (v) => get(K.checkDapped({ ...base, [key]: v }), id).status === 'fail';
    let a = lo, b = hi; const fa = f(a);
    for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (f(m) === fa) a = m; else b = m; }
    return [get(K.checkDapped({ ...base, [key]: fa ? b : a }), id), get(K.checkDapped({ ...base, [key]: fa ? a : b }), id)];
  };
  // hanger: 2.4 in² × 45,000 = 108 kip
  let [p, q] = at('hanger', 'Vu', 100 * KIP, 130 * KIP);
  ok(near(p.demand / IN2, 2.4, 1e-6) && p.status === 'ok' && q.status === 'fail', 'hanger passes to 108 kip and fails past it');
  ok(near(2.4 * 45, 108) && get(K.checkDapped({ ...base, Vu: 108.01 * KIP }), 'hanger').status === 'fail', 'just past 108 kip fails');
  for (const [id, key, lo, hi] of [['nib-steel', 'a', 150, 900], ['direct-shear', 'Vu', 100 * KIP, 300 * KIP], ['nib-diagonal', 'Vu', 100 * KIP, 200 * KIP], ['bearing', 'bl', 1, 200], ['anchorage', 'ext', 100, 2000]]) {
    [p, q] = at(id, key, lo, hi);
    ok(p.status === 'ok' && q.status === 'fail' && near(p.ratio, 1, 1e-6), id + ' at its limit');
  }
  ok(get(K.checkDapped({ ...base, hanN: 7, Vu: 120 * KIP }), 'hanger').status === 'ok' && get(K.checkDapped({ ...base, Vu: 120 * KIP }), 'hanger').status === 'fail', 'one more stirrup passes at 120 kip');
  const at120 = K.checkDapped({ ...base, Vu: 120 * KIP });
  ok(at120.checks.filter((c) => c.status === 'fail').map((c) => c.id).join() === 'hanger' && at120.figures.raisedNu && near(at120.figures.Nu / KIP, 24, 1e-6), 'at 120 kip only the hanger fails; Nu raised to 24');
  ok(get(K.checkDapped({ ...base, dn: 13 * IN }), 'nib-depth').status === 'warn', 'shallow nib warns');
  ok(get(K.checkDapped({ ...base, a: 15 * IN }), 'span-depth').status === 'fail', 'a/d over 1 fails');
  ok(!!get(K.checkDapped({ ...base, a: 1 * IN }), 'hanger-place') && !get(K.checkDapped(base), 'hanger-place'), 'hanger steel inside the nib is said');
  const none = K.checkDapped({ ...base, nibN: 0, hanN: 0, thN: 0, tvN: 0 });
  ok(none.checks.filter((c) => c.status === 'fail').length === 4 && none.checks.every((c) => !Number.isNaN(c.ratio)), 'no steel: four lines fail, no NaN');
}

// ---- cleaning and drawing ----------------------------------------------------------------------------------------------------------------------
{
  ok(K.cleanDapped(null) === null && K.cleanDapped([1]) === null && K.cleanDappedList('x').length === 0, 'rubbish gives nothing');
  const c = K.cleanDapped({ id: '<x>', name: ' \u0001A ', units: 'zz', h: -5, dn: 9999, Vu: 'nope', nibN: 2.6, nibBar: '#99', lambda: 7 });
  ok(c.id === 'de1' && c.name === 'A' && c.units === 'si' && c.h === 700 && c.dn === 400 && c.Vu === 450 && c.nibN === 3 && c.nibBar === '#6' && c.lambda === 1, 'bad input takes defaults ' + JSON.stringify(c));
  ok(K.cleanDapped({ h: 300, dn: 500 }).dn < 300, 'the nib is never as deep as the beam');
  const l = K.cleanDappedList([{ id: 'a' }, { id: 'a' }, null]);
  ok(l.length === 2 && l[1].id === 'ax', 'ids stay unique');
  const u = K.cleanDapped(K.DEFAULTS_US);
  ok(JSON.stringify(K.cleanDapped(JSON.parse(JSON.stringify(u)))) === JSON.stringify(u), 'a saved end reads back the same');
  const dr = K.dappedDrawing(u, K.checkDapped(u));
  const n = (k) => dr.paths.filter((p) => p.k === k).length;
  ok(n('main') === 1 && n('hanger') === 6 && n('tie') === 6 && n('crack') === 2 && n('plate') === 1, 'drawing: bars, 6 hanger stirrups, 6 ties, 2 cracks, plate');
  const xs = dr.paths.filter((p) => p.k === 'hanger').map((p) => Number(p.d.slice(1).split(' ')[0]));
  ok(Math.min(...xs) >= 260 + u.ln + u.cover - 0.2 && near(xs.reduce((s, v) => s + v, 0) / xs.length, 260 + u.xb + u.a, 0.2), 'hanger stirrups drawn outside the nib about their centroid ' + xs);
  const tx = dr.texts.map((t) => t.s);
  ok(tx.includes('h 28 in') && tx.includes('a 8 in') && tx.includes('Vu 100 kip') && tx.includes('5 #6') && dr.paths.every((p) => !/NaN|Infinity/.test(p.d)), 'drawing texts ' + tx.join(' | '));
}
console.log(`dapped: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
