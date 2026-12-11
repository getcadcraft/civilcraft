/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: field names of a layer are data; the layer names come in as words from the window (names). */
/**
 * site-kept-place.js — the buildings and parcels of the site kept in the file, as drawing layers (0.14 FX.972). No DOM; the Node test drives it (bin/test-site-kept-place.mjs).
 *
 *   keptLayers(site, { units: 'ft' | 'm', names: { building, parcel }, frame?, ground? }) → [{ name, geom: 'pg', hasZ, fields, features, source, label? }]
 *     site     the kept site (state.site): items in METRES east and north of site.origin (site-context.js), rings closed implied
 *     frame    the project's system (crs.js frame(crs)): lon/lat → project x, y. Without it the address point is (0, 0) and the project's units are metres/feet from it.
 *     ground   (x, y) → z | null: the outlines take the ground's elevation at each vertex; null = flat at 0
 *   Layers: one of buildings (fields NAME, HEIGHT_M, HEIGHT_FROM, LABEL) and one of parcels (NAME, LABEL); layer source.format is KEPT_FORMAT so a second press replaces the first
 *   and "Forget the kept site" takes them away again. Nothing is invented: only what the file holds is drawn.
 */
import { fromLocal } from './site-context.js';

export const KEPT_FORMAT = 'Kept site';
const FIELDS = {
  building: [['NAME', 'text'], ['HEIGHT_M', 'number'], ['HEIGHT_FROM', 'text'], ['LABEL', 'text']],
  parcel: [['NAME', 'text'], ['LABEL', 'text']],
};
const M_PER = { m: 1, ft: 0.3048 };

export function keptLayers(site, { units = 'ft', names = {}, frame = null, ground = null } = {}) {
  const per = M_PER[units] || 0.3048, o = site?.origin;
  if (!o || !Array.isArray(site.items)) return [];
  const toXY = (x, y) => {
    if (frame) { const [lon, lat] = fromLocal(o, x, y); const [px, py] = frame.fromLonLat(lon, lat); return [px, py]; }
    return [x / per, y / per];
  };
  const src = { file: '', format: KEPT_FORMAT, crs: null }, out = [];
  for (const kind of ['building', 'parcel']) {
    const features = [];
    for (const it of site.items) {
      if (it.kind !== kind || !Array.isArray(it.ring) || it.ring.length < 3) continue;
      const ring = it.ring.map(([x, y]) => toXY(x, y));
      ring.push(ring[0].slice());   // closed
      const pts = ring.map(([x, y]) => (ground ? [x, y, ground(x, y) ?? 0] : [x, y]));
      const p = kind === 'building'
        ? { NAME: it.name ?? '', HEIGHT_M: Number.isFinite(it.height) ? it.height : null, HEIGHT_FROM: it.heightFrom ?? '', LABEL: it.label ?? '' }
        : { NAME: it.name ?? '', LABEL: it.label ?? '' };
      features.push({ g: { t: 'pg', c: [[pts]] }, p });
    }
    if (features.length) out.push({ name: names[kind] || kind, geom: 'pg', hasZ: !!ground, fields: FIELDS[kind].map(([name, type]) => ({ name, type })), features, source: src, label: kind === 'building' ? null : 'NAME' });
  }
  return out;
}
