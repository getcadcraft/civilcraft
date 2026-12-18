/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rc-prestress.js — a check of a simply supported, pretensioned beam under uniform load to ACI 318-19 (SI): the strand stress at
 * jacking, the concrete stresses at transfer and in service, the class (U, T or C), the bending strength, the least strength and
 * the transfer and development lengths. DOM-free; imports rc-aci318.js only. An aid until an engineer has reviewed it: every row
 * names its clause, and what is not built says "not-checked", never a number. The clause numbers and limits are from the SI
 * edition and have not been compared with a printed copy or a published worked example.
 *
 * Units: N, mm, MPa; line loads in kN/m (= N/mm), unit weight in kN/m³; moments in the rows in kN·m. Tension positive.
 *
 *   cleanPrestress(x) → figures | null   every figure clamped; null when absent
 *     { section: { kind: 'rect' | 'typed', b, h, A, I, yb, bw, hf },   yb = centroid above the bottom; b = width of the compression face
 *       strand: { Aps, fpu, type: 'low' | 'relieved' | 'bar', fpi, eMid, eEnd, db },   e below the centroid positive;
 *                 fpi null = 0.75 fpu, eEnd null = eMid (they follow until typed)
 *       losses: { atTransfer, total },   percent of the jacking stress, typed by the person
 *       concrete: { fci, fc, lambda, weight }, L (span, mm), loads: { selfWeight (null = from A and weight), wSd, wL } }
 *   prestressCheck(p) → { ok, rows: [{ id, clause, value, limit, op, unit, state: 'ok' | 'fail' | 'look' | 'not-checked', why, vars }], klass, figures }
 *   prestressProblems(res, { t }) → [problem]      (the shared shape, as slabProblems)
 *   prestressTable(res, t) → report table          (the shape of concreteTables)
 */
import { beta1, phiAxialFlexure, EDITION } from './rc-aci318.js';

export const STRAND_TYPES = ['low', 'relieved', 'bar'];
const FPY = { low: 0.90, relieved: 0.85, bar: 0.80 };        // fpy / fpu
const GAMMA_P = { low: 0.28, relieved: 0.40, bar: 0.55 };    // Table 20.3.2.3.1

