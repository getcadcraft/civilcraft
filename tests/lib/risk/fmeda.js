/* SPDX-License-Identifier: Apache-2.0 */
import { problem, method, msg } from './common.js';
import { perHour, RATE_UNITS } from './rollup.js';

/**
 * fmeda.js — failure modes, effects and diagnostic analysis with the hardware metrics of ISO 26262-5 and IEC 61508 (0.12 EC.22).
 *
 * NEITHER STANDARD WAS READ. Every formula below comes from a public description, named with the place it was read; `checked: false` in
 * FMEDA_REFS says so for each metric and the panel prints it. No target value is in here: targets are the person's own figures.
 *
 * One row is one failure mode of one part:
 *   { id, part, rate (the part's failure rate, in opts.unit), share (0–1: the part of that rate this mode takes), safety (is the part
 *     safety-related; default true), violates (can this mode violate the safety goal by itself, with no safety mechanism?),
 *     dcResidual (0–1: coverage of the safety mechanism against that violation), multipoint (can it contribute to a violation together with
 *     a second, independent fault?), dcLatent (0–1: coverage against staying latent) }
 *
 * Per row (the arithmetic of the FMEDA table; read in the ITEA2 SAFE project deliverable D3.3.3b (2013) § 8.8.1 eq. 3–6, which attributes the
 * table layout to ISO 26262-5 tables E.2 and E.3):
 *   λfm        = λ · share
 *   λSPF / λRF = λfm · (1 − DC_residual)            for a mode that can violate the goal (single-point when no mechanism covers it, DC = 0;
 *                                                    residual when one does)
 *   λMPF,L     = (λfm − λSPF − λRF) · (1 − DC_latent)   for a mode marked multi-point: the latent part
 *   λMPF,DP    = (λfm − λSPF − λRF) · DC_latent         its detected or perceived part
 *   everything else of a safety-related part is safe.
 * Metrics over the safety-related parts (SAFE D3.3.3b eq. 7 and 8; N. Adler, dissertation, Karlsruhe Institute of Technology 2015, eq. 5.8c
 * and 5.9c, which names ISO 26262-5 Annex C, C.2 and C.3):
 *   SPFM = 1 − Σ(λSPF + λRF) / Σλ                    LFM = 1 − ΣλMPF,L / Σ(λ − λSPF − λRF)
 * PMHF, the probabilistic metric for random hardware failures (ISO 26262-5 clause 9; a formula is said to be in ISO 26262-10 clause 8.3.3,
 * which could not be read anywhere public). Two published ESTIMATES are given, neither the standard's own expression:
 *   simple    = Σ(λSPF + λRF)                                          (called the "simplified PMHF" of industry practice by Adler § 5.6)
 *   dualPoint = Σ(λSPF + λRF) + ΣλMPF,DP · ΣλMPF,L · T_lifetime          (S. Dahl, master's thesis, Chalmers 2023, § 4.4.4; rates per hour)
 *
 * IEC 61508 view of the same rows: a mode that can violate the goal is a dangerous failure, detected to the extent of DC_residual.
 *   SFF = (ΣλS + ΣλDD) / (ΣλS + ΣλDD + ΣλDU)         (the definition is said to be IEC 61508-4:2010 3.6.15 and its use IEC 61508-2:2010
 *                                                     7.4.4.2 with Annex C; read in an exida FMEDA report and in Lundteigen & Rausand's slides)
 *   PFDavg and PFH: pfdAvg() and pfh() below.
 */
export const FMEDA_REFS = {
  spfm: { standard: 'ISO 26262-5', clause: 'Annex C, C.2', read: 'ITEA2 SAFE D3.3.3b (2013) eq. 7; N. Adler, dissertation KIT 2015, eq. 5.8c', checked: false }, // i18n-ignore: bibliographic citation
  lfm: { standard: 'ISO 26262-5', clause: 'Annex C, C.3', read: 'ITEA2 SAFE D3.3.3b (2013) eq. 8; N. Adler, dissertation KIT 2015, eq. 5.9c', checked: false }, // i18n-ignore: bibliographic citation
  pmhf: { standard: 'ISO 26262-5', clause: 'clause 9 (estimate; ISO 26262-10 8.3.3 not read)', read: 'S. Dahl, master\'s thesis, Chalmers 2023, § 4.4.4; N. Adler, dissertation KIT 2015, § 5.6', checked: false }, // i18n-ignore: bibliographic citation
  sff: { standard: 'IEC 61508-2', clause: '7.4.4.2, Annex C (IEC 61508-4 3.6.15)', read: 'exida FMEDA report PR electronics 16/03-107-C (2026) p. 26; Lundteigen & Rausand, NTNU slides on architectural constraints', checked: false }, // i18n-ignore: bibliographic citation
  pfd: { standard: 'IEC 61508-6', clause: 'Annex B, B.3.2', read: 'The 61508 Association, "SIL Calculations: practical guidance in the use of IEC 61508-6:2010" (2024) and guide T6A019', checked: false }, // i18n-ignore: bibliographic citation
  pfh: { standard: 'IEC 61508-6', clause: 'Annex B', read: 'Rausand & Lundteigen, NTNU slides "Calculation of PFH"', checked: false }, // i18n-ignore: bibliographic citation
};
export const M_FMEDA = method({ key: 'ccrisk.fmeda.m.name' }, { key: 'ccrisk.fmeda.m.ref' },
  [{ key: 'ccrisk.fmeda.m.l1' }, { key: 'ccrisk.fmeda.m.l2' }, { key: 'ccrisk.fmeda.m.l3' }, { key: 'ccrisk.fmeda.m.l4' }]);

