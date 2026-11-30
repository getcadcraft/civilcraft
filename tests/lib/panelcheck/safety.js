/* SPDX-License-Identifier: Apache-2.0 */
/**
 * safety.js — a safety function calculator: performance level to ISO 13849-1 and SIL to IEC 62061, from the parts' own figures (0.12 EC.2).
 * DOM-free, 64-bit numbers. We do not hold either standard: every formula and band below is as the public sources in data.js give it
 * (SF.cites) and is marked not checked against the standard. A maker's own PFH for a subsystem always wins over anything worked out here.
 *
 * ISO 13849-1 (formulas as in IFA Report 2/2017e):
 *   nop   = dop · hop · 3600 / tcycle                  operations a year (days a year, hours a day, seconds between two operations)
 *   MTTFD = B10D / (0.1 · nop)                         years; T10D = B10D / nop (replace the part by then)
 *   channel: 1 / MTTFD = Σ 1 / MTTFDi                  (parts count), capped at 100 years (2,500 in category 4)
 *   two unequal channels: MTTFD = 2/3 · [M1 + M2 − 1 / (1/M1 + 1/M2)]
 *   DCavg = Σ (DCi / MTTFDi) / Σ (1 / MTTFDi)
 *   PL from category + DCavg range + MTTFD range (the simplified table), or from a PFH by its band; in series: Σ PFH, else lowest level and count
 *   NOT here: the standard's Annex K table (PFH for every MTTFD): no free source reproduces it, so a subsystem worked out from parts gets a
 *   performance level but no PFH number of its own.
 * IEC 62061:2005 (formulas as in the Schneider and Siemens guides):
 *   λ = 0.1 · C / B10 (C operations an hour); λD = λ · dangerous share
 *   A: λDss = Σ λDe                                   (no fault tolerance, no diagnostics)
 *   B: λDss = (1−β)² · λDe1 · λDe2 · T1 + β · (λDe1 + λDe2) / 2          (one fault tolerated, no diagnostics)
 *   C: λDss = Σ λDe · (1 − DC)                        (no fault tolerance, diagnostics)
 *   D: λDss = (1−β)² · { λDe1 λDe2 (DC1 + DC2) · T2/2 + λDe1 λDe2 (2 − DC1 − DC2) · T1/2 } + β · (λDe1 + λDe2) / 2   (one fault tolerated, diagnostics)
 *      (two identical elements: (1−β)² · { λDe² · 2 DC · T2/2 + λDe² · (1 − DC) · T1 } + β · λDe: the same thing)
 *   PFH = λDss · 1 h; T1 = proof test interval or lifetime (h), T2 = diagnostic test interval (h), β = common cause factor
 *   SIL from PFH by its band, never above what the safe failure fraction and fault tolerance allow (architectural constraints)
 */
import { SF } from './data.js';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const pos = (v) => Number.isFinite(num(v)) && num(v) > 0;
const PLS = ['a', 'b', 'c', 'd', 'e'];

export const nop = ({ dop, hop, tcycle }) => (num(dop) * num(hop) * 3600) / num(tcycle);
export const mttfdFromB10d = (b10d, n) => num(b10d) / (0.1 * n);
export const t10d = (b10d, n) => num(b10d) / n;
/** Parts in series: years. */
export function channelMttfd(list) { const s = list.reduce((a, m) => a + 1 / m, 0); return s > 0 ? 1 / s : Infinity; }
export const symmetrise = (m1, m2) => (2 / 3) * (m1 + m2 - 1 / (1 / m1 + 1 / m2));
export function dcAvg(parts) { const den = parts.reduce((a, p) => a + 1 / p.mttfd, 0); return den > 0 ? parts.reduce((a, p) => a + (p.dc || 0) / p.mttfd, 0) / den : 0; }
export function mttfdBand(y) { if (!(y >= 3)) return 'unsuitable'; for (const [k, lo, hi] of SF.MTTFD_BANDS) if (y >= lo && (y < hi || (k === 'high' && y <= hi + 1e-9))) return k; return 'high'; }
export function dcBand(dc) { const v = dc + 1e-9; for (const [k, lo, hi] of SF.DC_BANDS) if (v >= lo && v < hi) return k; return 'none'; }   // 1e-9: an average of 99 % values must not fall under 99 % by rounding
export function plFromPfh(pfh) { if (!(pfh > 0)) return null; if (pfh < 1e-8) return 'e'; for (const [k, lo, hi] of SF.PL_BANDS) if (pfh >= lo && pfh < hi) return k; return null; }
export function silFromPfh(pfh) { if (!(pfh > 0)) return null; if (pfh < 1e-8) return 3; for (const [k, lo, hi] of SF.SIL_BANDS) if (pfh >= lo && pfh < hi) return k; return 0; }
export function betaFromScore(score) { for (const [below, b] of SF.BETA) if (num(score) <= below) return b; return 0.1; }
/** Highest SIL claim from safe failure fraction (0…1) and hardware fault tolerance (0, 1, 2). 0 = not allowed. */
export function archLimit(sff, hft) { for (const [lo, hi, row] of SF.ARCH_LIMIT) if (sff >= lo && sff < hi) return row[Math.min(2, Math.max(0, hft))]; return 0; }

