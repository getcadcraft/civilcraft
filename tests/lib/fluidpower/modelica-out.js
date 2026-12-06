/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: Modelica source text written into the .mo file (model comments, descriptions) and a developer assertion; the sentences a person reads are in messages.js */
/**
 * modelica-out.js: writes a fluid power circuit (lib/fluidpower circuit format, version 1) as ONE self-contained Modelica package whose
 * equations are the SAME as the engine's (solve.js and the parts-*.js files), so the two can be compared number for number (FX.761).
 * DOM-free, 64-bit, no packages. Written from the Modelica language specification (public) and from our own engine's equations; no
 * Modelica library, simulator or Modelica Standard Library source was read, and the output needs NONE of the Standard Library:
 * `pi` is a constant of the package and every quantity is `Real` with a `unit` string (a documentation attribute here).
 *
 *   toModelica(circuit, { name, tolerance, interval }) -> { ok, text, problems, map }
 *
 * Conventions (the same as the engine, see README.md):
 *   - pressures are GAUGE pascals (above pAtm, a constant of the package); Modelica Fluid works in absolute pressure, ours does not;
 *   - oil flows are volume flows (m3/s), air flows MASS flows (kg/s); connector flow variables count INTO the component;
 *   - every free net is a `Node` (a pressure state with the volume of the parts on it and Vmin, exactly the engine's ODE: no
 *     algebraic junctions); a net held by a tank or an air supply has no Node, the tank / supply sets the pressure itself;
 *   - discrete behaviour is written with the engine's modes: cylinder held / moving with stiction, inelastic end stops (when + reinit),
 *     accumulator empty mode; check valve, relief valve, reducer and the ISO 6358 choke switch are continuous with a kink at a
 *     relation, so Modelica locates them as state events;
 *   - a signal is a piecewise linear function of `time` written as an if-chain: each breakpoint is a time event.
 * `map.series` maps our series names ("C1.x", "N1.p", "V1.qPA") to Modelica variable names in the result file.
 *
 * Not expressed (each is a named problem, never a silent change): run.init = "steady" (the engine's own steady start; Modelica starts from
 * the same zero or `run.initial` state instead), see problems code modelica.init.
 */
import { validate, normalize, PART_DEFS, PARTS, FIXERS } from './circuit.js';
import { msg } from './messages.js';

export const MODELICA_NAME = 'cc-fluidpower-modelica';
const RESERVED = new Set(['algorithm', 'and', 'annotation', 'block', 'break', 'class', 'connect', 'connector', 'constant', 'constrainedby', 'der', 'discrete', 'each', 'else', 'elseif', 'elsewhen', 'encapsulated', 'end', 'enumeration', 'equation', 'expandable', 'extends', 'external', 'false', 'final', 'flow', 'for', 'function', 'if', 'import', 'impure', 'in', 'initial', 'inner', 'input', 'loop', 'model', 'not', 'operator', 'or', 'outer', 'output', 'package', 'parameter', 'partial', 'protected', 'public', 'pure', 'record', 'redeclare', 'replaceable', 'return', 'stream', 'then', 'true', 'type', 'when', 'while', 'within', 'time', 'pi', 'Real', 'Integer', 'Boolean', 'String']);
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

const prob = (code, severity, text, about = [], vars = {}) => ({ id: 'fpm:' + code + ':' + about.map((a) => a.id).join(','), code, severity, text, about, source: { kind: 'engine', name: MODELICA_NAME }, vars });

/** A number as Modelica text (shortest text that reads back as the same 64-bit number). */
function N(x) {
  if (!Number.isFinite(x)) throw new Error('not a finite number: ' + x);
  return Object.is(x, -0) ? '0' : String(x);
}
const Q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const unitOf = (u, kind) => {
  if (!u || u === '1') return '';
  const s = u.includes(' or ') ? u.split(' or ')[kind === 'air' ? 1 : 0] : u;
  return s.replace(/ /g, '.');
};
const par = (name, unit, kind) => { const u = unitOf(unit, kind); return `  parameter Real ${name}${u ? `(unit=${Q(u)})` : ''};`; };
const pn = (prefix, name) => (prefix ? prefix + name[0].toUpperCase() + name.slice(1) : name);

/* ---------------------------------------------------------------- the part models (text) */
const L = (...lines) => lines.join('\n');
/** parameters of a catalogue part for this medium, minus the ones that become inputs (a signal) or are handled by hand */
function paramLines(type, kind, skip = []) {
  const def = PART_DEFS[type];
  const sig = new Set(def.signals.map((s) => s.param).filter(Boolean));
  return def.params.filter((q) => (!q.media || q.media.includes(kind)) && !sig.has(q.name) && !skip.includes(q.name)).map((q) => par(q.name, q.unit, kind));
}
const capMods = (kind, prefix = '') => (kind === 'oil' ? `area=${pn(prefix, 'area')}, cd=${pn(prefix, 'cd')}` : `C=${pn(prefix, 'C')}, b=${pn(prefix, 'b')}`);
const flowUnit = (kind) => (kind === 'air' ? 'kg/s' : 'm3/s');
const act = (s) => `min(max((${s} - overlap)/(1 - overlap), 0), 1)`;
const rest = (s) => `min(max(1 - ${s}/overlap, 0), 1)`;

