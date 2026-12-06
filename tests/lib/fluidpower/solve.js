/* SPDX-License-Identifier: Apache-2.0 */
/**
 * solve.js: compile a circuit into an ODE with discrete modes, integrate it with located events, find its steady operating point (FX.760).
 * DOM-free, 64-bit, no packages. Written for this engine; lib/sys is not used (decision and reasons in docs/fluid-power/engine.md).
 *
 * MODEL. Every net is a node. A node pressure is a state (gauge Pa) unless a tank / air supply fixes it. Parts add flow out of a node
 * (S.Q), chamber volume (S.V) and chamber volume rate (S.DV). Node continuity (lumped, no DAE; a node with no volume gets minNodeVolume):
 *   oil  dp/dt = beta_e(p) / V * (-sum q - dV/dt)                                       (Merritt 1967 ch. 2, the continuity equation with compressibility)
 *   air  dp/dt = (n R T / V) (-sum mdot) - (n p_abs / V) dV/dt                          (ideal gas, polytropic index n, T constant; n = 1 isothermal)
 * Parts own further states (piston x, v; motor speed; line flow; accumulator oil volume) and discrete modes (piston moving or held,
 * accumulator active or empty).
 *
 * INTEGRATOR. TR-BDF2 (Bank, Rose, Fichtner, Coughran, Smith 1985: one trapezoidal stage to t + gamma h, one BDF2 stage to t + h,
 * gamma = 2 - sqrt 2): second order, L-stable, so oil compliance stiffness does not ring and a true oscillation (mass on an oil
 * spring) is damped only by its physics. Error estimate after Hosea and Shampine 1996 (a combination of the three derivative values),
 * filtered through the stage matrix as they advise for stiff problems. Newton with a finite-difference Jacobian reused within the step.
 *
 * EVENTS. A part exposes guard functions g_k(x, t) (sign = which side). After an accepted step a flipped sign is LOCATED: the step is
 * re-taken with trial lengths (secant and bisection) until the bracket is shorter than eventTol; the solution is landed just past the
 * crossing, the owning part switches its mode (and may reset states, e.g. piston velocity to zero at an end stop), the event is
 * listed. Input breakpoints (kinks of piecewise-linear signals) and valve overlap crossings are landed on exactly.
 *
 *   simulate(circuit, opts) -> { ok, t[], series {}, units {}, events [{ t, part, what }], problems [], stats }
 *   steady(circuit, opts)   -> { ok, p {net: Pa}, values {}, problems, stats }      valves at their start positions, pistons locked
 * opts: tEnd, maxStep, rtol (1e-6), atolScale (1e-8), eventTol (1e-9 s), minNodeVolume (1e-6 m3), maxSteps (3e6), init 'zero' | 'steady'
 */
import { validate, normalize, PART_DEFS, pwl, problem } from './circuit.js';
import { bulkEff } from './media.js';
import { msg } from './messages.js';

const GAMMA = 2 - Math.SQRT2;
const C1 = 1 / (GAMMA * (2 - GAMMA)), C2 = (1 - GAMMA) ** 2 / (GAMMA * (2 - GAMMA)), C3 = (1 - GAMMA) / (2 - GAMMA);
const DEST = (-3 * GAMMA * GAMMA + 4 * GAMMA - 2) / (12 * (2 - GAMMA));
const PSCALE = 1e5;

/* ---------------------------------------------------------------- linear algebra */
function luFactor(A, n) {
  const piv = new Int32Array(n);
  for (let c = 0; c < n; c++) {
    let p = c, best = Math.abs(A[c * n + c]);
    for (let r = c + 1; r < n; r++) { const v = Math.abs(A[r * n + c]); if (v > best) { best = v; p = r; } }
    if (!(best > 1e-300)) return null;
    piv[c] = p;
    if (p !== c) for (let k = 0; k < n; k++) { const t = A[c * n + k]; A[c * n + k] = A[p * n + k]; A[p * n + k] = t; }
    const d = A[c * n + c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] / d; A[r * n + c] = f;
      if (f !== 0) for (let k = c + 1; k < n; k++) A[r * n + k] -= f * A[c * n + k];
    }
  }
  return { A, piv, n };
}
function luSolve(L, b) { // solves in place
  const { A, piv, n } = L;
  for (let c = 0; c < n; c++) { const p = piv[c]; if (p !== c) { const t = b[c]; b[c] = b[p]; b[p] = t; } for (let r = c + 1; r < n; r++) b[r] -= A[r * n + c] * b[c]; }
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r * n + k] * b[k]; b[r] = s / A[r * n + r]; }
  return b;
}
const matI = (J, n, a) => { const M = new Float64Array(n * n); for (let i = 0; i < n * n; i++) M[i] = -a * J[i]; for (let i = 0; i < n; i++) M[i * n + i] += 1; return M; };

