/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-groups.js — named point groups (0.12 CV.8, a tester's lab-pass request). No DOM; the Node test drives it (bin/test-civilcraft-cvpoints.mjs).
 *
 * The description-key groups (desckeys.js, project.groups) stay as they were: they are the automatic grouping of points by the first word of the
 * description, with a surface use. A POINT GROUP here is a named set the user makes, for reports, exports and bulk edits:
 *
 *   state.pointGroups = [{ id 'pg<n>', name, show (on the plan), rules, include: [number], exclude: [number], marker? (point-markers.js) }]
 *   rules = { code: 'EP* TOPO'   description code (first word) patterns, space or comma separated, * any run, ? one, case-blind
 *             raw: '*CURB*; TREE *'   patterns (separated by ;) for the whole description (the raw description), same wildcards
 *             numbers: '1-100,205'   point numbers and ranges (whole-number names only)
 *             source: 'any' | 'survey' | 'design'
 *             zMin, zMax: number | null   elevation range (points without an elevation never match one) }
 *   A point is in the group when it is in `include`, or all of the group's set rules match it; and never when it is in `exclude`. A group with no
 *   rule set and no include is empty. Groups are worked out from the points as they are (nothing is stored per point), so they follow every edit.
 *
 *   cleanGroup(o) → group | null · cleanGroups(list) (untrusted: the project file)
 *   parseRanges(text) → [[lo, hi]] | { error }          "1-100, 205" · rangesText(r)
 *   hasRules(g) · matcher(g) → (point) → boolean
 *   members(table, g) → [point] in point-number order   (table: a PointTable or an array of points)
 *   memberNames(table, g) → Set of numbers              (no point objects made for rows the rules turn away)
 *   groupCount(table, g)
 *   addGroup(project, spec) / updateGroup(project, id, patch) / deleteGroup(project, id) / renameGroup — each ONE undo step (project.change)
 *   bulkEdit(project, id, { desc: { set | prefix | suffix | find+replace }, dz }) → { n } one undo step (project.editPointTable)
 *   reportRows(points) → [{ n, y, x, z, d, source }] · reportCsv(points, { units }) → CSV with a header · pnezdCsv(points, dec) → points.js writePoints
 *   visibleTable(project) → the PointTable to draw: the project's own, or (while a group is hidden) one without the hidden groups' points
 *   Points have no layer or style of their own (a block point's layer is the drawing's, read only), so bulk edit has none of those.
 */

import { t } from './i18n.js';
import { PointTable } from './point-table.js';
import { byNumber, writePoints } from './points.js';
import { sourceOf } from './design-points.js';
import { cleanMarker } from './point-markers.js';

export const MAX_GROUPS = 500;
const CTRL = /[\u0000-\u001f\u007f]/g;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v) => { if (v === null || v === undefined || v === '') return null; const x = typeof v === 'number' ? v : Number(String(v).trim().replace(/,/g, '')); return Number.isFinite(x) ? x : null; };
const lines = (a, max) => [...new Set((Array.isArray(a) ? a : []).slice(0, max * 2).map((n) => String(n ?? '').replace(CTRL, '').trim().slice(0, 40)).filter(Boolean))].slice(0, max);

export function parseRanges(text) {
  const out = [];
  for (const tok of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,15})(?:-(\d{1,15}))?$/.exec(tok);
    if (!m) return { error: tok };
    const lo = Number(m[1]), hi = m[2] === undefined ? lo : Number(m[2]);
    if (hi < lo) return { error: tok };
    out.push([lo, hi]);
    if (out.length > 5000) return { error: '…' };
  }
  return out;
}
export const rangesText = (r) => (r || []).map(([a, b]) => (a === b ? String(a) : a + '-' + b)).join(', ');

