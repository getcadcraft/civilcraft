/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the part catalogue is data; its titles, descriptions and limits are shown through the add-on's keys by part type and parameter (fluidpower.part.*, fluidpower.paramdesc.*, fluidpower.limits.*) with this English as the fallback; sources are citations as written. Event texts are in messages.js. */
/**
 * parts-pneumatic.js: the air-only parts (FX.760): compressed air supply, reservoir, pressure regulator, quick exhaust valve, exhaust /
 * silencer. The 3/2 and 5/2 valves, cylinders, throttle and one-way flow control are in parts-common.js (they work in both media).
 * Air is an ideal gas with a stated thermal assumption (media.js); flow by ISO 6358 sonic conductance C and critical ratio b (flow.js),
 * "not checked against the standard". Pressures gauge; the atmosphere is 0.
 */
import { P, port, capParams, capLaw, clamp } from './parts-common.js';
import { msg } from './messages.js';
const EV = (key, fills) => msg('fluidpower.say.event.' + key, fills);
import { reducerParams, reducerBuild } from './parts-hydraulic.js';

const AIR = ['air'];
const link = (S, na, nb, q) => { S.Q[na] += q; S.Q[nb] -= q; };

const airsupply = {
  type: 'airsupply', title: 'Compressed air supply', group: 'pneumatic', media: AIR,
  ports: [port('P', 'Supply connection')],
  params: [P('pressure', 'Pa', 6e5, 0, 1e8, 'Gauge pressure of the supply (6e5 = 6 bar).')],
  signals: [{ name: 'pressure', unit: 'Pa', desc: 'Supply pressure over time.', param: 'pressure' }],
  limits: 'An ideal pressure source of unlimited capacity at the reference temperature: no compressor, no dryer, no supply line losses, no pressure drop under load.',
  source: 'Textbook boundary condition.',
  build(ctx) { const s = ctx.sig('pressure'), p0 = ctx.p.pressure, n = ctx.node; return { fix: { node: n.P, kind: 'p', f: (t) => (s ? s(t) : p0) }, rhs() {}, out(S, X, t, o) { o[ctx.id + '.q'] = S.Q[n.P]; } }; },
};

const reservoir = {
  type: 'reservoir', title: 'Air reservoir', group: 'pneumatic', media: AIR,
  ports: [port('P', 'Connection')],
  params: [P('volume', 'm3', 1e-3, 1e-7, 100, 'Volume.')],
  signals: [],
  limits: 'A rigid volume at the thermal assumption of the medium (isothermal or polytropic): no heat exchange model, no condensate.',
  source: 'Ideal gas: p V = m R T (any thermodynamics text).',
  build(ctx) { const n = ctx.node, V = ctx.p.volume; return { rhs(S) { S.V[n.P] += V; } }; },
};

const exhaust = {
  type: 'exhaust', title: 'Exhaust / silencer', group: 'pneumatic', media: AIR,
  ports: [port('P', 'Connection')],
  params: [...capParams(2e-5, 1e-7), P('opening', '1', 1, 0, 1, 'Open fraction (1 = a free port).')],
  signals: [],
  limits: 'A restriction to the atmosphere by ISO 6358 (a silencer is a smaller C). Nothing flows in from the atmosphere except through the same restriction when the net is below atmospheric pressure.',
  source: 'ISO 6358 (not checked against the standard).',
  build(ctx) {
    const law = capLaw(ctx), n = ctx.node, op = ctx.p.opening;
    return {
      ng: 1, labels: [{ get neg() { return EV('exhaust.neg', { id: ctx.id }); }, get pos() { return EV('exhaust.pos', { id: ctx.id }); } }],
      rhs(S) { S.Q[n.P] += law.q(op, S.P[n.P], 0); },
      out(S, X, t, o) { o[ctx.id + '.q'] = law.q(op, S.P[n.P], 0); },
      guard(S, X, t, g, k0) { g[k0] = law.guard(op, S.P[n.P], 0); },
      event(k, dir) { return dir < 0 ? this.labels[0].neg : this.labels[0].pos; },
    };
  },
};

const regulator = {
  type: 'regulator', title: 'Pressure regulator', group: 'pneumatic', media: AIR,
  ports: [port('P', 'Inlet'), port('A', 'Outlet')], params: reducerParams, signals: [],
  limits: 'Non-relieving regulator: proportional closing over the band, no relieving seat, no hysteresis, no dynamics. Flow by ISO 6358 (not checked against the standard).',
  source: 'As the hydraulic pressure reducing valve; ISO 6358 flow.',
  build: reducerBuild,
};

const quickexhaust = {
  type: 'quickexhaust', title: 'Quick exhaust valve', group: 'pneumatic', media: AIR,
  ports: [port('P', 'Supply'), port('A', 'Cylinder'), port('R', 'Exhaust')],
  params: [...capParams(2e-5, 1.5e-7), ...capParams(2e-5, 3e-7, 'exh').filter((q) => q.name !== 'exhArea' && q.name !== 'exhCd')],
  signals: [],
  limits: 'Ideal changeover: supply to the cylinder while the supply pressure is above the cylinder pressure, cylinder to exhaust (R) otherwise, switched over a 1 kPa band; the shuttle does not move or leak.',
  source: 'Textbook shuttle valve; ISO 6358 flow (not checked against the standard).',
  build(ctx) {
    const sup = capLaw(ctx), exh = capLaw(ctx, 'exh'), n = ctx.node, ps = 1e5;
    const sw = (S) => clamp((S.P[n.A] - S.P[n.P]) / 1e3 + 0.5, 0, 1);
    const q1 = (S) => Math.max(0, sup.q(1, S.P[n.P], S.P[n.A]));
    const q2 = (S) => sw(S) * Math.max(0, exh.q(1, S.P[n.A], S.P[n.R]));
    return {
      ng: 1, labels: [{ get neg() { return EV('quickexhaust.neg', { id: ctx.id }); }, get pos() { return EV('quickexhaust.pos', { id: ctx.id }); } }],
      rhs(S) { link(S, n.P, n.A, q1(S)); link(S, n.A, n.R, q2(S)); },
      out(S, X, t, o) { o[ctx.id + '.qPA'] = q1(S); o[ctx.id + '.qAR'] = q2(S); },
      guard(S, X, t, g, k0) { g[k0] = (S.P[n.P] - S.P[n.A]) / ps; },
      event(k, dir) { return dir < 0 ? this.labels[0].neg : this.labels[0].pos; },
    };
  },
};

export const PNEUMATIC_DEFS = [airsupply, reservoir, exhaust, regulator, quickexhaust];
