/* SPDX-License-Identifier: Apache-2.0 */
/**
 * machines.js — analytical design sheets for a permanent-magnet motor, an induction motor and a transformer (0.12 EC.9).
 * First-pass sizing and equivalent-circuit sheets, each formula with its textbook source. No saturation, slotting detail or finite elements:
 * a sheet tells you roughly what a design does before anyone builds or simulates it. A calculation aid, not an approval.
 *
 * Sources named below:
 *  [C]  S. J. Chapman, "Electric Machinery Fundamentals" (ch. 2 transformers, ch. 3 AC machine fundamentals, ch. 6 induction motors).
 *  [F]  A. E. Fitzgerald, C. Kingsley, S. D. Umans, "Electric Machinery" (ch. 2, 4, 6).
 *  [H]  D. C. Hanselman, "Brushless Permanent Magnet Motor Design", 2nd ed. (ch. 2 magnetic circuits, ch. 4 and 7).
 *  [P]  J. Pyrhönen, T. Jokinen, V. Hrabovcová, "Design of Rotating Electrical Machines" (ch. 2 winding factors, ch. 6 main dimensions).
 *  [M]  Col. W. T. McLyman, "Transformer and Inductor Design Handbook" (the area-product method).
 * Where a formula follows in two lines from a law, the derivation is given so it can be checked without the book.
 */
export const MU0 = 4e-7 * Math.PI;
const RHO_CU_20 = 1.724e-8;   // Ω·m, annealed copper at 20 °C (the International Annealed Copper Standard value, 58 MS/m)
const ALPHA_CU = 0.00393;     // per kelvin at 20 °C (the same standard's temperature coefficient)
export const copperRho = (tC) => RHO_CU_20 * (1 + ALPHA_CU * (tC - 20));

/** Distribution × pitch winding factor of the fundamental [P §2; C §3 appendix]: kd = sin(qα/2)/(q·sin(α/2)), α = π/(m·q) electrical; kp = sin(pitch·π/2). */
export function windingFactor({ slotsPerPolePhase: q, phases: m = 3, pitch = 1 }) {
  const al = Math.PI / (m * q), kd = Number.isInteger(q) && q >= 1 ? Math.sin(q * al / 2) / (q * Math.sin(al / 2)) : 1, kp = Math.sin(pitch * Math.PI / 2);
  return { kd, kp, kw: kd * kp };
}

/**
 * Surface permanent-magnet (brushless) motor, sine drive with the current in phase with the back EMF.
 * in: D bore diameter, L stack length, g air gap, lm magnet thickness (all m); poles; Br (T), mur (recoil permeability), arc (magnet arc / pole pitch),
 *     carter (Carter factor ≥ 1), leak (leakage factor ≤ 1); phases, turns (series turns per phase), kw (winding factor); Irms (A); rpm;
 *     wire area (m²) and mean turn length (m) for the resistance; tempC; ironLoss (W, your figure).
 * Formulas:
 *  - gap flux density over the magnet: Ampère's law round a magnet and a gap with no current, H_m·l_m + H_g·g' = 0, with B_m = B_r + μ0·μ_r·H_m and
 *    equal areas (B_g = leak·B_m) gives  B_g = leak·B_r / (1 + leak·μ_r·g'/l_m),  g' = carter·g   [H ch. 2 and 4, the magnet-and-gap circuit].
 *  - fundamental of a flat-topped wave of arc fraction a: B_1 = (4/π)·B_g·sin(a·π/2)   (Fourier series of a rectangular wave).
 *  - flux per pole of the fundamental: Φ_1 = (2/π)·B_1·τ_p·L,  τ_p = πD/poles   [C §3.4; F ch. 4].
 *  - RMS phase EMF: E = √2·π·f·k_w·N·Φ_1 = 4.44·f·k_w·N·Φ_1   [C eq. for the induced voltage of a distributed winding; F ch. 4].
 *  - torque with current in phase with the EMF: T = m·E·I/ω_m   (power balance, no losses in the conversion).
 *    Written out it is  T = (m/√2)·k_w·N·B_1·D·L·I,  and with the RMS electric loading A = 2·m·N·I/(πD):  T = (π/(2√2))·k_w·B_1·A·D²·L   [P ch. 6].
 */
