/* SPDX-License-Identifier: Apache-2.0 */
/**
 * circuit.js: the neutral circuit description, its checks and the part catalogue (FX.760). DOM-free, plain JSON in and out.
 * The format is written down, with a worked example, in lib/fluidpower/README.md. Later lanes follow that file; never change the
 * format without logging it in docs/fluid-power/engine.md.
 *
 *   makeCircuit({ medium }) / addPart / connect / setInput / setLoad    small builders for tests and readers
 *   validate(circuit)    -> { ok, problems }       every refusal is a plain problem naming the part (or net)
 *   normalize(circuit)   -> clean copy with every default filled (what the solver reads), or null when validate fails
 *   PARTS                the catalogue: data only (JSON-safe): type, title, group, media, ports, params, signals, limits, source
 *   PART_DEFS            the same with the build() functions (engine internal)
 *   pwl(points)          piecewise linear function of time (flat before the first and after the last point)
 *
 * Problem shape (the shared Problems shape of lib/sys): { id, code, severity: 'error' | 'warning', text, about: [{ kind, id }],
 * source: { kind: 'engine', name: 'cc-fluidpower' }, vars }. `text` is English for logs; a UI translates by `code` + `vars`.
 */
import { makeMedium } from './media.js';
import { msg, partTitle } from './messages.js';
import { COMMON_DEFS } from './parts-common.js';
import { HYDRAULIC_DEFS } from './parts-hydraulic.js';
import { PNEUMATIC_DEFS } from './parts-pneumatic.js';

export const FORMAT = 'cadcraft-fluidpower';
export const VERSION = 1;

export function problem(code, severity, text, about = [], vars = {}) {
  return { id: 'fp:' + code + ':' + about.map((a) => a.id).join(','), code, severity, text, about, source: { kind: 'engine', name: 'cc-fluidpower' }, vars };
}

export const PART_DEFS = Object.fromEntries([...COMMON_DEFS, ...HYDRAULIC_DEFS, ...PNEUMATIC_DEFS].map((d) => [d.type, d]));
/** What a net carries when one of these parts is on it: a fixed pressure ('p') or a fixed shaft speed ('w'). */
export const FIXERS = { tank: 'p', airsupply: 'p', primemover: 'w' };
export const PARTS = Object.fromEntries(Object.values(PART_DEFS).map((d) => [d.type, JSON.parse(JSON.stringify({
  type: d.type, title: d.title, group: d.group, media: d.media, ports: d.ports, params: d.params, signals: d.signals, limits: d.limits, source: d.source,
  fixes: FIXERS[d.type] || null,
}))]));

/** Piecewise linear function of t from [[t, v], ...]; flat outside. */
export function pwl(points) {
  const n = points.length;
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (points[m][0] <= t) lo = m; else hi = m; }
    const [t0, v0] = points[lo], [t1, v1] = points[hi];
    return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
  };
}

/* ------------------------------------------------------------------ builders */
export function makeCircuit(opts = {}) {
  const kind = opts.medium && opts.medium.kind ? opts.medium.kind : opts.kind || 'oil';
  return { format: FORMAT, version: VERSION, medium: { kind, ...(opts.medium || {}) }, parts: [], nets: [], inputs: [], loads: [], run: { tEnd: 5, maxStep: 1e-3, ...(opts.run || {}) } };
}
export function addPart(c, type, id, params = {}) {
  const d = PART_DEFS[type];
  c.parts.push({ id, type, params: { ...params }, ports: d ? d.ports.map((p) => p.name) : [] });
  return c;
}
let netCounter = 0;
export function connect(c, ...refs) {
  const list = Array.isArray(refs[0]) ? refs[0] : refs;
  c.nets.push({ id: 'N' + (++netCounter), ports: [...list] });
  return c;
}
export function setInput(c, part, signal, points) { c.inputs.push({ part, signal, points }); return c; }
export function setLoad(c, part, load) { c.loads.push({ part, ...load }); return c; }

/* ------------------------------------------------------------------ parameters */
const num = (v) => typeof v === 'number' && Number.isFinite(v);
function appliesTo(p, kind) { return !p.media || p.media.includes(kind); }

