/* SPDX-License-Identifier: Apache-2.0 */
/**
 * battery.js — a battery cell two ways (0.12 EC.10): an equivalent circuit and a single-particle electrochemical model, each giving the
 * discharge curve and the heat. DOM-free, 64-bit numbers, SI units. A calculation aid, not an approval; the default cell is an illustration,
 * not any maker's cell.
 *
 * Sources:
 *  [P]  G. L. Plett, "Battery Management Systems, Vol. 1: Battery Modeling", ch. 2 (equivalent-circuit models: open-circuit voltage, series
 *       resistance, resistor-capacitor pairs; the exact update of an RC pair over a step of constant current), ch. 3-4 (the microscale model).
 *  [S]  S. Santhanagopalan, Q. Guo, P. Ramadass, R. E. White, "Review of models for predicting the cycling performance of lithium ion
 *       batteries", J. Power Sources 156 (2006) 620-628 (the single-particle model).
 *  [B]  D. Bernardi, E. Pawlikowski, J. Newman, "A general energy balance for battery systems", J. Electrochem. Soc. 132 (1985) 5-12:
 *       heat = I·(U − V) − I·T·dU/dT (discharge current positive).
 *  [Cr] J. Crank, "The Mathematics of Diffusion", 2nd ed., §6.3.3: a sphere with a constant flux at its surface.
 *  [N]  J. Newman, K. E. Thomas-Alyea, "Electrochemical Systems", 3rd ed., ch. 8 (Butler-Volmer kinetics).
 */
export const FARADAY = 96485.33212, R_GAS = 8.314462618;   // C/mol, J/(mol·K) (CODATA 2018, exact since the 2019 SI)

/** Linear interpolation in a table [[x, y], …] sorted by x, held flat outside. */
export function interp(table, x) {
  if (x <= table[0][0]) return table[0][1]; const n = table.length; if (x >= table[n - 1][0]) return table[n - 1][1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table[m][0] <= x) lo = m; else hi = m; }
  return table[lo][1] + (table[hi][1] - table[lo][1]) * (x - table[lo][0]) / (table[hi][0] - table[lo][0]);
}
/** An illustrative open-circuit voltage curve (state of charge 0…1 → volts): smooth, monotonic, not measured on any cell. */
export const OCV_DEMO = [[0, 3.0], [0.02, 3.25], [0.05, 3.42], [0.1, 3.52], [0.2, 3.6], [0.3, 3.65], [0.4, 3.69], [0.5, 3.74], [0.6, 3.81], [0.7, 3.9], [0.8, 4.0], [0.9, 4.09], [1, 4.2]];

/**
 * Equivalent circuit [P ch. 2]: V = OCV(z) − I·R0 − v1 − v2, dz/dt = −I/Q, each RC pair v ← v·e^(−Δt/τ) + I·R·(1 − e^(−Δt/τ)) (exact for constant I).
 * Heat [B]: q = I·(OCV − V) − I·T·dUdT. Temperature of one lump: m·cp·dT/dt = q − hA·(T − T_amb).
 * in: capacityAh, current (A, discharge +), r0, r1, c1, r2, c2 (Ω, F; r = 0 leaves a pair out), ocv (table), soc0, cutoff (V), dt (s),
 *     tAmb (°C), mass (kg), cp (J/kgK), hA (W/K), dUdT (V/K).
 */
export function ecm(i) {
  const Q = i.capacityAh * 3600, I = i.current, ocv = i.ocv || OCV_DEMO, dt = i.dt > 0 ? i.dt : Math.max(0.5, Q / Math.max(Math.abs(I), 1e-9) / 1500);
  const e1 = i.r1 > 0 && i.c1 > 0 ? Math.exp(-dt / (i.r1 * i.c1)) : 0, e2 = i.r2 > 0 && i.c2 > 0 ? Math.exp(-dt / (i.r2 * i.c2)) : 0, K = 273.15, Ta = (i.tAmb ?? 25) + K, cth = (i.mass || 0) * (i.cp || 0);
  let z = i.soc0 ?? 1, v1 = 0, v2 = 0, t = 0, T = Ta, ah = 0, wh = 0, heat = 0, tMax = Ta; const pts = [], maxSteps = 200000;
  const volt = () => interp(ocv, z) - I * (i.r0 || 0) - v1 - v2;
  let V = volt();
  for (let s = 0; s < maxSteps; s++) {
    const U = interp(ocv, z), q = I * (U - V) - I * T * (i.dUdT || 0);
    pts.push({ t, V, soc: z, T: T - K, q });
    if (V <= i.cutoff || z <= 0) break;
    z -= I * dt / Q; if (i.r1 > 0) v1 = v1 * e1 + I * i.r1 * (1 - e1); if (i.r2 > 0) v2 = v2 * e2 + I * i.r2 * (1 - e2);
    if (cth > 0) { const g = i.hA || 0; T = g > 0 ? Ta + q / g + (T - Ta - q / g) * Math.exp(-dt * g / cth) : T + q * dt / cth; tMax = Math.max(tMax, T); }
    const Vn = volt(); ah += I * dt / 3600; wh += I * (V + Vn) / 2 * dt / 3600; heat += q * dt; V = Vn; t += dt;
  }
  return { pts, ah, wh, time: t, vMean: ah !== 0 ? wh / ah : 0, heatJ: heat, tMaxC: tMax - K, cRate: Math.abs(I) / i.capacityAh, dt };
}

