/* SPDX-License-Identifier: Apache-2.0 */
/**
 * parcels.js — parcels (0.4 V21): areas, bearing and distance labels, closure of deed calls, and a legal description.
 * No DOM; the Node test drives it (bin/test-civilcraft-parcels.mjs).
 *
 * parcel = { id 'r…', name, pts: [{ x, y, b? }], style? (a parcel style's id, parcel-styles.js), pob? (the point of beginning in words; else its coordinates) }   a closed outline, the first corner = the point of beginning; b is the
 *   bulge of the course that STARTS at that corner (DXF style: b = tan(Δ/4), positive = curving left (counter-clockwise),
 *   negative = right), so a course is a line or a circular curve.
 *
 *   cleanParcel(o) → parcel | null (untrusted: the project file)
 *   rightOfWay(alignment, { left, right, sta0, sta1, tol }) → { ok, pts, spirals, sta0, sta1, area } | { ok: false, code, … }
 *       the strip of land along a built alignment (alignment.js) as one parcel outline
 *   parseAngle(s) → degrees | null    parseBearing(s) → direction (radians, 0 = east, counter-clockwise) | null   N 45°30'15" E, N45-30-15E, N 45 30 15 E,
 *       N 45.5 E, S 0 E; or an azimuth: AZ 123°45'00" / AZ 123.75
 *   parseCalls(text) → { calls: [{ kind: 'line', dir, dist } | { kind: 'curve', R, delta, turn: 1 left | -1 right, chordDir | null }],
 *       errors: [{ line, msg }] }   one call a line: "N 45°30'15" E 125.50", or a curve "C R 300 L 52.36 right [CB N 50 0 0 E]"
 *       (L = arc length, or D = central angle; without CB the curve is tangent to the course before it)
 *   runCalls(start, calls) → { pts (the corners, last = where the calls end), misclosure: { dx, dy, dist, dir },
 *       length (the calls' total), precision (length ÷ misclosure, Infinity when it closes) }
 *   courses(pts) → [{ kind: 'line', from, to, dir, dist } | { kind: 'curve', from, to, R, L, delta, turn, chordDir, chord,
 *       dirIn, dirOut, c }]   the parcel's own courses, closing back to the first corner
 *   parcelArea(pts) → square units (curves exact)    perimeter(pts)    inParcel(pts, x, y) → whether a point is inside, curves exact
 *   bulgeOf(chord, R, turn, long) → the bulge of a curve of radius R between two corners; long = the way round of more than 180°
 *   legalDescription(parcel, { units, pob }) → text (a draft for a licensed surveyor to check and sign)
 *   parcelLabels(parcel, { units, unitPerMm }) → scene items (V-PROP lines and arcs, V-PROP-TEXT courses and the area)
 */

import { styleKeys } from './element-styles.js';
import { t } from './i18n.js';
import { bearing, dms, fixed, grouped, unitOf, readCommas } from './units.js';
import { signedArea } from './geom2d.js';   // shared helpers (0.11 PERF.74; tools/perf/util-copies.mjs)
import { pointInPolygon } from './geom2d.js';

/** The most corners one parcel holds. */
export const MAX_CORNERS = 5000;
/** The largest bulge a course may have: a curve one second of angle short of a full turn (825,059) is under it. A bulge of 1 is 180°; the bulb of a cul-de-sac turns further. */
export const MAX_BULGE = 1e6;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const TAU = Math.PI * 2;
const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };

export function cleanParcel(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.pts)) return null;
  const pts = o.pts.filter((p) => p && fin(p.x) && fin(p.y) && Math.abs(p.x) < 1e9 && Math.abs(p.y) < 1e9).slice(0, MAX_CORNERS)
    .map((p) => ({ x: p.x, y: p.y, ...(fin(p.b) && p.b !== 0 && Math.abs(p.b) <= MAX_BULGE ? { b: p.b } : {}), ...(p.h ? { h: 1 } : {}) }));   // h: the side that starts here is not drawn (s-3194)
  if (pts.length < 2 || (pts.length === 2 && !pts.some((p) => p.b))) return null;
  const pob = String(o.pob ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  const style = /^(lot|row|ease|open|ps\d{1,16})$/.test(o.style) ? o.style : null;   // parcel-styles.js; none = Standard
  const members = cleanMembers(o.members);
  const xs = /^(rw|pl|none)$/.test(o.xs) ? o.xs : null;   // the symbol its lines take in cross sections (xs-bounds.js); none stored = by its styles
  return { id: /^r\d{1,16}$/.test(String(o.id)) ? String(o.id) : null, name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || 'Parcel', pts, ...(pob ? { pob } : {}), ...(style ? { style } : {}), ...styleKeys(o), ...(xs ? { xs } : {}), ...(members ? { members } : {}) };
}
/** The most parcels one joined parcel keeps. */
export const MAX_MEMBERS = 200;
/** A joined parcel's members (untrusted): 2 to MAX_MEMBERS parcels, none with members of its own; anything else → null (the outline stays, the members go). */
function cleanMembers(list) {
  if (!Array.isArray(list) || list.length < 2 || list.length > MAX_MEMBERS) return null;
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== 'object' || (Array.isArray(m.members) && m.members.length)) return null;
    const c = cleanParcel(m);
    if (!c) return null;
    out.push(c);
  }
  return out;
}

// ------------------------------------------------------------------ lot numbers (0.15 MW.846)
/** "Lot 101" → { prefix: 'Lot ', n: 101, width } | null when the name does not end in a number. */
export function splitNumber(name) {
  const m = /^(.*?)(\d{1,9})$/.exec(String(name ?? ''));
  return m && !/\d$/.test(m[1]) ? { prefix: m[1], n: Number(m[2]), width: m[2].length > 1 && m[2][0] === '0' ? m[2].length : 0 } : null;
}
/** A typed prefix and a number as a parcel's name: a space between, unless the prefix is empty or ends in punctuation. */
export function lotLabel(prefix, n, width = 0) {
  const p = String(prefix ?? '').replace(/^\s+|\s+$/g, '').slice(0, 100), num = String(n).padStart(width, '0');
  return !p || /[-./#_:]$/.test(p) ? p + num : p + ' ' + num;
}
/** The numbering the next new parcel follows: `prefer` (this session's last renumbering) while a parcel still has it, else the prefix
 *  two or more parcels share (the most of them; a tie goes to the later parcel), else `fallback`. → the prefix with its space. */
export function prefixInUse(parcels, fallback, prefer = null) {
  const seen = new Map();
  parcels.forEach((p, i) => { const s = splitNumber(p.name); if (s) { const c = seen.get(s.prefix) || { n: 0, last: 0 }; c.n++; c.last = i; seen.set(s.prefix, c); } });
  if (prefer !== null && seen.has(prefer)) return prefer;
  const best = [...seen].filter(([, c]) => c.n >= 2).sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)[0];
  return best ? best[0] : lotLabel(fallback, 0).slice(0, -1);
}
/** `count` names after the highest number of `prefix` (as splitNumber gives it). */
export function namesAfter(parcels, prefix, count = 1) {
  let max = 0, width = 0;
  for (const p of parcels) { const s = splitNumber(p.name); if (s && s.prefix === prefix && s.n >= max) { max = s.n; width = s.width; } }
  return Array.from({ length: count }, (_, i) => prefix + String(max + 1 + i).padStart(width, '0'));
}
export const nextNames = (parcels, count, fallback, prefer = null) => namesAfter(parcels, prefixInUse(parcels, fallback, prefer), count);
/** Renumbering: → [{ id, name }] in the order the numbers go. `ids` null = every parcel. order 'list' (as listed) | 'lr' (by the middle,
 *  left to right, then top to bottom) | 'line' (by where each middle falls along the picked line a → b). */
