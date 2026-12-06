/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lasso-core.js — lasso selection for any 2D app (0.4 part 2, T.4 / T.5). Import-free and DOM-free.
 * Canonical: cadcraft/dev/lasso-core.js (session cad-draw owns it). Byte-identical copies in markupcraft, detailcraft,
 * takeoffcraft and civilcraft dev (an app never imports another app's folder; bin/test-cadcraft.mjs checks they match —
 * never edit a copy, ask cad-draw).
 *
 * Press and drag on an empty spot draws a freehand lasso. Its mode follows the first sideways move, as in AutoCAD: to
 * the right = window (wholly inside), to the left = crossing (inside or touching); Space while dragging cycles window →
 * crossing → fence (what the open path crosses). A click, then a second click, stays the app's rectangle.
 *
 *   lassoMode(start, cur, minPx = 6) → 'window' | 'crossing' | null   (screen points; null until it has moved sideways)
 *   nextMode(mode)                   → the mode Space switches to
 *   thin(pts, minStep)               → the pointer's path without crowded points (ends kept)
 *   pointInPoly(p, pts)              → even-odd test; the lasso closes itself from its last point to its first
 *   segsCross(ax, ay, bx, by, cx, cy, dx, dy) → do two segments touch
 *   lassoSelect(items, pts, mode, { box, segs, filled }) → the items it selects, in order:
 *     box(item)    → { minX, minY, maxX, maxY } in the lasso's coordinates
 *     segs(item)   → [[x1, y1, x2, y2], …] the item's outline as segments (flatten curves; a point = one zero-length seg)
 *     filled(item) → optional: true for an area (a fill, a text box) — a lasso drawn inside it touches it (crossing)
 */

export const LASSO_MODES = ['window', 'crossing', 'fence'];
export const nextMode = (m) => LASSO_MODES[(LASSO_MODES.indexOf(m) + 1) % LASSO_MODES.length];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function lassoMode(start, cur, minPx = 6) {
  const dx = cur.x - start.x;
  if (Math.abs(dx) < minPx) return null;
  return dx > 0 ? 'window' : 'crossing';
}

export function thin(pts, minStep) {
  const out = [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1], p) >= minStep) out.push({ x: p.x, y: p.y });
  if (pts.length > 1 && out.length && dist(out[out.length - 1], pts[pts.length - 1]) > 1e-12) out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  return out;
}

export function pointInPoly(p, pts) { return inPolyXY(p.x, p.y, pts); }

// even-odd test on bare numbers: no object per probe (the lasso calls this once per outline vertex)
function inPolyXY(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// module-level helpers, so a segment test allocates nothing (they used to be two closures made on every call)
function orient(px, py, qx, qy, rx, ry) { const v = (qx - px) * (ry - py) - (qy - py) * (rx - px); return Math.abs(v) < 1e-12 ? 0 : v > 0 ? 1 : -1; }
function onSeg(px, py, qx, qy, rx, ry) { return Math.min(px, qx) - 1e-12 <= rx && rx <= Math.max(px, qx) + 1e-12 && Math.min(py, qy) - 1e-12 <= ry && ry <= Math.max(py, qy) + 1e-12; }

/** Do segments AB and CD touch (collinear overlaps included). */
export function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const o1 = orient(ax, ay, bx, by, cx, cy), o2 = orient(ax, ay, bx, by, dx, dy), o3 = orient(cx, cy, dx, dy, ax, ay), o4 = orient(cx, cy, dx, dy, bx, by);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSeg(ax, ay, bx, by, cx, cy)) || (o2 === 0 && onSeg(ax, ay, bx, by, dx, dy)) || (o3 === 0 && onSeg(cx, cy, dx, dy, ax, ay)) || (o4 === 0 && onSeg(cx, cy, dx, dy, bx, by));
}

const PAD = 1e-12;   // matches onSeg's slack, so a box test never rejects a pair segsCross would call touching

/**
 * The lasso's own segments, packed flat with a box each and bucketed in a coarse grid, so an item's segment is tested
 * only against the lasso segments near it (a freehand lasso has hundreds; ink on a big set has thousands of strokes).
 */