/** Valve text: spec { ports, paths: [[from, to]], fr: [expression per path], extraParams: [lines], extraEq: [lines] } */
function valveText(type, kind, title, spec) {
  const fq = flowUnit(kind);
  const lines = [`model ${spec.model} ${Q(title + ' (ideal switching spool, one restriction per path)')}`];
  for (const p of spec.ports) lines.push(`  FluidPort ${p};`);
  lines.push(...paramLines(type, kind, ['centre']), ...(spec.extraParams || []));
  lines.push('  input Real position;', '  Real pos;');
  for (const [a, b] of spec.paths) lines.push(`  Real q${a}${b}(unit=${Q(fq)});`);
  for (const [a, b] of spec.paths) lines.push(`  Path p${a}${b}(${capMods(kind)});`);
  lines.push('protected', ...(spec.protectedDecl || []), ...spec.paths.map(([a, b]) => `  Real f${a}${b};`), 'equation');
  lines.push(`  pos = min(max(position, ${spec.two ? '0' : '-1'}), 1);`, ...(spec.extraEq || []));
  spec.paths.forEach(([a, b], i) => {
    lines.push(`  f${a}${b} = ${spec.fr[i]};`, `  p${a}${b}.frac = f${a}${b};`, `  p${a}${b}.pa = ${a}.p;`, `  p${a}${b}.pb = ${b}.p;`, `  q${a}${b} = p${a}${b}.q;`);
  });
  for (const p of spec.ports) {
    const terms = [];
    for (const [a, b] of spec.paths) { if (a === p) terms.push(`+ q${a}${b}`); if (b === p) terms.push(`- q${a}${b}`); }
    lines.push(`  ${p}.q = ${terms.length ? terms.join(' ').replace(/^\+ /, '') : '0'};`);
  }
  lines.push(`end ${spec.model};`);
  return lines.join('\n');
}

