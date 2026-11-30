/* SPDX-License-Identifier: Apache-2.0 */
/**
 * statechart.js — hierarchical state machines: a chart as data, checks, a step-by-step simulation and plain C99 code that does the same
 * thing step for step (0.12 EC.14.2; DOM-free). The semantics are written out below and are ours: they follow the textbook idea of a
 * hierarchical state machine (D. Harel, "Statecharts: a visual formalism for complex systems", Science of Computer Programming 8, 1987,
 * for the nesting of states and the order in which they are left and entered) in a deliberately small form.
 *
 * A chart is plain data (format 'cadcraft-statechart' version 1):
 *   { format, version, name,
 *     vars:   [{ name, type: 'int' | 'real' | 'bool', init, kind: 'input' | 'data' }]      inputs are set by the caller each step, data lives in the chart
 *     events: ['start', 'stop', …],
 *     states: [{ id, name, parent: id | null, initial: bool, entry: 'x = 0;', during: '…', exit: '…' }],   exactly one `initial` among the children of each parent
 *     transitions: [{ id, from, to, event: '' | name, guard: 'expr', action: 'x = x + 1;' }] }
 * Semantics (only OR-states: one leaf is active at a time, with its ancestors; no parallel regions in this first form):
 *   init   enter the top-level initial state and, down to a leaf, each state's initial child: every entry action runs, outer before inner.
 *   step   with at most one event (or none, a tick):
 *     1. from the active leaf outwards (leaf first, then its parent …) take the FIRST transition, in the order of the transitions list, whose
 *        event is empty or equals the step's event and whose guard (empty = true) is true;
 *     2. if there is one: exit actions of the states left (inner before outer, up to but not including the lowest common ancestor of the
 *        source and the target; a transition to the state itself or to an ancestor leaves and enters it again), then the transition's
 *        action, then entry actions of the states entered (outer before inner), then the initial children of the target down to a leaf;
 *     3. if there is none: the `during` actions of the active leaf and its ancestors run, outer before inner.
 *   Actions are `name = expr;` and `name op= expr;` (+ - * /), run in order. Guards and expressions: numbers, names, true, false,
 *   + - * / %, unary - and !, < <= > >= == !=, && ||, ?:, min(a,b), max(a,b), abs(a), parentheses. int is 32-bit with C rules (division
 *   truncates toward zero); real is a 64-bit float; bool is 0 or 1. A value assigned to an int is truncated toward zero, to a bool compared with 0.
 *
 *   newChart(name) · validate(chart) → { ok, problems: [{ code, severity, ids, vars }] } · parseExpr(text, scope) · parseActions(text, scope)
 *   simulate(chart, steps) → { ok, problems, trace: [{ step, event, leaf, path, vars, fired, exited, entered }] }   steps: [{ event?, inputs?: { name: value } }]
 *   layout(chart) → { boxes: [{ id, x, y, w, h, depth }], edges: [{ id, from, to, pts }], width, height }     (a tidy picture of the nesting; no routing around boxes)
 *   generateC(chart, { name }) → { ok, problems, name, header, source, files }
 *   harness(gen, chart, { steps, expected }) → C text of a main() that replays steps and exits 0 when state and data equal the expected trace
 *   toJSON / fromJSON
 */
export const FORMAT = 'cadcraft-statechart';
export const VERSION = 1;
export const CAPS = Object.freeze({ states: 200, transitions: 800, vars: 100, events: 100, steps: 100000 });

const prob = (code, severity, ids = [], vars = {}) => ({ code: 'chart.' + code, severity, ids, vars });
export function newChart(name = 'chart') { return { format: FORMAT, version: VERSION, name, vars: [], events: [], states: [], transitions: [] }; }
const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
const KEYWORDS = new Set(['true', 'false', 'min', 'max', 'abs']);

