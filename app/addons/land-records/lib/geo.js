/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geo.js — the geometry of the Land records add-on (0.11 Track LR). DOM-free, no imports, Node-tested (bin/test-landrecords.mjs).
 * lib/landrecords is canonical: `node tools/landrecords/sync.mjs` copies it into the add-on (copies are made, never edited).
 *
 * Two kinds of numbers live here and are never mixed: positions on the WGS 84 ellipsoid (latitude and longitude in degrees, what a phone
 * or a watch gives) and plane coordinates (x east, y north, in the caller's unit). A RING is [{ x, y }] without the first corner repeated;
 * every function takes either winding and says what it returns.
 *
 *   radii(lat) → { M, N }                      metres per radian along the meridian and along the prime vertical (WGS 84)
 *   localPlane({ lat, lon }) → { origin, toXY(lat, lon) → { x, y } metres, toLatLon(x, y) → { lat, lon } }
 *       a plane through the first point by the mid-latitude formulas: east = Δλ · N(φm) · cos φm, north = Δφ · M(φm), φm the mean latitude.
 *       Within 10 km of the origin a distance read on the plane is within a few millimetres of the ellipsoid's (tested against
 *       Vincenty's inverse). It is a site plane, not a map projection: a project with a coordinate system uses that instead.
 *   distanceM(a, b)                             metres between two positions (through the plane at a)
 *   flatten(pts, tol) → ring                    a parcel outline with bulges (parcels.js: b = tan(Δ/4) on the corner a curve starts at) as chords within tol
 *   ringArea(r) signed (+ = counter-clockwise) · area(r) · perimeter(r) · centroid(r) · ccw(r) (a counter-clockwise copy) · bbox(r)
 *   pointInRing(p, r) · distToSeg(p, a, b) → { d, t } · distToRing(p, r) → { d, edge, t }
 *   selfCrossings(r) → [{ i, j, at }]           pairs of edges that cross (a ring that crosses itself has no area worth stating)
 *   triangulate(r) → [[a, b, c]]                ear clipping of a simple ring (a ring that crosses itself gives what it can; areas then mean nothing)
 *   overlapArea(a, b)                           area the two rings share: a cut into triangles, b clipped to each (Sutherland–Hodgman against a convex
 *                                               piece), summed. Rings that only share a boundary give 0.
 *   nearMisses(a, b, tol, eps) → [{ at, d, edge }]   corners of a that lie within tol of b's outline without lying ON it (d > eps): the slivers and
 *                                               gaps two neighbours leave when their common line was drawn twice
 *   sharedLength(a, b, eps)                     length of outline the two rings have in common
 *   cutByLine(r, p, q, eps) → { ok, left: [ring], right: [ring] } | { ok: false, why }   the ring cut by the endless line through p and q (left = the
 *       side to the left of p → q). why: 'miss' (the line does not cross), 'along' (an edge lies on the line), 'ring' (too few corners)
 *   cutToArea(r, dir, target, eps) → { ok, left, right, line: [p, q], area }   the line of direction `dir` (radians, 0 = east, counter-clockwise) that
 *       leaves `target` area on its left, found by bisection to 1e-9 of the ring's area
 *   merge(a, b, tol, { fill }) → { ok, ring, area, sum, pinched?, filled? } | { ok: false, why, holes?, outer? }   two rings that adjoin made one: corners
 *       matched within tol, the common edges taken out, the rest chained turning left at every meeting of outlines (0.13 LR.14: lots that also
 *       meet at a corner are told apart from one outline). why: 'overlap' (they share area), 'apart' (no common edge), 'hole' (the result
 *       encloses ground neither lot has: holes = [{ ring, area }], outer = the outside ring; with `fill` the outside ring is the answer and
 *       `filled` the ground added), 'touch' (the result is more than one piece: pieces = n). `pinched` = corners where the one outline
 *       touches itself (a gap that meets the outside at a point).
 *
 * 0.13 LR.14, worked by hand in bin/test-landrecords.mjs:
 *   flattenOpen(pts, tol) → points                an open course with bulges (the last point's bulge is ignored) as chords within tol
 *   gapAreas(a, b, tol, eps) → { area, maxWidth, pieces: [{ a, b, from, to, w0, w1, length, area }] }   the ground between facing sides of two rings
 *       that stand apart by more than eps and at most tol: for each side of a and each facing (antiparallel) side of b outside it, the strip between
 *       them over the part where they overlap along a's side, with b's side clipped to tol. The strip is a trapezoid with its two parallel sides
 *       measured across a's side, so its area is exact for straight sides: (w0 + w1) / 2 × length. Gaps at a corner (no facing sides) are not counted.
 *   cutByPath(ring, path, tol, eps) → { ok, left: [ring], right: [ring], chord: [points] } | { ok: false, why, n? }   the ring cut along a course of
 *       straight and bulged pieces that crosses its outline exactly twice. why: 'ring', 'path', 'crossings' (n = how many), 'outside'
 *   cutByArc(ring, p, q, bulge, tol, eps) · cutArcToArea(ring, p, q, target, tol, eps) → the same with `arc`: the arc p → q (bulge as in a parcel
 *       outline: 4·atan(bulge) included angle, positive turning left about its centre, so the arc itself bulges to the right of p → q); the
 *       second finds the bulge that leaves `target` area on the left of p → q
 *   snapRing(ring, targets, tol) → { ring, moved: [{ i, from, to, d, kind }] }   each corner onto the nearest corner of any target ring within tol, else onto
 *       the nearest point of a target's side within tol
 */

export const fin = Number.isFinite;
const WGS_A = 6378137, WGS_F = 1 / 298.257223563, WGS_E2 = WGS_F * (2 - WGS_F);
const RAD = Math.PI / 180;
export const MAX_RING = 5000;

export function radii(latDeg) {
  const s = Math.sin(latDeg * RAD), w = 1 - WGS_E2 * s * s;
  return { M: WGS_A * (1 - WGS_E2) / Math.pow(w, 1.5), N: WGS_A / Math.sqrt(w) };
}

export function localPlane(origin) {
  const lat0 = origin.lat, lon0 = origin.lon;
  const toXY = (lat, lon) => {
    const m = (lat + lat0) / 2, { M, N } = radii(m);
    let dl = lon - lon0; if (dl > 180) dl -= 360; else if (dl < -180) dl += 360;
    return { x: dl * RAD * N * Math.cos(m * RAD), y: (lat - lat0) * RAD * M };
  };
  const toLatLon = (x, y) => {
    let lat = lat0 + y / (radii(lat0).M * RAD);
    for (let i = 0; i < 4; i++) lat = lat0 + y / (radii((lat + lat0) / 2).M * RAD);
    const m = (lat + lat0) / 2;
    return { lat, lon: lon0 + x / (radii(m).N * Math.cos(m * RAD) * RAD) };
  };
  return { origin: { lat: lat0, lon: lon0 }, toXY, toLatLon };
}

export function distanceM(a, b) { const p = localPlane(a).toXY(b.lat, b.lon); return Math.hypot(p.x, p.y); }

/** The chord points of one course a → c with bulge b, not including a or c: an arc of included angle 4·atan(b), turning left about its centre when b > 0. */
function arcBetween(a, c, b, tol) {
  const chord = Math.hypot(c.x - a.x, c.y - a.y); if (!(chord > 0) || !b) return [];
  const ang = 4 * Math.atan(b), R = chord / (2 * Math.sin(Math.abs(ang) / 2));
  const steps = Math.min(256, Math.max(2, Math.ceil(Math.abs(ang) / (2 * Math.acos(Math.max(0, 1 - Math.min(tol, R) / R)) || 0.1))));
  // centre: left of the chord by R·cos(ang/2) for a left turn (b > 0), right for a right turn
  const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2, ux = (c.x - a.x) / chord, uy = (c.y - a.y) / chord;
  const h = R * Math.cos(Math.abs(ang) / 2) * Math.sign(b), cx = mx - uy * h, cy = my + ux * h;
  const a0 = Math.atan2(a.y - cy, a.x - cx), out = [];
  for (let k = 1; k < steps; k++) { const th = a0 + ang * (k / steps); out.push({ x: cx + R * Math.cos(th), y: cy + R * Math.sin(th) }); }
  return out;
}

/** Bulged outline → chords. A course from corner i with bulge b is an arc of included angle 4·atan(b), to the left when b > 0. */
export function flatten(pts, tol = 0.01) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n], b = fin(a.b) ? a.b : 0;
    out.push({ x: a.x, y: a.y });
    if (b) out.push(...arcBetween(a, c, b, tol));
  }
  return out.slice(0, MAX_RING * 8);
}

