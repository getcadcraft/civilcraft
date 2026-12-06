/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the part catalogue is data; its titles, descriptions and limits are shown through the add-on's keys by part type and parameter (fluidpower.part.*, fluidpower.paramdesc.*, fluidpower.limits.*) with this English as the fallback; sources are citations as written. Event texts are in messages.js. */
/**
 * parts-common.js: parts that work in oil AND in air (FX.760): throttle, check valve, one-way flow control, gauge, the 2/2, 3/2, 4/2, 4/3
 * and 5/2 directional valves, the double and single acting cylinders. The parts only differ by the flow law of their restriction:
 * oil = orifice equation (area, discharge coefficient), air = ISO 6358 (sonic conductance C, critical ratio b). See flow.js.
 *
 * A part definition is data (type, ports, params, signals, limits, source) plus a build(ctx) function that returns the runtime instance
 * the solver drives. ctx: { id, p (parameters, defaults filled), med (medium), node { portName: nodeIndex }, sig(name) -> f(t) | null, pointsOf(name),
 * load { mass, inertia, force(t), torque(t) }, lock { on } (true while the steady operating point is found: pistons stay where they are) }.
 * Instance (all optional but rhs): nx, x0[], scale[], names[], units[] (its own states); rhs(S, X, dX, t) adds flows (S.Q: flow leaving a
 * node into the part), volumes (S.V) and volume rates (S.DV) and its own derivatives; out(S, X, t, o) fills series; ng, guard(S, X, t, g, k0),
 * labels[], event(k, dir, S, X, t) -> text | null (may reset states); settle(S, X, t); breaks(tEnd) -> [{ t, what }]; fix { node, kind, f }.
 */
import { orificeFlow, isoFlow, chokeGuard } from './flow.js';
import { msg } from './messages.js';


export const P = (name, unit, def, min, max, desc, extra = {}) => ({ name, unit, default: def, min, max, desc, ...extra });
export const port = (name, desc, domain = 'fluid') => ({ name, domain, desc });
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);

const OIL = ['oil'], AIR = ['air'];
/** The two restriction parameter sets every flow element offers. */
const pn = (prefix, name) => (prefix ? prefix + name[0].toUpperCase() + name.slice(1) : name);
export const capParams = (areaDefault = 2e-5, cDefault = 3e-8, prefix = '') => [
  P(pn(prefix, 'area'), 'm2', areaDefault, 1e-9, 1e-1, 'Flow area of the fully open restriction.', { media: OIL }),
  P(pn(prefix, 'cd'), '1', 0.7, 0.1, 1, 'Discharge coefficient (sharp-edged orifice about 0.6 to 0.7; Merritt 1967 ch. 3).', { media: OIL }),
  P(pn(prefix, 'C'), 'm3/(s Pa)', cDefault, 1e-11, 1e-5, 'Sonic conductance by ISO 6358 (1 dm3/(s bar) = 1e-8). Not checked against the standard.', { media: AIR }),
  P(pn(prefix, 'b'), '1', 0.35, 0, 0.95, 'Critical pressure ratio by ISO 6358. Not checked against the standard.', { media: AIR }),
];

/** Restriction law of a part: q(frac, pa, pb) = flow from a to b; guard(frac, pa, pb); oil volume flow, air mass flow. */
export function capLaw(ctx, prefix = '') {
  const m = ctx.med, p = ctx.p;
  if (m.kind === 'oil') {
    const k = p[pn(prefix, 'cd')] * p[pn(prefix, 'area')] * Math.sqrt(2 / m.density);
    return { q: (f, a, b) => (f > 1e-12 ? k * f * sregq(a - b, m.regularize) : 0), guard: () => 1 };
  }
  const C = p[pn(prefix, 'C')], bc = p[pn(prefix, 'b')];
  return { q: (f, a, b) => (f > 1e-12 ? isoFlow(C * f, bc, a, b, m) : 0), guard: (f, a, b) => chokeGuard(bc, a, b, f, m) };
}
const sregq = (x, e) => x / Math.pow(x * x + e * e, 0.25);