export function pmMotor(i) {
  const poles = Math.max(2, 2 * Math.round(i.poles / 2)), m = i.phases || 3, kw = i.kw > 0 ? i.kw : 1, gE = (i.carter || 1) * i.g, leak = i.leak > 0 ? i.leak : 1;
  const Bg = leak * i.Br / (1 + leak * (i.mur || 1.05) * gE / i.lm), B1 = 4 / Math.PI * Bg * Math.sin((i.arc || 1) * Math.PI / 2);
  const tau = Math.PI * i.D / poles, flux = 2 / Math.PI * B1 * tau * i.L, wm = i.rpm * 2 * Math.PI / 60, f = poles / 2 * i.rpm / 60;
  const E = Math.SQRT2 * Math.PI * f * kw * i.turns * flux, ke = wm > 0 ? E / wm : Math.SQRT2 * Math.PI * (poles / 2) / (2 * Math.PI) * kw * i.turns * flux;
  const T = m * ke * i.Irms, loading = 2 * m * i.turns * i.Irms / (Math.PI * i.D);
  const Tsizing = Math.PI / (2 * Math.SQRT2) * kw * B1 * loading * i.D * i.D * i.L;
  const R = i.wireArea > 0 ? copperRho(i.tempC ?? 20) * i.turns * (i.meanTurn || 2 * (i.L + tau)) / i.wireArea : 0, J = i.wireArea > 0 ? i.Irms / i.wireArea : 0;
  const Pcu = m * R * i.Irms ** 2, Pmech = T * wm, Pin = Pmech + Pcu + (i.ironLoss || 0);
  // permeance coefficient of the magnet's working point: B_m/(μ0·|H_m|) = l_m/(leak·g')
  const problems = [];
  if (Bg > 1.1) problems.push({ severity: 'warning', id: 'highgap' });
  if (J > 10e6) problems.push({ severity: 'warning', id: 'highj' });
  return { poles, Bg, B1, tau, flux, f, E, Eline: Math.sqrt(3) * E, ke, kt: m * ke, T, Tsizing, loading, shear: T / (Math.PI * i.D * i.D * i.L / 2), R, J, Pcu, Pmech, Pin, eff: Pin > 0 ? Pmech / Pin : 0, pc: i.lm / (leak * gE), problems };
}

/**
 * Three-phase induction motor from its per-phase equivalent circuit [C ch. 6 (the equivalent circuit, power and torque, the Thévenin form);
 * F ch. 6]. in: Vline (V), f (Hz), poles, R1, X1, R2, X2, Xm (Ω per phase, rotor values referred to the stator), Rc (Ω, optional core-loss
 * resistance across the magnetising branch; 0 = none), rotLoss (W, friction, windage and core loss taken at the shaft), slip.
 *  Z2 = R2/s + jX2,  Zf = jXm ∥ Z2 (∥ Rc),  I1 = Vφ/(R1 + jX1 + Zf),  P_AG = 3·I2²·R2/s,  P_conv = (1 − s)·P_AG,  τ_ind = P_AG/ω_sync.
 *  Thévenin: V_TH = Vφ·jXm/(R1 + j(X1 + Xm)),  Z_TH = jXm(R1 + jX1)/(R1 + j(X1 + Xm));
 *  s_max = R2/sqrt(R_TH² + (X_TH + X2)²),  τ_max = 3·V_TH²/(2·ω_sync·(R_TH + sqrt(R_TH² + (X_TH + X2)²))),  τ_start at s = 1.
 */
