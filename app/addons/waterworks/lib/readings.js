/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; problem codes are words in the host's strings (wn.* keys) */
/**
 * readings.js — field readings from a SCADA or historian export, in model terms (0.12 WN.14). DOM-free, no imports but util.js.
 *
 *   parseSetup(text)  → { tags: [{ tag, kind, id, unit, scale, offset, min, max, sigma }], zones: [{ id, inlets: [{ pipe, sign }], nodes, night }], errors: [{ line, code }] }
 *   parseReadings(text, { tags, units, dateOrder, timeUnit, useUncertain, stuckRun }) → { ok, shape, delimiter, rows, series: Map tag → { tag, kind, id, unit, t: [epoch s], v: [project units], flag: [''|'bad'|...] },
 *                                         problems: [{ code, line?, tag?, n? }], counts, unmapped: [file tags the setup does not name], missing: [setup tags the file lacks], span: { from, to }, relative }
 *   align(parsed, { start, step, hours, method: 'mean' | 'nearest' | 'last', gapBins }) → { start, step, hours, times: [s from start], series: Map tag → { values: [number|null], n: [count in bin] }, gaps: [{ tag, from, to, bins }], clock0 }
 *   convert(value, kind, unit, units) → the value in project units (psi / kPa, gpm / L/s, ft / m), or null for an unknown unit
 *   fmtTime(epoch) → 'YYYY-MM-DD HH:MM' (the clock as written in the file)
 *
 * THE SETUP (one line each; # starts a comment). A tag line maps a sensor to the model:
 *     <tag> = pressure <node> [psi|kPa|bar|…] [scale=1] [offset=0] [min=] [max=] [sigma=]
 *   kinds: pressure (a junction), head (a node, elevation + pressure head), level (a tank, depth above its floor), flow (a pipe or pump; positive = from its first node to its second).
 *   Units are read from the line, else from a header such as `P12 (bar)` or a unit column, else assumed to be the project's own (and said so).
 *   value in project units = raw · unit factor · scale + offset.  A zone line names the pipes where water enters it:
 *     zone <id> inlets <pipe> <pipe> [-<pipe> …] [nodes <node> …] [night <from>-<to>]      (-pipe: flow in the pipe's direction LEAVES the zone; no nodes = every junction)
 * THE FILE (CSV; comma, semicolon, tab or bar; quoted cells; a comma as the decimal mark when the delimiter is not a comma; a BOM; lines before the header are skipped):
 *   wide  — a time column and one column per tag (`Time, P12 (psi), FT9 (gpm)`)
 *   long  — a time column, a tag column, a value column, and optionally quality and unit columns (the shape of most historian exports)
 *   Date and Time in two columns are joined. Times: ISO 8601 (with or without a zone offset), M/D/Y or D/M/Y with 12 or 24 hour clock, Unix seconds or milliseconds,
 *   or plain numbers = hours from the start (timeUnit 'h' | 'min' | 's'). A time with no zone is taken as the clock written; only differences matter, but
 *   a clock that jumps back (the end of summer time) is flagged `time_back`, never silently reordered.
 * Every reading that is not used is counted with a code: bad_value (not a number: empty, NaN, "Bad Input", "I/O Timeout", …), quality_bad, quality_uncertain, out_of_range,
 *   stuck (pressure or head unchanged for `stuckRun` readings, default 12), duplicate (same tag and time twice: the last is kept), time_bad, short_row, unit_unknown (the tag is skipped).
 */
import { num, problem } from './util.js';

export const MAX_READINGS = 600000;
const KINDS = ['pressure', 'head', 'level', 'flow'];

