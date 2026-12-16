/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: field names of a layer are data; the layer names come in as words from the window (names). */
/**
 * site-areas-place.js — the water and green areas "Address to site" read, as filled drawing layers (0.15 MW.799). No DOM; the Node test drives it
 * (bin/test-site-roads.mjs).
 *
 *   areaLayers(layer, { origin: { lat, lon }, units: 'ft' | 'm', names: { green, water }, frame?, ground? }) → [{ name, geom: 'pg', hasZ, color, fields, features, source }]
 *     layer    the source's layer (geojson.js readGeoJSON, longitude/latitude): polygons with area_kind, tag, name, width_m, width_from
 *     frame    the project's system (crs.js frame(crs)); without it the address point is (0, 0) and the project's units are metres/feet from it
 *     ground   (x, y) → z | null: outlines take the ground's elevation (long edges are cut into 5 m steps first so they follow it); null = flat at 0
 *   Green comes first and water over it. Outlines run counterclockwise and holes clockwise, so areas of one layer that overlap (grass inside a park)
 *   stay filled and holes stay open (the plan fills these layers with the nonzero rule).
 */
import { toLocal } from './site-context.js';

export const AREA_FIELD = 'AREA_KIND';
/** A layer this module made. */
export const isAreaLayer = (l) => l.source?.format === 'OpenStreetMap' && !!l.fields?.some((f) => f.name === AREA_FIELD);
const FIELDS = [['NAME', 'text'], [AREA_FIELD, 'text'], ['TAG', 'text'], ['WIDTH', 'number'], ['ESTIMATED', 'text']].map(([name, type]) => ({ name, type }));
const M_PER = { m: 1, ft: 0.3048 };
const STEP_M = 5, MAX_STEPS = 200;

const signed = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); } return a / 2; };

/** Heights for the points of one ring; a point off the surface takes the last height found before it (round the ring), 0 only when no point is on it. */
function draped(pts, ground) {
  const z = pts.map(([x, y]) => ground(x, y));
  let last = z.filter((v) => v !== null).pop() ?? 0;
  return pts.map(([x, y], i) => { if (z[i] !== null) last = z[i]; return [x, y, last]; });
}

export function areaLayers(layer, { origin, units = 'ft', names = {}, frame = null, ground = null } = {}) {
  const per = M_PER[units] || 0.3048, toXY = (lon, lat) => { if (frame) { const [x, y] = frame.fromLonLat(lon, lat); return [x, y]; } const [mx, my] = toLocal(origin, lon, lat); return [mx / per, my / per]; };
  const groups = { green: [], water: [] };
  const ringOf = (lonLats, hole) => {
    let pts = lonLats.map((q) => toXY(q[0], q[1]));
    const n = pts.length;
    if (n > 1 && pts[0][0] === pts[n - 1][0] && pts[0][1] === pts[n - 1][1]) pts = pts.slice(0, -1);
    if (pts.length < 3) return null;
    if ((signed(pts) < 0) !== hole) pts = pts.slice().reverse();
    if (ground) {
      const fine = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) * per) / STEP_M)));
        for (let k = 0; k < steps; k++) fine.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
      }
      pts = draped(fine, ground);
    }
    return pts.concat([pts[0].slice()]);
  };
  for (const f of layer.features || []) {
    if (!f.g || f.g.t !== 'pg') continue;
    const p = f.p || {}, kind = String(p.area_kind || ''); if (!Object.hasOwn(groups, kind)) continue;
    const wm = Number(p.width_m), hasW = Number.isFinite(wm) && wm > 0;
    const attrs = { NAME: p.name ?? '', [AREA_FIELD]: kind, TAG: p.tag ?? '', WIDTH: hasW ? Math.round((wm / per) * 1000) / 1000 : null, ESTIMATED: hasW ? (p.width_from === 'tag' ? 'no' : 'yes') : '' };
    const polys = [];
    for (const poly of f.g.c) {
      const outer = ringOf(poly[0], false); if (!outer) continue;
      polys.push([outer, ...poly.slice(1).map((h) => ringOf(h, true)).filter(Boolean)]);
    }
    if (polys.length) groups[kind].push({ g: { t: 'pg', c: polys }, p: attrs });
  }
  const src = { file: '', format: 'OpenStreetMap', crs: null }, out = [];
  for (const k of ['green', 'water']) if (groups[k].length) out.push({ name: names[k] || k, geom: 'pg', hasZ: !!ground, color: k === 'water' ? 'blue' : 'green', fields: FIELDS, features: groups[k], source: src });
  return out;
}
