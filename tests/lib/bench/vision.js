/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * vision.js — machine vision basics on a grey picture (0.12 EC.21). DOM-free, no imports, doubles throughout.
 * A picture is { w, h, data: Float64Array (w × h grey values, row by row, 0 = black … 255 = white) }. Pixel (x, y) covers the square
 * from x − 0.5 to x + 0.5: a pixel's centre is at whole-number coordinates.
 *
 *   image(w, h, fill) · fromRgba(rgba, w, h) (ITU-R BT.601 luma: 0.299 R + 0.587 G + 0.114 B) · toRgba(img)
 *   drawRect(img, x0, y0, x1, y1, grey) · drawDisc(img, cx, cy, r, grey)      synthetic shapes with exact partial-pixel coverage (rect)
 *   otsu(img) → threshold      threshold(img, t, { dark }) → Uint8Array (1 = object)
 *   blobs(mask, w, h, { connectivity: 4 | 8, minArea }) → [{ label, area, cx, cy, x0, y0, x1, y1 }]      largest first
 *   sobel(img) → { gx, gy, mag }
 *   profile(img, x0, y0, x1, y1) → { values, step: 1 }      edgesOnLine(img, x0, y0, x1, y1, { minStep }) → [{ at (pixels along the line), x, y, rising, step }]
 *   distance(img, x0, y0, x1, y1, { pixelSize }) → { edges, pixels, length } | null       between the first and the last edge on the line
 *   matchTemplate(img, tpl, { stride }) → { x, y, score, scores? }      normalised cross-correlation, 1 = the same up to brightness and contrast
 */
export const image = (w, h, fill = 0) => ({ w, h, data: new Float64Array(w * h).fill(fill) });
export function fromRgba(rgba, w, h) { const img = image(w, h); for (let i = 0; i < w * h; i++) img.data[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2]; return img; }
export function toRgba(img) { const out = new Uint8ClampedArray(img.w * img.h * 4); for (let i = 0; i < img.w * img.h; i++) { const v = Math.round(img.data[i]); out[4 * i] = out[4 * i + 1] = out[4 * i + 2] = v; out[4 * i + 3] = 255; } return out; }
const cover = (lo, hi, c) => Math.max(0, Math.min(hi, c + 0.5) - Math.max(lo, c - 0.5));      // how much of pixel c's width lies inside [lo, hi]
/** An axis-parallel rectangle from (x0, y0) to (x1, y1), edges anywhere (not only on pixel borders): a pixel takes the grey in proportion to the area covered. */
export function drawRect(img, x0, y0, x1, y1, grey) {
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(img.h - 1, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(img.w - 1, Math.ceil(x1)); x++) {
    const a = cover(x0, x1, x) * cover(y0, y1, y);
    if (a > 0) img.data[y * img.w + x] = img.data[y * img.w + x] * (1 - a) + grey * a;
  }
  return img;
}
/** A disc; edge pixels are covered by 8 × 8 sub-samples. */
export function drawDisc(img, cx, cy, r, grey) {
  for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(img.h - 1, Math.ceil(cy + r + 1)); y++) for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(img.w - 1, Math.ceil(cx + r + 1)); x++) {
    let n = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const dx = x - 0.5 + (i + 0.5) / 8 - cx, dy = y - 0.5 + (j + 0.5) / 8 - cy; if (dx * dx + dy * dy <= r * r) n++; }
    if (n) { const a = n / 64; img.data[y * img.w + x] = img.data[y * img.w + x] * (1 - a) + grey * a; }
  }
  return img;
}

/**
 * Otsu's threshold (N. Otsu, "A threshold selection method from gray-level histograms", IEEE Trans. SMC 9, 1979): over a 256-bin
 * histogram, the level t that maximises the between-class variance σ_B²(t) = ω0 ω1 (μ0 − μ1)². A plateau of equal maxima gives its middle.
 */
