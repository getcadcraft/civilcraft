/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nodes is a standalone library; its errors are codes (the app words them, see words.js). */
/**
 * script.js — cc-nodes (0.8 round 3, nodes_PART_3; DC.54): a node graph and a CraftScript are the same thing written two ways.
 *
 *   toScript(graph) → text      one statement per node, in evaluation order:   n3 = nd_circle(n1, 10, [0 0 1]);
 *   fromScript(text) → Graph    reads that same text back (the subset toScript writes: calls of nd_<node>, names, numbers, 'text',
 *                               true/false, [x y z], {a, b}); a node's place is kept in a `% at n3 120 40` comment, `% show n3` shows it
 *   register(registerBuiltin, H)  makes every node the CraftScript builtin `nd_<id>` (H = the host runtime's value helpers, see below)
 * A Repeat zone (MW.128) is written as a counted loop. Its two nodes are `% zone <statement>` comments (read back by fromScript, skipped by
 * CraftScript) and the loop's own lines end in `% loop` (run by CraftScript, skipped by fromScript).
 * A node with several outputs is written `[n2_x, n2_y, n2_z] = nd_xyz(n1);` (names are <id>_<port>). Geometry crosses into script as
 * struct(kind, json): scripts pass it between nd_ calls, they do not edit it.
 */
import { BY_ID } from './library.js';
import { Graph, callNode, CAPS } from './graph.js';
import { NodeError, fail, typeOf, vec } from './types.js';

export const PREFIX = 'nd_';
const num = (x) => (Object.is(x, -0) ? '0' : String(+x));

