/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bom.js — the parts list of a board with lifecycle fields (0.12 EC.1). DOM-free.
 *
 * partsList(board, fields) groups the board's parts into lines (same part number, or same value and footprint when there is none) and joins each line
 * with what the person keeps about it: maker, maker's part number, lifecycle state, the date that state was looked up and where, a second source, a
 * note. The lifecycle states are OURS (a plain five-step scale), not a supplier's vocabulary. Nothing is looked up anywhere: there is no part-data
 * service behind this, so a state is only as good as the date beside it, and bomChecks() says when it is old or missing.
 */
export const LIFECYCLE = ['unknown', 'active', 'not-for-new', 'last-buy', 'obsolete'];
export const FIELD_KEYS = ['maker', 'mpn', 'lifecycle', 'checked', 'source', 'second', 'note'];
const txt = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
export const lineKey = (p) => (p.part ? 'pn:' + p.part : 'vf:' + (p.value || '') + '|' + (p.footprint || ''));
/** Untrusted lifecycle fields for one line. */
export function cleanFields(raw = {}) { const f = { maker: txt(raw.maker, 80), mpn: txt(raw.mpn, 80), lifecycle: LIFECYCLE.includes(raw.lifecycle) ? raw.lifecycle : 'unknown', checked: isDate(String(raw.checked || '')) ? String(raw.checked) : '', source: txt(raw.source, 160), second: txt(raw.second, 80), note: txt(raw.note, 200) }; return f; }
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/** → [{ key, refs[], qty, value, footprint, part, top, bottom, ...fields }] sorted by the first reference. fields = { [key]: { maker, mpn, … } }. */
export function partsList(board, fields = {}) {
  const map = new Map();
  for (const p of board.parts) { const k = lineKey(p); let l = map.get(k); if (!l) map.set(k, l = { key: k, refs: [], qty: 0, value: p.value || '', footprint: p.footprint || '', part: p.part || '', top: 0, bottom: 0 }); l.refs.push(p.ref); l.qty++; l[p.side === 'bottom' ? 'bottom' : 'top']++; }
  const rows = [...map.values()].map((l) => ({ ...l, refs: l.refs.sort(natural), ...cleanFields(fields[l.key]) }));
  return rows.sort((a, b) => natural(a.refs[0], b.refs[0]));
}

/**
 * What to look at before the board is ordered. opts = { today: 'YYYY-MM-DD' (the caller's date: the engine reads no clock), staleDays (365) }.
 * → [{ code, severity, key, refs, … }]: bom.obsolete (error), bom.last-buy, bom.not-for-new, bom.no-mpn, bom.no-second (only for lines not active),
 * bom.unknown, bom.stale (state older than staleDays), bom.no-date (a state with no date).
 */
export function bomChecks(rows, { today = '', staleDays = 365 } = {}) {
  const out = [], add = (code, severity, r, extra = {}) => out.push({ code, severity, key: r.key, refs: r.refs.slice(0, 12), qty: r.qty, ...extra });
  const t = isDate(today) ? Date.parse(today + 'T00:00:00Z') : NaN;
  for (const r of rows) {
    if (r.lifecycle === 'obsolete') add('bom.obsolete', 'error', r); else if (r.lifecycle === 'last-buy') add('bom.last-buy', 'warning', r); else if (r.lifecycle === 'not-for-new') add('bom.not-for-new', 'warning', r); else if (r.lifecycle === 'unknown') add('bom.unknown', 'info', r);
    if (!r.mpn) add('bom.no-mpn', 'info', r);
    if (r.lifecycle !== 'unknown' && r.lifecycle !== 'active' && !r.second) add('bom.no-second', 'warning', r);
    if (r.lifecycle !== 'unknown') { if (!r.checked) add('bom.no-date', 'warning', r); else if (Number.isFinite(t)) { const days = Math.round((t - Date.parse(r.checked + 'T00:00:00Z')) / 86400000); if (days > staleDays) add('bom.stale', 'warning', r, { days }); } }
  }
  return out;
}
export const bomSummary = (rows) => ({ lines: rows.length, parts: rows.reduce((s, r) => s + r.qty, 0), byState: Object.fromEntries(LIFECYCLE.map((s) => [s, rows.filter((r) => r.lifecycle === s).length])) });

// ---- CSV (RFC 4180 quoting; a cell that would start a formula in a spreadsheet gets a leading apostrophe) ----------------------------------
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const CSV_COLUMNS = ['key', 'refs', 'qty', 'value', 'footprint', 'part', 'maker', 'mpn', 'lifecycle', 'checked', 'source', 'second', 'note'];
/** head: the column titles in the person's words, in CSV_COLUMNS order (default: the keys). */
export function bomCsv(rows, head = CSV_COLUMNS) { return [head.map(cell).join(','), ...rows.map((r) => CSV_COLUMNS.map((c) => cell(c === 'refs' ? r.refs.join(' ') : r[c])).join(','))].join('\r\n') + '\r\n'; }
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false; const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((v) => v !== '')) rows.push(row); row = []; } else cur += c; }
  row.push(cur); if (row.some((v) => v !== '')) rows.push(row); return rows;
}
/**
 * Read lifecycle fields back from a CSV written by bomCsv (the first column is the line key; the column ORDER is what counts, the titles may be in any
 * language). → { fields: { key: {…} }, read, skipped }. A leading apostrophe put in by bomCsv is taken off again.
 */
export function readBomCsv(text) {
  const rows = parseCsv(text).slice(1), fields = {}; let read = 0, skipped = 0; const un = (v) => String(v ?? '').replace(/^'(?=[=+\-@])/, '');
  for (const r of rows) { const key = un(r[0]); if (!/^(pn|vf):/.test(key) || r.length < CSV_COLUMNS.length) { skipped++; continue; } const o = {}; FIELD_KEYS.forEach((k) => { o[k] = un(r[CSV_COLUMNS.indexOf(k)]); }); fields[key] = cleanFields(o); read++; }
  return { fields, read, skipped };
}
