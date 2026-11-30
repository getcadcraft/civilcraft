/* SPDX-License-Identifier: Apache-2.0 */
/**
 * planclip.js — cut a flat plan region (a footing strip, a floor slab) to the part where a function keeps (0.12 DOME.18). Host-free; millimetres.
 *
 * clipRegion(outline, holes, g, step) → [{ outline (counter-clockwise), holes (clockwise) }]: the part of the region where g(x, y) >= 0. The region is cut into
 * triangles (slabTriangles), the triangles are halved until no side is longer than `step` (a side is halved for both its triangles at once), each triangle is clipped
 * against the zero line of g (the crossing on a side found by bisection, the same point for both triangles), and the sides that only one kept piece has are
 * chained into the outlines. Nothing is followed or guessed, so a crease in g, two seam lines close together or an island cannot lead it astray. Two zero
 * crossings on one side (a sliver narrower than the step) are not seen.
 */
export const signedArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
export const pointIn = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const regionArea = (parts) => parts.reduce((t, r) => t + Math.abs(signedArea(r.outline)) - r.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0), 0);

/**
 * The region as triangles, by horizontal slabs between the corners' heights: in each slab the sides that cross it, sorted, bound trapezoids. The points on a line between two slabs are shared by both, so
 * the pieces meet side to side. → { pts, tris } (counter-clockwise).
 */
export function slabTriangles(outline, holes = []) {
  const loops = [outline, ...holes], ys = [];
  for (const l of loops) for (const p of l) ys.push(p[1]);
  ys.sort((a, b) => a - b);
  const lines = ys.filter((y, i) => !i || y - ys[i - 1] > 0.5);
  if (lines.length < 2) return { pts: [], tris: [] };
  lines[lines.length - 1] = ys[ys.length - 1];
  const edges = [];
  for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if (Math.abs(a[1] - b[1]) > 1e-9) edges.push(a[1] < b[1] ? [a, b] : [b, a]); }
  const xAt = (e, y) => e[0][0] + ((e[1][0] - e[0][0]) * (y - e[0][1])) / (e[1][1] - e[0][1]);
  const slabs = [], onLine = lines.map(() => []);
  for (let k = 0; k + 1 < lines.length; k++) {
    const y0 = lines[k], y1 = lines[k + 1], ym = (y0 + y1) / 2;
    const cross = edges.filter((e) => e[0][1] <= ym && e[1][1] > ym).map((e) => ({ m: xAt(e, ym), lo: xAt(e, Math.max(y0, e[0][1])), hi: xAt(e, Math.min(y1, e[1][1])) })).sort((p, q) => p.m - q.m);
    const here = [];
    for (let i = 0; i + 1 < cross.length; i += 2) { const L = cross[i], R = cross[i + 1]; here.push([L.lo, R.lo, R.hi, L.hi]); onLine[k].push(L.lo, R.lo); onLine[k + 1].push(L.hi, R.hi); }
    slabs.push(here);
  }
  const pts = [], tris = [];
  const rows = onLine.map((xs, k) => {
    xs.sort((a, b) => a - b);
    const row = [];
    for (const x of xs) if (!row.length || x - pts[row[row.length - 1]][0] > 0.02) { row.push(pts.length); pts.push([x, lines[k]]); }
    return row;
  });
  const span = (k, a, b) => rows[k].filter((i) => pts[i][0] >= Math.min(a, b) - 0.02 && pts[i][0] <= Math.max(a, b) + 0.02);
  slabs.forEach((here, k) => {
    for (const [lo0, lo1, hi1, hi0] of here) {
      const ring = [...span(k, lo0, lo1), ...span(k + 1, hi0, hi1).reverse()];
      if (ring.length < 3) continue;
      if (ring.length === 3) { tris.push(ring); continue; }
      let cx = 0, cy = 0; for (const i of ring) { cx += pts[i][0]; cy += pts[i][1]; }
      const c = pts.length; pts.push([cx / ring.length, cy / ring.length]);
      for (let i = 0; i < ring.length; i++) tris.push([c, ring[i], ring[(i + 1) % ring.length]]);
    }
  });
  return { pts, tris };
}

