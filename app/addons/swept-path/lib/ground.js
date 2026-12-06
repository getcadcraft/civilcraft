/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ground.js — aircraft on a taxiway, a tug on a tow bar, a light rail car beside a platform (SW.7, 0.13).
 *
 * Aircraft: the FAA's Airport Design, Advisory Circular 150/5300-13B Change 1 (16 Aug 2024; U.S. Government work),
 *   https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC-150-5300-13B-Airport-Design-Chg1-w-errata.pdf, read in full on 2026-12-03. Printed page numbers.
 *   Table 1-4 (p. 1-15) groups an airplane into a Taxiway Design Group (TDG) from its cockpit-to-main-gear distance (CMG) and its main gear width (MGW), both outer
 *   to outer, in feet; Table 4-2 (p. 4-10) gives for each TDG the minimum straight taxiway or taxilane width, the Taxiway Edge Safety Margin (TESM) and the shoulder width.
 *   TESM (para 1.5 item 94, p. 1-12): the distance from the outer edge of the landing gear, with the nose gear on the taxiway centreline, to the pavement edge; para 4.7.1 (p. 4-19)
 *   requires fillets to keep the TESM through the turn. The swept path run already puts the NOSE GEAR on the path, so the same run answers the TESM check with the pavement edges
 *   as lines. Appendix J's fillet dimension tables by TDG are NOT entered here (not read); a drawn fillet is checked, not generated. Where Chg 1 and the 2022 text differ the
 *   Chg 1 text read here is used.
 * Tug and tow bar: a geometry of the pushback only (no standard figure): the bar lies along the nose wheel's direction from the nose gear, the tug sits in line with the bar.
 * Rail: the gap between a car body and a platform edge line, per frame; no standard's limit is applied (a gap limit is the operator's).
 */
import { polyDist, fin } from './geom.js';
import { toUnits } from './vehicle.js';
import { msg } from './messages.js';

export const SOURCE = Object.freeze({ document: 'Airport Design, Advisory Circular 150/5300-13B Change 1 (FAA, 16 Aug 2024)', publisher: 'U.S. Federal Aviation Administration', url: 'https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC-150-5300-13B-Airport-Design-Chg1-w-errata.pdf', read_on: '2026-12-03' });
const cite = (section, page) => ({ ...SOURCE, section, page });
const FT = 0.3048;

/** Table 1-4 (p. 1-15), feet: [tdg, cmgMin (excl), cmgMax, mgwMin (excl), mgwMax]. A value of 0 as a minimum includes 0. */
export const TABLE_1_4 = Object.freeze([['1A', 0, 20, 0, 15], ['1B', 20, 40, 0, 15], ['2A', 0, 40, 15, 20], ['2B', 40, 65, 0, 20], ['3', 0, 65, 20, 30], ['4', 65, 100, 0, 30], ['5', 0, 100, 30, 47], ['6', 100, 125, 0, 47]].map((r) => Object.freeze(r)));
/** Table 4-2 (p. 4-10), feet: width, TESM, shoulder. (Shoulder of a TDG 6 airplane with four engines: 40 ft, footnote 3.) */
export const TABLE_4_2 = Object.freeze({ '1A': [25, 5, 10], '1B': [25, 5, 10], '2A': [35, 7.5, 15], '2B': [35, 7.5, 15], '3': [50, 10, 20], '4': [50, 10, 20], '5': [75, 14, 30], '6': [75, 14, 30] });

/** The TDG of an airplane from its CMG and MGW (metres, or feet with units 'ft'); null when either is missing or outside Table 1-4 (CMG over 125 ft, MGW over 47 ft). */
export function tdgOf(cmg, mgw, units = 'm') {
  if (!fin(cmg) || !fin(mgw) || cmg < 0 || mgw < 0) return null;
  const c = units === 'ft' ? cmg : cmg / FT, w = units === 'ft' ? mgw : mgw / FT, e = 1e-9;
  for (const [id, c0, c1, w0, w1] of TABLE_1_4) if ((c > c0 + e || c0 === 0 && c >= 0) && c <= c1 + e && (w > w0 + e || w0 === 0 && w >= 0) && w <= w1 + e) return { tdg: id, source: cite('Table 1-4 TDG Table', '1-15') };   // i18n-ignore: citation, as written
  return null;
}
/** Table 4-2: { width, tesm, shoulder } of a TDG, in metres (default) or feet. */
export function taxiwayStandard(tdg, units = 'm') {
  const r = TABLE_4_2[tdg]; if (!r) return null;
  const k = units === 'ft' ? 1 : FT, o = { width: r[0] * k, tesm: r[1] * k, shoulder: r[2] * k, tdg, units, source: cite('Table 4-2 Design Standards Based on Taxiway Design Group (TDG)', '4-10') };   // i18n-ignore: citation, as written
  if (units === 'm') { o.width = Math.round(o.width * 10) / 10; o.tesm = Math.round(o.tesm * 10) / 10; o.shoulder = Math.round(o.shoulder * 10) / 10; }   // the table prints metres to a tenth: 7.6, 10.7, 15.2, 22.9; 1.5, 2.3, 3.0, 4.3; 3.0, 4.6, 6.1, 9.1
  return o;
}

