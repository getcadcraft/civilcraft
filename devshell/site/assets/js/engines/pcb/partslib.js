/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partslib.js — a shared parts and lifecycle library, one file a team keeps in a shared folder (0.12 EC.1.2). DOM-free.
 *
 * File format "cc-parts-library" v1 (JSON): { format, version, name, updated (ISO time), parts: { key: part } } where key is the parts-list line key of bom.js
 * ('pn:<part number>' or 'vf:<value>|<footprint>') and a part is { key, description, footprint, maker, mpn, lifecycle, checked (YYYY-MM-DD), source, second, note,
 * updated (ISO time), by, history: [{ at, by, changed: [field names] }] }. The lifecycle scale is the one of bom.js (ours, not a supplier's vocabulary).
 * Nothing is looked up anywhere: a state is as good as the date beside it, and the library carries the dates.
 *
 * Team use without a server: the file lives in a folder everyone can reach (a cloud folder, a network share); each person opens it, merges, saves it back.
 * mergeLibraries() is the whole of the sync: part by part the newer `updated` wins, an identical part is left alone, a part only on one side is kept, and two
 * different edits with the same time are reported as conflicts (the local one stays). Nothing is deleted by a merge; a part is retired by setting its lifecycle.
 * A merge never makes a state newer than it is: `checked` travels with the state.
 */
import { LIFECYCLE, FIELD_KEYS, cleanFields, lineKey, partsList } from './bom.js';

export const LIB_FORMAT = 'cc-parts-library', LIB_VERSION = 1, FIELDS = [...FIELD_KEYS, 'description', 'footprint'];
const txt = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const isTime = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
const keyOk = (k) => /^(pn|vf):/.test(k) && k.length <= 200;

export const newLibrary = (name = 'Parts library', at = '') => ({ format: LIB_FORMAT, version: LIB_VERSION, name: txt(name, 80) || 'Parts library', updated: at || '', parts: {} });

/** Untrusted file → { library, problems }. Bad parts are dropped and named, never guessed. */
export function readLibrary(raw) {
  const problems = []; let d; try { d = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return { library: null, problems: [{ code: 'lib.json' }] }; }
  if (!d || d.format !== LIB_FORMAT) return { library: null, problems: [{ code: 'lib.format' }] };
  if (d.version > LIB_VERSION) problems.push({ code: 'lib.version', version: d.version });
  const lib = newLibrary(d.name, isTime(d.updated) ? d.updated : '');
  for (const [k, p] of Object.entries(d.parts && typeof d.parts === 'object' ? d.parts : {})) {
    if (!keyOk(k) || !p || typeof p !== 'object') { problems.push({ code: 'lib.part', key: String(k).slice(0, 60) }); continue; }
    const f = cleanFields(p);
    lib.parts[k] = { key: k, description: txt(p.description, 160), footprint: txt(p.footprint, 80), ...f, updated: isTime(p.updated) ? p.updated : '', by: txt(p.by, 60), history: Array.isArray(p.history) ? p.history.filter((h) => h && isTime(h.at)).slice(-50).map((h) => ({ at: h.at, by: txt(h.by, 60), changed: Array.isArray(h.changed) ? h.changed.map((c) => txt(c, 20)).slice(0, 12) : [] })) : [] };
  }
  return { library: lib, problems };
}

const same = (a, b) => FIELDS.every((k) => (a[k] || '') === (b[k] || ''));
/**
 * Put the lifecycle fields of a board's parts list into the library. rows = partsList(board, fields); at = ISO time now (the caller's clock), by = who.
 * → { library (a new object), added, changed, unchanged }. A part whose fields differ gets a history line naming the fields that changed.
 */
export function updateFromBoard(lib, rows, { at, by = '' } = {}) {
  const out = { ...lib, parts: { ...lib.parts }, updated: at || lib.updated }; let added = 0, changed = 0, unchanged = 0;
  for (const r of rows) {
    const next = { key: r.key, description: r.description || (r.part ? '' : r.value) || '', footprint: r.footprint || '', ...Object.fromEntries(FIELD_KEYS.map((k) => [k, r[k] ?? ''])) };
    const had = out.parts[r.key];
    if (!had) { out.parts[r.key] = { ...next, updated: at || '', by, history: [{ at: at || '', by, changed: ['new'] }] }; added++; continue; }
    const diff = FIELDS.filter((k) => (had[k] || '') !== (next[k] || '') && !(k === 'description' && !next.description) && !(k === 'footprint' && !next.footprint));
    if (!diff.length) { unchanged++; continue; }
    out.parts[r.key] = { ...had, ...Object.fromEntries(diff.map((k) => [k, next[k]])), updated: at || had.updated, by, history: [...(had.history || []), { at: at || '', by, changed: diff }].slice(-50) }; changed++;
  }
  return { library: out, added, changed, unchanged };
}

/**
 * What the library knows about the lines of a board → { fields: { key: {…} } (only lines the library has), found, missing: [key], stale: [{ key, days }] }.
 * opts: { today: 'YYYY-MM-DD', staleDays: 365 }. Lines with an unknown state in the library are returned but counted in `unknown`.
 */
export function applyToBoard(lib, rows, { today = '', staleDays = 365, overwrite = false, current = {} } = {}) {
  const fields = {}, missing = [], stale = [], t = /^\d{4}-\d{2}-\d{2}$/.test(today) ? Date.parse(today + 'T00:00:00Z') : NaN; let found = 0, unknown = 0;
  for (const r of rows) {
    const p = lib.parts[r.key]; if (!p) { missing.push(r.key); continue; }
    found++; if (p.lifecycle === 'unknown') unknown++;
    const have = cleanFields(current[r.key]), take = overwrite || have.lifecycle === 'unknown';   // a state the person already set stays unless asked
    if (take) fields[r.key] = cleanFields(p);
    if (p.checked && Number.isFinite(t)) { const days = Math.round((t - Date.parse(p.checked + 'T00:00:00Z')) / 86400000); if (days > staleDays) stale.push({ key: r.key, days }); }
  }
  return { fields, found, missing, stale, unknown };
}

/**
 * Merge two libraries (local, remote) part by part. → { library, conflicts: [{ key, fields }], taken: { local, remote, same, onlyLocal, onlyRemote } }.
 * The newer `updated` wins; equal times with different content are a conflict (local kept). A part with no time on either side counts as older than any time.
 */
export function mergeLibraries(local, remote) {
  const out = newLibrary(local.name, [local.updated, remote.updated].filter(Boolean).sort().pop() || ''), conflicts = [], taken = { local: 0, remote: 0, same: 0, onlyLocal: 0, onlyRemote: 0 };
  for (const k of new Set([...Object.keys(local.parts), ...Object.keys(remote.parts)])) {
    const a = local.parts[k], b = remote.parts[k];
    if (a && !b) { out.parts[k] = a; taken.onlyLocal++; continue; }
    if (b && !a) { out.parts[k] = b; taken.onlyRemote++; continue; }
    if (same(a, b)) { const hist = [...new Map([...(a.history || []), ...(b.history || [])].map((h) => [h.at + '|' + h.by + '|' + h.changed.join(','), h])).values()].sort((x, y) => (x.at < y.at ? -1 : 1)).slice(-50); out.parts[k] = { ...a, history: hist }; taken.same++; continue; }
    const ta = a.updated || '', tb = b.updated || '';
    if (ta === tb) { conflicts.push({ key: k, fields: FIELDS.filter((f) => (a[f] || '') !== (b[f] || '')) }); out.parts[k] = a; taken.local++; continue; }
    const win = ta > tb ? a : b, lose = win === a ? b : a; taken[win === a ? 'local' : 'remote']++;
    const hist = [...new Map([...(win.history || []), ...(lose.history || [])].map((h) => [h.at + '|' + h.by + '|' + h.changed.join(','), h])).values()].sort((x, y) => (x.at < y.at ? -1 : 1)).slice(-50);
    out.parts[k] = { ...win, history: hist };
  }
  return { library: out, conflicts, taken };
}

/** The library as a list for a table, sorted by key; counts per lifecycle state. */
export function libraryRows(lib) { return Object.values(lib.parts).sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true })); }
export const librarySummary = (lib) => { const rows = libraryRows(lib); return { parts: rows.length, byState: Object.fromEntries(LIFECYCLE.map((s) => [s, rows.filter((r) => r.lifecycle === s).length])) }; };
export const libraryText = (lib) => JSON.stringify(lib, null, 2) + '\n';
export { lineKey, partsList };
