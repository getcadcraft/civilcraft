/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mems.js — micro-machined sensor models (0.12 EC.10.2): a cantilever beam (stiffness, resonances, mass loading), a capacitive accelerometer with its pull-in
 * voltage, squeeze-film damping with the quality factor and the thermal-mechanical noise floor. Closed forms, DOM-free, 64-bit.
 *
 * Sources (written from the textbook forms):
 *   Euler-Bernoulli cantilever: f_n = (lambda_n^2 / 2 pi) sqrt(E I / (rho A L^4)), roots of cos(lambda) cosh(lambda) = -1, lambda_1 = 1.8751 (Timoshenko, Vibration
 *     Problems in Engineering; Senturia, Microsystem Design, ch. 9); tip stiffness k = 3 E I / L^3 = E w t^3 / (4 L^3); I = w t^3 / 12.
 *   Parallel plate capacitor C = eps A / g; electrostatic force F = eps A V^2 / (2 (g - x)^2); pull-in at x = g / 3, V_PI = sqrt(8 k g^3 / (27 eps A)) (Senturia ch. 6).
 *   Squeeze film, rectangular plate L x W (L >= W) in a gap h, viscosity mu: c = mu L W^3 / h^3 (1 - 0.63 W / L) (Blech, J. Lubrication Tech. 105 (1983) 1; the form quoted
 *     in Senturia ch. 7 and Kovacs, Micromachined Transducers; recalled, not re-read: check against your own source). Valid for squeezing (slow, incompressible) films.
 *   Thermal-mechanical (Brownian) noise of a damped oscillator: a_n = sqrt(4 kB T c) / m  (m/s^2 per root hertz) (Gabrielson, IEEE Trans. Electron Devices 40 (1993) 903).
 * Limits: isotropic material, small deflection, beam of constant rectangular section, no residual stress, no anchor compliance, no fringing field in the capacitor, no
 * gas rarefaction in the damping. Silicon values the user types; none are assumed.
 */
