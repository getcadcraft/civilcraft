/* SPDX-License-Identifier: Apache-2.0 */
/**
 * endbars.js: the figures for the bars of the ROUNDED ENDS of a ring with an opening (0.12 DOME.34, lane ring). Host-free; millimetres; plain data.
 *
 * A rounded end is half a small dome: the outer half of the tube's section turned a half turn about the vertical line through the end of the centre line. Its bars follow the
 * same mat as the tube's, offset the same way (a face's hoop and meridian offsets as in rebarfree.js torusBars):
 *   HOOPS   half circles about the end's axis, equal steps of arc along the outer half of the section from the base to the pole; a level whose radius is under one bar spacing
 *           (the pole) is left out: the meridian bars cover it.
 *   MERIDIANS  one bar in each of n0 equal steps of the half turn at the base (n0 = ceil(pi r_base / spacing)); every second one ends where the spacing between neighbours has
 *           fallen under half the typed spacing, the others run to the pole (the tube's own rule, one stage).
 *   STEM    half-cylinder rings (equal steps up the stem) and verticals (equal steps of the half turn), when the dome has a stem wall.
 * endFigures() gives what each face has: the levels, angles and counts. The layout (rebarfree.js) draws exactly these; the count is the sum.
 */
import { offsetCurve } from './geometry.js';

const TAU = 2 * Math.PI;
const arcsOf = (C) => { const a = [0]; for (let i = 1; i < C.length; i++) a.push(a[i - 1] + Math.hypot(C[i].r - C[i - 1].r, C[i].z - C[i - 1].z)); return a; };
const halfOf = (C, arc) => { let k = C.length - 1; while (k > 0 && C[k].s > 0.5 + 1e-9) k--; return { k, L: arc[k] }; };
/** The point at arc x (clamped to the outer half): { r (from the tube's axis), z, s }. */
export function pointAt(C, arc, x, k) {
  const xx = Math.min(Math.max(x, 0), arc[k]); let lo = 0, hi = k;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arc[mid] <= xx) lo = mid; else hi = mid; }
  const w = (xx - arc[lo]) / ((arc[hi] - arc[lo]) || 1);
  return { r: C[lo].r + w * (C[hi].r - C[lo].r), z: C[lo].z + w * (C[hi].z - C[lo].z), s: C[lo].s + w * (C[hi].s - C[lo].s) };
}

/**
 * The bar figures of one face ('o' outer mat, 'i' inner mat, 'm' the one mid mat). d = the resolved design, m = its meridian, sp / dia / cm = bar spacing, size, cover (mm).
 * → { Ch, Cm, ah, am, kh, km (the curves and arcs), hoops: [{ x, r, z, s }], meridians: { n0, ends: [arc each], rb }, stem: { horizontals: [{ z, r }], verticals: { n, r } } | null,
 *     counts { hoops, meridians, stemH, stemV, total } } (all per end).
 */
export function endFigures(d, m, face, sp, dia, cm, NB = 400) {
  const hs = d.stem, tf = d.foam, tb = d.shell + d.thicken, a = d.diameter / 2, A2 = m.A, R0 = m.rcirc;
  const T = (z) => d.shell + d.thicken * (1 - Math.min(1, Math.max(0, z / d.height)));
  const hoopOff = face === 'o' ? () => tf + cm + dia / 2 : face === 'i' ? (z) => tf + T(z) - cm - dia / 2 : (z) => tf + T(z) / 2 - dia / 2;
  const merOff = face === 'o' ? () => tf + cm + 1.5 * dia : face === 'i' ? (z) => tf + T(z) - cm - 1.5 * dia : (z) => tf + T(z) / 2 + dia / 2;
  const curve = (off) => offsetCurve(m, off, NB).map(([r, z], i) => ({ r, z: z + hs, s: i / NB })).filter((q) => q.z >= hs - 1e-9);
  const Ch = curve(hoopOff), Cm = curve(merOff), ah = arcsOf(Ch), am = arcsOf(Cm), { k: kh, L: Lh } = halfOf(Ch, ah), { k: km, L: Lm } = halfOf(Cm, am);
  const hoops = [], nh = Math.max(1, Math.ceil(Lh / sp - 1e-9));
  for (let k = 0; k < nh; k++) { const q = pointAt(Ch, ah, ((k + 0.5) * Lh) / nh, kh), r = q.r - R0; if (r >= sp) hoops.push({ x: ((k + 0.5) * Lh) / nh, r, z: q.z, s: q.s }); }
  const rb = Cm[0].r - R0, n0 = Math.max(2, Math.ceil((Math.PI * rb) / sp - 1e-9)), ends = new Array(n0).fill(Lm);
  let hit = Lm; for (let i = 0; i <= km; i++) if ((Math.PI * (Cm[i].r - R0)) / n0 < sp / 2) { hit = am[i]; break; }
  if (hit < Lm) for (let i = 0; i < n0; i++) if (i % 2 === 1) ends[i] = hit;
  let stem = null;
  if (hs > 0) {
    const tmid = tf + tb / 2, off = (kind) => (face === 'o' ? tf + cm + (kind === 'h' ? dia / 2 : 1.5 * dia) : face === 'i' ? tf + tb - cm - (kind === 'h' ? dia / 2 : 1.5 * dia) : tmid + (kind === 'h' ? -dia / 2 : dia / 2));
    const rH = a - off('h') - R0, rV = a - off('v') - R0, nHz = Math.max(1, Math.ceil(hs / sp - 1e-9));
    stem = { horizontals: Array.from({ length: nHz }, (_, k) => ({ z: ((k + 0.5) * hs) / nHz, r: rH })), verticals: { n: Math.max(2, Math.ceil((Math.PI * rV) / sp - 1e-9)), r: rV } };
  }
  const counts = { hoops: hoops.length, meridians: n0, stemH: stem ? stem.horizontals.length : 0, stemV: stem ? stem.verticals.n : 0 };
  counts.total = counts.hoops + counts.meridians + counts.stemH + counts.stemV;
  void A2; void TAU;
  return { Ch, Cm, ah, am, kh, km, hoops, meridians: { n0, ends, rb }, stem, counts };
}