const link = (S, na, nb, q) => { S.Q[na] += q; S.Q[nb] -= q; };
const LBL = (key, fills) => ({ get neg() { return msg('fluidpower.say.event.' + key + '.choked', fills); }, get pos() { return msg('fluidpower.say.event.' + key + '.subsonic', fills); } });
const EV = (key, fills) => msg('fluidpower.say.event.' + key, fills);
const std = (inst) => { inst.event = (k, dir) => (dir < 0 ? inst.labels[k].neg : inst.labels[k].pos); return inst; };

/* ---------------------------------------------------------------- throttle */
const orifice = {
  type: 'orifice', title: 'Orifice or throttle', group: 'common', media: ['oil', 'air'],
  ports: [port('A', 'Port A'), port('B', 'Port B')],
  params: [...capParams(), P('opening', '1', 1, 0, 1, 'Opening fraction 0 to 1 (a throttle screw); the input signal "opening" overrides it.')],
  signals: [{ name: 'opening', unit: '1', desc: 'Opening fraction over time.', param: 'opening' }],
  limits: 'Oil: orifice equation with a smoothed square root below about 1 kPa; no cavitation, no viscosity effect on Cd. Air: ISO 6358, symmetric, no temperature change across the restriction.',
  source: 'Merritt 1967 ch. 3 (orifice); ISO 6358 elliptic flow (public summaries; not checked against the standard).',
  build(ctx) {
    const law = capLaw(ctx), n = ctx.node, s = ctx.sig('opening'), p = ctx.p;
    const fr = (t) => (s ? clamp(s(t), 0, 1) : p.opening);
    const inst = {
      ng: ctx.med.kind === 'air' ? 1 : 0, labels: [LBL('choked', { id: ctx.id })],
      rhs(S, X, dX, t) { link(S, n.A, n.B, law.q(fr(t), S.P[n.A], S.P[n.B])); },
      out(S, X, t, o) { o[ctx.id + '.q'] = law.q(fr(t), S.P[n.A], S.P[n.B]); },
      guard(S, X, t, g, k0) { g[k0] = law.guard(fr(t), S.P[n.A], S.P[n.B]); },
    };
    return std(inst);
  },
};

/* ------------------------------------------------------------- check valve */
const check = {
  type: 'check', title: 'Check valve', group: 'common', media: ['oil', 'air'],
  ports: [port('A', 'Inlet (flows A to B)'), port('B', 'Outlet')],
  params: [P('crack', 'Pa', 5e4, 0, 1e8, 'Cracking pressure difference (spring), gauge difference A minus B.'), ...capParams()],
  signals: [],
  limits: 'Poppet inertia and spring dynamics are not modelled: it opens the instant the pressure difference passes the cracking pressure and the flow follows the orifice law of the open area. No leakage when closed.',
  source: 'Textbook check valve (Merritt 1967 ch. 3; Manring 2005). The crossing time of the crack pressure is located and listed.',
  build(ctx) {
    const law = capLaw(ctx), n = ctx.node, cr = ctx.p.crack, air = ctx.med.kind === 'air';
    const flow = (S) => { const a = S.P[n.A], b = S.P[n.B]; return a - b > cr ? (air ? law.q(1, a, b + cr) : law.q(1, a - cr, b)) : 0; };
    return std({
      ng: 1, labels: [{ get neg() { return EV('check.neg', { id: ctx.id }); }, get pos() { return EV('check.pos', { id: ctx.id }); } }],
      rhs(S) { link(S, n.A, n.B, flow(S)); },
      out(S, X, t, o) { o[ctx.id + '.q'] = flow(S); },
      guard(S, X, t, g, k0) { g[k0] = (S.P[n.A] - S.P[n.B] - cr) / Math.max(cr, 1e5); },
    });
  },
};