// ---------------------------------------------------------------------------------------------------------------------------- units
const L_PER_S = { gpm: 0.0630901964, 'l/s': 1, lps: 1, ls: 1, 'l/min': 1 / 60, lpm: 1 / 60, 'm3/h': 1000 / 3600, 'm3/hr': 1000 / 3600, cmh: 1000 / 3600, 'm3/s': 1000, cms: 1000, 'm3/d': 1000 / 86400, mgd: 43.8126364, cfs: 28.3168466, 'ft3/s': 28.3168466, 'ml/d': 1e6 / 86400, mld: 1e6 / 86400, 'ml/h': 1e6 / 3600, 'l/h': 1 / 3600, 'gal/min': 0.0630901964, cfm: 28.3168466 / 60, 'ft3/min': 28.3168466 / 60, 'mm3/s': 1e-6 };
const KPA = { psi: 6.89475729, kpa: 1, bar: 100, mbar: 0.1, pa: 0.001, mpa: 1000, 'kgf/cm2': 98.0665, 'kg/cm2': 98.0665, atm: 101.325, mh2o: 9.80665, mwc: 9.80665, mca: 9.80665, m: 9.80665, fth2o: 2.98898, ftwc: 2.98898, ft: 2.98898, inh2o: 0.249082, 'ft-h2o': 2.98898 };
const METRE = { m: 1, ft: 0.3048, cm: 0.01, mm: 0.001, in: 0.0254, yd: 0.9144 };
const key = (u) => String(u == null ? '' : u).trim().toLowerCase().replace(/[\s³²·]/g, (c) => ({ '³': '3', '²': '2' }[c] || '')).replace(/\^/g, '').replace(/³/g, '3').replace(/\.$/, '');
export function convert(value, kind, unit, units) {
  const x = num(value); if (x == null) return null;
  const u = key(unit);
  if (kind === 'flow') { const f = L_PER_S[u]; return f == null ? null : (units === 'm' ? x * f : x * f / 0.0630901964); }
  if (kind === 'pressure') { const f = KPA[u]; return f == null ? null : (units === 'm' ? x * f : x * f / 6.89475729); }
  if (kind === 'head' || kind === 'level') { const f = METRE[u]; return f == null ? null : (units === 'm' ? x * f : x * f / 0.3048); }
  return null;
}
const defaultUnit = (kind, units) => (kind === 'flow' ? (units === 'm' ? 'L/s' : 'gpm') : kind === 'pressure' ? (units === 'm' ? 'kPa' : 'psi') : (units === 'm' ? 'm' : 'ft'));
const isUnit = (kind, u) => convert(1, kind, u, 'm') != null;
const anyUnit = (s) => KINDS.some((k) => isUnit(k, s));

// ---------------------------------------------------------------------------------------------------------------------------- setup
export function parseSetup(text) {
  const tags = [], zones = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) return;
    const bits = line.split(/[\s,;=]+/).filter(Boolean);
    if (/^zone$/i.test(bits[0])) {
      const z = { id: bits[1], inlets: [], nodes: null, night: null }; let mode = '';
      for (const b of bits.slice(2)) {
        const l = b.toLowerCase();
        if (l === 'inlets' || l === 'inlet' || l === 'nodes' || l === 'node' || l === 'night') { mode = l[0] === 'i' ? 'in' : l[0] === 'n' && l[1] === 'o' ? 'nodes' : 'night'; if (mode === 'nodes') z.nodes = z.nodes || []; continue; }
        if (mode === 'in') { const neg = b.startsWith('-'); z.inlets.push({ pipe: neg ? b.slice(1) : b, sign: neg ? -1 : 1 }); }
        else if (mode === 'nodes') z.nodes.push(b);
        else if (mode === 'night') { const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(b); if (m) z.night = [Number(m[1]), Number(m[2])]; }
      }
      if (!z.id || !z.inlets.length) errors.push({ line: i + 1, code: 'bad_zone' }); else zones.push(z);
      return;
    }
    const kind = (bits[1] || '').toLowerCase();
    if (bits.length < 3 || !KINDS.includes(kind)) { errors.push({ line: i + 1, code: 'bad_tag_line' }); return; }
    const t = { tag: bits[0], kind, id: bits[2], unit: null, scale: 1, offset: 0, min: null, max: null, sigma: null };
    const rest = line.replace(/#.*$/, '').trim().split(/\s+/).slice(1);   // keep the key=value spellings for the options
    for (const b of rest) {
      const m = /^(scale|offset|min|max|sigma)=(.+)$/i.exec(b);
      if (m) { const v = num(m[2]); if (v == null) errors.push({ line: i + 1, code: 'bad_number' }); else t[m[1].toLowerCase()] = v; }
      else if (anyUnit(b) && !(b === t.id)) t.unit = b;
    }
    tags.push(t);
  });
  return { tags, zones, errors };
}

