/* SPDX-License-Identifier: Apache-2.0 */
/**
 * iec60909.js — the equipment impedances, correction factors and derived currents of IEC 60909-0 (0.12 EC.11; DOM-free), on top of
 * shortcircuit.js (which does the symmetrical-component network solution with the equivalent voltage source c·Un/√3).
 * The standard itself was NOT read. Every formula below was read in a named public source that quotes it (2026-11-24):
 *   [ABB]  ABB Switchgear Manual, 11th ed., ch. 3 "Calculation of short-circuit currents in three-phase systems" (pages as printed)
 *   [PP]   pandapower documentation, short-circuit section (BSD): doc/shortcircuit/ith.rst, ip.rst
 * Voltages kV, powers MVA, impedances Ω as [R, X], currents kA unless said.
 */
import { fault } from './shortcircuit.js';
import { cabs } from './numeric.js';

/** Voltage factor c (IEC 60909-0 Table 1 as printed in [ABB] Table 3-1, p.72). lv6 / lv10: low-voltage systems with a +6 % / +10 % tolerance. */
export const C_FACTOR = { lv6: { max: 1.05, min: 0.95 }, lv10: { max: 1.10, min: 0.95 }, hv: { max: 1.10, min: 1.00 } };
export const cFactor = (kV, { lv = 'lv6', which = 'max' } = {}) => (kV > 1 ? C_FACTOR.hv : C_FACTOR[lv] || C_FACTOR.lv6)[which];

/** Network feeder: ZQ = c·UnQ/(√3·I"kQ) = c·UnQ²/S"kQ; RQ/XQ given (0.1 when unknown, which gives XQ = 0.995 ZQ). [ABB] p.81. */
export function feederZ({ Un, Sk, Ik, c = 1.1, rx = 0.1 }) {
  const Z = Sk > 0 ? c * Un * Un / Sk : c * Un / (Math.sqrt(3) * Ik), X = Z / Math.sqrt(1 + rx * rx);
  return [rx * X, X];
}
/**
 * Two-winding transformer: ZT = ukr/100·UrT²/SrT, RT = uRr/100·UrT²/SrT (or PkrT·UrT²/SrT², PkrT in MW), XT = √(ZT² − RT²);
 * correction KT = 0.95·cmax/(1 + 0.6·xT), xT = XT/(UrT²/SrT). [ABB] p.85-86. Ur is the rated voltage of the side the result is referred to.
 */
export function transformerZ({ Ur, Sr, uk, ur, Pk, cmax = 1.1, correct = true }) {
  const zb = Ur * Ur / Sr, Z = uk / 100 * zb, R = ur != null ? ur / 100 * zb : Pk != null ? Pk * Ur * Ur / (Sr * Sr) : 0, X = Math.sqrt(Math.max(0, Z * Z - R * R));
  const xT = X / zb, KT = correct ? 0.95 * cmax / (1 + 0.6 * xT) : 1;
  return { Z: [R * KT, X * KT], KT, xT, plain: [R, X] };
}
/**
 * Generator feeding the network directly: ZGK = KG·(RG + jX"d), KG = (Un/UrG)·cmax/(1 + x"d·sin φrG). [ABB] p.81.
 * RG when not given is the fictitious RGf = 0.05 X"d (UrG > 1 kV, SrG >= 100 MVA), 0.07 X"d (UrG > 1 kV, below 100 MVA), 0.15 X"d (low voltage). [ABB] p.82.
 */
export function generatorZ({ Un, Ur, Sr, xd2, R, cosphi = 0.8, cmax = 1.1, correct = true }) {
  const U = Ur || Un, X = xd2 * U * U / Sr, rg = R != null ? R : (U > 1 ? (Sr >= 100 ? 0.05 : 0.07) : 0.15) * X;
  const sin = Math.sqrt(Math.max(0, 1 - cosphi * cosphi)), KG = correct ? (Un / U) * cmax / (1 + xd2 * sin) : 1;
  return { Z: [rg * KG, X * KG], KG, plain: [rg, X] };
}
/**
 * Power-station unit with an on-load tap changer, referred to the high-voltage side: ZS = KS·(tr²·ZG + ZTHV),
 * KS = (UnQ²/UrG²)·(UrTLV²/UrTHV²)·cmax/(1 + |x"d − xT|·sin φrG). [ABB] p.83.
 */
