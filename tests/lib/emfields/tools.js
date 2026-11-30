/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tools.js — the Fields add-on's calculators as data for the shared sheet panel (0.12 EC.9): what each asks for, and a run(values) that
 * returns rows, checks against closed forms, plots and warnings. DOM-free; the panel (panel.js) and the tests both read this list.
 * Text keys: fields.<tool>.f.<field>, fields.<tool>.o.<field>.<option>, fields.<tool>.r.<row>, fields.<tool>.c.<check>, fields.<tool>.p.<plot or series>,
 * fields.<tool>.n.<note>, fields.<tool>.w.<warning>.
 */
import * as ANT from './antenna.js';
import * as EDDY from './eddy.js';
import * as ES from './estatic.js';
import * as MACH from './machines.js';
import * as TH from './thermal.js';
import * as FD from './fdtd3d.js';
import * as ENC from './enclosure.js';
import * as SRG from './surge.js';
import * as M3 from './motor3d.js';
import * as GEN from './genset.js';

const num = (key, def, o = {}) => ({ key, type: 'num', def, ...o });
const sel = (key, options, o = {}) => ({ key, type: 'select', def: options[0], options, ...o });
const row = (id, v, unit = '', d = 4) => ({ id, v, unit, d });
const when = (key, ...vals) => (v) => vals.includes(v[key]);
const cellMeans = (mesh, perTri) => { const out = new Float64Array(perTri.length / 2); for (let c = 0; c < out.length; c++) out[c] = (perTri[2 * c] + perTri[2 * c + 1]) / 2; return out; };
const nodeToCell = (mesh, u) => { const out = new Float64Array(mesh.tris.length / 2); for (let c = 0; c < out.length; c++) { const t = mesh.tris[2 * c], s = mesh.tris[2 * c + 1]; out[c] = (u[t[0]] + u[t[1]] + u[t[2]] + u[s[2]]) / 4; } return out; };

/** Lines of "name, number, number…" from a table box. */
export function parseTable(text, cols) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => { const c = l.split(/[,;\t]/).map((x) => x.trim()); const o = {}; cols.forEach((k, i) => { o[k] = i === 0 ? (c[0] || '') : (Number.isFinite(parseFloat(c[i])) ? parseFloat(c[i]) : 0); }); return o; });
}

