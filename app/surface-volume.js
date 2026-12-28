/* SPDX-License-Identifier: Apache-2.0 */

import { MAX_VERTICES } from './featureline.js';   // MW.1224
/**
 * surface-volume.js — Volume between two surfaces (MW.284): cut, fill and net between ANY two surfaces, by two methods, kept as a volume surface.
 * The numbers are this file (bin/test-civilcraft-volume-1209.mjs); the panel is surface-volume-ui.js. No DOM, no strings.
 *
 * Words: the BASE surface is what is there, the COMPARISON surface is what it is compared with. d = comparison − base at a place: d > 0 is FILL (the
 * comparison is higher), d < 0 is CUT. net = fill − cut (the sign the Earthwork block already uses). Lengths are project units, volumes units cubed.
 *
 *   Method `prism` (triangle prisms, exact): every triangle of the base is laid over the triangles of the comparison; the overlap of two triangles is a
 *     convex plan polygon on which d is a plane (linear), so the volume of the prism is exact: plan area × the mean of d at the polygon's corners (taken fan by
 *     fan). A polygon the zero line of d passes through is split on that line first, so cut and fill never cancel inside a piece. Breaklines and edges count
 *     fully because the triangles are used, not samples. An outline is cut into triangles and every piece is clipped to them.
 *   Method `grid` (grid of cells): square cells on a grid anchored at whole multiples of the cell size (the Earthwork block's own), both surfaces read at the
 *     centers; each cell is a prism of d × area. `cell` is typed or automatic (about 250,000 cells, a tidy value).
 *
 *   crossingLines(zero, base, comp) → the zero pieces joined into 3D lines (MW.1224)
 *   compareSurfaces(base, comp, { method, cell, region: [[{x,y}…]…] | null, shrink, swell, keep }) →
 *     { ok, method, cut, fill, net, cutArea, fillArea, area, maxCut, maxFill, cell?, cells?, pieces: [{ xy: [x,y,x,y…], d: [..] }], zero: [[x1,y1,x2,y2]…], truncated, usable, haul, netAfterShrink, … }
 *     or { ok: false, why: 'empty' | 'outline' | 'nosurface' }. `shrink` (percent of the cut lost when it is compacted in fill) and `swell` (percent a cut grows when dug,
 *     loose volume to haul) are typed by the person; they change `usable`, `netAfterShrink` and `loose` only, never cut and fill in place.
 *   bands(maxAbs) → { step, edges } the depth bands the volume surface is colored by (a tidy step, up to 4 bands each side)
 *   volumeCsv(rec, res, labels) → text; parseCsv(text) → rows
 */

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const MAX_PIECES = 400000;   // plan pieces kept for drawing; the totals are always whole

/** Neumaier's compensated sum: a volume of millions of small prisms keeps its digits. */
class Sum {
  constructor() { this.s = 0; this.c = 0; }
  add(x) { const t = this.s + x; this.c += Math.abs(this.s) >= Math.abs(x) ? (this.s - t) + x : (x - t) + this.s; this.s = t; }
  get v() { return this.s + this.c; }
}

// ---------------------------------------------------------------------------------------------------------------- triangles
/** A Surface → { n, X, Y, Z (project coordinates, Float64), tris (3 per triangle), bounds }. */
export function meshOf(s) {
  const { X, Y, Z, tris, ox, oy } = s;
  const n = X.length, x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = X[i] + ox; y[i] = Y[i] + oy; }
  return { n, X: x, Y: y, Z, tris, nT: tris.length / 3, bounds: s.bounds || boundsOf(x, y, tris) };
}
function boundsOf(x, y, tris) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < tris.length; i++) { const k = tris[i]; if (x[k] < a) a = x[k]; if (x[k] > c) c = x[k]; if (y[k] < b) b = y[k]; if (y[k] > d) d = y[k]; }
  return { minX: a, minY: b, maxX: c, maxY: d };
}

/** The plane z = z0 + gx·x + gy·y of triangle t in coordinates moved by (cx, cy); null when it stands on its edge (no plan area). */
function planeOf(m, t, cx, cy) {
  const a = m.tris[3 * t], b = m.tris[3 * t + 1], c = m.tris[3 * t + 2];
  const x0 = m.X[a] - cx, y0 = m.Y[a] - cy, x1 = m.X[b] - cx, y1 = m.Y[b] - cy, x2 = m.X[c] - cx, y2 = m.Y[c] - cy;
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (!(Math.abs(det) > 1e-12)) return null;
  const dz1 = m.Z[b] - m.Z[a], dz2 = m.Z[c] - m.Z[a];
  const gx = (dz1 * (y2 - y0) - dz2 * (y1 - y0)) / det, gy = (dz2 * (x1 - x0) - dz1 * (x2 - x0)) / det;
  const ccw = det > 0;
  return { z0: m.Z[a] - gx * x0 - gy * y0, gx, gy, tri: ccw ? [x0, y0, x1, y1, x2, y2] : [x0, y0, x2, y2, x1, y1], det };
}