export function otsu(img) {
  const hist = new Float64Array(256), n = img.data.length;
  for (const v of img.data) hist[Math.max(0, Math.min(255, Math.round(v)))]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let w0 = 0, s0 = 0, best = -1, first = 0, last = 0;
  for (let t = 0; t < 256; t++) {
    w0 += hist[t]; s0 += t * hist[t];
    const w1 = n - w0;
    if (!w0 || !w1) continue;
    const d = s0 / w0 - (sum - s0) / w1, v = w0 * w1 * d * d;
    if (v > best * (1 + 1e-12)) { best = v; first = last = t; } else if (Math.abs(v - best) <= best * 1e-12) last = t;
  }
  return (first + last) / 2;
}
/** 1 where the pixel is brighter than t (or darker, with dark: true). */
export function threshold(img, t, { dark = false } = {}) { const m = new Uint8Array(img.data.length); for (let i = 0; i < m.length; i++) m[i] = (dark ? img.data[i] < t : img.data[i] > t) ? 1 : 0; return m; }

/**
 * Connected blobs of a mask by flood fill (4- or 8-neighbour; Rosenfeld & Pfaltz 1966 define the two neighbourhoods).
 * area = number of pixels; centroid = mean of the pixel centres (the first moments over the area).
 */
export function blobs(mask, w, h, { connectivity = 8, minArea = 1 } = {}) {
  const seen = new Uint8Array(mask.length), out = [], stack = [];
  const nb = connectivity === 4 ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    let area = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [dx, dy] of nb) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); } }
    }
    if (area >= minArea) out.push({ area, cx: sx / area, cy: sy / area, x0, y0, x1, y1 });
  }
  out.sort((a, b) => b.area - a.area || a.y0 - b.y0 || a.x0 - b.x0);
  out.forEach((b, i) => { b.label = i + 1; });
  return out;
}

/** Sobel gradients (I. Sobel & G. Feldman 1968): gx = [−1 0 1; −2 0 2; −1 0 1] ∗ img, gy the transpose; magnitude = √(gx² + gy²). Border pixels are 0. */
export function sobel(img) {
  const { w, h, data: d } = img, gx = new Float64Array(w * h), gy = new Float64Array(w * h), mag = new Float64Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, a = d[i - w - 1], b = d[i - w], c = d[i - w + 1], e = d[i - 1], f = d[i + 1], g = d[i + w - 1], k = d[i + w], l = d[i + w + 1];
    gx[i] = c + 2 * f + l - a - 2 * e - g; gy[i] = g + 2 * k + l - a - 2 * b - c; mag[i] = Math.hypot(gx[i], gy[i]);
  }
  return { gx, gy, mag };
}

/** Grey values along a line, one sample per pixel of length, by bilinear interpolation (exact pixel values on a row or a column). */
export function profile(img, x0, y0, x1, y1) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len) + 1, ux = len ? (x1 - x0) / len : 0, uy = len ? (y1 - y0) / len : 0, values = new Float64Array(n);
  const at = (x, y) => img.data[Math.max(0, Math.min(img.h - 1, y)) * img.w + Math.max(0, Math.min(img.w - 1, x))];
  for (let k = 0; k < n; k++) {
    const x = x0 + ux * k, y = y0 + uy * k, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    values[k] = at(xi, yi) * (1 - fx) * (1 - fy) + at(xi + 1, yi) * fx * (1 - fy) + at(xi, yi + 1) * (1 - fx) * fy + at(xi + 1, yi + 1) * fx * fy;
  }
  return { values, ux, uy, n };
}
/**
 * Edges on a line, to a fraction of a pixel. Each stretch where the profile keeps rising (or falling) by at least `minStep` grey
 * levels in all is one edge. Its position is the partial-area value: with lo and hi the levels before and after, the edge sits at
 *   a − 0.5 + Σ (hi − p[k]) / (hi − lo)   over the samples k = a … b of the stretch (rising edge; mirrored for a falling one),
 * which is exact for a sharp edge seen by square pixels (each sample is the share of its pixel on the bright side) and unbiased
 * for a symmetric blur. Pixels are assumed square and the line's samples one pixel apart.
 */
