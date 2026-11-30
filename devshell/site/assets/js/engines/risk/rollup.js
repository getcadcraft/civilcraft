/* SPDX-License-Identifier: Apache-2.0 */
import { problem, method, msg } from './common.js';

/**
 * rollup.js — a failure rate for an assembly from its parts list, with the person's own rates (0.12 EC.22).
 *
 * No failure-rate data is in here and none is looked up: every rate is typed or read from the person's file, in the unit they say.
 *   row: { ref, part, qty (whole number ≥ 1, default 1), rate, unit ('fit' | 'per-hour' | 'per-1e6h' | 'mtbf-h'), duty (0–1, the share of the
 *          time the part is working, default 1), group }
 * The model is the plain one: parts fail independently, each at a constant rate, and the assembly fails when any one part fails (a series
 * system). Then the rates add and the life is exponential. It is a closed form: R(t) = Π exp(−λi t) = exp(−(Σ λi) t), so λ = Σ λi and the
 * mean life is ∫ R(t) dt = 1/λ (the series structure of any reliability textbook; checked by hand in bin/test-safety.mjs):
 *   λ = Σ qty · duty · rate          MTBF = 1 / λ          R(t) = exp(−λ t)
 * Redundancy, repair, wear-out and common cause are NOT in a parts roll-up: use the fault tree, the block diagram or the Markov model.
 */
export const RATE_UNITS = ['fit', 'per-hour', 'per-1e6h', 'mtbf-h'];
export const FIT = 1e-9;   // 1 FIT = one failure in 10^9 device-hours (the unit's definition)
/** A rate in the given unit as failures per hour; NaN when it cannot be read. */
export function perHour(rate, unit = 'fit') {
  const x = typeof rate === 'number' ? rate : parseFloat(String(rate ?? '').replace(',', '.'));
  if (!Number.isFinite(x) || x < 0) return NaN;
  switch (unit) {
    case 'fit': return x * FIT;
    case 'per-hour': return x;
    case 'per-1e6h': return x * 1e-6;
    case 'mtbf-h': return x > 0 ? 1 / x : NaN;
    default: return NaN;
  }
}
export const M_ROLLUP = method({ key: 'ccrisk.rollup.m.name' }, 'λ = Σ n·d·λi, MTBF = 1/λ, R(t) = exp(−λt): the closed form for independent constant-rate parts in series',
  [{ key: 'ccrisk.rollup.m.l1' }, { key: 'ccrisk.rollup.m.l2' }, { key: 'ccrisk.rollup.m.l3' }, { key: 'ccrisk.rollup.m.l4' }]);

/**
 * Roll a parts list up. opts: { unit (default unit for rows that name none, 'fit'), mission (hours, for R(t)) }.
 * → { ok, rows: [{ …row, lambda (per hour, qty and duty applied) | null, share }], lambda, fit, mtbf, reliability (at mission) | null,
 *     groups: [{ group, lambda, fit, share, parts }], parts (count incl. qty), rated, missing: [ref], problems, method }
 */
export function rollup(rows, opts = {}) {
  const defUnit = RATE_UNITS.includes(opts.unit) ? opts.unit : 'fit', probs = [], out = [], seen = new Set();
  let total = 0, parts = 0, rated = 0; const missing = [], groups = new Map();
  for (const [i, r] of (Array.isArray(rows) ? rows : []).entries()) {
    const ref = String(r?.ref ?? '').trim() || msg('ccrisk.fmeda.rowid', { n: i + 1 }), about = [{ id: ref }];
    if (seen.has(ref)) probs.push(problem('rollup-duplicate', 'warning', msg('ccrisk.rollup.duplicate', { ref }), about)); seen.add(ref);
    let qty = r?.qty === undefined || r?.qty === null || r?.qty === '' ? 1 : Number(r.qty);
    if (!(Number.isInteger(qty) && qty >= 1)) { probs.push(problem('rollup-qty', 'error', msg('ccrisk.rollup.qty', { ref }), about)); qty = NaN; }
    let duty = r?.duty === undefined || r?.duty === null || r?.duty === '' ? 1 : Number(r.duty);
    if (!(duty >= 0 && duty <= 1)) { probs.push(problem('rollup-duty', 'error', msg('ccrisk.rollup.duty', { ref }), about)); duty = NaN; }
    const unit = RATE_UNITS.includes(r?.unit) ? r.unit : defUnit, blank = r?.rate === undefined || r?.rate === null || String(r.rate).trim() === '';
    const base = blank ? NaN : perHour(r.rate, unit);
    if (!blank && !Number.isFinite(base)) probs.push(problem('rollup-rate', 'error', msg(unit === 'mtbf-h' ? 'ccrisk.rollup.rate.mtbf' : 'ccrisk.rollup.rate', { ref, text: String(r.rate).slice(0, 40) }), about));
    const lambda = Number.isFinite(base) && Number.isFinite(qty) && Number.isFinite(duty) ? base * qty * duty : null;
    if (Number.isFinite(qty)) parts += qty;
    if (lambda === null) { if (blank) missing.push(ref); }
    else { total += lambda; if (Number.isFinite(qty)) rated += qty; const g = String(r?.group ?? '').trim(); const e = groups.get(g) || { group: g, lambda: 0, parts: 0 }; e.lambda += lambda; e.parts += qty; groups.set(g, e); }
    out.push({ ...r, ref, qty: Number.isFinite(qty) ? qty : null, duty: Number.isFinite(duty) ? duty : null, unit, lambda });
  }
  for (const r of out) r.share = r.lambda !== null && total > 0 ? r.lambda / total : r.lambda === null ? null : 0;
  if (missing.length) probs.push(problem('rollup-missing', 'warning', msg('ccrisk.rollup.missing', { n: missing.length, list: missing.slice(0, 12).join(', '), more: missing.length > 12 ? ' …' : '' }), missing.slice(0, 12).map((id) => ({ id })), { found: missing.length }));
  if (!out.length) probs.push(problem('rollup-empty', 'warning', msg('ccrisk.rollup.empty'), []));
  const mission = Number(opts.mission);
  return { ok: !probs.some((p) => p.severity === 'error'), rows: out, lambda: total, fit: total / FIT, mtbf: total > 0 ? 1 / total : null,
    reliability: mission > 0 && Number.isFinite(mission) ? Math.exp(-total * mission) : null, mission: mission > 0 ? mission : null,
    groups: [...groups.values()].map((g) => ({ ...g, fit: g.lambda / FIT, share: total > 0 ? g.lambda / total : 0 })).sort((a, b) => b.lambda - a.lambda || (a.group < b.group ? -1 : 1)),
    parts, rated, missing, problems: probs, method: M_ROLLUP };
}