// ---------------------------------------------------------------------------------------------------- expressions
/** scope: Map name → type. Returns { ok, ast, type } or { ok: false, error: { code, vars } }. */
export function parseExpr(src, scope) {
  const toks = lex(src); if (toks.error) return { ok: false, error: toks.error };
  let p = 0; const peek = () => toks[p], next = () => toks[p++];
  const fail = (code, vars = {}) => { const e = new Error(code); e.info = { code, vars }; throw e; };
  const isOp = (v) => peek() && peek().k === 'op' && peek().v === v;
  function ternary() { const c = lor(); if (isOp('?')) { next(); const a = ternary(); if (!isOp(':')) fail('expect', { want: ':' }); next(); const b = ternary(); return { t: 'cond', c, a, b }; } return c; }
  function bin(sub, ops) { let l = sub(); while (peek() && peek().k === 'op' && ops.includes(peek().v)) { const op = next().v; l = { t: 'bin', op, l, r: sub() }; } return l; }
  const lor = () => bin(land, ['||']), land = () => bin(eq, ['&&']), eq = () => bin(rel, ['==', '!=']), rel = () => bin(add, ['<', '<=', '>', '>=']), add = () => bin(mul, ['+', '-']), mul = () => bin(un, ['*', '/', '%']);
  function un() { if (isOp('-') || isOp('!')) { const op = next().v; return { t: 'un', op, e: un() }; } return prim(); }
  function prim() {
    const t = next(); if (!t) fail('end');
    if (t.k === 'num') return { t: 'num', v: t.v, real: t.real };
    if (t.k === 'op' && t.v === '(') { const e = ternary(); if (!isOp(')')) fail('expect', { want: ')' }); next(); return e; }
    if (t.k === 'id') {
      if (t.v === 'true' || t.v === 'false') return { t: 'bool', v: t.v === 'true' };
      if (t.v === 'min' || t.v === 'max' || t.v === 'abs') {
        if (!isOp('(')) fail('expect', { want: '(' }); next(); const a = [ternary()]; while (isOp(',')) { next(); a.push(ternary()); }
        if (!isOp(')')) fail('expect', { want: ')' }); next();
        if (a.length !== (t.v === 'abs' ? 1 : 2)) fail('args', { name: t.v });
        return { t: 'call', f: t.v, args: a };
      }
      if (!scope.has(t.v)) fail('unknown', { name: t.v });
      return { t: 'id', v: t.v };
    }
    return fail('unexpected', { got: t.v });
  }
  try {
    if (!toks.length) return { ok: false, error: { code: 'empty', vars: {} } };
    const ast = ternary(); if (p < toks.length) fail('unexpected', { got: toks[p].v });
    const type = typeOf(ast, scope); return { ok: true, ast, type };
  } catch (e) { if (e.info) return { ok: false, error: e.info }; throw e; }
  function lex(s) {
    const out = []; const re = /\s*(?:(\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+|\d+)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|&&|\|\||[-+*/%<>!?:(),]))/y; let i = 0; const str = String(s);
    while (i < str.length) { re.lastIndex = i; const m = re.exec(str); if (!m) { if (/^\s*$/.test(str.slice(i))) break; out.error = { code: 'char', vars: { at: str.slice(i, i + 6).trim() } }; return out; } i = re.lastIndex; if (m[1] !== undefined) out.push({ k: 'num', v: Number(m[1]), real: /[.eE]/.test(m[1]) }); else if (m[2] !== undefined) out.push({ k: 'id', v: m[2] }); else out.push({ k: 'op', v: m[3] }); }
    return out;
  }
}
/** 'int' | 'real' | 'bool' */
function typeOf(a, scope) {
  switch (a.t) {
    case 'num': return a.real ? 'real' : 'int';
    case 'bool': return 'bool';
    case 'id': return scope.get(a.v);
    case 'un': return a.op === '!' ? 'bool' : (typeOf(a.e, scope) === 'real' ? 'real' : 'int');
    case 'bin': { if (['<', '<=', '>', '>=', '==', '!=', '&&', '||'].includes(a.op)) return 'bool'; const l = typeOf(a.l, scope), r = typeOf(a.r, scope); if (a.op === '%' && (l === 'real' || r === 'real')) { const e = new Error('type'); e.info = { code: 'modreal', vars: {} }; throw e; } return l === 'real' || r === 'real' ? 'real' : 'int'; }
    case 'cond': { const x = typeOf(a.a, scope), y = typeOf(a.b, scope); return x === 'real' || y === 'real' ? 'real' : x === 'bool' && y === 'bool' ? 'bool' : 'int'; }
    case 'call': return a.args.some((x) => typeOf(x, scope) === 'real') ? 'real' : 'int';
    default: return 'int';
  }
}
/** `a = expr; b += expr;` → { ok, list: [{ name, op: '=' | '+=' | …, ast }] } */
export function parseActions(src, scope, assignable) {
  const list = []; const text = String(src || '').trim(); if (!text) return { ok: true, list };
  for (const part of text.split(';')) {
    const s = part.trim(); if (!s) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*(=|\+=|-=|\*=|\/=)\s*([\s\S]+)$/.exec(s);
    if (!m) return { ok: false, error: { code: 'action', vars: { text: s.slice(0, 40) } } };
    if (!scope.has(m[1])) return { ok: false, error: { code: 'unknown', vars: { name: m[1] } } };
    if (assignable && !assignable.has(m[1])) return { ok: false, error: { code: 'readonly', vars: { name: m[1] } } };
    const e = parseExpr(m[3], scope); if (!e.ok) return { ok: false, error: e.error };
    list.push({ name: m[1], op: m[2], ast: e.ast, type: e.type });
  }
  return { ok: true, list };
}

