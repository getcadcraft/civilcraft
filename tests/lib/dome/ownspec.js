/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ownspec.js: "Your own spec" (0.12.1 DOME.6). Host-free: no DOM, no app imports.
 *
 * A person who HOLDS a standard (an owner, an engineer, a customer) can use it without CadCraft shipping it: they type, for each rule, the value, the
 * standard, the clause and a note, or they load a file. The result is a spec pack of the same format as a shipped add-on's (`cadcraft-dome-spec` v1), with
 * `origin: 'yours'`, cleaned by the same cleanSpec (spec.js), listed in the Spec section's picker beside the side add-ons and shown everywhere as
 * "from your own spec: not read or checked by CadCraft" (lang key dome.read.yours) where a shipped pack shows its source. Nothing here sends anything
 * anywhere: a spec is kept in the add-on's own storage and moves between colleagues as a file (Save, then Load).
 *
 * A line the person typed has read 'yours' and no page. A line copied from a shipped pack keeps that pack's own read, standard and page (its sources' labels)
 * until the person changes it; changing the value, the standard or the clause makes it theirs.
 *
 *   startEmpty(name) / startFrom(spec, name) → a raw own spec            (spec: a cleaned spec from registeredSpecs())
 *   setLine(raw, rule, { value, unit, standard, clause, note })  → a new raw spec (never changes its argument); an empty value clears the line
 *   setPattern(raw, rule, { value, source, clause, note, table }) → a new raw spec
 *   toFile(raw) → text         fromFile(text) → { ok, raw, problems: [plain reasons], reason?, from? }
 *   addOwn(raw) / updateOwn(raw) / removeOwn(id) / listOwn()             the registry the Spec picker reads (spec.js registeredSpecs)
 *   EDIT_RULES                                                            every rule offered in the editor, with its kind
 */
import { msg } from './words.js';
import { cleanSpec, SPEC_FORMAT, SPEC_EVENT, PACK_RULES, MORE_RULES, EXTRA_RULES, PATTERNS, RULE_UNITS, OWN_READ, OWN_ORIGIN, strengthOf } from './spec.js';

export const MAX_FILE_BYTES = 1000000;
const OWN = 'ccDomeOwnSpecs';
/** Every rule the editor offers, in the order of the shipped packs: the 35, the four more rules, the two factors for temperature and shrinkage, then the patterns. */
export const EDIT_RULES = [
  ...PACK_RULES.map((rule) => ({ rule, where: 'values', unit: RULE_UNITS[rule] || '' })),
  ...[...MORE_RULES, ...EXTRA_RULES].map((rule) => ({ rule, where: 'more', unit: RULE_UNITS[rule] || '' })),
  ...PATTERNS.map((rule) => ({ rule, where: 'patterns', unit: '' })),
];
const KIND = Object.fromEntries(EDIT_RULES.map((r) => [r.rule, r]));
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'spec';
const today = () => new Date().toISOString().slice(0, 10);
const clone = (o) => JSON.parse(JSON.stringify(o));
const text = (v, n) => (v === null || v === undefined ? '' : String(v).trim().slice(0, n));

/** A unique id for a new own spec ("own-<name>", numbered when taken). */
export function newId(name, taken = []) {
  const base = 'own-' + slug(name);
  let id = base, n = 2;
  while (taken.includes(id)) id = base + '-' + n++;
  return id;
}

/** An empty own spec, named. */
export function startEmpty(name, taken = []) {
  const nm = text(name, 120) || msg('dome.lib.spec.mine');
  return { format: SPEC_FORMAT, version: 1, id: newId(nm, taken), name: nm, origin: OWN_ORIGIN, region: '', researched: today(), standards: [], standards_more: [], values: {}, more: {}, patterns: {}, notes: '' };
}

const rawLine = (v) => ({ value: v.value, unit: v.unit || '', standard: v.standard || '', clause: v.clause || '', read: v.read, url: v.url || '', quote: v.quote || '', note: v.note || '' });
/**
 * A copy of a shipped (or another) spec to start from. Each line it holds keeps its own read, standard, clause and page; a rule it did not read stays empty.
 * `from` names where it came from.
 */
