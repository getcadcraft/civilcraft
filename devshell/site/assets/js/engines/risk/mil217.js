/* SPDX-License-Identifier: Apache-2.0 */
import { problem, method, msg } from './common.js';

/**
 * mil217.js — failure-rate handbook: the parts-count method of MIL-HDBK-217F (0.12 EC.22.2).
 *
 * MIL-HDBK-217F, "Reliability Prediction of Electronic Equipment", US Department of Defense, 2 December 1991, is a US government
 * document: public domain, "Distribution Statement A: approved for public release; distribution unlimited". The method is Appendix A,
 * "Parts Count Reliability Prediction", equation 1 (page A-1):
 *      λ_EQUIP = Σ_i  N_i · λ_g,i · π_Q,i        (failures per 10^6 hours, for one equipment environment)
 * with N the quantity, λ_g the generic failure rate of the part class in that environment and π_Q the quality factor. Equipment in
 * several environments is summed environment by environment (A-1).
 *
 * What is in this file, and what is not (stated in the panel and the listing too):
 *  - Environment symbols and the 14 columns: the generic-failure-rate tables of Appendix A, page A-7 (resistors), A-8 (capacitors), A-9
 *    (inductive and electromechanical parts) and A-10 (miscellaneous parts). The numbers below were read from the printed tables (a scanned
 *    public copy of the base document, 2 Dec 1991) by eye and typed in: 27 part classes x 14 environments. Each table's printed columns are
 *    G_B G_F G_M N_S N_U A_IC A_IF A_UC A_UF A_RW S_F M_F M_L C_L, and so is the order of every array here. null = the table prints
 *    "*" (not normally used in this environment) or "N/A".
 *  - The quality factors π_Q of the resistor and capacitor tables (A-7, A-8): S .030, R .10, P .30, M 1.0, L 3.0 (capacitors only),
 *    MIL-SPEC 3.0, lower 10. The tables of A-9 and A-10 print no quality factor: the factor is 1 for those rows unless the person types one.
 *  - NOT in this file: the microcircuit, discrete semiconductor, opto-electronic and rotating-machine tables (A-2 to A-6, A-11 to A-13),
 *    and the part-stress method (Sections 5 to 23). Notice 1 and Notice 2 (28 Feb 1995) revised models, among them the resistor and
 *    capacitor models; the tables here are the base document's and were NOT compared with the notices: the resistor and capacitor rows are
 *    marked so. Any other failure-rate handbook (for example Telcordia SR-332, FIDES, IEC TR 62380, the 217Plus data) is not held: the
 *    person types the rate from the handbook they own (a "your own rate" line), as the plain roll-up does.
 *  - 217F is from 1991. Its authors' own successors say it should not be used to predict field failures; it is a way to compare designs.
 */
