/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: function names and unit symbols of the formula language, and English fallbacks the hosts replace. */
/**
 * formula.js — worked-out columns for the one table engine (MW.203). No DOM, no eval, no Function: formulas travel inside files other
 * people open. The text is read by the parser of lib/worksheet (parseExpr: our own); this file checks the units over its tree and
 * works each row out in 64-bit numbers. Canonical in lib/tables/, byte-identical in <app>/dev/tables/ by tools/tables/sync.mjs,
 * which also gives each host dev/worksheet/worksheet.js.
 *
 * A FORMULA (kept with a host's set-up): { id, label, expr, unit?, decimals? }
 *   expr   numbers, "text", names, [names with spaces], + - * / ^, brackets, = <> < <= > >=, if(test, a, b), min, max,
 *          round(x, places), abs
 *   unit   what a plain number means beside a length ('mm' | 'cm' | 'm' | 'in' | 'ft'; none = 'm'): kept with the formula, so it works
 *          out the same whatever units the model is shown in. mm, cm, m, inch and ft can also be written as lengths: 3 * ft
 *
 * UNITS: every number carries the power of length it stands for (0 plain or count, 1 length, 2 area, 3 volume). * and / add and
 * subtract the powers; + - comparisons, min, max and the two sides of if() need equal powers. A number written in the formula takes
 * the power of what it stands beside there (width < 0.8). A result of power 1, 2 or 3 is a length, area or volume in the table's base
 * unit (mm, mm², mm³); other powers are refused.
 *
 *   cleanFormulas(raw) → { formulas, errors: [{ label, code, … }] }   (untrusted input; never throws)
 *   withFormulas(table, formulas, { fmt, words }) → { table, errors: [{ id, label, error }] }
 *       table: tables/table.js's shape; a column per formula is added, of its result's kind, with numbers in `vals` and its sum
 *       in `total` / `totalVals`. fmt = the engine's number → text per kind. words = { units, zero, value, error, yes, no }:
 *       what a cell says when it cannot be worked out.
 *   checkFormula(table, formula) → { kind } | { error }     (what the panel shows while the person types)
 *   namesOf(table) → the names a formula can use
 *   describeError(error) → English words (hosts translate by error.code)
 */
import { parseExpr } from '../worksheet/worksheet.js';

export const MAX_FORMULAS = 12;
export const FORMULA_LIMITS = { label: 80, expr: 500 };
export const UNIT_MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const LENGTH_NAMES = { mm: 1, cm: 10, m: 1000, inch: 25.4, ft: 304.8 };

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tidy = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'col';
class Wrong extends Error { constructor(code, more = {}) { super(code); this.error = { code, ...more }; } }
class Cell extends Error {}

function read(expr) {
  const text = String(expr ?? '');
  if (!text.trim()) throw new Wrong('empty');
  if (text.length > FORMULA_LIMITS.expr) throw new Wrong('long');
  try { return parseExpr(text); } catch (e) {
    const m = /^([a-z-]+).*? at (\d+)$/.exec(String(e.message));
    throw new Wrong(m && m[1] === 'function' ? 'unsupported' : 'syntax', { at: m ? Number(m[2]) + 1 : 1 });
  }
}
const refsOf = (n, out = []) => {
  if (!n) return out;
  if (n.t === 'field') out.push(n.name);
  for (const k of ['l', 'r', 'e']) if (n[k]) refsOf(n[k], out);
  for (const a of n.args || []) refsOf(a, out);
  return out;
};

export function cleanFormulas(raw) {
  const formulas = [], errors = [], ids = new Set(), labels = new Set(), trees = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    const label = tidy(f?.label, FORMULA_LIMITS.label), expr = tidy(f?.expr, FORMULA_LIMITS.expr + 1);
    if (!plain(f) || !label) { errors.push({ label, code: 'nolabel' }); continue; }
    if (formulas.length >= MAX_FORMULAS) { errors.push({ label, code: 'many' }); continue; }
    if (labels.has(label.toLowerCase())) { errors.push({ label, code: 'twice' }); continue; }
    let tree;
    try { tree = read(expr); } catch (e) { errors.push({ label, ...(e.error || { code: 'syntax', at: 1 }) }); continue; }
    let id = /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(f.id || '')) ? String(f.id) : slug(label), k = 2;
    const base = id;
    while (ids.has(id)) id = base.slice(0, 36) + '-' + k++;
    ids.add(id); labels.add(label.toLowerCase());
    const d = Number(f.decimals);
    formulas.push({ id, label, expr, ...(Object.prototype.hasOwnProperty.call(UNIT_MM, f.unit) ? { unit: f.unit } : {}), ...(Number.isInteger(d) && d >= 0 && d <= 6 ? { decimals: d } : {}) });
    trees.push(tree);
  }
  // formulas that go round in a circle through each other's names are refused (a formula naming itself is told apart from a column
  // of the same name only against a table: checkFormula says it)
  const at = new Map(formulas.map((f, i) => [f.label, i]));
  const next = trees.map((t, i) => refsOf(t).map((n) => at.get(n)).filter((j) => j !== undefined && j !== i));
  const reaches = (from, to, seen = new Set()) => next[from].some((j) => j === to || (!seen.has(j) && seen.add(j) && reaches(j, to, seen)));
  const loop = formulas.map((_, i) => reaches(i, i));
  formulas.forEach((f, i) => { if (loop[i]) errors.push({ label: f.label, code: 'loop', name: f.label }); });
  return { formulas: formulas.filter((_, i) => !loop[i]), errors };
}

