/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * formula.js — MW.424: a small formula reader for the 3D curve x(t), y(t), z(t). DOM-free; typed text is never run as code (no eval,
 * no Function): a tokenizer and a recursive-descent parser build a tree, and the tree is walked.
 *
 *   compile(text, names = {}) → { eval(t) → number, uses: [names] }   throws NurbsError 'nurbs.err.formula_*' with { at, text }
 *   Grammar: + - * / ^ (right to left, binds tighter than unary minus: -2^2 = -4), parentheses, numbers (a point is the decimal
 *   mark; a comma separates function arguments), t, pi, e, the named numbers, and the functions in FUNCS. Angles are in RADIANS.
 *   parseNames('r = 30; k = 2') → { r: 30, k: 2 }   (also separated by new lines or commas between pairs)
 */
import { fail } from './curve.js';

export const MAX_LEN = 500, MAX_DEPTH = 40, MAX_NAMES = 32;
export const FUNCS = Object.freeze({
  sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan], asin: [1, Math.asin], acos: [1, Math.acos], atan: [1, Math.atan],
  atan2: [2, Math.atan2], sqrt: [1, Math.sqrt], abs: [1, Math.abs], exp: [1, Math.exp], ln: [1, Math.log], log: [1, Math.log10],
  min: [2, Math.min], max: [2, Math.max],
});
export const CONSTS = Object.freeze({ pi: Math.PI, e: Math.E });
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(['t', ...Object.keys(CONSTS), ...Object.keys(FUNCS)]);

function tokens(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
    if (num) { out.push({ k: 'num', v: Number(num[0]), at: i }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ k: 'id', v: id[0], at: i }); i += id[0].length; continue; }
    if ('+-*/^(),'.includes(ch)) { out.push({ k: ch, at: i }); i++; continue; }
    fail('nurbs.err.formula_char', { at: i, text: ch });
  }
  out.push({ k: 'end', at: s.length });
  return out;
}

export function compile(text, names = {}) {
  if (typeof text !== 'string' || !text.trim()) fail('nurbs.err.formula_empty');
  if (text.length > MAX_LEN) fail('nurbs.err.formula_long', { max: MAX_LEN });
  const tk = tokens(text);
  let p = 0, depth = 0;
  const uses = new Set();
  const peek = () => tk[p];
  const eat = (k) => { if (tk[p].k !== k) fail('nurbs.err.formula_syntax', { at: tk[p].at, text: k }); return tk[p++]; };
  const deeper = () => { if (++depth > MAX_DEPTH) fail('nurbs.err.formula_deep', { max: MAX_DEPTH }); };
  const sum = () => {
    let a = prod();
    while (peek().k === '+' || peek().k === '-') { const op = tk[p++].k, b = prod(); a = { op, a, b }; }
    return a;
  };
  const prod = () => {
    let a = unary();
    while (peek().k === '*' || peek().k === '/') { const op = tk[p++].k, b = unary(); a = { op, a, b }; }
    return a;
  };
  const unary = () => {
    if (peek().k === '-') { p++; deeper(); const a = unary(); depth--; return { op: 'neg', a }; }
    if (peek().k === '+') { p++; return unary(); }
    return power();
  };
  const power = () => {
    const a = atom();
    if (peek().k === '^') { p++; deeper(); const b = unary(); depth--; return { op: '^', a, b }; }   // right to left
    return a;
  };
  const atom = () => {
    const x = tk[p];
    if (x.k === 'num') { p++; return { op: 'num', v: x.v }; }
    if (x.k === '(') { p++; deeper(); const a = sum(); depth--; eat(')'); return a; }
    if (x.k === 'id') {
      p++;
      if (peek().k === '(') {
        const f = FUNCS[x.v];
        if (!f || !Object.prototype.hasOwnProperty.call(FUNCS, x.v)) fail('nurbs.err.formula_func', { at: x.at, text: x.v });
        p++; deeper();
        const args = [sum()];
        while (peek().k === ',') { p++; args.push(sum()); }
        depth--; eat(')');
        if (args.length !== f[0]) fail('nurbs.err.formula_args', { at: x.at, text: x.v, n: f[0] });
        return { op: 'fn', f: f[1], args };
      }
      if (x.v === 't') return { op: 't' };
      if (Object.prototype.hasOwnProperty.call(CONSTS, x.v) && !Object.prototype.hasOwnProperty.call(names, x.v)) return { op: 'num', v: CONSTS[x.v] };
      if (Object.prototype.hasOwnProperty.call(names, x.v)) { uses.add(x.v); return { op: 'num', v: Number(names[x.v]) }; }
      fail('nurbs.err.formula_name', { at: x.at, text: x.v });
    }
    fail('nurbs.err.formula_syntax', { at: x.at, text: x.k === 'end' ? '' : x.k });
  };
  const tree = sum();
  if (peek().k !== 'end') fail('nurbs.err.formula_syntax', { at: peek().at, text: peek().k });
  const ev = (n, t) => {
    switch (n.op) {
      case 'num': return n.v;
      case 't': return t;
      case 'neg': return -ev(n.a, t);
      case '+': return ev(n.a, t) + ev(n.b, t);
      case '-': return ev(n.a, t) - ev(n.b, t);
      case '*': return ev(n.a, t) * ev(n.b, t);
      case '/': return ev(n.a, t) / ev(n.b, t);
      case '^': return Math.pow(ev(n.a, t), ev(n.b, t));
      default: return n.f(...n.args.map((a) => ev(a, t)));
    }
  };
  return { eval: (t) => ev(tree, t), uses: [...uses] };
}