export const MIL217_SOURCE = 'MIL-HDBK-217F, 2 December 1991, Appendix A (Parts Count Reliability Prediction), pages A-1, A-7 to A-10';
export const ENVIRONMENTS = [
  { id: 'GB', get name() { return msg('ccrisk.m217.env.gb'); }, ta: 30 }, { id: 'GF', get name() { return msg('ccrisk.m217.env.gf'); }, ta: 40 }, { id: 'GM', get name() { return msg('ccrisk.m217.env.gm'); }, ta: 45 },
  { id: 'NS', get name() { return msg('ccrisk.m217.env.ns'); }, ta: 40 }, { id: 'NU', get name() { return msg('ccrisk.m217.env.nu'); }, ta: 45 }, { id: 'AIC', get name() { return msg('ccrisk.m217.env.aic'); }, ta: 55 },
  { id: 'AIF', get name() { return msg('ccrisk.m217.env.aif'); }, ta: 55 }, { id: 'AUC', get name() { return msg('ccrisk.m217.env.auc'); }, ta: 70 }, { id: 'AUF', get name() { return msg('ccrisk.m217.env.auf'); }, ta: 70 },
  { id: 'ARW', get name() { return msg('ccrisk.m217.env.arw'); }, ta: 55 }, { id: 'SF', get name() { return msg('ccrisk.m217.env.sf'); }, ta: 30 }, { id: 'MF', get name() { return msg('ccrisk.m217.env.mf'); }, ta: 45 },
  { id: 'ML', get name() { return msg('ccrisk.m217.env.ml'); }, ta: 55 }, { id: 'CL', get name() { return msg('ccrisk.m217.env.cl'); }, ta: 40 },
];
export const ENV_IDS = ENVIRONMENTS.map((e) => e.id);
export const MIL217_QUALITY = {
  rc: { S: 0.030, R: 0.10, P: 0.30, M: 1.0, L: 3.0, 'MIL-SPEC': 3.0, lower: 10 },   // A-7 resistors (no L column printed there), A-8 capacitors
  none: { '': 1 },
};
export const QUALITY_RES = ['S', 'R', 'P', 'M', 'MIL-SPEC', 'lower'];   // the resistor table prints S R P M, MIL-SPEC, lower
export const QUALITY_CAP = ['S', 'R', 'P', 'M', 'L', 'MIL-SPEC', 'lower'];
const N = null;
// id, name, handbook section, table page, quality class ('res' | 'cap' | 'none'), 14 values in the order of ENV_IDS
const T = [
  ['res-comp', 'ccrisk.m217.class.res-comp', '9.1', 'A-7', 'res', [0.00050, 0.0022, 0.0071, 0.0037, 0.012, 0.0052, 0.0065, 0.016, 0.025, 0.025, 0.00025, 0.0098, 0.035, 0.36]],
  ['res-film-ins', 'ccrisk.m217.class.res-film-ins', '9.2', 'A-7', 'res', [0.0012, 0.0027, 0.011, 0.0054, 0.020, 0.0063, 0.013, 0.018, 0.033, 0.030, 0.00025, 0.014, 0.044, 0.69]],
  ['res-film-rn', 'ccrisk.m217.class.res-film-rn', '9.2', 'A-7', 'res', [0.0014, 0.0031, 0.013, 0.0061, 0.023, 0.0072, 0.014, 0.021, 0.038, 0.034, 0.00028, 0.016, 0.050, 0.78]],
  ['res-wire-power', 'ccrisk.m217.class.res-wire-power', '9.6', 'A-7', 'res', [0.014, 0.031, 0.16, 0.077, 0.26, 0.073, 0.15, 0.19, 0.39, 0.42, 0.0042, 0.21, 0.62, 9.4]],
  ['cap-ceramic-gp', 'ccrisk.m217.class.cap-ceramic-gp', '10.10', 'A-8', 'cap', [0.0036, 0.0074, 0.034, 0.019, 0.056, 0.015, 0.015, 0.032, 0.048, 0.077, 0.0014, 0.049, 0.13, 2.3]],
  ['cap-ceramic-chip', 'ccrisk.m217.class.cap-ceramic-chip', '10.11', 'A-8', 'cap', [0.00078, 0.0022, 0.013, 0.0056, 0.023, 0.0077, 0.015, 0.053, 0.12, 0.046, 0.00039, 0.017, 0.065, 0.68]],
  ['cap-tantalum-solid', 'ccrisk.m217.class.cap-tantalum-solid', '10.12', 'A-8', 'cap', [0.0018, 0.0039, 0.016, 0.0097, 0.028, 0.0091, 0.011, 0.034, 0.057, 0.065, 0.00072, 0.022, 0.066, 1.0]],
  ['cap-aluminum-oxide', 'ccrisk.m217.class.cap-aluminum-oxide', '10.14', 'A-8', 'cap', [0.024, 0.061, 0.42, 0.18, 0.59, 0.46, 0.55, 2.1, 2.6, 1.2, 0.012, 0.49, 1.7, 21]],
  ['xfmr-lowpower', 'ccrisk.m217.class.xfmr-lowpower', '11.1', 'A-9', 'none', [0.0035, 0.023, 0.049, 0.019, 0.065, 0.027, 0.037, 0.041, 0.052, 0.11, 0.0018, 0.053, 0.16, 2.3]],
  ['xfmr-audio', 'ccrisk.m217.class.xfmr-audio', '11.1', 'A-9', 'none', [0.0071, 0.046, 0.097, 0.038, 0.13, 0.055, 0.073, 0.081, 0.10, 0.22, 0.0035, 0.11, 0.31, 4.7]],
  ['xfmr-power', 'ccrisk.m217.class.xfmr-power', '11.1', 'A-9', 'none', [0.023, 0.16, 0.34, 0.13, 0.45, 0.21, 0.27, 0.35, 0.45, 0.82, 0.011, 0.37, 1.2, 16]],
  ['motor', 'ccrisk.m217.class.motor', '12.1', 'A-9', 'none', [1.6, 2.4, 3.3, 2.4, 3.3, 7.1, 7.1, 31, 31, 7.1, 1.6, N, N, N]],
  ['relay-gp', 'ccrisk.m217.class.relay-gp', '13.1', 'A-9', 'none', [0.13, 0.28, 2.1, 1.1, 3.8, 1.1, 1.4, 1.9, 2.1, 7.0, 0.066, 3.5, 10, N]],
  ['relay-contactor', 'ccrisk.m217.class.relay-contactor', '13.1', 'A-9', 'none', [0.43, 0.89, 6.9, 3.6, 12, 3.4, 4.4, 6.2, 6.7, 22, 0.21, 11, 32, N]],
  ['relay-reed', 'ccrisk.m217.class.relay-reed', '13.1', 'A-9', 'none', [0.11, 0.23, 1.8, 0.92, 3.3, 0.96, 1.2, 2.1, 2.3, 6.3, 0.054, 3.0, 9.0, N]],
  ['relay-solid', 'ccrisk.m217.class.relay-solid', '13.2', 'A-9', 'none', [0.40, 1.2, 4.8, 2.4, 6.8, 4.8, 7.6, 8.4, 13, 9.2, 0.16, 4.8, 13, 240]],
  ['sw-toggle', 'ccrisk.m217.class.sw-toggle', '14.1', 'A-9', 'none', [0.0010, 0.0030, 0.018, 0.0080, 0.029, 0.010, 0.018, 0.013, 0.022, 0.046, 0.0005, 0.025, 0.067, 1.2]],
  ['sw-rotary', 'ccrisk.m217.class.sw-rotary', '14.3', 'A-9', 'none', [0.33, 0.99, 5.9, 2.6, 9.5, 3.3, 5.9, 4.3, 7.2, 15, 0.16, 8.2, 22, 390]],
  ['breaker-thermal', 'ccrisk.m217.class.breaker-thermal', '14.5', 'A-9', 'none', [0.11, 0.23, 1.7, 0.91, 3.1, 0.80, 1.0, 1.3, 1.4, 5.2, 0.057, 2.8, 7.5, N]],
  ['conn-circular', 'ccrisk.m217.class.conn-circular', '15.1', 'A-9', 'none', [0.011, 0.14, 0.11, 0.069, 0.20, 0.059, 0.098, 0.23, 0.34, 0.37, 0.0054, 0.18, 0.42, 6.8]],
  ['conn-coax', 'ccrisk.m217.class.conn-coax', '15.1', 'A-9', 'none', [0.012, 0.015, 0.13, 0.075, 0.21, 0.060, 0.10, 0.22, 0.32, 0.38, 0.0061, 0.16, 0.54, 7.3]],
  ['conn-pcb', 'ccrisk.m217.class.conn-pcb', '15.2', 'A-9', 'none', [0.0054, 0.021, 0.055, 0.035, 0.10, 0.059, 0.11, 0.085, 0.16, 0.19, 0.0027, 0.078, 0.21, 3.4]],
  ['socket-ic', 'ccrisk.m217.class.socket-ic', '15.3', 'A-9', 'none', [0.0019, 0.0058, 0.027, 0.012, 0.035, 0.015, 0.023, 0.021, 0.025, 0.048, 0.00097, 0.027, 0.070, 1.3]],
  ['pcb', 'ccrisk.m217.class.pcb', '16.1', 'A-9', 'none', [0.053, 0.11, 0.37, 0.69, 0.27, 0.27, 0.43, 0.85, 1.5, 1.0, 0.027, 0.53, 1.4, 27]],
  ['crystal', 'ccrisk.m217.class.crystal', '19.1', 'A-10', 'none', [0.032, 0.096, 0.32, 0.19, 0.51, 0.38, 0.54, 0.70, 0.90, 0.74, 0.016, 0.42, 1.0, 16]],
  ['filter-lc', 'ccrisk.m217.class.filter-lc', '21.1', 'A-10', 'none', [0.12, 0.24, 0.72, 0.48, 1.1, 0.84, 1.1, 1.3, 1.6, 1.3, 0.096, 0.84, 1.8, 14]],
  ['fuse', 'ccrisk.m217.class.fuse', '22.1', 'A-10', 'none', [0.010, 0.020, 0.080, 0.050, 0.11, 0.090, 0.12, 0.15, 0.18, 0.16, 0.009, 0.10, 0.21, 2.3]],
];
export const PART_CLASSES = T.map(([id, name, section, page, q, rate]) => ({ id, get name() { return msg(name); }, section, page, quality: q, rate,
  notCompared: q === 'res' || q === 'cap' }));   // Notice 2 revised the resistor and capacitor models: not compared with it
