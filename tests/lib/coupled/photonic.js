/* SPDX-License-Identifier: Apache-2.0 */
/**
 * photonic.js — guided modes of dielectric waveguides (0.12 EC.10.2): the three-layer slab (exact, TE and TM) and the rectangular core (the effective-index
 * method and a scalar finite-difference mode solver). DOM-free, 64-bit. Units: micrometers for lengths and the wavelength; effective index is unitless.
 *
 * Slab (Marcuse, Theory of Dielectric Optical Waveguides, ch. 1; Yariv & Yeh, Photonics, §3.2):  with kappa = k0 sqrt(nf^2 - neff^2), gamma_{s,c} = k0 sqrt(neff^2 - n_{s,c}^2),
 *   TE:  kappa d = m pi + atan(gamma_s / kappa) + atan(gamma_c / kappa)
 *   TM:  kappa d = m pi + atan((nf^2 / ns^2) gamma_s / kappa) + atan((nf^2 / nc^2) gamma_c / kappa)
 * solved for each mode m = 0, 1, ... by bisection on neff between max(ns, nc) and nf. The confinement factor is the share of the power in the core.
 * Rectangular core (Marcatili, Bell Syst. Tech. J. 48 (1969) 2071 for the idea; Hocker & Burns, Appl. Opt. 16 (1977) 113 for the effective-index method):
 *   effective-index method: solve the vertical slab to get n_eff,1 for the core strip, then the horizontal slab with that index in the core; TE-like and TM-like modes
 *   differ by which polarization is used in each step. It is an approximation, good for strong aspect ratios; it says so in the panel.
 * Scalar finite-difference solver: (d2/dx2 + d2/dy2 + k0^2 n(x,y)^2) psi = beta^2 psi on a regular grid, psi = 0 on the outer boundary, five-point stencil,
 * smallest eigenvalues by shifted inverse iteration with a banded Cholesky factorization and deflation. This is the weak-guidance (scalar) wave equation, so it has no
 * polarization splitting and no hybrid character; it is accurate to a few thousandths of the index step for weakly guiding cores and less for strongly guiding ones.
 */
import { msg } from './msgs.js';
const TWO_PI = 2 * Math.PI;
/** Slab modes: nf core index, ns substrate, nc cover, d thickness (um), lambda (um), pol 'TE' | 'TM'. Returns modes: [{m, neff, kappa, gamma_s, gamma_c, gamma(confinement), cutoff}]. */
export function slab({ nf, ns, nc, d, lambda, pol = 'TE' }) {
  const k0 = TWO_PI / lambda, nmax = Math.max(ns, nc), te = pol === 'TE', modes = [];
  const R = (n2, g, kap) => (te ? 1 : (nf * nf / n2)) * g / kap;
  const eq = (neff, m) => { const kap = k0 * Math.sqrt(nf * nf - neff * neff), gs = k0 * Math.sqrt(Math.max(0, neff * neff - ns * ns)), gc = k0 * Math.sqrt(Math.max(0, neff * neff - nc * nc)); return kap * d - m * Math.PI - Math.atan(R(ns * ns, gs, kap)) - Math.atan(R(nc * nc, gc, kap)); };
  for (let m = 0; m < 40; m++) {
    const lo0 = nmax + 1e-12, hi0 = nf - 1e-12;
    if (eq(lo0, m) < 0) break;   // below cutoff: kappa d at cutoff is less than m pi + atan
    let lo = lo0, hi = hi0; // eq decreases as neff grows (kappa shrinks): eq(lo) > 0 > eq(hi)
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (eq(mid, m) > 0) lo = mid; else hi = mid; }
    const neff = (lo + hi) / 2, kap = k0 * Math.sqrt(nf * nf - neff * neff), gs = k0 * Math.sqrt(Math.max(0, neff * neff - ns * ns)), gc = k0 * Math.sqrt(Math.max(0, neff * neff - nc * nc));
    // confinement factor of the core: field kappa-cosine inside, exponentials outside. TE: |E|^2; TM: |H|^2 weighted (the usual guided-power ratio for the field written).
    const ph = Math.atan(R(ns * ns, gs, kap)); const A2 = 1;   // field: E = cos(kappa x - ph) inside (x from 0 to d), cos(ph) exp(-gamma_s (-x)) in the substrate
    const core = (d / 2) + (Math.sin(2 * (kap * d - ph)) - Math.sin(-2 * ph)) / (4 * kap);
    const sub = Math.cos(ph) ** 2 / (2 * gs), cov = Math.cos(kap * d - ph) ** 2 / (2 * gc);
    void A2; modes.push({ m, neff, kappa: kap, gammaS: gs, gammaC: gc, confinement: core / (core + sub + cov), vParam: k0 * d * Math.sqrt(nf * nf - ns * ns) });
  }
  return { modes, k0, v: k0 * d * Math.sqrt(nf * nf - nmax * nmax) };
}
/** Number of guided TE modes of a symmetric slab: ceil(V / pi) with V = k0 d sqrt(nf^2 - ns^2) (cutoff of mode m at V = m pi). */
export const symmetricCount = ({ nf, ns, d, lambda }) => Math.ceil(TWO_PI / lambda * d * Math.sqrt(nf * nf - ns * ns) / Math.PI);