/** Channel and group mean down times and PFDavg as the IEC 61508-6:2010 Annex B.3.2 formulas are stated by The 61508 Association's guidance. */
export function pfdAvg({ arch = '1oo1', lambdaDU, lambdaDD = 0, T1, mttr = 0, mrt = mttr, beta = 0, betaD = 0 } = {}) {
  const lD = lambdaDU + lambdaDD;
  if (!(lD > 0) || !(T1 > 0)) return lD === 0 && T1 > 0 ? 0 : NaN;
  const tCE = (lambdaDU / lD) * (T1 / 2 + mrt) + (lambdaDD / lD) * mttr;        // channel equivalent mean down time
  const tGE = (lambdaDU / lD) * (T1 / 3 + mrt) + (lambdaDD / lD) * mttr;        // group equivalent mean down time
  const ind = (1 - betaD) * lambdaDD + (1 - beta) * lambdaDU, ccf = betaD * lambdaDD * mttr + beta * lambdaDU * (T1 / 2 + mrt);
  switch (arch) {
    case '1oo1': return lD * tCE;
    case '2oo2': return 2 * lD * tCE;
    case '1oo2': return 2 * ind * ind * tCE * tGE + ccf;
    case '2oo3': return 6 * ind * ind * tCE * tGE + ccf;
    default: return NaN;
  }
}
/**
 * Average frequency of a dangerous failure per hour. 1oo1: (1 − e^(−λDU τ))/τ ≈ λDU; 1oo2 and 2oo3 with common cause as derived in Rausand &
 * Lundteigen's slides "Calculation of PFH" (the exponential forms; they state these rest on IEC 61508's assumption that a detected failure
 * occurring last brings the safe state).
 */
export function pfh({ arch = '1oo1', lambdaDU, lambdaDD = 0, T1, mttr = 0, mrt = mttr, beta = 0, betaD = 0 } = {}) {
  const lD = lambdaDU + lambdaDD;
  if (arch === '1oo1') return T1 > 0 && lambdaDU > 0 ? (1 - Math.exp(-lambdaDU * T1)) / T1 : lambdaDU;
  if (!(lD > 0) || !(T1 > 0)) return NaN;
  const tCE = (lambdaDU / lD) * (T1 / 2 + mrt) + (lambdaDD / lD) * mttr, ind = (1 - beta) * lambdaDU + (1 - betaD) * lambdaDD;
  if (arch === '1oo2') return 2 * ind * (1 - Math.exp(-(1 - beta) * lambdaDU * tCE)) + beta * lambdaDU;
  if (arch === '2oo3') return 3 * ind * (1 - Math.exp(-2 * (1 - beta) * lambdaDU * tCE)) + beta * lambdaDU;
  return NaN;
}

/**
 * opts: { unit ('fit' | 'per-hour' | 'per-1e6h'), lifetime (hours, for the dual-point PMHF estimate), proofTest (hours, T1), mttr (hours) }
 * → { ok, rows: [{ …, lambda, fm, spfRf, kind ('spf' | 'rf' | 'mpf' | 'safe' | 'rf+mpf' | 'out'), latent, detected, safe, dd, du }] (rates per hour),
 *     totals: { all, lambda (safety-related), spfRf, mpfLatent, mpfDetected, safe, d, dd, du, s },
 *     iso: { spfm, lfm, pmhf, pmhfSimple, pmhfDual }, iec: { sff, dc, pfdAvg, pfh }, problems, method, refs }
 */
