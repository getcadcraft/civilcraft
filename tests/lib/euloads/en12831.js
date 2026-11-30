/* SPDX-License-Identifier: Apache-2.0 */
/**
 * en12831.js — the design heat load of rooms and of the building by the EN 12831-1:2017 standard method (0.12 SU.1979). Host-free, 64-bit.
 * The method's equations in our own code; no table of the standard is here. Every national value is a parameter (profiles.js) the designer supplies.
 * One building = one building entity = one ventilation zone.
 *
 *   heatLoad(rooms, P) → { rooms: [...], building, zone, thetaE }
 *     rooms: [{ id, name, area, volume, envArea?, heated = true, theta (°C; an unheated room's assumed temperature), parts: [{ name, kind, exposure:
 *              'outside' | 'ground' | 'adjacent' | 'neighbour', area, u, adj (room id), uEquiv? (ground parts) }],
 *              nMin?, qSup = 0, qExh = 0, qComb = 0, qTransfer = 0, thetaTransfer?, qOpen = 0, qAtd = 0 (m³/h each), gain = 0 (W) }]
 *     P: { thetaE (°C, the external design temperature already corrected), thetaEm (annual mean external temperature), dUtb (W/m²K), fThetaAnn, fGw,
 *          nMin (1/h), qEnv50 (m³/(h·m²)), fQv, fFac, fDir, vLeak, dpAtd (Pa), fIz, etaRec (0…1), phiHu (W/m²), thetaNeighbour (°C) }
 *
 *   Transmission (W/K), room i at θi, outside at θe:
 *     H_ie  = Σ A (U + ΔU_TB)                                   outside parts (correction factors f_U and f_ie = 1: rooms under 4 m, see `tall`)
 *     H_ia  = Σ A U (θi − θadj) / (θi − θe)                     parts to a HEATED room at another temperature (0 at the same temperature)
 *     H_iae = Σ A (U + ΔU_TB) (θi − θu) / (θi − θe)             parts to an UNHEATED room at its assumed temperature θu
 *     H_iaBE= Σ A U (θi − θn) / (θi − θe)                       parts to a neighbouring building entity at θn
 *     H_ig  = f_θann Σ A U_equiv (θi − θe,m) / (θi − θe) f_GW   ground parts
 *     Φ_T,i = (H_ie + H_ia + H_iae + H_iaBE + H_ig)(θi − θe)
 *   Ventilation (m³/h; ρ·cp = 0.34 Wh/m³K), the zone first:
 *     q_ATD,50,z = q_ATD,design,z (50 / Δp_ATD)^v_leak
 *     f_e,z      = 1 / (1 + (f_fac / f_qv) ((q_exh,z + q_comb,z − q_sup,z) / (q_env,50 A_env,z + q_ATD,50,z))²)
 *     q_inf-add,z= (q_env,50 A_env,z + q_ATD,50,z) f_qv f_e,z
 *     q_env,z    = max(q_exh,z + q_comb,z − q_sup,z ; 0) + q_inf-add,z
 *     a_ATD,z    = q_ATD,50,z / (q_ATD,50,z + q_env,50 A_env,z);  q_leak,z = (1 − a_ATD,z) q_env,z;  q_ATD,z = a_ATD,z q_env,z
 *   then each room:
 *     q_leak+ATD,i = q_leak,z A_env,i / A_env,z + q_ATD,z q_ATD,design,i / q_ATD,design,z
 *     q_env,i      = (q_inf-add,z / q_env,z) min(q_env,z ; q_leak+ATD,i f_dir) + ((q_env,z − q_inf-add,z) / q_env,z) q_leak+ATD,i
 *     q_techn,i    = max(q_sup,i + q_transfer,i ; q_exh,i + q_comb,i);   q_min,i = n_min V_i
 *     θ_rec,z      = θe + η_rec (θ_exh,z − θe),  θ_exh,z = the extract-flow-weighted room temperature
 *     Φ_V,i = 0.34 [ max(q_env,i + q_open,i ; q_min,i − q_techn,i)(θi − θe) + q_sup,i (θi − θ_rec,z) + q_transfer,i (θi − θ_transfer,i) ]
 *     the room's share of Φ_V,z = 0.34 [ max(q_leak+ATD,i + q_open,i ; f_i-z q_min,i − q_techn,i)(θi − θe) + the same supply and transfer terms ]
 *   Room: Φ_HL,i = Φ_T,i + Φ_V,i + A_i φ_hu − Φ_gain,i
 *   Building: Φ_HL,build = Σ (Φ_T,ie + Φ_T,iae + Φ_T,ig) + Φ_V,z + Σ Φ_hu − Σ Φ_gain   (flows between its own heated rooms cancel and are left out;
 *     flows to a neighbouring entity are shown but, as in the method's building sum, not added)
 *
 *   externalDesign({ thetaRef, gradient, hBuild, hRef, tau, kTau, d0, dMax, dMin }) → { theta0, dTau, theta }
 *     θe,0 = θe,ref + G (h_build − h_ref);  Δθe,τ = max(min(k_τ τ + Δθ0 ; Δθmax) ; Δθmin);  θe = θe,0 + Δθe,τ   (the correction is 0 unless k_τ is given)
 *   timeConstant({ cEff, volume, H }) → τ in hours = c_eff V / H   (c_eff in Wh/m³K)
 */