/** An open course (a cut's path) with bulges → points from the first to the last. */
export function flattenOpen(pts, tol = 0.01) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    out.push({ x: pts[i].x, y: pts[i].y });
    if (i + 1 < pts.length && fin(pts[i].b) && pts[i].b) out.push(...arcBetween(pts[i], pts[i + 1], pts[i].b, tol));
  }
  return out.slice(0, MAX_RING * 8);
}

export function ringArea(r) { let s = 0; for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += a.x * b.y - b.x * a.y; } return s / 2; }
export const area = (r) => Math.abs(ringArea(r));
export function perimeter(r) { let s = 0; for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += Math.hypot(b.x - a.x, b.y - a.y); } return s; }
export function centroid(r) {
  let s = 0, cx = 0, cy = 0;
  for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n], k = a.x * b.y - b.x * a.y; s += k; cx += (a.x + b.x) * k; cy += (a.y + b.y) * k; }
  if (Math.abs(s) < 1e-12) { const n = r.length || 1; return { x: r.reduce((m, p) => m + p.x, 0) / n, y: r.reduce((m, p) => m + p.y, 0) / n }; }
  return { x: cx / (3 * s), y: cy / (3 * s) };
}
export const ccw = (r) => (ringArea(r) < 0 ? r.slice().reverse() : r.slice());
export function bbox(r) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of r) { if (p.x < a) a = p.x; if (p.y < b) b = p.y; if (p.x > c) c = p.x; if (p.y > d) d = p.y; } return { minX: a, minY: b, maxX: c, maxY: d }; }