// ---------------------------------------------------------------------------------------------------- checks
const byId = (list) => new Map(list.map((x) => [x.id, x]));
export function validate(c) {
  const problems = [], P = (code, sev, ids, vars) => problems.push(prob(code, sev, ids, vars));
  if (!c || c.format !== FORMAT) return { ok: false, problems: [prob('format', 'error')] };
  if (c.states.length > CAPS.states || c.transitions.length > CAPS.transitions || c.vars.length > CAPS.vars || c.events.length > CAPS.events) P('caps', 'error');
  const states = byId(c.states), scope = new Map(); const assign = new Set();
  if (!c.states.length) P('nostates', 'error');
  for (const v of c.vars) { if (!IDENT.test(v.name) || KEYWORDS.has(v.name)) P('badname', 'error', [], { name: v.name }); else if (scope.has(v.name)) P('dupvar', 'error', [], { name: v.name }); else { scope.set(v.name, v.type); if (v.kind !== 'input') assign.add(v.name); } if (!['int', 'real', 'bool'].includes(v.type)) P('badtype', 'error', [], { name: v.name }); }
  for (const e of c.events) { if (!IDENT.test(e)) P('badname', 'error', [], { name: e }); }
  if (new Set(c.events).size !== c.events.length) P('dupevent', 'error');
  const ids = new Set();
  for (const s of c.states) { if (ids.has(s.id)) P('dupstate', 'error', [s.id]); ids.add(s.id); if (!IDENT.test(s.name || '')) P('badname', 'error', [s.id], { name: s.name }); if (s.parent !== null && s.parent !== undefined && !states.has(s.parent)) P('noparent', 'error', [s.id]); }
  // cycles in the parent chain
  for (const s of c.states) { let n = s, k = 0; while (n && n.parent != null && k++ < 500) n = states.get(n.parent); if (k >= 500) { P('parentcycle', 'error', [s.id]); break; } }
  const kids = (id) => c.states.filter((s) => (s.parent == null ? null : s.parent) === id);
  for (const parent of [null, ...c.states.map((s) => s.id)]) {
    const ch = kids(parent); if (!ch.length) continue;
    const ini = ch.filter((s) => s.initial);
    if (ini.length !== 1) P(ini.length ? 'manyinitial' : 'noinitial', 'error', parent === null ? ch.map((s) => s.id) : [parent]);
    const names = new Set(); for (const s of ch) { if (names.has(s.name)) P('dupname', 'error', [s.id], { name: s.name }); names.add(s.name); }
  }
  for (const s of c.states) for (const k of ['entry', 'during', 'exit']) { const r = parseActions(s[k], scope, assign); if (!r.ok) P('actionbad', 'error', [s.id], { where: k, ...r.error.vars, why: r.error.code }); }
  for (const t of c.transitions) {
    if (!states.has(t.from) || !states.has(t.to)) { P('transend', 'error', [t.id]); continue; }
    if (t.event && !c.events.includes(t.event)) P('noevent', 'error', [t.id], { event: t.event });
    if (String(t.guard || '').trim()) { const r = parseExpr(t.guard, scope); if (!r.ok) P('guardbad', 'error', [t.id], { why: r.error.code, ...r.error.vars }); }
    const r = parseActions(t.action, scope, assign); if (!r.ok) P('actionbad', 'error', [t.id], { where: 'transition', why: r.error.code, ...r.error.vars });
  }
  if (!problems.some((p) => p.severity === 'error')) {
    // reachability by the transition graph and the nesting (entering a state enters its initial children; entering a child means its parents are active)
    const reach = new Set(); const q = []; const enter = (id) => { let n = states.get(id); const chain = []; while (n) { chain.push(n.id); n = n.parent != null ? states.get(n.parent) : null; } for (const x of chain) reach.add(x); let cur = states.get(id); for (;;) { const ch = kids(cur.id); if (!ch.length) break; cur = ch.find((s) => s.initial); reach.add(cur.id); } return cur.id; };
    const start = kids(null).find((s) => s.initial); const first = enter(start.id); q.push(first);
    const seen = new Set();
    while (q.length) { const leaf = q.shift(); if (seen.has(leaf)) continue; seen.add(leaf); let n = states.get(leaf); while (n) { for (const t of c.transitions) if (t.from === n.id) q.push(enter(t.to)); n = n.parent != null ? states.get(n.parent) : null; } }
    for (const s of c.states) if (!reach.has(s.id)) P('unreachable', 'warning', [s.id], { name: s.name });
    // a transition that can never fire: an earlier one of the same state or a more inner state has the same event and no guard
    for (const s of c.states) { const mine = c.transitions.filter((t) => t.from === s.id); mine.forEach((t, i) => { for (let j = 0; j < i; j++) if (mine[j].event === t.event && !String(mine[j].guard || '').trim()) { P('shadowed', 'warning', [t.id, mine[j].id]); break; } }); }
    // a leaf that nothing leaves (a dead end) is only a notice
    for (const s of c.states) if (!kids(s.id).length && !c.transitions.some((t) => { let n = s; while (n) { if (n.id === t.from) return true; n = n.parent != null ? states.get(n.parent) : null; } return false; })) P('deadend', 'info', [s.id], { name: s.name });
  }
  return { ok: !problems.some((p) => p.severity === 'error'), problems };
}

