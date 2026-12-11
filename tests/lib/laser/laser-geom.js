/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-geom.js — the geometry a laser job needs (0.7 SU.772, session `make-07`): flattening arcs, areas, which loop lies in
 * which, scan-line hatching of closed shapes, and ordering paths. DOM-free, import-free. Units are the caller's (mm in a job).
 *
 * A path is a list of points `{x, y, b?}`; b is the DXF-style bulge of the segment that STARTS at that point
 * (tan(sweep / 4), + = counter-clockwise). A closed path wraps from its last point back to its first.
 *
 *   flatten(path, closed, tol) → [{x, y}]            arcs as chords whose sag is at most tol (default 0.01)
 *   area(pts) → signed area (counter-clockwise +) · bounds(pts) → { x0, y0, x1, y1 } · length(pts, closed) → total length
 *   inside(pt, pts) → true when pt is inside the closed polygon (even-odd)
 *   depths(loops) → [n]            how many other loops contain each loop (0 = outermost; an island in a hole = 2)
 *   hatch(loops, { interval, angle, offset }) → [{ y, spans: [[x0, x1]…] }]   the scan lines of the even-odd region of every
 *       loop, in the frame rotated by −angle (so the lines are horizontal there); y is in that frame, lines lie on
 *       (k + 0.5) × interval + offset; unrotate(pt, angle) maps a point of that frame back
 *   rotate(pt, angle) · unrotate(pt, angle)           angle in degrees, about the origin
 *   orderPaths(paths, start) → paths reordered by nearest neighbour from `start`; each path { pts, closed }: a closed one is
 *       turned to begin at its vertex nearest the head (unless `fixed`: it keeps its start), an open one may be reversed
 *   MW.34: nearestOnLoop · rotateTo · reverseLoop · orient · walkLoop · startTangent · scrapNormal · leadPoints · crossesLoops (see below)
 *   MW.186: offsetLoops · leftRegion · regionParts · loopsCross · corners · alongLoop · pointAlong · freePlace (see below)
 */
const DEG = Math.PI / 180;

export function flatten(path, closed = true, tol = 0.01) {
  const out = [];
  const n = path.length;
  const last = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const p = path[i];
    out.push({ x: p.x, y: p.y });
    if (i >= last) continue;
    const q = path[(i + 1) % n], b = p.b || 0;
    if (!b) continue;
    const th = 4 * Math.atan(b), ch = Math.hypot(q.x - p.x, q.y - p.y);
    if (ch < 1e-12) continue;
    const r = ch / (2 * Math.sin(Math.abs(th) / 2));
    const steps = Math.max(1, Math.ceil(Math.abs(th) / (2 * Math.acos(Math.max(-1, Math.min(1, 1 - Math.min(tol, r) / r))))));
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, ux = (q.x - p.x) / ch, uy = (q.y - p.y) / ch;
    const d = r * Math.cos(th / 2) * Math.sign(th);
    const cx = mx - uy * d, cy = my + ux * d, a0 = Math.atan2(p.y - cy, p.x - cx);
    for (let k = 1; k < steps; k++) { const a = a0 + th * k / steps; out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); }
  }
  return out;
}

export function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
}
export function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y; }
  return { x0, y0, x1, y1 };
}
export function length(pts, closed = false) {
  let L = 0;
  for (let i = 0; i + 1 < pts.length; i++) L += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  if (closed && pts.length > 1) L += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  return L;
}
export function inside(pt, pts) {
  let o = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) o = !o;
  }
  return o;
}

