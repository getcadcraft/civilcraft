/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cdc.js — a clock-domain-crossing check on the design as the Verilog reader sees it (0.12 EC.16). DOM-free.
 * Our own method; a help while writing, not a sign-off check. It works on whole signals (a bus is one signal), follows the design
 * through its instances, and reads only what the reader keeps: continuous assignments and, in each always block, which signal is
 * assigned from which signals under which conditions. VHDL is not checked this round (its reader keeps a process as one box).
 *
 * How it decides
 *  1. Flops and domains. A signal assigned in a block with an edge (always @(posedge clk …)) is a flop. Its clock is the edge signal that
 *     the block does not test in an `if` (the tested one is an asynchronous reset). The domain is that clock traced back through
 *     plain connections (ports, assign a = b) to where it starts. A clock that comes out of a flop or out of logic is its own domain
 *     (reported as a note); the caller can say which clocks belong together (sameDomain).
 *  2. Crossing. For every flop, the flops its value is computed from (through combinational logic) are found. One from another
 *     domain is a crossing.
 *  3. Two-flop synchroniser. The receiving flop takes exactly one signal, straight from a flop of the other domain with no logic and
 *     no enable, and its own output goes to exactly one more flop of the receiving domain, straight, and nowhere else. Longer
 *     chains count their stages. Its last flop is the synchroniser's output.
 *  4. Handshake. A flop that takes data from another domain is accepted when every condition it loads under comes from its own
 *     domain and at least one of them is derived from a synchroniser's output from that same other domain (request, toggle or
 *     valid passed through a synchroniser, then used as the load enable). The check cannot see that the data is held still
 *     while it is loaded; the row says so.
 *  5. Everything else is unsynchronised: logic in front of the first flop, a single flop, the first flop used elsewhere, a
 *     condition from the other domain.
 *  6. Reconvergence. Two or more separately synchronised signals from one domain that meet again in the logic of the receiving
 *     domain (within `depth` flops) can arrive in different cycles. A bus put through a plain two-flop synchroniser is the same risk.
 *
 *   analyzeCdc(modules, top, { sameDomain: [[clock, clock]], depth: 2 }) →
 *     { ok, domains: [{ clock, flops, generated }], crossings: [{ kind, from, to, fromClock, toClock, stages, file, line }], rows, stats }
 *   kind: synchronized | handshake | unsynchronized | single-flop | logic-before-sync
 *   rows: [{ code, severity, vars, file, line }]   codes cdc.unsync, cdc.single, cdc.logic, cdc.sync, cdc.handshake, cdc.reconverge, cdc.bus,
 *         cdc.clock.generated, cdc.clock.logic, cdc.vhdl, cdc.blackbox, cdc.notop
 */
import { collectIds, rangeBits, paramEnv } from '../hdl/verilog.js';

const idsOf = (e, lvalue = false) => { const o = []; if (e) collectIds(e, o, lvalue); return [...new Set(o.map((n) => n.name))]; };

