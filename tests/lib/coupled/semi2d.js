/* SPDX-License-Identifier: Apache-2.0 */
/**
 * semi2d.js — a two-dimensional p-n junction by the nonlinear Poisson equation (0.12 EC.10.2): potential, field and charge of a planar diode with a diffused
 * window of finite width, at equilibrium and at reverse bias. DOM-free, 64-bit. Units: micrometers in, cm^-3 and volts for the physics.
 *
 * Equation (S. M. Sze & K. K. Ng, Physics of Semiconductor Devices 3rd ed., ch. 2; S. Selberherr, Analysis and Simulation of Semiconductor Devices, ch. 2):
 *   div(eps grad psi) = -q (p - n + N_D - N_A),   n = n_i exp((psi - phi_n) / V_t),   p = n_i exp((phi_p - psi) / V_t)
 * with the quasi-Fermi levels held flat, phi_p = 0 and phi_n = V_r everywhere (reverse bias of V_r volts across the diode: no current flows, so they cannot
 * differ from the contacts). That is exactly right for equilibrium and accurate for reverse bias below breakdown; it is wrong for forward bias, which is refused.
 * Boltzmann statistics, no impact ionization, no oxide charge, no surface states, abrupt doping steps in a box (the corner of the box makes the cylindrical
 * edge field concentration the textbooks describe). Newton iteration on a five-point finite-difference grid with conjugate gradients inside.
 * Domain: x from 0 (a symmetry plane through the middle of the window) to `width`, y downward from the top surface; the n+ box is x < wj, y < yj; the top contact
 * sits over x < wc inside the window; the substrate contact is the bottom. Elsewhere the boundary is insulating (zero normal field).
 * Closed forms checked against: V_bi = V_t ln(N_A N_D / n_i^2); one-sided abrupt depletion width W = sqrt(2 eps (V_bi + V_r) / (q N_A)) and its peak field q N_A W / eps (Sze & Ng ch. 2).
 */