export function renumberPlan(parcels, { ids = null, prefix = '', first = 1, step = 1, order = 'list', a = null, b = null } = {}) {
  const want = ids && new Set(ids), list = parcels.filter((p) => !want || want.has(p.id)).map((p, i) => ({ p, i, c: centroid(p.pts) }));
  if (order === 'lr') list.sort((u, v) => u.c.x - v.c.x || v.c.y - u.c.y || u.i - v.i);
  else if (order === 'line') {
    if (!a || !b || !(Math.hypot(b.x - a.x, b.y - a.y) > 0)) return [];
    const at = (c) => (c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y);
    list.sort((u, v) => at(u.c) - at(v.c) || u.i - v.i);
  }
  return list.map((x, k) => ({ id: x.p.id, name: lotLabel(prefix, first + step * k) }));
}

// ------------------------------------------------------------------ bearings
/** Degrees from 45°30'15", 45-30-15, 45 30 15 or 45.5 (minutes and seconds under 60) | null. */
export function parseAngle(x) {
  const n = (String(x ?? '').match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (!n.length || n.length > 3) return null;
  const [d, m = 0, sec = 0] = n;
  if (m >= 60 || sec >= 60 || (n.length > 1 && !Number.isInteger(d)) || (n.length > 2 && !Number.isInteger(m))) return null;
  return d + m / 60 + sec / 3600;
}
export function parseBearing(s) {
  const str = String(s ?? '').trim().toUpperCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/º/g, '°');
  if (!str || str.length > 60) return null;
  const az = /^AZ(?:IMUTH)?\s*(.+)$/.exec(str);
  if (az) { const a = parseAngle(az[1]); return a === null || a > 360 ? null : wrap(((90 - a) * Math.PI) / 180); }
  const m = /^([NS])\s*(.*?)\s*([EW])$/.exec(str);
  if (!m) return null;
  const a = parseAngle(m[2]);
  if (a === null || a > 90) return null;
  const azd = m[1] === 'N' ? (m[3] === 'E' ? a : 360 - a) : m[3] === 'E' ? 180 - a : 180 + a;
  return wrap(((90 - azd) * Math.PI) / 180);
}

