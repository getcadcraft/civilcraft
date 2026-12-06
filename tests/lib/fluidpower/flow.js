/* SPDX-License-Identifier: Apache-2.0 */
/**
 * flow.js: restriction laws shared by every part (FX.760). Pure functions, SI, gauge pressures in, absolute only for gas.
 *
 * sreg(x, eps)       a smoothed signed square root: x / (x^2 + eps^2)^(1/4). For |x| >> eps it is sign(x) sqrt|x| (relative error
 *                    about eps^2 / (4 x^2)); near zero it is linear, which keeps Newton well behaved where the orifice law has an
 *                    infinite slope. eps is medium.regularize (Pa for oil, a dimensionless ratio for gas).
 * orificeFlow        turbulent orifice equation  Q = Cd A sqrt(2 dp / rho)   (any fluid mechanics text; Merritt 1967 ch. 3 eq. for
 *                    the sharp-edged orifice; Manring 2005 ch. 3).
 * isoFlow            ISO 6358 flow of a pneumatic component by sonic conductance C [m3/(s Pa)] and critical pressure ratio b:
 *                      choked      (pd/pu <= b):   mdot = C rho0 pu sqrt(T0/T)
 *                      subsonic    (pd/pu >  b):   mdot = C rho0 pu sqrt(T0/T) sqrt(1 - ((pd/pu - b)/(1 - b))^2)
 *                    with pu, pd absolute, rho0 and T0 the reference density and temperature of the rating. The elliptic subsonic
 *                    curve is the one the standard prescribes; we have not read ISO 6358 itself (public summaries): "not checked against the standard".
 *                    The curve has an infinite slope at pd = pu; that is smoothed with sreg on the radicand (|x| < 3e-4 linear).
 */
export function sreg(x, eps) { return x / Math.pow(x * x + eps * eps, 0.25); }

export function orificeFlow(Cd, A, rho, dp, eps) { return Cd * A * Math.sqrt(2 / rho) * sreg(dp, eps); }

/** Mass flow from a to b (a, b gauge Pa); negative if b is higher. */
export function isoFlow(C, b, pa, pb, m) {
  const A = pa + m.pAtm, B = pb + m.pAtm;
  const up = A >= B ? A : B, dn = A >= B ? B : A;
  const r = dn / up;
  const k = C * m.refDensity * up * Math.sqrt(m.refTemperature / m.temperature);
  let f;
  if (r <= b) f = 1;
  else { const s = (r - b) / (1 - b); f = sreg(1 - s * s, m.regularize); }
  return A >= B ? k * f : -k * f;
}

/** Normalised guard for the choked / subsonic switch: positive subsonic, negative choked (+1 when the element passes nothing). */
export function chokeGuard(b, pa, pb, frac, m) {
  if (!(frac > 1e-9)) return 1;
  const A = pa + m.pAtm, B = pb + m.pAtm;
  const up = Math.max(A, B), dn = Math.min(A, B);
  if (up - dn < 1e-3 * m.pAtm) return 1;
  return dn / up - b;
}
