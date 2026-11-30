/* SPDX-License-Identifier: Apache-2.0 */
/**
 * viafw.js — full-wave extraction of a via with return vias and of a connector pin pair on the 3-D solver (0.12 EC.8.2, round 3).
 *
 * What is solved: a section of line made of thin metal wires parallel to z, between two ends, in a uniform dielectric (or air). The 3-D solver (lib/emfields/fdtd3d.js,
 * Yee grid, absorbing layers) is driven by a lumped current source on one cell edge at the top; the source cell carries a conductor (a resistor, `rs`) so a resonance of the
 * port capacitance and the line cannot ring for ever. The input impedance seen at the port is
 *      Zpar = −V / I      (V = E dx at the port edge; the sign is that of the solver's source, checked against a known inductor; the Fourier kernel exp(−jωt) gives the engineering phasor),
 *      Y    = 1 / Zpar − cos(ω dt / 2) / rs      (the port resistor's admittance, in the solver's semi-implicit form, taken out),
 *      Z    = 1 / Y.
 * Two runs of the same fixture, the far end shorted (Zsc) and open (Zoc), give the section as a two-port by the textbook short / open method:
 *      Z0 = √(Zsc Zoc),   tanh γl = Zsc / Z0,   cosh γl = 1 / √(1 − tanh²),   A = D = cosh γl,   B = Z0 sinh γl,   C = sinh γl / Z0   (Pozar, Microwave Engineering 4th ed., §2.3 and Table 4.2),
 * valid below the quarter-wave frequency of the section (the branch of the square root is the one with positive real part). The port edge (one cell) and the end
 * capacitance of the open run stay in the numbers: they are the fixture, not removed. The page says so.
 *
 * Closed forms the result is compared with:
 *   Ring of N return vias of radius rw on a circle of radius R round a signal wire of radius a (thin wires, equal spacing), potential theory of line charges
 *   (Smythe, Static and Dynamic Electricity, 3rd ed., the wire inside a ring of wires; Ramo, Whinnery and Van Duzer, Fields and Waves in Communication Electronics, §5.?):
 *        Z0 = 60/√er · [ ln(R/a) + (1/N) ln( R / (N rw) ) ]  =  60/√er · ln(b/a),   b = R (R / (N rw))^(1/N).
 *   For the positions as they sit on the grid (rounded to cells) and for a pin pair: the same line-charge theory solved for the actual wires, Z0 = (60/√er) / q0, where q0 is
 *   the charge on the signal wire (per unit potential, in units of 2π ε) when the signal wire is at 1 and the return wires at 0 (a linear system, `lineChargeZ0`). For two wires it is the
 *   textbook two-wire line  Z0 = 120/√er · acosh(s / 2r)  (a check in the test).
 *   Inductance per length L' = Z0 √er / c, so the quasi-static via inductance is  L = L' h = (μ0 h / 2π) ln(b/a)  (the `coaxL` form of via.js).
 *
 * Wire radius on the grid. A wire is one cell edge wide; its effective electrical radius is a fraction of the cell. We measured it ONCE (EFFECTIVE_RADIUS, ring of 8 at 4 cells,
 * er 1, 0.2 mm cells: 0.19 of a cell; the usual figure for a one-edge wire in the Yee grid is about 0.2) and the test then predicts OTHER geometries (another ring, a pair, a dielectric)
 * with that one number. The solver is not run at a finer grid here (one cell size per run): the panel says so.
 *
 * Limits: staircase positions (wires on grid points), thin wires (no pad or barrel diameter beyond one edge), zero-thickness planes, uniform dielectric over the whole grid
 * (the absorbing layer is tuned for vacuum: a little reflection at er > 1), lossless metal and dielectric, a 1.0 mm wide barrel is not representable at 0.2 mm cells.
 */
import { Fdtd3D, fourier } from './fdtd3d.js';
import { C, cadd, cmul, cdiv, csub, cscale, cabs, ONE, C0, MU0 } from './cx.js';
import { abcdToS } from './network.js';
import { writeTouchstone } from './touchstone.js';

/** Principal complex square root without the cancellation of the textbook form for arguments close to the real axis (cx.js csqrt loses 8 digits there). */
const csqrt = (a) => { const m = Math.hypot(a.re, a.im); if (m === 0) return C(0, 0); if (a.re >= 0) { const re = Math.sqrt((m + a.re) / 2); return C(re, a.im / (2 * re)); } const im = Math.sqrt((m - a.re) / 2); return C(Math.abs(a.im) / (2 * im), a.im < 0 ? -im : im); };
export const EFFECTIVE_RADIUS = 0.19;     // of a cell, measured on the ring of 8 (see header)
const ETA0_2PI = 59.9584916;               // η0 / 2π, the "60" of coaxial formulas (η0 = μ0 c = 376.730313668)