// ------------------------------------------------------------------ deed calls
export function parseCalls(text) {
  const calls = [], errors = [];
  const lines = String(text ?? '').split(/\r?\n/).slice(0, 2000);
  lines.forEach((raw, i) => {
    // a comma inside a number belongs to it (R 1,000 is not R 1); the other commas are punctuation, ignored
    const line = raw.replace(/(?<![\d.,])\d+(?:,\d+)+(?:\.\d*)?/g, (n) => readCommas(n)).replace(/^\s*(?:thence|then)\b[\s,]*/i, '').replace(/\b(?:feet|foot|ft|meters?|metres?|m)\b\.?/gi, ' ').replace(/[;,]/g, ' ').trim();
    if (!line || line.startsWith('#')) return;
    const n = i + 1;
    if (/^(?:C|CURVE)\b/i.test(line)) {
      const rest = line.replace(/^(?:C|CURVE)\b/i, ' ');
      const num = (re) => { const m = re.exec(rest); return m ? Number(m[1]) : null; };
      const R = num(/\bR(?:ADIUS)?\s*=?\s*(\d+(?:\.\d+)?)/i), L = num(/\bL(?:ENGTH)?\s*=?\s*(\d+(?:\.\d+)?)/i);
      const dm = /\b(?:D|DELTA|Δ)\s*=?\s*([0-9°'".\-\s]+?)(?=\s+(?:LEFT|RIGHT|CB|R\b|L\b)|\s*$)/i.exec(rest);
      const turn = /\bLEFT\b/i.test(rest) ? 1 : /\bRIGHT\b/i.test(rest) ? -1 : 0;
      const cb = /\bCB\s*(.+?)\s*$/i.exec(rest);
      let delta = null;
      if (dm) { const a = parseAngle(dm[1]); delta = a === null ? null : (a * Math.PI) / 180; }
      if (!(R > 0)) { errors.push({ line: n, msg: t('pc.err.radius') }); return; }
      if (!turn) { errors.push({ line: n, msg: t('pc.err.turn') }); return; }
      if (L > 0) delta = L / R;
      if (!(delta > 0 && delta < TAU && Math.tan(delta / 4) <= MAX_BULGE)) { errors.push({ line: n, msg: t('pc.err.delta') }); return; }
      let chordDir = null;
      if (cb) { chordDir = parseBearing(cb[1]); if (chordDir === null) { errors.push({ line: n, msg: t('pc.err.bearing') }); return; } }
      calls.push({ kind: 'curve', R, delta, turn, chordDir });
      return;
    }
    const m = /^(.*?[EW])\s+(\d+(?:\.\d+)?)\s*'?\s*$/i.exec(line) || /^(AZ(?:IMUTH)?\s*[0-9°'".\-\s]+?)\s+(\d+(?:\.\d+)?)\s*'?\s*$/i.exec(line);
    if (!m) { errors.push({ line: n, msg: t('pc.err.read') }); return; }
    const dir = parseBearing(m[1]), dist = Number(m[2]);
    if (dir === null) { errors.push({ line: n, msg: t('pc.err.bearing') }); return; }
    if (!(dist > 0)) { errors.push({ line: n, msg: t('pc.err.dist') }); return; }
    calls.push({ kind: 'line', dir, dist });
  });
  return { calls, errors };
}

export function runCalls(start, calls) {
  const pts = [{ x: start.x, y: start.y }];
  let p = { ...start }, heading = null, length = 0;
  for (const c of calls) {
    if (c.kind === 'line') {
      p = { x: p.x + c.dist * Math.cos(c.dir), y: p.y + c.dist * Math.sin(c.dir) };
      heading = c.dir; length += c.dist;
      pts.push({ ...p });
      continue;
    }
    const chordDir = c.chordDir ?? (heading === null ? 0 : heading + (c.turn * c.delta) / 2);
    const chord = 2 * c.R * Math.sin(c.delta / 2);
    pts[pts.length - 1].b = c.turn * Math.tan(c.delta / 4);
    p = { x: p.x + chord * Math.cos(chordDir), y: p.y + chord * Math.sin(chordDir) };
    heading = chordDir + (c.turn * c.delta) / 2;
    length += c.R * c.delta;
    pts.push({ ...p });
  }
  const dx = p.x - start.x, dy = p.y - start.y, dist = Math.hypot(dx, dy);
  return { pts, misclosure: { dx, dy, dist, dir: Math.atan2(dy, dx) }, length, precision: dist > 1e-9 ? length / dist : Infinity };
}

// ------------------------------------------------------------------ courses, area
function arcOf(a, b, bulge) {
  const chord = Math.hypot(b.x - a.x, b.y - a.y), delta = 4 * Math.atan(Math.abs(bulge)), turn = bulge > 0 ? 1 : -1;
  const R = chord / (2 * Math.sin(delta / 2)), chordDir = Math.atan2(b.y - a.y, b.x - a.x);
  const dirIn = chordDir - (turn * delta) / 2, dirOut = chordDir + (turn * delta) / 2;
  const toC = dirIn + (turn * Math.PI) / 2, c = { x: a.x + R * Math.cos(toC), y: a.y + R * Math.sin(toC) };
  return { R, L: R * delta, delta, turn, chordDir, chord, dirIn, dirOut, c };
}
export function courses(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (a.b) out.push({ kind: 'curve', from: a, to: b, ...arcOf(a, b, a.b) });
    else out.push({ kind: 'line', from: a, to: b, dir: Math.atan2(b.y - a.y, b.x - a.x), dist: Math.hypot(b.x - a.x, b.y - a.y) });
  }
  return out;
}
export const parcelArea = (pts) => Math.abs(signedParcelArea(pts));
/** The area with its sign: positive when the outline runs counter-clockwise. */
export function signedParcelArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
    if (p.b) { const c = arcOf(p, q, p.b); a += 2 * Math.sign(p.b) * ((c.R * c.R) / 2) * (c.delta - Math.sin(c.delta)); }
  }
  return a / 2;
}
export const perimeter = (pts) => courses(pts).reduce((m, c) => m + (c.kind === 'line' ? c.dist : c.L), 0);
/** Whether (x, y) is inside the outline with its curves as they run, not their chords: inside the corners' polygon, turned over once for each curve whose cap (between chord and arc) holds the point. */
export function inParcel(pts, x, y) {
  let inside = pointInPolygon(x, y, pts);
  pts.forEach((p, i) => {
    if (!p.b) return;
    const q = pts[(i + 1) % pts.length], c = arcOf(p, q, p.b);
    if (Math.hypot(x - c.c.x, y - c.c.y) < c.R && c.turn * ((q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x)) < 0) inside = !inside;
  });
  return inside;
}
/** The bulge of a curve of radius R between two corners `chord` apart, turn 1 = left, -1 = right; `long` = the way round that turns more than 180°. null when that is past MAX_BULGE. */
export function bulgeOf(chord, R, turn, long = false) {
  const b = Math.tan(Math.asin(Math.min(1, chord / (2 * R))) / 2), m = long ? 1 / b : b;
  return m <= MAX_BULGE ? turn * m : null;
}
/** The same outline with every curve of more than 180° as two arcs of its circle (for readers that take less than a full range of bulges). */
export const halvedCurves = (pts) => edgesOf(pts).flatMap((e) => (Math.abs(e.bu) > 1 ? cutEdge(e, [edgeLength(e) / 2]) : [e])).map((e) => (e.bu ? { x: e.a.x, y: e.a.y, b: e.bu } : { x: e.a.x, y: e.a.y }));

// ------------------------------------------------------------------ a right of way along an alignment
export const ROW_TOL = 0.01;
/** An outline as straight pieces, a curve's chords within `sag` of it (the preview and the crossing check). */
export function flattenOutline(pts, sag) {
  const out = [];
  for (const c of courses(pts)) {
    out.push({ x: c.from.x, y: c.from.y });
    if (c.kind !== 'curve') continue;
    const step = 2 * Math.acos(Math.max(-1, 1 - sag / c.R));
    const n = Math.min(2000, Math.max(2, Math.ceil(c.delta / Math.max(step, 1e-4))));
    const a0 = Math.atan2(c.from.y - c.c.y, c.from.x - c.c.x);
    for (let k = 1; k < n; k++) { const a = a0 + (c.turn * c.delta * k) / n; out.push({ x: c.c.x + c.R * Math.cos(a), y: c.c.y + c.R * Math.sin(a) }); }
  }
  return out;
}
/** Whether two sides of a closed outline cross each other (touching does not count). */
export function crosses(q) {
  const n = q.length, seg = q.map((a, i) => { const b = q[(i + 1) % n]; return { i, a, b, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }; }).sort((u, v) => u.x0 - v.x0);
  const side = (a, b, p) => { const v = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x), e = 1e-9 * (Math.hypot(b.x - a.x, b.y - a.y) || 1); return v > e ? 1 : v < -e ? -1 : 0; };
  for (let i = 0; i < n; i++) {
    const s = seg[i];
    for (let j = i + 1; j < n && seg[j].x0 <= s.x1; j++) {
      const o = seg[j], gap = Math.abs(s.i - o.i);
      if (gap === 1 || gap === n - 1 || o.y0 > s.y1 || o.y1 < s.y0) continue;
      if (side(s.a, s.b, o.a) * side(s.a, s.b, o.b) < 0 && side(o.a, o.b, s.a) * side(o.a, o.b, s.b) < 0) return true;
    }
  }
  return false;
}
/**
 * The right of way along `al` (a built alignment): `left` and `right` wide from it, between the stations `sta0` and `sta1`
 * (null = its ends), square across both ends. A straight gives straight courses, a circular curve of radius R gives curves of
 * radius R − width (inside) and R + width (outside), a spiral short straight courses within `tol` of the true line. The
 * outline runs counter-clockwise: the right side forward, then the left side back; the first corner is right of `sta0`.
 * → { ok: true, pts, spirals: [{ sta, left, right }] (the short courses of each), sta0, sta1, area }
 * → { ok: false, code: 'alignment' | 'width' | 'tol' | 'range' (start, end) | 'empty' | 'radius' (side, width, radius, sta)
 *       | 'kink' (sta) | 'tight' (side, sta) | 'corners' (n, max) | 'cross' }
 */
