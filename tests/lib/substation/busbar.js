/* SPDX-License-Identifier: Apache-2.0 */
/**
 * busbar.js — short-circuit forces on rigid and flexible busbars, the method of IEC 60865-1 (0.12 EC.13). DOM-free, 64-bit, SI units
 * (m, N, Pa, kg, s, A, Hz). A calculation aid, not an approval. The standard itself was NOT read: every formula is the form printed in the
 * ABB Switchgear Manual section 4.2 (cites IEC 60865-1:1993, printed pages in brackets) and CIGRE TB 214 (2002); see standards.js. Where a
 * quantity is a chart in the standard (V_sigma, V_F, V_r against fc/f, psi, delta_m) the engine says what it did instead, in `marks`.
 *
 * Rigid (A p.123-128, B eq. 2.2-2.4):
 *   Fm3 = mu0/(2 pi) (sqrt(3)/2) ip3^2 l / am     Fm2 = mu0/(2 pi) ip2^2 l / am        (three-phase, two-phase: force between conductors, N)
 *   Fs  = mu0/(2 pi) (ip/n)^2 ls / as                                                  (between the n sub-conductors of one phase)
 *   sigma_m = V_sigma V_r beta Fm l / (8 Z)    sigma_s = V_sigma_s V_r Fs ls / (16 Zs)    sigma_tot = sigma_m + sigma_s <= q Rp0.2, sigma_s <= Rp0.2
 *   Fd = V_F V_r alpha Fm       fc = gamma / l^2 sqrt(E J / m')         (A p.127)
 * Flexible (A p.133-143):
 *   F' = mu0/(2 pi) 0.75 I"k3^2/a (lc/l);  r = F'/(gn m');  delta1 = atan r;  bc = m' gn l^2/(8 Fst);  T = 2 pi sqrt(0.8 bc/gn)
 *   Tres = T / {(1+r^2)^(1/4) [1 - (pi^2/64)(delta1/90 deg)^2]};  N = 1/(S l) + 1/(Es A);  Es = E [0.3 + 0.7 sin(Fst/(A sigma_fin) 90 deg)] below sigma_fin = 50 N/mm2
 *   zeta = (gn m' l)^2/(24 Fst^3 N);  delta_k = delta1 [1 - cos(360 deg Tk11/Tres)] up to Tk11/Tres = 0.5, then 2 delta1; Tk11 = Tk1 capped at 0.4 T
 *   phi = 3 (sqrt(1+r^2) - 1) for Tk11 >= Tres/4, else 3 (r sin dk + cos dk - 1);  Ft = Fst (1 + phi psi) (x 1.1 for bundles);  Ff = 1.2 Fst sqrt(1 + 8 zeta dm/180 deg)
 *   bh = CF CD bc sin(delta1);  CF = 1.05 (r <= 0.8), 0.97 + 0.1 r, 1.15 (r >= 1.8);  CD = sqrt(1 + (3/8)(l/bc)^2 (eps_ela + eps_th));  eps_ela = N (Ft - Fst)
 *   eps_th = cth (I"k3/A)^2 Tres/4 (Tk11 >= Tres/4) else cth (I"k3/A)^2 Tk11;  amin = a - 2 bh
 */
import { BUSBAR_SUPPORT } from './standards.js';

export const MU0 = 4e-7 * Math.PI;
const K = MU0 / (2 * Math.PI);          // 2e-7
const GN = 9.80665;
const DEG = Math.PI / 180;
const fin = (v) => Number.isFinite(v);
const need = (o, keys) => keys.filter((k) => !(fin(o[k]) && o[k] > 0));

/** Section factor q of the plastic-deformation reserve (A p.128): rectangular 1.5; tube 1.7 [1-(1-2s/D)^3]/[1-(1-2s/D)^4]. A solid round bar: give q yourself. */
export function sectionFactorQ(kind, { D, s } = {}) {
  if (kind === 'rect') return 1.5;
  if (kind === 'tube') { const x = 1 - 2 * s / D; return 1.7 * (1 - x ** 3) / (1 - x ** 4); }
  return null;
}
/** Force per metre between two parallel conductors (N/m): mu0/(2 pi) i1 i2 / a. */
export const forcePerMetre = (i1, i2, a) => K * i1 * i2 / a;