const MODELS = {
  orifice: (kind) => L(
    'model Orifice "orifice or throttle: q = opening * restriction law (orifice equation in oil, ISO 6358 in air)"',
    '  FluidPort A, B;', ...paramLines('orifice', kind), '  input Real opening;', `  Path path(${capMods(kind)});`, `  Real q(unit=${Q(flowUnit(kind))});`,
    'equation', '  path.frac = min(max(opening, 0), 1);', '  path.pa = A.p;', '  path.pb = B.p;', '  q = path.q;', '  A.q = q;', '  B.q = -q;', 'end Orifice;'),
  check: (kind) => L(
    'model Check "check valve: opens when pA - pB passes the cracking pressure, then the restriction law of the open area"',
    '  FluidPort A, B;', ...paramLines('check', kind), `  Path path(${capMods(kind)});`, `  Real q(unit=${Q(flowUnit(kind))});`,
    'equation', '  path.frac = if A.p - B.p > crack then 1 else 0;', '  path.pa = A.p;', '  path.pb = B.p + crack;', '  q = path.q;', '  A.q = q;', '  B.q = -q;', 'end Check;'),
  flowcontrol1: (kind) => L(
    'model FlowControl1 "one-way flow control: a throttle in parallel with a check valve (free flow B to A)"',
    '  FluidPort A, B;', ...paramLines('flowcontrol1', kind), '  input Real opening;', `  Path thr(${capMods(kind)});`, `  Path chk(${capMods(kind, 'free')});`, `  Real q(unit=${Q(flowUnit(kind))});`,
    'equation', '  thr.frac = min(max(opening, 0), 1);', '  thr.pa = A.p;', '  thr.pb = B.p;',
    '  chk.frac = if B.p - A.p > crack then 1 else 0;', '  chk.pa = B.p;', '  chk.pb = A.p + crack;',
    '  q = thr.q - chk.q;', '  A.q = q;', '  B.q = -q;', 'end FlowControl1;'),
  gauge: () => L('model Gauge "pressure gauge: reads the gauge pressure of its net"', '  FluidPort P;', '  Real p(unit="Pa");', 'equation', '  p = P.p;', '  P.q = 0;', 'end Gauge;'),
  valve22: (kind) => valveText('valve22', kind, '2/2 directional valve', {
    model: 'Valve22', two: true, ports: ['P', 'A'], paths: [['P', 'A']], fr: [`if normallyOpen > 0.5 then ${rest('pos')} else ${act('pos')}`],
  }),
  valve32: (kind) => valveText('valve32', kind, '3/2 directional valve', {
    model: 'Valve32', two: true, ports: ['P', 'A', 'T'], paths: [['P', 'A'], ['A', 'T']],
    fr: [`if normallyOpen > 0.5 then ${rest('pos')} else ${act('pos')}`, `if normallyOpen > 0.5 then ${act('pos')} else ${rest('pos')}`],
  }),
  valve42: (kind) => valveText('valve42', kind, '4/2 directional valve', {
    model: 'Valve42', two: true, ports: ['P', 'T', 'A', 'B'], paths: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T']], fr: [act('pos'), act('pos'), rest('pos'), rest('pos')],
  }),
  valve43: (kind) => valveText('valve43', kind, '4/3 directional valve', {
    model: 'Valve43', two: false, ports: ['P', 'T', 'A', 'B'], paths: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T'], ['P', 'T']],
    extraParams: ['  parameter Integer centreKind "0 closed, 1 open, 2 tandem, 3 float";'], protectedDecl: ['  Real c;'],
    extraEq: [`  c = ${rest('abs(pos)')}*centreFraction;`],
    fr: [`${act('pos')} + (if centreKind == 1 then c else 0)`, `${act('pos')} + (if centreKind == 1 or centreKind == 3 then c else 0)`,
      `${act('-pos')} + (if centreKind == 1 then c else 0)`, `${act('-pos')} + (if centreKind == 1 or centreKind == 3 then c else 0)`, 'if centreKind == 2 then c else 0'],
  }),
  valve52: (kind) => valveText('valve52', kind, '5/2 directional valve', {
    model: 'Valve52', two: true, ports: ['P', 'A', 'B', 'EA', 'EB'], paths: [['P', 'A'], ['B', 'EB'], ['P', 'B'], ['A', 'EA']], fr: [act('pos'), act('pos'), rest('pos'), rest('pos')],
  }),
  cylinder2: (kind) => cylinderText(kind, false),
  cylinder1: (kind) => cylinderText(kind, true),
  tank: () => L('model Tank "tank: an infinite reservoir at a fixed gauge pressure (the net has no Node: the tank sets the pressure)"',
    '  FluidPort T;', '  input Real pressure;', '  Real q(unit="m3/s") "flow into the tank (as the engine reports it)";', 'equation', '  T.p = pressure;', '  q = T.q;', 'end Tank;'),
  primemover: () => L('model PrimeMover "prime mover: an ideal speed source"', '  ShaftPort M;', '  input Real speed;', 'equation', '  M.w = speed;', 'end PrimeMover;'),
  pump: (kind) => L('model Pump "fixed displacement pump: q = D w - leakage (pP - pS)"', '  FluidPort P, S;', '  ShaftPort M;', ...paramLines('pump', kind),
    '  Real q(unit="m3/s");', '  output Real vP(unit="m3");', 'equation', '  q = displacement*M.w - leakage*(P.p - S.p);', '  P.q = -q;', '  S.q = q;', '  M.tau = 0;', '  vP = volume;', 'end Pump;'),
  relief: (kind) => L('model Relief "relief valve: q = qRated (p - pSet) / pOverride above the cracking pressure (linear override)"', '  FluidPort P, T;', ...paramLines('relief', kind),
    '  Real q(unit="m3/s");', 'equation', '  q = if P.p - T.p - pSet > 0 then qRated/pOverride*(P.p - T.p - pSet) else 0;', '  P.q = q;', '  T.q = -q;', 'end Relief;'),
  reducer: (kind) => reducerText('Reducer', 'reducer', kind, 'pressure reducing valve'),
  regulator: (kind) => reducerText('Regulator', 'regulator', kind, 'pressure regulator'),
  motor: (kind) => L('model Motor "hydraulic motor: q = D w + leakage dp, torque = efficiency D dp, inertia and viscous friction"', '  FluidPort A, B;', ...paramLines('motor', kind),
    '  parameter Real loadInertia(unit="kg.m2");', '  input Real torqueIn(unit="N.m");', '  Real w(unit="rad/s", start=x0, fixed=true);', '  Real T(unit="N.m");', '  Real q(unit="m3/s");',
    '  output Real vA(unit="m3");', '  output Real vB(unit="m3");',
    'equation', '  q = displacement*w + leakage*(A.p - B.p);', '  A.q = q;', '  B.q = -q;', '  T = efficiency*displacement*(A.p - B.p);', '  vA = volume;', '  vB = volume;',
    '  (inertia + loadInertia)*der(w) = T - loadTorque - torqueIn - friction*w;', 'end Motor;'),
  accumulator: (kind) => L('model Accumulator "gas-charged accumulator: p V^n = const, oil port as a conductance, empty mode when the bladder is at its stop"', '  FluidPort P;', ...paramLines('accumulator', kind),
    '  Real Vo(unit="m3", start=initialOil, fixed=true);', '  Real pgas(unit="Pa");', '  Real q(unit="m3/s");', '  Boolean empty "bladder at its stop (no flow)";',
    'equation',
    '  pgas = (preCharge + pAtm)*(volume/noEvent(max(volume - Vo, 0.02*volume)))^index - pAtm;',
    '  q = if empty then 0 else conductance*(P.p - pgas);', '  P.q = q;', '  der(Vo) = q;',
    '  when initial() then', '    empty = Vo <= 0 and P.p < preCharge;',
    '  elsewhen (not pre(empty)) and Vo < 0 then', '    empty = true;', '    reinit(Vo, 0);',
    '  elsewhen pre(empty) and P.p > preCharge then', '    empty = false;', '  end when;', 'end Accumulator;'),
  line: (kind) => L('model Line "line: one lumped pi section, half the oil volume at each end, inertance rho l / A, friction by the larger of Hagen-Poiseuille and Blasius"', '  FluidPort A, B;', ...paramLines('line', kind),
    '  Real q(unit="m3/s", start=0, fixed=true);', '  output Real vA(unit="m3");', '  output Real vB(unit="m3");',
    'protected', '  parameter Real Af(unit="m2") = pi*diameter^2/4;', '  parameter Real Li = inertanceFactor*rho*length/Af;', '  parameter Real Vh = Af*length/2;',
    'equation', '  A.q = q;', '  B.q = -q;', '  vA = Vh;', '  vB = Vh;', '  Li*der(q) = A.p - B.p - lineFriction(q, length, diameter, Af);', 'end Line;'),
  filter: (kind) => linearText('Filter', 'filter', kind, 'filter: a laminar (linear) resistance'),
  flowmeter: (kind) => linearText('FlowMeter', 'flowmeter', kind, 'flow meter: a small linear resistance, reports the flow'),
  airsupply: () => L('model AirSupply "compressed air supply: an ideal gauge pressure source (the net has no Node: the supply sets the pressure)"', '  FluidPort P;', '  input Real pressure;',
    '  Real q(unit="kg/s") "flow out of the supply (as the engine reports it)";', 'equation', '  P.p = pressure;', '  q = -P.q;', 'end AirSupply;'),
  reservoir: (kind) => L('model Reservoir "air reservoir: a rigid volume"', '  FluidPort P;', ...paramLines('reservoir', kind), '  output Real vP(unit="m3");', 'equation', '  vP = volume;', '  P.q = 0;', 'end Reservoir;'),
  exhaust: (kind) => L('model Exhaust "exhaust / silencer: a restriction to the atmosphere (gauge pressure 0)"', '  FluidPort P;', ...paramLines('exhaust', kind), `  Path path(${capMods(kind)});`, '  Real q(unit="kg/s");',
    'equation', '  path.frac = opening;', '  path.pa = P.p;', '  path.pb = 0;', '  q = path.q;', '  P.q = q;', 'end Exhaust;'),
  quickexhaust: (kind) => L('model QuickExhaust "quick exhaust valve: supply to the cylinder while the supply is above it, else cylinder to exhaust (switched over 1 kPa)"', '  FluidPort P, A, R;', ...paramLines('quickexhaust', kind),
    `  Path sup(${capMods(kind)});`, '  Path exh(C=exhC, b=exhB);', '  Real qPA(unit="kg/s");', '  Real qAR(unit="kg/s");', 'protected', '  Real sw;',
    'equation', '  sup.frac = 1;', '  sup.pa = P.p;', '  sup.pb = A.p;', '  exh.frac = 1;', '  exh.pa = A.p;', '  exh.pb = R.p;',
    '  sw = min(max((A.p - P.p)/1e3 + 0.5, 0), 1);', '  qPA = noEvent(max(0, sup.q));', '  qAR = sw*noEvent(max(0, exh.q));',
    '  P.q = qPA;', '  A.q = -qPA + qAR;', '  R.q = -qAR;', 'end QuickExhaust;'),
};

