/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scripts.js — saved Python scripts, toolbar buttons with a form, and plug-in folders (PY.3, PY.6). DOM-free, no app imports.
 *
 * A script says what it is in its own first comment lines (the "header"); nothing else is needed and nothing runs to read it:
 *
 * A Lua script (MW.578) writes the same lines with -- instead of #:  -- button: Make a plate   -- input width: number(1..500) = 100 | Width
 *
 *   # button: Make a plate            the script is a button in the toolbar, with this label
 *   # icon: bi-square                 Bootstrap Icons name (default bi-terminal)
 *   # tip: Draws a plate and a hole   the button's tooltip
 *   # command: PLATE                  CadCraft only: also a typed command (A to Z, digits, _; at most 31)
 *   # input width: number(1..500) = 100 | Width in mm
 *   # input kind: choice(plate, tube) = plate | Kind
 *   # input name: text = Plate | Name
 *   # input solid: bool = true | Make it solid
 *   # input count: integer(1..10) = 3 | Copies
 *
 * An `input` becomes one field of a small form that opens before the script runs; the answers arrive as `cadcraft.inputs` (a dict,
 * keys as written). A script with no `input` lines runs at once. Types: number, integer, text, bool, choice(a, b, c).
 */
import { say } from './lib/words.js';

export const HEADER_MAX_LINES = 60;
export const MAX_SCRIPT_BYTES = 100 * 1024;
export const MAX_SCRIPTS = 100;
export const MAX_TOTAL_BYTES = 600 * 1024;
export const MAX_PLUGIN_FILES = 50;
const ICON = /^bi-[a-z0-9-]{1,40}$/;
const COMMAND = /^[A-Z][A-Z0-9_]{0,30}$/;
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
export const DEFAULT_ICON = 'bi-terminal';

const num = (s) => { const n = Number(String(s).trim()); return Number.isFinite(n) ? n : null; };

/** The header lines: the leading run of blank and comment lines (at most HEADER_MAX_LINES). */
function headerLines(src, lang = 'python') {
  const out = [];
  const lead = lang === 'lua' ? /^\s*--/ : /^\s*#/, strip = lang === 'lua' ? /^\s*--\s?/ : /^\s*#\s?/;   // MW.578: a Lua script's header lines start with --
  const lines = String(src ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length && i < HEADER_MAX_LINES; i++) {
    const l = lines[i];
    if (l.trim() === '') { out.push({ i, text: '' }); continue; }
    if (!lead.test(l)) break;
    out.push({ i, text: l.replace(strip, '') });
  }
  return out;
}

