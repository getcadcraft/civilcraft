/* SPDX-License-Identifier: Apache-2.0 */
/**
 * modelmap.js — a depth map made from triangles, and the adjustments a depth map gets before it is carved (lib/carve). DOM-free. MW.234.
 *
 *   modelMap(model, { view, rx, ry, rz, width, cell }) → { w, h, data: Float32Array 0..1, row 0 at the TOP, size: { x, y, z } }
 *       The model (Z up) is turned by rx, then ry, then rz (degrees, counterclockwise about X, Y, Z) and looked at from `view`:
 *       top | bottom | front | back | left | right. A z-buffer keeps, in every cell, the part of the model nearest the viewer: 1 = the nearest
 *       point of the whole model, 0 = its farthest, and 0 where there is no model (the floor). size = the model's extent across (x), up (y)
 *       and towards the viewer (z) in its own units. width (mm) and cell (mm, default 0.1) choose the number of cells, 200 to 1200 on the
 *       long side. Only what is seen is kept: an undercut is hidden by what is over it.
 *   modelShade(model, { view, rx, ry, rz, px }) → { w, h, rgba }   a small shaded picture of the model, seen a little from the side and above
 *   adjustMap(image, { invert, black, white, gamma, smooth, cell }) → { image, invert }
 *       smooth (mm radius), then invert, then black and white points (percent), then gamma (above 1 lifts the middle heights). With none of
 *       smoothing, levels or gamma set the picture comes back untouched and `invert` is left for relief() to do, so an old job cuts as before.
 *   QUALITY = { draft: 20, normal: 10, fine: 5 }   finishing stepover, percent of the tool's diameter (our choice); qualityOf(percent)
 */
export const VIEWS = {   // [right, up, towards the viewer] in the model's axes
  top: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  bottom: [[1, 0, 0], [0, -1, 0], [0, 0, -1]],
  front: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  back: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  right: [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  left: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]],
};
export const QUALITY = { draft: 20, normal: 10, fine: 5 };
export const qualityOf = (percent) => Object.keys(QUALITY).find((k) => Math.abs(QUALITY[k] - Number(percent)) < 1e-9) || 'custom';

const fail = (key, params) => { throw Object.assign(new Error(key), { key, params }); };

const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
/** sin and cos of an angle in degrees, exact at the quarter turns. */
function sc(deg) {
  const d = ((Number(deg) || 0) % 360 + 360) % 360;
  if (d === 0) return [0, 1];
  if (d === 90) return [1, 0];
  if (d === 180) return [0, -1];
  if (d === 270) return [-1, 0];
  const r = (d * Math.PI) / 180;
  return [Math.sin(r), Math.cos(r)];
}
const rotX = (d) => { const [s, c] = sc(d); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const rotY = (d) => { const [s, c] = sc(d); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const rotZ = (d) => { const [s, c] = sc(d); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };

/** The matrix from model axes to (across, up, towards the viewer). */
export function viewMatrix({ view = 'top', rx = 0, ry = 0, rz = 0 } = {}) {
  return mul(VIEWS[view] || VIEWS.top, mul(rotZ(rz), mul(rotY(ry), rotX(rx))));
}

/** Every corner through M: { P: Float64Array(9n), min: [3], max: [3] }. */
function project(model, M) {
  const src = model.pos, P = new Float64Array(src.length), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < src.length; k += 3) {
    const x = src[k], y = src[k + 1], z = src[k + 2];
    for (let a = 0; a < 3; a++) {
      const v = M[a][0] * x + M[a][1] * y + M[a][2] * z;
      P[k + a] = v;
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { P, min, max };
}

/**
 * The z-buffer. P holds corners already in cells (x right, y DOWN, z towards the viewer); the sample of cell (i, j) is (i + 0.5, j + 0.5).
 * A sample on an edge belongs to both triangles (the nearer value wins, they agree there), so shared edges and slivers leave no holes.
 */
function raster(P, w, h, shade) {
  const z = new Float64Array(w * h).fill(-Infinity), s = shade ? new Float32Array(w * h) : null;
  const EPS = 1e-9;
  for (let t = 0, k = 0; k < P.length; t++, k += 9) {
    const ax = P[k], ay = P[k + 1], az = P[k + 2], bx = P[k + 3], by = P[k + 4], bz = P[k + 5], cx = P[k + 6], cy = P[k + 7], cz = P[k + 8];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!(Math.abs(area) > 1e-12)) continue;   // seen edge on: its neighbors carry the surface
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5 - 1e-7)), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5 + 1e-7));
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5 - 1e-7)), j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5 + 1e-7));
    for (let j = j0; j <= j1; j++) {
      const py = j + 0.5;
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5;
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const wc = 1 - wa - wb;
        if (wa < -EPS || wb < -EPS || wc < -EPS) continue;
        const v = wa * az + wb * bz + wc * cz, c = j * w + i;
        if (v > z[c]) { z[c] = v; if (s) s[c] = shade[t]; }
      }
    }
  }
  return { z, s };
}

