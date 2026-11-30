/* SPDX-License-Identifier: Apache-2.0 */
/**
 * blocks.js — causal block diagrams on cc-sys (0.12 EC.14; DOM-free): blocks with inputs and one output, joined by wires, simulated in
 * continuous time, in discrete time, or both together. 64-bit numbers throughout.
 *
 * A diagram is plain data (format 'cadcraft-blocks' version 1):
 *   { format, version, name, blocks: [{ id, type, params, pos: [x, y] }], wires: [{ from: id, to: id, port: 0… }], sim: { tEnd, dt, solver } }
 * Block types (BLOCKS has their inputs, parameters and defaults):
 *   sources      constant · step · ramp · sine · pulse · inport (a value handed in from outside; `value` when nothing is handed in)
 *   arithmetic   gain · sum (signs '+-') · product (ops '*\/') · abs · saturation · deadzone · fn (sin cos exp sqrt square sign) · switch
 *   continuous   integrator · tf (num/den in s) · pid (Kp + Ki/s + Kd·N·s/(s + N)) · delay (transport delay)
 *   discrete     unitDelay · dtf (num/den in z) · dintegrator (forward Euler) · dpid · zoh (sample and hold); each has a sample time Ts
 *   sinks        scope · outport
 *
 * How a run goes (one major step of length dt):
 *   1. every block's output is worked out in an order where each block comes after the blocks it reads at once (a topological sort over the
 *      "direct feedthrough" wires); a cycle of such wires is an algebraic loop, reported as a problem and not solved;
 *   2. the discrete blocks whose sample time falls on this step take their new state; between their samples their output is held;
 *   3. the continuous states are integrated to the next step with the discrete outputs held: classical Runge–Kutta of order 4 (default),
 *      forward Euler, or the adaptive Dormand–Prince 5(4) pair inside the step (J. R. Dormand, P. J. Prince, "A family of embedded Runge–Kutta
 *      formulae", J. Comput. Appl. Math. 6 (1980) 19–26; Hairer, Nørsett, Wanner, Solving ODEs I, § II.5, table 5.2).
 * Time is k·dt, never a running sum, so step k is at the same time here and in the C code made from the diagram (cgen.js).
 * Every sample time must be a whole multiple of dt. A source that jumps between steps is seen at the next step (first-order error there).
 *
 *   newDiagram(name) · addBlock(d, type, params, pos, id) → id · connect(d, from, to, port) · disconnect(d, to, port) · removeBlock(d, id)
 *   compile(d) → { ok, problems, order, blocks }        simulate(d, { tEnd, dt, solver, inputs, rtol, atol }) → { ok, t, signals, scopes, problems }
 *   toJSON(d) / fromJSON(raw) → { ok, diagram, problems }
 */
import { problem } from './solve.js';
import { tf, tf2ss, isProper } from './control.js';
import { msg as say } from './messages.js';

export const FORMAT = 'cadcraft-blocks';
export const VERSION = 1;
export const CAPS = Object.freeze({ blocks: 500, wires: 2000, points: 400000, order: 40 });

