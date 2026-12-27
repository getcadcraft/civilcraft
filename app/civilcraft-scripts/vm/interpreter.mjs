/* SPDX-License-Identifier: Apache-2.0 */
/**
 * interpreter.mjs — bounded interpreter for the CivilCraft Python subset (ABI 1).
 *
 * No eval, no Function, no dynamic imports, no filesystem, clock, randomness or network.
 * Only the injected `command(name, args)` callback can reach host capabilities, and only
 * through the plugin's own allowlist. Every expression and loop iteration consumes fuel.
 */

export const VM_LIMITS = Object.freeze({
  fuel: 200000,
  timeoutMs: 15000,
  maxLines: 2000,
  maxOutputChars: 512 * 1024,
  maxDepth: 24,
  maxLoopIterations: 5000,
  maxSourceChars: 128 * 1024,
});

const BLOCKED_NAMES = new Set([
  '__proto__', 'prototype', 'constructor', 'import', 'open', 'exec', 'eval',
  'compile', 'globals', 'locals', 'getattr', 'setattr', 'delattr', 'input',
]);
const ALLOWED_METHODS = new Set(['get', 'keys', 'values', 'items', 'append']);

class VmError extends Error {
  constructor(type, message, line = 0) {
    super(message);
    this.type = type;
    this.line = line;
  }
}

const TOKEN_RE = /^\s*(?:("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(==|!=|<=|>=|\/\/|\*\*|[+\-*/%<>=()[\]{},.:])|#.*$)/;

function tokenize(line, lineNo) {
  const out = [];
  let rest = line;
  while (rest.trim()) {
    const ws = rest.match(/^\s+/);
    if (ws) rest = rest.slice(ws[0].length);
    if (!rest || rest.startsWith('#')) break;
    const m = TOKEN_RE.exec(rest);
    if (!m) throw new VmError('SyntaxError', 'unexpected token: ' + rest.slice(0, 40), lineNo);
    const [full, str, num, ident, op] = m;
    if (str) out.push({ t: 'str', v: parseString(str), line: lineNo });
    else if (num) out.push({ t: 'num', v: Number(num), line: lineNo });
    else if (ident) out.push({ t: 'ident', v: ident, line: lineNo });
    else if (op) out.push({ t: 'op', v: op, line: lineNo });
    else throw new VmError('SyntaxError', 'unexpected token: ' + full, lineNo);
    rest = rest.slice(m[0].length);
  }
  return out;
}

function parseString(raw) {
  const quote = raw[0];
  const body = raw.slice(1, -1);
  return body.replace(/\\(n|t|r|\\|"|')/g, (_, c) => (
    c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c
  ));
}

function bracketDelta(line) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#') break;
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
  }
  return depth;
}

