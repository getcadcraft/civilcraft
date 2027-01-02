#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-inlet.mjs — MW.430 street inlets and gutter spread (inlet.js, hydro.js, project.js), DOM-free, in Node.
 *   node tools/civilcraft-test/test-inlet.mjs [--build dev|x.y] [--verbose]
 * Cases are worked by hand from the equations of the federal urban drainage manual (HEC-22, 3rd ed.): gutter Q = (Kc/n)·Sx^(5/3)·SL^½·T^(8/3);
 * Eo = 1 − (1 − W/T)^2.67; LT = Kc·Q^0.42·SL^0.3·(1/(n·Se))^0.6; E = 1 − (1 − L/LT)^1.8; weir and orifice forms in a sag. The printed examples of the
 * manual itself are NOT in here (the manual was not at hand): the numbers are the equations evaluated independently in this file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const { registerHooks } = await import('node:module');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, c, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, c); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const IN = await mod('inlet.js'), HY = await mod('hydro.js'), PJ = await mod('project.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);

section('gutter, uniform cross slope');
{
  // US: Sx 0.02, SL 0.01, n 0.016, spread 8 ft: Q = 0.56/0.016 · 0.02^1.67… (the 5/3 power) · 0.1 · 8^(8/3)
  const Q = (0.56 / 0.016) * Math.pow(0.02, 5 / 3) * 0.1 * Math.pow(8, 8 / 3);
  const g = IN.gutter(Q, 0.02, 0.01, 0.016, {}, 'ft');
  near(g.T, 8, 1e-6, 'US: the flow of an 8 ft spread gives 8 ft back'); near(g.d, 0.16, 1e-6, 'depth = T·Sx = 0.16 ft'); near(Q, 1.32, 0.02, 'about 1.32 cfs');
  near(g.A, 0.5 * 8 * 0.16, 1e-6, 'area of the triangle');
  const Qm = (0.376 / 0.016) * Math.pow(0.02, 5 / 3) * 0.1 * Math.pow(2.5, 8 / 3);
  near(IN.gutter(Qm, 0.02, 0.01, 0.016, {}, 'm').T, 2.5, 1e-6, 'SI: the flow of a 2.5 m spread gives 2.5 m back');
  ok(IN.gutter(0, 0.02, 0.01, 0.016, {}, 'ft').T === 0, 'no flow, no spread'); ok(IN.gutter(1, 0, 0.01, 0.016, {}, 'ft') === null, 'a flat cross slope: null');
}
section('gutter, composite (depressed)');
{
  const W = 2, a = 0.125, Sx = 0.02, SL = 0.02, n = 0.016, Sw = Sx + a / W;
  for (const T of [1.5, 5, 9]) {
    const Q = IN.gutterFlow(T, Sx, SL, n, { W, a }, 'ft'), g = IN.gutter(Q, Sx, SL, n, { W, a }, 'ft');
    near(g.T, T, 1e-6, `composite: spread ${T} ft round trip`);
  }
  // by the manual's form: Q = Qs / (1 − Eo), Qs = Kc/n·Sx^(5/3)·SL^½·(T − W)^(8/3)·… written out for the section beyond the depression
  const T = 9, k = (0.56 / 0.016) * Math.sqrt(SL), ds = (T - W) * Sx, Qs = (k * Math.pow(ds, 8 / 3)) / Sx, Qw = (k * (Math.pow(ds + W * Sw, 8 / 3) - Math.pow(ds, 8 / 3))) / Sw;
  near(IN.gutterFlow(T, Sx, SL, n, { W, a }, 'ft'), Qs + Qw, 1e-9, 'sum of the two sections');
  const Eo = 1 / (1 + (Sw / Sx) / (Math.pow(1 + (Sw / Sx) / (T / W - 1), 8 / 3) - 1));   // the manual's printed Eo (exponent 2.67)
  near(Qw / (Qs + Qw), Eo, 0.002, 'Eo of the manual (' + Eo.toFixed(4) + ')');
  const g = IN.gutter(Qs + Qw, Sx, SL, n, { W, a }, 'ft'); near(g.Eo, Qw / (Qs + Qw), 1e-6, 'gutter() reports Eo'); near(g.d, T * Sx + a, 1e-9, 'kerb depth = T·Sx + a');
  const uni = IN.gutter(Qs + Qw, Sx, SL, n, {}, 'ft'); ok(g.T < uni.T, 'a depression narrows the spread');
}
section('grate on grade');
{
  const gu = { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 }, Q = 2, gt = IN.gutter(Q, 0.02, 0.02, 0.016, {}, 'ft');
  const r = IN.inletOnGrade('grate', { L: 3, W: 2, Vo: 2.5 }, gu, Q, { units: 'ft' });
  const Eo = 1 - Math.pow(1 - 2 / gt.T, 2.67), Rf = 1 - 0.09 * (gt.V - 2.5), Rs = 1 / (1 + (0.15 * Math.pow(gt.V, 1.8)) / (0.02 * Math.pow(3, 2.3))), E = Rf * Eo + Rs * (1 - Eo);
  near(r.Rf, Rf, 1e-9, 'frontal flow taken'); near(r.Rs, Rs, 1e-9, 'side flow taken');   // each by itself: at this flow two wrong constants once gave nearly the same efficiency
  near(r.Eo, Eo, 0.002, 'frontal flow ratio'); near(r.E, E, 0.002, `efficiency ${E.toFixed(4)}`); near(r.captured + r.bypass, Q, 1e-12, 'captured + bypass = arriving');
  const slow = IN.inletOnGrade('grate', { L: 3, W: 2, Vo: 50 }, gu, Q, { units: 'ft' }); near(slow.Rf, 1, 1e-12, 'below the splash-over velocity: Rf = 1');
  const cl = IN.inletOnGrade('grate', { L: 3, W: 2, Vo: 2.5, clog: 0.5 }, gu, Q, { units: 'ft' }); near(cl.captured, r.captured * 0.5, 1e-9, 'clogging 50 % halves the capture');
  const m = IN.inletOnGrade('grate', { L: 0.9, W: 0.6, Vo: 0.8 }, { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 }, 0.05, { units: 'm' }); near(m.captured + m.bypass, 0.05, 1e-12, 'SI: mass balance'); ok(m.E > 0 && m.E < 1, 'SI: partial capture');
}
section('curb opening and slotted on grade');
{
  const gu = { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 }, Q = 2, LT = 0.6 * Math.pow(Q, 0.42) * Math.pow(0.02, 0.3) * Math.pow(1 / (0.016 * 0.02), 0.6);
  const r = IN.inletOnGrade('curb', { L: 10 }, gu, Q, { units: 'ft' });
  near(r.LT, LT, 1e-9, `LT = ${LT.toFixed(2)} ft`); near(r.E, 1 - Math.pow(1 - 10 / LT, 1.8), 1e-9, 'E = 1 − (1 − L/LT)^1.8');
  near(IN.inletOnGrade('curb', { L: 40 }, gu, Q, { units: 'ft' }).E, 1, 1e-12, 'longer than LT: all of it');
  const LTm = 0.817 * Math.pow(0.1, 0.42) * Math.pow(0.02, 0.3) * Math.pow(1 / (0.016 * 0.02), 0.6);
  near(IN.inletOnGrade('curb', { L: 3 }, gu, 0.1, { units: 'm' }).LT, LTm, 1e-9, 'SI LT');
  const dep = IN.inletOnGrade('curb', { L: 10 }, { ...gu, W: 2, a: 0.125 }, Q, { units: 'ft' }); ok(dep.E > r.E * 0 && dep.captured + dep.bypass === Q || Math.abs(dep.captured + dep.bypass - Q) < 1e-12, 'depressed gutter: balance'); 
  ok(IN.inletOnGrade('slotted', { L: 10 }, gu, Q, { units: 'ft' }).form === 'slotted', 'slotted inlet runs');
}
section('combined inlet');
{
  const gu = { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 }, Q = 2;
  const same = IN.inletOnGrade('combined', { L: 3, W: 2, Vo: 2.5, Lc: 3 }, gu, Q, { units: 'ft' }), gr = IN.inletOnGrade('grate', { L: 3, W: 2, Vo: 2.5 }, gu, Q, { units: 'ft' });
  near(same.captured, gr.captured, 1e-12, 'equal lengths: no more than the grate alone');
  const sw = IN.inletOnGrade('combined', { L: 3, W: 2, Vo: 2.5, Lc: 9 }, gu, Q, { units: 'ft' }); ok(sw.captured > gr.captured && sw.form === 'combined-sweeper', 'a longer curb opening ahead adds capture');
  near(sw.captured + sw.bypass, Q, 1e-12, 'balance');
}
section('in a sag');
{
  const gu = { Sx: 0.02, SL: 0, n: 0.016, W: 0, a: 0 };
  const gr = IN.inletInSag('grate', { L: 3, W: 2, open: 0.5 }, gu, 3, { units: 'ft' });
  near(3.0 * (2 * 2 + 3) * Math.pow(gr.d, 1.5), 3, 1e-6, 'grate weir: Q = 3.0·P·d^1.5 at d = ' + gr.d.toFixed(3)); ok(gr.form === 'weir' && gr.bypass === 0 && gr.captured === 3, 'weir ruled, all captured');
  near(gr.T, gr.d / 0.02, 1e-9, 'spread = d / Sx');
  const big = IN.inletInSag('grate', { L: 3, W: 2, open: 0.5 }, gu, 20, { units: 'ft' }); ok(big.form === 'orifice', 'a large flow: the orifice form rules (d ' + big.d.toFixed(2) + ')');
  near(0.67 * 0.5 * 6 * Math.sqrt(2 * 32.174 * big.d), 20, 1e-6, 'orifice: Q = 0.67·Ag·√(2gd)');
  const cb = IN.inletInSag('curb', { L: 5, h: 0.5 }, gu, 3, { units: 'ft' }); near(3.0 * 5 * Math.pow(cb.d, 1.5), 3, 1e-6, 'curb opening weir: 3.0·L·d^1.5'); 
  const cbo = IN.inletInSag('curb', { L: 5, h: 0.5 }, gu, 20, { units: 'ft' }); ok(cbo.form === 'orifice', 'curb opening orifice at depth ' + cbo.d.toFixed(2)); near(0.67 * 0.5 * 5 * Math.sqrt(2 * 32.174 * (cbo.d - 0.25)), 20, 1e-6, 'curb orifice: 0.67·h·L·√(2g(d − h/2))');
  const sm = IN.inletInSag('curb', { L: 1.5, h: 0.15 }, gu, 0.1, { units: 'm' }); near(1.6 * 1.5 * Math.pow(sm.d, 1.5), 0.1, 1e-6, 'SI curb weir: 1.60·L·d^1.5');
  near(IN.inletInSag('curb', { L: 5, h: 0.5, clog: 0.5 }, gu, 3, { units: 'ft' }).d > cb.d ? 1 : 0, 1, 0, 'clogging deepens the pond');
}

// S1 → S2 → S3 street: 1 ac C 0.9 at each, tc 10; S1, S2 grate on grade, S3 curb opening in a sag
const sq = (x, y, s) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
function net(inl = true) {
  const A = Math.sqrt(43560);
  const st = (id, i, extra = {}) => ({ id, name: id.toUpperCase(), x: i * 200, y: 0, rim: 110 - 2 * i, sumpDepth: 0, dia: 48, ...extra });
  const gutter = { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 };
  return {
    name: 'Storm', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
    structures: [st('s1', 0, inl ? { inlet: { kind: 'grate', location: 'grade', L: 3, W: 2, Vo: 2.5, clog: 0, to: 's2', gutter } } : {}), st('s2', 1, inl ? { inlet: { kind: 'grate', location: 'grade', L: 3, W: 2, Vo: 2.5, clog: 0, to: 's3', gutter } } : {}),
      st('s3', 2, inl ? { inlet: { kind: 'curb', location: 'sag', L: 5, h: 0.5, clog: 0, to: null, gutter } } : {}), st('s4', 3)],
    pipes: [{ id: 'p1', name: 'P1', from: 's1', to: 's2', dia: 12, invUp: 105, invDn: 103 }, { id: 'p2', name: 'P2', from: 's2', to: 's3', dia: 18, invUp: 102.6, invDn: 100.6 }, { id: 'p3', name: 'P3', from: 's3', to: 's4', dia: 18, invUp: 100.4, invDn: 98.4 }],
    catchments: [0, 1, 2].map((i) => ({ id: 'k' + (i + 1), name: 'A' + (i + 1), pts: sq(i * 200 - 100, 50, A), C: 0.9, tc: 10, to: 's' + (i + 1) })),
    hydro: null,
  };
}
section('network: mass balance, bypass chain, pipes from captured flows');
{
  const plain = HY.rationalFlows(net(false), 'ft'), n = net(true), r = HY.rationalFlows(n, 'ft'), R = r.inlets;
  const i10 = HY.idf(10, HY.cleanHydro(null, 'ft')), own = 0.9 * i10;
  ok(R && R.size === 3, 'three inlets computed');
  near(R.get('s1').arriving, own, 1e-9, 'first inlet: arriving = its catchment (C·A·i = ' + own.toFixed(3) + ' cfs)');
  near(R.get('s2').arriving, own + R.get('s1').bypass, 1e-9, 'second: arriving = own + the first one’s bypass');
  near(R.get('s3').arriving, own + R.get('s2').bypass, 1e-9, 'third (a sag): arriving = own + the second one’s bypass (chain of three)');
  for (const [id, f] of R) near(f.captured + f.bypass, f.arriving, 1e-9, id + ': captured + bypass = arriving');
  near(r.pipes.get('p1').Q, R.get('s1').captured, 1e-9, 'pipe P1 carries what the first inlet captured');
  near(r.pipes.get('p2').Q, plain.pipes.get('p2').Q - R.get('s2').bypass, 1e-9, 'pipe P2 = the rational flow less the second inlet’s bypass (the first one’s was taken back in)');
  near(r.pipes.get('p3').Q, plain.pipes.get('p3').Q, 1e-9, 'pipe P3 = the full rational flow: the sag takes every bypass back, nothing leaves');
  ok(r.pipes.get('p1').Q < plain.pipes.get('p1').Q, 'P1 smaller than without inlets');
  ok(R.get('s3').form === 'weir' || R.get('s3').form === 'orifice', 'the sag names the weir or orifice form: ' + R.get('s3').form);
  const sz = HY.sizePipes(n, r, 'ft'), szP = HY.sizePipes(net(false), plain, 'ft'); ok(sz.find((x) => x.id === 'p1').Q === r.pipes.get('p1').Q, 'sizing uses the captured flow'); ok(szP.length === 3, 'sizing still runs');
  const lim = HY.rationalFlows({ ...n, hydro: { ...HY.cleanHydro(null, 'ft'), spreadLimit: R.get('s1').T / 2 } }, 'ft');
  ok(lim.inlets.get('s1').over && lim.problems.some((q) => q.id === 's1'), 'a spread limit below the first inlet’s spread marks it and lists a problem');
  ok(!HY.rationalFlows({ ...n, hydro: { ...HY.cleanHydro(null, 'ft'), spreadLimit: 1000 } }, 'ft').inlets.get('s1').over, 'a wide limit: not marked');
}
section('network without inlets: same as before');
{
  const r = HY.rationalFlows(net(false), 'ft'), i10 = HY.idf(10, HY.cleanHydro(null, 'ft'));
  ok(!r.inlets && !('Qr' in r.pipes.get('p1')), 'no inlet results, no changes to the flows'); near(r.pipes.get('p1').Q, 0.9 * i10, 1e-12, 'P1 = C·A·i'); ok(r.pipes.get('p3').Q > 2.5 * 0.9 * i10, 'P3 is the sum of three catchments (rational: the longer tc lowers i)');
  ok(JSON.stringify(HY.cleanHydro(null, 'ft')).indexOf('spreadLimit') < 0, 'settings carry no spread limit unless typed');
}
section('bypass loops and file round trip');
{
  const a = net(true); a.structures[2].inlet = { ...a.structures[2].inlet, location: 'grade', to: 's1' };
  ok(IN.bypassLoop(a.structures) !== null, 'a loop of bypass links is found'); ok(IN.bypassLoop(net(true).structures) === null, 'the chain is not a loop');
  ok(HY.rationalFlows(a, 'ft').problems.some((q) => q.msg === I18N.t('in.loop')), 'the calculation says so in words');
  const p = new PJ.Project(); p.state.units = 'ft'; p.state.network = { ...net(true), hydro: { ...HY.cleanHydro(null, 'ft'), spreadLimit: 6 } };
  const q = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  const x = q.state.network.structures; ok(x[0].inlet.kind === 'grate' && x[0].inlet.to === 's2' && x[2].inlet.location === 'sag' && x[2].inlet.kind === 'curb' && x[3].inlet === undefined, 'inlets saved and read back'); ok(q.state.network.hydro.spreadLimit === 6, 'spread limit saved and read back');
  near(x[0].inlet.gutter.Sx, 0.02, 1e-12, 'gutter values kept'); near(x[0].inlet.L, 3, 1e-12, 'sizes kept');
  const bad = JSON.parse(JSON.stringify(p.toJSON())); bad.network.structures[2].inlet.to = 's1'; bad.network.structures[2].inlet.location = 'grade'; bad.network.structures[0].inlet.kind = 'nonsense';
  const b = PJ.Project.fromJSON(bad).project.state.network.structures; ok(IN.bypassLoop(b) === null, 'a loop in a file is broken on reading'); ok(b[0].inlet === undefined, 'an unknown kind is dropped');
  const old = PJ.Project.fromJSON(JSON.parse(JSON.stringify(Object.assign(new PJ.Project(), { state: { ...p.state, network: net(false) } }).toJSON()))).project; ok(old.state.network.structures.every((s) => !s.inlet), 'a file without inlets reads without them');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
