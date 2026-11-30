/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Function block diagram (IEC 61131-3 FBD) as a graph, the shape PLCopen XML uses (0.12 EC.18). A body is {kind: 'FBD', nodes: [...]}:
 *   in     {id, t: 'in', expr}                                   a variable or a literal feeding the diagram
 *   out    {id, t: 'out', var, in: {ref, pin?, negated?}}        a variable written from a connection
 *   block  {id, t: 'block', type, inst?, inputs: [{pin, ref, out?, negated?}]}
 *          with `inst` it is a function block call (standard, the project's own, or a motion block); without, a function or an operator
 * It runs on the same runtime as Structured Text and ladder: fbdToST() writes the diagram as statements with the same scan semantics
 * (function blocks are called once per scan in data-flow order; a wire that closes a loop reads the value of the scan before, which is how
 * the standard treats feedback through a block). The operators are the standard's named functions (clause 6.6.2.5, tables 24 to 28).
 * A short text notation makes a diagram typeable (fbdFromText / fbdToText):
 *     n1 = AND(Start, NOT Stop)          a function or operator block named n1
 *     T1 : TON(IN := n1, PT := T#2s)     a function block call on the instance T1
 *     Lamp := T1.Q                       an output variable
 * DOM-free; imports only this folder.
 */
import { STD_FB } from './std.js';
import { makeMsg } from './words.js';
/* i18n-ignore-start: the English source of the keys below */
export const MESSAGES = {
  'ccplc.fbd.connection_points_missing': 'A connection points at {ref}, which is not in the diagram',
  'ccplc.fbd.connection_reads_output': 'A connection reads from an output variable',
  'ccplc.fbd.loop_without_block': 'A loop through {type} has no function block in it to hold the value',
  'ccplc.fbd.name_used_twice': 'The name {name} is used twice',
};
/* i18n-ignore-end */
const msg = makeMsg(MESSAGES);

const NARY = { AND: 'AND', OR: 'OR', XOR: 'XOR', ADD: '+', MUL: '*' };
const BIN = { SUB: '-', DIV: '/', MOD: 'MOD', EXPT: '**', GT: '>', GE: '>=', EQ: '=', LE: '<=', LT: '<', NE: '<>' };
/** The operator blocks this file knows by name; any other type without an instance is written as a function call. */
export const FBD_OPERATORS = [...Object.keys(NARY), ...Object.keys(BIN), 'NOT', 'MOVE'];
const defaultOut = (type, ifaceOf) => { const f = (ifaceOf && ifaceOf(type)) || STD_FB[type]; return f ? Object.keys(f.out)[0] : 'Q'; };

/** FBD → Structured Text. → {text, problems: [{id, message}]}. `ifaceOf(type)` → {in, out} for function blocks that are not standard ones. */
export function fbdToST(body, ifaceOf = null) {
  const byId = new Map(body.nodes.map((n) => [n.id, n])), lines = [], problems = [], done = new Set(), busy = new Set();
  const neg = (c, s) => (c && c.negated ? 'NOT (' + s + ')' : s);
  const call = (n) => {   // emit the call of a function block once, after what feeds it
    if (done.has(n.id) || busy.has(n.id)) return;
    busy.add(n.id);
    const args = (n.inputs || []).map((c) => c.pin + ' := ' + neg(c, expr(c)));
    busy.delete(n.id); done.add(n.id);
    lines.push(n.inst + '(' + args.join(', ') + ');');
  };
  const expr = (c) => {
    const n = byId.get(c.ref);
    if (!n) { problems.push({ id: 'fbd-wire', message: msg('ccplc.fbd.connection_points_missing', { ref: c.ref }) }); return 'FALSE'; }
    if (n.t === 'in') return /^[A-Za-z_][A-Za-z0-9_.]*$|^[-0-9.]+$|^(T|TIME)#\S+$/i.test(n.expr) ? n.expr : '(' + n.expr + ')';
    if (n.t !== 'block') { problems.push({ id: 'fbd-wire', message: msg('ccplc.fbd.connection_reads_output') }); return 'FALSE'; }
    if (n.inst) { call(n); return n.inst + '.' + (c.out || c.pin2 || defaultOut(n.type, ifaceOf)); }
    if (busy.has(n.id)) { problems.push({ id: 'fbd-loop', message: msg('ccplc.fbd.loop_without_block', { type: n.type }) }); return 'FALSE'; }
    busy.add(n.id);
    const a = (n.inputs || []).map((x) => neg(x, expr(x)));
    busy.delete(n.id);
    if (NARY[n.type]) return a.length ? '(' + a.join(' ' + NARY[n.type] + ' ') + ')' : 'FALSE';
    if (BIN[n.type]) return '(' + (a[0] ?? '0') + ' ' + BIN[n.type] + ' ' + (a[1] ?? '0') + ')';
    if (n.type === 'NOT') return 'NOT (' + (a[0] ?? 'FALSE') + ')';
    if (n.type === 'MOVE') return a[0] ?? '0';
    return n.type + '(' + a.join(', ') + ')';
  };
  for (const n of body.nodes) {
    if (n.t === 'out') { const e = n.in ? neg(n.in, expr({ ...n.in, out: n.in.pin })) : 'FALSE'; lines.push(n.var + ' := ' + e + ';'); }
  }
  for (const n of body.nodes) if (n.t === 'block' && n.inst) call(n);   // blocks nobody reads still run
  return { text: lines.join('\n'), problems };
}

/** The instances a diagram calls: [{name, type}] (the editor declares the missing ones). */
export const fbdInstances = (body) => body.nodes.filter((n) => n.t === 'block' && n.inst).map((n) => ({ name: n.inst, type: n.type }));

// ---- the text notation ------------------------------------------------------------------------------------------------------------
function splitArgs(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** Text notation → {kind: 'FBD', nodes}, problems [{line, message}]. */
export function fbdFromText(text) {
  const nodes = [], problems = [], named = new Map(), pending = [];
  let next = 1; const add = (n) => { n.id = next++; nodes.push(n); return n; };
  const rows = String(text).split('\n').map((s, i) => ({ s: s.replace(/\/\/.*$/, '').trim(), line: i + 1 })).filter((r) => r.s);
  const HEAD = /^([A-Za-z_]\w*)\s*(=|:)\s*([A-Za-z_]\w*)\s*\((.*)\)\s*;?$/, OUT = /^([A-Za-z_][\w.]*)\s*:=\s*(.+?)\s*;?$/;
  for (const r of rows) {   // first pass: every named block exists before any wire is resolved
    const m = HEAD.exec(r.s);
    if (m && !/^:=/.test(r.s.slice(m[1].length).trim())) {
      const isFb = m[2] === ':', n = add({ t: 'block', type: m[3].toUpperCase(), inputs: [] });
      if (isFb) n.inst = m[1];
      if (named.has(m[1].toUpperCase())) problems.push({ line: r.line, message: msg('ccplc.fbd.name_used_twice', { name: m[1] }) });
      named.set(m[1].toUpperCase(), n); pending.push({ n, args: m[4], line: r.line, isFb });
    } else if (OUT.test(r.s)) pending.push({ out: OUT.exec(r.s), line: r.line });
    else problems.push({ line: r.line, message: 'This line is not a block (name = TYPE(...)), a function block (Name : TYPE(...)) or an output (Variable := source)' });
  }
  const source = (txt) => {   // → {ref, out?, negated?}
    let s = txt.trim(), negated = false;
    const m = /^NOT\s+(.+)$/i.exec(s); if (m) { negated = true; s = m[1].trim(); }
    const dot = /^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/.exec(s);
    if (dot && named.has(dot[1].toUpperCase()) && named.get(dot[1].toUpperCase()).inst) return { ref: named.get(dot[1].toUpperCase()).id, out: dot[2].toUpperCase(), ...(negated ? { negated } : {}) };
    if (named.has(s.toUpperCase())) return { ref: named.get(s.toUpperCase()).id, ...(negated ? { negated } : {}) };
    const fn = /^([A-Za-z_]\w*)\s*\((.*)\)$/.exec(s);
    if (fn && !/_TO_/i.test(fn[1])) {   // a function written in place: its own block
      const n = add({ t: 'block', type: fn[1].toUpperCase(), inputs: [] });
      splitArgs(fn[2]).forEach((a, i) => { n.inputs.push({ pin: 'IN' + (i + 1), ...source(a) }); });
      return { ref: n.id, ...(negated ? { negated } : {}) };
    }
    return { ref: add({ t: 'in', expr: s }).id, ...(negated ? { negated } : {}) };
  };
  for (const p of pending) {
    if (p.out) { const c = source(p.out[2]); const o = { t: 'out', var: p.out[1], in: { ref: c.ref } }; if (c.out) o.in.pin = c.out; if (c.negated) o.in.negated = true; add(o); continue; }
    splitArgs(p.args).forEach((a, i) => {
      const m = /^([A-Za-z_]\w*)\s*:=\s*(.+)$/.exec(a);
      if (p.isFb && !m) { problems.push({ line: p.line, message: 'A function block takes named inputs (IN := ...)' }); return; }
      const c = source(m ? m[2] : a);
      p.n.inputs.push({ pin: m ? m[1].toUpperCase() : 'IN' + (i + 1), ...c });
    });
  }
  return { body: { kind: 'FBD', nodes }, problems };
}
/** {kind: 'FBD'} → the text notation (blocks without a name get n1, n2 ...). */
export function fbdToText(body) {
  const byId = new Map(body.nodes.map((n) => [n.id, n])), name = new Map(); let k = 0;
  for (const n of body.nodes) if (n.t === 'block') name.set(n.id, n.inst || 'n' + (++k));
  const src = (c) => { const n = byId.get(c.ref); const s = !n ? '?' : n.t === 'in' ? n.expr : name.get(n.id) + (n.inst ? '.' + (c.out || c.pin2 || defaultOut(n.type)) : ''); return (c.negated ? 'NOT ' : '') + s; };
  const lines = [];
  for (const n of body.nodes) {
    if (n.t === 'block') lines.push(name.get(n.id) + (n.inst ? ' : ' : ' = ') + n.type + '(' + (n.inputs || []).map((c) => (n.inst || !/^IN\d+$/.test(c.pin) ? c.pin + ' := ' : '') + src(c)).join(', ') + ')');
  }
  for (const n of body.nodes) if (n.t === 'out') lines.push(n.var + ' := ' + (n.in ? src({ ...n.in, out: n.in.pin }) : 'FALSE'));
  return lines.join('\n');
}

/** Columns and rows for drawing and for the PLCopen positions: {pos: Map(id → {col, row}), cols, rows}. Sources left, sinks right. */
export function fbdLayout(body) {
  const byId = new Map(body.nodes.map((n) => [n.id, n])), depth = new Map();
  const refs = (n) => (n.t === 'block' ? (n.inputs || []).map((c) => c.ref) : n.t === 'out' && n.in ? [n.in.ref] : []);
  const d = (id, seen = new Set()) => { if (depth.has(id)) return depth.get(id); if (seen.has(id)) return 0; seen.add(id); const n = byId.get(id); const r = n ? refs(n).filter((x) => byId.has(x)) : []; const v = r.length ? 1 + Math.max(...r.map((x) => d(x, seen))) : 0; depth.set(id, v); return v; };
  let cols = 0; for (const n of body.nodes) cols = Math.max(cols, d(n.id) + 1);
  for (const n of body.nodes) if (n.t === 'out') depth.set(n.id, cols - 1);
  const used = new Array(cols).fill(0), pos = new Map();
  for (const n of body.nodes) { const c = depth.get(n.id), h = n.t === 'block' ? Math.max(2, (n.inputs || []).length + 1) : 1; pos.set(n.id, { col: c, row: used[c], h }); used[c] += h + 1; }
  return { pos, cols, rows: Math.max(1, ...used) };
}
