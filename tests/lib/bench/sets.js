/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * sets.js — an index over very large measurement sets (0.12 EC.21.2). DOM-free.
 *
 * A channel of hundreds of millions of samples cannot be walked for every question or every redraw. The index keeps, for blocks of the
 * samples and then for blocks of blocks (a pyramid, fan-out F), the count, minimum, maximum, sum and sum of squares. With it:
 *   - range(i0, i1): count, min, max, mean, rms and standard deviation of any slice, exact, in about F × log_F(n) steps (whole blocks are
 *     read from the pyramid, the ragged ends from the samples). Sums are Kahan-compensated, 64-bit throughout.
 *   - decimate(i0, i1, pixels): the minimum and maximum of each pixel column, so a plot of 10^9 points is drawn from 2 × pixels numbers
 *     and never hides a spike.
 *   - findAbove / findBelow(threshold, from): the first sample past a level, skipping every block whose maximum (minimum) does not reach it.
 *   - events(threshold, hysteresis): every excursion over a level (start, end, peak, area), using the same skipping.
 *   - toBytes / fromBytes: the index alone, as a small file (header + Float64 columns), kept beside the data so a set is indexed once.
 * The samples themselves are never copied: the index is built over any array-like (Float64Array, Float32Array, a typed-array view
 * into a memory-mapped file read in chunks, or a { length, get(i) } source with `chunk(i0, i1)` for sets that live on disk).
 *
 *   buildIndex(samples, { block = 256, fanout = 16 }) → index        range(index, samples, i0, i1)      decimate(index, samples, i0, i1, pixels)
 *   findAbove(index, samples, threshold, from = 0) → i | -1          findBelow(…)      events(index, samples, threshold, { hysteresis = 0, from, to })
 *   toBytes(index) → Uint8Array      fromBytes(bytes) → index
 *   createCatalogue() → { add(name, entry), search({ text, minGreater, maxLess, … }), toJson(), fromJson(text) }   one index entry per channel of many files
 */
const MAGIC = 0x43434958;   // "CCIX"

function sumInto(acc, v) { const y = v - acc.c, t = acc.s + y; acc.c = t - acc.s - y; acc.s = t; }

export function buildIndex(samples, { block = 256, fanout = 16 } = {}) {
  const n = samples.length;
  if (!(block >= 2) || !(fanout >= 2)) throw new Error('block and fanout must be at least 2') /* i18n-ignore: developer assertion on an option */;
  const levels = [];
  // level 0: blocks of `block` samples
  const nb = Math.ceil(n / block), L0 = { size: block, count: new Float64Array(nb), min: new Float64Array(nb), max: new Float64Array(nb), sum: new Float64Array(nb), sumsq: new Float64Array(nb) };
  for (let b = 0; b < nb; b++) {
    const lo = b * block, hi = Math.min(n, lo + block);
    let mn = Infinity, mx = -Infinity; const s = { s: 0, c: 0 }, q = { s: 0, c: 0 };
    for (let i = lo; i < hi; i++) { const v = samples[i]; if (v < mn) mn = v; if (v > mx) mx = v; sumInto(s, v); sumInto(q, v * v); }
    L0.count[b] = hi - lo; L0.min[b] = mn; L0.max[b] = mx; L0.sum[b] = s.s; L0.sumsq[b] = q.s;
  }
  levels.push(L0);
  while (levels[levels.length - 1].count.length > 1) {
    const p = levels[levels.length - 1], m = Math.ceil(p.count.length / fanout), L = { size: p.size * fanout, count: new Float64Array(m), min: new Float64Array(m), max: new Float64Array(m), sum: new Float64Array(m), sumsq: new Float64Array(m) };
    for (let b = 0; b < m; b++) {
      const lo = b * fanout, hi = Math.min(p.count.length, lo + fanout);
      let mn = Infinity, mx = -Infinity, c = 0; const s = { s: 0, c: 0 }, q = { s: 0, c: 0 };
      for (let i = lo; i < hi; i++) { c += p.count[i]; if (p.min[i] < mn) mn = p.min[i]; if (p.max[i] > mx) mx = p.max[i]; sumInto(s, p.sum[i]); sumInto(q, p.sumsq[i]); }
      L.count[b] = c; L.min[b] = mn; L.max[b] = mx; L.sum[b] = s.s; L.sumsq[b] = q.s;
    }
    levels.push(L);
  }
  return { n, block, fanout, levels };
}