export const EPS0 = 8.8541878128e-12, KB = 1.380649e-23;
/** The first n roots lambda of cos(l) cosh(l) = -1 by bisection (they are near (2k - 1) pi / 2 for k >= 2). */
export function cantileverRoots(n = 4) {
  const f = (l) => Math.cos(l) * Math.cosh(l) + 1, out = [];
  let lo = 1.0; while (out.length < n) {
    let hi = lo + 0.05; while (f(lo) * f(hi) > 0) { lo = hi; hi += 0.05; }
    for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
    out.push((lo + hi) / 2); lo = hi + 0.1;
  }
  return out;
}
/** Cantilever of length L, width w, thickness t (m), Young's modulus E (Pa), density rho. */
export function cantilever({ L, w, t, E, rho, tipMass = 0, modes = 3 }) {
  const I = w * t ** 3 / 12, A = w * t, m = rho * A * L, k = 3 * E * I / L ** 3, roots = cantileverRoots(modes);
  const f = roots.map((l) => (l * l / (2 * Math.PI)) * Math.sqrt(E * I / (rho * A * L ** 4)));
  // a point mass at the tip lowers the first mode: Rayleigh with the beam's 33/140 effective mass (Thomson, Theory of Vibration; Senturia ch. 9)
  const mEff = 33 / 140 * m, f1loaded = Math.sqrt(k / (mEff + tipMass)) / (2 * Math.PI);
  return { I, A, mass: m, k, lambdas: roots, f, mEff, f1loaded, f1rayleigh: Math.sqrt(k / mEff) / (2 * Math.PI) };
}
/** Capacitive accelerometer: a proof mass m on a spring k over a gap g with plate area A (plates face each other, one gap; or differential with two). */
export function accelerometer({ m, k, g, A, er = 1, differential = false }) {
  const eps = EPS0 * er, C0 = eps * A / g, f0 = Math.sqrt(k / m) / (2 * Math.PI);
  const sens = eps * A * m / (g * g * k) * (differential ? 2 : 1);   // dC / da at small deflection (F/(m/s^2))
  const vpi = Math.sqrt(8 * k * g ** 3 / (27 * eps * A));
  return { C0, f0, xPerG: m * 9.80665 / k, dCdA: sens, dCperG: sens * 9.80665, vpi, xpi: g / 3, relSens: sens / C0 };
}
/** Static deflection of the parallel-plate actuator at voltage V on the stable branch (k x = eps A V^2 / (2 (g - x)^2)), null above pull-in. Bisection on [0, g/3]. */
export function staticDeflection({ k, g, A, er = 1 }, V) {
  const eps = EPS0 * er, F = (x) => k * x - eps * A * V * V / (2 * (g - x) ** 2);
  let lo = 0, hi = g / 3; if (F(hi) < 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (F(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
/** Squeeze-film damping coefficient (N s / m) of a rectangular plate L x W over a gap h in a gas of viscosity mu (Pa s), and the Q it gives with k and m. */
export function squeezeFilm({ L, W, h, mu = 1.81e-5, k, m }) {
  const Lg = Math.max(L, W), Wg = Math.min(L, W), c = mu * Lg * Wg ** 3 / h ** 3 * (1 - 0.63 * Wg / Lg);
  const Q = k && m ? Math.sqrt(k * m) / c : null;
  return { c, Q };
}
/** Brownian acceleration noise density, m/s^2 per root Hz, and in micro-g per root Hz. */
export function brownianNoise({ c, m, T = 300 }) { const a = Math.sqrt(4 * KB * T * c) / m; return { a, ug: a / 9.80665 * 1e6 }; }

/**
 * A second, independent route to the cantilever resonances: Euler-Bernoulli beam finite elements (cubic Hermite, consistent mass; Przemieniecki, Theory of Matrix
 * Structural Analysis, ch. 5), clamped at the root, an optional point mass at the tip, lowest `count` frequencies by dense inverse iteration with deflation.
 */
export function cantileverFE({ L, w, t, E, rho, tipMass = 0, elements = 24, count = 2 }) {
  const n = elements, h = L / n, EI = E * w * t ** 3 / 12, rA = rho * w * t, dof = 2 * (n + 1), nd = dof - 2;   // drop the clamped node's two dofs
  const K = Array.from({ length: dof }, () => new Float64Array(dof)), M = Array.from({ length: dof }, () => new Float64Array(dof));
  const ke = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h], [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]].map((r) => r.map((x) => x * EI / h ** 3));
  const me = [[156, 22 * h, 54, -13 * h], [22 * h, 4 * h * h, 13 * h, -3 * h * h], [54, 13 * h, 156, -22 * h], [-13 * h, -3 * h * h, -22 * h, 4 * h * h]].map((r) => r.map((x) => x * rA * h / 420));
  for (let e = 0; e < n; e++) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { K[2 * e + a][2 * e + b] += ke[a][b]; M[2 * e + a][2 * e + b] += me[a][b]; }
  M[dof - 2][dof - 2] += tipMass;
  const sub = (A) => A.slice(2).map((r) => Float64Array.from(r.slice(2)));
  const Ks = sub(K), Ms = sub(M), lu = Ks.map((r) => Float64Array.from(r)), piv = [];
  for (let c = 0; c < nd; c++) { let p = c; for (let r = c + 1; r < nd; r++) if (Math.abs(lu[r][c]) > Math.abs(lu[p][c])) p = r; [lu[c], lu[p]] = [lu[p], lu[c]]; piv.push(p); for (let r = c + 1; r < nd; r++) { const f = lu[r][c] / lu[c][c]; lu[r][c] = f; for (let k = c + 1; k < nd; k++) lu[r][k] -= f * lu[c][k]; } }
  const solve = (b) => { const x = Float64Array.from(b); for (let c = 0; c < nd; c++) { const p = piv[c]; if (p !== c) { const t0 = x[c]; x[c] = x[p]; x[p] = t0; } } for (let c = 0; c < nd; c++) for (let r = c + 1; r < nd; r++) x[r] -= lu[r][c] * x[c]; for (let i = nd - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < nd; k++) s -= lu[i][k] * x[k]; x[i] = s / lu[i][i]; } return x; };
  const mul = (A, x) => A.map((r) => { let s = 0; for (let k = 0; k < nd; k++) s += r[k] * x[k]; return s; });
  const out = [], vecs = [];
  for (let m = 0; m < count; m++) {
    let x = Float64Array.from({ length: nd }, (_, i) => Math.sin(i * 1.7 + m) + 0.5), lam = 0;
    for (let it = 0; it < 300; it++) {
      for (const v of vecs) { const Mv = mul(Ms, v); let d = 0, nn = 0; for (let i = 0; i < nd; i++) { d += x[i] * Mv[i]; nn += v[i] * Mv[i]; } for (let i = 0; i < nd; i++) x[i] -= d / nn * v[i]; }
      const y = solve(mul(Ms, x)), My = mul(Ms, y); let yy = 0; for (let i = 0; i < nd; i++) yy += y[i] * My[i]; const s = Math.sqrt(yy); const xn = y.map((v) => v / s);
      const Kx = mul(Ks, xn), Mx = mul(Ms, xn); let a = 0, b = 0; for (let i = 0; i < nd; i++) { a += xn[i] * Kx[i]; b += xn[i] * Mx[i]; } const l2 = a / b;
      x = Float64Array.from(xn); if (Math.abs(l2 - lam) < 1e-14 * l2) { lam = l2; break; } lam = l2;
    }
    vecs.push(x); out.push(Math.sqrt(lam) / (2 * Math.PI));
  }
  return out;
}
