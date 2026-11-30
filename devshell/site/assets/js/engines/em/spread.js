/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * spread.js — Monte Carlo and worst-case analysis for the circuit solver (0.12 EC.7.2).
 *
 * Random numbers: xoshiro128** (Blackman and Vigna 2018, public domain) seeded through splitmix32, so a seed gives the same run on every machine.
 * Distributions of one part value p = nominal · (1 + tol · u): uniform u in [−1, 1]; gauss: u = clamp(z/3, ±1) with z ~ N(0,1) (the tolerance is the 3-sigma cut);
 * a part may carry a group name: all parts of a group take the same draw (parts from one reel, a matched pair "tracks"), with `track` the share kept (rest independent).
 * Sampling: plain random, or Latin hypercube (stratified: every parameter's strata are used exactly once; McKay, Beckman, Conover, Technometrics 21(2), 1979).
 * Worst case: every corner (2^k, k ≤ 14) and the sensitivity (extreme value) estimate y0 ± Σ |∂y/∂p_i| Δp_i with the RSS estimate beside it; the corner found by the
 * signs of the sensitivities is run for real, so the page can say how far the linear estimate is from the truth.
 */
export function rng(seed = 1) {
  let z = (seed >>> 0) || 1;
  const sm = () => { z = (z + 0x9e3779b9) >>> 0; let t = z ^ (z >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); t ^= t >>> 15; return t >>> 0; };
  let a = sm(), b = sm(), c = sm(), d = sm();
  const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0;
  const next = () => { const r = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0; const t = (b << 9) >>> 0; c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = rotl(d, 11); a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0; return r / 4294967296; };
  next(); next();
  let spare = null;
  const normal = () => { if (spare !== null) { const s = spare; spare = null; return s; } let u = 0; while (u === 0) u = next(); const v = next(), m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v); };
  return { next, normal };
}
/** Inverse normal cumulative (Acklam's rational approximation, relative error 1.15e-9), for stratified Gaussian draws. */
export function normInv(p) {
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const lo = 0.02425; let q, r;
  if (p < lo) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** params: [{ name, nominal, tol (fraction), dist: 'uniform'|'gauss', group?, track? }] → deviations u in [−1, 1] per parameter for sample k of n. */
function draws(params, n, r, method) {
  const k = params.length, U = Array.from({ length: n }, () => new Float64Array(k));
  const groups = new Map(); params.forEach((p, j) => { if (p.group) { if (!groups.has(p.group)) groups.set(p.group, []); groups.get(p.group).push(j); } });
  const unit = (dist, q) => (dist === 'gauss' ? Math.max(-1, Math.min(1, normInv(Math.min(Math.max(q, 1e-12), 1 - 1e-12)) / 3)) : 2 * q - 1);
  // one stratified (or random) column of quantiles per independent source
  const column = () => { const q = new Float64Array(n); if (method === 'lhs') { const perm = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; } for (let i = 0; i < n; i++) q[i] = (perm[i] + r.next()) / n; } else for (let i = 0; i < n; i++) q[i] = r.next(); return q; };
  const own = params.map(() => column()), shared = new Map(); for (const g of groups.keys()) shared.set(g, column());
  for (let j = 0; j < k; j++) { const p = params[j]; for (let i = 0; i < n; i++) { const own_u = unit(p.dist, own[j][i]); if (p.group) { const tr = p.track === undefined ? 1 : p.track, su = unit(p.dist, shared.get(p.group)[i]); U[i][j] = tr * su + (1 - tr) * own_u; } else U[i][j] = own_u; } }
  return U;
}
const pct = (sorted, q) => { const x = q * (sorted.length - 1), lo = Math.floor(x), hi = Math.ceil(x); return sorted[lo] + (sorted[hi] - sorted[lo]) * (x - lo); };
export const valueOf = (p, u) => p.nominal * (1 + p.tol * u);

/**
 * monteCarlo({ params, run(values: number[]) → number | {key: number}, n, seed, method: 'random'|'lhs', limits: {key: {lo, hi}}, budgetMs })
 * → { n, ran, seed, stats: { key: { mean, std, min, max, p1, p5, p50, p95, p99, yield, cpk, hist: {edges, counts}, values } }, failures }
 */
export function monteCarlo({ params, run, n = 200, seed = 1, method = 'random', limits = {}, budgetMs = Infinity, keepValues = true, bins = 20 }) {
  const r = rng(seed), U = draws(params, n, r, method), cols = {}, t0 = Date.now(); let ran = 0, failures = 0;
  for (let i = 0; i < n; i++) {
    if (Date.now() - t0 > budgetMs) break;
    let out; try { out = run(params.map((p, j) => valueOf(p, U[i][j]))); } catch { out = null; }
    ran++;
    if (out === null || out === undefined) { failures++; continue; }
    const o = typeof out === 'number' ? { value: out } : out;
    let bad = false; for (const key in o) if (!Number.isFinite(o[key])) bad = true;
    if (bad) { failures++; continue; }
    for (const key in o) (cols[key] = cols[key] || []).push(o[key]);
  }
  const stats = {};
  for (const key in cols) {
    const v = cols[key], m = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(v.length - 1, 1)), s = [...v].sort((a, b) => a - b), lim = limits[key] || {};
    const lo = s[0], hi = s[s.length - 1], w = (hi - lo) / bins || 1, counts = new Array(bins).fill(0); for (const x of v) counts[Math.min(bins - 1, Math.floor((x - lo) / w))]++;
    const ok = v.filter((x) => (lim.lo === undefined || x >= lim.lo) && (lim.hi === undefined || x <= lim.hi)).length;
    let cpk = null; if (sd > 0 && (lim.lo !== undefined || lim.hi !== undefined)) cpk = Math.min(lim.hi !== undefined ? (lim.hi - m) / (3 * sd) : Infinity, lim.lo !== undefined ? (m - lim.lo) / (3 * sd) : Infinity);
    stats[key] = { mean: m, std: sd, min: lo, max: hi, p1: pct(s, 0.01), p5: pct(s, 0.05), p50: pct(s, 0.5), p95: pct(s, 0.95), p99: pct(s, 0.99), yield: ok / v.length, cpk, hist: { edges: Array.from({ length: bins + 1 }, (_, i) => lo + i * w), counts }, values: keepValues ? v : undefined };
  }
  return { n, ran, seed, method, stats, failures, ms: Date.now() - t0 };
}