export function analyzeCdc(modules, topName, { sameDomain = [], depth = 2, maxInstances = 20000 } = {}) {
  const rows = [], R = (code, severity, vars, at = {}) => rows.push({ code, severity, vars, file: at.file || '', line: at.line || 0, source: 'fpga-cdc' });
  const byName = new Map(modules.map((m) => [m.name, m]));
  const top = byName.get(topName);
  if (!top) { R('cdc.notop', 'error', { name: topName || '' }); return { ok: false, domains: [], crossings: [], rows, stats: { flops: 0, instances: 0 } }; }
  if (modules.some((m) => m.lang === 'vhdl')) R('cdc.vhdl', 'note', { n: modules.filter((m) => m.lang === 'vhdl').length });

  // ---------------------------------------------------------------- elaborate: one net per signal per instance, joined through plain connections
  const parent = new Map(), info = new Map();
  const find = (a) => { let r = a; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(a) !== r) { const n = parent.get(a); parent.set(a, r); a = n; } return r; };
  const mk = (id, meta) => { if (!parent.has(id)) { parent.set(id, id); info.set(id, meta); } return id; };
  const depthOf = (id) => id.split('/').length;
  const join = (a, b) => { a = find(a); b = find(b); if (a === b) return; if (depthOf(a) < depthOf(b) || (depthOf(a) === depthOf(b) && a < b)) parent.set(b, a); else parent.set(a, b); };
  const comb = [];    // { to, from: [ids], direct, file, line }
  const flopAsg = []; // { to, clock, resets: [ids], rhs: [ids], conds: [ids], direct, file, line }
  const outputs = new Set(), inputs = new Set(), blackboxes = new Set();
  let instances = 0;
  const elaborate = (mod, prefix) => {
    if (++instances > maxInstances) return;
    const net = (n) => (mod.nets[n] ? mk(prefix + n, { mod: mod.name, name: n, file: mod.file, line: mod.nets[n].line, width: mod.nets[n].width, env: null, m: mod }) : null);
    const sigs = (names) => names.map(net).filter(Boolean);
    for (const n of Object.keys(mod.nets)) net(n);
    if (mod.lang !== 'verilog') return;
    for (const a of mod.assigns || []) {
      const lhs = idsOf(a.lhs, true), rhs = idsOf(a.rhs);
      if (a.lhs.k === 'id' && a.rhs.k === 'id' && net(a.lhs.name) && net(a.rhs.name)) { join(net(a.lhs.name), net(a.rhs.name)); continue; }   // assign a = b: one net
      for (const l of sigs(lhs)) comb.push({ to: l, from: sigs(rhs), direct: false, file: mod.file, line: a.line });
    }
    for (const b of mod.blocks || []) {
      if (!b.body || b.kind === 'initial') continue;
      const edges = (b.edges || []).map((e) => e.name);
      const tested = new Set(); for (const s of b.body) if (s.k === 'if') for (const c of s.cond) tested.add(c);
      const clock = edges.length ? (edges.find((e) => !tested.has(e)) || edges[0]) : null, resets = edges.filter((e) => e !== clock);
      const walk = (list, conds) => { for (const s of list) {
        if (s.k === 'if') { const c = [...conds, ...s.cond]; walk(s.then, c); if (s.else) walk(s.else, c); }
        else if (s.k === 'case') { const c = [...conds, ...s.sel]; for (const it of s.items) walk(it, c); }
        else if (s.k === 'asg') for (const l of sigs(s.lhs)) {
          const rhs = sigs(s.rhs), cs = sigs(conds.filter((x) => !resets.includes(x)));
          if (clock) { if (!net(clock)) continue; flopAsg.push({ to: l, clock: net(clock), resets: sigs(resets), rhs, conds: cs, direct: !!s.direct && !s.part && rhs.length === 1, file: mod.file, line: s.line }); }
          else comb.push({ to: l, from: [...rhs, ...cs], direct: false, file: mod.file, line: s.line });
        }
      } };
      walk(b.body, []);
    }
    for (const inst of mod.instances || []) {
      const child = byName.get(inst.type), cp = prefix + inst.name + '/';
      if (!child || child.lang !== 'verilog') {
        if (inst.gate) { const [o, ...ins] = inst.conns.map((c) => c.expr); for (const l of sigs(idsOf(o, true))) comb.push({ to: l, from: sigs(ins.flatMap((e) => idsOf(e))), direct: false, file: mod.file, line: inst.line }); }
        else blackboxes.add(inst.type);
        continue;
      }
      elaborate(child, cp);
      inst.conns.forEach((c, i) => {
        const port = c.port ? child.ports.find((p) => p.name === c.port) : child.ports[i];
        if (!port || !c.expr || !child.nets[port.name]) return;
        const pn = find(mk(cp + port.name, {})), e = c.expr;
        if (e.k === 'id' && net(e.name)) { join(pn, net(e.name)); return; }
        const plain = (e.k === 'sel' || e.k === 'idx') && e.base && e.base.k === 'id';
        if (port.dir === 'output') for (const l of sigs(idsOf(e, true))) comb.push({ to: l, from: [cp + port.name], direct: plain, file: mod.file, line: inst.line });
        else comb.push({ to: cp + port.name, from: sigs(idsOf(e)), direct: plain, file: mod.file, line: inst.line });
      });
    }
  };
  elaborate(top, '');
  for (const p of top.ports) if (top.nets[p.name]) (p.dir === 'output' ? outputs : inputs).add(find(p.name));
  for (const b of blackboxes) R('cdc.blackbox', 'note', { type: b });
  const C = find, label = (id) => C(id);

  // ---------------------------------------------------------------- flops and combinational drivers on joined nets
  const flops = new Map();   // net → { clock, asg: [], file, line }
  for (const a of flopAsg) {
    const to = C(a.to); let f = flops.get(to);
    if (!f) flops.set(to, (f = { clockNet: C(a.clock), asg: [], file: a.file, line: a.line }));
    const resets = new Set(a.resets.map(C));
    f.asg.push({ rhs: [...new Set(a.rhs.map(C))].filter((x) => x !== to), conds: [...new Set(a.conds.map(C))].filter((x) => !resets.has(x)), direct: a.direct, line: a.line });
  }
  const drivers = new Map();
  for (const c of comb) { const to = C(c.to); if (flops.has(to)) continue; (drivers.get(to) || drivers.set(to, []).get(to)).push({ from: [...new Set(c.from.map(C))].filter((x) => x !== to), direct: c.direct }); }

  // ---------------------------------------------------------------- clock domains
  const group = new Map(); for (const g of sameDomain) for (const n of g) group.set(C(n), C(g[0]));
  const clockRoot = (net) => {
    const seen = new Set(); let n = net, logic = false;
    for (;;) {
      if (seen.has(n)) break; seen.add(n);
      if (flops.has(n)) return { root: n, generated: true, logic };
      const d = drivers.get(n);
      if (!d || !d.length) break;
      if (d.length === 1 && d[0].from.length === 1) { if (!d[0].direct) logic = true; n = d[0].from[0]; continue; }
      return { root: n, generated: false, logic: true };
    }
    return { root: n, generated: false, logic };
  };
  const domains = new Map(), noted = new Set();
  for (const [net, f] of flops) {
    const r = clockRoot(f.clockNet); f.domain = group.get(r.root) || r.root;
    const d = domains.get(f.domain) || domains.set(f.domain, { clock: f.domain, flops: 0, generated: r.generated }).get(f.domain); d.flops++;
    if (r.generated && !noted.has('g' + r.root)) { noted.add('g' + r.root); R('cdc.clock.generated', 'note', { clock: label(r.root), from: label(flops.get(r.root).domain || flops.get(r.root).clockNet) }, f); }
    else if (r.logic && !r.generated && !noted.has('l' + r.root)) { noted.add('l' + r.root); R('cdc.clock.logic', 'note', { clock: label(f.clockNet) }, f); }
    void net;
  }

  // ---------------------------------------------------------------- where a flop's value comes from
  const memo = new Map();
  /** Flops and outside inputs a net is computed from, through combinational logic only: Map(net → logic?) */
  const cone = (net, stack = new Set()) => {
    if (flops.has(net) || !drivers.has(net)) return new Map([[net, false]]);
    if (memo.has(net)) return memo.get(net);
    if (stack.has(net)) return new Map();
    stack.add(net);
    const out = new Map(), ds = drivers.get(net), plain = ds.length === 1 && ds[0].from.length === 1 && ds[0].direct;
    for (const d of ds) for (const s of d.from) for (const [k, lg] of cone(s, stack)) out.set(k, (out.get(k) || false) || lg || !plain);
    stack.delete(net); memo.set(net, out);
    return out;
  };
  const dataOf = (f) => { const m = new Map(); for (const a of f.asg) for (const s of a.rhs) for (const [k, lg] of cone(s)) m.set(k, (m.get(k) || false) || lg || !a.direct); return m; };
  const condOf = (f) => { const s = new Set(); for (const a of f.asg) for (const c of a.conds) for (const k of cone(c).keys()) s.add(k); return s; };
  // who reads a flop: other flops (straight or through logic) and logic that ends somewhere else
  const readers = new Map(), add = (src, r) => (readers.get(src) || readers.set(src, []).get(src)).push(r);
  for (const [net, f] of flops) {
    f.data = dataOf(f); f.cond = condOf(f);
    for (const [s, lg] of f.data) if (s !== net) add(s, { flop: net, straight: !lg && f.asg.every((a) => a.direct || !a.rhs.length), cond: false });
    for (const s of f.cond) if (s !== net) add(s, { flop: net, straight: false, cond: true });
  }
  for (const o of outputs) for (const k of cone(o).keys()) add(k, { output: o });
  const domainOf = (n) => (flops.has(n) ? flops.get(n).domain : null);

  // ---------------------------------------------------------------- pass 1: two-flop synchronisers
  const crossings = [], syncOut = new Map();   // last stage → { from domain, to domain, first, source }
  const firstStages = new Set();
  for (const [net, f] of flops) {
    const foreign = [...f.data.keys()].filter((s) => flops.has(s) && domainOf(s) !== f.domain);
    if (foreign.length !== 1 || f.data.size !== 1 || f.data.get(foreign[0]) || [...f.cond].some((c) => flops.has(c))) continue;
    // straight from one flop of another domain, no enable: is there a second stage?
    let last = net, stages = 1, good = false;
    for (;;) {
      const rd = readers.get(last) || [];
      if (rd.length === 1 && rd[0].flop && rd[0].straight && !rd[0].cond && domainOf(rd[0].flop) === f.domain && flops.get(rd[0].flop).data.size === 1 && ![...flops.get(rd[0].flop).cond].some((c) => flops.has(c)) && stages < 8) {
        const next = rd[0].flop, nr = readers.get(next) || [];
        last = next; stages++; good = true;
        // go on only while the next flop is again read by exactly one flop, straight (a longer chain); else it is the output
        if (!(nr.length === 1 && nr[0].flop && nr[0].straight && !nr[0].cond && domainOf(nr[0].flop) === f.domain && flops.get(nr[0].flop).data.size === 1 && stages < 3)) break;
      } else break;
    }
    f.syncFirst = true; firstStages.add(net);
    if (good) { syncOut.set(last, { from: domainOf(foreign[0]), to: f.domain, first: net, source: foreign[0], stages }); crossings.push({ kind: 'synchronized', from: label(foreign[0]), to: label(net), out: label(last), fromClock: label(domainOf(foreign[0])), toClock: label(f.domain), stages, file: f.file, line: f.line }); }
    else crossings.push({ kind: 'single-flop', from: label(foreign[0]), to: label(net), fromClock: label(domainOf(foreign[0])), toClock: label(f.domain), stages: 1, file: f.file, line: f.line });
  }
  // nets derived from each synchroniser output inside its own domain (through logic and up to four flops)
  const derived = new Map();   // net → Set(sync output)
  const fwd = new Map(); for (const [to, ds] of drivers) for (const d of ds) for (const s of d.from) (fwd.get(s) || fwd.set(s, []).get(s)).push({ to, flop: false });
  for (const [net, f] of flops) for (const s of new Set([...f.asg.flatMap((a) => [...a.rhs, ...a.conds])])) (fwd.get(s) || fwd.set(s, []).get(s)).push({ to: net, flop: true });
  for (const [so, meta] of syncOut) {
    const q = [[so, 0]], seen = new Set([so]);
    while (q.length) { const [n, d] = q.shift(); (derived.get(n) || derived.set(n, new Set()).get(n)).add(so); for (const e of fwd.get(n) || []) { const nd = d + (e.flop ? 1 : 0); if (seen.has(e.to) || nd > 4 || (e.flop && domainOf(e.to) !== meta.to)) continue; seen.add(e.to); q.push([e.to, nd]); } }
  }

  // ---------------------------------------------------------------- pass 2: every other crossing
  for (const [net, f] of flops) {
    if (firstStages.has(net)) continue;
    const foreignData = [...f.data.keys()].filter((s) => flops.has(s) && domainOf(s) !== f.domain);
    const foreignCond = [...f.cond].filter((s) => flops.has(s) && domainOf(s) !== f.domain && !foreignData.includes(s));
    if (!foreignData.length && !foreignCond.length) continue;
    const ownCond = [...f.cond].filter((s) => flops.has(s) && domainOf(s) === f.domain);
    for (const s of foreignData) {
      const fromDom = domainOf(s);
      const viaSync = ownCond.some((c) => [...(derived.get(c) || [])].some((so) => syncOut.get(so).from === fromDom));
      const allCondOwn = !foreignCond.length;
      if (viaSync && allCondOwn) { crossings.push({ kind: 'handshake', from: label(s), to: label(net), fromClock: label(fromDom), toClock: label(f.domain), stages: 0, file: f.file, line: f.line }); continue; }
      const rd = readers.get(net) || [], second = rd.length === 1 && rd[0].flop && rd[0].straight && domainOf(rd[0].flop) === f.domain;
      crossings.push({ kind: second && f.data.get(s) ? 'logic-before-sync' : 'unsynchronized', from: label(s), to: label(net), fromClock: label(fromDom), toClock: label(f.domain), stages: 0, file: f.file, line: f.line });
    }
    for (const s of foreignCond) crossings.push({ kind: 'unsynchronized', from: label(s), to: label(net), fromClock: label(domainOf(s)), toClock: label(f.domain), stages: 0, cond: true, file: f.file, line: f.line });
  }
  // a single flop whose output is used elsewhere was listed in pass 1 as single-flop
  for (const c of crossings) {
    const v = { from: c.from, to: c.to, fromClock: c.fromClock, toClock: c.toClock, stages: c.stages };
    if (c.kind === 'synchronized') R('cdc.sync', 'note', v, c);
    else if (c.kind === 'handshake') R('cdc.handshake', 'note', v, c);
    else if (c.kind === 'single-flop') R('cdc.single', 'error', v, c);
    else if (c.kind === 'logic-before-sync') R('cdc.logic', 'error', v, c);
    else R(c.cond ? 'cdc.unsync.cond' : 'cdc.unsync', 'error', v, c);
  }

  // ---------------------------------------------------------------- buses and reconvergence
  const widthOf = (id) => { const i = info.get(id); if (!i || !i.m) return 1; try { const b = rangeBits(i.width, paramEnv(i.m)); return b ? b.width : 0; } catch { return 0; } };
  for (const [so, meta] of syncOut) { const w = widthOf(meta.first); if (w !== 1) R('cdc.bus', 'warning', { to: label(meta.first), bits: w || '?', fromClock: label(meta.from), toClock: label(meta.to) }, flops.get(meta.first)); void so; }
  // the set of synchroniser outputs each net is computed from, through logic and up to `depth` flops of the same domain
  const told = new Set();
  const syncsBehind = (net, left, seen) => {
    const out = new Set();
    if (syncOut.has(net)) { out.add(net); return out; }
    if (seen.has(net)) return out; seen.add(net);
    if (flops.has(net)) { if (left <= 0) return out; const f = flops.get(net); for (const a of f.asg) for (const s of [...a.rhs, ...a.conds]) for (const x of syncsBehind(s, left - 1, seen)) out.add(x); return out; }
    for (const d of drivers.get(net) || []) for (const s of d.from) for (const x of syncsBehind(s, left, seen)) out.add(x);
    return out;
  };
  const meet = (net, at, left) => {
    const set = syncsBehind(net, left, new Set()), by = new Map();
    for (const so of set) { const m = syncOut.get(so), k = m.from + '>' + m.to; (by.get(k) || by.set(k, []).get(k)).push(so); }
    for (const [k, list] of by) { if (list.length < 2) continue; const key = k + ':' + list.slice().sort().join(','); if (told.has(key)) continue; told.add(key); R('cdc.reconverge', 'warning', { at: label(net), signals: list.map(label).sort().join(', '), fromClock: label(syncOut.get(list[0]).from), toClock: label(syncOut.get(list[0]).to) }, at); }
  };
  for (const [net, f] of flops) if (!syncOut.has(net) && !firstStages.has(net)) meet(net, f, depth);
  for (const o of outputs) if (!flops.has(o)) meet(o, { file: top.file, line: top.line }, depth);

  const sev = { error: 0, warning: 1, note: 2 };
  rows.sort((a, b) => sev[a.severity] - sev[b.severity] || a.file.localeCompare(b.file) || a.line - b.line || a.code.localeCompare(b.code));
  return { ok: !rows.some((r) => r.severity === 'error'), domains: [...domains.values()].map((d) => ({ ...d, clock: label(d.clock) })).sort((a, b) => a.clock.localeCompare(b.clock)), crossings, rows, stats: { flops: flops.size, instances, nets: info.size } };
}

