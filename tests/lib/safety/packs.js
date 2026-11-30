/* SPDX-License-Identifier: Apache-2.0 */
/**
 * packs.js — process packs as content (0.12 EC.22.2): the work products and checklists of three development processes, written in our own
 * words, each item tied (where it can be) to something the safety file itself can show.
 *
 *   automotive   functional safety and cybersecurity of road-vehicle electronics: the work products an ISO 26262 / ISO/SAE 21434 style process
 *                asks for, as a V from concept to confirmation.
 *   airborne-sw  airborne software: the plans, requirement levels, verification and configuration work of a DO-178C style process.
 *   airborne-hw  airborne electronic hardware: the plans, requirement capture, design, validation and verification of a DO-254 style process.
 *
 * WHAT THIS IS NOT. We do not hold ISO 26262, ISO/SAE 21434, DO-178C or DO-254 (nor ASPICE, ARP4754A, ARP4761). The packs name the standards
 * only to say what a process of that kind covers; every title and sentence is ours, and no clause number, objective table, integrity-level
 * table or independence rule of any of them is reproduced. Every pack is marked "not checked against the standard". A pack does not make a
 * project compliant and does not replace the standard's own text: a person who holds the standard compares the item list with it (EC.22-HAND).
 *
 * An item is { id, phase, title, text, evidence? } where evidence is the id of a check run on the safety file (EVIDENCE below). A person marks
 * every item open, done or not applicable, with a note; the mark is theirs. The evidence check only says whether the safety file holds the
 * thing the item names ("met", "not met"); "met" is never a mark of "done".
 */
import { veeCoverage, Spec } from '../trace/index.js';
import { msg } from './messages.js';

export const PACK_NOTE = 'Our own words. The standards named are not held and not reproduced: not checked against the standard.';
export const STATES = ['open', 'done', 'na'];

// title and text are read from the language table when asked for (not when the module loads), so they follow the page's language
const I = (id, phase, evidence = '') => ({ id, phase, get title() { return msg('safety.pack.item.' + id.toLowerCase() + '.title'); }, get text() { return msg('safety.pack.item.' + id.toLowerCase() + '.text'); }, evidence });

