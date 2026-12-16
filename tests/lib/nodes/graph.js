/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nodes is a standalone library; its errors are codes (the app words them, see words.js). */
/**
 * graph.js — cc-nodes (0.8 round 3, nodes_PART_3; DC.54): the node graph and its evaluator. DOM-free, no randomness: the same graph gives
 * the same values on every machine, in Node, the page and a worker (the tests compare them byte for byte). The clock is read only to give
 * the screen a turn and to time the nodes; it never changes a value.
 *
 *   const g = new Graph();   g.add('point', { params: { x: 1 } }) → 'n1' · g.connect({ node, port }, { node, port }) · g.setParam(id, name, v)
 *   g.remove(id) · g.disconnect(to) · g.move(id, [x, y]) · g.setShow(id, bool) · g.toJSON() / Graph.fromJSON(raw)  (format 'cadcraft-nodes' v1)
 *   g.canConnect(from, to) → null | { code, vars }    typed ports, units (a length never feeds an angle), no cycles, one wire per single input
 *   g.units() → { 'n1.out': 'length', … }             the unit each output carries, from the wires
 *   const ev = new Evaluator(g);  ev.run() → { values: { id: { port: value } }, errors: { id: { code, vars } }, shown: [{ id, port, value }], order }
 *     unchanged nodes are not recomputed (a signature of the node's settings and of its inputs' versions); a node whose input failed says so
 *     and its own outputs are left out; an error never stops the rest of the graph.
 * Repeat zone (MW.128): a `repeat_end` names its `repeat_start` in the param `start`. The zone is every node a start's value reaches that
 *   also reaches the end. order() stays a one-pass order with each zone's nodes together; the Evaluator runs that block `count` times.
 *     g.addZone(pos) → { start, end } · g.zones() → { pairs: [{ start, end, members, down }], bad: Map(id → code) } · g.zoneFaults()
 *     run().zones[end] = { start, members, passes, stop: 'count' | 'tolerance' | 'cap', tolerance, change }
 * Long solves (MW.886): ev.solve({ signal, onProgress, pool }) does the same work as run(), in the same order. A solve that fits in a few
 *   tens of milliseconds returns the result at once; a longer one returns a Promise that gives the screen a turn every few milliseconds and
 *   resolves to null when `signal` aborts (the caller keeps the last finished result). It works on a copy of the graph taken at the call, so
 *   edits made meanwhile never mix into it. With a `pool` (pool.js) nodes whose last run was slow are worked out in workers, side by side;
 *   values, errors and their order do not depend on which finishes first.
 * Lists: a value that arrives as a list at a single-value port runs the node once per item ("longest list", the last item repeats);
 * its outputs become lists. A list port given a single value takes it as a list of one. A `multi` list port joins its wires in order.
 */
import { LIBRARY, BY_ID } from './library.js';
import { NodeError, fail, typeOf, typeFits, valueFits, unitFits, resolveUnit, vec } from './types.js';
import * as N from '../nurbs/index.js';

export const FORMAT = 'cadcraft-nodes';
export const VERSION = 1;
export const CAPS = Object.freeze({ nodes: 2000, wires: 8000, list: 100000, text: 200, depthWarn: 256, passes: 1000, zoneRuns: 20000, zoneItems: 2000000 });
const SLOTS = [1, 2, 3, 4];
const portIn = (def, name) => def.ins.find((p) => p.name === name);
const portOut = (def, name) => def.outs.find((p) => p.name === name);
const key = (r) => r.node + '.' + r.port;

export class Graph {
  constructor() { this.nodes = []; this.wires = []; this.next = 1; this.dropped = []; }

  node(id) { return this.nodes.find((n) => n.id === id) || null; }
  def(id) { const n = this.node(id); return n ? BY_ID[n.type] : null; }

  // ---- editing --------------------------------------------------------------------------------------------------------------
  add(type, { params = {}, pos = null, id = null, show = false } = {}) {
    const def = BY_ID[type];
    if (!def) fail('nodes.err.unknown_type', { type });
    if (this.nodes.length >= CAPS.nodes) fail('nodes.err.too_many', { max: CAPS.nodes });
    if (!id) id = 'n' + this.next;
    if (this.node(id)) fail('nodes.err.duplicate', { id });
    const m = /^n(\d+)$/.exec(id);
    this.next = Math.max(this.next, m ? +m[1] + 1 : this.next);
    const clean = {};
    for (const [k, v] of Object.entries(params)) { const p = portIn(def, k); if (p) { const x = literal(p, v); if (JSON.stringify(x) !== JSON.stringify(defaultOf(p))) clean[k] = x; } }
    this.nodes.push({ id, type, params: clean, pos: pos ? [+pos[0] || 0, +pos[1] || 0] : [0, 0], show: !!show });
    return id;
  }
  remove(id) {
    if (!this.node(id)) return false;
    this.nodes = this.nodes.filter((n) => n.id !== id);
    this.wires = this.wires.filter((w) => w.from.node !== id && w.to.node !== id);
    return true;
  }
  /** A Repeat zone: the two nodes, paired. */
  addZone(pos = [0, 0], { dx = 460, count = null } = {}) {
    if (this.nodes.length + 2 > CAPS.nodes) fail('nodes.err.too_many', { max: CAPS.nodes });
    const start = this.add('repeat_start', { pos, params: count === null ? {} : { count } });
    const end = this.add('repeat_end', { pos: [(+pos[0] || 0) + dx, +pos[1] || 0], params: { start } });
    return { start, end };
  }