/* ---------------------------------------------------------------- compile */
export function compile(circuit, opts = {}) {
  const v = validate(circuit);
  if (!v.ok) return { ok: false, problems: v.problems };
  const c = normalize(circuit);
  const med = c.medium, air = med.kind === 'air';
  const nets = c.nets, nNodes = nets.length + 1;
  const nodeOf = {};
  nets.forEach((n, i) => n.ports.forEach((r) => { nodeOf[r] = i + 1; }));
  const inputPts = new Map(), loadsBy = new Map();
  for (const i of c.inputs) inputPts.set(i.part + '|' + i.signal, i.points.map((q) => [q[0], q[1]]));
  for (const l of c.loads) (loadsBy.get(l.part) || loadsBy.set(l.part, []).get(l.part)).push(l);
  const lock = { on: false };
  const insts = [], fixedP = [], fixedW = [];
  const fixedNode = new Set();
  for (const pt of c.parts) {
    const def = PART_DEFS[pt.type];
    const node = {};
    for (const q of pt.ports) node[q] = nodeOf[pt.id + '.' + q];
    const ls = loadsBy.get(pt.id) || [];
    const fT = ls.filter((l) => l.force).map((l) => pwl(l.force)), tT = ls.filter((l) => l.torque).map((l) => pwl(l.torque));
    const ctx = {
      id: pt.id, p: pt.p, med, node, lock,
      sig: (name) => { const pts = inputPts.get(pt.id + '|' + name); return pts ? pwl(pts) : null; },
      pointsOf: (name) => inputPts.get(pt.id + '|' + name) || null,
      load: { mass: ls.reduce((s, l) => s + (l.mass || 0), 0), inertia: ls.reduce((s, l) => s + (l.inertia || 0), 0), force: (t) => { let s = 0; for (const f of fT) s += f(t); return s; }, torque: (t) => { let s = 0; for (const f of tT) s += f(t); return s; } },
    };
    const inst = def.build(ctx);
    inst.id = pt.id; inst.type = pt.type; inst.nx = inst.nx || 0; inst.ng = inst.ng || 0;
    insts.push(inst);
    if (inst.fix) { (inst.fix.kind === 'p' ? fixedP : fixedW).push(inst.fix); fixedNode.add(inst.fix.node); }
  }
  // state layout
  const freeNodes = [];
  for (let n = 1; n < nNodes; n++) if (!fixedNode.has(n) && !nets[n - 1].ports.some((r) => { const [pid, pn] = [r.slice(0, r.lastIndexOf('.')), r.slice(r.lastIndexOf('.') + 1)]; const d = PART_DEFS[c.parts.find((q) => q.id === pid).type]; return d.ports.find((q) => q.name === pn).domain === 'shaft'; })) freeNodes.push(n);
  const nIdx = new Int32Array(nNodes).fill(-1);
  freeNodes.forEach((n, i) => { nIdx[n] = i; });
  let nx = freeNodes.length;
  const x0 = [], scale = [], names = [];
  for (const n of freeNodes) { x0.push(0); scale.push(PSCALE); names.push(nets[n - 1].id + '.p'); }
  let ng = 0;
  for (const i of insts) {
    i.o = nx; i.k0 = ng; nx += i.nx; ng += i.ng;
    if (i.nx) for (let k = 0; k < i.nx; k++) { x0.push(i.x0[k]); scale.push(i.scale[k]); names.push(i.names[k]); }
  }
  const initial = c.run.initial || {};
  for (const n of freeNodes) { const id = nets[n - 1].id; if (initial[id] !== undefined && Number.isFinite(initial[id])) x0[nIdx[n]] = initial[id]; }
  const S = { P: new Float64Array(nNodes), Q: new Float64Array(nNodes), V: new Float64Array(nNodes), DV: new Float64Array(nNodes), W: new Float64Array(nNodes), med };
  const Vmin = opts.minNodeVolume !== undefined ? opts.minNodeVolume : (c.run.minNodeVolume || 1e-6);
  const nAir = med.n, RT = air ? med.R * med.temperature : 0;
  const model = {
    ok: true, c, med, air, insts, freeNodes, nIdx, nx, ng, x0: Float64Array.from(x0), scale: Float64Array.from(scale), names, S, lock, nets, nNodes, Vmin, fixedP, fixedW, problems: v.problems,
    setState(X, t) {
      const P = S.P; P[0] = 0;
      for (let i = 0; i < freeNodes.length; i++) P[freeNodes[i]] = X[i];
      for (const f of fixedP) P[f.node] = f.f(t);
      for (const f of fixedW) S.W[f.node] = f.f(t);
    },
    rhs(X, t, dX) {
      this.setState(X, t);
      S.Q.fill(0); S.V.fill(0); S.DV.fill(0);
      for (const i of insts) i.rhs(S, X, dX, t);
      for (let k = 0; k < freeNodes.length; k++) {
        const n = freeNodes[k], V = Math.max(S.V[n], Vmin);
        if (air) dX[k] = (nAir * RT / V) * (-S.Q[n]) - (nAir * (S.P[n] + med.pAtm) / V) * S.DV[n];
        else dX[k] = bulkEff(med, S.P[n]) / V * (-S.Q[n] - S.DV[n]);
      }
    },
    guards(X, t, g) { this.setState(X, t); for (const i of insts) if (i.ng) i.guard(S, X, t, g, i.k0); },
    settle(X, t) { this.setState(X, t); for (const i of insts) if (i.settle) i.settle(S, X, t); },
    /** fills named series for state X at time t */
    record(X, t, o) {
      this.setState(X, t);
      S.Q.fill(0); S.V.fill(0); S.DV.fill(0);
      const tmp = new Float64Array(nx);
      for (const i of insts) i.rhs(S, X, tmp, t);
      for (let n = 1; n < nNodes; n++) if (nIdx[n] >= 0 || fixedP.some((f) => f.node === n)) o[nets[n - 1].id + '.p'] = S.P[n];
      for (let k = 0; k < nx; k++) if (k >= freeNodes.length) o[names[k]] = X[k];
      for (const i of insts) if (i.out) i.out(S, X, t, o);
    },
  };
  return model;
}