export function rightOfWay(al, { left, right, sta0 = null, sta1 = null, tol = ROW_TOL } = {}) {
  const no = (code, extra = {}) => ({ ok: false, code, ...extra });
  if (!al?.ok) return no('alignment');
  if (!fin(left) || !fin(right) || left < 0 || right < 0 || left > 1e6 || right > 1e6 || !(left + right > 0)) return no('width');
  if (!fin(tol) || !(tol > 0)) return no('tol');
  let a = sta0 ?? al.start, b = sta1 ?? al.end;
  const slack = 0.0051;   // a station typed as it is shown (two decimals) may round past an end
  if (!fin(a) || !fin(b) || a < al.start - slack || b > al.end + slack || a > al.end || b < al.start) return no('range', { start: al.start, end: al.end });
  a = Math.max(a, al.start); b = Math.min(b, al.end);
  if (!(b - a > 1e-6)) return no('empty');

  const pieces = [];
  for (const e of al.elements) {
    const s0 = Math.max(0, a - e.sta), s1 = Math.min(e.len, b - e.sta);
    if (s1 - s0 > 1e-7) pieces.push({ e, s0, s1 });
  }
  if (!pieces.length) return no('empty');
  const at = (p, s) => al.pointAt(p.e.sta + s);
  // the point and direction of a piece's own element (at a junction pointAt would answer with the element before)
  const own = (p, s) => {
    const e = p.e;
    if (e.type === 'line') return { x: e.p0.x + Math.cos(e.dir) * s, y: e.p0.y + Math.sin(e.dir) * s, dir: e.dir };
    if (e.type === 'arc') { const g = e.a0 + ((e.ccw ? 1 : -1) * s) / e.r; return { x: e.c.x + Math.cos(g) * e.r, y: e.c.y + Math.sin(g) * e.r, dir: g + (e.ccw ? Math.PI / 2 : -Math.PI / 2) }; }
    return at(p, Math.max(s, 1e-9));
  };
  const off = (q, d) => ({ x: q.x - d * Math.sin(q.dir), y: q.y + d * Math.cos(q.dir), b: 0 });

  // curves tighter than the width on their inside
  for (const [side, d] of [['left', left], ['right', -right]]) {
    for (const p of pieces) {
      const e = p.e;
      if (e.type === 'arc' && (e.ccw ? d : -d) >= e.r - 1e-6) return no('radius', { side, width: Math.abs(d), radius: e.r, sta: e.sta + p.s0 });
      if (e.type !== 'spiral' || !d) continue;
      const N = 200, h = Math.min(1e-3, (p.s1 - p.s0) / 4);
      for (let k = 0; k <= N; k++) {
        const s = Math.min(p.s1 - h, Math.max(p.s0 + h, p.s0 + ((p.s1 - p.s0) * k) / N));
        let turn = own(p, s + h).dir - own(p, s - h).dir;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const curvature = turn / (2 * h);
        if (curvature * d >= 1 - 1e-6) return no('radius', { side, width: Math.abs(d), radius: Math.abs(1 / curvature), sta: e.sta + s });
      }
    }
  }

  const spirals = pieces.filter((p) => p.e.type === 'spiral').map((p) => ({ sta: p.e.sta + p.s0, left: 0, right: 0, piece: p }));
  let corners = 0;
  /** One side, from sta0 to sta1: vertices with the bulge of the course after each, or { error }. */
  const sideLine = (side, d) => {
    const chains = [];
    for (const p of pieces) {
      const e = p.e, v = [];
      if (e.type === 'line') v.push(off(own(p, p.s0), d), off(own(p, p.s1), d));
      else if (e.type === 'arc') {
        const sweep = (p.s1 - p.s0) / e.r, n = Math.max(1, Math.ceil(sweep / Math.PI - 1e-9)), bulge = (e.ccw ? 1 : -1) * Math.tan(sweep / n / 4);
        for (let k = 0; k <= n; k++) { const q = off(own(p, p.s0 + ((p.s1 - p.s0) * k) / n), d); if (k < n) q.b = bulge; v.push(q); }
      } else {
        const pt = (s) => off(own(p, s), d);
        const split = (s, t2, q0, q1, depth) => {
          if (v.length > MAX_CORNERS * 4) return;
          const dx = q1.x - q0.x, dy = q1.y - q0.y, len = Math.hypot(dx, dy) || 1e-12;
          const far = [0.25, 0.5, 0.75].some((f) => { const m = pt(s + (t2 - s) * f); return Math.abs((m.x - q0.x) * dy - (m.y - q0.y) * dx) / len > tol; });
          if (far && depth < 24) { const m = (s + t2) / 2, qm = pt(m); split(s, m, q0, qm, depth + 1); split(m, t2, qm, q1, depth + 1); } else v.push(q1);
        };
        const n = Math.max(2, Math.ceil(e.delta / 0.2));
        v.push(pt(p.s0));
        for (let k = 0; k < n; k++) { const s = p.s0 + ((p.s1 - p.s0) * k) / n, t2 = p.s0 + ((p.s1 - p.s0) * (k + 1)) / n; split(s, t2, pt(s), pt(t2), 0); }
        const rec = spirals.find((x) => x.piece === p);
        rec[side] = v.length - 1;
      }
      corners += v.length - 1;
      chains.push(v);
    }
    // join the pieces: smooth where the alignment is, mitred at an angle point
    const trimmed = chains.map(() => 0);
    for (let i = 1; i < pieces.length; i++) {
      const p = pieces[i - 1], q = pieces[i], end = own(p, p.s1), start = own(q, q.s0);
      const bend = Math.atan2(Math.sin(start.dir - end.dir), Math.cos(start.dir - end.dir));
      if (Math.abs(bend) < 1e-6 || !d) continue;
      const sta = q.e.sta + q.s0;
      if (p.e.type !== 'line' || q.e.type !== 'line' || Math.abs(bend) > (170 * Math.PI) / 180) return { error: no('kink', { sta }) };
      const cut = Math.abs(d) * Math.tan(Math.abs(bend) / 2);
      if (d * bend > 0) {   // the inside of the angle: both sides are shortened
        trimmed[i - 1] += cut; trimmed[i] += cut;
        if (trimmed[i - 1] >= p.s1 - p.s0 - 1e-9 || cut >= q.s1 - q.s0 - 1e-9) return { error: no('tight', { side, sta }) };
      }
      const n1 = { x: -Math.sin(end.dir), y: Math.cos(end.dir) }, n2 = { x: -Math.sin(start.dir), y: Math.cos(start.dir) };
      const k = d / (1 + n1.x * n2.x + n1.y * n2.y), m = { x: start.x + (n1.x + n2.x) * k, y: start.y + (n1.y + n2.y) * k, b: 0 };
      chains[i - 1][chains[i - 1].length - 1] = m; chains[i][0] = { ...m };
    }
    const out = [];
    for (const v of chains) {
      const last = out[out.length - 1];
      if (last && Math.hypot(last.x - v[0].x, last.y - v[0].y) < 1e-6) out.pop();
      for (const q of v) out.push(q);
    }
    return { pts: out };
  };

  const R = sideLine('right', -right);
  if (R.error) return R.error;
  const L = sideLine('left', left);
  if (L.error) return L.error;
  const back = [];
  for (let k = L.pts.length - 1; k >= 0; k--) back.push({ x: L.pts[k].x, y: L.pts[k].y, b: k ? -L.pts[k - 1].b : 0 });
  const all = [...R.pts, ...back].map((q) => (q.b ? { x: q.x, y: q.y, b: q.b } : { x: q.x, y: q.y }));
  if (all.length > MAX_CORNERS || corners > MAX_CORNERS * 4) return no('corners', { n: all.length, max: MAX_CORNERS });
  const area = signedParcelArea(all);
  if (!(area > 0) || crosses(flattenOutline(all, Math.max((left + right) / 20, 1e-3)))) return no('cross');
  return { ok: true, pts: all, spirals: spirals.map((s) => ({ sta: s.sta, left: s.left, right: s.right })), sta0: a, sta1: b, area };
}