// ---------------------------------------------------------------------------------------------- names and types
const num = (p = 0, more = {}) => ({ k: 'num', p, count: false, lit: false, ...more });
const typeOfCol = (c) => (c.prop ? { k: 'any' } : c.kind === 'length' ? num(1) : c.kind === 'area' ? num(2) : c.kind === 'volume' ? num(3) : c.kind === 'count' ? num(0, { count: true })
  : c.kind === 'number' || c.kind === 'money' ? num(0) : { k: 'text' });
const bare = (h) => String(h ?? '').replace(/\s*\([^()]*\)\s*$/, '').trim();

/** Every column of the table as a name: its id, its heading, a property's own name, an earlier formula's label. */
function columnNames(table) {
  return (table.cols || []).map((c, j) => {
    const names = [c.id, bare(table.head[j]), table.head[j]];
    if (c.prop) names.push(c.prop);
    if (c.formula) names.push(c.formula);
    const type = c.formula && c.type ? c.type : typeOfCol(c);
    const get = (r) => {
      if (c.formula && c.bad) throw new Cell(c.bad);
      if (type.k === 'num') { const v = table.vals?.[r]?.[j]; return typeof v === 'number' && Number.isFinite(v) ? v : null; }
      if (c.formula && type.k === 'bool') return table.vals?.[r]?.[j] === null || table.vals?.[r]?.[j] === undefined ? null : table.vals[r][j] === 1;
      return String(table.rows[r]?.[j] ?? '');
    };
    return { id: c.id, formula: c.formula || null, prop: c.prop || null, names: [...new Set(names.filter(Boolean))], type, get, bad: !!c.bad };
  });
}
function lookup(names, wanted) {
  const exact = names.find((n) => !n.formula && !n.prop && n.id === wanted) || names.find((n) => n.formula === wanted) || names.find((n) => n.prop && n.names.includes(wanted));
  if (exact) return exact;
  const low = wanted.toLowerCase().replace(/\s+/g, ' ').trim();
  const same = (n) => n.names.some((x) => x.toLowerCase() === low);
  return names.find((n) => n.formula && same(n)) || names.find(same) || null;
}
export const namesOf = (table) => columnNames(table).map((n) => n.formula || (n.prop ? n.names.find((x) => x === n.prop) || n.id : n.id));

const DIM = ['number', 'length', 'area', 'volume'];
const dimWord = (t) => (t.k === 'num' ? (t.count ? 'count' : DIM[t.p] || 'power') : t.k === 'text' ? 'words' : t.k === 'bool' ? 'answer' : 'number');

// ---------------------------------------------------------------------------------------------- compiling
function toNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = String(v).trim();
  if (s === '') return null;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(s)) throw new Cell('value');
  return Number(s);
}
const finite = (v) => { if (!Number.isFinite(v)) throw new Cell('error'); return v; };
const asNum = (c) => (c.type.k === 'num' ? c : c.type.k === 'any' || c.type.k === 'bool' ? { type: num(0), run: (r) => toNum(c.run(r)) } : null);
const scaled = (c, p, unit) => { const k = unit ** p; return { type: num(p, { lit: c.type.lit }), run: (r) => { const v = c.run(r); return v === null ? null : v * k; } }; };