/** The main gear of the aircraft at a frame of its run: centre, heading and the two outer ends (width mgw, else the track). */
function mainGear(frame, a, width) {
  const B = frame.bodies[0], dx = B[1].x - B[0].x, dy = B[1].y - B[0].y, d = Math.hypot(dx, dy) || 1, t = { x: dx / d, y: dy / d }, n = { x: -t.y, y: t.x };
  const rear = Math.max(0, a.length - a.noseToNose - a.noseToMain), bc = { x: (B[0].x + B[3].x) / 2, y: (B[0].y + B[3].y) / 2 };
  const c = { x: bc.x + rear * t.x, y: bc.y + rear * t.y };
  return { c, t, left: { x: c.x + n.x * width / 2, y: c.y + n.y * width / 2 }, right: { x: c.x - n.x * width / 2, y: c.y - n.y * width / 2 } };
}
/**
 * The edge margin of an aircraft run against pavement edges (lines): how close the OUTER edge of the main gear comes to each edge, and whether it is ever closer than the TESM.
 *   edgeMargins(result, vehicle, edges [{ id, name, pts, closed? }], { units, tesm })    result = run() of an aircraft; vehicle = the pack vehicle (metres)
 *   → { ok, mgw, usedTrack, tesm, edges: [{ id, name, closest, s, short: first station under the TESM or null }], tdg }
 * `tesm` in project units overrides the table's (a person's own); else Table 4-2's for the vehicle's TDG when it has cmg and mgw; else the check reports closest distances only.
 */
export function edgeMargins(result, vehicle, edges, { units = 'm', tesm = null } = {}) {
  if (!result?.ok || result.kind !== 'aircraft' || !vehicle || vehicle.kind !== 'aircraft') return { ok: false, error: msg('sp.lib.ground.aircraft_needed'), edges: [] };
  const a = toUnits(vehicle, units), usedTrack = !fin(a.mgw), width = usedTrack ? a.track : a.mgw;
  const T = tdgOf(vehicle.cmg, vehicle.mgw, 'm'), std = T ? taxiwayStandard(T.tdg, units) : null, lim = fin(tesm) && tesm > 0 ? tesm : std ? std.tesm : null;
  const out = (edges || []).filter((e) => e && Array.isArray(e.pts) && e.pts.length >= 2).map((e) => ({ id: String(e.id ?? e.name), name: String(e.name ?? e.id), pts: e.pts, closed: !!e.closed, closest: Infinity, s: null, short: null }));
  for (const f of result.frames) {
    const g = mainGear(f, a, width), seg = [g.left, g.right];
    for (const e of out) {
      const d = polyDist(seg, e.pts, e.closed);
      if (d < e.closest) { e.closest = d; e.s = f.s; }
      if (lim != null && d < lim - 1e-9 && e.short == null) e.short = f.s;
    }
  }
  return { ok: out.every((e) => e.short == null), mgw: width, usedTrack, tesm: lim, tdg: T ? T.tdg : null, standard: std, edges: out.map((e) => ({ id: e.id, name: e.name, closest: e.closest, s: e.s, short: e.short })) };
}
/** A drawn taxiway width against the minimum of Table 4-2 for the vehicle's TDG (a straight segment): { ok, width, minimum, tdg } or null with no TDG. */
export function widthCheck(vehicle, width, units = 'm') {
  const T = tdgOf(vehicle?.cmg, vehicle?.mgw, 'm'); if (!T || !fin(width)) return null;
  const s = taxiwayStandard(T.tdg, units);
  return { ok: width >= s.width - 1e-9, width, minimum: s.width, tdg: T.tdg, source: s.source };
}