// ------------------------------------------------------------------ corners and sides, joined parcels (0.16 MW.1061)
/** How near two points, or a point and a side, must be to count as the same / on it. */
export const EDIT_TOL = ROW_TOL;
const keep = (p) => ({ x: p.x, y: p.y, ...(p.b ? { b: p.b } : {}), ...(p.h ? { h: 1 } : {}) });
const clonePts = (pts) => pts.map(keep);
const clonePcl = (p) => JSON.parse(JSON.stringify(p));
const near = (p, q, tol = EDIT_TOL) => Math.hypot(p.x - q.x, p.y - q.y) <= tol;
/** The same outline run the other way round from the same first corner (a side's bulge changes sign with its direction). */
function reverseRing(pts) {
  const n = pts.length;
  return pts.map((_, k) => { const p = pts[(n - k) % n], b = -(pts[(n - k - 1 + n) % n].b || 0); return b ? { x: p.x, y: p.y, b } : { x: p.x, y: p.y }; });
}
const edgesOf = (pts) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { a: { x: p.x, y: p.y }, b: { x: q.x, y: q.y }, bu: p.b || 0 }; });
const edgeLength = (e) => (e.bu ? arcOf(e.a, e.b, e.bu).L : Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y));
/** How far along edge `e` the point nearest to p lies (a length from the edge's first corner; not limited to the edge). */
function paramOf(e, p) {
  if (!e.bu) { const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, len = Math.hypot(dx, dy) || 1e-12; return ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / len; }
  const c = arcOf(e.a, e.b, e.bu);
  return wrap(c.turn * (Math.atan2(p.y - c.c.y, p.x - c.c.x) - Math.atan2(e.a.y - c.c.y, e.a.x - c.c.x))) * c.R;
}
/** The point at `s` along edge `e`. */
function pointAlong(e, s) {
  if (!e.bu) { const len = edgeLength(e) || 1e-12; return { x: e.a.x + ((e.b.x - e.a.x) * s) / len, y: e.a.y + ((e.b.y - e.a.y) * s) / len }; }
  const c = arcOf(e.a, e.b, e.bu), g = Math.atan2(e.a.y - c.c.y, e.a.x - c.c.x) + (c.turn * s) / c.R;
  return { x: c.c.x + c.R * Math.cos(g), y: c.c.y + c.R * Math.sin(g) };
}
/** The distance along edge `e` of point p when p lies on the edge, further than `tol` from both ends; else null. */
function along(e, p, tol) {
  const len = edgeLength(e);
  if (!e.bu) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, l = Math.hypot(dx, dy) || 1e-12, s = ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / l;
    return s > tol && s < len - tol && Math.abs((p.x - e.a.x) * dy - (p.y - e.a.y) * dx) / l <= tol ? s : null;
  }
  const c = arcOf(e.a, e.b, e.bu);
  if (Math.abs(Math.hypot(p.x - c.c.x, p.y - c.c.y) - c.R) > tol) return null;
  const s = paramOf(e, p);
  return s > tol && s < len - tol ? s : null;
}
/** Edge `e` cut at the lengths `ss` (sorted, strictly inside); a curve's pieces are arcs of the same circle. */
function cutEdge(e, ss) {
  if (!ss.length) return [e];
  const len = edgeLength(e), cuts = [0, ...ss, len], pts = cuts.map((s, k) => (k === 0 ? e.a : k === cuts.length - 1 ? e.b : pointAlong(e, s)));
  const c = e.bu ? arcOf(e.a, e.b, e.bu) : null;
  return pts.slice(0, -1).map((p, k) => ({ a: p, b: pts[k + 1], bu: c ? c.turn * Math.tan((cuts[k + 1] - cuts[k]) / c.R / 4) : 0 }));
}
/** Every edge cut at the points of `verts` that lie on it. */
function splitAt(edges, verts, tol = EDIT_TOL) {
  return edges.flatMap((e) => {
    const ss = verts.map((v) => along(e, v, tol)).filter((s) => s !== null).sort((u, v) => u - v).filter((s, i, a) => !i || s - a[i - 1] > tol);
    return cutEdge(e, ss);
  });
}
/** Drop corners where two straight sides run on in one line (never corner 0, the point of beginning). */
function tidyRing(pts) {
  const out = pts.map((p) => ({ ...p }));
  for (let i = out.length - 1; i >= 1 && out.length > 3; i--) {
    const a = out[i - 1], p = out[i], q = out[(i + 1) % out.length];
    if (a.b || p.b) continue;
    const ux = p.x - a.x, uy = p.y - a.y, vx = q.x - p.x, vy = q.y - p.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu > 0 && lv > 0 && Math.abs(ux * vy - uy * vx) / lu <= EDIT_TOL && ux * vx + uy * vy > 0) out.splice(i, 1);
  }
  return out;
}
const outOf = (pts) => pts.map(keep);
const sagOf = (pts) => Math.max(ROW_TOL, Math.sqrt(parcelArea(pts) || 1) / 200);
/** The new outline of an edit is good when its sides do not cross and it still runs the same way round. */
function sound(was, now) {
  const a0 = signedParcelArea(was), a1 = signedParcelArea(now);
  if (!(a0 * a1 > 0)) return 'cross';
  return crosses(flattenOutline(now, sagOf(now))) ? 'cross' : null;
}
const edited = (parcel, pts, extra = {}) => { const { pts: _p, pob: _b, ...rest } = clonePcl(parcel); return { ...rest, pts: outOf(pts), ...(parcel.pob && !extra.dropPob ? { pob: parcel.pob } : {}) }; };

