/* SPDX-License-Identifier: Apache-2.0 */
/**
 * budget.js — system chain budget, link budget and radar range (0.12 EC.8).
 * Sources: noise figure cascade (Friis, "Noise figures of radio receivers", Proc. IRE 1944; Pozar §10.1), third-order intercept and 1 dB compression
 * cascades (Pozar §10.3; Razavi, RF Microelectronics, ch. 2: 1/IIP3² cascade in amplitude, here in power, the worst case of in-phase addition),
 * free-space path loss (Friis transmission equation, Pozar §14.1), plane-earth two-ray loss (Rappaport, Wireless Communications, §4.6),
 * radar range equation (Skolnik, Introduction to Radar Systems; Pozar §14.?). Powers are dBm, gains dB, frequencies Hz, distances m.
 * The cascade of P1dB and IP3 is an approximation that assumes each stage is a weakly nonlinear power series; the panel says so.
 */
import { C0, K_B, T0, db10, fromDb10, cabs, C, polar, cadd, cabs2 } from './cx.js';

/** Thermal noise floor (dBm) of a bandwidth B at temperature T: 10 log10(k T B / 1 mW). −173.98 dBm/Hz at 290 K. */
export const noiseFloorDbm = (bandwidthHz, tempK = T0) => db10((K_B * tempK * bandwidthHz) / 1e-3);
/** An attenuator or any passive part at 290 K: gain −L, noise figure L (Pozar §10.1: F = L for a lossy line at the reference temperature). */
export const passive = (name, lossDb) => ({ name, gainDb: -lossDb, nfDb: lossDb });

/**
 * chain(stages, { pinDbm, bandwidthHz, snrDb, tempK })
 * stage = { name, gainDb, nfDb, oip3Dbm?, iip3Dbm?, op1dbDbm?, ip1dbDbm? }  (give either the input- or the output-referred figure, or none)
 * Returns per-stage cumulative gain, cumulative noise figure, level at the stage output, and compression headroom, then totals: gain, NF, IIP3, OIP3,
 * input P1dB, output P1dB, noise floor, sensitivity for the wanted SNR, output signal, IM3 level, SFDR (two-tone, (2/3)(IIP3 − floor)).
 */
export function chain(stages, { pinDbm = -60, bandwidthHz = 1e6, snrDb = 10, tempK = T0 } = {}) {
  const rows = [], problems = [];
  let g = 1, f = 1, invIip3 = 0, invIp1 = 0, haveIp3 = false, haveP1 = false, gDb = 0;
  stages.forEach((st, idx) => {
    const gl = fromDb10(st.gainDb), fl = fromDb10(st.nfDb);
    if (!(fl >= 1 - 1e-12)) problems.push({ stage: idx, why: 'nfBelowZero' });
    f += (fl - 1) / g;                                            // Friis
    const iip3 = Number.isFinite(st.iip3Dbm) ? st.iip3Dbm : Number.isFinite(st.oip3Dbm) ? st.oip3Dbm - st.gainDb : null;
    if (iip3 !== null) { invIip3 += g / fromDb10(iip3); haveIp3 = true; }  // g is the gain BEFORE this stage
    const ip1 = Number.isFinite(st.ip1dbDbm) ? st.ip1dbDbm : Number.isFinite(st.op1dbDbm) ? st.op1dbDbm - st.gainDb + 1 : null;
    if (ip1 !== null) { invIp1 += g / fromDb10(ip1); haveP1 = true; }
    g *= gl; gDb += st.gainDb;
    const levelOut = pinDbm + gDb;
    rows.push({ name: st.name || String(idx + 1), gainDb: st.gainDb, nfDb: st.nfDb, cumGainDb: gDb, cumNfDb: db10(f), levelOutDbm: levelOut,
      ip1dbDbm: ip1, iip3Dbm: iip3, headroomDb: null });
  });
  // headroom of each stage = its own output P1dB − the level at its output (stage-level view)
  rows.forEach((r, i) => { const st = stages[i], op1 = Number.isFinite(st.op1dbDbm) ? st.op1dbDbm : Number.isFinite(st.ip1dbDbm) ? st.ip1dbDbm + st.gainDb - 1 : null; r.headroomDb = op1 === null ? null : op1 - r.levelOutDbm; });
  const nfDb = db10(f), floorIn = noiseFloorDbm(bandwidthHz, tempK) + nfDb;
  const iip3 = haveIp3 ? db10(1 / invIip3) : null, ip1 = haveP1 ? db10(1 / invIp1) : null;
  const out = { rows, problems, gainDb: gDb, nfDb, noiseFloorInDbm: floorIn, noiseFloorOutDbm: floorIn + gDb, sensitivityDbm: floorIn + snrDb,
    iip3Dbm: iip3, oip3Dbm: iip3 === null ? null : iip3 + gDb, ip1dbDbm: ip1, op1dbDbm: ip1 === null ? null : ip1 + gDb - 1, pinDbm, poutDbm: pinDbm + gDb,
    snrOutDb: pinDbm - floorIn, bandwidthHz, tempK };
  // third-order products for two equal tones, each at pinDbm: P_IM3,out = 3 Pout − 2 OIP3
  if (out.oip3Dbm !== null) { out.im3OutDbm = 3 * out.poutDbm - 2 * out.oip3Dbm; out.im3Dbc = out.im3OutDbm - out.poutDbm; out.sfdrDb = (2 / 3) * (iip3 - floorIn); out.imInputDbm = 3 * pinDbm - 2 * iip3; }
  out.compressed = out.ip1dbDbm !== null && pinDbm > out.ip1dbDbm;
  return out;
}