/** Effective-index method for a rectangular core w (width, um) x h (height, um) in a uniform cladding (nclad) on a substrate (ns), core index nf. pol: 'TE' (field along x, wide direction) or 'TM'. */
export function effectiveIndex({ nf, ns, nc, w, h, lambda, pol = 'TE' }) {
  // step 1: slab of thickness h (vertical), cladding left and right nc... the strip index; step 2: slab of width w with neff1 core and neff of the cladding column outside
  const vert = slab({ nf, ns, nc, d: h, lambda, pol }), out = slab({ nf: nc, ns: nc, nc: nc, d: h, lambda, pol });   // outside the core the column is cladding only: its effective index is nc when the core is absent
  void out; const n1 = vert.modes.length ? vert.modes[0].neff : null; if (n1 === null) return null;
  // the cladding column beside the core is the substrate/cladding pair with no core: its guided index is below the cladding: use the cladding index (conventional)
  const nside = Math.max(nc, ns) < n1 ? Math.max(nc, ns) : Math.min(nc, ns);
  const horiz = slab({ nf: n1, ns: nside, nc: nside, d: w, lambda, pol: pol === 'TE' ? 'TM' : 'TE' });   // the polarizations swap roles in the second step
  return { n1, nside, modes: horiz.modes };
}

/** Banded Cholesky: matrix with half bandwidth bw stored by rows as a[i][0..bw] (a[i][k] = A[i][i-k]). Returns the factor in place. */
function bandChol(n, bw, A) {
  for (let i = 0; i < n; i++) {
    for (let k = Math.max(0, i - bw); k <= i; k++) {
      let s = A[i * (bw + 1) + (i - k)];
      for (let j = Math.max(0, i - bw, k - bw); j < k; j++) s -= A[i * (bw + 1) + (i - j)] * A[k * (bw + 1) + (k - j)];
      if (k === i) { if (s <= 0) throw new Error(msg('physics.error.notpd')); A[i * (bw + 1)] = Math.sqrt(s); } else A[i * (bw + 1) + (i - k)] = s / A[k * (bw + 1)];
    }
  }
}
function bandSolve(n, bw, L, b) {
  const y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let j = Math.max(0, i - bw); j < i; j++) s -= L[i * (bw + 1) + (i - j)] * y[j]; y[i] = s / L[i * (bw + 1)]; }
  const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let j = i + 1; j <= Math.min(n - 1, i + bw); j++) s -= L[j * (bw + 1) + (j - i)] * x[j]; x[i] = s / L[i * (bw + 1)]; } return x;
}
/** Scalar modes of n(x, y) on an nx x ny grid with spacing hx, hy (um) and wavelength lambda (um); returns up to `count` guided modes with their fields. */
export function scalarModes({ n, nx, ny, hx, hy = hx, lambda, count = 3 }) {
  const k0 = TWO_PI / lambda, N = nx * ny, bw = nx, id = (i, j) => j * nx + i;
  let nmax = 0, nmin = Infinity; for (const v of n) { nmax = Math.max(nmax, v); nmin = Math.min(nmin, v); }
  // A = -(laplacian) - k0^2 n^2  (positive after the shift); eigenvalues of A are -beta^2
  const base = new Float64Array(N * (bw + 1)); const diag = (i, j) => 2 / (hx * hx) + 2 / (hy * hy) - k0 * k0 * n[id(i, j)] ** 2;
  const shift = -((k0 * nmax) ** 2) - 2;   // below the smallest eigenvalue (-beta^2 >= -(k0 nmax)^2)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const r = id(i, j); base[r * (bw + 1)] = diag(i, j) - shift; if (i > 0) base[r * (bw + 1) + 1] = -1 / (hx * hx); if (j > 0) base[r * (bw + 1) + bw] = -1 / (hy * hy); }
  const out = [], found = [];
  // inverse iteration needs (A - shift)^-1; shift is below the spectrum so it is positive definite
  const fac = Float64Array.from(base); bandChol(N, bw, fac);
  const Amul = (x) => { const y = new Float64Array(N); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const r = id(i, j); let s = diag(i, j) * x[r]; if (i > 0) s -= x[r - 1] / (hx * hx); if (i < nx - 1) s -= x[r + 1] / (hx * hx); if (j > 0) s -= x[r - nx] / (hy * hy); if (j < ny - 1) s -= x[r + nx] / (hy * hy); y[r] = s; } return y; };
  for (let m = 0; m < count; m++) {
    let x = new Float64Array(N); for (let r = 0; r < N; r++) x[r] = Math.sin((r * 7919 + 13 * m) % 97 * 0.37) + 1.3 + (m ? Math.cos(r * 0.011 * (m + 1)) : 0);
    let lam = 0, prev = Infinity;
    for (let it = 0; it < 400; it++) {
      for (const f of found) { let d = 0; for (let r = 0; r < N; r++) d += x[r] * f[r]; for (let r = 0; r < N; r++) x[r] -= d * f[r]; }
      let nrm = 0; for (let r = 0; r < N; r++) nrm += x[r] * x[r]; nrm = Math.sqrt(nrm); for (let r = 0; r < N; r++) x[r] /= nrm;
      const y = bandSolve(N, bw, fac, x); let rq = 0, yy = 0; for (let r = 0; r < N; r++) { rq += x[r] * y[r]; yy += y[r] * y[r]; }
      const mu = rq; // inverse-iteration estimate of 1 / (lambda - shift)
      x = y; lam = 1 / mu + shift;
      if (Math.abs(lam - prev) < 1e-13 * Math.max(1, Math.abs(lam))) break; prev = lam;
    }
    for (const f of found) { let d = 0; for (let r = 0; r < N; r++) d += x[r] * f[r]; for (let r = 0; r < N; r++) x[r] -= d * f[r]; }
    let nrm = 0; for (let r = 0; r < N; r++) nrm += x[r] * x[r]; nrm = Math.sqrt(nrm); for (let r = 0; r < N; r++) x[r] /= nrm;
    const Ax = Amul(x); let rq = 0; for (let r = 0; r < N; r++) rq += x[r] * Ax[r]; lam = rq;
    const beta2 = -lam, neff = Math.sqrt(beta2) / k0;
    if (!(neff > nmin) || !(neff < nmax * 1.0000001)) break;   // not guided
    found.push(x); const f2 = x.map((v) => v * v); let sum = 0; for (const v of f2) sum += v;
    out.push({ m, neff, field: x, power: f2.map((v) => v / sum) });
  }
  return { modes: out, nx, ny, hx, hy, k0 };
}
/** A rectangular core on a grid: returns { n, nx, ny, hx, hy, x0, y0 } for a w x h core centered in a box of the given size over a cover/substrate split. */
export function rectGrid({ nf, ns, nc, w, h, lambda, margin = 1.5, hxy = 0.05 }) {
  const W = w + 2 * margin, H = h + 2 * margin, nx = Math.round(W / hxy), ny = Math.round(H / hxy), n = new Float64Array(nx * ny);
  const x0 = -W / 2, y0 = -H / 2;   // y = 0 at the middle of the core; below y = -h/2 substrate, above cover
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * hxy, y = y0 + (j + 0.5) * hxy; n[j * nx + i] = (Math.abs(x) <= w / 2 && Math.abs(y) <= h / 2) ? nf : (y < -h / 2 ? ns : nc); }
  void lambda; return { n, nx, ny, hx: hxy, hy: hxy, x0, y0 };
}