/* ---------------------------------------------------------------- integrator pieces */
function jacobian(model, X, t, f0) {
  const n = model.nx, J = new Float64Array(n * n), Xp = Float64Array.from(X), fp = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const dx = 1e-7 * Math.max(Math.abs(X[j]), model.scale[j]);
    Xp[j] = X[j] + dx; model.rhs(Xp, t, fp); Xp[j] = X[j];
    for (let i = 0; i < n; i++) J[i * n + j] = (fp[i] - f0[i]) / dx;
  }
  return J;
}

class Stepper {
  constructor(model, rtol, atolScale) {
    this.m = model; this.n = model.nx; this.rtol = rtol;
    this.atol = Float64Array.from(model.scale, (s) => atolScale * s);
    this.fn = new Float64Array(this.n); this.stats = { newton: 0, jac: 0, fail: 0 };
    this.J = null; this.age = 0; // Jacobian reused over steps (modified Newton); refreshed after 8 steps, a failure or an event
  }
  wt(X, Y) { const w = new Float64Array(this.n); for (let i = 0; i < this.n; i++) w[i] = this.atol[i] + this.rtol * Math.max(Math.abs(X[i]), Math.abs(Y ? Y[i] : 0)); return w; }
  /** Newton for  Z - rhsConst - a h f(Z, tz) = 0 */
  newton(Z, tz, a, h, rhsConst, J, wt) {
    const n = this.n, m = this.m, f = new Float64Array(n);
    let lu = luFactor(matI(J, n, a * h), n);
    if (!lu) return null;
    let Jc = J, refreshed = false;
    for (let it = 0; it < 14; it++) {
      m.rhs(Z, tz, f); this.stats.newton++;
      const G = new Float64Array(n);
      for (let i = 0; i < n; i++) G[i] = Z[i] - rhsConst[i] - a * h * f[i];
      luSolve(lu, G);
      let mx = 0;
      for (let i = 0; i < n; i++) { Z[i] -= G[i]; if (!Number.isFinite(Z[i])) return null; const r = Math.abs(G[i]) / wt[i]; if (r > mx) mx = r; }
      if (mx < 0.02) return { lu, f };
      if (it === 4 && !refreshed) { m.rhs(Z, tz, f); Jc = jacobian(m, Z, tz, f); this.J = Jc; this.age = 0; this.stats.jac++; lu = luFactor(matI(Jc, n, a * h), n); if (!lu) return null; refreshed = true; }
    }
    return null;
  }
  /** One TR-BDF2 step from (Xn, tn) of length h. fn = f(Xn, tn); J its Jacobian. → { X, f, err } or null */
  step(Xn, tn, h, fn, J0) {
    const n = this.n, m = this.m;
    if (J0) { this.J = J0; this.age = 0; } else if (!this.J || this.age >= 8) { this.J = jacobian(m, Xn, tn, fn); this.age = 0; this.stats.jac++; }
    const J = this.J; this.age++;
    const Xg = new Float64Array(n), rc1 = new Float64Array(n);
    const wt0 = this.wt(Xn);
    for (let i = 0; i < n; i++) { Xg[i] = Xn[i] + GAMMA * h * fn[i]; rc1[i] = Xn[i] + (GAMMA * h / 2) * fn[i]; }
    const s1 = this.newton(Xg, tn + GAMMA * h, GAMMA / 2, h, rc1, J, wt0);
    if (!s1) return null;
    const X1 = new Float64Array(n), rc2 = new Float64Array(n);
    for (let i = 0; i < n; i++) { X1[i] = Xg[i] + (1 - GAMMA) * h * s1.f[i]; rc2[i] = C1 * Xg[i] - C2 * Xn[i]; }
    const s2 = this.newton(X1, tn + h, C3, h, rc2, J, this.wt(Xn, Xg));
    if (!s2) return null;
    const f1 = new Float64Array(n); m.rhs(X1, tn + h, f1);
    const est = new Float64Array(n);
    for (let i = 0; i < n; i++) est[i] = h * DEST * (fn[i] / GAMMA - s1.f[i] / (GAMMA * (1 - GAMMA)) + f1[i] / (1 - GAMMA));
    luSolve(s2.lu, est);
    const wt = this.wt(Xn, X1);
    let s = 0; for (let i = 0; i < n; i++) { const r = est[i] / wt[i]; s += r * r; }
    return { X: X1, f: f1, err: n ? Math.sqrt(s / n) : 0 };
  }
}