export function cleanRules(o) {
  const r = o && typeof o === 'object' ? o : {};
  const text = (v, n) => String(v ?? '').replace(CTRL, ' ').trim().slice(0, n);
  const numbers = text(r.numbers, 2000);
  return {
    code: text(r.code, 400), raw: text(r.raw, 400),
    numbers: Array.isArray(parseRanges(numbers)) ? numbers : '',
    source: r.source === 'survey' || r.source === 'design' ? r.source : 'any',
    zMin: num(r.zMin), zMax: num(r.zMax),
  };
}
export function cleanGroup(o) {
  if (!o || typeof o !== 'object') return null;
  const marker = cleanMarker(o.marker);
  return {
    id: /^pg\d{1,16}$/.test(String(o.id)) ? String(o.id) : null,
    name: String(o.name ?? '').replace(CTRL, ' ').trim().slice(0, 120) || t('pg.name.default'),
    show: o.show !== false,
    rules: cleanRules(o.rules),
    include: lines(o.include, 20000), exclude: lines(o.exclude, 20000),
    ...(marker ? { marker } : {}),   // 0.15: how its points are drawn (point-markers.js); none = the plain cross. Last, where a group given one later has it
  };
}
export function cleanGroups(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list.slice(0, MAX_GROUPS)) { const g = cleanGroup(x); if (g && g.id && !out.some((q) => q.id === g.id)) out.push(g); }
  return out;
}

export const hasRules = (g) => { const r = g.rules || {}; return !!(r.code || r.raw || r.numbers || (r.source && r.source !== 'any') || fin(r.zMin) || fin(r.zMax)); };