export function startFrom(spec, name, taken = []) {
  if (!spec || !spec.values) return startEmpty(name, taken);
  const nm = text(name, 120) || spec.name;
  const raw = startEmpty(nm, taken);
  raw.region = spec.region || '';
  raw.from = spec.id;
  raw.standards = clone(spec.standards || []);
  raw.standards_more = clone(spec.standardsMore || []);
  for (const [rule, v] of Object.entries(spec.values || {})) if (v.read !== 'none' && v.value !== null && v.value !== undefined) raw.values[rule] = rawLine(v);
  for (const [rule, v] of Object.entries(spec.more || {})) if (v.read !== 'none' && v.value !== null && v.value !== undefined) raw.more[rule] = rawLine(v);
  for (const [rule, v] of Object.entries(spec.patterns || {})) {
    if (v.read === 'none' || !v.value) continue;
    raw.patterns[rule] = { value: v.value, source: v.source || '', clause: v.clause || '', read: v.read, url: v.url || '', quote: v.quote || '', note: v.note || '' };
    if (v.table) raw.patterns[rule].table = clone(v.table);
  }
  raw.notes = msg('dome.lib.spec.startnote', { name: spec.name || spec.id, notes: spec.notes || '' }).slice(0, 2000);
  return raw;
}

/** The number a typed value means: "100", "100 mm", "0,0013" → a number; a class like C30/37 stays a string for a strength rule. */
export function parseValue(rule, v) {
  const s = text(v, 2000);
  if (s === '') return null;
  const m = /^[+]?(\d+(?:[.,]\d+)?)\s*([a-zA-Z%/ ]*)$/.exec(s);
  if (m && (RULE_UNITS[rule] || m[2].trim() === '')) { const n = Number(m[1].replace(',', '.')); if (Number.isFinite(n)) return n; }
  if (RULE_UNITS[rule] && !/^[a-zA-Z]/.test(s)) { const n = Number(s.replace(',', '.')); if (Number.isFinite(n)) return n; }
  return s;
}

/** Set one line of the 35 or the more rules. → a new raw spec. An empty value clears it. The line becomes the person's (read 'yours') unless nothing changed. */
export function setLine(raw, rule, f) {
  const k = KIND[rule];
  if (!k || k.where === 'patterns') return raw;
  const out = clone(raw), into = out[k.where] || (out[k.where] = {});
  const value = parseValue(rule, f.value);
  if (value === null) { delete into[rule]; return out; }
  const old = into[rule];
  const unit = text(f.unit, 20) || (typeof value === 'number' ? k.unit : '') || (old && old.unit) || '';
  const standard = text(f.standard, 160), clause = text(f.clause, 160), note = text(f.note, 1200);
  const same = old && String(old.value) === String(value) && (old.standard || '') === standard && (old.clause || '') === clause && (old.unit || '') === unit;
  if (same) { into[rule] = { ...old, note: note !== undefined ? note : old.note }; return out; }
  into[rule] = { value, unit, standard, clause, read: OWN_READ, url: '', quote: '', note };
  return out;
}

/** Set one pattern (the wind pressure on a dome, uneven snow); `table` is a cadcraft-wind-table object or null. */
export function setPattern(raw, rule, f) {
  if (!PATTERNS.includes(rule)) return raw;
  const out = clone(raw);
  out.patterns = out.patterns || {};
  const value = text(f.value, 2000);
  if (value === '') { delete out.patterns[rule]; return out; }
  const p = { value, source: text(f.source, 300) || msg('dome.lib.spec.ownsource'), clause: text(f.clause, 160), read: OWN_READ, url: '', quote: '', note: text(f.note, 1200) };
  if (f.table && typeof f.table === 'object') p.table = clone(f.table);
  out.patterns[rule] = p;
  return out;
}

/** The lines the person has typed or kept, for the file and the counts. */
export function lineCount(raw) {
  const n = (o) => Object.values(o || {}).filter((v) => v && v.value !== null && v.value !== undefined && v.value !== '').length;
  return n(raw.values) + n(raw.more) + n(raw.patterns);
}

/** Clean an own spec with the same cleaner as a shipped pack. → { ok, spec, problems }. Needs a name and at least a recognisable id; every problem is a plain sentence. */
export function cleanOwn(raw) {
  const r = cleanSpec({ ...raw, origin: OWN_ORIGIN });
  return { ok: r.ok, spec: r.spec, problems: r.problems.map(plain) };
}

