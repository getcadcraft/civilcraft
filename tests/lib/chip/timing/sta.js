/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sta.js — static timing analysis and a timing-closure helper on the add-on's own netlist (0.12 EC.15.2). DOM-free.
 *
 * What it does: reads a gate-level netlist (buildNetlist of the Verilog reader: cells of a Liberty library, ports, nets), a Liberty
 * model (libertyModel: NLDM tables, setup / hold constraint tables, pin capacitances) and constraints (SDC through readSdc, or the
 * plain object below), then finds for every endpoint the latest and the earliest arrival at the pin (rise and fall kept apart, the
 * slew carried along each path), the setup and hold slack against the capture clock edge, and the paths behind them.
 *
 *   constraints = { clocks: [{ name, port?, pins?, period, rise: 0, fall: period / 2, latency?, uncertainty?, uncertaintyHold? }],
 *                   inputDelays: [{ clock, ports: [name | glob], max, min }], outputDelays: [{ clock, ports, max, min }],
 *                   inputTransition: 0.1, outputLoad: 0, falsePaths: [{ from?: [name | glob], to?: [name | glob] }],
 *                   multicycle: [{ from?, to?, setup: n, hold?: n }], propagated: false }
 *   constraintsFromSdc(commands, { units }) → constraints         (create_clock, set_input_delay, set_output_delay, set_clock_uncertainty,
 *                                  set_clock_latency, set_input_transition, set_load, set_false_path, set_multicycle_path; the rest is listed in `notes`)
 *   analyze(netlist, liberty, constraints, { spef?, top3?: 10, maxPaths }) → { wns, tns, whs, ths, endpoints[], paths[], clocks[], problems[], stats, unit }
 *   closeTiming(netlist, liberty, constraints, { maxSteps, spef }) → { before, after, changes: [{ cell, from, to, delta }], areaDelta, report }
 *
 * Model, in the words of the method: a cell arc's delay is the NLDM table at (input slew, load capacitance), the load being the sum of
 * the pin capacitances on the net plus the wire capacitance from a SPEF file when given; the wire adds the Elmore delay of the SPEF
 * net when given and nothing otherwise. Max analysis takes the latest arrival and the largest slew, min analysis the earliest and
 * the smallest. A clock-to-output arc launches at the clock arrival at the pin (ideal clocks: latency only; propagated: through the
 * clock network cells). Setup is checked against the next capture edge of the capture clock after the launch edge, hold against the
 * edge one capture period earlier. A falling-edge clock is checked at its fall time. NOT done: crosstalk, on-chip variation, derating,
 * multiple operating corners at once (run it once per library), latches with time borrowing, clock gating checks, generated clocks
 * other than divide-by (listed as a note), minimum pulse width, max-transition / max-capacitance as hard errors (they are listed as notes).
 * An aid, not a sign-off tool.
 */
import { lookup } from '../fmt/liberty.js';
import { elmore } from '../fmt/spef.js';
import { msg } from '../messages.js';

