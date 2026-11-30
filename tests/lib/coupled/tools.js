/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tools.js — the Coupled physics add-on's calculators as data for the shared sheet panel (0.12 EC.10): a battery cell, a lens system, a
 * reflector, a thin-film stack, a Gaussian beam, a p-n junction and a piezo element. DOM-free; the panel and the tests both read this list.
 * Text keys: physics.<tool>.f.<field>, .o.<field>.<option>, .r.<row>, .c.<check>, .p.<plot or series>, .a.<axis>, .n.<note>, .w.<warning>.
 */
import * as BAT from './battery.js';
import * as OPT from './optics.js';
import * as WAV from './waves.js';
import * as SEMI from './semi.js';
import * as TE from './thermelec.js';
import * as P2D from './p2d.js';
import * as MEMS from './mems.js';
import * as DRV from './drive.js';
import * as S2D from './semi2d.js';
import * as PHO from './photonic.js';
import * as STR from './straylight.js';

const num = (key, def, o = {}) => ({ key, type: 'num', def, ...o });
const sel = (key, options, o = {}) => ({ key, type: 'select', def: options[0], options, ...o });
const row = (id, v, unit = '', d = 4) => ({ id, v, unit, d });
const when = (key, ...vals) => (v) => vals.includes(v[key]);
const lines = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/[,;\t]/).map((x) => { const s = x.trim().toLowerCase(); return s === 'inf' || s === 'flat' || s === '' ? 0 : parseFloat(s); }));
const thin = (pts, n = 200) => (pts.length <= n ? pts : pts.filter((_, i) => i % Math.ceil(pts.length / n) === 0 || i === pts.length - 1));

const LENS = { biconvex: '100, 6, 1.5168, 0\n-100, 0, 1, 0', curvedfirst: '51.68, 5, 1.5168, 0\ninf, 0, 1, 0', flatfirst: 'inf, 5, 1.5168, 0\n-51.68, 0, 1, 0' };
const FILMS = { bare: '', quarter: '1.38, 0, 99.64', bragg: '2.35, 0, 58.51\n1.46, 0, 94.18\n2.35, 0, 58.51\n1.46, 0, 94.18\n2.35, 0, 58.51\n1.46, 0, 94.18\n2.35, 0, 58.51\n1.46, 0, 94.18', metal: '0.2, 3.4, 30' };
const OCV_TEXT = BAT.OCV_DEMO.map((p) => p[0] * 100 + ', ' + p[1]).join('\n');

export function surfacesOf(text) { return lines(text).filter((c) => c.length >= 1 && Number.isFinite(c[0])).map((c) => ({ r: c[0] || Infinity, t: Number.isFinite(c[1]) ? c[1] : 0, n: Number.isFinite(c[2]) && c[2] !== 0 ? c[2] : 1, k: Number.isFinite(c[3]) ? c[3] : 0 })); }

function opticsResult(surfs, v, extraChecks = [], notes = []) {
  const px = OPT.paraxial(surfs, v.ap), sp = OPT.spot(surfs, { ap: v.ap, fieldDeg: v.field, defocus: v.defocus || 0 }), se = OPT.seidel(surfs, v.ap, v.field), mg = OPT.marginal(surfs, v.ap);
  const airy = 1.22 * (v.wave / 1000) * px.fno, problems = [];   // µm
  if (sp.lost) problems.push({ severity: 'warning', id: 'lost' });
  if (!mg.ok) problems.push({ severity: 'warning', id: 'marginal' });
  const rows = [row('efl', px.efl, 'mm', 6), row('bfd', px.bfd, 'mm', 6), row('fno', px.fno, ''), row('rms', sp.rms * 1000, 'µm'), row('max', sp.max * 1000, 'µm'), row('airy', airy, 'µm'), row('rays', sp.rays - sp.lost, '', 0)];
  if (mg.ok) rows.push(row('tsa', mg.tsa * 1000, 'µm'), row('tsa3', se.tsa * 1000, 'µm'), row('lsa', mg.lsa, 'mm'));
  rows.push(row('s1', se.S1, 'mm', 4), row('s2', se.S2, 'mm', 4), row('s3', se.S3, 'mm', 4), row('s4', se.S4, 'mm', 4), row('s5', se.S5, 'mm', 4), row('w040', se.W040 / (v.wave / 1e6), 'λ'), row('w131', se.W131 / (v.wave / 1e6), 'λ'));
  const paths = [...OPT.outline(surfs, Math.abs(v.ap) * 1.15).map((pts) => ({ pts, ink: '#111', w: 1.8 })), ...sp.layout.map((pts) => ({ pts, ink: '#1f6feb', w: 1, o: 0.8 }))];
  return { rows, checks: extraChecks, notes: ['stop', 'thirdorder', ...notes], problems, plots: [{ kind: 'shape', id: 'layout', paths, stretch: true, tall: false }, { kind: 'scatter', id: 'spot', pts: sp.pts.map((p) => [p[0] * 1000, p[1] * 1000]), circle: airy, unit: 'µm' }] };
}