function reducerText(model, type, kind, what) {
  return L(`model ${model} "${what}: P to A through a restriction that closes as the outlet pressure approaches the set pressure"`, '  FluidPort P, A;', ...paramLines(type, kind),
    `  Path path(${capMods(kind)});`, `  Real q(unit=${Q(flowUnit(kind))});`,
    'equation', '  path.frac = min(max((pSet - A.p)/band, 0), 1);', '  path.pa = P.p;', '  path.pb = A.p;', '  q = path.q;', '  P.q = q;', '  A.q = -q;', `end ${model};`);
}
function linearText(model, type, kind, what) {
  return L(`model ${model} ${Q(what)}`, '  FluidPort A, B;', ...paramLines(type, kind), '  Real q(unit="m3/s");', 'protected', '  parameter Real G = qRated/dpRated;',
    'equation', '  q = G*(A.p - B.p);', '  A.q = q;', '  B.q = -q;', `end ${model};`);
}

/** The cylinder: the engine's piston with modes d = 0 (held), +1, -1: stiction, Coulomb + viscous friction, inelastic end stops. */
function cylinderText(kind, single) {
  const type = single ? 'cylinder1' : 'cylinder2', model = single ? 'Cylinder1' : 'Cylinder2';
  const ports = single ? 'A' : 'A, B';
  const force = single ? 'A.p*Ap - loadForce - (springPreload + springRate*xc)' : 'A.p*Ap - B.p*Ar - loadForce';
  return L(
    `model ${model} "${single ? 'single acting cylinder, spring return' : 'double acting cylinder'}: lumped piston, stiction, Coulomb and viscous friction, inelastic end stops"`,
    `  FluidPort ${ports};`, ...paramLines(type, kind, ['pistonMass']),
    '  parameter Real pistonMass(unit="kg");', '  parameter Real loadMass(unit="kg") "mass of the load (loads table)";', '  input Real loadForce(unit="N") "load force, positive toward retracting";',
    '  output Real vA(unit="m3");', '  output Real dvA(unit="m3/s");', ...(single ? [] : ['  output Real vB(unit="m3");', '  output Real dvB(unit="m3/s");']),
    '  Real x(unit="m", start=x0, fixed=true) "position, 0 = retracted";', '  Real v(unit="m/s", start=0, fixed=true);',
    '  Real F(unit="N") "net force before friction";', '  Integer d "mode: 0 held, +1 extending, -1 retracting";',
    'protected',
    '  parameter Real Ap(unit="m2") = pi*bore^2/4;', ...(single ? [] : ['  parameter Real Ar(unit="m2") = Ap - pi*rod^2/4;']),
    '  parameter Real m(unit="kg") = pistonMass + loadMass;', '  parameter Real Fs(unit="N") = max(stiction, friction) "breakaway force";',
    '  parameter Real tolx(unit="m") = 1e-9*max(stroke, 1e-6);', '  Real xc(unit="m");', '  Real vm(unit="m/s");',
    'equation',
    '  xc = noEvent(min(max(x, 0), stroke));', '  vm = if d == 0 then 0 else v;', `  F = ${force};`,
    '  vA = deadFraction*Ap*stroke + Ap*xc;', '  dvA = Ap*vm;',
    ...(single ? ['  A.q = 0;'] : ['  vB = deadFraction*Ar*stroke + Ar*(stroke - xc);', '  dvB = -Ar*vm;', '  A.q = leakage*(A.p - B.p);', '  B.q = -leakage*(A.p - B.p);']),
    '  der(x) = vm;', '  der(v) = if d == 0 then 0 else (F - friction*d - viscous*v)/m;',
    '  when initial() then',
    '    d = if x >= stroke - tolx then (if F < -Fs then -1 else 0) elseif x <= tolx then (if F > Fs then 1 else 0) elseif abs(F) > Fs then (if F > 0 then 1 else -1) else 0;',
    '  elsewhen pre(d) <> 0 and v*pre(d) < 0 then',
    '    d = if abs(F) <= Fs then 0 else (if F > 0 then 1 else -1);', '    reinit(v, 0);',
    '  elsewhen (pre(d) > 0 and x >= stroke) or (pre(d) < 0 and x <= 0) then',
    '    d = 0;', '    reinit(v, 0);', '    reinit(x, if pre(d) > 0 then stroke else 0);',
    '  elsewhen pre(d) == 0 and ((x >= stroke - tolx and F < -Fs) or (x <= tolx and F > Fs) or (x > tolx and x < stroke - tolx and abs(F) > Fs)) then',
    '    d = if x >= stroke - tolx then -1 elseif x <= tolx then 1 elseif F > 0 then 1 else -1;',
    '  end when;', `end ${model};`);
}

