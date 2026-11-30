/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ringarch.js — arched (and segmental) heads on the openings of a RING (0.12 DOME.34, second pass). Host-free; millimetres.
 *
 * A ring is built from revolved profiles, and a revolved sector can only be cut by a flat sill and a flat head (build.js makeLayer, partring.js layer). The ring's
 * opening is therefore still cut flat, up to its crown, and this file GIVES BACK, in every layer, what the flat cut took from above the arch: the two spandrels,
 * each one closed triangle mesh. The hole that is left is exactly the arch of openings.js `profile(op)` (the same outline the dome's general builder cuts):
 * a point of the layer at the angle `da` from the opening's middle and the height `z` is removed when  z <= profile.top(rRef sin da)  (regionOf in openings.js).
 *
 * Both walls of a spandrel are radial ruled surfaces: at the angle th the cut runs at the height top(th) through the layer's whole thickness. The two faces of the
 * layer follow its section: at each height z the layer lies between rIn(z) and rOut(z), read off the layer's own profile polygon (`widthAt`).
 *
 * Also here: the frame band (the thickened concrete round an opening, `frameBand`), which follows the arch (the opening's outline pushed out by the band's width,
 * openings.js `outlinePath`), the area an arch gives back from an opening's flat area (`archRelief`) and the half angle an opening spans at a height (`halfAt`, the bar
 * layout's test: a hoop at a height crosses the opening only over that many degrees).
 * The mesh is for drawing and for the IFC file; the volume is integrated (Simpson) from the same two functions, not read from the mesh.
 */
import { profile, outlinePath, outlineValue } from './openings.js';
import { revolvedArea, radiusAt } from './geometry.js';
import { closeMesh } from './openings.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const isArch = (op) => op && (op.headKind === 'arch' || op.headKind === 'segment');
export { isArch };

/** [rIn, rOut] of a layer's closed profile polygon [[r, z]…] at height z (the widest and the narrowest crossing), or null above or below it. */
export function widthAt(prof, z) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < prof.length; i++) {
    const p = prof[i], q = prof[(i + 1) % prof.length];
    if ((p[1] <= z && q[1] > z) || (q[1] <= z && p[1] > z)) { const r = p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]); if (r < lo) lo = r; if (r > hi) hi = r; }
  }
  return hi < lo ? null : [lo, hi];
}
const zRange = (prof) => { let a = Infinity, b = -Infinity; for (const p of prof) { if (p[1] < a) a = p[1]; if (p[1] > b) b = p[1]; } return [a, b]; };

/** The half angle (radians) an opening spans at height z: its own half angle up to the springing of an arch, narrowing over the arch, 0 above its crown. */
export function halfAt(op, z) {
  if (!isArch(op)) return op.half;
  const pr = profile(op);
  if (z <= pr.zs) return op.half;
  const t = Math.sqrt(Math.max(0, pr.R * pr.R - (z - pr.zc) * (z - pr.zc)));
  return Math.asin(clamp(t / op.rRef, 0, 1));
}

/** The top of the arch at the angle th (radians, absolute) for an opening: the height under which the layer is removed. */
function topAtFn(op) {
  const pr = profile(op), c = (op.a0 + op.a1) / 2;
  return (th) => pr.top(op.rRef * Math.sin(Math.min(Math.abs(th - c), Math.PI / 2)));
}

/** Build one closed mesh from a grid of (th, z) columns and the layer's radii: grid[i][j] = [th, z]; r(z) = [rIn, rOut]. */
function gridMesh(grid, rOf) {
  const NI = grid.length, NJ = grid[0].length, P = [], I = [], idx = (face, i, j) => (face * NI + i) * NJ + j;
  for (const face of [0, 1]) for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) {
    const [th, z] = grid[i][j], w = rOf(z) || [0, 0], r = w[face];   // face 0 = the inside (rIn), 1 = the outside (rOut)
    P.push(r * Math.cos(th), r * Math.sin(th), z);
  }
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  for (let i = 0; i + 1 < NI; i++) for (let j = 0; j + 1 < NJ; j++) for (const face of [0, 1]) quad(idx(face, i, j), idx(face, i + 1, j), idx(face, i + 1, j + 1), idx(face, i, j + 1));
  for (let j = 0; j + 1 < NJ; j++) { quad(idx(0, 0, j), idx(1, 0, j), idx(1, 0, j + 1), idx(0, 0, j + 1)); quad(idx(0, NI - 1, j), idx(1, NI - 1, j), idx(1, NI - 1, j + 1), idx(0, NI - 1, j + 1)); }
  for (let i = 0; i + 1 < NI; i++) for (const j of [0, NJ - 1]) quad(idx(0, i, j), idx(1, i, j), idx(1, i + 1, j), idx(0, i + 1, j));
  return closeMesh(P, I);
}
const meshVol = (mm) => {
  const P = mm.positions, I = mm.indices; let v = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  return Math.abs(v);
};