export const PACKS = [
  { id: 'automotive', get name() { return msg('safety.pack.automotive.name'); }, get basis() { return msg('safety.pack.automotive.basis'); },
    phases: ['concept', 'system', 'hardware', 'software', 'verification', 'confirmation', 'security'],
    items: [
      I('A-1', 'concept'),
      I('A-2', 'concept', 'hazards'),
      I('A-3', 'concept', 'requirements'),
      I('A-4', 'concept'),
      I('A-5', 'system', 'req-design'),
      I('A-6', 'system', 'designs'),
      I('A-7', 'system', 'fmea'),
      I('A-8', 'system'),
      I('A-9', 'hardware'),
      I('A-10', 'hardware', 'rates'),
      I('A-11', 'hardware', 'fmeda'),
      I('A-12', 'software', 'implementations'),
      I('A-13', 'software', 'req-impl'),
      I('A-14', 'verification', 'req-test'),
      I('A-15', 'verification', 'results'),
      I('A-16', 'confirmation', 'reviews'),
      I('A-17', 'confirmation', 'baselines'),
      I('A-18', 'confirmation'),
      I('A-19', 'security', 'tara-assets'),
      I('A-20', 'security', 'tara-threats'),
      I('A-21', 'security', 'tara-treated'),
      I('A-22', 'security', 'zones'),
    ] },
  { id: 'airborne-sw', get name() { return msg('safety.pack.airborne-sw.name'); }, get basis() { return msg('safety.pack.airborne-sw.basis'); },
    phases: ['planning', 'requirements', 'design', 'code', 'verification', 'configuration', 'assurance'],
    items: [
      I('S-1', 'planning'),
      I('S-2', 'planning'),
      I('S-3', 'planning'),
      I('S-4', 'planning'),
      I('S-5', 'planning'),
      I('S-6', 'requirements', 'requirements'),
      I('S-7', 'requirements', 'req-design'),
      I('S-8', 'requirements', 'orphans'),
      I('S-9', 'design', 'designs'),
      I('S-10', 'design', 'implementations'),
      I('S-11', 'code', 'req-impl'),
      I('S-12', 'code'),
      I('S-13', 'verification', 'reviews'),
      I('S-14', 'verification', 'req-test'),
      I('S-15', 'verification', 'results'),
      I('S-16', 'verification'),
      I('S-17', 'verification'),
      I('S-18', 'configuration', 'baselines'),
      I('S-19', 'configuration'),
      I('S-20', 'assurance', 'reviews'),
      I('S-21', 'assurance'),
    ] },
  { id: 'airborne-hw', get name() { return msg('safety.pack.airborne-hw.name'); }, get basis() { return msg('safety.pack.airborne-hw.basis'); },
    phases: ['planning', 'requirements', 'design', 'implementation', 'verification', 'configuration', 'assurance'],
    items: [
      I('H-1', 'planning'),
      I('H-2', 'planning'),
      I('H-3', 'planning'),
      I('H-4', 'requirements', 'requirements'),
      I('H-5', 'requirements', 'orphans'),
      I('H-6', 'requirements', 'reviews'),
      I('H-7', 'design', 'designs'),
      I('H-8', 'design', 'req-impl'),
      I('H-9', 'design', 'fmeda'),
      I('H-10', 'design', 'rates'),
      I('H-11', 'implementation'),
      I('H-12', 'verification', 'req-test'),
      I('H-13', 'verification', 'results'),
      I('H-14', 'verification'),
      I('H-15', 'verification'),
      I('H-16', 'configuration', 'baselines'),
      I('H-17', 'configuration'),
      I('H-18', 'assurance', 'reviews'),
      I('H-19', 'assurance'),
    ] },
];
export const packById = (id) => PACKS.find((p) => p.id === id) || null;