export function inductionMotor(i) {
  const poles = Math.max(2, 2 * Math.round(i.poles / 2)), Vp = i.Vline / Math.sqrt(3), nsync = 120 * i.f / poles, wsync = nsync * 2 * Math.PI / 60;
  const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]], inv = (a) => cdiv([1, 0], a);
  const at = (s) => {
    const ss = Math.abs(s) < 1e-9 ? 1e-9 : s, Z2 = [i.R2 / ss, i.X2];
    let Yf = cadd(inv([0, i.Xm]), inv(Z2)); if (i.Rc > 0) Yf = cadd(Yf, [1 / i.Rc, 0]);
    const Zf = inv(Yf), Zt = cadd([i.R1, i.X1], Zf), I1 = cdiv([Vp, 0], Zt), Ef = [I1[0] * Zf[0] - I1[1] * Zf[1], I1[0] * Zf[1] + I1[1] * Zf[0]], I2 = cdiv(Ef, Z2);
    const i1 = Math.hypot(...I1), i2 = Math.hypot(...I2), pf = Math.cos(Math.atan2(I1[1], I1[0])), Pin = 3 * Vp * i1 * pf, Pscl = 3 * i1 * i1 * i.R1, Pcore = i.Rc > 0 ? 3 * (Ef[0] ** 2 + Ef[1] ** 2) / i.Rc : 0;
    const Pag = 3 * i2 * i2 * i.R2 / ss, Prcl = ss * Pag, Pconv = (1 - ss) * Pag, tau = Pag / wsync, Pout = Pconv - (i.rotLoss || 0), wm = (1 - ss) * wsync;
    return { s: ss, rpm: (1 - ss) * nsync, I1: i1, angle: Math.atan2(I1[1], I1[0]) * 180 / Math.PI, pf, Pin, Pscl, Pcore, Pag, Prcl, Pconv, Pout, tauInd: tau, tauLoad: wm > 0 ? Pout / wm : 0, eff: Pin > 0 ? Pout / Pin : 0 };
  };
  const den = [i.R1, i.X1 + i.Xm], Vth = Vp * i.Xm / Math.hypot(...den), Zth = cdiv([-i.Xm * i.X1, i.Xm * i.R1], den), root = Math.hypot(Zth[0], Zth[1] + i.X2);
  const curve = []; for (let k = 0; k <= 100; k++) { const s = 1 - k / 100, p = at(s === 0 ? 1e-6 : s); curve.push({ rpm: p.rpm, tau: p.tauInd, I1: p.I1 }); }
  return { poles, Vphase: Vp, nsync, wsync, point: at(i.slip), Vth, Rth: Zth[0], Xth: Zth[1], sMax: i.R2 / root, tauMax: 3 * Vth * Vth / (2 * wsync * (Zth[0] + root)), tauStart: 3 * Vth * Vth * i.R2 / (wsync * ((Zth[0] + i.R2) ** 2 + (Zth[1] + i.X2) ** 2)), Istart: at(1).I1, curve };
}

/**
 * Transformer from its open-circuit and short-circuit tests, referred to the primary [C §2.5 "determining the values of components in the
 * transformer model", §2.7 voltage regulation and efficiency; F ch. 2].
 *  Open circuit (taken on the side `ocSide`): |Y_E| = I_oc/V_oc, pf = P_oc/(V_oc·I_oc) → R_c = 1/(|Y_E|·pf), X_m = 1/(|Y_E|·sin θ).
 *  Short circuit (taken on `scSide`): |Z_SE| = V_sc/I_sc, pf = P_sc/(V_sc·I_sc) → R_eq = |Z|·pf, X_eq = |Z|·sin θ.
 *  Values measured on the secondary are moved to the primary with a² (a = V_p/V_s).
 *  Regulation at load fraction x and power factor pf: V_p/a = V_s + I_s·(R_eqs + jX_eqs);  VR = (V_p/a − V_s)/V_s.
 *  Efficiency: P_out/(P_out + I_s²·R_eqs + (V_p/a)²/R_cs).
 */
