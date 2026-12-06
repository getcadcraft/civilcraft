/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vehicle.js — the vehicle pack format and the three vehicle kinds (SW.2). A vehicle is DATA: a pack is a JSON file the Library delivers.
 *
 *   { format: 'cadcraft-vehicle-pack', version: 1, id, name, source: { title, note }, vehicles: [ vehicle… ] }
 *   vehicle (SI: metres, degrees; every pack entry says `verified` — false means "placeholder, check against the standard you design to"):
 *     common   key, name, kind 'road'|'aircraft'|'rail', verified, source (where the figures come from), note?
 *     road     width, front, wheelbase, rear, track, maxSteer, trailers: [{ hitch, wheelbase, front, rear, width, track, maxArticulation }]
 *              (the same fields as CivilCraft's own swept path vehicle, so the core solver runs it as it is)
 *     aircraft length, span, noseToMain (nose gear to the centre of the main gear), noseToNose (tip of the nose ahead of the nose gear),
 *              track (main gear), fuselage (width), maxNoseSteer, points: [{ name, ahead, side }] (further points to follow: wing tips,
 *              tail, engine pods; `ahead` = metres ahead (+) or behind (-) of the MAIN gear, `side` = metres left (+) of the centreline)
 *     rail     width, bogies (distance between the bogie centres), front, rear (body ends beyond the end bogie centres), cars (1–8),
 *              gap (between the end bogie centres of neighbouring cars), gauge (mm, a note)
 *   figures (optional, 0.12 DC.127): { <field>: { value, unit, source: { document, section, url, read_on }, checked: false } } — a figure copied
 *     from a published text, with where it was read. `checked` is always false in a pack: only a person's tick (kept apart from the pack by
 *     the add-on, `figureStatus`) makes a figure checked, and a vehicle that carries figures is never shown as verified by the file alone.
 *   cleanPack(raw) → { ok, pack, problems[] } — untrusted: a bad vehicle is dropped and said, never half-kept.
 *   toUnits(vehicle, units) → the vehicle with its lengths in 'ft' or 'm'.
 */
import { fin } from './geom.js';
import { msg } from './messages.js';

export const FORMAT = 'cadcraft-vehicle-pack';
export const KINDS = ['road', 'aircraft', 'rail'];
export const MAX_TRAILERS = 3;
/** The figure fields a vehicle must cite to be shown as checked (SW.2). */
export const FIGURES = { road: ['width', 'front', 'wheelbase', 'rear', 'track', 'maxSteer'], aircraft: ['length', 'span', 'noseToMain', 'noseToNose', 'track', 'fuselage', 'maxNoseSteer'], rail: ['width', 'bogies', 'front', 'rear', 'gap'] };
const FT = 1 / 0.3048;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => (fin(v) && v >= lo && v <= hi ? v : null);

/** Units a pack figure may carry. */
export const FIGURE_UNITS = ['m', 'mm', 'deg', 'kg', 't', 'count', 'ratio'];
/**
 * One cited figure → { field, value, unit, source: { document, section, url, read_on }, checked: false }, or { error }. A figure with no
 * document, no section, no https link or no valid read-on date (YYYY-MM-DD, not in the future) is refused: a number whose source cannot be
 * found again is not a figure. `checked` in the file is ignored: it is always false here.
 */
export function cleanFigure(field, o, today = new Date().toISOString().slice(0, 10)) {
  if (!/^[A-Za-z][A-Za-z0-9.]{0,40}$/.test(String(field))) return { error: msg('sp.lib.fig.name') };
  if (!o || typeof o !== 'object') return { error: msg('sp.lib.fig.not_object') };
  if (!fin(o.value)) return { error: msg('sp.lib.fig.not_number') };
  if (!FIGURE_UNITS.includes(o.unit)) return { error: msg('sp.lib.fig.unit', { units: FIGURE_UNITS.join(', ') }) };
  const s = o.source && typeof o.source === 'object' ? o.source : {};
  const document = clean(s.document, 200), section = clean(s.section, 120), url = clean(s.url, 300), read_on = clean(s.read_on, 10);
  if (!document) return { error: msg('sp.lib.fig.no_document') };
  if (!section) return { error: msg('sp.lib.fig.no_section') };
  if (!/^https:\/\/[^\s]+$/.test(url)) return { error: msg('sp.lib.fig.url') };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(read_on) || Number.isNaN(Date.parse(read_on)) || read_on > today) return { error: msg('sp.lib.fig.read_on') };
  return { field: String(field), value: o.value, unit: o.unit, source: { document, section, url, read_on }, checked: false };
}
/**
 * How many of a vehicle's cited figures a person has ticked. `ticks` = { '<packId>/<vehicleKey>/<field>': 'YYYY-MM-DD' } (kept by the add-on).
 * → { total, checked, unchecked: [field…], all }  (`all` is false for a vehicle with no figures: nothing was checked).
 */
