/* SPDX-License-Identifier: Apache-2.0 */
/**
 * catalog.js — the device catalogue format of the Control panel layout add-on (0.12 EC.2.2) and the generic starter set. DOM-free, millimetres.
 *
 * A catalogue file ("cadcraft-devices", version 1) is JSON: { format, version, name, source, devices: [device] }. A device:
 *   id (a-z 0-9 . _ -), name, kind, mount ('rail' | 'plate' | 'door'), w h d (outside size, mm: width across the rail, height, depth out from the mounting surface),
 *   modules (width in 17.5 mm modules, optional), loss (W, optional), weight (kg, optional), mfr, part (text, optional),
 *   pins:   [{ label, x, y }]       connection points on the FRONT face, mm from the centre of the device (x right, y up)
 *   shape2d:[{ t:'rect', x, y, w, h } | { t:'line', x1, y1, x2, y2 } | { t:'circle', x, y, r } | { t:'text', x, y, h, s }]   the front view, mm from the centre
 *   body3d: [{ x, y, z, w, h, d }]  boxes: (x, y) = centre of the box seen from the front, z = distance of the box's BACK face from the mounting surface
 *                                   (z starts at 0 at the device's back), w h d = its size. Several boxes make a stepped body.
 *   generic: true when the values are typical, not any maker's
 * A person adds their own makers' devices by writing this file (or by editing a copy of the starter set): nothing from any maker is bundled.
 *
 *   FORMAT · VERSION · cleanDevice(d) → device | null · cleanCatalog(obj) → catalogue · readCatalog(text) → { ok, catalog, error, dropped }
 *   toText(catalog) · STARTER (the generic set, built on first use: starterCatalog()) · find(catalog, id) · kinds(catalog)
 *   deviceForSymbol(symbolKey) → starter device id | ''
 *   defaultShape(d) → shape2d · defaultBody(d) → body3d  (used when a device has none)
 */
export const FORMAT = 'cadcraft-devices';
export const VERSION = 1;

const num = (v, lo, hi) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const str = (v, max = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const ID = /^[a-z0-9][a-z0-9._-]{0,47}$/;
export const MOUNTS = ['rail', 'plate', 'door'];

/** A front view when the file gives none: the outline, a lower label strip, and the module lines of a rail device. */
export function defaultShape(d) {
  const out = [{ t: 'rect', x: 0, y: 0, w: d.w, h: d.h }];
  if (d.mount === 'door') out.push({ t: 'circle', x: 0, y: 0, r: Math.min(d.w, d.h) * 0.32 });
  else out.push({ t: 'line', x1: -d.w / 2, y1: -d.h * 0.28, x2: d.w / 2, y2: -d.h * 0.28 });
  return out;
}
/** A stepped body when the file gives none: a full-size foot, and a narrower front part (typical of a rail device's shape). */
export function defaultBody(d) {
  if (d.mount === 'door') return [{ x: 0, y: 0, z: 0, w: d.w, h: d.h, d: d.d }];
  const foot = d.d * 0.55;
  return [{ x: 0, y: 0, z: 0, w: d.w, h: d.h, d: foot }, { x: 0, y: 0, z: foot, w: d.w * 0.86, h: d.h * 0.62, d: d.d - foot }];
}

export function cleanDevice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = str(raw.id, 48).toLowerCase();
  const w = num(raw.w, 1, 3000), h = num(raw.h, 1, 3000), d = num(raw.d, 1, 1500);
  if (!ID.test(id) || w === null || h === null || d === null) return null;
  const mount = MOUNTS.includes(raw.mount) ? raw.mount : 'rail';
  const dev = { id, name: str(raw.name, 80) || id, kind: str(raw.kind, 30).toLowerCase() || 'generic', mount, w, h, d };
  for (const [k, lo, hi] of [['modules', 0.1, 400], ['loss', 0, 5000], ['weight', 0, 2000]]) { const v = num(raw[k], lo, hi); if (v !== null) dev[k] = v; }
  dev.mfr = str(raw.mfr, 60); dev.part = str(raw.part, 60); dev.generic = !!raw.generic;
  dev.pins = (Array.isArray(raw.pins) ? raw.pins : []).slice(0, 200).map((p) => (p && typeof p === 'object' && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) ? { label: str(p.label, 20), x: Number(p.x), y: Number(p.y) } : null)).filter(Boolean);
  const shape = [];
  for (const s of (Array.isArray(raw.shape2d) ? raw.shape2d : []).slice(0, 300)) {
    if (!s || typeof s !== 'object') continue;
    const f = (k) => Number(s[k]);
    if (s.t === 'rect' && [f('x'), f('y'), f('w'), f('h')].every(Number.isFinite) && f('w') > 0 && f('h') > 0) shape.push({ t: 'rect', x: f('x'), y: f('y'), w: f('w'), h: f('h') });
    else if (s.t === 'line' && ['x1', 'y1', 'x2', 'y2'].every((k) => Number.isFinite(f(k)))) shape.push({ t: 'line', x1: f('x1'), y1: f('y1'), x2: f('x2'), y2: f('y2') });
    else if (s.t === 'circle' && [f('x'), f('y'), f('r')].every(Number.isFinite) && f('r') > 0) shape.push({ t: 'circle', x: f('x'), y: f('y'), r: f('r') });
    else if (s.t === 'text' && [f('x'), f('y'), f('h')].every(Number.isFinite) && f('h') > 0) shape.push({ t: 'text', x: f('x'), y: f('y'), h: f('h'), s: str(s.s, 40) });
  }
  dev.shape2d = shape.length ? shape : defaultShape(dev);
  const body = [];
  for (const b of (Array.isArray(raw.body3d) ? raw.body3d : []).slice(0, 60)) {
    if (!b || typeof b !== 'object') continue;
    const v = ['x', 'y', 'z', 'w', 'h', 'd'].map((k) => Number(b[k]));
    if (v.every(Number.isFinite) && v[3] > 0 && v[4] > 0 && v[5] > 0) body.push({ x: v[0], y: v[1], z: v[2], w: v[3], h: v[4], d: v[5] });
  }
  dev.body3d = body.length ? body : defaultBody(dev);
  return dev;
}