/** Sutherland–Hodgman: the part of convex polygon `poly` ([x, y, x, y …]) inside the counter-clockwise triangle `tri` ([x0,y0,x1,y1,x2,y2]). */
export function clipTri(poly, tri) {
  let cur = poly;
  for (let e = 0; e < 3 && cur.length >= 6; e++) {
    const ax = tri[2 * e], ay = tri[2 * e + 1], bx = tri[2 * ((e + 1) % 3)], by = tri[2 * ((e + 1) % 3) + 1];
    const ex = bx - ax, ey = by - ay, out = [], n = cur.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, px = cur[2 * i], py = cur[2 * i + 1], qx = cur[2 * j], qy = cur[2 * j + 1];
      const fp = ex * (py - ay) - ey * (px - ax), fq = ex * (qy - ay) - ey * (qx - ax);
      if (fp >= 0) out.push(px, py);
      if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) { const u = fp / (fp - fq); out.push(px + (qx - px) * u, py + (qy - py) * u); }
    }
    cur = out;
  }
  return cur.length >= 6 ? cur : null;
}
export const polyArea = (p) => { let s = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; } return s / 2; };

/** Splits a plan polygon with d at its corners by the line d = 0 → { pos, neg, seg } (polygons with d at every corner; seg the zero line's piece or null). */
function splitZero(xy, d) {
  const n = d.length, res = {};
  for (const sign of [1, -1]) {
    const px = [], pd = [], cross = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, fp = sign * d[i], fq = sign * d[j];
      if (fp >= 0) { px.push(xy[2 * i], xy[2 * i + 1]); pd.push(d[i]); }
      if (sign > 0 && d[i] === 0) cross.push(xy[2 * i], xy[2 * i + 1]);   // MW.1224: a corner lying on the zero line is an end of its piece
      if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) { const u = fp / (fp - fq), x = xy[2 * i] + (xy[2 * j] - xy[2 * i]) * u, y = xy[2 * i + 1] + (xy[2 * j + 1] - xy[2 * i + 1]) * u; px.push(x, y); pd.push(0); cross.push(x, y); }
    }
    res[sign > 0 ? 'pos' : 'neg'] = pd.length >= 3 ? { xy: px, d: pd } : null;
    if (sign > 0 && cross.length === 4 && d.some((v) => v > 0) && d.some((v) => v < 0)) res.seg = cross;
  }
  return res;
}
/** The prism volume over a convex polygon on which d is linear: fan triangles, area × mean d at the corners. */
function prismOf(poly) {
  const n = poly.d.length;
  let v = 0, a = 0;
  for (let k = 1; k < n - 1; k++) {
    const ax = poly.xy[2 * k] - poly.xy[0], ay = poly.xy[2 * k + 1] - poly.xy[1], bx = poly.xy[2 * k + 2] - poly.xy[0], by = poly.xy[2 * k + 3] - poly.xy[1];
    const ar = Math.abs(ax * by - ay * bx) / 2;
    a += ar; v += ar * (poly.d[0] + poly.d[k] + poly.d[k + 1]) / 3;
  }
  return { v, a };
}

// ---------------------------------------------------------------------------------------------------------------- outlines
/** Ear clipping: a simple polygon [{x,y}] (either way round) → triangles [[ax,ay,bx,by,cx,cy] counter-clockwise] | null (it crosses itself). */
export function triangulateOutline(pts, scale = 1) {
  const n = pts.length;
  if (n < 3) return null;
  let idx = pts.map((_, i) => i);
  const area = (() => { let s = 0; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; s += p.x * q.y - q.x * p.y; } return s / 2; })();
  if (!(Math.abs(area) > 1e-12 * scale * scale)) return null;
  if (area < 0) idx.reverse();
  const P = (i) => pts[i];
  const cross = (a, b, c) => (P(b).x - P(a).x) * (P(c).y - P(a).y) - (P(b).y - P(a).y) * (P(c).x - P(a).x);
  const inside = (a, b, c, p) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n + 10) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const a = idx[(k + idx.length - 1) % idx.length], b = idx[k], c = idx[(k + 1) % idx.length];
      if (!(cross(a, b, c) > 1e-14 * scale * scale)) continue;
      let ear = true;
      for (const q of idx) { if (q === a || q === b || q === c) continue; const pq = P(q); if ((pq.x === P(a).x && pq.y === P(a).y) || (pq.x === P(b).x && pq.y === P(b).y) || (pq.x === P(c).x && pq.y === P(c).y)) continue; if (inside(a, b, c, q)) { ear = false; break; } }
      if (!ear) continue;
      out.push([P(a).x, P(a).y, P(b).x, P(b).y, P(c).x, P(c).y]);
      idx.splice(k, 1); cut = true; break;
    }
    if (!cut) {
      // collinear leftovers (a corner on a straight side): drop a zero-area corner and go on
      const z = idx.findIndex((b, k) => Math.abs(cross(idx[(k + idx.length - 1) % idx.length], b, idx[(k + 1) % idx.length])) <= 1e-14 * scale * scale);
      if (z < 0) return null;
      idx.splice(z, 1);
    }
  }
  if (idx.length === 3 && cross(idx[0], idx[1], idx[2]) > 0) out.push([P(idx[0]).x, P(idx[0]).y, P(idx[1]).x, P(idx[1]).y, P(idx[2]).x, P(idx[2]).y]);
  return out.length ? out : null;
}
const insidePoly = (x, y, poly) => { let o = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const p = poly[i], q = poly[j]; if ((p.y > y) !== (q.y > y) && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) o = !o; } return o; };
const insideAny = (x, y, polys) => { for (let k = 0; k < polys.length; k++) if (insidePoly(x, y, polys[k])) return true; return false; };

