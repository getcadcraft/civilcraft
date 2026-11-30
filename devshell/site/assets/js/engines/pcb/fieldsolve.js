/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fieldsolve.js — a flat (2-D) electrostatic field solver for the cross-section of a trace (0.12 EC.1). DOM-free, 64-bit throughout.
 *
 * What it solves: div(eps grad V) = 0 on a rectangle cut through the board, conductors held at fixed potentials, the walls at 0 V. A quasi-static
 * (TEM) model: no loss, no dispersion, no surface roughness, conductors are perfect, each dielectric layer is uniform. Good for the characteristic
 * impedance of board traces at the frequencies where the cross-section is small against the wavelength.
 *
 * Method (finite volumes on a graded tensor grid; the textbook five-point scheme, e.g. Sadiku, "Numerical Techniques in Electromagnetics", ch. 3,
 * with the interface treatment of integrating the flux over each node's control cell): the potential lives on grid nodes, each cell has one
 * permittivity, the coefficient of a grid edge is the flux area over the edge length, eps-weighted by the two cells beside it. Grid lines sit exactly on
 * every conductor edge and every dielectric interface and are packed towards conductor corners, where the field is singular. The linear system is
 * symmetric positive definite and is solved by conjugate gradients preconditioned with an incomplete Cholesky factor of the same five-point pattern
 * (Meijerink & van der Vorst 1977). Capacitance per length comes from the stored energy, C = sum(a_e dV_e^2) for 1 V, which is the quantity the
 * scheme minimises (so the error in C is second order in the error of V).
 *
 * Line parameters (lossless TEM line, e.g. Pozar, "Microwave Engineering", sec. 2.1 and 3.7): with C the capacitance per length and C0 the same with
 * every dielectric replaced by vacuum, Z0 = 1 / (c0 sqrt(C C0)), eps_eff = C / C0, delay = sqrt(eps_eff) / c0.
 * A pair: odd mode (+1 V, -1 V) and even mode (+1 V, +1 V); Zdiff = 2 Zodd, Zcommon = Zeven / 2.
 */
export const C0_M_S = 299792458;            // speed of light in vacuum, exact (SI definition)
export const EPS0 = 8.8541878128e-12;       // F/m, CODATA 2018
const ETA0 = 1 / (EPS0 * C0_M_S);           // ohm; only the product eps0·c0 enters Z0

/** Grid lines for one axis. breaks: sorted coordinates that must be grid lines; hot: the ones to pack towards (conductor edges). */
export function gradedAxis(breaks, hot, d0, ratio = 1.12, dmax = Infinity) {
  // the cell size wanted at x grows linearly with the distance to the nearest hot line (a geometric progression of ratio `ratio`), across every
  // interval alike, so a thin layer next to a trace is not followed by one huge cell
  const out = [breaks[0]], g = ratio - 1, want = (v) => { let d = Infinity; for (const h of hot) d = Math.min(d, Math.abs(h - v)); return Math.min(dmax, d0 + g * (Number.isFinite(d) ? d : 0)); };
  for (let k = 0; k + 1 < breaks.length; k++) {
    const a = breaks[k], b = breaks[k + 1], L = b - a; if (L <= 1e-12) continue;
    const steps = []; let x = a;
    while (x < b - 1e-12) { let d = want(x); d = Math.min(d, want(x + d)); if (x + d > b - 0.4 * d) d = b - x; steps.push(d); x += d; }
    const sum = steps.reduce((p, q) => p + q, 0), f = L / sum; x = a;
    for (let i = 0; i < steps.length; i++) { x = i === steps.length - 1 ? b : x + steps[i] * f; out.push(x); }
  }
  return Float64Array.from(out);
}

/**
 * Solve one cross-section.
 *   sec = { x0, x1, layers: [{ h, er }] bottom to top (their heights add up to the box height), conductors: [{ x0, x1, y0, y1, v }],
 *           blocks?: [{ x0, x1, y0, y1, er }] (rectangles of another dielectric laid over the layers, later ones on top: a solder mask coat) }  (any length unit)
 *   opts = { d0 (smallest cell), ratio, air (true: every er = 1), tol (CG relative residual, 1e-10), maxIter }
 * → { cap (F/m), energy, nx, ny, unknowns, iterations, residual, x, y, V (Float64Array, node (i, j) at i * (ny + 1) + j) }
 */
export function solveSection(sec, opts = {}) {
  const H = sec.layers.reduce((s, l) => s + l.h, 0), cs = sec.conductors;
  const d0 = opts.d0 || Math.min(...cs.map((c) => c.x1 - c.x0)) / 16, ratio = opts.ratio || 1.12;
  const uniq = (a) => [...new Set(a.map((v) => +v.toFixed(12)))].sort((p, q) => p - q);
  const yInt = []; { let y = 0; for (const l of sec.layers) { yInt.push(y); y += l.h; } yInt.push(H); }
  const bl = (sec.blocks || []).map((q) => ({ ...q, x0: Math.max(sec.x0, q.x0), x1: Math.min(sec.x1, q.x1), y0: Math.max(0, q.y0), y1: Math.min(H, q.y1) }));
  const xb = uniq([sec.x0, sec.x1, ...cs.flatMap((c) => [c.x0, c.x1]), ...bl.flatMap((c) => [c.x0, c.x1])]), yb = uniq([...yInt, ...cs.flatMap((c) => [c.y0, c.y1]), ...bl.flatMap((c) => [c.y0, c.y1])]);
  const x = gradedAxis(xb, uniq(cs.flatMap((c) => [c.x0, c.x1])), d0, ratio), y = gradedAxis(yb, uniq(cs.flatMap((c) => [c.y0, c.y1])), d0, ratio);
  const nx = x.length - 1, ny = y.length - 1, N = ny + 1, n = (nx + 1) * N;
  const dx = new Float64Array(nx), dy = new Float64Array(ny); for (let i = 0; i < nx; i++) dx[i] = x[i + 1] - x[i]; for (let j = 0; j < ny; j++) dy[j] = y[j + 1] - y[j];
  // permittivity of each cell (i, j) at i * ny + j: the flat layers first, then the blocks over them
  const er = new Float64Array(nx * ny); for (let j = 0; j < ny; j++) { const ym = (y[j] + y[j + 1]) / 2; let k = 0; while (k < sec.layers.length - 1 && ym > yInt[k + 1]) k++; const e = opts.air ? 1 : sec.layers[k].er; for (let i = 0; i < nx; i++) er[i * ny + j] = e; }
  if (!opts.air) for (const q of bl) for (let i = 0; i < nx; i++) { const xm = (x[i] + x[i + 1]) / 2; if (xm < q.x0 || xm > q.x1) continue; for (let j = 0; j < ny; j++) { const ym = (y[j] + y[j + 1]) / 2; if (ym > q.y0 && ym < q.y1) er[i * ny + j] = q.er; } }
  // fixed nodes
  const fixed = new Uint8Array(n), V = new Float64Array(n), eps = 1e-9 * (sec.x1 - sec.x0);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const k = i * N + j; if (i === 0 || i === nx || j === 0 || j === ny) { fixed[k] = 1; V[k] = 0; } }
  for (const c of cs) for (let i = 0; i <= nx; i++) { if (x[i] < c.x0 - eps || x[i] > c.x1 + eps) continue; for (let j = 0; j <= ny; j++) if (y[j] >= c.y0 - eps && y[j] <= c.y1 + eps) { const k = i * N + j; fixed[k] = 1; V[k] = c.v; } }
  // edge coefficients: ax[k] joins (i, j) and (i + 1, j); ay[k] joins (i, j) and (i, j + 1)
  const ax = new Float64Array(n), ay = new Float64Array(n);
  for (let i = 0; i < nx; i++) for (let j = 0; j <= ny; j++) ax[i * N + j] = ((j > 0 ? er[i * ny + j - 1] * dy[j - 1] : 0) + (j < ny ? er[i * ny + j] * dy[j] : 0)) / (2 * dx[i]);
  for (let i = 0; i <= nx; i++) for (let j = 0; j < ny; j++) ay[i * N + j] = ((i > 0 ? er[(i - 1) * ny + j] * dx[i - 1] : 0) + (i < nx ? er[i * ny + j] * dx[i] : 0)) / (2 * dy[j]);
  // the system on all nodes: fixed nodes are identity rows; couplings to them go to the right-hand side
  const diag = new Float64Array(n), W = new Float64Array(n), S = new Float64Array(n), b = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    if (fixed[k]) { diag[k] = 1; b[k] = V[k]; continue; }
    const nb = [[k - N, ax[k - N]], [k + N, ax[k]], [k - 1, ay[k - 1]], [k + 1, ay[k]]]; let d = 0, r = 0;
    for (const [m, a] of nb) { d += a; if (fixed[m]) r += a * V[m]; }
    diag[k] = d; b[k] = r; if (!fixed[k - N]) W[k] = -ax[k - N]; if (!fixed[k - 1]) S[k] = -ay[k - 1];
  }
  const mul = (p, out) => { for (let k = 0; k < n; k++) { let s = diag[k] * p[k]; if (W[k]) s += W[k] * p[k - N]; if (S[k]) s += S[k] * p[k - 1]; if (k + N < n && W[k + N]) s += W[k + N] * p[k + N]; if (k + 1 < n && S[k + 1]) s += S[k + 1] * p[k + 1]; out[k] = s; } };
  // incomplete Cholesky, zero fill: M = (D + L) D^-1 (D + L)^T
  const D = new Float64Array(n); for (let k = 0; k < n; k++) { let d = diag[k]; if (W[k]) d -= W[k] * W[k] / D[k - N]; if (S[k]) d -= S[k] * S[k] / D[k - 1]; D[k] = d > 1e-300 ? d : diag[k]; }
  const prec = (r, z) => { for (let k = 0; k < n; k++) { let s = r[k]; if (W[k]) s -= W[k] * z[k - N]; if (S[k]) s -= S[k] * z[k - 1]; z[k] = s / D[k]; } for (let k = n - 1; k >= 0; k--) { let s = 0; if (k + N < n && W[k + N]) s += W[k + N] * z[k + N]; if (k + 1 < n && S[k + 1]) s += S[k + 1] * z[k + 1]; z[k] -= s / D[k]; } };
  const v = Float64Array.from(V), r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  mul(v, q); let bn = 0; for (let k = 0; k < n; k++) { r[k] = b[k] - q[k]; bn += b[k] * b[k]; } bn = Math.sqrt(bn) || 1;
  prec(r, z); p.set(z); let rz = 0; for (let k = 0; k < n; k++) rz += r[k] * z[k];
  const tol = opts.tol || 1e-10, maxIter = opts.maxIter || 4000; let it = 0, rn = Infinity;
  for (; it < maxIter; it++) {
    rn = 0; for (let k = 0; k < n; k++) rn += r[k] * r[k]; rn = Math.sqrt(rn) / bn; if (rn < tol) break;
    mul(p, q); let pq = 0; for (let k = 0; k < n; k++) pq += p[k] * q[k]; const al = rz / pq;
    for (let k = 0; k < n; k++) { v[k] += al * p[k]; r[k] -= al * q[k]; }
    prec(r, z); let rz2 = 0; for (let k = 0; k < n; k++) rz2 += r[k] * z[k]; const be = rz2 / rz; rz = rz2;
    for (let k = 0; k < n; k++) p[k] = z[k] + be * p[k];
  }
  let e = 0; for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const k = i * N + j; if (i < nx) { const d = v[k] - v[k + N]; e += ax[k] * d * d; } if (j < ny) { const d = v[k] - v[k + 1]; e += ay[k] * d * d; } }
  let unknowns = 0; for (let k = 0; k < n; k++) if (!fixed[k]) unknowns++;
  return { energy: e, cap: e * EPS0, nx, ny, unknowns, iterations: it, residual: rn, converged: rn < tol, x, y, V: v };
}

