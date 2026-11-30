/* SPDX-License-Identifier: Apache-2.0 */
/**
 * beam.js: the ring beam footing of the shell analysis as an EDGE BEAM (0.12.1 DOME.13, lane fe3-mesh). Host-free, N and mm, 64-bit.
 *
 * A straight Euler-Bernoulli beam of a rectangular section b (width in plan, `footingWidth`) x d (depth, `footingDepth`), six movements a node, laid along an edge of the
 * shell's base boundary and joined to the shell's base nodes. Section stiffness: axial E A (A = b d), bending in the vertical plane E I_y (I_y = b d^3 / 12, the movement
 * w along the vertical), bending in the horizontal plane E I_z (I_z = d b^3 / 12, the movement across the wall in plan), torsion G J.
 * Torsion constant of a rectangle: J = b d^3 (1/3 - 0.21 (d / b) (1 - d^4 / (12 b^4))) with b the longer side (Roark, Formulas for Stress and Strain, torsion of a
 * rectangular section, the usual closed approximation, within 4 % of the series). Stiffness matrix: the standard 12 x 12 of the beam element (Przemieniecki, Theory of Matrix
 * Structural Analysis; Zienkiewicz and Taylor, The Finite Element Method). G = E / (2 (1 + nu)).
 * The beam's centroid lies a vertical distance `ecc` (= d / 2, below the shell's base node, as the builder puts the footing under the stem wall) from the node: the movement of the centroid
 * is u + theta x e (a rigid link), so K_node = S^T K S.
 * Foam and membrane are NOT in the model: E of the foam (a few MPa for a rigid foam: a textbook starting figure of 5 MPa, ours, not from a standard) and of a 1 mm
 * membrane (a few hundred MPa for a plastic sheet) are 3 to 4 orders of magnitude under the concrete's 25,000 to 30,000 MPa, so their stiffness adds under 0.1 % to anything the shell
 * carries; their WEIGHT is small too and is not in the load (the builder's quantities have it).
 */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Section properties of a rectangle b x d: { A, Iy (about the horizontal across axis: vertical bending), Iz (vertical axis: bending in plan), J }. */
export function rectSection(b, d) {
  const lo = Math.min(b, d), hi = Math.max(b, d);
  const J = hi * lo ** 3 * (1 / 3 - 0.21 * (lo / hi) * (1 - lo ** 4 / (12 * hi ** 4)));
  return { A: b * d, Iy: (b * d ** 3) / 12, Iz: (d * b ** 3) / 12, J };
}

/** The 12 x 12 stiffness of one beam in GLOBAL axes between points pa and pb (the shell's base nodes), flat Float64Array(144), and its rotation matrix (local axes in rows). */
export function beamK(pa, pb, E, nu, sec, ecc) {
  const dx = pb[0] - pa[0], dy = pb[1] - pa[1], dz = pb[2] - pa[2], L = Math.hypot(dx, dy, dz);
  const ex = [dx / L, dy / L, dz / L];
  let ez = [0, 0, 1];
  if (Math.abs(ex[2]) > 0.99) ez = [1, 0, 0];
  const ey = unit(cross(ez, ex)); ez = cross(ex, ey);
  const G = E / (2 * (1 + nu)), EA = E * sec.A, EIy = E * sec.Iy, EIz = E * sec.Iz, GJ = G * sec.J;
  const k = new Float64Array(144), s = (i, j, v) => { k[12 * i + j] = v; k[12 * j + i] = v; };
  s(0, 0, EA / L); s(0, 6, -EA / L); s(6, 6, EA / L);
  s(1, 1, 12 * EIz / L ** 3); s(1, 5, 6 * EIz / L ** 2); s(1, 7, -12 * EIz / L ** 3); s(1, 11, 6 * EIz / L ** 2);
  s(5, 5, 4 * EIz / L); s(5, 7, -6 * EIz / L ** 2); s(5, 11, 2 * EIz / L); s(7, 7, 12 * EIz / L ** 3); s(7, 11, -6 * EIz / L ** 2); s(11, 11, 4 * EIz / L);
  s(2, 2, 12 * EIy / L ** 3); s(2, 4, -6 * EIy / L ** 2); s(2, 8, -12 * EIy / L ** 3); s(2, 10, -6 * EIy / L ** 2);
  s(4, 4, 4 * EIy / L); s(4, 8, 6 * EIy / L ** 2); s(4, 10, 2 * EIy / L); s(8, 8, 12 * EIy / L ** 3); s(8, 10, 6 * EIy / L ** 2); s(10, 10, 4 * EIy / L);
  s(3, 3, GJ / L); s(3, 9, -GJ / L); s(9, 9, GJ / L);
  // T (12 x 12): global node movements -> local movements of the centroid. Block row for each of 4 triples (u_a, th_a, u_b, th_b): R, with the rigid link u_c = u - e x th ... (e = (0, 0, -ecc))
  const R = [ex, ey, ez], e = [0, 0, -ecc];
  const skew = [[0, -e[2], e[1]], [e[2], 0, -e[0]], [-e[1], e[0], 0]];   // [e]x
  // S1 (6 x 6): u_c = u - [e]x th ; th_c = th
  const T = new Float64Array(144);
  for (const nb of [0, 6]) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        T[12 * (nb + i) + nb + j] = R[i][j];   // displacement from displacement
        let v = 0; for (let m = 0; m < 3; m++) v -= R[i][m] * skew[m][j];
        T[12 * (nb + i) + nb + 3 + j] = v;   // displacement from rotation (the link)
        T[12 * (nb + 3 + i) + nb + 3 + j] = R[i][j];   // rotation from rotation
      }
    }
  }
  // K_global = T^T k T
  const kt = new Float64Array(144), K = new Float64Array(144);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let v = 0; for (let m = 0; m < 12; m++) v += k[12 * i + m] * T[12 * m + j]; kt[12 * i + j] = v; }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let v = 0; for (let m = 0; m < 12; m++) v += T[12 * m + i] * kt[12 * m + j]; K[12 * i + j] = v; }
  return { K, k, T, L, axes: R };
}

/** The forces in a beam from the 12 global node movements: { N (tension +, N), Vy, Vz (shear), T (torsion), My, Mz (bending moments at end a, N mm), Mya, Mza, Myb, Mzb }. */
export function beamForces(b, u12) {
  const ul = new Float64Array(12), f = new Float64Array(12);
  for (let i = 0; i < 12; i++) { let v = 0; for (let j = 0; j < 12; j++) v += b.T[12 * i + j] * u12[j]; ul[i] = v; }
  for (let i = 0; i < 12; i++) { let v = 0; for (let j = 0; j < 12; j++) v += b.k[12 * i + j] * ul[j]; f[i] = v; }
  return { N: -f[0], Vy: f[1], Vz: f[2], T: f[3], Mya: f[4], Mza: f[5], Myb: f[10], Mzb: f[11] };
}
