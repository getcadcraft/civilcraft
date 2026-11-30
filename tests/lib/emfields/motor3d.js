/* SPDX-License-Identifier: Apache-2.0 */
/**
 * motor3d.js — a first 3-D form of motor fields with motion (0.12 EC.9.2): air-core magnetostatics by the Biot-Savart law and by the magnetic surface-charge
 * model of block permanent magnets, a rotor of blocks turning past a rectangular coil, flux linkage against angle and the back voltage at a speed.
 * DOM-free, 64-bit. NO IRON: there is no stator or rotor steel in this model (permeability 1 everywhere), so it is right for coreless machines and for the
 * magnet field itself, and it over-predicts nothing it cannot see: a machine with steel is a different calculation (the 2-D sheets in this add-on).
 *
 * Sources: Biot-Savart for a straight segment (Jackson, Classical Electrodynamics 3rd ed., §5.2; closed form for a finite segment in Griffiths ex. 5.5).
 * Block magnet of remanence Br magnetised along its thickness: equivalent surface "charge" density +-Br/mu0 on the two end faces (Furlani, Permanent Magnet
 * and Electromechanical Devices, §4.2; Camacho & Sosa, Rev. Mex. Fis. E 59 (2013) 8, whose on-axis closed form is the test), B = Br/(4 pi) integral of
 * (r - r') / |r - r'|^3 dA with the sign of the face; integrated by Gauss-Legendre panels. Flux through a rectangle by Gauss-Legendre in two directions.
 * Back voltage e = -d(lambda)/dt = -omega d(lambda)/d(theta) with lambda = turns x flux.
 */
export const MU0 = 4e-7 * Math.PI;
const GL = { 3: [[-0.7745966692414834, 0.5555555555555556], [0, 0.8888888888888888], [0.7745966692414834, 0.5555555555555556]],
  5: [[-0.9061798459386640, 0.2369268850561891], [-0.5384693101056831, 0.4786286704993665], [0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.9061798459386640, 0.2369268850561891]] };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => Math.hypot(a[0], a[1], a[2]);

/** Flux density (T) of a straight current segment a -> b carrying I (A) at point p: the closed form for a finite wire. */
export function segmentField(a, b, I, p) {
  const d = sub(b, a), L = norm(d); if (L === 0) return [0, 0, 0];
  const u = mul(d, 1 / L), r = sub(p, a), z = dot(r, u), rho = sub(r, mul(u, z)), rr = norm(rho);
  if (rr < 1e-12 * Math.max(L, 1e-30)) return [0, 0, 0];
  const k = MU0 * I / (4 * Math.PI * rr) * ((L - z) / Math.hypot(rr, L - z) + z / Math.hypot(rr, z));
  const dir = cross(u, mul(rho, 1 / rr)); return mul(dir, k);
}
/** A closed polyline of corner points carrying I: B at p. */
export function polylineField(pts, I, p, closed = true) {
  let B = [0, 0, 0]; const n = pts.length;
  for (let k = 0; k < (closed ? n : n - 1); k++) B = add(B, segmentField(pts[k], pts[(k + 1) % n], I, p));
  return B;
}
/** Regular polygon approximating a circle: points around the axis z, radius R, centre c. */
export function circlePoints(c, R, n = 96) { return Array.from({ length: n }, (_, k) => [c[0] + R * Math.cos(2 * Math.PI * k / n), c[1] + R * Math.sin(2 * Math.PI * k / n), c[2]]); }

/**
 * A block magnet: { c: centre, n: unit vector along the magnetisation (thickness c), t: unit vector across, a: size along t, b: size along t x n... see below,
 * len: thickness along n, br: remanence (T, signed) }. The two end faces are rectangles a x b spanned by t and w = n x t.
 */