export const RHO_CP = 0.34;   // Wh/(m³K), the method's constant for air
export const TALL = 4;        // m: from this room height the method corrects the temperatures (not applied here; such rooms are flagged)

export function externalDesign({ thetaRef, gradient = 0, hBuild = 0, hRef = 0, tau = null, kTau = null, d0 = 0, dMax = 0, dMin = 0 }) {
  const theta0 = thetaRef + (Number.isFinite(gradient) ? gradient : 0) * ((Number.isFinite(hBuild) ? hBuild : 0) - (Number.isFinite(hRef) ? hRef : 0));
  const dTau = Number.isFinite(kTau) && kTau !== null && Number.isFinite(tau) && tau !== null ? Math.max(Math.min(kTau * tau + d0, dMax), dMin) : 0;
  return { theta0, dTau, theta: theta0 + dTau };
}
export const timeConstant = ({ cEff, volume, H }) => (cEff > 0 && volume > 0 && H > 0 ? (cEff * volume) / H : null);

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const N = (x, d = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : d);

export function heatLoad(rooms, P) {
  const thetaE = P.thetaE, byId = new Map(rooms.map((r) => [r.id, r]));
  const heated = rooms.filter((r) => r.heated !== false);
  const envOf = (r) => (Number.isFinite(r.envArea) ? r.envArea : sum(r.parts, (p) => (p.exposure === 'outside' || (p.exposure === 'adjacent' && byId.get(p.adj)?.heated === false) ? p.area : 0)));
  // ---- the ventilation zone
  const z = { envArea: sum(heated, envOf), qExh: sum(heated, (r) => N(r.qExh)), qComb: sum(heated, (r) => N(r.qComb)), qSup: sum(heated, (r) => N(r.qSup)), qAtdDesign: sum(heated, (r) => N(r.qAtd)) };
  z.qAtd50 = z.qAtdDesign > 0 ? z.qAtdDesign * Math.pow(50 / P.dpAtd, P.vLeak) : 0;
  z.leak50 = P.qEnv50 * z.envArea + z.qAtd50;
  z.unbalance = z.qExh + z.qComb - z.qSup;
  z.fE = z.leak50 > 0 ? 1 / (1 + (P.fFac / P.fQv) * Math.pow(z.unbalance / z.leak50, 2)) : 0;
  z.qInfAdd = z.leak50 * P.fQv * z.fE;
  z.qEnv = Math.max(z.unbalance, 0) + z.qInfAdd;
  z.aAtd = z.leak50 > 0 ? z.qAtd50 / z.leak50 : 0;
  z.qLeak = (1 - z.aAtd) * z.qEnv; z.qAtd = z.aAtd * z.qEnv;
  const exhT = sum(heated, (r) => N(r.qExh) * r.theta);
  z.thetaExh = z.qExh > 0 ? exhT / z.qExh : null;
  z.thetaRec = z.thetaExh !== null && P.etaRec > 0 ? thetaE + P.etaRec * (z.thetaExh - thetaE) : thetaE;

  const out = rooms.map((r) => {
    if (r.heated === false) return { id: r.id, name: r.name, heated: false, theta: r.theta, area: r.area, volume: r.volume, total: 0 };
    const dT = r.theta - thetaE;
    const rows = r.parts.map((p) => {
      const adj = p.exposure === 'adjacent' ? byId.get(p.adj) : null;
      let path, U = p.u, f = 1, extra = 1;
      if (p.exposure === 'outside') { path = 'ie'; U = p.u + P.dUtb; }
      else if (p.exposure === 'ground') { path = 'ig'; U = Number.isFinite(p.uEquiv) ? p.uEquiv : p.u; f = dT !== 0 ? (r.theta - P.thetaEm) / dT : 0; extra = P.fThetaAnn * P.fGw; }
      else if (p.exposure === 'neighbour') { path = 'iaBE'; f = dT !== 0 ? (r.theta - P.thetaNeighbour) / dT : 0; }
      else if (adj && adj.heated === false) { path = 'iae'; U = p.u + P.dUtb; f = dT !== 0 ? (r.theta - adj.theta) / dT : 0; }
      else { path = 'ia'; f = adj && dT !== 0 ? (r.theta - adj.theta) / dT : 0; }
      const H = p.area * U * f * extra;
      return { name: p.name, kind: p.kind, exposure: p.exposure, adj: p.adj ?? null, area: p.area, u: p.u, uUsed: U, f: f * extra, path, H, phi: H * dT };
    });
    const H = { ie: 0, ia: 0, iae: 0, iaBE: 0, ig: 0 };
    for (const x of rows) H[x.path] += x.H;
    const phiT = (H.ie + H.ia + H.iae + H.iaBE + H.ig) * dT;
    // ---- ventilation of the room
    const env = envOf(r), qAtdI = N(r.qAtd), qSup = N(r.qSup), qExh = N(r.qExh), qComb = N(r.qComb), qTr = N(r.qTransfer), qOpen = N(r.qOpen);
    const qLeakAtd = (z.envArea > 0 ? (z.qLeak * env) / z.envArea : 0) + (z.qAtdDesign > 0 ? (z.qAtd * qAtdI) / z.qAtdDesign : 0);
    const qEnv = z.qEnv > 0 ? (z.qInfAdd / z.qEnv) * Math.min(z.qEnv, qLeakAtd * P.fDir) + ((z.qEnv - z.qInfAdd) / z.qEnv) * qLeakAtd : 0;
    const qTechn = Math.max(qSup + qTr, qExh + qComb), qMin = N(r.nMin, P.nMin) * r.volume;
    const thetaTr = N(r.thetaTransfer, r.theta);
    const mech = qSup * (r.theta - z.thetaRec) + qTr * (r.theta - thetaTr);
    const qOut = Math.max(qEnv + qOpen, qMin - qTechn), qOutZone = Math.max(qLeakAtd + qOpen, P.fIz * qMin - qTechn);
    const phiV = RHO_CP * (qOut * dT + mech), phiVzone = RHO_CP * (qOutZone * dT + mech);
    const phiHu = r.area * N(P.phiHu), gain = N(r.gain);
    const total = phiT + phiV + phiHu - gain;
    return { id: r.id, name: r.name, heated: true, theta: r.theta, area: r.area, volume: r.volume, tall: r.height >= TALL, rows, H,
      phiT, phiTparts: { ie: H.ie * dT, ia: H.ia * dT, iae: H.iae * dT, iaBE: H.iaBE * dT, ig: H.ig * dT },
      vent: { envArea: env, qLeakAtd, qEnv, qMin, qTechn, qOut, qOutZone, governs: qEnv + qOpen >= qMin - qTechn ? 'envelope' : 'minimum' },
      phiV, phiVzone, phiHu, gain, total, specific: r.area > 0 ? total / r.area : null };
  });
  const hs = out.filter((x) => x.heated);
  const building = {
    phiT: sum(hs, (x) => x.phiTparts.ie + x.phiTparts.iae + x.phiTparts.ig), phiTneighbour: sum(hs, (x) => x.phiTparts.iaBE),
    phiV: sum(hs, (x) => x.phiVzone), phiHu: sum(hs, (x) => x.phiHu), gain: sum(hs, (x) => x.gain),
    area: sum(hs, (x) => x.area), volume: sum(hs, (x) => x.volume), sumRooms: sum(hs, (x) => x.total),
  };
  building.total = building.phiT + building.phiV + building.phiHu - building.gain;
  building.specific = building.area > 0 ? building.total / building.area : null;
  // the heat transfer coefficient the time constant uses: to the outside, the ground and unheated rooms, plus the zone's outside air
  building.H = sum(hs, (x) => x.H.ie + x.H.iae + x.H.ig) + RHO_CP * sum(hs, (x) => x.vent.qOutZone);
  return { rooms: out, building, zone: z, thetaE };
}