/** → { p, problems } the parameter set of a part for a medium kind, defaults filled, each value checked against its range. */
export function fillParams(def, kind, given, id) {
  const p = {}, problems = [];
  const about = [{ kind: 'part', id }];
  const known = new Set();
  for (const spec of def.params) {
    if (!appliesTo(spec, kind)) continue;
    known.add(spec.name);
    let v = given && given[spec.name] !== undefined ? given[spec.name] : spec.default;
    if (spec.type === 'enum') {
      if (!spec.values.includes(v)) { problems.push(problem('param.value', 'error', msg('fluidpower.say.param.enum', { id, param: spec.name, values: spec.values.join(', ') }), about, { param: spec.name, value: v })); v = spec.default; }
    } else if (spec.type === 'bool') {
      if (v === true) v = 1; else if (v === false) v = 0;
      if (v !== 0 && v !== 1) { problems.push(problem('param.value', 'error', msg('fluidpower.say.param.bool', { id, param: spec.name }), about, { param: spec.name, value: v })); v = spec.default; }
    } else if (!num(v)) {
      problems.push(problem('param.value', 'error', msg('fluidpower.say.param.missing', { id, param: spec.name }), about, { param: spec.name, value: v })); v = spec.default;
    } else if ((spec.min !== null && v < spec.min) || (spec.max !== null && v > spec.max)) {
      problems.push(problem('param.range', 'error', msg('fluidpower.say.param.outside', { id, param: spec.name, value: v, unit: spec.unit, min: spec.min, max: spec.max }), about, { param: spec.name, value: v, min: spec.min, max: spec.max }));
    }
    p[spec.name] = v;
  }
  if (given) for (const k of Object.keys(given)) if (!known.has(k)) problems.push(problem('param.unknown', 'warning', msg('fluidpower.say.param.unused', { id, param: k, type: def.type, medium: kind }), about, { param: k }));
  return { p, problems };
}

const splitRef = (ref) => { const i = typeof ref === 'string' ? ref.lastIndexOf('.') : -1; return i > 0 ? [ref.slice(0, i), ref.slice(i + 1)] : [null, null]; };