// ---------------------------------------------------------------------------------------------------------------- the two methods
function prismMethod(A, B, region, keep, visit = null) {
  const ba = A.bounds, bb = B.bounds;
  let b = { minX: Math.max(ba.minX, bb.minX), minY: Math.max(ba.minY, bb.minY), maxX: Math.min(ba.maxX, bb.maxX), maxY: Math.min(ba.maxY, bb.maxY) };
  if (region?.length) {
    const r = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const poly of region) for (const p of poly) { r.minX = Math.min(r.minX, p.x); r.minY = Math.min(r.minY, p.y); r.maxX = Math.max(r.maxX, p.x); r.maxY = Math.max(r.maxY, p.y); }
    b = { minX: Math.max(b.minX, r.minX), minY: Math.max(b.minY, r.minY), maxX: Math.min(b.maxX, r.maxX), maxY: Math.min(b.maxY, r.maxY) };
  }
  const W = b.maxX - b.minX, H = b.maxY - b.minY;
  if (!(W > 0 && H > 0)) return { ok: false, why: 'empty' };
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, scale = Math.max(W, H);
  // the outline as triangles (in the moved coordinates), with boxes
  let rtris = null;
  if (region?.length) {
    rtris = [];
    for (const poly of region) {
      const tr = triangulateOutline(poly.map((p) => ({ x: p.x - cx, y: p.y - cy })), scale);
      if (!tr) return { ok: false, why: 'outline' };
      rtris.push(...tr);
    }
    for (const t of rtris) { t.bx0 = Math.min(t[0], t[2], t[4]); t.bx1 = Math.max(t[0], t[2], t[4]); t.by0 = Math.min(t[1], t[3], t[5]); t.by1 = Math.max(t[1], t[3], t[5]); }
  }
  // an index of the comparison's triangles
  const cell = Math.max(scale / 2000, Math.sqrt((W * H) / Math.max(1, B.nT)) * 1.5);
  const gx = Math.max(1, Math.min(2000, Math.ceil(W / cell))), gy = Math.max(1, Math.min(2000, Math.ceil(H / cell)));
  const gcw = W / gx, gch = H / gy;
  const grid = new Array(gx * gy);
  const planesB = new Array(B.nT), boxB = new Float64Array(B.nT * 4);
  const cellRange = (x0, x1, y0, y1) => [Math.max(0, Math.floor((x0 - b.minX) / gcw)), Math.min(gx - 1, Math.floor((x1 - b.minX) / gcw)), Math.max(0, Math.floor((y0 - b.minY) / gch)), Math.min(gy - 1, Math.floor((y1 - b.minY) / gch))];
  for (let t = 0; t < B.nT; t++) {
    const i = B.tris[3 * t], j = B.tris[3 * t + 1], k = B.tris[3 * t + 2];
    const x0 = Math.min(B.X[i], B.X[j], B.X[k]), x1 = Math.max(B.X[i], B.X[j], B.X[k]), y0 = Math.min(B.Y[i], B.Y[j], B.Y[k]), y1 = Math.max(B.Y[i], B.Y[j], B.Y[k]);
    boxB[4 * t] = x0; boxB[4 * t + 1] = x1; boxB[4 * t + 2] = y0; boxB[4 * t + 3] = y1;
    if (x1 < b.minX || x0 > b.maxX || y1 < b.minY || y0 > b.maxY) continue;
    const [c0, c1, r0, r1] = cellRange(x0, x1, y0, y1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) (grid[r * gx + c] || (grid[r * gx + c] = [])).push(t);
  }
  const stamp = new Int32Array(B.nT).fill(-1);
  const cut = new Sum(), fill = new Sum(), cutA = new Sum(), fillA = new Sum();
  let maxCut = 0, maxFill = 0, count = 0, truncated = false;
  const pieces = [], zero = [];
  const tiny = 1e-12 * scale * scale;
  const take = (poly, planeA, planeB, ta, tb) => {
    const m = poly.length / 2, d = new Array(m);
    for (let i = 0; i < m; i++) { const x = poly[2 * i], y = poly[2 * i + 1]; d[i] = (planeB.z0 + planeB.gx * x + planeB.gy * y) - (planeA.z0 + planeA.gx * x + planeA.gy * y); }
    const sp = splitZero(poly, d);
    if (sp.seg) zero.push([sp.seg[0] + cx, sp.seg[1] + cy, sp.seg[2] + cx, sp.seg[3] + cy]);
    for (const [part, sign] of [[sp.pos, 1], [sp.neg, -1]]) {
      if (!part) continue;
      const pr = prismOf(part);
      if (!(pr.a > tiny)) continue;
      count++;
      if (visit) visit(part.xy, part.d, planeA, planeB, cx, cy, ta, tb, pr.a);   // FX.1092: the 3D colors read every piece (its corners in coordinates moved by cx, cy)
      let top = 0; for (const v of part.d) top = Math.max(top, Math.abs(v));
      if (sign > 0) { fill.add(pr.v); fillA.add(pr.a); if (top > maxFill) maxFill = top; } else { cut.add(-pr.v); cutA.add(pr.a); if (top > maxCut) maxCut = top; }
      if (keep) {
        if (pieces.length < MAX_PIECES) { const xy = new Array(part.xy.length); for (let i = 0; i < xy.length; i += 2) { xy[i] = part.xy[i] + cx; xy[i + 1] = part.xy[i + 1] + cy; } pieces.push({ xy, d: part.d }); } else truncated = true;
      }
    }
  };
  for (let ta = 0; ta < A.nT; ta++) {
    const i = A.tris[3 * ta], j = A.tris[3 * ta + 1], k = A.tris[3 * ta + 2];
    const x0 = Math.min(A.X[i], A.X[j], A.X[k]), x1 = Math.max(A.X[i], A.X[j], A.X[k]), y0 = Math.min(A.Y[i], A.Y[j], A.Y[k]), y1 = Math.max(A.Y[i], A.Y[j], A.Y[k]);
    if (x1 < b.minX || x0 > b.maxX || y1 < b.minY || y0 > b.maxY) continue;
    const pa = planeOf(A, ta, cx, cy);
    if (!pa) continue;
    const [c0, c1, r0, r1] = cellRange(x0, x1, y0, y1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const list = grid[r * gx + c];
      if (!list) continue;
      for (const tb of list) {
        if (stamp[tb] === ta) continue;
        stamp[tb] = ta;
        if (boxB[4 * tb + 1] < x0 || boxB[4 * tb] > x1 || boxB[4 * tb + 3] < y0 || boxB[4 * tb + 2] > y1) continue;
        let pb = planesB[tb];
        if (pb === undefined) pb = planesB[tb] = planeOf(B, tb, cx, cy);
        if (!pb) continue;
        let poly = clipTri(pa.tri, pb.tri);
        if (!poly || !(Math.abs(polyArea(poly)) > tiny)) continue;
        if (rtris) {
          let px0 = Infinity, px1 = -Infinity, py0 = Infinity, py1 = -Infinity;
          for (let q = 0; q < poly.length; q += 2) { px0 = Math.min(px0, poly[q]); px1 = Math.max(px1, poly[q]); py0 = Math.min(py0, poly[q + 1]); py1 = Math.max(py1, poly[q + 1]); }
          for (const rt of rtris) {
            if (rt.bx1 < px0 || rt.bx0 > px1 || rt.by1 < py0 || rt.by0 > py1) continue;
            const sub = clipTri(poly, rt);
            if (sub && Math.abs(polyArea(sub)) > tiny) take(sub, pa, pb, ta, tb);
          }
        } else take(poly, pa, pb, ta, tb);
      }
    }
  }
  return { ok: true, method: 'prism', cut: cut.v, fill: fill.v, cutArea: cutA.v, fillArea: fillA.v, maxCut, maxFill, count, pieces, zero, truncated };
}

