/* SPDX-License-Identifier: Apache-2.0 */
/**
 * convergence.js: the force at an opening's corner, settled by LOCAL refinement (0.12.1 DOME.33, row DOME.15 lane shell). Host-free, 64-bit, plain loops.
 *
 * WHAT IT DOES. The shell analysis (analysis.js, results.js openingDetail) reads, at each opening, (a) the stress `cornerDist` shell thicknesses away from each corner and (b) the
 * resultants through each side (the normal force Fn, the shear along the edge Ft and the moment Mn, integrated along a line a few thicknesses outside the edge). The raw peak at
 * the corner itself depends on the mesh (a square corner of a flat opening is singular) and is never used. Here the element size beside every opening is divided by a growing
 * factor (`openingRefine`: the grading round the openings already in mesh.js, 1.4 as the analysis starts it, then 2, 2.8, 4, 5.6: each step about 1.4 times finer, the global mesh
 * unchanged), the analysis is run once per factor, and each figure is followed down the table. A figure has SETTLED when its change over the last refinement is at most `tol` (5 %,
 * a figure of ours, typed over by the person) of the largest figure of its kind at that opening (the largest of |Fn| and |Ft| on any side for the forces, of |Mn| for the moments,
 * of the corner stresses for the stresses): a figure that is small beside its neighbours is judged by them, not by itself. The value to quote is the last one; the
 * extrapolated one is Aitken's delta-squared process on the last three (Aitken 1926; Burden and Faires, Numerical Analysis, sec. 2.5) when it is a sound step, else the last value.
 * The method is the usual "refine locally and read away from the singularity" (Szabo and Babuska, Finite Element Analysis, ch. 7 on the quantity of interest; Babuska and
 * Miller 1984 for forces by integration). Reported with the table: nodes and time for each step.
 */
import { analysisSteps } from './analysis.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const REFINES = [1.4, 2, 2.8, 4, 5.6];
export const TOL = 0.05;

/** Aitken's delta-squared on three successive values: the extrapolated value, or null when the step is not sound. */
export function aitken(a, b, c, scale) {
  const d1 = b - a, d2 = c - b, den = d2 - d1;
  if (!(d1 * d2 > 0) || Math.abs(d2) >= Math.abs(d1)) return null;   // only a sequence that is moving one way and slowing down is extrapolated
  if (!(Math.abs(den) > 1e-9 * Math.max(scale, 1e-12))) return null;
  const x = c - (d2 * d2) / den;
  return Number.isFinite(x) && Math.abs(x - c) <= 0.5 * scale ? x : null;
}

/**
 * Generator: the convergence table. input = { d, opt } (fe3/index.js shellInput); opt.refines (default REFINES), opt.tol, opt.convCase (the case id: 'snow' when there is one, else 'dead'),
 * opt.maxNodes (default 12000, so the local refinement is not cancelled by the node cap). Returns { kind: 'corners', case, refines, steps: [{ refine, nodes, ms }], openings: [{ n, items: [...] , worst, settled }], worst, settled, tol }.
 */
export function* cornersSteps(d, opt = {}) {
  const t0 = now(), refines = (Array.isArray(opt.refines) && opt.refines.length >= 2 ? opt.refines : REFINES).map(Number).filter((v) => v > 0), tol = Number(opt.tol) > 0 ? Number(opt.tol) : TOL;
  const runs = [];
  for (let k = 0; k < refines.length; k++) {
    const ts = now(), o = { ...opt, openingRefine: refines[k], maxNodes: opt.maxNodes || 12000, combos: [] };
    const res = yield* analysisSteps(d, o);
    const id = opt.convCase && res.cases.some((c) => c.id === opt.convCase) ? opt.convCase : (res.cases.some((c) => c.id === 'snow') ? 'snow' : (res.cases.some((c) => c.id === 'dead') ? 'dead' : res.cases[0].id));
    runs.push({ refine: refines[k], id, nodes: res.stats.nodes, ms: now() - ts, openings: res.cases.find((c) => c.id === id).openings });
    yield { stage: 'corners', frac: (k + 1) / refines.length, step: k + 1 };
  }
  const nOpen = runs[runs.length - 1].openings.length, openings = [];
  for (let io = 0; io < nOpen; io++) {
    const seq = runs.map((r) => r.openings[io]).filter(Boolean); if (seq.length < 2) continue;
    const last = seq[seq.length - 1], items = [];
    // scales: the largest force, moment and corner stress of this opening at the finest step
    let sF = 0, sM = 0, sS = 0;
    for (const s of last.resultants || []) { sF = Math.max(sF, Math.abs(s.Fn), Math.abs(s.Ft)); sM = Math.max(sM, Math.abs(s.Mn)); }
    for (const c of (last.corner && last.corner.list) || []) sS = Math.max(sS, Math.abs(c.compression), Math.abs(c.tension));
    const add = (label, kind, scale, pick) => {
      const vals = seq.map(pick); if (vals.some((v) => !Number.isFinite(v))) return;
      const n = vals.length, change = scale > 0 ? Math.abs(vals[n - 1] - vals[n - 2]) / scale : 0, ex = n >= 3 ? aitken(vals[n - 3], vals[n - 2], vals[n - 1], scale) : null;
      items.push({ label, kind, values: vals, last: vals[n - 1], change, settled: change <= tol, extrapolated: ex === null ? vals[n - 1] : ex, scale });
    };
    for (let i = 0; i < (last.resultants || []).length; i++) {
      const side = last.resultants[i].side;
      add(side + ' Fn', 'force', sF, (o) => o.resultants[i].Fn); add(side + ' Ft', 'force', sF, (o) => o.resultants[i].Ft); add(side + ' Mn', 'moment', sM, (o) => o.resultants[i].Mn);
    }
    const cl = (last.corner && last.corner.list) || [];
    for (let i = 0; i < cl.length; i++) { add(cl[i].key + ' compression', 'stress', sS, (o) => o.corner.list[i].compression); add(cl[i].key + ' tension', 'stress', sS, (o) => o.corner.list[i].tension); }
    const worst = items.reduce((m, it) => Math.max(m, it.change), 0);
    openings.push({ n: last.n, items, worst, settled: worst <= tol });
  }
  const worst = openings.reduce((m, o) => Math.max(m, o.worst), 0);
  return { kind: 'corners', case: runs[0].id, refines, tol, steps: runs.map((r) => ({ refine: r.refine, nodes: r.nodes, ms: r.ms })), openings, worst, settled: openings.length > 0 && worst <= tol, timing: { totalMs: now() - t0 } };
}