/** An independent route for the slab: the 1-D scalar wave equation (TE field, E_y) by finite differences, d2E/dx2 + k0^2 n(x)^2 E = beta^2 E on a box with E = 0 at the ends,
 *  smallest eigenvalues by shifted inverse iteration (tridiagonal solves). Returns neff of the guided modes found (up to `count`). Box: d + 2 * margin um, step h. */
export function slabFD({ nf, ns, nc, d, lambda, count = 3, margin = 3, h = 0.005 }) {
  const k0 = TWO_PI / lambda, W = d + 2 * margin, N = Math.round(W / h), x0 = -margin, n = new Float64Array(N);
  for (let i = 0; i < N; i++) { const x = x0 + (i + 0.5) * h; n[i] = x < 0 ? ns : x <= d ? nf : nc; }
  const nmax = Math.max(nf, ns, nc), shift = -((k0 * nmax) ** 2) - 2, diag = Float64Array.from(n, (v) => 2 / (h * h) - k0 * k0 * v * v), off = -1 / (h * h);
  const thomas = (b) => { const c = new Float64Array(N), dd = new Float64Array(N); const m0 = diag[0] - shift; c[0] = off / m0; dd[0] = b[0] / m0; for (let i = 1; i < N; i++) { const m = diag[i] - shift - off * c[i - 1]; c[i] = off / m; dd[i] = (b[i] - off * dd[i - 1]) / m; } const x = new Float64Array(N); x[N - 1] = dd[N - 1]; for (let i = N - 2; i >= 0; i--) x[i] = dd[i] - c[i] * x[i + 1]; return x; };
  const found = [], out = [], nmin = Math.max(ns, nc);
  for (let m = 0; m < count; m++) {
    let x = Float64Array.from({ length: N }, (_, i) => Math.sin(i * 0.013 * (m + 1)) + 1.1), lam = 0, prev = Infinity;
    for (let it = 0; it < 500; it++) {
      for (const f of found) { let dp = 0; for (let i = 0; i < N; i++) dp += x[i] * f[i]; for (let i = 0; i < N; i++) x[i] -= dp * f[i]; }
      let nr = 0; for (let i = 0; i < N; i++) nr += x[i] * x[i]; nr = Math.sqrt(nr); for (let i = 0; i < N; i++) x[i] /= nr;
      const y = thomas(x); let rq = 0; for (let i = 0; i < N; i++) rq += x[i] * y[i]; x = y; lam = 1 / rq + shift; if (Math.abs(lam - prev) < 1e-14 * Math.abs(lam)) break; prev = lam;
    }
    for (const f of found) { let dp = 0; for (let i = 0; i < N; i++) dp += x[i] * f[i]; for (let i = 0; i < N; i++) x[i] -= dp * f[i]; }
    let nr = 0; for (let i = 0; i < N; i++) nr += x[i] * x[i]; nr = Math.sqrt(nr); for (let i = 0; i < N; i++) x[i] /= nr;
    let rq = 0; for (let i = 0; i < N; i++) { let s = diag[i] * x[i]; if (i > 0) s += off * x[i - 1]; if (i < N - 1) s += off * x[i + 1]; rq += x[i] * s; }
    const neff = Math.sqrt(Math.max(0, -rq)) / k0; if (!(neff > nmin)) break; found.push(x); out.push(neff);
  }
  return out;
}