export function pointInRing(p, r) {
  let inside = false;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const a = r[i], b = r[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}
export function distToRing(p, r) {
  let best = { d: Infinity, edge: -1, t: 0 };
  for (let i = 0, n = r.length; i < n; i++) { const q = distToSeg(p, r[i], r[(i + 1) % n]); if (q.d < best.d) best = { d: q.d, edge: i, t: q.t }; }
  return best;
}

const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
function segCross(a, b, c, d) {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    const t = d1 / (d1 - d2); return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }
  return null;
}
export function selfCrossings(r) {
  const out = [], n = r.length;
  if (n > 2000) return out;   // a bound on the pair loop; a ring this long is not checked
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const at = segCross(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]);
    if (at) out.push({ i, j, at });
  }
  return out;
}

export function triangulate(ring) {
  const r = ccw(ring), tris = [], idx = r.map((_, i) => i);
  let guard = r.length * r.length + 10;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const a = r[i0], b = r[i1], c = r[i2], cr = cross(a, b, c);
      if (cr < 0) continue;   // a reflex corner is never an ear
      if (cr === 0) { idx.splice(k, 1); cut = true; break; }   // a corner on a straight line: drop it
      let ear = true;
      for (const m of idx) {
        if (m === i0 || m === i1 || m === i2) continue;
        const p = r[m];
        if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0 && !((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y) || (p.x === c.x && p.y === c.y))) { ear = false; break; }
      }
      if (!ear) continue;
      tris.push([a, b, c]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;   // not a simple ring: stop with what was cut
  }
  if (idx.length === 3) { const [a, b, c] = idx.map((i) => r[i]); if (cross(a, b, c) > 0) tris.push([a, b, c]); }
  return tris;
}

/** Subject clipped to a counter-clockwise convex piece (Sutherland–Hodgman). */
function clipConvex(subject, clip) {
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], inp = out; out = [];
    for (let k = 0; k < inp.length; k++) {
      const p = inp[k], q = inp[(k + 1) % inp.length], sp = cross(a, b, p), sq = cross(a, b, q);
      if (sp >= 0) out.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) }); }
    }
  }
  return out;
}
export function overlapArea(a, b) {
  if (a.length < 3 || b.length < 3) return 0;
  const A = bbox(a), B = bbox(b);
  if (A.maxX <= B.minX || B.maxX <= A.minX || A.maxY <= B.minY || B.maxY <= A.minY) return 0;
  const sub = ccw(b);
  let s = 0;
  for (const tri of triangulate(a)) s += ringArea(clipConvex(sub, tri));   // signed: a concave subject may fold, the folds cancel
  return Math.max(0, s);
}

