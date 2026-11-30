/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rules.js — national rule packs for the low-voltage calculation (0.12 EC.12.2; DOM-free).
 *
 * A pack is data: { format: 'cadcraft-lowvolt-rules', version: 1, id, name, region, sources: [{ key, title, edition, held }], values: [...], notes }
 * where each value is { key, value, unit, standard (a sources key), clause, read: 'none' | 'secondary' | 'standard', where (what it was read in), note }.
 * `key` is a setting of the calculation (REQUIREMENTS / DEFAULT_SETTINGS), or `lightingMaxDropPct` (a drop limit put on circuits whose loads are all
 * lighting and that have no limit of their own). The side add-ons (lowvolt-rules-*) put their packs on globalThis.ccLowvoltRules; a person can also
 * load a pack file of their own. A pack never ships a cable capacity table.
 *
 *   readPack(raw)                → { ok, pack, errors }   unknown keys are kept as notes, not applied; out-of-range values are refused
 *   applyPack(project, pack)     → { project, changes: [{ key, from, to }], circuits: n, unread: n }   applying changes settings only (and the lighting limit)
 *   packFromSettings(project, { id, name, region })   → a pack of the person's current settings (read: 'none'), to share
 */
import { DEFAULT_SETTINGS, REQUIREMENTS, cleanProject } from './model.js';
import { msg } from './words.js';

export const FORMAT = 'cadcraft-lowvolt-rules';
export const READ = ['none', 'secondary', 'standard'];
const RANGE = { cMax: [1, 1.2], cMin: [0.8, 1], maxDropPct: [0.1, 20], tableRefC: [-20, 80], ambientC: [-20, 80], tFinalS: [0.01, 60], tDistS: [0.01, 60], ttFinalS: [0.01, 60], ttDistS: [0.01, 60], finalMaxA: [1, 1000], marginS: [0, 5],
  rcdS: [0.01, 5], loadFactor: [0.5, 2], thdVLimitPct: [0.5, 30], arcDistanceMm: [100, 3000], arcMaxS: [0.05, 10], lightingMaxDropPct: [0.1, 20] };
export const PACK_KEYS = Object.keys(RANGE);

const str = (v, n = 200) => (v === null || v === undefined ? '' : String(v).slice(0, n));

export function readPack(raw) {
  const errors = [];
  let r = raw;
  if (typeof raw === 'string') { try { r = JSON.parse(raw); } catch { return { ok: false, pack: null, errors: [{ key: 'json' }] }; } }
  if (!r || typeof r !== 'object' || r.format !== FORMAT || r.version !== 1) return { ok: false, pack: null, errors: [{ key: 'format' }] };
  const id = str(r.id, 40).replace(/[^a-z0-9-]/gi, '');
  if (!id) errors.push({ key: 'id' });
  const sources = (Array.isArray(r.sources) ? r.sources : []).map((s) => ({ key: str(s && s.key, 40), title: str(s && s.title, 300), edition: str(s && s.edition, 200), held: !!(s && s.held) }));
  const values = [];
  for (const v of Array.isArray(r.values) ? r.values : []) {
    if (!v || typeof v !== 'object') continue;
    const key = str(v.key, 40), value = Number(v.value);
    if (!PACK_KEYS.includes(key)) { errors.push({ key: 'unknown', about: key }); continue; }
    const [lo, hi] = RANGE[key];
    if (!Number.isFinite(value) || value < lo || value > hi) { errors.push({ key: 'range', about: key }); continue; }
    values.push({ key, value, unit: str(v.unit, 10), standard: str(v.standard, 40), clause: str(v.clause, 120), read: READ.includes(v.read) ? v.read : 'none', where: str(v.where, 300), note: str(v.note, 400) });
  }
  if (!values.length) errors.push({ key: 'empty' });
  const bad = errors.filter((e) => e.key === 'json' || e.key === 'format' || e.key === 'id' || e.key === 'empty');
  return { ok: bad.length === 0, pack: bad.length ? null : { id, name: str(r.name, 80) || id, region: str(r.region, 20), sources, values, notes: (Array.isArray(r.notes) ? r.notes : []).map((n) => str(n, 400)).slice(0, 12), researched: str(r.researched, 20) }, errors };
}

export function applyPack(project, pack) {
  const p = cleanProject(project), changes = [];
  let circuits = 0, unread = 0;
  for (const v of pack.values) {
    if (v.read === 'none') unread++;
    if (v.key === 'lightingMaxDropPct') {
      for (const c of p.circuits) if (c.loads.length && c.loads.every((l) => l.kind === 'lighting') && !c.maxDropPct) { c.maxDropPct = v.value; circuits++; }
      changes.push({ key: v.key, from: null, to: v.value });
      continue;
    }
    if (p.settings[v.key] !== v.value) changes.push({ key: v.key, from: p.settings[v.key], to: v.value });
    p.settings[v.key] = v.value;
  }
  return { project: cleanProject(p), changes, circuits, unread };
}

export function packFromSettings(project, { id = 'my-rules', name = 'My rules', region = '' } = {}) {
  const p = cleanProject(project), values = [];
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (PACK_KEYS.includes(k)) values.push({ key: k, value: p.settings[k], unit: REQUIREMENTS[k] ? REQUIREMENTS[k].unit : '', standard: '', clause: '', read: 'none', where: '', note: '' });
  return { format: FORMAT, version: 1, id, name, region, sources: [], values, notes: [msg('lowvolt.lib.rules.fromproject')] };
}