/* ---------------------------------------------------------------- package pieces */
function supportText(kind, med, Vmin, usedTypes) {
  const L2 = [];
  L2.push('  constant Real pi = 3.141592653589793;', `  constant Real pAtm(unit="Pa") = ${N(med.pAtm)} "atmospheric pressure: all pressures in this package are GAUGE above it";`, `  constant Real Vmin(unit="m3") = ${N(Vmin)} "smallest volume of a net (the engine's minNodeVolume)";`);
  if (kind === 'oil') {
    L2.push(`  constant Real rho(unit="kg/m3") = ${N(med.density)};`, `  constant Real nu(unit="m2/s") = ${N(med.kinematicViscosity)};`, `  constant Real bulkModulus(unit="Pa") = ${N(med.bulkModulus)};`,
      `  constant Real airFraction = ${N(med.airFraction)} "free gas at atmospheric pressure, volume fraction";`, `  constant Real airIndex = ${N(med.airIndex)};`, `  constant Real regularize(unit="Pa") = ${N(med.regularize)};`);
  } else {
    L2.push(`  constant Real Rgas(unit="J/(kg.K)") = ${N(med.R)};`, `  constant Real Tgas(unit="K") = ${N(med.temperature)};`, `  constant Real nPoly = ${N(med.n)} "polytropic index (1 = isothermal)";`,
      `  constant Real rho0(unit="kg/m3") = ${N(med.refDensity)} "ISO 6358 reference density (not checked against the standard)";`, `  constant Real T0(unit="K") = ${N(med.refTemperature)};`, `  constant Real regularize = ${N(med.regularize)};`);
  }
  L2.push('', '  connector FluidPort "fluid connection: gauge pressure and flow into the component"', '    Real p(unit="Pa");', `    flow Real q(unit=${Q(flowUnit(kind))});`, '  end FluidPort;',
    '', '  connector ShaftPort "shaft connection"', '    Real w(unit="rad/s");', '    flow Real tau(unit="N.m");', '  end ShaftPort;');
  L2.push('', '  function sreg "smoothed signed square root x / (x^2 + eps^2)^(1/4)"', '    input Real x;', '    input Real eps;', '    output Real y;', '  algorithm', '    y := x/(x*x + eps*eps)^0.25;', '  end sreg;');
  if (kind === 'oil') {
    L2.push('', '  function bulkEff "effective bulk modulus of the oil with entrained air (gauge pressure in)"', '    input Real p;', '    output Real beta;', '  protected', '    Real pa;', '    Real r;', '  algorithm',
      '    pa := max(p + pAtm, 1e3);');
    if (med.airFraction > 0) L2.push('    r := (airFraction/(1 - airFraction))*(pAtm/pa)^(1/airIndex);', '    beta := (1 + r)/(1/bulkModulus + r/(airIndex*pa));');
    else L2.push('    beta := bulkModulus;');
    L2.push('  end bulkEff;');
    L2.push('', '  model Path "restriction by the orifice equation: q = frac cd A sqrt(2/rho) sreg(pa - pb)"', '    parameter Real area(unit="m2");', '    parameter Real cd;', '    input Real frac;', '    input Real pa;', '    input Real pb;',
      '    output Real q;', '  equation', '    q = if frac > 1e-12 then cd*area*sqrt(2/rho)*frac*sreg(pa - pb, regularize) else 0;', '  end Path;');
    L2.push('', '  model Node "a free net: one pressure state, the volume of the parts on it, oil compressibility"', '    FluidPort P;', '    input Real vol(unit="m3");', '    input Real dvol(unit="m3/s");',
      '    parameter Real p0(unit="Pa") = 0;', '    Real p(unit="Pa", start=p0, fixed=true);', '  equation', '    P.p = p;', '    der(p) = bulkEff(p)/noEvent(max(vol, Vmin))*(P.q - dvol);', '  end Node;');
    if (usedTypes.has('line')) L2.push('', '  function lineFriction "pressure drop of a line: the larger of Hagen-Poiseuille (laminar) and Blasius (turbulent)"', '    input Real q;', '    input Real length;', '    input Real diameter;', '    input Real Af;', '    output Real dp;',
      '  protected', '    Real v;', '    Real Re;', '    Real lam;', '    Real tur;', '  algorithm', '    v := q/Af;', '    Re := abs(v)*diameter/nu;', '    lam := 32*rho*nu*length*v/(diameter*diameter);',
      '    if Re < 1 then', '      dp := lam;', '    else', '      tur := 0.3164*Re^(-0.25)*(length/diameter)*(rho/2)*v*abs(v);', '      dp := if abs(tur) > abs(lam) then tur else lam;', '    end if;', '  end lineFriction;');
  } else {
    L2.push('', '  model Path "restriction by ISO 6358 (sonic conductance C, critical ratio b): choked or subsonic elliptic curve; mass flow"', '    parameter Real C(unit="m3/(s.Pa)");', '    parameter Real b;', '    input Real frac;', '    input Real pa;', '    input Real pb;',
      '    output Real q(unit="kg/s");', '  protected', '    Real A;', '    Real B;', '    Real up;', '    Real dn;', '    Real r;', '    Real s;', '    Real f;', '    Real k;', '    Boolean choked;', '  equation',
      '    A = pa + pAtm;', '    B = pb + pAtm;', '    up = noEvent(if A >= B then A else B);', '    dn = noEvent(if A >= B then B else A);', '    r = dn/up;', '    choked = r <= b;', '    s = (r - b)/(1 - b);',
      '    f = if choked then 1 else sreg(1 - s*s, regularize);', '    k = C*frac*rho0*up*sqrt(T0/Tgas);', '    q = if frac > 1e-12 then (if noEvent(A >= B) then k*f else -k*f) else 0;', '  end Path;');
    L2.push('', '  model Node "a free net: one pressure state, the volume of the parts on it, ideal gas at the thermal assumption (nPoly)"', '    FluidPort P;', '    input Real vol(unit="m3");', '    input Real dvol(unit="m3/s");',
      '    parameter Real p0(unit="Pa") = 0;', '    Real p(unit="Pa", start=p0, fixed=true);', '  equation', '    P.p = p;', '    der(p) = (nPoly*Rgas*Tgas/noEvent(max(vol, Vmin)))*P.q - (nPoly*(p + pAtm)/noEvent(max(vol, Vmin)))*dvol;', '  end Node;');
  }
  return L2.join('\n');
}

