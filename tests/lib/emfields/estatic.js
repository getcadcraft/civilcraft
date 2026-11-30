/* SPDX-License-Identifier: Apache-2.0 */
/**
 * estatic.js — flat (2-D) electrostatics and capacitance matrices per metre of depth (0.12 EC.9).
 *
 * Equation: ∇·(ε∇V) = 0 between conductors held at fixed potentials (Laplace's equation; e.g. Jackson, "Classical Electrodynamics", ch. 1-2).
 * Capacitance matrix (Maxwell's coefficients of capacity, Jackson §1.11): with conductor j at 1 V and all others (and the ground) at 0 V,
 * C_ij is the charge per metre on conductor i. The charge is read as the finite element reaction at the conductor's nodes, which equals the
 * flux of D = −ε∇V out of the conductor in the discrete sense, so the matrix comes out symmetric to rounding.
 * Closed forms used as checks (all per metre): coaxial 2πε/ln(b/a); parallel plates without fringing ε·w/d; two dielectric layers in
 * series; three coaxial cylinders (the same texts; Cheng, "Field and Wave Electromagnetics", ch. 3).
 * A calculation aid, not an approval.
 */
import { assemble, reactions, tensorMesh, polarMesh, lines, grade, gradients, triArea } from './fem.js';

export const EPS0 = 8.8541878128e-12;   // F/m (CODATA 2018)
export const C0 = 299792458;

/**
 * mesh; eps: permittivity per triangle (F/m); conductors: [[node, …], …]; ground: [node, …] (may be empty when the conductors alone bound the field).
 * → { C: n×n (F/m), V: [Float64Array per conductor], energy: [J/m at 1 V each], asym: largest relative asymmetry of C }
 */
export function capacitanceMatrix(mesh, eps, conductors, ground = []) {
  const n = conductors.length, C = Array.from({ length: n }, () => new Array(n).fill(0)), V = [], energy = [];
  for (let j = 0; j < n; j++) {
    const fixed = new Map(); for (const g of ground) fixed.set(g, [0, 0]);
    conductors.forEach((list, i) => { for (const nd of list) fixed.set(nd, [i === j ? 1 : 0, 0]); });
    const { A, br, bi } = assemble(mesh, { k: eps, fixed }), u = A.solve(br, bi).re;
    V.push(u);
    for (let i = 0; i < n; i++) { const r = reactions(mesh, eps, u, conductors[i]); let q = 0; for (const v of r.values()) q += v; C[i][j] = q; }
    const g = gradients(mesh, u); let w = 0; for (let e = 0; e < g.length; e++) w += 0.5 * eps[e] * (g[e][0] ** 2 + g[e][1] ** 2) * Math.abs(triArea(mesh, e)); energy.push(w);
  }
  let asym = 0, big = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { big = Math.max(big, Math.abs(C[i][j])); asym = Math.max(asym, Math.abs(C[i][j] - C[j][i])); }
  return { C, V, energy, asym: big ? asym / big : 0 };
}

const logRings = (a, b, n) => { const out = []; for (let i = 0; i <= n; i++) out.push(a * Math.pow(b / a, i / n)); return out; };

/** A coaxial line: inner radius a, outer b (m), relative permittivity er. → { C (F/m), exact, Z0 (Ω, from C and the same line in air), mesh sizes } */
export function coaxial({ a, b, er = 1, rings = 24, nth = 48 }) {
  const mesh = polarMesh(logRings(a, b, rings), nth), eps = mesh.tris.map(() => er * EPS0);
  const inner = [], outer = []; for (let k = 0; k < nth; k++) { inner.push(mesh.id(0, k)); outer.push(mesh.id(rings, k)); }
  const r = capacitanceMatrix(mesh, eps, [inner], outer), C = r.C[0][0], exact = 2 * Math.PI * er * EPS0 / Math.log(b / a);
  return { C, exact, Z0: Math.sqrt(er) / (C0 * C), Z0exact: Math.log(b / a) / (2 * Math.PI * EPS0 * C0 * Math.sqrt(er)), nodes: mesh.nodes.length, energy: r.energy[0] };
}

/** Three coaxial cylinders (radii a < b < c, the outer one grounded): the 2×2 matrix of the inner two. Exact: C11 = −C12 = 2πε/ln(b/a), C22 = C11 + 2πε/ln(c/b). */
export function triaxial({ a, b, c, er = 1, rings = 16, nth = 40 }) {
  const radii = [...logRings(a, b, rings), ...logRings(b, c, rings).slice(1)], mesh = polarMesh(radii, nth), eps = mesh.tris.map(() => er * EPS0);
  const pick = (r) => { const out = []; for (let k = 0; k < nth; k++) out.push(mesh.id(r, k)); return out; };
  const r = capacitanceMatrix(mesh, eps, [pick(0), pick(rings)], pick(2 * rings)), e = 2 * Math.PI * er * EPS0;
  return { C: r.C, asym: r.asym, exact: [[e / Math.log(b / a), -e / Math.log(b / a)], [-e / Math.log(b / a), e / Math.log(b / a) + e / Math.log(c / b)]] };
}

/**
 * Parallel plates. width w, gap d (m), two dielectric layers: er1 over the share `split` of the gap from the lower plate, er2 above.
 * fringe = false: the plates span the whole model (no fringing; the closed form is exact). fringe = true: the plates sit in an air box whose
 * walls are far (the lower plate is the reference; the box wall floats at the natural condition), and the number includes the edge field.
 */
