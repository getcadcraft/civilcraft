/* SPDX-License-Identifier: Apache-2.0 */
/**
 * p2d.js — a porous-electrode (pseudo two-dimensional) lithium-ion cell with a growing surface film (0.12 EC.10.2). DOM-free, 64-bit, no packages.
 *
 * The model is the one of Doyle, Fuller & Newman, J. Electrochem. Soc. 140 (1993) 1526, in the form of Newman & Thomas-Alyea, Electrochemical Systems 3rd ed.,
 * ch. 22 and Safari et al. J. Electrochem. Soc. 157 (2010) A713 for the film (written from the equations, no code read):
 *   solid, each particle   dcs/dt = (D/r^2) d/dr (r^2 dcs/dr),   -D dcs/dr = j at the surface (j: mol / m^2 s leaving the particle)
 *   electrolyte            eps dce/dt = d/dx (De_eff dce/dx) + (1 - t+) a j_tot            a = 3 eps_s / Rp
 *   ionic current          d i_e / dx = F a j_tot,   dphi_e/dx = -i_e / kappa_eff + (2 R T / F)(1 - t+) dln(ce)/dx   (thermodynamic factor 1)
 *   electronic current     i_s = I - i_e,   dphi_s/dx = -i_s / sigma_eff
 *   kinetics               j = (i0 / F) [exp(alpha F eta / RT) - exp(-alpha F eta / RT)],  i0 = F k sqrt(ce cs (cs_max - cs)),  eta = phi_s - phi_e - U(cs_surf) - F R_film j_tot
 *   film (negative only)   j_s = -(i0s / F) exp(-alpha_s F eta_s / RT),  eta_s = phi_s - phi_e - U_s - F R_film j_tot;  d delta / dt = -j_s M / rho;  R_film = delta / kappa_film
 *                          the lithium the film takes is counted in `lost` (mol per m^2 of electrode area)
 * Sign: discharge current I > 0; the negative electrode is at x = 0, the positive at x = L; the potential of the negative collector is the zero.
 * Space: finite volumes (cell centres), time: backward Euler for the electrolyte and the particles (each with its own flux taken from the same step), the
 * nonlinear algebra of the reaction currents solved each step by Newton's method with a dense Jacobian. The two integrals are exact in the discrete form:
 * lithium is conserved (solid + electrolyte + film-bound) and the charge passed equals F times the lithium that left the negative electrode.
 * Open-circuit curves U are our own generic smooth shapes with realistic ranges (not fitted to any cell): replace them with your own table. Parameters in
 * DEFAULTS are typical orders of magnitude, not a specific cell. Isothermal. No electrolyte conductivity or diffusivity change with concentration.
 */
export const F = 96485.33212, RG = 8.314462618;
export const DEFAULTS = {
  T: 298.15, area: 1,           // m^2 (per unit area results are per m^2)
  Ln: 60e-6, Ls: 20e-6, Lp: 55e-6,
  epsEn: 0.3, epsEs: 0.45, epsEp: 0.3, epsSn: 0.6, epsSp: 0.5, brug: 1.5,
  Rn: 5e-6, Rp: 4e-6, Dn: 3e-14, Dp: 1e-14, csmaxN: 30000, csmaxP: 50000, x0: 0.85, y0: 0.35,
  ce0: 1000, De: 2.5e-10, kappa: 1.0, tplus: 0.38, sigN: 100, sigP: 10, kN: 2e-11, kP: 2e-11, alpha: 0.5,
  i0s: 1.5e-6, alphaS: 0.5, Us: 0.4, Msei: 0.162, rhoSei: 1690, kappaSei: 5e-6, delta0: 1e-9,
  nN: 10, nS: 4, nP: 10, nR: 8, ageing: true,
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const OCP = {
  /** Negative electrode against the stoichiometry x in (0, 1): a generic graphite-like curve, 0.1 V plateau, rising at low lithiation. */
  neg: (x) => 0.09 + 0.55 * Math.exp(-30 * x) + 0.08 * Math.exp(-(((x - 0.45) / 0.25) ** 2)) + 0.006 / (1.0001 - clamp(x, 0, 0.9999)) * 0.1,
  /** Positive electrode against y in (0, 1): a generic layered-oxide-like curve falling from 4.25 V to 3 V. */
  pos: (y) => 3.0 + 1.25 * Math.pow(Math.max(0, (0.99 - y) / 0.64), 0.9),
};
function dense(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-300) throw new Error('singular'); [M[c], M[p]] = [M[p], M[c]]; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; } return x; }
function thomas(a, b, c, d) { const n = d.length, bb = Float64Array.from(b), dd = Float64Array.from(d); for (let i = 1; i < n; i++) { const m = a[i] / bb[i - 1]; bb[i] -= m * c[i - 1]; dd[i] -= m * dd[i - 1]; } const x = new Float64Array(n); x[n - 1] = dd[n - 1] / bb[n - 1]; for (let i = n - 2; i >= 0; i--) x[i] = (dd[i] - c[i] * x[i + 1]) / bb[i]; return x; }