/** One part's MTTFD in years: typed, or from B10D and the operations a year. */
function partMttfd(p, n) { if (pos(p.mttfd)) return num(p.mttfd); if (pos(p.b10d) && n > 0) return mttfdFromB10d(p.b10d, n); return NaN; }

/**
 * A subsystem to ISO 13849-1. sub = { name, category ('B', 1…4), ccf (points), pfh (the maker's, optional), pl (the maker's, optional),
 *   parts: [{ name, channel (1 | 2), mttfd (years) or b10d (operations), nop (own operations a year, optional), dc (%, 0…100) }] }, n = operations a year.
 */
export function subsystem13849(sub, n) {
  const issues = [], cites = new Set(['pl']);
  const cat = String(sub.category ?? '').toUpperCase(), rule = SF.CATEGORY[cat];
  if (pos(sub.pfh)) { const pl = plFromPfh(num(sub.pfh)); return { name: sub.name || '', given: true, pfh: num(sub.pfh), pl, category: cat || null, issues: pl ? [] : [{ code: 'pfh.range' }], cites: ['pl'] }; }
  if (PLS.includes(String(sub.pl || '').toLowerCase()) && !(sub.parts || []).length) return { name: sub.name || '', given: true, pfh: null, pl: String(sub.pl).toLowerCase(), category: cat || null, issues: [], cites: [] };
  if (!rule) return { name: sub.name || '', pl: null, issues: [{ code: 'category' }], cites: [] };
  const parts = (sub.parts || []).map((p) => { const own = pos(p.nop) ? num(p.nop) : n; const m = partMttfd(p, own); return { name: p.name || '', channel: Number(p.channel) === 2 ? 2 : 1, mttfd: m, dc: Math.min(1, Math.max(0, (num(p.dc) || 0) / 100)), t10d: pos(p.b10d) && own > 0 ? t10d(p.b10d, own) : null }; });
  if (!parts.length || parts.some((p) => !(p.mttfd > 0))) return { name: sub.name || '', category: cat, pl: null, parts, issues: [{ code: 'parts' }], cites: [] };
  cites.add('mttfd'); cites.add('cap'); cites.add('bands'); cites.add('dc'); cites.add('cat'); cites.add('simple');
  const cap = cat === '4' ? SF.MTTFD_CAP_CAT4 : SF.MTTFD_CAP;
  const ch = [1, 2].map((c) => parts.filter((p) => p.channel === c)).filter((l) => l.length);
  if (rule.channels === 2 && ch.length < 2) issues.push({ code: 'channels', need: 2 });
  if (rule.channels === 1 && ch.length > 1) issues.push({ code: 'channels.one' });
  const raw = ch.map((l) => channelMttfd(l.map((p) => p.mttfd)));
  const capped = raw.map((m) => Math.min(m, cap));
  const mttfd = capped.length === 2 ? symmetrise(capped[0], capped[1]) : capped[0];
  const band = mttfdBand(mttfd), dc = dcAvg(parts), dband = dcBand(dc);
  if (band === 'unsuitable') issues.push({ code: 'mttfd.low', mttfd });
  else if (!rule.mttfd.includes(band)) issues.push({ code: 'mttfd.cat', band, cat });
  // a category asks for "at least" a range of diagnostic coverage: more than it needs counts as the highest range the table has for it
  const order = ['none', 'low', 'medium', 'high'], want = rule.dc, top = want[want.length - 1];
  let duse = dband;
  if (order.indexOf(dband) > order.indexOf(top)) duse = top;
  if (order.indexOf(dband) < order.indexOf(want[0])) issues.push({ code: 'dc.cat', band: dband, cat });
  if (rule.ccf && !(num(sub.ccf) >= SF.CCF_MIN)) issues.push({ code: 'ccf', min: SF.CCF_MIN, have: Number.isFinite(num(sub.ccf)) ? num(sub.ccf) : null });
  for (const p of parts) if (p.t10d !== null && p.t10d < 20) issues.push({ code: 't10d', part: p.name, years: p.t10d });
  const blocking = issues.some((i) => ['mttfd.low', 'mttfd.cat', 'dc.cat', 'ccf', 'channels'].includes(i.code));
  const pl = blocking ? null : (SF.SIMPLE[cat]?.[duse]?.[band === 'high' && cat === '4' ? 'high' : band] ?? null);
  if (!blocking && !pl) issues.push({ code: 'simple.none' });
  return { name: sub.name || '', given: false, category: cat, parts, channels: raw, capped, mttfd, band, dc, dcBand: dband, ccf: num(sub.ccf), pl, pfh: null, issues, cites: [...cites] };
}

