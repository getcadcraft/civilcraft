/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cutfill-3d.js — the 3D view's "Cut and fill" colors, exact to the two surfaces (FX.1092). No DOM, no three.js (bin/test-civilcraft-cutfill3d.mjs).
 *
 * Before: the colors were a picture painted from a grid of cells (platform.js depthMap, about 60,000 cells whatever the surfaces' density) draped on the
 * surfaces, so every color edge was a staircase. Now: each drawn surface (the existing ground and the proposed ground) is rebuilt from the PIECES of the
 * Volume between surfaces tool (surface-volume.js walkPieces: every base triangle laid over every comparison triangle and split on the zero line of the
 * depth). On a piece the depth d = proposed minus existing is a plane, so each vertex carries its signed depth `depth` and the view picks the color per
 * pixel from the interpolated depth with the same bands, colors and limits as the plan (platform-ui.js). The pieces are the ones the panel's figures come
 * from, so the picture and the figures are one computation.
 *
 *   cutFillMeshes(eg, fg, { origin, exag, regions, normals: { eg, fg }, colorAt }) → { ok: true, meshes: { eg, fg }, pieces, triangles, cut, fill, ms }
 *     | { ok: false, why: 'large' | 'empty' | 'nosurface' | 'pieces' }   (the caller then falls back to the grid picture)
 *   mesh = { positions, normals, colors, depth (Float32, OUTSIDE where no color), indices } as site3d.js surfaceMesh (local coordinates, exaggerated z)
 *
 * Where a drawn triangle is not wholly covered by the other surface (the two outlines differ) the whole triangle is drawn as it was, uncolored.
 * Where the person's regions (the pads' and corridors' daylight lines) do not hold a piece, the piece is uncolored too (the plan's map shows cells only inside them).
 */
import { walkPieces, clipTri, polyArea, triangulateOutline } from './surface-volume.js';

/** The exact way is used only up to this many triangles in the two surfaces together; above it the grid picture (platform-ui.js canvasFor) is the fallback. */
export const EXACT_MAX_TRIANGLES = 400000;
/** ... and up to this many pieces (a piece is one triangle laid over one triangle); about 3 vertices each per surface. */
export const EXACT_MAX_PIECES = 1200000;
/** The depth written where a vertex has no color (no region, no other surface): the view draws the plain ground color there. */
export const OUTSIDE = 1e9;

/** point-in-polygons with the edges bucketed by row, so a test costs a few edges and not the whole outline. regions = [[{x, y}…]…]. */
export function regionTester(regions) {
  const polys = (regions || []).filter((r) => r && r.length >= 3).map((r) => {
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const p of r) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
    const n = Math.max(1, Math.min(512, Math.ceil(r.length / 4))), h = (y1 - y0) / n || 1, rows = Array.from({ length: n }, () => []);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      const lo = Math.max(0, Math.floor((Math.min(a.y, b.y) - y0) / h)), hi = Math.min(n - 1, Math.floor((Math.max(a.y, b.y) - y0) / h));
      for (let k = lo; k <= hi; k++) rows[k].push(a.x, a.y, b.x, b.y);
    }
    return { x0, x1, y0, y1, n, h, rows };
  });
  return (x, y) => {
    for (const P of polys) {
      if (x < P.x0 || x > P.x1 || y < P.y0 || y > P.y1) continue;
      const row = P.rows[Math.min(P.n - 1, Math.floor((y - P.y0) / P.h))];
      let o = false;
      for (let i = 0; i < row.length; i += 4) {
        const ax = row[i], ay = row[i + 1], bx = row[i + 2], by = row[i + 3];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) o = !o;
      }
      if (o) return true;
    }
    return false;
  };
}

/** The part of convex polygon `poly` ([x, y, …]) outside the counter-clockwise triangle `tri`, as convex pieces (one per edge: outside it, inside the edges before). */
function outsideOf(poly, tri) {
  const parts = [];
  let cur = poly;
  for (let e = 0; e < 3 && cur && cur.length >= 6; e++) {
    const ax = tri[2 * e], ay = tri[2 * e + 1], bx = tri[2 * ((e + 1) % 3)], by = tri[2 * ((e + 1) % 3) + 1];
    const out = halfPlane(cur, ax, ay, bx, by, false), inn = halfPlane(cur, ax, ay, bx, by, true);
    if (out) parts.push(out);
    cur = inn;
  }
  return parts;
}
/** Sutherland–Hodgman against one edge a→b: the part on its left (keepLeft) or right. */
function halfPlane(poly, ax, ay, bx, by, keepLeft) {
  const ex = bx - ax, ey = by - ay, out = [], n = poly.length / 2, sg = keepLeft ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, px = poly[2 * i], py = poly[2 * i + 1], qx = poly[2 * j], qy = poly[2 * j + 1];
    const fp = sg * (ex * (py - ay) - ey * (px - ax)), fq = sg * (ex * (qy - ay) - ey * (qx - ax));
    if (fp >= 0) out.push(px, py);
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) { const u = fp / (fp - fq); out.push(px + (qx - px) * u, py + (qy - py) * u); }
  }
  return out.length >= 6 ? out : null;
}