/** Rigid busbars. g = { phases: 3 | 2, ip (peak short-circuit current, A), l, a, am?, n, as?, ls?, Z, Zs?, support, Rp02, RpPrime02?, q, autoReclose?, E?, J?, mPrime?, vsVr?, vfVr? } */
export function rigid(g) {
  const marks = [];
  const miss = need(g, ['ip', 'l', 'a', 'Z', 'Rp02', 'q']);
  const sup = BUSBAR_SUPPORT[g.support];
  if (!sup) miss.push('support');
  if (miss.length) return { ok: false, bad: miss };
  const n = g.n >= 1 ? Math.floor(g.n) : 1, am = g.am ?? g.a, ph = g.phases === 2 ? 2 : 3;
  const Fm = ph === 3 ? K * (Math.sqrt(3) / 2) * g.ip ** 2 * g.l / am : K * g.ip ** 2 * g.l / am;
  const VsVr = g.vsVr ?? (g.autoReclose && ph === 3 ? 1.8 : 1);
  marks.push(g.vsVr ? 'vsVrGiven' : 'vsVrRule');
  const sigmaM = VsVr * sup.beta * Fm * g.l / (8 * g.Z);
  let Fs = null, sigmaS = null;
  if (n > 1) {
    if (!(g.as > 0 && g.ls > 0 && g.Zs > 0)) return { ok: false, bad: ['as', 'ls', 'Zs'].filter((k) => !(g[k] > 0)) };
    Fs = K * (g.ip / n) ** 2 * g.ls / g.as;
    sigmaS = VsVr * Fs * g.ls / (16 * g.Zs);
  }
  const sigmaTot = sigmaM + (sigmaS || 0);
  // V_F V_r without a frequency calculation (A p.125): 1 for sigma_tot >= 0.8 R'p0.2, else 0.8 R'p0.2 / sigma_tot, capped 2.0 (two-phase) or 2.7 (three-phase)
  let VfVr = g.vfVr, vfSource = 'given';
  if (!fin(VfVr)) {
    vfSource = 'rule';
    const rp = g.RpPrime02 ?? g.Rp02;
    if (g.RpPrime02 === undefined) marks.push('rpPrimeAssumed');
    VfVr = sigmaTot >= 0.8 * rp ? 1 : Math.min(0.8 * rp / sigmaTot, ph === 3 ? 2.7 : 2.0);
  }
  marks.push(vfSource === 'given' ? 'vfVrGiven' : 'vfVrRule');
  const FdA = VfVr * sup.alphaA * Fm, FdB = VfVr * sup.alphaB * Fm;
  let fc = null;
  if (g.E > 0 && g.J > 0 && g.mPrime > 0) fc = sup.gamma / (g.l * g.l) * Math.sqrt(g.E * g.J / g.mPrime);
  const bendOk = sigmaTot <= g.q * g.Rp02, subOk = sigmaS === null || sigmaS <= g.Rp02;
  return { ok: true, phases: ph, Fm, Fs, sigmaM, sigmaS, sigmaTot, limitTot: g.q * g.Rp02, limitSub: g.Rp02, bendOk, subOk, passes: bendOk && subOk, VsVr, VfVr, alphaA: sup.alphaA, alphaB: sup.alphaB, beta: sup.beta, gamma: sup.gamma, FdA, FdB, Fd: Math.max(FdA, FdB), fc, marks };
}

/** Flexible busbars (a span between strain insulators). g = { Ik3 (A, initial symmetrical), Tk1 (s), a, l, lc, mPrime (kg/m, whole span incl. fittings spread out), Fst (N, static pull), S (N/m span stiffness of the supports),
 *  E (Pa), A (m2 total cross section), cth, bundle?, psi?, deltaM? } */