/** 'r = 30; k = 2' → { r: 30, k: 2 }. A name is letters, digits and _; not t, pi, e or a function; a value is a number or a formula of earlier names. */
export function parseNames(text) {
  const out = {};
  if (text && typeof text === 'object') {
    for (const [k, v] of Object.entries(text)) { check(k); out[k] = fin(v, k); }
    return out;
  }
  for (const part of String(text || '').split(/[;\n]+/)) {
    const s = part.trim();
    if (!s) continue;
    const m = /^([^=]+)=(.+)$/.exec(s);
    if (!m) fail('nurbs.err.formula_names', { text: s });
    const k = m[1].trim();
    check(k);
    out[k] = fin(compile(m[2], out).eval(0), k);
  }
  return out;
  function check(k) {
    if (!NAME.test(k) || RESERVED.has(k)) fail('nurbs.err.formula_names', { text: k });
    if (Object.keys(out).length >= MAX_NAMES && !(k in out)) fail('nurbs.err.formula_names', { text: k });
  }
  function fin(v, k) { const n = Number(v); if (!Number.isFinite(n)) fail('nurbs.err.formula_names', { text: k }); return n; }
}

// ---- the curve ----
import * as C from './curve.js';
import * as V from './vec.js';
import * as F from './fit.js';

const SAMPLES = 1001;   // odd: a pole at the middle of the range is not hit exactly by accident only

/** What a curve item keeps so it can be opened and rebuilt: { x, y, z, t0, t1 (formula texts), names (text), tol }. Anything else is dropped. */
export function cleanFormula(f) {
  if (!f || typeof f !== 'object') return null;
  const s = (v) => (typeof v === 'string' ? v.slice(0, MAX_LEN) : null);
  const x = s(f.x), y = s(f.y), z = s(f.z), t0 = s(f.t0), t1 = s(f.t1);
  if (x === null || y === null || z === null || t0 === null || t1 === null) return null;
  const names = typeof f.names === 'string' ? f.names.slice(0, 2000) : '';
  const tol = Number.isFinite(f.tol) && f.tol >= 1e-6 && f.tol <= 1000 ? f.tol : 0.01;
  return { x, y, z, t0, t1, names, tol };
}

/**
 * curve.formula's geometry. f = { x, y, z, t0, t1, names, tol } (texts; names = 'r = 30; k = 2' or an object). Returns
 * { curve, report: { points, error, tol, t0, t1, closed, cvs } }. Refuses with a code that names t: formula_nonfinite { t },
 * formula_jump { t }; formula_range; formula_tol when the fit could not get under the tolerance.
 */
export function curveFromFormulas(f, { maxCvs = 400 } = {}) {
  const names = parseNames(f.names);
  const tol = Number.isFinite(f.tol) ? f.tol : 0.01;
  if (!(tol >= 1e-6 && tol <= 1000)) fail('nurbs.err.formula_tol_range');
  const cx = compile(f.x, names), cy = compile(f.y, names), cz = compile(f.z, names);
  const t0 = compile(String(f.t0), names).eval(0), t1 = compile(String(f.t1), names).eval(0);
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || !(t1 > t0)) fail('nurbs.err.formula_range', { t0, t1 });
  const at = (t) => [cx.eval(t), cy.eval(t), cz.eval(t)];
  const P = [];
  for (let i = 0; i < SAMPLES; i++) {
    const t = i === SAMPLES - 1 ? t1 : t0 + (t1 - t0) * i / (SAMPLES - 1), q = at(t);
    if (!q.every(Number.isFinite) || q.some((v) => Math.abs(v) > 1e9)) fail('nurbs.err.formula_nonfinite', { t });
    P.push(q);
  }
  // a jump: one step far bigger than the usual step and than half the size of the whole curve
  const steps = P.slice(1).map((q, i) => V.dist(q, P[i]));
  const sorted = steps.slice().sort((a, b) => a - b), med = sorted[steps.length >> 1];
  let size = 0;
  for (const q of P) for (const r of [P[0], P[P.length >> 1], P[P.length - 1]]) size = Math.max(size, V.dist(q, r));
  steps.forEach((d, i) => { if (d > 0.5 * size && d > 8 * Math.max(med, 1e-12)) fail('nurbs.err.formula_jump', { t: t0 + (t1 - t0) * (i + 0.5) / (SAMPLES - 1) }); });
  const g = (s) => at(t0 + (t1 - t0) * s);
  const r = F.fitTo(g, 3, tol, { maxCvs, samples: 8 });
  // the error to measure: the formula at 8 places inside every span of the answer, and the 1001 samples
  let err = 0;
  for (let i = 0; i < SAMPLES; i++) err = Math.max(err, V.dist(C.point(r.curve, i / (SAMPLES - 1)), P[i]));
  err = Math.max(err, r.deviation);
  if (err > tol) fail('nurbs.err.formula_fit', { error: err, tol });
  const cv = r.curve.cvs;
  const closed = V.dist(cv[0], cv[cv.length - 1]) <= Math.max(1e-6, size * 1e-9) || V.dist(P[0], P[P.length - 1]) <= Math.max(1e-6, size * 1e-9);
  if (closed) cv[cv.length - 1] = cv[0].slice();
  return { curve: r.curve, report: { formula: { points: P.length, cvs: cv.length, error: err, tol, t0, t1, closed } } };
}
