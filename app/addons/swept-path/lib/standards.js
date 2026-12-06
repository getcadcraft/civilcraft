/* SPDX-License-Identifier: Apache-2.0 */
/**
 * standards.js — roundabout sight distance and entry deflection against ONE published text we could read and cite (SW.6, 0.13).
 *
 *   Source: U.S. Federal Highway Administration, "Roundabouts: An Informational Guide", FHWA-RD-00-067 (June 2000; U.S. Government work),
 *   https://www.fhwa.dot.gov/publications/research/safety/00067/00067.pdf, read in full on 2026-12-03. Page numbers are the PRINTED page numbers.
 *   It is the first edition. NCHRP Report 672 (the second edition, 2010) replaced it and may differ in these figures; it could not be read here, so a person
 *   should compare each figure below with it before anyone relies on them (the add-on says so on screen and in the listing).
 *
 * What is taken from it, each with its place:
 *   stopping sight distance      Equation 6-2a (metric, p. 159), 2.5 s perception-brake time, 3.4 m/s2 deceleration; Exhibit 6-28 (p. 159) is the table the tests check it against.
 *                                Eye height 1,080 mm, object height 600 mm (p. 160); the check here is in PLAN only: a line of sight is blocked by an obstacle line, heights are not modelled.
 *   maximum entry design speed   Exhibit 6-4 (p. 133), by site category.
 *   path radii R1 to R5          the definitions of 6.3.1 (p. 139), the order and difference rules (p. 140), R4 = central island radius + 1.5 m (p. 140),
 *                                Exhibits 6-13 (metric, p. 141) for the largest entry path radius R1 against the inscribed circle diameter, and for the radius to speed pairs.
 *   double-lane R1               "40 to 70 m ... generally preferable", design speed 35 to 45 km/h (p. 176).
 * What is NOT here: the guide's speed-radius charts (Exhibits 6-8 to 6-11) are pictures, not tables, so no figure was read from them. A speed for a radius is
 * estimated ONLY by straight lines between the radius/speed pairs printed in Exhibit 6-13, and only between pairs less than 10 m apart; anything else says "no estimate".
 * Everything is in metres and km/h inside; callers pass `units: 'ft'` and get feet back in the figures they were given.
 */
import { minRadius, pointAt, cumulative, segsCross, fin } from './geom.js';
import { msg } from './messages.js';

export const SOURCE = Object.freeze({ document: 'Roundabouts: An Informational Guide (FHWA-RD-00-067, 2000)', publisher: 'U.S. Federal Highway Administration', url: 'https://www.fhwa.dot.gov/publications/research/safety/00067/00067.pdf', read_on: '2026-12-03' });
const FT = 0.3048;
const cite = (section, page) => ({ ...SOURCE, section, page });

/** Exhibit 6-28 (p. 159): computed distances, as printed. */
export const EXHIBIT_6_28 = Object.freeze({
  metric: Object.freeze([[10, 8.1], [20, 18.5], [30, 31.2], [40, 46.2], [50, 63.4], [60, 83.0], [70, 104.9], [80, 129.0], [90, 155.5], [100, 184.2]]),   // [km/h, m]
  us: Object.freeze([[10, 46.4], [15, 77.0], [20, 112.4], [25, 152.7], [30, 197.8], [35, 247.8], [40, 302.7], [45, 362], [50, 427.2], [55, 496.7]]),    // [mph, ft]; the guide's text prints "362." for 45 mph
});
/** Exhibit 6-4 (p. 133): recommended maximum entry design speeds. */
export const ENTRY_SPEEDS = Object.freeze({
  'mini': { kmh: 25, mph: 15 }, 'urban-compact': { kmh: 25, mph: 15 }, 'urban-single': { kmh: 35, mph: 20 }, 'urban-double': { kmh: 40, mph: 25 }, 'rural-single': { kmh: 40, mph: 25 }, 'rural-double': { kmh: 50, mph: 30 },
});
/** Exhibit 6-13 (p. 141, metric): inscribed circle diameter (m) -> approximate R4 radius (m) and speed (km/h), maximum R1 radius (m) and speed (km/h). */
export const EXHIBIT_6_13 = Object.freeze({
  single: Object.freeze([[30, 11, 21, 54, 41], [35, 13, 23, 61, 43], [40, 16, 25, 69, 45], [45, 19, 26, 73, 46]]),
  double: Object.freeze([[45, 15, 24, 65, 44], [50, 17, 25, 69, 45], [55, 20, 27, 78, 47], [60, 23, 28, 83, 48], [65, 25, 29, 88, 49], [70, 28, 30, 93, 50]]),
});

