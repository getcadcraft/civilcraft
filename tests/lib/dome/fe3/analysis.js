/* SPDX-License-Identifier: Apache-2.0 */
/**
 * analysis.js: the general thin-shell finite element solution of a dome on its real mid-surface (0.12 DOME.11, lane fe3). Host-free, 64-bit.
 *
 * mesh.js (triangles on the concrete's mid-surface, true thickness, openings cut, joined domes tied) + element.js (flat facet: constant strain membrane +
 * discrete Kirchhoff bending, six movements a node, global axes) + system.js / sparse.js (sparse Cholesky, minimum degree order) + loads.js (unit load
 * cases) + results.js (combinations with the load factors, resultants, stresses, tables, statics). Linear, elastic, uncracked, small movements.
 * `analysisSteps(d, opt)` is a generator (it yields { stage, frac } now and then, so a host can run it in slices or all at once); `runAnalysis` drives it.
 */
import { meshDome, KIND } from './mesh.js';
import { msg } from '../words.js';
import { ShellSystem, drive } from './system.js';
import { rectSection, beamK } from './beam.js';
import { unitCases, totals, geometry } from './loads.js';
import { combine, combinations } from './results.js';
import { layerMatFn, soilSprings, groundSprings } from './layers.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The supports of the base nodes as baseFix says: fixed | pinned | ring (vertical and tangential held, radial on the ring beam's stiffness E A / rho^2 per length, as bending.js does for a round dome) | slide (the same without the radial spring: free to slide outward, for the test of free thermal expansion). */
export function supports(mesh, d, E, baseFix = d.baseFix, footing = 'beam', opt = null) {
  const fixed = new Uint8Array(6 * mesh.N), springs = [], beams = [], X = mesh.X, XF = mesh.XF;
  const baseSet = new Set(mesh.base);
  for (const n of mesh.base) {
    if (baseFix === 'fixed') for (let c = 0; c < 6; c++) fixed[6 * n + c] = 1;
    else if (baseFix === 'pinned') { fixed[6 * n] = fixed[6 * n + 1] = fixed[6 * n + 2] = 1; }
    else fixed[6 * n + 2] = 1;
  }
  if (baseFix === 'ring' || baseFix === 'slide') {
    // tributary length and plan radius of the base curve at each node, from the base boundary edges
    const nb = new Map(), trib = new Map();
    for (const be of mesh.bedges) {
      if (!baseSet.has(be.a) || !baseSet.has(be.b)) continue;
      const L = Math.hypot(X[3 * be.a] - X[3 * be.b], X[3 * be.a + 1] - X[3 * be.b + 1]);
      for (const [p, q] of [[be.a, be.b], [be.b, be.a]]) { trib.set(p, (trib.get(p) || 0) + L / 2); (nb.get(p) || nb.set(p, []).get(p)).push(q); }
    }
    const A = d.footingWidth * d.footingDepth, rMean = mesh.units.reduce((s, u) => s + u.a, 0) / mesh.units.length;
    for (const n of mesh.base) {
      const L = trib.get(n) || 0; if (!(L > 0)) continue;
      let ox = XF[3 * n] - X[3 * n], oy = XF[3 * n + 1] - X[3 * n + 1]; const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
      let rho = 2 * rMean; const ns = nb.get(n);
      if (ns && ns.length === 2) { const p = ns[0], q = ns[1], a = Math.hypot(X[3 * p] - X[3 * n], X[3 * p + 1] - X[3 * n + 1]), b = Math.hypot(X[3 * q] - X[3 * n], X[3 * q + 1] - X[3 * n + 1]), c = Math.hypot(X[3 * p] - X[3 * q], X[3 * p + 1] - X[3 * q + 1]);
        const ar = Math.abs((X[3 * p] - X[3 * n]) * (X[3 * q + 1] - X[3 * n + 1]) - (X[3 * q] - X[3 * n]) * (X[3 * p + 1] - X[3 * n + 1])) / 2; if (ar > 1e-9) rho = Math.min(rho, (a * b * c) / (4 * ar)); }
      if (baseFix === 'ring' && footing === 'spring') springs.push({ node: n, dir: [ox, oy, 0], k: (E * A * L) / (rho * rho) });   // 'slide' (a test option: vertical and tangential held, free to slide outward) has no radial spring
      springs.push({ node: n, dir: [-oy, ox, 0], k: 1e5 * E * mesh.thN[n] });
    }
  }
  // the ring base with the footing as an EDGE BEAM (beam.js): one beam along every edge of the base boundary, its section from footingWidth x footingDepth, centroid d / 2 under the node
  if (baseFix === 'ring' && footing !== 'spring') {
    const sec = rectSection(d.footingWidth, d.footingDepth);
    const beamSet = new Set([...mesh.base, ...(mesh.foot || [])]);   // the feet of an entry's tunnel and front wall carry the strip footing too (their tied end nodes included)
    for (const be of mesh.bedges) {
      if (!beamSet.has(be.a) || !beamSet.has(be.b)) continue;
      const bk = beamK([X[3 * be.a], X[3 * be.a + 1], X[3 * be.a + 2]], [X[3 * be.b], X[3 * be.b + 1], X[3 * be.b + 2]], E, d.poisson, sec, (opt && opt.footingEcc) ? d.footingDepth / 2 : 0);
      beams.push({ a: be.a, b: be.b, K: bk.K, bk, edge: be });
    }
  }
  // 0.12.1 (DOME.33): the ground under the footing as vertical springs (layers.js); a base held fixed stays held
  if (opt && opt.soilK > 0 && baseFix !== 'fixed') for (const sp of soilSprings(mesh, d, opt.soilK)) { fixed[6 * sp.node + 2] = 0; springs.push({ node: sp.node, dir: [0, 0, 1], k: sp.k }); }
  // 0.12.1 (DOME.33, second pass): the soil against the buried part of the shell, lateral springs along the shell's normal (layers.js groundSprings)
  if (opt && opt.ground && opt.ground.ground > 0) for (const sp of groundSprings(mesh, opt.ground)) springs.push(sp);
  return { fixed, springs, beams, footing: baseFix === 'ring' ? (footing === 'spring' ? 'spring' : 'beam') : 'none' };
}

