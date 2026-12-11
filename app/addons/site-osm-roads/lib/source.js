/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * OpenStreetMap roads and paths through the Overpass API (ways with a highway tag, geometry inline) → center lines clipped to the site's box, each with
 * name, kind, lanes, width (and where the width came from), surface and one-way. Same service, same request limits and the same ODbL credit as the buildings source.
 *   width_from: 'tag' (the map says it) | 'lanes' (lanes × a lane width for the kind: ESTIMATED) | 'kind' (a usual width for the kind: ESTIMATED)
 */
// Usual total width (m) by kind, used only when neither a width nor a lane count is tagged.
export const KIND_WIDTH = { motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 7, unclassified: 6, residential: 6, living_street: 5, service: 4, pedestrian: 4, track: 3, footway: 2, path: 1.5, cycleway: 2.5, steps: 1.5, bridleway: 2.5 };
// Usual lane width (m) by kind, for lanes × width.
export const LANE_WIDTH = { motorway: 3.7, trunk: 3.6, primary: 3.5, secondary: 3.3, tertiary: 3.1, unclassified: 3, residential: 3, living_street: 2.75, service: 2.75 };
export const ROAD_KINDS = Object.keys(KIND_WIDTH);
const FT = 0.3048;

/** A width tag ("7", "7.5 m", "24 ft", "24'", "7'6\"") → metres, or null when it is not one number. */
export function parseWidth(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*(?:"|''))?$/.exec(s);
  let w = null;
  if (m) w = (parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) / 12 : 0)) * FT;
  else if ((m = /^(\d+(?:\.\d+)?)\s*(m|ft|feet|foot)?$/.exec(s))) w = parseFloat(m[1]) * (m[2] && m[2] !== 'm' ? FT : 1);
  return w !== null && w >= 0.5 && w <= 60 ? Math.round(w * 100) / 100 : null;
}
const oneWay = (v) => v === 'yes' || v === '1' || v === 'true' || v === '-1' || v === 'reverse';

/** { width, from } for one way's tags: the tag, else lanes × lane width, else the width for the kind. */
export function roadWidth(tags, kind) {
  const t = parseWidth(tags.width) ?? parseWidth(tags['width:carriageway']);
  if (t !== null) return { width: t, from: 'tag' };
  const lanes = parseInt(tags.lanes, 10), lw = LANE_WIDTH[kind];
  if (lw && Number.isInteger(lanes) && lanes >= 1 && lanes <= 12) return { width: Math.round(lanes * lw * 100) / 100, from: 'lanes' };
  return { width: KIND_WIDTH[kind], from: 'kind' };
}

/** A polyline clipped to the box [x0, y0, x1, y1] (lon/lat): the parts inside, as separate lines (Liang–Barsky per segment, joined while they touch). */
export function clipLine(pts, [x0, y0, x1, y1]) {
  const out = []; let cur = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1, hit = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) { hit = false; break; } continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) { hit = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { hit = false; break; } if (r < t1) t1 = r; }
    }
    if (!hit) { cur = null; continue; }
    const a = [ax + t0 * dx, ay + t0 * dy], b = [ax + t1 * dx, ay + t1 * dy];
    if (cur && t0 === 0) cur.push(b); else { cur = [a, b]; out.push(cur); }
    if (t1 < 1) cur = null;
  }
  return out;
}

export const SOURCE = {
  id: 'osm-roads', name: 'OpenStreetMap roads and paths (Overpass)', licence: 'ODbL, © OpenStreetMap contributors', where: 'https://overpass-api.de', kinds: ['roads'], needs: 'point',
  request({ lat, lon, radius = 150 }) {
    const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
    const bb = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((v) => v.toFixed(6)).join(',');
    return { url: 'https://overpass-api.de/api/interpreter', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent('[out:json][timeout:25];way["highway"](' + bb + ');out geom 400;') };
  },
  parse(text, ctx) {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.elements)) throw new Error('no elements');
    const radius = ctx?.radius || 150, hasBox = Number.isFinite(ctx?.lat) && Number.isFinite(ctx?.lon);
    let box = null;
    if (hasBox) { const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos((ctx.lat * Math.PI) / 180))); box = [ctx.lon - dLon, ctx.lat - dLat, ctx.lon + dLon, ctx.lat + dLat]; }
    const features = [];
    for (const w of j.elements) {
      const tags = w.tags || {}, kind = String(tags.highway || '').replace(/_link$/, '');
      if (w.type !== 'way' || !Array.isArray(w.geometry) || w.geometry.length < 2 || !ROAD_KINDS.includes(kind)) continue;
      if (tags.area === 'yes') continue;
      const pts = w.geometry.map((p) => [p.lon, p.lat]);
      const parts = box ? clipLine(pts, box) : [pts];
      if (!parts.length) continue;
      const { width, from } = roadWidth(tags, kind), lanes = parseInt(tags.lanes, 10);
      features.push({ type: 'Feature', properties: { highway: kind, name: tags.name ?? null, lanes: Number.isInteger(lanes) && lanes > 0 && lanes <= 12 ? lanes : null, width_m: width, width_from: from, surface: tags.surface ?? null, oneway: oneWay(tags.oneway) },
        geometry: parts.length === 1 ? { type: 'LineString', coordinates: parts[0] } : { type: 'MultiLineString', coordinates: parts } });
    }
    return { geojson: JSON.stringify({ type: 'FeatureCollection', features }), kind: 'roads', name: 'OpenStreetMap roads' };
  },
};
