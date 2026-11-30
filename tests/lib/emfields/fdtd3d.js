/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fdtd3d.js — a 3-D full-wave solver (0.12 EC.9.2): finite differences in the time domain on a Yee grid, absorbing layers (convolutional
 * perfectly matched layer), lumped current sources, thin metal plates, lossy dielectrics, point probes and a closed-surface power monitor.
 * DOM-free, 64-bit numbers throughout, no packages. SI units everywhere: metres, seconds, hertz, volts per metre, amperes per metre, watts.
 *
 * Method and sources (written from the textbook forms, no code read):
 *   Yee, IEEE Trans. Antennas Propag. 14 (1966) 302: staggered E and H, leapfrog in time.
 *   Taflove & Hagness, Computational Electrodynamics, 3rd ed., ch. 3 (update equations, numerical dispersion) and ch. 7 (CPML after Roden & Gedney, 2000).
 *   Stability: c dt <= dx / sqrt(3) for a cubic cell (Courant limit); dt = courant * dx / (c sqrt(3)).
 *   Numerical dispersion on a cubic grid:  (sin(w dt / 2) / (c dt))^2 = sum over axes of (sin(k_a dx / 2) / dx)^2  (Taflove ch. 4).
 *
 * API (what the circuits lane calls for via extraction):
 *   const g = new Fdtd3D({ nx, ny, nz, dx, courant = 0.99, pml = 0 | { cells: 8, faces: 'xyz' | 'xXyYzZ' ... } });
 *     nx, ny, nz  number of cells along x, y, z (the absorbing layers are INSIDE these counts); dx cell size in metres (cubic cells).
 *     pml.faces   letters of the faces that absorb: x = low x face, X = high x face, y, Y, z, Z likewise; 'xyz' means all six. Faces without a layer are metal walls.
 *   g.setMaterial({ box: [x0,y0,z0,x1,y1,z1], er = 1, sigma = 0, pec = false })      metres from the grid corner; edges whose centre lies in the box (inclusive)
 *   g.addPlate({ axis: 'x'|'y'|'z', at, lo: [p0, q0], hi: [p1, q1] })                 an infinitely thin metal sheet in the plane axis = at (p, q = the other two axes in x,y,z order)
 *   g.addSource({ comp: 'x'|'y'|'z', at: [x, y, z], wave: (t) => amperes })            lumped current through one cell edge (current moment I dx); wave is called at (n + 1/2) dt
 *   g.addProbe({ comp, at: [x, y, z] })  ->  probe with .series (Float64Array grows with each step)
 *   g.addPowerBox({ box: [x0,y0,z0,x1,y1,z1], freqs: [Hz...] })  ->  monitor; after the run  m.power(k)  is the net power in watts leaving the box at freqs[k] per (amplitude of 1 A at that frequency)
 *     Use  m.rawPower(k)  to get watts for the Fourier amplitude of the sources as set (see fourier()).
 *   g.run(steps)  /  g.step()          advance
 *   fourier(series, dt, f, t0 = 0)     complex amplitude sum x[n] exp(-j 2 pi f (t0 + n dt)) dt   (returns {re, im})
 *   spectrum(series, dt, f0, f1, nf, { window: 'hann' })   -> { f: Float64Array, mag: Float64Array }
 *   findPeaks(spec, { min = 0.05, count = 8 })  -> [{ f, mag }] sorted by frequency, parabolic refinement
 *   gaussianPulse({ t0, tau })  -> t => exp(-((t - t0)/tau)^2)         modulatedPulse({ f0, tau, t0 })
 *   yeeOmega({ dx, dt, kx, ky, kz })  numerical angular frequency of a plane wave on the grid
 *   cavityFrequencies({ a, b, d, count })  closed-form resonant frequencies of an empty metal box (Pozar, Microwave Engineering, 3rd ed., eq. 6.42)
 *   Limits: cubic cells, non-magnetic materials, staircase edges, no dispersive materials, fixed Courant number; absorbing layers are only
 *   as good as their thickness (8 cells: about -60 dB for waves leaving at right angles, worse at grazing angles and below ~ lambda/4 away).
 */
export const C0 = 299792458, MU0 = 4e-7 * Math.PI, EPS0 = 1 / (MU0 * C0 * C0), ETA0 = MU0 * C0;

const AX = { x: 0, y: 1, z: 2 };