/** One spherical particle of radius R with nR shells (finite volumes): implicit step for a given surface flux j (mol/m^2/s, positive = leaving). */
export class Particle {
  constructor(R, D, nR, c0) { this.R = R; this.D = D; this.n = nR; this.dr = R / nR; this.c = new Float64Array(nR).fill(c0); this.ra = Float64Array.from({ length: nR + 1 }, (_, k) => k * this.dr); }
  volume(k) { const a = this.ra[k], b = this.ra[k + 1]; return 4 / 3 * Math.PI * (b ** 3 - a ** 3); }
  /** Solve (new c, surface value) for flux j over dt; returns the surface concentration. If write is false the particle is untouched. */
  step(dt, j, write = true) {
    const n = this.n, a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const V = this.volume(k), Sw = k > 0 ? 4 * Math.PI * this.ra[k] ** 2 : 0, Se = 4 * Math.PI * this.ra[k + 1] ** 2, g = this.D / this.dr;
      b[k] = V / dt; d[k] = V / dt * this.c[k];
      if (k > 0) { a[k] = -g * Sw; b[k] += g * Sw; }
      if (k < n - 1) { c[k] = -g * Se; b[k] += g * Se; } else d[k] -= j * Se;   // outflow at the surface
    }
    const x = thomas(a, b, c, d); if (write) this.c.set(x);
    // surface value: the last shell centre plus the gradient the flux implies: c_s = c_last - j * (dr/2) / D
    return x[n - 1] - j * (this.dr / 2) / this.D;
  }
  mean() { let s = 0, v = 0; for (let k = 0; k < this.n; k++) { const V = this.volume(k); s += this.c[k] * V; v += V; } return s / v; }
  moles() { let s = 0; for (let k = 0; k < this.n; k++) s += this.c[k] * this.volume(k); return s; }
}