/** English wording of the rows (the panel uses its own text keys; tests and logs use this). */
// i18n-ignore-start: English wording of the rows for tests and logs; the panel shows its own keys (chip.fpga.row.*)
export const CDC_TEXT = Object.freeze({
  'cdc.notop': 'No top module named {name} was found',
  'cdc.vhdl': '{n} VHDL unit(s) are not part of this check',
  'cdc.blackbox': 'Module {type} is not in the project: nothing is followed through it',
  'cdc.clock.generated': 'Clock {clock} comes out of a flop clocked by {from}; it is treated as a domain of its own',
  'cdc.clock.logic': 'Clock {clock} comes out of logic; it is treated as a domain of its own',
  'cdc.sync': '{from} ({fromClock}) to {to} ({toClock}): synchroniser of {stages} flops',
  'cdc.handshake': '{from} ({fromClock}) to {to} ({toClock}): loaded under a synchronised control signal (handshake); the data must be held still meanwhile, which is not checked',
  'cdc.single': '{from} ({fromClock}) to {to} ({toClock}): only one flop before the value is used',
  'cdc.logic': '{from} ({fromClock}) to {to} ({toClock}): logic in front of the first synchroniser flop',
  'cdc.unsync': '{from} ({fromClock}) to {to} ({toClock}): crossing with no synchroniser',
  'cdc.unsync.cond': '{from} ({fromClock}) controls {to} ({toClock}) with no synchroniser',
  'cdc.bus': '{to} is {bits} bits wide and goes through a plain synchroniser from {fromClock} to {toClock}: its bits can arrive in different cycles',
  'cdc.reconverge': '{signals} were synchronised separately from {fromClock} to {toClock} and meet again at {at}',
});
// i18n-ignore-end
export const fillText = (tpl, vars = {}) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
