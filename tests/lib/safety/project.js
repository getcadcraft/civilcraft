/* SPDX-License-Identifier: Apache-2.0 */
/**
 * project.js — the safety file of a project (0.12 EC.22): one plain object the host keeps in the file it saves. DOM-free.
 *
 *   { format: 'cadcraft-safety', version: 1, name,
 *     spec:   a cadcraft-trace document (lib/trace model.js): requirements, designs, implementations, tests, links, results
 *     fmea:   { rpnLimit, severityLimit, rows: [{ id, item, mode, effect, cause, control, S, O, D, action }] }            (lib/risk fmea.js)
 *     trees:  [{ id, name, nodes: [{ id, parent, type: 'or' | 'and' | 'koon' | 'event', k, event, text }],
 *                events: [{ id, text, p, lambda, t, tau }] }]                                                             (lib/risk logic.js)
 *     fmeda:  { unit, lifetime, proofTest, mttr, targets: { spfm, lfm, pmhf, sff, pfd }, rows: [...] }                    (lib/risk fmeda.js)
 *     parts:  { unit, mission, rows: [{ ref, part, qty, rate, unit, duty, group }] }                                      (lib/risk rollup.js)
 *     tara:   { scales, treatFrom, assets, damages, threats, paths }                                                      (lib/risk tara.js)
 *     packs:  { adopted: [pack id], marks: { 'pack/item': { state, note, by, at } } }                                       (packs.js, EC.22.2)
 *     reviews: [review]   file-based review records (review.js, EC.22.2)
 *     zones:  { zones, assets, conduits }   industrial security (zones.js, EC.22.2)
 *     mil217: { env, rows: [{ ref, cls, qty, quality, rate, piQ }] }   MIL-HDBK-217F parts count (lib/risk mil217.js, EC.22.2)
 *     history:   [entry]      hash-chained (lib/trace audit.js)
 *     baselines: [baseline] }
 *
 * A file's copy is untrusted: cleanProject() bounds every list and text and drops what it does not know. The history is the one thing kept
 * exactly as written (cleaning it would hide an edit); verifyHistory() says whether its chain still holds.
 */
import { Spec, clean as cleanText, readHistory, appendEntry, verifyHistory, makeBaseline, compareBaselines, baselineIntact, digest } from '../trace/index.js';
import { starterScales, TREATMENTS, RATE_UNITS, TARA_LIMITS, ENV_IDS, classById, qualityLevels } from '../risk/index.js';
import { PACKS, STATES } from './packs.js';
import { cleanReviews } from './review.js';
import { msg } from './messages.js';
import { emptyZones, cleanZones } from './zones.js';