export function nearMisses(a, b, tol, eps = tol / 1000) {
  const out = [];
  for (const p of a) { const q = distToRing(p, b); if (q.d > eps && q.d <= tol) out.push({ at: { x: p.x, y: p.y }, d: q.d, edge: q.edge }); }
  return out;
}
export function sharedLength(a, b, eps = 1e-6) {
  let s = 0;
  for (let i = 0, n = a.length; i < n; i++) {
    const p = a[i], q = a[(i + 1) % n], len = Math.hypot(q.x - p.x, q.y - p.y); if (!(len > 0)) continue;
    for (let j = 0, m = b.length; j < m; j++) {
      const c = b[j], d = b[(j + 1) % m];
      if (Math.abs(cross(p, q, c)) / len > eps || Math.abs(cross(p, q, d)) / len > eps) continue;   // not on the same line
      const tc = ((c.x - p.x) * (q.x - p.x) + (c.y - p.y) * (q.y - p.y)) / (len * len), td = ((d.x - p.x) * (q.x - p.x) + (d.y - p.y) * (q.y - p.y)) / (len * len);
      const lo = Math.max(0, Math.min(tc, td)), hi = Math.min(1, Math.max(tc, td));
      if (hi > lo) s += (hi - lo) * len;
    }
  }
  return s;
}

export function cutByLine(ring, p, q, eps = 1e-9) {
  if (!Array.isArray(ring) || ring.length < 3) return { ok: false, why: 'ring' };
  const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
  if (!(len > 0)) return { ok: false, why: 'miss' };
  const side = (v) => { const s = (dx * (v.y - p.y) - dy * (v.x - p.x)) / len; return Math.abs(s) <= eps ? 0 : s; };
  const along = (v) => ((v.x - p.x) * dx + (v.y - p.y) * dy) / len;
  // the ring with a corner put in wherever an edge crosses the line
  const nodes = [];
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], sa = side(a), sb = side(b);
    nodes.push({ x: a.x, y: a.y, s: sa });
    if (sa === 0 && sb === 0) return { ok: false, why: 'along' };
    if (sa * sb < 0) { const t = sa / (sa - sb); nodes.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), s: 0 }); }
  }
  const N = nodes.length;
  // a corner on the line is a crossing when the outline changes side there, a touch when it does not
  const cuts = [];
  for (let i = 0; i < N; i++) {
    if (nodes[i].s !== 0) continue;
    const a = nodes[(i + N - 1) % N].s, b = nodes[(i + 1) % N].s;
    if (a * b < 0) cuts.push(i);
  }
  if (cuts.length < 2) return { ok: false, why: 'miss' };
  if (cuts.length % 2) return { ok: false, why: 'along' };
  cuts.sort((i, j) => along(nodes[i]) - along(nodes[j]));
  const next = nodes.map((_, i) => (i + 1) % N), pt = nodes.map((v) => v);
  for (let k = 0; k < cuts.length; k += 2) {
    const a = cuts[k], b = cuts[k + 1], a2 = pt.length, b2 = a2 + 1;
    pt.push({ ...nodes[a] }, { ...nodes[b] });
    next[a2] = next[a]; next[b2] = next[b]; next[a] = b2; next[b] = a2;
  }
  const seen = new Uint8Array(pt.length), left = [], right = [];
  for (let s0 = 0; s0 < pt.length; s0++) {
    if (seen[s0]) continue;
    const r = []; let s = 0, i = s0, guard = pt.length + 2;
    while (!seen[i] && guard-- > 0) { seen[i] = 1; r.push({ x: pt[i].x, y: pt[i].y }); if (pt[i].s !== 0) s = pt[i].s; i = next[i]; }
    if (r.length < 3 || area(r) <= eps * eps) continue;
    (s > 0 ? left : right).push(r);
  }
  if (!left.length || !right.length) return { ok: false, why: 'miss' };
  return { ok: true, left, right };
}