function niceCell(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
function gridMethod(base, comp, region, cellIn, keep) {
  const ba = base.bounds, bb = comp.bounds;
  let b = { minX: Math.max(ba.minX, bb.minX), minY: Math.max(ba.minY, bb.minY), maxX: Math.min(ba.maxX, bb.maxX), maxY: Math.min(ba.maxY, bb.maxY) };
  if (region?.length) {
    const r = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const poly of region) for (const p of poly) { r.minX = Math.min(r.minX, p.x); r.minY = Math.min(r.minY, p.y); r.maxX = Math.max(r.maxX, p.x); r.maxY = Math.max(r.maxY, p.y); }
    b = { minX: Math.max(b.minX, r.minX), minY: Math.max(b.minY, r.minY), maxX: Math.min(b.maxX, r.maxX), maxY: Math.min(b.maxY, r.maxY) };
  }
  const W = b.maxX - b.minX, H = b.maxY - b.minY;
  if (!(W > 0 && H > 0)) return { ok: false, why: 'empty' };
  let c = cellIn > 0 ? cellIn : niceCell(Math.sqrt((W * H) / 250000)), raised = false;
  while ((W / c) * (H / c) > 4e6) { c *= 2; raised = true; }
  const i0 = Math.floor(b.minX / c), i1 = Math.ceil(b.maxX / c), j0 = Math.floor(b.minY / c), j1 = Math.ceil(b.maxY / c);
  const cut = new Sum(), fill = new Sum();
  let cells = 0, nc = 0, nf = 0, maxCut = 0, maxFill = 0, truncated = false;
  const pieces = [], A = c * c;
  for (let j = j0; j < j1; j++) {
    const y = (j + 0.5) * c;
    for (let i = i0; i < i1; i++) {
      const x = (i + 0.5) * c;
      if (region?.length && !insideAny(x, y, region)) continue;
      const z0 = base.elevationAt(x, y), z1 = comp.elevationAt(x, y);
      if (z0 === null || z1 === null) continue;
      cells++;
      const dz = z1 - z0;
      if (dz > 0) { fill.add(dz * A); nf++; if (dz > maxFill) maxFill = dz; } else if (dz < 0) { cut.add(-dz * A); nc++; if (-dz > maxCut) maxCut = -dz; }
      if (keep) {
        if (pieces.length < MAX_PIECES) pieces.push({ xy: [x - c / 2, y - c / 2, x + c / 2, y - c / 2, x + c / 2, y + c / 2, x - c / 2, y + c / 2], d: [dz, dz, dz, dz] }); else truncated = true;
      }
    }
  }
  return { ok: true, method: 'grid', cut: cut.v, fill: fill.v, cutArea: nc * A, fillArea: nf * A, maxCut, maxFill, cell: c, cells, raised, pieces, zero: [], truncated };
}

