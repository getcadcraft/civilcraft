/* SPDX-License-Identifier: Apache-2.0 */
/**
 * snap.js — snapping on the points of an open cloud (MW.974). Pure: no DOM, no three.js; the ModelCraft host hands it the drawn tiles.
 *
 *   pickCloud(tiles, vp, w, h, x, y, radius, keep) → { point, near } | null
 *       tiles  [{ pos: Float32Array (x y z …), m: 16 numbers (column-major tile → world), box?: { min, max } in tile space }]
 *       vp     16 numbers, world → clip; (x, y) a pixel of a w × h view; keep(p) → false leaves a point out (a section cut)
 *       point  the front-most drawn point within `radius` pixels, the one nearest the pixel (null when none is that close)
 *       near   every point within 3 × radius pixels, nearest to the eye first at most 4000: what a plane is fitted to
 *   fitPlane(points) → { n, c, flatness } | null    least-squares plane (n unit, c the centroid); flatness = rms off / rms across
 *   squareUp(n, degrees) → n turned exactly onto x, y or z when it is within that angle of it
 */
const clipW = (vp, x, y, z) => vp[3] * x + vp[7] * y + vp[11] * z + vp[15];

/** Could a tile's box reach the square of side 2·r around the pixel? (true when unsure: a corner behind the eye) */
function boxNear(t, vp, w, h, x, y, r) {
  const b = t.box, m = t.m;
  if (!b) return true;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const a = (i & 1 ? b.max : b.min)[0], c = (i & 2 ? b.max : b.min)[1], d = (i & 4 ? b.max : b.min)[2];
    const X = m[0] * a + m[4] * c + m[8] * d + m[12], Y = m[1] * a + m[5] * c + m[9] * d + m[13], Z = m[2] * a + m[6] * c + m[10] * d + m[14];
    const W = clipW(vp, X, Y, Z);
    if (W <= 1e-9) return true;
    const px = ((vp[0] * X + vp[4] * Y + vp[8] * Z + vp[12]) / W + 1) * w / 2, py = (1 - (vp[1] * X + vp[5] * Y + vp[9] * Z + vp[13]) / W) * h / 2;
    if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
  }
  return x1 >= x - r && x0 <= x + r && y1 >= y - r && y0 <= y + r;
}

export function pickCloud(tiles, vp, w, h, x, y, radius, keep = null) {
  const R = radius * 3, R2 = R * R, near = [];
  for (const t of tiles) {
    if (!boxNear(t, vp, w, h, x, y, R)) continue;
    const p = t.pos, m = t.m;
    for (let k = 0; k < p.length; k += 3) {
      const X = m[0] * p[k] + m[4] * p[k + 1] + m[8] * p[k + 2] + m[12], Y = m[1] * p[k] + m[5] * p[k + 1] + m[9] * p[k + 2] + m[13], Z = m[2] * p[k] + m[6] * p[k + 1] + m[10] * p[k + 2] + m[14];
      const W = clipW(vp, X, Y, Z);
      if (W <= 1e-9) continue;
      const dx = ((vp[0] * X + vp[4] * Y + vp[8] * Z + vp[12]) / W + 1) * w / 2 - x, dy = (1 - (vp[1] * X + vp[5] * Y + vp[9] * Z + vp[13]) / W) * h / 2 - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > R2) continue;
      if (keep && !keep([X, Y, Z])) continue;
      near.push({ p: [X, Y, Z], d2, w: W });
    }
  }
  if (!near.length) return null;
  // front-most first: what lies well behind the closest point under the pointer is hidden by it
  let front = Infinity;
  for (const q of near) if (q.d2 <= radius * radius && q.w < front) front = q.w;
  let best = null;
  for (const q of near) if (q.d2 <= radius * radius && q.w <= front * 1.02 + 0.02 && (!best || q.d2 < best.d2)) best = q;
  near.sort((a, b) => a.w - b.w);
  return { point: best ? best.p : null, near: near.slice(0, 4000).map((q) => q.p) };
}

/** Eigen decomposition of a symmetric 3 × 3 (cyclic Jacobi): { values, vectors (columns) }. */
function jacobi(a) {
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    if (Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]) < 1e-18) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-30) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.hypot(th, 1)), c = 1 / Math.hypot(t, 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  return { values: [a[0][0], a[1][1], a[2][2]], vectors: v };
}

export function fitPlane(points) {
  const n = points.length;
  if (n < 6) return null;
  const c = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
  const a = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) a[i][j] += (p[i] - c[i]) * (p[j] - c[j]) / n;
  const e = jacobi(a), order = [0, 1, 2].sort((i, j) => e.values[i] - e.values[j]);
  const lo = Math.max(0, e.values[order[0]]), mid = e.values[order[1]];
  if (!(mid > 1e-12)) return null;   // all on one line: no plane
  const k = order[0], nn = [e.vectors[0][k], e.vectors[1][k], e.vectors[2][k]], l = Math.hypot(...nn) || 1;
  return { n: nn.map((x) => x / l), c, flatness: Math.sqrt(lo / mid) };
}

export function squareUp(n, degrees = 3) {
  const min = Math.cos((degrees * Math.PI) / 180);
  for (let k = 0; k < 3; k++) if (Math.abs(n[k]) >= min) { const out = [0, 0, 0]; out[k] = Math.sign(n[k]); return out; }
  return n;
}
