/* SPDX-License-Identifier: Apache-2.0 */
/**
 * thermelec.js — coupled electrical and thermal study in 3-D (0.12 EC.10.2): current through a conductor with a temperature-dependent resistivity,
 * Joule heating, heat conduction inside and convection out of every free face, steady or in time. DOM-free, 64-bit numbers, no packages.
 *
 * Method (finite volumes on a regular grid, textbook forms: Patankar, Numerical Heat Transfer and Fluid Flow, ch. 3-4; the coupling is a Picard loop):
 *   electric potential   div(sigma(T) grad V) = 0   with V fixed on the two end faces (x = 0 and x = L), insulated elsewhere
 *   Joule heat           q = sum over faces of g_f (dV_f)^2, half to each cell of the face (so the total is exactly I V)
 *   temperature          rho c dT/dt = div(k grad T) + q,  convection h (T - T_amb) on every face next to air (or a void cell),
 *                        optional fixed temperature on the two end faces (clamped contacts)
 *   resistivity          sigma(T) = sigma0 / (1 + alpha (T - T0))   (linear temperature coefficient, the usual copper / aluminium form)
 * Face conductances use the harmonic mean of the two cells. Both linear systems are symmetric and positive: Jacobi-preconditioned conjugate gradients.
 * Transient: backward Euler (unconditionally stable, first order in time). The whole thing is checked in bin/test-coupled.mjs against the 1-D parabola of a
 * bar with cooled ends, against R = L / (sigma A), against the lumped balance and the lumped time constant.
 * Limits: regular grid with stair-step voids, constant k, constant rho c, no radiation, no contact resistance unless you add a resistive layer yourself.
 */
