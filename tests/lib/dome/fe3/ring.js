/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ring.js: the triangle mesh of a RING-SHAPED dome (torus) for the shell analysis (0.12.1 DOME.13, lane fe3-mesh). Host-free, millimetres.
 *
 * The ring's mid-surface is one surface of revolution whose meridian runs from the bottom of the OUTER stem wall, up it to the outer springline, over the half-ellipse
 * arch to the crown circle and down the inner half to the inner springline and down the inner stem wall to its foot: both feet are base nodes (held as `baseFix` says,
 * the ring base with the footing as an edge beam). The meridian's mid-surface is the form offset inward along its normal by foam + t / 2 (t = the true thickness at that height),
 * exactly as geometry.js `shellNodes` does for the axisymmetric solver, so the two agree on the surface they analyse. The openings (outer face only, flat head, radial sides: the
 * builder's own `placeOpenings`) are cut with surface.js `walk` on the (angle, meridian length) grid; rows are graded fine at both feet and round each opening, columns are even in
 * angle plus extra columns across each opening. Returns the same record as mesh.js `meshDome` so that everything after the mesh (loads, supports, solution, results) is the
 * same code: { N, M, X, XF, T, th, thN, kind, opening, unit, part, uv, rep, base, bedges, info, used, stats, units, kept, problems, h0, hmax, detail, ring }.
 */
import { TAU } from '../surface.js';
import { gridMesh } from './gridmesh.js';
import { meridian, thicknessAt } from '../geometry.js';
import { placeOpenings } from '../build.js';
import { KIND, OPENING_REFINE } from './mesh.js';
import { profile } from '../openings.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * The cut of an opening as a signed number at a point of the ring's surface: negative inside the opening, positive outside, zero on its edge (da = the angle from the opening's centre, absolute,
 * z = the height). A flat-headed opening gives the old figure bit for bit; an ARCHED or segmental head (the ring lane's `headKind`, ringarch.js) follows its own curve (openings.js profile), so the
 * shell mesh has the head the design has, not the flat one the arch's spandrels would fill (DOME.33 second pass, item 6).
 */
export function openVal(o, da, z, extra = 0) {
  if (o.headKind === 'arch' || o.headKind === 'segment') {
    if (!o.pr) Object.defineProperty(o, 'pr', { value: profile({ width: o.width, sill: o.sill > 0 ? o.sill : 0, head: o.head, headKind: o.headKind, rise: o.rise }), enumerable: false });
    return o.pr.dist(da * o.rRef, z) - extra;
  }
  return Math.max((da - o.half) * o.rRef - extra, (o.sill > 0 ? o.sill : -1e6) - z, z - o.head);
}
const springRow = (o) => (o.headKind === 'arch' || o.headKind === 'segment' ? o.head - (o.rise > 0 ? Math.min(o.rise, o.width / 2) : (o.headKind === 'arch' ? o.width / 2 : o.width / 4)) : null);
export { springRow };

/** The dense table of the ring's mid-surface meridian: { L (arc length), r, z, nr, nz (outward normal), t, off, part (0 stem, 1 arch), side (-1 outer, +1 inner), n, Ltot, iCrown (index of the crown) }. */
export function ringProfile(d, NT = 1200) {
  const m = meridian(d), a = d.diameter / 2, A = m.A, ai = a - 2 * A, hs = d.stem, tb = d.shell + d.thicken, tf = d.foam;
  const pts = [];
  const nS = hs > 0 ? Math.max(8, Math.ceil(NT / 12)) : 0;
  if (hs > 0) for (let i = 0; i < nS; i++) pts.push({ r: a - tf - tb / 2, z: (hs * i) / nS, nr: 1, nz: 0, t: tb, off: tf + tb / 2, part: 0, side: -1 });
  const nA = NT;
  for (let i = 0; i <= nA; i++) {
    const s = i / nA, p = m.point(s), t = thicknessAt(d, p.z), off = tf + t / 2;
    pts.push({ r: p.r - off * p.nr, z: p.z - off * p.nz + hs, nr: p.nr, nz: p.nz, t, off, part: 1, side: s < 0.5 ? -1 : 1, crown: i === nA / 2 });
  }
  if (hs > 0) for (let i = nS - 1; i >= 0; i--) pts.push({ r: ai + tf + tb / 2, z: (hs * i) / nS, nr: -1, nz: 0, t: tb, off: tf + tb / 2, part: 0, side: 1 });
  let iCrown = pts.findIndex((p) => p.crown);
  pts[0].L = 0;
  for (let i = 1; i < pts.length; i++) pts[i].L = pts[i - 1].L + Math.hypot(pts[i].r - pts[i - 1].r, pts[i].z - pts[i - 1].z);
  return { pts, Ltot: pts[pts.length - 1].L, iCrown, LCrown: pts[iCrown].L, m, a, A, ai, hs, rcirc: m.rcirc };
}

/** Point of the profile at the arc length L: { r, z, nr, nz, t, off, i (the segment) }. */
export function profileAt(P, L) {
  const pts = P.pts; let lo = 0, hi = pts.length - 1;
  if (L <= 0) lo = 0, hi = 1; else if (L >= P.Ltot) lo = hi - 1; else while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid].L <= L) lo = mid; else hi = mid; }
  const A = pts[lo], B = pts[hi], w = clamp((L - A.L) / (B.L - A.L || 1), 0, 1);
  let nr = A.nr + w * (B.nr - A.nr), nz = A.nz + w * (B.nz - A.nz); const nl = Math.hypot(nr, nz) || 1; nr /= nl; nz /= nl;
  return { r: A.r + w * (B.r - A.r), z: A.z + w * (B.z - A.z), nr, nz, t: A.t + w * (B.t - A.t), off: A.off + w * (B.off - A.off), i: lo };
}