/** One `input` line (after "input ") → { id, type, label, def, min, max, choices } or { error }. */
export function parseInputLine(rest) {
  const m = String(rest).match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([a-z]+)(?:\(([^)]*)\))?\s*(?:=\s*([^|]*?))?\s*(?:\|\s*(.*))?$/);
  if (!m) return { error: say('pyhost.input.unreadable', { line: String(rest).slice(0, 60) }) };
  const [, id, type, arg, rawDef, rawLabel] = m;
  if (!NAME.test(id)) return { error: say('pyhost.input.badname', { id: id.slice(0, 20) }) };
  if (!['number', 'integer', 'text', 'bool', 'choice'].includes(type)) return { error: say('pyhost.input.badtype', { id }) };
  const o = { id, type, label: (rawLabel || '').trim() || id, def: null, min: null, max: null, choices: null };
  if (type === 'choice') {
    o.choices = String(arg || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (o.choices.length < 2 || o.choices.length > 40) return { error: say('pyhost.input.choices', { id }) };
  } else if (arg !== undefined && arg.trim() !== '' && (type === 'number' || type === 'integer')) {
    const r = arg.split('..');
    const lo = r[0].trim() === '' ? null : num(r[0]), hi = r.length > 1 && r[1].trim() !== '' ? num(r[1]) : null;
    if (r.length !== 2 || (r[0].trim() !== '' && lo === null) || (r[1].trim() !== '' && hi === null)) return { error: say('pyhost.input.range', { id }) };
    o.min = lo; o.max = hi;
    if (lo !== null && hi !== null && lo > hi) return { error: say('pyhost.input.range-order', { id }) };
  }
  const d = rawDef === undefined ? '' : rawDef.trim();
  if (type === 'bool') o.def = /^(true|yes|on|1)$/i.test(d);
  else if (type === 'text') o.def = d.replace(/^(["'])(.*)\1$/, '$2');
  else if (type === 'choice') o.def = o.choices.includes(d) ? d : o.choices[0];
  else {
    const n = d === '' ? (o.min ?? 0) : num(d);
    if (n === null) return { error: say('pyhost.input.default', { id, value: d.slice(0, 20) }) };
    o.def = type === 'integer' ? Math.trunc(n) : n;
  }
  return o;
}

/** Read the header of a script. → { button, icon, tip, command, inputs, errors } (button null = not a toolbar button). */
export function parseHeader(src, lang = 'python') {
  const h = { button: null, icon: DEFAULT_ICON, tip: '', command: null, inputs: [], errors: [] };
  const seen = new Set();
  for (const { text } of headerLines(src, lang)) {
    const m = text.match(/^(button|icon|tip|command|input)\b\s*(.*)$/);
    if (!m) continue;
    const [, key, rest0] = m;
    if (key === 'input') {
      const r = parseInputLine(rest0);
      if (r.error) { h.errors.push(r.error); continue; }
      if (seen.has(r.id)) { h.errors.push(say('pyhost.input.twice', { id: r.id })); continue; }
      if (h.inputs.length >= 20) { h.errors.push(say('pyhost.input.too-many')); continue; }
      seen.add(r.id); h.inputs.push(r);
      continue;
    }
    const v = rest0.replace(/^:\s*/, '').trim();
    if (!/^\s*:/.test(rest0) && rest0 !== '') continue;   // "button" at the start of a sentence, not a key
    if (key === 'button') { if (v) h.button = v.slice(0, 40); }
    else if (key === 'tip') h.tip = v.slice(0, 160);
    else if (key === 'icon') { if (ICON.test(v)) h.icon = v; else h.errors.push(say('pyhost.input.icon', { icon: v.slice(0, 30) })); }
    else if (key === 'command') { if (COMMAND.test(v.toUpperCase())) h.command = v.toUpperCase(); else h.errors.push(say('pyhost.input.command', { command: v.slice(0, 40) })); }
  }
  return h;
}

/** Turn a form's raw answers into the values a script gets, checked against the header. → { values, errors: [{id, message}] } */
export function coerceInputs(inputs, raw = {}) {
  const values = {}, errors = [];
  for (const f of inputs) {
    let v = raw[f.id];
    if (f.type === 'bool') { values[f.id] = v === undefined ? !!f.def : v === true || /^(true|yes|on|1)$/i.test(String(v)); continue; }
    if (v === undefined || v === null) v = f.def;
    if (f.type === 'text') { values[f.id] = String(v).slice(0, 2000); continue; }
    if (f.type === 'choice') { if (!f.choices.includes(String(v))) errors.push({ id: f.id, message: say('pyhost.answer.choice') }); else values[f.id] = String(v); continue; }
    if (String(v).trim() === '' || !Number.isFinite(Number(v))) { errors.push({ id: f.id, message: say('pyhost.answer.number') }); continue; }
    let n = Number(v);
    if (f.type === 'integer' && !Number.isInteger(n)) { errors.push({ id: f.id, message: say('pyhost.answer.whole') }); continue; }
    if (f.min !== null && n < f.min) { errors.push({ id: f.id, message: say('pyhost.answer.min', { n: f.min }) }); continue; }
    if (f.max !== null && n > f.max) { errors.push({ id: f.id, message: say('pyhost.answer.max', { n: f.max }) }); continue; }
    values[f.id] = n;
  }
  return { values, errors };
}

/** Set (or with value null remove) one header line, keeping the rest. A new line goes to the top of the header. */
export function setHeaderLine(src, key, value, lang = 'python') {
  const mark = lang === 'lua' ? '-- ' : '# ', lead = lang === 'lua' ? /^\s*--/ : /^\s*#/;
  const text = String(src ?? '');
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const re = new RegExp('^\\s*' + (lang === 'lua' ? '--' : '#') + '\\s?' + key + '\\s*:');
  let idx = -1;
  for (let i = 0; i < lines.length && i < HEADER_MAX_LINES; i++) { if (lines[i].trim() !== '' && !lead.test(lines[i])) break; if (re.test(lines[i])) { idx = i; break; } }
  if (idx >= 0) { if (value === null) lines.splice(idx, 1); else lines[idx] = mark + key + ': ' + value; return lines.join(nl); }
  if (value === null) return text;
  return mark + key + ': ' + value + nl + text;
}

/** A name for a saved script: the button's label, else the file name without .py. */
export function scriptTitle(src, fallback, lang = 'python') { return parseHeader(src, lang).button || String(fallback || 'script').replace(/\.(py|lua)$/i, ''); }

/** The saved scripts of one add-on in one app, over any storage with get(key) / set(key, value). */
export function makeStore(storage, key = 'scripts') {
  const read = () => { let v = null; try { v = storage.get(key); } catch { v = null; } return Array.isArray(v) ? v.filter((e) => e && typeof e.id === 'string' && typeof e.source === 'string') : []; };
  const write = (list) => { storage.set(key, list); };
  const total = (list) => list.reduce((n, e) => n + e.source.length, 0);
  return {
    list: read,
    get: (id) => read().find((e) => e.id === id) || null,
    /** Add or replace by id. → { ok, error? } */
    put(entry) {
      const e = { id: String(entry.id), ...(entry.lang === 'lua' ? { lang: 'lua' } : {}), name: String(entry.name || 'script').slice(0, 60), source: String(entry.source), plugin: entry.plugin ? String(entry.plugin).slice(0, 60) : undefined, at: entry.at || Date.now() };
      if (!/^[a-z0-9][a-z0-9_.-]{0,60}$/.test(e.id)) return { ok: false, error: 'bad id' }   // i18n-ignore: internal id check, never shown
      ;
      if (e.source.length > MAX_SCRIPT_BYTES) return { ok: false, error: say('pyhost.store.too-long', { kb: MAX_SCRIPT_BYTES / 1024 }) };
      const list = read().filter((x) => x.id !== e.id);
      if (list.length >= MAX_SCRIPTS) return { ok: false, error: say('pyhost.store.too-many', { n: MAX_SCRIPTS }) };
      list.push(e);
      if (total(list) > MAX_TOTAL_BYTES) return { ok: false, error: say('pyhost.store.total', { kb: MAX_TOTAL_BYTES / 1024 }) };
      try { write(list); } catch { return { ok: false, error: say('pyhost.store.full') }; }
      return { ok: true };
    },
    remove(id) { const list = read(); const n = list.filter((x) => x.id !== id); if (n.length === list.length) return false; write(n); return true; },
    removePlugin(folder) { const list = read(); const n = list.filter((x) => x.plugin !== folder); write(n); return list.length - n.length; },
  };
}

/** A file or script name → a storage id. */
export function idFor(name, taken = []) {
  let base = String(name).toLowerCase().replace(/\.(py|lua)$/, '').replace(/[^a-z0-9_.-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '').slice(0, 40) || 'script';
  let id = base, n = 2;
  while (taken.includes(id)) id = base + '-' + n++;
  return id;
}

/** The files of a picked folder → plug-in entries. files = [{ name (path inside the folder), text }]. Only .py files, never run here.
 *  → { plugins: [{ id, name, source, plugin }], skipped: [{ name, why }] } */
export function readPluginFolder(folder, files, existing = []) {
  const plugins = [], skipped = [];
  const taken = existing.slice();
  const py = files.filter((f) => /\.py$/i.test(f.name) && !/(^|\/)(__pycache__|\.)/.test(f.name));
  for (const f of files) if (!py.includes(f)) skipped.push({ name: f.name, why: say('pyhost.plugin.not-python') });
  for (const f of py.sort((a, b) => a.name.localeCompare(b.name))) {
    if (plugins.length >= MAX_PLUGIN_FILES) { skipped.push({ name: f.name, why: say('pyhost.plugin.too-many', { n: MAX_PLUGIN_FILES }) }); continue; }
    if (f.text.length > MAX_SCRIPT_BYTES) { skipped.push({ name: f.name, why: say('pyhost.plugin.too-long', { kb: MAX_SCRIPT_BYTES / 1024 }) }); continue; }
    if (f.text.includes('\u0000')) { skipped.push({ name: f.name, why: say('pyhost.plugin.not-text') }); continue; }
    const h = parseHeader(f.text);
    if (!h.button && !h.command) { skipped.push({ name: f.name, why: say('pyhost.plugin.helper') }); continue; }
    const id = idFor(folder + '-' + f.name.replace(/\//g, '-'), taken);
    taken.push(id);
    plugins.push({ id, name: h.button || h.command, source: f.text, plugin: folder });
  }
  return { plugins, skipped };
}
