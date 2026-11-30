/* SPDX-License-Identifier: Apache-2.0 */
import { problem, method, msg } from './common.js';

/**
 * tara.js — a threat analysis and risk assessment kept in the structure of ISO/SAE 21434 (0.12 EC.22).
 *
 * The structure (what the parts are called and how they hang together) follows the public descriptions of ISO/SAE 21434:2021 clause 15, read in
 *   Abouelnaga & Jakobs, "Security Risk Analysis Methodologies for Automotive Systems", arXiv:2307.02261 (2023), § 2, and
 *   Dantas, Nigam & Ruess, "Security Engineering for ISO 21434", arXiv:2012.15080 (2020; it describes a draft of the standard):
 * assets with their cybersecurity properties → damage scenarios, each with an impact rating per impact category → threat scenarios → attack
 * paths, each with an attack feasibility rating → a risk value from the impact and the feasibility → a risk treatment decision (avoid, reduce,
 * share, retain) → cybersecurity goals for risks that are reduced, claims for risks that are shared or retained.
 * The sub-clause numbers (15.3 to 15.9) and the place of goals and claims (clause 9.4) were read in Costantino, De Vincenzi & Matteucci (CNR-IIT),
 * "In-depth exploration on ISO/SAE 21434 and its correlations with existing standards"; goals for reduced risks and claims for shared or retained
 * ones in Lautenbach, Almgren & Olovsson, "Proposing HEAVENS 2.0" (ACM CSCS 2021); the four treatment options in Jakobs et al., FedCSIS 2022.
 * THE STANDARD ITSELF WAS NOT READ (only its free preview: introduction and definitions). TARA_STEPS says `checked: false` for that reason.
 *
 * No table of the standard is in here. The scales (impact categories and levels, feasibility levels, the matrix that turns the two into a risk
 * value) are DATA OF THE PROJECT, edited by the person: starterScales() gives a neutral four-by-four to start from whose risk values are a
 * plain formula of ours (labelled as such), not the standard's matrix.
 */
export const TREATMENTS = ['avoid', 'reduce', 'share', 'retain'];
/** The steps, in order, with the sub-clause each is said to be in. Not checked against the standard (see the header). */
export const TARA_STEPS = [
  { id: 'assets', clause: '15.3', checked: false }, { id: 'threats', clause: '15.4', checked: false }, { id: 'impact', clause: '15.5', checked: false },
  { id: 'paths', clause: '15.6', checked: false }, { id: 'feasibility', clause: '15.7', checked: false }, { id: 'risk', clause: '15.8', checked: false }, { id: 'treatment', clause: '15.9', checked: false },
];
export const TARA_LIMITS = { levels: 10, categories: 12, rows: 5000, text: 2000, id: 64 };

/**
 * A starting set of scales for a new project. The level and category names are the common ones in the public descriptions above; the risk
 * values are OUR starting formula, value = clamp(impact + feasibility − 1, 1 … 5) with both counted from 0: replace them with your own.
 */
export function starterScales() {
  const impact = ['Negligible', 'Moderate', 'Major', 'Severe'], feasibility = ['Very low', 'Low', 'Medium', 'High'];   // i18n-ignore: starting scale names, stored in the person's file when a project is made (stored data)
  return { categories: ['Safety', 'Financial', 'Operational', 'Privacy'], impact, feasibility,
    matrix: impact.map((_, i) => feasibility.map((__, f) => Math.min(5, Math.max(1, i + f - 1)))), starter: true };
}

