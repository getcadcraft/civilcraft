/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drawing.js — the Drawing tab's linework (0.14 FX.958, suggestion #2578): line, polyline, arc, circle and rectangle drawn in CivilCraft itself, and
 * move, copy, rotate and offset for what is drawn there. No DOM; the Node test drives it (bin/test-civilcraft-drawing.mjs).
 *
 * A drawn shape IS a construction feature line (featureline.js, FX.800: dashed, graded into nothing, never a breakline) carrying `shape`, one of
 * SHAPES. So the whole feature-line machinery works on it with no second copy: grips, vertices, Properties, the table, undo, snaps (the
 * vertices, middles, crossings and nearest places of snap.js), the Show > Construction switch, and the save, DXF/DWG and PDF paths. Arcs are the
 * feature line's own bulge (b = tan(sweep / 4), + = counter-clockwise), so an arc is two vertices and a circle is two vertices that each carry
 * a half circle (b = 1).
 *
 *   SHAPES                                      ['line', 'polyline', 'arc', 'circle', 'rect']
 *   NEED                                        the clicks that finish a shape without Enter: line 2, arc 3 (start, a point on it, end), circle 2
 *                                               (centre, a point on the circle), rect 2 (opposite corners); polyline = Enter or a click on the first vertex
 *   buildShape(kind, pts, { closed, zAt }) → { pts, closed } | { problem }      pts = the clicked places {x, y}; z from zAt(x, y) else 0
 *   previewPath(kind, pts, cursor) → [{x, y}]   the pieces to draw while the shape is being placed (arcs in pieces)
 *   isDrawn(f) · drawnShapes(state)             a feature line with a `shape` (hidden ones included)
 *   moveShape(f, dx, dy) · rotateShape(f, cx, cy, angle) → a new feature line (angle in radians, + = counter-clockwise)
 *   offsetShape(f, dist, side) → { f | null, problem }     side 'left' | 'right' (of the direction of travel) or 'out' | 'in' (closed shapes);
 *                                               arcs and circles stay concentric (the radius changes by dist), the rest is mitred
 *   centreOf(f) → { x, y }                      the middle of the shape's bounds (a circle: its centre)
 *   toFeatureData(f, { zAt }) → ordinary feature-line data (new, graded as the Feature line tool's lines are) | { problem }
 *   toPadPoints(f) → [{ x, y }] | null          a closed shape's outline in straight pieces (arcs within 0.01), for a Pad
 *   toParcelPoints(f) → [{ x, y, b? }] | null   a closed shape's corners with its arcs kept, for a Parcel
 */
import { t } from './i18n.js';
import { SHAPES, FEATURE_DEFAULTS, flatten, bulgeThrough, offsetFeature } from './featureline.js';
import { signedArea } from './geom2d.js';

export { SHAPES };
export const NEED = { line: 2, arc: 3, circle: 2, rect: 2 };

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const d2 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const MIN = 1e-9;
const zOfPt = (...ps) => { const q = ps.find((p) => p && fin(p.z)); return q ? { z: q.z } : {}; };   // 0.15 FX.1073: a typed elevation rides on the clicked place

export const isDrawn = (f) => !!f && SHAPES.includes(f.shape);
export const drawnShapes = (state) => (state?.features || []).filter(isDrawn);

/** The clicked places as the shape's vertices (before z). `problem` is a language key. */
function layout(kind, pts, closed) {
  const P = pts.filter((p) => p && fin(p.x) && fin(p.y));
  if (kind === 'line') {
    if (P.length < 2 || !(d2(P[0], P[1]) > MIN)) return { problem: 'dw.bad.line' };
    return { pts: [{ x: P[0].x, y: P[0].y, ...zOfPt(P[0]) }, { x: P[1].x, y: P[1].y, ...zOfPt(P[1]) }], closed: false };
  }
  if (kind === 'polyline') {
    const out = [];
    for (const p of P) if (!out.length || d2(out[out.length - 1], p) > MIN) out.push({ x: p.x, y: p.y, ...zOfPt(p) });
    const shut = closed === true && out.length >= 3;
    if (shut && d2(out[0], out[out.length - 1]) <= MIN) out.pop();
    if (out.length < (shut ? 3 : 2)) return { problem: 'dw.bad.polyline' };
    return { pts: out, closed: shut };
  }
  if (kind === 'arc') {
    if (P.length < 3) return { problem: 'dw.bad.arc' };
    const [a, m, b] = P, bulge = bulgeThrough(a, m, b);
    if (!bulge || !(d2(a, b) > MIN)) return { problem: 'dw.bad.arc' };   // three places in a line (or the ends on each other) make no arc
    return { pts: [{ x: a.x, y: a.y, b: bulge, ...zOfPt(a) }, { x: b.x, y: b.y, ...zOfPt(b) }], closed: false };
  }
  if (kind === 'circle') {
    if (P.length < 2) return { problem: 'dw.bad.circle' };
    const c = P[0], e = P[1], r = d2(c, e);
    if (!(r > MIN)) return { problem: 'dw.bad.circle' };
    // two vertices on opposite ends of a diameter, each the start of a half circle turning left: a closed ring of two arcs (bulge 1 = 180 degrees)
    return { pts: [{ x: e.x, y: e.y, b: 1, ...zOfPt(c, e) }, { x: 2 * c.x - e.x, y: 2 * c.y - e.y, b: 1, ...zOfPt(c, e) }], closed: true };
  }
  if (kind === 'rect') {
    if (P.length < 2) return { problem: 'dw.bad.rect' };
    const [a, b] = P, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    if (!(x1 - x0 > MIN) || !(y1 - y0 > MIN)) return { problem: 'dw.bad.rect' };
    const zz = zOfPt(a, b);
    return { pts: [{ x: x0, y: y0, ...zz }, { x: x1, y: y0, ...zz }, { x: x1, y: y1, ...zz }, { x: x0, y: y1, ...zz }], closed: true };   // counter-clockwise
  }
  return { problem: 'dw.bad.kind' };
}

export function buildShape(kind, pts, { closed = false, zAt = null } = {}) {
  const L = layout(kind, pts, closed);
  if (L.problem) return L;
  const zOf = (p) => { const z = zAt ? zAt(p.x, p.y) : null; return fin(z) ? z : 0; };
  return { pts: L.pts.map((p) => ({ ...p, z: fin(p.z) ? p.z : zOf(p) })), closed: L.closed };
}

/** What to draw while the shape is placed: the clicks so far and the pointer as the next one. */
export function previewPath(kind, pts, cursor) {
  const all = cursor ? [...pts, cursor] : pts.slice();
  let use = kind, take = all;
  if (kind === 'arc' && all.length === 2) use = 'line';   // two places: the chord, until the third gives the curve
  if (kind === 'circle' && all.length < 2) return [];
  const L = layout(use, take, false);
  if (L.problem) return [];
  return flatten({ pts: L.pts.map((p) => ({ ...p, z: 0 })), closed: L.closed }).map((p) => ({ x: p.x, y: p.y }));
}

const clone = (f) => JSON.parse(JSON.stringify(f));

export function moveShape(f, dx, dy) {
  const g = clone(f);
  for (const p of g.pts) { p.x += dx; p.y += dy; }
  return g;
}
export function rotateShape(f, cx, cy, angle) {
  const g = clone(f), c = Math.cos(angle), s = Math.sin(angle);
  for (const p of g.pts) { const x = p.x - cx, y = p.y - cy; p.x = cx + x * c - y * s; p.y = cy + x * s + y * c; }   // a bulge is the same after a turn
  return g;
}

export function centreOf(f) {
  const P = flatten(f);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** Plan offset of a drawn shape. 'left' and 'right' are of the direction of travel; for a closed shape 'out' and 'in' go by its winding. */
export function offsetShape(f, dist, side = 'right') {
  if (!fin(dist) || !(dist > 0)) return { f: null, problem: t('fl.offset.zero') };
  let sign = side === 'left' ? -1 : 1;   // offsetFeature: + = to the right
  if (side === 'out' || side === 'in') {
    const ccw = signedArea(flatten(f)) > 0;   // right of travel is the outside of a counter-clockwise ring
    sign = (side === 'out') === ccw ? 1 : -1;
  }
  const r = offsetFeature(f, sign * dist);
  if (!r.f) return r;
  return { f: { ...r.f, shape: f.shape }, problem: null };
}

const closedOnly = (f) => !!f?.closed;

export function toPadPoints(f) {
  if (!closedOnly(f)) return null;
  const P = flatten(f).map((p) => ({ x: p.x, y: p.y }));
  if (P.length > 1 && d2(P[0], P[P.length - 1]) <= MIN) P.pop();   // a closed line's pieces end back on its start
  return P.length >= 3 ? P : null;
}
export function toParcelPoints(f) {
  if (!closedOnly(f)) return null;
  return f.pts.map((p) => (p.b ? { x: p.x, y: p.y, b: p.b } : { x: p.x, y: p.y }));
}
export function toFeatureData(f, { zAt = null, units = 'ft' } = {}) {
  if (!f?.pts?.length) return { problem: 'dw.bad.kind' };
  const d = FEATURE_DEFAULTS(units);
  const pts = f.pts.map((p) => { const z = zAt ? zAt(p.x, p.y) : null; return { ...(p.b ? { x: p.x, y: p.y, b: p.b } : { x: p.x, y: p.y }), z: fin(z) ? z : fin(p.z) ? p.z : 0 }; });
  return { pts, closed: !!f.closed, use: d.use, daylight: false, cut: d.cut, fill: d.fill };
}