export class Fdtd3D {
  constructor(o) {
    this.nx = o.nx | 0; this.ny = o.ny | 0; this.nz = o.nz | 0; this.dx = o.dx;
    if (!(this.nx >= 4 && this.ny >= 4 && this.nz >= 4 && this.dx > 0)) throw new Error('fdtd3d: grid too small');   // i18n-ignore: developer assertion
    this.n = [this.nx, this.ny, this.nz];
    this.dt = (o.courant ?? 0.99) * this.dx / (C0 * Math.sqrt(3));
    const N1 = this.ny + 1, N2 = this.nz + 1;
    this.s = [N1 * N2, N2, 1];      // strides for i, j, k
    this.N = (this.nx + 1) * N1 * N2;
    this.E = [0, 1, 2].map(() => new Float64Array(this.N));
    this.H = [0, 1, 2].map(() => new Float64Array(this.N));
    const free = this.dt / (EPS0 * this.dx);
    this.ca = [0, 1, 2].map(() => new Float64Array(this.N).fill(1));
    this.cb = [0, 1, 2].map(() => new Float64Array(this.N).fill(free));
    this.db = this.dt / (MU0 * this.dx);
    this.step_n = 0; this.sources = []; this.probes = []; this.monitors = [];
    const pml = typeof o.pml === 'number' ? { cells: o.pml } : o.pml;
    this.pml = null;
    if (pml && pml.cells > 0) this.initPml(pml.cells, pml.faces || 'xXyYzZ'.replace(/./g, (c) => c), pml);
  }

  /* ---------- absorbing layers: CPML, polynomial grading (Taflove & Hagness ch. 7: m = 3, sigma_max = 0.8 (m + 1) / (eta dx), alpha 0 to 0.05) ---------- */
  initPml(cells, faces, o) {
    if (faces === 'xyz') faces = 'xXyYzZ';
    const m = o.order ?? 3, smax = (o.sigmaFactor ?? 0.8) * (m + 1) / (ETA0 * this.dx), amax = o.alphaMax ?? 0.05, dt = this.dt, L = cells * this.dx;
    this.pml = { cells, bE: [], cE: [], bH: [], cH: [] };
    for (let a = 0; a < 3; a++) {
      const n = this.n[a], lo = faces.includes('xyz'[a]), hi = faces.includes('XYZ'[a]);
      const bE = new Float64Array(n + 1), cE = new Float64Array(n + 1), bH = new Float64Array(n + 1), cH = new Float64Array(n + 1);
      const coef = (pos, b, c, idx) => {
        // pos in metres from the low face; depth of penetration into either layer
        let d = 0; const inLo = lo ? L - pos : -1, inHi = hi ? pos - (n * this.dx - L) : -1;
        d = Math.max(inLo, inHi, 0);
        if (d <= 0) { b[idx] = 0; c[idx] = 0; return; }
        const g = Math.min(1, d / L), sig = smax * Math.pow(g, m), al = amax * (1 - g);
        const bb = Math.exp(-(sig + al) * dt / EPS0);
        b[idx] = bb; c[idx] = sig / (sig + al + 1e-300) * (bb - 1);
      };
      for (let i = 0; i <= n; i++) { coef(i * this.dx, bE, cE, i); coef((i + 0.5) * this.dx, bH, cH, i); }
      this.pml.bE.push(bE); this.pml.cE.push(cE); this.pml.bH.push(bH); this.pml.cH.push(cH);
    }
    this.psiE = [0, 1, 2].map(() => [new Float64Array(this.N), new Float64Array(this.N)]);
    this.psiH = [0, 1, 2].map(() => [new Float64Array(this.N), new Float64Array(this.N)]);
  }