/**
 * FX.1092: the prism method with every piece handed to `visit(xy, d, planeA, planeB, cx, cy, triA, triB, area)` as it is made: xy = the piece's corners
 * [x, y, …] and d = comparison minus base at each corner, both in coordinates moved by (cx, cy) (add them back for project coordinates); planeA / planeB =
 * { z0, gx, gy } of the base / comparison triangle (z = z0 + gx·x + gy·y in the moved coordinates); triA / triB = the triangle numbers; area = plan area.
 * The pieces are exactly the ones the totals come from (split on the zero line of d), so a picture made from them and the panel's figures are one computation.
 * Returns the same totals as compareSurfaces (keep = false), and `meshes` { A, B } (meshOf) so the caller can read the triangles.
 */
export function walkPieces(base, comp, visit, { region = null } = {}) {
  if (!base || !comp) return { ok: false, why: 'nosurface' };
  const A = meshOf(base), B = meshOf(comp);
  const r = prismMethod(A, B, region && region.length ? region : null, false, visit);
  if (!r.ok) return r;
  r.net = r.fill - r.cut;
  r.meshes = { A, B };
  return r;
}

/** The whole comparison (see the header). base / comp are tin.js Surfaces. */
export function compareSurfaces(base, comp, { method = 'prism', cell = 0, region = null, shrink = 0, swell = 0, keep = true } = {}) {
  if (!base || !comp) return { ok: false, why: 'nosurface' };
  const rg = region && region.length ? region.filter((p) => p && p.length >= 3) : null;
  const t0 = Date.now();
  const r = method === 'grid' ? gridMethod(base, comp, rg, fin(cell) ? cell : 0, keep) : prismMethod(meshOf(base), meshOf(comp), rg, keep);
  if (!r.ok) return r;
  const s = Math.min(99, Math.max(0, fin(shrink) ? shrink : 0)), w = Math.min(500, Math.max(0, fin(swell) ? swell : 0));
  r.net = r.fill - r.cut;
  r.area = r.cutArea + r.fillArea;
  r.shrink = s; r.swell = w;
  r.usable = r.cut * (1 - s / 100);
  r.netAfterShrink = r.usable - r.fill;   // + = spare cut to take away, − = fill to bring in
  r.loose = r.cut * (1 + w / 100);
  r.ms = Date.now() - t0;
  return r;
}

// ---------------------------------------------------------------------------------------------------------------- crossing lines (MW.1224)
/** How far apart two surfaces must be, a little to each side of a piece, for the piece to be a crossing and not rounding where they are one surface. */
const SAME = 1e-7;
/**
 * The zero pieces of a prism comparison (`zero`, project coordinates) joined into 3D lines → [{ pts: [{x,y,z}], closed, length (plan) }].
 * z is the mean of both surfaces' elevations there (they agree: the difference is zero); a vertex where either surface has none is dropped.
 * Ends closer than `tol` are one place. A line of more than `max` vertices is cut into parts that share their end vertex; the returned
 * array's `split` says how many lines were cut. A crossing that runs exactly along a shared triangle edge has no piece, so gives no line.
 */