  // ---- Repeat zones ---------------------------------------------------------------------------------------------------------
  /** Ends and the starts they name, whether or not the pair is usable: [[start, end]]. */
  pairEdges() {
    const type = new Map(this.nodes.map((n) => [n.id, n.type]));
    return this.nodes.filter((n) => n.type === 'repeat_end' && type.get(n.params.start) === 'repeat_start').map((n) => [n.params.start, n.id]);
  }
  zones() {
    const bad = new Map(), pairs = [], edges = this.pairEdges(), ends = new Map();
    for (const [s, e] of edges) ends.set(s, [...(ends.get(s) || []), e]);
    const walk = (from, stop, forward) => {
      const seen = new Set([from]), stack = [from];
      while (stack.length) {
        const x = stack.pop();
        if (x === stop) continue;
        for (const w of this.wires) {
          const [a, b] = forward ? [w.from.node, w.to.node] : [w.to.node, w.from.node];
          if (a === x && !seen.has(b)) { seen.add(b); stack.push(b); }
        }
      }
      return seen;
    };
    for (const n of this.nodes) {
      if (n.type === 'repeat_end' && !edges.some((p) => p[1] === n.id)) bad.set(n.id, 'nodes.err.zone_no_start');
      if (n.type !== 'repeat_start') continue;
      const es = ends.get(n.id) || [];
      if (es.length !== 1) { bad.set(n.id, es.length ? 'nodes.err.zone_two_ends' : 'nodes.err.zone_no_end'); for (const e of es) bad.set(e, 'nodes.err.zone_two_ends'); continue; }
      const end = es[0], down = walk(n.id, end, true), up = walk(end, n.id, false);
      const members = this.nodes.map((x) => x.id).filter((id) => id !== n.id && id !== end && down.has(id) && up.has(id));
      pairs.push({ start: n.id, end, members, down });
    }
    return { pairs, bad };
  }
  /** Wires a zone does not allow: a second zone inside one, or a zone node feeding something outside. */
  zoneFaults() {
    const out = [];
    for (const z of this.zones().pairs) {
      const inside = new Set(z.members);
      for (const w of this.wires) {
        const a = w.from.node, b = w.to.node;
        if (a === z.end || b === z.end || !z.down.has(a)) continue;
        if (BY_ID[this.node(b).type].zone) out.push({ code: 'nodes.err.zone_nested', vars: { id: b }, wire: w });
        else if (inside.has(a) && !inside.has(b)) out.push({ code: 'nodes.err.zone_out', vars: { id: a, to: b }, wire: w });
      }
    }
    return out;
  }
  /** Drop what no edit could have made (a zone inside a zone); a half-built branch stays and says so when run. */
  dropNested() {
    const dropped = [];
    for (;;) {
      const f = this.zoneFaults().find((x) => x.code === 'nodes.err.zone_nested');
      if (!f) return dropped;
      this.wires = this.wires.filter((w) => w !== f.wire);
      dropped.push(f);
    }
  }

  setParam(id, name, value) {
    const n = this.node(id), p = n && portIn(BY_ID[n.type], name);
    if (!p) fail('nodes.err.no_port', { id, port: name });
    const v = literal(p, value);
    if (JSON.stringify(v) === JSON.stringify(defaultOf(p))) delete n.params[name]; else n.params[name] = v;   // a setting equal to the default is not kept: one form per graph
  }
  move(id, pos) { const n = this.node(id); if (n) n.pos = [+pos[0] || 0, +pos[1] || 0]; }
  setShow(id, on) { const n = this.node(id); if (n) n.show = !!on; }

