/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine */
/**
 * surge-devices.js — the single-node devices of the water-hammer run (0.12 WN.10): open surge tank / standpipe, air chamber (polytropic gas
 * cushion), air valve (admits and expels air, polytropic pocket), relief valve, and the pressure-dependent outlet valve (the end valve of a
 * line that discharges to the air). SI inside; no imports.
 *
 * Every device answers `out(H, dt)`, the water leaving the node (m³/s, positive out of the pipe system) for a trial head H at the NEW time,
 * from its own state at the old time; `out` is increasing in H, so the node equation  Σ pipe inflow − demand − Σ out(H) = 0  has one root.
 * `commit(H, dt)` then advances the state to the head that was found. `prep(t)` is called once at the start of each step.
 */
const G = 9.80665;
const RHO_AIR = 1.204;   // kg/m³ at 20 °C, 101.325 kPa
export const clampn = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Smooth, finite-slope orifice law  Q = k · ΔH / sqrt(|ΔH| + ε): k·sqrt(ΔH) to 1 part in 10⁶ above a millimetre of head. */
export const orifice = (k, dh) => k * dh / Math.sqrt(Math.abs(dh) + 1e-6);

function bisect(f, lo, hi) {   // f decreasing; returns the root in [lo, hi], or the end the root lies beyond
  if (f(lo) <= 0) return lo;
  if (f(hi) >= 0) return hi;
  for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; if (hi - lo < 1e-15 * (1 + Math.abs(m))) break; }
  return 0.5 * (lo + hi);
}

/** An open surge tank or standpipe on the node. s: { area m², cdA m² (orifice, both ways), oneWay, top (head m), bottom (head m) }. Starts at the node's steady head. */
export function surgeTank(s, c) {
  const st = { Ht: c.H0, Qold: 0, spilled: 0, emptied: false, full: false, maxLevel: c.H0, minLevel: c.H0 };
  const f = (H, dt, Q) => H - st.Ht - dt * (st.Qold + Q) / (2 * s.area) - Math.sign(Q) * Q * Q / (2 * G * s.cdA * s.cdA);
  return {
    type: 'tank', node: c.node, state: st,
    prep() {},
    out(H, dt) {
      const qb = s.cdA * Math.sqrt(2 * G * (Math.abs(H - st.Ht) + dt * Math.abs(st.Qold) / (2 * s.area))) * 1.5 + 1e-12;
      let lo = -qb, hi = qb;
      if (s.oneWay) hi = 0;
      if (st.Ht <= s.bottom + 1e-9) lo = 0;
      return bisect((Q) => f(H, dt, Q), lo, hi);
    },
    commit(H, dt) {
      const Q = this.out(H, dt);
      st.Ht += dt * (Q + st.Qold) / (2 * s.area);
      if (st.Ht > s.top) { st.spilled += (st.Ht - s.top) * s.area; st.Ht = s.top; st.full = true; }
      if (st.Ht < s.bottom) { st.Ht = s.bottom; st.emptied = true; }
      st.Qold = Q; st.maxLevel = Math.max(st.maxLevel, st.Ht); st.minLevel = Math.min(st.minLevel, st.Ht);
    },
    info: () => ({ type: 'tank', node: c.node, maxLevel: st.maxLevel, minLevel: st.minLevel, emptied: st.emptied, overflowed: st.full, spilledVolume: st.spilled }),
  };
}

/** An air chamber (gas cushion over water) on the node. s: { V0 m³ gas at the steady state, total m³, m polytropic exponent, cdAin, cdAout m², elev m (the water surface height) }. */
export function airChamber(s, c) {
  const pg0 = c.H0 - s.elev + c.Hatm;
  const st = { Vg: s.V0, Qold: 0, emptied: false, minGas: s.V0, maxGas: s.V0 };
  const C = pg0 * Math.pow(s.V0, s.m);
  const f = (H, dt, Q) => {
    const Vn = st.Vg - dt * (st.Qold + Q) / 2;
    return H - (C / Math.pow(Vn, s.m) - c.Hatm + s.elev) - (Q > 0 ? Q * Q / (2 * G * s.cdAin * s.cdAin) : -Q * Q / (2 * G * s.cdAout * s.cdAout));
  };
  return {
    type: 'chamber', node: c.node, state: st,
    prep() {},
    out(H, dt) {
      const Vmin = 1e-4 * s.V0;
      const hi = 2 * (st.Vg - Vmin) / dt - st.Qold, lo = Math.min(0, 2 * (st.Vg - s.total) / dt - st.Qold);
      return bisect((Q) => f(H, dt, Q), Math.min(lo, hi), hi);
    },
    commit(H, dt) {
      const Q = this.out(H, dt);
      st.Vg = clampn(st.Vg - dt * (Q + st.Qold) / 2, 1e-4 * s.V0, s.total);
      if (st.Vg >= s.total - 1e-12) st.emptied = true;
      st.Qold = Q; st.minGas = Math.min(st.minGas, st.Vg); st.maxGas = Math.max(st.maxGas, st.Vg);
    },
    info: () => ({ type: 'chamber', node: c.node, gasMin: st.minGas, gasMax: st.maxGas, gasEnd: st.Vg, emptied: st.emptied }),
  };
}