const P = (k, kind, def, extra = {}) => ({ k, kind, def, ...extra });
/** type → { group, ins (count, or 'signs' / 'ops' = one per character of that parameter), params, memory: none | cont | disc } */
export const BLOCKS = Object.freeze({
  constant: { group: 'source', ins: 0, params: [P('value', 'num', 1)] },
  step: { group: 'source', ins: 0, params: [P('time', 'num', 0), P('before', 'num', 0), P('after', 'num', 1)] },
  ramp: { group: 'source', ins: 0, params: [P('slope', 'num', 1), P('start', 'num', 0)] },
  sine: { group: 'source', ins: 0, params: [P('amp', 'num', 1), P('hz', 'num', 1, { min: 0 }), P('phase', 'num', 0), P('offset', 'num', 0)] },
  pulse: { group: 'source', ins: 0, params: [P('amp', 'num', 1), P('period', 'num', 1, { pos: true }), P('width', 'num', 0.5, { min: 0 }), P('delay', 'num', 0, { min: 0 })] },
  inport: { group: 'source', ins: 0, params: [P('name', 'name', 'u'), P('value', 'num', 0)] },
  gain: { group: 'math', ins: 1, params: [P('k', 'num', 1)] },
  sum: { group: 'math', ins: 'signs', params: [P('signs', 'signs', '+-')] },
  product: { group: 'math', ins: 'ops', params: [P('ops', 'ops', '**')] },
  abs: { group: 'math', ins: 1, params: [] },
  saturation: { group: 'math', ins: 1, params: [P('lo', 'num', -1), P('hi', 'num', 1)] },
  deadzone: { group: 'math', ins: 1, params: [P('lo', 'num', -0.5), P('hi', 'num', 0.5)] },
  fn: { group: 'math', ins: 1, params: [P('f', 'choice', 'sin', { options: ['sin', 'cos', 'exp', 'sqrt', 'square', 'sign'] })] },
  switch: { group: 'math', ins: 3, params: [P('threshold', 'num', 0)] },
  integrator: { group: 'continuous', ins: 1, memory: 'cont', params: [P('ic', 'num', 0)] },
  tf: { group: 'continuous', ins: 1, memory: 'cont', params: [P('num', 'list', [1]), P('den', 'list', [1, 1])] },
  pid: { group: 'continuous', ins: 1, memory: 'cont', params: [P('Kp', 'num', 1), P('Ki', 'num', 0), P('Kd', 'num', 0), P('N', 'num', 100, { pos: true })] },
  delay: { group: 'continuous', ins: 1, memory: 'cont', params: [P('T', 'num', 1, { pos: true }), P('initial', 'num', 0)] },
  unitDelay: { group: 'discrete', ins: 1, memory: 'disc', params: [P('Ts', 'num', 0.1, { pos: true }), P('ic', 'num', 0)] },
  dtf: { group: 'discrete', ins: 1, memory: 'disc', params: [P('num', 'list', [1]), P('den', 'list', [1, -0.5]), P('Ts', 'num', 0.1, { pos: true })] },
  dintegrator: { group: 'discrete', ins: 1, memory: 'disc', params: [P('K', 'num', 1), P('Ts', 'num', 0.1, { pos: true }), P('ic', 'num', 0)] },
  dpid: { group: 'discrete', ins: 1, memory: 'disc', params: [P('Kp', 'num', 1), P('Ki', 'num', 0), P('Kd', 'num', 0), P('Ts', 'num', 0.1, { pos: true })] },
  zoh: { group: 'discrete', ins: 1, memory: 'disc', params: [P('Ts', 'num', 0.1, { pos: true })] },
  scope: { group: 'sink', ins: 1, params: [P('label', 'text', '')] },
  outport: { group: 'sink', ins: 1, params: [P('name', 'name', 'y')] },
});
export const BLOCK_TYPES = Object.keys(BLOCKS);
export const GROUPS = ['source', 'math', 'continuous', 'discrete', 'sink'];

const prob = (code, severity, text, ids = [], vars = {}) => problem('blocks.' + code, severity, text, ids.map((id) => ({ kind: 'block', id })), { vars });

