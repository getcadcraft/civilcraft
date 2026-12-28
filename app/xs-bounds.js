/**
 * xs-bounds.js — right of way and property lines in the cross sections (s-3194): where a parcel's side, or a line with a
 * right of way or property line style, crosses a sample line. The section draws a tick on the existing ground with "R/W" or
 * "P/L" above it (section-view.js, section-sheets.js). No DOM.
 *
 *   boundaryKind(parcel) → 'rw' | 'pl' | 'none'     what the parcel's lines show as
 *   boundaryMarks(state, section) → [{ o, kind }]   offsets along the section (right of the alignment = +), left to right
 */
import { flattenOutline, ROW_TOL } from './parcels.js';

export const BOUNDARY_TEXT = { rw: 'R/W', pl: 'P/L' };   // i18n-ignore: drafting symbols

export function boundaryKind(p) {
  if (p?.xs) return p.xs;
  const es = String(p?.es || '');
  if (/right-of-way/i.test(es)) return 'rw';   // i18n-ignore: stored style names
  if (/easement|section/i.test(es)) return 'none';   // i18n-ignore: stored style names
  if (/property|parcel/i.test(es)) return 'pl';   // i18n-ignore: stored style names
  return p?.style === 'row' ? 'rw' : p?.style === 'ease' ? 'none' : 'pl';
}
const featureKind = (es) => (/^right-of-way line/i.test(es) ? 'rw' : /^(property|parcel) line$/i.test(es) ? 'pl' : null);   // i18n-ignore: stored style names

/** Where segment p-q crosses a-b, as the fraction along a-b, or null. */
function cross(a, dx, dy, p, q) {
  const ex = q.x - p.x, ey = q.y - p.y, den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den, u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

export function boundaryMarks(state, section) {
  if (!section) return [];
  const { a, b, left, right } = section, dx = b.x - a.x, dy = b.y - a.y, found = [];
  const scan = (pts, closed, kind) => {
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if (p.h) continue;   // a side that is not drawn (an open end of a right of way)
      const run = p.b ? flattenOutline([{ x: p.x, y: p.y, b: p.b }, { x: q.x, y: q.y }], ROW_TOL) : [p, q];
      for (let k = 1; k < run.length; k++) { const t = cross(a, dx, dy, run[k - 1], run[k]); if (t !== null) found.push({ o: -left + (left + right) * t, kind }); }
    }
  };
  for (const p of state.parcels || []) { const kind = boundaryKind(p); if (kind !== 'none' && p.pts?.length > 1) scan(p.pts, true, kind); }
  for (const f of state.features || []) { const kind = featureKind(String(f.es || '')); if (kind && f.pts?.length > 1) scan(f.pts, !!f.closed, kind); }
  // two parcels share a side, or a right of way line is also a property line: one symbol, R/W first
  found.sort((m, n) => m.o - n.o || (m.kind === 'rw' ? -1 : 1));
  const out = [];
  for (const m of found) {
    const last = out[out.length - 1];
    if (last && m.o - last.o < 0.05) { if (m.kind === 'rw') last.kind = 'rw'; } else out.push({ ...m });
  }
  return out;
}
