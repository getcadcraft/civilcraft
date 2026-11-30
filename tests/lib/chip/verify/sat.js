/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sat.js — our own SAT solver (0.12 EC.16.2): conflict-driven clause learning with two watched literals, first-UIP learning with
 * clause minimisation, VSIDS activity with a binary heap, phase saving, Luby restarts, learnt-clause reduction, assumptions, a seeded
 * random decision mode (for constrained-random values) and DIMACS in and out. Written from the published method (Een and Sorensson,
 * "An extensible SAT-solver", 2003; Marques-Silva and Sakallah, GRASP, 1996). DOM-free, no imports.
 *
 *   const s = new Solver({ seed? , randomFreq? , randomPhase? })
 *   s.newVar() → v (1, 2, …)         s.addClause([±v, …]) → false when the clause makes the problem false at once
 *   s.solve(assumptions = [], { maxConflicts? }) → 'sat' | 'unsat' | 'unknown'      s.value(v) → true | false (after 'sat')
 *   s.stats → { vars, clauses, learnt, conflicts, decisions, propagations, restarts }
 *   readDimacs(text) → { nVars, clauses }     writeDimacs(nVars, clauses) → text
 */
const lit = (l) => (l > 0 ? 2 * (l - 1) : 2 * (-l - 1) + 1);      // external literal → index
const ext = (i) => ((i & 1) ? -((i >> 1) + 1) : (i >> 1) + 1);
const neg = (i) => i ^ 1;

