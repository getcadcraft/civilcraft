/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d-design.js: the 3D view's "Proposed surface" and "Existing ground clipped" (FX.1021, 0.15). No DOM, no three.js (bin/test-civilcraft-site3d-design.mjs).
 *
 * Both are cut out of the two surfaces the view already has, by one rule: a triangle's middle point is compared with the other surface
 * at the same plan place. Where the proposed surface (the graded surface: existing ground with the pads, corridors and feature lines
 * merged in) is higher or lower than the existing ground by more than `tol`, or there is no existing ground, the design lies there.
 *
 *   designSplit(eg, fg, { tol }) → { proposed: Surface | null, clipped: Surface | null, nProposed, nClipped, nKept }
 *       proposed = the triangles of fg where the design differs from the ground (the whole proposed surface, alone)
 *       clipped  = the triangles of eg that the design does not replace (the existing ground with holes where the design lies)
 *       null for either when it would have no triangle; `ok: false, why` when a surface is missing or too large to cut here
 *
 * A triangle is kept or dropped whole, so the edge of a hole is as fine as the triangles there; no new points are made and no height is changed.
 */
import { Surface } from './tin.js';

export const DESIGN_MAX_TRIANGLES = 300000;
export const DESIGN_TOL = 0.005;   // project units: a difference smaller than this is the same ground

function pick(s, keep) {
  const out = [];
  for (let t = 0; t < s.tris.length; t += 3) if (keep[t / 3]) out.push(s.tris[t], s.tris[t + 1], s.tris[t + 2]);
  if (!out.length) return null;
  const r = new Surface(s.X, s.Y, s.Z, s.tris.constructor.from(out), s.ox, s.oy);
  return r;
}

/** For each triangle of `a`: does the surface `b` differ from it at its middle? (true also where b has no ground there when `missing` is true) */
function differs(a, b, tol, missing) {
  const { X, Y, Z, tris } = a, n = tris.length / 3, out = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const i = tris[3 * t], j = tris[3 * t + 1], k = tris[3 * t + 2];
    const cx = (X[i] + X[j] + X[k]) / 3, cy = (Y[i] + Y[j] + Y[k]) / 3, cz = (Z[i] + Z[j] + Z[k]) / 3;
    const z = b.elevationAt(cx + a.ox, cy + a.oy, 1e-6);
    out[t] = Number.isFinite(z) ? (Math.abs(z - cz) > tol ? 1 : 0) : (missing ? 1 : 0);
  }
  return out;
}

export function designSplit(eg, fg, { tol = DESIGN_TOL } = {}) {
  if (!eg || !fg) return { ok: false, why: 'nosurface' };
  if ((eg.tris.length + fg.tris.length) / 3 > DESIGN_MAX_TRIANGLES) return { ok: false, why: 'large' };
  const designed = differs(fg, eg, tol, true);          // fg triangles where the design differs from, or lies outside, the ground
  const replaced = differs(eg, fg, tol, false);         // eg triangles under the design
  const keepEg = replaced.map((v) => (v ? 0 : 1));
  const proposed = pick(fg, designed), clipped = pick(eg, keepEg);
  const count = (a) => a.reduce((s, v) => s + v, 0);
  return { ok: true, proposed, clipped, nProposed: count(designed), nClipped: eg.tris.length / 3 - count(keepEg), nKept: count(keepEg) };
}
