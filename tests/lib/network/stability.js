/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stability.js — transient (rotor angle) stability by the swing equations, classical model (0.12 EC.11; DOM-free; per unit on the system base).
 * Method: the classical multi-machine model of any power-systems text (Kundur, "Power System Stability and Control", sec. 13.1-13.2;
 * Anderson & Fouad, "Power System Control and Stability", ch. 2; Grainger & Stevenson ch. 16): each machine is a constant voltage E' behind its
 * transient reactance x'd, mechanical power stays constant, loads are constant admittances taken from the solved load flow, and the network is
 * reduced to the machines' internal nodes (Kron) once for each stage: before the fault, during it, and after it is cleared.
 *     dδ/dt = ω0 Δω        2H dΔω/dt = Pm − Pe − D Δω        Pe_i = Re( E_i · conj( Σ_j Yred_ij E_j ) )        ω0 = 2π f, Δω in per unit
 * integrated by the classical fourth-order Runge-Kutta rule with a fixed step, the stage changes landing exactly on a step.
 * The fault is a three-phase short at a bus (through zf when given), cleared at `clear` seconds, optionally by opening branches.
 * It answers the first-swing question only: no exciter, governor, damper windings or saliency. "Stable" means no machine pair is ever more
 * than 180° apart; that is a screening rule, not a proof.
 *
 *   machines: [{ id, bus, H (s, on the system base), xd1 (pu, system base), D?, infinite? }]     (several at one bus share its generation by H unless P, Q are given)
 *   transientStability(sys, lf, { machines, f = 50, fault: { bus, at = 0, clear, trip?: [branch id], zf?: [r, x] }, tEnd = 3, dt = 0.005 })
 *     → { ok, t: [s], delta: { id: [deg] }, speed: { id: [pu] }, E: { id: { mag, delta0 } }, Pm: { id }, stable, spread (deg, largest), tLost, problems }
 *   criticalClearingTime(sys, lf, opts, { lo = 0, hi = 2, tol = 1e-3 }) → { cct, stableAt, unstableAt }     by bisection on `clear`
 */
import { buildYbus } from './power.js';
import { cadd, csub, cmul, cdiv, cabs, carg, cconj, cinvert, problem, msg } from './numeric.js';

const DEG = Math.PI / 180;

function networkY(sys, lf, skip = new Set()) {
  const live = { ...sys, branches: sys.branches.filter((b) => !skip.has(b.id)) };
  const { G, B, idx } = buildYbus(live), n = sys.buses.length;
  const Y = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => [G[i][j], B[i][j]]));
  sys.buses.forEach((b, i) => { const V = lf.buses[b.id].V, v2 = V * V; if (b.Pd || b.Qd) Y[i][i] = cadd(Y[i][i], [(b.Pd || 0) / v2, -(b.Qd || 0) / v2]); });   // load as a constant admittance (P − jQ)/V²
  return { Y, idx };
}

/** Reduce to the machines' internal nodes. faultBus = index of a solidly faulted bus (removed), or −1; zf adds a shunt instead. */
function reduce(Y, mach, faultBus, zf) {
  const n = Y.length, m = mach.length, keep = [];
  const Yn = Y.map((r) => r.map((v) => [v[0], v[1]]));
  mach.forEach((g) => { Yn[g.k][g.k] = cadd(Yn[g.k][g.k], g.y); });
  if (faultBus >= 0 && zf) Yn[faultBus][faultBus] = cadd(Yn[faultBus][faultBus], cdiv([1, 0], zf));
  for (let i = 0; i < n; i++) if (!(i === faultBus && !zf)) keep.push(i);
  const inv = cinvert(keep.map((i) => keep.map((j) => Yn[i][j])));
  if (!inv) return null;
  const pos = new Map(keep.map((i, p) => [i, p]));
  const R = Array.from({ length: m }, () => Array.from({ length: m }, () => [0, 0]));
  for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) {
    const pa = pos.get(mach[a].k), pb = pos.get(mach[b].k);
    let v = a === b ? mach[a].y : [0, 0];
    if (pa !== undefined && pb !== undefined) v = csub(v, cmul(cmul(mach[a].y, inv[pa][pb]), mach[b].y));   // Ygg − Ygn Ynn⁻¹ Yng, with Ygn = −y
    R[a][b] = v;
  }
  return R;
}