// ---------------------------------------------------------------------------------------------------- the machine, shared by the simulation and the structure the C code follows
function build(c) {
  const states = byId(c.states), scope = new Map(c.vars.map((v) => [v.name, v.type])), assign = new Set(c.vars.filter((v) => v.kind !== 'input').map((v) => v.name));
  const kids = (id) => c.states.filter((s) => (s.parent == null ? null : s.parent) === id);
  const chain = (id) => { const out = []; let n = states.get(id); while (n) { out.push(n); n = n.parent != null ? states.get(n.parent) : null; } return out; };   // leaf first
  const leafOf = (id) => { let cur = states.get(id); for (;;) { const ch = kids(cur.id); if (!ch.length) return cur; cur = ch.find((s) => s.initial); } };
  const act = (src) => parseActions(src, scope, assign).list;
  const exprOf = (g) => (String(g || '').trim() ? parseExpr(g, scope).ast : null);
  const info = new Map(c.states.map((s) => [s.id, { entry: act(s.entry), during: act(s.during), exit: act(s.exit) }]));
  const trans = c.transitions.map((t) => ({ ...t, guardAst: exprOf(t.guard), actions: act(t.action) }));
  const lca = (a, b) => { const A = chain(a).map((s) => s.id), B = new Set(chain(b).map((s) => s.id)); return A.find((x) => B.has(x)) ?? null; };
  /** For a transition from state `from` to `to` (taken while the active leaf is `leaf`): { exits: [state ids inner first], enters: [state ids outer first], target leaf }. */
  const plan = (leaf, t) => {
    let top = lca(t.from, t.to); const L = chain(leaf).map((s) => s.id);
    // a transition to itself or to an ancestor of its source leaves and re-enters the target: the common ancestor is then the target's parent
    if (top === t.to) top = states.get(t.to).parent ?? null;
    const exits = []; for (const id of L) { if (id === top) break; exits.push(id); }
    const enters = []; const down = chain(t.to).map((s) => s.id).reverse(); const from = top === null ? 0 : down.indexOf(top) + 1; for (const id of down.slice(from)) enters.push(id);
    const target = leafOf(t.to); for (let cur = target; cur.id !== t.to;) { cur = states.get(cur.parent); } // sanity
    const below = []; for (let cur = states.get(t.to); kids(cur.id).length;) { cur = kids(cur.id).find((s) => s.initial); below.push(cur.id); }
    return { exits, enters: [...enters, ...below], leaf: target.id };
  };
  return { states, scope, kids, chain, leafOf, info, trans, plan, start: kids(null).find((s) => s.initial) };
}

