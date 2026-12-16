/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * OpenStreetMap water and green areas through the Overpass API (0.15 MW.799): areas of water, parks, gardens, grass, woods and meadows, from closed ways and
 * from multipolygon relations (their holes kept), clipped to the site's box. A river, stream, canal, drain or ditch drawn as one line comes in as a strip of
 * its width (the width tag, else a usual width for the kind: ESTIMATED), unless it already runs inside a water area. Same service, request limits and ODbL
 * credit as the roads source. Geometry is out: GeoJSON with properties { area_kind: 'water' | 'green', tag, name, width_m, width_from }.
 * An area with no corner and no edge inside the box (the box lies wholly inside it) is not returned by the service.
 */
import { roadStrip } from '../../../site-context.js';
import { clipLine, parseWidth } from './source.js';

// Usual width (m) of a water course by kind, used only when no width is tagged.
export const WATER_WIDTH = { river: 10, canal: 8, stream: 2, drain: 1, ditch: 1 };
const GREEN = { leisure: ['park', 'garden'], landuse: ['grass', 'forest', 'meadow', 'recreation_ground'], natural: ['wood'] };
const MAX_HOLES = 100, M_PER_DEG = 111320;

/** Tags → { kind: 'water' | 'green', tag } for an area, { kind: 'course', tag, course } for a water course drawn as a line, or null. */
export function classify(tags = {}) {
  if (tags.natural === 'water') return { kind: 'water', tag: 'natural=water' };
  const w = tags.waterway;
  if (w === 'riverbank' || w === 'dock') return { kind: 'water', tag: 'waterway=' + w };
  if (Object.hasOwn(WATER_WIDTH, w ?? '')) {
    if (tags.tunnel && tags.tunnel !== 'no') return null;   // under ground: not seen on the site
    return { kind: 'course', tag: 'waterway=' + w, course: w };
  }
  for (const [key, values] of Object.entries(GREEN)) if (values.includes(tags[key])) return { kind: 'green', tag: key + '=' + tags[key] };
  return null;
}

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const signed = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); } return a / 2; };
export const pointInRing = (x, y, r) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) k = !k; } return k; };

/** Pieces of a multipolygon's outline (each a list of points) joined end to end into closed rings (last point not repeated); pieces that never close are left out. */
export function joinRings(pieces) {
  const left = pieces.filter((p) => p.length >= 2).map((p) => p.slice()), rings = [];
  const ends = new Map(), key = (p) => p[0] + ',' + p[1], used = new Set();
  left.forEach((p, i) => { for (const e of [p[0], p[p.length - 1]]) { const k = key(e); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  for (let i = 0; i < left.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    let ring = left[i];
    while (!same(ring[0], ring[ring.length - 1])) {
      const last = ring[ring.length - 1], j = (ends.get(key(last)) || []).find((n) => !used.has(n));
      if (j === undefined) break;
      used.add(j);
      const next = same(left[j][0], last) ? left[j] : left[j].slice().reverse();
      for (let k = 1; k < next.length; k++) ring.push(next[k]);
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) { ring.pop(); rings.push(ring); }
  }
  return rings;
}

/** A ring (last point not repeated) clipped to the box [x0, y0, x1, y1] (Sutherland–Hodgman), or null when nothing with an area is left. */
export function clipRing(ring, [x0, y0, x1, y1]) {
  let pts = ring;
  for (const [axis, limit, keep] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const out = [], inside = (p) => (p[axis] - limit) * keep >= 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) { const t = (limit - a[axis]) / (b[axis] - a[axis]); const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; p[axis] = limit; out.push(p); }
    }
    pts = out;
    if (pts.length < 3) return null;
  }
  return Math.abs(signed(pts)) > 1e-14 ? pts : null;
}

/** Outer and inner rings of one element → polygons [[outer, hole…]…] clipped to the box (rings closed for GeoJSON). */
function polygons(outers, inners, box) {
  const polys = outers.map((o) => ({ o, holes: [] }));
  for (const h of inners) {
    const host = polys.filter((p) => pointInRing(h[0][0], h[0][1], p.o)).sort((a, b) => Math.abs(signed(a.o)) - Math.abs(signed(b.o)))[0];
    if (host) host.holes.push(h);
  }
  const eps = 1e-7;   // a hole cut by the box stays a hair (about 1 cm) inside the outline, so the two never share an edge
  const inner = box && [box[0] + eps, box[1] + eps, box[2] - eps, box[3] - eps];
  const closed = (r) => r.concat([r[0]]), out = [];
  for (const p of polys) {
    const o = box ? clipRing(p.o, box) : p.o;
    if (!o) continue;
    const holes = p.holes.map((h) => (inner ? clipRing(h, inner) : h)).filter(Boolean).slice(0, MAX_HOLES);
    out.push([closed(o), ...holes.map(closed)]);
  }
  return out;
}

const lonLat = (g) => (Array.isArray(g) ? g.filter((p) => p && Number.isFinite(p.lon) && Number.isFinite(p.lat)).map((p) => [p.lon, p.lat]) : []);
const geometry = (polys) => (polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys });
const boxOf = (lat, lon, radius) => { const dLat = radius / M_PER_DEG, dLon = radius / (M_PER_DEG * Math.max(0.01, Math.cos((lat * Math.PI) / 180))); return [lon - dLon, lat - dLat, lon + dLon, lat + dLat]; };

