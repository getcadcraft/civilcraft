/* SPDX-License-Identifier: Apache-2.0 */
/**
 * semi.js — a one-dimensional semiconductor junction by drift and diffusion (0.12 EC.10): the band diagram, the carrier densities and the
 * current against voltage of an abrupt p-n diode. DOM-free, 64-bit numbers. Units: cm, cm⁻³, V, s, A/cm². A calculation aid, not an approval.
 *
 * Equations (S. M. Sze, K. K. Ng, "Physics of Semiconductor Devices", 3rd ed., ch. 1-2; S. Selberherr, "Analysis and Simulation of
 * Semiconductor Devices", ch. 2 and 5):
 *   Poisson            d/dx(ε·dψ/dx) = −q·(p − n + N_D − N_A)
 *   continuity         dJ_n/dx = q·R,   dJ_p/dx = −q·R       (steady state)
 *   currents           J_n = q·μ_n·n·E + q·D_n·dn/dx,   J_p = q·μ_p·p·E − q·D_p·dp/dx,   D = μ·kT/q (Einstein)
 *   recombination      R = (n·p − n_i²)/(τ_p·(n + n_i) + τ_n·(p + n_i))   (Shockley-Read-Hall, trap at mid-gap)
 * Boltzmann statistics, constant mobilities, ohmic contacts (neutral, at equilibrium densities).
 * Discretisation: the Scharfetter-Gummel flux between neighbouring nodes (D. L. Scharfetter, H. K. Gummel, IEEE Trans. Electron Devices 16
 * (1969) 64-77):  J_n = (q·D_n/h)·(n_{i+1}·B(Δ) − n_i·B(−Δ)),  J_p = −(q·D_p/h)·(p_{i+1}·B(−Δ) − p_i·B(Δ)),  Δ = (ψ_{i+1} − ψ_i)/V_t,  B(x) = x/(e^x − 1).
 * Solved by Gummel's decoupled iteration (H. K. Gummel, IEEE Trans. Electron Devices 11 (1964) 455-465): Poisson with the carriers tied to
 * the potential, then each continuity equation, repeated until the potential and both carrier densities stop moving. It is slow at
 * high injection; the solver says when it did not settle.
 * Closed forms used as checks [Sze & Ng ch. 2]: built-in potential V_bi = V_t·ln(N_A·N_D/n_i²); peak field sqrt(2·q·(V_bi − 2·V_t)·N_A·N_D/(ε·(N_A + N_D)));
 * the ideal diode law J = J_0·(e^(V/V_t) − 1), J_0 = q·n_i²·(D_n/(L_n·N_A)·coth(W_p/L_n) + D_p/(L_p·N_D)·coth(W_n/L_p)) for neutral regions
 * of widths W_p, W_n ending in ohmic contacts.
 */
export const Q_E = 1.602176634e-19, K_B = 1.380649e-23, EPS0_CM = 8.8541878128e-14;   // C, J/K, F/cm (exact SI values)
/** Typical room-temperature silicon values as the textbooks give them [Sze & Ng, appendix]; recalled, not re-read: check them against your own data. */
export const SILICON = { ni: 1e10, epsr: 11.7, mun: 1350, mup: 480, eg: 1.12 };

const bern = (x) => (Math.abs(x) < 1e-5 ? 1 - x / 2 + x * x / 12 : x / Math.expm1(x));
function tridiag(a, b, c, d) { const n = d.length, bb = Float64Array.from(b), dd = Float64Array.from(d); for (let i = 1; i < n; i++) { const m = a[i] / bb[i - 1]; bb[i] -= m * c[i - 1]; dd[i] -= m * dd[i - 1]; } const x = new Float64Array(n); x[n - 1] = dd[n - 1] / bb[n - 1]; for (let i = n - 2; i >= 0; i--) x[i] = (dd[i] - c[i] * x[i + 1]) / bb[i]; return x; }

