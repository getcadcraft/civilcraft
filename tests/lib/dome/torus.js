/* SPDX-License-Identifier: Apache-2.0 */
/**
 * torus.js — the membrane forces of a ring-shaped dome (0.12 DOME.7, lane shapes-rev). Host-free; kN, m.
 *
 * The meridian is half an ellipse of half-width A and rise H on the circle of radius R0 = a − A (geometry.js). Membrane theory of a shell of
 * revolution under loads that are the same all the way round, as in membrane.js (Timoshenko and Woinowsky-Krieger, Theory of Plates and Shells,
 * shells of revolution; the toroidal shell article; Flügge, Stresses in Shells): at a parallel with the normal at the angle φ from the axis, radius r,
 * principal radii r1 (along the meridian) and r2 = r / sin φ (the normal's length to the axis; negative on the inner half where the normal leans toward the
 * axis),   N_φ / r1 + N_θ / r2 = −Z   (Z = the load pressing inward along the normal).
 * A torus has no crown on the axis. The meridian's tangent is horizontal at the crown circle (radius R0) and nowhere else, so the meridional force
 * there has NO vertical part, and each half of the tube carries the vertical load between it and the crown circle:
 *     N_φ = −W / (2π r |sin φ|)        W = every vertical load between the parallel and the crown circle (on that half)
 * W = the shell's own weight on that half, plus snow p π |r² − R0²| on the plan area between them. At the crown circle itself (sin φ = 0) the same formula
 * is 0 / 0; its limit is N_φ = −Z r1 (horizontal) and it is the same from both halves, so the two halves meet with equal force. N_θ then follows from the
 * normal equation. The hoop N_θ at the crown is taken from the first parallel off it.
 * Each half carries its own load to its own footing: the outer ring and the inner ring: vertical load per metre = W_total / (2π r). The half ellipse is
 * upright at the springline, so there is no horizontal thrust there and no ring tension in the footings (the figures say so, they are not assumed).
 *
 * Check (the tests): a circular tube (A = H = a_t) under an internal pressure p, with the pressure's vertical part p π |r² − R0²| as W, gives
 *    N_θ = p a_t / 2 everywhere,   N_φ = (p a_t / 2) (2R0 + a_t cos u) / (R0 + a_t cos u),   u = the parametric angle of the point on the tube,
 * the closed form of the pressurised torus (T&WK; Flügge): `pressureTorus()` below runs this very solver with that load. And equilibrium: the two
 * footings carry exactly the load put on the ring.
 *
 * NOT covered by MEMBRANE figures for a torus: wind, earthquake and uneven snow. A parallel does not cut a ring free (the load divides between the outer and the inner
 * footing, and statics alone cannot say how), so the ring's figures for those cases come from the shell solution (harmonic.js, both footings held) and nowhere else. Where
 * membrane theory is valid, on the outer half away from the crown circle, the shell solution agrees with statics given its own footing reaction (the tests check it).
 * Bending under own weight and snow is in bending.js (the shell solver), under wind, earthquake and uneven snow in harmonic.js.
 *
 * BUCKLING (0.12 DOME.11), a local figure. The classical pressure at which a perfect, elastic, thin shell of double curvature buckles, p_cr = 2 E t² / (√(3 (1 − ν²)) r1 r2),
 * with r1 and r2 the principal radii of curvature at the point (Zoelly 1915 for the sphere r1 = r2 = R; for a shell of revolution with two radii of the same sign this is the
 * form Timoshenko and Gere, Theory of Elastic Stability, and Flügge, Stresses in Shells, give, and membrane.js uses it for the round dome). It is given:
 *   - on the OUTER half only. On the inner half r2 is negative (the surface is saddle shaped, anticlastic): the formula is for radii of the same sign and gives no figure there;
 *   - only where the hoop radius is within TORUS_RADII_LIMIT times the meridian radius (r2 <= 4 r1). Toward the crown circle r2 grows without limit (the tube is curved one
 *     way there, like a barrel vault) and the formula falls to nothing that means anything. The limit is OURS, to keep the formula where the surface is curved both ways;
 *     it is not from any standard or textbook, and the panel says so;
 *   - against Z, the load pressing inward along the normal there (own weight q cos φ, snow p cos² φ).
 * The governing point is the one with the smallest p_cr / Z among those. It is a local figure for a perfect shell: real concrete shells buckle far below it (imperfections,
 * creep, cracking), the reduction is the person's, typed (`knockdown`).
 */
import { thicknessAt } from './geometry.js';
import { G } from './membrane.js';

/** Where the classical double-curvature formula is kept for a ring: the hoop radius at most this many times the meridian radius. Ours, not from a standard. */
export const TORUS_RADII_LIMIT = 4;