export class Cell {
  constructor(p = {}) {
    const P = this.p = { ...DEFAULTS, ...p };
    const N = P.nN + P.nS + P.nP; this.N = N; this.nn = P.nN; this.ns = P.nS; this.np = P.nP;
    this.dx = new Float64Array(N); this.eps = new Float64Array(N); this.kap = new Float64Array(N); this.De = new Float64Array(N); this.a = new Float64Array(N); this.sig = new Float64Array(N); this.reg = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const r = k < P.nN ? 0 : k < P.nN + P.nS ? 1 : 2; this.reg[k] = r;
      const L = [P.Ln, P.Ls, P.Lp][r], n = [P.nN, P.nS, P.nP][r], e = [P.epsEn, P.epsEs, P.epsEp][r];
      this.dx[k] = L / n; this.eps[k] = e; this.kap[k] = P.kappa * Math.pow(e, P.brug); this.De[k] = P.De * Math.pow(e, P.brug);
      this.a[k] = r === 0 ? 3 * P.epsSn / P.Rn : r === 2 ? 3 * P.epsSp / P.Rp : 0; this.sig[k] = r === 0 ? P.sigN * Math.pow(P.epsSn, P.brug) : r === 2 ? P.sigP * Math.pow(P.epsSp, P.brug) : 0;
    }
    this.part = []; for (let k = 0; k < N; k++) { if (this.reg[k] === 0) this.part.push(new Particle(P.Rn, P.Dn, P.nR, P.x0 * P.csmaxN)); else if (this.reg[k] === 2) this.part.push(new Particle(P.Rp, P.Dp, P.nR, P.y0 * P.csmaxP)); else this.part.push(null); }
    this.ce = new Float64Array(N).fill(P.ce0); this.delta = new Float64Array(P.nN).fill(P.delta0); this.lost = 0; this.t = 0; this.V = this.openCircuit(); this.phi0 = 0; this.jtot = new Float64Array(N); this.js = new Float64Array(P.nN);
    this.charge = 0;   // coulombs per m^2 passed (positive on discharge)
    this.lithium0 = this.lithium();
  }
  /** Moles of lithium per m^2 of electrode area in the solid and the electrolyte, plus what the film holds (`lost`). */
  lithium() { return this.solidMoles() + this.electrolyteMoles() + this.lost; }
  solidMoles() { const P = this.p; let s = 0; for (let k = 0; k < this.N; k++) if (this.part[k]) s += this.part[k].moles() * (this.a[k] / (4 * Math.PI * (this.reg[k] === 0 ? P.Rn : P.Rp) ** 2)) * this.dx[k]; return s; }
  /** Moles of lithium in the negative electrode's particles per m^2 of electrode area. */
  negMoles() { const P = this.p; let s = 0; for (let k = 0; k < this.nn; k++) s += this.part[k].moles() * (this.a[k] / (4 * Math.PI * P.Rn ** 2)) * this.dx[k]; return s; }
  electrolyteMoles() { let s = 0; for (let k = 0; k < this.N; k++) s += this.eps[k] * this.ce[k] * this.dx[k]; return s; }
  stoich(region) { const P = this.p; let s = 0, w = 0; for (let k = 0; k < this.N; k++) if (this.reg[k] === region) { s += this.part[k].mean() * this.dx[k]; w += this.dx[k]; } return s / w / (region === 0 ? P.csmaxN : P.csmaxP); }
  openCircuit() { return OCP.pos(this.stoich(2)) - OCP.neg(this.stoich(0)); }
  /** Capacity of the negative electrode window used so far, in A h per m^2 (charge passed). */
  ahPerM2() { return this.charge / 3600; }
  /** Advance by dt at the current density I (A/m^2, positive on discharge). Returns the terminal voltage. */
  step(dt, I) {
    const P = this.p, N = this.N, nn = this.nn, np = this.np, RT = RG * P.T / F * F / F;   // RT/F below as VT
    const VT = RG * P.T / F, a_ = P.alpha;
    // 1. surface concentration of every electrode node as a function of its own flux: cs = cs0 - beta j
    const cs0 = new Float64Array(N), beta = new Float64Array(N);
    for (let k = 0; k < N; k++) { const pt = this.part[k]; if (!pt) continue; const s0 = pt.step(dt, 0, false), s1 = pt.step(dt, 1e-6, false); cs0[k] = s0; beta[k] = (s0 - s1) / 1e-6; }
    // electrolyte at the old time (used in the reaction step), then updated after the currents are known
    const ce = this.ce, Rf = new Float64Array(nn); for (let k = 0; k < nn; k++) Rf[k] = this.delta[k] / P.kappaSei;
    const nu = nn + np + 2, jn = new Float64Array(nn + np);
    const nodeIdx = (m) => (m < nn ? m : nn + P.nS + (m - nn));
    const evalAll = (u) => {
      // u = [j_int (nn + np)..., V, phi0]; returns {res, j_s[], phis[], phie[], ie[], eta[]}
      const V = u[nu - 2], phi0 = u[nu - 1], phie = new Float64Array(N), ie = new Float64Array(N + 1), phis = new Float64Array(N);
      const jt = new Float64Array(N), js = new Float64Array(nn);
      // film currents (lagged film resistance term uses the previous step's j_s to stay explicit in R_film only)
      const jint = new Float64Array(N); for (let m = 0; m < nn + np; m++) jint[nodeIdx(m)] = u[m];
      // first pass for phie, phis need j_tot, which needs js, which needs phis - phie: iterate the film term a few times
      const jsUsed = new Float64Array(nn);
      for (let pass = 0; pass < 4; pass++) {
        jsUsed.set(js);
        for (let k = 0; k < nn; k++) jt[k] = jint[k] + jsUsed[k]; for (let k = nn; k < N; k++) jt[k] = jint[k];
        ie[0] = 0; for (let k = 0; k < N; k++) ie[k + 1] = ie[k] + F * this.a[k] * jt[k] * this.dx[k];
        phie[0] = phi0 - (ie[0] + ie[1]) / 2 / this.kap[0] * this.dx[0] / 2;
        for (let k = 0; k + 1 < N; k++) { const dxc = (this.dx[k] + this.dx[k + 1]) / 2, kf = 2 * this.kap[k] * this.kap[k + 1] / (this.kap[k] + this.kap[k + 1]); phie[k + 1] = phie[k] - ie[k + 1] * dxc / kf + 2 * VT * (1 - P.tplus) * (Math.log(ce[k + 1]) - Math.log(ce[k])); }
        // solid potential: negative from its collector (x = 0, phi_s = 0), positive from its collector (x = L, phi_s = V)
        phis[0] = -(I - 0) / this.sig[0] * this.dx[0] / 2; for (let k = 0; k + 1 < nn; k++) { const is = I - ie[k + 1]; phis[k + 1] = phis[k] - is * ((this.dx[k] + this.dx[k + 1]) / 2) / this.sig[0]; }
        const kl = N - 1; phis[kl] = V + (I - ie[kl + 1]) / this.sig[kl] * this.dx[kl] / 2; for (let k = kl - 1; k >= N - np; k--) { const is = I - ie[k + 1]; phis[k] = phis[k + 1] + is * ((this.dx[k] + this.dx[k + 1]) / 2) / this.sig[kl]; }
        if (P.ageing) for (let k = 0; k < nn; k++) { const eta_s = phis[k] - phie[k] - P.Us - F * Rf[k] * jt[k]; js[k] = -(P.i0s / F) * Math.exp(clamp(-P.alphaS * eta_s / VT, -80, 80)); }
      }
      const res = new Float64Array(nu), eta = new Float64Array(N), i0 = new Float64Array(N);
      for (let m = 0; m < nn + np; m++) {
        const k = nodeIdx(m), neg = m < nn, cmax = neg ? P.csmaxN : P.csmaxP, cs = clamp(cs0[k] - beta[k] * u[m], 1e-3 * cmax, (1 - 1e-3) * cmax), Uk = neg ? OCP.neg(cs / cmax) : OCP.pos(cs / cmax);
        i0[k] = F * (neg ? P.kN : P.kP) * Math.sqrt(Math.max(ce[k], 1e-6) * cs * (cmax - cs));
        eta[k] = phis[k] - phie[k] - Uk - (neg ? F * Rf[k] * jt[k] : 0);
        const bv = i0[k] / F * (Math.exp(clamp(a_ * eta[k] / VT, -80, 80)) - Math.exp(clamp(-(1 - a_) * eta[k] / VT, -80, 80)));
        res[m] = (u[m] - bv) * F / i0[k];
      }
      res[nn + np] = (ie[nn] - I) / Math.max(Math.abs(I), 1e-3);   // all the current has crossed into the separator
      res[nn + np + 1] = ie[N] / Math.max(Math.abs(I), 1e-3);        // and none leaves at the positive collector
      return { res, phis, phie, ie, eta, js: jsUsed, jt, jint };
    };
    // Newton
    let u = new Float64Array(nu); for (let m = 0; m < nn; m++) u[m] = I / (F * this.a[0] * P.Ln); for (let m = 0; m < np; m++) u[nn + m] = -I / (F * this.a[N - 1] * P.Lp); u[nu - 2] = this.V; u[nu - 1] = this.phi0;
    let cur = evalAll(u), nrm = Math.hypot(...cur.res), it = 0;
    for (; it < 60 && nrm > 1e-10; it++) {
      const J = Array.from({ length: nu }, () => new Array(nu).fill(0));
      for (let c = 0; c < nu; c++) { const h = 1e-6 * Math.max(Math.abs(u[c]), c < nu - 2 ? 1e-7 : 1e-3), u2 = Float64Array.from(u); u2[c] += h; const r2 = evalAll(u2).res; for (let r = 0; r < nu; r++) J[r][c] = (r2[r] - cur.res[r]) / h; }
      const dlt = dense(J, Array.from(cur.res, (x) => -x)); let lam = 1, ok = false;
      for (let ls = 0; ls < 30; ls++) { const u2 = Float64Array.from(u, (x, i) => x + lam * dlt[i]); const c2 = evalAll(u2), n2 = Math.hypot(...c2.res); if (Number.isFinite(n2) && n2 < nrm * (1 - 1e-4 * lam) || n2 < 1e-10) { u = u2; cur = c2; nrm = n2; ok = true; break; } lam /= 2; }
      if (!ok) break;
    }
    this.newton = { it, nrm };
    // 2. commit: particles take their flux (the same j that was solved), electrolyte takes the source, film grows, bookkeeping
    const jt = cur.jt;
    for (let m = 0; m < nn + np; m++) { const k = nodeIdx(m); this.part[k].step(dt, u[m], true); }
    if (P.ageing) for (let k = 0; k < nn; k++) { this.delta[k] += dt * (-cur.js[k]) * P.Msei / P.rhoSei; this.lost += -cur.js[k] * this.a[k] * this.dx[k] * dt; this.js[k] = cur.js[k]; }
    // electrolyte: implicit diffusion with the source a (1 - t+) j_tot (migration share), lithium balance closes through the (1 - t+) form below
    { const a = new Float64Array(N), b = new Float64Array(N), c = new Float64Array(N), d = new Float64Array(N);
      for (let k = 0; k < N; k++) { b[k] = this.eps[k] * this.dx[k] / dt; d[k] = this.eps[k] * this.dx[k] / dt * this.ce[k] + (1 - P.tplus) * this.a[k] * jt[k] * this.dx[k];
        if (k > 0) { const Df = 2 * this.De[k] * this.De[k - 1] / (this.De[k] + this.De[k - 1]) / ((this.dx[k] + this.dx[k - 1]) / 2); a[k] = -Df; b[k] += Df; }
        if (k < N - 1) { const Df = 2 * this.De[k] * this.De[k + 1] / (this.De[k] + this.De[k + 1]) / ((this.dx[k] + this.dx[k + 1]) / 2); c[k] = -Df; b[k] += Df; } }
      this.ce = thomas(a, b, c, d); this.ceFlux = jt; }
    this.jtot = Float64Array.from(jt); this.V = u[nu - 2]; this.phi0 = u[nu - 1]; this.t += dt; this.charge += I * dt; this.eta = cur.eta; this.phis = cur.phis; this.phie = cur.phie;
    return this.V;
  }
}
/** The lithium ledger: electrolyte moles gain (1 - t+) of the intercalation flux, so the exact balance is checked as solid + electrolyte + film, see the test. */

