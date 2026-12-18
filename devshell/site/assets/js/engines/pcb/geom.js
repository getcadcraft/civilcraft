/* SPDX-License-Identifier: Apache-2.0 */
/** 2-D geometry for lib/pcb: capsules, polygons, distances, point tests. Millimetres on boards, micrometres in layout; the functions do not care. */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function pointSegDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; if (l2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export function segsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  const on = (p, q, r) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b));
}
export function segSegDist(a, b, c, d) { if (segsIntersect(a, b, c, d)) return 0; return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b)); }
export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside; }
  return inside;
}
export const polyArea = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const bbox = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; };
export function polyEdges(poly) { const e = []; for (let i = 0; i < poly.length; i++) e.push([poly[i], poly[(i + 1) % poly.length]]); return e; }
/** Distance between two closed polygons (0 if they touch, cross or one contains the other). */
export function polyPolyDist(P, Q) {
  if (pointInPoly(P[0], Q) || pointInPoly(Q[0], P)) return 0;
  let m = Infinity; for (const [a, b] of polyEdges(P)) for (const [c, d] of polyEdges(Q)) { const v = segSegDist(a, b, c, d); if (v < m) m = v; if (m === 0) return 0; } return m;
}
export function segPolyDist(a, b, Q) { if (pointInPoly(a, Q) || pointInPoly(b, Q)) return 0; let m = Infinity; for (const [c, d] of polyEdges(Q)) { const v = segSegDist(a, b, c, d); if (v < m) m = v; if (m === 0) return 0; } return m; }
export function pointPolyDist(p, Q) { if (pointInPoly(p, Q)) return 0; let m = Infinity; for (const [c, d] of polyEdges(Q)) m = Math.min(m, pointSegDist(p, c, d)); return m; }

/** A copper/solid primitive: {k:'cap', a, b, r} (a stadium; a = b is a circle) or {k:'poly', pts, r:0}. Gap between two primitives (edge to edge, negative never: 0 when touching). */
export function gap(s, t) {
  if (s.k === 'cap' && t.k === 'cap') return Math.max(0, segSegDist(s.a, s.b, t.a, t.b) - s.r - t.r);
  if (s.k === 'cap' && t.k === 'poly') return Math.max(0, segPolyDist(s.a, s.b, t.pts) - s.r - (t.r || 0));
  if (s.k === 'poly' && t.k === 'cap') return Math.max(0, segPolyDist(t.a, t.b, s.pts) - t.r - (s.r || 0));
  return Math.max(0, polyPolyDist(s.pts, t.pts) - (s.r || 0) - (t.r || 0));
}
export function primBox(s) { if (s.k === 'cap') return [Math.min(s.a[0], s.b[0]) - s.r, Math.min(s.a[1], s.b[1]) - s.r, Math.max(s.a[0], s.b[0]) + s.r, Math.max(s.a[1], s.b[1]) + s.r]; const [x0, y0, x1, y1] = bbox(s.pts), r = s.r || 0; return [x0 - r, y0 - r, x1 + r, y1 + r]; }
/** Distance from a point to a primitive's edge (0 inside). */
export function pointPrimDist(p, s) { if (s.k === 'cap') return Math.max(0, pointSegDist(p, s.a, s.b) - s.r); return Math.max(0, pointPolyDist(p, s.pts) - (s.r || 0)); }
export const rotPt = (p, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
export function rectPoly(cx, cy, w, h, deg = 0) { return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map((p) => { const r = rotPt(p, deg); return [cx + r[0], cy + r[1]]; }); }

/** The outline of a polygon grown by r with round corners, for pictures: points on the true arcs (a convex, counter-clockwise polygon). */
export function roundedOutline(pts, r, n = 4) {
  return pts.flatMap((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], from = Math.atan2(p[1] - a[1], p[0] - a[0]) - Math.PI / 2; let sweep = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.PI / 2 - from; while (sweep < 0) sweep += 2 * Math.PI;
    return Array.from({ length: n + 1 }, (_, k) => [p[0] + r * Math.cos(from + sweep * k / n), p[1] + r * Math.sin(from + sweep * k / n)]);
  });
}

/** Points along an arc from a to b round c (clockwise when cw), both ends included; a == b is a whole turn. Steps keep the chord within tol of the arc. */
export function arcPoints(a, b, c, cw, tol = 0.005) {
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]), a0 = Math.atan2(a[1] - c[1], a[0] - c[0]), a1 = Math.atan2(b[1] - c[1], b[0] - c[0]);
  let sweep = cw ? a0 - a1 : a1 - a0; while (sweep <= 1e-9) sweep += 2 * Math.PI; while (sweep > 2 * Math.PI + 1e-9) sweep -= 2 * Math.PI;
  const step = r > tol ? Math.min(Math.PI / 36, 2 * Math.acos(1 - tol / r)) : Math.PI / 36, n = Math.max(1, Math.ceil(sweep / step - 1e-9)), out = [a.slice(0, 2)];
  for (let i = 1; i < n; i++) { const t = a0 + (cw ? -1 : 1) * sweep * i / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
  out.push(b.slice(0, 2)); return out;
}
/**
 * A closed outline with curved edges: vertices [x, y, bulge], bulge = tan(a quarter of the arc's angle) of the edge that leaves the vertex,
 * positive counter-clockwise, 0 straight (the drawing's polyline convention). → edges [{ a, b, c?, cw? }]
 */
export function pathEdges(path) {
  return path.map((v, i) => {
    const w = path[(i + 1) % path.length], a = [v[0], v[1]], b = [w[0], w[1]], k = v[2] || 0;
    if (!k || (a[0] === b[0] && a[1] === b[1])) return { a, b };
    const f = (1 - k * k) / (4 * k);   // the centre sits on the chord's perpendicular bisector, f chords from its middle
    return { a, b, c: [(a[0] + b[0]) / 2 - f * (b[1] - a[1]), (a[1] + b[1]) / 2 + f * (b[0] - a[0])], cw: k < 0 };
  });
}
export function flattenPath(path, tol = 0.005) { return pathEdges(path).flatMap((e) => (e.c ? arcPoints(e.a, e.b, e.c, e.cw, tol).slice(0, -1) : [e.a])); }
/** The curved path of a board, when it still is its outline (a later change of the outline alone makes the path stale and it is not used). */
export function outlinePathOf(board) {
  const p = board.outlinePath; if (!Array.isArray(p) || !p.some((v) => v[2])) return null;
  const f = flattenPath(p), o = board.outline;
  return f.length === o.length && f.every((q, i) => Math.abs(q[0] - o[i][0]) < 1e-6 && Math.abs(q[1] - o[i][1]) < 1e-6) ? p : null;
}