export const classById = (id) => PART_CLASSES.find((c) => c.id === id) || null;
export const qualityLevels = (c) => (!c ? [] : c.quality === 'res' ? QUALITY_RES : c.quality === 'cap' ? QUALITY_CAP : []);
export const M_217 = method({ key: 'ccrisk.m217.m.name' }, 'λ_EQUIP = Σ N·λ_g·π_Q in failures per 10^6 hours for one environment, 217F Appendix A equation 1; ' + MIL217_SOURCE,
  [{ key: 'ccrisk.m217.m.l1' }, { key: 'ccrisk.m217.m.l2' }, { key: 'ccrisk.m217.m.l3' }, { key: 'ccrisk.m217.m.l4' }]);

/** The generic rate (per 10^6 h) of a class in an environment, or null. */
export function lambdaG(classId, env) { const c = classById(classId), i = ENV_IDS.indexOf(env); return c && i >= 0 ? c.rate[i] : null; }
/** π_Q for a class and a quality level; 1 for the classes whose tables print none; null when the level does not exist for the class. */
export function piQ(classId, quality) {
  const c = classById(classId); if (!c) return null;
  if (c.quality === 'none') return 1;
  const q = String(quality ?? '').trim(); const k = Object.keys(MIL217_QUALITY.rc).find((x) => x.toLowerCase() === q.toLowerCase());
  if (!k || !qualityLevels(c).includes(k)) return null;
  return MIL217_QUALITY.rc[k];
}

