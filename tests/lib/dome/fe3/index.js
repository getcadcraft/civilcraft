/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fe3/index.js: the general shell analysis as a service for the dome generator (0.12 DOME.11, lane fe3). Host-free, no DOM.
 *
 *   shellInput(result, opts)   the plain data a run needs: { d (the resolved design), opt }
 *   runShell(input, onProgress)  all at once (Node, a worker): the result
 *   shellAnalysis(result, opts)  async: a Web Worker in a browser (worker.js, loaded with `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })`),
 *                                else, or when the host refuses workers, in slices on the main thread; progress and cancel:
 *                                const job = shellAnalysis(result, { onProgress }); job.cancel(); await job
 *   vertexField(fe, caseId, name) / colorFn(fe, caseId, name)   per-vertex values of a case for colouring a preview (see the end of this file)
 * design() never runs it: it is on demand (the panel's "Run the shell analysis").
 */
import { startWorker } from '../startworker.js';   // 0.12 DOME.32: direct worker -> blob bootstrap (a cross-origin isolated page) -> the caller's fall-back
import { analysisSteps, runAnalysis } from './analysis.js';
import { drive } from './system.js';
import { EXPANSION_START } from '../forcesin.js';
import { COMBO_PRESETS } from './results.js';
import { msg } from '../words.js';
import { cleanWindTable, specWindTable } from './loads.js';
import { G } from '../membrane.js';
import { bucklingSteps, runBuckling, pickCombination } from './buckling.js';
import { crackedSteps, runCracked } from './cracked.js';
import { imperfectSteps, runImperfect, imperfectConverge, runImperfectConverge } from './nonlin.js';
import { cleanLayers, cleanSoil, cleanGround } from './layers.js';
import { cornersSteps } from './convergence.js';

const runCorners = (d, opt, onProgress) => drive(cornersSteps(d, opt), onProgress);
export { runAnalysis, COMBO_PRESETS, cleanWindTable, specWindTable, runBuckling, runCracked, runImperfect, runImperfectConverge };
/** The three kinds of job a run can be (0.12.1): the shell analysis, the buckling analysis (buckling.js), cracking and creep (cracked.js). */
const STEPS = { analysis: analysisSteps, buckling: bucklingSteps, cracked: crackedSteps, imperfect: imperfectSteps, imperfectConv: imperfectConverge, corners: cornersSteps };
/** Field names a colouring can use. */
export const FIELDS = ['N1', 'N2', 'M1', 'M2', 'sTen', 'sComp', 'disp', 'Naa', 'Nrr', 'Maa', 'Mrr'];

/** What a design() result gives the analysis, plus the person's choices. opts: { detail, windDir, seismicDir, snowDir, onProgress }. */
/** Settings the "More shell checks" panel keeps for every run of the section (fe3shellpanel.js): following, imperfection, tsBeta, soilK, layers. A caller's own opts win. */
let EXTRAS = {};
export function setExtras(o) { EXTRAS = o && typeof o === 'object' ? { ...o } : {}; }

export function shellInput(result, opts = {}) {
  opts = { ...EXTRAS, ...opts };
  const d = result.design, fi = result.forceInput || {}, layout = (result.built && result.built.layout) || {};
  // floors hung on the shell: the closed solutions' ring loads (layout.ring) or, for a ring (which has none: floors.js leaves them on their own walls there), the used floor rows, which carry the
  // slab's outer and inner edge radius so the shell analysis can share the weight between the two walls
  const ring = layout.ring && layout.ring.length ? layout.ring.map((f) => ({ level: f.level, weight: f.weight, load: f.load })) : (layout.floors || []).filter((r) => r.used).map((r) => ({ level: r.level, weight: r.weight, load: r.loadKN, radius: r.radius, loRadius: r.loRadius }));
  const alpha = fi.expansion > 0 ? fi.expansion : EXPANSION_START;
  // a perimeter ramp's weight (ramps.js rows, read only): a line load along its outer edge when the person hangs it on the shell (the choice defaults to the floors' own choice)
  const onShell = opts.rampsOnShell === undefined ? d.floorSupport === 'shell' : !!opts.rampsOnShell, gamma = (d.density * G) / 1e6;
  const ramps = [];
  if (onShell) for (const q of (result.ramps && result.ramps.pramps) || []) {
    if (!q || !q.used || !q.path || !q.path.stations || !(q.volume > 0)) continue;
    const st = q.path.stations, step = Math.max(1, Math.floor(st.length / 200)), path = [];
    for (let i = 0; i < st.length; i += step) path.push([st[i].Po[0], st[i].Po[1], st[i].z - (q.thickness || 0) / 2]);
    const last = st[st.length - 1]; if ((st.length - 1) % step) path.push([last.Po[0], last.Po[1], last.z - (q.thickness || 0) / 2]);
    ramps.push({ n: q.n, weight: (q.volume / 1e9) * (d.density * 9.80665) / 1000, path });
  }
  void gamma;
  const wt = opts.windTable === undefined || opts.windTable === null || opts.windTable === '' ? null : opts.windTable;
  const combos = (Array.isArray(opts.combos) ? opts.combos : []).map((c) => (typeof c === 'string' ? COMBO_PRESETS.find((p) => p.id === c) : c)).filter(Boolean);
  const gam = (v, dflt) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? dflt : Number(v));
  const opt = {
    detail: opts.detail === undefined ? 1 : opts.detail, windDir: Number(opts.windDir) || 0, seismicDir: opts.seismicDir === undefined ? Number(opts.windDir) || 0 : Number(opts.seismicDir) || 0,
    snowDir: opts.snowDir === undefined ? Number(opts.windDir) || 0 : Number(opts.snowDir) || 0, snowUneven: fi.snowUneven || 0, floors: ring, ramps,
    tempUniform: fi.tempUniform || 0, tempGradient: fi.tempGradient || 0, alpha, alphaFrom: fi.expansion > 0 ? 'yours' : 'start', shrinkage: fi.shrinkage || 0,
    // 0.12.1: factors on temperature and shrinkage (rule ids load.factor.temperature / load.factor.shrinkage; a pack may fill them), the combinations, the wind table, the corner distance
    gammaTemp: gam(opts.gammaTemp !== undefined ? opts.gammaTemp : d.gammaTemp, 1), gammaShrink: gam(opts.gammaShrink !== undefined ? opts.gammaShrink : d.gammaShrink, 1), combos,
    windTable: wt, cornerDist: Number(opts.cornerDist) > 0 ? Number(opts.cornerDist) : undefined, openingRefine: Number(opts.openingRefine) > 0 ? Number(opts.openingRefine) : undefined,
    footing: opts.footing === 'spring' ? 'spring' : 'beam', footingEcc: !!opts.footingEcc,
    // 0.12.1 (fe3-nonlinear): what the buckling and the cracking runs read: the case to buckle (default the governing gravity case), the typed tensile strength, creep coefficient and steel modulus
    // (forceInput; the bars and the reduction `knockdown` are in the design), the case to crack (default the long-term one), the cap on passes
    case: opts.bucklingCase || undefined, crackCase: opts.crackCase || undefined, modes: Number(opts.modes) > 0 ? Number(opts.modes) : undefined,
    // 0.12.1 (DOME.33): the wind pressure follows the shell (load stiffness), the imperfection's amplitude in mm (empty = the starting figure, shell thickness / 2)
    barMats: (result.rebar && result.rebar.input && result.rebar.input.values && result.rebar.input.values.mats === 'two') ? 'two' : 'one', tsBeta: Number(opts.tsBeta) > 0 ? Number(opts.tsBeta) : 0,
    layers: cleanLayers(opts.layers), soilK: cleanSoil(opts.soilK), ground: cleanGround({ ground: opts.ground, soilKh: opts.soilKh, earthK0: opts.earthK0, soilGamma: opts.soilGamma }),
    // DOME.33 second pass: the cracking run reads the bars from the bar layout (made again from the raw input in the run); 'typed' = one size and spacing for the whole shell, as before
    barsFrom: opts.barsFrom === 'typed' ? 'typed' : 'layout', raw: result.input || null, spec: result.spec || null,
    following: !!opts.following, imperfection: opts.imperfection === undefined || opts.imperfection === null || opts.imperfection === '' ? undefined : Number(opts.imperfection),
    tensile: fi.tensile || 0, creep: fi.creep || 0, steelModulus: fi.steelModulus || 200000, maxPasses: Number(opts.maxPasses) > 0 ? Number(opts.maxPasses) : undefined,
  };
  return { d, opt };
}
const strip = (res, input) => { res.input = { layers: input.opt.layers || null, soilK: input.opt.soilK || 0, ground: input.opt.ground || null, windDir: input.opt.windDir, seismicDir: input.opt.seismicDir, snowDir: input.opt.snowDir, detail: input.opt.detail, alpha: input.opt.alpha, alphaFrom: input.opt.alphaFrom, floors: input.opt.floors.length, ramps: (input.opt.ramps || []).length, windTable: !!input.opt.windTable, gammaTemp: input.opt.gammaTemp, gammaShrink: input.opt.gammaShrink, cornerDist: input.opt.cornerDist, footing: input.opt.footing, combos: (input.opt.combos || []).map((c) => c.id) }; return res; };
/** Attach the hole-in-a-plate estimates of opening-bending.js (the same openings by number) so the panel shows both. */
const withEstimates = (res, result) => {
  const est = (result && result.openingBending) || [];
  for (const c of res.cases) for (const o of c.openings) o.estimate = est.find((e) => e.n === o.n) || null;
  return res;
};