/** Subsystems in series: Σ PFH when every one has a PFH; else the lowest level and how many subsystems have it. */
export function combine13849(subs) {
  const have = subs.filter((s) => s.pl);
  if (!subs.length || have.length !== subs.length) return { pl: null, by: null, pfh: null };
  if (subs.every((s) => s.pfh > 0)) { const pfh = subs.reduce((a, s) => a + s.pfh, 0); return { pl: plFromPfh(pfh), by: 'pfh', pfh }; }
  const low = subs.map((s) => PLS.indexOf(s.pl)).reduce((a, b) => Math.min(a, b), 9), lowPl = PLS[low], count = subs.filter((s) => s.pl === lowPl).length;
  const drop = count >= SF.SERIES_DROP[lowPl];
  return { pl: drop ? (low === 0 ? null : PLS[low - 1]) : lowPl, by: 'table', pfh: null, lowest: lowPl, count, dropped: drop };
}

// ---------------------------------------------------------------------------------------------- IEC 62061
export const lambdaFromB10 = (b10, c, dangerous = 1) => ((0.1 * num(c)) / num(b10)) * dangerous;
export const archA = (ls) => ls.reduce((a, b) => a + b, 0);
export const archB = (l1, l2, beta, t1) => (1 - beta) ** 2 * l1 * l2 * t1 + (beta * (l1 + l2)) / 2;
export const archC = (els) => els.reduce((a, e) => a + e.l * (1 - e.dc), 0);
export const archD = (l1, l2, dc1, dc2, beta, t1, t2) => (1 - beta) ** 2 * ((l1 * l2 * (dc1 + dc2) * t2) / 2 + (l1 * l2 * (2 - dc1 - dc2) * t1) / 2) + (beta * (l1 + l2)) / 2;

/**
 * A subsystem to IEC 62061. sub = { name, arch ('A' | 'B' | 'C' | 'D'), pfh (the maker's, optional), silcl (the maker's claim limit, optional),
 *   beta (0…1) or ccfScore, t1 (h), t2 (h), sff (%), elements: [{ name, lambdaD (1/h) or b10 + dangerous (%) (+ c, own operations an hour), dc (%) }] }, c = operations an hour.
 */