const sgn = (g) => (g < 0 ? -1 : 1);
const unitFor = (name, med) => {
  const k = name.slice(name.lastIndexOf('.') + 1);
  if (k === 'p' || k === 'pgas') return 'Pa';
  if (k === 'x') return 'm'; if (k === 'v') return 'm/s'; if (k === 'w') return 'rad/s'; if (k === 'F') return 'N'; if (k === 'T') return 'N m';
  if (k === 'Vo') return 'm3'; if (k === 'pos') return '1';
  if (k[0] === 'q') return med.kind === 'air' ? 'kg/s' : 'm3/s';
  return '';
};

/* ---------------------------------------------------------------- simulate */
export function simulate(circuit, opts = {}) {
  try { return simulateRun(circuit, opts); } catch (e) { return { ok: false, t: [], series: {}, units: {}, events: [], problems: [problem('engine.exception', 'error', msg('fluidpower.say.engine.exception', { message: e && e.message ? e.message : String(e) }), [], {})], stats: {} }; }
}
function simulateRun(circuit, opts) {
  const t0 = Date.now();
  const model = compile(circuit, opts);
  if (!model.ok) return { ok: false, t: [], series: {}, units: {}, events: [], problems: model.problems, stats: {} };
  const run = model.c.run;
  const tEnd = opts.tEnd !== undefined ? opts.tEnd : run.tEnd, maxStep = opts.maxStep !== undefined ? opts.maxStep : run.maxStep;
  const rtol = opts.rtol || 1e-6, eventTol = opts.eventTol || 1e-9, maxSteps = opts.maxSteps || 1e6, maxEvents = opts.maxEvents || 20000;
  const problems = model.problems.filter((p) => p.severity === 'warning');
  const events = [];
  const n = model.nx;
  let X = Float64Array.from(model.x0), t = 0;
  const bad = (code, text) => problems.push(problem(code, 'error', text, [], { t }));
  if ((opts.init || run.init) === 'steady') {
    const st = steadyOn(model, X);
    if (st.ok) X = st.X; else problems.push(...st.problems);
  }
  model.settle(X, 0);
  // breakpoints
  const brk = new Map();
  const addBrk = (tb, part, what) => { if (tb > 1e-12 && tb < tEnd - 1e-12) { const key = Math.round(tb * 1e12); const e = brk.get(key) || { t: tb, list: [] }; if (part) e.list.push({ part, what }); brk.set(key, e); } };
  const kinks = (pts) => { const out = []; for (let k = 0; k < pts.length; k++) { const sb = k === 0 ? 0 : (pts[k][0] > pts[k - 1][0] ? (pts[k][1] - pts[k - 1][1]) / (pts[k][0] - pts[k - 1][0]) : Infinity), sa = k === pts.length - 1 ? 0 : (pts[k + 1][0] > pts[k][0] ? (pts[k + 1][1] - pts[k][1]) / (pts[k + 1][0] - pts[k][0]) : Infinity); if (sb !== sa) out.push(pts[k]); } return out; };
  for (const i of model.c.inputs) for (const p of kinks(i.points)) addBrk(p[0], i.part, msg('fluidpower.say.break.input', { signal: i.signal, value: Number(p[1].toPrecision(6)) }));
  for (const l of model.c.loads) for (const key of ['force', 'torque']) if (l[key]) for (const p of kinks(l[key])) addBrk(p[0], l.part, msg('fluidpower.say.break.load', { field: key, value: Number(p[1].toPrecision(6)) }));
  for (const i of model.insts) if (i.breaks) for (const b of i.breaks(tEnd)) addBrk(b.t, i.id, b.what);
  const breaks = [...brk.values()].sort((a, b) => a.t - b.t);
  breaks.push({ t: tEnd, list: [] });
  let bi = 0;
  // guards
  const ng = model.ng, g = new Float64Array(ng), sg = new Int8Array(ng);
  const resign = (Xs, ts) => { model.guards(Xs, ts, g); for (let k = 0; k < ng; k++) sg[k] = sgn(g[k]); };
  resign(X, 0);
  // series
  const T = [], series = {}, units = {};
  const cav = new Set();
  const sample = (Xs, ts) => {
    const o = {}; model.record(Xs, ts, o);
    if (T.length === 0) for (const k of Object.keys(o)) { series[k] = []; units[k] = unitFor(k, model.med); }
    T.push(ts);
    for (const k of Object.keys(series)) series[k].push(o[k] === undefined ? NaN : o[k]);
    if (!model.air) for (let q = 0; q < model.freeNodes.length; q++) { const nid = model.nets[model.freeNodes[q] - 1].id; if (!cav.has(nid) && Xs[q] + model.med.pAtm < model.med.vaporPressure) { cav.add(nid); problems.push(problem('cavitation', 'warning', `Net ${nid} fell below the oil vapor pressure at t = ${ts.toPrecision(5)} s; cavitation is not modeled, results after this are not reliable.`, [{ kind: 'net', id: nid }], { t: ts })); } }
  };
  sample(X, 0);
  const stp = new Stepper(model, rtol, opts.atolScale || 1e-8);
  const f = new Float64Array(n);
  model.rhs(X, 0, f);
  let h = Math.min(maxStep, 1e-6), steps = 0, rejected = 0, located = 0;
  while (t < tEnd - 1e-13 * Math.max(1, tEnd)) {
    if (++steps > maxSteps) { bad('maxSteps', msg('fluidpower.say.run.max_steps', { t: t.toPrecision(5), steps: maxSteps })); break; }
    while (bi < breaks.length - 1 && breaks[bi].t <= t + 1e-12) bi++;
    const nb = breaks[bi].t;
    let hh = Math.min(h, maxStep, nb - t);
    if (nb - t - hh < 0.1 * hh) hh = nb - t;
    const r = stp.step(X, t, hh, f);
    if (!r) { rejected++; stp.stats.fail++; stp.J = null; h = hh / 4; if (h < 1e-14) { bad('noconverge', msg('fluidpower.say.run.no_step', { t: t.toPrecision(5) })); break; } continue; }
    if (r.err > 1 && hh > 1e-13) { rejected++; h = hh * Math.min(0.5, Math.max(0.2, 0.9 * Math.pow(r.err, -1 / 3))); continue; }
    // guards
    let X1 = r.X, f1 = r.f, tH = hh;
    model.guards(X1, t + hh, g);
    let flipped = false;
    for (let k = 0; k < ng; k++) if (sgn(g[k]) !== sg[k]) { flipped = true; break; }
    let landed = false;
    if (flipped) {
      // locate: bracket [0, hh]
      const gk = new Float64Array(ng); const g0 = new Float64Array(ng);
      model.guards(X, t, g0);
      let first = -1, bestT = Infinity;
      for (let k = 0; k < ng; k++) if (sgn(g[k]) !== sg[k]) { const tt = g0[k] / (g0[k] - g[k]); if (!(tt >= bestT)) { bestT = tt; first = k; } }
      let lo = 0, hi = hh, glo = g0[first], ghi = g[first], Xhi = X1, fhi = f1, it = 0;
      while (hi - lo > eventTol && it++ < 80) {
        let tr = it % 2 === 1 && glo !== ghi ? lo + (hi - lo) * glo / (glo - ghi) : 0.5 * (lo + hi);
        tr = Math.min(hi - 0.05 * (hi - lo), Math.max(lo + 0.05 * (hi - lo), tr));
        const rr = stp.step(X, t, tr, f);
        if (!rr) { lo = lo + 0.5 * (tr - lo); continue; }
        model.guards(rr.X, t + tr, gk);
        let fl = false; for (let k = 0; k < ng; k++) if (sgn(gk[k]) !== sg[k]) { fl = true; break; }
        if (fl) { hi = tr; Xhi = rr.X; fhi = rr.f; ghi = gk[first]; } else { lo = tr; glo = gk[first]; }
      }
      located++;
      X1 = Xhi; f1 = fhi; tH = hi; landed = true;
    }
    X = X1; t += tH;
    if (landed) {
      model.guards(X, t, g);
      model.setState(X, t);
      const fl = [];
      for (let k = 0; k < ng; k++) if (sgn(g[k]) !== sg[k]) fl.push([k, sgn(g[k]) - sg[k] > 0 ? 1 : -1]);
      for (const [k, dir] of fl) {
        const inst = model.insts.find((q) => q.ng && k >= q.k0 && k < q.k0 + q.ng);
        const what = inst.event ? inst.event(k - inst.k0, dir, model.S, X, t) : null;
        if (what) events.push({ t, part: inst.id, what });
      }
      if (events.length > maxEvents) { bad('maxEvents', msg('fluidpower.say.run.max_events', { t: t.toPrecision(5), events: maxEvents })); break; }
      model.rhs(X, t, f); resign(X, t); stp.J = null;
      h = Math.min(h, Math.max(tH, 1e-9) * 2);
    } else {
      f.set(f1);
      h = Math.min(maxStep, hh * Math.min(5, Math.max(0.2, 0.9 * Math.pow(Math.max(r.err, 1e-10), -1 / 3))));
    }
    // breakpoint reached: list its events
    if (Math.abs(t - nb) < 1e-12 * Math.max(1, nb) && bi < breaks.length - 1) {
      for (const e of breaks[bi].list) events.push({ t: nb, part: e.part, what: e.what });
      t = nb;
      if (!landed) { model.rhs(X, t, f); } // the signals may change slope here; derivative taken at the break
      bi++;
    }
    sample(X, t);
    if (opts.onProgress) opts.onProgress(t, tEnd, steps);   // FX.760 diagram lane: the page's worker reports progress with this
  }
  const ok = !problems.some((p) => p.severity === 'error');
  events.sort((a, b) => a.t - b.t);
  return { ok, t: T, series, units, events, problems, stats: { steps, rejected, located, newton: stp.stats.newton, jacobians: stp.stats.jac, samples: T.length, ms: Date.now() - t0, states: n } };
}