/** Worst case of one measurement: { params, run(values) → number, mode: 'corners' | 'sensitivity' | 'both' }. */
export function worstCase({ params, run, maxCornerParams = 14 }) {
  const k = params.length, nom = params.map((p) => p.nominal), y0 = run(nom);
  const sens = params.map((p, j) => { const h = p.nominal * p.tol; if (!h) return 0; const up = nom.slice(), dn = nom.slice(); up[j] += h; dn[j] -= h; return (run(up) - run(dn)) / (2 * h); });
  const dev = params.map((p, j) => Math.abs(sens[j]) * p.nominal * p.tol);
  const evaHi = y0 + dev.reduce((s, x) => s + x, 0), evaLo = y0 - dev.reduce((s, x) => s + x, 0), rss = Math.sqrt(dev.reduce((s, x) => s + x * x, 0));
  const pick = (dir) => params.map((p, j) => p.nominal * (1 + p.tol * (sens[j] === 0 ? 0 : Math.sign(sens[j]) * dir)));
  const hiSet = pick(1), loSet = pick(-1), real = { hi: run(hiSet), lo: run(loSet) };
  let corners = null;
  if (k <= maxCornerParams && k > 0) {
    let hi = -Infinity, lo = Infinity, hiAt = null, loAt = null;
    for (let m = 0; m < (1 << k); m++) { const v = params.map((p, j) => p.nominal * (1 + p.tol * ((m >> j) & 1 ? 1 : -1))); const y = run(v); if (y > hi) { hi = y; hiAt = m; } if (y < lo) { lo = y; loAt = m; } }
    corners = { hi, lo, count: 1 << k, hiAt: params.map((p, j) => ((hiAt >> j) & 1 ? '+' : '-')), loAt: params.map((p, j) => ((loAt >> j) & 1 ? '+' : '-')) };
  }
  return { nominal: y0, sensitivity: params.map((p, j) => ({ name: p.name, dydp: sens[j], share: rss > 0 ? dev[j] ** 2 / (rss * rss) : 0, swing: dev[j] })), eva: { hi: evaHi, lo: evaLo }, rss: { hi: y0 + rss, lo: y0 - rss }, atSensitivityCorner: real, corners };
}

/** Tolerance rules → parameter list for a circuit: "R 5%", "C 10% gauss", "R1 1%", "L 20% uniform group=lg track=0.8". Longest name match wins; a bare letter matches every part of that kind. */
export function parseRules(text) {
  const rules = [];
  for (const raw of String(text || '').split(/\r?\n|;/)) {
    const s = raw.trim(); if (!s || s[0] === '#' || s[0] === '*') continue;
    const tk = s.split(/\s+/), name = tk[0], m = /^([\d.]+)\s*(%?)$/.exec(tk[1] || ''); if (!m) { rules.push({ error: msg('ccem.spread.needs_tolerance', { rule: s }) }); continue; }
    const rule = { match: name, tol: Number(m[1]) / (m[2] === '%' ? 100 : 1), dist: 'uniform' };
    for (const x of tk.slice(2)) { if (/^gauss(ian)?$/i.test(x)) rule.dist = 'gauss'; else if (/^uniform$/i.test(x)) rule.dist = 'uniform'; else { const g = /^group=(.+)$/i.exec(x), t = /^track=([\d.]+)$/i.exec(x); if (g) rule.group = g[1]; if (t) rule.track = Number(t[1]); } }
    rules.push(rule);
  }
  return rules;
}
export function paramsFromCircuit(circuit, rules) {
  const params = [], used = new Set();
  for (const e of circuit.elements) {
    if (!['R', 'C', 'L', 'V', 'I'].includes(e.kind)) continue;
    const nm = e.name.toLowerCase(); let best = null;
    for (const r of rules) { if (r.error) continue; const q = r.match.toLowerCase(); if (q === nm || (q.length === 1 && nm[0] === q)) { if (!best || q.length > best.match.length) best = r; } }
    if (!best) continue;
    const nominal = e.kind === 'V' || e.kind === 'I' ? (e.p.wave && e.p.wave.dc) || 0 : e.p.value;
    if (!nominal) continue;
    params.push({ name: e.name, nominal, tol: best.tol, dist: best.dist, group: best.group, track: best.track, element: e.name }); used.add(e.name);
  }
  return params;
}
export function applyValues(circuit, params, values) {
  const by = new Map(circuit.elements.map((e) => [e.name, e]));
  params.forEach((p, j) => { const e = by.get(p.element); if (!e) return; if (e.kind === 'V' || e.kind === 'I') e.p.wave = { ...(e.p.wave || {}), dc: values[j] }; else e.p.value = values[j]; });
}