/**
 * Generator: the whole analysis. d = resolved design; opt = { detail ('coarse' | 'normal' | 'fine' | a number), windDir, seismicDir, snowDir, snowUneven (share 0..1), floors, alpha,
 * tempUniform (K), tempGradient (K), shrinkage (strain), E (override MPa), mesh (a ready mesh: tests), keepSystem }. Returns the result (see results.js).
 */
export function* analysisSteps(d, opt = {}) {
  const t0 = now(), E = opt.E || d.modulus, nu = d.poisson;
  yield { stage: 'mesh', frac: 0 };
  const mesh = opt.mesh || meshDome(d, opt);
  const tMesh = now() - t0;
  if (!mesh.M) throw new Error(msg('dome.lib.fe.empty'));
  const sup = supports(mesh, d, E, opt.baseFix || d.baseFix, opt.footing || 'beam', opt);
  const sys = new ShellSystem({ X: mesh.X, T: mesh.T, th: mesh.th, E, nu, rep: mesh.rep, fixed: sup.fixed, springs: sup.springs, beams: sup.beams, matFn: layerMatFn(mesh, d, { ...opt, E }) });
  yield* sys.prepare();
  yield* sys.factor();
  const geo = geometry(mesh), uc = unitCases(mesh, d, opt, geo), units = {};
  // only the unit cases some combination uses
  const need = new Set(); for (const cb of combinations(d, opt)) for (const [id] of [...cb.terms, ...(cb.tensionTerms || [])]) need.add(id);
  const ids = Object.keys(uc.cases).filter((id) => need.has(id));
  yield { stage: 'solve', frac: 0 };
  const tS = now();
  // plain loops over the cases (see the note at the top of harmonic.js)
  for (let k = 0; k < ids.length; k++) {
    const id = ids[k], c = uc.cases[id];
    const F = c.F || sys.initialForces(c.e0 || null, c.k0 || null);
    const U = sys.solve(F), rc = sys.recover(U, c.e0 || null, c.k0 || null), rx = sys.reactions(U, F);
    const applied = totals(mesh, F);
    // the reactions: the held movements' forces, and the springs' (on the ground), about the origin
    const R = rx.R, react = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0, mz: 0 };
    for (let n = 0; n < mesh.N; n++) {
      const x = mesh.X[3 * n], y = mesh.X[3 * n + 1], z = mesh.X[3 * n + 2], fx = R[6 * n], fy = R[6 * n + 1], fz = R[6 * n + 2];
      react.fx += fx; react.fy += fy; react.fz += fz;
      react.mx += y * fz - z * fy + R[6 * n + 3]; react.my += z * fx - x * fz + R[6 * n + 4]; react.mz += x * fy - y * fx + R[6 * n + 5];
    }
    for (const s of rx.springR) { const n = s.node, x = mesh.X[3 * n], y = mesh.X[3 * n + 1], z = mesh.X[3 * n + 2], [fx, fy, fz] = s.force; react.fx += fx; react.fy += fy; react.fz += fz; react.mx += y * fz - z * fy; react.my += z * fx - x * fz; react.mz += x * fy - y * fx; }
    units[id] = { U, N: rc.N, M: rc.M, nodeM: rc.nodeM, applied, react, e0: !!c.e0, k0: !!c.k0, beamF: sys.beams.length ? sys.beamForces(U) : new Float64Array(0) };
    yield { stage: 'solve', frac: (k + 1) / ids.length };
  }
  const tSolve = now() - tS;
  yield { stage: 'results', frac: 0 };
  const res = combine({ mesh, d, geo, units, sys, opt, sup, E });
  res.footing = sup.footing; res.notes.push(...((combinations(d, opt).skipped || []).map((k) => ({ code: 'fe3.combo.skipped', vars: k }))));
  res.timing = { meshMs: tMesh, prepareMs: sys.stats.prepareMs, factorMs: sys.stats.factorMs, solveMs: tSolve, totalMs: now() - t0 };
  res.stats = { ...sys.stats, ...mesh.stats, elements: mesh.M, nodes: mesh.N, hmin: mesh.h0, hmax: mesh.hmax };
  res.notes.push(...uc.notes); res.meshProblems = mesh.problems || [];
  if (opt.keepSystem) { res.sys = sys; res.mesh = mesh; res.unitSolutions = units; }
  return res;
}
/** Run the whole analysis at once (a worker, Node). */
export function runAnalysis(d, opt = {}, onProgress = null) { return drive(analysisSteps(d, opt), onProgress); }
export { meshDome, KIND, combinations };