  /* ---------- geometry ---------- */
  edgePos(c, i, j, k) { const h = this.dx; return [(i + (c === 0 ? 0.5 : 0)) * h, (j + (c === 1 ? 0.5 : 0)) * h, (k + (c === 2 ? 0.5 : 0)) * h]; }
  /** The nearest edge of component c to a point: [i, j, k]. */
  nearest(c, at) { const h = this.dx; return [0, 1, 2].map((a) => Math.max(0, Math.min(this.n[a] - (a === c ? 1 : 0), Math.round(at[a] / h - (a === c ? 0.5 : 0))))); }
  setMaterial(o) {
    const [x0, y0, z0, x1, y1, z1] = o.box, tol = 1e-6 * this.dx, er = o.er ?? 1, sg = o.sigma ?? 0, dt = this.dt;
    const loss = sg * dt / (2 * EPS0 * er);
    const ca = o.pec ? 0 : (1 - loss) / (1 + loss), cb = o.pec ? 0 : dt / (EPS0 * er * this.dx) / (1 + loss);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i <= this.nx; i++) for (let j = 0; j <= this.ny; j++) for (let k = 0; k <= this.nz; k++) {
        if ((c === 0 && i === this.nx) || (c === 1 && j === this.ny) || (c === 2 && k === this.nz)) continue;
        const p = this.edgePos(c, i, j, k);
        if (p[0] >= x0 - tol && p[0] <= x1 + tol && p[1] >= y0 - tol && p[1] <= y1 + tol && p[2] >= z0 - tol && p[2] <= z1 + tol) { const id = (i * (this.ny + 1) + j) * (this.nz + 1) + k; this.ca[c][id] = ca; this.cb[c][id] = cb; }
      }
    }
  }
  addPlate({ axis, at, lo, hi }) {
    const a = AX[axis], p = (a + 1) % 3, q = (a + 2) % 3, t = 0.25 * this.dx, box = [0, 0, 0, 1e9, 1e9, 1e9].map((v, i) => (i < 3 ? -1e9 : 1e9));
    box[a] = at - t; box[3 + a] = at + t; box[p] = lo[0]; box[3 + p] = hi[0]; box[q] = lo[1]; box[3 + q] = hi[1];
    // only the two tangential components lie in the plane; the normal component's edges sit half a cell off it and are excluded by the thin slab
    this.setMaterial({ box, pec: true });
  }

  /* ---------- sources and monitors ---------- */
  addSource({ comp, at, wave }) { const c = AX[comp], [i, j, k] = this.nearest(c, at); this.sources.push({ c, id: (i * (this.ny + 1) + j) * (this.nz + 1) + k, wave }); return this; }
  addProbe({ comp, at }) { const c = AX[comp], [i, j, k] = this.nearest(c, at), pr = { c, id: (i * (this.ny + 1) + j) * (this.nz + 1) + k, data: [], get series() { return Float64Array.from(this.data); } }; this.probes.push(pr); return pr; }
  addPowerBox({ box, freqs }) {
    const h = this.dx, lo = [0, 1, 2].map((a) => Math.round(box[a] / h)), hi = [0, 1, 2].map((a) => Math.round(box[3 + a] / h));
    for (let a = 0; a < 3; a++) if (lo[a] < 1 || hi[a] > this.n[a] - 1 || hi[a] - lo[a] < 2) throw new Error('fdtd3d: power box outside the grid');   // i18n-ignore: developer assertion
    const faces = [];
    for (let a = 0; a < 3; a++) for (const side of [0, 1]) {
      const p = (a + 1) % 3, q = (a + 2) % 3, ia = side ? hi[a] : lo[a];
      const n1 = (hi[p] - lo[p]) * (hi[q] - lo[q] + 1), n2 = (hi[p] - lo[p] + 1) * (hi[q] - lo[q]), nf = freqs.length;
      faces.push({ a, p, q, ia, sign: side ? 1 : -1, n1, n2, A: new Float64Array(n1 * nf * 4), B: new Float64Array(n2 * nf * 4) });
    }
    const m = { freqs: freqs.slice(), faces, lo, hi, g: this, srcFt: freqs.map(() => ({ re: 0, im: 0 })), rawPower: (k) => rawPower(m, k), power: (k) => { const s = m.srcFt[k]; return rawPower(m, k) / (s.re * s.re + s.im * s.im || 1); } };
    this.monitors.push(m); return m;
  }

  /* ---------- time stepping ---------- */
  curl(F, T, ca, cb, c, kind, psi) {
    // component c of T from the two other components of F. p, q = the next axes. E: backward differences, T = ca T + cb (dP - dQ); H: forward differences, T -= db (dP - dQ).
    const p = (c + 1) % 3, q = (c + 2) % 3, P = F[q], Q = F[p], sp = this.s[p], sq = this.s[q], sc = this.s, n = this.n;
    const isE = kind === 'E', pm = this.pml, N1 = this.ny + 1, N2 = this.nz + 1;
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      if (isE) { lo[a] = a === c ? 0 : 1; hi[a] = a === c ? n[a] - 1 : n[a] - 1; } else { lo[a] = 0; hi[a] = a === c ? n[a] : n[a] - 1; }
    }
    const bp = pm ? (isE ? pm.bE[p] : pm.bH[p]) : null, cpp = pm ? (isE ? pm.cE[p] : pm.cH[p]) : null, bq = pm ? (isE ? pm.bE[q] : pm.bH[q]) : null, cq = pm ? (isE ? pm.cE[q] : pm.cH[q]) : null;
    const psP = psi ? psi[0] : null, psQ = psi ? psi[1] : null, db = this.db;
    const ip = [0, 0, 0];
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) {
      let id = (i * N1 + j) * N2 + lo[2];
      for (let k = lo[2]; k <= hi[2]; k++, id++) {
        ip[0] = i; ip[1] = j; ip[2] = k;
        let dP = isE ? P[id] - P[id - sp] : P[id + sp] - P[id], dQ = isE ? Q[id] - Q[id - sq] : Q[id + sq] - Q[id];
        if (pm) {
          const ap = ip[p], aq = ip[q];
          if (cpp[ap] !== 0) { psP[id] = bp[ap] * psP[id] + cpp[ap] * dP; dP += psP[id]; }
          if (cq[aq] !== 0) { psQ[id] = bq[aq] * psQ[id] + cq[aq] * dQ; dQ += psQ[id]; }
        }
        if (isE) T[id] = ca[id] * T[id] + cb[id] * (dP - dQ); else T[id] -= db * (dP - dQ);
      }
    }
  }
  step() {
    const t = this.step_n;
    for (let c = 0; c < 3; c++) this.curl(this.E, this.H[c], null, null, c, 'H', this.pml ? this.psiH[c] : null);
    for (let c = 0; c < 3; c++) this.curl(this.H, this.E[c], this.ca[c], this.cb[c], c, 'E', this.pml ? this.psiE[c] : null);
    const tm = (t + 0.5) * this.dt;
    for (const s of this.sources) { const I = s.wave(tm); this.E[s.c][s.id] -= this.cb[s.c][s.id] * I / this.dx * (this.ca[s.c][s.id] === 0 ? 0 : 1); }
    this.step_n = t + 1;
    for (const p of this.probes) p.data.push(this.E[p.c][p.id]);
    if (this.monitors.length) this.accumulate(tm);
  }
  run(steps) { for (let n = 0; n < steps; n++) this.step(); return this; }

  accumulate(tHalf) {
    const tE = this.step_n * this.dt, dt = this.dt;
    for (const m of this.monitors) {
      const nf = m.freqs.length;
      for (let k = 0; k < nf; k++) {
        const w = 2 * Math.PI * m.freqs[k], ce = Math.cos(w * tE) * dt, se = -Math.sin(w * tE) * dt, ch = Math.cos(w * tHalf) * dt, sh = -Math.sin(w * tHalf) * dt;
        for (const s of this.sources) { const I = s.wave(tHalf); m.srcFt[k].re += I * ch; m.srcFt[k].im += I * sh; if (this.sources.indexOf(s) > 0) break; }   // the first source defines the reference current
        for (const f of m.faces) {
          const { a, p, q, ia } = f, sa = this.s[a], sp = this.s[p], sq = this.s[q], E = this.E, H = this.H;
          const lop = m.lo[p], loq = m.lo[q], hip = m.hi[p], hiq = m.hi[q];
          const idx = (ap, aq) => { const v = [0, 0, 0]; v[a] = ia; v[p] = ap; v[q] = aq; return (v[0] * (this.ny + 1) + v[1]) * (this.nz + 1) + v[2]; };
          let n = 0;
          for (let ap = lop; ap < hip; ap++) for (let aq = loq; aq <= hiq; aq++, n++) {   // E_p (half along p) and H_q averaged over the two cells either side along a (half along p)
            const id = idx(ap, aq), ep = E[p][id], hq = 0.5 * (H[q][id] + H[q][id - sa]), o = (n * nf + k) * 4;
            f.A[o] += ep * ce; f.A[o + 1] += ep * se; f.A[o + 2] += hq * ch; f.A[o + 3] += hq * sh;
          }
          n = 0;
          for (let ap = lop; ap <= hip; ap++) for (let aq = loq; aq < hiq; aq++, n++) {
            const id = idx(ap, aq), eq = E[q][id], hp = 0.5 * (H[p][id] + H[p][id - sa]), o = (n * nf + k) * 4;
            f.B[o] += eq * ce; f.B[o + 1] += eq * se; f.B[o + 2] += hp * ch; f.B[o + 3] += hp * sh;
          }
          void sp; void sq;
        }
      }
    }
  }
}