/** Equal-spacing ring closed form (header). a, rw, R in metres. */
export function ringZ0({ a, rw, R, n, er = 1 }) {
  const b = R * (R / (n * rw)) ** (1 / n);
  return { z0: (ETA0_2PI / Math.sqrt(er)) * Math.log(b / a), b, lPerM: (MU0 / (2 * Math.PI)) * Math.log(b / a) };
}
function solveReal(A, y) {
  const n = y.length, M = A.map((r, i) => [...r, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) throw new Error('singular'); [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n); for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; } return x;
}
/** Thin-wire line-charge theory for any set of wires: wires = [{ x, y, r, signal: bool }] (same unit for all three); the signal wires at potential 1 (together), the others at 0. → { z0, q0 }. */
export function lineChargeZ0(wires, er = 1) {
  const n = wires.length, A = [], y = [];
  for (let i = 0; i < n; i++) {
    const row = []; for (let j = 0; j < n; j++) row.push(i === j ? Math.log(1 / wires[i].r) : Math.log(1 / Math.hypot(wires[i].x - wires[j].x, wires[i].y - wires[j].y))); row.push(1); A.push(row); y.push(wires[i].signal ? 1 : 0);
  }
  A.push([...wires.map(() => 1), 0]); y.push(0);          // the charges add to zero (the reference potential is the unknown last column)
  const q = solveReal(A, y); let q0 = 0; wires.forEach((w, i) => { if (w.signal) q0 += q[i]; });
  return { z0: ETA0_2PI / Math.sqrt(er) / q0, q0 };
}
/** Two parallel round wires of radius r, centre distance s: Z0 = 120/√er acosh(s / 2r) (Pozar Table 3.1; Ramo et al). */
export const twoWireZ0 = ({ r, s, er = 1 }) => (2 * ETA0_2PI / Math.sqrt(er)) * Math.acosh(s / (2 * r));

/** Geometry builders (cells): the signal wire at the origin, the returns round it. */
export function ringWires(n, R) {
  const w = [{ i: 0, j: 0, signal: true }], seen = new Set(['0,0']);
  for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n, i = Math.round(R * Math.cos(a)), j = Math.round(R * Math.sin(a)), key = i + ',' + j; if (!seen.has(key)) { seen.add(key); w.push({ i, j, signal: false }); } }
  return w;
}
export const pairWires = (pitch) => [{ i: 0, j: 0, signal: true }, { i: pitch, j: 0, signal: false }];

/** Memory, cells and time of one extraction (two runs), before it is run. dx metres; ~1.1 kB per cell of 64-bit fields and coefficients, 0.14 µs per cell and step in Node (fields log, round 2). */
export function plan(o) {
  const g = layout(o), steps = stepsFor(o, g);
  return { cells: g.cells, steps, memMB: (g.cells * 1100) / 1e6, estSeconds: (2 * g.cells * steps * 0.14e-6), nh: g.nh, wires: g.wires.length, nx: g.nx, ny: g.ny, nz: g.nz };
}
const PML = 8, PAD = 5;
function layout({ h, dx, kind = 'ring', n = 8, R, pitch, planes = [] }) {
  const nh = Math.max(3, Math.round(h / dx));
  let wires, half;
  if (kind === 'pair') { const p = Math.max(2, Math.round(pitch / dx)); wires = pairWires(p); half = p; }
  else { const Rc = Math.max(2, Math.round(R / dx)); wires = ringWires(n, Rc); half = Rc; }
  const iMin = Math.min(...wires.map((w) => w.i)), iMax = Math.max(...wires.map((w) => w.i)), jMin = Math.min(...wires.map((w) => w.j)), jMax = Math.max(...wires.map((w) => w.j)), m = PML + PAD;
  const nx = iMax - iMin + 2 * m + 1, ny = jMax - jMin + 2 * m + 1, nz = nh + 2 * m + 1;
  void half; return { nh, wires, iMin, jMin, nx, ny, nz, m, cells: nx * ny * nz, planes };
}
const stepsFor = (o, g) => { const dt = 0.99 * o.dx / (C0 * Math.sqrt(3)); return Math.ceil((o.seconds ?? (8 * tauFor(o.fmax ?? 8e9) + 0.3e-9)) / dt) + 0 * g.nz; };
const tauFor = (fmax) => 0.45 / fmax;       // derivative-of-Gaussian current: peak near 0.225 / tau, usable to about twice that