export const TOOLS = [
  {
    id: 'antenna',
    applies: { kind: { dipole: { len: 0.5 }, monopole: { len: 0.25 }, folded: { len: 0.5 }, yagi3: { len: 0.47 }, invertedv: { len: 0.5 } } },
    fields: [
      sel('kind', ANT.SHAPES), num('freq', 14.2, { unit: 'MHz', min: 0.01, max: 30000 }), num('len', 0.5, { unit: 'λ', min: 0.02, max: 3 }), num('radius', 1, { unit: 'mm', min: 0.001, max: 100 }),
      num('segments', 41, { min: 9, max: 121, step: 2 }), num('z0', 50, { unit: 'Ω', min: 1, max: 1000 }),
      num('refl', 0.5, { unit: 'λ', min: 0.1, max: 1, show: when('kind', 'yagi3') }), num('dir', 0.44, { unit: 'λ', min: 0.1, max: 1, show: when('kind', 'yagi3') }), num('gap', 0.2, { unit: 'λ', min: 0.03, max: 1, show: when('kind', 'yagi3') }),
      num('apex', 120, { unit: '°', min: 60, max: 180, show: when('kind', 'invertedv') }), num('spacing', 0.02, { unit: 'λ', min: 0.003, max: 0.1, show: when('kind', 'folded') }),
    ],
    run(v) {
      const o = { kind: v.kind, freq: v.freq * 1e6, len: v.len, radius: v.radius / 1000, segments: v.segments, z0: v.z0, refl: v.refl, dir: v.dir, gap: v.gap, apex: v.apex, spacing: v.spacing };
      const r = ANT.solve(o);
      if (!r.ok) return { rows: [], problems: r.problems.map((p) => ({ severity: p.severity, id: p.id.replace('em:wire.', '') })) };
      const sw = ANT.sweep(o, 0.1, 9), rows = [row('lambda', r.lam, 'm'), row('length', v.len * r.lam, 'm'), row('r', r.Zin.re, 'Ω'), row('x', r.Zin.im, 'Ω'), row('vswr', r.vswr, ''), row('returnloss', r.returnLoss, 'dB'), row('mismatch', r.mismatchLoss, 'dB'),
        row('directivity', r.D, ''), row('gain', r.dBi, 'dBi'), row('balance', r.balance * 100, '%'), row('segments', r.segments, '', 0)];
      if (v.kind === 'yagi3') rows.push(row('f2b', r.frontToBack, 'dB'));
      if (sw.resonance) rows.push(row('resf', sw.resonance.f / 1e6, 'MHz'), row('resr', sw.resonance.R, 'Ω'));
      const checks = v.kind === 'dipole' && Math.abs(v.len - 0.5) < 1e-9 ? [{ id: 'r', got: r.Zin.re, want: ANT.TEXTBOOK.R, unit: 'Ω' }, { id: 'x', got: r.Zin.im, want: ANT.TEXTBOOK.X, unit: 'Ω' }, { id: 'gain', got: r.dBi, want: ANT.TEXTBOOK.dBi, unit: 'dBi' }] : [];
      const paths = r.wires.map((w) => ({ pts: w.pts.map((p) => [p[0], p[2]]) }));
      return { rows, checks, notes: checks.length ? ['thin', 'lossless'] : ['lossless'], problems: r.problems.map((p) => ({ severity: p.severity, id: p.id.replace('em:wire.', '') })),
        plots: [{ kind: 'polar', id: 'pattern', floor: -30, series: [{ id: 'elevation', pts: r.cuts.elevation }, { id: 'azimuth', pts: r.cuts.azimuth }] },
          { kind: 'xy', id: 'sweep', x: 'f', y: 'ohm', series: [{ id: 'r', pts: sw.pts.map((p) => [p.f / 1e6, p.re]) }, { id: 'x', pts: sw.pts.map((p) => [p.f / 1e6, p.im]) }] },
          { kind: 'shape', id: 'wires', paths }] };
    },
  },
  {
    id: 'eddy',
    fields: [
      sel('kind', ['wire', 'bar', 'pair']), num('freq', 50, { unit: 'Hz', min: 0, max: 1e8 }), num('sigma', 58, { unit: 'MS/m', min: 0.01, max: 100 }), num('mur', 1, { min: 1, max: 100000 }), num('current', 100, { unit: 'A', min: 0.001, max: 1e6 }),
      num('radius', 10, { unit: 'mm', min: 0.01, max: 500, show: when('kind', 'wire') }),
      num('width', 60, { unit: 'mm', min: 0.1, max: 1000, show: when('kind', 'bar', 'pair') }), num('height', 10, { unit: 'mm', min: 0.1, max: 1000, show: when('kind', 'bar', 'pair') }),
      num('gap', 10, { unit: 'mm', min: 0.1, max: 1000, show: when('kind', 'pair') }),
    ],
    run(v) {
      const sigma = v.sigma * 1e6, f = v.freq;
      if (v.kind === 'wire') {
        const r = EDDY.roundWire({ a: v.radius / 1000, sigma, f, mur: v.mur, I: v.current }), rows = [row('delta', r.delta * 1000, 'mm'), row('rdc', r.Rdc * 1e6, 'µΩ/m'), row('rac', r.Rac * 1e6, 'µΩ/m'), row('ratio', r.ratio, ''), row('loss', r.Rac * v.current ** 2, 'W/m')];
        if (f > 0) rows.push(row('lint', r.Lint * 1e9, 'nH/m'));
        return { rows, checks: [{ id: 'ratio', got: r.ratio, want: r.exact.ratio, unit: '' }, ...(f > 0 ? [{ id: 'lint', got: r.Lint * 1e9, want: r.exact.Lint * 1e9, unit: 'nH/m' }] : [])], notes: ['rms', 'bessel'],
          plots: [{ kind: 'xy', id: 'profile', x: 'r', y: 'j', series: [{ id: 'j', pts: r.profile.map((p) => [p[0] * 1000, p[1] / 1e6]) }] }] };
      }
      const w = v.width / 1000, h = v.height / 1000, g = v.gap / 1000, I = v.current;
      const list = v.kind === 'bar' ? [{ x: 0, y: 0, w, h, I: [I, 0] }] : [{ x: 0, y: (g + h) / 2, w, h, I: [I, 0] }, { x: 0, y: -(g + h) / 2, w, h, I: [-I, 0] }];
      const r = EDDY.bars({ bars: list, sigma, f, mur: v.mur }), b = r.bars[0], rows = [row('delta', r.delta * 1000, 'mm'), row('rdc', b.Rdc * 1e6, 'µΩ/m'), row('rac', b.Rac * 1e6, 'µΩ/m'), row('ratio', b.ratio, ''), row('loss', r.bars.reduce((s, x) => s + x.loss, 0), 'W/m')];
      if (r.loopL !== null) rows.push(row('loopr', r.loopR * 1e6, 'µΩ/m'), row('loopl', r.loopL * 1e9, 'nH/m'));
      rows.push(row('nodes', r.nodes, '', 0));
      const m = r.mesh, span = Math.max(w, v.kind === 'pair' ? 2 * h + g : h) * 0.75;
      return { rows, checks: f > 0 ? [] : [{ id: 'dc', got: b.ratio, want: 1, unit: '' }], notes: ['rms', 'box'],
        plots: [{ kind: 'heat', id: 'jmap', xs: m.xs, ys: m.ys, cells: cellMeans(m, r.Jtri), scale: 1e-6, unit: 'A/mm²', box: [-span, -span, span, span] }] };
    },
  },
  {
    id: 'cap',
    applies: { kind: { coax: { er: 2.1 }, plates: { w: 20, er: 2.1 }, traces: { w: 3, er: 4.4 } } },
    fields: [
      sel('kind', ['coax', 'plates', 'traces']),
      num('a', 0.5, { unit: 'mm', min: 0.001, max: 1000, show: when('kind', 'coax') }), num('b', 1.75, { unit: 'mm', min: 0.002, max: 5000, show: when('kind', 'coax') }),
      num('w', 20, { unit: 'mm', min: 0.01, max: 5000, show: when('kind', 'plates', 'traces') }), num('d', 2, { unit: 'mm', min: 0.001, max: 1000, show: when('kind', 'plates') }),
      num('er', 2.1, { min: 1, max: 100000 }), num('er2', 0, { min: 0, max: 100000, show: when('kind', 'plates') }), num('split', 0.5, { min: 0.05, max: 0.95, show: when('kind', 'plates') }),
      sel('fringe', ['no', 'yes'], { show: when('kind', 'plates') }),
      num('count', 2, { min: 1, max: 4, step: 1, show: when('kind', 'traces') }), num('t', 0.035, { unit: 'mm', min: 0.001, max: 100, show: when('kind', 'traces') }),
      num('s', 0.3, { unit: 'mm', min: 0.01, max: 1000, show: when('kind', 'traces') }), num('h', 1.6, { unit: 'mm', min: 0.01, max: 1000, show: when('kind', 'traces') }),
    ],
    run(v) {
      const mm = 1e-3, pF = 1e12;
      if (v.kind === 'coax') {
        if (!(v.b > v.a)) return { rows: [], problems: [{ severity: 'error', id: 'coax' }] };
        const r = ES.coaxial({ a: v.a * mm, b: v.b * mm, er: v.er });
        return { rows: [row('c', r.C * pF, 'pF/m'), row('z0', r.Z0, 'Ω'), row('energy', r.energy * 1e12, 'pJ/m'), row('nodes', r.nodes, '', 0)], checks: [{ id: 'c', got: r.C * pF, want: r.exact * pF, unit: 'pF/m' }, { id: 'z0', got: r.Z0, want: r.Z0exact, unit: 'Ω' }], notes: ['perm'] };
      }
      if (v.kind === 'plates') {
        const fr = v.fringe === 'yes', r = ES.parallelPlates({ w: v.w * mm, d: v.d * mm, er1: v.er, er2: v.er2 > 0 ? v.er2 : null, split: v.split, fringe: fr }), m = r.mesh;
        return { rows: [row('c', r.C * pF, 'pF/m'), row('ideal', r.ideal * pF, 'pF/m'), ...(fr ? [row('edge', (r.C / r.ideal - 1) * 100, '%')] : []), row('nodes', r.nodes, '', 0)], checks: fr ? [] : [{ id: 'plates', got: r.C * pF, want: r.ideal * pF, unit: 'pF/m' }], notes: fr ? ['perm', 'fringe'] : ['perm'],
          plots: [{ kind: 'heat', id: 'vmap', xs: m.xs, ys: m.ys, cells: nodeToCell(m, r.V), scale: 1, unit: 'V', box: fr ? [-v.w * mm, -v.w * mm * 0.6, v.w * mm, v.w * mm * 0.6 + v.d * mm] : null }] };
      }
      const r = ES.tracesOverGround({ count: v.count, w: v.w * mm, t: v.t * mm, s: v.s * mm, h: v.h * mm, er: v.er }), n = r.C.length, rows = [], m = r.mesh;
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) rows.push({ label: 'C' + (i + 1) + (j + 1), v: r.C[i][j] * pF, unit: 'pF/m', d: 4 });
      if (n === 1) rows.push(row('z0', r.Z0, 'Ω'), row('epseff', r.epsEff, ''));
      if (n === 2) { const cm = -r.C[0][1], ce = r.C[0][0] - cm; rows.push(row('mutual', cm * pF, 'pF/m'), row('toground', ce * pF, 'pF/m'), row('coupling', cm / r.C[0][0], '')); }
      rows.push(row('asym', r.asym, '', 2), row('nodes', r.nodes, '', 0));
      const total = n * v.w + (n - 1) * v.s, half = Math.max(total * 0.8, 4 * v.h) * mm;
      return { rows, checks: [], notes: ['perm', 'box', 'matrix'], plots: [{ kind: 'heat', id: 'vmap', xs: m.xs, ys: m.ys, cells: nodeToCell(m, r.V), scale: 1, unit: 'V', box: [-half, 0, half, Math.min(half, 6 * v.h * mm)] }] };
    },
  },
  {
    id: 'pm',
    fields: [
      num('d', 50, { unit: 'mm', min: 1, max: 5000 }), num('l', 50, { unit: 'mm', min: 1, max: 5000 }), num('g', 0.8, { unit: 'mm', min: 0.05, max: 50 }), num('lm', 3, { unit: 'mm', min: 0.1, max: 100 }),
      num('poles', 8, { min: 2, max: 200, step: 2 }), num('br', 1.2, { unit: 'T', min: 0.05, max: 1.6 }), num('mur', 1.05, { min: 1, max: 5 }), num('arc', 0.8, { min: 0.1, max: 1 }), num('carter', 1.05, { min: 1, max: 2 }), num('leak', 0.95, { min: 0.3, max: 1 }),
      num('turns', 60, { min: 1, max: 100000, step: 1 }), num('q', 1, { min: 1, max: 12, step: 1 }), num('pitch', 1, { min: 0.3, max: 1 }),
      num('irms', 10, { unit: 'A', min: 0, max: 1e5 }), num('rpm', 3000, { unit: 'rpm', min: 0, max: 1e6 }), num('wire', 1.5, { unit: 'mm²', min: 0.001, max: 10000 }), num('turnlen', 0, { unit: 'mm', min: 0, max: 1e5 }), num('temp', 80, { unit: '°C', min: -50, max: 250 }), num('iron', 15, { unit: 'W', min: 0, max: 1e7 }),
    ],
    run(v) {
      const kw = MACH.windingFactor({ slotsPerPolePhase: v.q, phases: 3, pitch: v.pitch });
      const r = MACH.pmMotor({ D: v.d / 1000, L: v.l / 1000, g: v.g / 1000, lm: v.lm / 1000, poles: v.poles, Br: v.br, mur: v.mur, arc: v.arc, carter: v.carter, leak: v.leak, phases: 3, turns: v.turns, kw: kw.kw, Irms: v.irms, rpm: v.rpm, wireArea: v.wire * 1e-6, meanTurn: v.turnlen > 0 ? v.turnlen / 1000 : 0, tempC: v.temp, ironLoss: v.iron });
      const curve = []; for (let k = 0; k <= 10; k++) curve.push([v.irms * k / 5, r.kt * v.irms * k / 5]);
      return { rows: [row('bg', r.Bg, 'T'), row('b1', r.B1, 'T'), row('pc', r.pc, ''), row('flux', r.flux * 1e3, 'mWb'), row('kw', kw.kw, ''), row('f', r.f, 'Hz'), row('e', r.E, 'V'), row('eline', r.Eline, 'V'), row('ke', r.ke, 'V·s/rad'), row('kt', r.kt, 'N·m/A'),
        row('torque', r.T, 'N·m'), row('loading', r.loading / 1000, 'kA/m'), row('shear', r.shear / 1000, 'kPa'), row('rphase', r.R * 1000, 'mΩ'), row('j', r.J / 1e6, 'A/mm²'), row('pcu', r.Pcu, 'W'), row('pmech', r.Pmech, 'W'), row('eff', r.eff * 100, '%')],
        checks: [{ id: 'sizing', got: r.T, want: r.Tsizing, unit: 'N·m' }], notes: ['sheet', 'sine'], problems: r.problems,
        plots: [{ kind: 'xy', id: 'torque', x: 'i', y: 't', series: [{ id: 't', pts: curve }] }] };
    },
  },
  {
    id: 'im',
    fields: [
      num('v', 460, { unit: 'V', min: 1, max: 1e6 }), num('f', 60, { unit: 'Hz', min: 1, max: 1000 }), num('poles', 4, { min: 2, max: 100, step: 2 }),
      num('r1', 0.641, { unit: 'Ω', min: 0, max: 1e4 }), num('x1', 1.106, { unit: 'Ω', min: 0, max: 1e4 }), num('r2', 0.332, { unit: 'Ω', min: 1e-6, max: 1e4 }), num('x2', 0.464, { unit: 'Ω', min: 0, max: 1e4 }), num('xm', 26.3, { unit: 'Ω', min: 1e-3, max: 1e6 }),
      num('rc', 0, { unit: 'Ω', min: 0, max: 1e7 }), num('rot', 1100, { unit: 'W', min: 0, max: 1e7 }), num('slip', 2.2, { unit: '%', min: 0.01, max: 100 }),
    ],
    run(v) {
      const r = MACH.inductionMotor({ Vline: v.v, f: v.f, poles: v.poles, R1: v.r1, X1: v.x1, R2: v.r2, X2: v.x2, Xm: v.xm, Rc: v.rc, rotLoss: v.rot, slip: v.slip / 100 }), p = r.point;
      // the worked example in Chapman (ch. 6): the 460 V, 25 hp, 60 Hz, four-pole motor at 2.2 % slip
      const book = v.v === 460 && v.f === 60 && v.poles === 4 && v.r1 === 0.641 && v.x1 === 1.106 && v.r2 === 0.332 && v.x2 === 0.464 && v.xm === 26.3 && v.rc === 0 && v.rot === 1100 && v.slip === 2.2;
      return { rows: [row('nsync', r.nsync, 'rpm'), row('rpm', p.rpm, 'rpm'), row('i1', p.I1, 'A'), row('pf', p.pf, ''), row('pin', p.Pin, 'W'), row('pscl', p.Pscl, 'W'), row('pag', p.Pag, 'W'), row('prcl', p.Prcl, 'W'), row('pconv', p.Pconv, 'W'), row('pout', p.Pout, 'W'),
        row('tind', p.tauInd, 'N·m'), row('tload', p.tauLoad, 'N·m'), row('eff', p.eff * 100, '%'), row('smax', r.sMax * 100, '%'), row('tmax', r.tauMax, 'N·m'), row('tstart', r.tauStart, 'N·m'), row('istart', r.Istart, 'A')],
        checks: book ? [{ id: 'i1', got: p.I1, want: 18.88, unit: 'A' }, { id: 'pf', got: p.pf, want: 0.833, unit: '' }, { id: 'tind', got: p.tauInd, want: 62.8, unit: 'N·m' }, { id: 'eff', got: p.eff * 100, want: 83.7, unit: '%' }] : [],
        notes: book ? ['circuit', 'book'] : ['circuit'], plots: [{ kind: 'xy', id: 'curve', x: 'rpm', y: 't', series: [{ id: 't', pts: r.curve.map((c) => [c.rpm, c.tau]) }] }] };
    },
  },
  {
    id: 'tx',
    applies: { mode: { tests: { s: 20000, vp: 8000, vs: 240 }, sizing: { s: 1000, vp: 230, vs: 24, ac: 20, wa: 40, mlt: 250, mass: 12 } } },
    fields: [
      sel('mode', ['tests', 'sizing']), num('s', 20000, { unit: 'VA', min: 0.1, max: 1e9 }), num('vp', 8000, { unit: 'V', min: 0.1, max: 1e6 }), num('vs', 240, { unit: 'V', min: 0.1, max: 1e6 }),
      num('voc', 8000, { unit: 'V', min: 0.01, max: 1e6, show: when('mode', 'tests') }), num('ioc', 0.214, { unit: 'A', min: 1e-6, max: 1e6, show: when('mode', 'tests') }), num('poc', 400, { unit: 'W', min: 0, max: 1e9, show: when('mode', 'tests') }), sel('ocside', ['primary', 'secondary'], { show: when('mode', 'tests') }),
      num('vsc', 489, { unit: 'V', min: 0.01, max: 1e6, show: when('mode', 'tests') }), num('isc', 2.5, { unit: 'A', min: 1e-6, max: 1e6, show: when('mode', 'tests') }), num('psc', 240, { unit: 'W', min: 0, max: 1e9, show: when('mode', 'tests') }), sel('scside', ['primary', 'secondary'], { show: when('mode', 'tests') }),
      num('load', 100, { unit: '%', min: 1, max: 200, show: when('mode', 'tests') }), num('pf', 0.8, { min: 0, max: 1, show: when('mode', 'tests') }), sel('lead', ['lagging', 'leading'], { show: when('mode', 'tests') }),
      num('f', 50, { unit: 'Hz', min: 1, max: 1e6, show: when('mode', 'sizing') }), num('bmax', 1.2, { unit: 'T', min: 0.01, max: 2.2, show: when('mode', 'sizing') }), num('j', 3, { unit: 'A/mm²', min: 0.1, max: 30, show: when('mode', 'sizing') }), num('ku', 0.35, { min: 0.05, max: 0.9, show: when('mode', 'sizing') }),
      num('ac', 60, { unit: 'cm²', min: 0.001, max: 1e5, show: when('mode', 'sizing') }), num('wa', 90, { unit: 'cm²', min: 0.001, max: 1e5, show: when('mode', 'sizing') }), num('mlt', 420, { unit: 'mm', min: 1, max: 1e5, show: when('mode', 'sizing') }),
      num('mass', 95, { unit: 'kg', min: 0, max: 1e6, show: when('mode', 'sizing') }), num('wkg', 1.5, { unit: 'W/kg', min: 0, max: 100, show: when('mode', 'sizing') }), num('temp', 75, { unit: '°C', min: -50, max: 250, show: when('mode', 'sizing') }),
    ],
    run(v) {
      if (v.mode === 'tests') {
        const r = MACH.transformerTests({ S: v.s, Vp: v.vp, Vs: v.vs, Voc: v.voc, Ioc: v.ioc, Poc: v.poc, ocSide: v.ocside, Vsc: v.vsc, Isc: v.isc, Psc: v.psc, scSide: v.scside, load: v.load / 100, pf: v.pf, leading: v.lead === 'leading' });
        const book = v.vp === 8000 && v.vs === 240 && v.voc === 8000 && v.ioc === 0.214 && v.poc === 400 && v.vsc === 489 && v.isc === 2.5 && v.psc === 240 && v.ocside === 'primary' && v.scside === 'primary';
        const pts = []; for (let k = 1; k <= 24; k++) { const x = k / 20, q = MACH.transformerTests({ S: v.s, Vp: v.vp, Vs: v.vs, Voc: v.voc, Ioc: v.ioc, Poc: v.poc, ocSide: v.ocside, Vsc: v.vsc, Isc: v.isc, Psc: v.psc, scSide: v.scside, load: x, pf: v.pf, leading: v.lead === 'leading' }); pts.push([x * 100, q.eff * 100]); }
        return { rows: [row('a', r.a, ''), row('rc', r.Rc / 1000, 'kΩ'), row('xm', r.Xm / 1000, 'kΩ'), row('req', r.Req, 'Ω'), row('xeq', r.Xeq, 'Ω'), row('z', r.zPercent, '%'), row('is', r.Is, 'A'), row('reg', r.regulation * 100, '%'), row('pcu', r.Pcu, 'W'), row('pcore', r.Pcore, 'W'), row('eff', r.eff * 100, '%')],
          checks: book ? [{ id: 'rc', got: r.Rc / 1000, want: 159, unit: 'kΩ' }, { id: 'xm', got: r.Xm / 1000, want: 38.4, unit: 'kΩ' }, { id: 'req', got: r.Req, want: 38.4, unit: 'Ω' }, { id: 'xeq', got: r.Xeq, want: 192, unit: 'Ω' }] : [], notes: ['tests'],
          plots: [{ kind: 'xy', id: 'effcurve', x: 'load', y: 'eff', series: [{ id: 'eff', pts }] }] };
      }
      const r = MACH.transformerSizing({ S: v.s, Vp: v.vp, Vs: v.vs, f: v.f, Bmax: v.bmax, J: v.j * 1e6, ku: v.ku, Ac: v.ac * 1e-4, Wa: v.wa * 1e-4, mlt: v.mlt / 1000, coreMass: v.mass, coreLossPerKg: v.wkg, tempC: v.temp });
      return { rows: [row('tpv', r.turnsPerVolt, '1/V'), row('np', r.Np, '', 0), row('ns', r.Ns, '', 0), row('bact', r.Bactual, 'T'), row('ip', r.Ip, 'A'), row('is', r.Is, 'A'), row('dp', r.dp * 1000, 'mm'), row('ds', r.ds * 1000, 'mm'), row('rp', r.Rp, 'Ω'), row('rs', r.Rs * 1000, 'mΩ'),
        row('pcu', r.Pcu, 'W'), row('pcore', r.Pcore, 'W'), row('eff', r.eff * 100, '%'), row('regr', r.regulationR * 100, '%'), row('apneed', r.apNeed * 1e8, 'cm⁴'), row('aphave', r.apHave * 1e8, 'cm⁴'), row('fill', r.fill, '')],
        checks: [{ id: 'emf', got: 4.44 * v.f * r.Np * r.Bactual * v.ac * 1e-4, want: v.vp, unit: 'V' }], notes: ['sizing'], problems: r.problems };
    },
  },
  {
    id: 'cool',
    applies: { mode: { enclosure: { w: 300, h: 400 }, board: { w: 160, h: 100 } } },
    fields: [
      sel('mode', ['enclosure', 'board']), num('ambient', 25, { unit: '°C', min: -60, max: 120 }),
      num('w', 300, { unit: 'mm', min: 5, max: 5000 }), num('h', 400, { unit: 'mm', min: 5, max: 5000 }), num('d', 200, { unit: 'mm', min: 5, max: 5000, show: when('mode', 'enclosure') }),
      num('power', 60, { unit: 'W', min: 0, max: 1e5, show: when('mode', 'enclosure') }), num('emis', 0.85, { min: 0, max: 1 }),
      num('wallk', 50, { unit: 'W/m·K', min: 0, max: 500, show: when('mode', 'enclosure') }), num('wallt', 1.5, { unit: 'mm', min: 0, max: 100, show: when('mode', 'enclosure') }), sel('bottom', ['covered', 'free'], { show: when('mode', 'enclosure') }),
      num('flow', 0, { unit: 'm³/h', min: 0, max: 1e5, show: when('mode', 'enclosure') }),
      sel('orient', ['vertical', 'horizontal'], { show: when('mode', 'board') }), num('speed', 0, { unit: 'm/s', min: 0, max: 50, show: when('mode', 'board') }), num('extra', 1, { unit: 'W', min: 0, max: 1e4, show: when('mode', 'board') }),
      { key: 'parts', type: 'table', def: 'Regulator, 2, 3, 8, 0\nProcessor, 3, 0.5, 6, 20\nDriver, 1.2, 15, 25, 0', show: when('mode', 'board') },
    ],
    run(v) {
      if (v.mode === 'enclosure') {
        const r = TH.enclosure({ w: v.w / 1000, h: v.h / 1000, d: v.d / 1000, power: v.power, ambient: v.ambient, emissivity: v.emis, wallK: v.wallk, wallT: v.wallt / 1000, bottom: v.bottom, flow: v.flow / 3600 });
        const pts = []; for (let k = 0; k <= 8; k++) { const q = v.power * k / 4; pts.push([q, q ? TH.enclosure({ w: v.w / 1000, h: v.h / 1000, d: v.d / 1000, power: q, ambient: v.ambient, emissivity: v.emis, wallK: v.wallk, wallT: v.wallt / 1000, bottom: v.bottom, flow: v.flow / 3600 }).riseAir : 0]); }
        return { rows: [row('air', r.airC, '°C'), row('wall', r.wallC, '°C'), row('riseair', r.riseAir, 'K'), row('area', r.area, 'm²'), row('hout', r.hOut, 'W/m²·K'), row('qconv', r.qConv, 'W'), row('qrad', r.qRad, 'W'), row('qfan', r.qFan, 'W')],
          checks: [{ id: 'balance', got: r.qFan + r.qWall, want: v.power, unit: 'W' }], notes: ['lumped', v.flow > 0 ? 'mixed' : 'sealed'], plots: [{ kind: 'xy', id: 'rise', x: 'power', y: 'rise', series: [{ id: 'rise', pts }] }] };
      }
      const parts = parseTable(v.parts, ['name', 'power', 'jc', 'cb', 'ca']), r = TH.board({ w: v.w / 1000, h: v.h / 1000, orientation: v.orient, speed: v.speed, ambient: v.ambient, emissivity: v.emis, extra: v.extra, parts });
      return { rows: [row('board', r.boardC, '°C'), row('riseboard', r.rise, 'K'), row('total', r.total, 'W'), row('hconv', r.hConv, 'W/m²·K'), row('hrad', r.hRad, 'W/m²·K'), ...r.parts.map((p) => ({ label: p.name, v: p.junctionC, unit: '°C', d: 4, suffix: 'junction' }))],
        checks: [{ id: 'balance', got: r.g * r.rise + parts.reduce((s, p, k) => s + (p.ca > 0 ? (r.parts[k].caseC - v.ambient) / p.ca : 0), 0), want: r.total, unit: 'W' }], notes: ['lumped', 'boardone'] };
    },
  },
  {
    id: 'fdtd',
    applies: { mode: { cavity: { a: 300, b: 200, d: 250 }, dipole: { freq: 1 } } },
    fields: [
      sel('mode', ['cavity', 'dipole']),
      num('a', 300, { unit: 'mm', min: 20, max: 2000, show: when('mode', 'cavity') }), num('b', 200, { unit: 'mm', min: 20, max: 2000, show: when('mode', 'cavity') }), num('d', 250, { unit: 'mm', min: 20, max: 2000, show: when('mode', 'cavity') }),
      num('cell', 12.5, { unit: 'mm', min: 2, max: 100, show: when('mode', 'cavity') }), num('fc', 0.9, { unit: 'GHz', min: 0.01, max: 100, show: when('mode', 'cavity') }),
      num('freq', 1, { unit: 'GHz', min: 0.01, max: 100, show: when('mode', 'dipole') }), num('perlambda', 20, { min: 10, max: 40, show: when('mode', 'dipole') }), num('cells', 32, { min: 24, max: 48, step: 2, show: when('mode', 'dipole') }),
    ],
    run(v) {
      const t0 = Date.now();
      if (v.mode === 'cavity') {
        const dx = v.cell / 1000, nx = Math.round(v.a / v.cell), ny = Math.round(v.b / v.cell), nz = Math.round(v.d / v.cell);
        if (nx * ny * nz > 120000 || Math.min(nx, ny, nz) < 4) return { rows: [], problems: [{ severity: 'error', id: 'cells' }] };
        const a = nx * dx, b = ny * dx, d = nz * dx, g = new FD.Fdtd3D({ nx, ny, nz, dx }), f0 = v.fc * 1e9, tau = 2 / (Math.PI * f0), steps = Math.min(8000, Math.round(40 / f0 / g.dt * 1.0 + 3000));
        g.addSource({ comp: 'z', at: [a * 0.23, b * 0.25, d * 0.44], wave: FD.modulatedPulse({ f0, tau, t0: 4 * tau }) });
        const pr = g.addProbe({ comp: 'z', at: [a * 0.67, b * 0.65, d * 0.36] }), pry = g.addProbe({ comp: 'y', at: [a * 0.31, b * 0.5, d * 0.3] });
        g.run(steps);
        const sp = FD.spectrum(pr.series, g.dt, 0.3 * f0, 2 * f0, 1400), py = FD.spectrum(pry.series, g.dt, 0.3 * f0, 2 * f0, 1400);
        const peaks = FD.findPeaks({ f: sp.f, mag: Float64Array.from(sp.mag, (m, k) => Math.max(m, py.mag[k] * 1)) }, { min: 0.06, count: 6 }), exact = FD.cavityFrequencies({ a, b, d, count: 14 });
        const rows = [row('cells', nx * ny * nz, '', 0), row('steps', steps, '', 0), row('dt', g.dt * 1e12, 'ps')], checks = [];
        peaks.forEach((p, k) => { const m = exact.reduce((best, e) => (Math.abs(e.f / p.f - 1) < Math.abs(best.f / p.f - 1) ? e : best), exact[0]); if (Math.abs(m.f / p.f - 1) < 0.04 && k < 6) { rows.push({ label: 'TM/TE ' + m.m + m.n + m.p, suffix: 'mode', v: p.f / 1e9, unit: 'GHz', d: 5 }); checks.push({ id: 'mode', got: p.f / 1e9, want: m.f / 1e9, unit: 'GHz' }); } });
        rows.push(row('seconds', (Date.now() - t0) / 1000, 's', 3));
        return { rows, checks: checks.slice(0, 4), notes: ['yee', 'cavity'], plots: [{ kind: 'xy', id: 'spec', x: 'ghz', y: 'rel', series: [{ id: 'spec', pts: Array.from(sp.f, (f, k) => [f / 1e9, sp.mag[k] / Math.max(...sp.mag)]) }] }] };
      }
      const f = v.freq * 1e9, lam = FD.C0 / f, dx = lam / v.perlambda, n = v.cells, pml = 8, c = n * dx / 2, steps = 420;
      if (n * dx < 6 * lam / 6 || n - 2 * pml < 12) return { rows: [], problems: [{ severity: 'error', id: 'cells' }] };
      const g = new FD.Fdtd3D({ nx: n, ny: n, nz: n, dx, pml: { cells: pml, faces: 'xXyYzZ' } }), tau = 0.5 / f;
      g.addSource({ comp: 'z', at: [c, c, c], wave: FD.modulatedPulse({ f0: f, tau, t0: 4 * tau }) });
      const bm = Math.max(3, Math.floor((n / 2 - pml - 1))) * dx * 0.75, m = g.addPowerBox({ box: [c - bm, c - bm, c - bm, c + bm, c + bm, c + bm], freqs: [f] });
      g.run(steps);
      const P = m.power(0), want = 40 * Math.PI ** 2 * (dx / lam) ** 2, rrad = 2 * P;
      return { rows: [row('prad', P, 'W/A²'), row('rrad', rrad, 'Ω'), row('want', want, 'W/A²'), row('dxcell', dx * 1000, 'mm'), row('cells', n ** 3, '', 0), row('seconds', (Date.now() - t0) / 1000, 's', 3)],
        checks: [{ id: 'prad', got: P, want, unit: 'W/A²' }], notes: ['yee', 'dipole'] };
    },
  },
  {
    id: 'enclosure',
    applies: { mode: {} },
    fields: [
      num('a', 100, { unit: 'mm', min: 30, max: 300 }), num('b', 80, { unit: 'mm', min: 30, max: 300 }), num('c', 50, { unit: 'mm', min: 20, max: 200 }),
      num('slot', 40, { unit: 'mm', min: 0, max: 280 }), num('slotz', 50, { unit: '%', min: 10, max: 90 }), num('cell', 5, { unit: 'mm', min: 2.5, max: 20 }),
      num('fmax', 1.2, { unit: 'GHz', min: 0.1, max: 6 }), num('steps', 1200, { min: 600, max: 4000, step: 100 }),
    ],
    run(v) {
      const t0 = Date.now(), fm = v.fmax * 1e9, freqs = [0.25, 0.4, 0.55, 0.7, 0.85, 1].map((x) => x * fm);
      if (Math.round(v.a / v.cell) * Math.round(v.b / v.cell) * Math.round(v.c / v.cell) > 40000) return { rows: [], problems: [{ severity: 'error', id: 'cells' }] };
      if (v.slot > Math.max(v.b, v.c) - v.cell) return { rows: [], problems: [{ severity: 'error', id: 'slotlong' }] };
      const r = ENC.shielding({ a: v.a / 1000, b: v.b / 1000, c: v.c / 1000, dx: v.cell / 1000, slotLen: v.slot / 1000, slotZ: v.slotz / 100, srcLen: 2, freqs, steps: v.steps });
      const cap = (x) => Math.min(200, x), rows = [row('tm110', r.tm110 / 1e9, 'GHz', 4), row('cells', r.cells[0] * r.cells[1] * r.cells[2], '', 0)];
      for (const x of r.rows) rows.push({ label: (x.f / 1e9).toFixed(2) + ' GHz', suffix: 'seat', v: cap(x.se), unit: 'dB', d: 4 });
      const mid = r.rows[Math.floor(r.rows.length / 2)];
      // i18n-ignore: unit symbols (millivolts per metre per amp; volts or amps by waveform)
      rows.push(row('efree', 1e3 * mid.free, 'mV/m per A'), row('ebox', 1e3 * mid.box, 'mV/m per A'), row('seconds', (Date.now() - t0) / 1000, 's', 3));
      const probs = []; if (r.rows.some((x) => x.se < 0)) probs.push({ severity: 'warning', id: 'amplified' }); if (r.peaks.length === 0) probs.push({ severity: 'warning', id: 'nopeak' });
      return { rows, checks: [], problems: probs, notes: ['near', 'recip', 'thin'],
        plots: [{ kind: 'xy', id: 'se', x: 'ghz', y: 'db', series: [{ id: 'se', pts: r.rows.map((x) => [x.f / 1e9, cap(x.se)]) }, ...(r.slotCells > 0 ? [{ id: 'rule', dash: true, pts: r.rows.map((x) => [x.f / 1e9, x.rule]) }] : [])] }] };
    },
  },
  {
    id: 'surge',
    applies: { wave: { voltage12: { peak: 1000 }, current820: { peak: 3000 }, current10350: { peak: 100000 }, esd: { peak: 8000 } } },
    fields: [
      // i18n-ignore: unit symbols (millivolts per metre per amp; volts or amps by waveform)
      sel('wave', SRG.PRESETS.map((p) => p.id)), num('peak', 1000, { unit: 'V, A, or ESD V', min: 1, max: 1e7 }),
      num('l', 1, { unit: 'm', min: 0.001, max: 1000 }), num('d', 20, { unit: 'mm', min: 0.1, max: 10000 }), num('w', 30, { unit: 'mm', min: 0.1, max: 10000 }),
      num('vc', 12, { unit: 'V', min: 0, max: 1e5 }), num('rd', 0.3, { unit: 'Ω', min: 0, max: 1e4 }),
    ],
    run(v) {
      const esd = v.wave === 'esd', w = SRG.waveform(v.wave, v.peak, esd ? v.peak / 1000 : 0), i = SRG.integrals(w.f, w.span, 20000), loop = { l: v.l, d: v.d / 1000, w: v.w / 1000 };
      const M = SRG.mutualLoopWire(loop), cl = SRG.clamp({ vc: v.vc, rd: v.rd }, w.f, w.span), pre = SRG.PRESETS.find((p) => p.id === v.wave), u = esd || pre.unit === 'A' ? 'A' : 'V';
      const rows = [row('peak', w.peak, u), row('front', (esd ? w.measured.tr * 1e9 : w.measured.front * 1e6), esd ? 'ns' : 'µs'), ...(esd ? [] : [row('half', w.measured.half * 1e6, 'µs')]), row('didt', i.didt / 1e6, u === 'A' ? 'A/µs' : 'V/µs')];
      if (u === 'A') rows.push(row('charge', i.charge * 1e3, 'mC', 5), row('action', i.action, 'A²·s', 5), row('mloop', M * 1e9, 'nH'), row('vind', M * i.didt, 'V'), row('vclamp', cl.vpeak, 'V'), row('eclamp', cl.energy, 'J', 5));
      const checks = [];
      if (esd) checks.push({ id: 'ipk', got: w.measured.pk / (v.peak / 1000), want: SRG.ESD_TARGET.ipk, unit: 'A/kV' }, { id: 'tr', got: w.measured.tr * 1e9, want: SRG.ESD_TARGET.tr * 1e9, unit: 'ns' }, { id: 'i30', got: w.measured.i30 / (v.peak / 1000), want: SRG.ESD_TARGET.i30, unit: 'A/kV' }, { id: 'i60', got: w.measured.i60 / (v.peak / 1000), want: SRG.ESD_TARGET.i60, unit: 'A/kV' });
      else checks.push({ id: 'front', got: w.measured.front * 1e6, want: w.front * 1e6, unit: 'µs' }, { id: 'half', got: w.measured.half * 1e6, want: w.half * 1e6, unit: 'µs' });
      const N = 240, sc = esd ? 1e9 : 1e6, pts = Array.from({ length: N + 1 }, (_, k) => { const t = w.span * k / N; return [t * sc, w.f(t)]; });
      return { rows, checks, notes: ['marked', esd ? 'esdfit' : 'dexp', 'loop'], problems: [{ severity: 'warning', id: 'unchecked' }],
        plots: [{ kind: 'xy', id: esd ? 'wave_esd' : 'wave', x: esd ? 'ns' : 'us', y: u === 'A' ? 'amp' : 'volt', series: [{ id: 'wave', pts }] }] };
    },
  },
  {
    id: 'motor3d',
    applies: { poles: {} },
    fields: [
      num('poles', 8, { min: 2, max: 24, step: 2 }), num('rpm', 1500, { unit: 'rpm', min: 1, max: 100000 }), num('rr', 40, { unit: 'mm', min: 5, max: 500 }),
      num('ma', 15, { unit: 'mm', min: 1, max: 200 }), num('mb', 20, { unit: 'mm', min: 1, max: 300 }), num('ml', 5, { unit: 'mm', min: 1, max: 100 }), num('br', 1.2, { unit: 'T', min: 0.1, max: 1.6 }),
      num('cr', 50, { unit: 'mm', min: 6, max: 600 }), num('cw', 15, { unit: 'mm', min: 1, max: 300 }), num('ch', 20, { unit: 'mm', min: 1, max: 300 }), num('turns', 100, { min: 1, max: 100000, step: 1 }),
    ],
    run(v) {
      const rotor = { poles: v.poles, radius: v.rr / 1000, a: v.ma / 1000, b: v.mb / 1000, len: v.ml / 1000, br: v.br }, coil = { radius: v.cr / 1000, width: v.cw / 1000, height: v.ch / 1000, turns: v.turns };
      if (coil.radius <= rotor.radius + rotor.len / 2 + 1e-3) return { rows: [], problems: [{ severity: 'error', id: 'coilinside' }] };
      const t0 = Date.now(), sw = M3.sweep(rotor, coil, { samples: 36, panels: 3 }), e = M3.backEmf(sw, v.rpm), lamPk = Math.max(...sw.lambda.map(Math.abs));
      const z = 0.005, one = M3.magnetField({ c: [0, 0, 0], n: [0, 0, 1], t: [1, 0, 0], a: v.ma / 1000, b: v.mb / 1000, len: v.ml / 1000, br: v.br }, [0, 0, v.ml / 2000 + z], 8)[2], want = M3.magnetAxisClosedForm({ a: v.ma / 1000, b: v.mb / 1000, len: v.ml / 1000, br: v.br, z });
      const rows = [row('lampk', lamPk * 1e3, 'mWb·turn'), row('epk', e.peak, 'V'), row('erms', e.rms, 'V'), row('felec', e.freq, 'Hz'), row('thd', e.thd * 100, '%'), row('h3', e.harm[2] / e.harm[0] * 100, '%'), row('h5', e.harm[4] / e.harm[0] * 100, '%'), row('bface', one * 1e3, 'mT'), row('seconds', (Date.now() - t0) / 1000, 's', 3)];
      const deg = sw.thetas.map((x) => x * 180 / Math.PI);
      return { rows, checks: [{ id: 'axis', got: one, want, unit: 'T' }], notes: ['noiron', 'blocks'],
        plots: [{ kind: 'xy', id: 'lambda', x: 'deg', y: 'mwb', series: [{ id: 'lambda', pts: sw.lambda.map((l, k) => [deg[k], l * 1e3]) }] }, { kind: 'xy', id: 'emf', x: 'deg', y: 'volt', series: [{ id: 'emf', pts: e.e.map((x, k) => [deg[k], x]) }] }] };
    },
  },
  {
    id: 'generator',
    applies: { mode: { given: {}, tests: {} } },
    fields: [
      sel('mode', ['given', 'tests']), num('s', 500, { unit: 'kVA', min: 1, max: 1e6 }), num('vl', 480, { unit: 'V', min: 10, max: 1e5 }), num('f', 60, { unit: 'Hz', min: 10, max: 400 }), num('poles', 4, { min: 2, max: 120, step: 2 }), sel('conn', ['wye', 'delta']),
      num('ra', 0.01, { unit: 'Ω', min: 0, max: 100 }), num('xs', 0.15, { unit: 'Ω', min: 0.001, max: 1000, show: when('mode', 'given') }),
      num('voc', 480, { unit: 'V', min: 1, max: 1e5, show: when('mode', 'tests') }), num('isc', 700, { unit: 'A', min: 0.01, max: 1e6, show: when('mode', 'tests') }),
      num('load', 100, { unit: '%', min: 1, max: 150 }), num('pf', 0.8, { min: 0, max: 1 }), sel('lead', ['lagging', 'leading']),
      num('pfw', 5, { unit: 'kW', min: 0, max: 1e4 }), num('pcore', 4, { unit: 'kW', min: 0, max: 1e4 }), num('pfield', 3, { unit: 'kW', min: 0, max: 1e4 }),
    ],
    run(v) {
      const wye = v.conn === 'wye', vph = (wye ? 1 / Math.sqrt(3) : 1);
      let xs = v.xs; if (v.mode === 'tests') xs = GEN.xsFromTests({ vocPhase: vph * v.voc, isc: v.isc, ra: v.ra }).xs;
      if (!(xs > 0)) return { rows: [], problems: [{ severity: 'error', id: 'xs' }] };
      const o = { s: v.s * 1000, vl: v.vl, f: v.f, poles: v.poles, wye, ra: v.ra, xs, load: v.load / 100, pf: v.pf, leading: v.lead === 'leading', pfw: v.pfw * 1000, pcore: v.pcore * 1000, pfield: v.pfield * 1000 }, r = GEN.operate(o);
      const rows = [row('xs', xs, 'Ω'), row('iph', r.I, 'A'), row('eph', r.Eabs, 'V'), row('delta', r.deltaDeg, '°'), row('reg', r.regulation * 100, '%'), row('ocv', r.ocLine, 'V'), row('pout', r.Pout / 1000, 'kW'), row('pcu', r.Pcu / 1000, 'kW'), row('loss', r.losses / 1000, 'kW'), row('pin', r.Pin / 1000, 'kW'), row('eff', r.eff * 100, '%'), row('nsync', r.nsync, 'rpm', 5), row('torque', r.torque, 'N·m'), row('pmax', r.Pmax / 1000, 'kW'), row('isc', r.isc, 'A')];
      let best = 0; for (let k = 1; k <= 3600; k++) { const dl = Math.PI * k / 3600, zm = Math.hypot(o.ra, o.xs), th = Math.atan2(o.xs, o.ra), vp = r.vphase; best = Math.max(best, 3 * (vp * r.Eabs * Math.cos(th - dl) - vp * vp * Math.cos(th)) / zm); }
      const Zs = { re: o.ra, im: o.xs }, phi = Math.acos(o.pf) * (o.leading ? 1 : -1), Ip = { re: r.I * Math.cos(phi), im: r.I * Math.sin(phi) }, E = { re: r.vphase + Zs.re * Ip.re - Zs.im * Ip.im, im: Zs.re * Ip.im + Zs.im * Ip.re };
      const curve = GEN.externalCurve(o, r.Eabs).map(([i, vt]) => [i * 100, vt * (wye ? Math.sqrt(3) : 1)]), eff = []; for (let k = 1; k <= 24; k++) { const q = GEN.operate({ ...o, load: k / 20 }); eff.push([k * 5, q.eff * 100]); }
      return { rows, checks: [{ id: 'pmax', got: r.Pmax, want: best, unit: 'W' }, { id: 'vback', got: Math.hypot(E.re - Zs.re * Ip.re + Zs.im * Ip.im, E.im - Zs.re * Ip.im - Zs.im * Ip.re), want: r.vphase, unit: 'V' }], notes: ['cyl', 'sheet'],
        plots: [{ kind: 'xy', id: 'ext', x: 'pct', y: 'vline', series: [{ id: 'ext', pts: curve }] }, { kind: 'xy', id: 'effc', x: 'pct', y: 'effp', series: [{ id: 'effc', pts: eff }] }] };
    },
  },
  {
    id: 'compare',
    applies: { logx: {} },
    fields: [
      { key: 'measured', type: 'table', def: '100, -42.0\n200, -38.5\n400, -33.1\n800, -26.0\n1600, -19.8' }, { key: 'calc', type: 'table', def: '50, -48\n100, -43\n200, -37.5\n400, -32\n800, -26.5\n1600, -20\n3200, -14' },
      num('tol', 3, { min: 0.0001, max: 1e6 }), sel('logx', ['linear', 'log']),
    ],
    run(v) {
      const m = GEN.parsePairs(v.measured), c = GEN.parsePairs(v.calc);
      if (m.length < 2 || c.length < 2) return { rows: [], problems: [{ severity: 'error', id: 'tables' }] };
      const r = GEN.compare(m, c, { tol: v.tol, logx: v.logx === 'log' });
      if (!r.n) return { rows: [], problems: [{ severity: 'error', id: 'norange' }] };
      return { rows: [row('n', r.n, '', 0), row('bias', r.bias, ''), row('rms', r.rms, ''), row('max', r.max, ''), row('corr', r.corr ?? 0, ''), row('within', r.within * 100, '%')], checks: [], notes: ['hand', 'interp'],
        plots: [{ kind: 'xy', id: 'cmp', x: 'x', y: 'y', series: [{ id: 'meas', pts: r.points.map((p) => [p.x, p.meas]) }, { id: 'calc', dash: true, pts: r.points.map((p) => [p.x, p.calc]) }] }] };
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