// ---------------------------------------------------------------- the diagram
export function newDiagram(name = 'diagram') { return { format: FORMAT, version: VERSION, name, blocks: [], wires: [], sim: { tEnd: 10, dt: 0.01, solver: 'rk4' } }; }
export function defaults(type) { const o = {}; for (const p of BLOCKS[type].params) o[p.k] = Array.isArray(p.def) ? p.def.slice() : p.def; return o; }
export function inputCount(type, params) { const T = BLOCKS[type]; return typeof T.ins === 'number' ? T.ins : String((params && params[T.ins]) ?? defaults(type)[T.ins]).length; }
export function addBlock(d, type, params = {}, pos = null, id = null) {
  if (!BLOCKS[type]) throw new Error(say('blockdiagram.m.blocks.unknown_block_type', { type }));
  if (d.blocks.length >= CAPS.blocks) throw new Error(say('blockdiagram.m.blocks.too_many_blocks'));
  if (!id) { let n = d.blocks.length + 1; while (d.blocks.some((b) => b.id === 'b' + n)) n++; id = 'b' + n; }
  if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(id) || d.blocks.some((b) => b.id === id)) throw new Error(say('blockdiagram.m.blocks.bad_or_repeated_block_id', { id }));
  d.blocks.push({ id, type, params: { ...defaults(type), ...params }, pos: pos ? [Number(pos[0]) || 0, Number(pos[1]) || 0] : [40 + 30 * d.blocks.length, 40 + 20 * d.blocks.length] });
  return id;
}
/** One wire per input: connecting to a taken input replaces its wire. */
export function connect(d, from, to, port = 0) {
  const a = d.blocks.find((b) => b.id === from), b = d.blocks.find((x) => x.id === to);
  if (!a || !b) throw new Error(say('blockdiagram.m.blocks.connect_no_such_block'));
  if (BLOCKS[a.type].group === 'sink') throw new Error(say('blockdiagram.m.blocks.connect_has_no_output', { from }));
  if (!(port >= 0 && port < inputCount(b.type, b.params))) throw new Error(say('blockdiagram.m.blocks.connect_has_no_input', { to, port: (port + 1) }));
  d.wires = d.wires.filter((w) => !(w.to === to && w.port === port));
  d.wires.push({ from, to, port });
}
export function disconnect(d, to, port = 0) { const n = d.wires.length; d.wires = d.wires.filter((w) => !(w.to === to && w.port === port)); return n !== d.wires.length; }
export function removeBlock(d, id) { d.blocks = d.blocks.filter((b) => b.id !== id); d.wires = d.wires.filter((w) => w.from !== id && w.to !== id); }
export function toJSON(d) { return JSON.stringify({ format: FORMAT, version: VERSION, name: d.name, blocks: d.blocks, wires: d.wires, sim: d.sim }, null, 1); }
/** Reads a saved diagram; anything that is not one comes back as problems, never as a throw. Unknown blocks and dangling wires are dropped and named. */
export function fromJSON(raw) {
  let j; const problems = [];
  try { j = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return { ok: false, problems: [prob('file', 'error', say('blockdiagram.m.blocks.this_is_not_a_block'))] }; }
  if (!j || j.format !== FORMAT || !Array.isArray(j.blocks)) return { ok: false, problems: [prob('file', 'error', say('blockdiagram.m.blocks.this_is_not_a_block'))] };
  if (j.version > VERSION) return { ok: false, problems: [prob('newer', 'error', say('blockdiagram.m.blocks.this_diagram_was_saved_by'))] };
  const d = newDiagram(String(j.name || 'diagram').slice(0, 80));
  for (const b of j.blocks.slice(0, CAPS.blocks)) {
    if (!b || !BLOCKS[b.type]) { problems.push(prob('type', 'warning', say('blockdiagram.m.blocks.block_the_type_is_not', { id: b && b.id, type: b && b.type }), [], { id: String(b && b.id), type: String(b && b.type) })); continue; }
    try { addBlock(d, b.type, b.params && typeof b.params === 'object' ? b.params : {}, Array.isArray(b.pos) ? b.pos : null, String(b.id)); } catch { problems.push(prob('id', 'warning', say('blockdiagram.m.blocks.block_could_not_be_read', { id: b.id }), [], { id: String(b.id) })); }
  }
  for (const w of (Array.isArray(j.wires) ? j.wires : []).slice(0, CAPS.wires)) { try { connect(d, String(w.from), String(w.to), Number(w.port) || 0); } catch { problems.push(prob('wire', 'warning', say('blockdiagram.m.blocks.a_wire_from_to_had', { from: w && w.from, to: w && w.to }), [], { from: String(w && w.from), to: String(w && w.to) })); } }
  if (j.sim && typeof j.sim === 'object') d.sim = { tEnd: Number(j.sim.tEnd) > 0 ? Number(j.sim.tEnd) : 10, dt: Number(j.sim.dt) > 0 ? Number(j.sim.dt) : 0.01, solver: ['rk4', 'euler', 'rk45'].includes(j.sim.solver) ? j.sim.solver : 'rk4' };
  return { ok: true, diagram: d, problems };
}