const AREA_FILTERS = ['["natural"~"^(water|wood)$"]', '["leisure"~"^(park|garden)$"]', '["landuse"~"^(grass|forest|meadow|recreation_ground)$"]'];

export const AREA_SOURCE = {
  id: 'osm-water-green', name: 'OpenStreetMap water and green areas (Overpass)', licence: 'ODbL, © OpenStreetMap contributors', where: 'https://overpass-api.de', kinds: ['areas'], needs: 'point',
  request({ lat, lon, radius = 150 }) {
    const [x0, y0, x1, y1] = boxOf(lat, lon, radius), bb = '(' + [y0, x0, y1, x1].map((v) => v.toFixed(6)).join(',') + ');';
    // the relations (a large lake, a park with a pond) are asked first and have their own limit, so many small ways cannot crowd them out
    const rels = [...AREA_FILTERS, '["waterway"="riverbank"]'].map((f) => 'relation' + f + bb).join('');
    const ways = [...AREA_FILTERS, '["waterway"~"^(river|stream|canal|drain|ditch|riverbank|dock)$"]'].map((f) => 'way' + f + bb).join('');
    return { url: 'https://overpass-api.de/api/interpreter', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent('[out:json][timeout:25];(' + rels + ');out geom 400;(' + ways + ');out geom 400;') };
  },
  parse(text, ctx) {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.elements)) throw new Error('no elements');
    const radius = ctx?.radius || 150, lat0 = Number.isFinite(ctx?.lat) ? ctx.lat : null, box = lat0 !== null && Number.isFinite(ctx?.lon) ? boxOf(ctx.lat, ctx.lon, radius) : null;
    const features = [], waters = [], courses = [], inRelation = new Set();
    const add = (cls, name, polys, extra = {}) => {
      if (!polys.length) return;
      features.push({ type: 'Feature', properties: { area_kind: cls.kind, tag: cls.tag, name: name ?? null, ...extra }, geometry: geometry(polys) });
      if (cls.kind === 'water') waters.push(...polys);
    };
    for (const r of j.elements) {
      if (r.type !== 'relation' || !Array.isArray(r.members)) continue;
      const cls = classify(r.tags);
      if (!cls || cls.kind === 'course') continue;
      const ways = r.members.filter((m) => m.type === 'way');
      const outers = joinRings(ways.filter((m) => m.role !== 'inner').map((m) => lonLat(m.geometry))), inners = joinRings(ways.filter((m) => m.role === 'inner').map((m) => lonLat(m.geometry)));
      for (const m of ways) if (m.role !== 'inner') inRelation.add(cls.kind + ':' + m.ref);   // an outline tagged like its relation is not drawn twice
      add(cls, r.tags?.name, polygons(outers, inners, box));
    }
    for (const w of j.elements) {
      if (w.type !== 'way') continue;
      const cls = classify(w.tags);
      if (!cls) continue;
      const pts = lonLat(w.geometry);
      if (cls.kind === 'course') { if (pts.length >= 2) courses.push({ pts, cls, tags: w.tags }); continue; }
      if (inRelation.has(cls.kind + ':' + w.id) || pts.length < 4 || !same(pts[0], pts[pts.length - 1])) continue;
      add(cls, w.tags.name, polygons([pts.slice(0, -1)], [], box));
    }
    // water courses last, when every water area is known: the parts that run inside one are already drawn
    const inWater = (p) => waters.some((poly) => pointInRing(p[0], p[1], poly[0]) && !poly.slice(1).some((h) => pointInRing(p[0], p[1], h)));
    for (const c of courses) {
      const parts = box ? clipLine(c.pts, box) : [c.pts];
      const tagged = parseWidth(c.tags.width), width = tagged ?? WATER_WIDTH[c.cls.course];
      const k = M_PER_DEG * Math.cos(((lat0 ?? c.pts[0][1]) * Math.PI) / 180), o = c.pts[0];
      const polys = [];
      for (const line of parts) {
        const probes = line.slice(1).map((b, i) => [(line[i][0] + b[0]) / 2, (line[i][1] + b[1]) / 2]);
        if (probes.filter(inWater).length * 2 > probes.length) continue;
        const ring = roadStrip(line.map(([x, y]) => [(x - o[0]) * k, (y - o[1]) * M_PER_DEG]), width / 2);
        if (!ring) continue;
        polys.push(...polygons([ring.slice(0, -1).map(([x, y]) => [o[0] + x / k, o[1] + y / M_PER_DEG])], [], box));
      }
      if (polys.length) features.push({ type: 'Feature', properties: { area_kind: 'water', tag: c.cls.tag, name: c.tags.name ?? null, width_m: width, width_from: tagged !== null ? 'tag' : 'kind' }, geometry: geometry(polys) });
    }
    return { geojson: JSON.stringify({ type: 'FeatureCollection', features }), kind: 'areas', name: 'OpenStreetMap water and green' };
  },
};