class Buf {   // a growing Float64 list
  constructor(n = 1 << 16) { this.a = new Float64Array(n); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new Float64Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
}

/**
 * eg, fg: tin.js Surfaces (base = existing ground, comparison = proposed). opts.origin {x, y, z}: the scene's local origin; exag; regions: the daylight
 * polygons ([] or null = the whole overlap is colored); normals: { eg, fg } Float64 per-corner normals of each surface (site3d.js creaseNormals: 9 per triangle);
 * colorAt(d) → [r, g, b] for the per-vertex colors (exports, and a view without the shader).
 */
export function cutFillMeshes(eg, fg, opts) {
  const t0 = Date.now();
  if (!eg || !fg) return { ok: false, why: 'nosurface' };
  const nT = eg.tris.length / 3 + fg.tris.length / 3;
  if (nT > EXACT_MAX_TRIANGLES) return { ok: false, why: 'large', triangles: nT };
  const { origin: O, exag = 1, regions = null, normals, colorAt } = opts;
  const hasRegions = !!(regions && regions.length);
  // the regions as triangles (an ear-clipped outline each); a region that crosses itself cannot be cut that way: its pieces are judged by their middle instead
  let rtris = null, middle = null;
  const prepare = (cx, cy) => {
    rtris = []; middle = [];
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const poly of regions) for (const q of poly) { a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x); d = Math.max(d, q.y); }
    const scale = Math.max(1, c - a, d - b);
    for (const poly of regions) {
      const tr = triangulateOutline(poly.map((q) => ({ x: q.x - cx, y: q.y - cy })), scale);
      if (!tr) { middle.push(poly); continue; }
      for (const t of tr) { t.bx0 = Math.min(t[0], t[2], t[4]); t.bx1 = Math.max(t[0], t[2], t[4]); t.by0 = Math.min(t[1], t[3], t[5]); t.by1 = Math.max(t[1], t[3], t[5]); rtris.push(t); }
    }
    middle = middle.length ? regionTester(middle) : null;
  };
  // pass 1: every piece, once. Record per sub-piece: triA, triB, n, then per corner x, y, d, zA, zB (project coordinates)
  const store = new Buf(), covA = new Float64Array(eg.tris.length / 3), covB = new Float64Array(fg.tris.length / 3);
  let pieces = 0, over = false;
  const r = walkPieces(eg, fg, (xy, d, pa, pb, cx, cy, ta, tb, area) => {
    if (over) return;
    if (++pieces > EXACT_MAX_PIECES) { over = true; return; }
    covA[ta] += area; covB[tb] += area;
    const put = (poly, ins) => {   // poly in moved coordinates
      const n = poly.length / 2;
      store.push(ta); store.push(tb); store.push(n);
      for (let i = 0; i < n; i++) {
        const x = poly[2 * i], y = poly[2 * i + 1], za = pa.z0 + pa.gx * x + pa.gy * y, zb = pb.z0 + pb.gx * x + pb.gy * y;
        store.push(x + cx); store.push(y + cy); store.push(ins ? zb - za : OUTSIDE); store.push(za); store.push(zb);
      }
    };
    if (!hasRegions) { put(xy, true); return; }
    if (!rtris) prepare(cx, cy);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
    let rest = [xy.slice ? xy.slice() : Array.from(xy)];
    const tiny = 1e-12 * Math.max(1, (x1 - x0) * (y1 - y0));
    let touched = false;
    for (const T of rtris) {
      if (T.bx1 < x0 || T.bx0 > x1 || T.by1 < y0 || T.by0 > y1) continue;
      const next = [];
      for (const q of rest) {
        const ins = clipTri(q, T);
        if (!ins || !(Math.abs(polyArea(ins)) > tiny)) { next.push(q); continue; }
        touched = true;
        put(ins, true);
        if (Math.abs(polyArea(ins)) >= Math.abs(polyArea(q)) * (1 - 1e-9)) continue;   // all of it lies in this triangle: nothing left over
        for (const o of outsideOf(q, T)) if (Math.abs(polyArea(o)) > tiny) next.push(o);
      }
      rest = next;
      if (!rest.length) break;
    }
    if (!touched && middle) { let mx = 0, my = 0; const n = xy.length / 2; for (let i = 0; i < n; i++) { mx += xy[2 * i]; my += xy[2 * i + 1]; } put(xy, middle(mx / n + cx, my / n + cy)); return; }
    for (const q of rest) put(q, false);
  });
  if (!r.ok) return { ok: false, why: r.why || 'empty' };
  if (over) return { ok: false, why: 'pieces', pieces };
  const rgb = (d) => (colorAt ? colorAt(d) : [0.85, 0.85, 0.85]);
  const build = (surf, mesh, cov, N, which) => {
    const pos = [], nor = [], dep = [], col = [], idx = [];
    const nrm = N || new Float64Array(surf.tris.length * 3).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const triArea = (t) => {
      const a = surf.tris[3 * t], b = surf.tris[3 * t + 1], c = surf.tris[3 * t + 2];
      return Math.abs((mesh.X[b] - mesh.X[a]) * (mesh.Y[c] - mesh.Y[a]) - (mesh.X[c] - mesh.X[a]) * (mesh.Y[b] - mesh.Y[a])) / 2;
    };
    const whole = new Uint8Array(cov.length);   // 1 = the triangle is covered by pieces (draw them), 0 = draw the triangle itself
    for (let t = 0; t < cov.length; t++) { const A = triArea(t); whole[t] = A > 0 && cov[t] >= A * (1 - 1e-7) ? 1 : 0; }
    const emit = (x, y, z, nx, ny, nz, d) => {
      pos.push(x - O.x, y - O.y, (z - O.z) * exag);
      const l = Math.hypot(nx, ny, nz) || 1; nor.push(nx / l, ny / l, nz / l);
      dep.push(d); const c = rgb(d); col.push(c[0], c[1], c[2]);
      return pos.length / 3 - 1;
    };
    const tri = (i0, i1, i2) => {
      const ux = pos[3 * i1] - pos[3 * i0], uy = pos[3 * i1 + 1] - pos[3 * i0 + 1], vx = pos[3 * i2] - pos[3 * i0], vy = pos[3 * i2 + 1] - pos[3 * i0 + 1];
      if (ux * vy - uy * vx >= 0) idx.push(i0, i1, i2); else idx.push(i0, i2, i1);
    };
    const a = store.a;
    for (let q = 0; q < store.n;) {
      const ta = a[q], tb = a[q + 1], n = a[q + 2], base = q + 3;
      q = base + 5 * n;
      const t = which === 0 ? ta : tb;
      if (!whole[t]) continue;
      const v0 = surf.tris[3 * t], v1 = surf.tris[3 * t + 1], v2 = surf.tris[3 * t + 2];
      const x0 = mesh.X[v0], y0 = mesh.Y[v0], x1 = mesh.X[v1], y1 = mesh.Y[v1], x2 = mesh.X[v2], y2 = mesh.Y[v2];
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2) || 1;
      const ids = [];
      for (let i = 0; i < n; i++) {
        const x = a[base + 5 * i], y = a[base + 5 * i + 1];
        const w0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den, w1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den, w2 = 1 - w0 - w1;
        const o = 9 * t;   // the three corners' normals of this triangle
        ids.push(emit(x, y, a[base + 5 * i + 3 + which], w0 * nrm[o] + w1 * nrm[o + 3] + w2 * nrm[o + 6], w0 * nrm[o + 1] + w1 * nrm[o + 4] + w2 * nrm[o + 7], w0 * nrm[o + 2] + w1 * nrm[o + 5] + w2 * nrm[o + 8], a[base + 5 * i + 2]));
      }
      for (let k = 1; k + 1 < n; k++) tri(ids[0], ids[k], ids[k + 1]);
    }
    for (let t = 0; t < cov.length; t++) {
      if (whole[t]) continue;
      const ids = [0, 1, 2].map((k) => { const v = surf.tris[3 * t + k], o = 9 * t + 3 * k; return emit(mesh.X[v], mesh.Y[v], surf.Z[v], nrm[o], nrm[o + 1], nrm[o + 2], OUTSIDE); });
      tri(ids[0], ids[1], ids[2]);
    }
    return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), depth: new Float32Array(dep), indices: new Uint32Array(idx) };
  };
  const out = { eg: build(eg, r.meshes.A, covA, normals?.eg, 0), fg: build(fg, r.meshes.B, covB, normals?.fg, 1) };
  return { ok: true, meshes: out, pieces, triangles: nT, cut: r.cut, fill: r.fill, ms: Date.now() - t0 };
}