/** Two numbers that must stand for the same thing: a number written in the formula takes the other's power. */
function even(a, b, verb, unit) {
  const x = asNum(a), y = asNum(b);
  if (!x || !y) throw new Wrong('words');
  if (x.type.p === y.type.p) return [x, y];
  if (x.type.lit && x.type.p === 0) return [scaled(x, y.type.p, unit), y];
  if (y.type.lit && y.type.p === 0) return [x, scaled(y, x.type.p, unit)];
  throw new Wrong('units', { verb, a: dimWord(x.type), b: dimWord(y.type) });
}
const both = (a, b) => num(a.type.p, { lit: a.type.lit && b.type.lit, count: (a.type.count || a.type.lit) && (b.type.count || b.type.lit) && (a.type.count || b.type.count) });
const lift = (list, f) => (r) => { const v = []; for (const c of list) { const x = c.run(r); if (x === null) return null; v.push(x); } return f(...v); };

function compile(node, env) {
  const go = (n) => compile(n, env);
  switch (node.t) {
    case 'num': return { type: num(0, { lit: true }), run: () => node.v };
    case 'str': return { type: { k: 'text' }, run: () => node.v };
    case 'bool': return { type: { k: 'bool' }, run: () => node.v };
    case 'field': {
      const n = lookup(env.names, node.name);
      if (n) {
        if (n.bad) throw new Wrong('badref', { name: node.name });
        if (n.type.k === 'num') return { type: { ...n.type, lit: false }, run: (r) => n.get(r) };
        return { type: n.type, run: (r) => n.get(r) };
      }
      if (env.later.some((x) => x.toLowerCase() === node.name.toLowerCase())) throw new Wrong('loop', { name: node.name });
      if (Object.prototype.hasOwnProperty.call(LENGTH_NAMES, node.name)) return { type: num(1), run: () => LENGTH_NAMES[node.name] };
      throw new Wrong('unknown', { name: node.name });
    }
    case 'neg': {
      const a = asNum(go(node.e));
      if (!a) throw new Wrong('words');
      return { type: { ...a.type, count: false }, run: lift([a], (x) => -x) };
    }
    case 'bin': return binary(node, go(node.l), go(node.r), env);
    case 'fn': return func(node, node.args.map(go), env);
    default: throw new Wrong('syntax', { at: 1 });
  }
}

function binary(node, a, b, env) {
  const op = node.op;
  if (op === '+' || op === '-') {
    const [x, y] = even(a, b, op === '+' ? 'add' : 'subtract', env.unit);
    return { type: both(x, y), run: lift([x, y], (p, q) => finite(op === '+' ? p + q : p - q)) };
  }
  if (op === '*' || op === '/' || op === '^') {
    const x = asNum(a), y = asNum(b);
    if (!x || !y) throw new Wrong('words');
    const lit = x.type.lit && y.type.lit;
    if (op === '*') return { type: num(x.type.p + y.type.p, { lit }), run: lift([x, y], (p, q) => finite(p * q)) };
    if (op === '/') return { type: num(x.type.p - y.type.p, { lit }), run: lift([x, y], (p, q) => { if (q === 0) throw new Cell('zero'); return finite(p / q); }) };
    if (y.type.p !== 0) throw new Wrong('exponent');
    if (x.type.p === 0) return { type: num(0, { lit }), run: lift([x, y], (p, q) => finite(p ** q)) };
    if (!y.type.lit) throw new Wrong('exponent');
    const e = y.run(0);
    if (!Number.isInteger(e) || Math.abs(e) > 9) throw new Wrong('exponent');
    return { type: num(x.type.p * e, { lit }), run: lift([x], (p) => finite(p ** e)) };
  }
  const cmp = { '=': (p, q) => p === q, '<>': (p, q) => p !== q, '<': (p, q) => p < q, '<=': (p, q) => p <= q, '>': (p, q) => p > q, '>=': (p, q) => p >= q }[op];
  if (!cmp) throw new Wrong('unsupported', { name: op });
  const low = (v) => String(v).toLowerCase();
  const wordy = (c) => c.type.k === 'text';
  if (wordy(a) || wordy(b)) {
    if (a.type.k === 'num' || b.type.k === 'num') throw new Wrong('units', { verb: 'compare', a: dimWord(a.type), b: dimWord(b.type) });
    return { type: { k: 'bool' }, run: lift([a, b], (p, q) => cmp(low(p), low(q))) };
  }
  if (a.type.k !== 'num' && b.type.k !== 'num') {
    // two properties (or answers): as numbers when both read as numbers, else as words
    return { type: { k: 'bool' }, run: lift([a, b], (p, q) => { try { const x = toNum(p), y = toNum(q); if (x !== null && y !== null) return cmp(x, y); } catch (e) { if (!(e instanceof Cell)) throw e; } return cmp(low(p), low(q)); }) };
  }
  // 12 significant digits, so a width read back as 799.9999999999999 is the 800 it was typed as
  const near = (v) => Number(v.toPrecision(12));
  const [x, y] = even(a, b, 'compare', env.unit);
  return { type: { k: 'bool' }, run: lift([x, y], (p, q) => cmp(near(p), near(q))) };
}

