/* SPDX-License-Identifier: Apache-2.0 */
/**
 * spec.js — dome spec packs (0.11 DOME.4 / DOME.5): the norms of one place as data, carried by a side add-on, never by the generator.
 *
 * Format `cadcraft-dome-spec` v1 (the Pool generator's pack format with this generator's rule ids):
 *   { format, version: 1, id, name, region, researched (date), standards: [{ key, title, edition, publisher, url }],
 *     values: { '<rule id>': { value (number | text | null), unit, standard (a key above), clause, read: 'primary' | 'secondary' | 'none',
 *               url, quote, note, value_us?, unit_us? } }, notes }
 * `read` is the honest part: 'primary' = we read the value in the standard's own text or its publisher's; 'secondary' = in a document that
 * quotes the standard; 'none' = not read, so the value is null and the rule is listed as not covered. A pack never holds a remembered number.
 *
 * cleanSpec(raw) → { ok, spec, problems }. spec.values[rule] gains `number` (the figure the generator can use, in the engine's units: mm, MPa,
 * ratio; null when the value is a sentence, a label or in another unit) and `label` (what to show).
 * check(design, basis, forces, spec) → rows for Problems and the report.
 * A side add-on puts its pack on the page (globalThis.ccDomeSpecs, event 'cc-dome-specs'); registeredSpecs() reads them.
 */
import { GOVERNED, lookup } from './model.js';
import { msg } from './words.js';

export const SPEC_FORMAT = 'cadcraft-dome-spec';
export const SPEC_EVENT = 'cc-dome-specs';
export const READS = ['primary', 'secondary', 'none'];
const RULE_RE = /^[a-z][a-z0-9.]{2,60}$/;
const str = (v, n) => (v === null || v === undefined ? '' : String(v).slice(0, n));
/** The unit each numeric rule must arrive in for the generator to use it (anything else is shown, not used). */
export const RULE_UNITS = {
  'shell.thickness.min': 'mm', 'shell.cover.min': 'mm', 'footing.cover.min.earth': 'mm', 'shell.concrete.strength.min': 'MPa', 'shotcrete.strength.min': 'MPa',
  'shell.rebar.ratio.min': 'ratio', 'shell.rebar.spacing.max': 'mm', 'steel.yield': 'MPa',
  'load.factor.dead.alone': 'factor', 'load.factor.dead': 'factor', 'load.factor.dead.min': 'factor', 'load.factor.snow': 'factor', 'load.factor.snow.accompanying': 'factor',
  'load.factor.wind': 'factor', 'load.factor.seismic': 'factor', 'load.factor.live': 'factor',
  'load.factor.temperature': 'factor', 'load.factor.shrinkage': 'factor',
};
/**
 * 0.12.1 DOME.13: two more rules asked of every pack, beside the 35 and the four MORE_RULES (kept as their own list: the old tests pin MORE_RULES at four). They sit in
 * `more` of a cleaned spec like the others: the factor on temperature and on shrinkage in the shell analysis (lib/dome/fe3). lookup() finds them in `more`.
 */
export const EXTRA_RULES = ['load.factor.temperature', 'load.factor.shrinkage'];
/**
 * "Your own spec" (0.12.1 DOME.6, lib/dome/ownspec.js): a pack a person types or loads from a file, origin 'yours'. Its lines the person typed carry read 'yours' (not read or
 * checked by CadCraft): no page is needed and the standard is the person's own words. A line copied from a shipped pack keeps that pack's own read, standard and page.
 */
/** The 35 rules every shipped pack answers (the same list as tools/dome/make-packs.mjs RULES; a test holds the two equal): "Your own spec" offers each of them. */
export const PACK_RULES = [
  'shell.thickness.min', 'shell.cover.min', 'footing.cover.min.earth', 'shell.concrete.strength.min', 'shell.rebar.ratio.min', 'shell.rebar.spacing.max',
  'shotcrete.strength.min', 'steel.yield', 'shell.rebar.spacing.rule', 'shell.rebar.layers', 'shell.stability', 'shell.analysis', 'shell.tension.rebar',
  'shotcrete.standard', 'shotcrete.testing', 'load.standard', 'foam.fire', 'footing.frost',
  'load.factor.dead.alone', 'load.factor.dead', 'load.factor.dead.min', 'load.factor.snow', 'load.factor.snow.accompanying', 'load.factor.wind', 'load.factor.seismic',
  'load.combinations', 'strength.reduction', 'concrete.modulus', 'wind.dome', 'snow.dome', 'seismic.method', 'shell.buckling.guidance', 'shell.edge.members', 'shell.openings',
  'thermal.barrier.dome',
];
export const OWN_READ = 'yours';
export const OWN_ORIGIN = 'yours';
/**
 * More rules (0.12 DOME.6): asked of every pack beside the 35 in `values` and kept in `more` of a cleaned spec, so the old pack tests that count 35 keep their meaning.
 * Documents only the more-rules cite are listed in the pack's `standards_more` (`standardsMore`), so `standards` stays 'every one is cited by a value'.
 * `load.factor.live` is governed (gammaLive); the three `bars.*` rules are read by the bar layout: a multiple of the bar diameter (unit `x bar diameter`) or the code's sentence.
 * lookup() in model.js finds a rule in `values` or in `more`.
 */