export function cutToArea(ring, dir, target, eps = 1e-9) {
  const total = area(ring);
  if (!(target > 0) || !(target < total)) return { ok: false, why: 'area' };
  const ux = Math.cos(dir), uy = Math.sin(dir), nx = -uy, ny = ux;   // the normal points to the line's left
  let lo = Infinity, hi = -Infinity;
  for (const v of ring) { const d = v.x * nx + v.y * ny; if (d < lo) lo = d; if (d > hi) hi = d; }
  const c = centroid(ring), span = Math.max(hi - lo, 1e-9);
  const at = (d) => { const o = { x: c.x * ux * ux + c.y * ux * uy + nx * d, y: c.x * ux * uy + c.y * uy * uy + ny * d }; return [o, { x: o.x + ux * span, y: o.y + uy * span }]; };
  const leftOf = (d) => { const [p, q] = at(d), r = cutByLine(ring, p, q, span * 1e-12); return r.ok ? { r, a: r.left.reduce((m, x) => m + area(x), 0) } : null; };
  let a = lo, b = hi, best = null;   // the area on the left falls from the whole ring at lo to nothing at hi
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2, got = leftOf(m);
    if (!got) { // a corner or an edge exactly on the line: step aside by a hair
      const g2 = leftOf(m + span * 1e-7); if (!g2) return { ok: false, why: 'along' };
      best = { ...g2, d: m + span * 1e-7 };
    } else best = { ...got, d: m };
    if (Math.abs(best.a - target) <= eps * total) break;
    if (best.a > target) a = best.d; else b = best.d;
  }
  if (!best || Math.abs(best.a - target) > 1e-6 * total) return { ok: false, why: 'area' };
  return { ok: true, left: best.r.left, right: best.r.right, line: at(best.d), area: best.a };
}

export function merge(ringA, ringB, tol = 1e-6, opts = {}) {
  if (ringA.length < 3 || ringB.length < 3) return { ok: false, why: 'ring' };
  let A = ccw(ringA).map((p) => ({ x: p.x, y: p.y })), B = ccw(ringB).map((p) => ({ x: p.x, y: p.y }));
  const aA = area(A), aB = area(B);
  if (overlapArea(A, B) > Math.max(tol * tol, 1e-9 * Math.min(aA, aB))) return { ok: false, why: 'overlap' };
  // corners of one within tol of a corner of the other become that corner; a corner on the other's edge is put into that edge
  for (const p of B) for (const q of A) if (Math.hypot(p.x - q.x, p.y - q.y) <= tol) { p.x = q.x; p.y = q.y; break; }
  const insert = (R, others) => {
    const out = [];
    for (let i = 0, n = R.length; i < n; i++) {
      const a = R[i], b = R[(i + 1) % n], on = [];
      for (const p of others) {
        if ((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y)) continue;
        const q = distToSeg(p, a, b);
        if (q.d <= tol && q.t > 0 && q.t < 1) on.push({ t: q.t, p });
      }
      out.push(a); on.sort((u, v) => u.t - v.t);
      for (const o of on) if (!out.some((z) => z.x === o.p.x && z.y === o.p.y)) out.push({ x: o.p.x, y: o.p.y });
    }
    return out;
  };
  A = insert(A, B); B = insert(B, A);
  const key = (p) => p.x + ',' + p.y;
  const edges = new Map();   // "from>to" → { a, b }
  for (const R of [A, B]) for (let i = 0, n = R.length; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; if (key(a) !== key(b)) edges.set(key(a) + '>' + key(b), { a, b }); }
  let shared = 0;
  for (const k of [...edges.keys()]) { const [f, t] = k.split('>'); const back = t + '>' + f; if (edges.has(k) && edges.has(back)) { edges.delete(k); edges.delete(back); shared++; } }
  if (!shared) return { ok: false, why: 'apart' };
  if (!edges.size) return { ok: false, why: 'hole' };
  // 0.13 LR.14: where outlines meet at a corner there are several ways on; the one turning furthest left closes the wedge of land on the left
  // of the way in, so lots that only touch come out as separate loops and a gap that touches the outside comes out as one pinched outline
  const out = new Map();
  for (const e of edges.values()) { const k = key(e.a); (out.get(k) || out.set(k, []).get(k)).push(e); }
  const used = new Set(), loops = [];
  for (const e0 of edges.values()) {
    if (used.has(e0)) continue;
    const ring = []; let e = e0, guard = edges.size + 2;
    while (e && !used.has(e) && guard-- > 0) {
      used.add(e); ring.push({ x: e.a.x, y: e.a.y });
      const next = (out.get(key(e.b)) || []).filter((x) => !used.has(x) || x === e0);
      if (!next.length) { e = null; break; }
      if (next.length === 1) { e = next[0]; continue; }
      const din = Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x); let best = null, bt = -Infinity;
      for (const x of next) { let t = Math.atan2(x.b.y - x.a.y, x.b.x - x.a.x) - din; while (t > Math.PI) t -= 2 * Math.PI; while (t <= -Math.PI) t += 2 * Math.PI; if (t > bt) { bt = t; best = x; } }
      e = best;
    }
    if (e !== e0) return { ok: false, why: 'hole' };   // a dead end: the outlines do not close
    loops.push(ring);
  }
  const tidy = (ring) => { const c = ring.filter((p, i) => { const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length]; return Math.abs(cross(a, p, b)) > 1e-12 * (1 + Math.hypot(b.x - a.x, b.y - a.y)); }); return c.length >= 3 ? c : ring; };
  const info = loops.map((r) => ({ ring: tidy(r), signed: ringArea(r) }));
  const outer = info.filter((x) => x.signed > 0), holes = info.filter((x) => x.signed < 0);
  if (outer.length !== 1) return { ok: false, why: outer.length ? 'touch' : 'hole', pieces: outer.length };
  const o = outer[0].ring;
  if (holes.length) {
    const hs = holes.map((h) => ({ ring: h.ring.slice().reverse(), area: -h.signed }));
    if (!opts.fill) return { ok: false, why: 'hole', holes: hs, outer: o };
    const filled = hs.reduce((m, h) => m + h.area, 0);
    return { ok: true, ring: o, area: area(o), sum: aA + aB, filled, holes: hs };
  }
  // a corner the outline passes twice is a pinch: a gap that meets the outside there
  const seen = new Map(); const pinched = [];
  for (const p of o) { const k = key(p); if (seen.has(k)) pinched.push({ x: p.x, y: p.y }); else seen.set(k, 1); }
  return { ok: true, ring: o, area: area(o), sum: aA + aB, ...(pinched.length ? { pinched } : {}) };
}