/* ---------------------------------------------------------------- part facts: volumes, series, modifiers, inputs */
/** port -> [volume variable, volume-rate variable | null] of the parts that put volume on a net */
const VOLS = {
  pump: { P: ['vP', null] }, motor: { A: ['vA', null], B: ['vB', null] }, line: { A: ['vA', null], B: ['vB', null] }, reservoir: { P: ['vP', null] },
  cylinder2: { A: ['vA', 'dvA'], B: ['vB', 'dvB'] }, cylinder1: { A: ['vA', 'dvA'] },
};
const VALVE_PATHS = {
  valve22: [['P', 'A']], valve32: [['P', 'A'], ['A', 'T']], valve42: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T']],
  valve43: [['P', 'A'], ['B', 'T'], ['P', 'B'], ['A', 'T'], ['P', 'T']], valve52: [['P', 'A'], ['B', 'EB'], ['P', 'B'], ['A', 'EA']],
};
/** the series each part type reports (the engine's names) */
const SERIES = {
  orifice: ['q'], check: ['q'], flowcontrol1: ['q'], gauge: ['p'], cylinder2: ['x', 'v', 'F'], cylinder1: ['x', 'v', 'F'], tank: ['q'], pump: ['q'], relief: ['q'], reducer: ['q'], regulator: ['q'],
  motor: ['w', 'T'], accumulator: ['Vo', 'pgas', 'q'], line: ['q'], filter: ['q'], flowmeter: ['q'], airsupply: ['q'], exhaust: ['q'], quickexhaust: ['qPA', 'qAR'],
};
export function seriesUnit(name, kind) {
  const k = name.slice(name.lastIndexOf('.') + 1);
  if (k === 'p' || k === 'pgas') return 'Pa';
  if (k === 'x') return 'm'; if (k === 'v') return 'm/s'; if (k === 'w') return 'rad/s'; if (k === 'F') return 'N'; if (k === 'T') return 'N m';
  if (k === 'Vo') return 'm3'; if (k === 'pos') return '1';
  if (k[0] === 'q') return kind === 'air' ? 'kg/s' : 'm3/s';
  return '';
}

/** A piecewise linear function of time as an if-chain: every breakpoint is a time event; flat before the first and after the last point. */
export function pwlExpr(points) {
  const pts = points.map((q) => [Number(q[0]), Number(q[1])]);
  if (pts.length === 1) return N(pts[0][1]);
  const parts = [`if time < ${N(pts[0][0])} then ${N(pts[0][1])}`];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [t0, v0] = pts[i], [t1, v1] = pts[i + 1];
    if (!(t1 > t0)) continue;
    parts.push(`elseif time < ${N(t1)} then ${N(v0)} + (${N(v1 - v0)})*(time - ${N(t0)})/${N(t1 - t0)}`);
  }
  parts.push(`else ${N(pts[pts.length - 1][1])}`);
  return '(' + parts.join(' ') + ')';
}

