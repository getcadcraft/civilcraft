/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partsout.js — the parts list of a circuit or a board as a quantities file for TakeoffCraft (0.12 CL.6). DOM-free, no imports.
 *
 * The file is TakeoffCraft's own plain quantities format (format "cadcraft-quantities" v1, the one CivilCraft's cut and fill and the
 * IFC reader already use, read by TakeoffCraft's fixedqty.js): one item per line of the parts list, unit EA, qty = parts per board
 * times the number of boards to build. Each item also carries `refs` (the reference designators), `per`, `boards`, and the part's
 * value / package / maker / maker part number: TakeoffCraft's reader ignores those extras, this reader takes them back.
 * No price is ever written: TakeoffCraft prices an item only from the person's own price list.
 *
 *   circuitRows(symbols, { kindName })   a circuit sheet's symbols → { rows, left }        (rows: one per part instance)
 *   boardRows(boardJson, fields)         a board's JSON (lib/pcb Board.toJSON) → rows
 *   groupRows(rows)                      identical parts → one line with its designators
 *   partsFile(lines, opts)               → { ok, json, items, parts } | { ok: false, why }
 *   readPartsFile(json)                  → { ok, project, boards, lines } (the round trip)
 */
export const QTY_FORMAT = 'cadcraft-quantities';
export const QTY_VERSION = 1;
export const QTY_MAX_ITEMS = 500;            // TakeoffCraft's reader takes at most this many items from one file
export const QTY_LIMIT = 1e12;               // and a quantity up to this
export const MAX_BOARDS = 1e6;
export const NAME_MAX = 200, NOTE_MAX = 400;

/** Types on a circuit sheet that are not parts to buy: wiring, instruments and sources (a supply or a signal is not on the parts list). */
export const NOT_PARTS = new Set(['GND', 'JUNCTION', 'METER', 'SCOPE', 'PLOT', 'V', 'VAC', 'VPULSE', 'I']);

const txt = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const natural = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });
/** The reference prefix letters: R1 → R, SW2 → SW (used to name a board part that has no schematic type). */
export const prefixOfRef = (ref) => (/^[A-Za-z]+/.exec(String(ref)) || [''])[0].toUpperCase();

/** Circuit symbols [{ tag, type, attrs }] → { rows, left }. kindName(type) → the words for the kind ("Resistor"); `left` = tags of what is not a part. */
export function circuitRows(symbols, { kindName = (t) => t } = {}) {
  const rows = [], left = [];
  for (const s of symbols || []) {
    if (!s || typeof s.type !== 'string') continue;
    if (NOT_PARTS.has(s.type)) { if (!['GND', 'JUNCTION'].includes(s.type) && s.tag) left.push(String(s.tag)); continue; }
    const a = s.attrs || {};
    const value = a.value !== undefined && a.value !== '' ? a.value : '';
    rows.push({ ref: txt(s.tag, 20) || s.type, type: s.type, kind: txt(kindName(s.type), 40), value: txt(value, 40), package: txt(a.package, 40), mpn: txt(a.mpn, 80), maker: txt(a.maker, 80), lib: txt(a.lib, 80) });
  }
  return { rows, left };
}

/**
 * A board's JSON → rows. Same line rule as lib/pcb/bom.js (a part number, or the value and footprint when there is none), so a line here is a line there.
 * fields = what the Board design panel keeps per line key ({ maker, mpn, … }). The maker's part number is the field if set, else the board's own part number.
 */
export function boardRows(board, fields = {}, { kindName = (t) => t } = {}) {
  const rows = [];
  for (const p of (board && board.parts) || []) {
    const f = fields[lineKey(p)] || {};
    const pre = txt(p.kind, 32) || prefixOfRef(p.ref);   // `kind` = the circuit part type when the board came from a circuit (Board design 3-D lane), else the reference letters
    rows.push({ ref: txt(p.ref, 20), type: pre, kind: txt(kindName(pre), 40), value: txt(p.value, 40), package: txt(p.footprint, 40), mpn: txt(f.mpn || p.part, 80), maker: txt(f.maker, 80), lib: '' });
  }
  return { rows, left: [] };
}
/** lib/pcb/bom.js lineKey, repeated here on purpose (this engine imports nothing); the test checks both give the same lines. */
export const lineKey = (p) => (p.part ? 'pn:' + p.part : 'vf:' + (p.value || '') + '|' + (p.footprint || ''));

/** Identical parts → one line: [{ key, refs[], per, kind, value, package, mpn, maker, lib }], sorted by the first designator. */
export function groupRows(rows) {
  const map = new Map();
  for (const r of rows) {
    const id = r.mpn ? 'mpn|' + r.maker.toLowerCase() + '|' + r.mpn.toLowerCase() : 'val|' + r.type + '|' + r.value.toLowerCase() + '|' + r.package.toLowerCase();
    let l = map.get(id);
    if (!l) map.set(id, l = { id, refs: [], per: 0, kind: r.kind, value: r.value, package: r.package, mpn: r.mpn, maker: r.maker, lib: r.lib });
    l.refs.push(r.ref); l.per++;
    if (!l.lib && r.lib) l.lib = r.lib;
  }
  return [...map.values()].map((l) => ({ ...l, key: itemKey(l.id), refs: l.refs.sort(natural) })).sort((a, b) => natural(a.refs[0], b.refs[0]));
}