export function runShell(input, onProgress = null) { return strip(runAnalysis(input.d, input.opt, onProgress), input); }

/** The result of a run on the main thread in slices of about `slice` ms, so the page stays alive. */
function runSliced(input, onProgress, state, slice = 30, kind = 'analysis') {
  return new Promise((resolve, reject) => {
    const gen = STEPS[kind](input.d, input.opt);
    const step = () => {
      if (state.cancelled) return reject(Object.assign(new Error('cancelled'), { cancelled: true }));
      const t0 = Date.now();
      try {
        for (;;) {
          const r = gen.next();
          if (r.done) return resolve(r.value);
          if (onProgress) onProgress(r.value);
          if (Date.now() - t0 > slice) break;
        }
      } catch (e) { return reject(e); }
      setTimeout(step, 0);
    };
    step();
  });
}

/** What a buckling run shows beside its own figure: the closed figure of membrane.js (or the ring's local one of torus.js), a local estimate, and the person's reduction. */
function withClosed(res, result) {
  const f = (result && result.forces) || {}, bk = f.buckling || (f.torus && f.torus.buckling) || null;
  res.closed = bk ? { classical: bk.classical, pressure: bk.pressure, ratio: bk.ratio, reduced: bk.reduced === undefined ? null : bk.reduced, phiDeg: bk.phiDeg, ring: !!(f.torus && f.torus.buckling && !f.buckling) } : null;
  return res;
}
const finish = { analysis: (r, input, result) => withEstimates(strip(r, input), result), buckling: (r, input, result) => withClosed(r, result), cracked: (r) => r, imperfect: (r) => r, imperfectConv: (r) => r, corners: (r) => r };