export const FORMAT = 'cadcraft-safety', VERSION = 1;
export const LIMITS = { rows: 5000, trees: 50, nodes: 2000, events: 2000, baselines: 500, text: 2000, id: 64, name: 200, bytes: 4_000_000 };
export const GATES = ['or', 'and', 'koon', 'event'];
const ID = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
const txt = (v, n = LIMITS.text) => cleanText(v, n);
const idOf = (v) => { const s = txt(v, LIMITS.id).trim().replace(/\s+/g, '-'); return ID.test(s) ? s : ''; };
const num = (v, lo = -Infinity, hi = Infinity) => { if (v === '' || v === null || v === undefined) return null; const x = typeof v === 'number' ? v : Number(String(v).replace(',', '.')); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
const int = (v, lo, hi) => { const x = num(v, lo, hi); return x !== null && Number.isInteger(x) ? x : null; };
const list = (a, n = LIMITS.rows) => (Array.isArray(a) ? a.slice(0, n).filter((x) => x && typeof x === 'object') : []);
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'yes';

export function emptyProject(name = '') {
  return { format: FORMAT, version: VERSION, name: txt(name, LIMITS.name), spec: new Spec(name).toJSON(), fmea: { rpnLimit: null, severityLimit: 9, rows: [] }, trees: [],
    fmeda: { unit: 'fit', lifetime: null, proofTest: null, mttr: null, targets: { spfm: null, lfm: null, pmhf: null, sff: null, pfd: null }, rows: [] },
    parts: { unit: 'fit', mission: null, rows: [] }, tara: { scales: starterScales(), treatFrom: null, assets: [], damages: [], threats: [], paths: [] }, history: [], baselines: [],
    packs: { adopted: [], marks: {} }, reviews: [], zones: emptyZones(), mil217: { env: 'GB', rows: [] } };
}

const cleanFmeaRow = (r) => ({ id: idOf(r.id), item: txt(r.item, 200), mode: txt(r.mode, 300), effect: txt(r.effect, 300), cause: txt(r.cause, 300), control: txt(r.control, 300), S: int(r.S, 1, 10), O: int(r.O, 1, 10), D: int(r.D, 1, 10), action: txt(r.action, 300) });
const cleanFmedaRow = (r) => ({ id: idOf(r.id), part: txt(r.part, 200), rate: num(r.rate, 0), mode: txt(r.mode, 200), share: num(r.share, 0, 100), safety: r.safety === undefined ? true : bool(r.safety), violates: bool(r.violates), dcResidual: num(r.dcResidual, 0, 100), multipoint: bool(r.multipoint), dcLatent: num(r.dcLatent, 0, 100) });
const cleanPart = (r) => ({ ref: txt(r.ref, 80).trim(), part: txt(r.part, 200), qty: int(r.qty, 1, 1e9) ?? 1, rate: num(r.rate, 0), unit: RATE_UNITS.includes(r.unit) ? r.unit : '', duty: num(r.duty, 0, 1) ?? 1, group: txt(r.group, 80) });
function cleanTree(t) {
  const nodes = [], seen = new Set();
  for (const n of list(t.nodes, LIMITS.nodes)) { const id = idOf(n.id); if (!id || seen.has(id)) continue; seen.add(id); const type = GATES.includes(n.type) ? n.type : 'event'; nodes.push({ id, parent: idOf(n.parent) || null, type, k: type === 'koon' ? int(n.k, 1, 1000) ?? 1 : null, event: type === 'event' ? idOf(n.event) : '', text: txt(n.text, 300) }); }
  const events = [], es = new Set();
  for (const e of list(t.events, LIMITS.events)) { const id = idOf(e.id); if (!id || es.has(id)) continue; es.add(id); events.push({ id, text: txt(e.text, 300), p: num(e.p, 0, 1), lambda: num(e.lambda, 0), t: num(e.t, 0), tau: num(e.tau, 0) }); }
  return { id: idOf(t.id), name: txt(t.name, LIMITS.name), nodes, events };
}
function cleanScales(s) {
  const d = starterScales();
  if (!s || typeof s !== 'object') return d;
  const names = (a, min, max) => (Array.isArray(a) ? a.slice(0, max).map((x) => txt(x, 60).trim()).filter(Boolean) : []).filter((x, i, all) => all.indexOf(x) === i);
  const impact = names(s.impact, 2, TARA_LIMITS.levels), feasibility = names(s.feasibility, 2, TARA_LIMITS.levels), categories = names(s.categories, 1, TARA_LIMITS.categories);
  if (impact.length < 2 || feasibility.length < 2 || !categories.length) return d;
  const matrix = impact.map((_, i) => feasibility.map((__, f) => num(s.matrix?.[i]?.[f], -1e6, 1e6) ?? 0));
  return { categories, impact, feasibility, matrix, starter: s.starter === true };
}
function cleanTara(t) {
  t = t && typeof t === 'object' ? t : {};
  const scales = cleanScales(t.scales);
  return { scales, treatFrom: num(t.treatFrom),
    assets: list(t.assets).map((a) => ({ id: idOf(a.id), name: txt(a.name, 200), properties: txt(a.properties, 200) })).filter((a) => a.id),
    damages: list(t.damages).map((d) => { const impacts = {}; for (const c of scales.categories) { const v = int(d.impacts?.[c], 0, scales.impact.length - 1); if (v !== null) impacts[c] = v; } return { id: idOf(d.id), text: txt(d.text), asset: idOf(d.asset), impacts }; }).filter((d) => d.id),
    threats: list(t.threats).map((x) => ({ id: idOf(x.id), text: txt(x.text), damage: idOf(x.damage), treatment: TREATMENTS.includes(x.treatment) ? x.treatment : '', goal: txt(x.goal, 600), claim: txt(x.claim, 600) })).filter((x) => x.id),
    paths: list(t.paths).map((p) => ({ id: idOf(p.id), threat: idOf(p.threat), text: txt(p.text), feasibility: int(p.feasibility, 0, scales.feasibility.length - 1) })).filter((p) => p.id) };
}

const cleanPacks = (k) => {
  k = k && typeof k === 'object' ? k : {};
  const ids = new Set(PACKS.map((x) => x.id)), items = new Set(PACKS.flatMap((x) => x.items.map((i) => x.id + '/' + i.id)));
  const marks = {};
  for (const [key, m] of Object.entries(k.marks && typeof k.marks === 'object' ? k.marks : {}).slice(0, 2000)) { if (!items.has(key) || !m || typeof m !== 'object' || !STATES.includes(m.state)) continue; marks[key] = { state: m.state, note: txt(m.note, 600), by: txt(m.by, 120), at: txt(m.at, 40) }; }
  return { adopted: (Array.isArray(k.adopted) ? k.adopted : []).filter((x, i, a) => ids.has(x) && a.indexOf(x) === i), marks };
};
const cleanMil = (m) => {
  m = m && typeof m === 'object' ? m : {};
  return { env: ENV_IDS.includes(m.env) ? m.env : 'GB', rows: list(m.rows, 5000).map((r) => { const c = classById(r.cls) ? r.cls : ''; const q = txt(r.quality, 12).trim(); return { ref: txt(r.ref, 80).trim(), cls: c, qty: int(r.qty, 1, 1e9) ?? 1, quality: c && qualityLevels(classById(c)).includes(q) ? q : '', rate: num(r.rate, 0), piQ: num(r.piQ, 0) }; }) };
};

/** An untrusted object (a file's copy, a pasted file) as a clean project. → { project, problems: [text] } */
export function cleanProject(raw) {
  const problems = [];
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) { return { project: emptyProject(), problems: raw ? [msg('safety.file.notsafety')] : [] }; }
  if (!(raw.version >= 1 && raw.version <= VERSION)) problems.push(msg('safety.file.newer'));
  const p = emptyProject(raw.name);
  const spec = Spec.fromJSON(raw.spec); p.spec = spec.toJSON(); for (const e of spec.errors.slice(0, 20)) problems.push(e);
  const f = raw.fmea && typeof raw.fmea === 'object' ? raw.fmea : {};
  p.fmea = { rpnLimit: int(f.rpnLimit, 1, 1000), severityLimit: f.severityLimit === null ? null : int(f.severityLimit, 1, 10) ?? 9, rows: list(f.rows).map(cleanFmeaRow).filter((r) => r.id) };
  p.trees = list(raw.trees, LIMITS.trees).map(cleanTree).filter((t) => t.id);
  const d = raw.fmeda && typeof raw.fmeda === 'object' ? raw.fmeda : {}, tg = d.targets && typeof d.targets === 'object' ? d.targets : {};
  p.fmeda = { unit: RATE_UNITS.includes(d.unit) && d.unit !== 'mtbf-h' ? d.unit : 'fit', lifetime: num(d.lifetime, 0), proofTest: num(d.proofTest, 0), mttr: num(d.mttr, 0),
    targets: { spfm: num(tg.spfm, 0, 100), lfm: num(tg.lfm, 0, 100), pmhf: num(tg.pmhf, 0), sff: num(tg.sff, 0, 100), pfd: num(tg.pfd, 0, 1) }, rows: list(d.rows).map(cleanFmedaRow).filter((r) => r.id) };
  const pl = raw.parts && typeof raw.parts === 'object' ? raw.parts : {};
  p.parts = { unit: RATE_UNITS.includes(pl.unit) ? pl.unit : 'fit', mission: num(pl.mission, 0), rows: list(pl.rows, 20000).map(cleanPart) };
  p.tara = cleanTara(raw.tara);
  p.packs = cleanPacks(raw.packs); p.reviews = cleanReviews(raw.reviews); p.zones = cleanZones(raw.zones); p.mil217 = cleanMil(raw.mil217);
  p.history = readHistory(raw.history);
  p.baselines = list(raw.baselines, LIMITS.baselines).map((b) => ({ id: idOf(b.id), name: txt(b.name, 120), at: txt(b.at, 40), who: txt(b.who, 120), n: int(b.n, 0, 1e9) ?? 0, digest: txt(b.digest, 64),
    items: Object.fromEntries(Object.entries(b.items && typeof b.items === 'object' ? b.items : {}).slice(0, 60000).filter(([k, v]) => k !== '__proto__' && typeof v === 'string').map(([k, v]) => [txt(k, 200), v.slice(0, 64)])) })).filter((b) => b.id);
  return { project: p, problems };
}

