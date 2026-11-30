/* SPDX-License-Identifier: Apache-2.0 */
/**
 * average.js — averaged (state-space) models of the three basic switching converters in continuous conduction, small-signal transfer functions and
 * loop gain with a typed compensator (0.12 EC.7.2).
 *
 * State-space averaging (Middlebrook and Ćuk, IEEE PESC 1976; Erickson and Maksimovic, Fundamentals of Power Electronics, 2nd ed., ch. 7 — cited from memory):
 *   x' = A_k x + B_k u, y = C_k x in each switch state k (on: 1, off: 2);  A = D A1 + D' A2, B = D B1 + D' B2, D' = 1 − D;
 *   DC:  X = −A⁻¹ B U,  Y = C X;   small signal (duty d, input ĝ):  x̂' = A x̂ + B ĝ + [(A1 − A2) X + (B1 − B2) U] d̂,  ŷ = C x̂ (same C in both states here).
 *   Gvd(s) = C (sI − A)⁻¹ [(A1−A2)X + (B1−B2)U];  Gvg(s) = C (sI − A)⁻¹ B;  Zout(s) from the load source.
 * States x = [iL, vC]; u = Vg. Parasitics: inductor resistance rl, switch on-resistance ron, diode resistance rd, capacitor ESR rc, a diode drop is not modeled
 * (the page says so). The output y = vo: with ESR, vo = (R/(R + rc)) (vC + rc iL) for the buck; for the boost and buck-boost the capacitor current is
 * iL − vo/R only in the off state, so ESR is carried by the output equation of each state (C_k).
 * Loop gain: T(s) = Gc(s) · Gvd(s) · Hf / Vm (Gc compensator, 1/Vm the PWM gain, Hf the sensor gain); crossover = last downward 0 dB crossing, phase margin = 180° + arg T there,
 * gain margin = −|T| (dB) where arg T first reaches −180° above the crossover.
 */
const sq = (x) => x * x;
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];

function mats(kind, { l, c, r, rl = 0, ron = 0, rd = 0, rc = 0 }) {
  const Z = [[0, 0], [0, 0]];
  // output y = vo = ko · vC + kio · iL  (state-dependent for boost / buck-boost)
  if (kind === 'buck') {
    // on: L iL' = Vg − (rl+ron) iL − vo ; off: L iL' = −(rl+rd) iL − vo ; C vC' = iL − vo/R ; vo = R/(R+rc) (vC + rc iL)
    const k = r / (r + rc), kic = k * rc;
    const A = (rx) => [[-(rx + kic) / l, -k / l], [(1 - kic / r) / c, -k / (r * c)]];
    return { A1: A(rl + ron), A2: A(rl + rd), B1: [1 / l, 0], B2: [0, 0], C1: [kic, k], C2: [kic, k], name: 'buck' };
  }
  if (kind === 'boost') {
    // on: L iL' = Vg − (rl+ron) iL ; C vC' = −vo/R ; vo = vC·R/(R+rc)   (the capacitor alone feeds the load)
    // off: L iL' = Vg − (rl+rd) iL − vo ; C vC' = iL − vo/R ; vo = R/(R+rc)(vC + rc iL)
    const k = r / (r + rc), kic = k * rc;
    const A1 = [[-(rl + ron) / l, 0], [0, -k / (r * c)]], A2 = [[-(rl + rd + kic) / l, -k / l], [(1 - kic / r) / c, -k / (r * c)]];
    return { A1, A2, B1: [1 / l, 0], B2: [1 / l, 0], C1: [0, k], C2: [kic, k], name: 'boost' };
  }
  if (kind === 'buckboost') {
    // inverting (Erickson): on: L iL' = Vg − (rl+ron) iL ; C vC' = −vC/R ; off: L iL' = vo − (rl+rd) iL ; C vC' = −iL − vo/R (vo negative at DC)
    const k = r / (r + rc), kic = k * rc;
    const A1 = [[-(rl + ron) / l, 0], [0, -k / (r * c)]], A2 = [[-(rl + rd + kic) / l, k / l], [(-1 + kic / r) / c, -k / (r * c)]];
    return { A1, A2, B1: [1 / l, 0], B2: [0, 0], C1: [0, k], C2: [-kic, k], name: 'buckboost' };
  }
  void Z; throw new Error('unknown converter ' + kind) /* i18n-ignore: a programming error (kind is checked by the caller) */;
}
const mix = (M1, M2, D) => M1.map((row, i) => row.map((x, j) => D * x + (1 - D) * M2[i][j]));
const solve2 = (A, b) => { const det = A[0][0] * A[1][1] - A[0][1] * A[1][0]; return [(A[1][1] * b[0] - A[0][1] * b[1]) / det, (-A[1][0] * b[0] + A[0][0] * b[1]) / det]; };