/* ---------------------------------------------------------------- 0.13 LR.14: gaps measured, curved cuts, snapping */

export function gapAreas(a, b, tol, eps = tol / 1000) {
  const A = ccw(a), B = ccw(b), pieces = [];
  if (!(tol > 0) || A.length < 3 || B.length < 3) return { area: 0, maxWidth: 0, pieces };
  const nA = A.length, nB = B.length;
  for (let i = 0; i < nA; i++) {
    const p = A[i], q = A[(i + 1) % nA], len = Math.hypot(q.x - p.x, q.y - p.y); if (!(len > 0)) continue;
    const ux = (q.x - p.x) / len, uy = (q.y - p.y) / len;
    for (let j = 0; j < nB; j++) {
      const c = B[j], d = B[(j + 1) % nB];
      // across: distance to the right of p → q (outside a); along: position on p → q
      const gc = -(ux * (c.y - p.y) - uy * (c.x - p.x)), gd = -(ux * (d.y - p.y) - uy * (d.x - p.x));
      const tc = (c.x - p.x) * ux + (c.y - p.y) * uy, td = (d.x - p.x) * ux + (d.y - p.y) * uy;
      if (!(td < tc)) continue;                       // not facing: b's side must run the other way
      let lo = Math.max(0, td), hi = Math.min(len, tc);
      if (!(hi - lo > eps)) continue;
      const g = (s) => gc + ((tc - s) / (tc - td)) * (gd - gc);   // the gap at position s along a's side
      // keep the part where the gap is between 0 and tol: g is linear along the side, so each limit cuts it once
      const keep = (below, lim) => {   // below: keep g <= lim, else keep g >= lim
        const f0 = below ? lim - g(lo) : g(lo) - lim, f1 = below ? lim - g(hi) : g(hi) - lim;
        if (f0 >= 0 && f1 >= 0) return true;
        if (f0 < 0 && f1 < 0) return false;
        const m = lo + (hi - lo) * (f0 / (f0 - f1));
        if (f0 < 0) lo = m; else hi = m;
        return true;
      };
      if (!keep(true, tol) || !keep(false, 0) || !(hi - lo > eps)) continue;
      const w0 = Math.max(0, g(lo)), w1 = Math.max(0, g(hi));
      if (Math.max(w0, w1) <= eps) continue;          // the sides lie together: no gap
      pieces.push({ a: i, b: j, from: { x: p.x + ux * lo, y: p.y + uy * lo }, to: { x: p.x + ux * hi, y: p.y + uy * hi }, w0, w1, length: hi - lo, area: (w0 + w1) / 2 * (hi - lo) });
    }
  }
  return { area: pieces.reduce((m, x) => m + x.area, 0), maxWidth: pieces.reduce((m, x) => Math.max(m, x.w0, x.w1), 0), pieces };
}

