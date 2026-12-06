/* SPDX-License-Identifier: Apache-2.0 */
/**
 * om-results.js: reads an OpenModelica result file into the result shape of the fluid power engine (FX.761). DOM-free, no packages.
 *
 *   readResultCsv(text | bytes, map?, opts?)  -> { ok, t[], series{}, units{}, events[], problems[], stats }
 *   readResultMat(bytes, map?, opts?)         -> the same, from the MATLAB level 4 file OpenModelica writes by default (outputFormat "mat")
 *
 * `map` is the `map` that toModelica returned (`map.series`: our series name -> Modelica variable name; `map.units`). Without a map every
 * column comes back under its own name. A series the file does not hold is a warning (`om.series.missing`), never an exception; a file that
 * is not a result file is an error problem (`om.csv.empty`, `om.csv.noTime`, `om.csv.row`, `om.csv.time`, `om.mat.format`); nothing here throws.
 *
 * CSV: the first row names the columns (double quoted; a doubled quote is a quote; commas inside quotes are text), "time" is the first
 * column, the others are numbers; `inf`, `-inf` and `nan` are read as numbers. OpenModelica writes the time of an event twice (the state
 * before and after it): time is non-decreasing and a repeated time is kept, as the engine does for a mode switch.
 * MAT: the layout read here is the one OpenModelica writes (observed in its own files, MATLAB level 4 = public format): `Aclass`, `name`,
 * `description` (character matrices, one name per column), `dataInfo` (int32, 4 numbers per variable: data set 0 time / 1 parameters / 2
 * trajectories, 1-based index with the sign meaning "negated alias", interpolation, extrapolation), `data_1` (parameters, 2 columns),
 * `data_2` (one column per time point, the first row is time).
 */

const SRC = { kind: 'engine', name: 'cc-fluidpower-modelica' };
import { msg } from './messages.js';
const prob = (code, severity, text, vars = {}) => ({ id: 'fpm:' + code, code, severity, text, about: [], source: SRC, vars });

function toText(x) {
  if (typeof x === 'string') return x;
  if (x instanceof Uint8Array) return new TextDecoder('utf-8').decode(x);
  return String(x === undefined || x === null ? '' : x);
}

/** One CSV record into fields (RFC 4180 quoting). */
function splitCsv(line) {
  const out = [];
  let i = 0;
  const n = line.length;
  while (i <= n) {
    if (line[i] === '"') {
      let s = '';
      i++;
      for (;;) {
        if (i >= n) break;
        if (line[i] === '"') { if (line[i + 1] === '"') { s += '"'; i += 2; continue; } i++; break; }
        s += line[i++];
      }
      out.push(s);
      if (line[i] === ',') i++; else break;
    } else {
      let j = line.indexOf(',', i);
      if (j < 0) j = n;
      out.push(line.slice(i, j));
      i = j + 1;
      if (j >= n) break;
    }
  }
  return out;
}
function toNumber(s) {
  const t = s.trim();
  if (t === '') return NaN;
  const l = t.toLowerCase();
  if (l === 'inf' || l === '+inf' || l === 'infinity') return Infinity;
  if (l === '-inf' || l === '-infinity') return -Infinity;
  if (l === 'nan' || l === '-nan') return NaN;
  const v = Number(t);
  return v;
}

function shape(columns, names, map, problems, source) {
  // columns: { name: Float64Array|number[] }, first 'time'
  const t = Array.from(columns.time);
  const series = {}, units = {};
  const want = map && map.series ? Object.entries(map.series) : names.filter((k) => k !== 'time').map((k) => [k, k]);
  for (const [ours, theirs] of want) {
    const col = columns[theirs];
    if (!col) { problems.push(prob('om.series.missing', 'warning', msg('modelicalink.say.om.series_missing', { variable: theirs, series: ours }), { series: ours, variable: theirs })); continue; }
    series[ours] = Array.from(col);
    units[ours] = map && map.units && map.units[ours] !== undefined ? map.units[ours] : '';
  }
  let nonFinite = 0;
  for (const k of Object.keys(series)) for (const x of series[k]) if (!Number.isFinite(x)) { nonFinite++; break; }
  if (nonFinite) problems.push(prob('om.values.nonfinite', 'warning', msg('modelicalink.say.om.nonfinite', { count: nonFinite }), { series: nonFinite }));
  let dup = 0;
  for (let i = 1; i < t.length; i++) if (t[i] === t[i - 1]) dup++;
  return { ok: !problems.some((p) => p.severity === 'error') && t.length > 0, t, series, units, events: [], problems, stats: { rows: t.length, columns: names.length, duplicateTimes: dup, source } };
}

