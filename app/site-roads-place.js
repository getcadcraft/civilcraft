/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: field names of a layer are data; the layer names come in as words from the window (names). */
/**
 * site-roads-place.js — the roads "Address to site" read, as drawing layers (0.14 MW.585). No DOM; the Node test drives it (bin/test-site-roads.mjs).
 *
 *   roadLayers(layer, { origin: { lat, lon }, units: 'ft' | 'm', names: { main, local, paths, surfaces }, frame?, ground? }) → [{ name, geom, hasZ, fields, features, source }]
 *     layer    the source's layer (geojson.js readGeoJSON, longitude/latitude): features' lines with HIGHWAY, NAME, LANES, WIDTH_M, WIDTH_FROM, SURFACE, ONEWAY
 *     frame    the project's system (crs.js frame(crs)): lon/lat → project x, y. Without it the address point is (0, 0) and the project's units are metres from it.
 *     ground   (x, y) → z | null: the center lines take the ground's elevation at each vertex (draped); null = flat at 0
 *   Layers (kept apart so each can be hidden): center lines by kind (main roads, local streets, paths) and one layer of flat road surfaces (a strip of the width
 *   about each center line). Fields: NAME, HIGHWAY, LANES, WIDTH (project units), WIDTH_M, WIDTH_FROM ('tag' | 'lanes' | 'kind'), ESTIMATED ('yes' | 'no'), SURFACE, ONEWAY.
 */
import { toLocal, roadStrip as strip } from './site-context.js';
export { strip };

export const GROUP_OF = { motorway: 'main', trunk: 'main', primary: 'main', secondary: 'main', tertiary: 'main', unclassified: 'local', residential: 'local', living_street: 'local', service: 'local', pedestrian: 'paths', track: 'paths', footway: 'paths', path: 'paths', cycleway: 'paths', steps: 'paths', bridleway: 'paths' };
const FIELDS = [['NAME', 'text'], ['HIGHWAY', 'text'], ['LANES', 'number'], ['WIDTH', 'number'], ['WIDTH_M', 'number'], ['WIDTH_FROM', 'text'], ['ESTIMATED', 'text'], ['SURFACE', 'text'], ['ONEWAY', 'text']].map(([name, type]) => ({ name, type }));
const M_PER = { m: 1, ft: 0.3048 };

export function roadLayers(layer, { origin, units = 'ft', names = {}, frame = null, ground = null } = {}) {
  const per = M_PER[units] || 0.3048, toXY = (lon, lat) => { if (frame) { const [x, y] = frame.fromLonLat(lon, lat); return [x, y]; } const [mx, my] = toLocal(origin, lon, lat); return [mx / per, my / per]; };
  const groups = { main: [], local: [], paths: [] }, surfaces = [];
  for (const f of layer.features || []) {
    if (!f.g || f.g.t !== 'ln') continue;
    const p = f.p || {}, kind = String(p.highway || ''), grp = GROUP_OF[kind]; if (!grp) continue;
    const wm = Number(p.width_m), width = Number.isFinite(wm) && wm > 0 ? wm / per : 0, from = ['tag', 'lanes', 'kind'].includes(p.width_from) ? p.width_from : (Number.isFinite(wm) ? 'tag' : '');
    const attrs = { NAME: p.name ?? '', HIGHWAY: kind, LANES: Number.isFinite(Number(p.lanes)) && p.lanes !== null ? Number(p.lanes) : null, WIDTH: Math.round(width * 1000) / 1000, WIDTH_M: Number.isFinite(wm) ? wm : null, WIDTH_FROM: from, ESTIMATED: from === 'lanes' || from === 'kind' ? 'yes' : from === 'tag' ? 'no' : '', SURFACE: p.surface ?? '', ONEWAY: p.oneway === true || p.oneway === 'true' || p.oneway === 'yes' ? 'yes' : 'no' };
    const parts = f.g.c.map((part) => part.map((q) => toXY(q[0], q[1]))).filter((pl) => pl.length >= 2);
    if (!parts.length) continue;
    groups[grp].push({ g: { t: 'ln', c: parts.map((pl) => pl.map(([x, y]) => (ground ? [x, y, ground(x, y) ?? 0] : [x, y]))) }, p: attrs });
    const rings = parts.map((pl) => strip(pl, width / 2)).filter(Boolean);
    if (rings.length) surfaces.push({ g: { t: 'pg', c: rings.map((r) => [r.map(([x, y]) => (ground ? [x, y, ground(x, y) ?? 0] : [x, y]))]) }, p: attrs });
  }
  const src = { file: '', format: 'OpenStreetMap', crs: null }, out = [];
  for (const k of ['main', 'local', 'paths']) if (groups[k].length) out.push({ name: names[k] || k, geom: 'ln', hasZ: !!ground, fields: FIELDS, features: groups[k], source: src, label: 'NAME' });
  if (surfaces.length) out.push({ name: names.surfaces || 'surfaces', geom: 'pg', hasZ: !!ground, fields: FIELDS, features: surfaces, source: src });
  return out;
}
