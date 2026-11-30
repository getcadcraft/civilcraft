/* SPDX-License-Identifier: Apache-2.0 */
/**
 * profiles.js — country profiles and the parameters of the EN 12831-1 calculation (0.12 SU.1979). Host-free.
 *
 * NO national-annex value is shipped. A national annex is part of a standard that is sold, and nobody here has checked a single one against its
 * source. So a country profile today is: the country the designer works under, plus the values THEY typed, kept with the drawing and (if they ask)
 * as "my values for <country>" for the next project. A parameter says where its value comes from:
 *   'supply'    the designer must supply it (national annex); the heating calculation does not run while one of these is empty
 *   'published' a default of the European standard itself that is published openly (a CAD maker's online manual quotes it); shown as the starting
 *               value, to be confirmed against the national annex
 *   'neutral'   a value that switches a correction off (1 for a factor, 0 for an allowance) until the designer types the annex's
 *   'optional'  a group that is only used when every member is filled (the time-constant correction, the fitted ground formula)
 * PROFILE_FORMAT 'cadcraft-euloads-profile' is ready for checked profiles later: { format, country, edition, source, checked, values: { id: value } }.
 *
 *   PARAMS  [{ id, group, unit, min, max, start, basis }]
 *   COUNTRIES  ['AT', …]  the CEN member countries (names come from the language file: eul.c.<code>)
 *   resolve(typed, profile?) → { values: { id: number | null }, rows: [{ id, value, state: 'missing' | 'yours' | 'profile' | 'start' | 'changed', basis, start }],
 *       missing: [ids the heating calculation needs], ground: constants | null, tau: { kTau, d0, dMax, dMin, cEff } | null }
 *   cleanTyped(o) → only known ids with numbers inside their limits
 */
export const PROFILE_FORMAT = 'cadcraft-euloads-profile';
export const METHOD = Object.freeze({ heating: 'EN 12831-1:2017', hourly: 'EN ISO 52016-1:2017', ground: 'EN ISO 13370:2017' });
export const COUNTRIES = Object.freeze(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'MK', 'NO', 'PL', 'PT', 'RO', 'RS', 'SK', 'SI', 'ES', 'SE', 'CH', 'TR', 'GB']);

const P = (id, group, unit, min, max, start, basis) => Object.freeze({ id, group, unit, min, max, start, basis });
export const PARAMS = Object.freeze([
  P('nMin', 'vent', '1/h', 0, 20, null, 'supply'),
  P('qEnv50', 'vent', 'm³/(h·m²)', 0, 100, null, 'supply'),
  P('fQv', 'vent', '', 0.001, 1, null, 'supply'),
  P('fFac', 'vent', '', 0.1, 100, null, 'supply'),
  P('fIz', 'vent', '', 0, 1, null, 'supply'),
  P('fDir', 'vent', '', 1, 10, 2, 'published'),
  P('vLeak', 'vent', '', 0.5, 1, 0.67, 'published'),
  P('dpAtd', 'vent', 'Pa', 1, 50, 4, 'published'),
  P('dUtb', 'trans', 'W/(m²·K)', 0, 1, null, 'supply'),
  P('fThetaAnn', 'ground', '', 1, 3, 1.45, 'published'),
  P('fGw', 'ground', '', 1, 2, 1, 'neutral'),
  P('phiHu', 'room', 'W/m²', 0, 200, 0, 'neutral'),
  P('gradient', 'site', 'K/m', -0.05, 0.05, 0, 'neutral'),
  P('hRef', 'site', 'm', -500, 5000, 0, 'neutral'),
  P('kTau', 'tau', 'K/h', -1, 1, null, 'optional'),
  P('tauD0', 'tau', 'K', -20, 20, null, 'optional'),
  P('tauMax', 'tau', 'K', -20, 20, null, 'optional'),
  P('tauMin', 'tau', 'K', -20, 20, null, 'optional'),
  P('cEff', 'tau', 'Wh/(m³·K)', 1, 500, null, 'optional'),
  ...['gA', 'gB', 'gC1', 'gC2', 'gC3', 'gN1', 'gN2', 'gN3', 'gD'].map((id) => P(id, 'gfit', '', -1000, 1000, null, 'optional')),
]);
const BY_ID = new Map(PARAMS.map((p) => [p.id, p]));
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function cleanTyped(o) {
  const out = {};
  for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {})) { const p = BY_ID.get(k), x = num(v); if (p && x !== null && x >= p.min && x <= p.max) out[k] = x; }
  return out;
}
export function cleanProfile(o) {
  if (!o || o.format !== PROFILE_FORMAT || !COUNTRIES.includes(o.country)) return null;
  return { format: PROFILE_FORMAT, country: o.country, edition: String(o.edition || '').slice(0, 120), source: String(o.source || '').slice(0, 300), checked: String(o.checked || '').slice(0, 20), values: cleanTyped(o.values) };
}
export function resolve(typed, profile = null) {
  const mine = cleanTyped(typed), prof = profile ? cleanTyped(profile.values) : {};
  const values = {}, rows = [], missing = [];
  for (const p of PARAMS) {
    let value, state;
    if (mine[p.id] !== undefined) { value = mine[p.id]; state = prof[p.id] !== undefined || p.start !== null ? (value === (prof[p.id] ?? p.start) ? (prof[p.id] !== undefined ? 'profile' : 'start') : 'changed') : 'yours'; }
    else if (prof[p.id] !== undefined) { value = prof[p.id]; state = 'profile'; }
    else if (p.start !== null) { value = p.start; state = 'start'; }
    else { value = null; state = 'missing'; if (p.basis === 'supply') missing.push(p.id); }
    values[p.id] = value;
    rows.push({ id: p.id, group: p.group, unit: p.unit, value, state, basis: p.basis, start: p.start });
  }
  const g = ['gA', 'gB', 'gC1', 'gC2', 'gC3', 'gN1', 'gN2', 'gN3', 'gD'];
  const ground = g.every((k) => values[k] !== null) ? { a: values.gA, b: values.gB, c1: values.gC1, c2: values.gC2, c3: values.gC3, n1: values.gN1, n2: values.gN2, n3: values.gN3, d: values.gD } : null;
  const tau = ['kTau', 'tauD0', 'tauMax', 'tauMin', 'cEff'].every((k) => values[k] !== null) ? { kTau: values.kTau, d0: values.tauD0, dMax: values.tauMax, dMin: values.tauMin, cEff: values.cEff } : null;
  return { values, rows, missing, ground, tau };
}
