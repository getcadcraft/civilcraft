/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fixedpoint.js — fixed-point arithmetic for a discrete block diagram: formats from value ranges, a bit-exact simulation and integer C99
 * with no floating point at all (0.12 EC.14.2; DOM-free). Words are two's complement; a value is an integer `x` with F fractional bits, so its
 * real value is x / 2^F (Q format, Texas Instruments' and ARM's "Qm.n" notation; Oppenheim and Schafer, Discrete-Time Signal Processing,
 * chapter 6 for round-off in digital filters).
 *
 * The blocks it takes (single sample time, as cgen.js): constant · inport · outport · scope · zoh · gain · sum · saturation · unitDelay ·
 * dintegrator · dtf (transposed direct form II). Anything else is refused as a problem naming the block.
 *
 * Arithmetic, the same in the simulation and in the C code:
 *   a product is exact in 64 bits (value word × coefficient word); the coefficient word is 16 bits for a 16-bit signal word and 24 bits for 32;
 *   a right shift rounds to nearest, ties up (add half, then arithmetic shift), or floors (`rounding: 'floor'`); a left shift is exact;
 *   a result is stored in its own format with SATURATION (it stops at the largest or smallest value; it never wraps);
 *   a sum is added exactly at the finest fraction among its inputs and rounded once; an integrator and a discrete transfer function keep
 *   their states in 64 bits with extra fraction bits (the integrator `G` guard bits, the filter the product's own fraction), so small
 *   increments are not lost and the state recursion is not rounded at each step.
 * Right shifts of negative numbers rely on the arithmetic shift every mainstream compiler gives (C99 calls it implementation-defined).
 *
 *   autoFormats(diagram, { word, ranges, formats }) → { ok, formats: { id: { W, F, lo, hi } }, coefs: { id: { Wc, Fc } }, problems, needRange: [ids] }
 *   simulateFixed(diagram, fm, { steps, inputs, rounding }) → { ok, problems, out: { name: { ints, values } }, signals: { id: ints[] } }
 *   generateFixedC(diagram, fm, { name, rounding }) → { ok, problems, name, header, source, files, inputs, outputs }
 *   harnessFixed(gen, fm, { steps, inputInts, expectedInts }) → C main(): exit 0 when every output integer equals the simulation's
 *   compareToFloat(diagram, fm, { steps, inputs }) → { maxError, byOutput, ulp }     measured against the double-precision simulation, not a bound
 *   toFixed(x, F, W, rounding) → integer · fromFixed(i, F) → real
 */
import { compile, simulate } from './blocks.js';
import { msg as say } from './messages.js';

export const SUPPORTED = Object.freeze(['constant', 'inport', 'outport', 'scope', 'zoh', 'gain', 'sum', 'saturation', 'unitDelay', 'dintegrator', 'dtf']);
const prob = (code, text, ids = [], vars = {}) => ({ code: 'fixed.' + code, severity: 'error', text, ids: ids.map((id) => ({ kind: 'block', id })), vars });
const warn = (code, text, ids = [], vars = {}) => ({ code: 'fixed.' + code, severity: 'warning', text, ids: ids.map((id) => ({ kind: 'block', id })), vars });
const B = (n) => BigInt(n);
const maxOf = (W) => (1n << B(W - 1)) - 1n, minOf = (W) => -(1n << B(W - 1));
const sat = (x, W) => (x > maxOf(W) ? maxOf(W) : x < minOf(W) ? minOf(W) : x);
/** x shifted right by s bits (s may be negative = left), rounded as asked. */
export function shr(x, s, rounding = 'nearest') { if (s === 0) return x; if (s < 0) return x << B(-s); return rounding === 'floor' ? x >> B(s) : (x + (1n << B(s - 1))) >> B(s); }
export const toFixed = (x, F, W = 32, rounding = 'nearest') => { const v = x * 2 ** F; const i = BigInt(Math.floor(rounding === 'floor' ? v : v + 0.5)); return sat(i, W); };
export const fromFixed = (i, F) => Number(i) / 2 ** F;
const coefWord = (W) => (W <= 16 ? 16 : 24);
/** The coefficient format for a set of values: as many fraction bits as fit the coefficient word. */
function coefFormat(values, W) {
  const Wc = coefWord(W), m = Math.max(0, ...values.map((v) => Math.abs(v)));
  const I = m === 0 ? 0 : Math.floor(Math.log2(m)) + 1;        // magnitude bits: 2^I > m
  return { Wc, Fc: Wc - 1 - I };
}
const quant = (v, Fc, Wc, rounding) => toFixed(v, Fc, Wc, rounding);

// ---------------------------------------------------------------------------------------------------- formats from ranges
const GUARD = (W) => (W <= 16 ? 16 : 8);
export function autoFormats(d, { word = 16, ranges = {}, formats = {} } = {}) {
  const c = compile(d); if (!c.ok) return { ok: false, problems: c.problems.filter((p) => p.severity === 'error'), formats: {}, coefs: {}, needRange: [] };
  const problems = []; const needRange = [];
  if (![8, 16, 32].includes(word)) problems.push(prob('word', say('blockdiagram.m.fixed.the_signal_word_is_8'), [], { word }));
  for (const r of c.blocks) if (!SUPPORTED.includes(r.type)) problems.push(prob('block', say('blockdiagram.m.fixed.the_block_type_has_no', { id: r.id, type: r.type }), [r.id], { id: r.id, type: r.type }));
  const rates = [...new Set(c.blocks.filter((r) => r.disc).map((r) => r.disc.Ts))]; if (rates.length > 1) problems.push(prob('rates', say('blockdiagram.m.fixed.the_discrete_blocks_have_more'), [], {}));
  if (problems.length) return { ok: false, problems, formats: {}, coefs: {}, needRange };
  const iv = new Map(); const prev = new Map();
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sc = (a, k) => (k >= 0 ? [a[0] * k, a[1] * k] : [a[1] * k, a[0] * k]);
  const hullI = (a, b) => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
  const L1 = new Map();
  for (const r of c.blocks) if (r.type === 'dtf') {   // the impulse response of the filter, for the exact range of its output
    const { b, a } = r.coef, n = a.length - 1, z = new Array(n).fill(0), h = []; let tail = 0, stable = true;
    for (let k = 0; k < 6000; k++) { const u = k === 0 ? 1 : 0; const y = (b[0] * u) + (n ? z[0] : 0); for (let i = 0; i < n; i++) z[i] = (i < n - 1 ? b[i + 1] * u + z[i + 1] : b[i + 1] * u) - a[i + 1] * y; h.push(y); if (!Number.isFinite(y) || Math.abs(y) > 1e12) { stable = false; break; } }
    for (let k = h.length - 200; k < h.length; k++) tail += Math.abs(h[k] || 0);
    L1.set(r.id, { h, stable: stable && tail < 1e-7 });
  }
  for (let round = 0; round < 80; round++) {
    let changed = false;
    for (const r of c.blocks) {
      const u = (i) => iv.get(r.src[i].id) || [0, 0];
      let v;
      switch (r.type) {
        case 'constant': v = [r.p.value, r.p.value]; break;
        case 'inport': { const g = ranges[r.p.name]; if (!g) { if (!needRange.includes(r.p.name)) needRange.push(r.p.name); v = [0, 0]; } else v = [g[0], g[1]]; break; }
        case 'gain': v = sc(u(0), r.p.k); break;
        case 'sum': { v = [0, 0]; for (let i = 0; i < r.nIn; i++) v = add(v, sc(u(i), r.p.signs[i] === '-' ? -1 : 1)); break; }
        case 'saturation': { const a = u(0); v = [Math.max(r.p.lo, Math.min(r.p.hi, a[0])), Math.max(r.p.lo, Math.min(r.p.hi, a[1]))]; break; }
        case 'zoh': case 'scope': case 'outport': v = u(0); break;
        case 'unitDelay': v = hullI([r.p.ic, r.p.ic], prev.get(r.src[0].id) || [r.p.ic, r.p.ic]); break;
        case 'dintegrator': v = hullI([r.p.ic, r.p.ic], add(prev.get(r.id) || [r.p.ic, r.p.ic], sc(prev.get(r.src[0].id) || [0, 0], r.kts))); break;
        case 'dtf': { const { h, stable } = L1.get(r.id); const a = u(0); if (!stable) { v = [0, 0]; if (!needRange.includes(r.id)) needRange.push(r.id); break; } let lo = 0, hi = 0; for (const x of h) { if (x >= 0) { lo += x * a[0]; hi += x * a[1]; } else { lo += x * a[1]; hi += x * a[0]; } } v = hullI([lo, hi], [0, 0]); break; }
        default: v = [0, 0];
      }
      const ur = ranges[r.id]; if (ur) v = [ur[0], ur[1]];
      const old = iv.get(r.id), tol = (x) => 1e-9 * Math.max(1, Math.abs(x)); if (!old || Math.abs(old[0] - v[0]) > tol(v[0]) || Math.abs(old[1] - v[1]) > tol(v[1])) changed = true; if (!old || Math.abs(old[0] - v[0]) > 0 || Math.abs(old[1] - v[1]) > 0) iv.set(r.id, v);
    }
    for (const [k, v] of iv) prev.set(k, v);
    if (!changed) break;
    if (round === 79) for (const r of c.blocks) if ((r.type === 'dintegrator' || r.type === 'unitDelay') && !ranges[r.id] && !needRange.includes(r.id)) needRange.push(r.id);
  }
  // an integrator (or a loop through delays) that keeps growing has no range of its own
  for (const r of c.blocks) { const v = iv.get(r.id); if (v && (Math.abs(v[0]) > 2 ** 40 || Math.abs(v[1]) > 2 ** 40) && !ranges[r.id] && !needRange.includes(r.id)) needRange.push(r.id); }
  if (needRange.length) return { ok: false, problems: [prob('needrange', say('blockdiagram.m.fixed.give_a_range_for_an', { needRange: needRange.join(', ') }), [], { list: needRange.join(', ') })], formats: {}, coefs: {}, needRange };
  const fm = {}, coefs = {};
  for (const r of c.blocks) {
    const v = iv.get(r.id) || [0, 0]; const bound = Math.max(Math.abs(v[0]), Math.abs(v[1]));
    const user = formats[r.id];
    let W = user ? user.W : word, F;
    if (user && user.F !== undefined) F = user.F;
    else { const I = bound === 0 ? 0 : Math.floor(Math.log2(bound)) + 1; F = W - 1 - I; }
    if (F < 0 && !user) problems.push(prob('toowide', say('blockdiagram.m.fixed.the_range_to_does_not', { id: r.id, v: v[0], v2: v[1], W }), [r.id], { id: r.id, W }));
    fm[r.id] = { W, F, lo: v[0], hi: v[1] };
  }
  if (problems.length) return { ok: false, problems, formats: fm, coefs, needRange };
  for (const r of c.blocks) {
    const W = fm[r.id].W;
    if (r.type === 'gain') coefs[r.id] = coefFormat([r.p.k], W);
    if (r.type === 'dintegrator') coefs[r.id] = coefFormat([r.kts], W);
    if (r.type === 'dtf') coefs[r.id] = coefFormat([...r.coef.b, ...r.coef.a.slice(1)], W);
  }
  // headroom checks the arithmetic relies on: a product plus a few terms must fit 64 bits
  for (const r of c.blocks) if (coefs[r.id]) { const Wc = coefs[r.id].Wc, Win = r.src[0] ? fm[r.src[0].id].W : W; const n = r.type === 'dtf' ? 2 * (r.coef.a.length) : 2; if (Wc + Win - 2 + Math.ceil(Math.log2(n + 1)) > 62) problems.push(prob('accumulator', say('blockdiagram.m.fixed.the_products_and_their_sum', { id: r.id }), [r.id], { id: r.id })); }
  if (problems.length) return { ok: false, problems, formats: fm, coefs, needRange };
  return { ok: true, problems: [warn('assumed', say('blockdiagram.m.fixed.ranges_given_by_you_are'), [], {})].filter(() => Object.keys(ranges).length > 0), formats: fm, coefs, needRange };
}

// ---------------------------------------------------------------------------------------------------- the bit-exact simulation
function setup(d, f) {
  const c = compile(d); if (!c.ok) return { ok: false, problems: c.problems.filter((p) => p.severity === 'error') };
  const bad = c.blocks.filter((r) => !SUPPORTED.includes(r.type)); if (bad.length) return { ok: false, problems: bad.map((r) => prob('block', say('blockdiagram.m.fixed.the_block_type_has_no', { id: r.id, type: r.type }), [r.id], { id: r.id, type: r.type })) };
  const missing = c.blocks.filter((r) => !f.formats[r.id]); if (missing.length) return { ok: false, problems: [prob('format', say('blockdiagram.m.fixed.some_blocks_have_no_format'), missing.map((r) => r.id))] };
  return { ok: true, c };
}
export function simulateFixed(d, f, { steps = 100, inputs = {}, rounding = 'nearest' } = {}) {
  const s = setup(d, f); if (!s.ok) return { ok: false, problems: s.problems };
  const c = s.c, fm = f.formats, cf = f.coefs; const rd = rounding;
  // state
  const st = new Map();
  for (const r of c.blocks) {
    const o = fm[r.id];
    if (r.type === 'unitDelay') st.set(r.id, { d: toFixed(r.p.ic, o.F, o.W, rd) });
    if (r.type === 'dintegrator') st.set(r.id, { d: toFixed(r.p.ic, o.F + GUARD(o.W), o.W + GUARD(o.W), rd) });
    if (r.type === 'dtf') { const n = r.coef.a.length - 1; st.set(r.id, { z: new Array(n).fill(0n) }); }
  }
  const q = new Map();   // block id → coefficient integers
  for (const r of c.blocks) {
    const k = cf[r.id]; if (!k) continue;
    if (r.type === 'gain') q.set(r.id, { k: quant(r.p.k, k.Fc, k.Wc, rd) });
    if (r.type === 'dintegrator') q.set(r.id, { k: quant(r.kts, k.Fc, k.Wc, rd) });
    if (r.type === 'dtf') q.set(r.id, { b: r.coef.b.map((v) => quant(v, k.Fc, k.Wc, rd)), a: r.coef.a.map((v) => quant(v, k.Fc, k.Wc, rd)) });
  }
  const signals = {}; for (const r of c.blocks) signals[r.id] = [];
  const outs = {}; const outBlocks = c.blocks.filter((r) => r.type === 'outport' || r.type === 'scope');
  for (const r of outBlocks) outs[r.type === 'outport' ? r.p.name : 'scope_' + r.id] = { ints: [], values: [], block: r.id };
  for (let k = 0; k < steps; k++) {
    const v = new Map();
    for (const r of c.blocks) {
      const o = fm[r.id], inF = (i) => fm[r.src[i].id].F, inV = (i) => v.get(r.src[i].id);
      let x;
      switch (r.type) {
        case 'constant': x = toFixed(r.p.value, o.F, o.W, rd); break;
        case 'inport': { const arr = inputs[r.p.name]; const val = arr === undefined ? r.p.value : arr[Math.min(k, arr.length - 1)]; x = toFixed(val, o.F, o.W, rd); break; }
        case 'gain': { const prod = inV(0) * q.get(r.id).k; x = sat(shr(prod, inF(0) + cf[r.id].Fc - o.F, rd), o.W); break; }
        case 'sum': { let Fa = o.F; for (let i = 0; i < r.nIn; i++) Fa = Math.max(Fa, inF(i)); let acc = 0n; for (let i = 0; i < r.nIn; i++) { const t = inV(i) << B(Fa - inF(i)); acc += r.p.signs[i] === '-' ? -t : t; } x = sat(shr(acc, Fa - o.F, rd), o.W); break; }
        case 'saturation': { const F0 = inF(0), W0 = fm[r.src[0].id].W; const hi = toFixed(r.p.hi, F0, W0, rd), lo = toFixed(r.p.lo, F0, W0, rd); const u = inV(0); const y = u > hi ? hi : u < lo ? lo : u; x = sat(shr(y, F0 - o.F, rd), o.W); break; }
        case 'zoh': case 'scope': case 'outport': x = sat(shr(inV(0), inF(0) - o.F, rd), o.W); break;
        case 'unitDelay': x = st.get(r.id).d; break;
        case 'dintegrator': x = sat(shr(st.get(r.id).d, GUARD(o.W), rd), o.W); break;
        case 'dtf': {
          const { b, a } = q.get(r.id), Fc = cf[r.id].Fc, m = st.get(r.id), n = a.length - 1, Fz = o.F + Fc;
          const bu = (i) => shr(b[i] * inV(0), inF(0) + Fc - Fz, rd);
          const acc = (r.ft ? bu(0) : 0n) + (n ? m.z[0] : 0n);
          x = sat(shr(acc, Fc, rd), o.W); break;
        }
        default: x = 0n;
      }
      v.set(r.id, x); signals[r.id].push(x);
    }
    // update (after every output of this step is known)
    for (const r of c.blocks) {
      const o = fm[r.id], inF = (i) => fm[r.src[i].id].F, inV = (i) => v.get(r.src[i].id);
      if (r.type === 'unitDelay') st.get(r.id).d = sat(shr(inV(0), inF(0) - o.F, rd), o.W);
      else if (r.type === 'dintegrator') { const G = GUARD(o.W), m = st.get(r.id); m.d = sat(m.d + shr(inV(0) * q.get(r.id).k, inF(0) + cf[r.id].Fc - (o.F + G), rd), o.W + G); }
      else if (r.type === 'dtf') {
        const { b, a } = q.get(r.id), Fc = cf[r.id].Fc, m = st.get(r.id), n = a.length - 1, Fz = o.F + Fc, y = v.get(r.id);
        for (let i = 0; i < n; i++) { const bu = shr(b[i + 1] * inV(0), inF(0) + Fc - Fz, rd); m.z[i] = (i < n - 1 ? bu + m.z[i + 1] : bu) - a[i + 1] * y; }
      }
    }
    for (const [name, o] of Object.entries(outs)) { const x = v.get(o.block); o.ints.push(x); o.values.push(fromFixed(x, fm[o.block].F)); }
  }
  return { ok: true, problems: [], out: outs, signals };
}

// ---------------------------------------------------------------------------------------------------- C99
const CT = (W) => `int${W}_t`; // i18n-ignore: generated C source: text written into a file a C compiler reads
const num = (x) => { const s = String(x); return x < 0n ? `(${s}LL)` : `${s}LL`; }; // i18n-ignore: generated C source: text written into a file a C compiler reads
const small = (x) => (x < 0n ? `(${x})` : String(x));
export function generateFixedC(d, f, o = {}) {
  const s = setup(d, f); const name = String(o.name || d.name || 'model').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 24) || 'model';
  if (!s.ok) return { ok: false, problems: s.problems, name };
  const c = s.c, fm = f.formats, cf = f.coefs, rd = o.rounding || 'nearest';
  const rates = [...new Set(c.blocks.filter((r) => r.disc).map((r) => r.disc.Ts))];
  const Ts = rates.length ? rates[0] : (d.sim && d.sim.dt) || 1, N = name.toUpperCase();
  const inports = c.blocks.filter((r) => r.type === 'inport'), outBlocks = c.blocks.filter((r) => r.type === 'outport' || r.type === 'scope');
  if (!outBlocks.length) return { ok: false, problems: [prob('nooutput', say('blockdiagram.m.fixed.the_diagram_has_no_outport'))], name };
  const v = (r) => 'v_' + r.id;
  // right shift as C text: constant shift counts only
  const SH = (e, sh) => (sh === 0 ? e : sh < 0 ? `(${e} * ${num(1n << B(-sh))})` : rd === 'floor' ? `(${e} >> ${sh})` : `((${e} + ${num(1n << B(sh - 1))}) >> ${sh})`);
  const used = new Set(); const SAT = (W, e) => { used.add(W); return `sat${W}(${e})`; }; // i18n-ignore: generated C source: text written into a file a C compiler reads
  const stateLines = ['uint32_t k;'], init = ['s->k = 0U;'], body = [], update = [], defs = [];
  const qv = {};
  for (const r of c.blocks) {
    const k = cf[r.id]; if (!k) continue;
    if (r.type === 'gain') qv[r.id] = { k: quant(r.p.k, k.Fc, k.Wc, rd) };
    if (r.type === 'dintegrator') qv[r.id] = { k: quant(r.kts, k.Fc, k.Wc, rd) };
    if (r.type === 'dtf') qv[r.id] = { b: r.coef.b.map((x) => quant(x, k.Fc, k.Wc, rd)), a: r.coef.a.map((x) => quant(x, k.Fc, k.Wc, rd)) };
  }
  for (const r of c.blocks) {
    const o = fm[r.id], inF = (i) => fm[r.src[i].id].F, I = (i) => `(int64_t)${v(r.src[i])}`; let e;
    switch (r.type) {
      case 'constant': e = small(toFixed(r.p.value, o.F, o.W, rd)); body.push(`const ${CT(o.W)} ${v(r)} = (${CT(o.W)})${e};`); continue;
      case 'inport': e = `u->${r.p.name}`; body.push(`const ${CT(o.W)} ${v(r)} = ${e};`); continue;
      case 'gain': { const K = r.id; defs.push(`#define ${N}_K_${K.toUpperCase()} ${num(qv[K].k)}`); e = SAT(o.W, SH(`(${I(0)} * ${N}_K_${K.toUpperCase()})`, inF(0) + cf[K].Fc - o.F)); break; }
      case 'sum': { let Fa = o.F; for (let i = 0; i < r.nIn; i++) Fa = Math.max(Fa, inF(i)); const terms = []; for (let i = 0; i < r.nIn; i++) { const t = Fa === inF(i) ? I(i) : `(${I(i)} * ${num(1n << B(Fa - inF(i)))})`; terms.push((r.p.signs[i] === '-' ? '- ' : '+ ') + t); } e = SAT(o.W, SH(`(${terms.join(' ').replace(/^\+ /, '')})`, Fa - o.F)); break; }
      case 'saturation': { const F0 = inF(0), W0 = fm[r.src[0].id].W; const hi = toFixed(r.p.hi, F0, W0, rd), lo = toFixed(r.p.lo, F0, W0, rd); const u = v(r.src[0]); e = SH(`(int64_t)((${u} > ${small(hi)}) ? ${small(hi)} : ((${u} < ${small(lo)}) ? ${small(lo)} : ${u}))`, F0 - o.F); e = SAT(o.W, e); break; }
      case 'zoh': case 'scope': case 'outport': e = SAT(o.W, SH(I(0), inF(0) - o.F)); break;
      case 'unitDelay': stateLines.push(`${CT(o.W)} d_${r.id};`); init.push(`s->d_${r.id} = (${CT(o.W)})${small(toFixed(r.p.ic, o.F, o.W, rd))};`); body.push(`const ${CT(o.W)} ${v(r)} = s->d_${r.id};`); update.push(`s->d_${r.id} = ${SAT(o.W, SH(I(0), inF(0) - o.F))};`); continue;
      case 'dintegrator': { const G = GUARD(o.W), K = r.id; defs.push(`#define ${N}_K_${K.toUpperCase()} ${num(qv[K].k)}`); stateLines.push(`int64_t d_${r.id};   /* ${o.F + G} fraction bits */`); init.push(`s->d_${r.id} = ${num(toFixed(r.p.ic, o.F + G, o.W + G, rd))};`); e = SAT(o.W, SH(`s->d_${r.id}`, G));
        const lim = o.W + G; const hiL = (1n << B(lim - 1)) - 1n, loL = -(1n << B(lim - 1));
        update.push(`{`, `    const int64_t nd = s->d_${r.id} + ${SH(`(${I(0)} * ${N}_K_${K.toUpperCase()})`, inF(0) + cf[K].Fc - (o.F + G))};`, `    s->d_${r.id} = (nd > ${num(hiL)}) ? ${num(hiL)} : ((nd < ${num(loL)}) ? ${num(loL)} : nd);`, `}`); break; }
      case 'dtf': {
        const { b, a } = qv[r.id], Fc = cf[r.id].Fc, n = a.length - 1, Fz = o.F + Fc, K = r.id.toUpperCase();
        b.forEach((x, i) => defs.push(`#define ${N}_B${i}_${K} ${num(x)}`)); a.slice(1).forEach((x, i) => defs.push(`#define ${N}_A${i + 1}_${K} ${num(x)}`));
        if (n) { stateLines.push(`int64_t z_${r.id}[${n}];   /* ${Fz} fraction bits */`); for (let i = 0; i < n; i++) init.push(`s->z_${r.id}[${i}] = 0LL;`); }
        const bu = (i) => SH(`(${I(0)} * ${N}_B${i}_${K})`, inF(0) + Fc - Fz);
        const acc = [r.ft ? bu(0) : null, n ? `s->z_${r.id}[0]` : null].filter(Boolean).join(' + ') || '0LL';
        e = SAT(o.W, SH(`(${acc})`, Fc));
        for (let i = 0; i < n; i++) update.push(`s->z_${r.id}[${i}] = ${i < n - 1 ? `${bu(i + 1)} + s->z_${r.id}[${i + 1}]` : bu(i + 1)} - (${N}_A${i + 1}_${K} * (int64_t)${v(r)});`);
        break;
      }
      default: e = '0';
    }
    body.push(`const ${CT(o.W)} ${v(r)} = ${e};`);
  }
  const inNames = inports.map((r) => r.p.name), outputs = outBlocks.map((r) => ({ name: r.type === 'outport' ? r.p.name : 'scope_' + r.id, block: r.id, W: fm[r.id].W, F: fm[r.id].F }));
  const head = `/* ${name}: made by CadCraft Block diagram from the diagram "${String(d.name || '').replace(/[^\w .-]/g, '')}", in fixed point. C99, integers only, no globals, no heap. */`;
  const header = [head, `#ifndef ${N}_H`, `#define ${N}_H`, '', '#include <stdint.h>', '',
    `/* call ${name}_step() once every ${N}_TS seconds */`, `#define ${N}_TS (${Ts})`, '',
    ...inports.map((r) => `#define ${N}_IN_${r.p.name.toUpperCase()}_FRAC ${fm[r.id].F}   /* the input is an integer with this many fraction bits */`),
    ...outputs.map((x) => `#define ${N}_OUT_${x.name.toUpperCase()}_FRAC ${x.F}   /* the output is an integer with this many fraction bits */`), '',
    `typedef struct {`, ...(inports.length ? inports.map((r) => `    ${CT(fm[r.id].W)} ${r.p.name};`) : ['    int16_t unused;']), `} ${name}_in_t;`, '',
    `typedef struct {`, ...outputs.map((x) => `    ${CT(x.W)} ${x.name};`), `} ${name}_out_t;`, '',
    `typedef struct {`, ...stateLines.map((l) => '    ' + l), `} ${name}_state_t;`, '',
    `void ${name}_init(${name}_state_t *s);`, `void ${name}_step(${name}_state_t *s, const ${name}_in_t *u, ${name}_out_t *y);`, '', `#endif /* ${N}_H */`, ''].join('\n');
  const sats = [...used].sort((a, b) => a - b).flatMap((W) => [`static ${CT(W)} sat${W}(int64_t x)`, '{', `    ${CT(W)} r = 0;`, `    if (x > ${num(maxOf(W))}) {`, `        r = (${CT(W)})${num(maxOf(W))};`, `    } else if (x < ${num(minOf(W))}) {`, `        r = (${CT(W)})${num(minOf(W))};`, '    } else {', `        r = (${CT(W)})x;`, '    }', '    return r;', '}', '']); // i18n-ignore: generated C source: text written into a file a C compiler reads
  const source = [head, `#include "${name}.h"`, '', ...defs, ...(defs.length ? [''] : []), ...sats,
    `void ${name}_init(${name}_state_t *s)`, '{', ...init.map((l) => '    ' + l), '}', '', // i18n-ignore: generated C source: text written into a file a C compiler reads
    `void ${name}_step(${name}_state_t *s, const ${name}_in_t *u, ${name}_out_t *y)`, '{', ...body.map((l) => '    ' + l), '', ...(inports.length ? [] : ['    (void)u;']), ...outputs.map((x) => `    y->${x.name} = v_${x.block};`), ...update.map((l) => '    ' + l), '    s->k++;', '}', ''].join('\n'); // i18n-ignore: generated C source: text written into a file a C compiler reads
  return { ok: true, problems: [], name, N, Ts, header, source, inputs: inNames, inports: inports.map((r) => ({ name: r.p.name, W: fm[r.id].W, F: fm[r.id].F, block: r.id })), outputs, files: { [name + '.h']: header, [name + '.c']: source } };
}
export function harnessFixed(gen, f, { steps, inputInts = {}, expectedInts = {} } = {}) {
  const n = gen.name, arr = (a) => a.slice(0, steps).map((x) => small(BigInt(x))).join(', ');
  const NL = '\\n';   // the two characters backslash and n, inside a C string
  const L = [`/* ${n}_check: runs ${steps} steps of ${n}_step() and checks every output integer for equality with the bit-exact simulation. */`, '#include <stdio.h>', '#include <string.h>', `#include "${n}.h"`, '', `#define STEPS ${steps}`, ''];
  for (const k of gen.inports) L.push(`static const int32_t in_${k.name}[STEPS] = { ${arr(inputInts[k.name] || new Array(steps).fill(0))} };`);
  for (const x of gen.outputs) L.push(`static const int32_t want_${x.name}[STEPS] = { ${arr(expectedInts[x.name] || new Array(steps).fill(0))} };`);
  L.push('', 'int main(int argc, char **argv)', '{', `    ${n}_state_t s;`, `    ${n}_in_t u;`, `    ${n}_out_t y;`, '    int k;', '    int bad = 0;', '    const int print = (argc > 1) && (strcmp(argv[1], "print") == 0);', '', '    memset(&u, 0, sizeof u);', `    ${n}_init(&s);`, '    for (k = 0; k < STEPS; k++) {'); // i18n-ignore: generated C source: text written into a file a C compiler reads
  for (const x of gen.inports) L.push(`        u.${x.name} = (${CT(x.W)})in_${x.name}[k];`);
  L.push(`        ${n}_step(&s, &u, &y);`, '        if (print != 0) {', `            (void)printf("${gen.outputs.map(() => '%d').join(' ')}${NL}", ${gen.outputs.map((x) => '(int)y.' + x.name).join(', ')});`, '        } else {');
  for (const x of gen.outputs) L.push(`            if ((int32_t)y.${x.name} != want_${x.name}[k]) {`, '                if (bad < 5) {', `                    (void)printf("step %d ${x.name}: got %d, the simulation gave %d${NL}", k, (int)y.${x.name}, (int)want_${x.name}[k]);`, '                }', '                bad++;', '            }');
  L.push('        }', '    }', '    if (print == 0) {', `        (void)printf("%d steps, %d outputs differ${NL}", STEPS, bad);`, '    }', '    return (bad == 0) ? 0 : 1;', '}', '');
  return L.join('\n');
}

/** The fixed-point run against the double-precision run of the same diagram on the same inputs: measured differences, not a bound. */
export function compareToFloat(d, f, { steps = 200, inputs = {}, rounding = 'nearest' } = {}) {
  const fx = simulateFixed(d, f, { steps, inputs, rounding }); if (!fx.ok) return { ok: false, problems: fx.problems };
  const c = compile(d); const Ts = [...new Set(c.blocks.filter((r) => r.disc).map((r) => r.disc.Ts))][0] || 1;
  const fl = simulate(d, { tEnd: Ts * (steps - 1), dt: Ts, inputs });
  if (!fl.ok) return { ok: false, problems: fl.problems };
  const byOutput = {}; let maxError = 0;
  for (const [name, o] of Object.entries(fx.out)) { const ref = fl.signals[o.block]; let m = 0; for (let k = 0; k < steps; k++) m = Math.max(m, Math.abs(o.values[k] - ref[k])); byOutput[name] = m; maxError = Math.max(maxError, m); }
  const ulp = Object.fromEntries(Object.entries(fx.out).map(([name, o]) => [name, 2 ** -f.formats[o.block].F]));
  return { ok: true, maxError, byOutput, ulp, problems: [] };
}