export function solve(o) {
  const nx = o.nx, ny = o.ny, nz = o.nz, dx = o.dx, dy = o.dy ?? dx, dz = o.dz ?? dx, N = nx * ny * nz;
  const idx = (i, j, k) => (i * ny + j) * nz + k, active = new Uint8Array(N).fill(1);
  if (o.void) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) if (o.void(i, j, k)) active[idx(i, j, k)] = 0;
  const sigma0 = o.sigma0, alpha = o.alpha ?? 0, T0 = o.t0 ?? 20, kth = o.k, rc = o.rhoCp, h = o.h ?? 0, tamb = o.tamb ?? 20, Vd = o.volts ?? 1;
  const fixedEnds = !!o.fixEnds, tEnds = o.tEnds ?? tamb, transient = o.tEnd > 0, tEnd = o.tEnd ?? 0, steps = o.steps ?? 50, dt = transient ? tEnd / steps : Infinity;
  const T = new Float64Array(N).fill(o.tInit ?? tamb), V = new Float64Array(N), q = new Float64Array(N);
  const area = [dy * dz, dx * dz, dx * dy], len = [dx, dy, dz], vol = dx * dy * dz;
  // neighbour offsets for axis a, positive side
  const stride = [ny * nz, nz, 1], dims = [nx, ny, nz];
  const cg = (apply, diag, b, x, tol = 1e-12, maxIt = 4000) => {
    const r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N);
    apply(x, Ap); let bn = 0; for (let n = 0; n < N; n++) { r[n] = active[n] ? b[n] - Ap[n] : 0; bn += b[n] * b[n]; }
    bn = Math.sqrt(bn) || 1; let rz = 0; for (let n = 0; n < N; n++) { z[n] = active[n] ? r[n] / diag[n] : 0; p[n] = z[n]; rz += r[n] * z[n]; }
    let it = 0; for (; it < maxIt; it++) {
      let rn = 0; for (let n = 0; n < N; n++) rn += r[n] * r[n]; if (Math.sqrt(rn) <= tol * bn) break;
      apply(p, Ap); let pAp = 0; for (let n = 0; n < N; n++) pAp += p[n] * Ap[n]; if (pAp <= 0) break; const a = rz / pAp;
      for (let n = 0; n < N; n++) { x[n] += a * p[n]; r[n] -= a * Ap[n]; } let rz2 = 0; for (let n = 0; n < N; n++) { z[n] = active[n] ? r[n] / diag[n] : 0; rz2 += r[n] * z[n]; }
      const be = rz2 / rz; rz = rz2; for (let n = 0; n < N; n++) p[n] = z[n] + be * p[n];
    }
    return it;
  };
  const sig = (n) => sigma0 / (1 + alpha * (T[n] - T0));
  let gE = null;   // electric face conductances per axis: arrays of size N (face on the + side of cell n)
  const buildG = () => { gE = [0, 1, 2].map(() => new Float64Array(N)); for (let a = 0; a < 3; a++) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const n = idx(i, j, k), c = [i, j, k]; if (!active[n] || c[a] + 1 >= dims[a]) continue; const m = n + stride[a]; if (!active[m]) continue; const s1 = sig(n), s2 = sig(m); gE[a][n] = 2 * s1 * s2 / (s1 + s2) * area[a] / len[a]; } };
  const electric = () => {
    buildG();
    const diag = new Float64Array(N).fill(1), b = new Float64Array(N);
    for (let a = 0; a < 3; a++) for (let n = 0; n < N; n++) if (gE[a][n] > 0) { diag[n] += 0; }
    // Dirichlet nodes: x = 0 cells at Vd, x = L cells at 0 (penalty-free: rows replaced)
    const dir = new Uint8Array(N); for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const a0 = idx(0, j, k), a1 = idx(nx - 1, j, k); if (active[a0]) { dir[a0] = 1; V[a0] = Vd; } if (active[a1]) { dir[a1] = 1; V[a1] = 0; } }
    const d2 = new Float64Array(N); for (let n = 0; n < N; n++) { let s = 0; for (let a = 0; a < 3; a++) { s += gE[a][n]; if (n - stride[a] >= 0) s += gE[a][n - stride[a]]; } d2[n] = s || 1; }
    const apply = (x, y) => { for (let n = 0; n < N; n++) { if (!active[n]) { y[n] = 0; continue; } if (dir[n]) { y[n] = x[n]; continue; } let s = 0; for (let a = 0; a < 3; a++) { const g = gE[a][n]; if (g) s += g * (x[n] - x[n + stride[a]]); const m = n - stride[a]; if (m >= 0) { const g2 = gE[a][m]; if (g2) s += g2 * (x[n] - x[m]); } } y[n] = s; } };
    // rows of Dirichlet nodes are identity; right side carries the fixed values and the neighbours' coupling is moved over
    for (let n = 0; n < N; n++) { if (dir[n]) { b[n] = V[n]; diag[n] = 1; continue; } diag[n] = d2[n]; }
    const rhs = new Float64Array(N); for (let n = 0; n < N; n++) { if (!active[n]) continue; if (dir[n]) { rhs[n] = V[n]; continue; } let s = 0; for (let a = 0; a < 3; a++) { const g = gE[a][n]; if (g && dir[n + stride[a]]) s += g * V[n + stride[a]]; const m = n - stride[a]; if (m >= 0 && gE[a][m] && dir[m]) s += gE[a][m] * V[m]; } rhs[n] = s; }
    // unknowns at free nodes only: start from the present potential with Dirichlet values set, solve the free part by CG with Dirichlet columns folded into rhs
    const x = Float64Array.from(V); for (let n = 0; n < N; n++) if (!dir[n] && active[n]) x[n] = Vd * (1 - (Math.floor(n / (ny * nz)) + 0.5) / nx);
    const applyFree = (xx, y) => { const t = Float64Array.from(xx); for (let n = 0; n < N; n++) if (dir[n]) t[n] = 0; apply(t, y); for (let n = 0; n < N; n++) if (dir[n]) y[n] = xx[n]; };
    const bb = new Float64Array(N); for (let n = 0; n < N; n++) bb[n] = dir[n] ? V[n] : rhs[n];
    for (let n = 0; n < N; n++) if (dir[n]) x[n] = V[n];
    const it = cg(applyFree, diag, bb, x, 1e-13); V.set(x);
    return it;
  };
  const joule = () => {
    q.fill(0); let P = 0, I = 0;
    for (let a = 0; a < 3; a++) for (let n = 0; n < N; n++) { const g = gE[a][n]; if (!g) continue; const m = n + stride[a], dV = V[n] - V[m], p = g * dV * dV; q[n] += p / 2; q[m] += p / 2; P += p; }
    // current through the x = 0 end: sum of face currents leaving the first slab
    for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const n = idx(0, j, k); if (active[n] && gE[0][n]) I += gE[0][n] * (V[n] - V[n + stride[0]]); }
    return { P, I };
  };
  // thermal operator: faces of conduction between active cells; convection on faces next to air; optional fixed-T end cells (Dirichlet).
  const gT = [0, 1, 2].map((a) => { const g = new Float64Array(N); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const n = idx(i, j, k), c = [i, j, k]; if (!active[n] || c[a] + 1 >= dims[a]) continue; if (active[n + stride[a]]) g[n] = kth * area[a] / len[a]; } return g; });
  const hA = new Float64Array(N); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { const n = idx(i, j, k); if (!active[n]) continue; const c = [i, j, k]; let s = 0; for (let a = 0; a < 3; a++) { for (const sd of [-1, 1]) { const cc = c[a] + sd, free = cc < 0 || cc >= dims[a] || !active[n + sd * stride[a]]; if (free) { if (a === 0 && fixedEnds && (cc < 0 || cc >= dims[a])) continue; s += h * area[a]; } } } hA[n] = s; }
  const tdir = new Uint8Array(N); if (fixedEnds) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) { for (const n of [idx(0, j, k), idx(nx - 1, j, k)]) if (active[n]) tdir[n] = 1; }
  const thermal = (Told, dtt) => {
    const Cn = Number.isFinite(dtt) ? rc * vol / dtt : 0, diag = new Float64Array(N).fill(1), b = new Float64Array(N);
    for (let n = 0; n < N; n++) { if (!active[n]) continue; if (tdir[n]) { diag[n] = 1; b[n] = tEnds; continue; } let s = Cn + hA[n]; for (let a = 0; a < 3; a++) { s += gT[a][n]; const m = n - stride[a]; if (m >= 0) s += gT[a][m]; } diag[n] = s; b[n] = q[n] + hA[n] * tamb + Cn * Told[n]; }
    for (let n = 0; n < N; n++) { if (!active[n] || tdir[n]) continue; for (let a = 0; a < 3; a++) { if (gT[a][n] && tdir[n + stride[a]]) b[n] += gT[a][n] * tEnds; const m = n - stride[a]; if (m >= 0 && gT[a][m] && tdir[m]) b[n] += gT[a][m] * tEnds; } }
    const apply = (x, y) => { for (let n = 0; n < N; n++) { if (!active[n]) { y[n] = 0; continue; } if (tdir[n]) { y[n] = x[n]; continue; } let s = (Cn + hA[n]) * x[n]; for (let a = 0; a < 3; a++) { const g = gT[a][n]; if (g) s += g * (x[n] - (tdir[n + stride[a]] ? 0 : x[n + stride[a]])); const m = n - stride[a]; if (m >= 0) { const g2 = gT[a][m]; if (g2) s += g2 * (x[n] - (tdir[m] ? 0 : x[m])); } } y[n] = s; } };
    const x = Float64Array.from(T); for (let n = 0; n < N; n++) if (tdir[n]) x[n] = tEnds;
    const it = cg(apply, diag, b, x, 1e-13); T.set(x); return it;
  };
  const picard = (Told, dtt) => {
    let last = null, iters = 0;
    for (let p = 0; p < (o.maxPicard ?? 60); p++) {
      electric(); last = joule(); const before = Float64Array.from(T); thermal(Told, dtt); iters++;
      let dm = 0, tm = 0; for (let n = 0; n < N; n++) if (active[n]) { dm = Math.max(dm, Math.abs(T[n] - before[n])); tm = Math.max(tm, Math.abs(T[n] - tamb)); }
      if (dm <= 1e-10 * Math.max(1, tm) || alpha === 0 && p >= 1) break;
    }
    electric(); last = joule(); return { ...last, iters };
  };
  const history = [];
  let res;
  if (!transient) res = picard(Float64Array.from(T), Infinity);
  else { const T0a = Float64Array.from(T); history.push({ t: 0, tmax: Math.max(...T), tmean: T.reduce((s, x, n) => s + (active[n] ? x : 0), 0) / active.reduce((s, x) => s + x, 0) }); for (let s = 1; s <= steps; s++) { res = picard(Float64Array.from(T), dt); let tm = -Infinity, sum = 0, cnt = 0; for (let n = 0; n < N; n++) if (active[n]) { tm = Math.max(tm, T[n]); sum += T[n]; cnt++; } history.push({ t: s * dt, tmax: tm, tmean: sum / cnt, P: res.P }); } void T0a; }
  let tmax = -Infinity, tmin = Infinity, sum = 0, cnt = 0, loss = 0;
  for (let n = 0; n < N; n++) if (active[n]) { tmax = Math.max(tmax, T[n]); tmin = Math.min(tmin, T[n]); sum += T[n]; cnt++; loss += hA[n] * (T[n] - tamb); }
  return { T, V, q, active, nx, ny, nz, dx, dy, dz, P: res.P, I: res.I, R: Vd / res.I, tmax, tmin, tmean: sum / cnt, convLoss: loss, hA, history, picard: res.iters, vol };
}
/** Closed forms (see the header): resistance of a straight bar at the reference temperature, and the 1-D parabola of a bar with cooled ends. */
export const barResistance = ({ L, A, sigma0 }) => L / (sigma0 * A);
export const parabolaPeakRise = ({ q, L, k }) => q * L * L / (8 * k);