/** The extent of the spandrel in angle: from a0 to thE (where the arch, clipped to the profile's own height, meets the top), the layer's range [zLo, zHi]. null when nothing is left. */
function spandrelSpan(prof, op) {
  const [zmin, zmax] = zRange(prof), c = (op.a0 + op.a1) / 2, top = topAtFn(op), g = Math.min(op.head, zmax), lo = (th) => Math.max(zmin, top(th));
  if (!(g - lo(op.a0) > 1e-6)) return null;
  let thE = c;
  if (!(g - lo(c) > 1e-6)) { let a = op.a0, b = c; for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (g - lo(m) > 1e-6) a = m; else b = m; } thE = a; }
  return { c, top, g, lo, thE, zmin, zmax };
}

/**
 * The two spandrels of one layer over an arched opening: { pieces: [{ mesh, positions, indices }, …], volume (mm³), n }. `prof` = the layer's closed profile
 * [[r, z]…] of the part the opening cuts (the dome's shell band, a foam or membrane band, a stem rectangle); the opening is the placed one of `kept` (a0, a1, half,
 * rRef, sill, head, headKind, rise, width). Nothing for a flat head, or when the profile lies wholly below the arch's springing.
 */
export function archFill(prof, op, ns = 14, nz = 6) {
  if (!isArch(op) || !prof || prof.length < 3) return null;
  const sp = spandrelSpan(prof, op); if (!sp) return null;
  const { c, g, lo, thE, zmin, zmax } = sp, eps = 1e-6, rOf = (z) => widthAt(prof, clamp(z, zmin + eps, zmax - eps));
  const pieces = [];
  for (const sgn of [1, -1]) {
    const grid = [];
    for (let i = 0; i <= ns; i++) {
      const th = sgn > 0 ? op.a0 + ((thE - op.a0) * i) / ns : op.a1 - ((thE - op.a0) * i) / ns, l = lo(sgn > 0 ? th : 2 * c - th), col = [];
      for (let j = 0; j <= nz; j++) col.push([th, l + ((g - l) * j) / nz]);
      grid.push(col);
    }
    const mm = gridMesh(grid, rOf);
    if (mm.indices.length) pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices });
  }
  // the volume: V = 2 x integral over th of the integral over z of (rOut^2 - rIn^2) / 2  (Simpson in th, midpoints in z)
  const NI = 48, NZ = 40, f = (th) => { const l = lo(th), h = (g - l) / NZ; let s = 0; if (!(h > 0)) return 0; for (let j = 0; j < NZ; j++) { const w = rOf(l + (j + 0.5) * h); if (w) s += 0.5 * (w[1] * w[1] - w[0] * w[0]) * h; } return s; };
  let vol = 0; const hh = (thE - op.a0) / NI;
  for (let i = 0; i <= NI; i++) vol += f(op.a0 + i * hh) * (i === 0 || i === NI ? 1 : i % 2 ? 4 : 2);
  vol = (2 * vol * hh) / 3;
  return { pieces, volume: vol, n: pieces.length };
}

/** The surface area (mm²) an arch gives back from the flat opening on a face curve [[r, z]…] (a rising line from the floor): the area of the two spandrels on that face. */
export function archRelief(curve, op) {
  if (!isArch(op)) return 0;
  const pr = profile(op), c = (op.a0 + op.a1) / 2, top = topAtFn(op), g = op.head, zmaxC = curve[curve.length - 1][1], gg = Math.min(g, zmaxC);
  const lo = (th) => Math.max(0, top(th));
  if (!(gg - lo(op.a0) > 1e-6)) return 0;
  let thE = c;
  if (!(gg - lo(c) > 1e-6)) { let a = op.a0, b = c; for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (gg - lo(m) > 1e-6) a = m; else b = m; } thE = a; }
  void pr;
  const seg = (z0, z1) => { if (z1 <= z0) return 0; const out = [[radiusAt(curve, z0), z0]]; for (const p of curve) if (p[1] > z0 && p[1] < z1) out.push(p); out.push([radiusAt(curve, z1), z1]); return revolvedArea(out, 1); };
  const NI = 24, hh = (thE - op.a0) / NI; let s = 0;
  for (let i = 0; i <= NI; i++) s += seg(lo(op.a0 + i * hh), gg) * (i === 0 || i === NI ? 1 : i % 2 ? 4 : 2);
  return (2 * s * hh) / 3;
}