/** An air valve: admits air when the head falls below the node's elevation, expels it while a pocket exists. s: { cdAin, cdAout m², m }. */
export function airValve(s, c) {
  const st = { Ve: 0, V: 0, maxPocket: 0, admitted: 0 };
  const Hatm = c.Hatm;
  const rate = (H) => {   // equivalent volume rate at atmospheric pressure, m³/s (+ in)
    const gauge = H - c.z;
    if (gauge < 0) { const dp = Math.min(-gauge * c.rho * G, 0.47 * c.patm); return s.cdAin * Math.sqrt(2 * dp / RHO_AIR); }
    if (st.Ve > 0) { const p = c.patm + gauge * c.rho * G, dp = Math.min(gauge * c.rho * G, 0.47 * p); return -s.cdAout * Math.sqrt(2 * (RHO_AIR * p / c.patm) * dp) / RHO_AIR; }
    return 0;
  };
  const volAt = (H, Ve) => (Ve > 0 ? Ve * Math.pow(Hatm / Math.max(Hatm + (H - c.z), 0.02 * Hatm), 1 / s.m) : 0);
  return {
    type: 'airvalve', node: c.node, state: st,
    prep() {},
    out(H, dt) { const Ve = Math.max(0, st.Ve + dt * rate(H)); return -(volAt(H, Ve) - st.V) / dt; },
    commit(H, dt) {
      const r = rate(H); if (r > 0) st.admitted += r * dt;
      st.Ve = Math.max(0, st.Ve + dt * r); st.V = volAt(H, st.Ve); st.maxPocket = Math.max(st.maxPocket, st.V);
    },
    info: () => ({ type: 'airvalve', node: c.node, maxPocket: st.maxPocket, airAdmitted: st.admitted, pocketEnd: st.V }),
  };
}

/** A relief valve to the atmosphere: opens above a set head (gauge, m of water) over openTime, shuts over closeTime. s: { set m, cdA m², openTime s, closeTime s }. */
export function reliefValve(s, c) {
  const st = { f: 0, discharged: 0, peak: 0, opened: false };
  return {
    type: 'relief', node: c.node, state: st,
    prep() {},
    out(H) { return st.f * s.cdA * Math.sqrt(2 * G * Math.max(0, H - c.z - s.set)); },
    commit(H, dt) {
      const Q = this.out(H);
      st.discharged += Q * dt; st.peak = Math.max(st.peak, Q); if (Q > 0) st.opened = true;
      st.f = H - c.z > s.set ? Math.min(1, st.f + dt / Math.max(s.openTime, 1e-9)) : Math.max(0, st.f - dt / Math.max(s.closeTime, 1e-9));
    },
    info: () => ({ type: 'relief', node: c.node, opened: st.opened, peakFlow: st.peak, dischargedVolume: st.discharged }),
  };
}

/** The end valve of a line that discharges to the air at the node: Q = Q0 · τ(t) · sqrt(head above the outlet / its steady value). curve: [[t, τ]…]. */
export function outletValve(s, c) {
  const st = { q: s.Q0, tau: 1, volume: 0 };
  const x0 = c.H0 - c.z - s.hout;
  return {
    type: 'outlet', node: c.node, state: st,
    prep(t) { st.tau = s.tau(t); },
    out(H) { const x = H - c.z - s.hout; return s.Q0 * st.tau * (x > 0 ? x / Math.sqrt(x + 1e-6) / Math.sqrt(x0) : 0); },
    commit(H, dt) { const Q = this.out(H); st.q = Q; st.volume += Q * dt; },
    info: () => ({ type: 'outlet', node: c.node, volumeOut: st.volume }),
    x0,
  };
}