/** Distinct crossings of an open course with a ring: [{ s (position along the course), point, edge, u }] sorted along the course. */
function pathCrossings(course, ring, eps) {
  const hits = [];
  for (let k = 0; k + 1 < course.length; k++) {
    const p = course[k], q = course[k + 1], dx = q.x - p.x, dy = q.y - p.y, pl = Math.hypot(dx, dy); if (!(pl > 0)) continue;
    for (let i = 0, n = ring.length; i < n; i++) {
      const c = ring[i], d = ring[(i + 1) % n], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex;
      if (den === 0) continue;                        // parallel: an overlap along a side is no crossing (the ends of it are found on the next sides)
      const t = ((c.x - p.x) * ey - (c.y - p.y) * ex) / den, u = ((c.x - p.x) * dy - (c.y - p.y) * dx) / den;
      const te = eps / pl, ue = eps / Math.hypot(ex, ey);
      if (t < -te || t > 1 + te || u < -ue || u > 1 + ue) continue;
      hits.push({ s: k + Math.min(1, Math.max(0, t)), point: { x: p.x + t * dx, y: p.y + t * dy }, edge: i, u: Math.min(1, Math.max(0, u)) });
    }
  }
  hits.sort((x, y) => x.s - y.s);
  const out = [];
  for (const h of hits) if (!out.some((o) => Math.hypot(o.point.x - h.point.x, o.point.y - h.point.y) <= eps)) out.push(h);
  return out;
}

export function cutByPath(ringIn, path, tol = 1e-6, eps = 1e-9) {
  if (!Array.isArray(ringIn) || ringIn.length < 3) return { ok: false, why: 'ring' };
  if (!Array.isArray(path) || path.length < 2 || path.some((v) => !v || !fin(v.x) || !fin(v.y))) return { ok: false, why: 'path' };
  const ring = ccw(ringIn).map((v) => ({ x: v.x, y: v.y })), course = flattenOpen(path, tol), e = Math.max(eps, Math.sqrt(area(ring)) * 1e-12);
  const hits = pathCrossings(course, ring, e);
  if (hits.length !== 2) return { ok: false, why: 'crossings', n: hits.length };
  const [P, Q] = hits;
  // the course between the two crossings, and a check that it lies inside the ring
  const inner = [];
  for (let k = 0; k < course.length; k++) if (k > P.s && k < Q.s) inner.push({ x: course[k].x, y: course[k].y });
  const probe = inner.length ? inner[Math.floor(inner.length / 2)] : { x: (P.point.x + Q.point.x) / 2, y: (P.point.y + Q.point.y) / 2 };
  if (!pointInRing(probe, ring)) return { ok: false, why: 'outside' };
  // a crossing at the end of a side is the next corner
  const n0 = ring.length;
  for (const h of [P, Q]) {
    const c = ring[h.edge], d = ring[(h.edge + 1) % n0], L = Math.hypot(d.x - c.x, d.y - c.y);
    if ((1 - h.u) * L <= e) { h.edge = (h.edge + 1) % n0; h.u = 0; h.point = { x: ring[h.edge].x, y: ring[h.edge].y }; }
    else if (h.u * L <= e) { h.u = 0; h.point = { x: c.x, y: c.y }; }
  }
  // the ring with the two crossings put in
  const nodes = [], at = {};
  for (let i = 0; i < n0; i++) {
    nodes.push({ x: ring[i].x, y: ring[i].y });
    for (const [name, h] of [['P', P], ['Q', Q]]) if (h.edge === i && h.u <= 0) at[name] = nodes.length - 1;
    const here = [['P', P], ['Q', Q]].filter(([, h]) => h.edge === i && h.u > 0).sort((x, y) => x[1].u - y[1].u);
    for (const [name, h] of here) { nodes.push({ x: h.point.x, y: h.point.y }); at[name] = nodes.length - 1; }
  }
  const ip = at.P, iq = at.Q, N = nodes.length;
  if (ip === iq) return { ok: false, why: 'crossings', n: 1 };
  const arc = (from, to) => { const r = []; for (let k = from; ; k = (k + 1) % N) { r.push({ x: nodes[k].x, y: nodes[k].y }); if (k === to) break; } return r; };
  const chord = [{ x: nodes[ip].x, y: nodes[ip].y }, ...inner, { x: nodes[iq].x, y: nodes[iq].y }];
  const right = arc(ip, iq).concat(inner.slice().reverse());   // the ring from P to Q, then back along the course: the land to the right of P → Q
  const left = arc(iq, ip).concat(inner);                       // Q round to P, then along the course to Q: the land to the left
  if (area(right) <= e * e || area(left) <= e * e) return { ok: false, why: 'miss' };
  return { ok: true, left: [left], right: [right], chord };
}