function prepareLines(source) {
  if (typeof source !== 'string') throw new VmError('ValueError', 'source must be a string');
  if (source.length > VM_LIMITS.maxSourceChars) throw new VmError('LimitError', 'source exceeds the size limit');
  const physical = source.replace(/\r\n?/g, '\n').split('\n');
  const rows = [];
  let inDoc = false;
  let pending = null;
  let depth = 0;
  for (let i = 0; i < physical.length; i++) {
    const text = physical[i];
    const trimmed = text.trim();
    if (pending) {
      pending.text += ' ' + trimmed;
      depth += bracketDelta(trimmed);
      if (depth <= 0) {
        const tokens = tokenize(pending.text, pending.line);
        if (tokens.length) rows.push({ indent: pending.indent, tokens, line: pending.line });
        pending = null;
        depth = 0;
      }
      continue;
    }
    if (inDoc) {
      if (trimmed.includes('"""')) inDoc = false;
      continue;
    }
    if (trimmed.startsWith('"""')) {
      if (trimmed.slice(3).includes('"""')) continue;
      inDoc = true;
      continue;
    }
    if (/^\s*#/.test(text) || !trimmed) continue;
    const line = i + 1;
    const indent = text.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    const delta = bracketDelta(text);
    if (delta > 0) { pending = { text, indent, line }; depth = delta; continue; }
    const tokens = tokenize(text, line);
    if (tokens.length) rows.push({ indent, tokens, line });
  }
  if (pending) throw new VmError('SyntaxError', 'unclosed bracket', pending.line);
  return rows;
}

class Parser {
  constructor(rows) { this.rows = rows; }

  block(pos, indent) {
    const stmts = [];
    while (pos < this.rows.length && this.rows[pos].indent >= indent) {
      const row = this.rows[pos];
      if (row.indent !== indent) throw new VmError('IndentationError', 'unexpected indentation', row.line);
      const parsed = this.statement(pos, indent);
      stmts.push(parsed.node);
      pos = parsed.next;
    }
    return { stmts, pos };
  }

  statement(pos, indent) {
    const row = this.rows[pos];
    const t = row.tokens;
    const line = row.line;
    const endOfLine = (i) => {
      if (i < t.length && t[i].t === 'op' && t[i].v === ':') return i + 1;
      throw new VmError('SyntaxError', 'expected ":" at end of statement', line);
    };
    const takeExpr = (from, to) => {
      const p = new ExprParser(t.slice(from, to), line);
      const e = p.parse();
      if (p.pos !== to - from) throw new VmError('SyntaxError', 'unexpected tokens in expression', line);
      return e;
    };
    const bodyOf = (next) => {
      if (next >= this.rows.length || this.rows[next].indent <= indent) {
        throw new VmError('IndentationError', 'expected an indented block', line);
      }
      return this.block(next, this.rows[next].indent);
    };

    if (t[0].t === 'ident' && t[0].v === 'if') {
      const colon = t.findIndex((x, i) => i > 0 && x.t === 'op' && x.v === ':');
      if (colon < 2) throw new VmError('SyntaxError', 'malformed if statement', line);
      const branches = [];
      let cur = pos;
      let cond = takeExpr(1, colon);
      let body = bodyOf(pos + 1);
      branches.push({ cond, body: body.stmts });
      cur = body.pos;
      while (cur < this.rows.length && this.rows[cur].indent === indent) {
        const r = this.rows[cur];
        if (r.tokens[0].t === 'ident' && r.tokens[0].v === 'elif') {
          const c2 = r.tokens.findIndex((x, i) => i > 0 && x.t === 'op' && x.v === ':');
          if (c2 < 2) throw new VmError('SyntaxError', 'malformed elif statement', r.line);
          const ep = new ExprParser(r.tokens.slice(1, c2), r.line);
          const cond2 = ep.parse();
          const b2 = bodyOf(cur + 1);
          branches.push({ cond: cond2, body: b2.stmts });
          cur = b2.pos;
          continue;
        }
        if (r.tokens[0].t === 'ident' && r.tokens[0].v === 'else') {
          if (r.tokens.length !== 2 || r.tokens[1].v !== ':') throw new VmError('SyntaxError', 'malformed else statement', r.line);
          const b3 = bodyOf(cur + 1);
          branches.push({ cond: null, body: b3.stmts });
          cur = b3.pos;
          break;
        }
        break;
      }
      return { node: { k: 'if', branches }, next: cur };
    }

    if (t[0].t === 'ident' && t[0].v === 'for') {
      if (t.length < 5 || t[1].t !== 'ident' || t[2].v !== 'in') {
        throw new VmError('SyntaxError', 'malformed for statement', line);
      }
      const colon = t.findIndex((x, i) => i > 3 && x.t === 'op' && x.v === ':');
      if (colon < 4) throw new VmError('SyntaxError', 'expected ":" in for statement', line);
      const expr = takeExpr(3, colon);
      endOfLine(colon);
      const body = bodyOf(pos + 1);
      return { node: { k: 'for', name: t[1].v, expr, body: body.stmts }, next: body.pos };
    }

    if (t[0].t === 'ident' && t[0].v === 'return') {
      const expr = t.length > 1 ? takeExpr(1, t.length) : { k: 'lit', v: null };
      return { node: { k: 'return', expr }, next: pos + 1 };
    }

    if (t[0].t === 'ident' && t[0].v === 'print') {
      if (t[1]?.v !== '(' || t[t.length - 1]?.v !== ')') throw new VmError('SyntaxError', 'malformed print()', line);
      const p = new ExprParser(t.slice(2, t.length - 1), line);
      const args = [];
      if (p.pos < p.toks.length) {
        do { args.push(p.parse()); } while (p.eat(','));
      }
      return { node: { k: 'print', args, line }, next: pos + 1 };
    }

    if (t[0].t === 'ident' && t[1]?.t === 'op' && t[1].v === '=') {
      const name = t[0].v;
      if (BLOCKED_NAMES.has(name)) throw new VmError('NameError', 'name is not allowed: ' + name, line);
      const expr = takeExpr(2, t.length);
      return { node: { k: 'assign', name, expr }, next: pos + 1 };
    }

    const expr = takeExpr(0, t.length);
    return { node: { k: 'expr', expr }, next: pos + 1 };
  }
}

class ExprParser {
  constructor(toks, line) { this.toks = toks; this.pos = 0; this.line = line; }
  peek() { return this.toks[this.pos]; }
  eat(op) {
    const t = this.peek();
    if (t && t.t === 'op' && t.v === op) { this.pos++; return true; }
    return false;
  }
  parse() { return this.orExpr(); }
  orExpr() {
    let left = this.andExpr();
    while (this.peek()?.t === 'ident' && this.peek().v === 'or') {
      this.pos++; left = { k: 'bin', op: 'or', l: left, r: this.andExpr() };
    }
    return left;
  }
  andExpr() {
    let left = this.cmpExpr();
    while (this.peek()?.t === 'ident' && this.peek().v === 'and') {
      this.pos++; left = { k: 'bin', op: 'and', l: left, r: this.cmpExpr() };
    }
    return left;
  }
  cmpExpr() {
    let left = this.addExpr();
    for (;;) {
      const t = this.peek();
      if (t?.t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.v)) {
        this.pos++; left = { k: 'bin', op: t.v, l: left, r: this.addExpr() };
      } else if (t?.t === 'ident' && t.v === 'in') {
        this.pos++; left = { k: 'bin', op: 'in', l: left, r: this.addExpr() };
      } else break;
    }
    return left;
  }
  addExpr() {
    let left = this.mulExpr();
    while (this.peek()?.t === 'op' && ['+', '-'].includes(this.peek().v)) {
      const op = this.toks[this.pos++].v;
      left = { k: 'bin', op, l: left, r: this.mulExpr() };
    }
    return left;
  }
  mulExpr() {
    let left = this.unary();
    while (this.peek()?.t === 'op' && ['*', '/', '//', '%'].includes(this.peek().v)) {
      const op = this.toks[this.pos++].v;
      left = { k: 'bin', op, l: left, r: this.unary() };
    }
    return left;
  }
  unary() {
    const t = this.peek();
    if (t?.t === 'op' && ['-', '+'].includes(t.v)) { this.pos++; return { k: 'unary', op: t.v, e: this.unary() }; }
    if (t?.t === 'ident' && t.v === 'not') { this.pos++; return { k: 'unary', op: 'not', e: this.unary() }; }
    return this.postfix();
  }
  postfix() {
    let node = this.primary();
    for (;;) {
      if (this.eat('.')) {
        const name = this.peek();
        if (name?.t !== 'ident') throw new VmError('SyntaxError', 'expected attribute name', this.line);
        this.pos++;
        node = { k: 'attr', obj: node, name: name.v };
      } else if (this.eat('(')) {
        const args = [];
        const kwargs = {};
        if (!this.eat(')')) {
          for (;;) {
            if (this.peek()?.t === 'ident' && this.toks[this.pos + 1]?.v === '=') {
              const key = this.toks[this.pos++].v;
              this.pos++;
              kwargs[key] = this.parse();
            } else args.push(this.parse());
            if (this.eat(',')) continue;
            if (this.eat(')')) break;
            throw new VmError('SyntaxError', 'expected ")" in call', this.line);
          }
        }
        node = { k: 'call', fn: node, args, kwargs };
      } else if (this.eat('[')) {
        const key = this.parse();
        if (!this.eat(']')) throw new VmError('SyntaxError', 'expected "]"', this.line);
        node = { k: 'index', obj: node, key };
      } else break;
    }
    return node;
  }
  primary() {
    const t = this.peek();
    if (!t) throw new VmError('SyntaxError', 'unexpected end of expression', this.line);
    if (t.t === 'str' || t.t === 'num') { this.pos++; return { k: 'lit', v: t.v }; }
    if (t.t === 'ident') {
      this.pos++;
      if (t.v === 'True') return { k: 'lit', v: true };
      if (t.v === 'False') return { k: 'lit', v: false };
      if (t.v === 'None') return { k: 'lit', v: null };
      if (BLOCKED_NAMES.has(t.v)) throw new VmError('NameError', 'name is not allowed: ' + t.v, this.line);
      return { k: 'var', name: t.v };
    }
    if (this.eat('(')) {
      const e = this.parse();
      if (!this.eat(')')) throw new VmError('SyntaxError', 'expected ")"', this.line);
      return e;
    }
    if (this.eat('[')) {
      const items = [];
      if (!this.eat(']')) {
        do { items.push(this.parse()); } while (this.eat(','));
        if (!this.eat(']')) throw new VmError('SyntaxError', 'expected "]"', this.line);
      }
      return { k: 'list', items };
    }
    if (this.eat('{')) {
      const pairs = [];
      if (!this.eat('}')) {
        do {
          const key = this.parse();
          if (!this.eat(':')) throw new VmError('SyntaxError', 'expected ":" in dict', this.line);
          pairs.push([key, this.parse()]);
        } while (this.eat(','));
        if (!this.eat('}')) throw new VmError('SyntaxError', 'expected "}"', this.line);
      }
      return { k: 'dict', pairs };
    }
    throw new VmError('SyntaxError', 'unexpected token: ' + String(t.v), this.line);
  }
}