const isNum = (x) => { const v = typeof x === 'string' && x.trim() !== '' ? Number(x) : x; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
/** the number held inside [lo, hi]; the default when it is not a number at all */
const c = (x, d, lo, hi) => Math.min(hi, Math.max(lo, isNum(x) ?? d));
const obj = (x) => (x && typeof x === 'object' ? x : {});

export function cleanPrestress(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const s = obj(x.section), st = obj(x.strand), lo = obj(x.losses), co = obj(x.concrete), ld = obj(x.loads);
  const kind = s.kind === 'typed' ? 'typed' : 'rect';
  const b = c(s.b, 300, 50, 10000), h = c(s.h, 600, 100, 5000);
  const section = kind === 'rect'
    ? { kind, b, h, A: b * h, I: b * h ** 3 / 12, yb: h / 2, bw: b, hf: 0 }
    : { kind, b, h, A: c(s.A, b * h, 1000, 1e8), I: c(s.I, b * h ** 3 / 12, 1e6, 1e14), yb: c(s.yb, h / 2, 0.05 * h, 0.95 * h), bw: c(s.bw, b, 20, b), hf: c(s.hf, 0, 0, h) };
  const fpu = c(st.fpu, 1860, 1000, 2100);
  const eLo = -(h - section.yb), eHi = section.yb;                              // the strand stays inside the section
  const strand = {
    Aps: c(st.Aps, 592.2, 10, 100000), fpu, type: STRAND_TYPES.includes(st.type) ? st.type : 'low',
    fpi: isNum(st.fpi) === null ? null : c(st.fpi, 0, 100, fpu),
    eMid: c(st.eMid, Math.min(200, eHi), eLo, eHi),
    eEnd: isNum(st.eEnd) === null ? null : c(st.eEnd, 0, eLo, eHi),
    db: c(st.db, 12.7, 5, 50),
  };
  const atTransfer = c(lo.atTransfer, 8, 0, 30);
  return {
    section, strand,
    losses: { atTransfer, total: c(lo.total, 20, atTransfer, 50) },
    concrete: { fci: c(co.fci, 30, 10, 100), fc: c(co.fc, 40, 17, 120), lambda: c(co.lambda, 1, 0.75, 1), weight: c(co.weight, 24, 10, 30) },
    L: c(x.L, 10000, 1000, 100000),
    loads: { selfWeight: isNum(ld.selfWeight) === null ? null : c(ld.selfWeight, 0, 0, 1000), wSd: c(ld.wSd, 0, 0, 1000), wL: c(ld.wL, 0, 0, 1000) },
  };
}

const CL = (n) => EDITION + ' ' + n;
const EPS = 1e-9;

export function prestressCheck(input) {
  const p = cleanPrestress(input);
  if (!p) return { ok: false, error: 'no-figures', rows: [] };
  const { section: sec, strand, losses, concrete: co, loads, L } = p;
  const { A, I, yb, h } = sec;
  const fpu = strand.fpu, fpi = strand.fpi ?? 0.75 * fpu, eMid = strand.eMid, eEnd = strand.eEnd ?? strand.eMid;
  const St = I / (h - yb), Sb = I / yb;
  const rows = [];
  const row = (id, clause, value, limit, unit, state, extra = {}) => rows.push({ id, clause: CL(clause), value, limit, op: '<=', unit, state, why: null, vars: {}, ...extra });

  // strand stress at jacking
  const fpy = FPY[strand.type] * fpu, fpiMax = Math.min(0.94 * fpy, 0.80 * fpu);
  row('strand', 'Table 20.3.2.5.1', fpi, fpiMax, 'MPa', fpi <= fpiMax + EPS ? 'ok' : 'fail');

  const wSw = loads.selfWeight ?? co.weight * A * 1e-6;                          // kN/m³ · mm² → N/mm
  const M = (w) => w * L * L / 8;
  const Msw = M(wSw), Msd = M(loads.wSd), ML = M(loads.wL);
  const stress = (P, e, Mx) => ({ top: -P / A + P * e / St - Mx / St, bottom: -P / A - P * e / Sb + Mx / Sb });

  // transfer (24.5.3)
  const Pi = strand.Aps * fpi * (1 - losses.atTransfer / 100);
  const sq = Math.sqrt(co.fci);
  for (const [where, s, kc, kt] of [['mid', stress(Pi, eMid, Msw), 0.60, 0.25], ['end', stress(Pi, eEnd, 0), 0.70, 0.50]]) {
    for (const face of ['top', 'bottom']) {
      const v = s[face], id = 'transfer-' + where + '-' + face;
      if (v > 0) { const lim = kt * sq; row(id, '24.5.3.2', v, lim, 'MPa', v <= lim + EPS ? 'ok' : 'look', v <= lim + EPS ? {} : { why: 'bonded' }); }
      else { const lim = -kc * co.fci; row(id, '24.5.3.1', v, lim, 'MPa', v >= lim - EPS ? 'ok' : 'fail'); }
    }
  }

  // service (24.5.2.1, Table 24.5.4.1), at midspan
  const Pe = strand.Aps * fpi * (1 - losses.total / 100);
  const sus = stress(Pe, eMid, Msw + Msd), tot = stress(Pe, eMid, Msw + Msd + ML);
  const root = Math.sqrt(co.fc);
  const ft = tot.bottom;
  const klass = ft <= 0.62 * root + EPS ? 'U' : ft <= 1.0 * root + EPS ? 'T' : 'C';
  const compression = (id, v, k) => {
    const lim = -k * co.fc;
    const over = v < lim - EPS;
    row(id, 'Table 24.5.4.1', v, lim, 'MPa', over ? 'fail' : klass === 'C' ? 'look' : 'ok', !over && klass === 'C' ? { why: 'cracked' } : {});
  };
  compression('service-sus-top', sus.top, 0.45);
  compression('service-sus-bottom', sus.bottom, 0.45);
  compression('service-total-top', tot.top, 0.60);
  if (tot.bottom <= 0) compression('service-total-bottom', tot.bottom, 0.60);
  row('class', '24.5.2.1', ft, 0.62 * root, 'MPa', klass === 'C' ? 'look' : 'ok', { why: klass === 'C' ? 'cracked' : klass === 'T' ? 'class-t' : null, vars: { klass } });

  // bending strength (22.3, 20.3.2.3.1)
  const D = Msw + Msd;
  const Mu = Math.max(1.4 * D, 1.2 * D + 1.6 * ML);
  const dp = (h - yb) + eMid;
  const fse = fpi * (1 - losses.total / 100);
  const b1 = beta1(co.fc), gp = GAMMA_P[strand.type];
  const figures = { A, I, St, Sb, fpi, fpy, eMid, eEnd, selfWeight: wSw, Pi, Pe, Msw, Msd, ML, Mu, dp, fse, beta1: b1, gammaP: gp, rho: null, fps: null, a: null, c: null, epsT: null, phi: null, phiMn: null, Mcr: null, lt: null, ld: null, flanged: false };
  let why = null;
  if (fse < 0.5 * fpu - EPS) why = 'low-fse';
  else if (!(dp > 0)) why = 'depth';
  if (!why) {
    const rho = strand.Aps / (sec.b * dp);
    const fps = fpu * (1 - (gp / b1) * rho * fpu / co.fc);
    const T = strand.Aps * fps;
    let a = T / (0.85 * co.fc * sec.b), Mn = T * (dp - a / 2), flanged = false;
    if (sec.hf > 0 && a > sec.hf + EPS && sec.bw < sec.b) {
      const Cf = 0.85 * co.fc * (sec.b - sec.bw) * sec.hf;
      a = (T - Cf) / (0.85 * co.fc * sec.bw);
      Mn = (T - Cf) * (dp - a / 2) + Cf * (dp - sec.hf / 2);
      flanged = true;
    }
    const cc = a / b1;
    if (!(fps >= fse)) why = 'fps';                       // the approximate stress has left its range
    else if (!(cc < dp) || a > h) why = 'depth';
    else {
      const epsT = 0.003 * (dp - cc) / cc, phi = phiAxialFlexure(epsT, 0.002);
      Object.assign(figures, { rho, fps, a, c: cc, epsT, phi, phiMn: phi * Mn, flanged });
    }
  }
  const fr = 0.62 * co.lambda * root;
  figures.Mcr = Sb * (fr + Pe / A + Pe * eMid / Sb);
  if (why) {
    row('strength', '22.3 + 20.3.2.3.1', null, Mu / 1e6, 'kN·m', 'not-checked', { op: '>=', why });
    row('least', '9.6.2.1', null, 1.2 * figures.Mcr / 1e6, 'kN·m', 'not-checked', { op: '>=', why });
  } else {
    const { phiMn, flanged } = figures;
    const short = phiMn < Mu - EPS;
    row('strength', '22.3 + 20.3.2.3.1', phiMn / 1e6, Mu / 1e6, 'kN·m', short ? 'fail' : flanged ? 'look' : 'ok', { op: '>=', why: flanged ? 'flanged' : null });
    row('least', '9.6.2.1', phiMn / 1e6, 1.2 * figures.Mcr / 1e6, 'kN·m', phiMn < 1.2 * figures.Mcr - EPS ? 'fail' : 'ok', { op: '>=', why: 'no-waiver' });
  }

  // lengths (25.4.8.1), for strand
  if (strand.type === 'bar') {
    row('transfer-length', '25.4.8.1', null, null, 'mm', 'not-checked', { why: 'bar' });
    row('development-length', '25.4.8.1', null, null, 'mm', 'not-checked', { why: 'bar' });
  } else {
    figures.lt = fse * strand.db / 21;
    row('transfer-length', '25.4.8.1', figures.lt, null, 'mm', 'ok');
    if (figures.fps === null) row('development-length', '25.4.8.1', null, L / 2, 'mm', 'not-checked', { why });
    else {
      figures.ld = figures.lt + (figures.fps - fse) * strand.db / 7;
      const long = figures.ld > L / 2 + EPS;
      row('development-length', '25.4.8.1', figures.ld, L / 2, 'mm', long ? 'look' : 'ok', long ? { why: 'development' } : {});
    }
  }

  for (const [id, clause] of [['shear', '22.5'], ['torsion', '22.7'], ['deflection', '24.2'], ['end-zone', '25.9']]) row(id, clause, null, null, '', 'not-checked', { why: 'not-built' });
  return { ok: !rows.some((r) => r.state === 'fail'), rows, klass, figures, input: p };
}

/** A row's number as words for the table: '' when there is none. MPa to two places, kN·m to one, mm whole. */
export function prestressNum(v, unit) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const d = unit === 'mm' ? 0 : unit === 'kN·m' ? 1 : 2;
  const s = v.toFixed(d);
  return (Number(s) === 0 ? (0).toFixed(d) : s).replace('-', '−');
}
export const prestressValue = (r, len = null) => (r.unit === 'mm' && len && r.value !== null ? len(r.value) : [prestressNum(r.value, r.unit), r.value === null ? '' : r.unit].join(' ').trim());
export function prestressLimit(r, len = null) {
  if (r.limit === null || r.limit === undefined) return '';
  const op = r.op === '>=' ? '≥ ' : r.id === 'strand' || r.unit === 'mm' ? '≤ ' : '';
  return op + (r.unit === 'mm' && len ? len(r.limit) : prestressNum(r.limit, r.unit) + ' ' + r.unit);
}
export const prestressState = (r, t) => t('frame.ps.st.' + r.state) + (r.why ? ': ' + t('frame.ps.why.' + r.why) : '');