export function modelMap(model, o = {}) {
  const { P, min, max } = project(model, viewMatrix(o));
  const sx = max[0] - min[0], sy = max[1] - min[1], sz = max[2] - min[2], long = Math.max(sx, sy);
  if (!(sx > long * 1e-6) || !(sy > long * 1e-6)) fail('carve.err.model.flat');
  const width = Number(o.width) > 0 ? Number(o.width) : 100, cell = Number(o.cell) > 0 ? Number(o.cell) : 0.1;
  const n = Math.max(200, Math.min(1200, Math.round((width * (long / sx)) / cell)));   // cells on the long side
  const w = Math.max(2, Math.round((n * sx) / long)), h = Math.max(2, Math.round((n * sy) / long));
  for (let k = 0; k < P.length; k += 3) {   // into cells: the model fills the grid from edge to edge
    P[k] = ((P[k] - min[0]) / sx) * w;
    P[k + 1] = ((max[1] - P[k + 1]) / sy) * h;
  }
  const { z } = raster(P, w, h, null), data = new Float32Array(w * h), flat = !(sz > long * 1e-9);
  for (let c = 0; c < w * h; c++) data[c] = z[c] === -Infinity ? 0 : flat ? 1 : Math.max(0, Math.min(1, (z[c] - min[2]) / sz));
  return { w, h, data, size: { x: sx, y: sy, z: sz } };
}

export function modelShade(model, o = {}) {
  const size = Number(o.px) > 0 ? Math.round(o.px) : 160;
  const tilt = mul(rotX(24), rotY(-28));   // seen from a little to the right and above
  const { P, min, max } = project(model, mul(tilt, viewMatrix(o)));
  const sx = max[0] - min[0], sy = max[1] - min[1], long = Math.max(sx, sy) || 1, k0 = (size - 4) / long;
  const w = Math.max(8, Math.ceil(sx * k0) + 4), h = Math.max(8, Math.ceil(sy * k0) + 4);
  const light = [-0.4, 0.5, 0.77], shade = new Float32Array(P.length / 9);
  for (let k = 0, t = 0; k < P.length; k += 9, t++) {
    const ux = P[k + 3] - P[k], uy = P[k + 4] - P[k + 1], uz = P[k + 5] - P[k + 2], vx = P[k + 6] - P[k], vy = P[k + 7] - P[k + 1], vz = P[k + 8] - P[k + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }   // the side that is seen, whichever way the file winds it
    shade[t] = Math.max(0, (nx * light[0] + ny * light[1] + nz * light[2]) / L);
  }
  for (let k = 0; k < P.length; k += 3) { P[k] = (P[k] - min[0]) * k0 + 2; P[k + 1] = (max[1] - P[k + 1]) * k0 + 2; }
  const { z, s } = raster(P, w, h, shade), rgba = new Uint8ClampedArray(w * h * 4);
  for (let c = 0; c < w * h; c++) {
    if (z[c] === -Infinity) continue;   // see-through
    const g = 0.22 + 0.74 * s[c];
    rgba[4 * c] = 170 * g; rgba[4 * c + 1] = 190 * g; rgba[4 * c + 2] = 225 * g; rgba[4 * c + 3] = 255;
  }
  return { w, h, rgba };
}

/** A running mean of 2r + 1 along rows then columns; the edge value is repeated outside. */
function boxBlur(src, w, h, r) {
  if (!(r > 0)) return src;
  const pass = (from, n, lines, stride, step) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      const base = l * stride, at = (q) => from[base + Math.max(0, Math.min(n - 1, q)) * step];
      let s = 0;
      for (let q = -r; q <= r; q++) s += at(q);
      for (let q = 0; q < n; q++) { to[base + q * step] = s / (2 * r + 1); s += at(q + r + 1) - at(q - r); }
    }
    return to;
  };
  return pass(pass(src, w, h, w, 1), h, w, 1, w);
}

export function adjustMap(image, { invert = false, black = 0, white = 100, gamma = 1, smooth = 0, cell = 0 } = {}) {
  const lo = Math.max(0, Math.min(100, Number(black) || 0)) / 100, hi = Number.isFinite(Number(white)) ? Math.max(0, Math.min(100, Number(white))) / 100 : 1;
  if (!(hi > lo)) fail('carve.err.levels');
  const g = Number(gamma) > 0 ? Math.max(0.1, Math.min(10, Number(gamma))) : 1;
  const r = Number(smooth) > 0 && cell > 0 ? Math.min(200, Math.round(Number(smooth) / cell)) : 0;
  if (!r && lo === 0 && hi === 1 && g === 1) return { image, invert: !!invert };
  const { w, h } = image;
  let src = Float32Array.from(image.data.subarray ? image.data.subarray(0, w * h) : image.data.slice(0, w * h));
  const r1 = Math.floor(r / 2);   // two means in a row: a soft kernel that reaches r cells in all
  src = boxBlur(boxBlur(src, w, h, r1), w, h, r - r1);
  for (let c = 0; c < src.length; c++) {
    let v = Math.max(0, Math.min(1, src[c]));
    if (invert) v = 1 - v;
    v = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    src[c] = g === 1 ? v : v ** (1 / g);
  }
  return { image: { w, h, data: src }, invert: false };
}