// ---------------------------------------------------------------- compile
const FN = { sin: Math.sin, cos: Math.cos, exp: Math.exp, sqrt: Math.sqrt, square: (u) => u * u, sign: (u) => (u > 0 ? 1 : 0) - (u < 0 ? 1 : 0) };
function cleanParams(b, problems) {
  const out = {};
  for (const s of BLOCKS[b.type].params) {
    let v = b.params ? b.params[s.k] : undefined; if (v === undefined || v === null || v === '') v = s.def;
    const bad = (why) => { problems.push(prob('param', 'error', say(why, { id: b.id, name: s.k }), [b.id], { id: b.id, param: s.k })); return s.def; };
    if (s.kind === 'num') { v = Number(v); if (!Number.isFinite(v)) v = bad('blockdiagram.m.blocks.value_not_number'); else if (s.pos && !(v > 0)) v = bad('blockdiagram.m.blocks.value_zero'); else if (s.min !== undefined && v < s.min) v = bad('blockdiagram.m.blocks.value_small'); }
    else if (s.kind === 'list') { v = (Array.isArray(v) ? v : String(v).split(/[\s,;]+/).filter(Boolean)).map(Number); if (!v.length || !v.every(Number.isFinite)) v = bad('blockdiagram.m.blocks.value_list'); else if (v.length > CAPS.order + 1) v = bad('blockdiagram.m.blocks.value_coef'); }
    else if (s.kind === 'signs') { v = String(v); if (!/^[+-]{1,8}$/.test(v)) v = bad('blockdiagram.m.blocks.value_signs'); }
    else if (s.kind === 'ops') { v = String(v); if (!/^[*/]{1,8}$/.test(v)) v = bad('blockdiagram.m.blocks.value_ops'); }
    else if (s.kind === 'choice') { v = String(v); if (!s.options.includes(v)) v = bad('blockdiagram.m.blocks.value_choice'); }
    else if (s.kind === 'name') { v = String(v); if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(v)) v = bad('blockdiagram.m.blocks.value_name'); }
    else v = String(v).slice(0, 60);
    out[s.k] = v;
  }
  return out;
}
/** z-domain num/den (highest power first) → coefficients of z⁻¹, normalised by the leading denominator coefficient. */
export function dtfCoefficients(num, den) {
  const d = den.slice(); while (d.length > 1 && d[0] === 0) d.shift();
  const n = num.slice(); while (n.length > 1 && n[0] === 0) n.shift();
  if (d[0] === 0) return { ok: false, why: 'zero' };
  if (n.length > d.length) return { ok: false, why: 'improper' };
  const N = d.length, b = new Array(N - n.length).fill(0).concat(n).map((v) => v / d[0]), a = d.map((v) => v / d[0]);
  return { ok: true, b, a };
}