const UNIT = { 's': 1e9, 'ms': 1e6, 'us': 1e3, 'ns': 1, 'ps': 1e-3, 'fs': 1e-6 };
const CAPU = { 'f': 1e-3, 'ff': 1e-3, 'pf': 1, 'nf': 1e3 };
/** library time unit as nanoseconds, and the capacitance unit as picofarads */
export function libUnits(lib) {
  const m = /^([\d.]+)\s*([a-z]+)$/i.exec(String(lib.units?.time || '1ns')) || [0, '1', 'ns'];
  const c = /^([\d.]+)\s*([a-z]+)$/i.exec(String(lib.units?.cap || '1pf')) || [0, '1', 'pf'];
  return { timeNs: Number(m[1]) * (UNIT[m[2].toLowerCase()] ?? 1), capPf: Number(c[1]) * (CAPU[c[2].toLowerCase()] ?? 1) };
}
const glob = (pat) => new RegExp('^' + String(pat).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
const matches = (list, name) => !list || !list.length || list.some((p) => glob(p).test(name));

// ---------------------------------------------------------------- constraints
export function constraintsFromSdc(commands, { notes = [] } = {}) {
  const c = { clocks: [], inputDelays: [], outputDelays: [], inputTransition: 0, outputLoad: 0, falsePaths: [], multicycle: [], propagated: false, notes };
  const num = (v) => Number(v), names = (a) => (a && typeof a === 'object' && a.patterns ? a.patterns : typeof a === 'string' ? [a] : Array.isArray(a) ? a.flatMap(names) : []);
  const target = (cmd) => cmd.args.filter((a) => a && typeof a === 'object' && a.query);
  const clockOf = (o) => (o['-clock'] ? names(o['-clock'])[0] : null);
  for (const cmd of commands) {
    const o = cmd.opts || {}, q = target(cmd);
    switch (cmd.cmd) {
      case 'create_clock': {
        const period = num(o['-period']); if (!(period > 0)) { notes.push(msg('chip.say.timing.sta.create_clock_without_a_usable_period', { line: cmd.line })); break; }
        const wf = String(o['-waveform'] || '0 ' + period / 2).split(/\s+/).map(Number), tg = q[0];
        c.clocks.push({ name: o['-name'] || (tg && names(tg)[0]) || 'clk', port: tg && tg.query === 'get_ports' ? names(tg)[0] : null, pins: tg && tg.query === 'get_pins' ? names(tg) : null, period, rise: wf[0], fall: wf[1] ?? wf[0] + period / 2, latency: 0, uncertainty: 0, uncertaintyHold: 0 });
        break;
      }
      case 'set_clock_uncertainty': { const v = num(cmd.args.find((a) => typeof a === 'string')); for (const k of q) for (const n of names(k)) { const cl = c.clocks.find((x) => x.name === n); if (cl) { if (o['-hold']) cl.uncertaintyHold = v; else if (o['-setup']) cl.uncertainty = v; else { cl.uncertainty = v; cl.uncertaintyHold = v; } } } break; }
      case 'set_clock_latency': { const v = num(cmd.args.find((a) => typeof a === 'string')); for (const k of q) for (const n of names(k)) { const cl = c.clocks.find((x) => x.name === n); if (cl) cl.latency = v; } break; }
      case 'set_propagated_clock': c.propagated = true; break;
      case 'set_input_delay': case 'set_output_delay': {
        const v = num(cmd.args.find((a) => typeof a === 'string')), d = { clock: clockOf(o), ports: q.flatMap(names), max: o['-min'] ? undefined : v, min: o['-max'] ? undefined : v };
        (cmd.cmd === 'set_input_delay' ? c.inputDelays : c.outputDelays).push(d); break;
      }
      case 'set_input_transition': c.inputTransition = num(cmd.args.find((a) => typeof a === 'string')); break;
      case 'set_load': c.outputLoad = num(cmd.args.find((a) => typeof a === 'string')); break;
      case 'set_false_path': c.falsePaths.push({ from: o['-from'] ? names(o['-from']) : null, to: o['-to'] ? names(o['-to']) : null }); break;
      case 'set_multicycle_path': c.multicycle.push({ from: o['-from'] ? names(o['-from']) : null, to: o['-to'] ? names(o['-to']) : null, setup: o['-hold'] ? undefined : num(cmd.args.find((a) => typeof a === 'string')), hold: o['-hold'] ? num(cmd.args.find((a) => typeof a === 'string')) : undefined }); break;
      case 'set': case 'set_units': case 'set_driving_cell': case 'set_clock_groups': case 'set_max_fanout': case 'set_max_transition': case 'set_max_area': case 'create_generated_clock': case 'set_max_delay': case 'set_min_delay': if (!['set', 'set_units'].includes(cmd.cmd)) notes.push(msg('chip.say.timing.sta.is_read_but_not_used_line', { cmd: cmd.cmd, line: cmd.line })); break;
      default: notes.push(msg('chip.say.timing.sta.is_not_used_line', { cmd: cmd.cmd, line: cmd.line }));
    }
  }
  return c;
}

// ---------------------------------------------------------------- the library view
function cellInfo(lib) {
  const info = new Map();
  for (const cell of lib.cells) {
    const pins = new Map(); for (const p of cell.pins) { if (p.bus) for (const b of p.pins) pins.set(b.name, b); else pins.set(p.name, p); }
    const seq = !!(cell.ff || cell.latch);
    const clk = cell.ff ? String(cell.ff.clockedOn || '').replace(/[!()\s']/g, '') : null, clkNeg = cell.ff ? /^!|'/.test(String(cell.ff.clockedOn || '')) : false;
    info.set(cell.name, { cell, pins, seq, clk, clkNeg });
  }
  return info;
}
/** { pin: 'in'|'out' } for the netlist reader. */
export function pinDirections(lib) {
  const out = {};
  for (const cell of lib.cells) { const m = {}; for (const p of cell.pins) { if (p.bus) { for (const b of p.pins) m[b.name] = b.direction === 'output' ? 'out' : 'in'; } else m[p.name] = p.direction === 'output' ? 'out' : p.direction === 'inout' ? 'inout' : 'in'; } out[cell.name] = { pins: m }; }
  return out;
}
const tableVal = (t, slew, load) => {
  if (!t) return NaN;
  const v1 = String(t.var1 || '') + '', v2 = String(t.var2 || '') + '';
  // index_1 is normally the input transition and index_2 the load; the template names say when it is the other way round
  if (/capacitance/.test(v1) && !/capacitance/.test(v2)) return lookup(t, load, slew);
  return lookup(t, slew, load);
};
const constraintVal = (t, dataSlew, clkSlew) => {
  if (!t) return 0; const v1 = String(t.var1 || '');
  if (/constrained/.test(v1)) return lookup(t, dataSlew, clkSlew);
  return lookup(t, clkSlew, dataSlew);
};

// ---------------------------------------------------------------- analysis
export function analyze(nl, lib, cons, opts = {}) {
  const problems = [], P = (code, text, severity = 'warning') => problems.push({ code, text, severity, source: 'chip.timing' });
  const { timeNs, capPf } = libUnits(lib), toLib = (ns) => ns / timeNs, fromLib = (v) => v * timeNs;
  const info = cellInfo(lib);
  const netById = new Map(nl.nets.map((n) => [n.id, n])), cellById = new Map(nl.cells.map((c) => [c.id, c]));
  // wire data from SPEF
  const wire = new Map();   // net name → { cap (lib cap units), delay: Map(pinName → lib time) }
  if (opts.spef) {
    const U = opts.spef.units || {}, rU = { OHM: 1, KOHM: 1e3, MOHM: 1e6 }[String(U.r?.unit || 'OHM').toUpperCase()] * (U.r?.value ?? 1), cU = { F: 1, PF: 1e-12, FF: 1e-15, NF: 1e-9 }[String(U.c?.unit || 'PF').toUpperCase()] * (U.c?.value ?? 1);
    for (const sn of opts.spef.nets || []) {
      const e = elmore(sn); const d = new Map();
      for (const [k, v] of Object.entries(e.delays || {})) { const sec = v * rU * cU; d.set(k, toLib(sec * 1e9)); d.set(String(k).replace(/:/g, '/'), toLib(sec * 1e9)); }
      wire.set(sn.name, { cap: (sn.total * cU * 1e12) / capPf, delay: d });
    }
  }
  // ports
  const portNet = new Map(), portDir = new Map();   // netId → [portName], portName → dir
  for (const p of nl.ports) p.bits.forEach((b, i) => { const nm = p.bits.length > 1 ? p.name + '[' + (p.bits.length - 1 - i) + ']' : p.name; (portNet.get(b) || portNet.set(b, []).get(b)).push(nm); portDir.set(nm, p.dir); });
  // per cell input pins: load cap; pin → direction from the library
  const pinCap = (c, pn) => { const i = info.get(c.type); const p = i && i.pins.get(pn); return p ? (p.capacitance ?? p.riseCapacitance ?? 0) : 0; };
  const cells = nl.cells.filter((c) => c.kind === 'cell');
  const unknown = new Set(); for (const c of nl.cells) if (c.kind !== 'cell' && c.kind !== 'tie') unknown.add(c.type + ' (' + c.kind + ')');
  for (const c of cells) if (!info.has(c.type)) unknown.add(c.type);
  if (unknown.size) P('sta.unknown', (unknown.size > 8 ? msg('chip.say.timing.sta.cells_not_in_the_library_more', { list: [...unknown].slice(0, 8).join(', '), more: unknown.size - 8 }) : msg('chip.say.timing.sta.cells_not_in_the_library', { list: [...unknown].join(', ') })));
  const lc = cells.filter((c) => info.has(c.type));
  // nets: driver and loads
  const drv = new Map(), loads = new Map();   // netId → { cell, pin } | []
  const ldOf = (id) => loads.get(id) || loads.set(id, []).get(id);
  for (const c of lc) for (const p of c.pins) {
    const lp = info.get(c.type).pins.get(p.name), dir = lp ? lp.direction : p.dir;
    if (dir === 'output') drv.set(p.net, { cell: c, pin: p.name }); else ldOf(p.net).push({ cell: c, pin: p.name });
  }
  const loadCap = (netId) => {
    let s = 0; for (const l of loads.get(netId) || []) s += pinCap(l.cell, l.pin);
    const n = netById.get(netId), w = n && wire.get(n.name); if (w) s += w.cap;
    for (const pn of portNet.get(netId) || []) if (portDir.get(pn) === 'out') s += toLibCap(cons.outputLoad || 0);
    return s;
  };
  const toLibCap = (pf) => pf / capPf;
  const wireDelay = (netId, cell, pin) => { const n = netById.get(netId), w = n && wire.get(n.name); if (!w) return 0; return w.delay.get(cell.name + '/' + pin) ?? w.delay.get(cell.name + ':' + pin) ?? 0; };

  // clocks
  const clocks = (cons.clocks || []).map((c) => ({ ...c, rise: c.rise ?? 0, fall: c.fall ?? c.period / 2 }));
  const clockNets = new Map();   // netId → clock
  for (const c of clocks) { if (c.port) for (const p of nl.ports) if (p.name === c.port) for (const b of p.bits) clockNets.set(b, c); }
  if (!clocks.length) P('sta.noclock', msg('chip.say.timing.sta.no_clock_is_defined_only_combinational'), 'warning');

  // arrival records: key `${netId}` → { max: [rise, fall], min: [rise, fall], smax, smin, from: [..] }
  const inf = Infinity, A = new Map();
  const rec = () => ({ max: [-inf, -inf], min: [inf, inf], smax: [0, 0], smin: [inf, inf], pmax: [null, null], pmin: [null, null], omax: [null, null], omin: [null, null] });   // p = the last stage of the path, o = where it started
  const get = (id) => A.get(id) || A.set(id, rec()).get(id);
  const inTr = toLib(cons.inputTransition || 0);
  // launch from input ports
  const inputOf = (name) => (cons.inputDelays || []).filter((d) => matches(d.ports, name));
  const clockByName = (n) => clocks.find((c) => c.name === n) || clocks[0];
  for (const p of nl.ports) if (p.dir === 'in') p.bits.forEach((b, i) => {
    const nm = p.bits.length > 1 ? p.name + '[' + (p.bits.length - 1 - i) + ']' : p.name;
    if (clockNets.has(b)) return;
    const ds = inputOf(nm); if (!ds.length) return;
    const r = get(b);
    for (const d of ds) { const ck = clockByName(d.clock); const base = ck ? ck.rise + (ck.latency || 0) : 0;
      for (let rf = 0; rf < 2; rf++) {
        if (d.max !== undefined && toLib(base + d.max) > r.max[rf]) { r.max[rf] = toLib(base + d.max); r.smax[rf] = inTr; r.pmax[rf] = r.omax[rf] = { kind: 'port', name: nm, clock: ck && ck.name }; }
        if (d.min !== undefined && toLib(base + d.min) < r.min[rf]) { r.min[rf] = toLib(base + d.min); r.smin[rf] = inTr; r.pmin[rf] = r.omin[rf] = { kind: 'port', name: nm, clock: ck && ck.name }; }
      } }
    for (let rf = 0; rf < 2; rf++) { if (r.min[rf] === inf && r.max[rf] > -inf) { r.min[rf] = r.max[rf]; r.smin[rf] = inTr; r.pmin[rf] = r.pmax[rf]; r.omin[rf] = r.omax[rf]; } if (r.max[rf] === -inf && r.min[rf] < inf) { r.max[rf] = r.min[rf]; r.smax[rf] = inTr; r.pmax[rf] = r.pmin[rf]; r.omax[rf] = r.omin[rf]; } }
  });
  // clock sources
  for (const [b, c] of clockNets) { const r = get(b), t = toLib(c.latency || 0), st = toLib(cons.clockTransition || 0); for (let rf = 0; rf < 2; rf++) { r.max[rf] = r.min[rf] = t; r.smax[rf] = r.smin[rf] = st; r.pmax[rf] = r.pmin[rf] = r.omax[rf] = r.omin[rf] = { kind: 'clock', name: c.name }; } }

  // ordering: combinational cells in topological order; flops are start points
  const isSeq = (c) => info.get(c.type).seq;
  const outNets = (c) => c.pins.filter((p) => (info.get(c.type).pins.get(p.name)?.direction || p.dir) === 'output').map((p) => p.net);
  const inNets = (c) => c.pins.filter((p) => (info.get(c.type).pins.get(p.name)?.direction || p.dir) !== 'output').map((p) => p.net);
  const comb = lc.filter((c) => !isSeq(c)), seq = lc.filter(isSeq);
  const indeg = new Map(); const consumers = new Map();
  for (const c of comb) { let d = 0; for (const n of inNets(c)) { const dr = drv.get(n); if (dr && !isSeq(dr.cell)) { d++; (consumers.get(dr.cell.id) || consumers.set(dr.cell.id, []).get(dr.cell.id)).push(c); } } indeg.set(c.id, d); }
  const order = []; const q = comb.filter((c) => indeg.get(c.id) === 0);
  for (let i = 0; i < q.length; i++) { const c = q[i]; order.push(c); for (const k of consumers.get(c.id) || []) { indeg.set(k.id, indeg.get(k.id) - 1); if (indeg.get(k.id) === 0) q.push(k); } }
  if (order.length < comb.length) { const stuck = comb.filter((c) => !order.includes(c)); P('sta.loop', (stuck.length > 5 ? msg('chip.say.timing.sta.gate_loop_more', { list: stuck.slice(0, 5).map((c) => c.name).join(', '), more: stuck.length - 5 }) : msg('chip.say.timing.sta.gate_loop', { list: stuck.map((c) => c.name).join(', ') })), 'error'); order.push(...stuck); }

  const sense = (arc, inRf) => (arc.sense === 'negative_unate' ? [1 - inRf] : arc.sense === 'positive_unate' ? [inRf] : [0, 1]);
  const propagate = (c, srcPin) => {
    const ci = info.get(c.type);
    for (const op of c.pins) {
      const lp = ci.pins.get(op.name); if (!lp || lp.direction !== 'output') continue;
      const load = loadCap(op.net), out = get(op.net);
      for (const arc of lp.timing || []) {
        if (arc.type && !/^(combinational|rising_edge|falling_edge)$/.test(arc.type)) continue;
        if (srcPin && arc.relatedPin !== srcPin) continue;
        const ip = c.pins.find((p) => p.name === arc.relatedPin); if (!ip) continue;
        const inRec = A.get(ip.net); if (!inRec) continue;
        const wd = wireDelay(ip.net, c, ip.name);
        for (let irf = 0; irf < 2; irf++) {
          if (arc.type === 'rising_edge' && irf !== 0) continue;
          if (arc.type === 'falling_edge' && irf !== 1) continue;
          for (const orf of arc.type && arc.type !== 'combinational' ? [0, 1] : sense(arc, irf)) {
            const tD = tableVal(arc.tables[orf === 0 ? 'cell_rise' : 'cell_fall'], inRec.smax[irf], load), tS = tableVal(arc.tables[orf === 0 ? 'rise_transition' : 'fall_transition'], inRec.smax[irf], load);
            const tDm = tableVal(arc.tables[orf === 0 ? 'cell_rise' : 'cell_fall'], inRec.smin[irf] === inf ? inRec.smax[irf] : inRec.smin[irf], load), tSm = tableVal(arc.tables[orf === 0 ? 'rise_transition' : 'fall_transition'], inRec.smin[irf] === inf ? inRec.smax[irf] : inRec.smin[irf], load);
            if (!Number.isFinite(tD)) continue;
            const aMax = inRec.max[irf] + wd + tD, aMin = inRec.min[irf] + wd + tDm;
            if (inRec.max[irf] > -inf && aMax > out.max[orf]) { out.max[orf] = aMax; out.smax[orf] = Number.isFinite(tS) ? tS : 0; out.pmax[orf] = { kind: 'cell', cell: c.name, type: c.type, from: arc.relatedPin, to: op.name, inNet: ip.net, inRf: irf, delay: tD, wire: wd, load }; out.omax[orf] = inRec.omax[irf]; }
            if (inRec.min[irf] < inf && aMin < out.min[orf]) { out.min[orf] = aMin; out.smin[orf] = Number.isFinite(tSm) ? tSm : 0; out.pmin[orf] = { kind: 'cell', cell: c.name, type: c.type, from: arc.relatedPin, to: op.name, inNet: ip.net, inRf: irf, delay: tDm, wire: wd, load }; out.omin[orf] = inRec.omin[irf]; }
          }
        }
      }
    }
  };
  // clock network: ideal (arrivals at clock pins = the source latency) unless propagated
  if (cons.propagated) { for (const c of comb) if (inNets(c).some((n) => clockNets.has(n) || A.get(n)?.pmax?.[0]?.kind === 'clock')) propagate(c); }
  // launch from flops: clock → Q
  const clkArrival = (c, ck) => { const ip = c.pins.find((p) => p.name === ck); const r = ip && A.get(ip.net); return { r, net: ip && ip.net }; };
  const launches = [];
  for (const c of seq) {
    const ci = info.get(c.type); const ck = ci.clk; if (!ck) { P('sta.noclk', msg('chip.say.timing.sta.cell_has_no_clocked_on_not', { name: c.name, type: c.type })); continue; }
    const { r, net } = clkArrival(c, ck); const clk = net !== undefined ? clockNets.get(net) || (r && r.pmax[0] && r.pmax[0].kind === 'clock' ? clocks.find((x) => x.name === r.pmax[0].name) : null) : null;
    if (!r || !clk) { P('sta.unclocked', msg('chip.say.timing.sta.the_clock_pin_of_is_not', { name: c.name })); continue; }
    const edge = ci.clkNeg ? 1 : 0, src = { max: r.max[0] + toLib(ci.clkNeg ? clk.fall : clk.rise), min: r.min[0] + toLib(ci.clkNeg ? clk.fall : clk.rise), slewMax: r.smax[0], slewMin: r.smin[0] === inf ? r.smax[0] : r.smin[0] };
    launches.push({ cell: c, clk, edge });
    for (const op of c.pins) {
      const lp = ci.pins.get(op.name); if (!lp || lp.direction !== 'output') continue;
      const load = loadCap(op.net), out = get(op.net);
      for (const arc of lp.timing || []) {
        if (!/^(rising_edge|falling_edge)$/.test(arc.type || '')) continue;
        for (let orf = 0; orf < 2; orf++) {
          const t = arc.tables[orf === 0 ? 'cell_rise' : 'cell_fall'], ts = arc.tables[orf === 0 ? 'rise_transition' : 'fall_transition']; if (!t) continue;
          const dMax = tableVal(t, src.slewMax, load), dMin = tableVal(t, src.slewMin, load), sMax = ts ? tableVal(ts, src.slewMax, load) : 0, sMin = ts ? tableVal(ts, src.slewMin, load) : 0;
          if (src.max + dMax > out.max[orf]) { out.max[orf] = src.max + dMax; out.smax[orf] = sMax; out.pmax[orf] = out.omax[orf] = { kind: 'launch', cell: c.name, type: c.type, from: ck, to: op.name, clock: clk.name, edge, delay: dMax, clockArrival: src.max, load }; }
          if (src.min + dMin < out.min[orf]) { out.min[orf] = src.min + dMin; out.smin[orf] = sMin; out.pmin[orf] = out.omin[orf] = { kind: 'launch', cell: c.name, type: c.type, from: ck, to: op.name, clock: clk.name, edge, delay: dMin, clockArrival: src.min, load }; }
        }
      }
    }
  }
  for (const c of order) propagate(c);

  // ---- checks
  const edgeTimes = (clk, which) => { const t0 = which === 'rise' ? clk.rise : clk.fall; return (k) => t0 + k * clk.period; };
  const relation = (lClk, lEdge, cClk, cEdge) => {      // setup capture time − launch time (ns), and the hold reference
    const lt = edgeTimes(lClk, lEdge ? 'fall' : 'rise')(0); let best = Infinity;
    for (let k = -2; k < 400; k++) { const ct = edgeTimes(cClk, cEdge ? 'fall' : 'rise')(k); if (ct > lt + 1e-12) { best = ct; break; } }
    return { setupT: best - lt, holdT: best - cClk.period - lt, lt, capAbs: best, holdAbs: best - cClk.period };
  };
  const falsePath = (fromName, toName, fromClk) => (cons.falsePaths || []).some((f) => (!f.from || matches(f.from, fromName) || (fromClk && matches(f.from, fromClk))) && (!f.to || matches(f.to, toName)));
  const mcp = (fromName, toName) => { let s = 1, h = 0; for (const m of cons.multicycle || []) if ((!m.from || matches(m.from, fromName)) && (!m.to || matches(m.to, toName))) { if (m.setup) s = m.setup; if (m.hold !== undefined) h = m.hold; } return { s, h }; };
  const endpoints = [];
  const pathOf = (netId, rf, kind) => {
    const hops = []; let net = netId, r = rf; const guard = new Set();
    for (let i = 0; i < 2000; i++) {
      const rc = A.get(net); if (!rc) break; const p = (kind === 'max' ? rc.pmax : rc.pmin)[r]; if (!p) break;
      const key = net + ':' + r; if (guard.has(key)) break; guard.add(key);
      const arr = (kind === 'max' ? rc.max : rc.min)[r];
      hops.push({ net: netById.get(net)?.name || net, rf: r === 0 ? 'rise' : 'fall', arrival: fromLib(arr), via: p.kind === 'cell' || p.kind === 'launch' ? p.cell + ' (' + p.type + ') ' + p.from + ' to ' + p.to : p.kind === 'port' ? 'input ' + p.name : 'clock ' + p.name, delay: p.delay !== undefined ? fromLib(p.delay + (p.wire || 0)) : 0, load: p.load });
      if (p.kind === 'cell') { net = p.inNet; r = p.inRf; } else break;
    }
    return hops.reverse();
  };
  for (const c of seq) {
    const ci = info.get(c.type); if (!ci.clk) continue;
    const { r: cr, net: cnet } = clkArrival(c, ci.clk); const cClk = cnet !== undefined && (clockNets.get(cnet) || (cr && cr.pmax[0]?.kind === 'clock' ? clocks.find((x) => x.name === cr.pmax[0].name) : null)); if (!cClk) continue;
    const cEdgeFall = ci.clkNeg ? 1 : 0, cArrMax = cr.max[0], cArrMin = cr.min[0], cSlew = cr.smax[0];   // clock network arrival at the pin (latency + cells), without the edge time
    for (const dp of c.pins) {
      const lp = ci.pins.get(dp.name); if (!lp || lp.direction !== 'input' || dp.name === ci.clk) continue;
      const rec = A.get(dp.net); if (!rec) continue;
      for (const arc of lp.timing || []) {
        if (!/^(setup|hold)_(rising|falling)$/.test(arc.type || '') || arc.relatedPin !== ci.clk) continue;
        const isSetup = arc.type.startsWith('setup');
        for (let rf = 0; rf < 2; rf++) {
          const t = arc.tables[rf === 0 ? 'rise_constraint' : 'fall_constraint']; if (!t) continue;
          const wd = wireDelay(dp.net, c, dp.name);
          const dArr = (isSetup ? rec.max[rf] : rec.min[rf]) + wd; if (!Number.isFinite(dArr) || Math.abs(dArr) === inf) continue;
          const dSlew = isSetup ? rec.smax[rf] : (rec.smin[rf] === inf ? rec.smax[rf] : rec.smin[rf]), req = constraintVal(t, dSlew, cSlew);
          const src = (isSetup ? rec.omax : rec.omin)[rf]; const lName = src ? (src.kind === 'launch' ? src.cell : src.kind === 'port' ? src.name : '') : '';
          const lClk = src ? (src.kind === 'launch' ? clocks.find((x) => x.name === src.clock) : src.kind === 'port' ? clockByName(src.clock) : null) : null; if (!lClk) continue;
          if (falsePath(lName, c.name + '/' + dp.name, lClk.name)) continue;
          const lEdge = src.kind === 'launch' ? src.edge : 0, rel = relation(lClk, lEdge, cClk, cEdgeFall), m = mcp(lName, c.name);
          let slack;
          if (isSetup) slack = toLib(rel.capAbs + (m.s - 1) * cClk.period - (cClk.uncertainty || 0)) + cArrMax - req - dArr;
          else slack = dArr - (toLib(rel.holdAbs - m.h * cClk.period + (cClk.uncertaintyHold || 0)) + cArrMin + req);
          endpoints.push({ name: c.name + '/' + dp.name, kind: isSetup ? 'setup' : 'hold', rf: rf === 0 ? 'rise' : 'fall', slack: fromLib(slack), arrival: fromLib(dArr), required: fromLib(dArr - slack), constraint: fromLib(req), launch: lName, launchClock: lClk.name, captureClock: cClk.name, relation: isSetup ? rel.setupT + (m.s - 1) * cClk.period : rel.holdT, net: dp.net, rfIndex: rf });
        }
      }
    }
  }
  // output ports
  for (const p of nl.ports) if (p.dir === 'out') p.bits.forEach((b, i) => {
    const nm = p.bits.length > 1 ? p.name + '[' + (p.bits.length - 1 - i) + ']' : p.name, ds = (cons.outputDelays || []).filter((d) => matches(d.ports, nm)); if (!ds.length) return;
    const rec = A.get(b); if (!rec) return;
    for (let rf = 0; rf < 2; rf++) for (const kind of ['setup', 'hold']) {
      const arr = kind === 'setup' ? rec.max[rf] : rec.min[rf]; if (Math.abs(arr) === inf) continue;
      const src = (kind === 'setup' ? rec.omax : rec.omin)[rf]; const lClk = src ? (src.kind === 'launch' ? clocks.find((x) => x.name === src.clock) : src.kind === 'port' ? clockByName(src.clock) : null) : null; if (!lClk) continue;
      const lName = src.kind === 'launch' ? src.cell : src.kind === 'port' ? src.name : '';
      if (falsePath(lName, nm, lClk.name)) continue;
      for (const d of ds) {
        const cClk = clockByName(d.clock); if (!cClk) continue; const rel = relation(lClk, src.kind === 'launch' ? src.edge : 0, cClk, 0), m = mcp(lName, nm);
        if (kind === 'setup' && d.max !== undefined) { const slack = toLib(rel.capAbs + (m.s - 1) * cClk.period - d.max - (cClk.uncertainty || 0) + (cClk.latency || 0)) - arr; endpoints.push({ name: nm, kind: 'setup', rf: rf === 0 ? 'rise' : 'fall', slack: fromLib(slack), arrival: fromLib(arr), required: fromLib(arr + slack), launch: lName, launchClock: lClk.name, captureClock: cClk.name, relation: rel.setupT, net: b, rfIndex: rf, port: true }); }
        if (kind === 'hold' && d.min !== undefined) { const slack = arr - toLib(rel.holdAbs - m.h * cClk.period - d.min + (cClk.uncertaintyHold || 0) + (cClk.latency || 0)); endpoints.push({ name: nm, kind: 'hold', rf: rf === 0 ? 'rise' : 'fall', slack: fromLib(slack), arrival: fromLib(arr), required: fromLib(arr - slack), launch: lName, launchClock: lClk.name, captureClock: cClk.name, relation: rel.holdT, net: b, rfIndex: rf, port: true }); }
      }
    }
  });
  const setups = endpoints.filter((e) => e.kind === 'setup'), holds = endpoints.filter((e) => e.kind === 'hold');
  const worst = (l) => l.reduce((m, e) => Math.min(m, e.slack), Infinity), tot = (l) => l.reduce((s, e) => s + Math.min(0, e.slack), 0);
  const byName = (l) => { const m = new Map(); for (const e of l) { const o = m.get(e.name); if (!o || e.slack < o.slack) m.set(e.name, e); } return [...m.values()].sort((a, b) => a.slack - b.slack); };
  const sEnd = byName(setups), hEnd = byName(holds);
  const mk = (e) => ({ ...e, path: pathOf(e.net, e.rfIndex, e.kind === 'setup' ? 'max' : 'min').map((h) => ({ ...h })) });
  const top = opts.top ?? 10;
  const paths = [...sEnd.slice(0, top).map(mk), ...hEnd.slice(0, Math.min(top, 3)).map(mk)];
  const fm = clocks[0] ? clocks[0].period : null;
  const wns = sEnd.length ? sEnd[0].slack : null;
  if (!endpoints.length) P('sta.nochecks', msg('chip.say.timing.sta.no_path_was_checked_no_register'), 'warning');
  return { unit: 'ns', wns, tns: tot(sEnd), whs: hEnd.length ? hEnd[0].slack : null, ths: tot(hEnd), failingSetup: sEnd.filter((e) => e.slack < 0).length, failingHold: hEnd.filter((e) => e.slack < 0).length,
    endpoints: [...setups.sort((a, b) => a.slack - b.slack), ...holds.sort((a, b) => a.slack - b.slack)], paths, clocks: clocks.map((c) => ({ name: c.name, period: c.period, port: c.port })), fmaxMHz: fm && wns !== null ? 1000 / (fm - wns) : null,
    problems, stats: { cells: lc.length, registers: seq.length, gates: comb.length, nets: nl.nets.length, endpoints: sEnd.length, loops: order.length - q.length > 0 ? order.length - q.length : 0 } };
}

// ---------------------------------------------------------------- closure: swap cells for a stronger drive of the same footprint
/** Alternatives of the same function: the library's cell_footprint, else the name without a trailing drive suffix _X<n> / _<n>. */
export function drives(lib) {
  const groups = new Map(), key = (c) => c.footprint || String(c.name).replace(/_?[xX]?\d+$/, '');
  for (const c of lib.cells) { if (c.dontUse) continue; const k = key(c); (groups.get(k) || groups.set(k, []).get(k)).push(c); }
  for (const l of groups.values()) l.sort((a, b) => (a.area ?? 0) - (b.area ?? 0));
  return { groups, key };
}
export function closeTiming(nl, lib, cons, opts = {}) {
  const work = { ...nl, cells: nl.cells.map((c) => ({ ...c })) };
  const D = drives(lib), changes = [], area = (name) => lib.cells.find((c) => c.name === name)?.area ?? 0;
  const before = analyze(work, lib, cons, { ...opts, top: 1 });
  let cur = before, areaDelta = 0;
  for (let step = 0; step < (opts.maxSteps ?? 50) && cur.wns !== null && cur.wns < 0; step++) {
    const e = cur.paths.find((p) => p.kind === 'setup' && p.slack < 0); if (!e) break;
    let best = null;
    for (const h of e.path) {
      if (!h.via || !/\(/.test(h.via) || /^clock|^input/.test(h.via)) continue;
      const cname = h.via.split(' (')[0], cell = work.cells.find((c) => c.name === cname); if (!cell) continue;
      const cdef = lib.cells.find((c) => c.name === cell.type); if (!cdef || cdef.ff || cdef.latch) continue;
      const group = D.groups.get(D.key(cdef)) || [];
      for (const alt of group) {
        if (alt.name === cell.type || (alt.area ?? 0) <= (cdef.area ?? 0)) continue;
        const old = cell.type; cell.type = alt.name;
        const r = analyze(work, lib, cons, { ...opts, top: 1 }); cell.type = old;
        const gain = (r.wns ?? 0) - (cur.wns ?? 0);
        if (gain > 1e-9 && (!best || gain / Math.max(1e-9, (alt.area ?? 0) - (cdef.area ?? 0)) > best.score)) best = { cell, to: alt.name, from: old, gain, score: gain / Math.max(1e-9, (alt.area ?? 0) - (cdef.area ?? 0)), r };
      }
    }
    if (!best) break;
    best.cell.type = best.to; changes.push({ cell: best.cell.name, from: best.from, to: best.to, gain: best.gain }); areaDelta += area(best.to) - area(best.from); cur = best.r;
  }
  const after = analyze(work, lib, cons, { ...opts, top: 10 });
  return { before, after, changes, areaDelta, netlist: work, closed: after.wns !== null && after.wns >= 0 };
}

/** Text of a timing report: summary and the worst paths. */
export function reportText(r, { title = 'design' } = {}) {
  const f = (v) => (v === null || v === undefined ? 'n/a' : v.toFixed(4));
  const L = [msg('chip.say.timing.sta.timing_report_for_an_aid_not', { title }), 'Clocks: ' + r.clocks.map((c) => c.name + ' ' + c.period + ' ns').join(', '),
    msg('chip.say.timing.sta.setup_worst_slack_ns_total_negative', { f: f(r.wns), f2: f(r.tns), failingSetup: r.failingSetup }), msg('chip.say.timing.sta.hold_worst_slack_ns_total_negative', { f: f(r.whs), f2: f(r.ths), failingHold: r.failingHold }), ''];
  for (const p of r.paths) {
    L.push(msg(p.kind === 'setup' ? 'chip.say.timing.sta.setup_path' : 'chip.say.timing.sta.hold_path', { name: p.name, rf: p.rf, launch: p.launch || '?', launchClock: p.launchClock, captureClock: p.captureClock, relation: f(p.relation) }));
    for (const h of p.path) L.push('  ' + f(h.arrival).padStart(9) + '  +' + f(h.delay).padStart(8) + '  ' + h.net + ' ' + h.rf + '  ' + h.via);
    L.push(msg(p.slack < 0 ? 'chip.say.timing.sta.arrival_violated' : 'chip.say.timing.sta.arrival_met', { arrival: f(p.arrival), required: f(p.required), slack: f(p.slack) }), '');
  }
  return L.join('\n');
}