export function depths(loops) {
  const polys = loops.map((l) => (l.pts || l));
  // MW.143: each loop's box and area once, so thousands of loops stay quick (a point outside the box is never inside)
  const boxes = polys.map(bounds), sizes = polys.map((q) => Math.abs(area(q)));
  return polys.map((p, i) => {
    // a point of p that is not on another loop: its middle edge's midpoint is as good as any; use two probes
    const probe = (k) => { const a = p[k % p.length], b = p[(k + 1) % p.length]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const probes = [probe(0), probe(Math.floor(p.length / 2))];
    const { x, y } = probes[0];
    let n = 0;
    for (let j = 0; j < polys.length; j++) {
      const b = boxes[j];
      if (j === i || x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || !(sizes[j] > sizes[i])) continue;
      if (probes.every((pt) => inside(pt, polys[j]))) n++;
    }
    return n;
  });
}

export const rotate = (p, deg) => { const c = Math.cos(-deg * DEG), s = Math.sin(-deg * DEG); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
export const unrotate = (p, deg) => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };

export function hatch(loops, { interval = 0.1, angle = 0, offset = 0 } = {}) {
  const polys = loops.map((l) => (l.pts || l).map((p) => rotate(p, angle))).filter((p) => p.length >= 3);
  if (!polys.length || !(interval > 0)) return [];
  let y0 = Infinity, y1 = -Infinity;
  for (const pl of polys) for (const p of pl) { if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const out = [];
  const k0 = Math.floor((y0 - offset) / interval - 0.5), k1 = Math.ceil((y1 - offset) / interval - 0.5);
  for (let k = k0; k <= k1; k++) {
    const y = (k + 0.5) * interval + offset;
    if (y < y0 || y > y1) continue;
    const xs = [];
    for (const pl of polys) {
      for (let i = 0; i < pl.length; i++) {
        const a = pl[i], b = pl[(i + 1) % pl.length];
        if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));      // half-open: a vertex on the line counts once
      }
    }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    const spans = [];
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-9) spans.push([xs[i], xs[i + 1]]);
    if (spans.length) out.push({ y, spans });
  }
  return out;
}

export function orderPaths(paths, start = { x: 0, y: 0 }) {
  const left = paths.slice(), out = [];
  let head = start;
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  while (left.length) {
    let best = null;
    left.forEach((p, i) => {
      const pts = p.pts;
      if (p.closed && p.fixed) {
        const d = d2(head, pts[0]);
        if (!best || d < best.d) best = { i, d, k: 0, rev: false };
      } else if (p.closed) {
        for (let k = 0; k < pts.length; k++) { const d = d2(head, pts[k]); if (!best || d < best.d) best = { i, d, k, rev: false }; }
      } else {
        const a = d2(head, pts[0]), b = d2(head, pts[pts.length - 1]);
        if (!best || a < best.d) best = { i, d: a, k: 0, rev: false };
        if (b < best.d) best = { i, d: b, k: 0, rev: true };
      }
    });
    const p = left.splice(best.i, 1)[0];
    let pts = p.pts;
    if (p.closed && best.k) pts = pts.slice(best.k).concat(pts.slice(0, best.k));
    if (best.rev) pts = pts.slice().reverse();
    out.push({ ...p, pts });
    head = p.closed ? pts[0] : pts[pts.length - 1];
  }
  return out;
}