/**
 * The frame band of an opening (0.12 DOME.34): the concrete thickened on the inside face round the opening, from the opening's outline out to `fw` (an arched head: the
 * concentric arc; a flat head: the rectangle). `plain` and `thick` = the closed profile polygons of the layer without and with the extra concrete (the thick one reaches
 * `fe` further in). The band is cut to the layer's own height (a stem wall and the shell meet at the springline): one closed mesh per stretch of the band that lies in the layer.
 * Returns { pieces: [{ mesh, positions, indices }…], volume (mm³) } or null.
 */
export function frameBand(plain, thick, op, fw, ns = 48) {
  if (!(fw > 0) || !plain || !thick || plain.length < 3) return null;
  const pr = profile(op), c = (op.a0 + op.a1) / 2, [zmin, zmax] = zRange(plain), eps = 1e-6;
  const zc = (z) => clamp(z, zmin + eps, zmax - eps);
  const inner = outlinePath(pr, 0, 8, ns).path, outer = outlinePath(pr, fw, 8, ns).path, n = Math.min(inner.length, outer.length);
  if (n < 2) return null;
  const col = (i) => ({ a: inner[i], b: outer[i] });
  const inR = (i) => inner[i][1] >= zmin - 1e-9 && inner[i][1] <= zmax + 1e-9 && outer[i][1] >= zmin - 1e-9 && outer[i][1] <= zmax + 1e-9;
  // runs of columns inside the layer's height; a run ends on an interpolated column at the layer's top or bottom
  const lerp = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
  const runs = []; let cur = null;
  const cross = (i, j) => {   // the column where the path leaves or enters [zmin, zmax] between columns i (inside or out) and j
    const z0 = inner[i][1], z1 = inner[j][1], lim = (z1 > zmax || z0 > zmax) ? zmax : zmin;
    const f = Math.abs(z1 - z0) < 1e-9 ? 0 : clamp((lim - z0) / (z1 - z0), 0, 1);
    return { a: lerp(inner[i], inner[j], f), b: lerp(outer[i], outer[j], f) };
  };
  for (let i = 0; i < n; i++) {
    const ok = inR(i);
    if (ok) { if (!cur) { cur = []; runs.push(cur); if (i > 0) cur.push(cross(i - 1, i)); } cur.push(col(i)); }
    else if (cur) { cur.push(cross(i - 1, i)); cur = null; }
  }
  const pieces = []; let vol = 0;
  for (const run of runs) {
    if (run.length < 2) continue;
    const m = run.length, NJ = 3, P = [], I = [], idx = (face, i, j) => (face * m + i) * NJ + j;
    for (const face of [0, 1]) for (let i = 0; i < m; i++) for (let j = 0; j < NJ; j++) {
      const t = run[i].a[0] + ((run[i].b[0] - run[i].a[0]) * j) / 2, z = clamp(run[i].a[1] + ((run[i].b[1] - run[i].a[1]) * j) / 2, zmin, zmax);
      const th = c + Math.asin(clamp(t / op.rRef, -1, 1)), wp = widthAt(plain, zc(z)) || [0, 0], wt = widthAt(thick, zc(z)) || wp, r = face ? wp[0] : wt[0];   // between the thick inside face and the plain one
      P.push(r * Math.cos(th), r * Math.sin(th), z);
    }
    const quad = (a, b, d, e) => I.push(a, b, d, a, d, e);
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j + 1 < NJ; j++) for (const face of [0, 1]) quad(idx(face, i, j), idx(face, i + 1, j), idx(face, i + 1, j + 1), idx(face, i, j + 1));
    for (let j = 0; j + 1 < NJ; j++) for (const i of [0, m - 1]) quad(idx(0, i, j), idx(1, i, j), idx(1, i, j + 1), idx(0, i, j + 1));
    for (let i = 0; i + 1 < m; i++) for (const j of [0, NJ - 1]) quad(idx(0, i, j), idx(1, i, j), idx(1, i + 1, j), idx(0, i + 1, j));
    const mm = closeMesh(P, I);
    if (!mm.indices.length) continue;
    pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); vol += meshVol(mm);
  }
  return pieces.length ? { pieces, volume: vol } : null;
}

export { outlineValue };