/** Error function (Abramowitz & Stegun 7.1.26 is too coarse; this is the series / continued fraction pair, good to about 1e-14). */
import { msg } from './msgs.js';
function erf(x) {
  const ax = Math.abs(x); if (ax < 3) { let s = ax, t = ax, n = 0; while (Math.abs(t) > 1e-17 * Math.abs(s)) { n++; t *= -ax * ax / n; s += t / (2 * n + 1); if (n > 200) break; } return Math.sign(x) * 2 / Math.sqrt(Math.PI) * s; }
  let f = 0; for (let k = 60; k >= 1; k--) f = k / 2 / (ax + f);   // erfc by Lentz-type continued fraction
  return Math.sign(x) * (1 - Math.exp(-ax * ax) / Math.sqrt(Math.PI) / (ax + f));
}
export { erf };
export const Q = 1.602176634e-19, KB = 1.380649e-23, EPS0 = 8.8541878128e-14;   // C, J/K, F/cm
export function solve(o) {
  const T = o.T ?? 300, Vt = KB * T / Q, ni = o.ni ?? 1e10, eps = EPS0 * (o.epsr ?? 11.7), Na = o.na, Nd = o.nd, Vr = o.vr ?? 0;
  if (Vr < 0) throw new Error(msg('physics.error.forward'));
  const um = 1e-4, hx = (o.dx ?? 0.25) * um, nx = Math.round(o.width / (o.dx ?? 0.25)), ny = Math.round(o.depth / (o.dx ?? 0.25)), nxn = nx + 1, nyn = ny + 1, N = nxn * nyn, id = (i, j) => j * nxn + i;
  const jx = Math.round(o.wj / (o.dx ?? 0.25)), jy = Math.round(o.yj / (o.dx ?? 0.25)), cx = Math.round((o.wc ?? o.wj) / (o.dx ?? 0.25));
  const dop = new Float64Array(N), soft = o.soft ?? 0, step = (u) => 0.5 * (1 + erf(u)), ddx = o.dx ?? 0.25;
  // soft > 0 (micrometers): the n+ box edges are smoothed with an error function of that width, the way a real diffusion looks; 0 is the abrupt box
  for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) dop[id(i, j)] = soft > 0 ? Nd * step((o.yj - j * ddx) / soft) * step((o.wj - i * ddx) / soft) - Na : (i <= jx && j <= jy) ? Nd - Na : -Na;
  // net doping at the box edge nodes: blend by area so the junction sits between nodes
  const psi = new Float64Array(N), nIon = new Float64Array(N), pIon = new Float64Array(N);
  // contact potentials: bottom p contact psi = -Vt ln(Na/ni); top n+ contact psi = Vr + Vt ln(Nd/ni)
  const psiP = -Vt * Math.log(Na / ni), psiN = Vr + Vt * Math.log(Nd / ni);
  const fixed = new Uint8Array(N), val = new Float64Array(N);
  for (let i = 0; i < nxn; i++) { fixed[id(i, ny)] = 1; val[id(i, ny)] = psiP; if (i <= cx) { fixed[id(i, 0)] = 1; val[id(i, 0)] = psiN; } }
  for (let n = 0; n < N; n++) psi[n] = fixed[n] ? val[n] : (dop[n] > 0 ? Vr + Vt * Math.log(Nd / ni) : psiP);
  const dens = (n) => { const e1 = Math.exp(Math.min(80, (psi[n] - Vr) / Vt)), e2 = Math.exp(Math.min(80, (0 - psi[n]) / Vt)); nIon[n] = ni * e1; pIon[n] = ni * e2; };
  const cgSolve = (apply, diag, b, x) => { const r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N); apply(x, Ap); let bn = 0; for (let n = 0; n < N; n++) { r[n] = fixed[n] ? 0 : b[n] - Ap[n]; bn += b[n] * b[n]; } bn = Math.sqrt(bn) || 1; let rz = 0; for (let n = 0; n < N; n++) { z[n] = fixed[n] ? 0 : r[n] / diag[n]; p[n] = z[n]; rz += r[n] * z[n]; }
    for (let it = 0; it < 5000; it++) { let rn = 0; for (let n = 0; n < N; n++) rn += r[n] * r[n]; if (Math.sqrt(rn) <= 1e-12 * bn) break; apply(p, Ap); let pAp = 0; for (let n = 0; n < N; n++) pAp += p[n] * Ap[n]; if (pAp <= 0) break; const a = rz / pAp; for (let n = 0; n < N; n++) { x[n] += a * p[n]; r[n] -= a * Ap[n]; } let rz2 = 0; for (let n = 0; n < N; n++) { z[n] = fixed[n] ? 0 : r[n] / diag[n]; rz2 += r[n] * z[n]; } const be = rz2 / rz; rz = rz2; for (let n = 0; n < N; n++) p[n] = z[n] + be * p[n]; } };
  // Laplacian with insulating (mirror) boundaries: nodes on the box edge carry half or quarter cells
  const wxn = (i) => (i === 0 || i === nx ? 0.5 : 1), wyn = (j) => (j === 0 || j === ny ? 0.5 : 1), area = (i, j) => hx * hx * wxn(i) * wyn(j);
  const lap = (x, y, extra) => { for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) { const n = id(i, j); if (fixed[n]) { y[n] = x[n]; continue; } let s = 0; if (i > 0 && !fixed[id(i - 1, j)] || i > 0) s += eps * wyn(j) * (x[n] - x[id(i - 1, j)]); if (i < nx) s += eps * wyn(j) * (x[n] - x[id(i + 1, j)]); if (j > 0) s += eps * wxn(i) * (x[n] - x[id(i, j - 1)]); if (j < ny) s += eps * wxn(i) * (x[n] - x[id(i, j + 1)]); y[n] = s + (extra ? extra[n] * x[n] : 0); } };
  let it = 0, resn = 0;
  for (; it < 60; it++) {
    for (let n = 0; n < N; n++) dens(n);
    // residual F = -lap(psi) - q area (p - n + dop) ... assemble Newton: (K + q/Vt area (n + p)) dpsi = -(K psi - q area (p - n + dop)) with K psi = lap
    const Kpsi = new Float64Array(N); lap(psi, Kpsi, null);
    const res = new Float64Array(N), ex = new Float64Array(N), diag = new Float64Array(N);
    for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) { const n = id(i, j); if (fixed[n]) { res[n] = 0; diag[n] = 1; continue; } const a = area(i, j); res[n] = -(Kpsi[n] - Q * a * (pIon[n] - nIon[n] + dop[n])) * 1; ex[n] = Q / Vt * a * (nIon[n] + pIon[n]); let d = 0; if (i > 0) d += eps * wyn(j); if (i < nx) d += eps * wyn(j); if (j > 0) d += eps * wxn(i); if (j < ny) d += eps * wxn(i); diag[n] = d + ex[n]; }
    let rn = 0; for (let n = 0; n < N; n++) rn += res[n] * res[n]; resn = Math.sqrt(rn);
    const dpsi = new Float64Array(N); cgSolve((x, y) => lap(x, y, ex), diag, res, dpsi);
    let m = 0; for (let n = 0; n < N; n++) m = Math.max(m, Math.abs(dpsi[n]));
    const damp = m > 0.5 ? 0.5 / m : 1; for (let n = 0; n < N; n++) psi[n] += damp * dpsi[n];
    if (m < 1e-10) { it++; break; }
  }
  for (let n = 0; n < N; n++) dens(n);
  const Ex = new Float64Array(N), Ey = new Float64Array(N), Em = new Float64Array(N);
  for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) { const n = id(i, j); const ex = i === 0 ? 0 : i === nx ? 0 : -(psi[id(i + 1, j)] - psi[id(i - 1, j)]) / (2 * hx), ey = j === 0 ? -(psi[id(i, 1)] - psi[n]) / hx : j === ny ? -(psi[n] - psi[id(i, j - 1)]) / hx : -(psi[id(i, j + 1)] - psi[id(i, j - 1)]) / (2 * hx); Ex[n] = ex; Ey[n] = ey; Em[n] = Math.hypot(ex, ey); }
  // depletion width below the window centre (x = 0): where the net charge density is no longer neutral. Take the depth between the metallurgical junction and the point
  // where p has recovered to 90 % of Na (p side), plus the n side's part: width = (y90 - y_n) where n side electron density first falls below 0.9 Nd
  let yn = 0, yp = jy * hx;
  for (let j = jy; j >= 0; j--) { if (nIon[id(0, j)] >= 0.9 * Nd) { yn = j * hx; break; } }
  for (let j = jy; j <= ny; j++) { if (pIon[id(0, j)] >= 0.9 * Na) { yp = j * hx; break; } }
  // peak field on the centre line and over all nodes; charge on the p side per unit depth (C/cm) by summing the net charge below the junction
  let emaxAll = 0, at = [0, 0], emaxCenter = 0; for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) { const n = id(i, j); if (Em[n] > emaxAll) { emaxAll = Em[n]; at = [i, j]; } if (i === 0) emaxCenter = Math.max(emaxCenter, Em[n]); }
  let qNeg = 0; for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) { const n = id(i, j), rho = Q * (pIon[n] - nIon[n] + dop[n]); if (rho < 0) qNeg += rho * area(i, j) * 2; }   // x doubled: the mirror half
  // charge of the centre column (x = 0, far from the window edge when the window is wide): negative space charge per cm^2 and its equivalent width, and the planar peak field it implies by Gauss's law
  let colQ = 0; for (let j = 0; j < nyn; j++) { const rho = Q * (pIon[id(0, j)] - nIon[id(0, j)] + dop[id(0, j)]); if (rho < 0 && j > jy) colQ += rho * hx * wyn(j); }
  colQ = -colQ; const wEq = colQ / (Q * Na), ePlanar = Q * Na * wEq / eps;
  return { colQ, wEq, ePlanar, psi, Em, Ex, Ey, nIon, pIon, nx, ny, hx, vbi: Vt * Math.log(Na * Nd / (ni * ni)), Vt, depletion: (yp - yn), yn, yp, emaxAll, emaxCenter, emaxAt: [at[0] * hx / um, at[1] * hx / um], iters: it, residual: resn, qNeg, width: o.width, depth: o.depth, dxUm: o.dx ?? 0.25, jx, jy, nxn, nyn };
}
export const closedForm = ({ na, nd, vr = 0, T = 300, ni = 1e10, epsr = 11.7 }) => {
  const Vt = KB * T / Q, vbi = Vt * Math.log(na * nd / (ni * ni)), eps = EPS0 * epsr, Weff = Math.sqrt(2 * eps * (vbi + vr) / Q * (na + nd) / (na * nd)), Wp = Weff * nd / (na + nd);
  return { vbi, w: Weff, wp: Wp, wn: Weff * na / (na + nd), emax: Q * na * Wp / eps };
};