const pyStr = (v) => {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (Array.isArray(v)) return '[' + v.map(pyStr).join(', ') + ']';
  if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => k + ': ' + pyStr(x)).join(', ') + '}';
  return String(v);
};
const pyBool = (v) => {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === 'object') return Object.keys(v).length > 0;
  return !!v;
};

/**
 * Execute a Python-subset script.
 * @param {string} source script source
 * @param {object} opts { vars, command, limits, allowPrint }
 * @returns {Promise<{ok:boolean, output:string, lines:string[], error?:object, fuelUsed:number}>}
 */
export async function runScript(source, { vars = {}, command = null, limits = {} } = {}) {
  const cfg = { ...VM_LIMITS, ...limits };
  const started = typeof Date.now === 'function' ? Date.now() : 0;
  let fuel = 0;
  let output = '';
  const lines = [];
  const env = Object.create(null);
  env.vars = vars && typeof vars === 'object' ? vars : {};
  env.command = typeof command === 'function' ? command : () => ({ ok: false, error: 'command is not available' });

  const tick = (line = 0) => {
    fuel++;
    if (fuel > cfg.fuel) throw new VmError('FuelError', 'fuel limit exceeded', line);
    if (started && Date.now() - started > cfg.timeoutMs) throw new VmError('TimeoutError', 'execution timed out', line);
  };
  const emit = (text, line) => {
    if (lines.length >= cfg.maxLines) throw new VmError('LimitError', 'output line limit exceeded', line);
    const s = String(text);
    if (output.length + s.length + 1 > cfg.maxOutputChars) throw new VmError('LimitError', 'output size limit exceeded', line);
    lines.push(s);
    output += s + '\n';
  };
  const builtins = {
    str: (v) => pyStr(v),
    int: (v) => Math.trunc(Number(v)),
    float: (v) => Number(v),
    bool: (v) => pyBool(v),
    len: (v) => (Array.isArray(v) || typeof v === 'string' ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0)),
    range: (a, b, step = 1) => {
      const lo = b === undefined ? 0 : Number(a);
      const hi = b === undefined ? Number(a) : Number(b);
      const s = Number(step);
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || !s) throw new VmError('ValueError', 'invalid range');
      const out = [];
      if (s > 0) for (let i = lo; i < hi && out.length < cfg.maxLoopIterations; i += s) out.push(i);
      else for (let i = lo; i > hi && out.length < cfg.maxLoopIterations; i += s) out.push(i);
      return out;
    },
    min: (...xs) => (Array.isArray(xs[0]) ? Math.min(...xs[0]) : Math.min(...xs)),
    max: (...xs) => (Array.isArray(xs[0]) ? Math.max(...xs[0]) : Math.max(...xs)),
    sum: (xs, start = 0) => (Array.isArray(xs) ? xs.reduce((a, b) => a + Number(b), Number(start)) : Number(start)),
    round: (v, digits = 0) => {
      const f = 10 ** Math.max(0, Math.min(8, Number(digits)));
      return Math.round(Number(v) * f) / f;
    },
    abs: (v) => Math.abs(Number(v)),
    sorted: (xs) => (Array.isArray(xs) ? [...xs].sort((a, b) => String(a).localeCompare(String(b), 'en')) : []),
    list: (v) => (Array.isArray(v) ? [...v] : (v && typeof v === 'object' ? Object.keys(v) : (typeof v === 'string' ? [...v] : []))),
    dict: (v) => (v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {}),
    print: (...xs) => { emit(xs.map(pyStr).join(' '), 0); return null; },
  };

  const evalExpr = async (node, depth) => {
    tick(node.line || 0);
    if (depth > cfg.maxDepth) throw new VmError('RecursionError', 'expression nesting is too deep');
    switch (node.k) {
      case 'lit': return node.v;
      case 'var': {
        if (Object.prototype.hasOwnProperty.call(env, node.name)) return env[node.name];
        if (Object.prototype.hasOwnProperty.call(builtins, node.name)) return builtins[node.name];
        throw new VmError('NameError', 'name is not defined: ' + node.name);
      }
      case 'list': return Promise.all(node.items.map((x) => evalExpr(x, depth + 1)));
      case 'dict': {
        const out = {};
        for (const [k, v] of node.pairs) {
          const key = await evalExpr(k, depth + 1);
          out[String(key)] = await evalExpr(v, depth + 1);
        }
        return out;
      }
      case 'unary': {
        const v = await evalExpr(node.e, depth + 1);
        if (node.op === 'not') return !pyBool(v);
        return node.op === '-' ? -Number(v) : Number(v);
      }
      case 'bin': {
        if (node.op === 'and') return pyBool(await evalExpr(node.l, depth + 1)) ? await evalExpr(node.r, depth + 1) : false;
        if (node.op === 'or') return pyBool(await evalExpr(node.l, depth + 1)) ? true : await evalExpr(node.r, depth + 1);
        const l = await evalExpr(node.l, depth + 1);
        const r = await evalExpr(node.r, depth + 1);
        switch (node.op) {
          case '+':
            if (typeof l === 'string' || typeof r === 'string') {
              if (String(l).length + String(r).length > 65536) throw new VmError('ValueError', 'string too long');
              return String(l) + String(r);
            }
            if (Array.isArray(l) && Array.isArray(r)) return [...l, ...r];
            return Number(l) + Number(r);
          case '-': return Number(l) - Number(r);
          case '*': return typeof l === 'string' ? l.repeat(Math.max(0, Math.min(1000, Number(r)))) : Number(l) * Number(r);
          case '/': return Number(l) / Number(r);
          case '//': return Math.floor(Number(l) / Number(r));
          case '%': return Number(l) % Number(r);
          case '==': return l === r;
          case '!=': return l !== r;
          case '<': return l < r;
          case '<=': return l <= r;
          case '>': return l > r;
          case '>=': return l >= r;
          case 'in': return Array.isArray(r) ? r.includes(l) : (r && typeof r === 'object' ? Object.prototype.hasOwnProperty.call(r, l) : String(r).includes(String(l)));
          default: throw new VmError('SyntaxError', 'unknown operator: ' + node.op);
        }
      }
      case 'attr': {
        if (BLOCKED_NAMES.has(node.name)) throw new VmError('AttributeError', 'blocked attribute: ' + node.name);
        if (!ALLOWED_METHODS.has(node.name)) throw new VmError('AttributeError', 'attribute is not allowed: ' + node.name);
        const obj = await evalExpr(node.obj, depth + 1);
        return { __method: node.name, obj };
      }
      case 'call': {
        if (node.fn.k === 'attr') {
          const { __method, obj } = await evalExpr(node.fn, depth + 1);
          const args = await Promise.all(node.args.map((x) => evalExpr(x, depth + 1)));
          if (__method === 'get') {
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new VmError('TypeError', '.get() requires a dict');
            const key = String(args[0]);
            return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : (args.length > 1 ? args[1] : null);
          }
          if (__method === 'append') {
            if (!Array.isArray(obj)) throw new VmError('TypeError', '.append() requires a list');
            obj.push(args[0]);
            return null;
          }
          if (__method === 'keys') return obj && typeof obj === 'object' ? Object.keys(obj) : [];
          if (__method === 'values') return obj && typeof obj === 'object' ? Object.values(obj) : [];
          if (__method === 'items') return obj && typeof obj === 'object' ? Object.entries(obj).map(([k, v]) => [k, v]) : [];
        }
        const fn = await evalExpr(node.fn, depth + 1);
        const args = await Promise.all(node.args.map((x) => evalExpr(x, depth + 1)));
        const kwargs = {};
        for (const [k, v] of Object.entries(node.kwargs)) kwargs[k] = await evalExpr(v, depth + 1);
        if (typeof fn !== 'function') throw new VmError('TypeError', 'value is not callable');
        const result = await fn(...args, kwargs);
        return result === undefined ? null : result;
      }
      case 'index': {
        const obj = await evalExpr(node.obj, depth + 1);
        const key = await evalExpr(node.key, depth + 1);
        if (Array.isArray(obj)) return obj[Math.trunc(Number(key))] ?? null;
        if (obj && typeof obj === 'object') {
          if (BLOCKED_NAMES.has(String(key))) throw new VmError('KeyError', 'blocked key');
          return Object.prototype.hasOwnProperty.call(obj, String(key)) ? obj[String(key)] : null;
        }
        if (typeof obj === 'string') return obj[Math.trunc(Number(key))] ?? '';
        throw new VmError('TypeError', 'value is not indexable');
      }
      default: throw new VmError('SyntaxError', 'unknown expression node');
    }
  };

  const execBlock = async (stmts) => {
    for (const s of stmts) {
      tick(s.line || 0);
      if (s.k === 'assign') {
        if (BLOCKED_NAMES.has(s.name)) throw new VmError('NameError', 'name is not allowed: ' + s.name);
        env[s.name] = await evalExpr(s.expr, 0);
      } else if (s.k === 'print') {
        const vals = await Promise.all(s.args.map((a) => evalExpr(a, 0)));
        emit(vals.map(pyStr).join(' '), s.line);
      } else if (s.k === 'expr') {
        await evalExpr(s.expr, 0);
      } else if (s.k === 'return') {
        return { returned: await evalExpr(s.expr, 0) };
      } else if (s.k === 'if') {
        let matched = false;
        for (const br of s.branches) {
          if (br.cond === null || pyBool(await evalExpr(br.cond, 0))) {
            matched = true;
            const r = await execBlock(br.body);
            if (r && r.returned !== undefined) return r;
            break;
          }
        }
        if (!matched) continue;
      } else if (s.k === 'for') {
        const iterable = await evalExpr(s.expr, 0);
        const items = Array.isArray(iterable) ? iterable : (iterable && typeof iterable === 'object' ? Object.keys(iterable) : (typeof iterable === 'string' ? [...iterable] : []));
        let count = 0;
        for (const item of items) {
          if (++count > cfg.maxLoopIterations) throw new VmError('LimitError', 'loop iteration limit exceeded');
          tick();
          env[s.name] = item;
          const r = await execBlock(s.body);
          if (r && r.returned !== undefined) return r;
        }
      }
    }
    return null;
  };

  try {
    const rows = prepareLines(source);
    const parsed = new Parser(rows);
    const startIndent = rows.length ? rows[0].indent : 0;
    const { stmts } = parsed.block(0, startIndent);
    await execBlock(stmts);
    return { ok: true, output, lines, fuelUsed: fuel };
  } catch (err) {
    return {
      ok: false,
      output,
      lines,
      fuelUsed: fuel,
      error: { type: err instanceof VmError ? err.type : 'RuntimeError', message: String(err && err.message || err), line: err && err.line || 0 },
    };
  }
}