/** Stopping sight distance of Equation 6-2: metres for km/h (unit 'kmh', default) or feet for mph (unit 'mph', Equation 6-2b). */
export function stoppingSightDistance(speed, unit = 'kmh') {
  if (!fin(speed) || speed < 0) return null;
  if (unit === 'mph') return { distance: 1.468 * 2.5 * speed + 1.087 * speed * speed / 11.2, unit: 'ft', source: cite('6.3.9 Stopping sight distance, Equation 6-2b', 159) };   // i18n-ignore: citation, as written (clause of the guide)
  return { distance: 0.278 * 2.5 * speed + 0.039 * speed * speed / 3.4, unit: 'm', source: cite('6.3.9 Stopping sight distance, Equation 6-2a', 159) };   // i18n-ignore: citation, as written (clause of the guide)
}

const radiusSpeedPairs = (() => {   // every (radius m, speed km/h) pair printed in Exhibit 6-13, sorted, equal radii merged
  const m = new Map();
  for (const rows of Object.values(EXHIBIT_6_13)) for (const [, r4, v4, r1, v1] of rows) { m.set(r4, v4); m.set(r1, v1); }
  return [...m].sort((a, b) => a[0] - b[0]);
})();
/** A speed (km/h) for a path radius (m), by straight lines between the printed pairs of Exhibit 6-13; null outside them or across a gap wider than 10 m. */
export function speedForRadius(r) {
  if (!fin(r)) return null;
  const P = radiusSpeedPairs;
  if (r < P[0][0] - 1e-9 || r > P[P.length - 1][0] + 1e-9) return null;
  for (let i = 1; i < P.length; i++) {
    const [r0, v0] = P[i - 1], [r1, v1] = P[i];
    if (r <= r1 + 1e-9) { if (r1 - r0 > 10 + 1e-9 && r > r0 + 1e-9 && r < r1 - 1e-9) return null; return { kmh: r1 === r0 ? v1 : v0 + (v1 - v0) * (r - r0) / (r1 - r0), estimated: true, source: cite('Exhibit 6-13 (pairs of radius and speed)', 141) }; }   // i18n-ignore: citation, as written (clause of the guide)
  }
  return null;
}
/** The largest entry path radius R1 (m) for an inscribed circle diameter (m): between the printed diameters only. lanes 'single' | 'double'. */
export function maxEntryRadius(diameter, lanes = 'single') {
  const T = EXHIBIT_6_13[lanes]; if (!T || !fin(diameter)) return null;
  if (diameter < T[0][0] - 1e-9 || diameter > T[T.length - 1][0] + 1e-9) return null;
  for (let i = 1; i < T.length; i++) if (diameter <= T[i][0] + 1e-9) { const a = T[i - 1], b = T[i], u = (diameter - a[0]) / (b[0] - a[0]); return { radius: a[3] + (b[3] - a[3]) * u, speed: a[4] + (b[4] - a[4]) * u, r4: a[1] + (b[1] - a[1]) * u, interpolated: Math.abs(diameter - a[0]) > 1e-9 && Math.abs(diameter - b[0]) > 1e-9, source: cite('Exhibit 6-13', 141) }; }
  return null;
}
/** R4, the conflicting left-turn path radius: the central island radius plus 1.5 m (5 ft), p. 140. */
export const leftTurnRadius = (islandRadius, units = 'm') => islandRadius + (units === 'ft' ? 5 : 1.5);

/**
 * R1, R2, R3 of a through path: the smallest radius of the part outside the inscribed circle before it (R1), inside it (R2), outside after it (R3).
 * centre {x, y}, radius = inscribed circle radius (same units as the path). A path that never enters the circle gives nulls.
 */