/** Constant-current run from the present state until the voltage reaches `vLimit` (discharge: falls to it; charge: rises to it) or tMax; returns the curve and totals. */
export function runCC(cell, I, vLimit, { dt = 20, tMax = 36000, record = 5 } = {}) {
  const pts = [{ t: 0, V: cell.V, ah: 0 }]; let n = 0, q0 = cell.charge, vPrev = cell.V, qPrev = cell.charge, hit = false;
  while (cell.t < 1e9) {
    vPrev = cell.V; qPrev = cell.charge;
    const V = cell.step(dt, I); n++;
    if (n % record === 0) pts.push({ t: cell.t, V, ah: Math.abs(cell.charge - q0) / 3600 });
    if ((I > 0 && V <= vLimit) || (I < 0 && V >= vLimit)) { hit = true; break; }
    if (n * dt >= tMax) break;
  }
  // the charge at the moment the voltage crossed the limit: linear inside the last step
  let q = cell.charge; if (hit && vPrev !== cell.V) { const f = (vPrev - vLimit) / (vPrev - cell.V); q = qPrev + (cell.charge - qPrev) * Math.min(1, Math.max(0, f)); }
  pts.push({ t: cell.t, V: cell.V, ah: Math.abs(cell.charge - q0) / 3600 });
  return { pts, ahPerM2: Math.abs(q - q0) / 3600, steps: n, hit };
}
/** Cycle: discharge to vLow, charge to vHigh, `cycles` times. Per cycle: discharge capacity, mean film thickness, film lithium. */
export function cycle(cell, { I, vLow = 3.0, vHigh = 4.2, cycles = 3, dt = 30 }) {
  const out = [];
  for (let c = 0; c < cycles; c++) {
    const d = runCC(cell, I, vLow, { dt }), ch = runCC(cell, -I, vHigh, { dt });
    out.push({ cycle: c + 1, dischargeAh: d.ahPerM2, chargeAh: ch.ahPerM2, delta: cell.delta.reduce((s, x) => s + x, 0) / cell.delta.length, lost: cell.lost, V: cell.V });
  }
  return out;
}