/** Net power leaving a power box at frequency k: 1/2 Re closed integral of (E x H*) . n dS, with the Fourier amplitudes of this run. */
function rawPower(m, k) {
  const g = m.g, nf = m.freqs.length, dS = g.dx * g.dx; let tot = 0;
  for (const f of m.faces) {
    const { p, q, lo: _l } = f; void _l; void p; void q;
    let s1 = 0, n = 0; const nq = m.hi[f.q] - m.lo[f.q] + 1, np = m.hi[f.p] - m.lo[f.p] + 1;
    for (let ap = 0; ap < np - 1; ap++) for (let aq = 0; aq < nq; aq++, n++) {
      const o = (n * nf + k) * 4, w = (aq === 0 || aq === nq - 1) ? 0.5 : 1;
      s1 += w * (f.A[o] * f.A[o + 2] + f.A[o + 1] * f.A[o + 3]);   // Re(E H*) = Er Hr + Ei Hi
    }
    let s2 = 0; n = 0;
    for (let ap = 0; ap < np; ap++) for (let aq = 0; aq < nq - 1; aq++, n++) {
      const o = (n * nf + k) * 4, w = (ap === 0 || ap === np - 1) ? 0.5 : 1;
      s2 += w * (f.B[o] * f.B[o + 2] + f.B[o + 1] * f.B[o + 3]);
    }
    tot += f.sign * (s1 - s2) * dS;   // S_a = E_p H_q - E_q H_p
  }
  return 0.5 * tot;
}