/* ------------------------------------------------------------------ validate */
export function validate(c) {
  const out = [];
  const err = (code, text, about = [], vars = {}) => out.push(problem(code, 'error', text, about, vars));
  const warn = (code, text, about = [], vars = {}) => out.push(problem(code, 'warning', text, about, vars));
  if (!c || typeof c !== 'object') { err('circuit.format', msg('fluidpower.say.circuit.not_object')); return { ok: false, problems: out }; }
  if (c.format !== FORMAT) err('circuit.format', msg('fluidpower.say.circuit.format', { format: FORMAT }), [], { format: c.format });
  if (c.version !== VERSION) err('circuit.version', msg('fluidpower.say.circuit.version', { version: c.version, supported: VERSION }), [], { version: c.version });
  const mm = makeMedium(c.medium || {});
  for (const p of mm.problems) err(p.code, p.text, [{ kind: 'medium', id: 'medium' }], p.vars);
  const kind = mm.medium.kind;
  const parts = Array.isArray(c.parts) ? c.parts : [], nets = Array.isArray(c.nets) ? c.nets : [];
  if (!Array.isArray(c.parts)) err('circuit.parts', msg('fluidpower.say.circuit.parts'));
  if (!Array.isArray(c.nets)) err('circuit.nets', msg('fluidpower.say.circuit.nets'));
  const byId = new Map();
  for (const pt of parts) {
    const about = [{ kind: 'part', id: pt && pt.id }];
    if (!pt || typeof pt.id !== 'string' || !/^[A-Za-z0-9_\-]+$/.test(pt.id)) { err('part.id', msg('fluidpower.say.part.id', { got: String(pt && JSON.stringify(pt.id)) }), about); continue; }
    if (byId.has(pt.id)) { err('part.duplicate', msg('fluidpower.say.part.duplicate', { id: pt.id }), about); continue; }
    const def = PART_DEFS[pt.type];
    if (!def) { err('part.type', msg('fluidpower.say.part.type', { id: pt.id, type: String(pt.type) }), about, { type: pt.type }); byId.set(pt.id, null); continue; }
    byId.set(pt.id, def);
    if (!def.media.includes(kind)) err('part.media', msg('fluidpower.say.part.media', { id: pt.id, part: partTitle(def), medium: kind }), about, { type: pt.type, medium: kind });
    if (pt.ports !== undefined) {
      const want = def.ports.map((p) => p.name).join(',');
      if (!Array.isArray(pt.ports) || pt.ports.join(',') !== want) err('part.ports', msg('fluidpower.say.part.ports', { id: pt.id, type: def.type, ports: want }), about, { type: pt.type, want });
    }
    const fp = fillParams(def, kind, pt.params || {}, pt.id);
    for (const p of fp.problems) out.push(p);
    const q = fp.p;
    if (def.type === 'cylinder2' && !out.some((p) => p.about[0] && p.about[0].id === pt.id && p.severity === 'error')) {
      if (!(q.rod < q.bore)) err('param.range', msg('fluidpower.say.part.rod', { id: pt.id }), about, { param: 'rod' });
    }
    if ((def.type === 'cylinder1' || def.type === 'cylinder2') && q.x0 > q.stroke) err('param.range', msg('fluidpower.say.part.start', { id: pt.id }), about, { param: 'x0' });
  }
  // nets
  const portNet = new Map(); // "ID.PORT" -> net id
  const netIds = new Set();
  for (const n of nets) {
    const about = [{ kind: 'net', id: n && n.id }];
    if (!n || typeof n.id !== 'string' || !n.id) { err('net.id', msg('fluidpower.say.net.id'), about); continue; }
    if (netIds.has(n.id)) { err('net.duplicate', msg('fluidpower.say.net.duplicate', { id: n.id }), about); continue; }
    netIds.add(n.id);
    const refs = Array.isArray(n.ports) ? n.ports : [];
    if (refs.length < 2) err('net.dangling', msg('fluidpower.say.net.dangling', { id: n.id }), about, { net: n.id });
    const domains = new Set();
    for (const ref of refs) {
      const [pid, pn] = splitRef(ref);
      const def = pid !== null ? byId.get(pid) : undefined;
      if (pid === null || !byId.has(pid)) { err('net.ref', msg('fluidpower.say.net.ref', { id: n.id, ref: JSON.stringify(ref) }), about, { ref }); continue; }
      if (!def) continue;
      const pd = def.ports.find((p) => p.name === pn);
      if (!pd) { err('net.ref', msg('fluidpower.say.net.noport', { id: n.id, part: pid, port: pn }), [{ kind: 'part', id: pid }, ...about], { ref }); continue; }
      domains.add(pd.domain);
      if (portNet.has(ref)) err('port.twice', msg('fluidpower.say.port.twice', { ref, first: portNet.get(ref), second: n.id }), [{ kind: 'part', id: pid }], { ref });
      else portNet.set(ref, n.id);
    }
    if (domains.size > 1) err('net.domain', msg('fluidpower.say.net.domain', { id: n.id }), about, { net: n.id });
  }
  // every port connected
  for (const pt of parts) {
    const def = pt && byId.get(pt.id);
    if (!def) continue;
    for (const pd of def.ports) if (!portNet.has(pt.id + '.' + pd.name)) err('port.open', msg('fluidpower.say.port.open', { id: pt.id, port: pd.name }), [{ kind: 'part', id: pt.id }], { port: pd.name });
  }
  // sources per net, references
  const fixersByNet = new Map();
  let tanks = 0, supplies = 0, exhausts = 0;
  for (const pt of parts) {
    if (!pt || !byId.get(pt.id)) continue;
    if (pt.type === 'tank') tanks++;
    if (pt.type === 'airsupply') supplies++;
    if (pt.type === 'exhaust') exhausts++;
    const fx = FIXERS[pt.type];
    if (!fx) continue;
    const port0 = PART_DEFS[pt.type].ports[0].name;
    const net = portNet.get(pt.id + '.' + port0);
    if (!net) continue;
    (fixersByNet.get(net) || fixersByNet.set(net, []).get(net)).push(pt.id);
  }
  for (const [net, ids] of fixersByNet) if (ids.length > 1) err('net.sources', PART_DEFS[parts.find((p) => p.id === ids[0]).type].ports[0].domain === 'shaft' ? msg('fluidpower.say.net.sources.speed', { net, count: ids.length, ids: ids.join(', ') }) : msg('fluidpower.say.net.sources.pressure', { net, count: ids.length, ids: ids.join(', ') }), ids.map((id) => ({ kind: 'part', id })), { net, parts: ids });
  for (const n of nets) {
    if (!n || !Array.isArray(n.ports)) continue;
    const shaft = n.ports.some((r) => { const [pid, pn] = splitRef(r); const d = byId.get(pid); return d && d.ports.some((p) => p.name === pn && p.domain === 'shaft'); });
    if (shaft && !fixersByNet.has(n.id)) err('shaft.noSource', msg('fluidpower.say.shaft.nosource', { id: n.id }), [{ kind: 'net', id: n.id }], { net: n.id });
  }
  if (kind === 'oil' && tanks === 0) err('circuit.noTank', msg('fluidpower.say.circuit.no_tank'), [], {});
  if (kind === 'air' && supplies === 0 && exhausts === 0) err('circuit.noExhaust', msg('fluidpower.say.circuit.no_air'), [], {});
  else if (kind === 'air' && exhausts === 0 && parts.some((p) => PART_DEFS[p.type] && PART_DEFS[p.type].ports.some((q) => q.name === 'EA' || q.name === 'R' || q.name === 'T'))) warn('circuit.noExhaust', msg('fluidpower.say.circuit.no_exhaust'), [], {});
  // inputs and loads
  const checkPoints = (pts, what, about) => {
    if (!Array.isArray(pts) || pts.length < 1) { err('input.points', msg('fluidpower.say.input.points', { what }), about); return; }
    let last = -Infinity;
    for (const pt of pts) {
      if (!Array.isArray(pt) || !num(pt[0]) || !num(pt[1])) { err('input.points', msg('fluidpower.say.input.numbers', { what }), about); return; }
      if (pt[0] < last) { err('input.order', msg('fluidpower.say.input.backwards', { what }), about); return; }
      if (pt[0] < 0) { err('input.order', msg('fluidpower.say.input.start', { what }), about); return; }
      last = pt[0];
    }
  };
  for (const inp of Array.isArray(c.inputs) ? c.inputs : []) {
    const about = [{ kind: 'part', id: inp && inp.part }];
    const def = inp && byId.get(inp.part);
    if (!inp || !byId.has(inp.part)) { err('input.part', msg('fluidpower.say.input.part', { part: String(inp && inp.part) }), about); continue; }
    if (!def) continue;
    if (!def.signals.some((s) => s.name === inp.signal)) { err('input.signal', msg('fluidpower.say.input.signal', { part: inp.part, type: def.type, signal: String(inp.signal) }), about, { signal: inp.signal }); continue; }
    checkPoints(inp.points, `${inp.part} ${inp.signal}`, about);
  }
  for (const ld of Array.isArray(c.loads) ? c.loads : []) {
    const about = [{ kind: 'part', id: ld && ld.part }];
    const def = ld && byId.get(ld.part);
    if (!ld || !byId.has(ld.part)) { err('load.part', msg('fluidpower.say.load.missing', { part: String(ld && ld.part) }), about); continue; }
    if (!def) continue;
    const cyl = def.type === 'cylinder1' || def.type === 'cylinder2', mot = def.type === 'motor';
    if (!cyl && !mot) { err('load.part', msg('fluidpower.say.load.only', { part: ld.part }), about); continue; }
    if (cyl && (ld.inertia !== undefined || ld.torque !== undefined)) err('load.field', msg('fluidpower.say.load.cylinder', { part: ld.part }), about);
    if (mot && (ld.mass !== undefined || ld.force !== undefined)) err('load.field', msg('fluidpower.say.load.motor', { part: ld.part }), about);
    for (const k of ['mass', 'inertia']) if (ld[k] !== undefined && !(num(ld[k]) && ld[k] >= 0)) err('load.value', msg('fluidpower.say.load.value', { part: ld.part, field: k }), about, { field: k });
    for (const k of ['force', 'torque']) if (ld[k] !== undefined) checkPoints(ld[k], `${ld.part} ${k}`, about);
  }
  if (c.run !== undefined) {
    if (!c.run || typeof c.run !== 'object') err('run.value', msg('fluidpower.say.run.object'));
    else {
      if (c.run.tEnd !== undefined && !(num(c.run.tEnd) && c.run.tEnd > 0)) err('run.value', msg('fluidpower.say.run.tend'), [], { field: 'tEnd' });
      if (c.run.maxStep !== undefined && !(num(c.run.maxStep) && c.run.maxStep > 0)) err('run.value', msg('fluidpower.say.run.maxstep'), [], { field: 'maxStep' });
    }
  }
  return { ok: !out.some((p) => p.severity === 'error'), problems: out };
}

/** The clean copy the solver reads, or null when the circuit does not validate. Parts carry `p` (all parameters, defaults filled). */
export function normalize(c) {
  const v = validate(c);
  if (!v.ok) return null;
  const { medium } = makeMedium(c.medium);
  const parts = c.parts.map((pt) => {
    const def = PART_DEFS[pt.type];
    return { id: pt.id, type: pt.type, p: fillParams(def, medium.kind, pt.params || {}, pt.id).p, ports: def.ports.map((q) => q.name) };
  });
  const run = { tEnd: 5, maxStep: 1e-3, ...(c.run || {}) };
  return { format: FORMAT, version: VERSION, medium, parts, nets: c.nets.map((n) => ({ id: n.id, ports: [...n.ports] })), inputs: (c.inputs || []).map((i) => ({ ...i })), loads: (c.loads || []).map((l) => ({ ...l })), run, warnings: v.problems.filter((p) => p.severity === 'warning') };
}
