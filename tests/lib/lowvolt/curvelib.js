/* SPDX-License-Identifier: Apache-2.0 */
/**
 * curvelib.js — the person's own library of protective-device curves (0.12 EC.12.2; DOM-free). Nothing from a maker ships: a library is the curve points a
 * person types or pastes from a maker's published time-current chart, kept in a file they own.
 *
 * File format `cadcraft-protective-curves` version 1 (JSON, ending .lvcurves.json):
 *   { format, version: 1, name, curves: [{ id, name, kind: 'fuse' | 'breaker' | 'relay' | 'other', ratingA, icuKA, i2t, points: [[A, s], ...] (latest trip: the upper edge),
 *                                         pointsMin: [[A, s], ...] (optional: earliest trip / minimum melting: the lower edge), source (where the person read it) }] }
 * Points are read log-log between the listed points (lib/network tableCurve); the model never extends a curve beyond its ends.
 *
 *   readLibrary(raw)            → { ok, library: { name, curves }, errors }
 *   checkCurve(points, minPoints) → warnings: not enough points, time rising with current, the band edges crossing
 *   deviceFromCurve(curve)      → the device record for a circuit (kind 'table')
 *   toLibraryText(library)      → file text
 */
import { parsePoints } from './devices.js';

export const FORMAT = 'cadcraft-protective-curves';
const str = (v, n = 120) => (v === null || v === undefined ? '' : String(v).slice(0, n));
const pts = (v) => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p[0] > 0 && p[1] > 0).map((p) => [Number(p[0]), Number(p[1])]) : typeof v === 'string' ? parsePoints(v).points : []);

export function checkCurve(points, minPoints = []) {
  const w = [], a = pts(points), m = pts(minPoints);
  if (a.length < 2) w.push('few');
  const sorted = [...a].sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < sorted.length; i++) if (sorted[i][1] > sorted[i - 1][1] * (1 + 1e-9)) { w.push('rising'); break; }
  if (m.length >= 2 && a.length >= 2) {
    const at = (list, I) => { const s = [...list].sort((x, y) => x[0] - y[0]); if (I <= s[0][0]) return s[0][1]; if (I >= s[s.length - 1][0]) return s[s.length - 1][1]; for (let i = 1; i < s.length; i++) if (I <= s[i][0]) { const f = (Math.log(I) - Math.log(s[i - 1][0])) / (Math.log(s[i][0]) - Math.log(s[i - 1][0])); return Math.exp(Math.log(s[i - 1][1]) + f * (Math.log(s[i][1]) - Math.log(s[i - 1][1]))); } return s[s.length - 1][1]; };
    for (const [I] of m) if (at(m, I) > at(a, I) * (1 + 1e-9)) { w.push('crossing'); break; }
  }
  return w;
}

export function readLibrary(raw) {
  let r = raw; const errors = [];
  if (typeof raw === 'string') { try { r = JSON.parse(raw); } catch { return { ok: false, library: null, errors: [{ key: 'json' }] }; } }
  if (!r || typeof r !== 'object' || r.format !== FORMAT || r.version !== 1) return { ok: false, library: null, errors: [{ key: 'format' }] };
  const curves = [], seen = new Set();
  for (const c of (Array.isArray(r.curves) ? r.curves : []).slice(0, 500)) {
    if (!c || typeof c !== 'object') continue;
    let id = str(c.id, 40).replace(/[^a-z0-9._-]/gi, '') || 'c' + (curves.length + 1);
    while (seen.has(id)) id += '-b';
    seen.add(id);
    const points = pts(c.points), pointsMin = pts(c.pointsMin);
    if (points.length < 2) { errors.push({ key: 'points', about: id }); continue; }
    curves.push({ id, name: str(c.name, 80) || id, kind: ['fuse', 'breaker', 'relay', 'other'].includes(c.kind) ? c.kind : 'other', ratingA: Number(c.ratingA) > 0 ? Number(c.ratingA) : null, icuKA: Number(c.icuKA) > 0 ? Number(c.icuKA) : null, i2t: Number(c.i2t) > 0 ? Number(c.i2t) : null,
      points: points.sort((x, y) => x[0] - y[0]), pointsMin: pointsMin.sort((x, y) => x[0] - y[0]), source: str(c.source, 300), warnings: checkCurve(points, pointsMin) });
  }
  return { ok: curves.length > 0, library: { name: str(r.name, 80) || 'Curves', curves }, errors };
}
export function deviceFromCurve(c) {
  const t = (a) => a.map((p) => p.join(', ')).join('\n');
  return { kind: 'table', ratingA: c.ratingA, points: t(c.points), pointsMin: t(c.pointsMin || []), icuKA: c.icuKA, i2t: c.i2t, curveName: c.name };
}
export const toLibraryText = (lib) => JSON.stringify({ format: FORMAT, version: 1, name: lib.name, curves: lib.curves.map(({ warnings, ...c }) => c) }, null, 1) + '\n';