  /** null when `from` (an output) may feed `to` (an input), else { code, vars }. */
  canConnect(from, to, { zoneCheck = true } = {}) {
    const fd = this.def(from.node), td = this.def(to.node);
    if (!fd || !td) return { code: 'nodes.err.no_node', vars: {} };
    const po = portOut(fd, from.port), pi = portIn(td, to.port);
    if (!po || !pi || pi.hidden) return { code: 'nodes.err.no_port', vars: { id: !po ? from.node : to.node, port: !po ? from.port : to.port } };
    if (from.node === to.node) return { code: 'nodes.err.cycle', vars: {} };
    if (!typeFits(po.type, pi.type)) return { code: 'nodes.err.type', vars: { from: po.type, to: pi.type } };
    let u;
    try { u = this.units()[key(from)] ?? ''; } catch { u = po.unit || ''; }
    const numeric = (t) => t === 'number' || t === 'point' || t === 'vector';
    if (numeric(po.type) && numeric(pi.type) && !unitFits(u, pi.unit)) return { code: 'nodes.err.unit', vars: { from: u, to: pi.unit } };
    if (this.reaches(to.node, from.node)) return { code: 'nodes.err.cycle', vars: {} };
    if (pi.unit === '*' || td.unit) {   // would the units this node now sees still agree?
      const keep = this.wires;
      this.wires = keep.filter((w) => pi.multi || !(w.to.node === to.node && w.to.port === to.port)).concat([{ from, to }]);
      let clash = false;
      try { clash = this.units()[to.node + '.' + td.outs[0].name] === undefined; } catch { clash = true; } finally { this.wires = keep; }
      if (clash) return { code: 'nodes.err.units', vars: { a: u || '', b: '' } };
    }
    if (zoneCheck && this.nodes.some((n) => n.type === 'repeat_start')) {   // only what THIS wire adds: an older half-built branch does not block
      const name = (f) => f.code + ' ' + key(f.wire.from) + '>' + key(f.wire.to);
      const had = new Set(this.zoneFaults().map(name)), keep = this.wires;
      this.wires = keep.filter((w) => pi.multi || !(w.to.node === to.node && w.to.port === to.port)).concat([{ from, to }]);
      let f;
      try { f = this.zoneFaults().find((x) => !had.has(name(x))); } finally { this.wires = keep; }
      if (f) return { code: f.code, vars: f.vars };
    }
    if (this.wires.length >= CAPS.wires) return { code: 'nodes.err.too_many', vars: { max: CAPS.wires } };
    return null;
  }
  /** Does a wire path lead from node `a` to node `b`? */
  reaches(a, b) {
    const seen = new Set(), stack = [a], pairs = this.pairEdges();   // a zone's end always follows its start
    while (stack.length) {
      const x = stack.pop();
      if (x === b) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const w of this.wires) if (w.from.node === x) stack.push(w.to.node);
      for (const [s, e] of pairs) if (s === x) stack.push(e);
    }
    return false;
  }
  connect(from, to, opts) {
    const bad = this.canConnect(from, to, opts);
    if (bad) fail(bad.code, bad.vars);
    const pi = portIn(this.def(to.node), to.port);
    if (!pi.multi) this.wires = this.wires.filter((w) => !(w.to.node === to.node && w.to.port === to.port));
    else if (this.wires.some((w) => key(w.from) === key(from) && key(w.to) === key(to))) return;
    this.wires.push({ from: { node: from.node, port: from.port }, to: { node: to.node, port: to.port } });
  }
  /** Remove the wire(s) into an input; `from` narrows it to one source (for multi inputs). */
  disconnect(to, from = null) {
    const n = this.wires.length;
    this.wires = this.wires.filter((w) => !(w.to.node === to.node && w.to.port === to.port && (!from || key(w.from) === key(from))));
    return this.wires.length !== n;
  }
  wiresInto(id, port) { return this.wires.filter((w) => w.to.node === id && w.to.port === port); }

  // ---- order and units ------------------------------------------------------------------------------------------------------
  /** Topological order; among nodes that could go in any order, the one added first goes first. A zone's nodes stay together, start first. */
  order() {
    const ids = this.nodes.map((n) => n.id), idx = new Map(ids.map((id, k) => [id, k]));
    const edges = this.wires.map((w) => [w.from.node, w.to.node]).concat(this.pairEdges());
    const flat = sortIds(ids, edges, idx);
    if (flat.length !== ids.length) fail('nodes.err.cycle');
    if (!this.nodes.some((n) => n.type === 'repeat_start')) return flat;
    const unit = new Map(), blocks = new Map();
    for (const z of this.zones().pairs) {
      const inside = new Set(z.members), block = [z.start, ...flat.filter((id) => inside.has(id)), z.end];
      blocks.set(z.start, block);
      for (const id of block) unit.set(id, z.start);
    }
    const of = (id) => unit.get(id) ?? id;
    const heads = ids.filter((id) => of(id) === id);
    const sorted = sortIds(heads, edges.map(([a, b]) => [of(a), of(b)]).filter(([a, b]) => a !== b), idx);
    if (sorted.length !== heads.length) return flat;
    return sorted.flatMap((id) => blocks.get(id) || [id]);
  }
  /** The unit each output carries ('length', 'angle' or ''), by wires; a node whose units clash is left out of the map. */
  units() {
    const map = {};
    for (const id of this.order()) {
      const def = this.def(id);
      if (def.zone) {   // a carried value keeps the unit of what feeds it
        const at = (node, port) => { const w = this.wiresInto(node, port)[0]; return w ? (map[key(w.from)] ?? '') : null; };
        for (const k of SLOTS) {
          const start = def.zone === 'end' ? this.node(id).params.start : id;
          const u = at(id, 'value' + k) ?? (def.zone === 'end' && start ? map[start + '.value' + k] : null) ?? '';
          map[id + '.value' + k] = u;
          if (def.zone === 'end') map[id + '.all' + k] = u;
        }
        map[id + (def.zone === 'end' ? '.passes' : '.pass')] = '';
        continue;
      }
      const ins = def.ins.map((p) => { const ws = this.wiresInto(id, p.name); return ws.length ? (map[key(ws[0].from)] ?? '') : (p.unit === '*' ? '' : p.unit); });
      let u = '';
      try { u = resolveUnit(def.unit, ins); } catch { u = null; }
      if (u === null) continue;
      for (const o of def.outs) map[id + '.' + o.name] = def.unit === '' || def.unit === undefined ? (o.unit || '') : u;
    }
    return map;
  }

  /** Lay the nodes out in columns by depth (a quick tidy; the person's own positions are kept by `move`). */
  layout({ dx = 230, dy = 150 } = {}) {
    const depth = new Map(), pairs = this.pairEdges();
    for (const id of this.order()) depth.set(id, Math.max(-1, ...this.wires.filter((w) => w.to.node === id).map((w) => depth.get(w.from.node)), ...pairs.filter((p) => p[1] === id).map((p) => depth.get(p[0]))) + 1);
    const rows = new Map();
    for (const n of this.nodes) { const d = depth.get(n.id), r = rows.get(d) || 0; rows.set(d, r + 1); n.pos = [d * dx, r * dy]; }
  }

  // ---- file -----------------------------------------------------------------------------------------------------------------
  /** Wires by target node (creation order), then target port (declaration order); a multi input keeps its wires' order. */
  sortedWires() {
    const ni = new Map(this.nodes.map((n, k) => [n.id, k]));
    const pi = (w) => BY_ID[this.node(w.to.node).type].ins.findIndex((p) => p.name === w.to.port);
    return this.wires.map((w, k) => ({ w, k })).sort((a, b) => ni.get(a.w.to.node) - ni.get(b.w.to.node) || pi(a.w) - pi(b.w) || a.k - b.k).map((x) => x.w);
  }
  toJSON() {
    return {
      format: FORMAT, version: VERSION,
      nodes: this.nodes.map((n) => ({ id: n.id, type: n.type, params: sortedParams(n.params), pos: n.pos.map((x) => +x.toFixed(2)), show: n.show || undefined })),
      wires: this.sortedWires().map((w) => ({ from: [w.from.node, w.from.port], to: [w.to.node, w.to.port] })),
    };
  }
  /** Read a graph from a file's data (untrusted): whatever is wrong is left out and listed in `dropped`, never thrown. */
  static fromJSON(raw) {
    const g = new Graph();
    if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) { if (raw) g.dropped.push({ code: 'nodes.err.format' }); return g; }
    for (const n of Array.isArray(raw.nodes) ? raw.nodes : []) {
      try {
        if (!n || typeof n.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(n.id)) throw new NodeError('nodes.err.no_node');
        g.add(String(n.type), { id: n.id, params: n.params && typeof n.params === 'object' ? n.params : {}, pos: Array.isArray(n.pos) ? n.pos : null, show: n.show });
      } catch (e) { g.dropped.push({ code: e.code || 'nodes.err.bad', vars: e.vars || {}, id: n && n.id }); }
    }
    for (const w of Array.isArray(raw.wires) ? raw.wires : []) {
      try { g.connect({ node: String(w.from[0]), port: String(w.from[1]) }, { node: String(w.to[0]), port: String(w.to[1]) }, { zoneCheck: false }); }
      catch (e) { g.dropped.push({ code: e.code || 'nodes.err.bad', vars: e.vars || {}, wire: w }); }
    }
    for (const f of g.dropNested()) g.dropped.push({ code: f.code, vars: f.vars });
    return g;
  }
  clone() { return Graph.fromJSON(JSON.parse(JSON.stringify(this.toJSON()))); }
  /** A copy for a solve in progress: a setting is replaced, never changed in place, so shallow copies are enough. */
  snapshot() {
    const g = new Graph();
    g.nodes = this.nodes.map((n) => ({ ...n, params: { ...n.params } })); g.wires = [...this.wires]; g.next = this.next;
    return g;
  }
}