/** The two forces at a parallel (kN/m): W = the vertical load between it and the crown circle (kN), Z = the load pressing inward along the normal (kPa). */
export function parallelForces(k, W, Z) {
  const nPhi = -W / (2 * Math.PI * k.r * k.sin);
  return { nPhi, nTheta: Number.isFinite(k.r2) ? -k.r2 * (Z + nPhi / k.r1) : 0 };
}

/** The points of one half of the tube from the crown circle (s = 0.5) down to its springline, and down its stem wall. side: +1 outer, −1 inner. */
function halfPoints(d, m, side, steps) {
  const gamma = (d.density * G) / 1000, hs = d.stem, tb = d.shell + d.thicken, tf = d.foam, pts = [];
  const rStem = side > 0 ? (d.diameter / 2 - tf - tb / 2) / 1000 : (d.diameter / 2 - 2 * m.A + tf + tb / 2) / 1000;
  for (let i = 0; i <= steps; i++) {
    const s = 0.5 + (side > 0 ? -0.5 : 0.5) * (i / steps), p = m.point(s), t = thicknessAt(d, p.z), off = tf + t / 2;
    pts.push({ part: 'dome', phi: p.phi, sin: Math.abs(p.nr), nr: p.nr, cos: p.nz, r: (p.r - off * p.nr) / 1000, z: (p.z - off * p.nz + hs) / 1000, zf: p.z, rf: p.r / 1000,
      r1: (p.r1 - off) / 1000, r2: Number.isFinite(p.r2) ? (p.r2 - off) / 1000 : Infinity, t, q: gamma * (t / 1000) + d.finishLoad });
  }
  const domeEnd = pts.length - 1;
  if (hs > 0) {
    const n = Math.max(8, Math.ceil(hs / 25));
    for (let i = 1; i <= n; i++) pts.push({ part: 'stem', phi: (side * Math.PI) / 2, sin: 1, nr: side, cos: 0, r: rStem, z: (hs * (1 - i / n)) / 1000, zf: 0, rf: pts[domeEnd].rf, r1: Infinity, r2: side * rStem, t: tb, q: gamma * (tb / 1000) + d.finishLoad });
  }
  return { pts, domeEnd };
}

/**
 * Membrane forces of a torus. Same shape as forces() in membrane.js for the cases it covers: { cases: { dead, snow? }, weights, factors, unfactored, buckling: null,
 * openings, torus: { notCovered: [...] } }. A case adds `inner` (the base figures of the inner footing; `base` is the outer one) and floor.innerVertical.
 * `ring` is accepted and ignored: floors in a torus stand on their own (floors.js says so).
 */