export function unitZ({ UnQ, UrG, SrG, xd2, RG, cosphi = 0.8, UrTHV, UrTLV, SrT, uk, ur = 0, cmax = 1.1 }) {
  const XG = xd2 * UrG * UrG / SrG, rg = RG != null ? RG : 0, zbT = UrTHV * UrTHV / SrT, ZT = uk / 100 * zbT, RT = ur / 100 * zbT, XT = Math.sqrt(Math.max(0, ZT * ZT - RT * RT));
  const tr2 = (UrTHV / UrTLV) ** 2, sin = Math.sqrt(Math.max(0, 1 - cosphi * cosphi));
  const KS = (UnQ * UnQ) / (UrG * UrG) * (UrTLV * UrTLV) / (UrTHV * UrTHV) * cmax / (1 + Math.abs(xd2 - XT / zbT) * sin);
  return { Z: [KS * (tr2 * rg + RT), KS * (tr2 * XG + XT)], KS };
}

/** κ = 1.02 + 0.98·e^(−3R/X). [ABB] p.74. */
export const kappa = (rx) => 1.02 + 0.98 * Math.exp(-3 * rx);
/**
 * Peak current ip = κ·√2·I"k. In a meshed network, method (b): 1.15·κ with R/X at the fault, no more than 1.8 in low voltage and 2.0 above. [ABB] p.74; [PP] ip.rst.
 */
export function peak(Ik, R, X, { meshed = false, lv = false } = {}) {
  const k0 = kappa(X > 0 ? R / X : Infinity), k = meshed ? Math.min(1.15 * k0, lv ? 1.8 : 2.0) : k0;
  return { ip: k * Math.SQRT2 * Ik, kappa: k, kappaPlain: k0 };
}
/**
 * Thermal equivalent current Ith = I"k·√(m + n). Far from generators n = 1 and
 * m = [e^(4·f·Tk·ln(κ−1)) − 1] / (2·f·Tk·ln(κ−1)). [PP] ith.rst. The near-generator n was not found in a public source: n is the caller's.
 */
export function mFactor(k, Tk, f = 50) { const a = Math.log(Math.max(k - 1, 1e-12)), d = 2 * f * Tk * a; return Math.abs(d) < 1e-12 ? 1 : (Math.exp(2 * d) - 1) / d; }
export const thermal = (Ik, k, Tk, f = 50, n = 1) => { const m = mFactor(k, Tk, f); return { Ith: Ik * Math.sqrt(m + n), m, n }; };
/** Decay factor µ of a generator's breaking current Ib = µ·I"kG for the least time delay tmin (s); µ <= 1. [ABB] p.77. ratio = I"kG/IrG. */
export function mu(ratio, tmin = 0.1) {
  const rows = [[0.02, 0.84, 0.26, 0.26], [0.05, 0.71, 0.51, 0.30], [0.10, 0.62, 0.72, 0.32], [0.25, 0.56, 0.94, 0.38]];
  if (!(ratio > 2)) return 1;   // the curves start at I"kG/IrG = 2: below that µ = 1
  const at = (r) => Math.min(1, r[1] + r[2] * Math.exp(-r[3] * ratio));
  if (tmin <= rows[0][0]) return at(rows[0]); if (tmin >= rows[3][0]) return at(rows[3]);
  for (let i = 1; i < rows.length; i++) if (tmin <= rows[i][0]) { const a = rows[i - 1], b = rows[i], w = (tmin - a[0]) / (b[0] - a[0]); return at(a) + w * (at(b) - at(a)); }
  return 1;
}

/**
 * One fault the IEC 60909 way on a prepared per-unit system (see lib/grid/model.js faultSystem, which applies KT / KG and refers every
 * voltage level to the fault bus through the rated ratios). c is cmax (largest current) or cmin (smallest).
 * → shortcircuit.js fault() result + { Ik2 (kA, I"k), ip (kA), kappa, Ib, Ik (steady, far from generators = I"k), Ith, Sk (MVA), rx, far: true }
 */
export function iecFault(sys, zb, { type = '3ph', at, c = 1.1, zf, meshed = false, Tk = 1, f = 50 } = {}) {
  const r = fault(sys, zb, { type, at, c, zf: zf || [0, 0] });
  if (!r.ok) return r;
  const k = zb.idx.get(at), Z1 = zb.Z1[k][k], kV = sys.buses[k].kV, I = r.Ik != null ? r.Ik / 1000 : null;
  const pk = peak(I ?? r.Ik_pu, Z1[0], Z1[1], { meshed, lv: kV != null && kV <= 1 });
  const th = thermal(I ?? r.Ik_pu, pk.kappa, Tk, f, 1);
  return { ...r, Ik2: I, ip: I != null ? pk.ip : null, ipPu: pk.kappa * Math.SQRT2 * r.Ik_pu, kappa: pk.kappa, Ib: I, IkSteady: I, Ith: I != null ? th.Ith : null, m: th.m, Sk: I != null && kV ? Math.sqrt(3) * kV * I : null, rx: Z1[1] > 0 ? Z1[0] / Z1[1] : Infinity, Zk: [Z1[0], Z1[1]], zk: cabs(Z1), far: true };
}