/** Z0, eps_eff and delay from the two capacitances (see the file header). cap = with the dielectrics, cap0 = in vacuum, both per conductor at 1 V. */
export function lineFromCaps(cap, cap0) { const z0 = 1 / (C0_M_S * Math.sqrt(cap * cap0)), eeff = cap / cap0; return { z0, eeff, delayPsPerMm: Math.sqrt(eeff) / C0_M_S * 1e9, capPfPerM: cap * 1e12, indNhPerMm: z0 * Math.sqrt(eeff) / C0_M_S * 1e6 }; }

/**
 * The cross-section of a trace or an edge-coupled pair in a stack of flat dielectric layers over a ground plane.
 *   g = { w (trace width), t (trace thickness, 0 allowed), s (gap of a pair; omit for a single trace), below: [{ h, er }] (dielectrics between the plane
 *         under the trace and the trace, bottom to top), above: [{ h, er }] (dielectrics over the trace's bottom face, bottom to top; the trace is embedded
 *         in the first of them), topPlane (true: a second plane closes the stack = stripline; false: open, air above),
 *         coat?: { h, er } (open top only: a solder mask of even thickness h over the laminate and over the top and sides of each trace) }
 * Open sides and an open top are closed by 0 V walls far away (`reach` times the height over the plane, measured from the outer trace edges; default 30).
 * Measured against the exact stripline forms and Hammerstad & Jensen's microstrip, the defaults (ratio 1.12, reach 30, n 8, refined) land within
 * 0.5 % (bin/test-boards.mjs prints the figures).
 * → { single: { z0, eeff, … } } or { odd, even, zdiff, zcommon }, plus { grid: { nx, ny, unknowns }, iterations }
 */
