/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tower.js — tower statics, a 3-D pin-jointed truss (0.12 EC.13.2; DOM-free, 64-bit).
 * Direct stiffness method (any structures text, e.g. McGuire, Gallagher & Ziemian "Matrix Structural Analysis"): each bar carries axial force only,
 * k = (E A / L) d d^T with d the unit direction; the global system K u = f is solved for the free degrees of freedom (dense Gaussian elimination,
 * at most 400 nodes). Bar force N = (E A / L) d . (u_b - u_a), tension positive. Supports are nodes with fixed degrees of freedom.
 * lattice(): a square tapered lattice tower (legs, horizontal ties, X-bracing in every face), the usual first model of a transmission tower.
 * towerLoads(): wind on conductors q = 1/2 rho v^2 (rho 1.225 kg/m3, drag factor Cd, diameter d, wind span ls): F = q Cd d ls (per conductor), weight
 * m' g ls (weight span), and a longitudinal unbalance H. Wind on the tower body, ice, and the standard's load cases and partial factors are NOT
 * included: the panel says so. Member capacity checks use the person's allowable stress and slenderness limit only (no buckling curves).
 */

/** Gaussian elimination with partial pivoting: A x = b → x, or null when the matrix is singular (a mechanism). A and b are overwritten. */
function solveLinear(A, b) {
  const n = b.length;
  let scale = 0; for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  const tiny = Math.max(scale, 1e-300) * 1e-14;
  for (let c = 0; c < n; c++) {
    let p = c, big = Math.abs(A[c][c]);
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > big) { big = Math.abs(A[r][c]); p = r; }
    if (big <= tiny) return null;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]]; }
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; if (f === 0) continue; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return x;
}