export function pathRadii(path, centre, radius, { minChord = 0.5 } = {}) {
  const P = (path || []).filter((p) => p && fin(p.x) && fin(p.y));
  const inside = P.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y) < radius);
  const a = inside.indexOf(true), b = inside.lastIndexOf(true);
  if (a < 0) return { r1: null, r2: null, r3: null };
  const r = (S) => { if (S.length < 3) return null; const v = minRadius(S, minChord); return Number.isFinite(v) ? v : Infinity; };
  return { r1: r(P.slice(0, a + 1)), r2: r(P.slice(a, b + 1)), r3: r(P.slice(b)) };
}

/**
 * The entry and path checks of 6.3.1 against the guide. radii in the caller's units ('m' or 'ft'); lanes 'single'|'double'; category a key of ENTRY_SPEEDS (optional).
 *   → { findings: [{ code, level 'ok'|'note'|'warn'|'unknown', values, source }], ok }
 * Nothing here is a pass certificate: `ok` only says no finding is a warning. A radius or diameter outside the printed tables is 'unknown', never a pass.
 */
export function entryChecks({ r1, r2, r3, r4, r5, islandRadius, diameter, lanes = 'single', category = null, units = 'm' }) {
  const k = units === 'ft' ? FT : 1, m = (v) => (fin(v) ? v * k : null);
  const R1 = m(r1), R2 = m(r2), R3 = m(r3), R5 = m(r5), D = m(diameter);
  const R4 = fin(r4) ? r4 * k : fin(islandRadius) ? leftTurnRadius(islandRadius * k, 'm') : null;
  const out = [], add = (code, level, values, section, page) => out.push({ code, level, values, source: cite(section, page) });
  const v1 = R1 != null ? speedForRadius(R1) : null, v2 = R2 != null ? speedForRadius(R2) : null, v4 = R4 != null ? speedForRadius(R4) : null, v5 = R5 != null ? speedForRadius(R5) : null;
  if (R1 != null && R2 != null) {
    if (R1 < R2) add('r1-r2', 'ok', { r1: R1, r2: R2 }, '6.3.1 path radii: desirable R1 smaller than R2', 140);   // i18n-ignore: citation, as written (clause of the guide)
    else if (v1 && v2) { const d = v1.kmh - v2.kmh; add('r1-r2', d >= 20 ? 'warn' : d >= 10 ? 'note' : 'ok', { r1: R1, r2: R2, differenceKmh: d, estimated: true }, 'R1 may exceed R2 if the speed difference is under 20 km/h, preferably under 10', 140); }   // i18n-ignore: citation, as written (clause of the guide)
    else add('r1-r2', 'unknown', { r1: R1, r2: R2 }, 'R1 larger than R2: the speed difference needs a speed for each radius; none estimated outside Exhibit 6-13', 140);   // i18n-ignore: citation, as written (clause of the guide)
  }
  if (R3 != null && (R1 != null || R2 != null)) add('r3', R3 >= Math.max(R1 ?? 0, R2 ?? 0) - 1e-9 ? 'ok' : 'warn', { r3: R3, r1: R1, r2: R2 }, 'the exit radius R3 should not be less than R1 or R2', 140);   // i18n-ignore: citation, as written (clause of the guide)
  if (R4 != null && v1 && v4) { const d = v1.kmh - v4.kmh; add('r1-r4', d > 20 ? 'warn' : d > 10 ? 'note' : 'ok', { r4: R4, differenceKmh: d, estimated: true }, 'entering and conflicting left-turn speed no more than 20 km/h apart', 140); }   // i18n-ignore: citation, as written (clause of the guide)
  if (R5 != null && v5 && v4) { const d = v5.kmh - v4.kmh; add('r5', d > 20 ? 'warn' : 'ok', { r5: R5, differenceKmh: d, estimated: true }, 'the right-turn path no more than 20 km/h above the R4 design speed', 141); }   // i18n-ignore: citation, as written (clause of the guide)
  if (R1 != null && D != null) {
    const mx = maxEntryRadius(D, lanes);
    if (!mx) add('r1-max', 'unknown', { diameter: D, lanes }, msg('sp.lib.std.exhibit_range', { lanes, from: EXHIBIT_6_13[lanes][0][0], to: EXHIBIT_6_13[lanes].at(-1)[0] }), 141);
    else add('r1-max', R1 <= mx.radius + 1e-9 ? 'ok' : 'warn', { r1: R1, max: mx.radius, interpolated: mx.interpolated }, 'largest R1 for the inscribed circle diameter (Exhibit 6-13)', 141);   // i18n-ignore: citation, as written (clause of the guide)
  }
  if (category && ENTRY_SPEEDS[category] && v1) add('entry-speed', v1.kmh <= ENTRY_SPEEDS[category].kmh + 1e-9 ? 'ok' : 'warn', { speedKmh: v1.kmh, max: ENTRY_SPEEDS[category].kmh, category, estimated: true }, 'recommended maximum entry design speed (Exhibit 6-4)', 133);   // i18n-ignore: citation, as written (clause of the guide)
  else if (category && ENTRY_SPEEDS[category] && R1 != null) add('entry-speed', 'unknown', { r1: R1, category }, 'no speed can be estimated for this R1 from the pairs printed in Exhibit 6-13', 133);   // i18n-ignore: citation, as written (clause of the guide)
  if (lanes === 'double' && R1 != null) add('double-r1', R1 >= 40 && R1 <= 70 ? 'ok' : 'note', { r1: R1 }, '6.4.3 double-lane: R1 of 40 to 70 m generally preferable', 176);   // i18n-ignore: citation, as written (clause of the guide)
  return { findings: out, ok: out.every((f) => f.level !== 'warn') };
}