const str = (v, n = TARA_LIMITS.text) => String(v ?? '').slice(0, n);
/** Problems with the scales themselves (empty when usable). */
export function checkScales(s) {
  const out = [];
  if (!s || !Array.isArray(s.impact) || !Array.isArray(s.feasibility) || s.impact.length < 2 || s.feasibility.length < 2) return [problem('tara-scales', 'error', msg('ccrisk.tara.scales'), [])];
  if (s.impact.length > TARA_LIMITS.levels || s.feasibility.length > TARA_LIMITS.levels) out.push(problem('tara-scales', 'error', msg('ccrisk.tara.levels', { max: TARA_LIMITS.levels }), []));
  if (!Array.isArray(s.categories) || !s.categories.length) out.push(problem('tara-categories', 'error', msg('ccrisk.tara.categories'), []));
  if (!Array.isArray(s.matrix) || s.matrix.length !== s.impact.length || s.matrix.some((r) => !Array.isArray(r) || r.length !== s.feasibility.length)) out.push(problem('tara-matrix', 'error', msg('ccrisk.tara.matrix', { rows: s.impact.length, cols: s.feasibility.length }), []));
  else {
    for (const [i, r] of s.matrix.entries()) for (const [f, v] of r.entries()) if (!Number.isFinite(v)) out.push(problem('tara-matrix-value', 'error', msg('ccrisk.tara.value', { impact: s.impact[i], feasibility: s.feasibility[f] }), []));
    // a matrix where the risk falls as the impact or the feasibility rises is their policy, but worth a word
    if (!out.length) for (let i = 0; i < s.impact.length; i++) for (let f = 0; f < s.feasibility.length; f++) {
      if (i + 1 < s.impact.length && s.matrix[i + 1][f] < s.matrix[i][f]) out.push(problem('tara-matrix-order', 'warning', msg('ccrisk.tara.order', { from: s.impact[i], to: s.impact[i + 1], at: s.feasibility[f] }), []));
      if (f + 1 < s.feasibility.length && s.matrix[i][f + 1] < s.matrix[i][f]) out.push(problem('tara-matrix-order', 'warning', msg('ccrisk.tara.order', { from: s.feasibility[f], to: s.feasibility[f + 1], at: s.impact[i] }), []));
    }
  }
  return out;
}

export const M_TARA = method({ key: 'ccrisk.tara.m.name' }, { key: 'ccrisk.tara.m.ref' },
  [{ key: 'ccrisk.tara.m.l1' }, { key: 'ccrisk.tara.m.l2' }, { key: 'ccrisk.tara.m.l3' }]);

/**
 * Evaluate a TARA. tara = { scales, assets: [{ id, name, properties }], damages: [{ id, text, asset, impacts: { <category>: level index } }],
 *   threats: [{ id, text, damage, treatment, goal, claim }], paths: [{ id, threat, text, feasibility (level index) }] }
 * opts: { treatFrom (risk value from which a treatment decision is expected; default: every value) }
 * → { ok, threats: [{ …, impact (index), impactCategory, feasibility (index), risk, paths }], damages: [{ …, impact, byCategory }], counts: { risk value: n },
 *     byTreatment, goals: [{ threat, text }], claims: [{ threat, text }], problems, method, steps }
 */
