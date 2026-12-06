/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the part catalogue is data; its titles, descriptions and limits are shown through the add-on's keys by part type and parameter (fluidpower.part.*, fluidpower.paramdesc.*, fluidpower.limits.*) with this English as the fallback; sources are citations as written. Event texts are in messages.js. */
/**
 * parts-hydraulic.js: the oil-only parts (FX.760): tank, prime mover, fixed displacement pump, relief valve, pressure reducing valve,
 * hydraulic motor, gas-charged accumulator, line, filter, flow meter. Same instance contract as parts-common.js.
 * Sources: Merritt, Hydraulic Control Systems (1967); Manring, Hydraulic Control Systems (2005); standard gas law p V^n = const. Pressures gauge.
 */
import { P, port, capParams, capLaw, clamp } from './parts-common.js';
import { msg } from './messages.js';
const EV = (key, fills) => msg('fluidpower.say.event.' + key, fills);

const OIL = ['oil'];
const link = (S, na, nb, q) => { S.Q[na] += q; S.Q[nb] -= q; };
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);

const tank = {
  type: 'tank', title: 'Tank', group: 'hydraulic', media: OIL,
  ports: [port('T', 'Tank connection')],
  params: [P('pressure', 'Pa', 0, -9e4, 1e7, 'Gauge pressure of the oil in the tank (0 = vented to atmosphere).')],
  signals: [{ name: 'pressure', unit: 'Pa', desc: 'Tank pressure over time (also usable as an ideal pressure source in tests).', param: 'pressure' }],
  limits: 'An infinite reservoir at a fixed pressure: no level, no temperature, no air release, no suction line losses. A net with a tank is a pressure boundary.',
  source: 'Textbook boundary condition.',
  build(ctx) {
    const s = ctx.sig('pressure'), p0 = ctx.p.pressure, n = ctx.node;
    return { fix: { node: n.T, kind: 'p', f: (t) => (s ? s(t) : p0) }, rhs() {}, out(S, X, t, o) { o[ctx.id + '.q'] = -S.Q[n.T]; } };
  },
};

const primemover = {
  type: 'primemover', title: 'Prime mover (constant speed)', group: 'hydraulic', media: OIL,
  ports: [port('M', 'Shaft', 'shaft')],
  params: [P('speed', 'rad/s', 157.08, 0, 2000, 'Shaft speed (157.08 rad/s = 1500 rev/min).')],
  signals: [{ name: 'speed', unit: 'rad/s', desc: 'Shaft speed over time.', param: 'speed' }],
  limits: 'Ideal speed source: any torque is available, the speed never droops, no electrical model, no start-up current. Its power is not reported.',
  source: 'Textbook boundary condition.',
  build(ctx) { const s = ctx.sig('speed'), w0 = ctx.p.speed; return { fix: { node: ctx.node.M, kind: 'w', f: (t) => (s ? s(t) : w0) }, rhs() {} }; },
};

const pump = {
  type: 'pump', title: 'Fixed displacement pump', group: 'hydraulic', media: OIL,
  ports: [port('P', 'Outlet'), port('S', 'Suction'), port('M', 'Shaft', 'shaft')],
  params: [
    P('displacement', 'm3/rad', 3.18e-6, 1e-9, 1e-2, 'Volume per radian of shaft turn (20 cm3/rev = 3.183e-6).'),
    P('leakage', 'm3/(s Pa)', 1e-12, 0, 1e-6, 'Internal leakage conductance outlet to suction.'),
    P('volume', 'm3', 2e-5, 1e-8, 1, 'Oil volume at the outlet port (pump chambers and port).'),
  ],
  signals: [],
  limits: 'Ideal displacement flow minus a linear leakage. No flow ripple, no cavitation at the suction, no case drain, no torque or efficiency report (volumetric loss only).',
  source: 'q = D w - C_l (pP - pS): Merritt 1967 ch. 6, Manring 2005 ch. 5.',
  build(ctx) {
    const n = ctx.node, p = ctx.p;
    const q = (S) => p.displacement * S.W[n.M] - p.leakage * (S.P[n.P] - S.P[n.S]);
    return { rhs(S) { const f = q(S); S.Q[n.P] -= f; S.Q[n.S] += f; S.V[n.P] += p.volume; }, out(S, X, t, o) { o[ctx.id + '.q'] = q(S); } };
  },
};