export const TOOLS = [
  {
    id: 'battery',
    applies: { model: { ecm: { current: 3, cutoff: 3 }, spm: { current: 2.8, cutoff: 3.4 } } },
    fields: [
      sel('model', ['ecm', 'spm']), num('current', 3, { unit: 'A', min: 0.001, max: 1e4 }), num('cutoff', 3, { unit: 'V', min: 0, max: 10 }), num('tamb', 25, { unit: '°C', min: -40, max: 90 }),
      num('cap', 3, { unit: 'Ah', min: 0.001, max: 1e5, show: when('model', 'ecm') }), num('r0', 30, { unit: 'mΩ', min: 0, max: 1e5, show: when('model', 'ecm') }), num('r1', 15, { unit: 'mΩ', min: 0, max: 1e5, show: when('model', 'ecm') }), num('tau1', 60, { unit: 's', min: 0, max: 1e6, show: when('model', 'ecm') }),
      num('soc0', 100, { unit: '%', min: 1, max: 100, show: when('model', 'ecm') }), num('mass', 48, { unit: 'g', min: 0, max: 1e7, show: when('model', 'ecm') }), num('cp', 900, { unit: 'J/kg·K', min: 1, max: 1e4, show: when('model', 'ecm') }), num('ha', 0.05, { unit: 'W/K', min: 0, max: 1e4, show: when('model', 'ecm') }),
      num('dudt', 0, { unit: 'mV/K', min: -5, max: 5, show: when('model', 'ecm') }), { key: 'ocv', type: 'table', def: OCV_TEXT, show: when('model', 'ecm') },
      num('rohm', 10, { unit: 'mΩ', min: 0, max: 1e5, show: when('model', 'spm') }), num('rn', 5, { unit: 'µm', min: 0.1, max: 100, show: when('model', 'spm') }), num('dn', 3, { unit: '10⁻¹⁴ m²/s', min: 0.001, max: 1e5, show: when('model', 'spm') }),
      num('rp', 4, { unit: 'µm', min: 0.1, max: 100, show: when('model', 'spm') }), num('dp', 1, { unit: '10⁻¹⁴ m²/s', min: 0.001, max: 1e5, show: when('model', 'spm') }), num('area', 0.1, { unit: 'm²', min: 1e-5, max: 1e3, show: when('model', 'spm') }),
    ],
    run(v) {
      if (v.model === 'ecm') {
        const table = lines(v.ocv).filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])).map((c) => [c[0] / 100, c[1]]).sort((a, b) => a[0] - b[0]);
        if (table.length < 2) return { rows: [], problems: [{ severity: 'error', id: 'ocv' }] };
        const r1 = v.r1 / 1000, r = BAT.ecm({ capacityAh: v.cap, current: v.current, r0: v.r0 / 1000, r1, c1: r1 > 0 && v.tau1 > 0 ? v.tau1 / r1 : 0, ocv: table, soc0: v.soc0 / 100, cutoff: v.cutoff, tAmb: v.tamb, mass: v.mass / 1000, cp: v.cp, hA: v.ha, dUdT: v.dudt / 1000 });
        const last = r.pts[r.pts.length - 1], pts = thin(r.pts);
        return { rows: [row('ah', r.ah, 'Ah'), row('wh', r.wh, 'Wh'), row('time', r.time / 60, 'min'), row('vmean', r.vMean, 'V'), row('crate', r.cRate, 'C'), row('heat', r.heatJ, 'J'), row('tmax', r.tMaxC, '°C'), row('socend', last.soc * 100, '%')],
          checks: [{ id: 'charge', got: r.ah, want: (v.soc0 / 100 - last.soc) * v.cap, unit: 'Ah' }], notes: ['ecm', 'demo'],
          plots: [{ kind: 'xy', id: 'curve', x: 'ah', y: 'v', series: [{ id: 'v', pts: pts.map((p) => [v.current * p.t / 3600, p.V]) }] }, { kind: 'xy', id: 'temp', x: 'min', y: 'temp', series: [{ id: 'temp', pts: pts.map((p) => [p.t / 60, p.T]) }] }] };
      }
      const D = BAT.SPM_DEMO, r = BAT.spm({ ...D, area: v.area, current: v.current, T: v.tamb, cutoff: v.cutoff, rOhm: v.rohm / 1000, neg: { ...D.neg, Rp: v.rn * 1e-6, D: v.dn * 1e-14 }, pos: { ...D.pos, Rp: v.rp * 1e-6, D: v.dp * 1e-14 } }), pts = thin(r.pts);
      return { rows: [row('capacity', r.capacityAh, 'Ah'), row('ah', r.ah, 'Ah'), row('wh', r.wh, 'Wh'), row('time', r.time / 60, 'min'), row('vmean', r.vMean, 'V'), row('crate', r.cRate, 'C'), row('heat', r.heatJ, 'J'), row('used', r.ah / r.capacityAh * 100, '%')],
        checks: [{ id: 'lithium', got: r.usedAh, want: r.ah, unit: 'Ah' }], notes: ['spm', 'demo', 'limit' + r.limiting],
        plots: [{ kind: 'xy', id: 'curve', x: 'ah', y: 'v', series: [{ id: 'v', pts: pts.map((p) => [v.current * p.t / 3600, p.V]) }, { id: 'ocv', dash: true, pts: pts.map((p) => [v.current * p.t / 3600, p.U]) }] }, { kind: 'xy', id: 'heatrate', x: 'min', y: 'w', series: [{ id: 'w', pts: pts.map((p) => [p.t / 60, p.q]) }] }] };
    },
  },
  {
    id: 'lens',
    applies: { preset: { biconvex: { surfaces: LENS.biconvex }, curvedfirst: { surfaces: LENS.curvedfirst }, flatfirst: { surfaces: LENS.flatfirst } } },
    fields: [sel('preset', ['biconvex', 'curvedfirst', 'flatfirst', 'custom']), { key: 'surfaces', type: 'table', def: LENS.biconvex }, num('ap', 10, { unit: 'mm', min: 0.01, max: 1000 }), num('field', 0, { unit: '°', min: 0, max: 40 }), num('wave', 587.6, { unit: 'nm', min: 100, max: 20000 }), num('defocus', 0, { unit: 'mm', min: -1000, max: 1000 })],
    run(v) {
      const surfs = surfacesOf(v.surfaces);
      if (!surfs.length) return { rows: [], problems: [{ severity: 'error', id: 'nosurfaces' }] };
      const checks = [];
      if (surfs.length === 2 && surfs[1].n === 1 && !surfs[0].k && !surfs[1].k) checks.push({ id: 'lensmaker', got: OPT.paraxial(surfs, v.ap).efl, want: OPT.lensmaker(surfs[0].n, surfs[0].r, surfs[1].r, surfs[0].t), unit: 'mm' });
      return opticsResult(surfs, v, checks, ['index']);
    },
  },
  {
    id: 'mirror',
    applies: { shape: { sphere: { conic: 0 }, parabola: { conic: -1 } } },
    fields: [sel('shape', ['sphere', 'parabola', 'custom']), num('radius', 400, { unit: 'mm', min: 1, max: 1e6 }), num('conic', 0, { min: -20, max: 20 }), num('ap', 40, { unit: 'mm', min: 0.01, max: 1e5 }), num('field', 0, { unit: '°', min: 0, max: 20 }), num('wave', 550, { unit: 'nm', min: 100, max: 20000 })],
    run(v) {
      if (v.ap >= v.radius * 0.95) return { rows: [], problems: [{ severity: 'error', id: 'toowide' }] };
      const surfs = [{ r: -v.radius, t: 0, n: -1, k: v.conic, mirror: true }], mg = OPT.marginal(surfs, v.ap), checks = [{ id: 'focal', got: Math.abs(OPT.paraxial(surfs, v.ap).efl), want: v.radius / 2, unit: 'mm' }];
      // the centre of curvature is at z = −radius; the exact crossing for a sphere is measured from it
      if (v.conic === 0 && mg.ok) checks.push({ id: 'sphere', got: Math.abs(mg.zCross + v.radius), want: OPT.sphereMirrorCross(v.radius, v.ap), unit: 'mm' });
      const out = opticsResult(surfs, v, checks, v.conic === -1 ? ['parabola'] : []);
      return out;
    },
  },
  {
    id: 'film',
    applies: { preset: { bare: { layers: FILMS.bare, subn: 1.52, subk: 0 }, quarter: { layers: FILMS.quarter, subn: 1.52, subk: 0 }, bragg: { layers: FILMS.bragg, subn: 1.52, subk: 0 }, metal: { layers: FILMS.metal, subn: 1.52, subk: 0 } } },
    fields: [sel('preset', ['quarter', 'bare', 'bragg', 'metal', 'custom']), { key: 'layers', type: 'table', def: FILMS.quarter }, num('n0', 1, { min: 1, max: 5 }), num('subn', 1.52, { min: 0.01, max: 10 }), num('subk', 0, { min: 0, max: 20 }),
      num('wave', 550, { unit: 'nm', min: 10, max: 1e6 }), num('angle', 0, { unit: '°', min: 0, max: 89 }), sel('pol', ['mean', 's', 'p']), num('lo', 400, { unit: 'nm', min: 10, max: 1e6 }), num('hi', 800, { unit: 'nm', min: 10, max: 1e6 })],
    run(v) {
      const layers = lines(v.layers).filter((c) => c.length >= 3 && c[0] > 0 && c[2] > 0).map((c) => ({ n: c[0], k: Math.max(0, c[1] || 0), d: c[2] })), base = { n0: v.n0, layers, sub: { n: v.subn, k: v.subk }, angle: v.angle, pol: v.pol };
      const r = WAV.stack({ ...base, lambda: v.wave }), lo = Math.min(v.lo, v.hi), hi = Math.max(v.lo, v.hi, lo + 1), sp = WAV.spectrum(base, lo, hi, 161), checks = [], lossless = v.subk === 0 && layers.every((l) => l.k === 0);
      if (!layers.length) checks.push({ id: 'fresnel', got: WAV.stack({ ...base, angle: 0, lambda: v.wave }).R * 100, want: WAV.fresnelNormal(v.n0, v.subn, v.subk) * 100, unit: '%' });
      if (layers.length === 1 && lossless) { const lq = 4 * layers[0].n * layers[0].d; checks.push({ id: 'quarter', got: WAV.stack({ ...base, angle: 0, lambda: lq }).R * 100, want: WAV.quarterWaveR(v.n0, layers[0].n, v.subn) * 100, unit: '%' }); }
      if (layers.length >= 4 && layers.length % 2 === 0 && lossless) { const lq = 4 * layers[0].n * layers[0].d, same = layers.every((l, i) => Math.abs(4 * l.n * l.d / lq - 1) < 0.005 && l.n === layers[i % 2].n); if (same) checks.push({ id: 'bragg', got: WAV.stack({ ...base, angle: 0, lambda: lq }).R * 100, want: WAV.braggR(v.n0, layers[0].n, layers[1].n, v.subn, layers.length / 2) * 100, unit: '%' }); }
      if (lossless) checks.push({ id: 'energy', got: (r.R + r.T) * 100, want: 100, unit: '%' });
      return { rows: [row('r', r.R * 100, '%'), row('t', r.T * 100, '%'), row('a', r.A * 100, '%'), row('layers', layers.length, '', 0), row('thick', layers.reduce((s, l) => s + l.d, 0), 'nm'), ...(v.subk === 0 ? [row('brewster', WAV.brewster(v.n0, v.subn), '°')] : [])],
        checks, notes: ['coherent', 'index'], plots: [{ kind: 'xy', id: 'spectrum', x: 'nm', y: 'pct', series: [{ id: 'r', pts: sp.map((p) => [p.lambda, p.R * 100]) }, { id: 't', pts: sp.map((p) => [p.lambda, p.T * 100]) }] }] };
    },
  },
  {
    id: 'beam',
    fields: [num('wave', 1064, { unit: 'nm', min: 10, max: 1e6 }), num('w0', 0.5, { unit: 'mm', min: 1e-4, max: 1000 }), num('m2', 1, { min: 1, max: 100 }), num('s', 200, { unit: 'mm', min: 0, max: 1e7 }), num('f', 100, { unit: 'mm', min: -1e6, max: 1e6 })],
    run(v) {
      const lam = v.wave * 1e-6, f = v.f === 0 ? 100 : v.f, b = WAV.beam({ w0: v.w0, lambda: lam, m2: v.m2 }), at = WAV.propagate({ w0: v.w0, lambda: lam, m2: v.m2, elements: [{ kind: 'space', d: v.s }, { kind: 'lens', f }] }), se = WAV.selfLens({ w0: v.w0, lambda: lam, s: v.s, f, m2: v.m2 });
      const after = Math.max(Math.abs(at.waist.z) * 2, Math.abs(f)), full = WAV.propagate({ w0: v.w0, lambda: lam, m2: v.m2, elements: [{ kind: 'space', d: v.s }, { kind: 'lens', f }, { kind: 'space', d: after }] });
      return { rows: [row('zr', b.zR, 'mm'), row('div', b.theta * 1000, 'mrad'), row('wlens', b.w(v.s), 'mm'), row('s2', at.waist.z, 'mm'), row('w02', at.waist.w0 * 1000, 'µm'), row('zr2', at.waist.zR, 'mm'), row('mag', at.waist.w0 / v.w0, '')],
        checks: [{ id: 's2', got: at.waist.z, want: se.s2, unit: 'mm' }, { id: 'w02', got: at.waist.w0 * 1000, want: se.w02 * 1000, unit: 'µm' }], notes: ['paraxial', v.s > 0 ? 'real' : 'atlens'],
        plots: [{ kind: 'xy', id: 'envelope', x: 'z', y: 'w', series: [{ id: 'up', pts: full.track }, { id: 'down', pts: full.track.map((p) => [p[0], -p[1]]) }] }] };
    },
  },
  {
    id: 'diode',
    fields: [num('na', 1e17, { unit: 'cm⁻³', min: 1e13, max: 1e19 }), num('nd', 1e17, { unit: 'cm⁻³', min: 1e13, max: 1e19 }), num('lp', 5, { unit: 'µm', min: 0.2, max: 500 }), num('ln', 5, { unit: 'µm', min: 0.2, max: 500 }), num('tau', 1, { unit: 'µs', min: 1e-4, max: 1e5 }),
      num('vmax', 0.6, { unit: 'V', min: 0.1, max: 0.8 }), num('temp', 300, { unit: 'K', min: 200, max: 450 }), num('ni', SEMI.SILICON.ni, { unit: 'cm⁻³', min: 1, max: 1e16 }), num('epsr', SEMI.SILICON.epsr, { min: 1, max: 50 }), num('mun', SEMI.SILICON.mun, { unit: 'cm²/V·s', min: 1, max: 1e5 }), num('mup', SEMI.SILICON.mup, { unit: 'cm²/V·s', min: 1, max: 1e5 }), num('eg', SEMI.SILICON.eg, { unit: 'eV', min: 0.1, max: 6 })],
    run(v) {
      const par = { na: v.na, nd: v.nd, lp: v.lp * 1e-4, ln: v.ln * 1e-4, taun: v.tau * 1e-6, taup: v.tau * 1e-6, T: v.temp, ni: v.ni, epsr: v.epsr, mun: v.mun, mup: v.mup, eg: v.eg };
      const eq = new SEMI.Diode(par), bands0 = eq.bands(), fld = eq.field(), dep = eq.depletion(0), dv = 0.05, sw = SEMI.sweep(par, { v0: 0, v1: Math.round(v.vmax / dv) * dv, dv }), pts = sw.pts, last = pts[pts.length - 1], prev = pts[pts.length - 2], d = sw.diode;
      const ideality = (last.v - prev.v) / (d.vt * Math.log(last.j / prev.j)), bandsV = d.bands(), problems = [];
      if (pts.some((p) => !p.ok)) problems.push({ severity: 'warning', id: 'notsettled' });
      const minority = Math.max(v.ni * v.ni / v.na, v.ni * v.ni / v.nd) * Math.exp(last.v / d.vt); if (minority > 0.1 * Math.min(v.na, v.nd)) problems.push({ severity: 'warning', id: 'highinjection' });
      const um = (x) => (x - d.lp) * 1e4;
      return { rows: [row('vbi', eq.vbi, 'V'), row('vt', eq.vt * 1000, 'mV'), row('wdep', dep.w * 1e4, 'µm'), row('epeak', fld.peak / 1000, 'kV/cm'), row('j', last.j, 'A/cm²'), row('jideal', last.ideal, 'A/cm²'), row('j0', d.idealJ0(last.v), 'A/cm²'), row('ideality', ideality, ''), row('spread', last.spread, '', 2), row('nodes', d.n, '', 0)],
        checks: [{ id: 'vbi', got: eq.psi[eq.n - 1] - eq.psi[0], want: eq.vbi, unit: 'V' }, { id: 'epeak', got: fld.peak / 1000, want: eq.peakFieldIdeal() / 1000, unit: 'kV/cm' }, { id: 'j', got: last.j, want: last.ideal, unit: 'A/cm²' }, { id: 'ideality', got: ideality, want: 1, unit: '' }],
        notes: ['model', 'ideal', 'material'], problems,
        plots: [{ kind: 'xy', id: 'bands', x: 'um', y: 'ev', series: [{ id: 'ec', pts: bands0.map((b) => [um(b.x), b.ec]) }, { id: 'ev', pts: bands0.map((b) => [um(b.x), b.ev]) }, { id: 'ef', dash: true, pts: bands0.map((b) => [um(b.x), b.efn]) }] },
          { kind: 'xy', id: 'bandsv', x: 'um', y: 'ev', series: [{ id: 'ec', pts: bandsV.map((b) => [um(b.x), b.ec]) }, { id: 'ev', pts: bandsV.map((b) => [um(b.x), b.ev]) }, { id: 'efn', dash: true, pts: bandsV.map((b) => [um(b.x), b.efn]) }, { id: 'efp', dash: true, pts: bandsV.map((b) => [um(b.x), b.efp]) }] },
          { kind: 'xy', id: 'iv', x: 'v', y: 'logj', series: [{ id: 'sim', pts: pts.filter((p) => p.j > 0).map((p) => [p.v, Math.log10(p.j)]) }, { id: 'ideal', dash: true, pts: pts.filter((p) => p.ideal > 0).map((p) => [p.v, Math.log10(p.ideal)]) }] }] };
    },
  },
  {
    id: 'piezo',
    fields: [sel('mode', ['plate', 'circuit']),
      num('t', 1, { unit: 'mm', min: 0.001, max: 1000, show: when('mode', 'plate') }), num('area', 100, { unit: 'mm²', min: 0.001, max: 1e7, show: when('mode', 'plate') }), num('eps', 830, { min: 1, max: 1e5, show: when('mode', 'plate') }), num('kt', 0.49, { min: 0.01, max: 0.95, show: when('mode', 'plate') }), num('speed', 4350, { unit: 'm/s', min: 100, max: 20000, show: when('mode', 'plate') }), num('qm', 80, { min: 1, max: 1e7, show: when('mode', 'plate') }),
      num('c0', 1, { unit: 'nF', min: 1e-6, max: 1e6, show: when('mode', 'circuit') }), num('r1', 20, { unit: 'Ω', min: 1e-6, max: 1e9, show: when('mode', 'circuit') }), num('l1', 10, { unit: 'mH', min: 1e-9, max: 1e9, show: when('mode', 'circuit') }), num('c1', 100, { unit: 'pF', min: 1e-9, max: 1e9, show: when('mode', 'circuit') })],
    run(v) {
      const kHz = 1e-3;
      if (v.mode === 'circuit') {
        const c = WAV.bvd({ C0: v.c0 * 1e-9, R1: v.r1, L1: v.l1 * 1e-3, C1: v.c1 * 1e-12 }), sw = WAV.impedanceSweep(c.Z, c.fs * 0.8, c.fp * 1.25, 801);
        return { rows: [row('fs', c.fs * kHz, 'kHz', 6), row('fp', c.fp * kHz, 'kHz', 6), row('q', c.Q, ''), row('keff2', c.keff2, ''), row('zs', c.Zs, 'Ω'), row('zp', c.Zp / 1000, 'kΩ'), row('clow', c.Clow * 1e9, 'nF')],
          checks: [{ id: 'fmin', got: sw.fmin * kHz, want: c.fs * kHz, unit: 'kHz' }, { id: 'fmax', got: sw.fmax * kHz, want: c.fp * kHz, unit: 'kHz' }], notes: ['bvd'],
          plots: [{ kind: 'xy', id: 'z', x: 'khz', y: 'logz', series: [{ id: 'circuit', pts: sw.pts.map((p) => [p.f * kHz, Math.log10(p.mag)]) }] }, { kind: 'xy', id: 'phase', x: 'khz', y: 'deg', series: [{ id: 'circuit', pts: sw.pts.map((p) => [p.f * kHz, p.phase]) }] }] };
      }
      const p = WAV.plate({ t: v.t / 1000, area: v.area * 1e-6, epsS: v.eps, kt: v.kt, v: v.speed, Qm: v.qm }), c = p.circuit, f0 = p.fs * 0.6, f1 = p.fp * 1.4, exact = WAV.impedanceSweep(p.Z, f0, f1, 801), fit = WAV.impedanceSweep(c.Z, f0, f1, 801);
      const xs = Math.PI / 2 * exact.fmin / exact.fmax;
      return { rows: [row('fs', p.fs * kHz, 'kHz', 6), row('fp', p.fp * kHz, 'kHz', 6), row('c0', p.C0 * 1e9, 'nF'), row('cfree', p.Cfree * 1e9, 'nF'), row('c1', p.C1 * 1e12, 'pF'), row('l1', p.L1 * 1e3, 'mH'), row('r1', p.R1, 'Ω'), row('q', c.Q, ''), row('keff2', c.keff2, ''), row('zs', c.Zs, 'Ω'), row('zp', c.Zp / 1000, 'kΩ')],
        checks: [{ id: 'fmin', got: exact.fmin * kHz, want: p.fs * kHz, unit: 'kHz' }, { id: 'fmax', got: exact.fmax * kHz, want: p.fp * kHz, unit: 'kHz' }, { id: 'kt', got: Math.sqrt(xs / Math.tan(xs)), want: v.kt, unit: '' }], notes: ['plate', 'material', 'bvd'],
        plots: [{ kind: 'xy', id: 'z', x: 'khz', y: 'logz', series: [{ id: 'exact', pts: exact.pts.map((q) => [q.f * kHz, Math.log10(q.mag)]) }, { id: 'circuit', dash: true, pts: fit.pts.map((q) => [q.f * kHz, Math.log10(q.mag)]) }] }] };
    },
  },
  {
    id: 'thermelec',
    applies: { material: { copper: { sigma: 58, alpha: 0.0039, k: 400, rcp: 3.45 }, aluminum: { sigma: 37.7, alpha: 0.0039, k: 237, rcp: 2.43 }, steel: { sigma: 7, alpha: 0.005, k: 50, rcp: 3.8 } } },
    fields: [
      sel('material', ['copper', 'aluminum', 'steel']), sel('shape', ['bar', 'notched']),
      num('len', 100, { unit: 'mm', min: 5, max: 1000 }), num('width', 10, { unit: 'mm', min: 0.5, max: 200 }), num('thick', 4, { unit: 'mm', min: 0.5, max: 200 }), num('notch', 60, { unit: '%', min: 10, max: 90, show: when('shape', 'notched') }),
      num('sigma', 58, { unit: 'MS/m', min: 0.1, max: 100 }), num('alpha', 0.0039, { unit: '1/K', min: 0, max: 0.02 }), num('k', 400, { unit: 'W/m·K', min: 0.1, max: 500 }), num('rcp', 3.45, { unit: 'MJ/m³·K', min: 0.1, max: 10 }),
      num('mv', 10, { unit: 'mV', min: 0.001, max: 10000 }), num('h', 10, { unit: 'W/m²·K', min: 0, max: 1000 }), num('tamb', 20, { unit: '°C', min: -50, max: 200 }), sel('ends', ['free', 'clamped']),
      num('time', 0, { unit: 's', min: 0, max: 100000 }),
    ],
    run(v) {
      const t0 = Date.now(), nx = 40, ny = 6, nz = 4, L = v.len / 1000, w = v.width / 1000, th = v.thick / 1000, dx = L / nx;
      const notched = v.shape === 'notched', cut = v.notch / 100;
      const o = { nx, ny, nz, dx, dy: w / ny, dz: th / nz, sigma0: v.sigma * 1e6, alpha: v.alpha, t0: 20, k: v.k, rhoCp: v.rcp * 1e6, h: v.h, tamb: v.tamb, volts: v.mv / 1000, fixEnds: v.ends === 'clamped', tEnds: v.tamb, tEnd: v.time, steps: 30,
        void: notched ? (i, j) => Math.abs(i - (nx - 1) / 2) <= 2 && (j < Math.round(ny * cut / 2) || j >= ny - Math.round(ny * cut / 2)) : null };
      const r = TE.solve(o), Leff = (nx - 1) * dx, rBar = Leff / (v.sigma * 1e6 * w * th);
      const rows = [row('r', r.R * 1e6, 'µΩ'), row('i', r.I, 'A'), row('p', r.P, 'W'), row('tmax', r.tmax, '°C'), row('tmean', r.tmean, '°C'), row('rise', r.tmax - v.tamb, 'K'), row('conv', r.convLoss, 'W'), row('picard', r.picard, '', 0), row('seconds', (Date.now() - t0) / 1000, 's', 3)];
      const checks = [{ id: 'power', got: r.P, want: (v.mv / 1000) * r.I, unit: 'W' }]; if (!notched && v.alpha === 0 || !notched && r.tmax - v.tamb < 1e-9) checks.push({ id: 'r', got: r.R, want: rBar, unit: 'Ω' });
      if (v.ends === 'free' && !(v.time > 0)) checks.push({ id: 'balance', got: r.convLoss, want: r.P, unit: 'W' });
      const xs = Array.from({ length: nx }, (_, i) => (i + 0.5) * dx * 1000), mid = Math.floor(nz / 2), jm = Math.floor(ny / 2), cells = new Float64Array(nx * ny);
      const pts = xs.map((x, i) => [x, r.T[(i * ny + jm) * nz + mid]]);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) cells[j * nx + i] = r.active[(i * ny + j) * nz + mid] ? r.T[(i * ny + j) * nz + mid] : v.tamb;
      const plots = [{ kind: 'xy', id: 'along', x: 'mm', y: 'degc', series: [{ id: 'center', pts }] }, { kind: 'heat', id: 'slice', xs: Array.from({ length: nx + 1 }, (_, i) => i * dx * 1000), ys: Array.from({ length: ny + 1 }, (_, j) => j * w / ny * 1000), cells, scale: 1, unit: '°C', box: [0, 0, L * 1000, w * 1000] }];
      if (r.history.length) plots.push({ kind: 'xy', id: 'time', x: 's', y: 'degc', series: [{ id: 'tmax', pts: r.history.map((x) => [x.t, x.tmax]) }, { id: 'tmean', pts: r.history.map((x) => [x.t, x.tmean]) }] });
      return { rows, checks, notes: ['picard', 'centers', v.time > 0 ? 'transient' : 'steady'], plots, problems: r.tmax > 400 ? [{ severity: 'warning', id: 'hot' }] : [] };
    },
  },
  {
    id: 'p2d',
    applies: { mode: {} },
    fields: [
      sel('mode', ['discharge', 'cycles']), num('current', 10, { unit: 'A/m²', min: 0.1, max: 100 }), num('cutoff', 3, { unit: 'V', min: 2, max: 3.8 }), num('cycles', 3, { min: 1, max: 12, step: 1, show: when('mode', 'cycles') }),
      num('film', 1.5, { unit: 'µA/m²', min: 0, max: 1000 }), num('rn', 5, { unit: 'µm', min: 0.5, max: 30 }), num('dn', 3, { unit: '10⁻¹⁴ m²/s', min: 0.01, max: 100 }), num('kappa', 1, { unit: 'S/m', min: 0.05, max: 5 }),
      num('ln', 60, { unit: 'µm', min: 20, max: 200 }), num('lp', 55, { unit: 'µm', min: 20, max: 200 }),
    ],
    run(v) {
      const t0 = Date.now(), prm = { i0s: v.film * 1e-6, Rn: v.rn * 1e-6, Dn: v.dn * 1e-14, kappa: v.kappa, Ln: v.ln * 1e-6, Lp: v.lp * 1e-6, ageing: v.film > 0 };
      const cell = new P2D.Cell(prm), li0 = cell.lithium(), sn0 = cell.negMoles(), step = v.current > 30 ? 10 : 20;
      if (v.mode === 'discharge') {
        const r = P2D.runCC(cell, v.current, v.cutoff, { dt: step, tMax: 80000 }), pts = r.pts.map((p) => [p.ah, p.V]);
        const e = r.pts.reduce((s, p, k, a) => (k ? s + 0.5 * (p.V + a[k - 1].V) * (p.ah - a[k - 1].ah) : 0), 0);
        const ledger = cell.lithium() - li0;
        return { rows: [row('cap', r.ahPerM2, 'Ah/m²'), row('wh', e, 'Wh/m²'), row('vmean', e / (r.ahPerM2 || 1), 'V'), row('time', cell.t / 60, 'min'), row('xend', cell.stoich(0) * 100, '%'), row('yend', cell.stoich(2) * 100, '%'), row('ceminl', Math.min(...cell.ce), 'mol/m³'), row('cemaxl', Math.max(...cell.ce), 'mol/m³'), row('lost', cell.lost / (li0 || 1) * 100, '%'), row('seconds', (Date.now() - t0) / 1000, 's', 3)],
          checks: [{ id: 'charge', got: v.current * cell.t / 3600, want: P2D.F * (sn0 - cell.negMoles() - cell.lost) / 3600, unit: 'Ah/m²' }], notes: ['dfn', 'generic', 'film'],
          problems: [...(r.hit ? [] : [{ severity: 'warning', id: 'nocut' }]), ...(Math.abs(ledger) > 1e-9 * li0 ? [{ severity: 'warning', id: 'ledger' }] : [])],
          plots: [{ kind: 'xy', id: 'curve', x: 'ah', y: 'v', series: [{ id: 'v', pts }] }, { kind: 'xy', id: 'ce', x: 'um', y: 'conc', series: [{ id: 'ce', pts: Array.from(cell.ce, (c, k) => [(cell.dx.slice(0, k).reduce((s, x) => s + x, 0) + cell.dx[k] / 2) * 1e6, c]) }] }] };
      }
      const out = P2D.cycle(cell, { I: v.current, vLow: v.cutoff, vHigh: 4.2, cycles: v.cycles, dt: step }), first = out[0], last = out[out.length - 1];
      return { rows: [row('cap1', first.chargeAh, 'Ah/m²'), row('capn', last.chargeAh, 'Ah/m²'), row('fade', (1 - last.chargeAh / first.chargeAh) * 100, '%'), row('delta', last.delta * 1e9, 'nm'), row('lost', cell.lost / li0 * 100, '%'), row('lostn', cell.lost, 'mol/m²', 5), row('seconds', (Date.now() - t0) / 1000, 's', 3)],
        checks: [{ id: 'lithium', got: cell.lithium(), want: li0, unit: 'mol/m²' }], notes: ['dfn', 'generic', 'film', 'cycles'],
        plots: [{ kind: 'xy', id: 'cap', x: 'cycle', y: 'ahm', series: [{ id: 'charge', pts: out.map((o) => [o.cycle, o.chargeAh]) }] }, { kind: 'xy', id: 'film', x: 'cycle', y: 'nm', series: [{ id: 'delta', pts: out.map((o) => [o.cycle, o.delta * 1e9]) }] }] };
    },
  },
  {
    id: 'mems',
    applies: { part: { cantilever: {}, accelerometer: {}, squeeze: {} } },
    fields: [
      sel('part', ['cantilever', 'accelerometer', 'squeeze']),
      num('len', 200, { unit: 'µm', min: 5, max: 5000, show: when('part', 'cantilever') }), num('wid', 20, { unit: 'µm', min: 0.5, max: 2000, show: when('part', 'cantilever') }), num('thk', 2, { unit: 'µm', min: 0.05, max: 100, show: when('part', 'cantilever') }),
      num('e', 169, { unit: 'GPa', min: 1, max: 1000, show: when('part', 'cantilever') }), num('rho', 2330, { unit: 'kg/m³', min: 100, max: 25000, show: when('part', 'cantilever') }), num('tip', 0, { unit: 'ng', min: 0, max: 1e6, show: when('part', 'cantilever') }),
      num('mass', 1.5, { unit: 'µg', min: 1e-4, max: 1e6, show: when('part', 'accelerometer', 'squeeze') }), num('k', 5, { unit: 'N/m', min: 1e-4, max: 1e5, show: when('part', 'accelerometer', 'squeeze') }),
      num('gap', 2, { unit: 'µm', min: 0.1, max: 100, show: when('part', 'accelerometer') }), num('sgap', 10, { unit: 'µm', min: 0.1, max: 500, show: when('part', 'squeeze') }), num('area', 0.25, { unit: 'mm²', min: 1e-4, max: 100, show: when('part', 'accelerometer') }), sel('diff', ['single', 'differential'], { show: when('part', 'accelerometer') }),
      num('pl', 200, { unit: 'µm', min: 5, max: 5000, show: when('part', 'squeeze') }), num('pw', 200, { unit: 'µm', min: 5, max: 5000, show: when('part', 'squeeze') }), num('mu', 18.1, { unit: 'µPa·s', min: 1, max: 1000, show: when('part', 'squeeze') }), num('temp', 300, { unit: 'K', min: 4, max: 800, show: when('part', 'squeeze') }),
    ],
    run(v) {
      if (v.part === 'cantilever') {
        const g = { L: v.len * 1e-6, w: v.wid * 1e-6, t: v.thk * 1e-6, E: v.e * 1e9, rho: v.rho }, c = MEMS.cantilever({ ...g, tipMass: v.tip * 1e-12, modes: 3 }), fe = MEMS.cantileverFE({ ...g, count: 2 }), fl = v.tip > 0 ? MEMS.cantileverFE({ ...g, tipMass: v.tip * 1e-12, count: 1 })[0] : null;
        const rows = [row('k', c.k, 'N/m'), row('mass', c.mass * 1e12, 'ng'), row('f1', c.f[0] / 1e3, 'kHz', 6), row('f2', c.f[1] / 1e3, 'kHz', 6), row('f3', c.f[2] / 1e3, 'kHz', 6), row('l1', c.lambdas[0], '', 6)];
        if (v.tip > 0) rows.push(row('f1tip', fl / 1e3, 'kHz', 6), row('f1ray', c.f1loaded / 1e3, 'kHz', 6));
        return { rows, checks: [{ id: 'f1', got: fe[0] / 1e3, want: c.f[0] / 1e3, unit: 'kHz' }, { id: 'f2', got: fe[1] / 1e3, want: c.f[1] / 1e3, unit: 'kHz' }], notes: ['beam', 'noresid'],
          plots: [{ kind: 'xy', id: 'modes', x: 'mode', y: 'khz', series: [{ id: 'f', pts: c.f.map((f, k) => [k + 1, f / 1e3]) }] }] };
      }
      const m = v.mass * 1e-9, k = v.k, gap = v.gap * 1e-6, A = v.area * 1e-6;
      if (v.part === 'accelerometer') {
        const a = MEMS.accelerometer({ m, k, g: gap, A, differential: v.diff === 'differential' });
        let lo = 0, hi = a.vpi * 3; for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (MEMS.staticDeflection({ k, g: gap, A }, mid) !== null) lo = mid; else hi = mid; }
        const pts = []; for (let s = 0; s <= 40; s++) { const V = a.vpi * s / 40 * 0.999, x = MEMS.staticDeflection({ k, g: gap, A }, V); pts.push([V, x === null ? gap / 3 * 1e9 : x * 1e9]); }
        return { rows: [row('c0', a.C0 * 1e12, 'pF'), row('f0', a.f0, 'Hz'), row('xg', a.xPerG * 1e9, 'nm/g'), row('dcg', a.dCperG * 1e15, 'fF/g'), row('relsens', a.relSens * 9.80665 * 100, '%/g'), row('vpi', a.vpi, 'V'), row('xpi', a.xpi * 1e9, 'nm')], checks: [{ id: 'vpi', got: lo, want: a.vpi, unit: 'V' }], notes: ['plate', 'pullin'],
          plots: [{ kind: 'xy', id: 'defl', x: 'volt', y: 'nm', series: [{ id: 'defl', pts }] }] };
      }
      const sq = MEMS.squeezeFilm({ L: v.pl * 1e-6, W: v.pw * 1e-6, h: v.sgap * 1e-6, mu: v.mu * 1e-6, k, m }), nz = MEMS.brownianNoise({ c: sq.c, m, T: v.temp }), f0 = Math.sqrt(k / m) / (2 * Math.PI);
      return { rows: [row('c', sq.c, 'N·s/m', 5), row('q', sq.Q, ''), row('f0', f0, 'Hz'), row('zeta', 1 / (2 * sq.Q), '', 5), row('noise', nz.ug, 'µg/√Hz'), row('noisea', nz.a, 'm/s²/√Hz', 5)], checks: [], notes: ['blech', 'squeeze'], problems: sq.Q < 0.5 ? [{ severity: 'warning', id: 'overdamped' }] : [],
        plots: [{ kind: 'xy', id: 'qgap', x: 'um', y: 'q', series: [{ id: 'q', pts: Array.from({ length: 24 }, (_, i) => { const g = v.sgap * (0.4 + i * 0.12); return [g, MEMS.squeezeFilm({ L: v.pl * 1e-6, W: v.pw * 1e-6, h: g * 1e-6, mu: v.mu * 1e-6, k, m }).Q]; }) }] }] };
    },
  },
  {
    id: 'drive',
    applies: { mode: {} },
    fields: [
      num('pp', 2, { unitKey: 'pole_pairs', min: 1, max: 24, step: 1 }), num('slots', 36, { min: 6, max: 144, step: 1 }), num('rpm', 3000, { unit: 'rpm', min: 10, max: 30000 }),
      num('b1', 0.85, { unit: 'T', min: 0.01, max: 2 }), num('r3', 8, { unitKey: 'pct_first', min: 0, max: 60 }), num('rs', 4, { unitKey: 'pct_first', min: 0, max: 60 }),
      num('rad', 90, { unit: 'mm', min: 10, max: 600 }), num('yoke', 15, { unit: 'mm', min: 1, max: 100 }), num('stack', 120, { unit: 'mm', min: 5, max: 1000 }), num('e', 190, { unit: 'GPa', min: 10, max: 400 }), num('rho', 7650, { unit: 'kg/m³', min: 500, max: 20000 }),
      num('dm', 2, { min: 1, max: 6 }), num('zeta', 2, { unit: '%', min: 0.1, max: 30 }), num('rpmmax', 12000, { unit: 'rpm', min: 100, max: 60000 }),
    ],
    run(v) {
      const fe = v.pp * v.rpm / 60, B = v.b1, comps = [{ nu: v.pp, f: fe, b: B }, { nu: 3 * v.pp, f: 3 * fe, b: B * v.r3 / 100 }, { nu: v.slots + v.pp, f: fe, b: B * v.rs / 200 }, { nu: v.pp - v.slots, f: fe, b: B * v.rs / 200 }].filter((c) => c.b > 0);
      const waves = DRV.forceWaves(comps).filter((w) => w.r !== 1).slice(0, 8), geo = { E: v.e * 1e9, rho: v.rho, R: v.rad / 1000, h: v.yoke / 1000, L: v.stack / 1000, dm: v.dm, zeta: v.zeta / 100 };
      const resp = waves.map((w) => DRV.response(w, geo)).filter(Boolean), modes = DRV.ringModes({ E: geo.E, rho: geo.rho, R: geo.R, h: geo.h, dm: v.dm, orders: [0, 2, 3, 4, 5, 6] });
      if (!resp.length) return { rows: [], problems: [{ severity: 'error', id: 'nowaves' }] };
      // check: the pressure of the loudest wave read back from the sampled field
      const top = waves[0], NT = 512, NTH = 4 * Math.max(...comps.map((c) => Math.abs(c.nu))) + 8; let acc = 0, accN = 0;
      for (let a = 0; a < NTH; a++) for (let s = 0; s < NT; s++) { const th = 2 * Math.PI * a / NTH, t = s / (fe * NT), Bsum = comps.reduce((q, c) => q + c.b * Math.cos(c.nu * th - 2 * Math.PI * c.f * t), 0), sg = Bsum * Bsum / (2 * DRV.MU0); acc += sg * Math.cos(top.nu * th - 2 * Math.PI * top.f * t); accN++; }
      const pnum = acc / accN * 2;
      const rows = [...modes.map((m) => row('f' + m.r, m.f, 'Hz')), row('fe', fe, 'Hz'), row('count', waves.length, '', 0)];
      resp.slice(0, 3).forEach((x, k) => rows.push(row('w' + (k + 1) + 'r', x.r, '', 0), row('w' + (k + 1) + 'f', x.f, 'Hz'), row('w' + (k + 1) + 'p', x.p / 1000, 'kPa'), row('w' + (k + 1) + 'ratio', x.ratio, ''), row('w' + (k + 1) + 'lw', Math.max(-100, x.lw), 'dB')));
      const worst = resp.reduce((a, b) => (b.lw > a.lw ? b : a), resp[0]), sweep = [];
      for (let s = 1; s <= 60; s++) { const rp = v.rpmmax * s / 60, f1 = v.pp * rp / 60, cs = [{ nu: v.pp, f: f1, b: B }, { nu: 3 * v.pp, f: 3 * f1, b: B * v.r3 / 100 }, { nu: v.slots + v.pp, f: f1, b: B * v.rs / 200 }, { nu: v.pp - v.slots, f: f1, b: B * v.rs / 200 }].filter((c) => c.b > 0); let best = -100; for (const w of DRV.forceWaves(cs).filter((q) => q.r !== 1).slice(0, 8)) { const q = DRV.response(w, geo); if (q && q.lw > best) best = q.lw; } sweep.push([rp, Math.max(-100, best)]); }
      return { rows, checks: [{ id: 'pressure', got: pnum * (top.r === 0 ? 0.5 : 1), want: top.p * (top.r === 0 ? 0.5 : 1), unit: 'Pa' }], notes: ['ring', 'phase0', 'cyl'], problems: resp.some((x) => Math.abs(x.ratio - 1) < 0.1) ? [{ severity: 'warning', id: 'resonance' }] : [],
        plots: [{ kind: 'xy', id: 'modes', x: 'order', y: 'hz', series: [{ id: 'ring', pts: modes.filter((m) => m.r >= 2).map((m) => [m.r, m.f]) }, { id: 'waves', pts: resp.slice(0, 6).map((x) => [x.r, x.f]).sort((a, b) => a[0] - b[0]) }] }, { kind: 'xy', id: 'sweep', x: 'rpm', y: 'db', series: [{ id: 'lw', pts: sweep }] }], worst: worst.lw };
    },
  },
  {
    id: 'semi2d',
    applies: { mode: {} },
    fields: [
      num('na', 1e16, { unit: 'cm⁻³', min: 1e13, max: 1e19 }), num('nd', 1e19, { unit: 'cm⁻³', min: 1e15, max: 1e21 }), num('vr', 5, { unit: 'V reverse', min: 0, max: 100 }),
      num('half', 2.5, { unit: 'µm', min: 0.3, max: 20 }), num('yj', 1, { unit: 'µm', min: 0.1, max: 5 }), num('soft', 0, { unit: 'µm', min: 0, max: 1 }), num('dx', 0.05, { unit: 'µm', min: 0.02, max: 0.5 }),
    ],
    run(v) {
      const t0 = Date.now(), cf = S2D.closedForm({ na: v.na, nd: v.nd, vr: v.vr }), width = v.half + 2.5, depth = Math.max(3, v.yj + cf.wp * 1e4 * 3 + 1), cellsN = Math.round(width / v.dx) * Math.round(depth / v.dx);
      if (cellsN > 22000 || cellsN < 100) return { rows: [], problems: [{ severity: 'error', id: 'grid' }] };
      const r = S2D.solve({ na: v.na, nd: v.nd, vr: v.vr, width, depth, wj: v.half, yj: v.yj, soft: v.soft, dx: v.dx }), nx = r.nxn - 1, ny = r.nyn - 1, cells = new Float64Array(nx * ny), emc = new Float64Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * r.nxn + i; cells[j * nx + i] = (r.psi[a] + r.psi[a + 1] + r.psi[a + r.nxn] + r.psi[a + r.nxn + 1]) / 4; emc[j * nx + i] = (r.Em[a] + r.Em[a + 1] + r.Em[a + r.nxn] + r.Em[a + r.nxn + 1]) / 4; }
      const xs = Array.from({ length: nx + 1 }, (_, i) => i * v.dx), ys = Array.from({ length: ny + 1 }, (_, j) => depth - j * v.dx).reverse();
      const flip = (arr) => { const o = new Float64Array(arr.length); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) o[j * nx + i] = arr[(ny - 1 - j) * nx + i]; return o; };
      const rows = [row('vbi', r.vbi, 'V'), row('weq', r.wEq * 1e4, 'µm'), row('wplanar', cf.wp * 1e4, 'µm'), row('eplanar', r.ePlanar / 1e3, 'kV/cm'), row('emax', r.emaxAll / 1e3, 'kV/cm'), row('ratio', r.emaxAll / (r.ePlanar || 1), ''), row('atx', r.emaxAt[0], 'µm'), row('aty', r.emaxAt[1], 'µm'), row('iters', r.iters, '', 0), row('nodes', r.nxn * r.nyn, '', 0), row('seconds', (Date.now() - t0) / 1000, 's', 3)];
      return { rows, checks: v.soft === 0 ? [{ id: 'width', got: r.wEq * 1e4, want: cf.wp * 1e4, unit: 'µm' }] : [], notes: ['poisson', 'reverse', 'mesh'], problems: r.residual > 1e-12 * 1e3 && r.iters >= 60 ? [{ severity: 'warning', id: 'noconv' }] : [],
        plots: [{ kind: 'heat', id: 'psi', xs, ys, cells: flip(cells), scale: 1, unit: 'V', box: [0, 0, width, depth] }, { kind: 'heat', id: 'field', xs, ys, cells: flip(emc), scale: 1e-3, unit: 'kV/cm', box: [0, 0, width, depth] }] };
    },
  },
  {
    id: 'waveguide',
    applies: { kind: { slab: { w: 0.5 }, rect: {} } },
    fields: [
      sel('kind', ['slab', 'rect']), num('nf', 3.48, { min: 1.01, max: 5 }), num('ns', 1.444, { min: 1, max: 4 }), num('nc', 1, { min: 1, max: 4 }), num('lambda', 1.55, { unit: 'µm', min: 0.3, max: 12 }),
      num('d', 0.22, { unit: 'µm (thickness)', min: 0.02, max: 10 }), num('w', 0.5, { unit: 'µm (width)', min: 0.1, max: 10, show: when('kind', 'rect') }), sel('pol', ['TE', 'TM'], { show: when('kind', 'slab') }),
      num('grid', 0.05, { unit: 'µm', min: 0.02, max: 0.2, show: when('kind', 'rect') }),
    ],
    run(v) {
      const t0 = Date.now(), lo = Math.max(v.ns, v.nc);
      if (!(v.nf > lo)) return { rows: [], problems: [{ severity: 'error', id: 'index' }] };
      if (v.kind === 'slab') {
        const s = PHO.slab({ nf: v.nf, ns: v.ns, nc: v.nc, d: v.d, lambda: v.lambda, pol: v.pol }), rows = [row('v', s.v, '', 4), row('count', s.modes.length, '', 0)];
        s.modes.slice(0, 4).forEach((m, k) => rows.push(row('n' + k, m.neff, '', 6), row('g' + k, m.confinement * 100, '%')));
        const fd = v.pol === 'TE' ? PHO.slabFD({ nf: v.nf, ns: v.ns, nc: v.nc, d: v.d, lambda: v.lambda, count: 1, margin: 2, h: 0.005 }) : [];
        rows.push(row('seconds', (Date.now() - t0) / 1000, 's', 3));
        if (!s.modes.length) return { rows: [row('v', s.v, '', 4)], problems: [{ severity: 'warning', id: 'cutoff' }], notes: ['slab'] };
        // field of the fundamental
        const m = s.modes[0], k0 = 2 * Math.PI / v.lambda, ph = Math.atan((v.pol === 'TE' ? 1 : v.nf ** 2 / v.ns ** 2) * m.gammaS / m.kappa), pts = [];
        for (let i = -40; i <= 80; i++) { const x = i / 40 * v.d; const f = x < 0 ? Math.cos(ph) * Math.exp(m.gammaS * x) : x <= v.d ? Math.cos(m.kappa * x - ph) : Math.cos(m.kappa * v.d - ph) * Math.exp(-m.gammaC * (x - v.d)); pts.push([x, f]); }
        void k0;
        return { rows, checks: fd.length ? [{ id: 'neff', got: fd[0], want: m.neff, unit: '' }] : [], notes: ['slab', 'v'], plots: [{ kind: 'xy', id: 'profile', x: 'um', y: 'field', series: [{ id: 'm0', pts }] }, { kind: 'xy', id: 'neff', x: 'mode', y: 'index', series: [{ id: 'neff', pts: s.modes.map((q) => [q.m, q.neff]) }] }] };
      }
      const e = PHO.effectiveIndex({ nf: v.nf, ns: v.ns, nc: v.nc, w: v.w, h: v.d, lambda: v.lambda, pol: 'TE' }), g = PHO.rectGrid({ nf: v.nf, ns: v.ns, nc: v.nc, w: v.w, h: v.d, lambda: v.lambda, margin: Math.max(0.8, 1.2 * v.lambda / 1.55), hxy: v.grid });
      if (g.nx * g.ny > 14000) return { rows: [], problems: [{ severity: 'error', id: 'grid' }] };
      const r = PHO.scalarModes({ ...g, lambda: v.lambda, count: 2 }), rows = [row('nodes', g.nx * g.ny, '', 0), row('count', r.modes.length, '', 0)];
      if (e && e.modes.length) rows.push(row('neim', e.modes[0].neff, '', 5)); r.modes.forEach((m, k) => rows.push(row('f' + k, m.neff, '', 5)));
      rows.push(row('seconds', (Date.now() - t0) / 1000, 's', 3));
      if (!r.modes.length) return { rows, problems: [{ severity: 'warning', id: 'cutoff' }], notes: ['rect'] };
      const m0 = r.modes[0], cells = new Float64Array(g.nx * g.ny); for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) cells[(g.ny - 1 - j) * g.nx + i] = m0.power[j * g.nx + i];
      const xs = Array.from({ length: g.nx + 1 }, (_, i) => g.x0 + i * g.hx), ys = Array.from({ length: g.ny + 1 }, (_, j) => g.y0 + j * g.hy);
      return { rows, checks: [], notes: ['rect', 'scalar', 'eim'], plots: [{ kind: 'heat', id: 'mode', xs, ys, cells, scale: 1 / Math.max(...m0.power), unit: 'relative', box: [xs[0], ys[0], xs[xs.length - 1], ys[ys.length - 1]] }] };
    },
  },
  {
    id: 'stray',
    applies: { scene: {} },
    fields: [
      sel('scene', ['tube', 'sphere']),
      num('r', 50, { unit: 'mm', min: 1, max: 1000, show: when('scene', 'tube') }), num('len', 300, { unit: 'mm', min: 5, max: 5000, show: when('scene', 'tube') }), num('rs', 30, { unit: 'mm', min: 0.5, max: 1000, show: when('scene', 'tube') }), num('rd', 20, { unit: 'mm', min: 0.5, max: 1000, show: when('scene', 'tube') }),
      num('vanes', 3, { min: 0, max: 20, step: 1, show: when('scene', 'tube') }), num('ra', 30, { unit: 'mm', min: 0.5, max: 1000, show: when('scene', 'tube') }), num('rhov', 5, { unit: '%', min: 0, max: 100, show: when('scene', 'tube') }),
      num('rho', 5, { unit: '%', min: 0, max: 99 }), num('ps', 12, { unitKey: 'source_port', min: 1, max: 60, show: when('scene', 'sphere') }), num('pd', 14, { unitKey: 'detector_port', min: 1, max: 60, show: when('scene', 'sphere') }),
      num('n', 200000, { unit: 'rays', min: 1000, max: 400000, step: 1000 }), num('seed', 1, { min: 1, max: 99999, step: 1 }),
    ],
    run(v) {
      const t0 = Date.now(), rho = v.rho / 100;
      if (v.scene === 'sphere') {
        const a = v.ps * Math.PI / 180, b = v.pd * Math.PI / 180, s = STR.sphere({ rho, thetaS: a, thetaD: b, n: v.n, seed: v.seed }), want = STR.sphereClosedForm({ rho, thetaS: a, thetaD: b });
        return { rows: [row('det', s.detected * 100, '%', 5), row('se', s.se * 100, '%', 3), row('want', want * 100, '%', 5), row('lost', s.lost * 100, '%'), row('abs', s.absorbed * 100, '%'), row('hits', s.meanHits, ''), row('seconds', (Date.now() - t0) / 1000, 's', 3)], checks: [{ id: 'det', got: s.detected, want, unit: '' }], notes: ['mc', 'sphere'], plots: [{ kind: 'shape', id: 'layout', paths: [{ closed: false, pts: Array.from({ length: 73 }, (_, k) => [Math.cos(k / 36 * Math.PI), Math.sin(k / 36 * Math.PI)]) }, { pts: [[Math.sin(a), -Math.cos(a)], [-Math.sin(a), -Math.cos(a)]], ink: '#1f6feb', w: 3 }, { pts: [[Math.sin(b), Math.cos(b)], [-Math.sin(b), Math.cos(b)]], ink: '#b2182b', w: 3 }] }] };
      }
      const R = v.r, L = v.len, vanes = Array.from({ length: v.vanes }, (_, k) => ({ z: L * (k + 1) / (v.vanes + 1), ra: v.ra, rho: v.rhov / 100 }));
      if (v.rd > R || v.rs > R || v.ra >= R) return { rows: [], problems: [{ severity: 'error', id: 'geom' }] };
      const t = STR.tube({ R, L, rs: v.rs, rd: v.rd, rho, vanes, n: v.n, seed: v.seed }), black = rho === 0 && (v.vanes === 0 || v.rhov === 0), direct = STR.discToDisc(v.rs, v.rd, L);
      return { rows: [row('det', t.detected * 100, '%', 5), row('se', t.se * 100, '%', 3), row('direct', direct * 100, '%', 5), row('stray', (t.detected - direct) * 100, '%', 4), row('back', t.back * 100, '%'), row('abs', t.absorbed * 100, '%'), row('bounces', t.meanBounces, ''), row('seconds', (Date.now() - t0) / 1000, 's', 3)],
        checks: black ? [{ id: 'direct', got: t.detected, want: direct, unit: '' }] : [], notes: ['mc', 'tube', 'diffuse'], plots: [{ kind: 'shape', id: 'layout', stretch: true, paths: [{ pts: [[0, R], [L, R], [L, -R], [0, -R], [0, R]] }, ...vanes.flatMap((q) => [{ pts: [[q.z, R], [q.z, q.ra]], ink: '#555', w: 2 }, { pts: [[q.z, -R], [q.z, -q.ra]], ink: '#555', w: 2 }]), { pts: [[0, v.rs], [0, -v.rs]], ink: '#1f6feb', w: 4 }, { pts: [[L, v.rd], [L, -v.rd]], ink: '#b2182b', w: 4 }] }], problems: Math.abs(t.sum - 1) > 1e-9 ? [{ severity: 'warning', id: 'budget' }] : [] };
    },
  },
];

export const tool = (id) => TOOLS.find((t) => t.id === id);
export const defaults = (t) => Object.fromEntries(t.fields.map((f) => [f.key, f.def]));
/** Clean typed values against a tool's fields: numbers clamped to their range, selects to their options. */
export function clean(t, raw = {}) {
  const out = {};
  for (const f of t.fields) {
    const x = raw[f.key];
    if (f.type === 'select') out[f.key] = f.options.includes(x) ? x : f.def;
    else if (f.type === 'table') out[f.key] = typeof x === 'string' ? x.slice(0, 20000) : f.def;
    else { const n = typeof x === 'number' ? x : parseFloat(String(x ?? '').replace(',', '.')); out[f.key] = Number.isFinite(n) ? Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, n)) : f.def; }
  }
  return out;
}