/**
 * Run a job on a design() result: 'analysis' (the shell analysis), 'buckling' or 'cracked' (0.12.1). → a Promise of the result with `.cancel()` and `.how()`. `opts.worker: false` forces the main thread
 * (a test, a host that refuses workers); `opts.workerUrl` overrides where the worker file is.
 */
export function shellJob(kind, result, opts = {}) {
  const input = shellInput(result, opts), onProgress = opts.onProgress || null, state = { cancelled: false, worker: null, how: '', reject: null };
  const hasWorker = typeof Worker !== 'undefined' && typeof window !== 'undefined' && opts.worker !== false && opts.slices !== true, done = (r) => finish[kind](r, input, result);
  const p = new Promise((resolve, reject) => {
    state.reject = reject;
    const fallback = () => { state.how = 'slices'; runSliced(input, onProgress, state, 30, kind).then((r) => resolve(done(r))).catch(reject); };
    if (!hasWorker) {
      if (typeof window === 'undefined' && opts.slices !== true) { try { state.how = 'direct'; resolve(done(kind === 'analysis' ? runAnalysis(input.d, input.opt, onProgress) : (kind === 'buckling' ? runBuckling : kind === 'imperfect' ? runImperfect : kind === 'imperfectConv' ? runImperfectConverge : kind === 'corners' ? runCorners : runCracked)(input.d, input.opt, onProgress))); } catch (e) { reject(e); } return; }
      return fallback();
    }
    let started = false, w = null;
    w = startWorker(opts.workerUrl || new URL('./worker.js', import.meta.url), { message: { kind, d: input.d, opt: input.opt },
     onmessage: (ev) => {
      const m = ev.data;
      if (m.type === 'progress') { started = true; if (onProgress) onProgress(m.value); } else if (m.type === 'done') { started = true; w.terminate(); resolve(done(m.result)); } else if (m.type === 'error') { w.terminate(); reject(new Error(m.message)); }
     },
     onerror: (ev) => { state.worker = null; if (!started && !state.cancelled) fallback(); else reject(new Error((ev && ev.message) || msg('dome.lib.fe.worker'))); } });   // DOME.32: startWorker has already tried the blob bootstrap
    if (!w) return fallback();
    state.worker = w; state.how = 'worker';
  });
  p.cancel = () => { state.cancelled = true; if (state.worker) { state.worker.terminate(); state.worker = null; } if (state.reject) state.reject(Object.assign(new Error('cancelled'), { cancelled: true })); };
  p.how = () => state.how;
  return p;
}
/** The shell analysis of a design() result (the original entry point). */
export function shellAnalysis(result, opts = {}) { return shellJob('analysis', result, opts); }
/** Linear buckling of the shell on its real shape (buckling.js): { modes: [{ lambda, ... }], closed, ... }. */
export function shellBuckling(result, opts = {}) { return shellJob('buckling', result, opts); }
/** The force at an opening's corner by local refinement (convergence.js). */
export function shellCorners(result, opts = {}) { return shellJob('corners', result, opts); }
/** Imperfect buckling: the limit load of the shell with a first-mode imperfection (nonlin.js). */
export function shellImperfect(result, opts = {}) { return shellJob('imperfect', result, opts); }
/** The imperfect-buckling knock-down on 3 to 4 meshes with the trend and an extrapolated figure (nonlin.js imperfectConverge). */
export function shellImperfectConv(result, opts = {}) { return shellJob('imperfectConv', result, opts); }
/** Cracking with the typed bars and creep (cracked.js). */
export function shellCracking(result, opts = {}) { return shellJob('cracked', result, opts); }