/* -------------------------------------------------- one-way flow control */
const flowcontrol1 = {
  type: 'flowcontrol1', title: 'One-way flow control valve', group: 'common', media: ['oil', 'air'],
  ports: [port('A', 'Port A (throttled when flowing A to B)'), port('B', 'Port B (free flow B to A through the check)')],
  params: [...capParams(), P('opening', '1', 1, 0, 1, 'Opening of the throttle screw 0 to 1.'),
    P('crack', 'Pa', 2e4, 0, 1e8, 'Cracking pressure of the free-flow check.'),
    ...capParams(1e-4, 1.5e-7, 'free').map((q) => ({ ...q, desc: 'Free-flow check: ' + q.desc }))],
  signals: [{ name: 'opening', unit: '1', desc: 'Throttle opening over time.', param: 'opening' }],
  limits: 'A throttle in parallel with a check valve (the throttle also passes flow B to A, as the real valve does). Same limits as the throttle and the check valve.',
  source: 'Textbook (throttle in parallel with a check).',
  build(ctx) {
    const thr = capLaw(ctx), chk = capLaw(ctx, 'free'), n = ctx.node, p = ctx.p, s = ctx.sig('opening'), air = ctx.med.kind === 'air';
    const fr = (t) => (s ? clamp(s(t), 0, 1) : p.opening);
    const qa = (S, t) => thr.q(fr(t), S.P[n.A], S.P[n.B]);
    const qb = (S) => { const a = S.P[n.A], b = S.P[n.B]; return b - a > p.crack ? (air ? chk.q(1, b, a + p.crack) : chk.q(1, b - p.crack, a)) : 0; };
    return std({
      ng: air ? 2 : 1, labels: air ? [LBL('throttle', { id: ctx.id }), { get neg() { return EV('freecheck.neg', { id: ctx.id }); }, get pos() { return EV('freecheck.pos', { id: ctx.id }); } }] : [{ get neg() { return EV('freecheck.neg', { id: ctx.id }); }, get pos() { return EV('freecheck.pos', { id: ctx.id }); } }],
      rhs(S, X, dX, t) { link(S, n.A, n.B, qa(S, t) - qb(S)); },
      out(S, X, t, o) { o[ctx.id + '.q'] = qa(S, t) - qb(S); },
      guard(S, X, t, g, k0) {
        let k = k0;
        if (air) g[k++] = thr.guard(fr(t), S.P[n.A], S.P[n.B]);
        g[k] = (S.P[n.B] - S.P[n.A] - p.crack) / Math.max(p.crack, 1e5);
      },
    });
  },
};

/* ------------------------------------------------------------------ gauge */
const gauge = {
  type: 'gauge', title: 'Pressure gauge', group: 'common', media: ['oil', 'air'],
  ports: [port('P', 'Measuring point')], params: [], signals: [],
  limits: 'Ideal: no volume, no flow, no response time. Reads the gauge pressure of its net.',
  source: 'none',
  build(ctx) { const n = ctx.node; return { rhs() {}, out(S, X, t, o) { o[ctx.id + '.p'] = S.P[n.P]; } }; },
};

/* --------------------------------------------------------------- valves */
const act = (s, ov) => clamp((s - ov) / (1 - ov), 0, 1);
const rest = (s, ov) => clamp(1 - s / ov, 0, 1);
const valveParams = (extra = []) => [...capParams(),
  P('overlap', '1', 0.1, 0.01, 0.5, 'Spool travel (fraction of full) over which a path opens or closes: the paths of the two positions overlap here, all closed at this travel.'),
  P('position', '1', 0, -1, 1, 'Start position of the spool when there is no input signal (0 = rest).'), ...extra];
const VSIG = [{ name: 'position', unit: '1', desc: 'Spool position over time (0 rest, 1 actuated; 4/3 valve: -1 to 1).', param: 'position' }];