// ---------------------------------------------------------------------------------------------------- evaluation (the same rules as the C code)
const i32 = (x) => x | 0;
function evalAst(a, vars, scope) {
  switch (a.t) {
    case 'num': return a.v;
    case 'bool': return a.v ? 1 : 0;
    case 'id': return vars[a.v];
    case 'un': { const v = evalAst(a.e, vars, scope); if (a.op === '!') return v === 0 ? 1 : 0; return typeOf(a, scope) === 'real' ? -v : i32(-v); }
    case 'cond': return evalAst(a.c, vars, scope) !== 0 ? evalAst(a.a, vars, scope) : evalAst(a.b, vars, scope);
    case 'call': { const v = a.args.map((x) => evalAst(x, vars, scope)); return a.f === 'abs' ? (typeOf(a, scope) === 'real' ? Math.abs(v[0]) : i32(Math.abs(v[0]))) : a.f === 'min' ? (v[0] < v[1] ? v[0] : v[1]) : (v[0] > v[1] ? v[0] : v[1]); }
    case 'bin': {
      if (a.op === '&&') return evalAst(a.l, vars, scope) !== 0 && evalAst(a.r, vars, scope) !== 0 ? 1 : 0;
      if (a.op === '||') return evalAst(a.l, vars, scope) !== 0 || evalAst(a.r, vars, scope) !== 0 ? 1 : 0;
      const l = evalAst(a.l, vars, scope), r = evalAst(a.r, vars, scope);
      switch (a.op) { case '<': return l < r ? 1 : 0; case '<=': return l <= r ? 1 : 0; case '>': return l > r ? 1 : 0; case '>=': return l >= r ? 1 : 0; case '==': return l === r ? 1 : 0; case '!=': return l !== r ? 1 : 0; default: break; }
      const real = typeOf(a, scope) === 'real';
      switch (a.op) {
        case '+': return real ? l + r : i32(l + r); case '-': return real ? l - r : i32(l - r); case '*': return real ? l * r : i32(Math.imul(l, r));
        case '/': return real ? l / r : r === 0 ? 0 : i32(Math.trunc(l / r)); case '%': return r === 0 ? 0 : i32(l % r);
        default: return 0;
      }
    }
    default: return 0;
  }
}
const coerce = (v, type) => (type === 'real' ? v : type === 'bool' ? (v !== 0 ? 1 : 0) : i32(Math.trunc(v)));
function runActions(list, vars, scope) {
  for (const a of list) {
    let v = evalAst(a.ast, vars, scope); const cur = vars[a.name];
    if (a.op !== '=') { const t = scope.get(a.name); const tmp = { t: 'bin', op: a.op[0], l: { t: 'id', v: a.name }, r: { t: 'num', v, real: true } }; void tmp; const real = t === 'real' || a.type === 'real'; const op = a.op[0]; v = op === '+' ? (real ? cur + v : i32(cur + v)) : op === '-' ? (real ? cur - v : i32(cur - v)) : op === '*' ? (real ? cur * v : i32(Math.imul(cur, v))) : (real ? cur / v : v === 0 ? 0 : i32(Math.trunc(cur / v))); }
    vars[a.name] = coerce(v, scope.get(a.name));
  }
}
export function simulate(chart, steps = []) {
  const v = validate(chart); if (!v.ok) return { ok: false, problems: v.problems, trace: [] };
  if (steps.length > CAPS.steps) return { ok: false, problems: [prob('caps', 'error')], trace: [] };
  const m = build(chart); const vars = {};
  for (const x of chart.vars) vars[x.name] = coerce(Number(x.init) || 0, x.type);
  const trace = []; const nameOf = (id) => m.chain(id).reverse().map((s) => s.name).join('.');
  // init
  const entered = []; let cur = m.start;
  for (;;) { runActions(m.info.get(cur.id).entry, vars, m.scope); entered.push(cur.id); const ch = m.kids(cur.id); if (!ch.length) break; cur = ch.find((s) => s.initial); }
  let leaf = cur.id;
  trace.push({ step: 0, event: null, leaf, path: nameOf(leaf), vars: { ...vars }, fired: null, exited: [], entered });
  steps.forEach((st, i) => {
    if (st.event && !chart.events.includes(st.event)) throw new Error('chart_unknown_event ' + st.event);
    for (const [k, val] of Object.entries(st.inputs || {})) { const d = chart.vars.find((x) => x.name === k && x.kind === 'input'); if (d) vars[k] = coerce(Number(val), d.type); }
    const ev = st.event || '';
    let fired = null, exited = [], ent = [];
    outer: for (const s of m.chain(leaf)) for (const t of m.trans) {
      if (t.from !== s.id) continue;
      if (t.event && t.event !== ev) continue;
      if (t.guardAst && evalAst(t.guardAst, vars, m.scope) === 0) continue;
      const p = m.plan(leaf, t);
      for (const id of p.exits) runActions(m.info.get(id).exit, vars, m.scope);
      runActions(t.actions, vars, m.scope);
      for (const id of p.enters) runActions(m.info.get(id).entry, vars, m.scope);
      leaf = p.leaf; fired = t.id; exited = p.exits; ent = p.enters; break outer;
    }
    if (fired === null) for (const s of m.chain(leaf).slice().reverse()) runActions(m.info.get(s.id).during, vars, m.scope);
    trace.push({ step: i + 1, event: st.event || null, leaf, path: nameOf(leaf), vars: { ...vars }, fired, exited, entered: ent });
  });
  return { ok: true, problems: v.problems, trace };
}