export function parallelPlates({ w, d, er1 = 1, er2 = null, split = 0.5, fringe = false, nx = 40, ny = 24 }) {
  const two = er2 !== null && er2 !== undefined, ys0 = two ? [...lines(0, d * split, Math.max(2, Math.round(ny * split))), ...lines(d * split, d, Math.max(2, Math.round(ny * (1 - split)))).slice(1)] : lines(0, d, ny);
  const series = two ? 1 / (split / er1 + (1 - split) / er2) : er1, ideal = EPS0 * series * w / d;
  if (!fringe) {
    const mesh = tensorMesh(lines(0, w, nx), ys0), eps = mesh.cell.map(([, j]) => (two && (ys0[j] + ys0[j + 1]) / 2 > d * split ? er2 : er1) * EPS0);
    const lo = [], hi = []; for (let i = 0; i < mesh.nx; i++) { lo.push(i); hi.push((mesh.ny - 1) * mesh.nx + i); }
    const r = capacitanceMatrix(mesh, eps, [hi], lo);
    return { C: r.C[0][0], ideal, nodes: mesh.nodes.length, mesh, V: r.V[0] };
  }
  const pad = Math.max(4 * d, 1.5 * w), h0 = Math.min(d / ny, w / nx) * 1.0;
  const xs = [...grade(-w / 2, -w / 2 - pad, h0, 1.3).reverse(), ...lines(-w / 2, w / 2, nx).slice(1), ...grade(w / 2, w / 2 + pad, h0, 1.3).slice(1)];
  const ys = [...grade(0, -pad, h0, 1.3).reverse(), ...ys0.slice(1), ...grade(d, d + pad, h0, 1.3).slice(1)];
  const mesh = tensorMesh(xs, ys), inGap = (x, y) => Math.abs(x) <= w / 2 && y >= 0 && y <= d;
  const eps = mesh.cell.map(([i, j]) => { const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; return (inGap(x, y) ? (two && y > d * split ? er2 : er1) : 1) * EPS0; });
  const lo = [], hi = []; mesh.nodes.forEach((p, i) => { if (Math.abs(p[0]) <= w / 2 + 1e-12) { if (Math.abs(p[1]) < 1e-12) lo.push(i); else if (Math.abs(p[1] - d) < 1e-12) hi.push(i); } });
  const r = capacitanceMatrix(mesh, eps, [hi], lo);
  return { C: r.C[0][0], ideal, nodes: mesh.nodes.length, mesh, V: r.V[0] };
}

/**
 * Flat traces over a ground plane in a grounded box (a printed board's cross-section, or bus bars over a chassis).
 * traces: count, each width w and thickness t, edge-to-edge gap s, on a dielectric layer of height h and relative permittivity er (air above).
 * → { C (n×n, F/m, with the dielectric), Cair (n×n, all air), single-trace quasi-TEM line values when count = 1 }.
 * Quasi-TEM line from the two capacitances (Pozar, "Microwave Engineering", ch. 3, the quasi-static analysis of a microstrip line):
 *   ε_eff = C / C_air,  Z0 = 1 / (c0 · sqrt(C · C_air)).
 */
export function tracesOverGround({ count = 1, w, t, s = 0, h, er = 1, cells = 10 }) {
  const n = Math.max(1, Math.min(4, Math.round(count))), tt = Math.max(t, h / 50), total = n * w + (n - 1) * s, pad = Math.max(8 * h, 3 * w, 2 * total), h0 = Math.min(w / cells, h / cells);
  let xs = grade(-total / 2, -total / 2 - pad, h0, 1.3).reverse();
  for (let k = 0; k < n; k++) { const x0 = -total / 2 + k * (w + s); xs = xs.concat(lines(x0, x0 + w, cells, true).slice(1)); if (k + 1 < n) xs = xs.concat(lines(x0 + w, x0 + w + s, Math.max(4, Math.round(cells * Math.min(1, s / w))), true).slice(1)); }
  xs = xs.concat(grade(total / 2, total / 2 + pad, h0, 1.3).slice(1));
  const ys = [...lines(0, h, cells, true), ...lines(h, h + tt, 2).slice(1), ...grade(h + tt, h + tt + pad, h0, 1.3).slice(1)];
  const mesh = tensorMesh(xs, ys), tol = 1e-12 * pad;
  const cond = []; for (let k = 0; k < n; k++) { const x0 = -total / 2 + k * (w + s), list = []; mesh.nodes.forEach((p, i) => { if (p[0] >= x0 - tol && p[0] <= x0 + w + tol && p[1] >= h - tol && p[1] <= h + tt + tol) list.push(i); }); cond.push(list); }
  const ground = []; mesh.nodes.forEach((p, i) => { if (p[1] <= tol || p[1] >= ys[ys.length - 1] - tol || p[0] <= xs[0] + tol || p[0] >= xs[xs.length - 1] - tol) ground.push(i); });
  const epsD = mesh.cell.map(([, j]) => ((ys[j] + ys[j + 1]) / 2 < h ? er : 1) * EPS0), epsA = mesh.cell.map(() => EPS0);
  const withD = capacitanceMatrix(mesh, epsD, cond, ground), air = er === 1 ? withD : capacitanceMatrix(mesh, epsA, cond, ground);
  const out = { C: withD.C, Cair: air.C, asym: withD.asym, nodes: mesh.nodes.length, mesh, V: withD.V[0] };
  if (n === 1) { out.epsEff = withD.C[0][0] / air.C[0][0]; out.Z0 = 1 / (C0 * Math.sqrt(withD.C[0][0] * air.C[0][0])); }
  return out;
}