function func(node, args, env) {
  const f = node.f, want = (ok) => { if (!ok) throw new Wrong('args', { name: f }); };
  if (f === 'abs') {
    want(args.length === 1);
    const a = asNum(args[0]);
    if (!a) throw new Wrong('words');
    return { type: { ...a.type, count: false }, run: lift([a], Math.abs) };
  }
  if (f === 'round') {
    want(args.length === 1 || args.length === 2);
    const a = asNum(args[0]), d = args[1] ? asNum(args[1]) : { type: num(0, { lit: true }), run: () => 0 };
    if (!a || !d) throw new Wrong('words');
    if (d.type.p !== 0) throw new Wrong('args', { name: f });
    // rounded in the formula's own unit: round(width * height, 1) is to a tenth of a square metre when the formula's unit is m
    const u = env.unit ** a.type.p;
    return { type: { ...a.type, count: false, lit: false }, run: lift([a, d], (x, y) => { const k = 10 ** Math.max(0, Math.min(10, Math.round(y))); return finite(Math.round(Number((x / u * k).toPrecision(15))) / k * u); }) };
  }
  if (f === 'min' || f === 'max') {
    want(args.length >= 1);
    let list = [asNum(args[0])];
    if (!list[0]) throw new Wrong('words');
    for (const next of args.slice(1)) {
      const lead = list.find((c) => !c.type.lit) || list[0];
      const [x, y] = even(lead, next, 'pick', env.unit);
      if (x.type.p !== lead.type.p) list = list.map((c) => scaled(c, x.type.p, env.unit));
      list.push(y);
    }
    const t = list.reduce((s, c) => both({ type: s }, c), list[0].type);
    return { type: t, run: lift(list, (...v) => Math[f](...v)) };
  }
  if (f === 'if') {
    want(args.length === 3);
    const [test, a, b] = args;
    if (test.type.k === 'text' || (test.type.k === 'num' && test.type.p !== 0)) throw new Wrong('iftest');
    const truth = (r) => { const v = test.run(r); if (v === null) return null; return typeof v === 'boolean' ? v : toNum(v) !== 0; };
    const choose = (x, y) => (r) => { const v = truth(r); return v === null ? null : (v ? x : y).run(r); };
    const words = (c) => c.type.k === 'text' || c.type.k === 'any';
    if (a.type.k === 'num' || b.type.k === 'num') {
      if (a.type.k === 'text' || b.type.k === 'text') throw new Wrong('ifmix', { a: dimWord(a.type), b: dimWord(b.type) });
      const [x, y] = even(a, b, 'choose', env.unit);
      return { type: both(x, y), run: choose(x, y) };
    }
    if (a.type.k === 'bool' && b.type.k === 'bool') return { type: { k: 'bool' }, run: choose(a, b) };
    if (words(a) && words(b)) return { type: { k: 'text' }, run: choose(a, b) };
    throw new Wrong('ifmix', { a: dimWord(a.type), b: dimWord(b.type) });
  }
  throw new Wrong('unsupported', { name: f });
}

function build(table, formula, later) {
  const tree = read(formula.expr);
  const env = { names: columnNames(table), unit: UNIT_MM[formula.unit] || UNIT_MM.m, later: [...later, formula.label, formula.id].filter(Boolean) };
  const c = compile(tree, env);
  let kind = 'text';
  if (c.type.k === 'num') {
    if (c.type.p < 0 || c.type.p > 3) throw new Wrong('power');
    kind = c.type.p === 0 ? (c.type.count ? 'count' : 'number') : DIM[c.type.p];
  }
  return { c, kind };
}
export function checkFormula(table, formula) {
  try { return { kind: build(table, formula || {}, []).kind }; } catch (e) { if (e.error) return { error: e.error }; throw e; }
}

