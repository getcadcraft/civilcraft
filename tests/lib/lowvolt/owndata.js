/* SPDX-License-Identifier: Apache-2.0 */
/**
 * owndata.js — the low-voltage calculation's formats for "Your own data" (0.12 EC.23; DOM-free). Both reuse the readers the calculation already has.
 *
 *   cadcraft-lowvolt-rules   a rule pack file (JSON, rules.js readPack); Use = applyPack, as for a pack file opened before
 *   cadcraft-lowvolt-table   the person's own cable capacity table, the text they paste in Cable tables (cable.js parseCapacity: one "size, amperes" per line,
 *                            '#' comments, a header line skipped); Use = it joins the project's tables with their source line as the cite
 * The values in a set are the person's own; nothing here carries a figure of a standard.
 *
 *   registerLowvoltFormats()
 *   useRules(project, text) → { project, pack, changes, circuits, unread }
 *   useTable(project, { name, text, cite }) → { project, table }
 *   citeOf(source, label) → the cite line of a table made from a person's own set
 */
import { registerFormat } from '../owndata/owndata.js';
import { readPack, applyPack } from './rules.js';
import { parseCapacity } from './cable.js';
import { cleanProject } from './model.js';
import { newId } from '../elecx/exchange.js';
import { msg } from './words.js';

export const RULES_FORMAT = 'cadcraft-lowvolt-rules', TABLE_FORMAT = 'cadcraft-lowvolt-table';
const MSG = (key) => ({ json: 'lowvolt.lib.own.json', format: 'lowvolt.lib.own.format', id: 'lowvolt.lib.own.id', empty: 'lowvolt.lib.own.empty' }[key]);
const lineAt = (text, pos) => { let n = 1; for (let i = 0; i < pos && i < text.length; i++) if (text[i] === '\n') n++; return n; };

export function parseRules(text) {
  const r = readPack(text);
  if (!r.ok) {
    const e = r.errors[0] || { key: 'format' };
    let line = 0;
    if (e.key === 'json') { try { JSON.parse(text); } catch (x) { const m = /position (\d+)/.exec(String(x && x.message)); if (m) line = lineAt(text, +m[1]); } }
    return { ok: false, name: '', summary: [], problems: [{ line, message: MSG(e.key) ? msg(MSG(e.key)) : e.key, code: 'lv.' + e.key }] };
  }
  const skipped = r.errors.filter((e) => e.key === 'unknown' || e.key === 'range');
  const unread = r.pack.values.filter((v) => v.read === 'none').length;
  const summary = [msg(r.pack.region ? 'lowvolt.lib.own.values.region' : 'lowvolt.lib.own.values', { n: r.pack.values.length, name: r.pack.name, region: r.pack.region })];
  if (skipped.length) summary.push(msg('lowvolt.lib.own.skipped', { n: skipped.length, list: skipped.slice(0, 4).map((e) => e.about).join(', ') }));
  if (unread) summary.push(msg('lowvolt.lib.own.unread', { n: unread }));
  return { ok: true, name: r.pack.name, text, summary, problems: [] };
}

export function parseTable(text, fileName = '') {
  if (String(text).length > 8000) return { ok: false, name: '', summary: [], problems: [{ line: 0, message: msg('lowvolt.lib.own.tablelong'), code: 'lv.tableLong' }] };
  const p = parseCapacity(text);
  if (!p.ok) {
    const problems = p.errors.length ? p.errors.map((e) => ({ line: e.line, message: msg('lowvolt.lib.own.badline', { text: e.text }), code: 'lv.table' })) : [{ line: 0, message: msg('lowvolt.lib.own.noline'), code: 'lv.tableEmpty' }];
    return { ok: false, name: '', summary: [], problems: problems };
  }
  const first = p.rows[0], last = p.rows[p.rows.length - 1];
  return { ok: true, name: String(fileName || '').replace(/\.[A-Za-z0-9]{1,8}$/, ''), text, summary: [msg('lowvolt.lib.own.sizes', { n: p.rows.length, first: first.label, last: last.label })], problems: [] };
}

export function registerLowvoltFormats() {
  registerFormat({ format: RULES_FORMAT, version: 1, addon: 'lowvolt', label: msg('lowvolt.lib.own.label.rules'), accept: ['.json'], parse: parseRules });
  registerFormat({ format: TABLE_FORMAT, version: 1, addon: 'lowvolt', label: msg('lowvolt.lib.own.label.table'), accept: ['.txt', '.csv'], parse: parseTable });
}

export const citeOf = (source, label) => {
  const s = source || {}, head = [s.title, s.edition].filter(Boolean).join(', ');
  return ((label || msg('lowvolt.lib.own.cite')) + (head ? ': ' + head : '') + (s.note ? '. ' + s.note : '')).slice(0, 300);
};

export function useRules(project, text) {
  const r = readPack(text);
  if (!r.ok) throw new Error(msg('lowvolt.lib.own.nolonger'));
  const a = applyPack(project, r.pack);
  return { project: a.project, pack: r.pack, changes: a.changes, circuits: a.circuits, unread: a.unread };
}

export function useTable(project, { name, text, cite }) {
  const p = cleanProject(project);
  const table = { id: newId('lv'), name: String(name || 'Table').slice(0, 120), cite: String(cite || '').slice(0, 300), refC: p.settings.tableRefC, text: String(text).slice(0, 8000) };
  p.tables = [...p.tables, table];
  return { project: cleanProject(p), table };
}