/** Kahn's sort of `ids` over `edges`, ties by `idx`; shorter than `ids` when there is a loop. */
function sortIds(ids, edges, idx) {
  const indeg = new Map(ids.map((id) => [id, 0])), next = new Map(ids.map((id) => [id, []]));
  for (const [a, b] of edges) { indeg.set(b, indeg.get(b) + 1); next.get(a).push(b); }
  const ready = ids.filter((id) => indeg.get(id) === 0), out = [];
  while (ready.length) {
    ready.sort((a, b) => idx.get(a) - idx.get(b));
    const id = ready.shift();
    out.push(id);
    for (const b of next.get(id)) { const d = indeg.get(b) - 1; indeg.set(b, d); if (d === 0) ready.push(b); }
  }
  return out;
}

function sortedParams(p) { const o = {}; for (const k of Object.keys(p).sort()) o[k] = p[k]; return o; }

/** Keep a typed-in setting in a form that is saved and compared: numbers, yes/no, text, [x, y, z]. */
function literal(port, v) {
  if (port.type === 'point' || port.type === 'vector') {
    const a = Array.isArray(v) || ArrayBuffer.isView(v) ? [...v] : null;
    if (!a || a.length !== 3 || a.some((x) => !Number.isFinite(+x))) fail('nodes.err.bad_value', { port: port.name });
    return a.map(Number);
  }
  if (port.type === 'number') { const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; if (typeof x !== 'number' || !Number.isFinite(x)) fail('nodes.err.bad_value', { port: port.name }); return x; }
  if (port.type === 'bool') return !!v;
  if (port.type === 'text') return String(v).slice(0, CAPS.text);
  return v;
}

const defaultOf = (p) => (p.def instanceof Float64Array ? [...p.def] : p.def);

/** The value a port starts with, as a run-time value (a point's [x, y, z] becomes a Float64Array). */
function literalValue(p, v) { return (p.type === 'point' || p.type === 'vector') && Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? Float64Array.from(v) : v; }

/** A node whose last run took longer than this is worth sending to a worker (milliseconds). */
export const HEAVY_MS = 30;
const now = () => globalThis.performance.now();
/** Run a generator to its end at once. */
function drain(it) { let s; while (!(s = it.next()).done); return s.value; }

export class Evaluator {
  constructor(graph) { this.g = graph; this.cache = new Map(); this.zoneCache = new Map(); this.clock = 0; this.stats = { run: 0, reused: 0 }; this.times = new Map(); this.lastSolve = null; }

  run() {
    const ctx = this.prepare(this.g);
    if (ctx.result) return ctx.result;
    for (const u of ctx.units) {
      const p = this.plan(ctx, u);
      if (p.job) p.commit(drain(computeJob(p.job)));
    }
    return this.collect(ctx);
  }