// ---- MW.34: where a closed cut starts and which way it runs, and the leads on the scrap side ----
/** The nearest point of the closed loop to `at`: { dist, i (segment from pts[i]), t (0–1 along it), x, y }. */
export function nearestOnLoop(pts, at) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / l2)) : 0;
    const x = a.x + dx * t, y = a.y + dy * t, dist = Math.hypot(at.x - x, at.y - y);
    if (!best || dist < best.dist) best = { dist, i, t, x, y };
  }
  return best;
}
/** The closed loop turned to begin at the point `near` found (splitting a segment when it is not at a vertex). */
export function rotateTo(pts, near) {
  const n = pts.length, a = pts[near.i], b = pts[(near.i + 1) % n];
  const eps = 1e-9;
  if (near.t <= eps) return pts.slice(near.i).concat(pts.slice(0, near.i));
  if (near.t >= 1 - eps) { const k = (near.i + 1) % n; return pts.slice(k).concat(pts.slice(0, k)); }
  const mid = { x: a.x + (b.x - a.x) * near.t, y: a.y + (b.y - a.y) * near.t };
  return [mid].concat(pts.slice(near.i + 1), pts.slice(0, near.i + 1));
}
/** The loop run the other way, still beginning at pts[0]. */
export const reverseLoop = (pts) => [pts[0]].concat(pts.slice(1).reverse());
/** 'cw' / 'ccw' turn the loop to run that way (by the sign of its area); anything else leaves it as drawn. */
export function orient(pts, dir) {
  const a = area(pts);
  if ((dir === 'cw' && a > 0) || (dir === 'ccw' && a < 0)) return reverseLoop(pts);
  return pts;
}
/** The point `dist` along the closed loop from pts[0], with the points passed on the way: { pts: [p1…, end], tangent }. */
export function walkLoop(pts, dist) {
  const out = [];
  let left = dist, tan = null;
  const n = pts.length;
  for (let i = 0; i < n && left > 1e-12; i++) {
    const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 1e-12) continue;
    tan = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    if (l <= left + 1e-12) { out.push({ x: b.x, y: b.y }); left -= l; } else { out.push({ x: a.x + tan.x * left, y: a.y + tan.y * left }); left = 0; }
  }
  return { pts: out, tangent: tan };
}
/** Unit tangent leaving pts[0] along a closed loop (the first segment that has length). */
export function startTangent(pts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > 1e-12) return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  }
  return { x: 1, y: 0 };
}
/** The tangent at pts[0] of a closed loop: along the first edge at a real corner, the average of the two edges (the true tangent) where the loop only bends gently (a flattened arc). */
export function smoothStartTangent(pts) {
  const n = pts.length, b = pts[0];
  let ti = null, to = null;
  for (let i = 1; i < n && !ti; i++) { const a = pts[n - i], l = Math.hypot(b.x - a.x, b.y - a.y); if (l > 1e-12) ti = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; }
  to = startTangent(pts);
  if (!ti) return to;
  if (ti.x * to.x + ti.y * to.y < Math.cos(25 * DEG)) return to;
  const x = ti.x + to.x, y = ti.y + to.y, l = Math.hypot(x, y);
  return l > 1e-12 ? { x: x / l, y: y / l } : to;
}
/** How many of the closed `loops` ([{ pts, closed }]) contain the point. */
export const holders = (pt, loops) => loops.reduce((k, lp) => (lp.closed && inside(pt, lp.pts) ? k + 1 : k), 0);
/** Unit normal on the scrap side at a point where a loop of area sign `sgn` runs along tangent t: outside a part (even depth), inside a hole (odd). */
export function scrapNormal(t, sgn, depth) {
  const L = { x: -t.y, y: t.x };                                   // left of travel: inside for a counter-clockwise loop
  const k = (depth % 2 === 0 ? -1 : 1) * (sgn >= 0 ? 1 : -1);
  return { x: L.x * k, y: L.y * k };
}
/**
 * A lead meeting the loop at `p` (tangent t, scrap-side normal n): points in travel order. kind 'arc': a quarter circle of radius
 * `len` tangent to the path at p; 'line': a straight run of `len` that meets the path at 45°. `out` false → the points before p
 * (the lead-in, p not included); true → the points after p (the lead-out, p not included).
 */
