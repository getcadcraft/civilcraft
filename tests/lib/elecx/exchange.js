/* SPDX-License-Identifier: Apache-2.0 */
/**
 * exchange.js — the electrical exchange format (0.12 EC.5): panels, circuits, cables and loads carried between BimCraft's circuits (FX.480),
 * the CadCraft Electrical add-on (EC.2) and the Low-voltage calculation add-on (EC.12). DOM-free, no imports. Plain JSON, file ending .elecx.json.
 *
 *   { format: 'cadcraft-electrical-exchange', version: 1, origin: { app, tool, file, at },
 *     sources:  [{ id, name, kind: 'grid' | 'transformer' | 'generator', volts, phases, hz, earthing, kva, ukPct, pkW, upstreamKA, ikA, xr }],
 *     panels:   [{ id, name, tag, fedFrom (a source id or the id of the circuit that feeds it), volts, phases }],
 *     circuits: [{ id, panel, number, name, poles (1 | 2 | 3), phase ('A', 'AB', 'ABC'), volts, feeds (a panel id | null),
 *                  device: { kind: 'mcb' | 'fuse' | 'breaker' | 'relay' | 'other', ratingA, curve, points: [[A, s]] }, cable (a cable id), loads: [load id] }],
 *     cables:   [{ id, material: 'cu' | 'al', insulation: 'pvc' | 'xlpe', sizeMm2, size (label), peMm2, cores, lengthM, method, parallel }],
 *     loads:    [{ id, name, tag, kind, watts, pf, qty }] }
 *
 * Units are fixed: volts, amperes, watts, metres, mm². An id is made once by the side that first created the object and never changes: matching
 * is by id only, so a change on either side shows as a difference and never as a second copy. Fields a side does not know are kept (`ext` and any
 * unknown key pass through clean()). null = not known.
 *
 *   clean(doc) → a tidy copy (known fields typed, unknown ones kept)      validate(doc) → { ok, errors: [{ code, kind, id, field, text }] }
 *   diff(mine, theirs) → [{ kind, id, change: 'added' | 'removed' | 'changed', name, fields: [{ field, from, to }] }]
 *   merge(mine, theirs, picks) → mine with the picked differences of theirs taken (picks: Set of 'kind:id' or 'kind:id:field'; null = all)
 *   toText(doc) / fromText(text) → JSON with a stable key order / { ok, doc, errors }
 *   newId(prefix, rnd) → 'lv-' + 10 characters
 */
import { msg } from './words.js';
export const FORMAT = 'cadcraft-electrical-exchange';
export const VERSION = 1;
export const KINDS = ['sources', 'panels', 'circuits', 'cables', 'loads'];
export const DEVICE_KINDS = ['mcb', 'fuse', 'breaker', 'relay', 'other'];

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
/** A new id. rnd() → [0, 1) (Math.random by default; the tests pass their own). */
export function newId(prefix = 'lv', rnd = Math.random) { let s = ''; for (let i = 0; i < 10; i++) s += ALPHABET[Math.floor(rnd() * 36) % 36]; return prefix + '-' + s; }

const str = (v, max = 200) => (v === null || v === undefined ? '' : String(v).slice(0, max));
const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const idOrNull = (v) => (v === null || v === undefined || v === '' ? null : String(v));
/** Phase letters: A, B, C in order; L1 / L2 / L3 and R / S / T are read as A / B / C; '3P' is ABC. */
export function phaseLetters(v) {
  const s = String(v ?? '').toUpperCase().replace(/\s+/g, '');
  if (/^(3P|3)$/.test(s)) return 'ABC';
  const t = s.replace(/L1/g, 'A').replace(/L2/g, 'B').replace(/L3/g, 'C').replace(/R/g, 'A').replace(/S/g, 'B').replace(/T/g, 'C');
  return ['A', 'B', 'C'].filter((p) => t.includes(p)).join('');
}