/** The run-time form of one block. u = input values, x = its continuous states, m = its discrete memory (an object). */
function make(b, p, problems) {
  const r = { id: b.id, type: b.type, p, ft: true, nx: 0, x0: [], out: null, der: null, disc: null, sink: BLOCKS[b.type].group === 'sink' };
  switch (b.type) {
    case 'constant': r.out = () => p.value; break;
    case 'step': r.out = (t) => (t >= p.time ? p.after : p.before); break;
    case 'ramp': r.out = (t) => (t > p.start ? p.slope * (t - p.start) : 0); break;
    case 'sine': { const w = 2 * Math.PI * p.hz; r.w = w; r.out = (t) => p.offset + p.amp * Math.sin(w * t + p.phase); break; }
    case 'pulse': r.out = (t) => { const tt = t - p.delay; if (tt < 0) return 0; return tt - p.period * Math.floor(tt / p.period) < p.width ? p.amp : 0; }; break;
    case 'inport': r.out = (t, u, x, m, ext) => (ext === undefined ? p.value : ext); break;
    case 'gain': r.out = (t, u) => p.k * u[0]; break;
    case 'sum': r.out = (t, u) => { let a = p.signs[0] === '-' ? -u[0] : u[0]; for (let i = 1; i < u.length; i++) a = p.signs[i] === '-' ? a - u[i] : a + u[i]; return a; }; break;
    case 'product': r.out = (t, u) => { let a = p.ops[0] === '/' ? 1 / u[0] : u[0]; for (let i = 1; i < u.length; i++) a = p.ops[i] === '/' ? a / u[i] : a * u[i]; return a; }; break;
    case 'abs': r.out = (t, u) => Math.abs(u[0]); break;
    case 'saturation': if (!(p.hi >= p.lo)) problems.push(prob('param', 'error', say('blockdiagram.m.blocks.the_upper_limit_is_below', { id: b.id }), [b.id], { id: b.id, param: 'hi' })); r.out = (t, u) => (u[0] > p.hi ? p.hi : u[0] < p.lo ? p.lo : u[0]); break;
    case 'deadzone': r.out = (t, u) => (u[0] > p.hi ? u[0] - p.hi : u[0] < p.lo ? u[0] - p.lo : 0); break;
    case 'fn': { const f = FN[p.f]; r.out = (t, u) => f(u[0]); break; }
    case 'switch': r.out = (t, u) => (u[1] >= p.threshold ? u[0] : u[2]); break;
    case 'integrator': r.ft = false; r.nx = 1; r.x0 = [p.ic]; r.out = (t, u, x) => x[0]; r.der = (t, u) => [u[0]]; break;
    case 'tf': {
      let ss = null;
      try { const g = tf(p.num, p.den); if (!isProper(g)) throw new Error('improper'); ss = tf2ss(g); } catch (e) { problems.push(prob(e.message === 'improper' ? 'improper' : 'param', 'error', e.message === 'improper' ? say('blockdiagram.m.blocks.the_numerator_has_a_higher', { id: b.id }) : say('blockdiagram.m.blocks.the_denominator_is_zero', { id: b.id }), [b.id], { id: b.id, param: 'den' })); ss = { A: [], B: [], C: [[]], D: [[0]] }; }
      const n = ss.A.length, D = ss.D[0][0]; r.ft = D !== 0; r.nx = n; r.x0 = new Array(n).fill(0);
      r.out = (t, u, x) => { let y = r.ft ? D * u[0] : 0; for (let i = 0; i < n; i++) y += ss.C[0][i] * x[i]; return y; };
      r.der = (t, u, x) => { const dx = new Array(n); for (let i = 0; i < n; i++) { let s = ss.B[i][0] * (u[0] || 0); for (let j = 0; j < n; j++) s += ss.A[i][j] * x[j]; dx[i] = s; } return dx; };
      break;
    }
    case 'pid': {   // parallel form with a filtered derivative: Kd·N·s/(s + N) (Åström and Murray, Feedback Systems, § 11.5)
      const yd = (u, x) => (p.Kd !== 0 ? p.N * (p.Kd * u - x[1]) : 0);
      r.nx = 2; r.x0 = [0, 0]; r.out = (t, u, x) => p.Kp * u[0] + p.Ki * x[0] + yd(u[0], x); r.der = (t, u, x) => [u[0], yd(u[0], x)]; break;
    }
    case 'delay': r.ft = false; r.hist = { t: [], u: [] }; r.out = (t) => { const h = r.hist, tt = t - p.T; if (tt <= 0 || !h.t.length) return p.initial; let lo = 0, hi = h.t.length - 1; if (tt >= h.t[hi]) return h.u[hi]; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (h.t[mid] <= tt) lo = mid; else hi = mid; } return h.u[lo] + (h.u[hi] - h.u[lo]) * (tt - h.t[lo]) / (h.t[hi] - h.t[lo]); }; break;
    case 'unitDelay': r.ft = false; r.disc = { Ts: p.Ts, init: () => ({ d: p.ic }), update: (u, m) => { m.d = u[0]; } }; r.out = (t, u, x, m) => m.d; break;
    case 'dintegrator': { const k = p.K * p.Ts; r.kts = k; r.ft = false; r.disc = { Ts: p.Ts, init: () => ({ d: p.ic }), update: (u, m) => { m.d = m.d + k * u[0]; } }; r.out = (t, u, x, m) => m.d; break; }
    case 'dpid': {   // positional form, forward-Euler integral, backward-difference derivative (Åström and Wittenmark, Computer-Controlled Systems, § 8.5)
      const ki = p.Ki * p.Ts, kd = p.Kd / p.Ts; r.kits = ki; r.kdts = kd;
      r.disc = { Ts: p.Ts, init: () => ({ xi: 0, e1: 0 }), update: (u, m) => { m.xi = m.xi + ki * u[0]; m.e1 = u[0]; } };
      r.out = (t, u, x, m) => p.Kp * u[0] + m.xi + kd * (u[0] - m.e1); break;
    }
    case 'zoh': r.disc = { Ts: p.Ts, init: () => ({}), update: () => {} }; r.out = (t, u) => u[0]; break;
    case 'dtf': {   // transposed direct form II (Oppenheim and Schafer § 6.3): y = b0 u + z0; z_i = b_{i+1} u + z_{i+1} − a_{i+1} y
      let c = dtfCoefficients(p.num, p.den);
      if (!c.ok) { problems.push(prob(c.why === 'improper' ? 'improper' : 'param', 'error', c.why === 'improper' ? say('blockdiagram.m.blocks.the_numerator_has_a_higher_2', { id: b.id }) : say('blockdiagram.m.blocks.the_denominator_is_zero', { id: b.id }), [b.id], { id: b.id, param: 'den' })); c = { b: [0], a: [1] }; }
      const n = c.a.length - 1, bb = c.b, aa = c.a; r.coef = c; r.ft = bb[0] !== 0;
      r.disc = { Ts: p.Ts, init: () => ({ z: new Array(n).fill(0) }), update: (u, m, y) => { for (let i = 0; i < n; i++) m.z[i] = i < n - 1 ? bb[i + 1] * u[0] + m.z[i + 1] - aa[i + 1] * y : bb[i + 1] * u[0] - aa[i + 1] * y; } };
      r.out = n ? (r.ft ? (t, u, x, m) => bb[0] * u[0] + m.z[0] : (t, u, x, m) => m.z[0]) : (t, u) => bb[0] * u[0];
      break;
    }
    case 'scope': case 'outport': r.out = (t, u) => u[0]; break;
    default: break;
  }
  return r;
}