const plainNumber = (v, d) => (d === undefined ? String(Number(v.toPrecision(12))) : v.toFixed(d));
export function withFormulas(table, formulas, { fmt = {}, words = {} } = {}) {
  const list = Array.isArray(formulas) ? formulas.slice(0, MAX_FORMULAS) : [];
  if (!list.length) return { table, errors: [] };
  const W = { units: 'units?', zero: '÷0', value: 'not a number', error: 'error', yes: 'Yes', no: 'No', ...words };
  const errors = [], used = new Set((table.cols || []).map((c) => c.id));
  let t = { ...table, head: table.head.slice(), cols: table.cols.slice(), rows: table.rows.map((r) => r.slice()),
    vals: table.rows.map((_, i) => table.head.map((__, j) => table.vals?.[i]?.[j] ?? null)),
    cellIds: table.cellIds ? table.cellIds.map((c) => (c ? c.slice() : c)) : null, total: table.total ? table.total.slice() : null,
    totalVals: table.totalVals ? table.totalVals.slice() : null };
  list.forEach((f, at) => {
    let id = 'fx-' + (f.id || slug(f.label));
    while (used.has(id)) id += '-x';
    used.add(id);
    let made = null, bad = null;
    try { made = build(t, f, list.slice(at + 1).flatMap((x) => [x.label, x.id])); }
    catch (e) { if (!e.error) throw e; bad = e.error; errors.push({ id: f.id, label: f.label, error: e.error }); }
    const badWord = bad ? (bad.code === 'units' || bad.code === 'power' || bad.code === 'ifmix' ? 'units' : 'error') : null;
    const kind = bad ? 'text' : made.kind;
    const sums = kind === 'length' || kind === 'area' || kind === 'volume' || kind === 'count';
    const cells = [], vals = [];
    for (let r = 0; r < table.rows.length; r++) {
      let text = '', n = null;
      if (bad) text = W[badWord];
      else {
        try {
          const v = made.c.run(r);
          if (v === null || v === undefined) text = '';
          else if (made.c.type.k === 'num') { n = finite(v); text = kind !== 'number' && typeof fmt[kind] === 'function' ? fmt[kind](n) : plainNumber(n, kind === 'number' ? f.decimals : undefined); }
          else if (typeof v === 'boolean') { n = made.c.type.k === 'bool' ? (v ? 1 : 0) : null; text = v ? W.yes : W.no; }
          else text = String(v);
        } catch (e) { if (!(e instanceof Cell)) throw e; text = W[e.message] || W.error; }
      }
      cells.push(text); vals.push(n);
    }
    const j = t.head.length;
    const col = { id, kind, formula: f.label, ...(bad ? { bad: badWord } : { type: made.c.type }) };
    // an answer (yes / no) keeps its 1 / 0 for later formulas only: the column is words to the engine
    t = { ...t, head: [...t.head, f.label], cols: [...t.cols, col], rows: t.rows.map((r, i) => [...pad(r, j), cells[i]]),
      vals: t.vals.map((v, i) => [...v, vals[i]]), cellIds: t.cellIds ? t.cellIds.map((c) => (c ? [...c, null] : c)) : null };
    if (t.total) {
      const has = sums && vals.some((v) => v !== null), sum = has ? vals.reduce((s, v) => s + (v ?? 0), 0) : null;
      t.total = [...pad(t.total, j), has ? (typeof fmt[kind] === 'function' ? fmt[kind](sum) : plainNumber(sum)) : ''];
      t.totalVals = [...pad(t.totalVals || [], j, null), sum];
    }
  });
  return { table: t, errors };
}
const pad = (a, n, fill = '') => (a.length >= n ? a.slice(0, n) : a.concat(Array(n - a.length).fill(fill)));

const SAY = { number: 'a plain number', count: 'a count', length: 'a length', area: 'an area', volume: 'a volume', words: 'words', answer: 'a yes or no', power: 'a higher power of length' };
const VERB = { add: 'adds {a} to {b}', subtract: 'subtracts {b} from {a}', compare: 'compares {a} with {b}', pick: 'picks between {a} and {b}', choose: 'gives {a} one way and {b} the other' };
const TEXT = {
  empty: 'there is no formula', long: 'the formula is too long', syntax: 'it cannot be read at character {at}', unknown: 'there is nothing called “{name}” here',
  loop: '“{name}” would make a loop: a formula uses columns and the formulas above it', words: 'it does arithmetic with words', power: 'the result is not a number, length, area or volume',
  exponent: 'a length can only be raised to a whole number written in the formula', iftest: 'the test of if() has to be a yes or no', ifmix: 'if() gives {a} one way and {b} the other',
  args: '{name}() has the wrong number or kind of values', unsupported: 'that function or sign cannot be used here', badref: '“{name}” has an error of its own',
  nolabel: 'a formula column needs a name', many: 'at most ' + MAX_FORMULAS + ' formula columns', twice: 'two formula columns have the same name',
};
export function describeError(e) {
  const fill = (s) => s.replace(/\{(\w+)\}/g, (m, k) => (k === 'a' || k === 'b' ? SAY[e[k]] || e[k] : e[k] ?? ''));
  return fill(e.code === 'units' ? VERB[e.verb] : TEXT[e.code] || e.code);
}
