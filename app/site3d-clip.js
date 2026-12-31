/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — no words. */
/**
 * site3d-clip.js: a corridor's 3D meshes cut by its clip boundaries (suggestion s-3212). The plan and the graded surface were cut already; the road
 * surface and the corridor components were built from whole sections. No DOM.
 *
 *   clipBuilder(B, rings) → a meshBuilder stand-in: triangles given to it are cut at the rings' edges and only the parts inside one of the rings
 *                           go on to B. rings = [[[x, y], …]] in the scene's local plan coordinates. Triangles given between body() and close()
 *                           are one closed solid: where a ring edge cuts through it, the cut is closed with a face. { hole: true } = the parts
 *                           outside the rings go on instead (one ring to a builder: the faces between two overlapping holes would be drawn).
 */

import { triangulate } from './massing.js';

export function inRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}

const mix = (a, b, t) => ({ p: [0, 1, 2].map((k) => a.p[k] + (b.p[k] - a.p[k]) * t), n: a.n, c: a.c });

/** One convex polygon cut by the line through a ring edge: one or two convex polygons. */
export function split(poly, side) {
  const d = poly.map((v) => side(v.p));
  if (!d.some((v) => v > 1e-7) || !d.some((v) => v < -1e-7)) return [poly];
  const a = [], b = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (d[i] >= 0) a.push(poly[i]);
    if (d[i] <= 0) b.push(poly[i]);
    if ((d[i] > 0 && d[j] < 0) || (d[i] < 0 && d[j] > 0)) { const q = mix(poly[i], poly[j], d[i] / (d[i] - d[j])); a.push(q); b.push(q); }
  }
  return [a, b].filter((p) => p.length >= 3);
}