export function leadPoints(p, t, n, kind, len, out, tol = 0.01) {
  if (!(len > 0) || (kind !== 'arc' && kind !== 'line')) return [];
  if (kind === 'line') {
    const c = Math.SQRT1_2;
    return out ? [{ x: p.x + (t.x + n.x) * c * len, y: p.y + (t.y + n.y) * c * len }] : [{ x: p.x + (-t.x + n.x) * c * len, y: p.y + (-t.y + n.y) * c * len }];
  }
  const steps = Math.max(2, Math.ceil((Math.PI / 2) / (2 * Math.acos(Math.max(-1, Math.min(1, 1 - Math.min(tol, len) / len))))));
  const cx = p.x + n.x * len, cy = p.y + n.y * len, pts = [];
  // C + len·(−n cosθ + t sinθ): θ = 0 is p, increasing θ runs along t
  for (let k = out ? 1 : 0; out ? k <= steps : k < steps; k++) {
    const th = (out ? k : k - steps) * (Math.PI / 2) / steps;
    pts.push({ x: cx + len * (-n.x * Math.cos(th) + t.x * Math.sin(th)), y: cy + len * (-n.y * Math.cos(th) + t.y * Math.sin(th)) });
  }
  return pts;
}
/** True when the polyline `pts` crosses any edge of `loops` ([{ pts, closed }]) anywhere but within `skip` of the point `at` where it joins (and, with `adjacent`, off the edges that end at `at`: a tangent arc starting on a polygon vertex grazes the chord before it). */
export function crossesLoops(pts, loops, at, skip = 1e-6, adjacent = false) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    for (const lp of loops) {
      const q = lp.pts, bb = lp.box || (lp.box = bounds(q));
      if (bb.x1 < x0 - 1e-9 || bb.x0 > x1 + 1e-9 || bb.y1 < y0 - 1e-9 || bb.y0 > y1 + 1e-9) continue;
      const m = lp.closed ? q.length : q.length - 1;
      for (let j = 0; j < m; j++) {
        const c = q[j], d = q[(j + 1) % q.length];
        if (adjacent && (Math.hypot(c.x - at.x, c.y - at.y) <= 1e-9 || Math.hypot(d.x - at.x, d.y - at.y) <= 1e-9)) continue;   // the outline's own two edges at the join
        const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-14) continue;
        const u = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den, v = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
        if (u < -1e-9 || u > 1 + 1e-9 || v < -1e-9 || v > 1 + 1e-9) continue;
        if (Math.hypot(a.x + rx * u - at.x, a.y + ry * u - at.y) <= skip) continue;
        return true;
      }
    }
  }
  return false;
}

// ---- MW.186: offsetting closed polygons (kerf, offset fill) and the places of tabs ----
const SAME = 1e-6;                    // mm: points closer than this are one point
const edgesOf = (loops) => {
  const out = [];
  for (const pl of loops) for (let i = 0; i < pl.length; i++) {
    const a = pl[i], b = pl[(i + 1) % pl.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) > SAME) out.push({ a, b, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) });
  }
  return out;
};
/** Pairs (i < j) of segments { a, b, x0 … } whose boxes touch: swept along x, so far-apart segments are never compared. */
function nearPairs(segs, fn) {
  const by = segs.map((_, i) => i).sort((i, j) => segs[i].x0 - segs[j].x0);
  for (let p = 0; p < by.length; p++) {
    const A = segs[by[p]];
    for (let q = p + 1; q < by.length; q++) {
      const B = segs[by[q]];
      if (B.x0 > A.x1 + SAME) break;
      if (B.y0 > A.y1 + SAME || A.y0 > B.y1 + SAME) continue;
      if (fn(by[p], by[q]) === false) return;
    }
  }
}
/** Do any two edges of these closed polygons cross (not merely touch end to end)? */
export function loopsCross(loops) {
  const segs = edgesOf(loops);
  let found = false;
  nearPairs(segs, (i, j) => {
    const A = segs[i], B = segs[j], rx = A.b.x - A.a.x, ry = A.b.y - A.a.y, sx = B.b.x - B.a.x, sy = B.b.y - B.a.y, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-14) return true;
    const t = ((B.a.x - A.a.x) * sy - (B.a.y - A.a.y) * sx) / den, u = ((B.a.x - A.a.x) * ry - (B.a.y - A.a.y) * rx) / den;
    if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) { found = true; return false; }
    return true;
  });
  return found;
}