/** The mesh of a ring. opt: { detail (factor or 'coarse' | 'normal' | 'fine'), maxNodes }. */
export function ringMesh(d, opt = {}) {
  const DET = { coarse: 1.8, normal: 1, fine: 0.6 };
  const f0 = DET[opt.detail] || (Number.isFinite(opt.detail) ? opt.detail : 1), cap = opt.maxNodes || (f0 <= 0.5 ? 12000 : f0 <= 0.8 ? 8000 : f0 <= 1.2 ? 5500 : 2600);
  let f = f0, m = null;
  for (let pass = 0; pass < 4; pass++) { m = ringOnce(d, { ...opt, detail: f }); if (m.N <= cap) break; f *= Math.sqrt(m.N / cap) * 1.04; }
  m.capped = f > f0 * 1.001; m.requested = f0; m.cap = cap;
  return m;
}

function ringOnce(d, opt) {
  const f = Number.isFinite(opt.detail) ? opt.detail : 1, P = ringProfile(d), pts = P.pts, Ltot = P.Ltot, problems = [];
  const { kept, problems: pp } = placeOpenings(d, P.m); problems.push(...pp);
  const tb0 = d.shell + d.thicken, tbm = d.shell + d.thicken / 2, Rc = Math.max(300, Math.min(P.A, d.height)), lb = Math.sqrt(Rc * tbm);
  const h0 = clamp(0.2 * lb * f, 30, 1500), hmax = clamp(0.55 * lb * f, 80, 4000), grow = 0.15;
  // where on the profile (arc length) a height z is, on the outer half (the arch part is monotone in z up to the crown)
  const outerPts = pts.slice(0, P.iCrown + 1), LofZ = (z) => { if (z <= outerPts[0].z) return 0; for (let i = 1; i < outerPts.length; i++) if (z <= outerPts[i].z) { const A = outerPts[i - 1], B = outerPts[i]; return A.L + ((z - A.z) / (B.z - A.z || 1)) * (B.L - A.L); } return P.LCrown; };
  const ref = opt.openingRefine > 0 ? opt.openingRefine : OPENING_REFINE;
  const feats = [[0, 0, h0], [Ltot, Ltot, h0]], rowExtra = [];
  for (const o of kept) {
    const ho = Math.max(h0 / ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ref);
    feats.push([LofZ(Math.max(0, o.sill) - ho), LofZ(o.head + ho), Math.max(h0, ho)]);
    for (const z of [o.sill > 0 ? o.sill : null, o.head, springRow(o)]) if (z !== null && z !== undefined) rowExtra.push(LofZ(z) / Ltot);
  }
  const size = (L) => { let h = hmax; for (const [a, b, hh] of feats) { const dist = L < a ? a - L : L > b ? L - b : 0; h = Math.min(h, hh + grow * dist); } return h; };
  const Ls = [0]; { let L = 0; while (L < Ltot - 1e-9) { let nx = L + size(L); if (Ltot - nx < 0.5 * size(L)) nx = Ltot; Ls.push(Math.min(nx, Ltot)); L = nx; } }
  let rows = Ls.map((L) => L / Ltot).concat(rowExtra).sort((p, q) => p - q);
  rows = rows.filter((v, k) => k === 0 || v - rows[k - 1] > 1e-6); rows[0] = 0; rows[rows.length - 1] = 1;
  // columns: even in angle, plus across each opening
  const rMean = P.rcirc, nu = clamp(Math.ceil((TAU * rMean) / hmax), 48, 480), extraU = [];
  for (const o of kept) {
    const ho = Math.max(h0 / ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ref), c = (o.a0 + o.a1) / 2, nk = clamp(Math.ceil(o.width / ho), 6, 48);
    const colAt = (t) => { let ang = c + Math.asin(clamp(t / o.rRef, -1, 1)); ang = ((ang % TAU) + TAU) % TAU; extraU.push(ang / TAU); };
    for (let k = 0; k <= nk; k++) colAt(-o.width / 2 + (o.width * k) / nk);
    for (const mm of [0.25, 0.6, 1.2, 2.4]) if (mm * o.width / 2 < 0.9 * o.rRef) { colAt((o.width / 2) * (1 + mm)); colAt(-(o.width / 2) * (1 + mm)); }
  }
  const nodesU = Array.from({ length: nu }, (_, i) => i / nu).concat(extraU).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-7).concat([1]);
  const tmp = { };
  const at = (v) => profileAt(P, v * Ltot);
  const region = (u, v) => {
    if (!kept.length) return 1;
    let g = Infinity; const p = at(v);
    if (v * Ltot > P.LCrown) return 1;
    const th = u * TAU;
    for (const o of kept) {
      let da = th - (o.a0 + o.a1) / 2; da = Math.abs(da - TAU * Math.round(da / TAU));
      const val = openVal(o, da, p.z, 1e-5);
      if (val < g) g = val;
    }
    return g;
  };
  void tmp;
  const regionIdx = (u, v) => { let best = 0, bg = Infinity; const p = at(v), th = u * TAU; kept.forEach((o, k) => { let da = th - (o.a0 + o.a1) / 2; da = Math.abs(da - TAU * Math.round(da / TAU)); const val = openVal(o, da, p.z); if (val < bg) { bg = val; best = k; } }); return best; };
  const posOf = (u, v) => { const p = at(v), a = u * TAU; return [p.r * Math.cos(a), p.r * Math.sin(a), p.z]; };
  const G = gridMesh(nodesU, rows, kept.length ? region : null, posOf);
  const N = G.n, X = Array.from(G.pos), XF = [], thN = [], kind = [], opening = [], uv = [], partN = [], T = Array.from(G.tris), iArch = pts.findIndex((q) => q.part === 1);
  for (let m = 0; m < N; m++) {
    const u = G.u[m], v = G.v[m], p = at(v), c = Math.cos(u * TAU), s = Math.sin(u * TAU);
    XF.push((p.r + p.off * p.nr) * c, (p.r + p.off * p.nr) * s, p.z + p.off * p.nz); thN.push(p.t); uv.push(u, v); partN.push(p.i < iArch ? 0 : 1);
    let k = KIND.interior, op = -1;
    if (Math.abs(v) < 1e-12 || Math.abs(v - 1) < 1e-12) k = KIND.base; else if (G.anyCut[m]) { k = KIND.opening; op = regionIdx(u, v); }
    kind.push(k); opening.push(op);
  }
  const Xa = Float64Array.from(X), XFa = Float64Array.from(XF), Ta = Int32Array.from(T);
  let flipped = 0;
  for (let e = 0; e < Ta.length / 3; e++) {
    const a = Ta[3 * e], b = Ta[3 * e + 1], c = Ta[3 * e + 2];
    const ux = Xa[3 * b] - Xa[3 * a], uy = Xa[3 * b + 1] - Xa[3 * a + 1], uz = Xa[3 * b + 2] - Xa[3 * a + 2], vx = Xa[3 * c] - Xa[3 * a], vy = Xa[3 * c + 1] - Xa[3 * a + 1], vz = Xa[3 * c + 2] - Xa[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ox = XFa[3 * a] + XFa[3 * b] + XFa[3 * c] - Xa[3 * a] - Xa[3 * b] - Xa[3 * c], oy = XFa[3 * a + 1] + XFa[3 * b + 1] + XFa[3 * c + 1] - Xa[3 * a + 1] - Xa[3 * b + 1] - Xa[3 * c + 1], oz = XFa[3 * a + 2] + XFa[3 * b + 2] + XFa[3 * c + 2] - Xa[3 * a + 2] - Xa[3 * b + 2] - Xa[3 * c + 2];
    if (nx * ox + ny * oy + nz * oz < 0) { Ta[3 * e + 1] = c; Ta[3 * e + 2] = b; flipped++; }
  }
  const ek = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a), em = new Map();
  for (let e = 0; e < Ta.length / 3; e++) for (let k = 0; k < 3; k++) { const a = Ta[3 * e + k], b = Ta[3 * e + (k + 1) % 3], key = ek(a, b), h = em.get(key); if (h) h.n++; else em.set(key, { a, b, e, n: 1 }); }
  const bedges = []; let nonMan = 0; for (const h of em.values()) { if (h.n === 1) bedges.push({ a: h.a, b: h.b, e: h.e }); else if (h.n > 2) nonMan++; }
  const thF = new Float64Array(Ta.length / 3), info = new Int32Array(Ta.length / 3), used = new Uint8Array(N);
  let minAng = Math.PI, thin = 0;
  for (let e = 0; e < Ta.length / 3; e++) {
    const ids = [Ta[3 * e], Ta[3 * e + 1], Ta[3 * e + 2]]; thF[e] = (thN[ids[0]] + thN[ids[1]] + thN[ids[2]]) / 3; info[e] = partN[ids[0]]; for (const i of ids) used[i] = 1;
    const len = [0, 1, 2].map((k) => { const a = ids[k], b = ids[(k + 1) % 3]; return Math.hypot(Xa[3 * a] - Xa[3 * b], Xa[3 * a + 1] - Xa[3 * b + 1], Xa[3 * a + 2] - Xa[3 * b + 2]); });
    let mm = Math.PI; for (let k = 0; k < 3; k++) { const a = len[k], b = len[(k + 1) % 3], c = len[(k + 2) % 3]; const ang = Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b || 1), -1, 1)); if (ang < mm) mm = ang; }
    if (mm < minAng) minAng = mm; if (mm < 0.1745) thin++;
  }
  const base = []; for (let n = 0; n < N; n++) if (kind[n] === KIND.base) base.push(n);
  const unit = { kind: 'torus', cx: 0, cy: 0, a: P.a, b: P.a, S: 0, H: d.height + d.stem, hs: d.stem, mirrorU: () => null };
  return {
    N, M: Ta.length / 3, X: Xa, XF: XFa, T: Ta, th: thF, thN: Float64Array.from(thN), kind: Uint8Array.from(kind), opening: Int32Array.from(opening), unit: new Int32Array(N), part: Uint8Array.from(partN), uv: Float64Array.from(uv),
    rep: new Array(N).fill(null), base, bedges, info, used, units: [unit], kept, problems, h0, hmax, detail: f, ring: { P, rcirc: P.rcirc, hs: d.stem, A: P.A, a: P.a, ai: P.ai },
    stats: { nodes: N, facets: Ta.length / 3, minAngleDeg: (minAng * 180) / Math.PI, thinFacets: thin, flipped, ties: { junction: 0, seam: 0, free: 0, merged: 0 }, nonManifold: nonMan, parts: [{ part: 'ring', nodes: N, rows: rows.length, cols: nodesU.length - 1 }] },
  };
}