export function cleanCatalog(obj) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const seen = new Set(), devices = [];
  let dropped = 0;
  for (const r of Array.isArray(o.devices) ? o.devices.slice(0, 2000) : []) {
    const d = cleanDevice(r);
    if (!d || seen.has(d.id)) { dropped++; continue; }
    seen.add(d.id); devices.push(d);
  }
  return { format: FORMAT, version: VERSION, name: str(o.name, 100), source: str(o.source, 200), devices, dropped };
}
export function readCatalog(text) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', catalog: null, dropped: 0 }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', catalog: null, dropped: 0 };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', catalog: null, dropped: 0 };
  const c = cleanCatalog(o);
  return { ok: true, catalog: c, error: '', dropped: c.dropped };
}
export function toText(c) { const { dropped, ...rest } = c; return JSON.stringify(rest, null, 1); }
export const find = (c, id) => (c.devices || []).find((d) => d.id === id) || null;
export const kinds = (c) => [...new Set((c.devices || []).map((d) => d.kind))].sort();

// ------------------------------------------------------------------------------------------------ the generic starter set
// Typical outside sizes of rail devices, in 17.5 mm modules (the common width of a small modular device); NOT any maker's data.
const M = 17.5;
// i18n-ignore-start: stored catalog names, the English source; the panel shows a starter device's name by its id (panelbuild.dev.<id>) and keeps this text as the fallback
const GEN = [
  // id, name, kind, mount, w, h, d, loss W, weight kg
  ['mcb-1p', 'Circuit breaker, 1 pole', 'breaker', 'rail', M, 90, 70, 2, 0.12], ['mcb-2p', 'Circuit breaker, 2 poles', 'breaker', 'rail', 2 * M, 90, 70, 4, 0.24],
  ['mcb-3p', 'Circuit breaker, 3 poles', 'breaker', 'rail', 3 * M, 90, 70, 6, 0.36], ['mcb-4p', 'Circuit breaker, 4 poles', 'breaker', 'rail', 4 * M, 90, 70, 8, 0.48],
  ['rcd-4p', 'Residual-current device, 4 poles', 'rcd', 'rail', 4 * M, 90, 70, 3, 0.45], ['mpcb', 'Motor protection breaker', 'breaker', 'rail', 45, 90, 80, 7, 0.3],
  ['contactor-s', 'Contactor, small', 'contactor', 'rail', 45, 85, 90, 3, 0.35], ['contactor-m', 'Contactor, medium', 'contactor', 'rail', 55, 85, 90, 5, 0.5],
  ['overload', 'Overload relay', 'overload', 'rail', 45, 85, 90, 4, 0.3], ['relay', 'Interface relay with socket', 'relay', 'rail', 15.5, 78, 70, 0.5, 0.05],
  ['psu-24v-5a', 'Power supply 24 V, 5 A', 'psu', 'rail', 70, 90, 60, 20, 0.5], ['psu-24v-10a', 'Power supply 24 V, 10 A', 'psu', 'rail', 90, 120, 100, 35, 0.9],
  ['plc-cpu', 'Controller, compact', 'plc', 'rail', 105, 100, 75, 8, 0.4], ['io-module', 'Input / output module', 'io', 'rail', 36, 100, 75, 2, 0.12],
  ['switch-5p', 'Network switch, 5 ports', 'network', 'rail', 25, 100, 80, 3, 0.2], ['drive-0.75kw', 'Frequency drive, 0.75 kW', 'drive', 'plate', 90, 210, 160, 30, 1.6],
  ['drive-2.2kw', 'Frequency drive, 2.2 kW', 'drive', 'plate', 110, 260, 185, 60, 2.8], ['fan-filter', 'Filter fan', 'fan', 'plate', 120, 120, 40, 14, 0.4],
  ['pushbutton', 'Pushbutton, 22 mm', 'pushbutton', 'door', 30, 30, 50, 0, 0.04], ['pilot-lamp', 'Pilot lamp, 22 mm', 'lamp', 'door', 30, 30, 45, 0.5, 0.04],
  ['selector', 'Selector switch, 22 mm', 'switch', 'door', 30, 30, 55, 0, 0.05], ['estop', 'Emergency stop, 22 mm', 'estop', 'door', 40, 40, 60, 0, 0.08],
];
// i18n-ignore-end
export function starterCatalog() {
  const devices = GEN.map(([id, name, kind, mount, w, h, d, loss, weight]) => {
    const pins = mount === 'rail' ? [{ label: 'A', x: 0, y: h / 2 - 4 }, { label: 'B', x: 0, y: -h / 2 + 4 }] : [];
    return { id, name, kind, mount, w, h, d, loss, weight, modules: mount === 'rail' ? Math.round((w / M) * 100) / 100 : undefined, generic: true, pins };
  });
  // i18n-ignore: the starter catalog's file text (name and source note), written into a saved catalog
  return cleanCatalog({ name: 'Generic starter set', source: 'typical sizes written for this add-on; not any maker\'s data', devices });
}

// ------------------------------------------------------------------------------------------------ from a schematic symbol to a starter device
// The Electrical add-on's symbol keys (a symbol key says what the thing is, never its size): the nearest generic device. Field devices have none.
const SYM = [[/^rcd/, 'rcd-4p'], [/^breaker\.motor$/, 'mpcb'], [/^overload$/, 'overload'], [/^(breaker|rcd|rcbo|fuse|disconnector)\.4p$/, 'mcb-4p'], [/^(breaker|rcd|rcbo|fuse|disconnector)\.3p$/, 'mcb-3p'], [/^(breaker|rcd|rcbo|fuse|disconnector)\.2p$/, 'mcb-2p'],
  [/^(breaker|rcbo|fuse|disconnector)$/, 'mcb-1p'], [/^transformer$/, 'psu-24v-5a'], [/^plc\./, 'plc-cpu'], [/^coil/, 'contactor-s']];
/** The starter device id for a schematic symbol key, or '' (a motor, lamp or button is in the field, not in the cabinet). */
export function deviceForSymbol(sym) { for (const [re, id] of SYM) if (re.test(String(sym))) return id; return ''; }