/* ---------------------------------------------------------------- steady operating point */
function steadyOn(model, Xstart) {
  const n = model.nx, m = model;
  const X = Float64Array.from(Xstart), f = new Float64Array(n), problems = [];
  m.lock.on = true;
  m.settle(X, 0);
  const ng = m.ng, g = new Float64Array(ng), sg = new Int8Array(ng);
  const resign = () => { m.guards(X, 0, g); for (let k = 0; k < ng; k++) sg[k] = sgn(g[k]); };
  resign();
  const stp = new Stepper(m, 1e-9, 1e-12);
  let h = 1e-4, it = 0, done = false;
  while (it++ < 600) {
    // backward Euler pseudo-time step: Z - X - h f(Z) = 0
    const Z = Float64Array.from(X), rc = Float64Array.from(X);
    m.rhs(Z, 0, f);
    let J = jacobian(m, Z, 0, f), ok = false, iters = 0;
    for (let k = 0; k < 14; k++) {
      iters++;
      m.rhs(Z, 0, f);
      const G = new Float64Array(n); for (let i = 0; i < n; i++) G[i] = Z[i] - rc[i] - h * f[i];
      const lu = luFactor(matI(J, n, h), n); if (!lu) break;
      luSolve(lu, G);
      let mx = 0; for (let i = 0; i < n; i++) { Z[i] -= G[i]; mx = Math.max(mx, Math.abs(G[i]) / (1e-9 * m.scale[i] + 1e-12 * Math.abs(Z[i]))); }
      if (!Number.isFinite(mx)) break;
      if (mx < 1) { ok = true; break; }
      m.rhs(Z, 0, f); J = jacobian(m, Z, 0, f);
    }
    if (!ok) { h /= 4; if (h < 1e-12) break; continue; }
    let dmax = 0; for (let i = 0; i < n; i++) dmax = Math.max(dmax, Math.abs(Z[i] - X[i]) / (1e-9 * m.scale[i]));
    X.set(Z);
    m.guards(X, 0, g);
    let fl = false; for (let k = 0; k < ng; k++) if (sgn(g[k]) !== sg[k]) fl = true;
    if (fl) {
      m.setState(X, 0);
      for (let k = 0; k < ng; k++) if (sgn(g[k]) !== sg[k]) { const inst = m.insts.find((q) => q.ng && k >= q.k0 && k < q.k0 + q.ng); if (inst.event) inst.event(k - inst.k0, sgn(g[k]) - sg[k] > 0 ? 1 : -1, m.S, X, 0); }
      resign(); h = Math.max(1e-4, h / 8); continue;
    }
    if (h > 1e5 && dmax < 1) { done = true; break; }
    h *= iters <= 4 ? 4 : 1.5;
  }
  m.lock.on = false;
  void stp;
  if (!done) problems.push(problem('steady.noconverge', 'error', msg('fluidpower.say.steady.no_converge'), [], {}));
  return { ok: done, X, problems };
}

export function steady(circuit, opts = {}) {
  try { return steadyRun(circuit, opts); } catch (e) { return { ok: false, p: {}, values: {}, problems: [problem('engine.exception', 'error', msg('fluidpower.say.engine.exception', { message: e && e.message ? e.message : String(e) }), [], {})], stats: {} }; }
}
function steadyRun(circuit, opts) {
  const model = compile(circuit, opts);
  if (!model.ok) return { ok: false, p: {}, values: {}, problems: model.problems, stats: {} };
  const r = steadyOn(model, model.x0);
  const o = {};
  model.lock.on = true; model.record(r.X, 0, o); model.lock.on = false;
  const p = {}; for (const k of Object.keys(o)) if (k.endsWith('.p') && model.nets.some((n) => n.id + '.p' === k)) p[k.slice(0, -2)] = o[k];
  return { ok: r.ok, p, values: o, x: Array.from(r.X), problems: [...model.problems.filter((q) => q.severity === 'warning'), ...r.problems], stats: { states: model.nx } };
}