/** A cleanSpec problem in plain words for a person (rule ids stay, as the person's file names them). */
function plain(p) {
  const m = /^([a-z0-9.]+): (.*)$/.exec(p);
  if (!m) return p;
  for (const [from, to] of [['notrule', 'notrule'], ['notpattern', 'notpattern'], ['nosource', 'nosource'], ['nopage', 'nopage']]) if (p === msg('dome.lib.spec.p.' + from, { rule: m[1] })) return msg('dome.lib.spec.own.' + to, { rule: m[1] });
  return p;
}

/** The file text of an own spec (stable key order, readable). */
export function toFile(raw) {
  const o = { ...clone(raw), format: SPEC_FORMAT, version: 1, origin: OWN_ORIGIN };
  return JSON.stringify(o, null, 1) + '\n';
}

/**
 * Read a spec file. A file of our own format with origin 'yours' loads as it is; a pack file from a shipped add-on (origin absent) loads as a STARTING POINT: it
 * becomes an own spec (a new id, origin 'yours') whose lines keep their own sources' labels. Anything else is refused with a plain reason.
 * → { ok, raw, problems, from? } or { ok: false, reason }.
 */
export function fromFile(src, taken = []) {
  if (typeof src !== 'string') return { ok: false, reason: msg('dome.lib.spec.file.none') };
  if (src.length > MAX_FILE_BYTES) return { ok: false, reason: msg('dome.lib.spec.file.big', { kb: Math.round(MAX_FILE_BYTES / 1000) }) };
  let j;
  try { j = JSON.parse(src); } catch { return { ok: false, reason: msg('dome.lib.spec.file.json') }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, reason: msg('dome.lib.spec.file.object') };
  if (j.format !== SPEC_FORMAT) return { ok: false, reason: msg('dome.lib.spec.file.format', { format: SPEC_FORMAT }) };
  if (Number(j.version) !== 1) return { ok: false, reason: msg('dome.lib.spec.file.version', { version: String(j.version) }) };
  if (!j.values || typeof j.values !== 'object') return { ok: false, reason: msg('dome.lib.spec.file.values') };
  const shipped = j.origin !== OWN_ORIGIN;
  const raw = clone(j);
  raw.name = text(j.name, 120) || (shipped ? msg('dome.lib.spec.copy') : msg('dome.lib.spec.mine'));
  if (shipped) { raw.from = String(j.id || ''); raw.name = msg('dome.lib.spec.copyof', { name: raw.name }); raw.origin = OWN_ORIGIN; delete raw.counts; }
  raw.id = shipped || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(String(j.id || '')) ? newId(raw.name, taken) : String(j.id);
  if (!shipped && taken.includes(raw.id)) raw.id = newId(raw.name, taken);
  const c = cleanOwn(raw);
  if (!c.ok) return { ok: false, reason: c.problems[0] || msg('dome.lib.spec.file.unusable') };
  // a line in a file marked yours that claims to be read in a standard has no page to show: it is taken as the person's own
  const known = new Set([...(raw.standards || []), ...(raw.standards_more || [])].map((s) => s && s.key));
  if (!shipped) for (const group of ['values', 'more']) for (const v of Object.values(raw[group] || {})) if (v && v.read !== OWN_READ && v.read !== 'none' && (!/^https:\/\//.test(String(v.url || '')) || !known.has(v.standard))) { v.read = OWN_READ; v.url = ''; }
  const again = cleanOwn(raw);
  return { ok: true, raw, problems: again.problems, from: raw.from || '' };
}

// ---------------------------------------------------------------------------------------------------------------- the registry spec.js registeredSpecs() reads
const say = () => { const g = globalThis; try { if (typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') g.dispatchEvent(new g.Event(SPEC_EVENT)); } catch { /* no page */ } };
export const listOwn = () => (globalThis[OWN] || []).slice();
export function addOwn(raw) {
  const list = (globalThis[OWN] ||= []);
  const at = list.findIndex((r) => r && r.id === raw.id);
  if (at >= 0) list[at] = raw; else list.push(raw);
  say();
  return raw.id;
}
/** Replace an own spec with its edited copy (a new object: spec.js cleans each object once). */
export const updateOwn = (raw) => addOwn(raw);
export function removeOwn(id) {
  const list = (globalThis[OWN] ||= []);
  const at = list.findIndex((r) => r && r.id === id);
  if (at >= 0) list.splice(at, 1);
  say();
  return at >= 0;
}
export { strengthOf };
