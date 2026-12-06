/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-regions.js — the plan area of a terrain template made of several shapes (0.13 FX.779, suggestion #2408 point 6). No DOM.
 *
 * A terrain template may carry several shapes, each EXTERIOR (the template lies inside it) or INTERIOR (a hole: the template
 * does not lie inside it). Where the template lies = inside any exterior shape (with no exterior shape: the whole surface) and
 * outside every interior shape. One shape is a region { ext: [polygon], holes: [polygon] }: an ordinary outline is one polygon
 * with no hole; a pad's side slopes are the daylight line with the pad's outline as a hole.
 *
 *   state.terrainTemplates[i].shapes = [{ clip, hole? }]     optional key; absent = the one `clip` as before (older builds read `clip`
 *                                                            only: it is kept equal to the first exterior shape)
 *   ttShapes(x) → [{ clip, hole }]                           the shapes of a template, old or new
 *   cleanShapes(list, ok) → [{ clip, hole }]                 untrusted file data (ok(clip) judges one clip)
 *   makeRegion(inc, exc) → { inc: [region], exc: [region] } | null     null = the whole surface
 *   regionHas(R, x, y) → boolean
 *   regionBounds(R) → { minX, minY, maxX, maxY } | null      of the exterior shapes (null = no exterior shape)
 *   regionOutlines(R) → [{ pts, hole }]                      every outline to draw (an interior shape's outline is a hole outline)
 *   regionSpans(R, whole, spansOf) → [[o0, o1]]              distances along a line inside the region (spansOf(polygons) = the spans inside any)
 */

import { pointInPoly } from './tin.js';

export const SHAPE_MAX = 12;

export function ttShapes(x) {
  if (Array.isArray(x?.shapes) && x.shapes.length) return x.shapes.map((s) => ({ clip: s.clip || null, hole: !!s.hole }));
  return x?.clip ? [{ clip: x.clip, hole: false }] : [];
}

export function cleanShapes(list, ok) {
  const out = [];
  for (const s of Array.isArray(list) ? list.slice(0, SHAPE_MAX * 2) : []) {
    if (!s || typeof s !== 'object') continue;
    const clip = ok(s.clip);
    if (!clip) continue;
    out.push({ clip, hole: s.hole === true });
    if (out.length >= SHAPE_MAX) break;
  }
  return out;
}

/** inc / exc: arrays of regions { ext, holes }. Nothing at all = the whole surface (null). */
export function makeRegion(inc, exc) {
  return inc.length || exc.length ? { inc, exc } : null;
}

const one = (r, x, y) => r.ext.some((p) => pointInPoly(x, y, p)) && !r.holes.some((p) => pointInPoly(x, y, p));

export function regionHas(R, x, y) {
  if (!R) return true;
  if (R.inc.length && !R.inc.some((r) => one(r, x, y))) return false;
  return !R.exc.some((r) => one(r, x, y));
}

export function regionBounds(R) {
  if (!R || !R.inc.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of R.inc) for (const p of r.ext) for (const q of p) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); }
  return { minX, minY, maxX, maxY };
}

export function regionOutlines(R) {
  const out = [];
  if (!R) return out;
  for (const r of R.inc) { for (const p of r.ext) out.push({ pts: p, hole: false }); for (const p of r.holes) out.push({ pts: p, hole: true }); }
  for (const r of R.exc) { for (const p of r.ext) out.push({ pts: p, hole: true }); for (const p of r.holes) out.push({ pts: p, hole: false }); }
  return out;
}

const merge = (spans) => {
  const s = spans.filter((a) => a[1] - a[0] > 1e-12).sort((a, b) => a[0] - b[0]), out = [];
  for (const a of s) { const l = out[out.length - 1]; if (l && a[0] <= l[1] + 1e-9) l[1] = Math.max(l[1], a[1]); else out.push([a[0], a[1]]); }
  return out;
};
export function minus(a, b) {   // spans a without spans b
  let cur = merge(a);
  for (const h of merge(b)) {
    const next = [];
    for (const s of cur) {
      if (h[1] <= s[0] || h[0] >= s[1]) { next.push(s); continue; }
      if (h[0] > s[0]) next.push([s[0], h[0]]);
      if (h[1] < s[1]) next.push([h[1], s[1]]);
    }
    cur = next;
  }
  return cur;
}
const regionSp = (r, spansOf) => minus(spansOf(r.ext), r.holes.length ? spansOf(r.holes) : []);

export function regionSpans(R, whole, spansOf) {
  if (!R) return whole;
  let inc = R.inc.length ? merge(R.inc.flatMap((r) => regionSp(r, spansOf))) : whole;
  for (const r of R.exc) inc = minus(inc, regionSp(r, spansOf));
  return inc;
}