/**
 * Parts count for one environment. rows: [{ ref, cls (a class id, or '' for a rate you type), qty, quality, rate (λ_g typed, failures per 10^6 h,
 * used when cls is empty or to override), piQ (typed, overrides) }]. env: an id of ENV_IDS.
 * → { ok, env, rows: [{ ...row, lambdaG, piQ, lambda (per 10^6 h) | null, share, source: 'handbook' | 'yours' }], total (per 10^6 h), perHour, fit, mtbf, parts, missing, problems, method }
 */
export function partsCount(rows, env) {
  const probs = [], out = []; let total = 0, parts = 0; const missing = [];
  if (!ENV_IDS.includes(env)) probs.push(problem('217-env', 'error', msg('ccrisk.m217.env'), []));
  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    const ref = String(r?.ref ?? '').trim() || msg('ccrisk.fmeda.rowid', { n: i + 1 }), about = [{ id: ref }], cls = r?.cls ? classById(r.cls) : null;
    let qty = r?.qty === undefined || r?.qty === null || r?.qty === '' ? 1 : Number(r.qty);
    if (!(Number.isInteger(qty) && qty >= 1)) { probs.push(problem('217-qty', 'error', msg('ccrisk.m217.qty', { ref }), about)); qty = NaN; }
    if (r?.cls && !cls) probs.push(problem('217-class', 'error', msg('ccrisk.m217.class', { ref, cls: String(r.cls).slice(0, 30) }), about));
    const typed = r?.rate === undefined || r?.rate === null || String(r.rate).trim() === '' ? null : Number(String(r.rate).replace(',', '.'));
    if (typed !== null && !(Number.isFinite(typed) && typed >= 0)) probs.push(problem('217-rate', 'error', msg('ccrisk.m217.rate', { ref }), about));
    let g = null, source = '';
    if (typed !== null && Number.isFinite(typed) && typed >= 0) { g = typed; source = 'yours'; }
    else if (cls && ENV_IDS.includes(env)) { g = lambdaG(cls.id, env); source = 'handbook'; if (g === null) probs.push(problem('217-unused', 'warning', msg('ccrisk.m217.unused', { ref, part: cls.name, env }), about)); }
    let q = null;
    if (r?.piQ !== undefined && r?.piQ !== null && String(r.piQ).trim() !== '') { q = Number(String(r.piQ).replace(',', '.')); if (!(Number.isFinite(q) && q > 0)) { probs.push(problem('217-piq', 'error', msg('ccrisk.m217.piq', { ref }), about)); q = null; } }
    else if (cls) { q = piQ(cls.id, r?.quality); if (q === null) probs.push(problem('217-quality', 'error', msg('ccrisk.m217.quality', { ref, part: cls.name, levels: qualityLevels(cls).join(', ') }), about)); }
    else q = 1;
    const lambda = g !== null && q !== null && Number.isFinite(qty) ? qty * g * q : null;
    if (Number.isFinite(qty)) parts += qty;
    if (lambda === null) { if (g === null && !probs.some((p) => p.about.some((a) => a.id === ref))) missing.push(ref); } else total += lambda;
    out.push({ ...r, ref, qty: Number.isFinite(qty) ? qty : null, lambdaG: g, piQ: q, lambda, source, notCompared: !!(cls && cls.notCompared && source === 'handbook') });
  }
  for (const r of out) r.share = r.lambda !== null && total > 0 ? r.lambda / total : r.lambda === null ? null : 0;
  if (missing.length) probs.push(problem('217-missing', 'warning', msg('ccrisk.m217.missing', { n: missing.length, list: missing.slice(0, 12).join(', ') }), missing.slice(0, 12).map((id) => ({ id }))));
  if (out.some((r) => r.notCompared)) probs.push(problem('217-notices', 'info', msg('ccrisk.m217.notices'), []));
  if (!out.length) probs.push(problem('217-empty', 'warning', msg('ccrisk.m217.empty'), []));
  const perHour = total * 1e-6;
  return { ok: !probs.some((p) => p.severity === 'error'), env, rows: out, total, perHour, fit: total * 1000, mtbf: perHour > 0 ? 1 / perHour : null, parts, missing, problems: probs, method: M_217 };
}
