/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-profile.js — points (survey and design) projected onto an alignment's profile view (0.12 CV.9, a tester's lab-pass request). No DOM; the
 * Node test drives it (bin/test-civilcraft-cvpoints.mjs).
 *
 * A point is placed at its STATION along the alignment (the alignment's own station math, alignment.js stationOffset: lines, arcs and spirals) and
 * at its OWN elevation; its OFFSET is how far it sits left (−) or right (+) of the line. Points beyond either end of the alignment are left out
 * (they have no station on it). Nothing is stored per point: the rows are worked out from the points as they are, so a moved point moves in the
 * profile at the next draw.
 *
 *   state.profilePoints = { band: number | null, al: { [alignment id]: { on, mode: 'band' | 'picked' | 'group', band: number | null,
 *       group: point group id | '', names: [point number] } } }
 *     band     the default offset band, one side (null = the unit's default: 50 ft / 15 m); an alignment's own `band` wins when set
 *     mode     band = every point within ± band of the line; picked = the points in `names` (the ones selected on the plan when it was set);
 *              group = the members of the point group (point-groups.js)
 *
 *   defaultBand(units) → 50 | 15 · cleanSettings(o) (untrusted: the project file) · settingsFor(state, alId) → { on, mode, band, group, names }
 *   projectPoints(al, points, { band }) → { rows, outside, beyond }
 *       band = ±distance (null = no limit: picked points and group members); rows sorted by station: { n, sta, off, x, y, z | null, d, source }
 *       outside = points past the ends, beyond = points farther than the band
 *   selectRows(al, points, settings, { groups, units, picked }) → { rows, outside, beyond, band }
 *   labelText(row, units) → "105  1+23.45  15.20 L  101.23"          offsetLabel(off) → "15.20 L" | "15.20 R" | "0.00"
 *   profileCsv(rows, { units }) → CSV
 */

import { t } from './i18n.js';
import { formatStation, fixed } from './units.js';
import { sourceOf } from './design-points.js';
import { matcher } from './point-groups.js';
import { byNumber } from './points.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const CTRL = /[\u0000-\u001f\u007f]/g;
export const MODES = ['band', 'picked', 'group'];
export const defaultBand = (units) => (units === 'm' ? 15 : 50);

export function cleanOne(o) {
  const r = o && typeof o === 'object' ? o : {};
  const band = Number(r.band);
  return {
    on: r.on === true,
    mode: MODES.includes(r.mode) ? r.mode : 'band',
    band: fin(band) && band > 0 && band < 1e7 ? band : null,
    group: /^pg\d{1,16}$/.test(String(r.group)) ? String(r.group) : '',
    names: [...new Set((Array.isArray(r.names) ? r.names : []).slice(0, 20000).map((n) => String(n ?? '').replace(CTRL, '').trim().slice(0, 40)).filter(Boolean))].slice(0, 5000),
  };
}
export function cleanSettings(o) {
  if (!o || typeof o !== 'object') return null;
  const band = Number(o.band), out = { band: fin(band) && band > 0 && band < 1e7 ? band : null, al: {} };
  if (o.al && typeof o.al === 'object') for (const [id, v] of Object.entries(o.al).slice(0, 2000)) if (/^a\d{1,16}$/.test(id)) out.al[id] = cleanOne(v);
  return out.band === null && !Object.keys(out.al).length ? null : out;
}
export function settingsFor(state, alId) {
  const P = state?.profilePoints;
  return { ...cleanOne(P?.al?.[alId]), defaultBand: P && fin(P.band) ? P.band : null };
}

export function projectPoints(al, points, { band = null } = {}) {
  const rows = [];
  let outside = 0, beyond = 0;
  if (!al || !al.ok) return { rows, outside, beyond };
  for (const p of points) {
    if (!fin(p.x) || !fin(p.y)) continue;
    const so = al.stationOffset(p.x, p.y);
    if (!so || so.outside) { outside++; continue; }
    if (band !== null && Math.abs(so.off) > band + 1e-9) { beyond++; continue; }
    rows.push({ n: String(p.n), sta: so.sta, off: so.off, x: p.x, y: p.y, z: fin(p.z) ? p.z : null, d: p.d || '', source: sourceOf(p) });
  }
  rows.sort((a, b) => a.sta - b.sta || a.off - b.off);
  return { rows, outside, beyond };
}

/** The rows for an alignment under its settings. `points` = a table or array; `picked` = the numbers selected on the plan; `groups` = state.pointGroups. */
export function selectRows(al, points, settings, { groups = [], units = 'ft', picked = null } = {}) {
  const s = settings || {};
  const band = s.band ?? s.defaultBand ?? defaultBand(units);
  let cand, limit = null;
  if (s.mode === 'picked') { const want = new Set(s.names && s.names.length ? s.names : picked ? [...picked] : []); cand = []; for (const p of points) if (want.has(String(p.n))) cand.push(p); }
  else if (s.mode === 'group') { const g = (groups || []).find((x) => x.id === s.group); if (!g) cand = []; else { const m = matcher(g); cand = []; for (const p of points) if (m(p)) cand.push(p); } }
  else {
    limit = band;
    // a point farther from the alignment's outline than the band cannot be in it: look only at the points near its bounding box
    const poly = al.polyline(Infinity, Math.PI / 180);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of poly) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
    const m = band * 1.01 + 1e-6;
    cand = [];
    for (const p of points) if (p.x >= x0 - m && p.x <= x1 + m && p.y >= y0 - m && p.y <= y1 + m) cand.push(p);
  }
  const r = projectPoints(al, cand, { band: limit });
  return { ...r, band: limit };
}

export function offsetLabel(off) {
  if (Math.abs(off) < 0.005) return '0.00';
  return fixed(Math.abs(off), 2).replace(/,/g, '') + (off < 0 ? ' L' : ' R');
}
export function labelText(r, units = 'ft') {
  return [r.n, formatStation(r.sta, units), offsetLabel(r.off), r.z === null ? '' : fixed(r.z, 2).replace(/,/g, '')].filter((x) => x !== '').join('  ');
}

export function profileCsv(rows, { units = 'ft' } = {}) {
  const u = units === 'm' ? 'm' : 'ft';
  const c = (v) => (/[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const q = (v) => (/^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(v) ? "'" + v : v);
  const out = [[t('ppr.c.n'), t('ppr.c.sta'), t('ppr.c.off', { u }), t('ppr.c.z'), t('ppr.c.d'), t('ppr.c.source')]];
  for (const r of [...rows].sort((a, b) => a.sta - b.sta || byNumber(a, b))) out.push([q(r.n), formatStation(r.sta, units), offsetLabel(r.off), r.z === null ? '' : String(r.z), q(r.d), r.source]);
  return out.map((r) => r.map((v) => c(String(v))).join(',')).join('\r\n') + '\r\n';
}