/** → averaged model object: dc operating point, and functions gvd(f), gvg(f), zout(f) returning complex [re, im]. */
export function averaged(kind, p, { vg, duty }) {
  const m = mats(kind, p), D = duty, Dp = 1 - D;
  const A = mix(m.A1, m.A2, D);
  const Bv = [D * m.B1[0] + Dp * m.B2[0], D * m.B1[1] + Dp * m.B2[1]];
  const X = solve2(A, [-Bv[0] * vg, -Bv[1] * vg]);
  const Cm = [D * m.C1[0] + Dp * m.C2[0], D * m.C1[1] + Dp * m.C2[1]];
  const Y = Cm[0] * X[0] + Cm[1] * X[1];
  const dB = [0, 1].map((i) => (m.A1[i][0] - m.A2[i][0]) * X[0] + (m.A1[i][1] - m.A2[i][1]) * X[1] + (m.B1[i] - m.B2[i]) * vg);
  const dC = (m.C1[0] - m.C2[0]) * X[0] + (m.C1[1] - m.C2[1]) * X[1]; // output-matrix change with duty
  // (sI − A)⁻¹ b via the 2x2 inverse: 1/det [[s−a22, a12],[a21, s−a11]]
  const resolvent = (s) => { // s = [re, im] → function b → [x0, x1] complex
    const a11 = A[0][0], a12 = A[0][1], a21 = A[1][0], a22 = A[1][1];
    const det = cmul([s[0] - a11, s[1]], [s[0] - a22, s[1]]); det[0] -= a12 * a21;
    return (b) => [cdiv([ (s[0] - a22) * b[0] + a12 * b[1], s[1] * b[0] ], det), cdiv([ a21 * b[0] + (s[0] - a11) * b[1], s[1] * b[1] ], det)];
  };
  const out = (x) => cadd([Cm[0] * x[0][0] + Cm[1] * x[1][0], Cm[0] * x[0][1] + Cm[1] * x[1][1]], [0, 0]);
  const gvd = (f) => { const s = [0, 2 * Math.PI * f], x = resolvent(s)(dB), y = out(x); return [y[0] + dC, y[1]]; };
  const gvg = (f) => { const s = [0, 2 * Math.PI * f]; return out(resolvent(s)(Bv)); };
  // Zout: a small test current injected in parallel with the load, into the output node: it enters the capacitor node, so b = [0, 1/C] on vC (ESR ignored in this entry)
  const zout = (f) => { const s = [0, 2 * Math.PI * f]; const x = resolvent(s)([0, 1 / p.c]); const k = p.r / (p.r + (p.rc || 0)); return [k * x[1][0] + (p.rc ? k * p.rc * 0 : 0), k * x[1][1]]; };
  // characteristic polynomial s² − tr s + det and the numerator of Gvd (cubic-free: degree ≤ 2)
  const tr = A[0][0] + A[1][1], det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
  const poles = (() => { const disc = tr * tr - 4 * det; return disc >= 0 ? [{ re: (tr + Math.sqrt(disc)) / 2, im: 0 }, { re: (tr - Math.sqrt(disc)) / 2, im: 0 }] : [{ re: tr / 2, im: Math.sqrt(-disc) / 2 }, { re: tr / 2, im: -Math.sqrt(-disc) / 2 }]; })();
  // numerator N(s) of Cm (sI−A)⁻¹ dB = [ (s−a22) (c0 b0 ... ) ] → n1 s + n0
  const n1 = Cm[0] * dB[0] + Cm[1] * dB[1], n0 = Cm[0] * (-A[1][1] * dB[0] + A[0][1] * dB[1]) + Cm[1] * (A[1][0] * dB[0] - A[0][0] * dB[1]);
  const zeros = Math.abs(n1) > 1e-300 ? [{ re: -n0 / n1 + 0, im: 0 }] : [];
  return { kind, duty: D, vg, A, X, Y, iL: X[0], vC: X[1], poles, zeros, gvd, gvg, zout, dc: { gvd: gvd(1e-9)[0], gvg: gvg(1e-9)[0] }, n1, n0, ok: Number.isFinite(Y) };
}