const SHAPES = {
  sources: (o) => ({ id: str(o.id), name: str(o.name), kind: ['grid', 'transformer', 'generator'].includes(o.kind) ? o.kind : 'grid', volts: numOrNull(o.volts), phases: Number(o.phases) === 1 ? 1 : 3, hz: numOrNull(o.hz),
    earthing: str(o.earthing, 12), kva: numOrNull(o.kva), ukPct: numOrNull(o.ukPct), pkW: numOrNull(o.pkW), upstreamKA: numOrNull(o.upstreamKA), ikA: numOrNull(o.ikA), xr: numOrNull(o.xr) }),
  panels: (o) => ({ id: str(o.id), name: str(o.name), tag: str(o.tag, 60), fedFrom: idOrNull(o.fedFrom), volts: numOrNull(o.volts), phases: Number(o.phases) === 1 ? 1 : 3 }),
  circuits: (o) => ({ id: str(o.id), panel: idOrNull(o.panel), number: str(o.number, 20), name: str(o.name), poles: [1, 2, 3].includes(Number(o.poles)) ? Number(o.poles) : 1, phase: phaseLetters(o.phase), volts: numOrNull(o.volts),
    feeds: idOrNull(o.feeds), device: device(o.device), cable: idOrNull(o.cable), loads: Array.isArray(o.loads) ? o.loads.map(String) : [] }),
  cables: (o) => ({ id: str(o.id), material: o.material === 'al' ? 'al' : 'cu', insulation: o.insulation === 'xlpe' ? 'xlpe' : 'pvc', sizeMm2: numOrNull(o.sizeMm2), size: str(o.size, 20), peMm2: numOrNull(o.peMm2), cores: numOrNull(o.cores),
    lengthM: numOrNull(o.lengthM), method: str(o.method, 20), parallel: numOrNull(o.parallel) ?? 1 }),
  loads: (o) => ({ id: str(o.id), name: str(o.name), tag: str(o.tag, 60), kind: str(o.kind, 40), watts: numOrNull(o.watts), pf: numOrNull(o.pf), qty: numOrNull(o.qty) ?? 1 }),
};
function device(d) {
  const o = d && typeof d === 'object' ? d : {};
  const out = { kind: DEVICE_KINDS.includes(o.kind) ? o.kind : 'other', ratingA: numOrNull(o.ratingA), curve: str(o.curve, 12) };
  if (Array.isArray(o.points)) out.points = o.points.filter((p) => Array.isArray(p) && Number(p[0]) > 0 && Number(p[1]) > 0).map((p) => [Number(p[0]), Number(p[1])]);
  for (const k of Object.keys(o)) if (!(k in out) && k !== 'points') out[k] = o[k];
  return out;
}

/** A tidy copy: known fields typed and in a fixed order, unknown fields kept after them. */
export function clean(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  const o = d.origin && typeof d.origin === 'object' ? d.origin : {};
  const out = { format: FORMAT, version: VERSION, origin: { app: str(o.app, 40), tool: str(o.tool, 40), file: str(o.file), at: str(o.at, 40) } };
  for (const kind of KINDS) {
    out[kind] = (Array.isArray(d[kind]) ? d[kind] : []).filter((x) => x && typeof x === 'object').map((x) => {
      const known = SHAPES[kind](x);
      for (const k of Object.keys(x)) if (!(k in known)) known[k] = x[k];   // unknown stays
      return known;
    });
  }
  for (const k of Object.keys(d)) if (!(k in out)) out[k] = d[k];
  return out;
}

const err = (code, kind, id, field, text) => ({ code, kind, id, field, text });
/** Is it a file every side can read? Ids present and unique per kind, links resolve, numbers sane. */
export function validate(doc) {
  const errors = [];
  if (!doc || typeof doc !== 'object') return { ok: false, errors: [err('format', '', '', '', msg('elecx.err.notfile'))] };
  if (doc.format !== FORMAT) errors.push(err('format', '', '', 'format', msg('elecx.err.format', { format: FORMAT })));
  if (Number(doc.version) > VERSION) errors.push(err('version', '', '', 'version', msg('elecx.err.version', { version: doc.version, known: VERSION })));
  const d = clean(doc), ids = {};
  for (const kind of KINDS) {
    ids[kind] = new Set();
    for (const x of d[kind]) {
      if (!x.id) errors.push(err('id.missing', kind, '', 'id', msg('elecx.err.id.missing', { kind })));
      else if (ids[kind].has(x.id)) errors.push(err('id.twice', kind, x.id, 'id', msg('elecx.err.id.twice', { id: x.id, kind })));
      ids[kind].add(x.id);
    }
  }
  const link = (kind, x, field, sets) => { const v = x[field]; if (v !== null && !sets.some((s) => ids[s].has(v))) errors.push(err('link', kind, x.id, field, msg('elecx.err.link', { kind, id: x.id, field, to: v }))); };
  for (const p of d.panels) link('panels', p, 'fedFrom', ['sources', 'circuits']);
  for (const c of d.circuits) {
    if (c.panel === null) errors.push(err('link', 'circuits', c.id, 'panel', msg('elecx.err.nopanel', { id: c.id }))); else link('circuits', c, 'panel', ['panels']);
    link('circuits', c, 'feeds', ['panels']); link('circuits', c, 'cable', ['cables']);
    for (const l of c.loads) if (!ids.loads.has(l)) errors.push(err('link', 'circuits', c.id, 'loads', msg('elecx.err.load', { id: c.id, load: l })));
    if (c.device.ratingA !== null && !(c.device.ratingA > 0)) errors.push(err('number', 'circuits', c.id, 'device.ratingA', msg('elecx.err.rating', { id: c.id })));
  }
  for (const k of d.cables) for (const f of ['sizeMm2', 'lengthM', 'peMm2']) if (k[f] !== null && !(k[f] >= 0)) errors.push(err('number', 'cables', k.id, f, msg('elecx.err.negative', { id: k.id, field: f })));
  for (const l of d.loads) if (l.pf !== null && !(l.pf > 0 && l.pf <= 1)) errors.push(err('number', 'loads', l.id, 'pf', msg('elecx.err.pf', { id: l.id })));
  // a board fed by a circuit of a board it feeds itself is a loop
  const feedOf = new Map(d.panels.map((p) => [p.id, p.fedFrom])), panelOf = new Map(d.circuits.map((c) => [c.id, c.panel]));
  for (const p of d.panels) { const seen = new Set([p.id]); let at = p.id; for (let i = 0; i < d.panels.length + 2; i++) { const up = panelOf.get(feedOf.get(at)); if (up === undefined || up === null) break; if (seen.has(up)) { errors.push(err('loop', 'panels', p.id, 'fedFrom', msg('elecx.err.loop', { id: p.id }))); break; } seen.add(up); at = up; } }
  return { ok: errors.length === 0, errors };
}