// ---------------------------------------------------------------------------------------------------------------------------- csv
function records(text, delim) {
  const out = []; let row = [], cur = '', q = false, line = 1, start = 1;
  const push = () => { row.push(cur); cur = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else { if (c === '\n') line++; cur += c; } continue; }
    if (c === '"' && cur === '') q = true;
    else if (c === delim) push();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; push(); out.push({ cells: row, line: start }); row = []; line++; start = line; }
    else cur += c;
  }
  if (cur !== '' || row.length) { push(); out.push({ cells: row, line: start }); }
  if (q) throw problem('bad_quote', { line: start });
  return out;
}
function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).slice(0, 25);
  let best = ',', bestScore = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = lines.map((l) => { let n = 0, q = false; for (const c of l) { if (c === '"') q = !q; else if (!q && c === d) n++; } return n; });
    const modal = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)] || 0;
    const score = modal === 0 ? 0 : modal * 10 + counts.filter((c) => c === modal).length;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------------------- times
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;
const DMY = /^(\d{1,2})([\/.-])(\d{1,2})\2(\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*([AP]M)?)?$/i;
const utc = (y, mo, d, h = 0, mi = 0, s = 0) => { const dt = Date.UTC(y, mo - 1, d, h, mi, Math.floor(s)); const back = new Date(dt); return back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? dt / 1000 + (s - Math.floor(s)) : null; };
/** Epoch seconds of a time cell, or null. Numbers: Unix seconds (>= 1e9), milliseconds (>= 1e11), else relative (opts.timeUnit, default 'h'); { relative: true } is set on the result. */
export function parseTime(raw, opts = {}) {
  const s = String(raw ?? '').trim().replace(/^"|"$/g, ''); if (!s) return null;
  let m = ISO.exec(s);
  if (m) {
    const sec = Number(m[6] || 0) + (m[7] ? Number('0.' + m[7]) : 0);
    let e = utc(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), sec); if (e == null) return null;
    if (m[8] && m[8].toUpperCase() !== 'Z') { const z = m[8].replace(':', ''), sg = z[0] === '-' ? -1 : 1; e -= sg * (Number(z.slice(1, 3)) * 3600 + Number(z.slice(3, 5) || 0) * 60); }
    return e;
  }
  m = DMY.exec(s);
  if (m) {
    let a = +m[1], b = +m[3], y = +m[4]; if (y < 100) y += 2000;
    let order = opts.dateOrder || (m[2] === '.' ? 'dmy' : 'mdy');
    if (a > 12 && b <= 12) order = 'dmy'; else if (b > 12 && a <= 12) order = 'mdy';
    const [d, mo] = order === 'dmy' ? [a, b] : [b, a];
    let h = +(m[5] || 0); const ap = (m[9] || '').toUpperCase();
    if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === 'PM' ? 12 : 0); }
    if (h > 23 || +(m[6] || 0) > 59) return null;
    return utc(y, mo, d, h, +(m[6] || 0), Number(m[7] || 0) + (m[8] ? Number('0.' + m[8]) : 0));
  }
  const x = num(s.replace(',', '.'));
  if (x == null) return null;
  if (x >= 1e11 && x < 1e14) return x / 1000;
  if (x >= 1e9 && x < 1e11) return x;
  const f = { h: 3600, min: 60, s: 1 }[opts.timeUnit || 'h']; if (!f) return null;
  return x * f;
}
const isNumericTime = (s) => { const x = num(String(s ?? '').trim()); return x != null && x < 1e9; };
export const fmtTime = (e) => (Number.isFinite(e) ? new Date(e * 1000).toISOString().slice(0, 16).replace('T', ' ') : '');