export function magnetField(m, p, panels = 6) {
  const t = m.t, n = m.n, w = cross(n, t), B = [0, 0, 0], half = (m.len || 0) / 2;
  for (const sgn of [1, -1]) {
    const fc = add(m.c, mul(n, sgn * half));
    const np = panels, pa = m.a / np, pb = m.b / np;
    for (let i = 0; i < np; i++) for (let j = 0; j < np; j++) {
      const ca = -m.a / 2 + (i + 0.5) * pa, cb = -m.b / 2 + (j + 0.5) * pb;
      for (const [x, wx] of GL[3]) for (const [y, wy] of GL[3]) {
        const q = add(fc, add(mul(t, ca + x * pa / 2), mul(w, cb + y * pb / 2))), r = sub(p, q), r3 = Math.pow(dot(r, r), 1.5);
        const dA = wx * wy * pa * pb / 4, f = sgn * m.br / (4 * Math.PI) * dA / r3;
        B[0] += f * r[0]; B[1] += f * r[1]; B[2] += f * r[2];
      }
    }
  }
  return B;
}
/** On-axis field of a block magnet (a x b face, thickness len, remanence br) at distance z from the face, outside it (Camacho & Sosa 2013). */
export function magnetAxisClosedForm({ a, b, len, br, z }) {
  const f = (zz) => Math.atan(a * b / (2 * zz * Math.sqrt(4 * zz * zz + a * a + b * b)));
  return br / Math.PI * (f(z) - f(z + len));
}
/** Flux (Wb) of a field function B(p) through a rectangle: corner o, side vectors u and v (normal u x v), 5 x 5 Gauss points per panel. */
export function rectFlux(B, o, u, v, panels = 3) {
  const nrm = cross(u, v), A = norm(nrm), nn = mul(nrm, 1 / A); let s = 0;
  for (let i = 0; i < panels; i++) for (let j = 0; j < panels; j++) for (const [x, wx] of GL[5]) for (const [y, wy] of GL[5]) {
    const f = (i + 0.5 + x / 2) / panels, g = (j + 0.5 + y / 2) / panels, p = add(o, add(mul(u, f), mul(v, g)));
    s += wx * wy / 4 * dot(B(p), nn);
  }
  return s * A / (panels * panels);
}

/**
 * A rotor of poles blocks on a circle turning past one rectangular coil.
 *   rotor: { poles (even), radius (m, to the magnet centres), a (arc width), b (axial length), len (radial thickness), br (T) }
 *   coil:  { radius (m, plane at this distance from the axis, facing the rotor), width (m, tangential), height (m, axial), turns }
 * Flux linkage lambda(theta) over one electrical period (two poles), with samples.
 */
export function sweep(rotor, coil, o = {}) {
  const N = o.samples ?? 48, P = rotor.poles, period = 4 * Math.PI / P, thetas = [], lam = [];
  const mags = (th) => Array.from({ length: P }, (_, k) => { const ang = th + 2 * Math.PI * (k + 0.5) / P, n = [Math.cos(ang), Math.sin(ang), 0];
    return { c: [rotor.radius * n[0], rotor.radius * n[1], 0], n, t: [-n[1], n[0], 0], a: rotor.a, b: rotor.b, len: rotor.len, br: rotor.br * (k % 2 === 0 ? 1 : -1) }; });
  const o0 = [coil.radius, -coil.width / 2, -coil.height / 2], u = [0, coil.width, 0], v = [0, 0, coil.height];   // coil in the plane x = radius, normal +x (radial)
  for (let s = 0; s < N; s++) {
    const th = period * s / N, M = mags(th), B = (p) => { let b = [0, 0, 0]; for (const m of M) b = add(b, magnetField(m, p, o.panels ?? 3)); return b; };
    thetas.push(th); lam.push(rectFlux(B, o0, u, v, 2) * coil.turns);
  }
  return { thetas, lambda: lam, period };
}
/** Back voltage over the period at a speed (rpm): central difference of lambda, e = -omega d lambda / d theta. Harmonics of the flux linkage by DFT (odd ones only for half-wave symmetry). */
export function backEmf(sw, rpm) {
  const N = sw.lambda.length, om = rpm * 2 * Math.PI / 60, h = sw.period / N, e = sw.lambda.map((_, k) => -om * (sw.lambda[(k + 1) % N] - sw.lambda[(k - 1 + N) % N]) / (2 * h));
  const harm = []; for (let n = 1; n <= 9; n++) { let re = 0, im = 0; for (let k = 0; k < N; k++) { re += sw.lambda[k] * Math.cos(2 * Math.PI * n * k / N); im += sw.lambda[k] * Math.sin(2 * Math.PI * n * k / N); } harm.push(2 / N * Math.hypot(re, im)); }
  const rms = Math.sqrt(e.reduce((s, x) => s + x * x, 0) / N), peak = Math.max(...e.map(Math.abs)), thd = Math.sqrt(harm.slice(1).reduce((s, x) => s + x * x, 0)) / harm[0];
  return { e, rms, peak, harm, thd, freq: rpm / 60 * 2 * Math.PI / sw.period, omega: om };
}