/** One run of the fixture: end = 'short' | 'open'. Returns Z(f) (complex, engineering sign) at freqs. */
async function runFixture(o, g, end, freqs, steps, rs, onProgress, base) {
  const { dx, er = 1, kind = 'ring' } = o, t0 = Date.now();
  const grid = new Fdtd3D({ nx: g.nx, ny: g.ny, nz: g.nz, dx, courant: 0.99, pml: { cells: PML, faces: 'xXyYzZ' } });
  const ox = (g.m - g.iMin) * dx, oy = (g.m - g.jMin) * dx, z0 = g.m * dx, z1 = z0 + g.nh * dx, W = (g.nx - PML) * dx, H = (g.ny - PML) * dx, P = PML * dx;
  if (er !== 1) grid.setMaterial({ box: [0, 0, 0, g.nx * dx, g.ny * dx, g.nz * dx], er });
  const sig = g.wires.find((w) => w.signal), others = g.wires.filter((w) => !w.signal);
  for (const w of others) grid.setMaterial({ box: [ox + w.i * dx, oy + w.j * dx, z0, ox + w.i * dx, oy + w.j * dx, z1], pec: true });
  const sx = ox + sig.i * dx, sy = oy + sig.j * dx, zLow = end === 'short' ? z0 : z0 + 2 * dx;
  grid.setMaterial({ box: [sx, sy, zLow, sx, sy, z1 - dx], pec: true });
  if (kind === 'ring') {
    grid.addPlate({ axis: 'z', at: z0, lo: [P, P], hi: [W, H] }); grid.addPlate({ axis: 'z', at: z1, lo: [P, P], hi: [W, H] });
    for (const p of g.planes) {                                     // a plane with a square antipad round the barrel: four sheets, joined to the return wires where they cross them
      const k = Math.max(1, Math.min(g.nh - 1, Math.round(p.z / dx))), hs = Math.max(1, Math.round(p.anti / (2 * dx))), zz = z0 + k * dx;
      grid.addPlate({ axis: 'z', at: zz, lo: [P, P], hi: [sx - hs * dx - 0.25 * dx, H] }); grid.addPlate({ axis: 'z', at: zz, lo: [sx + hs * dx + 0.25 * dx, P], hi: [W, H] });
      grid.addPlate({ axis: 'z', at: zz, lo: [sx - hs * dx + 0.25 * dx * 0, P], hi: [sx + hs * dx, sy - hs * dx - 0.25 * dx] }); grid.addPlate({ axis: 'z', at: zz, lo: [sx - hs * dx, sy + hs * dx + 0.25 * dx], hi: [sx + hs * dx, H] });
    }
  } else {                                                        // a pin pair: the return pin is joined to the signal pin by a link at the bottom (short) and, at the top, by a link with the source gap
    const rx = ox + others[0].i * dx;
    if (end === 'short') grid.setMaterial({ box: [Math.min(sx, rx), sy, z0, Math.max(sx, rx), sy, z0], pec: true });
    grid.setMaterial({ box: [Math.min(sx, rx) + 0 * dx, sy, z1, rx, sy, z1], pec: true });
    grid.setMaterial({ box: [sx, sy, z1 - dx, sx, sy, z1 - dx], pec: true }); grid.setMaterial({ box: [sx, sy, z1 - dx / 2, sx, sy, z1 - dx / 2], er, sigma: 0 });
  }
  const sigma = 1 / (rs * dx), zc = z1 - dx / 2;
  grid.setMaterial({ box: [sx, sy, zc, sx, sy, zc], er, sigma });
  const tau = tauFor(o.fmax ?? 8e9), t0p = 4 * tau, wave = (t) => (-(t - t0p) / tau) * Math.exp(-(((t - t0p) / tau) ** 2));
  grid.addSource({ comp: 'z', at: [sx, sy, zc], wave }); const probe = grid.addProbe({ comp: 'z', at: [sx, sy, zc] });
  for (let n = 0; n < steps; n++) { grid.step(); if (onProgress && n % 80 === 0) { onProgress(base + (n / steps) / 2); await new Promise((r) => setTimeout(r, 0)); } }
  const dt = grid.dt, cur = new Float64Array(steps); for (let n = 0; n < steps; n++) cur[n] = wave((n + 0.5) * dt);
  const series = probe.series, Z = freqs.map((f) => {
    const V = fourier(series, dt, f, dt), I = fourier(cur, dt, f, 0.5 * dt), zp = cscale(cdiv(C(V.re * dx, V.im * dx), C(I.re, I.im)), -1);
    return cdiv(ONE, csub(cdiv(ONE, zp), C(Math.cos(Math.PI * f * dt) / rs, 0)));
  });
  return { Z, ms: Date.now() - t0, dt };
}

/**
 * fullWaveVia(o): o = { kind: 'ring'|'pair', h (m), dx (m), n (ring size), R (ring radius, m), pitch (pair, m), er, planes: [{ z (m from the bottom), anti (side of the square antipad, m) }],
 *   fmax (Hz, default 8e9), points (default 40), rs (port resistor, ohm, default 150), zline (reference for S, default 50), onProgress(0..1) }.
 * → { freqs, zsc, zoc, z0 (complex), gl, abcd, s11, s21 (complex), net (2-port, reference zline), plan, ms, wires, closed: { ... }, quarterWaveHz, touchstone() }.
 */