/**
 * Stopping sight distance ALONG a path, in plan: from each station the line to the point `ssd` further along the path must not cross an obstacle line.
 * obstacles [{ id, name, pts, closed }]; path in the caller's units, ssd in the same units. Heights are not modelled (the guide's eye 1,080 mm and object 600 mm are heights).
 *   → { ok, blocked: [{ s, at, obstacle }], shortest: { s, distance } (the least clear sight length found), stations, length }
 */
export function sightAlong(path, ssd, obstacles, { step = null } = {}) {
  const P = (path || []).filter((p) => p && fin(p.x) && fin(p.y));
  if (P.length < 2 || !(ssd > 0)) return { ok: false, blocked: [], shortest: null, stations: 0, length: 0, error: msg('sp.lib.std.path_distance') };
  const cum = cumulative(P), L = cum[cum.length - 1], dx = step > 0 ? step : Math.max(ssd / 20, L / 2000);
  const obs = (obstacles || []).filter((o) => o && Array.isArray(o.pts) && o.pts.length >= 2);
  const hits = (a, b) => { for (const o of obs) { const n = o.pts.length, m = o.closed ? n : n - 1; for (let i = 0; i < m; i++) if (segsCross(a, b, o.pts[i], o.pts[(i + 1) % n])) return o; } return null; };
  const clearLength = (s) => {   // how far ahead of s the sight line stays clear, by halving
    const A = pointAt(P, s, cum); let lo = 0, hi = Math.min(ssd, L - s);
    if (hi <= 0) return hi;
    if (!hits(A, pointAt(P, s + hi, cum))) return hi;
    for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (hits(A, pointAt(P, s + mid, cum))) hi = mid; else lo = mid; }
    return lo;
  };
  const blocked = []; let shortest = null, stations = 0;
  for (let s = 0; s + ssd <= L + 1e-9; s += dx) {
    stations++;
    const A = pointAt(P, s, cum), B = pointAt(P, s + ssd, cum), o = hits(A, B);
    if (o) { blocked.push({ s, at: { x: A.x, y: A.y }, obstacle: o.name || o.id }); const c = clearLength(s); if (!shortest || c < shortest.distance) shortest = { s, distance: c }; }
  }
  return { ok: blocked.length === 0, blocked, shortest, stations, length: L, ssd };
}