/**
 * A corner on side `side` (the side that starts at corner `side`), at `at`: a distance from the side's first corner (along the
 * curve) or a point near the side. A curved side becomes two arcs of the same circle. → { ok: true, parcel, index } | { ok: false, why }
 *   why: 'joined' | 'few' | 'side' | 'at' | 'end' | 'corners'
 */
export function addCorner(parcel, side, at) {
  if (parcel?.members?.length) return { ok: false, why: 'joined' };
  const pts = parcel?.pts;
  if (!Array.isArray(pts) || pts.length < 2) return { ok: false, why: 'few' };
  if (!Number.isInteger(side) || side < 0 || side >= pts.length) return { ok: false, why: 'side' };
  if (pts.length >= MAX_CORNERS) return { ok: false, why: 'corners' };
  const e = edgesOf(pts)[side], len = edgeLength(e);
  const s = typeof at === 'number' ? at : at && fin(at.x) && fin(at.y) ? paramOf(e, at) : NaN;
  if (!fin(s)) return { ok: false, why: 'at' };
  if (!(s > EDIT_TOL && s < len - EDIT_TOL)) return { ok: false, why: 'end' };
  const [h1, h2] = cutEdge(e, [s]);
  const out = clonePts(pts);
  if (h1.bu) out[side].b = h1.bu; else delete out[side].b;
  out.splice(side + 1, 0, { x: h2.a.x, y: h2.a.y, ...(h2.bu ? { b: h2.bu } : {}), ...(out[side].h ? { h: 1 } : {}) });
  return { ok: true, parcel: edited(parcel, out), index: side + 1 };
}

/** Corner `i` taken out: its two sides become one straight side. → { ok, parcel } | { ok: false, why: 'joined' | 'few' | 'corner' | 'cross' } */
export function removeCorner(parcel, i) {
  if (parcel?.members?.length) return { ok: false, why: 'joined' };
  const pts = parcel?.pts;
  if (!Array.isArray(pts) || !Number.isInteger(i) || i < 0 || i >= pts.length) return { ok: false, why: 'corner' };
  if (pts.length <= 3) return { ok: false, why: 'few' };
  const out = clonePts(pts), prev = (i + out.length - 1) % out.length;
  delete out[prev].b;
  out.splice(i, 1);
  const bad = sound(pts, out);
  return bad ? { ok: false, why: bad } : { ok: true, parcel: edited(parcel, out, { dropPob: i === 0 }), pobMoved: i === 0 };
}

/**
 * Side `side` taken out: the two sides beside it are run on to where they meet (straight neighbors only).
 * → { ok, parcel } | { ok: false, why: 'joined' | 'few' | 'side' | 'curved' | 'parallel' | 'behind' | 'cross' }
 */
export function removeSide(parcel, side) {
  if (parcel?.members?.length) return { ok: false, why: 'joined' };
  const pts = parcel?.pts;
  if (!Array.isArray(pts) || !Number.isInteger(side) || side < 0 || side >= pts.length) return { ok: false, why: 'side' };
  const n = pts.length;
  if (n <= 3) return { ok: false, why: 'few' };
  const ia = (side + n - 1) % n, ib = side, ic = (side + 1) % n, id = (side + 2) % n, A = pts[ia], B = pts[ib], C = pts[ic], D = pts[id];
  if (A.b || C.b) return { ok: false, why: 'curved' };
  const ux = B.x - A.x, uy = B.y - A.y, vx = D.x - C.x, vy = D.y - C.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), den = ux * vy - uy * vx;
  if (!(lu > 0 && lv > 0) || Math.abs(den) <= 1e-9 * lu * lv) return { ok: false, why: 'parallel' };
  const t = ((C.x - A.x) * vy - (C.y - A.y) * vx) / den, u = ((C.x - A.x) * uy - (C.y - A.y) * ux) / den;   // X = A + t·u = C + u·v
  if (t < 1 - EDIT_TOL / lu || u > EDIT_TOL / lv) return { ok: false, why: 'behind' };
  const X = { x: A.x + t * ux, y: A.y + t * uy };
  const out = clonePts(pts);
  const keep = ic === 0 ? ic : ib, drop = ic === 0 ? ib : ic;   // the first corner stays the first corner
  out[keep] = { x: X.x, y: X.y };
  out.splice(drop, 1);
  const bad = sound(pts, out);
  return bad ? { ok: false, why: bad } : { ok: true, parcel: edited(parcel, out, { dropPob: keep === 0 }), pobMoved: keep === 0 };
}

/** The side nearest to point p: { side, dist (to the side itself), s (how far along it the nearest point is), at (that point) } | null. */
export function nearestSide(pts, p) {
  let best = null;
  edgesOf(pts).forEach((e, side) => {
    const len = edgeLength(e);
    let s = Math.max(0, Math.min(len, paramOf(e, p)));
    if (e.bu) {   // off the arc's span the nearest end is the answer
      const c = arcOf(e.a, e.b, e.bu), raw = paramOf(e, p);
      if (raw > len) s = raw - len < (c.R * TAU - len) / 2 ? len : 0;
    }
    const at = pointAlong(e, s), dist = Math.hypot(at.x - p.x, at.y - p.y);
    if (!best || dist < best.dist) best = { side, dist, s, at };
  });
  return best;
}
/** The corner nearest to point p: { i, dist } | null. */
export function nearestCorner(pts, p) {
  let best = null;
  pts.forEach((q, i) => { const dist = Math.hypot(q.x - p.x, q.y - p.y); if (!best || dist < best.dist) best = { i, dist }; });
  return best;
}