/* ---------------------------------------------------------------- the writer */
const MODEL_NAME = { orifice: 'Orifice', check: 'Check', flowcontrol1: 'FlowControl1', gauge: 'Gauge', valve22: 'Valve22', valve32: 'Valve32', valve42: 'Valve42', valve43: 'Valve43', valve52: 'Valve52',
  cylinder2: 'Cylinder2', cylinder1: 'Cylinder1', tank: 'Tank', primemover: 'PrimeMover', pump: 'Pump', relief: 'Relief', reducer: 'Reducer', motor: 'Motor', accumulator: 'Accumulator', line: 'Line',
  filter: 'Filter', flowmeter: 'FlowMeter', airsupply: 'AirSupply', reservoir: 'Reservoir', exhaust: 'Exhaust', regulator: 'Regulator', quickexhaust: 'QuickExhaust' };
/** every part type the writer can express */
export const MODELICA_PARTS = Object.freeze(Object.keys(MODEL_NAME));
const CENTRES = ['closed', 'open', 'tandem', 'float'];

export function toModelica(circuit, opts = {}) {
  const name = opts.name === undefined ? 'FluidPowerCircuit' : opts.name;
  if (typeof name !== 'string' || !NAME_RE.test(name) || RESERVED.has(name)) return { ok: false, text: '', problems: [prob('modelica.name', 'error', msg('modelicalink.say.modelica.name'), [], { name: String(name).slice(0, 80) })], map: null };
  const v = validate(circuit);
  if (!v.ok) return { ok: false, text: '', problems: v.problems, map: null };
  try { return write(circuit, name, opts, v.problems); } catch (e) {
    return { ok: false, text: '', problems: [prob('modelica.exception', 'error', msg('modelicalink.say.modelica.exception', { message: e && e.message ? e.message : String(e) }), [], {})], map: null };
  }
}

