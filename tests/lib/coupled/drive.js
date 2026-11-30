/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drive.js — sound and vibration of an electric drive (0.12 EC.10.2): the radial force waves the air-gap field puts on the stator, the modes of the stator
 * ring, the resonant response, and the sound a cylinder of that size radiates. DOM-free, 64-bit. SI units.
 *
 * Method and sources:
 *   Force waves: the radial pressure on the stator bore is the Maxwell stress sigma = B^2 / (2 mu0). Write the air-gap field as a sum of rotating waves
 *   B_i cos(nu_i theta - w_i t); the product of two waves gives (B_i B_j / 2)[cos((nu_i - nu_j) theta - (w_i - w_j) t) + cos((nu_i + nu_j) theta - (w_i + w_j) t)], so each pair
 *   makes a force wave of spatial order r = |nu_i -+ nu_j| and frequency |w_i -+ w_j| / 2 pi with pressure amplitude B_i B_j / (2 mu0) (halved again for i = j, and
 *   the steady part for i = j at order 0) (Gieras, Wang & Lai, Noise of Polyphase Electric Motors, ch. 2; Jordan, Geraeusche von Drehfeldmaschinen).
 *   Stator ring modes (in-plane bending of a thin ring of mean radius R and thickness h, Den Hartog, Mechanical Vibrations; Gieras ch. 4):
 *     f_r = (1 / 2 pi) sqrt(E I / (rho A R^4)) r (r^2 - 1) / sqrt(r^2 + 1) / sqrt(Dm),   r >= 2,   f_0 = (1 / 2 pi R) sqrt(E / rho) / sqrt(Dm) (breathing)
 *   Dm = 1 + (teeth and winding mass) / (yoke mass) is the usual mass-loading factor. A single-degree-of-freedom response per mode:
 *     |w| = (p / (m'' w_r^2)) / sqrt((1 - (f/f_r)^2)^2 + (2 zeta f / f_r)^2),  m'' = rho h Dm (1 + 1/r^2) per unit area (modal mass of ring bending with its tangential motion).
 *   Radiation (infinite cylinder of radius a, mode r): sigma_r = 2 / (pi k a [J_r'(ka)^2 + Y_r'(ka)^2]), k = 2 pi f / c0, tending to 1 for large ka
 *   (Fahy & Gardonio, Sound and Structural Vibration, §5.7); radiated power W = rho0 c0 sigma (2 pi a L) <v^2>, <v^2> = (omega |w|)^2 / 4 for r >= 1 and /2 for r = 0.
 * Limits: a ring, not a stator with teeth and a frame (the mass factor stands in for them); circular modes only (no axial modes, no frame resonance);
 * a long cylinder in free air (end effects and the frame's own radiation are not in it); the force harmonics you give are the force harmonics used (no slotting is
 * derived here). A first estimate to find which force wave meets which mode, not a noise guarantee.
 */
export const MU0 = 4e-7 * Math.PI;
const EULER = 0.5772156649015329;
const fact = (n) => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
/** Bessel function of the first kind, integer order n >= 0, by its power series (good to about 1e-8 absolute up to x = 20, 1e-14 below 8). */
export function besselJ(n, x) {
  if (x === 0) return n === 0 ? 1 : 0;
  const h = x / 2; let term = Math.pow(h, n) / fact(n), s = term;
  for (let k = 1; k < 200; k++) { term *= -h * h / (k * (k + n)); s += term; if (Math.abs(term) < 1e-18 * Math.abs(s) && k > h) break; }
  return s;
}
const harm = (k) => { let s = 0; for (let i = 1; i <= k; i++) s += 1 / i; return s; };
/** Bessel function of the second kind, integer order n >= 0 (series for orders 0 and 1, then the stable upward recurrence). */
export function besselY(n, x) {
  const h = x / 2, j0 = besselJ(0, x), j1 = besselJ(1, x);
  // Y0 = (2/pi)[(ln(x/2) + gamma) J0 + sum_{k>=1} (-1)^{k+1} H_k (x^2/4)^k / (k!)^2]
  let sum0 = 0; { let q = 1; for (let k = 1; k < 200; k++) { q *= (h * h) / (k * k); const term = (k % 2 ? 1 : -1) * harm(k) * q; sum0 += term; if (q < 1e-20 * Math.abs(sum0 || 1) && k > h) break; } }
  const y0 = 2 / Math.PI * ((Math.log(h) + EULER) * j0 + sum0);
  if (n === 0) return y0;
  let sum1 = 0; { let q = h; for (let k = 0; k < 200; k++) { if (k > 0) q *= -(h * h) / (k * (k + 1)); const psi = (m) => -EULER + harm(m - 1); sum1 += (psi(k + 1) + psi(k + 2)) * q; if (Math.abs(q) < 1e-20 && k > h) break; } }
  // Y1 = -2/(pi x) + (2/pi) ln(x/2) J1 - (1/pi) sum_{k>=0} (-1)^k [psi(k+1) + psi(k+2)] (x/2)^{2k+1} / (k! (k+1)!); q holds the signed power term
  const y1 = -2 / (Math.PI * x) + 2 / Math.PI * Math.log(h) * j1 - sum1 / Math.PI;
  if (n === 1) return y1;
  let a = y0, b = y1; for (let m = 1; m < n; m++) { const c = 2 * m / x * b - a; a = b; b = c; } return b;
}
const dJ = (n, x) => (n === 0 ? -besselJ(1, x) : (besselJ(n - 1, x) - besselJ(n + 1, x)) / 2), dY = (n, x) => (n === 0 ? -besselY(1, x) : (besselY(n - 1, x) - besselY(n + 1, x)) / 2);
/** Radiation efficiency of mode r of an infinite cylinder at ka (see the header): tends to 1 for ka large; uses 1 above ka = 20 where the series loses digits. */
export function radiationEfficiency(r, ka) { if (ka > 20) return 1; if (ka <= 0) return 0; const a = dJ(r, ka), b = dY(r, ka); return 2 / (Math.PI * ka * (a * a + b * b)); }