// ---- joined parcels
/** Two outlines (both counter-clockwise) run into one along the sides they share. → { ok, pts } | { ok: false, why: 'apart' | 'touch' | 'hole' | 'overlap' } */
function joinRings(a, b) {
  let ea = edgesOf(a), eb = edgesOf(b);
  ea = splitAt(ea, b); eb = splitAt(eb, a);
  const shared = new Set(), sharedB = new Set();
  ea.forEach((e, i) => eb.forEach((f, j) => {
    if (sharedB.has(j) || shared.has(i) || !near(e.a, f.b) || !near(e.b, f.a)) return;
    if (Math.abs(e.bu + f.bu) > 1e-6) return;
    shared.add(i); sharedB.add(j);
  }));
  if (!shared.size) return { ok: false, why: 'apart' };
  const left = [...ea.filter((_, i) => !shared.has(i)), ...eb.filter((_, j) => !sharedB.has(j))];
  if (!left.length) return { ok: false, why: 'overlap' };
  const verts = [];
  const vid = (p) => { let k = verts.findIndex((q) => near(p, q)); if (k < 0) { k = verts.length; verts.push({ x: p.x, y: p.y }); } return k; };
  const es = left.map((e) => ({ ...e, i: vid(e.a), j: vid(e.b) }));
  const outs = new Map();
  for (const e of es) outs.set(e.i, [...(outs.get(e.i) || []), e]);
  if ([...outs.values()].some((l) => l.length > 1)) return { ok: false, why: 'touch' };
  const startAt = es.find((e) => near(e.a, a[0])) || es[0], ring = [];
  let e = startAt;
  do { ring.push(e); e = outs.get(e.j)?.[0]; } while (e && e !== startAt && ring.length <= es.length);
  if (e !== startAt) return { ok: false, why: 'hole' };
  if (ring.length < es.length) return { ok: false, why: 'hole' };
  const pts = tidyRing(ring.map((x) => (x.bu ? { x: x.a.x, y: x.a.y, b: x.bu } : { x: x.a.x, y: x.a.y })));
  const sum = parcelArea(a) + parcelArea(b), got = signedParcelArea(pts);
  if (!(got > 0) || Math.abs(got - sum) > 1e-6 * sum + 1e-6 || crosses(flattenOutline(pts, sagOf(pts)))) return { ok: false, why: 'overlap' };
  return { ok: true, pts };
}
const sharedPrefix = (names) => { const s = names.map(splitNumber); return s.every((x) => x && x.prefix === s[0].prefix) ? s : null; };
/**
 * Join parcels that share boundary runs into one, keeping them as its members (2 to MAX_MEMBERS; members of a joined parcel join
 * as its own members). The outline runs the way the first parcel's does, from its first corner when that stays a corner.
 * The name is the lowest lot number of a series the parcels share, else the names joined with " + "; the style is the first's.
 * → { ok: true, parcel } (id null: the caller gives one) | { ok: false, why: 'few' | 'many' | 'apart' | 'touch' | 'hole' | 'overlap' | 'bad' }
 */
export function joinParcels(list) {
  if (!Array.isArray(list) || list.length < 2) return { ok: false, why: 'few' };
  const ps = list.map((p) => cleanParcel(p)), flat = [];
  if (ps.some((p) => !p || p.pts.length < 3)) return { ok: false, why: 'bad' };
  for (const p of ps) { if (p.members) flat.push(...p.members.map(clonePcl)); else flat.push(clonePcl(p)); }
  if (flat.length > MAX_MEMBERS) return { ok: false, why: 'many' };
  const ccw = (p) => (signedParcelArea(p.pts) > 0 ? clonePts(p.pts) : reverseRing(p.pts));
  const firstCcw = signedParcelArea(ps[0].pts) > 0;
  let acc = ccw(ps[0]), rest = ps.slice(1).map(ccw), why = 'apart';
  while (rest.length) {
    let hit = -1;
    for (let k = 0; k < rest.length && hit < 0; k++) {
      const r = joinRings(acc, rest[k]);
      if (r.ok) { acc = r.pts; hit = k; } else if (r.why !== 'apart') return r;
    }
    if (hit < 0) return { ok: false, why };
    rest.splice(hit, 1);
  }
  const pts = firstCcw ? acc : reverseRing(acc);
  const s = sharedPrefix(ps.map((p) => p.name));
  const name = s ? ps[s.reduce((m, x, i) => (x.n < s[m].n ? i : m), 0)].name : ps.map((p) => p.name).join(' + ').slice(0, 120);
  const { pts: _p, id: _i, name: _n, pob: _b, members: _m, ...style } = clonePcl(ps[0]);
  return { ok: true, parcel: { id: null, name, pts: outOf(pts), ...style, members: flat } };
}
/** A joined parcel's members, as they were joined (ids, names, styles) → { ok: true, parcels } | { ok: false, why: 'single' } */
export function takeApart(parcel) {
  return parcel?.members?.length >= 2 ? { ok: true, parcels: parcel.members.map(clonePcl) } : { ok: false, why: 'single' };
}
/** The lines between a joined parcel's members that are not on its outer outline: [{ a, b, bu }] (once each). */
export function memberLines(parcel) {
  if (!parcel.members?.length) return [];
  const all = parcel.members.flatMap((m) => m.pts), outer = edgesOf(parcel.pts), verts = [...all, ...parcel.pts];
  const onOuter = (p) => outer.some((e) => {
    if (near(p, e.a) || near(p, e.b)) return true;
    return along(e, p, EDIT_TOL) !== null;
  });
  const seen = new Set(), out = [];
  for (const m of parcel.members) {
    for (const e of splitAt(edgesOf(m.pts), verts)) {
      const mid = pointAlong(e, edgeLength(e) / 2);
      if (onOuter(mid)) continue;
      const k = [e.a, e.b].map((p) => Math.round(p.x / EDIT_TOL) + ',' + Math.round(p.y / EDIT_TOL)).sort().join('|');
      if (seen.has(k)) continue;
      seen.add(k); out.push(e);
    }
  }
  return out;
}