/** The project as the text a host keeps (and a person can save as a file). */
export const projectText = (p) => JSON.stringify(p);
export function readProjectText(text) {
  if (typeof text !== 'string' || !text.trim()) return { project: emptyProject(), problems: [] };
  if (text.length > LIMITS.bytes) return { project: emptyProject(), problems: [msg('safety.file.toolarge')] };
  let o; try { o = JSON.parse(text); } catch { return { project: emptyProject(), problems: [msg('safety.file.notjson')] }; }
  return cleanProject(o);
}

/** The fault tree's table of nodes as the nested logic lib/risk solves. → { tree, events, problems: [text], root } */
export function treeLogic(t) {
  const problems = [], kids = new Map(), byId = new Map(t.nodes.map((n) => [n.id, n]));
  const roots = t.nodes.filter((n) => !n.parent || !byId.has(n.parent));
  for (const n of t.nodes) if (n.parent && byId.has(n.parent)) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  if (!roots.length) return { tree: null, events: {}, problems: [t.nodes.length ? msg('safety.treep.notop') : msg('safety.treep.empty')], root: null };
  if (roots.length > 1) problems.push(msg('safety.treep.roots', { ids: roots.map((r) => r.id).join(', '), id: roots[0].id }));
  const used = new Set(), walking = new Set();
  const build = (n) => {
    if (walking.has(n.id)) { problems.push(msg('safety.treep.loop', { id: n.id })); return { event: '' }; }
    if (n.type === 'event') { used.add(n.event); if (!n.event) problems.push(msg('safety.treep.noevent', { id: n.id })); if ((kids.get(n.id) || []).length) problems.push(msg('safety.treep.under', { id: n.id })); return { event: n.event }; }
    walking.add(n.id);
    const c = (kids.get(n.id) || []).map(build);
    walking.delete(n.id);
    return n.type === 'and' ? { and: c } : n.type === 'or' ? { or: c } : { koon: c, k: n.k };
  };
  const tree = build(roots[0]), events = {};
  for (const e of t.events) {
    if (!used.has(e.id)) continue;
    if (e.p !== null) events[e.id] = { p: e.p };
    else if (e.lambda !== null && e.t !== null) events[e.id] = { lambda: e.lambda, t: e.t };
    else if (e.lambda !== null && e.tau !== null) events[e.id] = { lambda: e.lambda, tau: e.tau };
  }
  return { tree, events, problems, root: roots[0].id };
}