/**
 * A pushback with a tug (geometry only). From an aircraft run (the nose gear is steered; its direction relative to the fuselage is the frame's `steer`), the tow bar lies along the
 * nose wheel direction from the nose gear for `bar` (project units) and the tug body, `length` x `width`, sits in line with the bar beyond its end. Adds each frame's tug body and
 * bar line to the frame (bodies[2] = the tug, extras `tow-bar` points) and the tug's outer corner traces; reports the largest nose wheel angle and, when `limit` is given (degrees,
 * from the aircraft's own tow documents, not a figure here), whether the bar ever swings past it.
 *   addTug(result, vehicle, { bar, length, width, limit, units }) → { ok, result (a new run-shaped object), maxAngle, over: first station past the limit | null }
 */
export function addTug(result, vehicle, { bar, length, width, limit = null, units = 'm' } = {}) {
  if (!result?.ok || result.kind !== 'aircraft' || !vehicle || vehicle.kind !== 'aircraft') return { ok: false, error: msg('sp.lib.ground.aircraft_needed') };
  if (![bar, length, width].every((v) => fin(v) && v > 0)) return { ok: false, error: msg('sp.lib.ground.tug_figures') };
  const a = toUnits(vehicle, units), wb = a.noseToMain;
  let maxAngle = 0, over = null;
  const frames = result.frames.map((f) => {
    const B = f.bodies[0], dx = B[1].x - B[0].x, dy = B[1].y - B[0].y, d = Math.hypot(dx, dy) || 1, th = Math.atan2(dy, dx);
    const bc = { x: (B[0].x + B[3].x) / 2, y: (B[0].y + B[3].y) / 2 }, rear = Math.max(0, a.length - a.noseToNose - a.noseToMain);
    const main = { x: bc.x + rear * dx / d, y: bc.y + rear * dy / d }, nose = { x: main.x + wb * Math.cos(th), y: main.y + wb * Math.sin(th) };
    const ang = (f.steer || 0) * Math.PI / 180, dir = th + ang, ux = Math.cos(dir), uy = Math.sin(dir), nx = -uy, ny = ux;
    const H = { x: nose.x + bar * ux, y: nose.y + bar * uy }, E = { x: H.x + length * ux, y: H.y + length * uy };
    const tug = [{ x: H.x + nx * width / 2, y: H.y + ny * width / 2 }, { x: E.x + nx * width / 2, y: E.y + ny * width / 2 }, { x: E.x - nx * width / 2, y: E.y - ny * width / 2 }, { x: H.x - nx * width / 2, y: H.y - ny * width / 2 }];
    const abs = Math.abs(f.steer || 0); if (abs > maxAngle) maxAngle = abs;
    if (limit != null && abs > limit && over == null) over = f.s;
    return { ...f, bodies: [...f.bodies, tug], extras: [...(f.extras || []), { name: 'tow-bar-nose', ...nose }, { name: 'tow-bar-tug', ...H }] };
  });
  const tr = (name, k) => ({ name, pts: frames.map((f) => ({ x: f.bodies[f.bodies.length - 1][k].x, y: f.bodies[f.bodies.length - 1][k].y })) });
  return { ok: true, maxAngle, over, result: { ...result, frames, traces: [...result.traces, tr('tug-front-left', 1), tr('tug-front-right', 2), tr('tug-rear-left', 0), tr('tug-rear-right', 3)] } };
}

/**
 * The gap between a rail car's body and a platform edge line, for every frame of a rail run: the distance from the body polygon to the line (0 when it touches or crosses).
 *   platformGap(result, platform [{x, y}…], { car = 0 }) → { frames: [{ s, gap }], min, max, at: { min: s, max: s } }   gap in project units
 * No limit is applied: a platform gap is the operator's or the regulator's to set.
 */
export function platformGap(result, platform, { car = 0 } = {}) {
  if (!result?.ok || result.kind !== 'rail' || !Array.isArray(platform) || platform.length < 2) return { ok: false, error: msg('sp.lib.ground.rail_needed'), frames: [] };
  const rows = result.frames.map((f) => ({ s: f.s, gap: f.bodies[car] ? polyDist(f.bodies[car], platform, false) : null })).filter((r) => r.gap != null);
  if (!rows.length) return { ok: false, error: msg('sp.lib.ground.no_car'), frames: [] };
  const lo = rows.reduce((m, r) => (r.gap < m.gap ? r : m)), hi = rows.reduce((m, r) => (r.gap > m.gap ? r : m));
  return { ok: true, frames: rows, min: lo.gap, max: hi.gap, at: { min: lo.s, max: hi.s } };
}