/** Failed rows (errors) and rows to look at (warnings) as shared problems. */
export function prestressProblems(res, { t = (k) => k } = {}) {
  const out = [];
  for (const r of res?.rows || []) {
    if (r.state !== 'fail' && r.state !== 'look') continue;
    const vars = { what: t('frame.ps.r.' + r.id), value: prestressValue(r), limit: prestressLimit(r), note: r.why ? t('frame.ps.why.' + r.why) : t('frame.ps.st.' + r.state) };
    out.push({ id: 'concrete.prestress:' + r.id, code: 'concrete.prestress', severity: r.state === 'fail' ? 'error' : 'warning', about: [], source: { kind: 'engine', name: 'detailcraft.frame' }, clause: r.clause,
      msg: { key: 'frame.ps.prob', vars }, text: t('frame.ps.prob', vars),
      req: { op: r.op, value: Math.round(r.limit * 100) / 100, unit: r.unit }, found: { value: Math.round(r.value * 100) / 100, unit: r.unit } });
  }
  return out;
}

export function prestressTable(res, t, len = null) {
  return { title: t('frame.ps.title'), head: [t('frame.ps.what'), t('frame.rep.value'), t('frame.ps.limit'), t('frame.des.clause'), t('frame.des.state')], numeric: [1, 2],
    rows: [[t('frame.rc.not-reviewed'), '', '', '', ''], [t('frame.ps.r.klass'), res.klass, '', CL('24.5.2.1'), ''],
      ...res.rows.map((r) => [t('frame.ps.r.' + r.id), prestressValue(r, len), prestressLimit(r, len), r.clause, prestressState(r, t)])] };
}