function lassoIndex(pts, mode, lx0, ly0, lx1, ly1) {
  const n0 = mode === 'fence' ? pts.length - 1 : pts.length;
  const seg = new Float64Array(n0 * 4);
  let n = 0;
  for (let i = 0; i < n0; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (dist(a, b) > 1e-12) { seg[n * 4] = a.x; seg[n * 4 + 1] = a.y; seg[n * 4 + 2] = b.x; seg[n * 4 + 3] = b.y; n++; }
  }
  const G = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(n))));
  const cw = (lx1 - lx0) / G || 1, ch = (ly1 - ly0) / G || 1;
  const cellX = (x) => Math.max(0, Math.min(G - 1, Math.floor((x - lx0) / cw)));
  const cellY = (y) => Math.max(0, Math.min(G - 1, Math.floor((y - ly0) / ch)));
  const cells = Array.from({ length: G * G }, () => []);
  for (let s = 0; s < n; s++) {
    const ax = seg[s * 4], ay = seg[s * 4 + 1], bx = seg[s * 4 + 2], by = seg[s * 4 + 3];
    const i0 = cellX(Math.min(ax, bx) - PAD), i1 = cellX(Math.max(ax, bx) + PAD), j0 = cellY(Math.min(ay, by) - PAD), j1 = cellY(Math.max(ay, by) + PAD);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * G + i].push(s);
  }
  const seen = new Int32Array(n);
  let stamp = 0;
  /** Does segment (ax, ay)-(bx, by) touch any lasso segment? */
  function hit(ax, ay, bx, by) {
    const x0 = Math.min(ax, bx) - PAD, x1 = Math.max(ax, bx) + PAD, y0 = Math.min(ay, by) - PAD, y1 = Math.max(ay, by) + PAD;
    if (x1 < lx0 || x0 > lx1 || y1 < ly0 || y0 > ly1) return false;
    stamp++;
    const i0 = cellX(x0), i1 = cellX(x1), j0 = cellY(y0), j1 = cellY(y1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      for (const s of cells[j * G + i]) {
        if (seen[s] === stamp) continue;
        seen[s] = stamp;
        const cx = seg[s * 4], cy = seg[s * 4 + 1], dx = seg[s * 4 + 2], dy = seg[s * 4 + 3];
        if (Math.max(cx, dx) < x0 || Math.min(cx, dx) > x1 || Math.max(cy, dy) < y0 || Math.min(cy, dy) > y1) continue;
        if (segsCross(ax, ay, bx, by, cx, cy, dx, dy)) return true;
      }
    }
    return false;
  }
  return { n, hit };
}

/**
 * With no segment touching the lasso, each segment lies wholly on one side of it, so a segment that starts where the
 * last one ended shares its side: only the start of each run needs the polygon test. every = true: does every run start
 * inside (window); every = false: does any run start inside (crossing).
 */
function runsInside(ss, pts, every) {
  let px = NaN, py = NaN, side = false;
  for (const s of ss) {
    if (s[0] !== px || s[1] !== py) side = inPolyXY(s[0], s[1], pts);
    if (every ? !side : side) return !every;
    px = s[2]; py = s[3];
  }
  return every;
}

export function lassoSelect(items, pts, mode, { box, segs, filled = () => false }) {
  const out = [];
  if (!pts || pts.length < 2) return out;
  let lx0 = Infinity, ly0 = Infinity, lx1 = -Infinity, ly1 = -Infinity;
  for (const p of pts) { if (p.x < lx0) lx0 = p.x; if (p.y < ly0) ly0 = p.y; if (p.x > lx1) lx1 = p.x; if (p.y > ly1) ly1 = p.y; }
  const L = lassoIndex(pts, mode, lx0, ly0, lx1, ly1);
  if (!L.n || (mode !== 'fence' && pts.length < 3)) return out;
  const crosses = (ss) => { for (const s of ss) if (L.hit(s[0], s[1], s[2], s[3])) return true; return false; };
  for (const it of items) {
    const b = box(it);
    if (!b || !(b.maxX >= lx0 && b.minX <= lx1 && b.maxY >= ly0 && b.minY <= ly1)) continue;
    const ss = segs(it) || [];
    if (mode === 'fence') { if (crosses(ss)) out.push(it); continue; }
    if (mode === 'window') {
      if (!(b.minX >= lx0 && b.maxX <= lx1 && b.minY >= ly0 && b.maxY <= ly1)) continue;
      if (!ss.length || !inPolyXY(ss[0][0], ss[0][1], pts)) continue;   // its first point outside: not wholly inside, skip the segment tests
      if (!crosses(ss) && runsInside(ss, pts, true)) out.push(it);
      continue;
    }
    if (crosses(ss) || runsInside(ss, pts, false) || (filled(it) && pts.some((q) => q.x >= b.minX && q.x <= b.maxX && q.y >= b.minY && q.y <= b.maxY))) out.push(it);
  }
  return out;
}