const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Well-shaped triangles where the outline allows them: a fan from the middle (an outline seen whole from its middle), or a strip between two loops whose corners answer each other (a ring, a band). */
export function easyTriangles(outline, holes) {
  const ccw = signedArea(outline) >= 0 ? outline : outline.slice().reverse(), n = ccw.length;
  if (!holes.length) {
    let cx = 0, cy = 0; for (const p of ccw) { cx += p[0]; cy += p[1]; } cx /= n; cy /= n;
    if (ccw.every((p, i) => turn([cx, cy], p, ccw[(i + 1) % n]) > 1e-6)) return { pts: [...ccw.map((p) => [p[0], p[1]]), [cx, cy]], tris: ccw.map((_, i) => [n, i, (i + 1) % n]) };
    // a band: the first half of the corners along one edge, the second half back along the other
    if (n % 2 === 0) {
      const m = n / 2, pts = ccw.map((p) => [p[0], p[1]]), tris = [];
      let good = true;
      for (let i = 0; i + 1 < m && good; i++) { const a = i, b = i + 1, c = n - 2 - i, d = n - 1 - i; if (turn(pts[a], pts[b], pts[c]) > 1e-6 && turn(pts[a], pts[c], pts[d]) > 1e-6) tris.push([a, b, c], [a, c, d]); else good = false; }
      if (good && Math.abs(tris.reduce((t, [a, b, c]) => t + turn(pts[a], pts[b], pts[c]) / 2, 0) - signedArea(ccw)) < 1) return { pts, tris };
    }
    return null;
  }
  if (holes.length === 1 && holes[0].length === n) {
    const inner = signedArea(holes[0]) < 0 ? holes[0].slice().reverse() : holes[0];
    let off = 0, best = Infinity;
    for (let k = 0; k < n; k++) { const d = (inner[k][0] - ccw[0][0]) ** 2 + (inner[k][1] - ccw[0][1]) ** 2; if (d < best) { best = d; off = k; } }
    const pts = [...ccw, ...ccw.map((_, i) => inner[(i + off) % n])].map((p) => [p[0], p[1]]), tris = [];
    for (let i = 0; i < n; i++) { const a = i, b = (i + 1) % n, c = n + ((i + 1) % n), d = n + i; if (!(turn(pts[a], pts[b], pts[c]) > 1e-6 && turn(pts[a], pts[c], pts[d]) > 1e-6)) return null; tris.push([a, b, c], [a, c, d]); }
    return { pts, tris };
  }
  return null;
}