const relief = {
  type: 'relief', title: 'Pressure relief valve', group: 'hydraulic', media: OIL,
  ports: [port('P', 'Pressure side'), port('T', 'Tank side')],
  params: [
    P('pSet', 'Pa', 1e7, 1e4, 1e9, 'Cracking pressure (gauge difference P minus T).'),
    P('qRated', 'm3/s', 5e-4, 1e-8, 1, 'Rated flow at which the pressure has risen by the override.'),
    P('pOverride', 'Pa', 1e6, 1e3, 1e9, 'Pressure rise above the cracking pressure at the rated flow.'),
  ],
  signals: [],
  limits: 'Static characteristic only: flow = qRated (p - pSet) / pOverride above the cracking pressure (linear override), no poppet dynamics, no hysteresis, no leakage below cracking. The crossing of the cracking pressure is located in time and listed.',
  source: 'Linear override model, Merritt 1967 ch. 5 / Manring 2005 ch. 4 (pressure relief as a pressure-flow characteristic).',
  build(ctx) {
    const n = ctx.node, p = ctx.p, K = p.qRated / p.pOverride, ps = Math.max(p.pSet, 1e5);
    const q = (S) => Math.max(0, K * (S.P[n.P] - S.P[n.T] - p.pSet));
    return {
      ng: 1, labels: [{ get neg() { return EV('relief.neg', { id: ctx.id }); }, get pos() { return EV('relief.pos', { id: ctx.id }); } }],
      rhs(S) { link(S, n.P, n.T, q(S)); },
      out(S, X, t, o) { o[ctx.id + '.q'] = q(S); },
      guard(S, X, t, g, k0) { g[k0] = (S.P[n.P] - S.P[n.T] - p.pSet) / ps; },
      event(k, dir) { return dir < 0 ? this.labels[0].neg : this.labels[0].pos; },
    };
  },
};

/** Pressure reducing valve (oil) and regulator (air): P to A through a restriction that closes as the outlet pressure approaches the set pressure. */
export function reducerBuild(ctx) {
  const law = capLaw(ctx), n = ctx.node, p = ctx.p, ps = Math.max(p.pSet, 1e5);
  const fr = (S) => clamp((p.pSet - S.P[n.A]) / p.band, 0, 1);
  const q = (S) => law.q(fr(S), S.P[n.P], S.P[n.A]);
  return {
    ng: 1, labels: [{ get neg() { return EV('reducer.neg', { id: ctx.id }); }, get pos() { return EV('reducer.pos', { id: ctx.id }); } }],
    rhs(S) { link(S, n.P, n.A, q(S)); },
    out(S, X, t, o) { o[ctx.id + '.q'] = q(S); },
    guard(S, X, t, g, k0) { g[k0] = (p.pSet - S.P[n.A]) / ps; },
    event(k, dir) { return dir < 0 ? this.labels[0].neg : this.labels[0].pos; },
  };
}
export const reducerParams = [
  P('pSet', 'Pa', 5e6, 1e3, 1e9, 'Set pressure at the outlet (gauge).'),
  P('band', 'Pa', 2e5, 1e2, 1e9, 'Pressure band over which the valve goes from fully open to closed (proportional band).'),
  ...capParams(),
];
const reducer = {
  type: 'reducer', title: 'Pressure reducing valve', group: 'hydraulic', media: OIL,
  ports: [port('P', 'Inlet'), port('A', 'Outlet')], params: reducerParams, signals: [],
  limits: 'Normally open two-way, proportional closing over the band, no pilot or drain flow, no relieving function: a load that pushes the outlet pressure above the set pressure is not relieved. Static characteristic.',
  source: 'Textbook pressure reducing valve as a pressure-controlled restriction (Merritt 1967 ch. 5).',
  build: reducerBuild,
};
const motor = {
  type: 'motor', title: 'Hydraulic motor', group: 'hydraulic', media: OIL,
  ports: [port('A', 'Port A (flow A to B turns it forward)'), port('B', 'Port B')],
  params: [
    P('displacement', 'm3/rad', 3.18e-6, 1e-9, 1e-2, 'Volume per radian of shaft turn.'),
    P('leakage', 'm3/(s Pa)', 1e-12, 0, 1e-6, 'Internal leakage conductance A to B.'),
    P('efficiency', '1', 0.92, 0.1, 1, 'Mechanical (torque) efficiency: shaft torque = efficiency D (pA - pB).'),
    P('inertia', 'kg m2', 0.01, 1e-9, 1e6, 'Rotating inertia of motor and load; "loads" inertia is added.'),
    P('friction', 'N m s', 0.005, 0, 1e4, 'Viscous friction torque coefficient.'),
    P('loadTorque', 'N m', 0, -1e6, 1e6, 'Constant load torque opposing forward rotation; a "loads" torque table is added to it.'),
    P('x0', 'rad/s', 0, -2000, 2000, 'Start speed.'),
    P('volume', 'm3', 2e-5, 1e-8, 1, 'Oil volume at each port.'),
  ],
  signals: [],
  limits: 'Flow = D w + leakage dp, torque = efficiency D dp. Efficiency is one constant, not a map; the same in both directions; no case drain, no starting torque loss, no cavitation, no braking valve.',
  source: 'Merritt 1967 ch. 6; Manring 2005 ch. 5 (motor equations).',
  build(ctx) {
    const n = ctx.node, p = ctx.p, J = p.inertia + (ctx.load.inertia || 0);
    const T = (S) => p.efficiency * p.displacement * (S.P[n.A] - S.P[n.B]);
    return {
      nx: 1, x0: [p.x0], scale: [100], names: [ctx.id + '.w'], units: ['rad/s'],
      rhs(S, X, dX, t) {
        const w = X[this.o];
        link(S, n.A, n.B, p.displacement * w + p.leakage * (S.P[n.A] - S.P[n.B]));
        S.V[n.A] += p.volume; S.V[n.B] += p.volume;
        dX[this.o] = (T(S) - p.loadTorque - ctx.load.torque(t) - p.friction * w) / J;
      },
      out(S, X, t, o) { o[ctx.id + '.T'] = T(S); },
    };
  },
};