/** Free-space path loss: 20 log10(4π d/λ) (Friis). 92.45 dB at 1 GHz and 1 km. */
export const fsplDb = (d, f) => 20 * Math.log10((4 * Math.PI * d * f) / C0);
/**
 * Plane-earth two-ray path loss: the exact field sum of the direct and the ground-reflected ray, each with its OWN spreading,
 *   E ~ (λ / 4π) | e^{−jk d1} / d1 + Γ e^{−jk d2} / d2 |,   d1 = √(d² + (ht − hr)²), d2 = √(d² + (ht + hr)²), Γ = −1 for a grazing perfectly conducting ground,
 * so the loss is −20 log10 of that (Rappaport, Wireless Communications, §4.6; Parsons, The Mobile Radio Propagation Channel, §2). Heights ht, hr (m).
 * (Fixed 2026-11-25: round 1 used 1/d1 for both rays, i.e. |1 + Γ e^{−jΔφ}| λ/(4π d1); it differs from the field sum by the factor d1/d2 on the reflected ray, about 0.003 dB in the cases tried.)
 * The far-field limit is Pr = Pt Gt Gr (ht hr)²/d⁴ (Rappaport 4.6), independent of frequency.
 */
export function twoRayLossDb(d, f, ht, hr, gamma = -1) {
  const lam = C0 / f, k = (2 * Math.PI) / lam, d1 = Math.hypot(d, hr - ht), d2 = Math.hypot(d, hr + ht);
  const a = polar(1 / d1, -k * d1), b = polar(gamma / d2, -k * d2), sum = cadd(a, b), g = cabs2(sum) * (lam / (4 * Math.PI)) ** 2;
  return -db10(g);
}
/**
 * linkBudget({ ptDbm, gtDb, grDb, f, d, extraLossDb, model: 'free'|'tworay', ht, hr, gasDbPerKm, bandwidthHz, nfDb, snrDb, tempK })
 * → path loss, received power, noise floor, sensitivity, margin, and the range at which the margin is 0 for the free-space model (closed form) or by search for two-ray.
 */
export function linkBudget(o) {
  const { ptDbm, gtDb = 0, grDb = 0, f, d, extraLossDb = 0, model = 'free', ht = 1, hr = 1, gasDbPerKm = 0, bandwidthHz = 1e6, nfDb = 5, snrDb = 10, tempK = T0 } = o;
  const pl = (dist) => (model === 'tworay' ? twoRayLossDb(dist, f, ht, hr) : fsplDb(dist, f)) + (gasDbPerKm * dist) / 1000;
  const sens = noiseFloorDbm(bandwidthHz, tempK) + nfDb + snrDb, eirp = ptDbm + gtDb;
  const prAt = (dist) => eirp + grDb - pl(dist) - extraLossDb;
  const res = { pathLossDb: pl(d), eirpDbm: eirp, prDbm: prAt(d), sensitivityDbm: sens, noiseFloorDbm: noiseFloorDbm(bandwidthHz, tempK) + nfDb, marginDb: prAt(d) - sens, model };
  // largest range with margin ≥ 0: free space closed form (no gas loss); otherwise bisection on a falling loss (two-ray has fades, so the last crossing from far away is searched)
  if (model === 'free' && !gasDbPerKm) res.maxRangeM = (C0 / (4 * Math.PI * f)) * 10 ** ((eirp + grDb - extraLossDb - sens) / 20);
  else {
    let lo = 1, hi = 1e7;
    if (prAt(lo) < sens) res.maxRangeM = 0; else { for (let i = 0; i < 200; i++) { const mid = Math.sqrt(lo * hi); if (prAt(mid) >= sens) lo = mid; else hi = mid; } res.maxRangeM = lo; }
  }
  return res;
}
/**
 * Radar range (monostatic): received power Pr = Pt G² λ² σ /((4π)³ R⁴ L); noise floor kT0 B F; SNR = Pr/(kT0BF); with n pulses integrated coherently SNR gains 10 log n.
 * Rmax = [Pt G² λ² σ n /((4π)³ k T0 B F L SNRmin)]^{1/4}. Skolnik. Range resolution c/(2B), unambiguous range c/(2 PRF).
 */
export function radar({ ptW, gainDb, f, rcsM2, bandwidthHz, nfDb = 3, lossDb = 0, snrMinDb = 13, pulses = 1, prfHz = null, rangeM = null, tempK = T0 }) {
  const lam = C0 / f, G = fromDb10(gainDb), L = fromDb10(lossDb), F = fromDb10(nfDb), n = Math.max(1, pulses);
  const noiseW = K_B * tempK * bandwidthHz * F, snrMin = fromDb10(snrMinDb);
  const k = (ptW * G * G * lam * lam * rcsM2 * n) / ((4 * Math.PI) ** 3 * L);
  const rmax = (k / (noiseW * snrMin)) ** 0.25;
  const out = { lambda: lam, noiseW, noiseDbm: db10(noiseW / 1e-3), maxRangeM: rmax, rangeResolutionM: C0 / (2 * bandwidthHz), unambiguousM: prfHz ? C0 / (2 * prfHz) : null, integrationGainDb: db10(n) };
  if (rangeM) { const pr = (ptW * G * G * lam * lam * rcsM2) / ((4 * Math.PI) ** 3 * rangeM ** 4 * L); out.prDbm = db10(pr / 1e-3); out.snrDb = db10((pr * n) / noiseW); }
  if (prfHz && rmax > out.unambiguousM) out.ambiguous = true;
  return out;
}