export function crossingLines(zero, base, comp, { tol = 1e-4, max = MAX_VERTICES, off = 1e-2 } = {}) {
  const nodes = [], cells = new Map();
  const nodeAt = (x, y) => {
    const cx = Math.floor(x / tol), cy = Math.floor(y / tol);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of cells.get((cx + a) + ',' + (cy + b)) || []) if (Math.hypot(nodes[i].x - x, nodes[i].y - y) <= tol) return i;
    const k = cx + ',' + cy;
    (cells.get(k) || cells.set(k, []).get(k)).push(nodes.length);
    nodes.push({ x, y, e: [] });
    return nodes.length - 1;
  };
  const diff = (x, y) => { const a = base.elevationAt(x, y, 1e-6), b = comp.elevationAt(x, y, 1e-6); return a === null || b === null ? null : b - a; };
  const crosses = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1), h = Math.min(off, len / 4), nx = -(y2 - y1) / len * h, ny = (x2 - x1) / len * h;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, p = diff(mx + nx, my + ny), q = diff(mx - nx, my - ny);
    const k = SAME * Math.min(1, h / off);
    if (p === null || q === null) return Math.abs(p ?? q ?? 0) > k;
    return (p > k && q < -k) || (p < -k && q > k);
  };
  const edges = [], seen = new Set();
  for (const [x1, y1, x2, y2] of zero) {
    if (!(Math.hypot(x2 - x1, y2 - y1) > tol) || !crosses(x1, y1, x2, y2)) continue;
    const i = nodeAt(x1, y1), j = nodeAt(x2, y2);
    const k = i < j ? i + ',' + j : j + ',' + i;
    if (i === j || seen.has(k)) continue;
    seen.add(k);
    nodes[i].e.push(edges.length); nodes[j].e.push(edges.length);
    edges.push([i, j]);
  }
  const used = new Uint8Array(edges.length), paths = [];
  const walk = (start, first) => {
    const path = [start];
    let at = start, e = first;
    while (e !== undefined) {
      used[e] = 1;
      at = edges[e][0] === at ? edges[e][1] : edges[e][0];
      path.push(at);
      e = nodes[at].e.length === 2 ? nodes[at].e.find((x) => !used[x]) : undefined;   // a line ends where three or four pieces meet
    }
    paths.push(path);
  };
  nodes.forEach((n, i) => { if (n.e.length !== 2) for (const e of n.e) if (!used[e]) walk(i, e); });
  edges.forEach(([i], e) => { if (!used[e]) walk(i, e); });
  const out = [];
  out.split = 0;
  for (const path of paths) {
    let closed = path.length > 3 && path[0] === path[path.length - 1];
    const pts = [];
    for (const i of closed ? path.slice(0, -1) : path) {
      const { x, y } = nodes[i], a = base.elevationAt(x, y, 1e-6), b = comp.elevationAt(x, y, 1e-6);
      if (a !== null && b !== null) pts.push({ x, y, z: (a + b) / 2 });
    }
    if (closed && pts.length < 3) closed = false;
    if (pts.length < 2) continue;
    const parts = [];
    if (pts.length > max) {
      const all = closed ? [...pts, pts[0]] : pts;
      for (let i = 0; i < all.length - 1; i += max - 1) parts.push({ pts: all.slice(i, i + max), closed: false });
      out.split++;
    } else parts.push({ pts, closed });
    for (const part of parts) {
      let length = 0;
      const q = part.pts, n = part.closed ? q.length : q.length - 1;
      for (let i = 0; i < n; i++) length += Math.hypot(q[(i + 1) % q.length].x - q[i].x, q[(i + 1) % q.length].y - q[i].y);
      if (length > tol * 10) out.push({ ...part, length });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- depth bands
const niceStep = (v) => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
/** The bands a depth is colored by: a tidy step so that about four steps reach the largest depth on each side. edges ascending, e.g. [-3, -2, -1, 0, 1, 2]. */
export function bands(maxCut, maxFill) {
  const top = Math.max(maxCut || 0, maxFill || 0);
  const step = niceStep(top / 4 || 1);
  const nc = Math.max(1, Math.min(8, Math.ceil((maxCut || 0) / step - 1e-9))), nf = Math.max(1, Math.min(8, Math.ceil((maxFill || 0) / step - 1e-9)));
  const edges = [];
  for (let k = -nc; k <= nf; k++) edges.push(k * step);
  return { step, edges, nc, nf };
}
/** The band number of a depth (index of the band between edges[k] and edges[k+1]); d = 0 belongs to the fill side's first band. */
export function bandOf(bd, d) { const k = Math.floor(d / bd.step + 1e-9); return Math.max(-bd.nc, Math.min(bd.nf - 1, k)); }

// ---------------------------------------------------------------------------------------------------------------- the table as CSV
const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
/** The row labels of the CSV, by key (English; the panel passes its own words from the language system). */
// i18n-ignore: English fallback words; the panel passes its translated words (surface-volume-ui.js, sv.csv.*)
export const CSV_WORDS = { item: 'Item', value: 'Value', unit: 'Unit', title: 'Title', base: 'Base surface', comp: 'Comparison surface', outline: 'Outline', method: 'Method', cell: 'Cell size', cells: 'Cells',
  cut: 'Cut', fill: 'Fill', net: 'Net (fill minus cut)', cutArea: 'Cut area', fillArea: 'Fill area', maxCut: 'Largest depth of cut', maxFill: 'Largest height of fill', shrink: 'Shrink', swell: 'Swell', // i18n-ignore: English fallback words
  usable: 'Usable cut after shrink', netAfterShrink: 'Net after shrink (usable cut minus fill)', loose: 'Loose cut after swell', date: 'Worked out' }; // i18n-ignore: English fallback words
/**
 * The result table as CSV. info = { title, base, comp, outline, method, unitLen, unitVol, unitArea, date, words? }; every number is written in full (4 decimals for
 * volumes, areas and depths), in project units cubed / squared, with the unit in its own column. Rows: Item, Value, Unit. `words` = CSV_WORDS in the person's language.
 */
export function volumeCsv(res, info) {
  const W = { ...CSV_WORDS, ...(info.words || {}) };
  const f = (v, d = 4) => (fin(v) ? v.toFixed(d) : '');
  const rows = [[W.item, W.value, W.unit],
    [W.title, info.title, ''], [W.base, info.base, ''], [W.comp, info.comp, ''], [W.outline, info.outline, ''], [W.method, info.method, '']];
  if (res.method === 'grid') rows.push([W.cell, f(res.cell, 4), info.unitLen], [W.cells, String(res.cells), '']);
  rows.push(
    [W.cut, f(res.cut), info.unitVol], [W.fill, f(res.fill), info.unitVol], [W.net, f(res.net), info.unitVol],
    [W.cutArea, f(res.cutArea), info.unitArea], [W.fillArea, f(res.fillArea), info.unitArea],
    [W.maxCut, f(res.maxCut), info.unitLen], [W.maxFill, f(res.maxFill), info.unitLen],
    [W.shrink, f(res.shrink, 2), '%'], [W.swell, f(res.swell, 2), '%'],
    [W.usable, f(res.usable), info.unitVol], [W.netAfterShrink, f(res.netAfterShrink), info.unitVol], [W.loose, f(res.loose), info.unitVol]);
  if (info.date) rows.push([W.date, info.date, '']);
  return rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}
/** CSV text → rows of cells (reads back what volumeCsv wrote). */
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', inq = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inq) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += ch; }
    else if (ch === '"') inq = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------- the project's side
const ID = /^vs\d{1,18}$/;
const KEY = /^(eg|fg|(sf|tn)\d{1,18})$/;
const OUT = /^(boundary|(pc|ft)[A-Za-z0-9_-]{1,24})$/;
/** A volume surface from the file (untrusted) → a clean record | null. */
export function cleanVolSurface(o) {
  if (!o || typeof o !== 'object' || !ID.test(String(o.id)) || !KEY.test(String(o.base)) || !KEY.test(String(o.comp)) || o.base === o.comp) return null;
  const name = typeof o.name === 'string' ? o.name.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120) : '';
  const num = (v, lo, hi) => (fin(v) && v >= lo && v <= hi ? v : 0);
  return {
    id: String(o.id), name: name || o.id, base: o.base, comp: o.comp,
    ...(typeof o.outline === 'string' && OUT.test(o.outline) ? { outline: o.outline } : {}),
    method: o.method === 'grid' ? 'grid' : 'prism',
    ...(o.method === 'grid' && fin(o.cell) && o.cell > 0 && o.cell < 1e7 ? { cell: o.cell } : {}),
    ...(num(o.shrink, 0, 99) ? { shrink: o.shrink } : {}), ...(num(o.swell, 0, 500) ? { swell: o.swell } : {}),
    show: o.show !== false, ...(o.spots === true ? { spots: true } : {}),
  };
}
export function cleanVolList(list) { const out = [], seen = new Set(); for (const x of Array.isArray(list) ? list.slice(0, 40) : []) { const c = cleanVolSurface(x); if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); } } return out; }