export function fmeda(rows, opts = {}) {
  const unit = RATE_UNITS.includes(opts.unit) && opts.unit !== 'mtbf-h' ? opts.unit : 'fit', probs = [], out = [], shareOf = new Map(), rateOf = new Map(), seen = new Set();
  const T = { all: 0, lambda: 0, spfRf: 0, mpfLatent: 0, mpfDetected: 0, safe: 0, d: 0, dd: 0, du: 0, s: 0 };
  const frac = (v, id, what /* the message key */) => { if (v === null || v === undefined || v === '') return 0; if (!(v >= 0 && v <= 1)) { probs.push(problem('fmeda-coverage', 'error', msg(what, { id }), [{ id }])); return NaN; } return v; };
  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    const id = String(r?.id ?? '').trim() || msg('ccrisk.fmeda.rowid', { n: i + 1 }), about = [{ id }], part = String(r?.part ?? '').trim() || id;
    if (seen.has(id)) probs.push(problem('fmeda-duplicate', 'error', msg('ccrisk.row.duplicate', { id }), about)); seen.add(id);
    const lam = r?.rate === null || r?.rate === undefined || r?.rate === '' ? NaN : perHour(r.rate, unit);
    if (!Number.isFinite(lam)) { probs.push(problem('fmeda-rate', 'error', msg('ccrisk.fmeda.norate', { id, part }), about)); out.push({ ...r, id, lambda: null, kind: 'out' }); continue; }
    if (rateOf.has(part) && Math.abs(rateOf.get(part) - lam) > 1e-12 * Math.max(lam, rateOf.get(part))) probs.push(problem('fmeda-part-rate', 'warning', msg('ccrisk.fmeda.partrate', { part }), [{ id: part }]));
    rateOf.set(part, lam);
    const share = r.share === null || r.share === undefined || r.share === '' ? NaN : r.share;
    if (!(share >= 0 && share <= 1)) { probs.push(problem('fmeda-share', 'error', msg('ccrisk.fmeda.share', { id }), about)); out.push({ ...r, id, lambda: lam, kind: 'out' }); continue; }
    shareOf.set(part, (shareOf.get(part) || 0) + share);
    const fm = lam * share, safety = r.safety !== false;
    T.all += fm;
    if (!safety) { out.push({ ...r, id, lambda: lam, fm, kind: 'out', spfRf: 0, latent: 0, detected: 0, safe: 0, dd: 0, du: 0 }); continue; }
    const dcR = frac(r.dcResidual, id, 'ccrisk.fmeda.cov.violation'), dcL = frac(r.dcLatent, id, 'ccrisk.fmeda.cov.latent');
    if (Number.isNaN(dcR) || Number.isNaN(dcL)) { out.push({ ...r, id, lambda: lam, fm, kind: 'out' }); continue; }
    const spfRf = r.violates ? fm * (1 - dcR) : 0, rest = fm - spfRf;
    const latent = r.multipoint ? rest * (1 - dcL) : 0, detected = r.multipoint ? rest * dcL : 0;
    const safe = r.violates || r.multipoint ? 0 : fm;
    const dd = r.violates ? fm * dcR : 0, du = spfRf;
    const kind = r.violates ? (dcR > 0 ? 'rf' : 'spf') + (r.multipoint ? '+mpf' : '') : r.multipoint ? 'mpf' : 'safe';
    if (r.violates && !r.multipoint && dcR > 0) probs.push(problem('fmeda-covered-part', 'info', msg('ccrisk.fmeda.covered', { id }), about));
    T.lambda += fm; T.spfRf += spfRf; T.mpfLatent += latent; T.mpfDetected += detected; T.safe += safe; T.d += r.violates ? fm : 0; T.dd += dd; T.du += du; T.s += r.violates ? 0 : fm;
    out.push({ ...r, id, lambda: lam, fm, kind, spfRf, latent, detected, safe, dd, du });
  }
  for (const [part, s] of shareOf) if (Math.abs(s - 1) > 1e-6) probs.push(problem('fmeda-share-sum', 'warning', msg('ccrisk.fmeda.sharesum', { part, sum: +(s * 100).toFixed(4) }), [{ id: part }], { found: s, req: 1 }));
  if (!out.length) probs.push(problem('fmeda-empty', 'info', msg('ccrisk.fmeda.empty'), []));
  const ok = !probs.some((p) => p.severity === 'error');
  const spfm = T.lambda > 0 ? 1 - T.spfRf / T.lambda : null, lfm = T.lambda - T.spfRf > 0 ? 1 - T.mpfLatent / (T.lambda - T.spfRf) : null;
  const life = Number(opts.lifetime), pmhfSimple = T.lambda > 0 ? T.spfRf : null, pmhfDual = pmhfSimple !== null && life > 0 ? T.spfRf + T.mpfDetected * T.mpfLatent * life : null;
  const T1 = Number(opts.proofTest), mttr = Number(opts.mttr) > 0 ? Number(opts.mttr) : 0;
  const sff = T.s + T.dd + T.du > 0 ? (T.s + T.dd) / (T.s + T.dd + T.du) : null;
  return { ok, rows: out, totals: T, unit,
    iso: { spfm, lfm, pmhf: pmhfDual ?? pmhfSimple, pmhfSimple, pmhfDual },
    iec: { sff, dc: T.d > 0 ? T.dd / T.d : null, pfdAvg: T1 > 0 && T.lambda > 0 ? pfdAvg({ lambdaDU: T.du, lambdaDD: T.dd, T1, mttr }) : null, pfh: T.lambda > 0 ? pfh({ lambdaDU: T.du, T1: T1 > 0 ? T1 : undefined }) : null },
    problems: probs, method: M_FMEDA, refs: FMEDA_REFS };
}