const accumulator = {
  type: 'accumulator', title: 'Gas-charged accumulator', group: 'hydraulic', media: OIL,
  ports: [port('P', 'Oil connection')],
  params: [
    P('volume', 'm3', 1e-3, 1e-7, 10, 'Gas volume at the pre-charge pressure (nominal size).'),
    P('preCharge', 'Pa', 5e6, 0, 1e9, 'Gas pre-charge pressure (gauge).'),
    P('index', '1', 1.4, 1, 1.67, 'Gas polytropic index: 1 isothermal (slow), 1.4 adiabatic (fast).'),
    P('conductance', 'm3/(s Pa)', 1e-8, 1e-12, 1e-3, 'Oil port conductance (flow per pressure difference to the gas).'),
    P('initialOil', 'm3', 0, 0, 10, 'Oil stored at the start.'),
  ],
  signals: [],
  limits: 'Lumped gas volume, one polytropic index for the whole run (no heat transfer, no bladder inertia), oil port as a linear conductance. Empty (bladder against the stop) and full (gas squeezed to 2 % of its size) are handled; nothing is said about the bladder lifetime. Gas pre-charge is not corrected for temperature.',
  source: 'Gas law p V^n = const (textbook; for example Esposito, Fluid Power with Applications); port as a linear resistance.',
  build(ctx) {
    const n = ctx.node, p = ctx.p, V0 = p.volume, pa = ctx.med.pAtm, ps = Math.max(p.preCharge, 1e5);
    let mode = 0; // 0 active, 1 empty
    const pgas = (Vo) => (p.preCharge + pa) * Math.pow(V0 / Math.max(V0 - Vo, 0.02 * V0), p.index) - pa;
    const q = (S, Vo) => (mode === 1 ? 0 : p.conductance * (S.P[n.P] - pgas(Vo)));
    return {
      nx: 1, x0: [p.initialOil], scale: [V0], names: [ctx.id + '.Vo'], units: ['m3'],
      get mode() { return mode; },
      rhs(S, X, dX) { const f = q(S, X[this.o]); S.Q[n.P] += f; dX[this.o] = f; },
      out(S, X, t, o) { o[ctx.id + '.pgas'] = pgas(X[this.o]); o[ctx.id + '.q'] = q(S, X[this.o]); },
      settle(S, X) { mode = X[this.o] <= 0 && S.P[n.P] < p.preCharge ? 1 : 0; if (mode) X[this.o] = 0; },
      ng: 1, labels: [{ get neg() { return EV('accumulator.neg', { id: ctx.id }); }, get pos() { return EV('accumulator.pos', { id: ctx.id }); } }],
      guard(S, X, t, g, k0) { g[k0] = mode === 1 ? (p.preCharge - S.P[n.P]) / ps : X[this.o] / V0; },
      event(k, dir, S, X) {
        if (mode === 0 && dir < 0) { mode = 1; X[this.o] = 0; return EV('accumulator.empty_stop', { id: ctx.id }); }
        if (mode === 1 && dir < 0) { mode = 0; return EV('accumulator.fill_line', { id: ctx.id }); }
        return null;
      },
    };
  },
};