export function edgesOnLine(img, x0, y0, x1, y1, { minStep = 20 } = {}) {
  const pr = profile(img, x0, y0, x1, y1), p = pr.values, out = [], eps = 1e-9;
  let k = 0;
  while (k < p.length - 1) {
    const dir = p[k + 1] - p[k] > eps ? 1 : p[k + 1] - p[k] < -eps ? -1 : 0;
    if (!dir) { k++; continue; }
    const a = k;
    while (k < p.length - 1 && (p[k + 1] - p[k]) * dir > eps) k++;
    const b = k, lo = dir > 0 ? p[a] : p[b], hi = dir > 0 ? p[b] : p[a];
    if (hi - lo < minStep) continue;
    let s = 0;
    for (let i = a; i <= b; i++) s += dir > 0 ? (hi - p[i]) / (hi - lo) : (p[i] - lo) / (hi - lo);
    const at = a - 0.5 + s;
    out.push({ at, x: x0 + pr.ux * at, y: y0 + pr.uy * at, rising: dir > 0, step: hi - lo });
  }
  return out;
}
/** The distance between the first and the last edge on a line, in pixels and in your unit (pixelSize = units per pixel). */
export function distance(img, x0, y0, x1, y1, { pixelSize = 1, minStep = 20 } = {}) {
  const edges = edgesOnLine(img, x0, y0, x1, y1, { minStep });
  if (edges.length < 2) return null;
  const pixels = edges[edges.length - 1].at - edges[0].at;
  return { edges, pixels, length: pixels * pixelSize };
}

/**
 * Normalised cross-correlation (zero-mean), the usual template-match score (J. P. Lewis, "Fast normalized cross-correlation", 1995, eq. 2):
 *   γ(u, v) = Σ (f − f̄_uv)(t − t̄) / √( Σ (f − f̄_uv)² · Σ (t − t̄)² )      over the template's footprint at (u, v).
 * 1 = the same pattern up to brightness and contrast; a flat patch scores 0. Sums of f and f² come from summed-area tables.
 * Returns the best top-left corner. The search is exhaustive (stride 1): keep pictures small, or pass a stride.
 */
export function matchTemplate(img, tpl, { stride = 1, keepScores = false } = {}) {
  const { w, h, data: f } = img, tw = tpl.w, th = tpl.h, n = tw * th;
  if (tw > w || th > h) throw new Error(msg('ccbench.vision.template_larger'));
  let tm = 0; for (const v of tpl.data) tm += v; tm /= n;
  const t0 = new Float64Array(n); let tt = 0; for (let i = 0; i < n; i++) { t0[i] = tpl.data[i] - tm; tt += t0[i] * t0[i]; }
  const W = w + 1, S = new Float64Array(W * (h + 1)), S2 = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let rs = 0, rs2 = 0; for (let x = 0; x < w; x++) { const v = f[y * w + x]; rs += v; rs2 += v * v; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + rs; S2[(y + 1) * W + x + 1] = S2[y * W + x + 1] + rs2; } }
  const box = (T, x, y) => T[(y + th) * W + x + tw] - T[y * W + x + tw] - T[(y + th) * W + x] + T[y * W + x];
  const best = { x: 0, y: 0, score: -Infinity }, ow = w - tw + 1, oh = h - th + 1, scores = keepScores ? new Float64Array(ow * oh) : null;
  for (let y = 0; y < oh; y += stride) for (let x = 0; x < ow; x += stride) {
    const sf = box(S, x, y), ff = box(S2, x, y) - (sf * sf) / n;
    let num = 0;
    for (let j = 0; j < th; j++) { const row = (y + j) * w + x, tr = j * tw; for (let i = 0; i < tw; i++) num += f[row + i] * t0[tr + i]; }
    const score = ff > 1e-9 && tt > 1e-9 ? num / Math.sqrt(ff * tt) : 0;
    if (scores) scores[y * ow + x] = score;
    if (score > best.score) { best.x = x; best.y = y; best.score = score; }
  }
  return keepScores ? { ...best, scores, ow, oh } : best;
}
export function crop(img, x, y, w, h) { const out = image(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.data[j * w + i] = img.data[(y + j) * img.w + x + i]; return out; }

/** A sample picture (ours): three bright shapes on a dark ground and a bar with edges at known fractions of a pixel. */
export function samplePicture() {
  const img = image(160, 120, 20);
  drawRect(img, 19.5, 19.5, 59.5, 49.5, 220);          // 40 × 30 = 1200 pixels, centre (39.5, 34.5)
  drawDisc(img, 110, 40, 18, 200);                     // π · 18² ≈ 1017.9
  drawRect(img, 29.5, 79.5, 49.5, 99.5, 180);          // 20 × 20 = 400, centre (39.5, 89.5)
  drawRect(img, 90.25, 75.5, 130.75, 105.5, 240);      // a bar 40.5 pixels wide: edges at x = 90.25 and 130.75
  return img;
}