  /**
   * The same result as run(), without holding the screen. → the result, or a Promise of it (null when stopped).
   *   signal      an AbortSignal; a solve in progress resolves to null soon after it aborts (the caller also calls pool.stop())
   *   onProgress  ({ done, total, pass?, of? }) each time the screen gets a turn
   *   pool        pool.js Pool: slow nodes go to its workers (leave out, or a pool of size 0 or 1 = one core)
   *   first       milliseconds worked before the screen gets its first turn; slice = between later turns
   */
  solve({ signal = null, onProgress = null, pool = null, first = 40, slice = 12 } = {}) {
    const ctx = this.prepare(this.g.snapshot()), stats = this.stats;
    if (ctx.result) return ctx.result;
    const side = pool && pool.size > 1 && !pool.broken ? pool : null;
    const info = this.lastSolve = { cores: side ? side.size : 1, sent: 0, ms: 0, kept: 0 };
    const began = now(), it = this.schedule(ctx, side);
    const total = ctx.g.nodes.length;
    const finish = () => { info.ms = now() - began; this.stats = stats; return this.collect(ctx); };
    let step, at = now();
    while (!(step = it.next()).done) {
      if (step.value?.wait || now() - at >= first) break;
    }
    if (step.done) return finish();
    return (async () => {
      for (;;) {
        onProgress?.({ total, ...ctx.progress });
        if (step.value?.wait) await Promise.race([step.value.wait, aborted(signal)]);
        else await turn();
        if (signal?.aborted) return null;
        at = now();
        while (!(step = it.next()).done) {
          if (step.value?.wait || now() - at >= slice) break;
        }
        if (step.done) return finish();
      }
    })();
  }

  /** The graph's units (a node, or a whole Repeat zone) in order, each with the units it waits for. */
  prepare(g) {
    const values = {}, errors = {}, ver = {}, zones = {};
    this.stats = { run: 0, reused: 0 };
    let order;
    try { order = g.order(); } catch (e) { return { result: { values, errors: { '': { code: e.code, vars: e.vars || {} } }, shown: [], order: [], zones } }; }
    const alive = new Set(g.nodes.map((n) => n.id));
    for (const m of [this.cache, this.zoneCache, this.times]) for (const id of [...m.keys()]) if (!alive.has(id)) m.delete(id);
    const { pairs, bad } = g.zones(), head = new Map(pairs.map((z) => [z.start, z])), taken = new Set(), inside = new Map();
    for (const z of pairs) for (const id of [z.start, ...z.members]) inside.set(id, z.start);
    const units = [], unitOf = new Map();
    for (const id of order) {
      if (taken.has(id)) continue;
      const zone = head.get(id);
      let u;
      if (zone) {
        const members = new Set(zone.members);
        u = { key: zone.end, zone, ids: [zone.start, ...order.filter((x) => members.has(x)), zone.end] };
      } else u = { key: id, zone: null, ids: [id] };
      for (const x of u.ids) { taken.add(x); unitOf.set(x, u); }
      units.push(u);
    }
    for (const u of units) u.deps = new Set();
    for (const w of g.wires) {
      const a = unitOf.get(w.from.node), b = unitOf.get(w.to.node);
      if (a && b && a !== b) b.deps.add(a);
    }
    return { g, order, units, values, errors, ver, zones, bad, inside, progress: { done: 0 } };
  }

  /** What one unit needs: nothing (a fault, or reused from before; already written into `ctx`), or { job, commit(result) }. */
  plan(ctx, u) {
    if (u.zone) return this.planZone(ctx, u);
    const { g, values, errors, ver, bad, inside } = ctx, id = u.ids[0], done = { job: null };
    const node = g.node(id), def = BY_ID[node.type];
    const leak = g.wires.find((w) => w.to.node === id && inside.has(w.from.node));
    const fault = bad.get(id) ? { code: bad.get(id), vars: {} } : leak ? { code: 'nodes.err.zone_open', vars: { id: inside.get(leak.from.node) } } : null;
    if (fault) { errors[id] = fault; this.cache.delete(id); ver[id] = ++this.clock; return done; }
    const into = {};   // port → [{ value, from }]
    let upstream = null;
    for (const p of def.ins) {
      const ws = g.wiresInto(id, p.name);
      into[p.name] = ws;
      for (const w of ws) if (errors[w.from.node] || !values[w.from.node]) upstream = upstream || w.from.node;
    }
    if (upstream) { errors[id] = { code: 'nodes.err.upstream', vars: { id: upstream }, upstream: true }; this.cache.delete(id); ver[id] = ++this.clock; return done; }
    const sig = JSON.stringify([node.type, def.ins.map((p) => into[p.name].length ? into[p.name].map((w) => [w.from.node, w.from.port, ver[w.from.node]]) : node.params[p.name] ?? null)]);
    const hit = this.cache.get(id);
    if (hit && hit.sig === sig) {
      this.stats.reused++; ver[id] = hit.version;
      if (hit.err) errors[id] = hit.err; else values[id] = hit.outs;
      return done;
    }
    const feeds = {};
    for (const ws of Object.values(into)) for (const w of ws) feeds[w.from.node] = values[w.from.node];
    return {
      job: { node, into, values: feeds },
      commit: ({ outs, err }) => {
        this.stats.run++;
        const version = ++this.clock;
        this.cache.set(id, { sig, version, outs, err });
        ver[id] = version;
        if (err) errors[id] = err; else values[id] = outs;
      },
    };
  }