export function tara(t, opts = {}) {
  const s = t?.scales, probs = checkScales(s);
  if (probs.some((p) => p.severity === 'error')) return { ok: false, threats: [], damages: [], counts: {}, problems: probs, method: M_TARA, steps: TARA_STEPS };
  const list = (a) => (Array.isArray(a) ? a.slice(0, TARA_LIMITS.rows) : []), ids = (rows, what /* asset | damage | threat */) => { const m = new Map(); for (const r of rows) { const id = str(r?.id, TARA_LIMITS.id).trim(); if (!id) { probs.push(problem('tara-no-id', 'error', msg('ccrisk.tara.noid.' + what), [])); continue; } if (m.has(id)) probs.push(problem('tara-duplicate', 'error', msg('ccrisk.tara.dup.' + what, { id }), [{ id }])); m.set(id, r); } return m; };
  const assets = ids(list(t.assets), 'asset'), damagesIn = ids(list(t.damages), 'damage'), threatsIn = ids(list(t.threats), 'threat');
  const lvl = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : null);
  const damages = new Map();
  for (const [id, d] of damagesIn) {
    const byCategory = {}; let impact = null, cat = null;
    for (const c of s.categories) { const v = lvl(d.impacts?.[c], s.impact.length); if (v !== null) { byCategory[c] = v; if (impact === null || v > impact) { impact = v; cat = c; } } }
    if (impact === null) probs.push(problem('tara-no-impact', 'warning', msg('ccrisk.tara.noimpact', { id }), [{ id }]));
    if (!d.asset) probs.push(problem('tara-no-asset', 'warning', msg('ccrisk.tara.noasset', { id }), [{ id }]));
    else if (!assets.has(String(d.asset))) probs.push(problem('tara-asset-missing', 'error', msg('ccrisk.tara.assetmissing', { id, asset: str(d.asset, 64) }), [{ id }]));
    damages.set(id, { ...d, id, impact, impactCategory: cat, byCategory });
  }
  const pathsOf = new Map();
  for (const p of list(t.paths)) {
    const th = String(p?.threat ?? '');
    if (!threatsIn.has(th)) { probs.push(problem('tara-path-orphan', 'error', msg('ccrisk.tara.orphan', { path: str(p?.id, 64) || msg('ccrisk.tara.noid'), threat: str(th, 64) }), [{ id: str(p?.id, 64) }])); continue; }
    const f = lvl(p.feasibility, s.feasibility.length);
    if (f === null) probs.push(problem('tara-no-feasibility', 'warning', msg('ccrisk.tara.nofeas', { path: str(p.id, 64) || msg('ccrisk.tara.noid') }), [{ id: str(p.id, 64) }]));
    (pathsOf.get(th) || pathsOf.set(th, []).get(th)).push({ ...p, feasibility: f });
  }
  const from = Number.isFinite(opts.treatFrom) ? opts.treatFrom : -Infinity, threats = [], counts = {}, byTreatment = {}, goals = [], claims = [], usedAssets = new Set(), usedDamages = new Set();
  for (const [id, th] of threatsIn) {
    const about = [{ id }], d = damages.get(String(th.damage ?? ''));
    if (!th.damage) probs.push(problem('tara-no-damage', 'warning', msg('ccrisk.tara.nodamage', { id }), about));
    else if (!d) probs.push(problem('tara-damage-missing', 'error', msg('ccrisk.tara.damagemissing', { id, damage: str(th.damage, 64) }), about));
    if (d) { usedDamages.add(d.id); if (d.asset) usedAssets.add(String(d.asset)); }
    const paths = pathsOf.get(id) || [], rated = paths.filter((p) => p.feasibility !== null);
    if (!paths.length) probs.push(problem('tara-no-path', 'warning', msg('ccrisk.tara.nopath', { id }), about));
    const feasibility = rated.length ? Math.max(...rated.map((p) => p.feasibility)) : null, impact = d ? d.impact : null;
    const risk = impact !== null && feasibility !== null ? s.matrix[impact][feasibility] : null;
    const treatment = TREATMENTS.includes(th.treatment) ? th.treatment : '';
    if (risk !== null) {
      counts[risk] = (counts[risk] || 0) + 1;
      if (!treatment && risk >= from) probs.push(problem('tara-no-treatment', 'warning', msg('ccrisk.tara.notreatment', { id, risk }), about, { found: risk }));
    }
    if (treatment) byTreatment[treatment] = (byTreatment[treatment] || 0) + 1;
    const goal = str(th.goal).trim(), claim = str(th.claim).trim();
    if (treatment === 'reduce') { if (goal) goals.push({ threat: id, text: goal }); else probs.push(problem('tara-no-goal', 'warning', msg('ccrisk.tara.nogoal', { id }), about)); }
    if (treatment === 'share' || treatment === 'retain') { if (claim) claims.push({ threat: id, text: claim }); else probs.push(problem('tara-no-claim', 'warning', msg(treatment === 'share' ? 'ccrisk.tara.noclaim.share' : 'ccrisk.tara.noclaim.retain', { id }), about)); }
    threats.push({ ...th, id, treatment, impact, impactCategory: d ? d.impactCategory : null, feasibility, risk, paths });
  }
  for (const id of damages.keys()) if (!usedDamages.has(id)) probs.push(problem('tara-damage-unused', 'info', msg('ccrisk.tara.damageunused', { id }), [{ id }]));
  for (const id of assets.keys()) if (![...damages.values()].some((d) => String(d.asset) === id)) probs.push(problem('tara-asset-unused', 'info', msg('ccrisk.tara.assetunused', { id }), [{ id }]));
  threats.sort((a, b) => (b.risk ?? -Infinity) - (a.risk ?? -Infinity) || (a.id < b.id ? -1 : 1));
  return { ok: !probs.some((p) => p.severity === 'error'), threats, damages: [...damages.values()], counts, byTreatment, goals, claims, problems: probs, method: M_TARA, steps: TARA_STEPS };
}