/** Generic directional valve. spec: { ports, paths: [[from, to]], two (bool), frac(s, p) -> [frac per path] }. */
function valve(spec) {
  return (ctx) => {
    const law = capLaw(ctx), n = ctx.node, p = ctx.p, ov = p.overlap, sg = ctx.sig('position'), air = ctx.med.kind === 'air';
    const lo = spec.two ? 0 : -1;
    const pos = (t) => clamp(sg ? sg(t) : p.position, lo, 1);
    const paths = spec.paths;
    const fr = (t) => spec.frac(pos(t), ov, p);
    const flows = (S, t) => { const f = fr(t); return paths.map(([a, b], i) => law.q(f[i], S.P[n[a]], S.P[n[b]])); };
    const thresholds = spec.two ? [ov] : [ov, -ov];
    return {
      ng: air ? paths.length : 0,
      labels: paths.map(([a, b]) => LBL('path', { id: ctx.id, from: a, to: b })),
      rhs(S, X, dX, t) { const q = flows(S, t); for (let i = 0; i < paths.length; i++) link(S, n[paths[i][0]], n[paths[i][1]], q[i]); },
      out(S, X, t, o) { const q = flows(S, t); for (let i = 0; i < paths.length; i++) o[ctx.id + '.q' + paths[i][0] + paths[i][1]] = q[i]; o[ctx.id + '.pos'] = pos(t); },
      guard(S, X, t, g, k0) { const f = fr(t); for (let i = 0; i < paths.length; i++) g[k0 + i] = law.guard(f[i], S.P[n[paths[i][0]]], S.P[n[paths[i][1]]]); },
      event(k, dir) { const l = this.labels[k]; return dir < 0 ? l.neg : l.pos; },
      /** times the spool passes the overlap points (the area law has a kink there): landed on exactly */
      breaks(tEnd) {
        const pts = ctx.pointsOf('position'); const out = [];
        if (!pts) return out;
        for (let i = 0; i + 1 < pts.length; i++) {
          const [t0, s0] = pts[i], [t1, s1] = pts[i + 1];
          if (s0 === s1 || t1 <= t0) continue;
          for (const th of thresholds) { const u = (th - s0) / (s1 - s0); if (u > 0 && u < 1) { const t = t0 + u * (t1 - t0); if (t > 0 && t < tEnd) out.push({ t, what: EV('overlap', { at: th.toFixed(3) }) }); } }
        }
        return out;
      },
    };
  };
}
const vport = (names) => names.map((n) => port(n, 'Port ' + n));