  /** One Repeat zone: all of it is reused when nothing feeding it changed, else all of it runs, pass after pass. */
  planZone(ctx, u) {
    const { g, values, errors, ver, zones } = ctx, zone = u.zone, block = u.ids;
    const own = new Set(block), into = new Map(), feeds = {}, done = { job: null };
    let upstream = null;
    for (const id of block) {
      const ins = {};
      for (const p of BY_ID[g.node(id).type].ins) {
        ins[p.name] = g.wiresInto(id, p.name);
        for (const w of ins[p.name]) {
          if (own.has(w.from.node)) continue;
          if (errors[w.from.node] || !values[w.from.node]) upstream = upstream || w.from.node; else feeds[w.from.node] = values[w.from.node];
        }
      }
      into.set(id, ins);
      this.cache.delete(id);
    }
    if (upstream) {
      this.zoneCache.delete(zone.end);
      for (const id of block) { errors[id] = { code: 'nodes.err.upstream', vars: { id: upstream }, upstream: true }; ver[id] = ++this.clock; }
      return done;
    }
    const sig = JSON.stringify(block.map((id) => {
      const n = g.node(id);
      return [id, n.type, sortedParams(n.params), Object.values(into.get(id)).map((ws) => ws.map((w) => [w.from.node, w.from.port, own.has(w.from.node) ? null : ver[w.from.node]]))];
    }));
    const write = (hit) => {
      for (const id of block) {
        ver[id] = hit.ver[id];
        if (hit.errors[id]) errors[id] = hit.errors[id];
        if (hit.values[id]) values[id] = hit.values[id]; else delete values[id];
      }
      if (hit.info) zones[zone.end] = hit.info;
    };
    const hit = this.zoneCache.get(zone.end);
    if (hit && hit.sig === sig) { this.stats.reused += block.length; write(hit); return done; }
    return {
      job: { zone: { start: zone.start, end: zone.end }, block, nodes: block.map((id) => g.node(id)), into, values: feeds },
      commit: (r) => {
        this.stats.run += block.length;
        const made = { sig, ...r, ver: Object.fromEntries(block.map((id) => [id, ++this.clock])) };
        this.zoneCache.set(zone.end, made);
        write(made);
      },
    };
  }

  /**
   * Work through the units, each after those it waits for. Yields undefined or progress between pieces of work and { wait: Promise } when
   * only the workers have something to do. Without a pool the units run strictly in order.
   */
  *schedule(ctx, pool) {
    const { units, progress } = ctx, started = new Set(), done = new Set(), landed = [];
    let flying = 0, wake = null;
    const settle = (u, p, r, ms) => { p.commit(r); this.times.set(u.key, ms); done.add(u); progress.done += u.ids.length; };
    const skip = (u) => { started.add(u); done.add(u); progress.done += u.ids.length; };
    function* here(self, u, p) {   // on this thread; only the time spent working counts, not the turns given to the screen
      const it = computeJob(p.job);
      let ms = 0, s;
      for (;;) {
        const a = now(); s = it.next(); ms += now() - a;
        if (s.done) break;
        if (s.value) { progress.pass = s.value.pass; progress.of = s.value.of; }
        yield;
      }
      progress.pass = progress.of = undefined;
      settle.call(self, u, p, s.value, ms);
    }
    while (done.size < units.length) {
      while (landed.length) {
        const [u, p, res] = landed.shift();
        flying--;
        if (res.fallback) { u.stay = true; started.delete(u); }   // the worker could not take it: it is worked out here
        else { settle(u, p, res.result, res.ms); this.lastSolve && this.lastSolve.sent++; }
      }
      if (done.size === units.length) break;
      let local = null, moved = false;
      for (const u of units) {
        if (done.has(u) || started.has(u)) continue;
        if (![...u.deps].every((d) => done.has(d))) { if (!pool) break; continue; }
        const p = u.planned || (u.planned = this.plan(ctx, u));
        if (!p.job) { skip(u); moved = true; continue; }
        if (pool && !u.stay && this.times.get(u.key) > HEAVY_MS) {
          if (!pool.takes(p.job)) { u.stay = true; if (this.lastSolve) this.lastSolve.kept++; }
          else {
            if (flying < pool.size) {
              flying++; started.add(u);
              // a worker's pass count wakes the wait too, so it reaches the line
              pool.run(p.job, (s) => { progress.pass = s.pass; progress.of = s.of; wake?.(); }).then((res) => { landed.push([u, p, res]); wake?.(); });
              moved = true;
            }
            continue;   // every worker is busy: wait for one, the screen's thread stays free
          }
        }
        if (!local) local = [u, p];
        if (!pool) break;
      }
      if (local) { started.add(local[0]); yield* here(this, local[0], local[1]); yield; continue; }
      if (moved || landed.length) continue;
      if (flying) { yield { wait: new Promise((res) => { wake = res; }) }; wake = null; continue; }
      // nothing is ready and nothing is out (zones that feed each other round): take the next one in order
      const u = units.find((x) => !done.has(x));
      const p = u.planned || (u.planned = this.plan(ctx, u));
      if (!p.job) skip(u); else { started.add(u); yield* here(this, u, p); }
    }
  }