/** Checks the diagram and puts the blocks in evaluation order. → { ok, problems, blocks (run-time forms, in order), byId } */
export function compile(d) {
  const problems = [], rts = [], byId = new Map();
  for (const b of d.blocks) {
    if (!BLOCKS[b.type]) { problems.push(prob('type', 'error', say('blockdiagram.m.blocks.the_block_type_is_not', { id: b.id, type: b.type }), [b.id], { id: b.id, type: b.type })); continue; }
    const p = cleanParams(b, problems), r = make(b, p, problems);
    r.nIn = inputCount(b.type, p); r.src = new Array(r.nIn).fill(null); rts.push(r); byId.set(b.id, r);
  }
  for (const w of d.wires) { const to = byId.get(w.to), from = byId.get(w.from); if (to && from && w.port < to.nIn) to.src[w.port] = from; }
  for (const r of rts) r.src.forEach((s, i) => { if (!s) problems.push(prob('unconnected', 'error', say('blockdiagram.m.blocks.input_is_not_connected', { id: r.id, i: i + 1 }), [r.id], { id: r.id, port: i + 1 })); });
  if (!rts.length) problems.push(prob('empty', 'error', say('blockdiagram.m.blocks.the_diagram_has_no_blocks')));
  const names = new Map(); for (const r of rts) if (r.type === 'inport' || r.type === 'outport') { const k = r.type + ':' + r.p.name; if (names.has(k)) problems.push(prob('name', 'error', say('blockdiagram.m.blocks.and_have_the_same_name', { id: r.id, names: names.get(k), name: r.p.name }), [r.id, names.get(k)], { id: r.id, other: names.get(k), name: r.p.name })); names.set(k, r.id); }
  // Kahn's algorithm over the direct-feedthrough wires; a continuous tf with no feedthrough still needs its input for the derivative, not for the output
  const indeg = new Map(rts.map((r) => [r, 0])), outs = new Map(rts.map((r) => [r, []]));
  for (const r of rts) if (r.ft) for (const s of r.src) if (s) { indeg.set(r, indeg.get(r) + 1); outs.get(s).push(r); }
  const queue = rts.filter((r) => indeg.get(r) === 0), order = [];
  while (queue.length) { const r = queue.shift(); order.push(r); for (const o of outs.get(r)) { indeg.set(o, indeg.get(o) - 1); if (indeg.get(o) === 0) queue.push(o); } }
  if (order.length < rts.length) {
    const left = rts.filter((r) => !order.includes(r)).map((r) => r.id);
    problems.push(prob('loop', 'error', say('blockdiagram.m.blocks.the_blocks_read_each_other', { left: left.slice(0, 8).join(', ') }), left, { ids: left.slice(0, 8).join(', ') }));
  }
  return { ok: !problems.some((q) => q.severity === 'error'), problems, blocks: order, byId, all: rts };
}

