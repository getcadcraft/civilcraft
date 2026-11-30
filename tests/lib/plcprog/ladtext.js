/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ladtext.js — a typeable notation for ladder rungs (0.12 EC.18), turned into the power-flow graph of lib/plc/ladder.js and back.
 * One rung per line; a line starting with // is the comment of the rung under it.
 *
 *     Motor := (Start OR Motor) AND NOT Stop            contacts in series (AND) and in parallel (OR); NOT is a normally closed contact
 *     SET Lamp, RESET Fault := P(Button)                several coils; SET / RESET coils; NOT Name := ... is a negated coil
 *     Done := Run AND TON(T1, PT := T#2s)               a function block in the rung: power in from its left, its output carries on
 *     Full := CTU(C1, PV := 5, R := ResetButton)        a value that is not a number or a time is a second power input
 *     P(x) and N(x) are rising and falling edge contacts.
 * ladFromText(text) → {body: {kind: 'LD', rungs}, problems: [{line, message}]}     ladToText(body) → text
 * DOM-free; imports nothing (the node shapes are ladder.js's: left, contact, box, coil, right).
 */
import { msg as say } from './messages.js';
const DEFAULT_PIN = { TON: 'IN', TOF: 'IN', TP: 'IN', CTU: 'CU', CTD: 'CD', CTUD: 'CU', R_TRIG: 'CLK', F_TRIG: 'CLK', RS: 'SET', SR: 'SET1' };
const DEFAULT_OUT = { RS: 'Q1', SR: 'Q1', CTUD: 'QU' };
const LITERAL = /^(-?\d+(\.\d+)?([eE][-+]?\d+)?|(T|TIME)#\S+|TRUE|FALSE|\d+#[0-9A-Fa-f_]+|[A-Z]+#-?[\d.]+|'.*')$/i;

function lex(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (s.startsWith(':=', i)) { out.push({ k: ':=' }); i += 2; continue; }
    if ('(),'.includes(c)) { out.push({ k: c }); i++; continue; }
    let j = i; while (j < s.length && !/[\s(),]/.test(s[j]) && !s.startsWith(':=', j)) j++;
    if (j === i) throw new Error('Unexpected ' + c);
    out.push({ k: 'w', v: s.slice(i, j) }); i = j;
  }
  return out;
}

function parseRung(line, comment) {
  const t = lex(line); let i = 0;
  const nodes = [{ id: 1, t: 'left' }]; let next = 2; const boxes = new Map();
  const add = (n) => { n.id = next++; nodes.push(n); return n.id; };
  const peek = () => t[i], isW = (v) => t[i] && t[i].k === 'w' && (v === undefined || t[i].v.toUpperCase() === v);
  const eat = (k) => { if (!t[i] || t[i].k !== k) throw new Error(t[i] ? say('plcprog.m.ladtext.expected_found', { k, found: t[i].v || t[i].k }) : say('plcprog.m.ladtext.expected_at_the_end', { k })); return t[i++]; };
  const word = () => { if (!isW()) throw new Error(t[i] ? say('plcprog.m.ladtext.expected_a_name_found', { v: t[i].k }) : say('plcprog.m.ladtext.expected_a_name_end')); if (/^(AND|OR|NOT|SET|RESET)$/i.test(t[i].v)) throw new Error(say('plcprog.m.ladtext.expected_a_name_found', { v: t[i].v })); return t[i++].v; };
  // coils
  const coils = [];
  for (;;) {
    let kind = 'out';
    if (isW('SET') && t[i + 1] && t[i + 1].k === 'w') { kind = 'set'; i++; } else if (isW('RESET') && t[i + 1] && t[i + 1].k === 'w') { kind = 'reset'; i++; } else if (isW('NOT')) { kind = 'neg'; i++; }
    coils.push([kind, word()]);
    if (peek() && peek().k === ',') { i++; continue; }
    break;
  }
  eat(':=');
  const expr = (ins) => { let outs = term(ins); while (isW('OR')) { i++; outs = [...outs, ...term(ins)]; } return outs; };
  const term = (ins) => { let cur = factor(ins); while (isW('AND')) { i++; cur = factor(cur); } return cur; };
  const factor = (ins) => {
    if (peek() && peek().k === '(') { i++; const o = expr(ins); eat(')'); return o; }
    if (isW('NOT')) { i++; return [add({ t: 'contact', kind: 'NC', var: word(), in: ins })]; }
    const w = word(), up = w.toUpperCase();
    if (peek() && peek().k === '(') {
      i++;
      if (up === 'P' || up === 'N') { const v = word(); eat(')'); return [add({ t: 'contact', kind: up, var: v, in: ins })]; }
      const inst = word(), args = {}, extra = {};
      while (peek() && peek().k === ',') {
        i++; const pin = word().toUpperCase(); eat(':=');
        const startTok = i;
        if (isW() && LITERAL.test(t[i].v) && (!t[i + 1] || t[i + 1].k === ',' || t[i + 1].k === ')')) { args[pin] = t[i].v; i++; }
        else { i = startTok; extra[pin] = expr([1]); }
      }
      eat(')');
      if (boxes.has(inst.toUpperCase())) throw new Error(say('plcprog.m.ladtext.the_instance_is_used_twice', { inst }));
      const n = { t: 'box', fb: up, inst, args, pin: DEFAULT_PIN[up] || 'IN', out: DEFAULT_OUT[up] || 'Q', in: ins };
      if (Object.keys(extra).length) n.ins = extra;
      boxes.set(inst.toUpperCase(), n);
      return [add(n)];
    }
    if (up === 'TRUE') return ins;
    return [add({ t: 'contact', kind: 'NO', var: w, in: ins })];
  };
  const outs = expr([1]);
  if (i < t.length) throw new Error(say('plcprog.m.ladtext.unexpected_after_the_rung', { k: (t[i].v || t[i].k) }));
  for (const [kind, v] of coils) add({ t: 'coil', kind, var: v, in: outs });
  add({ t: 'right', in: outs });
  return { comment, nodes };
}

export function ladFromText(text) {
  const rungs = [], problems = []; let comment = '';
  String(text).split('\n').forEach((raw, idx) => {
    const s = raw.trim();
    if (!s) return;
    if (s.startsWith('//')) { comment = s.slice(2).trim(); return; }
    try { rungs.push(parseRung(s.replace(/;$/, ''), comment)); } catch (e) { problems.push({ line: idx + 1, message: say('plcprog.m.ladtext.rung_on_line', { idx: (idx + 1), message: e.message }) }); }
    comment = '';
  });
  return { body: { kind: 'LD', rungs }, problems };
}

/** The instances the rungs call: [{name, type}]. */
export const ladInstances = (body) => body.rungs.flatMap((r) => r.nodes.filter((n) => n.t === 'box').map((n) => ({ name: n.inst, type: n.fb })));

export function ladToText(body) {
  const lines = [];
  for (const r of body.rungs) {
    const byId = new Map(r.nodes.map((n) => [n.id, n])), memo = new Map(), busy = new Set();
    // → {s, or} : the text of the power arriving after this node; null = straight from the left rail
    const join = (ids) => { const parts = [...new Set(ids)].map(ex); if (parts.some((p) => p === null)) return null; return parts.length === 1 ? parts[0] : { s: parts.map((p) => p.s).join(' OR '), or: true }; };
    const wrap = (p) => (p.or ? '(' + p.s + ')' : p.s);
    const ex = (id) => {
      if (memo.has(id)) return memo.get(id);
      const n = byId.get(id); if (!n || n.t === 'left' || busy.has(id)) return null;
      busy.add(id);
      const pin = join(n.in || []); let own;
      if (n.t === 'contact') own = n.kind === 'NO' ? n.var : n.kind === 'NC' ? 'NOT ' + n.var : n.kind + '(' + n.var + ')';
      else if (n.t === 'box') {
        const a = [n.inst, ...Object.entries(n.ins || {}).map(([k, ids]) => { const p = join(ids); return k + ' := ' + (p ? p.s : 'TRUE'); }), ...Object.entries(n.args || {}).map(([k, v]) => k + ' := ' + v)];
        own = n.fb + '(' + a.join(', ') + ')';
      } else own = null;
      const out = own === null ? pin : pin ? { s: wrap(pin) + ' AND ' + own, or: false } : { s: own, or: false };
      busy.delete(id); memo.set(id, out); return out;
    };
    const coils = r.nodes.filter((n) => n.t === 'coil');
    if (!coils.length) continue;
    if (r.comment) lines.push('// ' + r.comment);
    const groups = new Map();
    for (const c of coils) { const p = join(c.in || []), key = p ? p.s : 'TRUE'; if (!groups.has(key)) groups.set(key, []); groups.get(key).push((c.kind === 'set' ? 'SET ' : c.kind === 'reset' ? 'RESET ' : c.kind === 'neg' ? 'NOT ' : '') + c.var); }
    for (const [e, cs] of groups) lines.push(cs.join(', ') + ' := ' + e);
  }
  return lines.join('\n');
}