const line = {
  type: 'line', title: 'Line (pipe or hose)', group: 'hydraulic', media: OIL,
  ports: [port('A', 'End A'), port('B', 'End B')],
  params: [
    P('length', 'm', 2, 1e-3, 1e4, 'Length.'),
    P('diameter', 'm', 0.016, 1e-3, 1, 'Inside diameter.'),
    P('inertanceFactor', '1', 1, 0.001, 100, 'Multiplier of the oil inertance rho l / A (1 = full).'),
  ],
  signals: [],
  limits: 'One lumped pi section: half the oil volume at each end (compliance by the oil bulk modulus; the wall is rigid), inertance rho l / A, friction by the larger of Hagen-Poiseuille (laminar) and Blasius (turbulent) pressure drop. No wave propagation along the line, no wall elasticity, no bends or fittings.',
  source: 'Hagen-Poiseuille dp = 128 mu l Q / (pi d^4); Blasius lambda = 0.3164 Re^-0.25 (any fluid mechanics text); lumped line after Merritt 1967 ch. 3.',
  build(ctx) {
    const n = ctx.node, p = ctx.p, m = ctx.med, Af = Math.PI * p.diameter ** 2 / 4, Li = p.inertanceFactor * m.density * p.length / Af;
    const Vh = Af * p.length / 2;
    const fric = (q) => {
      const v = q / Af, Re = Math.abs(v) * p.diameter / m.kinematicViscosity;
      const lam = 32 * m.density * m.kinematicViscosity * p.length * v / (p.diameter * p.diameter);
      if (Re < 1) return lam;
      const tur = 0.3164 * Math.pow(Re, -0.25) * (p.length / p.diameter) * (m.density / 2) * v * Math.abs(v);
      return Math.abs(tur) > Math.abs(lam) ? tur : lam;
    };
    return {
      nx: 1, x0: [0], scale: [1e-3], names: [ctx.id + '.q'], units: ['m3/s'],
      rhs(S, X, dX) { const q = X[this.o]; link(S, n.A, n.B, q); S.V[n.A] += Vh; S.V[n.B] += Vh; dX[this.o] = (S.P[n.A] - S.P[n.B] - fric(q)) / Li; },
    };
  },
};

/** A linear resistance dp = dpRated q / qRated (filter and flow meter). */
function linearBuild(ctx) {
  const n = ctx.node, G = ctx.p.qRated / ctx.p.dpRated;
  return { rhs(S) { link(S, n.A, n.B, G * (S.P[n.A] - S.P[n.B])); }, out(S, X, t, o) { o[ctx.id + '.q'] = G * (S.P[n.A] - S.P[n.B]); } };
}
const filter = {
  type: 'filter', title: 'Filter', group: 'hydraulic', media: OIL,
  ports: [port('A', 'Inlet'), port('B', 'Outlet')],
  params: [P('qRated', 'm3/s', 5e-4, 1e-8, 1, 'Rated flow.'), P('dpRated', 'Pa', 1e5, 1e2, 1e8, 'Pressure drop at the rated flow.')],
  signals: [],
  limits: 'A laminar (linear) resistance: no clogging, no bypass valve, no viscosity dependence, no volume.',
  source: 'Textbook resistance.',
  build: linearBuild,
};
const flowmeter = {
  type: 'flowmeter', title: 'Flow meter', group: 'hydraulic', media: OIL,
  ports: [port('A', 'Inlet'), port('B', 'Outlet')],
  params: [P('qRated', 'm3/s', 5e-4, 1e-8, 1, 'Rated flow.'), P('dpRated', 'Pa', 1e4, 1e2, 1e8, 'Pressure drop at the rated flow (small).')],
  signals: [],
  limits: 'Reports the exact flow through it ("<id>.q"); modeled as a small linear resistance (a true zero-drop meter would merge two nets), so it costs the stated pressure drop. No response time.',
  source: 'Textbook resistance.',
  build: linearBuild,
};

export const HYDRAULIC_DEFS = [tank, primemover, pump, relief, reducer, motor, accumulator, line, filter, flowmeter];
void sign;
