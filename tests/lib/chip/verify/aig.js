/* SPDX-License-Identifier: Apache-2.0 */
/**
 * aig.js — an and-inverter graph and bit-vector arithmetic on it (0.12 EC.16.2). DOM-free, no imports.
 *
 * A literal is 2 * node + inverted. Node 0 is the constant false (literal 0 = false, 1 = true). Nodes are inputs or two-input ANDs; an AND's
 * children always have smaller numbers, so evaluating nodes in order is a valid order. Equal ANDs are shared and trivial ones fold
 * (x & x, x & !x, x & 0, x & 1), so a design built from constants collapses to constants.
 * A word is { b: [literal, …] (least significant first), s: signed }. Every operator below gives a word of the width asked for; the
 * caller extends operands first (ext). Division by zero gives all ones for the quotient and the dividend for the remainder (the
 * hardware convention; the language leaves it undefined, and the proof tools report it as a possible fault where it can occur).
 */
export const FALSE = 0, TRUE = 1;
export const not = (l) => l ^ 1;

export class Aig {
  constructor() { this.kind = [0]; this.a = [0]; this.b = [0]; this.names = [null]; this.hash = new Map(); this.inputs = []; this.nodes = 1; }
  input(name = '') { const id = this.nodes++; this.kind.push(1); this.a.push(0); this.b.push(0); this.names.push(name); this.inputs.push(id); return 2 * id; }
  and(x, y) {
    if (x === FALSE || y === FALSE) return FALSE; if (x === TRUE) return y; if (y === TRUE) return x; if (x === y) return x; if (x === (y ^ 1)) return FALSE;
    if (x > y) { const t = x; x = y; y = t; }
    const key = x * 67108864 + y, h = this.hash.get(key); if (h !== undefined) return h;
    const id = this.nodes++; this.kind.push(2); this.a.push(x); this.b.push(y); this.names.push(null);
    const l = 2 * id; this.hash.set(key, l); return l;
  }
  or(x, y) { return this.and(x ^ 1, y ^ 1) ^ 1; }
  xor(x, y) { return this.or(this.and(x, y ^ 1), this.and(x ^ 1, y)); }
  xnor(x, y) { return this.xor(x, y) ^ 1; }
  mux(s, t, e) { if (s === TRUE) return t; if (s === FALSE) return e; if (t === e) return t; return this.or(this.and(s, t), this.and(s ^ 1, e)); }
  andAll(ls) { let r = TRUE; for (const l of ls) r = this.and(r, l); return r; }
  orAll(ls) { let r = FALSE; for (const l of ls) r = this.or(r, l); return r; }
  isConst(l) { return l === FALSE || l === TRUE; }