export class Solver {
  constructor({ seed = 0, randomFreq = 0, randomPhase = false } = {}) {
    this.n = 0; this.clauses = []; this.learnts = [];
    this.watches = []; this.assign = []; this.level = []; this.reason = []; this.trail = []; this.trailLim = []; this.qhead = 0;
    this.activity = []; this.varInc = 1; this.claInc = 1; this.phase = []; this.heap = []; this.heapPos = []; this.seen = [];
    this.ok = true; this.rng = (seed >>> 0) || 88172645; this.randomFreq = randomFreq; this.randomPhase = randomPhase; this.randomSeeded = seed !== 0;
    this.stats = { vars: 0, clauses: 0, learnt: 0, conflicts: 0, decisions: 0, propagations: 0, restarts: 0 };
    this.model = null;
  }
  _rand() { let x = this.rng; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rng = x; return x / 4294967296; }
  newVar() {
    const v = this.n++;
    this.watches.push([], []); this.assign.push(-1); this.level.push(0); this.reason.push(null); this.activity.push(0); this.phase.push(this.randomPhase ? (this._rand() < 0.5 ? 1 : 0) : 0); this.seen.push(0); this.heapPos.push(-1);
    this._heapInsert(v); this.stats.vars = this.n; return v + 1;
  }
  // -------- heap (max-heap on activity)
  _less(a, b) { return this.activity[a] > this.activity[b]; }
  _up(i) { const h = this.heap, x = h[i]; while (i > 0) { const p = (i - 1) >> 1; if (!this._less(x, h[p])) break; h[i] = h[p]; this.heapPos[h[i]] = i; i = p; } h[i] = x; this.heapPos[x] = i; }
  _down(i) { const h = this.heap, x = h[i], n = h.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this._less(h[c + 1], h[c])) c++; if (!this._less(h[c], x)) break; h[i] = h[c]; this.heapPos[h[i]] = i; i = c; } h[i] = x; this.heapPos[x] = i; }
  _heapInsert(v) { if (this.heapPos[v] >= 0) return; this.heap.push(v); this.heapPos[v] = this.heap.length - 1; this._up(this.heap.length - 1); }
  _heapPop() { const h = this.heap, x = h[0], last = h.pop(); this.heapPos[x] = -1; if (h.length) { h[0] = last; this.heapPos[last] = 0; this._down(0); } return x; }
  _bump(v) { if ((this.activity[v] += this.varInc) > 1e100) { for (let i = 0; i < this.n; i++) this.activity[i] *= 1e-100; this.varInc *= 1e-100; } if (this.heapPos[v] >= 0) this._up(this.heapPos[v]); }
  // -------- values
  _val(l) { const a = this.assign[l >> 1]; return a < 0 ? -1 : (a ^ (l & 1)); }    // 1 true, 0 false, -1 unassigned
  _enqueue(l, from) { this.assign[l >> 1] = (l & 1) ? 0 : 1; this.level[l >> 1] = this.trailLim.length; this.reason[l >> 1] = from; this.trail.push(l); }
  addClause(ls) {
    if (!this.ok) return false;
    let c = [...new Set(ls.map(lit))].sort((a, b) => a - b);
    for (let i = 1; i < c.length; i++) if (c[i] === neg(c[i - 1])) return true;       // tautology
    if (this.trailLim.length) throw new Error('clauses are added between solves');   // i18n-ignore: developer assertion
    c = c.filter((l) => this._val(l) !== 0); if (c.some((l) => this._val(l) === 1)) return true;
    if (c.length === 0) { this.ok = false; return false; }
    if (c.length === 1) { this._enqueue(c[0], null); if (this._propagate()) { this.ok = false; return false; } return true; }
    const cl = { lits: c, learnt: false, act: 0 }; this.clauses.push(cl); this._attach(cl); this.stats.clauses++; return true;
  }
  _attach(c) { this.watches[neg(c.lits[0])].push(c); this.watches[neg(c.lits[1])].push(c); }
  _propagate() {
    while (this.qhead < this.trail.length) {
      const p = this.trail[this.qhead++], ws = this.watches[p]; this.stats.propagations++;
      let i = 0, j = 0; const falseLit = neg(p);
      while (i < ws.length) {
        const c = ws[i++], L = c.lits;
        if (L[0] === falseLit) { L[0] = L[1]; L[1] = falseLit; }
        if (this._val(L[0]) === 1) { ws[j++] = c; continue; }
        let found = false;
        for (let k = 2; k < L.length; k++) if (this._val(L[k]) !== 0) { L[1] = L[k]; L[k] = falseLit; this.watches[neg(L[1])].push(c); found = true; break; }
        if (found) continue;
        ws[j++] = c;
        if (this._val(L[0]) === 0) { while (i < ws.length) ws[j++] = ws[i++]; ws.length = j; this.qhead = this.trail.length; return c; }
        this._enqueue(L[0], c);
      }
      ws.length = j;
    }
    return null;
  }
  _cancelUntil(lvl) {
    if (this.trailLim.length <= lvl) return;
    for (let i = this.trail.length - 1; i >= this.trailLim[lvl]; i--) { const v = this.trail[i] >> 1; this.phase[v] = this.assign[v]; this.assign[v] = -1; this.reason[v] = null; this._heapInsert(v); }
    this.trail.length = this.trailLim[lvl]; this.trailLim.length = lvl; this.qhead = this.trail.length;
  }
  _analyze(confl) {
    const learnt = [0]; let pathC = 0, p = -1, idx = this.trail.length - 1; const toClear = [];
    do {
      if (confl.learnt) confl.act += this.claInc;
      for (let k = p === -1 ? 0 : 1; k < confl.lits.length; k++) {
        const q = confl.lits[k], v = q >> 1;
        if (!this.seen[v] && this.level[v] > 0) { this.seen[v] = 1; toClear.push(v); this._bump(v); if (this.level[v] >= this.trailLim.length) pathC++; else learnt.push(q); }
      }
      while (!this.seen[this.trail[idx--] >> 1]);
      p = this.trail[idx + 1]; confl = this.reason[p >> 1]; this.seen[p >> 1] = 0; pathC--;
      if (confl && confl.lits[0] !== p) { const i = confl.lits.indexOf(p); confl.lits[i] = confl.lits[0]; confl.lits[0] = p; }
    } while (pathC > 0);
    learnt[0] = neg(p);
    // minimisation: drop a literal whose reason is covered by the others
    const keep = [learnt[0]];
    for (let i = 1; i < learnt.length; i++) {
      const r = this.reason[learnt[i] >> 1]; let redundant = !!r;
      if (r) for (let k = 1; k < r.lits.length; k++) { const v = r.lits[k] >> 1; if (!this.seen[v] && this.level[v] > 0) { redundant = false; break; } }
      if (!redundant) keep.push(learnt[i]);
    }
    for (const v of toClear) this.seen[v] = 0;
    let bt = 0;
    if (keep.length > 1) { let mi = 1; for (let i = 2; i < keep.length; i++) if (this.level[keep[i] >> 1] > this.level[keep[mi] >> 1]) mi = i; [keep[1], keep[mi]] = [keep[mi], keep[1]]; bt = this.level[keep[1] >> 1]; }
    return { lits: keep, bt };
  }
  _reduce() {
    this.learnts.sort((a, b) => a.act - b.act);
    const half = this.learnts.length >> 1, keep = [];
    this.learnts.forEach((c, i) => { const locked = this.reason[c.lits[0] >> 1] === c && this._val(c.lits[0]) === 1; if (i < half && c.lits.length > 2 && !locked) c.dead = true; else keep.push(c); });
    this.learnts = keep;
    for (const ws of this.watches) { let j = 0; for (let i = 0; i < ws.length; i++) if (!ws[i].dead) ws[j++] = ws[i]; ws.length = j; }
  }
  _luby(y, x) { let size = 1, seq = 0; while (size < x + 1) { seq++; size = 2 * size + 1; } while (size - 1 !== x) { size = (size - 1) >> 1; seq--; x %= size; } return Math.pow(y, seq); }
  _pick() {
    if (this.randomFreq > 0 && this._rand() < this.randomFreq && this.n) { const v = Math.floor(this._rand() * this.n); if (this.assign[v] < 0) return v; }
    while (this.heap.length) { const v = this._heapPop(); if (this.assign[v] < 0) return v; }
    return -1;
  }
  solve(assumptions = [], { maxConflicts = Infinity } = {}) {
    this.model = null; if (!this.ok) return 'unsat';
    const ass = assumptions.map(lit); let restarts = 0, total = 0, maxLearnts = Math.max(2000, this.clauses.length / 3);
    this._cancelUntil(0);
    for (;;) {
      const budget = Math.floor(100 * this._luby(2, restarts)); let conflicts = 0;
      for (;;) {
        const confl = this._propagate();
        if (confl) {
          this.stats.conflicts++; conflicts++; total++;
          if (this.trailLim.length === 0) { this.ok = false; return 'unsat'; }
          const { lits, bt } = this._analyze(confl); this._cancelUntil(Math.max(bt, 0));
          if (lits.length === 1) { this._cancelUntil(0); this._enqueue(lits[0], null); }
          else { const c = { lits, learnt: true, act: this.claInc }; this.learnts.push(c); this._attach(c); this.stats.learnt = this.learnts.length; this._enqueue(lits[0], c); }
          this.varInc *= 1 / 0.95; this.claInc *= 1 / 0.999;
          if (total >= maxConflicts) { this._cancelUntil(0); return 'unknown'; }
        } else {
          if (conflicts >= budget) { this._cancelUntil(0); restarts++; this.stats.restarts++; break; }
          if (this.learnts.length - this.trail.length >= maxLearnts) { this._reduce(); maxLearnts *= 1.1; }
          let next = -1;
          while (this.trailLim.length < ass.length) {
            const a = ass[this.trailLim.length], v = this._val(a);
            if (v === 1) this.trailLim.push(this.trail.length);
            else if (v === 0) { this._cancelUntil(0); return 'unsat'; }
            else { next = a; break; }
          }
          if (next === -1) {
            const v = this._pick(); if (v < 0) { this.model = this.assign.map((a) => a === 1); this._cancelUntil(0); return 'sat'; }
            this.stats.decisions++; next = 2 * v + (this.phase[v] === 1 ? 0 : 1);
            if (this.randomPhase) next = 2 * v + (this._rand() < 0.5 ? 0 : 1);
          }
          this.trailLim.push(this.trail.length); this._enqueue(next, null);
        }
      }
    }
  }
  value(v) { return this.model ? this.model[v - 1] : undefined; }
}

export function readDimacs(text) {
  let nVars = 0; const clauses = []; let cur = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim(); if (!t || t[0] === 'c') continue;
    if (t[0] === 'p') { const m = /^p\s+cnf\s+(\d+)\s+(\d+)/.exec(t); if (m) nVars = Number(m[1]); continue; }
    for (const w of t.split(/\s+/)) { const n = Number(w); if (!Number.isInteger(n)) continue; if (n === 0) { clauses.push(cur); cur = []; } else { cur.push(n); nVars = Math.max(nVars, Math.abs(n)); } }
  }
  if (cur.length) clauses.push(cur);
  return { nVars, clauses };
}
export const writeDimacs = (nVars, clauses) => 'p cnf ' + nVars + ' ' + clauses.length + '\n' + clauses.map((c) => c.join(' ') + ' 0').join('\n') + '\n';