export function torusForces(d, m, kept = [], steps = 1000) {
  const gamma = (d.density * G) / 1000, R0 = m.rcirc / 1000;
  const O = halfPoints(d, m, 1, steps), I = halfPoints(d, m, -1, steps);
  const cum = (h) => {
    const W = [0], len = (i) => Math.hypot(h.pts[i].r - h.pts[i - 1].r, h.pts[i].z - h.pts[i - 1].z);
    for (let i = 1; i < h.pts.length; i++) W.push(W[i - 1] + Math.PI * (h.pts[i - 1].q * h.pts[i - 1].r + h.pts[i].q * h.pts[i].r) * len(i));
    return { ...h, W, len };
  };
  const halves = [cum(O), cum(I)];
  const hasStem = d.stem > 0, last = O.pts.length - 1;
  const rcO = O.pts[last].r, rcI = I.pts[I.pts.length - 1].r;
  const footingArea = (r) => 2 * Math.PI * r * (d.footingWidth / 1000), footingLoad = (r) => gamma * (d.footingWidth / 1000) * (d.footingDepth / 1000) * 2 * Math.PI * r;
  const fs = d.steelStress > 0 ? d.steelStress : null;
  const snowW = (h, k) => Math.PI * Math.abs((k.part === 'dome' ? k.rf : h.pts[h.domeEnd].rf) ** 2 - R0 * R0);
  /** The symmetric membrane forces of point i of half h under gd × own weight + ps × snow. */
  const sym = (h, i, gd, ps) => {
    const k = h.pts[i];
    if (k.part === 'stem') return { nPhi: -(gd * h.W[i] + ps * snowW(h, k)) / (2 * Math.PI * k.r), nTheta: 0 };
    if (i === 0) {   // the crown circle: the limit −Z r1; the hoop from the next parallel
      const nx = sym(h, 1, gd, ps);
      return { nPhi: -(gd * k.q + ps) * k.r1, nTheta: nx.nTheta };
    }
    return parallelForces(k, gd * h.W[i] + ps * snowW(h, k), gd * k.q * k.cos + ps * k.cos * k.cos);
  };
  const run = (gd, ps, label) => {
    const at = (h, i) => { const k = h.pts[i], f = sym(h, i, gd, ps); return { phiDeg: (k.phi * 180) / Math.PI, z: k.zf, t: k.t, ...f, sPhi: f.nPhi / k.t, sTheta: f.nTheta / k.t, side: h === halves[0] ? 'outer' : 'inner' }; };
    let maxC = null, maxT = null;
    for (const h of halves) for (let i = 0; i <= h.domeEnd; i++) {
      const x = at(h, i);
      for (const [n, st] of [[x.nPhi, x.sPhi], [x.nTheta, x.sTheta]]) if (!maxC || st < maxC.stress) maxC = { n, stress: st, phiDeg: x.phiDeg };
      if (x.nTheta > 0 && (!maxT || x.nTheta > maxT.n)) maxT = { n: x.nTheta, phiDeg: x.phiDeg };
    }
    // nine stations along the arch: the outer springline, the crown, the inner springline
    const pick = (j) => (j <= 4 ? at(halves[0], Math.round(((4 - j) / 4) * halves[0].domeEnd)) : at(halves[1], Math.round(((j - 4) / 4) * halves[1].domeEnd)));
    const stations = Array.from({ length: 9 }, (_, j) => ({ s: j / 8, ...pick(j) }));
    const base = (h) => {
      const kb = h.pts[h.domeEnd], b = at(h, h.domeEnd), thrust = -b.nPhi * kb.cos * Math.sign(kb.nr || 1), vertical = -b.nPhi * kb.sin;
      return { phiDeg: b.phiDeg, nPhi: b.nPhi, thrust, vertical, ringTension: thrust * kb.r, radius: kb.r * 1000 };
    };
    const bo = base(halves[0]), bi = base(halves[1]);
    const snowTotal = ps * Math.PI * Math.abs(O.pts[O.domeEnd].rf ** 2 - I.pts[I.domeEnd].rf ** 2);
    const domeLoad = gd * (halves[0].W[O.domeEnd] + halves[1].W[I.domeEnd]) + snowTotal;
    const wO = gd * halves[0].W[last] + ps * snowW(halves[0], O.pts[last]), wI = gd * halves[1].W[halves[1].pts.length - 1] + ps * snowW(halves[1], I.pts[I.pts.length - 1]);
    return {
      label, stations, maxCompression: { n: maxC.n, stress: -maxC.stress, phiDeg: maxC.phiDeg }, maxHoopTension: maxT, hoopZeroDeg: null,
      base: bo, inner: bi, floor: { vertical: wO / (2 * Math.PI * rcO), innerVertical: wI / (2 * Math.PI * rcI) }, domeLoad, total: wO + wI,
      ringSteel: fs && bo.ringTension > 0 ? (bo.ringTension * 1000) / fs : null, hoopSteel: fs && maxT ? (maxT.n * 1000) / fs : null,
      bearing: Math.max((wO + gd * footingLoad(rcO)) / footingArea(rcO), (wI + gd * footingLoad(rcI)) / footingArea(rcI)),
    };
  };
  const ps = d.snow * d.gammaSnow;
  const cases = { dead: run(d.gammaDeadAlone, 0, { dead: d.gammaDeadAlone, snow: 0 }) };
  if (d.snow > 0) cases.snow = run(d.gammaDead, ps, { dead: d.gammaDead, snow: d.gammaSnow });
  // openings (outer face only): what each one interrupts, as for a dome, on the outer half
  const gd = cases.snow ? d.gammaDead : d.gammaDeadAlone, pp = cases.snow ? ps : 0, ho = halves[0];
  const openings = kept.map((o) => {
    const z0 = o.sill / 1000, z1 = o.head / 1000;
    let round = 0, top = null;
    for (let i = 1; i <= last; i++) {
      const a = ho.pts[i - 1], b = ho.pts[i], hi = Math.min(a.z, z1), lo = Math.max(b.z, z0);
      if (hi > lo && a.z > b.z) { const fa = sym(ho, i - 1, gd, pp).nTheta, fb = sym(ho, i, gd, pp).nTheta; round += ((fa + fb) / 2) * ho.len(i) * ((hi - lo) / (a.z - b.z)); }
      if (top === null && b.z <= z1) top = i;
    }
    const k = ho.pts[top ?? last], width = (o.a1 - o.a0) * k.r, along = sym(ho, top ?? last, gd, pp).nPhi * width;
    return { n: o.n, kind: o.kind, along, alongEachSide: along / 2, round, roundSteel: fs && round > 0 ? (round * 1000) / fs : null, width: width * 1000 };
  });
  // buckling: the local classical figure on the outer half where both radii are positive and of the same order (see the header)
  const gdB = cases.snow ? d.gammaDead : d.gammaDeadAlone, ppB = cases.snow ? ps : 0;
  let bk = null;
  for (let i = 0; i <= O.domeEnd; i++) {
    const k = O.pts[i];
    if (!(k.r1 > 0) || !Number.isFinite(k.r2) || !(k.r2 > 0) || k.r2 > TORUS_RADII_LIMIT * k.r1) continue;
    const Z = gdB * k.q * k.cos + (k.cos > 0 ? ppB * k.cos * k.cos : 0);   // kPa pressing inward
    if (!(Z > 1e-9)) continue;
    const pcr = ((2 * d.modulus * (k.t / 1000) ** 2) / (Math.sqrt(3 * (1 - d.poisson * d.poisson)) * k.r1 * k.r2)) * 1000;   // MPa → kPa
    if (!bk || pcr / Z < bk.ratio) bk = { ratio: pcr / Z, classical: pcr, pressure: Z, phiDeg: (k.phi * 180) / Math.PI, t: k.t, r1: k.r1 * 1000, r2: k.r2 * 1000 };
  }
  if (bk) { bk.reduced = d.knockdown > 0 ? bk.ratio * d.knockdown : null; bk.limit = TORUS_RADII_LIMIT; }
  const f = { dead: d.gammaDead, deadAlone: d.gammaDeadAlone, deadMin: d.gammaDeadMin, snow: d.gammaSnow, wind: d.gammaWind, seismic: d.gammaSeismic, live: d.gammaLive === undefined ? 1 : d.gammaLive };
  const stemW = (h) => h.W[h.pts.length - 1] - h.W[h.domeEnd];
  return {
    cases, weights: { dome: halves[0].W[O.domeEnd] + halves[1].W[I.domeEnd], stem: hasStem ? stemW(halves[0]) + stemW(halves[1]) : 0, footing: footingLoad(rcO) + footingLoad(rcI), floors: 0 },
    // i18n-ignore: load-case identifiers, which the panel turns into words
    factors: f, unfactored: Object.values(f).every((v) => v === 1), buckling: null, openings, torus: { notCovered: ['wind', 'seismic', 'buckling', 'uneven snow'], buckling: bk },   // notCovered = no MEMBRANE figure; `buckling` = the local figure above
  };
}

