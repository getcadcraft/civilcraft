/* SPDX-License-Identifier: Apache-2.0 */
/**
 * straylight.js — stray light by Monte Carlo ray tracing (0.12 EC.10.2): diffuse (Lambertian) walls, absorbing or reflecting vanes, a lit entrance, a detector.
 * DOM-free, 64-bit, seeded random numbers (repeatable). Two scenes:
 *   tube    a cylindrical baffle tube of radius R and length Lt with diffuse walls (reflectance rho), annular vanes (inner radius ra, reflectance rhoV) at given
 *           positions, a Lambertian source disc at z = 0 (radius rs) and a detector disc at z = Lt (radius rd); the far end beyond the detector is absorbing.
 *   sphere  a sphere of radius R with diffuse walls (reflectance rho), a source port and a detector port, each a circular cap on opposite poles (the integrating sphere).
 * Per ray we follow a Lambertian emission (cosine-weighted about the surface normal), find the next hit, then at the walls absorb with probability 1 - rho
 * (Russian roulette; weight stays 1) or re-emit diffusely. Bookkeeping: detected, escaped through the source end, absorbed.
 * Closed forms the tests use (all textbook):
 *   disc to coaxial disc view factor (Howell, A Catalog of Radiation Heat Transfer Configuration Factors, C-41):  F = (S - sqrt(S^2 - 4 (r2/r1)^2)) / 2,  S = 1 + (1 + R2^2) / R1^2,  Ri = ri / L
 *   integrating sphere (Goebel 1967; Labsphere technical guide): detector share P = f_d / (1 - rho (1 - f_s - f_d)), f = port area / sphere area.
 *   standard error of a share p from N rays: sqrt(p (1 - p) / N).
 * Limits: purely diffuse surfaces (no specular or scatter lobes), no diffraction, no polarization, no wavelength, vanes are infinitely thin rings, no leaks around vanes.
 */
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cosine = (u1, u2) => { const r = Math.sqrt(u1), ph = 2 * Math.PI * u2; return [r * Math.cos(ph), r * Math.sin(ph), Math.sqrt(1 - u1)]; };   // (t1, t2, along the normal)

