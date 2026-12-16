/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-markers.js: the marker a point group's survey points are drawn with (0.15): a kind, a size in mm on paper and a color.
 * No DOM; bin/test-civilcraft-points.mjs runs it in Node.
 *
 *   marker = { kind (KINDS), size (mm on paper, the marker's overall width and height), color '#rrggbb' }
 *   group.marker (point-groups.js cleanGroup); a group without one has no `marker` key, and its points keep the plain cross.
 *
 *   cleanMarker(o) → marker | null (untrusted: the project file, a form)
 *   markerShape(kind, size) → { segs: [[x0,y0,x1,y1]], circles: [radius], disc: radius | 0 }, centered on the point, y up, in the
 *     units of `size`; a disc is filled solid on the plan and in PDF, and written as rings to DXF and DWG
 *   markerOf(groups) → (point) → marker | null: the first group in list order that has a marker and holds the point
 *   splitByMarker(table, groups) → null (no group has a marker) | { sets: [{ marker, x, y, z }], skip: Uint8Array (by table row) }
 *     one set for each different marker, so a plan draws one path a style, never one a point; kept until the points or the
 *     groups with markers change
 */

import { matcher } from './point-groups.js';

export const KINDS = ['cross', 'x', 'circle', 'circle-cross', 'dot', 'square', 'triangle', 'diamond'];
export const MIN_SIZE = 0.5, MAX_SIZE = 20, DEF_SIZE = 2, DEF_COLOR = '#c00000';

export function cleanMarker(o) {
  if (!o || typeof o !== 'object' || !KINDS.includes(o.kind)) return null;
  const size = typeof o.size === 'number' ? o.size : typeof o.size === 'string' && o.size.trim() !== '' ? Number(o.size.trim().replace(',', '.')) : NaN;
  return {
    kind: o.kind,
    size: Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)) : DEF_SIZE,
    color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : DEF_COLOR,
  };
}

export function markerShape(kind, size) {
  const r = size / 2, segs = [], circles = [];
  let disc = 0;
  const ring = (pts) => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; segs.push([p[0], p[1], q[0], q[1]]); });
  const plus = (a) => { segs.push([-a, 0, a, 0], [0, -a, 0, a]); };
  if (kind === 'cross') plus(r);
  else if (kind === 'x') segs.push([-r, -r, r, r], [-r, r, r, -r]);
  else if (kind === 'circle') circles.push(r);
  else if (kind === 'circle-cross') { circles.push(r); plus(r); }
  else if (kind === 'dot') disc = r;
  else if (kind === 'square') ring([[-r, -r], [r, -r], [r, r], [-r, r]]);
  else if (kind === 'diamond') ring([[0, -r], [r, 0], [0, r], [-r, 0]]);
  else if (kind === 'triangle') {   // equal sides, `size` wide, its centroid on the point
    const h = size * Math.sqrt(3) / 2;
    ring([[-r, -h / 3], [r, -h / 3], [0, (2 * h) / 3]]);
  }
  return { segs, circles, disc };
}

const marked = (groups) => (Array.isArray(groups) ? groups : []).map((g) => ({ g, marker: cleanMarker(g?.marker) })).filter((m) => m.marker);

export function markerOf(groups) {
  const list = marked(groups).map((m) => ({ has: matcher(m.g), marker: m.marker }));
  return (p) => { for (const m of list) if (m.has(p)) return m.marker; return null; };
}

const keyOf = (m) => m.kind + '|' + m.size + '|' + m.color;
const CACHE = new WeakMap();
export function splitByMarker(table, groups) {
  const list = marked(groups);
  if (!table || !list.length) return null;
  const key = table.version + '|' + table.length + '|' + JSON.stringify(list.map((m) => [m.marker, m.g.rules, m.g.include, m.g.exclude]));
  const c = CACHE.get(table);
  if (c && c.key === key) return c.split;
  const find = markerOf(list.map((m) => m.g));
  const skip = new Uint8Array(table.length), byKey = new Map();
  let i = 0;
  for (const p of table) {
    const m = find(p);
    if (m) {
      let s = byKey.get(keyOf(m));
      if (!s) byKey.set(keyOf(m), (s = { marker: m, x: [], y: [], z: [] }));
      s.x.push(p.x); s.y.push(p.y); s.z.push(Number.isFinite(p.z) ? p.z : 0);
      skip[i] = 1;
    }
    i++;
  }
  const sets = [...byKey.values()].map((s) => ({ marker: s.marker, x: Float64Array.from(s.x), y: Float64Array.from(s.y), z: Float64Array.from(s.z) }));
  const split = { sets, skip };
  CACHE.set(table, { key, split });
  return split;
}