export const G = 9.80665, RHO_AIR = 1.225;
/** truss = { nodes: [{ id, x, y, z, fix?: [bool x3] }], bars: [{ a, b, EA, section?: { A (m2), r (m) } }], loads: [{ node, fx, fy, fz }] } (N, m) */
export function solve(truss) {
  const nodes = truss.nodes, n = nodes.length;
  if (n < 2 || n > 400) return { ok: false, bad: ['size'] };
  const idx = new Map(nodes.map((nd, i) => [nd.id, i]));
  const free = []; nodes.forEach((nd, i) => { for (let c = 0; c < 3; c++) if (!(nd.fix && nd.fix[c])) free.push(3 * i + c); });
  const pos = new Map(free.map((d, i) => [d, i])), m = free.length;
  if (!nodes.some((nd) => nd.fix && nd.fix.some(Boolean))) return { ok: false, bad: ['supports'] };
  const K = Array.from({ length: m }, () => new Float64Array(m)), f = new Float64Array(m);
  const dirs = [];
  for (const bar of truss.bars) {
    const ia = idx.get(bar.a), ib = idx.get(bar.b);
    if (ia === undefined || ib === undefined) return { ok: false, bad: ['bar ' + bar.a + '-' + bar.b] };
    const A = nodes[ia], B = nodes[ib], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L = Math.hypot(dx, dy, dz);
    if (!(L > 0) || !(bar.EA > 0)) return { ok: false, bad: ['bar ' + bar.a + '-' + bar.b] };
    const d = [dx / L, dy / L, dz / L], k = bar.EA / L; dirs.push({ d, L, k, ia, ib });
    const dofs = [3 * ia, 3 * ia + 1, 3 * ia + 2, 3 * ib, 3 * ib + 1, 3 * ib + 2], sgn = [-1, -1, -1, 1, 1, 1];
    for (let p = 0; p < 6; p++) { const rp = pos.get(dofs[p]); if (rp === undefined) continue; for (let q = 0; q < 6; q++) { const cq = pos.get(dofs[q]); if (cq === undefined) continue; K[rp][cq] += k * d[p % 3] * d[q % 3] * sgn[p] * sgn[q]; } }
  }
  const F = new Float64Array(3 * n);
  for (const l of truss.loads || []) { const i = idx.get(l.node); if (i === undefined) continue; F[3 * i] += l.fx || 0; F[3 * i + 1] += l.fy || 0; F[3 * i + 2] += l.fz || 0; }
  free.forEach((d, i) => { f[i] = F[d]; });
  const x = solveLinear(K.map((r) => [...r]), [...f]);
  if (!x) return { ok: false, bad: ['mechanism'] };
  const u = new Float64Array(3 * n); free.forEach((d, i) => { u[d] = x[i]; });
  const forces = dirs.map((q, j) => { const du = [0, 1, 2].map((c) => u[3 * q.ib + c] - u[3 * q.ia + c]); return q.k * (q.d[0] * du[0] + q.d[1] * du[1] + q.d[2] * du[2]); });
  // reactions: R = K u - F at fixed dofs, from bar forces
  const R = new Float64Array(3 * n); dirs.forEach((q, j) => { for (let c = 0; c < 3; c++) { R[3 * q.ia + c] -= forces[j] * q.d[c]; R[3 * q.ib + c] += forces[j] * q.d[c]; } });
  const reactions = []; nodes.forEach((nd, i) => { if (nd.fix && nd.fix.some(Boolean)) reactions.push({ node: nd.id, fx: nd.fix[0] ? R[3 * i] - F[3 * i] : 0, fy: nd.fix[1] ? R[3 * i + 1] - F[3 * i + 1] : 0, fz: nd.fix[2] ? R[3 * i + 2] - F[3 * i + 2] : 0 }); });
  const disp = nodes.map((nd, i) => ({ id: nd.id, ux: u[3 * i], uy: u[3 * i + 1], uz: u[3 * i + 2] }));
  const bars = truss.bars.map((bar, j) => { const A = Math.abs(bar.section && bar.section.A || 0); return { a: bar.a, b: bar.b, N: forces[j], L: dirs[j].L, stress: A > 0 ? forces[j] / A : null, slender: bar.section && bar.section.r > 0 ? dirs[j].L / bar.section.r : null }; });
  return { ok: true, disp, bars, reactions, maxTension: Math.max(...forces), maxCompression: Math.min(...forces), dofs: m };
}
export function check(res, { allowable = 0, slenderLimit = 200 } = {}) {
  const over = []; for (const b of res.bars) { if (allowable > 0 && b.stress !== null && Math.abs(b.stress) > allowable) over.push({ bar: b.a + '-' + b.b, why: 'stress', value: b.stress }); if (b.N < 0 && b.slender !== null && b.slender > slenderLimit) over.push({ bar: b.a + '-' + b.b, why: 'slender', value: b.slender }); }
  return over;
}
/** Square tapered lattice: base half-width wb at z = 0, top half-width wt at z = H, n panels, X-bracing on the four faces, E (Pa), A of legs and bracing (m2). Nodes L{i}{corner}. */
export function lattice({ H, wb, wt, n = 6, E = 2.05e11, legA = 0.002, braceA = 0.0008, fixBase = true }) {
  if (!(H > 0 && wb > 0 && wt > 0 && n >= 1)) return null;
  const nodes = [], bars = [], corner = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i <= n; i++) { const z = H * i / n, w = wb + (wt - wb) * i / n; corner.forEach(([sx, sy], c) => nodes.push({ id: `P${i}_${c}`, x: sx * w, y: sy * w, z, fix: i === 0 && fixBase ? [true, true, true] : undefined })); }
  const sec = (A) => ({ A, r: Math.sqrt(A / Math.PI) * 0.7 });
  for (let i = 0; i <= n; i++) for (let c = 0; c < 4; c++) {
    if (i < n) bars.push({ a: `P${i}_${c}`, b: `P${i + 1}_${c}`, EA: E * legA, section: sec(legA) });
    if (i > 0) bars.push({ a: `P${i}_${c}`, b: `P${i}_${(c + 1) % 4}`, EA: E * braceA, section: sec(braceA) });
    if (i < n) { bars.push({ a: `P${i}_${c}`, b: `P${i + 1}_${(c + 1) % 4}`, EA: E * braceA, section: sec(braceA) }); bars.push({ a: `P${i}_${(c + 1) % 4}`, b: `P${i + 1}_${c}`, EA: E * braceA, section: sec(braceA) }); }
  }
  return { nodes, bars, loads: [] };
}
/** Loads at tower nodes from conductors. arms: [{ node, count = 1 }] ; conductor: { d (m), mass (kg/m), Cd = 1 }, wind v (m/s) across the line (y), spans: windSpan, weightSpan (m), unbalance H (N, along x) */
export function towerLoads({ arms, conductor, v = 0, windSpan, weightSpan, unbalance = 0 }) {
  const q = 0.5 * RHO_AIR * v * v, Fw = q * (conductor.Cd ?? 1) * conductor.d * windSpan, W = conductor.mass * G * weightSpan;
  return arms.map((a) => ({ node: a.node, fx: unbalance * (a.count || 1), fy: Fw * (a.count || 1), fz: -W * (a.count || 1) }));
}