export function clipBuilder(B, rings, { hole = false } = {}) {
  const verts = [], edges = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], len = Math.hypot(bx - ax, by - ay);
    if (len > 1e-9) edges.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by), ax, ay, ux: (bx - ax) / len, uy: (by - ay) / len, len, side: (p) => ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) / len });
  }
  // a long corridor's outline has thousands of edges: they are kept in a grid, so a triangle only meets the ones near it
  const G = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(edges.length)))), gx = Math.min(...edges.map((e) => e.x0)), gy = Math.min(...edges.map((e) => e.y0));
  const cw = (Math.max(...edges.map((e) => e.x1)) - gx) / G || 1, ch = (Math.max(...edges.map((e) => e.y1)) - gy) / G || 1;
  const col = (x) => Math.max(0, Math.min(G - 1, Math.floor((x - gx) / cw))), row = (y) => Math.max(0, Math.min(G - 1, Math.floor((y - gy) / ch)));
  const cells = new Map(), seen = new Int32Array(edges.length);
  edges.forEach((e, i) => { for (let y = row(e.y0); y <= row(e.y1); y++) for (let x = col(e.x0); x <= col(e.x1); x++) { const k = y * G + x; (cells.get(k) || cells.set(k, []).get(k)).push(i); } });
  // each ring's sides by row, for the point-in-ring test (inRing over only the sides that can cross the row)
  const sides = rings.map((r) => {
    const rows = Array.from({ length: G }, () => []);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) for (let y = row(Math.min(r[i][1], r[j][1])); y <= row(Math.max(r[i][1], r[j][1])); y++) rows[y].push(r[i], r[j]);
    return rows;
  });
  const inside = (x, y) => hole !== sides.some((rows) => {
    const L = rows[row(y)];
    let is = false;
    for (let i = 0; i < L.length; i += 2) { const a = L[i], b = L[i + 1]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) is = !is; }
    return is;
  });
  let stamp = 0, solid = null;
  /** The edges near a triangle or a solid's box. */
  const near = (x0, y0, x1, y1) => {
    const found = [];
    stamp++;
    for (let y = row(y0); y <= row(y1); y++) for (let x = col(x0); x <= col(x1); x++) for (const n of cells.get(y * G + x) || []) {
      if (seen[n] === stamp) continue;
      seen[n] = stamp;
      const e = edges[n];
      if (e.x0 <= x1 && e.x1 >= x0 && e.y0 <= y1 && e.y1 >= y0) found.push(e);
    }
    return found;
  };
  /** The faces where ring edges cut the closed solid `tris`: its outline in each edge's upright plane, filled. */
  const caps = (tris) => {
    const xs = tris.flat().map((v) => v.p[0]), ys = tris.flat().map((v) => v.p[1]);
    for (const e of near(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) {
      const d = tris.map((t) => t.map((v) => e.side(v.p)));
      if (!d.some((t) => t.some((v) => v > 1e-6)) || !d.some((t) => t.some((v) => v < -1e-6))) continue;
      const along = (p) => (p[0] - e.ax) * e.ux + (p[1] - e.ay) * e.uy;
      const segs = [], ends = [[], []];
      tris.forEach((t, k) => {
        const hit = [];
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3, a = d[k][i], b = d[k][j];
          if ((a >= 0) !== (b >= 0)) { const f = a / (a - b), p = [0, 1, 2].map((m) => t[i].p[m] + (t[j].p[m] - t[i].p[m]) * f); hit.push({ u: along(p), z: p[2], c: t[i].c }); }
        }
        if (hit.length !== 2) return;
        // only the part of the cut that lies along this edge (the rest belongs to the next edge)
        let [a, b] = hit[0].u <= hit[1].u ? hit : [hit[1], hit[0]];
        if (b.u < 0 || a.u > e.len) return;
        const at = (u) => ({ u, z: b.u - a.u < 1e-9 ? a.z : a.z + ((b.z - a.z) * (u - a.u)) / (b.u - a.u), c: a.c });
        if (a.u < 0) ends[0].push(a = at(0));
        if (b.u > e.len) ends[1].push(b = at(e.len));
        if (Math.hypot(b.u - a.u, b.z - a.z) > 1e-6) segs.push([a, b]);
      });
      // an edge that ends inside the solid: the cut stops there, upright (an edge shorter than the solid had a top and a bottom and no face between)
      for (const at of ends) if (at.length % 2 === 0) { at.sort((p, q) => p.z - q.z); for (let i = 0; i < at.length; i += 2) if (at[i + 1].z - at[i].z > 1e-6) segs.push([at[i], at[i + 1]]); }
      const same = (p, q) => Math.abs(p.u - q.u) < 1e-5 && Math.abs(p.z - q.z) < 1e-5;
      while (segs.length) {   // chain the pieces into outlines
        const line = segs.pop().slice();
        for (let more = true; more;) {
          more = false;
          for (let i = 0; i < segs.length; i++) {
            const [a, b] = segs[i], end = line[line.length - 1], start = line[0];
            if (same(end, a)) line.push(b); else if (same(end, b)) line.push(a); else if (same(start, b)) line.unshift(a); else if (same(start, a)) line.unshift(b); else continue;
            segs.splice(i, 1); more = true; break;
          }
        }
        if (line.length > 2 && same(line[0], line[line.length - 1])) line.pop();
        if (line.length < 3) continue;
        const idx = triangulate(line.map((p) => ({ x: p.u, y: p.z })));
        const mu = line.reduce((s, p) => s + p.u, 0) / line.length, nx = -e.uy, ny = e.ux;
        const on = inside(e.ax + e.ux * mu + nx * 1e-3, e.ay + e.uy * mu + ny * 1e-3), out = on ? -1 : 1;
        if (on === inside(e.ax + e.ux * mu - nx * 1e-3, e.ay + e.uy * mu - ny * 1e-3)) continue;   // the slit that joins a hole to its outline: nothing is cut there
        const at = line.map((p) => B.vert([e.ax + e.ux * p.u, e.ay + e.uy * p.u, p.z], [nx * out, ny * out, 0], line[0].c));
        for (let i = 0; i < idx.length; i += 3) B.tri(at[idx[i]], at[idx[i + 1]], at[idx[i + 2]]);
      }
    }
  };
  return {
    body: () => { solid = []; B.body?.(); },
    close: () => { const s = solid; solid = null; if (s?.length) caps(s); B.close?.(); },   // not `done`: a meshBuilder's done() copies the whole mesh, and was called for every slab
    owner: (o) => B.owner(o),
    vert: (p, n, c) => verts.push({ p, n, c }) - 1,
    tri(i, j, k) {
      const t = [verts[i], verts[j], verts[k]];
      const [a, b, c] = t, x0 = Math.min(a.p[0], b.p[0], c.p[0]), x1 = Math.max(a.p[0], b.p[0], c.p[0]), y0 = Math.min(a.p[1], b.p[1], c.p[1]), y1 = Math.max(a.p[1], b.p[1], c.p[1]);
      let parts = [t];
      solid?.push(t);
      for (const e of near(x0, y0, x1, y1)) parts = parts.flatMap((q) => split(q, e.side));
      for (const q of parts) {
        const cx = q.reduce((s, v) => s + v.p[0], 0) / q.length, cy = q.reduce((s, v) => s + v.p[1], 0) / q.length;
        if (!inside(cx, cy)) continue;
        const at = q.map((v) => B.vert(v.p, v.n, v.c));
        for (let m = 1; m + 1 < at.length; m++) B.tri(at[0], at[m], at[m + 1]);
      }
    },
  };
}