  /** The result, with every map filled in graph order whatever order the work finished in. */
  collect(ctx) {
    const { g, order } = ctx, values = {}, errors = {}, zones = {};
    for (const id of order) {
      if (ctx.values[id]) values[id] = ctx.values[id];
      if (ctx.errors[id]) errors[id] = ctx.errors[id];
      if (ctx.zones[id]) zones[id] = ctx.zones[id];
    }
    const shown = [];
    for (const id of order) {
      const n = g.node(id);
      if (!n.show || !values[id]) continue;
      for (const o of BY_ID[n.type].outs) {
        if (values[id][o.name] === undefined || (BY_ID[n.type].zone === 'end' && drawnTwice(g, id, values[id], o.name))) continue;
        shown.push({ id, port: o.name, value: values[id][o.name] });
      }
    }
    return { values, errors, shown, order, zones };
  }
}

/**
 * The work of one unit, from plain data only (the same here and in a worker.js). A generator: it yields between list items and zone passes
 * ({ pass, of } in a zone) and returns { outs, err } for a node, { values, errors, info } for a zone.
 */
export function* computeJob(job) {
  if (job.zone) {
    const nodes = new Map(job.nodes.map((n) => [n.id, n]));
    return yield* loopZone({ node: (id) => nodes.get(id) || null }, job.zone, job.block, job.into, job.values);
  }
  try { return { outs: yield* evalSteps(BY_ID[job.node.type], job.node, job.into, job.values), err: null }; } catch (e) { return { outs: null, err: toErr(e) }; }
}