/** Per-vertex values of a field of a case (a Float64Array over the analysis mesh's nodes: fe.mesh.X holds their positions, fe.mesh.T the triangles). */
export function vertexField(fe, caseId, name) {
  const c = fe.cases.find((x) => x.id === caseId);
  return c && c.fields[name] ? c.fields[name] : null;
}
/**
 * A function (x, y, z) -> value for colouring ANY triangle mesh of the same dome by a field (the 3D preview's own triangles, tess.js, are not the analysis mesh):
 * the value at the analysis node nearest the point (a grid of the nodes makes the lookup cheap). Returns null for an unknown field.
 * HOOK for preview3d.js (lane bim owns it): where it paints a triangle, it can call `colorFn(...)` once per redraw, ask the value at the triangle's centre and map it through
 * `ramp(value, lo, hi)` below; the panel's own coloured picture (fe3panel.js) uses the same two functions on the analysis mesh itself.
 */
export function colorFn(fe, caseId, name) {
  const vals = vertexField(fe, caseId, name);
  if (!vals) return null;
  const X = fe.mesh.X, N = fe.mesh.N, cell = Math.max(1, Math.sqrt((bbox(X, N).dx * bbox(X, N).dy) / Math.max(1, N)) * 1.5), grid = new Map();
  const key = (x, y, z) => Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
  for (let n = 0; n < N; n++) { const k = key(X[3 * n], X[3 * n + 1], X[3 * n + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(n); }
  return (x, y, z) => {
    let best = -1, bd = Infinity;
    for (let r = 1; r <= 3 && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
      const l = grid.get(Math.floor(x / cell) + a + ',' + (Math.floor(y / cell) + b) + ',' + (Math.floor(z / cell) + c)); if (!l) continue;
      for (const n of l) { const dd = (X[3 * n] - x) ** 2 + (X[3 * n + 1] - y) ** 2 + (X[3 * n + 2] - z) ** 2; if (dd < bd) { bd = dd; best = n; } }
    }
    return best < 0 ? 0 : vals[best];
  };
}
const bbox = (X, N) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let n = 0; n < N; n++) { x0 = Math.min(x0, X[3 * n]); x1 = Math.max(x1, X[3 * n]); y0 = Math.min(y0, X[3 * n + 1]); y1 = Math.max(y1, X[3 * n + 1]); } return { dx: Math.max(1, x1 - x0), dy: Math.max(1, y1 - y0) }; };
/** A blue (low) to white to red (high) ramp: value, lo, hi -> [r, g, b] 0..255 (diverging about the middle of [lo, hi], or about zero when lo < 0 < hi). */
export function ramp(v, lo, hi) {
  const mid = lo < 0 && hi > 0 ? 0 : (lo + hi) / 2, span = v >= mid ? hi - mid : mid - lo, u = span > 0 ? Math.min(1, Math.abs(v - mid) / span) : 0;
  return v >= mid ? [255, Math.round(255 * (1 - 0.75 * u)), Math.round(255 * (1 - u))] : [Math.round(255 * (1 - u)), Math.round(255 * (1 - 0.55 * u)), 255];
}
