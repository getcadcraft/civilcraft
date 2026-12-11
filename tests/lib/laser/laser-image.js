/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-image.js — pictures for engraving (0.7 SU.772, session `make-07`): resample a grey picture to the engraving grid and turn
 * it into burn levels. DOM-free, import-free. A picture is grey values, 0 = black … 255 = white, row 0 at the top, `pw × ph`
 * pixels; the apps make it from a bitmap (a canvas, an image file) before the job is planned.
 *
 *     MW.180: 'halftone' and 'newsprint' are a clustered-dot screen in real units: { dx, dy } (mm of one cell of the grid), lpi (screen lines per inch), screenAngle (deg), spot
 *       ('dot' round, and for newsprint 'line' or 'diamond'). screenSpot(spot, fu, fv) is the share of a screen cell that burns before the point (fu, fv), −0.5 … 0.5 from its middle,
 *       so a darkness d burns the share d of the area. No error is passed on.
 *   resample(gray, pw, ph, cols, rows) → Float32Array(cols × rows)   area average when shrinking, nearest when growing
 *   dither(values, cols, rows, { method, threshold, gamma, invert, levels }) → Uint8Array(cols × rows) of burn levels,
 *       0 = no burn … 255 = the layer's full power; row 0 is the top row
 *     methods: 'threshold' (burn where lighter-corrected grey < threshold), 'floyd' (Floyd–Steinberg error diffusion, rows
 *       alternate direction), 'atkinson' (diffuses 3/4 of the error: lighter, crisper), 'bayer' (ordered, 4 × 4 matrix),
 *       'gray' (variable power in `levels` steps, 2–256)
 *     gamma: grey = (value / 255)^gamma before the method (above 1 darkens, below 1 lightens); invert burns the light parts
 *   runs(levels, cols, rows, row) → [[c0, c1, level]] the runs of equal level along one row (c1 exclusive), zeros included
 */
export const DITHERS = ['threshold', 'floyd', 'atkinson', 'bayer', 'gray', 'halftone', 'newsprint'];

/** MW.180: the screens' own settings: lines per inch (start, least, most) and the spot shapes each may take. */
export const SCREENS = Object.freeze({
  halftone: Object.freeze({ lpi: 60, min: 20, max: 150, spots: Object.freeze(['dot']) }),
  newsprint: Object.freeze({ lpi: 25, min: 10, max: 60, spots: Object.freeze(['dot', 'line', 'diamond']) }),
});
export const SCREEN_ANGLE = 45;
const SCREEN_JITTER = 0.75, R2A = 0.7548776662466927, R2B = 0.5698402909980532;      // the offset (share of a cell of the grid) and two steps that spread it evenly
/** A screen cell needs about this many engraving rows for its spot to keep its shape. */
export const SCREEN_MIN_ROWS = 4;

export function screenSpot(spot, fu, fv) {
  if (spot === 'line') return Math.min(1, 2 * Math.abs(fv));
  // a square along the grid's own axes: with the grid turned 45°, as it starts, it stands on a corner on the work
  if (spot === 'diamond') { const s = Math.min(1, 2 * Math.max(Math.abs(fu), Math.abs(fv))); return s * s; }
  // a round dot: the area of the disc of this radius that lies inside the unit cell
  const r = Math.hypot(fu, fv);
  let a = Math.PI * r * r;
  if (r > 0.5) a -= 4 * (r * r * Math.acos(0.5 / r) - 0.5 * Math.sqrt(r * r - 0.25));
  return Math.max(0, Math.min(1, a));
}

export function resample(gray, pw, ph, cols, rows) {
  const out = new Float32Array(cols * rows);
  if (!(pw > 0 && ph > 0 && cols > 0 && rows > 0)) return out;
  const sx = pw / cols, sy = ph / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * sy, y1 = (r + 1) * sy;
    for (let c = 0; c < cols; c++) {
      const x0 = c * sx, x1 = (c + 1) * sx;
      if (sx <= 1 && sy <= 1) { out[r * cols + c] = gray[Math.min(ph - 1, Math.floor((y0 + y1) / 2)) * pw + Math.min(pw - 1, Math.floor((x0 + x1) / 2))]; continue; }
      let sum = 0, wsum = 0;
      for (let j = Math.floor(y0); j < Math.min(ph, Math.ceil(y1)); j++) {
        const wy = Math.min(y1, j + 1) - Math.max(y0, j);
        for (let i = Math.floor(x0); i < Math.min(pw, Math.ceil(x1)); i++) {
          const w = wy * (Math.min(x1, i + 1) - Math.max(x0, i));
          sum += w * gray[j * pw + i]; wsum += w;
        }
      }
      out[r * cols + c] = wsum > 0 ? sum / wsum : 255;
    }
  }
  return out;
}

const BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

export function dither(values, cols, rows, { method = 'floyd', threshold = 128, gamma = 1, invert = false, levels = 16, dx = 0.1, dy = 0.1, lpi, screenAngle = SCREEN_ANGLE, spot = 'dot' } = {}) {
  const out = new Uint8Array(cols * rows);
  const g = Number.isFinite(gamma) && gamma > 0 ? gamma : 1;
  // darkness 0 (white) … 1 (black), after gamma and invert
  const dark = new Float64Array(cols * rows);
  for (let i = 0; i < dark.length; i++) {
    let l = Math.max(0, Math.min(1, values[i] / 255));
    if (invert) l = 1 - l;
    dark[i] = 1 - Math.pow(l, g);
  }
  if (method === 'threshold') {
    const t = 1 - Math.max(0, Math.min(255, threshold)) / 255;        // burn when the darkness exceeds this
    for (let i = 0; i < dark.length; i++) out[i] = dark[i] > t ? 255 : 0;
  } else if (SCREENS[method]) {
    const sc = SCREENS[method], pitch = 25.4 / (lpi > 0 ? lpi : sc.lpi), shape = sc.spots.includes(spot) ? spot : 'dot';
    const a = screenAngle * Math.PI / 180, ca = Math.cos(a) / pitch, sa = Math.sin(a) / pitch;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const d = dark[r * cols + c];
        if (!(d > 0)) continue;
        // Each cell of the grid is sampled a little off its middle, by a fixed amount for that place. Sampled dead centre, a screen that nearly repeats on the grid (60 lines per inch
        // at 45° on 0.1 mm lines does) burns a mid-grey several percent too dark over centimetres.
        const jx = (c * R2A + r * R2B) % 1 - 0.5, jy = (c * R2B + r * R2A + 0.5) % 1 - 0.5;
        const x = (c + 0.5 + jx * SCREEN_JITTER) * dx, y = -(r + 0.5 + jy * SCREEN_JITTER) * dy;          // y up, so the angle turns anticlockwise on the work
        const u = x * ca + y * sa, v = y * ca - x * sa;
        out[r * cols + c] = d >= 1 || screenSpot(shape, u - Math.floor(u) - 0.5, v - Math.floor(v) - 0.5) < d ? 255 : 0;
      }
    }
  } else if (method === 'bayer') {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out[r * cols + c] = dark[r * cols + c] > (BAYER4[r % 4][c % 4] + 0.5) / 16 ? 255 : 0;
  } else if (method === 'gray') {
    const n = Math.max(2, Math.min(256, Math.floor(levels) || 16));
    for (let i = 0; i < dark.length; i++) out[i] = Math.round(Math.round(dark[i] * (n - 1)) / (n - 1) * 255);
  } else {                                                              // 'floyd' or 'atkinson'
    const atk = method === 'atkinson';
    const e = Float64Array.from(dark);
    for (let r = 0; r < rows; r++) {
      const fwd = r % 2 === 0, d = fwd ? 1 : -1;
      for (let k = 0; k < cols; k++) {
        const c = fwd ? k : cols - 1 - k, i = r * cols + c;
        const v = e[i], o = v >= 0.5 ? 1 : 0;
        out[i] = o ? 255 : 0;
        const err = v - o;
        const add = (dc, dr, w) => { const cc = c + dc, rr = r + dr; if (cc >= 0 && cc < cols && rr < rows) e[rr * cols + cc] += err * w; };
        if (atk) { for (const [dc, dr] of [[d, 0], [2 * d, 0], [-d, 1], [0, 1], [d, 1], [0, 2]]) add(dc, dr, 1 / 8); }
        else { add(d, 0, 7 / 16); add(-d, 1, 3 / 16); add(0, 1, 5 / 16); add(d, 1, 1 / 16); }
      }
    }
  }
  return out;
}

