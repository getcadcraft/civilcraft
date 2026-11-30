/* SPDX-License-Identifier: Apache-2.0 */
/**
 * barfield.js: the reinforcing bars of the DRAWN bar layout (rebar.js / rebarfree.js pieces) as a smeared field on the shell analysis mesh (0.12.1 DOME.33, second pass, 2026-11-29). Host-free, plain loops.
 *
 * WHY. The cracking run (cracked.js) used ONE size and ONE spacing for the whole shell, two orthogonal mats. The layout the person sees (hoops and meridians with their own spacing, meridians thinned
 * out toward the crown, trim bars round the openings, the stem's verticals and horizontals, a different bar size where the schedule says so, one mat or two) is the one the shell has: here each facet
 * gets the steel that actually lies in it.
 *
 * HOW. Every bar piece of a shell mat (hoops, meridians, crown ring, trim, stem, end-wall mats; never the ring beam's bars, ties or dowels) is cut into sub-segments no longer than half a facet; each
 * sub-segment goes to the facet nearest its middle (the point-to-triangle distance, within three quarters of the shell thickness plus a bar size) and adds its steel volume A_bar x length to
 * that facet's sum, with its direction (c, s) in the facet's own axes and its height y across the thickness (read from the bar's own position: + toward the INSIDE face, which is the side a
 * plus moment stretches in this solver; hoops and meridians of one mat lie a bar size apart, so every mat gets its own y per facet). Per facet and per face letter (o outer, i inner, m the one
 * mid mat) the result is a LAYER { y, Cb } with  Cb = sum (A_bar l / facet area) v v'  (3 x 3, row-major, v = (c^2, s^2, c s)): steel area per mm of width, and the steel's stiffness is E_s Cb. For a crack
 * with its normal at angle th the bars' axial area across the crack is  q' Cb q  with q = (cos^2 th, sin^2 th, 2 cos th sin th), along the crack the same with (sin^2, cos^2, -2 cos sin) (the
 * fourth power of the cosine of each bar family's angle to the crack, summed over every bar in the facet). A bar that lands on no facet (a bar in a part the mesh does not have) is counted
 * and reported (`matched`), never dropped silently.
 * NOT DONE: the bars' own bend stiffness, lap and hook zones carry no extra steel (the schedule's laps are not in the field), a bar piece is taken as a straight steel line segment by segment.
 */
const SHELL_SETS = new Set(['hoops', 'meridians', 'crown', 'trim', 'stem', 'wall']);