/** A turn for the screen: a message task, which a browser runs after input and painting it is due (timers would wait 4 ms or more). */
let port = null;
const waiting = [];
function turn() {
  if (typeof window === 'undefined' || typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  if (!port) { const c = new MessageChannel(); c.port1.onmessage = () => waiting.shift()?.(); port = c.port2; }
  return new Promise((r) => { waiting.push(r); port.postMessage(0); });
}
const aborted = (signal) => new Promise((r) => { if (signal?.aborted) r(); else signal?.addEventListener('abort', r, { once: true }); });

/** The value on one input of a zone node: its wire, its typed setting, its default; undefined for a carried slot with nothing. */
function input(g, id, name, ins, values) {
  const node = g.node(id), p = portIn(BY_ID[node.type], name), w = ins[name][0];
  if (w) { const v = values[w.from.node]?.[w.from.port]; if (v === undefined) fail('nodes.err.missing', { port: name }); return v; }
  if (node.params[name] !== undefined) return literalValue(p, node.params[name]);
  return p.def === null ? undefined : p.def;
}
const size = (v) => (Array.isArray(v) ? v.reduce((s, x) => s + size(x), 0) : v === undefined ? 0 : 1);
/** How far a carried value moved in one pass: numbers by difference, points by distance, lists by their largest; null = not measurable. */
function moved(a, b) {
  const ta = typeOf(a), tb = typeOf(b);
  if (ta === 'number' && tb === 'number') return Math.abs(b - a);
  if (ta === 'point' && tb === 'point') return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (ta === 'list' && tb === 'list') {
    if (a.length !== b.length) return Infinity;
    let m = null;
    for (let k = 0; k < a.length; k++) { const d = moved(a[k], b[k]); if (d !== null) m = m === null ? d : Math.max(m, d); }
    return m;
  }
  const measurable = (t) => t === 'number' || t === 'point' || t === 'list';
  return measurable(tb) ? Infinity : null;   // nothing (or another kind) before: it has not settled
}

/** Run a zone's passes. → { values, errors, info } for the block's nodes. */
function* loopZone(g, zone, block, into, values) {
  const out = {}, errors = {}, { start, end } = zone, inner = block.slice(1, -1);
  const scope = { ...values };
  const stopAt = (id, e) => {   // the node that failed says why; what follows it in the zone waits
    errors[id] = toErr(e);
    for (const x of block.slice(block.indexOf(id) + 1)) errors[x] = { code: 'nodes.err.upstream', vars: { id }, upstream: true };
    for (const x of block.slice(block.indexOf(id))) delete out[x];
    return { values: out, errors, info: null };
  };
  let count, carry;
  try {
    count = input(g, start, 'count', into.get(start), values);
    if (!Number.isInteger(count) || count < 0 || count > CAPS.passes) fail('nodes.err.count', { max: CAPS.passes });
    carry = SLOTS.map((k) => input(g, start, 'value' + k, into.get(start), values));
  } catch (e) { return stopAt(start, e); }
  const endNode = g.node(end);
  const back = SLOTS.map((k) => into.get(end)['value' + k].length > 0 || endNode.params['value' + k] !== undefined);
  const all = SLOTS.map(() => []);
  const limit = Math.min(count, Math.max(1, Math.floor(CAPS.zoneRuns / Math.max(1, inner.length))));
  let passes = 0, stop = 'count', change = null, tolerance = 0, collected = 0, made = 0;
  const startOuts = (pass) => ({ ...Object.fromEntries(SLOTS.flatMap((k, s) => (carry[s] === undefined ? [] : [['value' + k, carry[s]]]))), pass });
  out[start] = startOuts(0);
  for (let pass = 1; pass <= limit; pass++) {
    scope[start] = out[start] = startOuts(pass);
    yield { pass, of: limit };
    for (const id of inner) {
      const node = g.node(id);
      try { scope[id] = out[id] = yield* evalSteps(BY_ID[node.type], node, into.get(id), scope); } catch (e) { const r = stopAt(id, e); r.errors[id] = { ...r.errors[id], pass }; return r; }
      made += Object.values(out[id]).reduce((s, v) => s + size(v), 0);
    }
    let next;
    try {
      next = SLOTS.map((k, s) => (back[s] ? input(g, end, 'value' + k, into.get(end), scope) : carry[s]));
      tolerance = input(g, end, 'tolerance', into.get(end), scope);
      if (typeof tolerance !== 'number' || !(tolerance >= 0)) fail('nodes.err.zone_tolerance');
    } catch (e) { return stopAt(end, e); }
    const n = next.reduce((s, v) => s + size(v), 0);
    if (collected + n > CAPS.list) { stop = 'cap'; break; }
    collected += n;
    change = null;
    for (let s = 0; s < SLOTS.length; s++) {
      if (!back[s]) continue;
      const d = moved(carry[s], next[s]);
      if (d !== null) change = change === null ? d : Math.max(change, d);
    }
    for (let s = 0; s < SLOTS.length; s++) if (next[s] !== undefined) all[s].push(next[s]);
    carry = next;
    passes = pass;
    if (tolerance > 0 && change !== null && change < tolerance) { stop = 'tolerance'; break; }
    if (made > CAPS.zoneItems && pass < count) { stop = 'cap'; break; }
  }
  if (stop === 'count' && passes < count) stop = 'cap';
  const result = { passes };
  SLOTS.forEach((k, s) => { if (carry[s] !== undefined || back[s]) { if (carry[s] !== undefined) result['value' + k] = carry[s]; result['all' + k] = all[s]; } });
  out[end] = result;
  return { values: out, errors, info: { start, members: inner, passes, stop, tolerance, change } };
}

/** A Repeat end's eye draws each thing once (and Bake makes it once): a value fed back draws its list of passes, which ends in the last
 *  value; a value only carried through draws once, not once per pass. */
function drawnTwice(g, id, v, port) {
  const m = /^(value|all)(\d)$/.exec(port);
  if (!m) return false;
  const fedBack = g.wiresInto(id, 'value' + m[2]).length > 0 && v['all' + m[2]]?.length > 0;
  return m[1] === 'value' ? fedBack : !fedBack;
}

function toErr(e) {
  if (e instanceof NodeError) return { code: e.code, vars: e.vars };
  if (e && typeof e.code === 'string' && e.code.startsWith('nurbs.')) return { code: e.code, vars: e.vars || {} };   // cc-nurbs words its own errors
  return { code: 'nodes.err.failed', vars: { message: String(e && e.message || e) } };
}

const evalNode = (def, node, into, values) => drain(evalSteps(def, node, into, values));
function* evalSteps(def, node, into, values) {
  const a = {}, lists = [];
  for (const p of def.ins) {
    const ws = into[p.name];
    let v;
    if (ws.length) {
      const parts = ws.map((w) => values[w.from.node][w.from.port]);
      if (parts.includes(undefined)) fail('nodes.err.missing', { port: p.name });   // a carried slot that holds nothing
      if (p.multi) v = parts.flatMap((x) => (Array.isArray(x) ? x : [x]));
      else v = parts[0];
    } else if (node.params[p.name] !== undefined) v = literalValue(p, node.params[p.name]);
    else if (p.multi) v = [];
    else if (p.def !== null && p.def !== undefined) v = literalValue(p, defaultOf(p));
    else fail('nodes.err.missing', { port: p.name });
    if (p.list && !Array.isArray(v)) v = [v];
    if (p.multi && !ws.length) v = v.flatMap((x) => (Array.isArray(x) ? x : [x]));   // {a, b} in a script joins like several wires
    if (p.list) { for (const x of v) checkType(p, x); }
    else if (Array.isArray(v)) { for (const x of flat(v)) checkType(p, x); lists.push(p.name); }
    else checkType(p, v);
    a[p.name] = v;
  }
  if (!lists.length) return pack(def, def.run(a, { N }));
  const lens = lists.map((k) => a[k].length), n = Math.max(...lens);
  if (n > CAPS.list) fail('nodes.err.count', { max: CAPS.list });
  if (lens.includes(0)) return Object.fromEntries(def.outs.map((o) => [o.name, []]));
  const outs = Object.fromEntries(def.outs.map((o) => [o.name, []]));
  for (let k = 0; k < n; k++) {
    if (k) yield;
    const b = { ...a };
    for (const name of lists) b[name] = a[name][Math.min(k, a[name].length - 1)];
    const r = pack(def, def.run(b, { N }));
    for (const o of def.outs) outs[o.name].push(r[o.name]);
  }
  return outs;
}
function flat(v) { return v.flatMap((x) => (Array.isArray(x) ? flat(x) : [x])); }
function checkType(p, x) {
  if (!valueFits(x, p.type)) fail('nodes.err.value_type', { port: p.name, want: p.type, got: typeOf(x) });
}
function pack(def, r) {
  if (def.outs.length === 1) {
    const o = def.outs[0];
    if (o.list && !Array.isArray(r)) fail('nodes.err.failed', { message: 'list expected' });
    return { [o.name]: r };
  }
  return r;
}



/** Run one node on plain arguments (by port name): what a CraftScript call `nd_<id>(…)` does. Lists broadcast exactly as in a graph. */
export function callNode(type, args) {
  const def = BY_ID[type];
  if (!def) fail('nodes.err.unknown_type', { type });
  const into = Object.fromEntries(def.ins.map((p) => [p.name, []]));
  return evalNode(def, { id: '_', type, params: args }, into, {});
}