// ---------------------------------------------------------------------------------------------------- the picture
/** Boxes for the nesting (siblings side by side, children inside the parent) and a straight arrow for each transition. */
export function layout(chart) {
  const m = build(chart); const PAD = 14, HEAD = 22, W = 120, H = 34, GAP = 16;
  const size = new Map();
  const measure = (s) => { const ch = m.kids(s.id); if (!ch.length) { size.set(s.id, { w: W, h: H }); return size.get(s.id); } let w = PAD, h = 0; for (const k of ch) { const z = measure(k); w += z.w + GAP; h = Math.max(h, z.h); } size.set(s.id, { w: Math.max(W, w - GAP + PAD), h: HEAD + h + PAD }); return size.get(s.id); };
  const boxes = new Map(); let x0 = GAP, H0 = 0;
  const place = (s, x, y, depth) => { const z = size.get(s.id); boxes.set(s.id, { id: s.id, name: s.name, x, y, w: z.w, h: z.h, depth, leaf: !m.kids(s.id).length }); let cx = x + PAD; for (const k of m.kids(s.id)) { place(k, cx, y + HEAD, depth + 1); cx += size.get(k.id).w + GAP; } };
  const top = m.kids(null); for (const s of top) measure(s);
  for (const s of top) { place(s, x0, GAP, 0); x0 += size.get(s.id).w + GAP; H0 = Math.max(H0, size.get(s.id).h); }
  const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  const edgePt = (a, b) => { const [ax, ay] = mid(a), [bx, by] = mid(b); const dx = bx - ax, dy = by - ay; const k = (bx2) => Math.min(Math.abs(dx) > 1e-9 ? (a.w / 2) / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? (a.h / 2) / Math.abs(dy) : Infinity); void k; return [ax, ay]; };
  const edges = chart.transitions.map((t) => {
    const a = boxes.get(t.from), b = boxes.get(t.to); if (!a || !b) return null;
    if (t.from === t.to) return { id: t.id, from: t.from, to: t.to, pts: [[a.x + a.w, a.y + a.h / 2 - 6], [a.x + a.w + 14, a.y + a.h / 2 - 6], [a.x + a.w + 14, a.y + a.h / 2 + 6], [a.x + a.w, a.y + a.h / 2 + 6]], self: true };
    const [ax, ay] = edgePt(a, b), [bx, by] = edgePt(b, a);
    // leave and arrive at the box edge on the side facing the other box
    const out = (p, q, bb) => { const cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2; const dx = q[0] - cx, dy = q[1] - cy; const sx = dx === 0 ? Infinity : (bb.w / 2) / Math.abs(dx), sy = dy === 0 ? Infinity : (bb.h / 2) / Math.abs(dy); const s = Math.min(sx, sy); return [cx + dx * s, cy + dy * s]; };
    return { id: t.id, from: t.from, to: t.to, pts: [out([ax, ay], [bx, by], a), out([bx, by], [ax, ay], b)] };
  }).filter(Boolean);
  return { boxes: [...boxes.values()], edges, width: x0, height: H0 + 2 * GAP };
}