export function transientStability(sys, lf, opts = {}) {
  const problems = [], f = opts.f || 50, w0 = 2 * Math.PI * f, tEnd = opts.tEnd || 3, fault = opts.fault || null;
  const fail = (code, text) => ({ ok: false, problems: [problem(code, 'error', text, [{ kind: 'system', id: 'all' }])] });
  if (!lf || !lf.ok) return fail('stability.loadflow', msg('ccnet.stab.loadflow'));
  const list = (opts.machines || []).filter((g) => g && g.bus != null);
  if (list.length < 2) return fail('stability.machines', msg('ccnet.stab.machines'));
  const { Y, idx } = networkY(sys, lf);
  // each machine's share of its bus's generation
  const atBus = new Map(); for (const g of list) { if (!idx.has(g.bus)) return fail('stability.bus', msg('ccnet.stab.bus', { id: g.id, bus: g.bus })); (atBus.get(g.bus) || atBus.set(g.bus, []).get(g.bus)).push(g); }
  const mach = [];
  for (const g of list) {
    if (!(g.xd1 > 0)) return fail('stability.xd', msg('ccnet.stab.xd', { id: g.id }));
    if (!g.infinite && !(g.H > 0)) return fail('stability.h', msg('ccnet.stab.h', { id: g.id }));
    const k = idx.get(g.bus), b = sys.buses[k], r = lf.buses[b.id], group = atBus.get(g.bus);
    const Sg = [r.P + (b.Pd || 0), r.Q + (b.Qd || 0)], tot = group.reduce((a, x) => a + (x.infinite ? 1 : x.H), 0), share = (g.infinite ? 1 : g.H) / tot;
    const S = g.P != null ? [g.P, g.Q || 0] : [Sg[0] * share, Sg[1] * share];
    const V = r.Vc, I = cconj(cdiv(S, V)), E = cadd(V, cmul([g.ra || 0, g.xd1], I));
    mach.push({ id: g.id, k, y: cdiv([1, 0], [g.ra || 0, g.xd1]), H: g.infinite ? Infinity : g.H, D: g.D || 0, Em: cabs(E), d0: carg(E), Pm: 0 });
  }
  const m = mach.length;
  const pre = reduce(Y, mach, -1, null);
  if (!pre) return fail('stability.singular', msg('ccnet.stab.singular'));
  const Pe = (R, d) => { const E = mach.map((g, i) => [g.Em * Math.cos(d[i]), g.Em * Math.sin(d[i])]), out = new Array(m); for (let i = 0; i < m; i++) { let s = [0, 0]; for (let j = 0; j < m; j++) s = cadd(s, cmul(R[i][j], E[j])); out[i] = cmul(E[i], cconj(s))[0]; } return out; };
  const d0 = mach.map((g) => g.d0), P0 = Pe(pre, d0); mach.forEach((g, i) => { g.Pm = P0[i]; });
  let during = pre, post = pre, tOn = Infinity, tOff = Infinity;
  if (fault) {
    const fk = idx.get(fault.bus); if (fk == null) return fail('stability.faultbus', msg('ccnet.stab.faultbus', { at: fault.bus }));
    tOn = Math.max(0, fault.at || 0); tOff = tOn + Math.max(0, fault.clear ?? 0.1);
    during = reduce(Y, mach, fk, fault.zf && (fault.zf[0] || fault.zf[1]) ? fault.zf : null);
    const trip = new Set(fault.trip || []);
    post = trip.size ? reduce(networkY(sys, lf, trip).Y, mach, -1, null) : pre;
    if (!during || !post) return fail('stability.singular', msg('ccnet.stab.singularfault'));
  }
  const stage = (t) => (t < tOn - 1e-12 ? pre : t < tOff - 1e-12 ? during : post);
  const deriv = (R, d, w) => { const p = Pe(R, d); return [w.map((x) => w0 * x), mach.map((g, i) => (Number.isFinite(g.H) ? (g.Pm - p[i] - g.D * w[i]) / (2 * g.H) : 0))]; };
  const dtMax = opts.dt || 0.005, t = [0], delta = mach.map((g) => [g.d0 / DEG]), speed = mach.map(() => [0]);
  let d = d0.slice(), w = mach.map(() => 0), now = 0, spread = 0, tLost = null;
  const marks = [tOn, tOff, tEnd].filter((x) => Number.isFinite(x) && x > 0 && x <= tEnd).sort((a, b) => a - b);
  const span = (d) => { let lo = Infinity, hi = -Infinity; for (const v of d) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return (hi - lo) / DEG; };
  for (const end of [...new Set(marks)]) {
    const steps = Math.max(1, Math.ceil((end - now) / dtMax - 1e-9)), h = (end - now) / steps, R = stage(now + h / 2);
    for (let s = 0; s < steps; s++) {
      const [k1d, k1w] = deriv(R, d, w);
      const [k2d, k2w] = deriv(R, d.map((v, i) => v + h / 2 * k1d[i]), w.map((v, i) => v + h / 2 * k1w[i]));
      const [k3d, k3w] = deriv(R, d.map((v, i) => v + h / 2 * k2d[i]), w.map((v, i) => v + h / 2 * k2w[i]));
      const [k4d, k4w] = deriv(R, d.map((v, i) => v + h * k3d[i]), w.map((v, i) => v + h * k3w[i]));
      d = d.map((v, i) => v + h / 6 * (k1d[i] + 2 * k2d[i] + 2 * k3d[i] + k4d[i])); w = w.map((v, i) => v + h / 6 * (k1w[i] + 2 * k2w[i] + 2 * k3w[i] + k4w[i]));
      now = s === steps - 1 ? end : now + h;
      t.push(now); d.forEach((v, i) => { delta[i].push(v / DEG); speed[i].push(w[i]); });
      const sp = span(d); if (sp > spread) spread = sp; if (sp > 180 && tLost === null) tLost = now;
    }
  }
  const stable = tLost === null;
  if (!stable) problems.push(problem('stability.lost', 'warning', msg('ccnet.stab.lost', { t: tLost.toFixed(2) }), [{ kind: 'system', id: 'all' }], { found: { value: spread, unit: 'deg' } }));
  const by = (arr) => Object.fromEntries(mach.map((g, i) => [g.id, arr[i]]));
  return { ok: true, t, delta: by(delta), speed: by(speed), E: by(mach.map((g) => ({ mag: g.Em, delta0: g.d0 / DEG }))), Pm: by(mach.map((g) => g.Pm)), stable, spread, tLost, problems, reduced: { pre, during, post } };
}

export function criticalClearingTime(sys, lf, opts, { lo = 0, hi = 2, tol = 1e-3 } = {}) {
  const run = (clear) => transientStability(sys, lf, { ...opts, fault: { ...opts.fault, clear } });
  const first = run(lo); if (!first.ok) return { ok: false, problems: first.problems };
  if (!first.stable) return { ok: true, cct: 0, stableAt: null, unstableAt: lo };
  if (run(hi).stable) return { ok: true, cct: null, stableAt: hi, unstableAt: null };   // stable for every clearing time tried
  let a = lo, b = hi;
  while (b - a > tol) { const mid = (a + b) / 2; if (run(mid).stable) a = mid; else b = mid; }
  return { ok: true, cct: a, stableAt: a, unstableAt: b };
}
