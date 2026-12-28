/* SPDX-License-Identifier: Apache-2.0 */
/**
 * light-tune.js — Warmth and Shadow softness of a lighting (settings.warmth, settings.softness). No DOM, no imports. Part of the
 * shared renderer: canonical in modelcraft/dev/render/ (node tools/render/sync.mjs).
 *
 *   sunHalfAngle(softness, today) → half angle of the sun's disc, degrees: 0.1 at 0, `today` (the engine's own disc) at 50,
 *       5 at 100, even on the logarithm between those points
 *   warmthTint(kelvin) → linear Rec.709 [r, g, b]: a black body at that temperature relative to 6500 K, luminance of white kept
 *   skyBlurDeg(softness, today) → the angle a sky picture (no separate sun) is blurred by; 0 at 50 and below (a picture cannot be sharpened)
 *   blurSky(rgba, w, h, deg) → a new Float32Array: the equirectangular picture blurred by about that angle (the input is not touched)
 *   tintSky(rgba, tint) → a new Float32Array with r, g, b multiplied
 */
export const SOFT_DEFAULT = 50, WARM_DEFAULT = 6500;
export const SOFT_MIN_DEG = 0.1, SOFT_MAX_DEG = 5;
export const WARM_MIN = 2500, WARM_MAX = 10000;

const clamp = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export const cleanSoftness = (v) => Math.round(clamp(v, 0, 100, SOFT_DEFAULT));
export const cleanWarmth = (v) => Math.round(clamp(v, WARM_MIN, WARM_MAX, WARM_DEFAULT));

export function sunHalfAngle(softness, today) {
  const s = clamp(softness, 0, 100, SOFT_DEFAULT);
  if (s === SOFT_DEFAULT) return today;
  const [a, b, t] = s < SOFT_DEFAULT ? [SOFT_MIN_DEG, today, s / SOFT_DEFAULT] : [today, SOFT_MAX_DEG, (s - SOFT_DEFAULT) / (100 - SOFT_DEFAULT)];
  return a * Math.pow(b / a, t);
}

// CIE 1931 2° colour matching functions, the multi-lobe Gaussian fit of Wyman, Sloan and Shirley (JCGT 2013)
const lobe = (x, mu, s1, s2) => Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);
function blackBody(K) {
  let X = 0, Y = 0, Z = 0;
  for (let nm = 380; nm <= 780; nm += 5) {
    const l = nm * 1e-9, B = 1 / (l ** 5 * Math.expm1(1.438776877e-2 / (l * K)));   // Planck's law, up to a constant
    X += B * (1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2));
    Y += B * (0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1));
    Z += B * (1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8));
  }
  // XYZ (at Y = 1) → linear sRGB / Rec.709 (IEC 61966-2-1)
  const x = X / Y, z = Z / Y;
  return [3.2406 * x - 1.5372 - 0.4986 * z, -0.9689 * x + 1.8758 + 0.0415 * z, 0.0557 * x - 0.204 + 1.057 * z].map((v) => Math.max(0, v));
}
export function warmthTint(kelvin) {
  const K = cleanWarmth(kelvin);
  if (K === WARM_DEFAULT) return [1, 1, 1];
  const a = blackBody(K), ref = blackBody(WARM_DEFAULT), t = a.map((v, i) => v / ref[i]);
  const Y = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  return t.map((v) => v / Y);
}

export function skyBlurDeg(softness, today = 0.75) {
  const h = sunHalfAngle(softness, today);
  return h > today ? Math.sqrt(h * h - today * today) : 0;
}

/** One box pass of half width r pixels along n values spaced `step` apart; wraps round or holds the ends. */
function boxLine(src, dst, at, step, n, r, wrap) {
  const ix = wrap ? (i) => at + (((i % n) + n) % n) * step : (i) => at + Math.min(n - 1, Math.max(0, i)) * step;
  const k = 1 / (2 * r + 1);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[ix(i) + c];
    for (let i = 0; i < n; i++) { dst[at + i * step + c] = sum * k; sum += src[ix(i + r + 1) + c] - src[ix(i - r) + c]; }
  }
}
export function blurSky(rgba, w, h, deg) {
  let a = Float32Array.from(rgba);
  if (!(deg > 0)) return a;
  let b = Float32Array.from(rgba);
  // three box passes of half width r come close to a Gaussian of variance r(r + 1); a disc of radius deg has variance deg²/4 per axis
  const rFor = (sigma) => Math.max(0, Math.round((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2));
  const sigma = ((deg / 2) * h) / 180;
  const ry = rFor(sigma);
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < h; j++) {   // along a row a degree covers more pixels towards the poles
      const c = Math.max(0.05, Math.cos((((j + 0.5) / h) - 0.5) * Math.PI));
      boxLine(a, b, j * w * 4, 4, w, Math.min(Math.floor(w / 4), rFor(sigma / c)), true);
    }
    for (let i = 0; i < w; i++) boxLine(b, a, i * 4, w * 4, h, ry, false);
  }
  return a;
}
export function tintSky(rgba, tint) {
  const out = Float32Array.from(rgba);
  for (let i = 0; i < out.length; i += 4) { out[i] *= tint[0]; out[i + 1] *= tint[1]; out[i + 2] *= tint[2]; }
  return out;
}