// ---------------------------------------------------------------------------------------------------- C99
const CT = { int: 'int32_t', real: 'double', bool: 'bool' };
const lit = (x) => { let s = String(x); if (!/[.eE]/.test(s)) s += '.0'; return x < 0 ? '(' + s + ')' : s; };
function cExpr(a, scope, cx) {
  switch (a.t) {
    case 'num': return a.real ? lit(a.v) : (a.v < 0 ? '(' + a.v + ')' : String(a.v)) + (a.v > 2147483647 ? 'LL' : '');
    case 'bool': return a.v ? 'true' : 'false';
    case 'id': return cx.v(a.v);
    case 'un': return a.op === '!' ? `(!${cExpr(a.e, scope, cx)})` : `(-${cExpr(a.e, scope, cx)})`;
    case 'cond': return `(${cExpr(a.c, scope, cx)} ? ${cExpr(a.a, scope, cx)} : ${cExpr(a.b, scope, cx)})`;
    case 'call': { const t = typeOf(a, scope); const arg = a.args.map((x) => cExpr(x, scope, cx)); return a.f === 'abs' ? (t === 'real' ? `fabs(${arg[0]})` : `(${arg[0]} < 0 ? (-${arg[0]}) : ${arg[0]})`) : a.f === 'min' ? `(${arg[0]} < ${arg[1]} ? ${arg[0]} : ${arg[1]})` : `(${arg[0]} > ${arg[1]} ? ${arg[0]} : ${arg[1]})`; }
    case 'bin': {
      const l = cExpr(a.l, scope, cx), r = cExpr(a.r, scope, cx); const real = typeOf(a, scope) === 'real';
      if (a.op === '/' && !real) return `(${r} != 0 ? (${l} / ${r}) : 0)`;
      if (a.op === '%') return `(${r} != 0 ? (${l} % ${r}) : 0)`;
      return `(${l} ${a.op} ${r})`;
    }
    default: return '0';
  }
}
export function generateC(chart, o = {}) {
  const v = validate(chart); const name = String(o.name || chart.name || 'chart').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 24) || 'chart';
  if (!v.ok) return { ok: false, problems: v.problems, name };
  const m = build(chart), N = name.toUpperCase();
  const inputs = chart.vars.filter((x) => x.kind === 'input'), data = chart.vars.filter((x) => x.kind !== 'input');
  const cx = { v: (n) => (m.scope.get(n) !== undefined && inputs.some((x) => x.name === n) ? 'in->' + n : 'c->' + n) };
  const sid = (id) => `${N}_S_${m.states.get(id).name.toUpperCase()}_${id}`.replace(/[^A-Z0-9_]/g, '_');
  const leaves = chart.states.filter((s) => !m.kids(s.id).length);
  const L = [];
  const pre = (list, ind) => list.map((a) => { const t = m.scope.get(a.name); const tgt = cx.v(a.name); let e = cExpr(a.ast, m.scope, cx); if (a.op !== '=') { const op = a.op[0]; const base = tgt; e = op === '/' && t !== 'real' && a.type !== 'real' ? `(${e} != 0 ? (${base} / ${e}) : 0)` : `(${base} ${op} ${e})`; } if (t === 'int') e = a.type === 'real' || a.op !== '=' && false ? `(int32_t)(${e})` : (a.type === 'real' ? `(int32_t)(${e})` : e); if (t === 'bool') e = `(${e} != 0)`; if (t === 'int' && a.op !== '=' && a.type === 'real') e = `(int32_t)(${e})`; return `${ind}${tgt} = ${e};`; });
  const header = [
    `/* ${name}.h — made by the CadCraft block diagram add-on from the chart "${chart.name}". Do not edit: make it again from the chart. */`,
    `#ifndef ${N}_H`, `#define ${N}_H`, `#include <stdbool.h>`, `#include <stdint.h>`, ``,
    `typedef enum {`, ...chart.states.map((s, i) => `    ${sid(s.id)} = ${i}${i < chart.states.length - 1 ? ',' : ''}`), `} ${name}_state_t;`, ``,
    `typedef enum {`, `    ${N}_EV_NONE = 0,`, ...chart.events.map((e, i) => `    ${N}_EV_${e.toUpperCase()} = ${i + 1}${i < chart.events.length - 1 ? ',' : ''}`), `} ${name}_event_t;`, ``,
    `typedef struct {`, ...(inputs.length ? inputs.map((x) => `    ${CT[x.type]} ${x.name};`) : ['    int32_t unused;']), `} ${name}_in_t;`, ``,
    `typedef struct {`, `    ${name}_state_t state;   /* the active leaf */`, ...data.map((x) => `    ${CT[x.type]} ${x.name};`), `} ${name}_t;`, ``,
    `void ${name}_init(${name}_t *c);`, `void ${name}_step(${name}_t *c, ${name}_event_t ev, const ${name}_in_t *in);`, ``, `#endif`, ``,
  ].join('\n');
  L.push(`/* ${name}.c — made by the CadCraft block diagram add-on from the chart "${chart.name}". Do not edit: make it again from the chart. */`, `#include <math.h>`, `#include "${name}.h"`, ``);
  // init
  const initPath = []; { let cur = m.start; for (;;) { initPath.push(cur.id); const ch = m.kids(cur.id); if (!ch.length) break; cur = ch.find((s) => s.initial); } }
  L.push(`void ${name}_init(${name}_t *c)`, `{`); // i18n-ignore: generated C source: text written into a file a C compiler reads
  if (inputs.length) L.push(`    const ${name}_in_t zero_in = { ${inputs.map((x) => x.type === 'real' ? '0.0' : x.type === 'bool' ? 'false' : '0').join(', ')} };`, `    const ${name}_in_t *in = &zero_in;`);
  for (const x of data) L.push(`    c->${x.name} = ${x.type === 'bool' ? (Number(x.init) ? 'true' : 'false') : x.type === 'real' ? lit(Number(x.init) || 0) : String(Math.trunc(Number(x.init) || 0))};`);
  if (!inputs.length) L.push(`    (void)c;`);
  for (const id of initPath) L.push(...pre(m.info.get(id).entry, '    '));
  if (inputs.length) L.push(`    (void)in;`);
  L.push(`    c->state = ${sid(initPath[initPath.length - 1])};`, `}`, ``);
  // step
  const evOf = (t) => (t.event ? `ev == ${N}_EV_${t.event.toUpperCase()}` : null);
  L.push(`void ${name}_step(${name}_t *c, ${name}_event_t ev, const ${name}_in_t *in)`, `{`, `    bool fired = false;`, ``, `    switch (c->state) {`); // i18n-ignore: generated C source: text written into a file a C compiler reads
  for (const lf of leaves) {
    L.push(`    case ${sid(lf.id)}:`); // i18n-ignore: generated C source: text written into a file a C compiler reads
    for (const s of m.chain(lf.id)) for (const t of m.trans) {
      if (t.from !== s.id) continue;
      const p = m.plan(lf.id, t); const cond = [!t.guardAst && !t.event ? null : null, 'fired == false', evOf(t), t.guardAst ? cExpr(t.guardAst, m.scope, cx) : null].filter(Boolean).join(' && ');
      L.push(`        if (${cond}) {`);
      for (const id of p.exits) L.push(...pre(m.info.get(id).exit, '            '));
      L.push(...pre(t.actions, '            '));
      for (const id of p.enters) L.push(...pre(m.info.get(id).entry, '            '));
      L.push(`            c->state = ${sid(p.leaf)};`, `            fired = true;`, `        }`);
    }
    const dur = m.chain(lf.id).slice().reverse().flatMap((s) => pre(m.info.get(s.id).during, '            '));
    if (dur.length) L.push(`        if (fired == false) {`, ...dur, `        }`);
    L.push(`        break;`);
  }
  L.push(`    default:`, `        break;`, `    }`, `    (void)fired;`, `    (void)ev;`, `    (void)in;`, `}`, ``);
  const source = L.join('\n');
  return { ok: true, problems: v.problems, name, N, header, source, files: { [name + '.h']: header, [name + '.c']: source }, inputs: inputs.map((x) => x.name), inputTypes: inputs.map((x) => x.type), data: data.map((x) => x.name), dataTypes: data.map((x) => x.type), eventNames: chart.events.slice(), states: chart.states.map((s) => ({ id: s.id, enum: sid(s.id) })), leaves: leaves.map((s) => s.id), ids: Object.fromEntries(chart.states.map((s, i) => [s.id, i])) };
}
/** A main() that replays `steps` and compares the state and every data variable with `expected` (a trace from simulate()); exit status 0 = equal. With `print`, prints them instead. */
export function harness(gen, chart, { steps = [], expected = null } = {}) {
  const n = gen.name, N = gen.N, inputs = chart.vars.filter((x) => x.kind === 'input'), data = chart.vars.filter((x) => x.kind !== 'input');
  const L = [`/* test main for ${n}: replays ${steps.length} steps. */`, `#include <stdio.h>`, `#include <math.h>`, `#include "${n}.h"`, ``, `int main(int argc, char **argv)`, `{`, `    (void)argv;`, `    ${n}_t c;`, `    ${n}_in_t in;`, `    int bad = 0;`, `    int print = (argc > 1) ? 1 : 0;`, `    ${n}_init(&c);`]; // i18n-ignore: generated C source: text written into a file a C compiler reads
  if (inputs.length) for (const x of inputs) L.push(`    in.${x.name} = ${x.type === 'real' ? '0.0' : x.type === 'bool' ? 'false' : '0'};`); else L.push(`    in.unused = 0;`);
  const dump = (i, exp) => { L.push(`    ${exp ? '' : ''}if (print != 0) { (void)printf("%d %d${data.map((x) => x.type === 'real' ? ' %.17g' : ' %d').join('')}\\n", ${i}, (int)c.state${data.map((x) => x.type === 'real' ? `, c.${x.name}` : `, (int)c.${x.name}`).join('')}); }`); if (exp) { L.push(`    if (c.state != ${gen.states.find((s) => s.id === exp.leaf).enum}) { bad++; }`); for (const x of data) { const val = exp.vars[x.name]; L.push(x.type === 'real' ? `    if (fabs(c.${x.name} - ${lit(val)}) > 1e-9) { bad++; }` : `    if (c.${x.name} != ${x.type === 'bool' ? (val ? 'true' : 'false') : (val < 0 ? '(' + val + ')' : val)}) { bad++; }`); } } }; // i18n-ignore: generated C source: text written into a file a C compiler reads
  dump(0, expected ? expected[0] : null);
  steps.forEach((st, i) => {
    for (const x of inputs) if (st.inputs && x.name in st.inputs) L.push(`    in.${x.name} = ${x.type === 'real' ? lit(Number(st.inputs[x.name])) : x.type === 'bool' ? (Number(st.inputs[x.name]) ? 'true' : 'false') : (Number(st.inputs[x.name]) < 0 ? '(' + Math.trunc(Number(st.inputs[x.name])) + ')' : Math.trunc(Number(st.inputs[x.name])))};`);
    L.push(`    ${n}_step(&c, ${st.event ? N + '_EV_' + st.event.toUpperCase() : N + '_EV_NONE'}, &in);`);
    dump(i + 1, expected ? expected[i + 1] : null);
  });
  L.push(`    if (print != 0) { return 0; }`, `    (void)puts(bad == 0 ? "ok" : "differs");`, `    return (bad == 0) ? 0 : 1;`, `}`, ``);
  return L.join('\n');
}
export const toJSON = (c) => JSON.stringify(c, null, 1);
export function fromJSON(raw) {
  let c; try { c = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return { ok: false, problems: [prob('json', 'error')] }; }
  if (!c || c.format !== FORMAT) return { ok: false, problems: [prob('format', 'error')] };
  const out = { ...newChart(c.name), ...c, vars: Array.isArray(c.vars) ? c.vars : [], events: Array.isArray(c.events) ? c.events : [], states: Array.isArray(c.states) ? c.states : [], transitions: Array.isArray(c.transitions) ? c.transitions : [] };
  const v = validate(out); return { ok: v.ok, chart: out, problems: v.problems };
}