const wild = (p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\\/#-]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
const patterns = (s, split) => String(s || '').split(split).filter(Boolean).map(wild);
const codeOf = (d) => { const s = String(d ?? '').trim(); const i = s.search(/\s/); return i < 0 ? s : s.slice(0, i); };

/** (point) → boolean for group g. The description tests are remembered per description. */
export function matcher(g) {
  const r = g.rules || {}, inc = new Set(g.include || []), exc = new Set(g.exclude || []);
  const set = hasRules(g);
  const codeRx = patterns(r.code, /[\s,;]+/);
  const rawList = String(r.raw || '').split(/[;]+/).map((x) => x.trim()).filter(Boolean).map(wild);
  const ranges = r.numbers ? parseRanges(r.numbers) : [];
  const dcache = new Map();
  const descOk = (d) => {
    let v = dcache.get(d);
    if (v === undefined) { const c = codeOf(d); v = (!codeRx.length || codeRx.some((x) => x.test(c))) && (!rawList.length || rawList.some((x) => x.test(String(d ?? '').trim()))); dcache.set(d, v); }
    return v;
  };
  return (p) => {
    const n = String(p.n);
    if (exc.has(n)) return false;
    if (inc.has(n)) return true;
    if (!set) return false;
    if (!descOk(p.d)) return false;
    if (r.source && r.source !== 'any' && sourceOf(p) !== r.source) return false;
    if (ranges.length) { if (!/^\d{1,15}$/.test(n)) return false; const v = Number(n); if (!ranges.some(([a, b]) => v >= a && v <= b)) return false; }
    if (fin(r.zMin) || fin(r.zMax)) { if (!fin(p.z)) return false; if (fin(r.zMin) && p.z < r.zMin) return false; if (fin(r.zMax) && p.z > r.zMax) return false; }
    return true;
  };
}

const each = (table, fn) => { for (const p of table) fn(p); };
export function members(table, g) {
  const m = matcher(g), out = [];
  each(table, (p) => { if (m(p)) out.push(p); });
  return out.sort(byNumber);
}
export function memberNames(table, g) { return new Set(members(table, g).map((p) => String(p.n))); }
export const groupCount = (table, g) => { const m = matcher(g); let n = 0; each(table, (p) => { if (m(p)) n++; }); return n; };

// ---- editing (each ONE undo step) ----
const find = (s, id) => (s.pointGroups || []).find((x) => x.id === id) || null;
export function addGroup(project, spec = {}) {
  const id = project.nextId('pg');
  const g = cleanGroup({ ...spec, id, name: spec.name || t('pg.name', { n: (project.state.pointGroups || []).length + 1 }) });
  project.change(t('pg.undo.new', { name: g.name }), (s) => { (s.pointGroups ||= []).push(g); });
  return g;
}
export function updateGroup(project, id, patch, label) {
  if (!find(project.state, id)) return null;
  project.change(label || t('pg.undo.edit'), (s) => {
    const g = find(s, id), n = cleanGroup({ ...g, ...patch, rules: patch.rules ? { ...g.rules, ...patch.rules } : g.rules, id });
    Object.assign(g, n);
    if (!n.marker) delete g.marker;
  });
  return find(project.state, id);
}
export const renameGroup = (project, id, name) => updateGroup(project, id, { name }, t('pg.undo.rename'));
export function deleteGroup(project, id) {
  if (!find(project.state, id)) return false;
  project.change(t('pg.undo.delete'), (s) => { s.pointGroups = s.pointGroups.filter((x) => x.id !== id); if (!s.pointGroups.length) delete s.pointGroups; });
  return true;
}

/** desc: { set } | { prefix, suffix } | { find, replace }; dz: raise (+) or lower (−) every member's elevation (points with none are left). */
export function bulkEdit(project, id, { desc = null, dz = null } = {}) {
  const g = find(project.state, id);
  if (!g) return { n: 0, error: t('pg.err.gone') };
  const m = matcher(g), T = project.pointTable;
  const dd = num(dz);
  if (dz !== null && dz !== '' && dd === null) return { n: 0, error: t('pg.err.dz') };
  let n = 0;
  project.editPointTable(t('pg.undo.bulk', { name: g.name }), (ed) => {
    const rows = [];
    let i = 0;
    for (const p of T) { if (m(p)) rows.push([i, p]); i++; }
    for (const [at, p] of rows) {
      const q = { ...p };
      if (desc) {
        let d = String(p.d ?? '');
        if (desc.set !== undefined && desc.set !== null && desc.set !== '') d = String(desc.set);
        else if (desc.find) d = d.split(String(desc.find)).join(String(desc.replace ?? ''));
        if (desc.prefix) d = String(desc.prefix) + d;
        if (desc.suffix) d = d + String(desc.suffix);
        q.d = d.replace(CTRL, ' ').trim().slice(0, 200);
      }
      if (dd) { if (fin(p.z)) q.z = p.z + dd; }
      if (q.d !== p.d || q.z !== p.z) { ed.set(at, q); n++; }
    }
    if (!n) return false;
  });
  return { n };
}

// ---- reports and exports ----
export function reportRows(points) {
  return [...points].sort(byNumber).map((p) => ({ n: String(p.n), y: p.y, x: p.x, z: fin(p.z) ? p.z : null, d: p.d || '', source: sourceOf(p) }));
}
export function reportCsv(points, { dec = 3 } = {}) {
  const c = (v) => (/[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const q = (v) => (/^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(v) ? "'" + v : v);
  const out = [[t('pg.c.n'), t('pg.c.y'), t('pg.c.x'), t('pg.c.z'), t('pg.c.d'), t('pg.c.source')]];
  for (const r of reportRows(points)) out.push([q(r.n), r.y.toFixed(dec), r.x.toFixed(dec), r.z === null ? '' : r.z.toFixed(dec), q(r.d), r.source]);
  return out.map((r) => r.map((v) => c(String(v))).join(',')).join('\r\n') + '\r\n';
}
export const pnezdCsv = (points, dec = 3) => writePoints([...points].sort(byNumber), dec);

/** The points to draw: while any group is hidden, a table without the points of those groups (kept for this version of the points and groups). */
const VIS = new WeakMap();
export function visibleTable(project) {
  const hidden = (project.state.pointGroups || []).filter((g) => g.show === false);
  const T = project.pointTable;
  if (!hidden.length) return T;
  const key = T.version + '|' + JSON.stringify(hidden);
  const c = VIS.get(project);
  if (c && c.key === key) return c.table;
  const ms = hidden.map(matcher), keep = [];
  for (const p of T) if (!ms.some((m) => m(p))) keep.push(p);
  const table = PointTable.from(keep);
  VIS.set(project, { key, table });
  return table;
}