const same = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const ka = Object.keys(a), kb = Object.keys(b); return Array.isArray(a) === Array.isArray(b) && ka.length === kb.length && ka.every((k) => same(a[k], b[k])); }
  return false;
};
/** Flatten to dotted fields: device.ratingA and ext.lowvolt.rcdMa are their own fields, so one changed figure reads as one line. Arrays stay whole. */
function flat(x, pre = '', o = {}) { for (const [k, v] of Object.entries(x)) { if (!pre && k === 'id') continue; if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, pre + k + '.', o); else o[pre + k] = v; } return o; }
function setDeep(row, field, value) { const keys = field.split('.'); let at = row; for (let i = 0; i < keys.length - 1; i++) { at[keys[i]] = at[keys[i]] && typeof at[keys[i]] === 'object' ? { ...at[keys[i]] } : {}; at = at[keys[i]]; } at[keys[keys.length - 1]] = value; }

/**
 * What theirs has that mine does not: per kind and id. Matching is by id ONLY. `only` (optional) = { kind: [fields] } limits the comparison to the
 * fields both sides really carry (a side with no source data must not report every source as removed: pass only the kinds and fields it holds).
 */
export function diff(mine, theirs, only = null) {
  const a = clean(mine), b = clean(theirs), out = [];
  for (const kind of KINDS) {
    if (only && !only[kind]) continue;
    const fields = only && Array.isArray(only[kind]) ? new Set(only[kind]) : null;
    const A = new Map(a[kind].map((x) => [x.id, x])), B = new Map(b[kind].map((x) => [x.id, x]));
    for (const [id, y] of B) {
      const x = A.get(id);
      if (!x) { out.push({ kind, id, change: 'added', name: y.name || y.number || '', fields: [] }); continue; }
      const fx = flat(x), fy = flat(y), list = [];
      for (const f of new Set([...Object.keys(fx), ...Object.keys(fy)])) { if (fields && !fields.has(f)) continue; if (!same(fx[f] ?? null, fy[f] ?? null)) list.push({ field: f, from: fx[f] ?? null, to: fy[f] ?? null }); }
      if (list.length) out.push({ kind, id, change: 'changed', name: y.name || x.name || '', fields: list });
    }
    for (const [id, x] of A) if (!B.has(id)) out.push({ kind, id, change: 'removed', name: x.name || x.number || '', fields: [] });
  }
  return out;
}

/** mine with the picked differences of theirs taken. picks: null = every difference; else a Set of 'kind:id' (the whole row) or 'kind:id:field'. */
export function merge(mine, theirs, picks = null, only = null) {
  const out = clean(mine), b = clean(theirs);
  const want = (kind, id, field) => !picks || picks.has(kind + ':' + id) || (field !== undefined && picks.has(kind + ':' + id + ':' + field));
  for (const d of diff(mine, theirs, only)) {
    const list = out[d.kind], src = b[d.kind].find((x) => x.id === d.id);
    if (d.change === 'added') { if (want(d.kind, d.id)) list.push(src); }
    else if (d.change === 'removed') { if (want(d.kind, d.id)) list.splice(list.findIndex((x) => x.id === d.id), 1); }
    else {
      const row = list.find((x) => x.id === d.id);
      for (const f of d.fields) if (want(d.kind, d.id, f.field)) setDeep(row, f.field, f.to);
    }
  }
  return out;
}

export const toText = (doc) => JSON.stringify(clean(doc), null, 1) + '\n';
export function fromText(text) {
  let j; try { j = JSON.parse(String(text)); } catch (e) { return { ok: false, doc: null, errors: [err('json', '', '', '', msg('elecx.err.json', { why: String(e.message || e).slice(0, 120) }))] }; }
  const v = validate(j);
  return { ok: v.ok, doc: v.ok ? clean(j) : null, errors: v.errors };
}