  // ---- words
  word(bits, s = false) { return { b: bits, s }; }
  konst(v, width, s = false) { let x = BigInt.asUintN(width, BigInt(v)); const b = []; for (let i = 0; i < width; i++) { b.push(x & 1n ? TRUE : FALSE); x >>= 1n; } return { b, s }; }
  fromBits(str, s = false) { const b = []; for (let i = str.length - 1; i >= 0; i--) b.push(str[i] === '1' ? TRUE : FALSE); return { b, s }; }
  ext(w, n, s = w.s) { if (w.b.length >= n) return { b: w.b.slice(0, n), s: w.s }; const fill = s && w.b.length ? w.b[w.b.length - 1] : FALSE; const b = w.b.slice(); while (b.length < n) b.push(fill); return { b, s: w.s }; }
  isConstWord(w) { return w.b.every((l) => l === FALSE || l === TRUE); }
  valueOf(w) { let v = 0n; for (let i = w.b.length - 1; i >= 0; i--) v = (v << 1n) | (w.b[i] === TRUE ? 1n : 0n); return w.s && w.b.length && w.b[w.b.length - 1] === TRUE ? v - (1n << BigInt(w.b.length)) : v; }
  bnot(a) { return { b: a.b.map((l) => l ^ 1), s: a.s }; }
  bitop(op, a, b) { const f = op === '&' ? (x, y) => this.and(x, y) : op === '|' ? (x, y) => this.or(x, y) : op === '^' ? (x, y) => this.xor(x, y) : (x, y) => this.xnor(x, y); return { b: a.b.map((l, i) => f(l, b.b[i])), s: a.s && b.s }; }
  mux2(s, a, b) { return { b: a.b.map((l, i) => this.mux(s, l, b.b[i])), s: a.s && b.s }; }
  add(a, b, cin = FALSE) { const o = []; let c = cin; for (let i = 0; i < a.b.length; i++) { const x = a.b[i], y = b.b[i], t = this.xor(x, y); o.push(this.xor(t, c)); c = this.or(this.and(x, y), this.and(t, c)); } return { b: o, s: a.s && b.s }; }
  neg(a) { return this.add(this.bnot(a), this.konst(0, a.b.length), TRUE); }
  sub(a, b) { const r = this.add(a, this.bnot(b), TRUE); r.s = a.s && b.s; return r; }
  mul(a, b) {
    const n = a.b.length; let acc = this.konst(0, n);
    for (let i = 0; i < n; i++) { if (b.b[i] === FALSE) continue; const sh = { b: [...Array(i).fill(FALSE), ...a.b].slice(0, n), s: false }; const m = { b: sh.b.map((l) => this.and(l, b.b[i])), s: false }; acc = this.add(acc, m); }
    return { b: acc.b, s: a.s && b.s };
  }
  /** unsigned restoring division: { q, r } of equal width */
  udivmod(a, b) {
    const n = a.b.length; let r = this.konst(0, n + 1); const q = [];
    for (let i = n - 1; i >= 0; i--) {
      r = { b: [a.b[i], ...r.b.slice(0, n)], s: false };
      const d = this.ext(b, n + 1, false), diff = this.sub(r, d), lt = this.ult(r, d);
      q[i] = lt ^ 1; r = this.mux2(lt, r, diff);
    }
    const zero = this.eqz(b), qq = q.map((l) => this.or(l, zero)), rr = r.b.slice(0, n).map((l, i) => this.mux(zero, a.b[i], l));
    return { q: { b: qq, s: false }, r: { b: rr, s: false } };
  }
  divmod(a, b, signed) {
    if (!signed) return this.udivmod(a, b);
    const n = a.b.length, sa = a.b[n - 1], sb = b.b[n - 1];
    const ua = this.mux2(sa, this.neg(a), a), ub = this.mux2(sb, this.neg(b), b), { q, r } = this.udivmod({ b: ua.b, s: false }, { b: ub.b, s: false });
    const qs = this.xor(sa, sb), zero = this.eqz(b);
    const qn = this.mux2(this.and(qs, zero ^ 1), this.neg(q), q), rn = this.mux2(sa, this.neg(r), r);
    return { q: { b: qn.b, s: true }, r: { b: rn.b, s: true } };
  }
  eqz(a) { return this.orAll(a.b) ^ 1; }
  eq(a, b) { return this.andAll(a.b.map((l, i) => this.xnor(l, b.b[i]))); }
  ult(a, b) { let lt = FALSE; for (let i = 0; i < a.b.length; i++) { const x = a.b[i], y = b.b[i]; lt = this.or(this.and(x ^ 1, y), this.and(this.xnor(x, y), lt)); } return lt; }
  slt(a, b) { const n = a.b.length, fa = { b: [...a.b.slice(0, n - 1), a.b[n - 1] ^ 1], s: false }, fb = { b: [...b.b.slice(0, n - 1), b.b[n - 1] ^ 1], s: false }; return this.ult(fa, fb); }
  lt(a, b, signed) { return signed ? this.slt(a, b) : this.ult(a, b); }
  /** shift by a word amount: kind 'l' (left), 'r' (logical right), 'a' (arithmetic right) */
  shift(kind, a, amt) {
    const n = a.b.length; let cur = a.b.slice(); const fill = kind === 'a' ? a.b[n - 1] : FALSE;
    for (let k = 0; k < amt.b.length; k++) {
      const by = 1 << Math.min(k, 30), sel = amt.b[k]; if (sel === FALSE) continue;
      const moved = cur.map((_, i) => (kind === 'l' ? (i - by >= 0 && by < 2 ** 31 ? cur[i - by] : FALSE) : (i + by < n && by < 2 ** 31 ? cur[i + by] : fill)));
      cur = cur.map((l, i) => this.mux(sel, moved[i], l));
    }
    return { b: cur, s: a.s };
  }
  reduce(op, a) { return op === '&' ? this.andAll(a.b) : op === '|' ? this.orAll(a.b) : this.b2x(a.b); }
  b2x(bits) { let r = FALSE; for (const l of bits) r = this.xor(r, l); return r; }
  popcount(a, width = 32) { let acc = this.konst(0, width); for (const l of a.b) acc = this.add(acc, { b: [l, ...Array(width - 1).fill(FALSE)], s: false }); return acc; }
  /** evaluate every node for the given input values (Uint8Array indexed by node) — fills the AND nodes. */
  evalAll(val) { for (let i = 1; i < this.nodes; i++) if (this.kind[i] === 2) { const x = this.a[i], y = this.b[i]; val[i] = (val[x >> 1] ^ (x & 1)) & (val[y >> 1] ^ (y & 1)); } return val; }
  lv(val, l) { return val[l >> 1] ^ (l & 1); }
}