// ---------------------------------------------------------------------------------------------------------------------------- values
const number = (raw, decimalComma) => {
  let s = String(raw ?? '').trim().replace(/^"|"$/g, '');
  if (!s || /^[-–—]+$/.test(s)) return null;
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (decimalComma || /^[-+]?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const x = Number(s); return Number.isFinite(x) ? x : null;
};
const COL = {
  time: /^(time|timestamp|time_?stamp|t_stamp|datetime|date[\s_/-]*time|date and time|ts|utc|local_?time|sample_?time|_time|t|date)$/i,
  tag: /^(tag|tag_?name|tag_?path|point|point_?name|sensor|name|id|signal|item|item_?id|channel|variable|parameter)$/i,
  value: /^(value|val|reading|pv|float_?value|numeric_?value|v|data|measurement|result)$/i,
  quality: /^(quality|q|status|flag|data_?integrity|state|quality_?code)$/i,
  unit: /^(unit|units|uom|eu|engineering_?unit)$/i,
};
const splitUnit = (h) => { const m = /^(.*?)\s*[(\[]\s*([^)\]]+?)\s*[)\]]\s*$/.exec(h); return m ? { name: m[1].trim(), unit: m[2].trim() } : { name: h.trim(), unit: null }; };
const matchTag = (name, byLower) => {
  const l = name.trim().toLowerCase(); if (byLower.has(l)) return byLower.get(l);
  const tail = l.split(/[./\\:]/).pop(); return tail && tail !== l && byLower.has(tail) ? byLower.get(tail) : null;
};
const qualityOf = (q) => {
  const s = String(q ?? '').trim().toLowerCase(); if (!s) return 'good';
  const x = num(s);
  if (x != null) return x === 1 ? 'good' : x === 0 ? 'bad' : x >= 192 ? 'good' : x >= 64 ? 'uncertain' : 'bad';
  if (/uncertain|questionable|suspect|doubt|estimated|substituted|interpolat/.test(s)) return 'uncertain';
  if (/bad|fail|invalid|error|timeout|stale|disconnect|offline|not ?connected|comm|shutdown|no ?data|missing|unreliable/.test(s)) return 'bad';
  return 'good';
};