/** Every named thing of the project with its content, for a baseline: { 'req:R-1': {...}, 'fmea:F-1': {...}, 'tree:T1': {...}, … }. */
export function baselineItems(p) {
  const out = {};
  for (const i of p.spec.items || []) out['item:' + i.id] = i;
  out['links'] = [...(p.spec.links || [])].map((l) => l.from + '|' + l.type + '|' + l.to).sort();
  out['results'] = p.spec.results || [];
  for (const r of p.fmea.rows) out['fmea:' + r.id] = r;
  out['fmea-settings'] = { rpnLimit: p.fmea.rpnLimit, severityLimit: p.fmea.severityLimit };
  for (const t of p.trees) out['tree:' + t.id] = t;
  for (const r of p.fmeda.rows) out['fmeda:' + r.id] = r;
  out['fmeda-settings'] = { unit: p.fmeda.unit, lifetime: p.fmeda.lifetime, proofTest: p.fmeda.proofTest, mttr: p.fmeda.mttr, targets: p.fmeda.targets };
  out['parts'] = p.parts;
  out['tara-scales'] = p.tara.scales;
  for (const k of ['assets', 'damages', 'threats', 'paths']) for (const r of p.tara[k]) out['tara-' + k + ':' + r.id] = r;
  if (p.zones.zones.length || p.zones.assets.length || p.zones.conduits.length) out['zones'] = p.zones;
  if (p.mil217.rows.length) out['mil217'] = p.mil217;
  if (p.packs.adopted.length || Object.keys(p.packs.marks).length) out['packs'] = p.packs;
  return out;
}
export const currentDigests = (p) => { const it = baselineItems(p), out = {}; for (const k of Object.keys(it)) out[k] = digest(it[k]); return out; };

/** Record one change in the history. Returns the entry. */
export const record = (p, who, what, detail = '', at = null) => appendEntry(p.history, { who, what, detail, at });
/** Take a baseline: one history entry, then the baseline that names it. → the baseline, or null (a name is needed and must be new). */
export function takeBaseline(p, who, name, at = null) {
  const nm = txt(name, 120).trim(); if (!nm || p.baselines.length >= LIMITS.baselines) return null;
  let id = 'B' + (p.baselines.length + 1); while (p.baselines.some((b) => b.id === id)) id += 'x';
  const b = makeBaseline(baselineItems(p), { id, name: nm, who, at });
  const e = record(p, who, 'baseline', nm + ' (' + b.digest.slice(0, 12) + ')', at);
  b.n = e ? e.n : 0; p.baselines.push(b); return b;
}
/** What changed since a baseline (or between two). → { added, removed, changed, same, intact } */
export function sinceBaseline(p, id, otherId = null) {
  const a = p.baselines.find((b) => b.id === id); if (!a) return null;
  const other = otherId ? p.baselines.find((b) => b.id === otherId) : null;
  return { ...compareBaselines(a.items, other ? other.items : currentDigests(p)), intact: baselineIntact(a) && (!other || baselineIntact(other)) };
}
export const historyState = (p) => verifyHistory(p.history);

/** The next free id with a prefix: R-1, R-2 … */
export function nextId(existing, prefix) {
  // one more than the highest number already used with this prefix (D-1, D-2 give D-3 whatever else the file holds), and never an id in use
  const have = new Set(existing); let n = 1;
  for (const id of have) { const m = typeof id === 'string' && id.startsWith(prefix) ? /^\d+$/.exec(id.slice(prefix.length)) : null; if (m && +m[0] >= n) n = +m[0] + 1; }
  while (have.has(prefix + n)) n++;
  return prefix + n;
}