/** A compensator: { k (gain), zeros: [Hz], poles: [Hz], integrator: true|false } → function f → complex. (Zeros and poles real, left half plane.) */
export function compensator({ k = 1, zeros = [], poles = [], integrator = false }) {
  return (f) => {
    const s = [0, 2 * Math.PI * f]; let h = [k, 0];
    for (const z of zeros) h = cmul(h, [1 + s[0] / (2 * Math.PI * z), s[1] / (2 * Math.PI * z)]);
    for (const q of poles) h = cdiv(h, [1 + s[0] / (2 * Math.PI * q), s[1] / (2 * Math.PI * q)]);
    if (integrator) h = cdiv(h, s);
    return h;
  };
}
const unwrap = (ph) => { const o = [ph[0]]; for (let i = 1; i < ph.length; i++) { let d = ph[i] - ph[i - 1]; while (d > 180) d -= 360; while (d < -180) d += 360; o.push(o[i - 1] + d); } return o; };

/** Loop gain over frequency with margins. model: averaged(); gc: compensator fn or null; vm = ramp amplitude (V); hf = sensor gain. */
export function loopGain(model, { gc = null, vm = 1, hf = 1, fmin = 1, fmax = 1e6, points = 600 }) {
  const f = [], mag = [], ph = [];
  for (let k = 0; k < points; k++) {
    const fk = fmin * Math.pow(fmax / fmin, k / (points - 1)); f.push(fk);
    let t = model.gvd(fk); if (gc) t = cmul(t, gc(fk)); t = [t[0] * hf / vm, t[1] * hf / vm];
    mag.push(20 * Math.log10(Math.hypot(t[0], t[1]))); ph.push((Math.atan2(t[1], t[0]) * 180) / Math.PI);
  }
  const phu = unwrap(ph);
  const cross = (arr, level, from = 1, down = null) => { let found = null; for (let k = from; k < arr.length; k++) if ((arr[k - 1] - level) * (arr[k] - level) < 0 && (down === null || (arr[k] < arr[k - 1]) === down)) { found = { k, a: (level - arr[k - 1]) / (arr[k] - arr[k - 1]) }; if (down === null) return found; } return found; };
  const at = (arr, c) => arr[c.k - 1] + (arr[c.k] - arr[c.k - 1]) * c.a;
  const flog = (c) => Math.exp(Math.log(f[c.k - 1]) + (Math.log(f[c.k]) - Math.log(f[c.k - 1])) * c.a);
  let fc = null, pm = null, gm = null, f180 = null;
  // the loop's crossover is its last downward 0 dB crossing (a resonance can lift the gain above 0 dB at lower frequencies and cross more than once)
  const c0 = cross(mag, 0, 1, true); if (c0) { fc = flog(c0); pm = 180 + at(phu, c0); }
  const c1 = cross(phu, -180, c0 ? c0.k : 1); if (c1) { f180 = flog(c1); gm = -at(mag, c1); }
  return { f, mag, phase: phu, fc, pm, gm, f180 };
}

/** A type-II compensator placed for a wanted crossover: zero at fc/5, pole at 5 fc, integrator, gain set so |T(fc)| = 1 (a starting point, not a design guarantee). */
export function typeII(model, { fc, vm = 1, hf = 1 }) {
  const shape = compensator({ k: 1, zeros: [fc / 5], poles: [5 * fc], integrator: true });
  const g = model.gvd(fc), tg = cmul(g, shape(fc)), mag = Math.hypot(tg[0], tg[1]) * hf / vm;
  return { k: 1 / mag, zeros: [fc / 5], poles: [5 * fc], integrator: true };
}
/**
 * A type III compensator for a lightly damped LC plant: an integrator, two zeros at 0.35 of the plant's resonance (they give back the phase the resonance takes away above it),
 * two poles at 8 times the crossover, gain set so |T(fc)| = 1. Like typeII, a starting point to be checked on the plot, not a design guarantee.
 */
export function typeIII(model, { fc, vm = 1, hf = 1 }) {
  const f0 = Math.hypot(model.poles[0].re, model.poles[0].im) / (2 * Math.PI), z = 0.35 * f0, p = 8 * fc;
  const shape = compensator({ k: 1, zeros: [z, z], poles: [p, p], integrator: true });
  const g = model.gvd(fc), tg = cmul(g, shape(fc)), mag = Math.hypot(tg[0], tg[1]) * hf / vm;
  return { k: 1 / mag, zeros: [z, z], poles: [p, p], integrator: true };
}
export { sq as _sq };