/** Distance from point p to the triangle (a, b, c) (Ericson, Real-Time Collision Detection 5.1.5). */
function triDist(p, a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], d1 = dot(ab, ap), d2 = dot(ac, ap);
  const res = (q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  if (d1 <= 0 && d2 <= 0) return res(a);
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]], d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return res(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return res([a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]); }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return res(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return res([a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return res([b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]); }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return res([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
}

/**
 * The bars of the layout as layers per facet. pieces = rebar().pieces (each { set, face, dia, path: () => [[x, y, z]…] }), mesh, geo (loads.js geometry: area, nrm, cen), sys (facets with fr.e1, e2, e3).
 * → { layers: Array(M) of null | [{ face, y (mm, + toward the inside face), Cb (9) }], stats: { pieces, bars (counted), length (mm of shell-mat bars), matched (mm), share, facets (with bars), sets: { set: mm } } }.
 */
export function barField(pieces, mesh, geo, sys) {
  const M = mesh.M, X = mesh.X, T = mesh.T, cen = geo.cen, nrm = geo.nrm;
  let hsum = 0; for (let e = 0; e < M; e++) hsum += Math.sqrt(2 * geo.area[e]);
  const h = hsum / Math.max(1, M), cell = 1.6 * h, grid = new Map();
  const key = (x, y, z) => Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
  for (let e = 0; e < M; e++) { const k = key(cen[3 * e], cen[3 * e + 1], cen[3 * e + 2]); let l = grid.get(k); if (!l) { l = []; grid.set(k, l); } l.push(e); }
  // the facets round each node, so a bar's next sample is looked for beside the last one first (a bar runs on over neighbouring facets)
  const around = new Map();
  for (let e = 0; e < M; e++) for (let k = 0; k < 3; k++) { const n = T[3 * e + k]; let l = around.get(n); if (!l) { l = []; around.set(n, l); } l.push(e); }
  const acc = new Array(M).fill(null), stats = { pieces: 0, bars: 0, length: 0, matched: 0, share: 0, facets: 0, sets: {} };
  const P = (n) => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
  const faceIdx = { o: 0, i: 1, m: 2 };
  for (let pi = 0; pi < pieces.length; pi++) {
    const pc = pieces[pi]; if (!SHELL_SETS.has(pc.set) || !(pc.dia > 0)) continue;
    const path = pc.path(); if (!path || path.length < 2) continue;
    const A = (Math.PI * pc.dia * pc.dia) / 4, fi = faceIdx[pc.face] === undefined ? 2 : faceIdx[pc.face];
    stats.pieces++; let last = -1;
    const a0p = path[0], a1p = path[path.length - 1], open = a0p[0] !== a1p[0] || a0p[1] !== a1p[1] || a0p[2] !== a1p[2], m = path.length - 1 + (pc.closed && open ? 1 : 0);   // a closed path may or may not repeat its first point
    for (let s = 0; s < m; s++) {
      const p0 = path[s], p1 = path[(s + 1) % path.length], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); if (!(L > 1e-9)) continue;
      const nsub = Math.max(1, Math.ceil(L / (0.12 * h))),   // fine samples: a bar's length is shared between the facets it crosses to about a tenth of a facet
        dx = (p1[0] - p0[0]) / L, dy = (p1[1] - p0[1]) / L, dz = (p1[2] - p0[2]) / L, ls = L / nsub;
      stats.length += L; stats.sets[pc.set] = (stats.sets[pc.set] || 0) + L;
      for (let q = 0; q < nsub; q++) {
        const f = (q + 0.5) / nsub, pt = [p0[0] + f * (p1[0] - p0[0]), p0[1] + f * (p1[1] - p0[1]), p0[2] + f * (p1[2] - p0[2])];
        const cx = Math.floor(pt[0] / cell), cy = Math.floor(pt[1] / cell), cz = Math.floor(pt[2] / cell);
        let best = -1, bd = Infinity;
        if (last >= 0) {   // beside the last facet first: accepted when the point lies over a facet (its projection inside), as nearly every sample does
          for (let k = 0; k < 3; k++) { const l2 = around.get(T[3 * last + k]); for (let j = 0; j < l2.length; j++) { const e = l2[j], A0 = P(T[3 * e]), d = triDist(pt, A0, P(T[3 * e + 1]), P(T[3 * e + 2])); if (d < bd) { bd = d; best = e; } } }
          const A1 = P(T[3 * best]), pd = Math.abs((pt[0] - A1[0]) * nrm[3 * best] + (pt[1] - A1[1]) * nrm[3 * best + 1] + (pt[2] - A1[2]) * nrm[3 * best + 2]);
          if (bd - pd > 1e-6 * Math.max(1, bd)) { best = -1; bd = Infinity; }
        }
        if (best < 0) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          const l = grid.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)); if (!l) continue;
          for (let k = 0; k < l.length; k++) { const e = l[k], d = triDist(pt, P(T[3 * e]), P(T[3 * e + 1]), P(T[3 * e + 2])); if (d < bd) { bd = d; best = e; } }
        }
        if (best < 0 || bd > 0.75 * mesh.th[best] + pc.dia) { continue; }
        last = best;
        const fr = sys.facets[best].fr, c1 = dx * fr.e1[0] + dy * fr.e1[1] + dz * fr.e1[2], s1 = dx * fr.e2[0] + dy * fr.e2[1] + dz * fr.e2[2], nn = Math.hypot(c1, s1);
        if (!(nn > 1e-6)) continue;   // a bar standing across the facet (a dowel's leg): not shell steel
        const cc = c1 / nn, ss = s1 / nn, a0 = P(T[3 * best]), sd = (pt[0] - a0[0]) * nrm[3 * best] + (pt[1] - a0[1]) * nrm[3 * best + 1] + (pt[2] - a0[2]) * nrm[3 * best + 2];
        const w = A * ls, rec = acc[best] || (acc[best] = [null, null, null]), l = rec[fi] || (rec[fi] = { w: 0, wy: 0, S: new Float64Array(6) });
        l.w += w; l.wy += w * -sd;   // + toward the inside: the outward normal's opposite
        const v0 = cc * cc, v1 = ss * ss, v2 = cc * ss;
        l.S[0] += w * v0 * v0; l.S[1] += w * v0 * v1; l.S[2] += w * v0 * v2; l.S[3] += w * v1 * v1; l.S[4] += w * v1 * v2; l.S[5] += w * v2 * v2;
        stats.matched += ls;
      }
    }
  }
  const layers = new Array(M).fill(null);
  for (let e = 0; e < M; e++) {
    const rec = acc[e]; if (!rec) continue; const out = [], area = geo.area[e];
    for (let fi = 0; fi < 3; fi++) {
      const l = rec[fi]; if (!l || !(l.w > 0)) continue;
      const S = l.S, k = 1 / area;
      out.push({ face: 'oim'[fi], y: l.wy / l.w, Cb: [S[0] * k, S[1] * k, S[2] * k, S[1] * k, S[3] * k, S[4] * k, S[2] * k, S[4] * k, S[5] * k] });
    }
    if (out.length) { layers[e] = out; stats.facets++; }
  }
  stats.share = stats.length > 0 ? stats.matched / stats.length : 0;
  return { layers, stats };
}

/** q' Cb q for a 3-vector q and a 9-array Cb (row-major). */
export const quad = (q, Cb) => q[0] * (Cb[0] * q[0] + Cb[1] * q[1] + Cb[2] * q[2]) + q[1] * (Cb[3] * q[0] + Cb[4] * q[1] + Cb[5] * q[2]) + q[2] * (Cb[6] * q[0] + Cb[7] * q[1] + Cb[8] * q[2]);

/**
 * The bars of one facet seen from a crack at angle th (the crack's normal from the facet's x axis): per direction the layers [{ y, A }] for the cracked section (A = steel area per mm across the crack
 * (n) or along it (t)), the sum of the areas, and the layers' total stiffness / E_s as a 9-array in the facet's axes (what the cracked material adds to its membrane matrix).
 */
export function barsAtCrack(layers, th) {
  const c = Math.cos(th), s = Math.sin(th), qn = [c * c, s * s, 2 * c * s], qt = [s * s, c * c, -2 * c * s], n = [], t = [], tot = new Array(9).fill(0);
  let an = 0, at = 0;
  if (layers) for (const l of layers) {
    const a = quad(qn, l.Cb), b = quad(qt, l.Cb);
    n.push({ y: l.y, A: a }); t.push({ y: l.y, A: b }); an += a; at += b;
    for (let i = 0; i < 9; i++) tot[i] += l.Cb[i];
  }
  return { n, t, an, at, total: tot };
}