/** A stable item key (TakeoffCraft: /^[a-z0-9][a-z0-9:._-]{0,79}$/i): a readable slug and a 32-bit FNV-1a of the whole identity, so two lines never share one. */
export function itemKey(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return 'part:' + (slug || 'x') + '.' + h.toString(16).padStart(8, '0');
}

const REFS_SHOWN = 12;
/** The line's name as the estimate shows it: "Resistor 10k, 0603, RC0603FR-0710KL, Maker (R1 R2 R3)" — designators last, cut at 12 with the count of the rest. */
export function lineName(l) {
  const head = [[l.kind, l.value].filter(Boolean).join(' '), l.package, l.mpn, l.mpn ? l.maker : ''].filter(Boolean).join(', ') || l.refs[0];
  const refs = l.refs.length > REFS_SHOWN ? l.refs.slice(0, REFS_SHOWN).join(' ') + ' +' + (l.refs.length - REFS_SHOWN) : l.refs.join(' ');
  const tail = ' (' + refs + ')';
  return (head.slice(0, Math.max(10, NAME_MAX - tail.length)) + tail).slice(0, NAME_MAX);
}

/** All designators of a line for the item's note: "R1 R2 R3", cut with "+N" when they would pass `max` characters (the file's note is 400 at most). */
export function refsText(l, max = 300) {
  let out = '', i = 0;
  for (; i < l.refs.length; i++) { const next = out ? out + ' ' + l.refs[i] : l.refs[i]; if (next.length > max - 8 && i < l.refs.length - 1) break; out = next; }
  return i < l.refs.length ? out + ' +' + (l.refs.length - i) : out;
}

/**
 * The quantities file. lines from groupRows; opts = { project, boards (a whole number, default 1), made (ISO Z time, the caller's clock), app ('CadCraft'),
 * note(line) → text (the caller's words) }. → { ok: true, json, items, parts } (parts = pieces to buy in all) | { ok: false, why: 'empty' | 'boards' | 'many' | 'big' }.
 */
export function partsFile(lines, { project = '', boards = 1, made = new Date().toISOString().replace(/\.\d+Z$/, 'Z'), app = 'CadCraft', note = () => '' } = {}) {
  if (!lines || !lines.length) return { ok: false, why: 'empty' };
  if (!Number.isInteger(boards) || boards < 1 || boards > MAX_BOARDS) return { ok: false, why: 'boards' };
  if (lines.length > QTY_MAX_ITEMS) return { ok: false, why: 'many' };
  const items = [];
  let parts = 0;
  for (const l of lines) {
    const qty = l.per * boards;
    if (!(qty <= QTY_LIMIT)) return { ok: false, why: 'big' };
    parts += qty;
    items.push({ key: l.key, name: lineName(l), as: 'count', unit: 'EA', qty,   // as: 'count' = a true count item in TakeoffCraft (0.12); older readers ignore it and make a typed quantity
       note: txt(note(l, boards), NOTE_MAX), refs: l.refs.slice(), per: l.per, boards, value: l.value, package: l.package, mpn: l.mpn, maker: l.maker, ...(l.lib ? { lib: l.lib } : {}) });
  }
  return { ok: true, json: { format: QTY_FORMAT, version: QTY_VERSION, app, project: txt(project, 200), made, items }, items: items.length, parts };
}

/** Read a file this module wrote (untrusted: every field is checked). → { ok, project, boards, lines: [{ key, refs, per, qty, name, … }], skipped } | { ok: false, why }. */
export function readPartsFile(json) {
  if (!json || typeof json !== 'object' || json.format !== QTY_FORMAT || !(json.version >= 1) || !Array.isArray(json.items)) return { ok: false, why: 'format' };
  const lines = [];
  let skipped = 0, boards = 0;
  for (const it of json.items.slice(0, QTY_MAX_ITEMS)) {
    const refs = Array.isArray(it && it.refs) ? it.refs.filter((x) => typeof x === 'string').map((x) => txt(x, 20)) : null;
    if (!it || typeof it.key !== 'string' || !refs || !refs.length || !Number.isInteger(it.per) || !Number.isInteger(it.boards) || it.per !== refs.length || it.qty !== it.per * it.boards) { skipped++; continue; }
    boards = it.boards;
    lines.push({ key: it.key, name: txt(it.name, NAME_MAX), refs, per: it.per, qty: it.qty, value: txt(it.value, 40), package: txt(it.package, 40), mpn: txt(it.mpn, 80), maker: txt(it.maker, 80), lib: txt(it.lib, 80) });
  }
  if (!lines.length) return { ok: false, why: 'empty' };
  return { ok: true, project: txt(json.project, 200), boards, lines, skipped };
}