/** Ideal intercalation electrode (a lattice gas with no interactions): U = U0 + (R·T/F)·ln((1 − θ)/θ) [N ch. 2; the Nernst form]. */
export const ocpIdeal = (U0, T) => (th) => { const x = Math.min(1 - 1e-9, Math.max(1e-9, th)); return U0 + R_GAS * T / FARADAY * Math.log((1 - x) / x); };

/**
 * One spherical particle with a flux at its surface: ∂c/∂t = (D/r²)·∂/∂r(r²·∂c/∂r), −D·∂c/∂r = j at r = R (j > 0 leaves the particle).
 * Finite volumes on equal shells, implicit in time (unconditionally stable); conserves the amount of lithium exactly.
 */
export class Particle {
  constructor({ R, D, c0, shells = 30 }) {
    this.R = R; this.D = D; this.n = shells; this.dr = R / shells; this.c = new Float64Array(shells).fill(c0);
    this.vol = new Float64Array(shells); this.area = new Float64Array(shells + 1);
    for (let i = 0; i <= shells; i++) this.area[i] = 4 * Math.PI * (i * this.dr) ** 2;
    for (let i = 0; i < shells; i++) this.vol[i] = 4 / 3 * Math.PI * (((i + 1) * this.dr) ** 3 - (i * this.dr) ** 3);
  }
  step(j, dt) {
    const { n, dr, D, vol, area, c } = this, a = new Float64Array(n), b = new Float64Array(n), cc = new Float64Array(n), d = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const gl = i > 0 ? D * area[i] / dr : 0, gr = i + 1 < n ? D * area[i + 1] / dr : 0;
      a[i] = -gl; cc[i] = -gr; b[i] = vol[i] / dt + gl + gr; d[i] = vol[i] / dt * c[i] - (i === n - 1 ? j * area[n] : 0);
    }
    for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * cc[i - 1]; d[i] -= m * d[i - 1]; }
    c[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) c[i] = (d[i] - cc[i] * c[i + 1]) / b[i];
  }
  /** Surface concentration: the last shell's value carried half a shell outwards along the surface gradient −j/D. */
  surface(j) { return this.c[this.n - 1] - j * this.dr / (2 * this.D); }
  mean() { let s = 0, v = 0; for (let i = 0; i < this.n; i++) { s += this.c[i] * this.vol[i]; v += this.vol[i]; } return s / v; }
}
/** Crank's series for the surface of a sphere under a constant flux j out of it [Cr §6.3.3]: c_s − c_0 = −(j·R/D)·(3τ + 1/5 − 2·Σ e^(−λ_n²·τ)/λ_n²), τ = D·t/R², tan λ_n = λ_n. */
export function crankSurface({ R, D, c0, j, t }) {
  const tau = D * t / (R * R); let sum = 0;
  for (let n = 1; n <= 60; n++) { let lo = n * Math.PI + 1e-9, hi = (n + 0.5) * Math.PI - 1e-9; for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (Math.tan(m) - m < 0) lo = m; else hi = m; } const lam = (lo + hi) / 2; sum += Math.exp(-lam * lam * tau) / (lam * lam); }
  return c0 - j * R / D * (3 * tau + 0.2 - 2 * sum);
}
/** Butler-Volmer with equal transfer coefficients, solved for the overpotential [N ch. 8]: η = (2·R·T/F)·asinh(i/(2·i0)), i0 = F·k·sqrt(c_e·c_s·(c_max − c_s)). */
export const overpotential = (iDens, i0, T) => 2 * R_GAS * T / FARADAY * Math.asinh(iDens / (2 * i0));
export const exchangeCurrent = (k, ce, cs, cmax) => FARADAY * k * Math.sqrt(Math.max(ce, 0) * Math.max(cs, 0) * Math.max(cmax - cs, 0));