export function transformerTests(i) {
  const a = i.Vp / i.Vs, toP = (side) => (side === 'secondary' ? a * a : 1);
  const yoc = i.Ioc / i.Voc, pfo = Math.min(1, i.Poc / (i.Voc * i.Ioc)), tho = Math.acos(pfo), Rc = toP(i.ocSide) / (yoc * pfo), Xm = toP(i.ocSide) / (yoc * Math.sin(tho));
  const zsc = i.Vsc / i.Isc, pfs = Math.min(1, i.Psc / (i.Vsc * i.Isc)), ths = Math.acos(pfs), Req = toP(i.scSide) * zsc * pfs, Xeq = toP(i.scSide) * zsc * Math.sin(ths);
  const Reqs = Req / (a * a), Xeqs = Xeq / (a * a), Rcs = Rc / (a * a), Is = (i.load ?? 1) * i.S / i.Vs, pf = Math.min(1, Math.max(0, i.pf ?? 0.8)), th = Math.acos(pf) * (i.leading ? 1 : -1);
  const Ir = Is * Math.cos(th), Ii = Is * Math.sin(th), Vr = i.Vs + Ir * Reqs - Ii * Xeqs, Vi = Ir * Xeqs + Ii * Reqs, Vpa = Math.hypot(Vr, Vi);
  const Pout = i.Vs * Is * pf, Pcu = Is * Is * Reqs, Pcore = Vpa * Vpa / Rcs;
  return { a, Rc, Xm, Req, Xeq, Reqs, Xeqs, Is, VpOverA: Vpa, regulation: (Vpa - i.Vs) / i.Vs, Pout, Pcu, Pcore, eff: Pout / (Pout + Pcu + Pcore), zPercent: 100 * Math.hypot(Req, Xeq) * (i.S / i.Vp) / i.Vp };
}

/**
 * Transformer first sizing (single phase, two windings).
 *  - EMF equation: V_rms = 4.44·f·N·B_max·A_c for a sine wave (Faraday's law with Φ = B_max·A_c·sin ωt: V_peak = ω·N·Φ_max, V_rms = 2πf·N·Φ_max/√2)  [C §2.4; F ch. 2].
 *  - area product: with window fill K_u shared equally by the two windings at current density J, the apparent power the core can carry is
 *    S = 2.22·K_u·f·B_max·J·A_p (sine wave), A_p = W_a·A_c  [M, the area-product relation: each winding has N·I = K_u·W_a·J/2 and V = 4.44·f·N·B·A_c].
 *  - winding resistance R = ρ·N·MLT/A_w with A_w = I/J; copper loss = I_p²R_p + I_s²R_s; core loss = your W/kg figure × core mass.
 * in: S (VA), Vp, Vs, f, Bmax (T), J (A/m²), ku, Ac (m², net iron), Wa (m², window), mlt (m), coreMass (kg), coreLossPerKg (W/kg), tempC.
 */
export function transformerSizing(i) {
  const turnsPerVolt = 1 / (4.44 * i.f * i.Bmax * i.Ac), Np = Math.max(1, Math.round(i.Vp * turnsPerVolt)), Ns = Math.max(1, Math.round(i.Vs * turnsPerVolt));
  const Ip = i.S / i.Vp, Is = i.S / i.Vs, Awp = Ip / i.J, Aws = Is / i.J, rho = copperRho(i.tempC ?? 75);
  const Rp = rho * Np * i.mlt / Awp, Rs = rho * Ns * i.mlt / Aws, Pcu = Ip * Ip * Rp + Is * Is * Rs, Pcore = (i.coreMass || 0) * (i.coreLossPerKg || 0);
  const apNeed = i.S / (2.22 * i.ku * i.f * i.Bmax * i.J), apHave = i.Wa * i.Ac, fill = (Np * Awp + Ns * Aws) / i.Wa;
  const Bactual = i.Vp / (4.44 * i.f * Np * i.Ac), problems = [];
  if (fill > i.ku) problems.push({ severity: 'warning', id: 'fill' });
  if (apHave < apNeed) problems.push({ severity: 'warning', id: 'ap' });
  return { turnsPerVolt, Np, Ns, ratio: Np / Ns, Ip, Is, Awp, Aws, dp: 2 * Math.sqrt(Awp / Math.PI), ds: 2 * Math.sqrt(Aws / Math.PI), Rp, Rs, Pcu, Pcore, eff: i.S / (i.S + Pcu + Pcore), apNeed, apHave, fill, Bactual, regulationR: (Ip * Rp + (Is * Rs) * (Np / Ns)) / i.Vp, problems };
}