/** One CSV line into cells (quoted cells, doubled quotes; separator , ; or tab). */
function splitLine(line, sep) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out.map((s) => s.trim());
}
const HEAD = { ref: /^(ref(erence)?( ?des(ignator)?)?|designator|item|id|tag|pos(ition)?)$/i, part: /^(part( ?(number|no\.?|name))?|description|component|name|value|type)$/i, qty: /^(qty|quantity|count|n|pcs)$/i,
  rate: /^(rate|failure ?rate|lambda|λ|fit|mtbf)(\b.*)?$/i, unit: /^(unit|rate ?unit)$/i, duty: /^(duty|duty ?cycle)$/i, group: /^(group|assembly|board|block|section|category)$/i };
/**
 * A parts list as text (CSV with , ; or tab; first line the headings) → { rows, problems, columns }. The headings decide the columns: a reference,
 * a part, a quantity, a rate (a heading that says FIT or MTBF sets that unit), and optionally a unit, a duty and a group. Limit 20,000 lines.
 */
export function readPartsCsv(text, { unit = 'fit' } = {}) {
  const lines = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\n|\r/).filter((l) => l.trim() !== '').slice(0, 20001), probs = [];
  if (lines.length < 2) return { rows: [], columns: {}, problems: [problem('parts-empty', 'error', msg('ccrisk.rollup.file.empty'), [])] };
  const first = lines[0], sep = [',', ';', '\t'].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const head = splitLine(first, sep), col = {};
  head.forEach((h, i) => { for (const [k, re] of Object.entries(HEAD)) if (col[k] === undefined && re.test(h)) { col[k] = i; break; } });
  if (col.rate === undefined) probs.push(problem('parts-no-rate', 'warning', msg('ccrisk.rollup.file.norate'), []));
  let fileUnit = RATE_UNITS.includes(unit) ? unit : 'fit';
  if (col.rate !== undefined) { const h = head[col.rate].toLowerCase(); if (/mtbf/.test(h)) fileUnit = 'mtbf-h'; else if (/fit/.test(h)) fileUnit = 'fit'; else if (/1e-?6|10\^?-?6|million/.test(h)) fileUnit = 'per-1e6h'; else if (/\/ ?h|per ?h/.test(h)) fileUnit = 'per-hour'; }
  const UNIT_WORD = { fit: 'fit', '1/h': 'per-hour', '/h': 'per-hour', 'per hour': 'per-hour', // i18n-ignore: a unit word read from a file
    'per-hour': 'per-hour', 'per-1e6h': 'per-1e6h', '1e-6/h': 'per-1e6h', fpmh: 'per-1e6h', mtbf: 'mtbf-h', 'mtbf-h': 'mtbf-h', h: 'mtbf-h', hours: 'mtbf-h' };
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const c = splitLine(lines[i], sep), get = (k) => (col[k] === undefined ? '' : (c[col[k]] ?? ''));
    const u = UNIT_WORD[get('unit').toLowerCase()] || fileUnit, q = get('qty'), d = get('duty');
    rows.push({ ref: get('ref').slice(0, 80) || msg('ccrisk.fmeda.rowid', { n: i }), part: get('part').slice(0, 200), qty: q === '' ? 1 : Number(q.replace(',', '.')), rate: get('rate').replace(',', '.'), unit: u, duty: d === '' ? 1 : Number(d.replace(',', '.')), group: get('group').slice(0, 80) });
  }
  return { rows, columns: col, unit: fileUnit, problems: probs };
}
