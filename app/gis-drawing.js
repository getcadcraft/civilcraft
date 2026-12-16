/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gis-drawing.js — an import's placemarks as the DRAWING's own objects (FX.1212). No DOM; the Node test drives it.
 *
 * The imported GIS layers stay as they are (they keep the file's folders and attributes). With "Put them in the drawing" the same geometry,
 * already in the project's coordinates, also becomes: a survey point for every point placemark (description = its name, else its folder) and a
 * drawn polyline (a feature line with shape 'polyline', construction, never graded: the same object the Polyline tool makes, so Select, grips,
 * Measure, Properties and GIS › Export treat it like any drawn line) for every line, polygon outline and ring. A ring that ends where it
 * starts, and every polygon outline, is a closed polyline. Heights are kept (a point without one has none; a line without one is at 0).
 * No second copy of the geometry code: the geometry is the layers' own, the object is drawing.js' and featureline.js'.
 *
 *   drawingFromLayers(layers, { units, existing, nextId }) → { points, lines, notes }
 *     points  [{ n, x, y, z, d }] numbered after `existing` (the project's points) so no number clashes
 *     lines   [{ id, name, pts: [{x,y,z}], closed, use: 'off', construction: true, shape: 'polyline', daylight: false, cut, fill }]
 *     nextId  () → a new feature line id ('f<n>', history/ids.js takeNumber)
 */
import { FEATURE_DEFAULTS } from './featureline.js';
import { renumber } from './clip.js';
import { t } from './i18n.js';

export const MAX_DRAWN_LINES = 20000;
export const MAX_DRAWN_POINTS = 200000;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export function drawingFromLayers(layers, { units = 'ft', existing = [], nextId } = {}) {
  const pts = [], lines = [], notes = [];
  const def = FEATURE_DEFAULTS(units);
  let cutLines = 0, cutPts = 0, holes = 0;
  const nameOf = (l, f, i) => clean(f.p?.name, 120) || clean(l.name, 100) + ' ' + (i + 1);
  const addLine = (l, f, i, ring, closedHint, suffix = '') => {
    if (lines.length >= MAX_DRAWN_LINES) { cutLines++; return; }
    let c = ring.map((p) => ({ x: p[0], y: p[1], z: fin(p[2]) ? p[2] : 0 }));
    let closed = !!closedHint;
    if (c.length >= 3 && c[0].x === c[c.length - 1].x && c[0].y === c[c.length - 1].y) { c = c.slice(0, -1); closed = true; }
    if (c.length < 2 || (closed && c.length < 3)) return;
    lines.push({ id: nextId(), name: (nameOf(l, f, i) + suffix).slice(0, 120), pts: c, closed, use: 'off', construction: true, shape: 'polyline', daylight: false, cut: def.cut, fill: def.fill });
  };
  for (const l of layers) {
    l.features.forEach((f, i) => {
      const g = f.g;
      if (!g) return;
      if (g.t === 'pt') {
        if (pts.length >= MAX_DRAWN_POINTS) { cutPts++; return; }
        pts.push({ n: '0', x: g.c[0], y: g.c[1], z: fin(g.c[2]) ? g.c[2] : null, d: clean(f.p?.name, 200) || clean(l.name, 200) });
      } else if (g.t === 'ln') for (const r of g.c) addLine(l, f, i, r, false);
      else if (g.t === 'pg') for (const poly of g.c) { addLine(l, f, i, poly[0], true); poly.slice(1).forEach((h, k) => { addLine(l, f, i, h, true, ' (hole ' + (k + 1) + ')'); holes++; }); }
    });
  }
  if (cutLines) notes.push(t('gdraw.cut.lines', { n: cutLines.toLocaleString('en-US'), max: MAX_DRAWN_LINES.toLocaleString('en-US') }));
  if (cutPts) notes.push(t('gdraw.cut.pts', { n: cutPts.toLocaleString('en-US'), max: MAX_DRAWN_POINTS.toLocaleString('en-US') }));
  if (holes) notes.push(t('gdraw.holes2', { n: holes }));   // a hole is drawn as its own closed polyline
  const r = renumber(pts, existing, { mode: 'always' });
  return { points: r.points, lines, notes };
}