export function flexible(g) {
  const marks = [];
  const miss = need(g, ['Ik3', 'Tk1', 'a', 'l', 'lc', 'mPrime', 'Fst', 'E', 'A', 'cth']);
  if (!(g.S > 0 || g.N > 0)) miss.push('S');
  if (miss.length) return { ok: false, bad: miss };
  const Fp = K * 0.75 * g.Ik3 ** 2 / g.a * (g.lc / g.l);          // F' per metre
  const r = Fp / (GN * g.mPrime), d1 = Math.atan(r);
  const bc = g.mPrime * GN * g.l * g.l / (8 * g.Fst);
  const T = 2 * Math.PI * Math.sqrt(0.8 * bc / GN);
  const Tres = T / (Math.pow(1 + r * r, 0.25) * (1 - (Math.PI ** 2 / 64) * (d1 / (90 * DEG)) ** 2));
  const sigFin = 50e6;
  const Es = g.Fst / g.A >= sigFin ? g.E : g.E * (0.3 + 0.7 * Math.sin(g.Fst / (g.A * sigFin) * 90 * DEG));
  const N = g.N > 0 ? g.N : 1 / (g.S * g.l) + 1 / (Es * g.A);   // g.N: the stiffness norm of the standard's tables, when the person has it
  if (g.N > 0) marks.push('nGiven');
  const zeta = (GN * g.mPrime * g.l) ** 2 / (24 * g.Fst ** 3 * N);
  const Tk11 = Math.min(g.Tk1, 0.4 * T);
  const ratio = Tk11 / Tres;
  const dk = ratio <= 0.5 ? d1 * (1 - Math.cos(2 * Math.PI * ratio)) : 2 * d1;
  const phi = Tk11 >= Tres / 4 ? 3 * (Math.sqrt(1 + r * r) - 1) : 3 * (r * Math.sin(dk) + Math.cos(dk) - 1);
  let psi = g.psi;
  if (!fin(psi)) { psi = 1; marks.push('psiAssumed'); } else marks.push('psiGiven');
  const Ft = g.Fst * (1 + phi * psi) * (g.bundle ? 1.1 : 1);
  // swing-out angle: an input; otherwise the closed form of CIGRE TB 214 p.119 (acos(1 - r sin dk) for a fault shorter than Tres, else 2 delta1)
  let dm = g.deltaM !== undefined ? g.deltaM * DEG : null;
  if (dm === null) { dm = g.Tk1 < Tres ? Math.acos(Math.max(-1, 1 - r * Math.sin(dk))) : 2 * d1; marks.push('deltaMFormula'); } else marks.push('deltaMGiven');
  const needFall = r > 0.6 && dm >= 70 * DEG;
  const Ff = needFall ? 1.2 * g.Fst * Math.sqrt(1 + 8 * zeta * dm / Math.PI) : null;
  const CF = r <= 0.8 ? 1.05 : r >= 1.8 ? 1.15 : 0.97 + 0.1 * r;
  const epsEla = N * (Ft - g.Fst);
  const epsTh = Tk11 >= Tres / 4 ? g.cth * (g.Ik3 / g.A) ** 2 * Tres / 4 : g.cth * (g.Ik3 / g.A) ** 2 * Tk11;
  const CD = Math.sqrt(1 + (3 / 8) * (g.l / bc) ** 2 * (epsEla + epsTh));
  let bh = null;
  if (dm >= d1) bh = CF * CD * bc * Math.sin(d1); else marks.push('bhNotBuilt');
  const amin = bh === null ? null : g.a - 2 * bh;
  return { ok: true, Fp, r, delta1: d1 / DEG, bc, T, Tres, Es, N, zeta, Tk11, deltaK: dk / DEG, phi, psi, Ft, deltaM: dm / DEG, Ff, needFall, CF, CD, epsEla, epsTh, bh, amin, marks };
}
