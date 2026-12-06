/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the five sections added to the RF panel in round 2 (0.12 EC.8.2), written against the helpers of panel.js (passed in as `k`):
 *   hb      Harmonic balance      a small nonlinear circuit, one or two tones: spectra, a power sweep with the 1 dB point (lib/rf/hb.js)
 *   dpd     Pre-distortion        memory-polynomial pre-distortion of an amplifier model, with NMSE / EVM / ACPR and the spectra before and after (dpd.js)
 *   campus  Campus coverage       ray tracing in 3-D over terrain and buildings, drawn back into the open drawing (terrain.js)
 *   via     Vias and connectors   a via or a pin pair as L and C, its S-parameters and stub notch, and a check against the 3-D solver (via.js), and a full-wave extraction of a via in a ring of return vias or of a pin pair with Touchstone out (viafw.js)
 *   masks   Bus masks             a serial or memory eye tested against a mask, with margins in time and voltage (masks.js)
 * Text is always set as text. Every string is a key of lang/en.json (rf.*). Returns { sections, runs }.
 */
import * as R from './index.js';
import { lineChart, coverageMap, colourBar, eng } from './charts.js';
import { db20 } from './cx.js';
import { mountOwnData } from '../owndata/panel.js';
import { registerRfFormats, MASK_FORMAT, maskFromSet } from './owndata.js';

const g4 = (v, d = 4) => (Number.isFinite(v) ? Number(v.toPrecision(d)).toString() : v === Infinity ? '∞' : '–');
const NS = 'http://www.w3.org/2000/svg';
const MAX_HB_POINTS = 12;