/** Natural frequencies of the ring modes: { E, rho, R (mean radius, m), h (yoke thickness, m), dm (mass loading, >= 1), modes: [0, 2, 3, ...] } -> [{ r, f }]. */
export function ringModes({ E, rho, R, h, dm = 1, orders = [0, 2, 3, 4, 5, 6] }) {
  const I = h ** 3 / 12, A = h;   // per unit axial length: EI/(rho A R^4) with I = h^3/12 (per unit width) and A = h
  const base = Math.sqrt(E * I / (rho * A * R ** 4)) / (2 * Math.PI) / Math.sqrt(dm);
  return orders.map((r) => ({ r, f: r === 0 ? Math.sqrt(E / rho) / (2 * Math.PI * R) / Math.sqrt(dm) : base * r * (r * r - 1) / Math.sqrt(r * r + 1) }));
}
/** Force waves from rotating field components [{nu, f, b}] (signed order nu, frequency in Hz, amplitude in T): list of { r, f, p } sorted by pressure, merged where order and frequency agree. */
export function forceWaves(components, { minPa = 0 } = {}) {
  // sigma = B^2 / (2 mu0) with B = sum_i B_i cos(nu_i theta - w_i t). Squared: sum_i B_i^2 cos^2(.) + 2 sum_{i<j} B_i B_j cos(.) cos(.).
  //   cos^2 A = (1 + cos 2A) / 2:                      steady part B_i^2 / (4 mu0), a wave of order 2 nu_i at 2 f_i with amplitude B_i^2 / (4 mu0)
  //   2 cos A cos B = cos(A - B) + cos(A + B):         two waves, each of amplitude B_i B_j / (2 mu0): (nu_i -+ nu_j) at (f_i -+ f_j)
  // Each wave is written cos(nu theta - 2 pi f t) with f > 0 (a wave with f < 0 is flipped to (-nu, -f)); nu keeps its sign, which is the direction it turns.
  // Waves with the same signed nu and f are added (all components are taken in phase at time zero).
  const raw = [], push = (nu, f, p) => { if (Math.abs(f) < 1e-9) return; if (f < 0) { nu = -nu; f = -f; } raw.push({ nu, f, p }); };
  for (let i = 0; i < components.length; i++) {
    const a = components[i]; push(2 * a.nu, 2 * a.f, a.b * a.b / (4 * MU0));
    for (let j = i + 1; j < components.length; j++) { const b = components[j], p = a.b * b.b / (2 * MU0); push(a.nu - b.nu, a.f - b.f, p); push(a.nu + b.nu, a.f + b.f, p); }
  }
  const merged = new Map();
  for (const w of raw) { const key = w.nu + '@' + w.f.toFixed(6); const m = merged.get(key); if (m) m.p += w.p; else merged.set(key, { nu: w.nu, r: Math.abs(w.nu), f: w.f, p: w.p }); }
  return [...merged.values()].filter((w) => w.p > minPa).sort((x, y) => y.p - x.p);
}
/** Response of the ring to one force wave: nearest ring mode of the same order. */
export function response(wave, { E, rho, R, h, L, dm = 1, zeta = 0.02, c0 = 343, rho0 = 1.204 }) {
  const modes = ringModes({ E, rho, R, h, dm, orders: [wave.r] }); if (!modes.length || (wave.r === 1)) return null;
  const fr = modes[0].f, mpp = rho * h * dm * (1 + (wave.r ? 1 / (wave.r * wave.r) : 0)), wr = 2 * Math.PI * fr;
  const amp = 1 / Math.sqrt((1 - (wave.f / fr) ** 2) ** 2 + (2 * zeta * wave.f / fr) ** 2), w = wave.p / (mpp * wr * wr) * amp;
  const om = 2 * Math.PI * wave.f, v2 = (om * w) ** 2 / (wave.r === 0 ? 2 : 4), ka = om / c0 * R, sg = radiationEfficiency(wave.r, ka), W = rho0 * c0 * sg * (2 * Math.PI * R * L) * v2;
  return { r: wave.r, f: wave.f, p: wave.p, fr, ratio: wave.f / fr, amplification: amp, w, velocity: om * w, sigma: sg, power: W, lw: W > 0 ? 10 * Math.log10(W / 1e-12) : -Infinity, ka };
}