export const MORE_RULES = ['load.factor.live', 'bars.lap.min', 'bars.bend.min', 'bars.hook'];

/** Rules that are sentences a person must read with their engineer or building official: check() lists them as notes when the spec holds them. */
export const READ_RULES = ['shell.stability', 'shell.buckling.guidance', 'foam.fire', 'thermal.barrier.dome', 'wind.dome', 'snow.dome', 'shell.openings'];
/** The short name (a dome.w.* word) of what each load-factor rule multiplies; used to say which factors a pack gives only as a sentence. */
const FACTOR_WORDS = { 'load.factor.dead.alone': 'dome.w.dead', 'load.factor.dead': 'dome.w.dead', 'load.factor.dead.min': 'dome.w.dead', 'load.factor.snow': 'dome.w.snow', 'load.factor.snow.accompanying': 'dome.w.snow', 'load.factor.wind': 'dome.w.wind', 'load.factor.seismic': 'dome.w.seismic', 'load.factor.live': 'dome.w.live' };
/**
 * Why the forces are unfactored while a spec is in force. A pack may give a load factor as a sentence (Sweden's gamma d x 1,5 ... by safety class): read,
 * but not one figure, so the generator cannot use it and every factor stays 1 until a person types the factors. → { key, words }: the lang key of the line
 * ('dome.forces.unfactored' with no spec; '.text' when the pack gives factors as text, `words` = the dome.w.* names of what they multiply; '.spec' when it gives none) and those words.
 */
export function unfactoredWhy(spec) {
  if (!spec) return { key: 'dome.forces.unfactored', words: [] };
  const words = [];
  for (const [rule, w] of Object.entries(FACTOR_WORDS)) {
    const rec = (spec.values && spec.values[rule]) || (spec.more && spec.more[rule]);
    if (rec && rec.read !== 'none' && typeof rec.value === 'string' && !Number.isFinite(rec.number) && !words.includes(w)) words.push(w);
  }
  return { key: words.length ? 'dome.forces.unfactored.text' : 'dome.forces.unfactored.spec', words };
}
const STRENGTH_RULES = new Set(['shell.concrete.strength.min', 'shotcrete.strength.min']);
/**
 * Patterns (0.12 DOME.7): what a code says about the SHAPE of a load on a dome or curved roof (the wind pressure pattern, the uneven snow). They are
 * sentences with their figures, kept in `patterns` beside `values` so a pack still answers exactly the rules it answered before. A pattern names its
 * own `source` (title and edition, as text) instead of a key into `standards`, which lists only what a value cites. check() puts a read
 * one in front of the person as a note; nothing in the analysis uses it (a person types the pattern the forces need).
 */
export const PATTERNS = ['wind.dome.pattern', 'snow.uneven.curved'];

/** A concrete strength from a number or a class label: "C30/37" → 30 (the cylinder strength, MPa); 28 → 28. null when it is neither. */
export function strengthOf(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const m = /^\s*L?C\s*(\d+(?:\.\d+)?)\s*\/\s*\d+/i.exec(String(v ?? ''));
  return m ? Number(m[1]) : null;
}