export function mountDepth(k) {
  const { h, t, doc, fold, note, out, table, field, btn, need, aid, openText, host, state, num } = k;
  const runs = {};
  const grid = (fs) => h('div', { class: 'rf-grid' }, fs.map((f) => f.el));
  const clear = (...os) => { for (const o of os) o.replaceChildren(); };
  const warn = (o, key, vars) => o.append(note(key, vars, 'rf-warn'));

  // ================================================================================================ 1 harmonic balance
  const hbOut = out('hb'), hbSweepOut = out('hbsweep');
  const hf = { net: field('hb', 'net', R.hb.EXAMPLES.rectifier, { area: true }), node: field('hb', 'node', 'out'), source: field('hb', 'source', 'vs'), a0: field('hb', 'a0', '10m', { unit: t('rf.u.v') }), a1: field('hb', 'a1', '1', { unit: t('rf.u.v') }), points: field('hb', 'points', '10') };
  const setHb = (key) => () => { hf.net.set(R.hb.EXAMPLES[key]); hf.node.set(key === 'fet' ? 'd' : 'out'); hf.source.set(key === 'rectifier' ? 'vs' : key === 'fet' ? 'vg' : key === 'cubic' ? 'v1' : 'vi'); hbOut.replaceChildren(); hbSweepOut.replaceChildren(); };
  runs.hbRun = () => {
    clear(hbOut); const net = R.hb.parseNetlist(hf.net.v());
    for (const p of net.problems.slice(0, 5)) hbOut.append(h('p', { class: 'rf-warn', text: p.message }));
    if (net.problems.length) return null;
    const t0 = Date.now(); let s; try { s = R.hb.solve(net); } catch (e) { hbOut.append(h('p', { class: 'rf-err', text: e.message })); return null; }
    const node = hf.node.v().trim(); if (!s.V[node]) { warn(hbOut, 'rf.hb.nonode', { list: s.nodes.slice(0, 12).join(', ') }); return null; }
    if (!s.converged) warn(hbOut, 'rf.hb.noconv', { res: s.residual.toExponential(1) });
    const rows = s.lines.map((ln, l) => { const c = s.V[node][l], a = Math.hypot(c.re, c.im); return { ln, a, ph: (Math.atan2(c.im, c.re) * 180) / Math.PI, l }; }).filter((r) => r.a > 1e-15 || r.ln.f === 0);
    const dbv = (a) => (a > 0 ? db20(a) : -300);
    hbOut.append(table(rows.slice(0, 80).map((r) => ({ attrs: { 'data-rf-hb-row': r.ln.k.join(',') }, cells: [r.ln.k[1] === 0 && !net.hb.f2 ? (r.ln.k[0] === 0 ? t('rf.hb.dc') : t('rf.hb.harm', { n: r.ln.k[0] })) : r.ln.k[0] + ' f1 ' + (r.ln.k[1] < 0 ? '− ' : '+ ') + Math.abs(r.ln.k[1]) + ' f2', eng(r.ln.f, t('rf.u.hz')), g4(r.ln.f === 0 ? r.a * Math.sign(s.V[node][0].re || 1) : r.a, 5), g4(dbv(r.a), 4), r.ln.f === 0 ? '–' : g4(r.ph, 4)] })), [t('rf.hb.line'), t('rf.hb.freq'), t('rf.hb.amp'), t('rf.hb.dbv'), t('rf.hb.phase')]));
    const f = rows.filter((r) => r.ln.f > 0);
    hbOut.append(lineChart(doc, { x: f.map((r) => r.ln.f / 1e9), series: [{ name: node, y: f.map((r) => Math.max(dbv(r.a), -160)) }], xlabel: t('rf.hb.xGhz'), ylabel: t('rf.hb.dbv'), label: t('rf.hb.chart'), height: 180 }));
    hbOut.append(note('rf.hb.done', { it: s.iterations, res: s.residual.toExponential(1), n: s.unknowns, lines: s.lines.length, ms: Date.now() - t0, grid: s.grid[1] > 1 ? s.grid[0] + ' × ' + s.grid[1] : String(s.grid[0]) }, s.converged ? 'rf-note' : 'rf-warn'), note('rf.hb.limits'), aid());
    state.last.hb = s; return s;
  };
  runs.hbSweep = () => {
    clear(hbSweepOut); const net = R.hb.parseNetlist(hf.net.v()); if (net.problems.length) { hbSweepOut.append(h('p', { class: 'rf-warn', text: net.problems[0].message })); return null; }
    if (net.hb.f2) { warn(hbSweepOut, 'rf.hb.onetone'); return null; }
    const a0 = hf.a0.n(), a1 = hf.a1.n(), n = Math.round(hf.points.n()); need([a0], [a1], [n]); if (!(a0 > 0 && a1 > a0 && n >= 3 && n <= MAX_HB_POINTS * 3)) throw new Error('hbSweepBad');
    const amps = Array.from({ length: n }, (_, i) => a0 * Math.pow(a1 / a0, i / (n - 1))), name = hf.source.v().trim(), node = hf.node.v().trim();
    if (!net.vs.concat(net.isrc).some((x) => x.name === name)) { warn(hbSweepOut, 'rf.hb.nosource', { name }); return null; }
    const sw = R.hb.sweep(hf.net.v(), { source: name, node, amps }), gdb = (r) => db20(r.out / r.a);
    hbSweepOut.append(table(sw.rows.map((r, i) => ({ attrs: { 'data-rf-hb-sweep': String(i) }, cells: [g4(r.a, 4), g4(db20(r.a), 4), g4(r.out, 4), g4(db20(Math.max(r.out, 1e-300)), 4), g4(gdb(r) - (sw.smallGain > 0 ? db20(sw.smallGain) : 0), 3), g4(r.h3 > 0 && r.out > 0 ? db20(r.h3 / r.out) : -300, 4), r.converged ? '' : t('rf.hb.noconv.short')] })), [t('rf.hb.sw.in'), t('rf.hb.sw.indb'), t('rf.hb.sw.out'), t('rf.hb.sw.outdb'), t('rf.hb.sw.comp'), t('rf.hb.sw.h3'), '']));
    hbSweepOut.append(lineChart(doc, { x: amps.map((a) => db20(a)), series: [{ name: t('rf.hb.sw.outdb'), y: sw.rows.map((r) => db20(Math.max(r.out, 1e-300))) }], xlabel: t('rf.hb.sw.indb'), ylabel: t('rf.hb.sw.outdb'), label: t('rf.hb.sw.chart'), height: 170 }));
    hbSweepOut.append(note(sw.p1db ? 'rf.hb.sw.p1' : 'rf.hb.sw.nop1', sw.p1db ? { a: g4(sw.p1db.a, 4), db: g4(db20(sw.p1db.a), 4), out: g4(sw.p1db.out, 4), gain: g4(db20(sw.smallGain), 4) } : { gain: g4(db20(sw.smallGain), 4) }), aid());
    state.last.hbSweep = sw; return sw;
  };
  const hbSec = fold('hb', [note('rf.hb.intro'), h('div', { class: 'rf-row' }, ['rectifier', 'fet', 'cubic', 'tanh'].map((key) => btn('rf.hb.ex.' + key, setHb(key), { 'data-rf-act': 'hbex-' + key }))), hf.net.el, grid([hf.node]), h('div', { class: 'rf-row' }, [btn('rf.hb.run', runs.hbRun, { 'data-rf-act': 'hb', 'data-rf-out': 'hb' })]), hbOut,
    h('h4', { class: 'rf-sub', text: t('rf.hb.sweeptitle') }), note('rf.hb.sweephelp'), grid([hf.source, hf.a0, hf.a1, hf.points]), h('div', { class: 'rf-row' }, [btn('rf.hb.sweep', runs.hbSweep, { 'data-rf-act': 'hbsweep', 'data-rf-out': 'hbsweep' })]), hbSweepOut]);

  // ================================================================================================ 2 pre-distortion
  const dpOut = out('dpd');
  const df = { pa: field('dp', 'pa', 'rapp', { choices: ['rapp', 'saleh', 'table', 'memory'] }), vsat: field('dp', 'vsat', '1'), p: field('dp', 'p', '2'), taps: field('dp', 'taps', '1 0.25 -0.1'), table: field('dp', 'table', '0 0 0\n0.5 0.5 0\n1 0.8 10\n2 1 30', { area: true }),
    bw: field('dp', 'bw', '0.2'), n: field('dp', 'n', '16384', { choices: ['4096', '8192', '16384', '32768'] }), seed: field('dp', 'seed', '3'), drive: field('dp', 'drive', '0.25'), k: field('dp', 'k', '7', { choices: ['3', '5', '7', '9'] }), m: field('dp', 'm', '0', { choices: ['0', '1', '2', '3', '4'] }), it: field('dp', 'it', '3', { choices: ['1', '2', '3', '4', '5', '6'] }) };
  const makePa = () => {
    const kind = df.pa.v(), vs = df.vsat.n(), p = df.p.n(); need([vs], [p]);
    if (kind === 'rapp') return R.dpd.rapp({ gain: 1, vsat: vs, p });
    if (kind === 'saleh') return R.dpd.saleh({ ...R.dpd.SALEH_1981, scale: 0.45 / vs });
    if (kind === 'table') { const rows = df.table.v().split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length >= 2 && r.every(Number.isFinite)); if (rows.length < 2) throw new Error('dpdTable'); return R.dpd.tableAmp(rows.map((r) => ({ r: r[0], a: r[1], p: r[2] || 0 }))); }
    const taps = df.taps.v().split(/[\s,]+/).filter(Boolean).map(Number); if (!taps.length || taps.some((x) => !Number.isFinite(x))) throw new Error('dpdTaps'); return R.dpd.withMemory(R.dpd.saleh({ ...R.dpd.SALEH_1981, scale: 0.45 / vs }), taps);
  };
  runs.dpdRun = () => {
    clear(dpOut); const pa = makePa(), n = Number(df.n.v()), bw = df.bw.n(), seed = Math.round(df.seed.n()), drive = df.drive.n(), K = Number(df.k.v()), M = Number(df.m.v()), it = Number(df.it.v()); need([bw], [seed], [drive]);
    if (!(bw > 0.02 && bw < 0.45) || !(drive > 0)) throw new Error('dpdBad');
    const t0 = Date.now(), x0 = R.dpd.multicarrier({ n, bw, seed }), x = R.dpd.cplx(n); for (let i = 0; i < n; i++) { x.re[i] = x0.re[i] * drive; x.im[i] = x0.im[i] * drive; }
    const r = R.dpd.learn(pa, x, { orders: R.dpd.oddOrders(K), M, iterations: it, bw });
    if (!r.coef) { warn(dpOut, 'rf.dp.nofit'); return null; }
    const rows = [[t('rf.dp.nmse'), g4(r.before.nmse, 4), g4(r.after.nmse, 4), t('rf.u.db')], [t('rf.dp.evm'), g4(r.before.evm, 4), g4(r.after.evm, 4), '%'], [t('rf.dp.acpr'), g4(r.before.acpr, 4), g4(r.after.acpr, 4), t('rf.u.db')]];
    dpOut.append(table(rows.map((c, i) => ({ attrs: { 'data-rf-dp-row': ['nmse', 'evm', 'acpr'][i] }, cells: c })), [t('rf.dp.measure'), t('rf.dp.before'), t('rf.dp.after'), t('rf.dp.unit')]),
      table([[t('rf.dp.gain'), g4(r.gain.mag, 5) + ' ∠ ' + g4(r.gain.phaseDeg, 3) + '°'], [t('rf.dp.papr'), g4(r.papr.in, 4) + ' → ' + g4(r.papr.out, 4) + ' ' + t('rf.u.db')], [t('rf.dp.peak'), g4(Math.sqrt(Math.max(...Array.from(x.re, (v, i) => v * v + x.im[i] * x.im[i]))), 4)], [t('rf.dp.terms'), String(r.coef.re.length)]].map((c, i) => ({ attrs: { 'data-rf-dp-info': String(i) }, cells: c }))));
    if (r.after.nmse >= r.before.nmse) warn(dpOut, 'rf.dp.worse');
    const nfft = 2048, f = Array.from({ length: nfft }, (_, i) => (i < nfft / 2 ? i : i - nfft) / nfft).map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const psd = (sig) => { const P = R.dpd.welch(sig, nfft); return f.map(([, i]) => 10 * Math.log10(Math.max(P[i], 1e-14))); };
    dpOut.append(lineChart(doc, { x: f.map((q) => q[0]), series: [{ name: t('rf.dp.s.raw'), y: psd(r.y0) }, { name: t('rf.dp.s.dpd'), y: psd(r.y) }, { name: t('rf.dp.s.in'), y: psd(x) }], xlabel: t('rf.dp.xfs'), ylabel: t('rf.dp.ypsd'), label: t('rf.dp.chart'), height: 200 }));
    const cr = []; for (let o = 0; o < r.coef.orders.length; o++) for (let m = 0; m <= M; m++) { const j = o * (M + 1) + m; cr.push({ attrs: { 'data-rf-dp-coef': r.coef.orders[o] + ',' + m }, cells: [t('rf.dp.order', { k: r.coef.orders[o], m }), g4(r.coef.re[j], 5), g4(r.coef.im[j], 5)] }); }
    dpOut.append(h('h4', { class: 'rf-sub', text: t('rf.dp.coefs') }), table(cr.slice(0, 40), [t('rf.dp.term'), t('rf.dp.re'), t('rf.dp.im')]), h('div', { class: 'rf-row' }, [btn('rf.dp.save', () => host.download('predistorter.json', JSON.stringify({ format: 'cadcraft-memory-polynomial', orders: r.coef.orders, memory: M, re: Array.from(r.coef.re), im: Array.from(r.coef.im), gain: r.gain }, null, 1), 'application/json'), { 'data-rf-act': 'dpdsave' })]));
    dpOut.append(note('rf.dp.done', { ms: Date.now() - t0, n, it }), note('rf.dp.limits'), aid());
    state.last.dpd = r; return r;
  };
  const dpSec = fold('dpd', [note('rf.dp.intro'), grid([df.pa, df.vsat, df.p, df.taps, df.table, df.bw, df.n, df.seed, df.drive, df.k, df.m, df.it]), h('div', { class: 'rf-row' }, [btn('rf.dp.run', runs.dpdRun, { 'data-rf-act': 'dpd', 'data-rf-out': 'dpd' })]), dpOut]);

  // ================================================================================================ 3 campus coverage
  const caOut = out('campus'), caMap = h('div', { class: 'rf-out', 'data-rf-cmap': '' }), caRays = h('div', { class: 'rf-out', 'data-rf-crays': '' });
  const cf = { f: field('ca', 'f', '900M', { unit: t('rf.u.hz') }), hr: field('ca', 'hr', '1.5', { unit: t('rf.u.m') }), step: field('ca', 'step', '20', { unit: t('rf.u.m') }), thr: field('ca', 'thr', '-90', { unit: t('rf.u.dbm') }), terr: field('ca', 'terr', 'hill', { choices: ['flat', 'hill', 'grid'] }), zmax: field('ca', 'zmax', '25', { unit: t('rf.u.m') }), sigma: field('ca', 'sigma', '110', { unit: t('rf.u.m') }),
    ext: field('ca', 'ext', '0 0 450 450', { wide: true }), ground: field('ca', 'ground', 'on', { choices: ['on', 'off'] }), er: field('ca', 'er', '15'), sg: field('ca', 'sg', '0.005', { unit: 'S/m' }), pol: field('ca', 'pol', 'v', { choices: ['v', 'h'] }), walls: field('ca', 'walls', 'on', { choices: ['on', 'off'] }), wl: field('ca', 'wl', '6', { unit: t('rf.u.db') }), dif: field('ca', 'dif', 'on', { choices: ['on', 'off'] }),
    bld: field('ca', 'bld', R.terrain.EXAMPLE.buildings, { area: true }), txs: field('ca', 'txs', R.terrain.EXAMPLE.tx, { area: true }), filter: field('ca', 'filter', '', {}) };
  let gridTerrain = null, lastCampus = null;
  const sceneFrom = () => {
    const ext = cf.ext.v().trim().split(/[\s,]+/).map(num); if (ext.length !== 4 || ext.some((x) => !Number.isFinite(x)) || !(ext[2] > ext[0] && ext[3] > ext[1])) throw new Error('campusExt');
    let terrain; const mode = cf.terr.v();
    if (mode === 'grid') { if (!gridTerrain) throw new Error('campusGrid'); terrain = gridTerrain; }
    else if (mode === 'hill') { const zmax = cf.zmax.n(), sg = cf.sigma.n(); need([zmax], [sg]); terrain = R.terrain.hillTerrain({ x0: ext[0] - 50, y0: ext[1] - 50, x1: ext[2] + 50, y1: ext[3] + 50, dx: Math.max(5, Math.min(20, (ext[2] - ext[0]) / 60)), cx: (ext[0] + ext[2]) / 2, cy: (ext[1] + ext[3]) / 2, zmax, sigma: sg }); }
    else terrain = R.terrain.flatTerrain({ x0: ext[0] - 50, y0: ext[1] - 50, x1: ext[2] + 50, y1: ext[3] + 50, dx: Math.max(5, (ext[2] - ext[0]) / 60) });
    const pb = R.terrain.parseBuildings(cf.bld.v()); if (pb.problems.length) throw new Error(t('rf.ca.badBuilding', { n: pb.problems[0].line }));
    if (pb.buildings.length > 400) throw new Error('campusMany');
    const txs = []; cf.txs.v().split('\n').forEach((ln, i) => { const s = ln.trim(); if (!s || s[0] === '#') return; const v = s.split(/\s+/).map(num); if (v.length < 3 || v.slice(0, 3).some((x) => !Number.isFinite(x))) throw new Error(t('rf.ca.badTx', { n: i + 1 })); txs.push({ x: v[0], y: v[1], h: v[2], ptDbm: Number.isFinite(v[3]) ? v[3] : 30 }); });
    if (!txs.length) throw new Error('campusNoTx');
    return { scene: { terrain, buildings: pb.buildings }, txs, ext };
  };
  runs.campusRun = () => {
    clear(caOut, caMap, caRays); const { scene, txs, ext } = sceneFrom(), f = cf.f.n(), hr = cf.hr.n(), thr = cf.thr.n(); let step = cf.step.n(); need([f], [hr], [step], [thr]); if (!(f > 0 && step > 0 && hr >= 0)) throw new Error('positive');
    const cells = ((ext[2] - ext[0]) / step) * ((ext[3] - ext[1]) / step); if (cells > 2500) { step = Math.sqrt(((ext[2] - ext[0]) * (ext[3] - ext[1])) / 2500); warn(caOut, 'rf.ca.coarser', { s: g4(step) }); }
    const opts = { f, hr, thresholdDbm: thr, ground: cf.ground.v() === 'on' ? { er: cf.er.n(), sigma: cf.sg.n(), pol: cf.pol.v() } : null, walls: cf.walls.v() === 'on', wallReflDb: cf.wl.n(), diffraction: cf.dif.v() === 'on' };
    const t0 = Date.now(), cov = R.terrain.coverage(scene, txs, { ...opts, x0: ext[0], y0: ext[1], x1: ext[2], y1: ext[3], step }), walls = []; R.terrain.prepareScene(scene); for (const b of scene.B) for (const e of b.edges) walls.push({ a: e.a, b: e.b });
    lastCampus = { cov, scene, txs, bounds: ext, opts, walls };
    const lo = Math.floor(Math.min(cov.minDbm, thr - 10) / 10) * 10, hi = Math.ceil(Math.max(cov.maxDbm, thr + 10) / 10) * 10, zr = [Infinity, -Infinity]; for (const v of scene.terrain.z) { zr[0] = Math.min(zr[0], v); zr[1] = Math.max(zr[1], v); }
    caOut.append(table([[t('rf.ca.cells'), cov.nx + ' × ' + cov.ny], [t('rf.ca.frac'), g4(cov.fractionAbove * 100, 3) + ' %'], [t('rf.ca.min'), g4(cov.minDbm, 4) + ' ' + t('rf.u.dbm')], [t('rf.ca.max'), g4(cov.maxDbm, 4) + ' ' + t('rf.u.dbm')], [t('rf.ca.terrain'), g4(zr[0], 4) + ' … ' + g4(zr[1], 4) + ' ' + t('rf.u.m')], [t('rf.ca.buildings'), String(scene.B.length)], [t('rf.ca.time'), String(Date.now() - t0) + ' ' + t('rf.u.msec')]].map((c, i) => ({ attrs: { 'data-rf-ca-row': String(i) }, cells: c }))));
    const draw = (probe) => { caMap.replaceChildren(); const svg = coverageMap(doc, { ...cov, walls, txs, bounds: ext, lo, hi, thresholdDbm: thr, rays: null, probe, label: t('rf.ca.chart') }); svg.addEventListener('click', (ev) => { const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, px = ((ev.clientX - r.left) / r.width) * vb.width, py = ((ev.clientY - r.top) / r.height) * vb.height, m = svg.__map, x = ext[0] + (px - 10) / m.k, y = ext[3] - (py - 10) / m.k; if (x >= ext[0] && x <= ext[2] && y >= ext[1] && y <= ext[3]) probeAt([x, y]); }); caMap.append(svg, colourBar(doc, lo, hi)); };
    const probeAt = (pt) => {
      let best = null; for (const tx of txs) { const q = R.terrain.received(scene, tx, { x: pt[0], y: pt[1], h: hr }, { ...opts, ptDbm: tx.ptDbm }); if (!best || q.prDbm > best.q.prDbm) best = { tx, q }; }
      draw(pt); caRays.replaceChildren(h('p', { class: 'rf-sub', text: t('rf.ca.at', { x: g4(pt[0], 4), y: g4(pt[1], 4), p: g4(best.q.prDbm, 4) }) }), table(best.q.rays.slice(0, 8).map((q) => ({ cells: [t('rf.ca.kind.' + q.kind) + (q.via && q.via !== 'los' ? ' (' + t('rf.ca.via.' + q.via) + ')' : ''), eng(q.length, t('rf.u.m')), g4(q.lossDb, 4), g4(q.powerDbm, 4)] })), [t('rf.ca.ray'), t('rf.ca.len'), t('rf.ca.loss'), t('rf.ca.pw')]), note('rf.ca.delay', { v: g4(best.q.rmsDelaySpread * 1e9, 3) }));
      state.last.campusProbe = best.q;
    };
    state.last.campus = { cov, probeAt }; draw(null); caOut.append(note('rf.ca.help'), note('rf.ca.limits'), aid()); return cov;
  };
  const openGrid = () => openText('.asc,.txt,.grd', (text, name) => { try { const r = R.terrain.parseAsc(text); gridTerrain = r.terrain; cf.terr.set('grid'); cf.ext.set([r.terrain.x0, r.terrain.y0, r.terrain.x1, r.terrain.y1].map((v) => g4(v, 6)).join(' ')); caOut.prepend(note('rf.ca.gridok', { name, n: r.terrain.nx + ' × ' + r.terrain.ny, cell: g4(r.terrain.dx, 4), nodata: r.nodata })); } catch (e) { caOut.prepend(h('p', { class: 'rf-err', text: t('rf.err.' + e.message) })); } });
  const readBld = async () => { if (!host.readBuildings) throw new Error('noDrawing'); const b = await host.readBuildings({ filter: cf.filter.v() }); if (!b || !b.length) { warn(caOut, 'rf.ca.noneRead'); return; } cf.bld.set(b.map((q) => q.poly.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' ') + ' ; ' + (q.h || 10) + ' ; 15 ; ' + (q.layer || '').replace(/[\s;]+/g, '_')).join('\n')); caOut.prepend(note('rf.ca.read', { n: b.length })); };
  const drawBack = async () => { if (!lastCampus) runs.campusRun(); const a = (host.actions || []).find((x) => x.id === 'draw'); if (!a) throw new Error('noDrawing'); const msg = await a.run({ cov: lastCampus.cov, walls: lastCampus.walls, txs: lastCampus.txs, bounds: lastCampus.bounds, opts: lastCampus.opts }); caOut.prepend(h('p', { class: 'rf-note', text: msg || '' })); };
  const caSec = fold('campus', [note('rf.ca.intro'), grid([cf.f, cf.hr, cf.step, cf.thr, cf.terr, cf.zmax, cf.sigma, cf.ground, cf.er, cf.sg, cf.pol, cf.walls, cf.wl, cf.dif, cf.filter]), cf.ext.el, cf.bld.el, note('rf.ca.bldHelp'), cf.txs.el, note('rf.ca.txHelp'),
    h('div', { class: 'rf-row' }, [btn('rf.ca.calc', runs.campusRun, { 'data-rf-act': 'campus', 'data-rf-out': 'campus' }), btn('rf.ca.openGrid', openGrid, { 'data-rf-act': 'campusGrid', 'data-rf-out': 'campus' }), host.readBuildings ? btn('rf.ca.readDrawing', readBld, { 'data-rf-act': 'campusRead', 'data-rf-out': 'campus' }) : null, (host.actions || []).some((a) => a.id === 'draw') ? btn('rf.ca.drawBack', drawBack, { 'data-rf-act': 'campusDraw', 'data-rf-out': 'campus' }) : null]), caOut, caMap, caRays]);

  // ================================================================================================ 4 vias and connectors
  const viOut = out('via'), pnOut = out('pins');
  const vf = { h: field('vi', 'h', '1.6m', { unit: t('rf.u.m') }), dv: field('vi', 'dv', '0.3m', { unit: t('rf.u.m') }), Dp: field('vi', 'Dp', '0.6m', { unit: t('rf.u.m') }), Da: field('vi', 'Da', '0.8m', { unit: t('rf.u.m') }), tp: field('vi', 'tp', '35u', { unit: t('rf.u.m') }), planes: field('vi', 'planes', '2'), g: field('vi', 'g', '0.2m', { unit: t('rf.u.m') }), er: field('vi', 'er', '4.2'), ret: field('vi', 'ret', 'planes', { choices: ['planes', 'via'] }), s: field('vi', 's', '1.2m', { unit: t('rf.u.m') }), stub: field('vi', 'stub', '0', { unit: t('rf.u.m') }), z0: field('vi', 'z0', '50', { unit: t('rf.u.ohm') }), fmax: field('vi', 'fmax', '20G', { unit: t('rf.u.hz') }), dx: field('vi', 'dx', '0.4m', { unit: t('rf.u.m') }) };
  const readVia = () => { const v = {}; for (const key of ['h', 'dv', 'Dp', 'Da', 'tp', 'planes', 'g', 'er', 's', 'stub', 'z0', 'fmax']) { v[key] = vf[key].n(); } need(...Object.entries(v).map(([key, x]) => [x, key])); if (!(v.h > 0 && v.dv > 0 && v.Da > v.dv && v.Dp > 0 && v.tp > 0 && v.planes >= 0 && v.g > 0 && v.er >= 1 && v.s > v.dv && v.stub >= 0 && v.z0 > 0 && v.fmax > 1e8)) throw new Error('viaBad'); return v; };
  runs.viaRun = () => {
    clear(viOut); const v = readVia(), ret = vf.ret.v(), m = R.via.via({ h: v.h, dv: v.dv, Dp: v.Dp, Da: v.Da, tPlane: v.tp, planes: v.planes, gPad: v.g, er: v.er, ret, s: v.s, stub: v.stub });
    const freqs = Array.from({ length: 200 }, (_, i) => (v.fmax * (i + 1)) / 200), net = R.via.viaNetwork(m, freqs, { zline: v.z0, stub: v.stub, er: v.er });
    const rows = [[t('rf.vi.L'), g4(m.L * 1e9, 4) + ' ' + t('rf.u.nh')], [t('rf.vi.C'), g4(m.C * 1e12, 4) + ' ' + t('rf.u.pf')], [t('rf.vi.z0'), g4(m.z0, 4) + ' ' + t('rf.u.ohm')], [t('rf.vi.delay'), g4(m.delay * 1e12, 4) + ' ' + t('rf.u.ps')], [t('rf.vi.stubf'), m.stubF ? eng(m.stubF, t('rf.u.hz')) : t('rf.vi.nostub')]];
    const at = (f) => { let k = 0; while (k < freqs.length - 1 && freqs[k] < f) k++; return net.s[k]; }, s10 = R.cabs(at(1e9)[1][0]), loss = (s) => -db20(Math.max(R.cabs(s[1][0]), 1e-9)), rl = (s) => -db20(Math.max(R.cabs(s[0][0]), 1e-9));
    rows.push([t('rf.vi.il1'), g4(loss(at(1e9)), 4) + ' ' + t('rf.u.db')], [t('rf.vi.rl1'), g4(rl(at(1e9)), 4) + ' ' + t('rf.u.db')]);
    viOut.append(table(rows.map((c, i) => ({ attrs: { 'data-rf-vi-row': ['L', 'C', 'z0', 'delay', 'stubf', 'il1', 'rl1'][i] }, cells: c }))));
    viOut.append(lineChart(doc, { x: freqs.map((f) => f / 1e9), series: [{ name: 'S21', y: net.s.map((s) => db20(Math.max(R.cabs(s[1][0]), 1e-6))) }, { name: 'S11', y: net.s.map((s) => db20(Math.max(R.cabs(s[0][0]), 1e-6))) }], xlabel: t('rf.net.xGhz'), ylabel: t('rf.net.yDb'), ymin: -60, label: t('rf.vi.chart'), height: 190 }));
    void s10; viOut.append(note('rf.vi.model'), aid()); state.last.via = { m, net }; return m;
  };
  runs.viaFull = async () => {
    const v = readVia(), dx = vf.dx.n(); need([dx]); if (!(dx >= v.dv / 4 && dx <= v.h / 2)) throw new Error('viaDx');
    const rect = R.via.rectangleForCell(Math.round(v.h / dx) * dx, Math.round(v.s / dx) * dx, dx, [0.5, 0.2298, 0.1, 0.05]), prog = h('p', { class: 'rf-note', 'data-rf-vi-progress': '' }); viOut.append(prog);
    const r = await R.via.fullWaveLoop({ h: v.h, s: v.s, dx, onProgress: (n, total) => { prog.textContent = t('rf.vi.working', { pct: Math.round((100 * n) / total) }); } }); prog.remove();
    // the effective wire radius the solver's result corresponds to
    let lo = 1e-4 * dx, hi = 2 * dx; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (R.via.rectLoop(r.h, r.s, m) > r.L) lo = m; else hi = m; }
    const rEff = Math.sqrt(lo * hi) / dx;
    viOut.append(h('h4', { class: 'rf-sub', text: t('rf.vi.fw') }), table([[t('rf.vi.fwL'), g4(r.L * 1e9, 4) + ' ' + t('rf.u.nh')], [t('rf.vi.fwgeo'), g4(r.h * 1e3, 3) + ' × ' + g4(r.s * 1e3, 3) + ' ' + t('rf.u.mm')], [t('rf.vi.fwreff'), g4(rEff, 3)], [t('rf.vi.fwcells'), String(r.cells)], [t('rf.vi.fwtime'), g4(r.ms / 1000, 3) + ' ' + t('rf.u.s')], ...rect.map((q) => [t('rf.vi.fwform', { q: g4(q.fraction, 3) }), g4(q.L * 1e9, 4) + ' ' + t('rf.u.nh')])].map((c, i) => ({ attrs: { 'data-rf-vi-fw': String(i) }, cells: c }))), note('rf.vi.fwnote'));
    state.last.viaFull = r; return r;
  };
  // ---- full-wave extraction of a via with return vias, or of a pin pair (EC.8.2 round 3, viafw.js)
  const vwOut = out('viafw'), vw = { kind: field('vw', 'kind', 'ring', { choices: ['ring', 'pair'] }), h: field('vw', 'h', '1.6m', { unit: t('rf.u.m') }), n: field('vw', 'n', '8'), R: field('vw', 'R', '0.8m', { unit: t('rf.u.m') }), pitch: field('vw', 'pitch', '1m', { unit: t('rf.u.m') }),
    er: field('vw', 'er', '4.2'), planes: field('vw', 'planes', '1'), anti: field('vw', 'anti', '1.2m', { unit: t('rf.u.m') }), dx: field('vw', 'dx', '0.2m', { unit: t('rf.u.m') }), fmax: field('vw', 'fmax', '8G', { unit: t('rf.u.hz') }) };
  let vwArmed = null;
  const readVw = () => {
    const v = { kind: vw.kind.v() }; for (const key of ['h', 'n', 'R', 'pitch', 'er', 'planes', 'anti', 'dx', 'fmax']) v[key] = vw[key].n(); need(...Object.entries(v).filter(([k]) => k !== 'kind').map(([k, x]) => [x, k]));
    if (!(v.h > 0 && v.dx > 0 && v.h >= 3 * v.dx && v.er >= 1 && v.fmax > 1e8 && v.n >= 2 && v.n <= 64 && v.planes >= 0 && v.planes <= 8 && v.R >= 2 * v.dx && v.pitch >= 2 * v.dx)) throw new Error('viaFwBad');
    const planes = []; if (v.kind === 'ring') for (let i = 1; i <= Math.round(v.planes); i++) planes.push({ z: (v.h * i) / (Math.round(v.planes) + 1), anti: v.anti });
    return { kind: v.kind, h: v.h, n: Math.round(v.n), R: v.R, pitch: v.pitch, er: v.er, planes, dx: v.dx, fmax: v.fmax, key: JSON.stringify(v) };
  };
  runs.viaExtract = async () => {
    clear(vwOut); const o = readVw(), pl = R.viafw.plan(o);
    const big = pl.estSeconds > 60 || pl.memMB > 1000;
    if (pl.memMB > 6000) { vwOut.append(note('rf.vw.tooBig', { mb: g4(pl.memMB, 3) }, 'rf-err')); return null; }
    if (big && vwArmed !== o.key) { vwArmed = o.key; vwOut.append(note('rf.vw.warn', { cells: pl.cells.toLocaleString('en-US'), mb: g4(pl.memMB, 3), s: g4(pl.estSeconds, 3) }, 'rf-warn')); return null; }
    vwArmed = null; const prog = h('p', { class: 'rf-note', 'data-rf-vw-progress': '' }); vwOut.append(prog);
    const r = await R.viafw.fullWaveVia({ ...o, onProgress: (x) => { prog.textContent = t('rf.vi.working', { pct: Math.round(100 * x) }); } }); prog.remove();
    const pf4 = (x, u) => g4(x, 4) + ' ' + u, c = r.closed, ring = o.kind === 'ring', qs = ring ? { L: R.via.coaxL(r.lineLength, 2 * r.aEffM, 2 * c.b), C: R.via.coaxC(r.lineLength, 2 * r.aEffM, 2 * c.b, o.er) } : null;
    const rows = [['z0', t('rf.vw.z0'), pf4(r.z0Mean, t('rf.u.ohm'))]];
    if (ring) rows.push(['ring', t('rf.vw.ring'), pf4(c.z0Ring, t('rf.u.ohm'))]); else rows.push(['pair', t('rf.vw.twowire'), pf4(c.z0TwoWire, t('rf.u.ohm'))]);
    rows.push(['wires', t('rf.vw.wires'), pf4(c.z0Wires, t('rf.u.ohm'))], ['L', t('rf.vw.L'), pf4(r.Lsc * 1e9, t('rf.u.nh'))], ['C', t('rf.vw.C'), pf4(r.Coc * 1e12, t('rf.u.pf'))]);
    if (qs) rows.push(['qs', t('rf.vw.qs'), pf4(qs.L * 1e9, t('rf.u.nh')) + ', ' + pf4(qs.C * 1e12, t('rf.u.pf'))]); else rows.push(['qs', t('rf.vw.qsloop'), pf4(R.via.rectLoop(r.lineLength, o.pitch, r.aEffM) * 1e9, t('rf.u.nh'))]);
    rows.push(['quarter', t('rf.vw.quarter'), eng(r.quarterWaveHz, t('rf.u.hz'))], ['cells', t('rf.vw.cells'), r.plan.cells.toLocaleString('en-US') + ' / ' + g4(r.plan.memMB, 3) + ' ' + t('rf.u.mb')], ['time', t('rf.vw.time'), g4(r.ms / 1000, 3) + ' ' + t('rf.u.s')]);
    vwOut.append(table(rows.map((x) => ({ attrs: { 'data-rf-vw-row': x[0] }, cells: [x[1], x[2]] }))));
    vwOut.append(lineChart(doc, { x: r.freqs.map((f) => f / 1e9), series: [{ name: 'S21', y: r.s21.map((c) => db20(Math.max(Math.hypot(c.re, c.im), 1e-6))) }, { name: 'S11', y: r.s11.map((c) => db20(Math.max(Math.hypot(c.re, c.im), 1e-6))) }], xlabel: t('rf.net.xGhz'), ylabel: t('rf.net.yDb'), ymin: -60, label: t('rf.vw.chart'), height: 190 }));
    vwOut.append(note('rf.vw.limits'), aid()); state.last.viaExtract = r; return r;
  };
  runs.viaExtractSave = () => { const r = state.last.viaExtract; if (!r) throw new Error('noExtract'); host.download((r.kind === 'ring' ? 'via' : 'pins') + '.s2p', r.touchstone(), 'text/plain'); };
  let pf; // the connector-pin fields, made by pinFields() below
  const viSec = fold('via', [note('rf.vi.intro'), grid([vf.h, vf.dv, vf.Dp, vf.Da, vf.tp, vf.planes, vf.g, vf.er, vf.ret, vf.s, vf.stub, vf.z0, vf.fmax, vf.dx]),
    h('div', { class: 'rf-row' }, [btn('rf.vi.run', runs.viaRun, { 'data-rf-act': 'via', 'data-rf-out': 'via' }), btn('rf.vi.full', runs.viaFull, { 'data-rf-act': 'viafull', 'data-rf-out': 'via' })]), viOut,
    h('h4', { class: 'rf-sub', text: t('rf.vw.title') }), note('rf.vw.intro'), grid([vw.kind, vw.h, vw.n, vw.R, vw.pitch, vw.er, vw.planes, vw.anti, vw.dx, vw.fmax]), h('div', { class: 'rf-row' }, [btn('rf.vw.run', runs.viaExtract, { 'data-rf-act': 'viaext', 'data-rf-out': 'viafw' }), btn('rf.vw.save', runs.viaExtractSave, { 'data-rf-act': 'viaextsave', 'data-rf-out': 'viafw' })]), vwOut,
    h('h4', { class: 'rf-sub', text: t('rf.pn.title') }), note('rf.pn.intro'), pinFields(), h('div', { class: 'rf-row' }, [btn('rf.pn.run', () => runs.pinRun(), { 'data-rf-act': 'pins', 'data-rf-out': 'pins' })]), pnOut]);
  function pinFields() {
    pf = { l: field('pn', 'l', '5m', { unit: t('rf.u.m') }), d: field('pn', 'd', '0.5m', { unit: t('rf.u.m') }), p: field('pn', 'p', '1.27m', { unit: t('rf.u.m') }), gap: field('pn', 'gap', '2.54m', { unit: t('rf.u.m') }), fmax: field('pn', 'fmax', '10G', { unit: t('rf.u.hz') }) };
    return grid(Object.values(pf));
  }
  runs.pinRun = () => {
    clear(pnOut); const l = pf.l.n(), d = pf.d.n(), p = pf.p.n(), gp = pf.gap.n(), fmax = pf.fmax.n(); need([l], [d], [p], [gp], [fmax]); if (!(l > 0 && d > 0 && p > d && gp > 0 && fmax > 1e7)) throw new Error('viaBad');
    const Lp = R.via.pairLoop(l, d / 2, p), pins = [[0, 0], [p, 0], [p + gp, 0], [2 * p + gp, 0]], Lm = R.via.pairMutual(l, pins), kk = Lm / Lp;
    const freqs = Array.from({ length: 100 }, (_, i) => (fmax * (i + 1)) / 100), xs = freqs.map((f) => R.via.pinCrosstalk({ L: Lp, Lm, f }));
    pnOut.append(table([[t('rf.pn.loop'), g4(Lp * 1e9, 4) + ' ' + t('rf.u.nh')], [t('rf.pn.mutual'), g4(Lm * 1e9, 4) + ' ' + t('rf.u.nh')], [t('rf.pn.k'), g4(kk, 4)], [t('rf.pn.next'), g4(db20(Math.max(R.cabs(xs[Math.floor(xs.length / 2)].S31), 1e-9)), 4) + ' ' + t('rf.u.db') + ' ' + t('rf.pn.at', { f: eng(freqs[Math.floor(xs.length / 2)], t('rf.u.hz')) })], [t('rf.pn.fext'), g4(db20(Math.max(R.cabs(xs[Math.floor(xs.length / 2)].S41), 1e-9)), 4) + ' ' + t('rf.u.db')]].map((c, i) => ({ attrs: { 'data-rf-pn-row': ['loop', 'mutual', 'k', 'next', 'fext'][i] }, cells: c }))),
      lineChart(doc, { x: freqs.map((f) => f / 1e9), series: [{ name: t('rf.pn.s.next'), y: xs.map((s) => db20(Math.max(R.cabs(s.S31), 1e-6))) }, { name: t('rf.pn.s.fext'), y: xs.map((s) => db20(Math.max(R.cabs(s.S41), 1e-6))) }, { name: t('rf.pn.s.thru'), y: xs.map((s) => db20(Math.max(R.cabs(s.S21), 1e-6))) }], xlabel: t('rf.net.xGhz'), ylabel: t('rf.net.yDb'), ymin: -80, label: t('rf.pn.chart'), height: 180 }), note('rf.pn.model'), aid());
    state.last.pins = { Lp, Lm }; return { Lp, Lm };
  };

  // ================================================================================================ 5 bus masks
  const mkOut = out('masks');
  const maskIds = R.masks.NAMED.map((m) => m.id).concat('typed');
  const mf = { mask: field('mk', 'mask', R.masks.NAMED[0].id, { choices: maskIds }), typed: field('mk', 'typed', R.masks.writeMask({ name: t('rf.mk.typed.name'), bit: 1e9, swing: 0.5, source: t('rf.mk.typed.source'), checked: false, polygons: [{ kind: 'keepout', pts: R.masks.hexagon(0.5, 0.2) }] }), { area: true }),
    bit: field('mk', 'bit', '', { unit: t('rf.u.bps') }), swing: field('mk', 'swing', '', { unit: t('rf.u.v') }), a: field('mk', 'a', '0.1'), b: field('mk', 'b', '0.1'), len: field('mk', 'len', '6', { unit: t('rf.u.inch') }), dly: field('mk', 'dly', '1n', { unit: t('rf.u.s') }), tr: field('mk', 'tr', '0.15', { unit: t('rf.u.ui') }) };
  // Your own data (0.12 EC.23): kept masks sit in the picker beside the named ones, labelled as the person's own, `checked` as their file says
  const ownMasks = new Map();
  const hint = note('rf.mk.ownhint');
  const showHint = () => { const m = R.masks.NAMED.find((x) => x.id === mf.mask.v()); hint.hidden = !(m && !m.checked); };
  mf.mask.inp.addEventListener('change', showHint);
  let loading = Promise.resolve();
  const loadOwn = () => (loading = loading.then(loadOwnNow, loadOwnNow));   // one at a time: a Use while the first read is still running must not interleave with it
  async function loadOwnNow() {
    showHint();
    if (!host.ownData) return;
    let rows = []; try { rows = await host.ownData.store.list(MASK_FORMAT); } catch { rows = []; }
    const found = [];
    for (const r of rows) { try { found.push(maskFromSet(await host.ownData.store.open(r.id))); } catch { /* a set that no longer reads is left out; Use says why */ } }
    // swap in one step, keeping what is chosen: the picker never shows a half-read list
    const sel = mf.mask.inp, typedOpt = [...sel.options].find((o) => o.value === 'typed'), chosen = sel.value;
    ownMasks.clear(); for (const o of [...sel.options]) if (o.value.startsWith('own:')) o.remove();
    for (const m of found) { ownMasks.set(m.id, m); sel.insertBefore(h('option', { value: m.id, text: t('rf.mk.mask.own', { name: m.name }) }), typedOpt); }
    let saved = null; try { saved = host.storage.get('mk.mask'); } catch { saved = null; }
    if (ownMasks.has(chosen)) sel.value = chosen; else if (saved && ownMasks.has(saved)) sel.value = saved;
    showHint();
  }
  const ownBlock = host.ownData ? (registerRfFormats(), mountOwnData({ t, store: host.ownData.store, format: MASK_FORMAT, help: t('rf.od.mask.help'), download: host.download,
    onUse: async (o) => { await loadOwn(); const id = 'own:' + o.id; if (ownMasks.has(id)) mf.mask.set(id); showHint(); return t('rf.od.mask.used', { name: o.name }); }, onChange: () => loadOwn() })) : null;
  loadOwn();
  const currentMask = () => { if (mf.mask.v().startsWith('own:')) { const m = ownMasks.get(mf.mask.v()); if (!m) throw new Error('ownMissing'); return m; } if (mf.mask.v() === 'typed') { const r = R.masks.parseMask(mf.typed.v()); if (r.problems.length) throw new Error(t('rf.mk.badMask', { n: r.problems[0].line || 0 })); return r.mask; } return R.masks.NAMED.find((m) => m.id === mf.mask.v()); };
  const drawMask = (eye, mask, ky) => {
    const W = 460, H = 240, L = 40, Rr = 8, T = 10, B = 26, svg = doc.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'rf-chart rf-eye'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('rf.mk.chart')); svg.setAttribute('data-rf-mask-chart', '');
    const add = (name, attrs, text) => { const e = doc.createElementNS(NS, name); for (const q in attrs) e.setAttribute(q, attrs[q]); if (text !== undefined) e.textContent = text; svg.append(e); return e; };
    let lo = Infinity, hi = -Infinity; for (const tr of eye.traces) for (const v of tr) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (const p of mask.polygons) for (const q of p.pts) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } const pad = (hi - lo) * 0.08 || 0.1; lo -= pad; hi += pad;
    const px = (x) => L + ((W - L - Rr) * (x + 1)) / 2, py = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    add('rect', { x: L, y: T, width: W - L - Rr, height: H - T - B, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.35' });
    for (const x of [-1, -0.5, 0, 0.5, 1]) add('text', { x: px(x), y: H - 10, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, String(x));
    add('text', { x: (L + W - Rr) / 2, y: H - 1, 'text-anchor': 'middle', 'font-size': 9, fill: 'currentColor' }, t('rf.mk.xui')); add('text', { x: L - 4, y: py(hi) + 8, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' }, eng(hi - pad)); add('text', { x: L - 4, y: py(lo) - 2, 'text-anchor': 'end', 'font-size': 9, fill: 'currentColor' }, eng(lo + pad));
    const step = Math.max(1, Math.floor(eye.traces.length / 127)); for (let q = 0; q < eye.traces.length; q += step) add('path', { d: eye.traces[q].map((v, j) => (j ? 'L' : 'M') + px((j - eye.spu) / eye.spu).toFixed(1) + ' ' + py(v).toFixed(1)).join(''), fill: 'none', stroke: '#2563eb', 'stroke-width': 0.8, 'stroke-opacity': '.3' });
    for (const p of mask.polygons) add('path', { d: p.pts.map((q, j) => (j ? 'L' : 'M') + px(q[0]).toFixed(1) + ' ' + py(q[1] * (p.kind === 'keepout' ? ky : 1)).toFixed(1)).join('') + 'Z', fill: p.kind === 'keepout' ? '#dc2626' : 'none', 'fill-opacity': '.3', stroke: '#dc2626', 'stroke-width': 1.4, 'data-rf-mask-poly': p.kind });
    return svg;
  };
  runs.maskRun = () => {
    clear(mkOut); const mask = currentMask(); const bit = mf.bit.v().trim() ? mf.bit.n() : mask.bit, swing = mf.swing.v().trim() ? mf.swing.n() : mask.swing, a = mf.a.n(), b = mf.b.n(), len = mf.len.n(), dly = mf.dly.n(), tr = mf.tr.n(); need([bit], [swing], [a], [b], [len], [dly], [tr]);
    if (!(bit > 0 && swing > 0 && len > 0 && dly > 0 && tr >= 0)) throw new Error('positive');
    const ch = R.eye.lossyLineChannel({ aSkin: a, bDiel: b, lengthIn: len, delay: dly, fmax: 8 * bit, points: 400 }), e = R.eye.eye(ch, { bitRate: bit, riseTime: (tr / bit), swing, samplesPerUi: 32 }), res = R.masks.test(e, mask), mg = R.masks.margins(e, mask);
    mkOut.append(table([[t('rf.mk.mask'), mask.name || t('rf.mk.typedname')], [t('rf.mk.result'), t(res.pass ? 'rf.mk.pass' : 'rf.mk.fail')], [t('rf.mk.hits'), res.hits + ' / ' + res.traces], [t('rf.mk.mtime'), g4(mg.time, 4)], [t('rf.mk.mvolt'), g4(mg.voltage, 4)], [t('rf.mk.height'), g4(e.heightFrac * swing * 1000, 4) + ' ' + t('rf.u.mv')], [t('rf.mk.width'), g4(e.widthFrac * 100, 3) + ' % ' + t('rf.ey.ui')]].map((c, i) => ({ attrs: { 'data-rf-mk-row': ['mask', 'result', 'hits', 'mtime', 'mvolt', 'height', 'width'][i] }, cells: c }))));
    mkOut.append(drawMask(e, mask, 1)); if (mask.own) mkOut.append(note('rf.mk.own', { set: mask.name, src: mask.sourceLine || t('rf.mk.nosource') })); else if (!mask.checked) mkOut.append(note('rf.mk.ownhint')); if (!mask.checked) mkOut.append(note('rf.mk.unchecked', { src: mask.source || '' }, 'rf-warn')); else if (mask.standard) { mkOut.append(note('rf.mk.checkedsrc', { src: mask.source || '' })); if (/Template [125]\b/.test(mask.name || '')) mkOut.append(note('rf.mk.levelnote')); }
    for (const w of e.warnings) mkOut.append(note('rf.ey.warn.' + w, null, 'rf-warn')); mkOut.append(note('rf.mk.help'), aid()); state.last.mask = { res, mg, mask }; return res;
  };
  const maskSec = fold('masks', [note('rf.mk.intro'), note('rf.mk.warn', null, 'rf-warn'), grid([mf.mask, mf.bit, mf.swing, mf.a, mf.b, mf.len, mf.dly, mf.tr]), hint, mf.typed.el, ownBlock && ownBlock.el,
    h('div', { class: 'rf-row' }, [btn('rf.mk.run', runs.maskRun, { 'data-rf-act': 'mask', 'data-rf-out': 'masks' }), btn('rf.mk.open', () => openText('.mask,.txt', (text) => { mf.typed.set(text); mf.mask.set('typed'); }), { 'data-rf-act': 'maskopen' }), btn('rf.mk.save', () => { const m = currentMask(); host.download((m.id || 'mask') + '.mask', R.masks.writeMask(m), 'text/plain'); }, { 'data-rf-act': 'masksave' })]), mkOut]);

  void MAX_HB_POINTS; void colourBar;
  return { sections: [hbSec, dpSec, caSec, viSec, maskSec], runs, last: () => ({ campus: lastCampus }) };
}