function lit(p, v) {
  const t = typeOf(v);
  if (t === 'number') return num(v);
  if (t === 'bool') return v ? 'true' : 'false';
  if (t === 'text') return "'" + v.replace(/'/g, "''") + "'";
  if (Array.isArray(v) && (p.type === 'point' || p.type === 'vector') && v.length === 3) return '[' + v.map(num).join(' ') + ']';
  if (v === null || v === undefined) return '[]';
  return '[]';
}

const refName = (graph, w) => (BY_ID[graph.node(w.from.node).type].outs.length === 1 ? w.from.node : w.from.node + '_' + w.from.port);

/** What an input reads in a script: the wired name(s), the typed setting, else the default. */
function argText(graph, id, p) {
  const n = graph.node(id), ws = graph.wiresInto(id, p.name);
  if (ws.length) return p.multi || ws.length > 1 ? '{' + ws.map((w) => refName(graph, w)).join(', ') + '}' : refName(graph, ws[0]);
  if (n.params[p.name] !== undefined) return lit(p, n.params[p.name]);
  if (p.multi) return '{}';
  return lit(p, p.def instanceof Float64Array ? [...p.def] : p.def);
}
function statement(graph, id) {
  const n = graph.node(id), def = BY_ID[n.type];
  // trailing arguments equal to their defaults are written anyway: a line says everything it does
  const args = def.ins.map((p) => argText(graph, id, p));
  const lhs = def.outs.length === 1 ? id : '[' + def.outs.map((o) => id + '_' + o.name).join(', ') + ']';
  return `${lhs} = ${PREFIX}${n.type}(${args.join(', ')});`;
}

/** A zone as a counted loop: the next values are all worked out before any is fed back, as the graph does. */
function zoneLines(graph, z) {
  const { start, end, members } = z, out = [], loop = (s) => out.push(s + ' % loop');
  const inPort = (id, name) => BY_ID[graph.node(id).type].ins.find((p) => p.name === name);
  const has = (id, name) => graph.wiresInto(id, name).length > 0 || graph.node(id).params[name] !== undefined;
  const slots = [1, 2, 3, 4].map((k) => ({ k, init: has(start, 'value' + k), back: has(end, 'value' + k) })).filter((s) => s.init || s.back);
  const members_ = graph.order().filter((id) => members.includes(id));
  out.push('% zone ' + statement(graph, start));
  for (const s of slots) if (s.init) loop(`${start}_value${s.k} = ${argText(graph, start, inPort(start, 'value' + s.k))};`);
  for (const s of slots) loop(`${end}_all${s.k} = {};`);
  loop(`${end}_passes = 0;`);
  const limit = Math.max(1, Math.floor(CAPS.zoneRuns / Math.max(1, members.length)));
  loop(`for ${start}_pass = 1:min(${argText(graph, start, inPort(start, 'count'))}, ${limit})`);
  for (const id of members_) out.push('  ' + statement(graph, id));
  for (const s of slots) loop(`  ${end}_value${s.k} = ${s.back ? argText(graph, end, inPort(end, 'value' + s.k)) : start + '_value' + s.k};`);
  for (const s of slots) loop(`  ${end}_all${s.k}{end+1} = ${end}_value${s.k};`);
  const measured = slots.filter((s) => s.back), tol = has(end, 'tolerance') && measured.length;
  if (tol) {
    // a slot with nothing before the first pass has not settled, so the test starts with the second
    const first = measured.some((s) => !s.init);
    const call = `${end}_change = ${PREFIX}repeat_change(${measured.map((s) => `${start}_value${s.k}, ${end}_value${s.k}`).join(', ')});`;
    loop(first ? `  ${end}_change = Inf; if ${start}_pass > 1, ${call} end` : '  ' + call);
  }
  for (const s of slots) loop(`  ${start}_value${s.k} = ${end}_value${s.k};`);
  loop(`  ${end}_passes = ${start}_pass;`);
  if (tol) { const t = argText(graph, end, inPort(end, 'tolerance')); loop(`  if ${t} > 0 && ${end}_change < ${t}, break; end`); }
  loop('end');
  for (const s of slots) if (s.init) loop(`${end}_value${s.k} = ${start}_value${s.k};`);
  out.push('% zone ' + statement(graph, end));
  return out;
}

export function toScript(graph) {
  const out = [], { pairs } = graph.zones(), heads = new Map(pairs.map((z) => [z.start, z])), done = new Set();
  for (const id of graph.order()) {
    if (done.has(id)) continue;
    const z = heads.get(id);
    if (z) { out.push(...zoneLines(graph, z)); for (const x of [z.start, ...z.members, z.end]) done.add(x); continue; }
    out.push((BY_ID[graph.node(id).type].zone ? '% zone ' : '') + statement(graph, id));
  }
  const extra = [];
  for (const n of graph.nodes) {
    extra.push(`% at ${n.id} ${Math.round(n.pos[0])} ${Math.round(n.pos[1])}`);
    if (n.show) extra.push(`% show ${n.id}`);
  }
  return out.join('\n') + (out.length ? '\n' : '') + extra.join('\n') + (extra.length ? '\n' : '');
}

const sameAsDefault = (p, v) => { const d = p.def instanceof Float64Array ? [...p.def] : p.def; return JSON.stringify(d) === JSON.stringify(v) || (p.multi && Array.isArray(v) && !v.length); };

// ---- reading it back --------------------------------------------------------------------------------------------------------
function tokens(src, line) {
  const t = [];
  let k = 0;
  const bad = (m) => fail('nodes.err.script', { line, message: m });
  while (k < src.length) {
    const c = src[k];
    if (/\s/.test(c)) { k++; continue; }
    if (c === "'") {
      let s = ''; k++;
      for (;;) {
        if (k >= src.length) bad('text is not closed');
        if (src[k] === "'") { if (src[k + 1] === "'") { s += "'"; k += 2; continue; } k++; break; }
        s += src[k++];
      }
      t.push({ k: 'str', v: s }); continue;
    }
    const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(src.slice(k));
    if (m && (c !== '-' || !t.length || t[t.length - 1].k === 'p' || t[t.length - 1].k === 'op') && !(t.length && t[t.length - 1].k === 'num' && c === '-')) { t.push({ k: 'num', v: +m[1] }); k += m[1].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(k));
    if (id) { t.push({ k: 'id', v: id[0] }); k += id[0].length; continue; }
    if ('()[]{},=;'.includes(c)) { t.push({ k: 'p', v: c }); k++; continue; }
    bad("I do not understand '" + c + "'");
  }
  return t;
}

/** Read a script written by toScript into a graph. Throws NodeError('nodes.err.script', { line, message }) at the first line it cannot read. */
export function fromScript(text) {
  const g = new Graph(), names = new Map(), at = new Map(), show = new Set();
  const lines = String(text).split(/\r?\n/);
  const pending = [];
  lines.forEach((raw, li) => {
    const line = li + 1;
    let s = raw.trim();
    if (!s || /%\s*loop$/.test(s)) return;
    const z = /^%\s*zone\s+(.*)$/.exec(s);
    if (z) s = z[1];
    if (s[0] === '%') {
      const a = /^%\s*at\s+(\S+)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/.exec(s), b = /^%\s*show\s+(\S+)/.exec(s);
      if (a) at.set(a[1], [+a[2], +a[3]]); else if (b) show.add(b[1]);
      return;
    }
    const t = tokens(s.replace(/;\s*$/, ''), line), bad = (m) => fail('nodes.err.script', { line, message: m });
    let k = 0;
    const peek = () => t[k], eat = (v) => { const x = t[k]; if (!x || x.v !== v || x.k !== 'p') bad("expected '" + v + "'"); k++; };
    const lhs = [];
    if (peek() && peek().v === '[' && peek().k === 'p') { k++; while (peek() && peek().k === 'id') { lhs.push(t[k++].v); if (peek() && peek().v === ',') k++; } eat(']'); }
    else if (peek() && peek().k === 'id') lhs.push(t[k++].v); else bad('a statement starts with a name');
    eat('=');
    const fn = peek();
    if (!fn || fn.k !== 'id' || !fn.v.startsWith(PREFIX)) bad('only calls of ' + PREFIX + '<node> can be read back');
    k++;
    const type = fn.v.slice(PREFIX.length), def = BY_ID[type];
    if (!def) bad('there is no node ' + type);
    eat('(');
    const args = [];
    const value = () => {
      const x = peek();
      if (!x) bad('an argument is missing');
      if (x.k === 'num') { k++; return { v: x.v }; }
      if (x.k === 'str') { k++; return { v: x.v }; }
      if (x.k === 'id') {
        k++;
        if (x.v === 'true' || x.v === 'false') return { v: x.v === 'true' };
        return { ref: [x.v] };
      }
      if (x.v === '[') {
        k++; const vals = [];
        while (peek() && peek().k === 'num') { vals.push(t[k++].v); if (peek() && peek().v === ',') k++; }
        eat(']'); return { v: vals };
      }
      if (x.v === '{') {
        k++; const refs = [];
        while (peek() && peek().k === 'id') { refs.push(t[k++].v); if (peek() && peek().v === ',') k++; }
        eat('}'); return { ref: refs, many: true };
      }
      return bad("I do not understand '" + x.v + "'");
    };
    while (peek() && !(peek().k === 'p' && peek().v === ')')) { args.push(value()); if (peek() && peek().k === 'p' && peek().v === ',') k++; }
    eat(')');
    if (args.length > def.ins.length) bad(PREFIX + type + ' takes ' + def.ins.length + ' arguments');
    const id = def.outs.length === 1 ? lhs[0] : lhs[0] && lhs[0].slice(0, lhs[0].length - def.outs[0].name.length - 1);
    if (!id || (def.outs.length > 1 && lhs.join() !== def.outs.map((o) => id + '_' + o.name).join())) bad('name the results ' + (def.outs.length === 1 ? 'with one name' : 'like <name>_' + def.outs[0].name));
    if (g.node(id)) bad(id + ' is already used');
    try { g.add(type, { id }); } catch (e) { bad(e.code); }
    for (const o of def.outs) names.set(def.outs.length === 1 ? id : id + '_' + o.name, { node: id, port: o.name });
    pending.push({ id, def, args, line });
  });
  // zone ends are paired first, so the wiring rules know the pairs
  for (const { id, def, args, line } of pending) {
    if (def.zone !== 'end') continue;
    const k = def.ins.findIndex((p) => p.name === 'start'), a = args[k];
    if (a && typeof a.v === 'string') g.setParam(id, 'start', a.v); else if (a && !sameAsDefault(def.ins[k], a.v)) fail('nodes.err.script', { line, message: 'name the start of the zone in quotes' });
  }
  for (const { id, def, args, line } of pending) {
    args.forEach((a, ix) => {
      const p = def.ins[ix];
      if (p.hidden) return;
      try {
        if (a.ref) {
          for (const r of a.ref) { const src = names.get(r); if (!src) fail('nodes.err.script', { line, message: r + ' is not defined above' }); g.connect(src, { node: id, port: p.name }, { zoneCheck: false }); }
        } else if (!sameAsDefault(p, a.v) && !(def.zone && p.def === null && Array.isArray(a.v) && !a.v.length)) g.setParam(id, p.name, a.v);
      } catch (e) { if (e instanceof NodeError && e.code === 'nodes.err.script') throw e; fail('nodes.err.script', { line, message: e.code + (e.vars && Object.keys(e.vars).length ? ' ' + JSON.stringify(e.vars) : '') }); }
    });
  }
  const nested = g.dropNested()[0];
  if (nested) fail('nodes.err.script', { line: 1, message: nested.code });
  for (const [id, pos] of at) if (g.node(id)) g.move(id, pos);
  for (const id of show) g.setShow(id, true);
  if (!at.size) g.layout();
  return g;
}

// ---- CraftScript builtins ---------------------------------------------------------------------------------------------------
/**
 * Make every node a builtin. `H` is what the host runtime hands over (PartCraft: cs-values.js and cs-runtime.js):
 *   { tensor(shape, Float64Array), struct(fields), cell(items), isTensor(v) }
 * so this library imports nothing of the host. Returns the names registered.
 */
export function register(registerBuiltin, H) {
  const names = [];
  const geom = (v) => ({ kind: typeOf(v), json: JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? { $a: x.constructor.name, d: [...x] } : x)) });
  const ungeom = (s) => JSON.parse(s.fields.json, (k, x) => (x && x.$a ? (x.$a === 'Uint32Array' ? Uint32Array : Float64Array).from(x.d) : x));
  const toScriptValue = (v) => {
    const t = typeOf(v);
    if (t === 'number') return v;
    if (t === 'bool') return v;
    if (t === 'text') return v;
    if (t === 'point') return H.tensor([1, 3], Float64Array.from(v));
    if (t === 'list') return v.every((x) => typeof x === 'number') ? H.tensor([1, v.length], Float64Array.from(v)) : H.cell(v.map(toScriptValue));
    const g = geom(v);
    return H.struct({ kind: g.kind, json: g.json });
  };
  const toNodeValue = (x, p) => {
    if (typeof x === 'number' || typeof x === 'boolean' || typeof x === 'string') return x;
    if (x && x.t === 'tensor') {
      const d = x.data;
      if ((p.type === 'point' || p.type === 'vector') && !p.list) { if (d.length !== 3) fail('nodes.err.script_value', { port: p.name, want: 'three numbers' }); return Float64Array.from(d); }
      if ((p.type === 'point' || p.type === 'vector') && p.list) { const out = []; for (let k = 0; k + 2 < d.length; k += 3) out.push(Float64Array.of(d[k], d[k + 1], d[k + 2])); return out; }
      if (p.type === 'geometry' && !p.list && d.length === 3) return Float64Array.from(d);   // three numbers where geometry is wanted: a point
      if (d.length === 1 && !p.list) return x.dtype === 'u8' ? !!d[0] : d[0];
      return Array.from(d);
    }
    if (x && x.t === 'cell') return x.items.map((y) => toNodeValue(y, { ...p, list: false }));
    if (x && x.t === 'struct' && x.fields && typeof x.fields.json === 'string') return ungeom(x);
    return fail('nodes.err.script_value', { port: p.name, want: p.type });
  };
  // what a zone's loop calls to see how far its values moved: pairs (before, after); three numbers are a point (their distance)
  const gap = (a, b) => {
    const data = (x) => (typeof x === 'number' ? [x] : x && x.t === 'tensor' ? x.data : null);
    const p = data(a), q = data(b);
    if (p && q) {
      if (p.length !== q.length) return Infinity;
      if (p.length === 3) return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      return p.length ? p.reduce((m, v, k) => Math.max(m, Math.abs(q[k] - v)), 0) : null;
    }
    if (a && b && a.t === 'cell' && b.t === 'cell') {
      if (a.items.length !== b.items.length) return Infinity;
      return a.items.reduce((m, x, k) => { const d = gap(x, b.items[k]); return d === null ? m : Math.max(m ?? 0, d); }, null);
    }
    return null;
  };
  registerBuiltin(PREFIX + 'repeat_change', (args) => {
    let m = null;
    for (let k = 0; k + 1 < args.length; k += 2) { const d = gap(args[k], args[k + 1]); if (d !== null) m = Math.max(m ?? 0, d); }
    return m ?? Infinity;
  }, { args: 'before, after, …', doc: 'How far a Repeat zone\'s values moved in a pass (a node)', module: 'nodes' });
  names.push(PREFIX + 'repeat_change');
  for (const def of Object.values(BY_ID)) {
    if (def.zone) continue;
    const name = PREFIX + def.id;
    registerBuiltin(name, (args) => {
      const a = {};
      def.ins.forEach((p, ix) => { if (ix < args.length) a[p.name] = toNodeValue(args[ix], p); });
      const r = callNode(def.id, a);
      return def.outs.length === 1 ? toScriptValue(r[def.outs[0].name]) : def.outs.map((o) => toScriptValue(r[o.name]));
    }, { args: def.ins.map((p) => p.name).join(', '), doc: def.en + ' (a node)', module: 'nodes' });
    names.push(name);
  }
  return names;
}
export { vec };