/** The raw offset of one polygon, `d` to its left: each edge moved over, and a rounded join (chords touching the circle from outside, at most `tol` beyond it) where the path turns right. */
function rawOffset(pl, d, tol, out) {
  const pts = pl.filter((p, i) => { const q = pl[(i + 1) % pl.length]; return Math.hypot(q.x - p.x, q.y - p.y) > SAME; });
  const n = pts.length;
  if (n < 2) return;
  const dir = pts.map((a, i) => { const b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; });
  const half = Math.acos(d / (d + tol));
  const push = (a, b) => { if (Math.hypot(b.x - a.x, b.y - a.y) > SAME) out.push({ a, b }); };
  const starts = pts.map((p, i) => ({ x: p.x - dir[i].y * d, y: p.y + dir[i].x * d }));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, u = dir[i], v = dir[j], p = pts[j];
    const end = { x: p.x - u.y * d, y: p.y + u.x * d };
    push(starts[i], end);
    const turn = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
    if (turn >= -1e-12) continue;                       // turning left (or straight on): the moved edges cross by themselves
    const k = Math.max(1, Math.ceil(-turn / (2 * half))), step = turn / k, r = d / Math.cos(step / 2), a0 = Math.atan2(u.x, -u.y);
    let at = end;
    for (let q = 0; q < k; q++) { const a = a0 + step * (q + 0.5), next = { x: p.x + r * Math.cos(a), y: p.y + r * Math.sin(a) }; push(at, next); at = next; }
    push(at, starts[j]);
  }
}

function splitPieces(raw) {
  const segs = raw.map(({ a, b }) => ({ a, b, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }));
  const cuts = segs.map(() => []);
  nearPairs(segs, (i, j) => {
    const A = segs[i], B = segs[j], rx = A.b.x - A.a.x, ry = A.b.y - A.a.y, sx = B.b.x - B.a.x, sy = B.b.y - B.a.y, den = rx * sy - ry * sx;
    const la = Math.hypot(rx, ry), lb = Math.hypot(sx, sy), qx = B.a.x - A.a.x, qy = B.a.y - A.a.y;
    if (Math.abs(den) <= 1e-10 * la * lb) {              // parallel: when they lie on one line, cut each where the other ends
      if (Math.abs(qx * ry - qy * rx) / la > SAME) return;
      for (const q of [B.a, B.b]) { const t = ((q.x - A.a.x) * rx + (q.y - A.a.y) * ry) / (la * la); if (t > 0 && t < 1) cuts[i].push({ t, p: q }); }
      for (const q of [A.a, A.b]) { const t = ((q.x - B.a.x) * sx + (q.y - B.a.y) * sy) / (lb * lb); if (t > 0 && t < 1) cuts[j].push({ t, p: q }); }
      return;
    }
    const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den, ea = SAME / la, eb = SAME / lb;
    if (t < -ea || t > 1 + ea || u < -eb || u > 1 + eb) return;
    const p = { x: A.a.x + rx * t, y: A.a.y + ry * t };
    cuts[i].push({ t, p }); cuts[j].push({ t: u, p });
  });
  const out = [];
  segs.forEach((s, i) => {
    let at = s.a;
    for (const c of cuts[i].sort((p, q) => p.t - q.t)) {
      if (Math.hypot(c.p.x - at.x, c.p.y - at.y) <= SAME || Math.hypot(c.p.x - s.b.x, c.p.y - s.b.y) <= SAME) continue;
      out.push({ a: at, b: c.p }); at = c.p;
    }
    out.push({ a: at, b: s.b });
  });
  return out;
}