export function subsystem62061(sub, c) {
  const issues = [], cites = new Set(['sil']);
  const arch = String(sub.arch || '').toUpperCase();
  const claim = [1, 2, 3].includes(Number(sub.silcl)) ? Number(sub.silcl) : null;
  if (pos(sub.pfh)) { const sil = silFromPfh(num(sub.pfh)); return { name: sub.name || '', given: true, pfh: num(sub.pfh), sil, limit: claim, claim: claim === null ? sil : Math.min(sil, claim), issues: sil ? [] : [{ code: 'pfh.range' }], cites: ['sil'] }; }
  if (!['A', 'B', 'C', 'D'].includes(arch)) return { name: sub.name || '', pfh: null, sil: null, claim: null, issues: [{ code: 'arch' }], cites: [] };
  const els = (sub.elements || []).map((e) => { const own = pos(e.c) ? num(e.c) : c; const l = pos(e.lambdaD) ? num(e.lambdaD) : pos(e.b10) && own > 0 ? lambdaFromB10(e.b10, own, Number.isFinite(num(e.dangerous)) ? num(e.dangerous) / 100 : 1) : NaN; return { name: e.name || '', l, dc: Math.min(1, Math.max(0, (num(e.dc) || 0) / 100)) }; });
  if (!els.length || els.some((e) => !(e.l > 0))) return { name: sub.name || '', arch, pfh: null, sil: null, claim: null, elements: els, issues: [{ code: 'elements' }], cites: [] };
  cites.add('abcd'); if ((sub.elements || []).some((e) => !pos(e.lambdaD))) cites.add('b10');
  const two = arch === 'B' || arch === 'D';
  if (two && els.length !== 2) return { name: sub.name || '', arch, pfh: null, sil: null, claim: null, elements: els, issues: [{ code: 'two' }], cites: [] };
  let beta = 0;
  if (two) { if (Number.isFinite(num(sub.beta)) && num(sub.beta) >= 0 && num(sub.beta) <= 1 && sub.beta !== '') beta = num(sub.beta); else if (Number.isFinite(num(sub.ccfScore)) && sub.ccfScore !== '') { beta = betaFromScore(sub.ccfScore); cites.add('beta'); } else { beta = 0.1; issues.push({ code: 'beta.default' }); } }
  const t1 = num(sub.t1), t2 = num(sub.t2);
  if (two && !pos(t1)) return { name: sub.name || '', arch, pfh: null, sil: null, claim: null, elements: els, issues: [{ code: 't1' }], cites: [] };
  if (arch === 'D' && !pos(t2)) return { name: sub.name || '', arch, pfh: null, sil: null, claim: null, elements: els, issues: [{ code: 't2' }], cites: [] };
  const lam = arch === 'A' ? archA(els.map((e) => e.l)) : arch === 'B' ? archB(els[0].l, els[1].l, beta, t1) : arch === 'C' ? archC(els) : archD(els[0].l, els[1].l, els[0].dc, els[1].dc, beta, t1, t2);
  const pfh = lam * 1, sil = silFromPfh(pfh), hft = two ? 1 : 0;
  let limit = claim;
  if (Number.isFinite(num(sub.sff)) && sub.sff !== '') { const a = archLimit(num(sub.sff) / 100, hft); cites.add('arch'); limit = limit === null ? a : Math.min(limit, a); if (a === 0) issues.push({ code: 'arch.none', sff: num(sub.sff), hft }); }
  else issues.push({ code: 'sff.missing' });
  if (sil === 0) issues.push({ code: 'pfh.high', pfh });
  return { name: sub.name || '', given: false, arch, elements: els, beta, t1, t2, hft, lambda: lam, pfh, sil, limit, claim: limit === null ? sil : Math.min(sil, limit), issues, cites: [...cites] };
}

/** The whole function to IEC 62061: Σ PFH; the SIL from that, never above the lowest subsystem claim. */
export function combine62061(subs) {
  if (!subs.length || subs.some((s) => !(s.pfh > 0))) return { sil: null, pfh: null };
  const pfh = subs.reduce((a, s) => a + s.pfh, 0), byPfh = silFromPfh(pfh), lowest = Math.min(...subs.map((s) => (s.claim === null ? 3 : s.claim)));
  return { pfh, byPfh, lowestClaim: lowest, sil: Math.min(byPfh, lowest) };
}

/**
 * input = { method: 'iso13849' | 'iec62061', required ('a'…'e' or 1…3), dop, hop, tcycle (ISO: operations a year), c (IEC: operations an hour;
 *   left empty it is nop / (dop · hop) from the three figures above), subsystems: [...] }
 */
export function safetyFunction(input = {}) {
  const iso = input.method !== 'iec62061';
  const n = pos(input.dop) && pos(input.hop) && pos(input.tcycle) ? nop(input) : NaN;
  const c = pos(input.c) ? num(input.c) : pos(input.tcycle) ? 3600 / num(input.tcycle) : NaN;
  const list = input.subsystems || [];
  const ids = new Set();
  if (iso) {
    const subs = list.map((s) => subsystem13849(s, n));
    const total = combine13849(subs);
    subs.forEach((s) => (s.cites || []).forEach((x) => ids.add(x))); if (subs.length > 1) ids.add('series');
    const req = PLS.includes(String(input.required || '').toLowerCase()) ? String(input.required).toLowerCase() : null;
    return { method: 'iso13849', nop: n, subs, ...total, required: req, pass: req && total.pl ? PLS.indexOf(total.pl) >= PLS.indexOf(req) : null, cites: [...ids].map((k) => SF.cites[k]) };
  }
  const subs = list.map((s) => subsystem62061(s, c));
  const total = combine62061(subs);
  subs.forEach((s) => (s.cites || []).forEach((x) => ids.add(x)));
  const req = [1, 2, 3].includes(Number(input.required)) ? Number(input.required) : null;
  return { method: 'iec62061', c, subs, ...total, required: req, pass: req && total.sil !== null ? total.sil >= req : null, cites: [...ids].map((k) => SF.cites[k]) };
}