export function fourier(series, dt, f, t0 = 0) {
  let re = 0, im = 0; const w = 2 * Math.PI * f;
  for (let n = 0; n < series.length; n++) { const t = t0 + n * dt; re += series[n] * Math.cos(w * t) * dt; im -= series[n] * Math.sin(w * t) * dt; }
  return { re, im };
}
export function spectrum(series, dt, f0, f1, nf, o = {}) {
  const N = series.length, x = new Float64Array(N), hann = (o.window ?? 'hann') === 'hann';
  for (let n = 0; n < N; n++) x[n] = series[n] * (hann ? 0.5 * (1 - Math.cos(2 * Math.PI * (n + 0.5) / N)) : 1);
  const f = new Float64Array(nf), mag = new Float64Array(nf);
  for (let k = 0; k < nf; k++) { f[k] = f0 + (f1 - f0) * k / (nf - 1); const z = fourier(x, dt, f[k], o.t0 || 0); mag[k] = Math.hypot(z.re, z.im); }
  return { f, mag };
}
export function findPeaks(spec, o = {}) {
  const { f, mag } = spec, top = Math.max(...mag), min = (o.min ?? 0.05) * top, out = [];
  for (let k = 1; k < mag.length - 1; k++) {
    if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] >= min) {
      const a = mag[k - 1], b = mag[k], c = mag[k + 1], den = a - 2 * b + c, off = den !== 0 ? 0.5 * (a - c) / den : 0;
      out.push({ f: f[k] + off * (f[1] - f[0]), mag: b });
    }
  }
  return out.sort((u, v) => v.mag - u.mag).slice(0, o.count ?? 8).sort((u, v) => u.f - v.f);
}
export const gaussianPulse = ({ t0, tau }) => (t) => Math.exp(-(((t - t0) / tau) ** 2));
/** A Gaussian envelope on a carrier; its spectrum is centred on f0 and about 1 / (pi tau) wide. */
export const modulatedPulse = ({ f0, tau, t0 }) => (t) => Math.exp(-(((t - t0) / tau) ** 2)) * Math.sin(2 * Math.PI * f0 * (t - t0));
/** Numerical angular frequency of a plane wave with wave vector (kx, ky, kz) on the grid (Taflove & Hagness ch. 4). */
export function yeeOmega({ dx, dt, kx, ky, kz }) {
  const s = (k) => Math.sin(k * dx / 2) / dx, rhs = s(kx) ** 2 + s(ky) ** 2 + s(kz) ** 2;
  return 2 * Math.asin(C0 * dt * Math.sqrt(rhs)) / dt;
}
/** Resonant frequencies of an empty rectangular metal box a x b x d (Pozar, Microwave Engineering, eq. 6.42; TE_mnp needs p >= 1, TM_mnp needs m, n >= 1). Sorted. */
export function cavityFrequencies({ a, b, d, count = 8 }) {
  const out = [];
  for (let m = 0; m <= 4; m++) for (let n = 0; n <= 4; n++) for (let p = 0; p <= 4; p++) {
    const nz = (m > 0) + (n > 0) + (p > 0); if (nz < 2) continue;
    out.push({ f: C0 / 2 * Math.sqrt((m / a) ** 2 + (n / b) ** 2 + (p / d) ** 2), m, n, p });
  }
  return out.sort((u, v) => u.f - v.f).slice(0, count);
}