/** Read an export. `opts.tags` is parseSetup(...).tags (or a list of the same shape); `opts.units` 'ft' | 'm' (the project's). Throws problem('empty' | 'no_header' | 'no_time_column' | 'no_value_column' | 'bad_quote' | 'too_many_rows'). */
export function parseReadings(text, opts = {}) {
  const units = opts.units === 'm' ? 'm' : 'ft', dateOrder = opts.dateOrder, timeUnit = opts.timeUnit || 'h';
  text = String(text ?? '').replace(/^﻿/, '');
  if (!text.trim()) throw problem('empty');
  const delim = detectDelimiter(text), decimalComma = delim !== ',';
  const all = records(text, delim).filter((r) => r.cells.some((c) => c.trim()) && !r.cells[0].trim().startsWith('#'));
  const maps = new Map(); for (const t of opts.tags || []) maps.set(String(t.tag).toLowerCase(), t);
  const problems = [], counts = { read: 0, good: 0, bad_value: 0, quality_bad: 0, quality_uncertain: 0, out_of_range: 0, stuck: 0, duplicate: 0, time_bad: 0, short_row: 0, time_back: 0 };
  const note = (code, line, extra) => { counts[code] = (counts[code] || 0) + 1; if (problems.length < 200) problems.push({ code, line, ...extra }); };
  // the header: the first row whose next row has a readable time in the time column and which itself has none
  let h = -1, timeCol = -1, dateCol = -1;
  const named = (cells) => {
    const nm = (c) => c.trim().replace(/\s*[(\[].*$/, '');
    const tm = cells.findIndex((c) => /^time$/i.test(nm(c))), dt = cells.findIndex((c) => /^date$/i.test(nm(c)));
    if (tm >= 0 && dt >= 0) return tm;   // Date and Time in two columns: the time column is the second half
    return cells.findIndex((c) => COL.time.test(nm(c)));
  };
  const tcol = (c) => { const t = named(c); return t >= 0 ? t : 0; };
  if (all[0] && all[0].cells.length >= 2 && parseTime(all[0].cells[tcol(all[0].cells)], { dateOrder, timeUnit }) != null) h = -2;   // data from the first row: no header
  for (let i = 0; h === -1 && i < all.length - 1 && i < 60; i++) {
    const c = all[i].cells, n = all[i + 1].cells;
    if (c.length < 2) continue;
    const tc = named(c), col = tc >= 0 ? tc : 0;
    const nextOk = n[col] != null && (parseTime(n[col], { dateOrder, timeUnit }) != null || (tc >= 0 && /^\d{1,2}:\d{2}/.test(n[col].trim())));
    if (parseTime(c[col], { dateOrder, timeUnit }) == null && nextOk && n.length >= 2) { h = i; timeCol = col; }
  }
  let head = null, firstData = 0;
  if (h === -1) throw problem(all.length ? 'no_header' : 'empty');
  if (h === -2) { timeCol = 0; head = all[0].cells.map((_, i) => (i === 0 ? 'time' : 'col' + i)); firstData = 0; problems.push({ code: 'headerless' }); }
  else { head = all[h].cells.map((c) => c.trim()); firstData = h + 1; }
  const hs = head.map(splitUnit);
  // Date + Time in two columns
  const dc = head.findIndex((c, i) => i !== timeCol && /^date$/i.test(c.trim())), tcName = head[timeCol] && /^time$/i.test(head[timeCol].trim());
  if (dc >= 0 && tcName && all[firstData] && /^\d{1,2}:\d{2}/.test((all[firstData].cells[timeCol] || '').trim())) dateCol = dc;
  const cIdx = (re) => head.findIndex((c, i) => i !== timeCol && i !== dateCol && re.test(c.trim()));
  const tagCol = cIdx(COL.tag), valCol = cIdx(COL.value), qCol = cIdx(COL.quality), uCol = cIdx(COL.unit);
  const long = tagCol >= 0 && valCol >= 0;
  const shape = long ? 'long' : 'wide';
  if (!long && head.length < 2) throw problem('no_value_column');
  const series = new Map(), meta = new Map(), skipped = new Set(), seen = new Set();
  const infoFor = (name, unitHint) => {
    const s = splitUnit(name); const t = matchTag(s.name, maps) || matchTag(name, maps);
    if (!t) return null;
    if (meta.has(t.tag)) return meta.get(t.tag);
    const unit = t.unit || unitHint || s.unit || null;
    const info = { ...t, unit: unit || defaultUnit(t.kind, units), unitStated: !!unit };
    if (convert(1, t.kind, info.unit, units) == null) { skipped.add(t.tag); note('unit_unknown', 0, { tag: t.tag, unit: info.unit }); meta.set(t.tag, null); return null; }
    if (!unit) note('unit_assumed', 0, { tag: t.tag, unit: info.unit });
    meta.set(t.tag, info);
    series.set(t.tag, { tag: t.tag, kind: t.kind, id: t.id, unit: info.unit, sigma: t.sigma, t: [], v: [], flag: [], line: [] });
    return info;
  };
  const unmapped = new Set(); let relative = false, total = 0;
  const add = (info, e, raw, line, qual, unitCell) => {
    total++; counts.read++;
    if (total > MAX_READINGS) throw problem('too_many_rows', { max: MAX_READINGS });
    const tag = info.tag, S = series.get(tag);
    let x = number(raw, decimalComma);
    if (x == null) { note('bad_value', line, { tag }); S.t.push(e); S.v.push(null); S.flag.push('bad_value'); S.line.push(line); return; }
    const u = unitCell && convert(1, info.kind, unitCell, units) != null ? unitCell : info.unit;
    x = convert(x, info.kind, u, units) * (info.scale ?? 1) + (info.offset ?? 0);
    let flag = '';
    const ql = qual === undefined ? 'good' : qualityOf(qual);
    if (ql === 'bad') { flag = 'quality_bad'; note('quality_bad', line, { tag }); }
    else if (ql === 'uncertain' && !opts.useUncertain) { flag = 'quality_uncertain'; note('quality_uncertain', line, { tag }); }
    else if ((info.min != null && x < info.min) || (info.max != null && x > info.max)) { flag = 'out_of_range'; note('out_of_range', line, { tag }); }
    S.t.push(e); S.v.push(x); S.flag.push(flag); S.line.push(line);
  };
  for (let i = firstData; i < all.length; i++) {
    const { cells, line } = all[i];
    if (cells.length <= timeCol) { note('short_row', line); continue; }
    let tcell = cells[timeCol]; if (dateCol >= 0) tcell = (cells[dateCol] || '').trim() + ' ' + (tcell || '').trim();
    if (isNumericTime(tcell)) relative = true;
    const e = parseTime(tcell, { dateOrder, timeUnit });
    if (e == null) { note('time_bad', line, { value: String(tcell).slice(0, 40) }); continue; }
    if (long) {
      if (cells.length <= Math.max(tagCol, valCol)) { note('short_row', line); continue; }
      const name = cells[tagCol].trim(), info = infoFor(name, uCol >= 0 ? cells[uCol].trim() : null);
      if (!info) { if (!skipped.has(name) && !matchTag(splitUnit(name).name, maps)) unmapped.add(name); continue; }
      add(info, e, cells[valCol], line, qCol >= 0 ? cells[qCol] : undefined, uCol >= 0 ? cells[uCol].trim() : null);
    } else {
      if (cells.length < head.length) { note('short_row', line); if (cells.length <= timeCol + 1) continue; }
      for (let c = 0; c < head.length; c++) {
        if (c === timeCol || c === dateCol) continue;
        const info = infoFor(head[c], hs[c].unit); if (!info) { if (!skipped.has(hs[c].name) && !matchTag(hs[c].name, maps) && hs[c].name) unmapped.add(hs[c].name); continue; }
        if (c >= cells.length) continue;
        add(info, e, cells[c], line, undefined, null);
      }
    }
  }
  // order in time, duplicates (last kept), clock jumping back, flat-lined pressure
  const stuckRun = opts.stuckRun ?? 12;
  for (const S of series.values()) {
    const ix = S.t.map((_, i) => i);
    let back = 0; for (let i = 1; i < S.t.length; i++) if (S.t[i] < S.t[i - 1]) back++;
    if (back) note('time_back', S.line[ix.find((i) => i > 0 && S.t[i] < S.t[i - 1])] ?? 0, { tag: S.tag, n: back });
    ix.sort((a, b) => S.t[a] - S.t[b] || a - b);
    const T = [], V = [], F = [], Ln = [];
    for (const i of ix) {
      if (T.length && T[T.length - 1] === S.t[i]) { T.pop(); V.pop(); F.pop(); Ln.pop(); note('duplicate', S.line[i], { tag: S.tag }); }
      T.push(S.t[i]); V.push(S.v[i]); F.push(S.flag[i]); Ln.push(S.line[i]);
    }
    if ((S.kind === 'pressure' || S.kind === 'head') && stuckRun > 1) {
      let i = 0;
      while (i < V.length) {
        let j = i; while (j + 1 < V.length && V[j + 1] != null && V[i] != null && V[j + 1] === V[i]) j++;
        if (V[i] != null && j - i + 1 >= stuckRun) for (let k = i; k <= j; k++) if (!F[k]) { F[k] = 'stuck'; counts.stuck++; }
        i = j + 1;
      }
      if (F.includes('stuck')) problems.push({ code: 'stuck', tag: S.tag, n: F.filter((f) => f === 'stuck').length });
    }
    S.t = T; S.v = V; S.flag = F; S.line = Ln;
    for (let k = 0; k < V.length; k++) if (!F[k] && V[k] != null) counts.good++;
  }
  const missing = [...maps.values()].filter((t) => !series.has(t.tag) && !skipped.has(t.tag)).map((t) => t.tag);
  let from = Infinity, to = -Infinity;
  for (const S of series.values()) if (S.t.length) { from = Math.min(from, S.t[0]); to = Math.max(to, S.t[S.t.length - 1]); }
  return { ok: series.size > 0, shape, delimiter: delim, rows: all.length - firstData, series, problems, counts, unmapped: [...unmapped], missing, span: Number.isFinite(from) ? { from, to } : null, relative };
}

// ---------------------------------------------------------------------------------------------------------------------------- alignment
/** Put every series on the model's clock: bins [start + k·step, + step). Only readings with no flag count; a bin with none is null (a gap). */
export function align(parsed, opts = {}) {
  const span = parsed.span; if (!span) throw problem('no_readings');
  const step = Math.max(1, Math.round(num(opts.step, 3600)));
  const start = num(opts.start) ?? Math.floor(span.from / 86400) * 86400;
  const hours = num(opts.hours) ?? Math.max(step / 3600, Math.floor((span.to - start) / step + 1e-9) * step / 3600);
  const nb = Math.floor(hours * 3600 / step + 1e-9) + 1;
  if (nb > 20000) throw problem('too_many_steps', { n: nb });
  const method = opts.method || 'mean', gapBins = opts.gapBins ?? 2;
  const times = Array.from({ length: nb }, (_, k) => k * step);
  const out = new Map(), gaps = [];
  for (const S of parsed.series.values()) {
    const sum = new Array(nb).fill(0), n = new Array(nb).fill(0), best = new Array(nb).fill(Infinity), last = new Array(nb).fill(null), lastT = new Array(nb).fill(-Infinity);
    for (let i = 0; i < S.t.length; i++) {
      if (S.flag[i] || S.v[i] == null) continue;
      const rel = S.t[i] - start;
      if (method === 'nearest') {
        const k = Math.round(rel / step); if (k < 0 || k >= nb) continue;
        const d = Math.abs(rel - k * step); if (d <= step / 2 && d < best[k]) { best[k] = d; last[k] = S.v[i]; n[k] = 1; }
      } else {
        const k = Math.floor(rel / step + 1e-9); if (k < 0 || k >= nb) continue;
        if (method === 'last') { if (S.t[i] >= lastT[k]) { lastT[k] = S.t[i]; last[k] = S.v[i]; n[k] = 1; } } else { sum[k] += S.v[i]; n[k]++; }
      }
    }
    const values = times.map((_, k) => (n[k] ? (method === 'mean' ? sum[k] / n[k] : last[k]) : null));
    out.set(S.tag, { tag: S.tag, kind: S.kind, id: S.id, unit: S.unit, sigma: S.sigma, values, n });
    for (let k = 0; k < nb;) { if (values[k] != null) { k++; continue; } let j = k; while (j + 1 < nb && values[j + 1] == null) j++; if (j - k + 1 >= gapBins) gaps.push({ tag: S.tag, from: k * step, to: (j + 1) * step, bins: j - k + 1 }); k = j + 1; }
  }
  return { start, step, hours, times, series: out, gaps, clock0: ((start % 86400) + 86400) % 86400 / 3600 };
}