/** Visit the pieces that exactly cover [i0, i1): whole blocks as high up the pyramid as they fit, the ragged ends as raw sample ranges. */
function cover(ix, i0, i1, onBlock, onRaw) {
  const walk = (lvl, b, lo, hi) => {                                         // block b of level lvl spans samples [b·size, (b+1)·size)
    const L = ix.levels[lvl], s = b * L.size, e = Math.min(ix.n, s + L.size);
    if (e <= lo || s >= hi) return;
    if (s >= lo && e <= hi) { onBlock(L, b); return; }
    if (lvl === 0) { onRaw(Math.max(lo, s), Math.min(hi, e)); return; }
    const child = ix.levels[lvl - 1], f = Math.round(L.size / child.size), first = b * f;
    for (let c = first; c < Math.min(child.count.length, first + f); c++) walk(lvl - 1, c, lo, hi);
  };
  const top = ix.levels.length - 1;
  for (let b = 0; b < ix.levels[top].count.length; b++) walk(top, b, i0, i1);
}

export function range(ix, samples, i0 = 0, i1 = ix.n) {
  i0 = Math.max(0, Math.floor(i0)); i1 = Math.min(ix.n, Math.floor(i1));
  if (!(i1 > i0)) return { count: 0, min: NaN, max: NaN, mean: NaN, rms: NaN, std: NaN };
  let c = 0, mn = Infinity, mx = -Infinity; const s = { s: 0, c: 0 }, q = { s: 0, c: 0 };
  cover(ix, i0, i1, (L, b) => { c += L.count[b]; if (L.min[b] < mn) mn = L.min[b]; if (L.max[b] > mx) mx = L.max[b]; sumInto(s, L.sum[b]); sumInto(q, L.sumsq[b]); },
    (lo, hi) => { for (let i = lo; i < hi; i++) { const v = samples[i]; c++; if (v < mn) mn = v; if (v > mx) mx = v; sumInto(s, v); sumInto(q, v * v); } });
  const mean = s.s / c, rms = Math.sqrt(q.s / c), varr = c > 1 ? Math.max(0, (q.s - c * mean * mean) / (c - 1)) : 0;
  return { count: c, min: mn, max: mx, mean, rms, std: Math.sqrt(varr) };
}

export function decimate(ix, samples, i0, i1, pixels) {
  i0 = Math.max(0, Math.floor(i0)); i1 = Math.min(ix.n, Math.floor(i1)); pixels = Math.max(1, Math.floor(pixels));
  const out = { x: [], min: [], max: [] }, span = i1 - i0;
  if (span <= 0) return out;
  for (let p = 0; p < pixels; p++) {
    const lo = i0 + Math.floor((p * span) / pixels), hi = i0 + Math.floor(((p + 1) * span) / pixels);
    if (hi <= lo) continue;
    const r = range(ix, samples, lo, hi); out.x.push(lo); out.min.push(r.min); out.max.push(r.max);
  }
  return out;
}

function find(ix, samples, test, from, key) {                               // first sample index ≥ from where test(value); skips blocks whose min/max says no
  from = Math.max(0, Math.floor(from));
  let hit = -1;
  const visit = (lvl, b) => {
    if (hit >= 0) return;
    const L = ix.levels[lvl], s = b * L.size, e = Math.min(ix.n, s + L.size);
    if (e <= from || !test(L[key][b])) return;
    if (lvl === 0) { for (let i = Math.max(from, s); i < e; i++) if (test(samples[i])) { hit = i; return; } return; }
    const child = ix.levels[lvl - 1], f = Math.round(L.size / child.size);
    for (let c = b * f; c < Math.min(child.count.length, (b + 1) * f) && hit < 0; c++) visit(lvl - 1, c);
  };
  const top = ix.levels.length - 1;
  for (let b = 0; b < ix.levels[top].count.length && hit < 0; b++) visit(top, b);
  return hit;
}
export const findAbove = (ix, samples, threshold, from = 0) => find(ix, samples, (v) => v > threshold, from, 'max');
export const findBelow = (ix, samples, threshold, from = 0) => find(ix, samples, (v) => v < threshold, from, 'min');