export function clipRegion(outline, holes, g, step = 80) {
  const first = easyTriangles(outline, holes || []) || slabTriangles(outline, holes || []), pts = first.pts;
  let tris = first.tris;
  const len2 = (i, j) => (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2, key = (i, j) => (i < j ? i + '_' + j : j + '_' + i);
  const val = [], gAt = (i) => (val[i] === undefined ? (val[i] = g(pts[i][0], pts[i][1])) : val[i]), keepAt = (i) => gAt(i) >= 0;
  // a side is fine already when both its ends are farther from the zero line than the side could reach (g changes by at most about LIPSCHITZ per mm)
  const LIPSCHITZ = 2.5, far = (i, j, l2) => { const a = gAt(i), b = gAt(j); return (a >= 0) === (b >= 0) && Math.min(Math.abs(a), Math.abs(b)) > LIPSCHITZ * Math.sqrt(l2); };
  // halve the sides near the zero line that are longer than the step, pass by pass: each gets one midpoint, shared by both its triangles
  for (let pass = 0; pass < 24; pass++) {
    const mid = new Map();
    const midOf = (i, j) => { const l2 = len2(i, j); if (l2 <= step * step || far(i, j, l2)) return -1; const k = key(i, j); let m = mid.get(k); if (m === undefined) { m = pts.length; pts.push([(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2]); mid.set(k, m); } return m; };
    const next = [];
    for (const [a, b, c] of tris) {
      const ab = midOf(a, b), bc = midOf(b, c), ca = midOf(c, a), n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!n) { next.push([a, b, c]); continue; }
      if (n === 3) { next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]); continue; }
      // turn the triangle so that the split sides come first
      let v = [a, b, c], m = [ab, bc, ca];
      while (!(m[0] >= 0 && (n === 1 || m[1] >= 0))) { v = [v[1], v[2], v[0]]; m = [m[1], m[2], m[0]]; }
      if (n === 1) next.push([v[0], m[0], v[2]], [m[0], v[1], v[2]]);
      else if (len2(v[0], m[1]) <= len2(m[0], v[2])) next.push([m[0], v[1], m[1]], [v[0], m[0], m[1]], [v[0], m[1], v[2]]);
      else next.push([m[0], v[1], m[1]], [v[0], m[0], v[2]], [m[0], m[1], v[2]]);
    }
    tris = next;
    if (!mid.size) break;
  }
  const cross = new Map();
  const crossing = (i, j) => {
    const k = key(i, j); let m = cross.get(k);
    if (m !== undefined) return m;
    const a = i < j ? i : j, b = i < j ? j : i, ka = keepAt(a);
    let lo = 0, hi = 1;
    for (let n = 0; n < 36; n++) { const t = (lo + hi) / 2; if ((g(pts[a][0] + (pts[b][0] - pts[a][0]) * t, pts[a][1] + (pts[b][1] - pts[a][1]) * t) >= 0) === ka) lo = t; else hi = t; }
    const t = (lo + hi) / 2; m = pts.length; pts.push([pts[a][0] + (pts[b][0] - pts[a][0]) * t, pts[a][1] + (pts[b][1] - pts[a][1]) * t]); cross.set(k, m); return m;
  };
  const edges = new Map();   // directed sides of the kept pieces; a side met both ways is inside
  const side = (i, j) => { const back = j + '_' + i; if (edges.has(back)) edges.delete(back); else edges.set(i + '_' + j, [i, j]); };
  for (const t of tris) {
    const inn = t.map(keepAt);
    const poly = [];
    for (let k = 0; k < 3; k++) { const k2 = (k + 1) % 3; if (inn[k]) poly.push(t[k]); if (inn[k] !== inn[k2]) poly.push(crossing(t[k], t[k2])); }
    if (poly.length < 3) continue;
    for (let k = 0; k < poly.length; k++) side(poly[k], poly[(k + 1) % poly.length]);
  }
  // points that are one point (within 0.01 mm) are joined by where they are, too
  const at = new Map(), idOf = (i) => { const k = Math.round(pts[i][0] * 100) + ',' + Math.round(pts[i][1] * 100); let v = at.get(k); if (v === undefined) { v = i; at.set(k, v); } return v; };
  const seen = new Map();
  for (const [i, j] of edges.values()) { const a = idOf(i), b = idOf(j); if (a === b) continue; const back = b + '_' + a; if (seen.has(back)) seen.delete(back); else seen.set(a + '_' + b, [a, b]); }
  const from = new Map();
  for (const [a, b] of seen.values()) { if (!from.has(a)) from.set(a, []); from.get(a).push(b); }
  const rings = [];
  for (const [start, outs] of from) {
    while (outs.length) {
      const ring = [start];
      let prev = start, cur = outs.pop();
      for (let guard = 0; cur !== start && guard <= seen.size; guard++) {
        ring.push(cur);
        const list = from.get(cur);
        if (!list || !list.length) throw new Error('planclip: an outline did not close'); // i18n-ignore: a developer assertion, no person sees it
        // where two outlines touch at a point, take the sharpest turn to the left (the pieces stay apart)
        let pick = 0;
        if (list.length > 1) {
          const dx = pts[cur][0] - pts[prev][0], dy = pts[cur][1] - pts[prev][1];
          let best = -Infinity;
          list.forEach((n, k) => { const ex = pts[n][0] - pts[cur][0], ey = pts[n][1] - pts[cur][1], turn = Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey); if (turn > best) { best = turn; pick = k; } });
        }
        prev = cur; cur = list.splice(pick, 1)[0];
      }
      rings.push(ring);
    }
  }
  // drop the points that lie on the straight line between their neighbors
  const tidy = (ring) => {
    let r = ring.map((i) => pts[i]);
    for (let pass = 0; pass < 2; pass++) {
      const out = [];
      for (let i = 0; i < r.length; i++) {
        const a = out.length ? out[out.length - 1] : r[r.length - 1], p = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
        const off = L > 1e-9 ? Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / L : 0;
        if (Math.hypot(p[0] - a[0], p[1] - a[1]) > 0.05 && !(off < 0.02 && (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]) >= 0)) out.push(p);
      }
      r = out;
    }
    return r;
  };
  const clean = rings.map(tidy).filter((r) => r.length >= 3 && Math.abs(signedArea(r)) > 100);
  const outers = clean.filter((r) => signedArea(r) > 0).map((r) => ({ outline: r, holes: [] }));
  for (const h of clean.filter((r) => signedArea(r) < 0)) {
    const host = outers.filter((o) => pointIn(o.outline, h[0][0], h[0][1])).sort((a, b) => signedArea(a.outline) - signedArea(b.outline))[0];
    if (host) host.holes.push(h);
  }
  return outers;
}