/** Directed pieces joined end to start into closed polygons; where several leave one point the sharpest left turn wins (so lobes that touch stay apart). A way that leads nowhere is left out: the walk steps back from it. */
function chainPieces(pieces) {
  const G = 1e-4, cells = new Map(), nodes = [];
  const node = (p) => {                                  // one number for all end points within 0.00004 mm of each other
    const cx = Math.round(p.x / G), cy = Math.round(p.y / G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cells.get((cx + i) + ',' + (cy + j)) || []) if (Math.hypot(nodes[k].x - p.x, nodes[k].y - p.y) <= 4e-5) return k;
    const id = cx + ',' + cy;
    if (!cells.has(id)) cells.set(id, []);
    cells.get(id).push(nodes.length);
    nodes.push({ x: p.x, y: p.y, out: [] });
    return nodes.length - 1;
  };
  const list = [];
  for (const p of pieces) { const from = node(p.a), to = node(p.b); if (from !== to) { nodes[from].out.push(list.length); list.push({ a: p.a, b: p.b, from, to }); } }
  const used = new Array(list.length).fill(false), loops = [], at = new Array(nodes.length).fill(-1);
  const turn = (p, q) => { const ux = p.b.x - p.a.x, uy = p.b.y - p.a.y, vx = q.b.x - q.a.x, vy = q.b.y - q.a.y; return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); };
  for (let first = 0; first < list.length; first++) {
    if (used[first]) continue;
    used[first] = true;
    const path = [first];
    at[list[first].from] = 0;
    while (path.length) {
      const cur = list[path[path.length - 1]], start = at[cur.to];
      if (start >= 0) {                                   // back at a point of the way: that stretch is a loop
        const loop = path.splice(start);
        for (const k of loop) at[list[k].from] = -1;
        loops.push(loop.map((k) => list[k].a));
        continue;
      }
      let best = -1, bt = -Infinity;
      for (const k of nodes[cur.to].out) { if (used[k]) continue; const t = turn(cur, list[k]); if (t > bt) { bt = t; best = k; } }
      if (best < 0) { at[cur.from] = -1; path.pop(); continue; }
      used[best] = true;
      at[cur.to] = path.length;
      path.push(best);
    }
  }
  return loops;
}

/** Drop repeated points and points in the middle of a straight run. */
function tidy(pts) {
  const out = pts.filter((p, i) => Math.hypot(pts[(i + 1) % pts.length].x - p.x, pts[(i + 1) % pts.length].y - p.y) > SAME);
  for (let i = 0; i < out.length && out.length > 3;) {
    const a = out[(i + out.length - 1) % out.length], p = out[i], b = out[(i + 1) % out.length];
    const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    if (ux * vx + uy * vy > 0 && Math.abs(ux * vy - uy * vx) <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) out.splice(i, 1); else i++;
  }
  return out;
}

/**
 * The region of closed polygons offset by `d`: d > 0 shrinks it, d < 0 grows it; outer corners that grow are rounded (within `tol`), inner ones end in a point.
 * The polygons must run with the region on their LEFT (outlines anticlockwise, holes clockwise: see `leftRegion`); polygons that cross each other or themselves need
 * `bothSides` (the region is then the even-odd one). → polygons of the result, region on the left; [] when nothing is left.
 * Method: move every edge, cut all moved pieces where they meet, keep a piece only when no edge of the drawing is nearer than |d| and it is on the wanted side.
 */
export function offsetLoops(loops, d, { tol = 0.005, bothSides = false, meter = null } = {}) {
  const src = loops.filter((p) => p.length >= 3), a = Math.abs(d), grow = d < 0;
  if (!src.length) return [];
  if (!(a > SAME)) return src.map((p) => p.slice());
  const raw = [];
  for (const pl of src) {
    const way = grow ? pl.slice().reverse() : pl;
    rawOffset(way, a, tol, raw);
    if (bothSides) rawOffset(way.slice().reverse(), a, tol, raw);
  }
  const edges = edgesOf(src), min = a - 1e-7, min2 = min * min;
  const kept = [];
  const split = splitPieces(raw);
  if (meter) meter.work += split.length * edges.length + raw.length * 20;     // what a step costs, for the caller's limit
  for (const p of split) {
    const x = (p.a.x + p.b.x) / 2, y = (p.a.y + p.b.y) / 2;
    let ok = true, inReg = false;
    for (const e of edges) {
      if ((e.a.y > y) !== (e.b.y > y) && x < (e.b.x - e.a.x) * (y - e.a.y) / (e.b.y - e.a.y) + e.a.x) inReg = !inReg;
      if (x < e.x0 - min || x > e.x1 + min || y < e.y0 - min || y > e.y1 + min) continue;
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, t = Math.max(0, Math.min(1, ((x - e.a.x) * dx + (y - e.a.y) * dy) / (dx * dx + dy * dy)));
      const qx = x - e.a.x - dx * t, qy = y - e.a.y - dy * t;
      if (qx * qx + qy * qy < min2) { ok = false; break; }
    }
    if (ok && inReg !== grow) kept.push(p);
  }
  // pieces that lie on each other: the same way twice is one piece, opposite ways is a width of nothing
  const seen = new Map(), R = (v) => Math.round(v * 1e5), id = (p, q) => R(p.x) + ',' + R(p.y) + ',' + R(q.x) + ',' + R(q.y);
  for (const p of kept) {
    const back = id(p.b, p.a);
    if (seen.has(back)) { seen.delete(back); continue; }
    seen.set(id(p.a, p.b), p);
  }
  const out = chainPieces([...seen.values()]).map(tidy).filter((p) => p.length >= 3 && Math.abs(area(p)) > 1e-8);
  return grow ? out.map((p) => p.slice().reverse()) : out;
}