export function traceSection(g, opts = {}) {
  const w = g.w, t = g.t || 0, pair = g.s > 0, hb = g.below.reduce((s, l) => s + l.h, 0), ha = g.above.reduce((s, l) => s + l.h, 0);
  if (!(w > 0) || !(hb > 0)) throw new Error('traceSection: width and the height over the plane must be positive'); // i18n-ignore: developer assertion about the arguments of traceSection, no person sees it
  const span = pair ? 2 * w + g.s : w, reach = opts.reach || 30, side = reach * (hb + (g.topPlane ? ha : 0));
  const layers = [...g.below.map((l) => ({ h: l.h, er: l.er })), ...g.above.map((l) => ({ h: l.h, er: l.er }))];
  if (!g.topPlane) layers.push({ h: Math.max(reach * hb, 4 * (ha + t)), er: 1 });
  if (g.topPlane && ha <= t) throw new Error('traceSection: the trace is thicker than the dielectric above it'); // i18n-ignore: developer assertion about the arguments of traceSection, no person sees it
  const x0 = -side - span / 2, x1 = side + span / 2, d0 = opts.d0 || Math.min(w, hb, pair ? g.s : Infinity, g.topPlane ? ha - t : Infinity, t > 0 ? Math.max(t, w / 40) : Infinity) / (opts.n || 12);
  if (!g.topPlane && g.coat && g.coat.h > 0 && ha > 0) throw new Error('traceSection: give the mask as a coat or as a flat layer, not both'); // i18n-ignore: developer assertion about the arguments of traceSection, no person sees it
  const cond = (xa, v) => ({ x0: xa, x1: xa + w, y0: hb, y1: hb + t, v });
  const coat = !g.topPlane && g.coat && g.coat.h > 0 ? g.coat : null;
  const blocks = (cs) => (coat ? [{ x0, x1, y0: hb, y1: hb + coat.h, er: coat.er }, ...cs.map((c) => ({ x0: c.x0 - coat.h, x1: c.x1 + coat.h, y0: hb, y1: hb + t + coat.h, er: coat.er }))] : []);
  const run = (cs) => { const sec = { x0, x1, layers, conductors: cs, blocks: blocks(cs) }, a = solveSection(sec, { ...opts, d0 }), b = solveSection(sec, { ...opts, d0, air: true }); return { a, b }; };
  if (!pair) { const { a, b } = run([cond(-w / 2, 1)]); return { single: lineFromCaps(a.cap, b.cap), grid: { nx: a.nx, ny: a.ny, unknowns: a.unknowns }, iterations: a.iterations + b.iterations, converged: a.converged && b.converged }; }
  const xl = -g.s / 2 - w, xr = g.s / 2, o = run([cond(xl, 1), cond(xr, -1)]), e = run([cond(xl, 1), cond(xr, 1)]);
  // each mode's energy is that of two lines at 1 V: C_mode per line = energy / 2 … with C = energy·eps0 for ONE conductor at 1 V, two conductors give twice the energy
  const odd = lineFromCaps(o.a.cap / 2, o.b.cap / 2), even = lineFromCaps(e.a.cap / 2, e.b.cap / 2);
  return { odd, even, zdiff: 2 * odd.z0, zcommon: even.z0 / 2, grid: { nx: o.a.nx, ny: o.a.ny, unknowns: o.a.unknowns }, iterations: o.a.iterations + o.b.iterations + e.a.iterations + e.b.iterations, converged: o.a.converged && o.b.converged && e.a.converged && e.b.converged };
}

/** Two solves at d0 and d0 / 2 and Richardson's extrapolation of every impedance, assuming the error falls linearly with the cell size near the trace corners. */
export function traceSectionRefined(g, opts = {}) {
  const n = opts.n || 12, c = traceSection(g, { ...opts, n }), f = traceSection(g, { ...opts, n: 2 * n });
  const ex = (a, b) => 2 * b - a, line = (a, b) => ({ ...b, z0: ex(a.z0, b.z0), eeff: ex(a.eeff, b.eeff), delayPsPerMm: ex(a.delayPsPerMm, b.delayPsPerMm), coarse: a.z0, fine: b.z0 });
  const out = { grid: f.grid, iterations: c.iterations + f.iterations, converged: c.converged && f.converged, refined: true };
  if (f.single) out.single = line(c.single, f.single); else { out.odd = line(c.odd, f.odd); out.even = line(c.even, f.even); out.zdiff = 2 * out.odd.z0; out.zcommon = out.even.z0 / 2; }
  return out;
}