/** A p-n diode: p side of length lp (cm) doped na, n side ln doped nd; the junction is at x = lp. */
export class Diode {
  constructor({ na, nd, lp, ln, ni = SILICON.ni, epsr = SILICON.epsr, mun = SILICON.mun, mup = SILICON.mup, taun = 1e-6, taup = 1e-6, T = 300, eg = SILICON.eg }) {
    Object.assign(this, { na, nd, lp, ln, ni, mun, mup, taun, taup, T, eg });
    this.vt = K_B * T / Q_E; this.eps = epsr * EPS0_CM; this.dn = mun * this.vt; this.dp = mup * this.vt;
    this.vbi = this.vt * Math.log(na * nd / (ni * ni));
    // mesh: fine across the depletion region, growing towards the contacts
    const wd = Math.sqrt(2 * this.eps * this.vbi * (na + nd) / (Q_E * na * nd)), ld = Math.sqrt(this.eps * this.vt / (Q_E * Math.max(na, nd))), h0 = Math.min(ld / 2, wd / 60), core = Math.min(2.5 * wd, 0.45 * Math.min(lp, ln));
    const side = (len) => { const out = []; let x = 0, h = h0; while (x < core) { out.push(x); x += h; } while (x < len - 1.5 * h) { out.push(x); h = Math.min(h * 1.12, len / 25); x += h; } out.push(len); return out; };
    const left = side(lp).map((d) => lp - d).reverse(), right = side(ln).map((d) => lp + d).slice(1);
    this.x = Float64Array.from([...left, ...right]); this.n = this.x.length;
    this.dop = Float64Array.from(this.x, (x, i) => (x < lp - 1e-15 ? -na : x > lp + 1e-15 ? nd : (nd - na) / 2));
    this.psi = new Float64Array(this.n); this.nn = new Float64Array(this.n); this.pp = new Float64Array(this.n);
    const N = this.n, ps = (d) => this.vt * Math.asinh(d / (2 * ni));
    this.psiL = ps(-na); this.psiR = ps(nd);
    for (let i = 0; i < N; i++) { this.psi[i] = ps(this.dop[i]); this.nn[i] = ni * Math.exp(this.psi[i] / this.vt); this.pp[i] = ni * Math.exp(-this.psi[i] / this.vt); }
    this.bias = 0; this.equilibrium();
  }
  /** One Newton pass on Poisson with n and p following the potential exponentially. Returns the largest change (V). */
  _poisson(vL) {
    const { n: N, x, vt, eps, dop } = this, a = new Float64Array(N), b = new Float64Array(N), c = new Float64Array(N), d = new Float64Array(N);
    b[0] = 1; d[0] = this.psiL + vL - this.psi[0]; b[N - 1] = 1; d[N - 1] = this.psiR - this.psi[N - 1];
    for (let i = 1; i < N - 1; i++) {
      const hl = x[i] - x[i - 1], hr = x[i + 1] - x[i], hm = (hl + hr) / 2;
      a[i] = eps / hl; c[i] = eps / hr; b[i] = -(a[i] + c[i]) - Q_E * hm * (this.nn[i] + this.pp[i]) / vt;
      d[i] = -(eps * (this.psi[i + 1] - this.psi[i]) / hr - eps * (this.psi[i] - this.psi[i - 1]) / hl) - Q_E * hm * (this.pp[i] - this.nn[i] + dop[i]);
    }
    const dx = tridiag(a, b, c, d); let big = 0;
    for (let i = 0; i < N; i++) { const s = Math.max(-1, Math.min(1, dx[i])); this.psi[i] += s; if (i > 0 && i < N - 1) { this.nn[i] *= Math.exp(s / vt); this.pp[i] *= Math.exp(-s / vt); } big = Math.max(big, Math.abs(dx[i])); }
    return big;
  }
  _rates() { const { n: N, ni, taun, taup } = this, den = new Float64Array(N); for (let i = 0; i < N; i++) den[i] = taup * (this.nn[i] + ni) + taun * (this.pp[i] + ni); return den; }
  /** Solve one carrier's continuity equation for the present potential (the other carrier held). which: 'n' | 'p'. */
  _carrier(which) {
    const { n: N, x, vt, ni } = this, isN = which === 'n', D = isN ? this.dn : this.dp, own = isN ? this.nn : this.pp, other = isN ? this.pp : this.nn, den = this._rates();
    const a = new Float64Array(N), b = new Float64Array(N), c = new Float64Array(N), d = new Float64Array(N);
    b[0] = 1; d[0] = own[0]; b[N - 1] = 1; d[N - 1] = own[N - 1];
    for (let i = 1; i < N - 1; i++) {
      const hl = x[i] - x[i - 1], hr = x[i + 1] - x[i], hm = (hl + hr) / 2, s = isN ? 1 : -1, dl = s * (this.psi[i] - this.psi[i - 1]) / vt, dr = s * (this.psi[i + 1] - this.psi[i]) / vt;
      // flux to the right of i: (D/hr)·(u_{i+1}·B(dr) − u_i·B(−dr)); to the left: (D/hl)·(u_i·B(dl) − u_{i−1}·B(−dl)); their difference = R·hm
      a[i] = D / hl * bern(-dl); c[i] = D / hr * bern(dr); b[i] = -(D / hr * bern(-dr) + D / hl * bern(dl)) - hm * other[i] / den[i]; d[i] = -hm * ni * ni / den[i];
    }
    const u = tridiag(a, b, c, d); let big = 0;
    for (let i = 1; i < N - 1; i++) { const v = Math.max(u[i], 1e-300); big = Math.max(big, Math.abs(v - own[i]) / Math.max(v, own[i])); own[i] = v; }
    return big;   // the largest relative change
  }
  equilibrium() { for (let k = 0; k < 200; k++) if (this._poisson(0) < 1e-12) break; this.bias = 0; return this; }
  /** Bring the diode to forward (+) or reverse (−) bias v on the p contact, in small steps from where it stands. → { ok, iterations } */
  solve(v, { step = 0.025, tol = 1e-9, ctol = 1e-9, maxIter = 2000 } = {}) {
    let ok = true, total = 0;
    while (Math.abs(v - this.bias) > 1e-12) {
      const next = Math.abs(v - this.bias) <= step ? v : this.bias + Math.sign(v - this.bias) * step; let done = false;
      for (let k = 0; k < maxIter; k++) { total++; const dpsi = this._poisson(next), dn = this._carrier('n'), dp = this._carrier('p'); if (dpsi < tol && dn < ctol && dp < ctol) { done = true; break; } }
      ok = ok && done; this.bias = next;
    }
    return { ok, iterations: total };
  }
  /** Current density (A/cm²) between each pair of nodes: electrons, holes and their sum (constant when converged). Positive = forward. */
  current() {
    const { n: N, x, vt } = this, jn = new Float64Array(N - 1), jp = new Float64Array(N - 1);
    for (let i = 0; i < N - 1; i++) { const h = x[i + 1] - x[i], dl = (this.psi[i + 1] - this.psi[i]) / vt; jn[i] = -Q_E * this.dn / h * (this.nn[i + 1] * bern(dl) - this.nn[i] * bern(-dl)); jp[i] = Q_E * this.dp / h * (this.pp[i + 1] * bern(-dl) - this.pp[i] * bern(dl)); }
    // forward current flows from the p contact (left) to the n contact: along +x. J_n = q·D/h·(…) is along +x; the minus signs above turn both into "forward positive".
    // Read at the junction, where both carriers are few. In the neutral regions the majority current is a small difference of large
    // numbers and carries rounding noise of about 1e-8 A/cm², so the "spread" is taken across the depletion region only.
    const tot = jn.map((v, i) => -(v + jp[i])), at = Math.max(0, this.x.findIndex((xx) => xx >= this.lp) - 1), mid = tot[at], half = this.depletion(0).w / 2; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < N - 1; i++) if (Math.abs((x[i] + x[i + 1]) / 2 - this.lp) <= half) { lo = Math.min(lo, tot[i]); hi = Math.max(hi, tot[i]); }
    return { jn, jp, total: tot, J: mid, spread: mid !== 0 ? (hi - lo) / Math.abs(mid) : 0 };
  }
  /** Band diagram (eV, the intrinsic level at the p contact's equilibrium position as reference): conduction and valence edges, the two quasi-Fermi levels. */
  bands() {
    const { n: N, vt, ni, eg } = this, out = [];
    for (let i = 0; i < N; i++) { const ei = -this.psi[i]; out.push({ x: this.x[i], ec: ei + eg / 2, ev: ei - eg / 2, efn: ei + vt * Math.log(this.nn[i] / ni), efp: ei - vt * Math.log(this.pp[i] / ni), n: this.nn[i], p: this.pp[i] }); }
    return out;
  }
  field() { const out = []; let peak = 0; for (let i = 0; i < this.n - 1; i++) { const e = -(this.psi[i + 1] - this.psi[i]) / (this.x[i + 1] - this.x[i]); out.push(e); peak = Math.max(peak, Math.abs(e)); } return { e: out, peak }; }
  /** Depletion widths on each side at bias v by the depletion approximation [Sze & Ng ch. 2]. */
  depletion(v = 0) { const { eps, na, nd, vbi } = this, w = Math.sqrt(2 * eps * Math.max(vbi - v, 0) * (na + nd) / (Q_E * na * nd)); return { w, xp: w * nd / (na + nd), xn: w * na / (na + nd) }; }
  /** The ideal law's saturation current density for this diode at bias v (neutral widths shrink the depletion region off each side). */
  idealJ0(v = 0) {
    const { ni, dn, dp, taun, taup, na, nd, lp, ln } = this, d = this.depletion(v), Ln = Math.sqrt(dn * taun), Lp = Math.sqrt(dp * taup), wp = Math.max(lp - d.xp, 1e-12), wn = Math.max(ln - d.xn, 1e-12);
    return Q_E * ni * ni * (dn / (Ln * na) / Math.tanh(wp / Ln) + dp / (Lp * nd) / Math.tanh(wn / Lp));
  }
  peakFieldIdeal() { const { eps, na, nd, vbi, vt } = this; return Math.sqrt(2 * Q_E * (vbi - 2 * vt) * na * nd / (eps * (na + nd))); }
}

/** Current against voltage: [{ v, j, ideal, ok }] from v0 to v1 in steps of dv (a fresh diode, swept outwards from zero). */
export function sweep(params, { v0 = 0, v1 = 0.7, dv = 0.05 } = {}) {
  const d = new Diode(params), out = [];
  const n = Math.round((v1 - v0) / dv);
  for (let k = 0; k <= n; k++) { const v = v0 + k * dv, r = d.solve(v), c = d.current(); out.push({ v, j: c.J, ideal: d.idealJ0(v) * Math.expm1(v / d.vt), ok: r.ok, spread: c.spread }); }
  return { diode: d, pts: out };
}