/**
 * Single-particle model [S]: each electrode is one sphere; the electrolyte is a fixed resistance.
 * in: area (m², plate), current (A, discharge +), T (°C), rOhm (Ω), ce (mol/m³), cutoff (V), dt (s),
 *     neg, pos: { L (m thickness), eps (active volume share), Rp (m), D (m²/s), cmax (mol/m³), k (m^2.5/(mol^0.5·s)), th0 (stoichiometry at full charge), th1 (at empty), U0 (V) or ocp(θ) }.
 *  flux at the particle surface j = I/(F·a·A·L), a = 3·eps/Rp (out of the negative particle, into the positive one on discharge);
 *  V = U_p(θ_p,s) − U_n(θ_n,s) − η_p − η_n − I·R_ohm;  heat [B] = I·(U_p(θ̄_p) − U_n(θ̄_n) − V).
 */
export function spm(i) {
  const K = 273.15, T = (i.T ?? 25) + K, I = i.current, F = FARADAY;
  const mk = (e) => { const a = 3 * e.eps / e.Rp; return { e, a, part: new Particle({ R: e.Rp, D: e.D, c0: e.th0 * e.cmax, shells: i.shells || 30 }), ocp: e.ocp || ocpIdeal(e.U0, T), cap: Math.abs(e.th1 - e.th0) * e.cmax * e.eps * e.L * i.area * F }; };
  const N = mk(i.neg), P = mk(i.pos), capC = Math.min(N.cap, P.cap), jn = I / (F * N.a * i.area * i.neg.L), jp = -I / (F * P.a * i.area * i.pos.L);
  const dt = i.dt > 0 ? i.dt : Math.max(0.2, capC / Math.max(Math.abs(I), 1e-12) / 1200), pts = []; let t = 0, ah = 0, wh = 0, heat = 0, V = 0, Vp = null;
  const volt = () => {
    const csn = N.part.surface(jn), csp = P.part.surface(jp), thn = csn / i.neg.cmax, thp = csp / i.pos.cmax;
    if (!(thn > 0 && thn < 1 && thp > 0 && thp < 1)) return { V: -Infinity, U: 0 };
    const en = overpotential(F * jn, exchangeCurrent(i.neg.k, i.ce, csn, i.neg.cmax), T), ep = overpotential(F * jp, exchangeCurrent(i.pos.k, i.ce, csp, i.pos.cmax), T);
    return { V: P.ocp(thp) - N.ocp(thn) + ep - en - I * (i.rOhm || 0), U: P.ocp(P.part.mean() / i.pos.cmax) - N.ocp(N.part.mean() / i.neg.cmax), thn, thp };
  };
  for (let s = 0; s < 100000; s++) {
    const st = volt(); V = st.V;
    if (!Number.isFinite(V)) break;
    const q = I * (st.U - V); pts.push({ t, V, U: st.U, soc: 1 - ah * 3600 / capC, q, thn: st.thn, thp: st.thp });
    if (Vp !== null) { wh += I * (V + Vp) / 2 * dt / 3600; }
    if (V <= i.cutoff || ah * 3600 >= capC) break;   // the cutoff voltage, or the limiting electrode has reached its end stoichiometry
    N.part.step(jn, dt); P.part.step(jp, dt); heat += q * dt; ah += I * dt / 3600; t += dt; Vp = V;
  }
  const used = (i.neg.th0 * i.neg.cmax - N.part.mean()) * i.neg.eps * i.neg.L * i.area * F / 3600;   // lithium that left the negative particle, as ampere-hours
  return { pts, ah, wh, time: t, usedAh: used, capacityAh: capC / 3600, vMean: ah !== 0 ? wh / ah : 0, heatJ: heat, cRate: Math.abs(I) / (capC / 3600), limiting: N.cap <= P.cap ? 'neg' : 'pos', dt };
}
/** An illustrative cell for the single-particle model: round numbers of the right order for a graphite / layered-oxide cell, not a real cell's parameters. */
export const SPM_DEMO = {
  area: 0.1, T: 25, rOhm: 0.01, ce: 1000, cutoff: 3.4,
  neg: { L: 80e-6, eps: 0.6, Rp: 5e-6, D: 3e-14, cmax: 30000, k: 2e-11, th0: 0.85, th1: 0.05, U0: 0.12 },
  pos: { L: 70e-6, eps: 0.55, Rp: 4e-6, D: 1e-14, cmax: 50000, k: 2e-11, th0: 0.4, th1: 0.95, U0: 3.95 },
};