// ------------------------------------------------------------------ the legal description
const lenWord = (units) => (units === 'm' ? t('pc.lw.m') : t('pc.lw.ft'));
export function areaWords(a, units) {
  return units === 'm'
    ? t('pc.area.m', { a: grouped(a, 0), ha: fixed(a / 10000, 4) })
    : t('pc.area.ft', { a: grouped(a, 0), ac: fixed(a / 43560, 3) });
}
export function legalDescription(parcel, { units = 'ft', pob = null } = {}) {
  const pts = parcel.pts, cs = courses(pts), L = lenWord(units), d = (v) => fixed(v, 2) + ' ' + L;
  const start = pob || t('pc.pob.at', { n: fixed(pts[0].y, 3), e: fixed(pts[0].x, 3) });
  const parts = cs.map((c, i) => {
    const last = i === cs.length - 1;
    const s = c.kind === 'line'
      ? t('pc.call.line', { b: bearing(c.dir), d: d(c.dist) })
      : t(c.turn > 0 ? 'pc.call.left' : 'pc.call.right', { r: d(c.R), l: d(c.L), delta: dms((c.delta * 180) / Math.PI), cb: bearing(c.chordDir), cd: d(c.chord) });
    return t('pc.thence', { call: s }) + (last ? ' ' + t('pc.to.pob') + '.' : ';');
  });
  return [parcel.name, '', t('pc.begin', { at: start }) + ';', ...parts, '', t('pc.containing', { area: areaWords(parcelArea(pts), units) })].join('\n');
}

// ------------------------------------------------------------------ plan labels
/** A length as the plan labels and the course table write it. */
export const labelLength = (v, units = 'ft') => fixed(v, 2) + (units !== 'm' ? "'" : ' m');

/** Lines and arcs on V-PROP; on V-PROP-TEXT each course's bearing and distance (a curve's radius, length and central
 *  angle) along it, outside the parcel, reading from left to right; the name and area at the middle. */
export function parcelLabels(parcel, { units = 'ft', unitPerMm = 1 } = {}) {
  const items = [], pts = parcel.pts, cs = courses(pts), U = unitOf(units), ft = units !== 'm';
  const len = (v) => labelLength(v, units);
  const ccw = signedParcelArea(pts) > 0;   // the outside is to the right of travel for a counter-clockwise outline
  for (const c of cs) {
    if (c.from.h) continue;   // s-3194: a side left open (a right of way's end line) or not drawn: no line, no label
    if (c.kind === 'line') items.push({ layer: 'V-PROP', kind: 'poly', pts: [c.from, c.to] });
    else {
      const a0 = Math.atan2(c.from.y - c.c.y, c.from.x - c.c.x), a1 = Math.atan2(c.to.y - c.c.y, c.to.x - c.c.x);
      items.push({ layer: 'V-PROP', kind: 'arc', c: c.c, r: c.R, a0: c.turn > 0 ? a0 : a1, a1: c.turn > 0 ? a1 : a0 });
    }
    // the label sits off the middle of the course, outside the parcel
    let mid, dir;
    if (c.kind === 'line') { mid = { x: (c.from.x + c.to.x) / 2, y: (c.from.y + c.to.y) / 2 }; dir = c.dir; }
    else { const am = Math.atan2(c.from.y - c.c.y, c.from.x - c.c.x) + (c.turn * c.delta) / 2; mid = { x: c.c.x + c.R * Math.cos(am), y: c.c.y + c.R * Math.sin(am) }; dir = am + (c.turn * Math.PI) / 2; }
    const out = dir + (ccw ? -Math.PI / 2 : Math.PI / 2), off = 1.6 * unitPerMm;
    let rot = dir;
    if (Math.cos(rot) < -1e-9 || (Math.abs(Math.cos(rot)) <= 1e-9 && Math.sin(rot) < 0)) rot += Math.PI;   // read from the left or from below
    const text = c.kind === 'line' ? bearing(c.dir) + '  ' + len(c.dist) : 'R=' + len(c.R) + '  L=' + len(c.L) + '  Delta=' + dms((c.delta * 180) / Math.PI);   // no Δ: the PDF's text is WinAnsi
    items.push({ layer: 'V-PROP-TEXT', kind: 'text', x: mid.x + Math.cos(out) * off, y: mid.y + Math.sin(out) * off, rot, mm: 1.6, align: 'center', middle: true, text });
  }
  const ctr = centroid(pts), a = parcelArea(pts);
  items.push({ layer: 'V-PROP-TEXT', kind: 'text', x: ctr.x, y: ctr.y + 1.6 * unitPerMm, rot: 0, mm: 2.2, align: 'center', middle: true, text: parcel.name, mask: true });
  items.push({ layer: 'V-PROP-TEXT', kind: 'text', x: ctr.x, y: ctr.y - 1.6 * unitPerMm, rot: 0, mm: 1.8, align: 'center', middle: true,
    text: grouped(a, 0) + ' ' + U.area + '  ' + (ft ? fixed(a / 43560, 3) + ' ac' : fixed(a / 10000, 4) + ' ha'), mask: true });
  if (parcel.members?.length) {   // a joined parcel (0.16 MW.1061): the count, the lines between the members (dashed, half weight) and each member's own name
    items.push({ layer: 'V-PROP-TEXT', kind: 'text', x: ctr.x, y: ctr.y - 4.2 * unitPerMm, rot: 0, mm: 1.8, align: 'center', middle: true, text: t('pc.joined.count', { n: parcel.members.length }), mask: true });
    for (const e of memberLines(parcel)) {
      if (e.bu) { const c = arcOf(e.a, e.b, e.bu), a0 = Math.atan2(e.a.y - c.c.y, e.a.x - c.c.x), a1 = Math.atan2(e.b.y - c.c.y, e.b.x - c.c.x); items.push({ layer: 'V-PROP', kind: 'arc', c: c.c, r: c.R, a0: c.turn > 0 ? a0 : a1, a1: c.turn > 0 ? a1 : a0, inner: true, dashed: true, dash: [3, 2] }); }
      else items.push({ layer: 'V-PROP', kind: 'poly', pts: [e.a, e.b], inner: true, dashed: true, dash: [3, 2] });
    }
    for (const m of parcel.members) { const q = centroid(m.pts); items.push({ layer: 'V-PROP-TEXT', kind: 'text', x: q.x, y: q.y, rot: 0, mm: 1.3, align: 'center', middle: true, text: m.name, mask: true, member: true }); }
  }
  return items;
}
export function centroid(pts) {
  if (pts.some((p) => Math.abs(p.b) > 1)) pts = flattenOutline(pts, sagOf(pts));   // past 180° most of the land may lie outside the corners' polygon
  const A = signedArea(pts);
  if (Math.abs(A) < 1e-12) return { x: pts.reduce((m, p) => m + p.x, 0) / pts.length, y: pts.reduce((m, p) => m + p.y, 0) / pts.length };
  let cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], k = p.x * q.y - q.x * p.y; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k; }
  return { x: cx / (6 * A), y: cy / (6 * A) };
}