export async function fullWaveVia(o) {
  const dx = o.dx, er = o.er ?? 1, fmax = o.fmax ?? 8e9, points = o.points ?? 40, rs = o.rs ?? 150, zline = o.zline ?? 50, kind = o.kind ?? 'ring';
  if (!(dx > 0 && o.h >= 3 * dx)) throw new Error('viaDx');
  const g = layout(o), steps = stepsFor({ ...o, fmax }, g), freqs = Array.from({ length: points }, (_, i) => (fmax * (i + 1)) / points / 1 * 1);
  const tot = Date.now(), a = await runFixture({ ...o, fmax }, g, 'short', freqs, steps, rs, o.onProgress, 0), b = await runFixture({ ...o, fmax }, g, 'open', freqs, steps, rs, o.onProgress, 0.5);
  if (o.onProgress) o.onProgress(1);
  const L = g.nh * dx, quarter = C0 / (4 * L * Math.sqrt(er)), z0s = [], gls = [], abcd = [], s = [];
  freqs.forEach((f, k) => {
    const zs = a.Z[k], zo = b.Z[k], r = csqrt(cmul(zs, zo)), z0 = r.re < 0 ? cscale(r, -1) : r, t = cdiv(zs, z0), ch = cdiv(ONE, csqrt(csub(ONE, cmul(t, t)))), chp = ch.re < 0 ? cscale(ch, -1) : ch, sh = cmul(t, chp);
    z0s.push(z0); gls.push(t);
    const M = { A: chp, B: cmul(z0, sh), C: cdiv(sh, z0), D: chp }; abcd.push(M); s.push(abcdToS(M, zline));
  });
  const net = { freqs: freqs.slice(), nports: 2, z0: [zline, zline], s, param: 'S' };
  // mid-band figures (a tenth to a third of the quarter-wave frequency: below that the pulse has too little energy for the open run's large impedance): inductance from the short, capacitance from the open
  const lo = freqs.map((f, k) => k).filter((k) => freqs[k] <= quarter / 3 && freqs[k] >= quarter / 10), kk = lo.length ? lo : [Math.min(freqs.length - 1, 3)];
  const Lsc = kk.reduce((q, k) => q + a.Z[k].im / (2 * Math.PI * freqs[k]), 0) / kk.length, Coc = kk.reduce((q, k) => q - 1 / (2 * Math.PI * freqs[k] * b.Z[k].im), 0) / kk.length;
  // Z0 and the electrical delay in the same band: mean of Re Z0 and of the phase of tanh
  const z0Mean = kk.reduce((q, k) => q + z0s[k].re, 0) / kk.length, tauEff = kk.reduce((q, k) => q + Math.atan(gls[k].im ? gls[k].im : 0) / (2 * Math.PI * freqs[k]), 0) / kk.length;
  const aEff = EFFECTIVE_RADIUS * dx, wires = g.wires.map((w) => ({ x: w.i * dx, y: w.j * dx, r: aEff, signal: w.signal })), eff = lineChargeZ0(wires, er);
  const closed = { z0Wires: eff.z0, lPerM: (eff.z0 * Math.sqrt(er)) / C0 };
  if (kind === 'ring') { const R = Math.max(2, Math.round(o.R / dx)) * dx, ring = ringZ0({ a: aEff, rw: aEff, R, n: o.n ?? 8, er }); closed.z0Ring = ring.z0; closed.b = ring.b; closed.lRing = ring.lPerM * L; }
  else closed.z0TwoWire = twoWireZ0({ r: aEff, s: Math.max(2, Math.round(o.pitch / dx)) * dx, er });
  return {
    freqs, zsc: a.Z, zoc: b.Z, z0: z0s, tanh: gls, abcd, net, s11: s.map((m) => m[0][0]), s21: s.map((m) => m[1][0]), z0Mean, Lsc, Coc, lineLength: L, tauEff, er,
    plan: plan({ ...o, fmax }), ms: Date.now() - tot, steps, wires: g.wires.length, closed, quarterWaveHz: quarter, aEffM: aEff, kind,
    touchstone: (opt = {}) => writeTouchstone(net, { format: 'RI', unit: 'GHz', comment: `Full-wave extraction (short/open method) of a ${kind === 'ring' ? 'via in a ring of ' + (g.wires.length - 1) + ' return vias' : 'connector pin pair'}, length ${(L * 1e3).toFixed(3)} mm, er ${er}, cell ${(dx * 1e3).toFixed(3)} mm; fixture capacitances not removed; an aid, not an approval.`, ...opt }),   // i18n-ignore: comment line written into a Touchstone file
  };
}
export { cabs, cadd };
