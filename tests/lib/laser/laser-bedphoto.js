/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-bedphoto.js — a photo of the bed, straightened from its four corners (MW.125). DOM-free, import-free, 64-bit.
 * Our own code from the textbook plane-to-plane (projective) mapping: u = (a x + b y + c) / (g x + h y + 1),
 * v = (d x + e y + f) / (g x + h y + 1), eight unknowns from four point pairs, solved by Gauss elimination with partial pivoting
 * on coordinates first moved to their middle and scaled to about 1, so pixels and millimetres cost no precision.
 * It corrects the tilt of the camera for the bed's own plane only: not lens bend, and not the height of material above the bed.
 *
 * Pictures count x right and y DOWN from the top left (continuous: the first pixel's middle is 0.5, 0.5). The bed counts x right and
 * y UP from its X0 Y0 corner, in millimetres, as the preview draws it. Points are [x, y].
 *
 *   homography(src4, dst4) → { ok: true, H } | { ok: false, error: 'few' | 'line' | 'crossed' }    H = [h0 … h8], row by row
 *   apply(H, x, y) → [u, v] | null (the point maps to infinity) · invert(H) → H' | null
 *   quadProblem(pts4) → '' | 'few' | 'line' (three points in one line, or nearly) | 'crossed' (the outline crosses or folds)
 *   cornersOrder(clicks4, turns = 0) → { ok: true, pts } | { ok: false, error }
 *       four clicks in any order → [origin, along X, far, along Y] = lower left, lower right, upper right, upper left as seen in
 *       the picture; `turns` (0 … 3) steps the origin to the next corner, for a camera that is mounted turned
 *   bedCorners(bedW, bedH) → the four bed points in that order
 *   rectify(image { data (RGBA), width, height }, H (picture → bed mm), bedW, bedH, pxPerMm) → { data, width, height }
 *       the bed seen straight from above (row 0 = the far edge), bilinear; outside the photo = transparent; ≤ MAX_SIDE px
 */
export const MAX_SIDE = 2000;
/** A corner nearer than this (share of the longest side) to the line through two others counts as "in a line". */
export const LINE_TOL = 0.02;

const finitePts = (p) => Array.isArray(p) && p.length === 4 && p.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]));
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function quadProblem(pts) {
  if (!finitePts(pts)) return 'few';
  for (let i = 0; i < 4; i++) {                                // each of the four triples
    const [a, b, c] = pts.filter((_, k) => k !== i);
    const side = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
    if (!(side > 0) || Math.abs(cross(a, b, c)) / side < LINE_TOL * side) return 'line';
  }
  let sign = 0;                                                // in order round a convex outline every turn has one sense
  for (let i = 0; i < 4; i++) {
    const s = Math.sign(cross(pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]));
    if (sign && s !== sign) return 'crossed';
    sign = s;
  }
  return '';
}

export function cornersOrder(clicks, turns = 0) {
  if (!finitePts(clicks)) return { ok: false, error: 'few' };
  const cx = clicks.reduce((s, p) => s + p[0], 0) / 4, cy = clicks.reduce((s, p) => s + p[1], 0) / 4;
  // anticlockwise as seen (y is down in a picture, so it is turned up for the angle)
  const ring = clicks.slice().sort((a, b) => Math.atan2(cy - a[1], a[0] - cx) - Math.atan2(cy - b[1], b[0] - cx));
  const error = quadProblem(ring);
  if (error) return { ok: false, error };
  let first = 0;                                               // the lower left one: small x, large y
  for (let i = 1; i < 4; i++) if (ring[i][0] - ring[i][1] < ring[first][0] - ring[first][1]) first = i;
  const k = (first + (((Math.trunc(turns) % 4) + 4) % 4)) % 4;
  return { ok: true, pts: [0, 1, 2, 3].map((i) => ring[(k + i) % 4].slice()) };
}

export const bedCorners = (bedW, bedH) => [[0, 0], [bedW, 0], [bedW, bedH], [0, bedH]];

/** A x = b by Gauss elimination with partial pivoting; null when singular. */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-12)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

const mul = (A, B) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const r = Math.floor(i / 3), c = i % 3; return A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; });

/** The move-and-scale that brings the points' middle to 0 and their mean distance from it to √2, and its inverse. */
function normaliser(pts) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  const d = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / 4;
  const k = Math.SQRT2 / d;
  return { T: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inv: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1], pts: pts.map((p) => [(p[0] - cx) * k, (p[1] - cy) * k]) };
}

export function homography(src, dst) {
  const bad = quadProblem(src) || quadProblem(dst);
  if (bad) return { ok: false, error: bad };
  const a = normaliser(src), b = normaliser(dst);
  const A = [], rhs = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = a.pts[i], [u, v] = b.pts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.push(v);
  }
  const h = solve(A, rhs);
  if (!h) return { ok: false, error: 'line' };
  let H = mul(b.inv, mul([...h, 1], a.T));
  // scaled so that w is positive on the quad (a point with w ≤ 0 lies past the horizon)
  const w = H[6] * src[0][0] + H[7] * src[0][1] + H[8];
  const k = (w < 0 ? -1 : 1) * (Math.abs(H[8]) > 1e-12 ? Math.abs(H[8]) : 1);
  H = H.map((v) => v / k);
  return { ok: true, H };
}

export function apply(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  if (!(Math.abs(w) > 1e-15)) return null;
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function invert(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det)) return null;
  // the adjugate over the determinant: the true inverse, so the sign of w is kept
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

export function rectify(image, H, bedW, bedH, pxPerMm = 4) {
  const inv = invert(H);
  if (!inv || !(bedW > 0) || !(bedH > 0)) return null;
  const s = Math.min(pxPerMm > 0 ? pxPerMm : 4, MAX_SIDE / Math.max(bedW, bedH));
  const width = Math.max(1, Math.round(bedW * s)), height = Math.max(1, Math.round(bedH * s));
  const data = new Uint8ClampedArray(width * height * 4);
  const src = image.data, sw = image.width, sh = image.height;
  const dx = bedW / width, dy = bedH / height;
  for (let j = 0; j < height; j++) {
    const Y = bedH - (j + 0.5) * dy;
    for (let i = 0; i < width; i++) {
      const X = (i + 0.5) * dx;
      const w = inv[6] * X + inv[7] * Y + inv[8];
      if (!(w > 0)) continue;
      const px = (inv[0] * X + inv[1] * Y + inv[2]) / w, py = (inv[3] * X + inv[4] * Y + inv[5]) / w;
      if (!(px >= 0 && px <= sw && py >= 0 && py <= sh)) continue;
      const u = Math.min(sw - 1, Math.max(0, px - 0.5)), v = Math.min(sh - 1, Math.max(0, py - 0.5));
      const x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const fx = u - x0, fy = v - y0;
      const p = (y0 * sw + x0) * 4, q = (y0 * sw + x1) * 4, r = (y1 * sw + x0) * 4, t = (y1 * sw + x1) * 4;
      const o = (j * width + i) * 4;
      for (let k = 0; k < 4; k++) {
        const top = src[p + k] + (src[q + k] - src[p + k]) * fx, bot = src[r + k] + (src[t + k] - src[r + k]) * fx;
        data[o + k] = top + (bot - top) * fy;
      }
    }
  }
  return { data, width, height };
}