export function figureStatus(packId, vehicle, ticks = {}) {
  const f = vehicle.figures || [];
  const unchecked = f.filter((x) => !ticks[packId + '/' + vehicle.key + '/' + x.field]).map((x) => x.field);
  return { total: f.length, checked: f.length - unchecked.length, unchecked, all: f.length > 0 && unchecked.length === 0 };
}

/** One vehicle → the clean vehicle, or { error }. */
export function cleanVehicle(o) {
  if (!o || typeof o !== 'object') return { error: msg('sp.lib.veh.not_object') };
  const key = clean(o.key, 40);
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(key)) return { error: msg('sp.lib.veh.key') };
  const kind = o.kind;
  if (!KINDS.includes(kind)) return { error: msg('sp.lib.veh.kind') };
  const v = { key, name: clean(o.name, 80) || key, kind, verified: o.verified === true, source: clean(o.source, 200), note: clean(o.note, 300) };
  const miss = (f) => ({ error: msg('sp.lib.veh.range', { field: f }) });
  if (kind === 'road') {
    const f = { width: num(o.width, 0.5, 5), front: num(o.front, 0, 15), wheelbase: num(o.wheelbase, 0.5, 30), rear: num(o.rear, 0, 20), track: num(o.track, 0, 5), maxSteer: num(o.maxSteer, 1, 89) };
    for (const [k, x] of Object.entries(f)) if (x === null) return miss(k);
    Object.assign(v, f); v.track = Math.min(v.track, v.width); v.trailers = [];
    for (const t0 of (Array.isArray(o.trailers) ? o.trailers : []).slice(0, MAX_TRAILERS)) {
      const t = { hitch: fin(t0?.hitch) && Math.abs(t0.hitch) < 30 ? t0.hitch : null, wheelbase: num(t0?.wheelbase, 0.5, 40), front: num(t0?.front, 0, 15), rear: num(t0?.rear, 0, 20), width: num(t0?.width, 0.5, 5), track: num(t0?.track, 0, 5), maxArticulation: num(t0?.maxArticulation, 1, 180) };
      for (const [k, x] of Object.entries(t)) if (x === null) return miss('trailer ' + k);
      t.track = Math.min(t.track, t.width); v.trailers.push(t);
    }
  } else if (kind === 'aircraft') {
    const f = { length: num(o.length, 3, 90), span: num(o.span, 3, 100), noseToMain: num(o.noseToMain, 1, 40), noseToNose: num(o.noseToNose, 0, 20), track: num(o.track, 0.5, 20), fuselage: num(o.fuselage, 0.5, 10), maxNoseSteer: num(o.maxNoseSteer, 1, 89) };
    for (const [k, x] of Object.entries(f)) if (x === null) return miss(k);
    Object.assign(v, f); v.points = [];
    // SW.7 (0.13): optional, for the FAA taxiway groups: the cockpit to main gear distance and the outer-to-outer main gear width (metres); both or neither are used
    const cmg = num(o.cmg, 1, 60), mgw = num(o.mgw, 0.5, 20);
    if (cmg !== null) v.cmg = cmg; if (mgw !== null) v.mgw = mgw;
    for (const p of (Array.isArray(o.points) ? o.points : []).slice(0, 12)) {
      const q = { name: clean(p?.name, 40), ahead: num(p?.ahead, -80, 80), side: num(p?.side, -60, 60) };
      if (!q.name || q.ahead === null || q.side === null) return miss('point');
      v.points.push(q);
    }
  } else {
    const f = { width: num(o.width, 1, 5), bogies: num(o.bogies, 1, 30), front: num(o.front, 0, 15), rear: num(o.rear, 0, 15), cars: num(o.cars, 1, 8), gap: num(o.gap, 0, 10) };
    for (const [k, x] of Object.entries(f)) if (x === null) return miss(k);
    if (!Number.isInteger(f.cars)) return miss('cars');
    Object.assign(v, f); v.gauge = num(o.gauge, 500, 2000) ?? 1435;
  }
  // citations: { field: 'document, clause or table' }. A vehicle is "checked" only when it says so AND every figure field cites its source;
  // anything else is a placeholder and says which figures have no source (SW.2: every dimension cited or marked a placeholder)
  const cite = {};
  if (o.cite && typeof o.cite === 'object') for (const k of Object.keys(o.cite).slice(0, 60)) { const c = clean(o.cite[k], 160); if (/^[A-Za-z][A-Za-z0-9.]{0,30}$/.test(k) && c) cite[k] = c; }
  v.cite = cite;
  // cited figures (DC.127): a bad one is dropped and said on the vehicle, never half-kept; the file's own `verified` cannot lift a vehicle that has them
  v.figures = []; v.figureProblems = [];
  // a pack writes them as a map { field: figure }; a cleaned vehicle (saved by the editor, shown in its box) holds the list [{ field, ...figure }]: both read back
  const entries = Array.isArray(o.figures) ? o.figures.slice(0, 80).map((x) => [x && x.field, x]) : o.figures && typeof o.figures === 'object' ? Object.keys(o.figures).slice(0, 80).map((k) => [k, o.figures[k]]) : [];
  for (const [k, x] of entries) { const r = cleanFigure(k, x); if (r.error) v.figureProblems.push(k + ': ' + r.error); else v.figures.push(r); }
  if (v.figures.length) v.verified = false;
  v.uncited = FIGURES[kind].filter((f) => !cite[f]);
  if (kind === 'road') v.trailers.forEach((t, i) => { for (const f of ['hitch', 'wheelbase', 'front', 'rear', 'width', 'track', 'maxArticulation']) if (!cite['trailer' + (i + 1) + '.' + f]) v.uncited.push('trailer' + (i + 1) + '.' + f); });
  if (v.verified && (v.uncited.length || !v.source)) { v.verified = false; v.note = clean((v.note ? v.note + ' ' : '') + (v.source ? msg('sp.lib.veh.unsourced', { list: v.uncited.join(', ') }) : msg('sp.lib.veh.no_source')), 300); }
  return v;
}

