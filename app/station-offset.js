/* SPDX-License-Identifier: Apache-2.0 */
/**
 * station-offset.js — the numbers behind "Station and offset input" (0.13.1, s-2578). No DOM; bin/test-civilcraft-surface-1209.mjs drives it.
 *
 *   pointAt(al, sta, off) → { ok, x, y, dir } | { ok: false, why }   the plan point at a station along an alignment and an offset square to it
 *                                                                    (right of the direction of travel = +, left = −, as the status line reads them)
 *   fromBearing(from, text, dist, unit) → { ok, x, y } | { ok: false, why }   a point `dist` away from `from` on a bearing ("N 45-30-00 E", "S 10 W", "AZ 135.5")
 *   readStation(text, unit) → number | null       "10+50", "1050.5"
 *   readOffset(text) → number | null              "12.5", "-3", "L 3" (= −3), "3 R", "R 4"
 *
 * Nothing here knows about the page: the panel (station-offset-ui.js) turns what a person typed into a plan point and gives it to whatever command is waiting for one.
 */
import { parseStation, readLength } from './units.js';
import { parseBearing } from './parcels.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function pointAt(al, sta, off) {
  if (!al || typeof al.pointAt !== 'function' || al.ok === false) return { ok: false, why: 'line' };
  if (!fin(sta) || !fin(off)) return { ok: false, why: 'number' };
  if (!(sta >= al.start - 1e-9 && sta <= al.end + 1e-9)) return { ok: false, why: 'range' };
  const p = al.pointAt(sta);
  if (!p || !fin(p.x) || !fin(p.y) || !fin(p.dir)) return { ok: false, why: 'range' };
  return { ok: true, x: p.x + Math.cos(p.dir - Math.PI / 2) * off, y: p.y + Math.sin(p.dir - Math.PI / 2) * off, dir: p.dir };
}

export function fromBearing(from, text, dist, unit = 'ft') {
  if (!from || !fin(from.x) || !fin(from.y)) return { ok: false, why: 'from' };
  const a = parseBearing(text);
  if (a === null) return { ok: false, why: 'bearing' };
  let d = dist;
  if (typeof d !== 'number') { const r = readLength(String(d ?? ''), unit); d = r.ok ? r.value : NaN; }
  if (!fin(d) || d < 0) return { ok: false, why: 'distance' };
  return { ok: true, x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
}

export const readStation = (text, unit = 'ft') => { const v = parseStation(text, unit); return fin(v) ? v : null; };

export function readOffset(text) {
  const s = String(text ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const m = /^(?:([LR])\s*)?([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*([LR]))?$/.exec(s);
  if (!m || (m[1] && m[3])) return null;
  const v = Number(m[2]), side = m[1] || m[3];
  if (!fin(v)) return null;
  return side === 'L' ? -Math.abs(v) : side === 'R' ? Math.abs(v) : v;
}