// Dormand–Prince 5(4) (see the header for the source)
const DP_C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const DP_A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
const DP_B5 = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0];
const DP_B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];
export const DORMAND_PRINCE = Object.freeze({ c: DP_C, a: DP_A, b5: DP_B5, b4: DP_B4 });

/**
 * Runs the diagram. o: { tEnd, dt, solver: 'rk4' | 'euler' | 'rk45', inputs: { name: number[] | (k, t) → number }, rtol, atol }
 * (defaults from d.sim). → { ok, t[], signals: { blockId: number[] }, scopes: [{ id, label, y }], outputs: { name: number[] }, problems, steps }
 */
export function simulate(d, o = {}) {
  const c = compile(d); if (!c.ok) return { ok: false, problems: c.problems };
  const problems = c.problems.slice(), sim = d.sim || {}, tEnd = o.tEnd ?? sim.tEnd, solver = o.solver || sim.solver || 'rk4';
  let dt = o.dt ?? sim.dt;
  if (!(tEnd > 0) || !(dt > 0)) return { ok: false, problems: [prob('time', 'error', say('blockdiagram.m.blocks.the_end_time_and_the'))] };
  const order = c.blocks, nSteps = Math.round(tEnd / dt);
  if (nSteps + 1 > CAPS.points) return { ok: false, problems: [prob('points', 'error', say('blockdiagram.m.blocks.that_is_steps_the_most', { nSteps, points: CAPS.points }), [], { n: nSteps, max: CAPS.points })] };
  for (const r of order) if (r.disc) {
    const mlt = r.disc.Ts / dt, k = Math.round(mlt);
    if (k < 1 || Math.abs(mlt - k) > 1e-9 * Math.max(1, mlt)) problems.push(prob('rate', 'error', say('blockdiagram.m.blocks.its_sample_time_s_is', { id: r.id, Ts: r.disc.Ts, dt }), [r.id], { id: r.id, Ts: r.disc.Ts, dt }));
    r.mult = Math.max(1, k); r.m = r.disc.init(); r.held = 0;
  }
  if (problems.some((q) => q.severity === 'error')) return { ok: false, problems };
  // continuous states, one flat vector
  let nx = 0; for (const r of order) { r.off = nx; nx += r.nx; if (r.hist) { r.hist.t.length = 0; r.hist.u.length = 0; } }
  let X = new Array(nx); for (const r of order) for (let i = 0; i < r.nx; i++) X[r.off + i] = r.x0[i];
  const inputs = o.inputs || {}, y = new Map(), uBuf = new Map(order.map((r) => [r, new Array(r.nIn).fill(0)]));
  const ext = (r, k, t) => { const s = inputs[r.p.name]; return s === undefined ? undefined : typeof s === 'function' ? s(k, t) : s[Math.min(k, s.length - 1)]; };
  const xOf = (r, x) => (r.nx ? x.slice(r.off, r.off + r.nx) : null);
  /** outputs of every block at time t with states x; major = a real step (discrete blocks may sample), else they are held */
  const outputs = (t, x, k, major) => {
    for (const r of order) {
      const u = uBuf.get(r); for (let i = 0; i < r.nIn; i++) u[i] = r.ft || r.sink ? y.get(r.src[i]) : 0;
      let v;
      if (r.disc) { if (major && k % r.mult === 0) { v = r.out(t, u, null, r.m); r.held = v; } else v = r.held; }
      else v = r.out(t, u, xOf(r, x), null, r.type === 'inport' ? ext(r, k, t) : undefined);
      y.set(r, v);
    }
  };
  const readInputs = (r) => { const u = uBuf.get(r); for (let i = 0; i < r.nIn; i++) u[i] = y.get(r.src[i]); return u; };
  const deriv = (t, x, k) => { outputs(t, x, k, false); const dx = new Array(nx); for (const r of order) if (r.nx) { const v = r.der(t, readInputs(r), xOf(r, x)); for (let i = 0; i < r.nx; i++) dx[r.off + i] = v[i]; } return dx; };
  const axpy = (x, parts) => x.map((v, i) => { let s = v; for (const [h, kk] of parts) s += h * kk[i]; return s; });
  const T = new Array(nSteps + 1), signals = {}; for (const r of order) signals[r.id] = new Array(nSteps + 1);
  const rtol = o.rtol || 1e-6, atol = o.atol || 1e-9; let sub = 0, bad = null;
  for (let k = 0; k <= nSteps; k++) {
    const t = k * dt; T[k] = t;
    outputs(t, X, k, true);
    for (const r of order) { const v = y.get(r); signals[r.id][k] = v; if (!Number.isFinite(v) && !bad) bad = { id: r.id, t }; }
    if (bad) { problems.push(prob('nan', 'error', `${bad.id}: the value stopped being a number at t = ${bad.t.toPrecision(4)} s (a division by zero, a root of a negative number, or a run that grew without limit).`, [bad.id], { id: bad.id, t: bad.t.toPrecision(4) })); for (const r of order) signals[r.id].length = k + 1; T.length = k + 1; break; }
    for (const r of order) { if (r.hist) { r.hist.t.push(t); r.hist.u.push(y.get(r.src[0])); } }
    for (const r of order) if (r.disc && k % r.mult === 0) r.disc.update(readInputs(r), r.m, y.get(r));
    if (k === nSteps || !nx) continue;
    if (solver === 'euler') { X = axpy(X, [[dt, deriv(t, X, k)]]); sub++; }
    else if (solver === 'rk45') {
      let tt = t, h = dt; const t1 = (k + 1) * dt; let guard = 0;
      while (tt < t1 - 1e-13 * Math.max(1, Math.abs(t1)) && guard++ < 100000) {
        h = Math.min(h, t1 - tt); const K = [];
        for (let s = 0; s < 7; s++) K.push(deriv(tt + DP_C[s] * h, axpy(X, DP_A[s].map((a, j) => [a * h, K[j]])), k));
        const x5 = axpy(X, DP_B5.map((b, j) => [b * h, K[j]])), x4 = axpy(X, DP_B4.map((b, j) => [b * h, K[j]]));
        let err = 0; for (let i = 0; i < nx; i++) err = Math.max(err, Math.abs(x5[i] - x4[i]) / (atol + rtol * Math.max(Math.abs(X[i]), Math.abs(x5[i]))));
        if (err <= 1 || h < 1e-12 * dt) { X = x5; tt += h; sub++; }
        h *= Math.min(5, Math.max(0.2, 0.9 * Math.pow(Math.max(err, 1e-10), -0.2)));
      }
    } else {   // classical fourth-order Runge–Kutta (Hairer, Nørsett, Wanner § II.1)
      const k1 = deriv(t, X, k), k2 = deriv(t + dt / 2, axpy(X, [[dt / 2, k1]]), k), k3 = deriv(t + dt / 2, axpy(X, [[dt / 2, k2]]), k), k4 = deriv(t + dt, axpy(X, [[dt, k3]]), k);
      X = X.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); sub++;
    }
  }
  const scopes = order.filter((r) => r.type === 'scope').map((r) => ({ id: r.id, label: r.p.label || r.id, y: signals[r.id] }));
  const outs = {}; for (const r of order) if (r.type === 'outport') outs[r.p.name] = signals[r.id];
  return { ok: !problems.some((q) => q.severity === 'error'), t: T, signals, scopes, outputs: outs, problems, steps: sub, dt };
}

/** What a diagram is made of: used to choose the default step and to tell the person what the C code can cover. */
export function kindOf(d) {
  const mem = d.blocks.map((b) => (BLOCKS[b.type] || {}).memory).filter(Boolean);
  const rates = [...new Set(d.blocks.filter((b) => (BLOCKS[b.type] || {}).memory === 'disc').map((b) => Number(b.params.Ts)))].sort((a, b) => a - b);
  return { continuous: mem.includes('cont'), discrete: mem.includes('disc'), rates };
}