export function cleanPack(raw) {
  const problems = [];
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT || raw.version !== 1) return { ok: false, pack: null, problems: [msg('sp.lib.pack.format', { format: FORMAT })] };
  const id = clean(raw.id, 64);
  if (!/^[a-z][a-z0-9.-]{1,63}$/.test(id)) return { ok: false, pack: null, problems: [msg('sp.lib.pack.id')] };
  const pack = { id, name: clean(raw.name, 80) || id, source: { title: clean(raw.source?.title, 200), note: clean(raw.source?.note, 400) }, vehicles: [] };
  const seen = new Set();
  (Array.isArray(raw.vehicles) ? raw.vehicles : []).slice(0, 200).forEach((o, i) => {
    const v = cleanVehicle(o);
    if (v.error) problems.push('vehicle ' + (i + 1) + (o?.key ? ' (' + clean(o.key, 40) + ')' : '') + ': ' + v.error);
    else if (seen.has(v.key)) problems.push(msg('sp.lib.pack.dup', { key: v.key }));
    else { seen.add(v.key); pack.vehicles.push(v); }
  });
  return { ok: pack.vehicles.length > 0, pack, problems };
}

const L = (x, f) => x * f;
/** The vehicle with every length in 'ft' or 'm' (angles stay degrees). Packs are metres. */
export function toUnits(v, units) {
  const f = units === 'ft' ? FT : 1;
  if (v.kind === 'road') return { ...v, width: L(v.width, f), front: L(v.front, f), wheelbase: L(v.wheelbase, f), rear: L(v.rear, f), track: L(v.track, f),
    trailers: v.trailers.map((t) => ({ ...t, hitch: L(t.hitch, f), wheelbase: L(t.wheelbase, f), front: L(t.front, f), rear: L(t.rear, f), width: L(t.width, f), track: L(t.track, f) })) };
  if (v.kind === 'aircraft') return { ...v, length: L(v.length, f), span: L(v.span, f), noseToMain: L(v.noseToMain, f), noseToNose: L(v.noseToNose, f), track: L(v.track, f), fuselage: L(v.fuselage, f), ...(v.cmg != null ? { cmg: L(v.cmg, f) } : {}), ...(v.mgw != null ? { mgw: L(v.mgw, f) } : {}),
    points: v.points.map((p) => ({ ...p, ahead: L(p.ahead, f), side: L(p.side, f) })) };
  return { ...v, width: L(v.width, f), bogies: L(v.bogies, f), front: L(v.front, f), rear: L(v.rear, f), gap: L(v.gap, f) };
}
/** The CivilCraft swept path solver's own vehicle for a road vehicle, or for an aircraft's centre body (nose gear steers, main gear is the "rear axle"). */
export function coreVehicle(v, units = 'm') {
  const u = toUnits(v, units);
  if (u.kind === 'road') return { name: u.name, width: u.width, front: u.front, wheelbase: u.wheelbase, rear: u.rear, track: u.track, maxSteer: u.maxSteer, trailers: u.trailers.map((t) => ({ ...t })) };
  if (u.kind === 'aircraft') return { name: u.name, width: u.fuselage, front: u.noseToNose, wheelbase: u.noseToMain, rear: Math.max(0, u.length - u.noseToNose - u.noseToMain), track: u.track, maxSteer: u.maxNoseSteer, trailers: [] };
  return null;
}