const bad = (problems, source) => ({ ok: false, t: [], series: {}, units: {}, events: [], problems, stats: { rows: 0, columns: 0, duplicateTimes: 0, source } });

export function readResultCsv(input, map = null, opts = {}) {
  const problems = [];
  try {
    const text = toText(input).replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length < 2) return bad([prob('om.csv.empty', 'error', msg('modelicalink.say.om.csv_empty'), { lines: lines.length })], 'openmodelica-csv');
    const names = splitCsv(lines[0]).map((s) => s.trim());
    const ti = names.indexOf('time');
    if (ti < 0) return bad([prob('om.csv.noTime', 'error', msg('modelicalink.say.om.csv_no_time'), {})], 'openmodelica-csv');
    const nc = names.length, maxBad = opts.maxRowProblems || 5;
    const cols = names.map(() => []);
    let badRows = 0, lastT = -Infinity, order = false;
    for (let r = 1; r < lines.length; r++) {
      const f = splitCsv(lines[r]);
      if (f.length !== nc) { badRows++; if (badRows <= maxBad) problems.push(prob('om.csv.row', 'error', msg('modelicalink.say.om.csv_row_fields', { row: r + 1, fields: f.length, columns: nc }), { row: r + 1, fields: f.length, columns: nc })); continue; }
      const tv = toNumber(f[ti]);
      if (!Number.isFinite(tv)) { badRows++; if (badRows <= maxBad) problems.push(prob('om.csv.row', 'error', msg('modelicalink.say.om.csv_row_time', { row: r + 1 }), { row: r + 1 })); continue; }
      if (tv < lastT && !order) { order = true; problems.push(prob('om.csv.time', 'error', msg('modelicalink.say.om.csv_backwards', { row: r + 1 }), { row: r + 1, t: tv, previous: lastT })); }
      lastT = tv;
      for (let k = 0; k < nc; k++) cols[k].push(k === ti ? tv : toNumber(f[k]));
    }
    if (badRows > maxBad) problems.push(prob('om.csv.row', 'error', msg('modelicalink.say.om.csv_more', { count: badRows - maxBad }), { more: badRows - maxBad }));
    const columns = {};
    names.forEach((n, k) => { if (!(n in columns)) columns[n] = k === ti ? cols[k] : cols[k]; });
    columns.time = cols[ti];
    if (!cols[ti].length) return bad([...problems, prob('om.csv.empty', 'error', msg('modelicalink.say.om.csv_no_rows'), {})], 'openmodelica-csv');
    return shape(columns, names, map, problems, 'openmodelica-csv');
  } catch (e) {
    return bad([...problems, prob('om.csv.exception', 'error', msg('modelicalink.say.om.csv_exception', { message: e && e.message ? e.message : String(e) }), {})], 'openmodelica-csv');
  }
}