export function installSurfaceVolume(Project) {
  const P = Project.prototype;
  const cache = new WeakMap();   // base Surface → WeakMap(comp Surface → { key, res }): both surfaces are replaced when they change, so a result is never stale
  P.volSurfaces = function () { return this.state.volSurfaces || []; };
  /** [{ key: 'eg' | 'fg' | 'sf<n>', label (name), kind }]: every surface that can be compared (the proposed one only when something grades). */
  P.volChoices = function (words = {}, { terrains = false } = {}) {
    // i18n-ignore: English fallback names; the panel passes its translated words (surface-volume-ui.js, sv.eg / sv.fg)
    const out = [{ key: 'eg', kind: 'ground', name: this.state.surface?.name || words.eg || 'Existing ground' }];
    let fg = null; try { fg = this.graded().surface; } catch { fg = null; }
    // i18n-ignore: English fallback name (see above)
    if (fg) out.push({ key: 'fg', kind: 'proposed', name: words.fg || 'Proposed ground' });
    for (const m of this.extraList()) out.push({ key: m.id, kind: 'extra', name: m.name });
    // MW.1224: the terrains that have a surface of their own (asked for by the Volumes window only)
    if (terrains) for (const tn of this.state.terrains || []) { let s = null; try { s = this.terrainBuilt(tn).surface; } catch { s = null; } if (s) out.push({ key: tn.id, kind: 'terrain', name: tn.name }); }
    return out;
  };
  P.volSurfaceOf = function (key) {
    if (key === 'eg') return this.eg().surface || null;
    if (key === 'fg') return this.graded().surface || null;
    if (/^sf\d+$/.test(key)) return this.extraBuilt(key).surface || null;
    if (/^tn\d+$/.test(key)) { const tn = (this.state.terrains || []).find((x) => x.id === key); return tn ? this.terrainBuilt(tn).surface || null : null; }
    return null;
  };
  /** The outlines a comparison can stay inside: the surface's boundary, the parcels and the closed feature lines. */
  P.volOutlines = function () {
    const s = this.state, out = [];
    if (s.surface?.boundary?.length >= 3) out.push({ key: 'boundary', kind: 'boundary', name: '', poly: s.surface.boundary.map((p) => ({ x: p.x, y: p.y })) });
    for (const pc of s.parcels || []) if (pc.pts?.length >= 3) out.push({ key: 'pc' + pc.id, kind: 'parcel', name: pc.name || pc.id, poly: pc.pts.map((p) => ({ x: p.x, y: p.y })) });
    for (const f of s.features || []) if (f.closed && f.pts?.length >= 3) out.push({ key: 'ft' + f.id, kind: 'line', name: f.name || f.id, poly: f.pts.map((p) => ({ x: p.x, y: p.y })) });
    return out;
  };
  /** A record { base, comp, outline?, method, cell?, shrink?, swell? } worked out now (not stored): the result, or { ok: false, why }. */
  P.volCompare = function (rec, { keep = true } = {}) {
    const A = this.volSurfaceOf(rec.base), B = this.volSurfaceOf(rec.comp);
    if (!A || !B) return { ok: false, why: 'nosurface' };
    const out = rec.outline ? this.volOutlines().find((o) => o.key === rec.outline) : null;
    if (rec.outline && !out) return { ok: false, why: 'nooutline' };
    const key = [rec.method, rec.cell || 0, rec.shrink || 0, rec.swell || 0, keep ? 1 : 0, out ? JSON.stringify(out.poly) : ''].join('|');
    let m = cache.get(A); if (!m) cache.set(A, m = new WeakMap());
    const hit = m.get(B);
    if (hit && hit.key === key) return hit.res;
    const res = compareSurfaces(A, B, { method: rec.method, cell: rec.cell, region: out ? [out.poly] : null, shrink: rec.shrink, swell: rec.swell, keep });
    m.set(B, { key, res });
    return res;
  };
  P.volResult = function (id) { const r = this.volSurfaces().find((x) => x.id === id); return r ? this.volCompare(r) : null; };
  /** ONE undo step each. */
  P.addVolSurface = function (label, rec) {
    const c = cleanVolSurface({ ...rec, id: 'vs0' });
    if (!c || this.volSurfaces().length >= 40) return null;
    let id = null;
    this.change(label, (st) => { id = this.nextId('vs'); c.id = id; (st.volSurfaces || (st.volSurfaces = [])).push(c); });
    return id;
  };
  P.removeVolSurface = function (label, id) {
    if (!this.volSurfaces().some((x) => x.id === id)) return false;
    return this.change(label, (st) => { st.volSurfaces = st.volSurfaces.filter((x) => x.id !== id); if (!st.volSurfaces.length) delete st.volSurfaces; });
  };
  P.setVolSurface = function (label, id, patch) {
    if (!this.volSurfaces().some((x) => x.id === id)) return false;
    return this.change(label, (st) => {
      const r = st.volSurfaces.find((x) => x.id === id);
      for (const [k, v] of Object.entries(patch)) { if (v === false || v === null || v === '') delete r[k]; else r[k] = v; }
      if (patch.show === false) r.show = false;
    });
  };
}