const valve22 = {
  type: 'valve22', title: '2/2 directional valve', group: 'common', media: ['oil', 'air'],
  ports: vport(['P', 'A']),
  params: valveParams([P('normallyOpen', '1', 0, 0, 1, '1 = open at rest (position 0), 0 = closed at rest.', { type: 'bool' })]),
  signals: VSIG,
  limits: 'Ideal switching spool: position follows the input exactly (no spool dynamics, no flow forces, no leakage when closed). Paths open linearly with travel after the overlap.',
  source: 'Textbook valve areas by spool travel (Merritt 1967 ch. 5); ISO 1219-1 symbol semantics.',
  build: valve({ two: true, paths: [['P', 'A']], frac: (s, ov, p) => [p.normallyOpen ? rest(s, ov) : act(s, ov)] }),
};
const valve32 = {
  type: 'valve32', title: '3/2 directional valve', group: 'common', media: ['oil', 'air'],
  ports: vport(['P', 'A', 'T']),
  params: valveParams([P('normallyOpen', '1', 0, 0, 1, '1 = P to A at rest; 0 = A vented to T at rest and P blocked.', { type: 'bool' })]),
  signals: VSIG,
  limits: 'As the 2/2 valve. T is the tank (oil) or exhaust (air) port.',
  source: 'As the 2/2 valve.',
  build: valve({ two: true, paths: [['P', 'A'], ['A', 'T']], frac: (s, ov, p) => (p.normallyOpen ? [rest(s, ov), act(s, ov)] : [act(s, ov), rest(s, ov)]) }),
};
const valve42 = {
  type: 'valve42', title: '4/2 directional valve', group: 'hydraulic', media: ['oil'],
  ports: vport(['P', 'T', 'A', 'B']),
  params: valveParams(),
  signals: VSIG,
  limits: 'As the 2/2 valve. Rest: P to B and A to T; actuated: P to A and B to T.',
  source: 'As the 2/2 valve.',
  build: valve({ two: true, paths: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T']], frac: (s, ov) => [act(s, ov), act(s, ov), rest(s, ov), rest(s, ov)] }),
};
const CENTRES = ['closed', 'open', 'tandem', 'float'];
const valve43 = {
  type: 'valve43', title: '4/3 directional valve', group: 'hydraulic', media: ['oil'],
  ports: vport(['P', 'T', 'A', 'B']),
  params: valveParams([
    P('centre', '', 'closed', null, null, 'Centre position: closed (all blocked), open (P, T, A, B all connected), tandem (P to T, A and B blocked), float (A and B to T, P blocked).', { type: 'enum', values: CENTRES }),
    P('centreFraction', '1', 0.5, 0.01, 1, 'Flow area of the centre-position paths as a fraction of the full area.', { media: OIL }),
  ]),
  signals: VSIG,
  limits: 'As the 2/2 valve. Positive spool: P to A and B to T. Negative: P to B and A to T. The center paths fade out over the overlap travel.',
  source: 'Center types: ISO 1219-1 / textbook (Merritt 1967 ch. 5). Not checked against the standard.',
  build: valve({
    two: false, paths: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T'], ['P', 'T']],
    frac(s, ov, p) {
      const c = rest(Math.abs(s), ov) * (p.centreFraction === undefined ? 1 : p.centreFraction), k = p.centre;
      const o = k === 'open', f = k === 'float';
      return [act(s, ov) + (o ? c : 0), act(s, ov) + (o || f ? c : 0), act(-s, ov) + (o ? c : 0), act(-s, ov) + (o || f ? c : 0), k === 'tandem' ? c : 0];
    },
  }),
};
const valve52 = {
  type: 'valve52', title: '5/2 directional valve', group: 'pneumatic', media: ['air'],
  ports: vport(['P', 'A', 'B', 'EA', 'EB']),
  params: valveParams(),
  signals: VSIG,
  limits: 'As the 2/2 valve. Rest: P to B and A to EA; actuated: P to A and B to EB. (ISO 5599 numbers: P 1, B 2, EB 3, A 4, EA 5.)',
  source: 'As the 2/2 valve; ISO 6358 flow. Port numbers not checked against ISO 5599.',
  build: valve({ two: true, paths: [['P', 'A'], ['B', 'EB'], ['P', 'B'], ['A', 'EA']], frac: (s, ov) => [act(s, ov), act(s, ov), rest(s, ov), rest(s, ov)] }),
};

/* ------------------------------------------------------------- cylinders */
const cylParams = (single) => [
  P('bore', 'm', 0.05, 0.002, 1, 'Piston diameter.'),
  ...(single ? [P('springRate', 'N/m', 2000, 0, 1e8, 'Return spring rate.'), P('springPreload', 'N', 20, 0, 1e7, 'Spring force at the retracted end (acts toward retracting).')] : [P('rod', 'm', 0.028, 0.001, 0.9, 'Rod diameter (smaller than the bore).')]),
  P('stroke', 'm', 0.3, 1e-4, 100, 'Stroke.'),
  P('x0', 'm', 0, 0, 100, 'Start position (0 = retracted).'),
  P('pistonMass', 'kg', 2, 0.01, 1e6, 'Moving mass of piston and rod; a load mass from "loads" is added.'),
  P('friction', 'N', 50, 0, 1e7, 'Coulomb (sliding) friction force.'),
  P('stiction', 'N', 60, 0, 1e7, 'Breakaway (static) friction force; at least the sliding friction.'),
  P('viscous', 'N s/m', 200, 0, 1e8, 'Viscous friction coefficient.'),
  P('deadFraction', '1', 0.02, 0, 1, 'Dead volume at the end of each chamber as a fraction of that chamber swept volume.'),
  ...(single ? [] : [P('leakage', 'm3/(s Pa) or kg/(s Pa)', 0, 0, 1e-6, 'Internal leakage conductance across the piston (volume flow for oil, mass flow for air per Pa).')]),
];
function cylinder(single) {
  return (ctx) => {
    const { p } = ctx, n = ctx.node, lock = ctx.lock;
    const Ap = Math.PI * p.bore * p.bore / 4, Ar = single ? 0 : Ap - Math.PI * p.rod * p.rod / 4, L = p.stroke;
    const m = p.pistonMass + (ctx.load.mass || 0);
    const dA = p.deadFraction * Ap * L, dB = single ? 0 : p.deadFraction * Ar * L;
    const Fc = p.friction, Fs = Math.max(p.stiction, Fc), bv = p.viscous, Cl = single ? 0 : p.leakage;
    const Fscale = Ap * 1e5, vs = 1e-3, Ls = Math.max(L, 1e-6), tolx = 1e-9 * Ls;
    let d = 0;
    const Fa = (S, x, t) => S.P[n.A] * Ap - (single ? 0 : S.P[n.B] * Ar) - ctx.load.force(t) - (single ? p.springPreload + p.springRate * x : 0);
    const inst = {
      nx: 2, x0: [p.x0, 0], scale: [Ls, 0.1], names: [ctx.id + '.x', ctx.id + '.v'], units: ['m', 'm/s'],
      get mode() { return d; },
      rhs(S, X, dX, t) {
        const o = this.o, x = clamp(X[o], 0, L), v = d === 0 ? 0 : X[o + 1];
        S.V[n.A] += dA + Ap * x; S.DV[n.A] += Ap * v;
        if (!single) {
          S.V[n.B] += dB + Ar * (L - x); S.DV[n.B] -= Ar * v;
          if (Cl) link(S, n.A, n.B, Cl * (S.P[n.A] - S.P[n.B]));
        }
        if (d === 0) { dX[o] = 0; dX[o + 1] = 0; } else { dX[o] = v; dX[o + 1] = (Fa(S, x, t) - Fc * d - bv * v) / m; }
      },
      out(S, X, t, o) { o[ctx.id + '.F'] = Fa(S, clamp(X[this.o], 0, L), t); },
      settle(S, X, t) {
        const o = this.o, x = X[o], F = Fa(S, x, t);
        if (lock.on) d = 0;
        else if (x >= L - tolx) d = F < -Fs ? -1 : 0;
        else if (x <= tolx) d = F > Fs ? 1 : 0;
        else d = Math.abs(F) > Fs ? sign(F) : 0;
        if (d === 0) X[o + 1] = 0;
      },
      ng: 2,
      guard(S, X, t, g, k0) {
        const o = this.o, x = X[o];
        if (lock.on) { g[k0] = 1; g[k0 + 1] = 1; return; }
        if (d !== 0) { g[k0] = (X[o + 1] * d) / vs; g[k0 + 1] = (d > 0 ? L - x : x) / Ls; return; }
        const F = Fa(S, x, t);
        g[k0] = (x >= L - tolx ? F + Fs : x <= tolx ? Fs - F : Fs - Math.abs(F)) / Fscale; g[k0 + 1] = 1;
      },
      event(k, dir, S, X, t) {
        const o = this.o;
        if (d !== 0 && k === 0 && dir < 0) {
          X[o + 1] = 0; const F = Fa(S, X[o], t);
          if (Math.abs(F) <= Fs) { d = 0; return EV('cyl.stops', { id: ctx.id }); }
          d = sign(F); return EV('cyl.reverses', { id: ctx.id });
        }
        if (d !== 0 && k === 1 && dir < 0) {
          const up = d > 0; X[o] = up ? L : 0; X[o + 1] = 0; d = 0;
          return EV(up ? 'cyl.reach_extended' : 'cyl.reach_retracted', { id: ctx.id });
        }
        if (d === 0 && k === 0 && dir < 0) {
          const x = X[o], F = Fa(S, x, t), up = x >= L - tolx, lo = x <= tolx; d = up ? -1 : lo ? 1 : sign(F); X[o + 1] = 0;
          return EV('cyl.leaves_' + (up ? 'extended' : lo ? 'retracted' : 'rest') + (d > 0 ? '_extending' : '_retracting'), { id: ctx.id });
        }
        return null;
      },
    };
    return inst;
  };
}
const cylLimits = 'Lumped piston: Coulomb friction with stiction (stick / slip located in time), viscous friction, leakage across the piston, inelastic end stops (the piston is held until the net force pushes it away). No seal friction as a function of pressure, no cushioning, no rod buckling, no mechanical compliance of the load. Load force positive acts toward retracting.';
const cylinder2 = {
  type: 'cylinder2', title: 'Double acting cylinder', group: 'common', media: ['oil', 'air'],
  ports: [port('A', 'Cap side (pressure here extends)'), port('B', 'Rod side')],
  params: cylParams(false), signals: [], limits: cylLimits,
  source: 'Merritt 1967 ch. 6 (piston and load); Manring 2005 ch. 4; force on the rod = (pA - patm) Ap - (pB - patm) Ar.',
  build: cylinder(false),
};
const cylinder1 = {
  type: 'cylinder1', title: 'Single acting cylinder, spring return', group: 'common', media: ['oil', 'air'],
  ports: [port('A', 'Pressure side (pressure here extends)')],
  params: cylParams(true), signals: [], limits: cylLimits + ' The spring side is vented to atmosphere and does not breathe through any restriction.',
  source: 'As the double acting cylinder; spring F = preload + rate x.',
  build: cylinder(true),
};

export const COMMON_DEFS = [orifice, check, flowcontrol1, gauge, valve22, valve32, valve42, valve43, valve52, cylinder2, cylinder1];