/** Closed polygons turned so the even-odd region is on the left of each: outlines anticlockwise, holes clockwise. */
export function leftRegion(loops) {
  const d = depths(loops);
  return loops.map((p, i) => ((d[i] % 2 === 0) === (area(p) > 0) ? p : p.slice().reverse()));
}

/** The closed shapes of a fill split into parts that never meet when they shrink: each outline with the holes directly in it. Crossing shapes stay one part (`bothSides`). */
export function regionParts(loops) {
  const src = loops.filter((p) => p.length >= 3);
  if (!src.length) return [];
  if (loopsCross(src)) return [{ loops: src, bothSides: true }];
  const d = depths(src), sizes = src.map((p) => Math.abs(area(p)));
  const turned = src.map((p, i) => ((d[i] % 2 === 0) === (area(p) > 0) ? p : p.slice().reverse()));
  const parts = new Map();
  src.forEach((p, i) => { if (d[i] % 2 === 0) parts.set(i, { loops: [turned[i]], bothSides: false }); });
  src.forEach((p, i) => {
    if (d[i] % 2 === 0) return;
    const a = p[0], b = p[1], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let best = -1;
    for (const k of parts.keys()) if (d[k] === d[i] - 1 && sizes[k] > sizes[i] && inside(mid, src[k]) && (best < 0 || sizes[k] < sizes[best])) best = k;
    if (best >= 0) parts.get(best).loops.push(turned[i]);
  });
  return [...parts.values()];
}

/** The corners of a closed polygon: vertices where it turns by more than `deg` degrees → [{ x, y, turn (radians) }]. */
export function corners(pts, deg = 30) {
  const p = tidy(pts), n = p.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    const turn = Math.abs(Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)));
    if (turn > deg * DEG) out.push({ x: b.x, y: b.y, turn });
  }
  return out;
}
/** How far along the closed polygon (from pts[0]) its point nearest `at` lies. */
export function alongLoop(pts, at) {
  const near = nearestOnLoop(pts, at);
  let s = 0;
  for (let i = 0; i < near.i; i++) s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  const a = pts[near.i], b = pts[(near.i + 1) % pts.length];
  return s + near.t * Math.hypot(b.x - a.x, b.y - a.y);
}
/** The point `s` along the closed polygon from pts[0] (s is wrapped to its length). */
export function pointAlong(pts, s) {
  const total = length(pts, true);
  let left = ((s % total) + total) % total;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > 0 && left <= l) return { x: a.x + (b.x - a.x) * left / l, y: a.y + (b.y - a.y) * left / l };
    left -= l;
  }
  return { x: pts[0].x, y: pts[0].y };
}
/** The place nearest `want` on a loop of length L that is not inside any of `blocked` ([{ s, before, after }], open ranges); null when the whole loop is blocked. */
export function freePlace(want, L, blocked) {
  const wrap = (v) => ((v % L) + L) % L, gap = (a, b) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, L - d); };
  const isFree = (v) => blocked.every((q) => { const at = wrap(v - q.s); return !(at < q.after - 1e-9 || at > L - q.before + 1e-9); });
  if (isFree(want)) return wrap(want);
  let best = null;
  for (const q of blocked) for (const v of [wrap(q.s - q.before), wrap(q.s + q.after)]) if (isFree(v) && (best === null || gap(v, want) < gap(best, want))) best = v;
  return best;
}