function write(circuit, name, opts, warnings) {
  const c = normalize(circuit);
  const med = c.medium, kind = med.kind;
  const problems = [...warnings];
  if ((circuit.run && circuit.run.init === 'steady')) problems.push(prob('modelica.init', 'warning', msg('modelicalink.say.modelica.init'), [], {}));
  const Vmin = c.run.minNodeVolume !== undefined && Number.isFinite(c.run.minNodeVolume) ? c.run.minNodeVolume : 1e-6;
  const tEnd = c.run.tEnd, interval = opts.interval !== undefined ? opts.interval : c.run.maxStep, tol = opts.tolerance !== undefined ? opts.tolerance : 1e-6;
  // identifiers: part ids are letters, digits, _ or - ; a Modelica name cannot hold - or start with a digit, nor be a keyword
  const used = new Set(['Circuit', 'time']);
  const partName = new Map(), netName = new Map();
  const claim = (raw, prefix) => {
    let s = String(raw).replace(/-/g, '_');
    if (!/^[A-Za-z_]/.test(s) || RESERVED.has(s)) s = prefix + s;
    let t = s, i = 1;
    while (used.has(t)) t = s + '_' + (++i);
    used.add(t);
    return t;
  };
  for (const pt of c.parts) { const id = claim(pt.id, 'p_'); partName.set(pt.id, id); if (id !== pt.id) problems.push(prob('modelica.rename', 'warning', msg('modelicalink.say.modelica.rename_part', { id: pt.id, as: id }), [{ kind: 'part', id: pt.id }], { id: pt.id, as: id })); }
  for (const n of c.nets) { const id = claim(n.id, 'n_'); netName.set(n.id, id); if (id !== n.id) problems.push(prob('modelica.rename', 'warning', msg('modelicalink.say.modelica.rename_net', { id: n.id, as: id }), [{ kind: 'net', id: n.id }], { id: n.id, as: id })); }
  const byId = new Map(c.parts.map((p) => [p.id, p]));
  const portNet = new Map();
  for (const n of c.nets) for (const r of n.ports) portNet.set(r, n.id);
  const splitRef = (r) => { const i = r.lastIndexOf('.'); return [r.slice(0, i), r.slice(i + 1)]; };
  const usedTypes = new Set(c.parts.map((p) => p.type));
  // which nets are fixed (a tank or an air supply on them)
  const fixedBy = new Map();
  for (const pt of c.parts) if (FIXERS[pt.type] === 'p') fixedBy.set(portNet.get(pt.id + '.' + PART_DEFS[pt.type].ports[0].name), pt);
  const isShaft = (n) => n.ports.some((r) => { const [pid, pp] = splitRef(r); const d = PART_DEFS[byId.get(pid).type]; return d.ports.find((q) => q.name === pp).domain === 'shaft'; });

  const map = { format: 'cadcraft-fluidpower-modelica-map', version: 1, package: name, model: name + '.Circuit', medium: kind, pressures: 'gauge Pa', series: {}, units: {}, parts: {}, nets: {} };
  const addSeries = (s, m) => { map.series[s] = m; map.units[s] = seriesUnit(s, kind); };

  // ----- declarations of the circuit model
  const decls = [], eqs = [];
  const loadsBy = new Map();
  for (const l of c.loads) (loadsBy.get(l.part) || loadsBy.set(l.part, []).get(l.part)).push(l);
  const inputOf = new Map();
  for (const i of c.inputs) inputOf.set(i.part + '|' + i.signal, i.points);
  const sigExpr = (pt, signal, param) => { const p = inputOf.get(pt.id + '|' + signal); return p ? pwlExpr(p) : N(pt.p[param]); };
  const sumExpr = (list) => (list.length ? list.join(' + ') : '0');

  for (const pt of c.parts) {
    const def = PART_DEFS[pt.type], id = partName.get(pt.id), p = pt.p, mods = [];
    map.parts[pt.id] = id;
    const sigParams = new Set(def.signals.map((s) => s.param).filter(Boolean));
    for (const q of def.params) {
      if (q.media && !q.media.includes(kind)) continue;
      if (sigParams.has(q.name)) continue;
      if (q.name === 'centre') { mods.push(`centreKind=${CENTRES.indexOf(p.centre)}`); continue; }
      mods.push(`${q.name}=${N(p[q.name])}`);
    }
    if (pt.type === 'cylinder1' || pt.type === 'cylinder2') mods.push(`loadMass=${N((loadsBy.get(pt.id) || []).reduce((s, l) => s + (l.mass || 0), 0))}`);
    if (pt.type === 'motor') mods.push(`loadInertia=${N((loadsBy.get(pt.id) || []).reduce((s, l) => s + (l.inertia || 0), 0))}`);
    decls.push(`  ${MODEL_NAME[pt.type]} ${id}${mods.length ? '(' + mods.join(', ') + ')' : ''};`);
    // inputs (signals and loads)
    for (const s of def.signals) eqs.push(`  ${id}.${s.name} = ${sigExpr(pt, s.name, s.param)};`);
    if (pt.type === 'cylinder1' || pt.type === 'cylinder2') eqs.push(`  ${id}.loadForce = ${sumExpr((loadsBy.get(pt.id) || []).filter((l) => l.force).map((l) => pwlExpr(l.force)))};`);
    if (pt.type === 'motor') eqs.push(`  ${id}.torqueIn = ${sumExpr((loadsBy.get(pt.id) || []).filter((l) => l.torque).map((l) => pwlExpr(l.torque)))};`);
    // series
    for (const s of SERIES[pt.type] || []) addSeries(`${pt.id}.${s}`, `${id}.${s}`);
    if (VALVE_PATHS[pt.type]) { for (const [a, b] of VALVE_PATHS[pt.type]) addSeries(`${pt.id}.q${a}${b}`, `${id}.q${a}${b}`); addSeries(`${pt.id}.pos`, `${id}.pos`); }
  }
  // ----- nets
  for (const n of c.nets) {
    const nid = netName.get(n.id);
    map.nets[n.id] = nid;
    if (isShaft(n)) {
      const refs = n.ports.map((r) => { const [pid, pp] = splitRef(r); return `${partName.get(pid)}.${pp}`; });
      for (let i = 1; i < refs.length; i++) eqs.push(`  connect(${refs[0]}, ${refs[i]});`);
      continue;
    }
    const fx = fixedBy.get(n.id);
    const refs = n.ports.map((r) => { const [pid, pp] = splitRef(r); return `${partName.get(pid)}.${pp}`; });
    if (fx) {
      for (let i = 1; i < refs.length; i++) eqs.push(`  connect(${refs[0]}, ${refs[i]});`);
      addSeries(`${n.id}.p`, `${partName.get(fx.id)}.${PART_DEFS[fx.type].ports[0].name}.p`);
      continue;
    }
    const initial = c.run.initial || {};
    const p0 = initial[n.id] !== undefined && Number.isFinite(initial[n.id]) ? initial[n.id] : 0;
    decls.push(`  Node ${nid}(p0=${N(p0)});`);
    for (const r of refs) eqs.push(`  connect(${r}, ${nid}.P);`);
    const vs = [], dvs = [];
    for (const r of n.ports) {
      const [pid, pp] = splitRef(r), pt = byId.get(pid), vv = VOLS[pt.type] && VOLS[pt.type][pp];
      if (!vv) continue;
      vs.push(`${partName.get(pid)}.${vv[0]}`);
      if (vv[1]) dvs.push(`${partName.get(pid)}.${vv[1]}`);
    }
    eqs.push(`  ${nid}.vol = ${sumExpr(vs)};`, `  ${nid}.dvol = ${sumExpr(dvs)};`);
    addSeries(`${n.id}.p`, `${nid}.p`);
  }

  // ----- models of the parts used (in a fixed order)
  const modelTexts = [];
  for (const t of MODELICA_PARTS) if (usedTypes.has(t)) modelTexts.push(MODELS[t](kind));
  const header = [
    `package ${name} "Fluid power circuit written by CadCraft (lib/fluidpower modelica-out.js): our own component models, no library needed"`,
    '  // An engineering aid, not an approval. The equations are those of the CadCraft fluid power engine (lib/fluidpower, README.md): gauge pressures,',
    `  // ${kind === 'air' ? 'air mass flows by ISO 6358 (not checked against the standard)' : 'oil volume flows by the orifice equation'}, lumped nets, located events. Generated: do not edit by hand.`,
  ];
  const indent = (s) => s.split('\n').map((l) => (l ? '  ' + l : l)).join('\n');
  const circuit0 = [
    'model Circuit "the circuit: parts, nets, inputs"', ...decls.map((l) => '  ' + l.trimStart()), 'equation', ...eqs.map((l) => l),
    `  annotation(experiment(StartTime=0, StopTime=${N(tEnd)}, Interval=${N(interval)}, Tolerance=${N(tol)}));`, 'end Circuit;',
  ].join('\n');
  const text = [header.join('\n'), supportText(kind, med, Vmin, usedTypes), '', ...modelTexts.map((m) => indent(m) + '\n'), indent(circuit0), `end ${name};`, ''].join('\n');
  map.experiment = { startTime: 0, stopTime: tEnd, interval, tolerance: tol };
  return { ok: true, text, problems, map };
}
void PARTS;