/**
 * The textbook check, with this solver's own parallel statics: the membrane forces of a CIRCULAR tube (A = H) under an internal pressure p (kPa) in
 * place of weight, at the parametric angles u (radians) of the OUTER half. Returns [{ u, nPhi, nTheta }] (kN/m) for the tests to compare with the closed
 * form above. The pressure acts outward (Z = −p) and its vertical part on the cap between the parallel and the crown circle is upward: W = −p π |r² − R0²|.
 */
export function pressureTorus(m, p, us) {
  const R0 = m.rcirc / 1000;
  return us.map((u) => {
    const pt = m.point(u / Math.PI), k = { r: pt.r / 1000, sin: Math.abs(pt.nr), r1: pt.r1 / 1000, r2: pt.r2 / 1000 };
    return { u, ...parallelForces(k, -p * Math.PI * Math.abs(k.r * k.r - R0 * R0), -p) };
  });
}

/**
 * A PARTIAL ring (0.12.1 DOME.13, partring.js): no closed solution is printed. The membrane forces above (parallels of a whole ring carried to two footings), the axisymmetric
 * bending, the harmonic wind solution and the local buckling figure all assume the tube goes all the way round; a tube with an opening and ends is a barrel arch carried on two
 * footings and stiffened at its ends, which statics alone cannot cut free. So this record holds only the WEIGHTS (kN, from the built elements) and says what is not covered; the
 * shell analysis (fe3, which meshes the partial ring with its ends) is the analysis for it. Same outer shape as torusForces, with `cases` empty and `partial: true`.
 */
export function partialForces(d, built) {
  const vol = (key) => { const e = built.elements.find((x) => x.key === key); return e ? e.qty.volume : 0; };
  const kn = (mm3) => (mm3 / 1e9) * ((d.density * G) / 1000);
  const f = { dead: d.gammaDead, deadAlone: d.gammaDeadAlone, deadMin: d.gammaDeadMin, snow: d.gammaSnow, wind: d.gammaWind, seismic: d.gammaSeismic, live: d.gammaLive === undefined ? 1 : d.gammaLive };
  return {
    cases: {}, partial: true, weights: { dome: kn(vol('shell')), stem: kn(vol('stem')), footing: kn(vol('footing') + vol('footingInner')), floors: 0 },
    factors: f, unfactored: Object.values(f).every((v) => v === 1), buckling: null, openings: [],
    // i18n-ignore: load-case identifiers, which the panel turns into words
    torus: { notCovered: ['membrane', 'bending', 'wind', 'seismic', 'buckling', 'uneven snow'], buckling: null, partial: true },
  };
}