/** Tube scene. o: { R, L, rs, rd, rho, vanes: [{z, ra, rho}], n, seed } (lengths in the same unit). */
export function tube(o) {
  const rand = rng(o.seed ?? 1), n = o.n ?? 100000, R = o.R, L = o.L, vanes = (o.vanes || []).slice().sort((a, b) => a.z - b.z), rho = o.rho ?? 0;
  let det = 0, back = 0, absorbed = 0, wallHits = 0, bounces = 0;
  for (let k = 0; k < n; k++) {
    // start on the source disc
    const rr = o.rs * Math.sqrt(rand()), ph = 2 * Math.PI * rand();
    let p = [rr * Math.cos(ph), rr * Math.sin(ph), 0], c = cosine(rand(), rand()), d = [c[0], c[1], c[2]];   // normal +z, tangent axes x, y
    let alive = true, side = 0;
    for (let b = 0; b < 400 && alive; b++) {
      // intersection with the cylinder wall, the planes z = 0 (back to the source end), z = L (detector end) and the vanes
      let tmin = Infinity, kind = 0, vi = -1;
      const A = d[0] * d[0] + d[1] * d[1], B = p[0] * d[0] + p[1] * d[1], Cc = p[0] * p[0] + p[1] * p[1] - R * R;
      if (A > 1e-18) { const disc = B * B - A * Cc; if (disc > 0) { const t = (-B + Math.sqrt(disc)) / A; if (t > 1e-12) { tmin = t; kind = 1; } } }
      if (d[2] > 0) { const t = (L - p[2]) / d[2]; if (t < tmin && t > 1e-12) { tmin = t; kind = 2; } } else if (d[2] < 0) { const t = (0 - p[2]) / d[2]; if (t < tmin && t > 1e-12) { tmin = t; kind = 3; } }
      for (let v = 0; v < vanes.length; v++) { if (d[2] === 0) break; const t = (vanes[v].z - p[2]) / d[2]; if (t > 1e-12 && t < tmin) { const x = p[0] + d[0] * t, y = p[1] + d[1] * t, rad = Math.hypot(x, y); if (rad >= vanes[v].ra && rad <= R) { tmin = t; kind = 4; vi = v; side = d[2] > 0 ? 1 : -1; } } }
      p = [p[0] + d[0] * tmin, p[1] + d[1] * tmin, p[2] + d[2] * tmin];
      if (kind === 2) { if (Math.hypot(p[0], p[1]) <= o.rd) det++; else absorbed++; alive = false; }
      else if (kind === 3) { if (Math.hypot(p[0], p[1]) <= o.rs) back++; else absorbed++; alive = false; }   // back through the source disc, or onto the end plate
      else {
        const rf = kind === 1 ? rho : (vanes[vi].rho ?? 0); wallHits++;
        if (rand() >= rf) { absorbed++; alive = false; break; }
        bounces++;
        const rad = Math.hypot(p[0], p[1]) || 1e-30; let nrm;
        if (kind === 1) nrm = [-p[0] / rad, -p[1] / rad, 0]; else nrm = [0, 0, -side];   // inward normal; vane face toward the ray's side
        // orthonormal frame (t1, t2, nrm) and cosine-weighted new direction
        const a0 = Math.abs(nrm[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; let t1 = [nrm[1] * a0[2] - nrm[2] * a0[1], nrm[2] * a0[0] - nrm[0] * a0[2], nrm[0] * a0[1] - nrm[1] * a0[0]]; const l1 = Math.hypot(...t1); t1 = t1.map((x) => x / l1);
        const t2 = [nrm[1] * t1[2] - nrm[2] * t1[1], nrm[2] * t1[0] - nrm[0] * t1[2], nrm[0] * t1[1] - nrm[1] * t1[0]], cc = cosine(rand(), rand());
        d = [t1[0] * cc[0] + t2[0] * cc[1] + nrm[0] * cc[2], t1[1] * cc[0] + t2[1] * cc[1] + nrm[1] * cc[2], t1[2] * cc[0] + t2[2] * cc[1] + nrm[2] * cc[2]];
        p = [p[0] + nrm[0] * 1e-9 * R, p[1] + nrm[1] * 1e-9 * R, p[2] + nrm[2] * 1e-9 * R];
      }
    }
  }
  const f = (c) => c / n;
  return { n, detected: f(det), back: f(back), absorbed: f(absorbed), se: Math.sqrt((det / n) * (1 - det / n) / n), meanBounces: bounces / n, counts: { det, back, absorbed }, wallHits, sum: (det + back + absorbed) / n };
}
/** Disc to coaxial disc view factor (Howell C-41). */
export function discToDisc(r1, r2, L) { const R1 = r1 / L, R2 = r2 / L, S = 1 + (1 + R2 * R2) / (R1 * R1); return (S - Math.sqrt(S * S - 4 * (R2 / R1) ** 2)) / 2; }

/** Integrating sphere: port half angles (rad) for the source (south pole) and detector (north pole). Returns the detected share with its standard error. */
export function sphere({ rho, thetaS, thetaD, n = 100000, seed = 1 }) {
  const rand = rng(seed); let det = 0, lost = 0, absorbed = 0, hits = 0;
  for (let k = 0; k < n; k++) {
    // emit from the south port (uniform over the cap area), inward = +z toward the centre direction; the unit sphere
    const cz = -1 + (1 - Math.cos(thetaS)) * rand(), ph = 2 * Math.PI * rand(), sr = Math.sqrt(Math.max(0, 1 - cz * cz));
    let p = [sr * Math.cos(ph), sr * Math.sin(ph), cz], alive = true;
    while (alive) {
      const nrm = [-p[0], -p[1], -p[2]], a0 = Math.abs(nrm[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; let t1 = [nrm[1] * a0[2] - nrm[2] * a0[1], nrm[2] * a0[0] - nrm[0] * a0[2], nrm[0] * a0[1] - nrm[1] * a0[0]]; const l1 = Math.hypot(...t1); t1 = t1.map((x) => x / l1);
      const t2 = [nrm[1] * t1[2] - nrm[2] * t1[1], nrm[2] * t1[0] - nrm[0] * t1[2], nrm[0] * t1[1] - nrm[1] * t1[0]], cc = cosine(rand(), rand());
      const d = [t1[0] * cc[0] + t2[0] * cc[1] + nrm[0] * cc[2], t1[1] * cc[0] + t2[1] * cc[1] + nrm[1] * cc[2], t1[2] * cc[0] + t2[2] * cc[1] + nrm[2] * cc[2]];
      const pd = p[0] * d[0] + p[1] * d[1] + p[2] * d[2], t = -2 * pd;   // chord to the other side of the unit sphere
      p = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]; hits++;
      const ang = Math.acos(Math.max(-1, Math.min(1, p[2])));
      if (ang <= thetaD) { det++; alive = false; } else if (Math.PI - ang <= thetaS) { lost++; alive = false; } else if (rand() >= rho) { absorbed++; alive = false; }
    }
  }
  return { detected: det / n, lost: lost / n, absorbed: absorbed / n, se: Math.sqrt((det / n) * (1 - det / n) / n), meanHits: hits / n };
}
export const sphereClosedForm = ({ rho, thetaS, thetaD }) => { const fs = (1 - Math.cos(thetaS)) / 2, fd = (1 - Math.cos(thetaD)) / 2; return fd / (1 - rho * (1 - fs - fd)); };