export function cleanSpec(raw) {
  const problems = [];
  if (!raw || typeof raw !== 'object' || raw.format !== SPEC_FORMAT || Number(raw.version) !== 1) return { ok: false, spec: null, problems: [msg('dome.lib.spec.p.version', { format: SPEC_FORMAT })] };
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(String(raw.id || ''))) return { ok: false, spec: null, problems: [msg('dome.lib.spec.p.noid')] };
  const standards = (Array.isArray(raw.standards) ? raw.standards : []).filter((s) => s && typeof s.key === 'string' && s.key)
    .map((s) => ({ key: str(s.key, 40), title: str(s.title, 300), edition: str(s.edition, 160), publisher: str(s.publisher, 120), url: /^https:\/\//.test(String(s.url || '')) ? str(s.url, 500) : '' }));
  const more_ = (Array.isArray(raw.standards_more) ? raw.standards_more : []).filter((s) => s && typeof s.key === 'string' && s.key)
    .map((s) => ({ key: str(s.key, 40), title: str(s.title, 300), edition: str(s.edition, 160), publisher: str(s.publisher, 120), url: /^https:\/\//.test(String(s.url || '')) ? str(s.url, 500) : '' }));
  const known = new Set([...standards, ...more_].map((s) => s.key));
  const own = raw.origin === OWN_ORIGIN;
  const values = {}, more = {};
  const take = (into, src) => {
    for (const [rule, v] of Object.entries(src && typeof src === 'object' ? src : {})) {
      if (!RULE_RE.test(rule) || !v || typeof v !== 'object') { problems.push(msg('dome.lib.spec.p.notrule', { rule })); continue; }
      const mine = own && v.read === OWN_READ;
      const read = mine || READS.includes(v.read) ? v.read : 'none';
      const has = v.value !== null && v.value !== undefined && v.value !== '' && read !== 'none';
      if (has && !mine && !known.has(v.standard)) { problems.push(msg('dome.lib.spec.p.nostandard', { rule })); continue; }
      if (has && !mine && !/^https:\/\//.test(String(v.url || ''))) { problems.push(msg('dome.lib.spec.p.nopage', { rule })); continue; }
      let number = null;
      if (has) {
        const want = RULE_UNITS[rule];
        if (STRENGTH_RULES.has(rule)) number = v.unit === 'MPa' || /^\s*L?C\s*\d/i.test(String(v.value)) ? strengthOf(v.value) : null;
        else if (want && v.unit === want && typeof v.value === 'number' && Number.isFinite(v.value) && v.value > 0) number = v.value;
        else if (v.unit === 'x bar diameter' /* i18n-ignore: the unit token of a pack line */ && typeof v.value === 'number' && Number.isFinite(v.value) && v.value > 0) number = v.value;
      }
      into[rule] = {
        rule, value: has ? v.value : null, number, unit: str(v.unit, 20), label: has ? str(v.value, 240) + (v.unit && typeof v.value === 'number' ? ' ' + str(v.unit, 20) : '') : '',
        standard: has ? (mine ? str(v.standard, 160) : v.standard) : '', clause: str(v.clause, 160), read: has ? read : 'none', url: has && /^https:\/\//.test(String(v.url || '')) ? str(v.url, 500) : '', quote: str(v.quote, 400), note: str(v.note, 1200),
        us: v.value_us !== undefined && v.value_us !== null ? str(v.value_us, 60) + ' ' + str(v.unit_us, 20) : '',
      };
    }
  };
  take(values, raw.values);
  take(more, raw.more);
  const patterns = {};
  for (const [rule, v] of Object.entries(raw.patterns && typeof raw.patterns === 'object' ? raw.patterns : {})) {
    if (!RULE_RE.test(rule) || !v || typeof v !== 'object') { problems.push(msg('dome.lib.spec.p.notpattern', { rule })); continue; }
    const mine = own && v.read === OWN_READ;
    const read = mine || READS.includes(v.read) ? v.read : 'none';
    const has = typeof v.value === 'string' && v.value !== '' && read !== 'none';
    if (has && !str(v.source, 300)) { problems.push(msg('dome.lib.spec.p.nosource', { rule })); continue; }
    if (has && !mine && !/^https:\/\//.test(String(v.url || ''))) { problems.push(msg('dome.lib.spec.p.nopage', { rule })); continue; }
    patterns[rule] = { rule, value: has ? str(v.value, 2000) : null, standard: '', source: has ? str(v.source, 300) : '', clause: str(v.clause, 160), read: has ? read : 'none', url: has && /^https:\/\//.test(String(v.url || '')) ? str(v.url, 500) : '', quote: str(v.quote, 400), note: str(v.note, 1200) };
    // a pressure table the pattern carries (the wind table of lib/dome/fe3/loads.js, format cadcraft-wind-table): kept only when its numbers are numbers
    if (has && v.table && typeof v.table === 'object') {
      const t = v.table, nums = (a) => Array.isArray(a) && a.length >= 2 && a.length <= 720 && a.every((x) => typeof x === 'number' && Number.isFinite(x));
      const flat = Array.isArray(t.cp) ? (Array.isArray(t.cp[0]) ? t.cp : [t.cp]) : [];
      if (t.format === 'cadcraft-wind-table' && Number(t.version) === 1 && nums(t.angles) && flat.length && flat.every(nums)) patterns[rule].table = JSON.parse(JSON.stringify(t));
      else problems.push(msg('dome.lib.spec.p.pressure', { rule }));
    }
  }
  const spec = { format: SPEC_FORMAT, version: 1, id: String(raw.id), name: str(raw.name, 120) || String(raw.id), region: str(raw.region, 40), researched: str(raw.researched, 20), standards, standardsMore: more_, values, more, patterns, notes: str(raw.notes, 2000), origin: own ? OWN_ORIGIN : 'pack' };
  spec.counts = READS.reduce((o, r) => ({ ...o, [r]: Object.values(values).filter((x) => x.read === r).length }), {});
  if (own) spec.counts[OWN_READ] = Object.values(values).filter((x) => x.read === OWN_READ).length;
  return { ok: true, spec, problems };
}

/** The standard a value cites, in words: "ACI 318-19, Table 20.5.1.3.1". */
export function citation(spec, rec) {
  if (rec && rec.source) return rec.source + (rec.clause ? ', ' + rec.clause : '');
  if (!spec || !rec || !rec.standard) return '';
  const s = spec.standards.find((x) => x.key === rec.standard) || (spec.standardsMore || []).find((x) => x.key === rec.standard);
  return (s ? s.title : rec.standard) + (rec.clause ? ', ' + rec.clause : '');
}

/**
 * Check a design against a spec. → [{ code, severity: 'error' | 'warning' | 'info', key (a lang key), vars, rule, read, cite }].
 * Only rules the pack holds a usable number for are judged; a person's own figure that breaks one is an error. What the generator cannot
 * judge (bar spacing, the steel stress typed for the ring) is a note. Nothing here says a dome complies.
 */
export function check(design, basis, forces, spec) {
  const rows = [];
  if (!spec) return rows;
  const row = (code, severity, key, vars, rec) => rows.push({ code, severity, key, vars, rule: rec ? rec.rule : '', read: rec ? rec.read : '', cite: rec ? citation(spec, rec) : '' });
  for (const [k, g] of Object.entries(GOVERNED)) {
    const rec = lookup(spec, g.rules);
    if (!rec) continue;
    const way = g.check || 'min';
    if (way === 'min' && design[k] < rec.number - 1e-9) row('dome.spec.' + k, 'error', 'dome.issue.below', { what: k, value: design[k], limit: rec.number, unit: g.unit }, rec);
    if (way === 'max' && design[k] > rec.number + 1e-9) row('dome.spec.' + k, 'error', 'dome.issue.above', { what: k, value: design[k], limit: rec.number, unit: g.unit }, rec);
  }
  for (const rule of READ_RULES) { const v = spec.values[rule]; if (v && v.read !== 'none' && typeof v.value === 'string') row('dome.read.' + rule, 'info', 'dome.issue.read', { rule, text: v.value }, v); }
  for (const rule of PATTERNS) { const v = spec.patterns && spec.patterns[rule]; if (v && v.read !== 'none' && v.value) row('dome.read.' + rule, 'info', 'dome.issue.read', { rule, text: v.value }, v); }
  const sp = spec.values['shell.rebar.spacing.max'];
  if (sp && Number.isFinite(sp.number)) {
    if (design.barSpacing > 0) { if (design.barSpacing > sp.number + 1e-9) row('dome.spec.spacing', 'error', 'dome.issue.above', { what: 'barSpacing', value: design.barSpacing, limit: sp.number, unit: 'mm' }, sp); }
    else row('dome.spec.spacing', 'info', 'dome.issue.note', { what: 'rebarSpacing', limit: sp.number, unit: 'mm' }, sp);
  }
  const fy = spec.values['steel.yield'];
  if (fy && Number.isFinite(fy.number) && design.steelStress > fy.number + 1e-9) row('dome.spec.steel', 'error', 'dome.issue.above', { what: 'steelStress', value: design.steelStress, limit: fy.number, unit: 'MPa' }, fy);
  return rows;
}

/**
 * A side add-on hands its pack to the page as it is (it cannot import this file: add-ons do not reach into each other's folders):
 *   (globalThis.ccDomeSpecs ||= []).push(pack); dispatchEvent(new Event('cc-dome-specs'))
 * registerSpec() does the same for tests and scripts. registeredSpecs() cleans what is there (once per pack) and leaves out what is not a pack.
 */
export function registerSpec(raw) {
  const g = globalThis, list = (g.ccDomeSpecs ||= []);
  list.push(raw);
  const say = () => { try { if (typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') g.dispatchEvent(new g.Event(SPEC_EVENT)); } catch { /* no page */ } };
  say();
  return () => { const i = list.indexOf(raw); if (i >= 0) list.splice(i, 1); say(); };
}
const CLEANED = new WeakMap();
export function registeredSpecs() {
  const out = new Map();
  for (const raw of [...(globalThis.ccDomeSpecs || []), ...(globalThis.ccDomeOwnSpecs || [])]) {
    if (!raw || typeof raw !== 'object') continue;
    if (!CLEANED.has(raw)) CLEANED.set(raw, cleanSpec(raw));
    const c = CLEANED.get(raw);
    if (c.ok) out.set(c.spec.id, c.spec);
  }
  return [...out.values()];
}
