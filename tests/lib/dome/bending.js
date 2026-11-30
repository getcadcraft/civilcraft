/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bending.js — the dome, its stem wall and its base run through the shell solver (shellfe.js) for the loads that are the same all the way round
 * (0.11 DOME.8). Host-free. It adds what membrane theory leaves out: the bending moments where the shell is held at the ring beam, where the stem
 * wall meets the curve and where the thickness changes, the push on the ring beam, and how far the crown and the base move.
 *
 * The model: the concrete's mid-surface from the floor up the stem wall and over the dome to the crown, about 25 mm a piece in the wall and 280
 * pieces over the curve. The base is one of
 *   fixed   held against sliding, lifting and turning (bars lapped into a stiff ring beam)
 *   pinned  held against sliding and lifting, free to turn
 *   ring    free to slide outward against the ring beam's own stretch (its area × the concrete's stiffness), free to turn
 * Linear, elastic, uncracked concrete with the person's stiffness figure. Forces and moments do not depend on that figure for a fixed or pinned
 * base; movements, and everything with a ring base, do.
 *
 * More than a half sphere (0.12): the mid-surface is carried on below the springline until it meets the floor (or the stem wall's top), so the node list still
 * runs floor to crown and z still rises along it; snow loads only the pieces that face up (the radius grows going up below the equator: they face down).
 * A torus (0.12): the node list runs up the outer stem wall, over the arch (outer springline, crown, inner springline) and down the inner stem wall: both
 * ends are held (or spring-held), and the left side of the travel is the inside face all the way, so the sign rule holds. Snow lies where the piece faces up.
 * Floors hung on the shell (floors.js, `ring`): a floor's weight and load is a RING LINE LOAD at its level. The solver takes loads per area, so the load is spread
 * over the one piece the level falls in (about 1/280 of the curve: 40 to 60 mm), with the piece's whole ring area, so the total is exact; it acts at the
 * mid-surface (the small moment of bearing on the inside face is not in it).
 *
 * Floors' loads: the slab's own weight takes the dead-load factor, the floor load the person typed takes the live-load factor `gammaLive` (0.12 DOME.11; the same 1 as the
 * dead factor with no spec).
 * Temperature and shrinkage (0.12 DOME.11): when a temperature change, a temperature difference through the thickness or a shrinkage strain is typed, a further case
 * `thermal` is solved: the strains they would cause if the shell were free (initialStrains in forcesin.js) act as initial strains of the same shell, so a shell free to
 * move takes them with no force, and a held one carries the difference. Alone (no dead or snow load), uncracked concrete at the full modulus: concrete cracks and
 * creeps, so these are upper bounds. A torus has two footings and both are held as for the other cases.
 *
 * Signs: forces + tension. Moments + when the INSIDE face is stretched. Stresses are force / thickness ± 6 × moment / thickness² (uncracked).
 */
import { solveAxi } from './shellfe.js';
import { thicknessAt } from './geometry.js';
import { G } from './membrane.js';
import { initialStrains } from './forcesin.js';

export const DOME_PIECES = 280;

/** The nodes, floor to crown (mm); for a torus: outer floor, over the arch, to the inner floor (the node marked `crown` is at the top of the arch). */
export function shellNodes(d, m, pieces = DOME_PIECES) {
  const hs = d.stem, tb = d.shell + d.thicken, nodes = [];
  if (m.torus) {
    const a = d.diameter / 2, ai = a - 2 * m.A, n = Math.max(8, Math.ceil(hs / 25));
    const arch = (s) => { const p = m.point(s), t = thicknessAt(d, p.z), off = d.foam + t / 2; return { r: p.r - off * p.nr, z: p.z - off * p.nz + hs, t, part: 'dome' }; };
    if (hs > 0) for (let i = 0; i < n; i++) nodes.push({ r: a - d.foam - tb / 2, z: (hs * i) / n, t: tb, part: 'stem', side: 'outer' });
    for (let i = 0; i <= pieces; i++) nodes.push({ ...arch(i / pieces), side: i < pieces / 2 ? 'outer' : 'inner', ...(i === pieces / 2 ? { crown: true, side: 'crown' } : {}) });
    if (hs > 0) for (let i = n - 1; i >= 0; i--) nodes.push({ r: ai + d.foam + tb / 2, z: (hs * i) / n, t: tb, part: 'stem', side: 'inner' });
    return nodes;
  }
  if (hs > 0) { const rc = d.diameter / 2 - d.foam - tb / 2, n = Math.max(8, Math.ceil(hs / 25)); for (let i = 0; i < n; i++) nodes.push({ r: rc, z: (hs * i) / n, t: tb, part: 'stem' }); }
  const mid = (s) => { const p = m.point(s), t = thicknessAt(d, p.z), off = d.foam + t / 2; return { r: s >= 1 ? 0 : Math.max(0, p.r - off * p.nr), z: p.z - off * p.nz + hs, t, part: 'dome' }; };
  // a low dome's mid-surface starts a little under the springline: begin where it crosses it
  let s0 = 0;
  if (mid(0).z < hs) { let lo = 0, hi = 0.5; for (let k = 0; k < 60; k++) { const c = (lo + hi) / 2; if (mid(c).z < hs) lo = c; else hi = c; } s0 = hi; }
  // more than a half sphere: the mid-surface starts ABOVE the springline (its normal points down): carry the same sphere on until it reaches the stem's top
  if (m.tall && mid(0).z > hs + 1e-9) { let lo = -2, hi = 0; for (let k = 0; k < 60; k++) { const c = (lo + hi) / 2; if (mid(c).z < hs) lo = c; else hi = c; } s0 = hi; }
  for (let i = 0; i <= pieces; i++) nodes.push(mid(s0 + ((1 - s0) * i) / pieces));
  return nodes;
}

/**
 * Floors hung on the shell as bands of the solver's mesh: each ring load (kN, from floors.js) goes on the ONE piece its level falls in, over that piece's whole ring
 * area (mm²), so its total is exact. → [{ zlo, zhi, area, Nw (N, the slab's weight), Nl (N, the typed floor load) }].
 */
export function floorBands(nodes, ring = []) {
  return ring.map((f) => {
    let e = 0;
    for (let i = 0; i < nodes.length - 1; i++) if (nodes[i].z <= f.level && f.level < nodes[i + 1].z) { e = i; break; }
    const A = nodes[e], B = nodes[e + 1], L = Math.hypot(B.r - A.r, B.z - A.z);
    return { zlo: A.z, zhi: B.z, area: Math.PI * (A.r + B.r) * L, Nw: f.weight * 1000, Nl: f.load * 1000 };
  });
}

/**
 * → { base (the fixity used), cases: { dead, snow? } } with a case = { stations: [{ z (mm above the floor), t, nAlong, nRound (kN/m), mAlong, mRound
 *   (kN·m/m) }], maxMoment { m (kN·m/m), z, dir: 'along' | 'round' }, baseMoment (kN·m/m), basePush (kN/m outward on the ring beam), baseVertical (kN/m),
 *   ringTension (kN in the ring beam), maxTension { stress (MPa), z, dir, face: 'inside' | 'outside' } | null, maxCompression { stress, z, dir, face },
 *   crownDrop (mm), baseSpread (mm), load (kN, the whole load the solver carried) }.
 */
export function bending(d, m, ring = []) {
  const nodes = shellNodes(d, m), hs = d.stem, E = d.modulus, nu = d.poisson, dens = d.density * G * 1e-9;   // N/mm³
  // snow lies on the form, which is a little wider than the concrete's mid-surface: carry the same total down
  const first = nodes.find((x) => x.part === 'dome'), lastNode = nodes.length - 1, a = d.diameter / 2;
  const domeNodes = nodes.filter((x) => x.part === 'dome');
  const wide = m.torus ? (a * a - (a - 2 * m.A) ** 2) / (first.r ** 2 - domeNodes[domeNodes.length - 1].r ** 2) : m.tall ? (m.R / Math.max(...domeNodes.map((x) => x.r))) ** 2 : (a / first.r) ** 2;
  // snow lies where the piece faces up: the radius falls as it rises (cos < 0); below a sphere's equator or on a stem wall it does not
  const snowAt = (z, ca, ps) => (z > hs && (!(m.tall || m.torus) || ca < 0) ? ps * 1e-3 * Math.abs(ca) * wide : 0);
  // floors hung on the shell: each ring load (N) goes on the one piece its level falls in, over that piece's whole ring area
  const bands = floorBands(nodes, ring);
  const gl = d.gammaLive === undefined ? 1 : d.gammaLive;   // the floor's typed load takes its own factor; its weight is dead load
  const rings = (gd, z) => bands.reduce((t, b) => (z > b.zlo && z < b.zhi ? t + (gd * b.Nw + gl * b.Nl) / b.area : t), 0);
  const load = (gd, ps) => (r, z, ca, sa, t) => [0, -(gd * (dens * t + d.finishLoad * 1e-3) + snowAt(z, ca, ps) + (bands.length ? rings(gd, z) : 0))];
  const list = [['dead', d.gammaDeadAlone, 0]];
  if (d.snow > 0) list.push(['snow', d.gammaDead, d.snow * d.gammaSnow]);
  const ini = initialStrains(d), loadsList = list.map(([, gd, ps]) => load(gd, ps)), initList = list.map(() => null);
  // a wind table's harmonic 0 (patterns.js): the pressure p c0 sin φ on the whole dome, the same all the way round (a net push or suck), alone
  if (Number(d.windMean) && d.windMean !== 0) { const pw = d.windMean * d.gammaWind * 1e-3; list.push(['windMean', 0, 0]); loadsList.push((r, z, ca, sa) => [-pw * sa * sa, pw * sa * ca]); initList.push(null); }
  if (ini.on) { list.push(['thermal', 0, 0]); loadsList.push(() => [0, 0]); initList.push({ e0: ini.e0, g: ini.g }); }
  const held = d.baseFix === 'fixed' ? { u: true, w: true, b: true } : d.baseFix === 'pinned' ? { u: true, w: true } : { w: true };
  const fix = { 0: held, ...(m.torus ? { [lastNode]: held } : {}) };
  const A = d.footingWidth * d.footingDepth, r0 = nodes[0].r;
  const springs = d.baseFix === 'ring' ? [{ node: 0, u: (2 * Math.PI * E * A) / r0 }, ...(m.torus ? [{ node: lastNode, u: (2 * Math.PI * E * A) / nodes[lastNode].r }] : [])] : [];
  const ci = m.torus ? nodes.findIndex((x) => x.crown) : lastNode;
  let sol;
  try { sol = solveAxi({ nodes, E, nu, loads: loadsList, fix, springs, init: ini.on ? initList : null }); } catch { return { base: d.baseFix, cases: {}, failed: true }; }
  const cases = {};
  for (let c = 0; c < list.length; c++) {
    const id = list[c][0], s = sol[c], n = s.pieces.length;
    const row = (p, j) => ({ z: p.z, t: p.t, nAlong: p.Ns, nRound: p.Nt, mAlong: p.Ms / 1000, mRound: p.Mt / 1000, ...(m.torus ? { side: nodes[Math.min(nodes.length - 1, j)].side } : {}) });
    let maxM = { m: 0, z: 0, dir: 'along' }, maxT = null, maxC = null;
    for (const pair of s.ends) for (const p of pair) {
      for (const [dir, N, M] of [['along', p.Ns, p.Ms], ['round', p.Nt, p.Mt]]) {
        if (Math.abs(M) / 1000 > Math.abs(maxM.m)) maxM = { m: M / 1000, z: p.z, dir };
        for (const [face, sg] of [['inside', 1], ['outside', -1]]) {
          const st = N / p.t + (sg * 6 * M) / (p.t * p.t);
          if (st > 0 && (!maxT || st > maxT.stress)) maxT = { stress: st, z: p.z, dir, face };
          if (!maxC || st < -maxC.stress) maxC = { stress: -st, z: p.z, dir, face };
        }
      }
    }
    const R = s.reactions[0] || [0, 0, 0], push = d.baseFix === 'ring' ? (springs[0].u * s.u[0][0]) / (2 * Math.PI * r0) : -R[0];
    // a torus has a second footing: the inner ring (push + outward, so an inward push is minus: the ring beam is then in compression)
    const r1 = nodes[lastNode].r, R1 = s.reactions[lastNode] || [0, 0, 0], push1 = !m.torus ? 0 : d.baseFix === 'ring' ? (springs[1].u * s.u[lastNode][0]) / (2 * Math.PI * r1) : -R1[0];
    cases[id] = {
      stations: Array.from({ length: 9 }, (_, j) => { const k = Math.min(n - 1, Math.round((j * (n - 1)) / 8)); return row(s.pieces[k], k); }),
      maxMoment: maxM, baseMoment: s.ends[0][0].Ms / 1000, basePush: push, baseVertical: R[1], ringTension: (push * r0) / 1000,
      maxTension: maxT, maxCompression: maxC, crownDrop: -s.u[ci][1], baseSpread: s.u[0][0], load: (R[1] * 2 * Math.PI * r0) / 1000 + (m.torus ? (R1[1] * 2 * Math.PI * r1) / 1000 : 0),
      ...(m.torus ? { inner: { baseMoment: s.ends[n - 1][1].Ms / 1000, basePush: push1, baseVertical: R1[1], ringTension: (push1 * r1) / 1000, baseSpread: s.u[lastNode][0] } } : {}),
      ...(id === 'windMean' ? { label: { wind: d.gammaWind }, windMean: true } : {}),
      ...(id === 'thermal' ? { thermal: true, label: {}, strain: ini.e0, curvature: ini.g, alpha: ini.alpha, alphaFrom: ini.usesAlpha ? ini.from : null } : {}),
    };
  }
  return { base: d.baseFix, cases, pieces: nodes.length - 1 };
}