/** Facts the safety file can show about itself (one per evidence id). → { id: { met, text } }. `reviewState` is reviews.js's currentSignoff(). */
export function evidence(p, reviewState = { signed: 0, stale: 0 }) {
  const spec = Spec.fromJSON(p.spec), vee = veeCoverage(spec), items = spec.live();
  const n = vee.requirements, all = (k) => n > 0 && vee.stages[k] && vee.stages[k].n === n;
  const kind = (k) => items.filter((i) => i.kind === k).length;
  const flagged = p.fmea.rows.filter((r) => r.S && r.O && r.D && ((p.fmea.rpnLimit && r.S * r.O * r.D >= p.fmea.rpnLimit) || (p.fmea.severityLimit && r.S >= p.fmea.severityLimit)));
  const open = flagged.filter((r) => !String(r.action || '').trim());
  const rated = p.parts.rows.filter((r) => r.rate !== null && r.rate !== undefined && r.rate !== ''), unrated = p.parts.rows.length - rated.length;
  const t = p.tara, treated = t.threats.filter((x) => x.treatment);
  const zs = p.zones || { zones: [], conduits: [], assets: [] };
  const E = {
    requirements: [n > 0, msg('safety.evid.requirements', { n })],
    hazards: [kind('hazard') > 0, msg('safety.evid.hazards', { n: kind('hazard') })],
    designs: [kind('design') + kind('element') > 0, msg('safety.evid.designs', { n: kind('design') + kind('element') })],
    implementations: [kind('implementation') > 0, msg('safety.evid.implementations', { n: kind('implementation') })],
    'req-design': [all('design'), n ? msg('safety.evid.reqdesign', { done: vee.stages.design.n, n }) : msg('safety.evid.norequirements')],
    'req-impl': [all('implementation'), n ? msg('safety.evid.reqimpl', { done: vee.stages.implementation.n, n }) : msg('safety.evid.norequirements')],
    'req-test': [all('test'), n ? msg('safety.evid.reqtest', { done: vee.stages.test.n, n }) : msg('safety.evid.norequirements')],
    results: [n > 0 && vee.stages.passed.n === n, n ? msg('safety.evid.results', { done: vee.stages.passed.n, n }) : msg('safety.evid.norequirements')],
    orphans: [items.length > 0 && !vee.gaps.some((g) => /orphan/.test(g.code)), msg('safety.evid.orphans', { n: vee.gaps.filter((g) => /orphan/.test(g.code)).length })],
    fmea: [p.fmea.rows.length > 0 && open.length === 0, msg('safety.evid.fmea', { modes: p.fmea.rows.length, open: open.length })],
    fmeda: [p.fmeda.rows.length > 0, msg('safety.evid.fmeda', { n: p.fmeda.rows.length })],
    rates: [p.parts.rows.length > 0 && unrated === 0, msg('safety.evid.rates', { parts: p.parts.rows.length, unrated })],
    reviews: [reviewState.signed > 0, msg('safety.evid.reviews', { n: reviewState.signed, stale: reviewState.stale })],
    baselines: [p.baselines.length > 0, msg('safety.evid.baselines', { n: p.baselines.length })],
    'tara-assets': [t.assets.length > 0 && t.damages.length > 0, msg('safety.evid.taraassets', { assets: t.assets.length, damages: t.damages.length })],
    'tara-threats': [t.threats.length > 0 && t.paths.length > 0, msg('safety.evid.tarathreats', { threats: t.threats.length, paths: t.paths.length })],
    'tara-treated': [t.threats.length > 0 && treated.length === t.threats.length, msg('safety.evid.taratreated', { treated: treated.length, threats: t.threats.length })],
    zones: [zs.zones.length >= 2 && zs.conduits.length >= 1, msg('safety.evid.zones', { zones: zs.zones.length, conduits: zs.conduits.length })],
  };
  return Object.fromEntries(Object.entries(E).map(([k, [met, text]]) => [k, { met: !!met, text }]));
}

/** A pack's state in a project: per item the person's mark and the evidence; totals. */
export function packStatus(p, packId, reviewState) {
  const pack = packById(packId); if (!pack) return null;
  const ev = evidence(p, reviewState), marks = (p.packs && p.packs.marks) || {};
  const items = pack.items.map((it) => { const m = marks[pack.id + '/' + it.id] || null; return { ...it, state: m ? m.state : 'open', note: m ? m.note : '', by: m ? m.by : '', at: m ? m.at : '', evidenceNow: it.evidence ? ev[it.evidence] || null : null }; });
  const done = items.filter((i) => i.state === 'done').length, na = items.filter((i) => i.state === 'na').length;
  const doneNoEvidence = items.filter((i) => i.state === 'done' && i.evidenceNow && !i.evidenceNow.met);
  const metNotDone = items.filter((i) => i.state === 'open' && i.evidenceNow && i.evidenceNow.met);
  return { pack, items, total: items.length, done, na, open: items.length - done - na, share: items.length - na > 0 ? done / (items.length - na) : 0, doneNoEvidence, metNotDone,
    phases: pack.phases.map((ph) => { const xs = items.filter((i) => i.phase === ph); return { phase: ph, total: xs.length, done: xs.filter((i) => i.state === 'done').length, na: xs.filter((i) => i.state === 'na').length }; }) };
}
/** Pack work products and checklist as CSV. */
export function packCsv(st) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [['id', 'phase', 'workproduct', 'mark', 'note', 'by', 'when', 'shows'].map((k) => msg('safety.csv.' + k)).join(',')];
  for (const i of st.items) lines.push([i.id, i.phase, i.title, i.state, i.note, i.by, i.at, i.evidenceNow ? msg(i.evidenceNow.met ? 'safety.packcsv.met' : 'safety.packcsv.notmet', { text: i.evidenceNow.text }) : ''].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