/** Excursions above `threshold`: start at the first sample above it, end at the first sample at or below threshold − hysteresis. */
export function events(ix, samples, threshold, { hysteresis = 0, from = 0, to = ix.n, max = 100000 } = {}) {
  const out = []; let i = Math.max(0, from);
  while (i < to && out.length < max) {
    const s = findAbove(ix, samples, threshold, i); if (s < 0 || s >= to) break;
    let e = s, peak = samples[s], at = s, area = 0;
    const lowEnd = threshold - hysteresis;
    while (e < to && samples[e] > lowEnd) { const v = samples[e]; if (v > peak) { peak = v; at = e; } area += v - threshold; e++; }
    out.push({ start: s, end: e, peak, peakAt: at, area, open: e >= to });
    i = e + 1;
  }
  return out;
}

export function toBytes(ix) {
  const cols = ['count', 'min', 'max', 'sum', 'sumsq'], table = 24 + 4 * ix.levels.length, start = Math.ceil(table / 8) * 8;
  const out = new Uint8Array(start + 8 * 5 * ix.levels.reduce((s, L) => s + L.count.length, 0)), d = new DataView(out.buffer);
  d.setUint32(0, MAGIC, true); d.setUint32(4, ix.levels.length, true); d.setUint32(8, ix.block, true); d.setUint32(12, ix.fanout, true); d.setFloat64(16, ix.n, true);
  let o = 24; for (const L of ix.levels) { d.setUint32(o, L.count.length, true); o += 4; }
  o = start;
  for (const L of ix.levels) for (const c of cols) { const a = L[c]; for (let i = 0; i < a.length; i++) { d.setFloat64(o, a[i], true); o += 8; } }
  return out;
}
export function fromBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes), d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 24 || d.getUint32(0, true) !== MAGIC) throw new Error(msg('ccbench.sets.not_index'));
  const nl = d.getUint32(4, true), block = d.getUint32(8, true), fanout = d.getUint32(12, true), n = d.getFloat64(16, true);
  if (nl < 1 || nl > 64) throw new Error(msg('ccbench.sets.not_index'));
  const sizes = []; let o = 24; for (let i = 0; i < nl; i++) { sizes.push(d.getUint32(o, true)); o += 4; }
  o = Math.ceil(o / 8) * 8;
  if (b.length < o + 8 * 5 * sizes.reduce((s, x) => s + x, 0)) throw new Error(msg('ccbench.sets.index_short'));
  const levels = []; let size = block;
  for (const m of sizes) { const L = { size }; for (const c of ['count', 'min', 'max', 'sum', 'sumsq']) { const a = new Float64Array(m); for (let i = 0; i < m; i++) { a[i] = d.getFloat64(o, true); o += 8; } L[c] = a; } levels.push(L); size *= fanout; }
  return { n, block, fanout, levels };
}

/** A catalogue of channels across many files: name, file, sample count, rate, min, max, mean, and the index file's name. */
export function createCatalogue() {
  const rows = [];
  return {
    rows,
    add(entry) { const e = { file: '', channel: '', unit: '', n: 0, dt: 1, min: NaN, max: NaN, mean: NaN, ...entry }; rows.push(e); return e; },
    addChannel(file, channel, samples, ix, { unit = '', dt = 1 } = {}) { const r = range(ix, samples, 0, ix.n); return this.add({ file, channel, unit, n: ix.n, dt, min: r.min, max: r.max, mean: r.mean }); },
    search({ text = '', minGreater = null, maxLess = null, unit = null } = {}) {
      const t = String(text).toLowerCase();
      return rows.filter((r) => (!t || (r.file + ' ' + r.channel).toLowerCase().includes(t)) && (minGreater === null || r.max > minGreater) && (maxLess === null || r.min < maxLess) && (unit === null || r.unit === unit));
    },
    toJson() { return JSON.stringify({ format: 'cadcraft-measurement-catalogue', version: 1, rows }); },
    fromJson(text) { const j = JSON.parse(text); if (j.format !== 'cadcraft-measurement-catalogue' || !Array.isArray(j.rows)) throw new Error(msg('ccbench.sets.not_catalogue')); rows.length = 0; for (const r of j.rows.slice(0, 1e6)) rows.push(r); return rows.length; },
  };
}