/* ---------------------------------------------------------------- MATLAB level 4 */
function readMat4(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mats = {};
  let o = 0;
  while (o + 20 <= bytes.length) {
    const type = dv.getInt32(o, true), m = dv.getInt32(o + 4, true), n = dv.getInt32(o + 8, true), imag = dv.getInt32(o + 12, true), nl = dv.getInt32(o + 16, true);
    if (m < 0 || n < 0 || nl <= 0 || nl > 1024 || imag !== 0) throw new Error(msg('modelicalink.say.om.mat_level4'));
    const M = Math.floor(type / 1000), P = Math.floor(type / 10) % 10, T = type % 10;
    if (M !== 0) throw new Error(msg('modelicalink.say.om.mat_big_endian'));   // OpenModelica writes little-endian (M = 0)
    const size = { 0: 8, 1: 4, 2: 4, 3: 2, 4: 2, 5: 1 }[P];
    if (!size) throw new Error(msg('modelicalink.say.om.mat_type'));
    let name = '';
    for (let i = 0; i < nl - 1; i++) name += String.fromCharCode(bytes[o + 20 + i]);
    const start = o + 20 + nl, cnt = m * n;
    if (start + cnt * size > bytes.length) throw new Error(msg('modelicalink.say.om.mat_cut'));
    let data;
    if (P === 0) { data = new Float64Array(cnt); for (let i = 0; i < cnt; i++) data[i] = dv.getFloat64(start + i * 8, true); }
    else if (P === 1) { data = new Float32Array(cnt); for (let i = 0; i < cnt; i++) data[i] = dv.getFloat32(start + i * 4, true); }
    else if (P === 2) { data = new Int32Array(cnt); for (let i = 0; i < cnt; i++) data[i] = dv.getInt32(start + i * 4, true); }
    else if (P === 5) data = bytes.subarray(start, start + cnt);
    else { data = new Int16Array(cnt); for (let i = 0; i < cnt; i++) data[i] = dv.getInt16(start + i * 2, true); }
    mats[name] = { m, n, T, P, data };
    o = start + cnt * size;
  }
  return mats;
}
/** the column-per-name character matrices of OpenModelica's result: every column of `name` is one variable name, padded with zeros or blanks */
function charColumns(mt) {
  const out = [];
  for (let c = 0; c < mt.n; c++) { let s = ''; for (let r = 0; r < mt.m; r++) { const ch = mt.data[c * mt.m + r]; if (ch) s += String.fromCharCode(ch); } out.push(s.trim()); }
  return out;
}

export function readResultMat(input, map = null) {
  const problems = [];
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const mats = readMat4(bytes);
    for (const k of ['Aclass', 'name', 'dataInfo', 'data_2']) if (!mats[k]) return bad([prob('om.mat.format', 'error', msg('modelicalink.say.om.mat_missing', { name: k }), { missing: k })], 'openmodelica-mat');
    const names = charColumns(mats.name);
    const info = mats.dataInfo, nv = mats.name.n, d1 = mats.data_1, d2 = mats.data_2;
    if (info.m !== 4 || info.n !== nv || d2.m < 1) return bad([prob('om.mat.format', 'error', msg('modelicalink.say.om.mat_table'), {})], 'openmodelica-mat');
    const nt = d2.n;
    const columns = {};
    for (let j = 0; j < nv; j++) {
      const set = info.data[j * 4], idx = info.data[j * 4 + 1], sgn = idx < 0 ? -1 : 1, row = Math.abs(idx) - 1;
      let col = null;
      if (set === 2) { if (row < 0 || row >= d2.m) continue; col = new Float64Array(nt); for (let k = 0; k < nt; k++) col[k] = sgn * d2.data[k * d2.m + row]; }
      else if (set === 0) { col = new Float64Array(nt); for (let k = 0; k < nt; k++) col[k] = d2.data[k * d2.m]; }
      else if (set === 1 && d1 && row >= 0 && row < d1.m) { col = new Float64Array(nt).fill(sgn * d1.data[row]); }   // a parameter: constant over the run
      if (col) columns[names[j]] = col;
    }
    columns.time = new Float64Array(nt); for (let k = 0; k < nt; k++) columns.time[k] = d2.data[k * d2.m];
    return shape(columns, names, map, problems, 'openmodelica-mat');
  } catch (e) {
    return bad([prob('om.mat.format', 'error', msg('modelicalink.say.om.mat_exception', { message: e && e.message ? e.message : String(e) }), {})], 'openmodelica-mat');
  }
}