export function cutByArc(ring, p, q, bulge, tol = 1e-6, eps = 1e-9) {
  if (!p || !q || !fin(bulge) || !(Math.hypot(q.x - p.x, q.y - p.y) > 0)) return { ok: false, why: 'path' };
  return cutByPath(ring, [{ x: p.x, y: p.y, b: bulge }, { x: q.x, y: q.y }], tol, eps);
}

export function cutArcToArea(ring, p, q, target, tol = 1e-6, eps = 1e-9) {
  const total = area(ring);
  if (!(target > 0) || !(target < total)) return { ok: false, why: 'area' };
  const at = (b) => { const r = cutByArc(ring, p, q, b, tol, eps); return r.ok ? { r, a: area(r.left[0]) } : null; };
  // the left area changes steadily with the bulge while the arc stays inside the ring: look along the bulges for the two between which the target lies, then bisect
  const grid = []; for (let k = 0; k <= 40; k++) { const b = -1 + k / 20, v = at(b); if (v) grid.push({ b, a: v.a }); }
  const brackets = [];
  for (let k = 0; k + 1 < grid.length; k++) { const x = grid[k], y = grid[k + 1]; if ((x.a - target) * (y.a - target) <= 0 && y.b - x.b < 0.05 + 1e-12) brackets.push([x, y]); }
  brackets.sort((u, v) => Math.min(Math.abs(u[0].b), Math.abs(u[1].b)) - Math.min(Math.abs(v[0].b), Math.abs(v[1].b)));   // the arc that bends least first
  for (let [x, y] of brackets) {
    for (let it = 0; it < 200; it++) {
      const m = (x.b + y.b) / 2, v = at(m); if (!v) break;
      if (Math.abs(v.a - target) <= 1e-13 * total) return { ok: true, left: v.r.left, right: v.r.right, chord: v.r.chord, bulge: m, area: v.a };
      if ((x.a - target) * (v.a - target) <= 0) y = { b: m, a: v.a }; else x = { b: m, a: v.a };
    }
    const m = (x.b + y.b) / 2, v = at(m);
    if (v && Math.abs(v.a - target) <= 1e-9 * total) return { ok: true, left: v.r.left, right: v.r.right, chord: v.r.chord, bulge: m, area: v.a };
  }
  return { ok: false, why: 'area' };
}

export function snapRing(ring, targets, tol) {
  const moved = [], out = ring.map((v) => ({ x: v.x, y: v.y }));
  if (!(tol > 0)) return { ring: out, moved };
  out.forEach((v, i) => {
    let best = null;
    for (const T of targets) {
      for (const c of T) { const d = Math.hypot(c.x - v.x, c.y - v.y); if (d <= tol && (!best || d < best.d - 1e-15 || (best.kind === 'edge' && d <= best.d))) best = { d, to: { x: c.x, y: c.y }, kind: 'corner' }; }
    }
    if (!best) for (const T of targets) for (let k = 0, n = T.length; k < n; k++) {
      const a = T[k], b = T[(k + 1) % n], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; if (!(l2 > 0)) continue;
      const t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.y - a.y) * dy) / l2)), px = a.x + t * dx, py = a.y + t * dy, d = Math.hypot(v.x - px, v.y - py);
      if (d <= tol && (!best || d < best.d)) best = { d, to: { x: px, y: py }, kind: 'edge' };
    }
    if (best && best.d > 0) { moved.push({ i, from: { x: v.x, y: v.y }, to: best.to, d: best.d, kind: best.kind }); out[i] = { x: best.to.x, y: best.to.y }; }
  });
  return { ring: out, moved };
}