export function runs(levels, cols, rows, row) {
  const out = [];
  const o = row * cols;
  let c0 = 0;
  for (let c = 1; c <= cols; c++) if (c === cols || levels[o + c] !== levels[o + c0]) { out.push([c0, c, levels[o + c0]]); c0 = c; }
  return out;
}

/**
 * MW.42: a mask. `coverage(loops, box, cols, rows, { side, feather })` → Float32Array(cols × rows), 0 … 1 per cell, row 0 at the top of `box`
 * ({ x0, y0, x1, y1 } mm, y up). `loops` = closed point lists [{ x, y }]. A cell is in when a ray from its centre crosses the loops an odd number
 * of times (even-odd: a loop inside a loop is a hole); the rule is run along each row by sorting the crossings, so no containment test is needed.
 * side 'outside' flips it. With feather (mm) the value ramps from 0 at the edge of the wanted region to 1 at `feather` mm inside it
 * (distance by a two-pass chamfer, good to a few percent).
 *   maskLevels(levels, cols, rows, coverage) multiplies burn levels by the coverage (rounded to whole levels).
 */
export function coverage(loops, box, cols, rows, { side = 'inside', feather = 0 } = {}) {
  const inn = new Uint8Array(cols * rows);
  const dx = (box.x1 - box.x0) / cols, dy = (box.y1 - box.y0) / rows;
  for (let r = 0; r < rows; r++) {
    const y = box.y1 - (r + 0.5) * dy, xs = [];
    for (const pts of loops) {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - box.x0) / dx - 0.5)), c1 = Math.min(cols - 1, Math.ceil((xs[k + 1] - box.x0) / dx - 0.5) - 1);
      for (let c = c0; c <= c1; c++) inn[r * cols + c] = 1;
    }
  }
  const want = side === 'outside' ? 0 : 1;
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = inn[i] === want ? 1 : 0;
  if (feather > 0) {
    const cell = Math.min(dx, dy), far = 1e9, d = new Float32Array(cols * rows);
    for (let i = 0; i < d.length; i++) d[i] = out[i] ? far : 0;
    const at = (r, c) => (r < 0 || c < 0 || r >= rows || c >= cols ? far : d[r * cols + c]);
    const W2 = Math.SQRT2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; if (d[i]) d[i] = Math.min(d[i], at(r, c - 1) + 1, at(r - 1, c) + 1, at(r - 1, c - 1) + W2, at(r - 1, c + 1) + W2); }
    for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) { const i = r * cols + c; if (d[i]) d[i] = Math.min(d[i], at(r, c + 1) + 1, at(r + 1, c) + 1, at(r + 1, c + 1) + W2, at(r + 1, c - 1) + W2); }
    for (let i = 0; i < d.length; i++) if (out[i]) out[i] = d[i] >= far ? 1 : Math.min(1, (d[i] - 0.5) * cell / feather);
  }
  return out;
}

export function maskLevels(levels, cols, rows, cov) {
  const out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(levels[i] * cov[i]);
  return out;
}

/**
 * MW.50: depth passes. `depthSteps(values, cols, rows, { steps, deep, gamma, invert })` → `steps` Uint8Array masks (1 = burn). A cell's depth d runs 0 … 1
 * (deep 'dark': white 0, black 1; 'light': the reverse; gamma and invert as in dither). Step k (1-based) burns where d > (k − 1) / steps, so step 1 is
 * everything that is not the shallowest and every later mask is a subset of the one before.
 */
export function depthSteps(values, cols, rows, { steps = 4, deep = 'dark', gamma = 1, invert = false } = {}) {
  const n = Math.max(1, Math.min(64, Math.floor(steps) || 1));
  const g = Number.isFinite(gamma) && gamma > 0 ? gamma : 1;
  const out = Array.from({ length: n }, () => new Uint8Array(cols * rows));
  for (let i = 0; i < cols * rows; i++) {
    let l = Math.max(0, Math.min(1, values[i] / 255));
    if (invert) l = 1 - l;
    const d = deep === 'light' ? Math.pow(l, g) : 1 - Math.pow(l, g);
    for (let k = 1; k <= n; k++) { if (d > (k - 1) / n) out[k - 1][i] = 1; else break; }
  }
  return out;
}
