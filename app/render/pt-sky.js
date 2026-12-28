/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pt-sky.js — the physical sky and environment maps for the path tracer (0.7 RN.3; RENDER-SPEC § 5.3). No DOM, no imports but
 * pt-spec.js. Every environment that is not today's analytic gradient — the physical sky, an HDRI picture — becomes one
 * equirectangular map (linear AP1) with tables for importance sampling, which every kernel reads the same way.
 *
 *   preetham(sunDir, up, turbidity) → {radiance(dir) → [r, g, b] linear Rec.709 (kcd/m² luminance scale), zenithY, sunTau}
 *   sunTransmittance(cosSun, turbidity) → [τ650, τ550, τ450]   direct sunlight through the atmosphere (Rayleigh + aerosol)
 *   bakeEnvMap(fn(dir) → AP1 rgb, w, h, up, rotation) → {w, h, rgb: Float32Array (w·h·4, AP1, alpha 1)}
 *   envFromImage({width, height, data RGBA}, w?, up, rotation) → the same, resampled (an HDRI: lib/exr readHdrImage)
 *   envTables(map) → {marginal: Float32Array (h+1), conditional: Float32Array (h·(w+1)), total}   CDFs ∝ luminance · sin θ
 *   envDir(i, j, fx, fy, w, h, up, rotation) / envPixel(dir, w, h, up, rotation) → the map's direction ↔ pixel mapping
 *   sampleEnv(map, T, u, v, up, rotation, out) → pdf (solid angle) and out = direction;  envPdf(map, T, dir, up, rotation)
 *   horizonBand(map, img, {up, turn, top, level}) → a NEW map with a picture laid over the sky from the horizon up to `top` degrees
 *   lookupEnv(map, dir, up, rotation, out) → AP1 rgb of the pixel the direction falls in (the same pixel the CDFs describe)
 *   cloudCover(dir, up, {cover, size, seed, rotation}) → 0 … 1 fair-weather cloud on a flat layer above the viewer (MW.1303)
 *   withClouds(map, {cover, size, seed, up, rotation, sunDir}) → a NEW map with the clouds in the sky; the map itself at cover 0
 *   bluer(map, {amount, up}) → a NEW map, bluer with height (luminance kept, the lowest tenth of the sky untouched); itself at 0
 *   sunThroughClouds(sunDir, {cover, size, seed, up, rotation}) → the share of the direct sun that passes, 0.05 … 1
 *
 * Map convention: θ from `up` (0 = zenith), φ around it from basis(up).e1 toward e2, plus `rotation` (radians); pixel (i, j) =
 * φ ∈ [2πi/w, 2π(i+1)/w), θ ∈ [πj/h, π(j+1)/h) — row 0 is the zenith, as an HDRI picture's top row.
 *
 * Sources: A. J. Preetham, P. Shirley, B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH 1999 — Perez distribution
 * (§ 3), Appendix A.2 (the distribution coefficients as linear functions of turbidity; zenith luminance and chromaticity, the
 * printed four-decimal matrices), Appendix A.1 (relative optical mass after Kasten, Rayleigh and Ångström aerosol transmittance,
 * β = 0.04608 T − 0.04586, α = 1.3); CIE xyY → XYZ; the sRGB (IEC 61966-2-1) XYZ → linear RGB matrix. Formulas only.
 */
import { REC709_TO_AP1, mul3, srgbToLinear } from './pt-spec.js';

const PERZ = {
  Y: [[0.1787, -1.4630], [-0.3554, 0.4275], [-0.0227, 5.3251], [0.1206, -2.5771], [-0.0670, 0.3703]],
  x: [[-0.0193, -0.2592], [-0.0665, 0.0008], [-0.0004, 0.2125], [-0.0641, -0.8989], [-0.0033, 0.0452]],
  y: [[-0.0167, -0.2608], [-0.0950, 0.0092], [-0.0079, 0.2102], [-0.0441, -1.6537], [-0.0109, 0.0529]],
};
const XZ = [[0.0017, -0.0037, 0.0021, 0.0000], [-0.0290, 0.0638, -0.0320, 0.0039], [0.1169, -0.2120, 0.0605, 0.2589]];
const YZ = [[0.0028, -0.0061, 0.0032, 0.0000], [-0.0421, 0.0897, -0.0415, 0.0052], [0.1535, -0.2676, 0.0667, 0.2669]];
const XYZ_TO_REC709 = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]];

const perez = (c, theta, gamma) => (1 + c[0] * Math.exp(c[1] / Math.max(0.01, Math.cos(theta)))) * (1 + c[2] * Math.exp(c[3] * gamma) + c[4] * Math.cos(gamma) ** 2);
const vnorm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Relative optical mass (Kasten, as the paper's A.1 gives it), the sun at zenith angle θs (radians). */
export function opticalMass(thetaS) {
  const deg = (thetaS * 180) / Math.PI;
  return 1 / (Math.cos(thetaS) + 0.15 * Math.pow(Math.max(1e-3, 93.885 - deg), -1.253));
}
/** Direct sunlight's transmittance at 650, 550, 450 nm: Rayleigh e^(−0.008735 λ^−4.08 m) × Ångström e^(−β λ^−α m) (λ in µm). */
export function sunTransmittance(cosSun, turbidity) {
  const m = opticalMass(Math.acos(Math.min(1, Math.max(-1, cosSun)))), beta = 0.04608 * turbidity - 0.04586, alpha = 1.3;
  return [0.65, 0.55, 0.45].map((l) => Math.exp(-0.008735 * Math.pow(l, -4.08) * m) * Math.exp(-beta * Math.pow(l, -alpha) * m));
}

/** Preetham's sky for a sun direction (toward the sun) and turbidity (2 = very clear … 10 = hazy). */
export function preetham(sunDir, up, turbidity = 3) {
  const T = Math.min(10, Math.max(1.7, turbidity)), s = vnorm(sunDir), u = vnorm(up);
  const thetaS = Math.acos(Math.min(1, Math.max(0, dot(s, u))));   // the sky model wants the sun at or above the horizon
  const co = (tab) => tab.map(([a, b]) => a * T + b);
  const cY = co(PERZ.Y), cx = co(PERZ.x), cy = co(PERZ.y);
  const chi = (4 / 9 - T / 120) * (Math.PI - 2 * thetaS);
  const Yz = Math.max(0, (4.0453 * T - 4.9710) * Math.tan(chi) - 0.2155 * T + 2.4192);
  const ts = [thetaS ** 3, thetaS ** 2, thetaS, 1], tv = [T * T, T, 1];
  const mat = (M) => tv.reduce((acc, t, r) => acc + t * M[r].reduce((a, m, k) => a + m * ts[k], 0), 0);
  const xz = mat(XZ), yz = mat(YZ);
  const nY = perez(cY, 0, thetaS), nx = perez(cx, 0, thetaS), ny = perez(cy, 0, thetaS);
  return {
    zenithY: Yz, turbidity: T, thetaS,
    radiance(dir) {
      const d = vnorm(dir), cz = dot(d, u);
      const theta = Math.acos(Math.min(1, Math.max(0, cz)));   // below the horizon: the horizon's colour (the ground covers it)
      const gamma = Math.acos(Math.min(1, Math.max(-1, dot(d, s))));
      const Y = (Yz * perez(cY, theta, gamma)) / nY, x = (xz * perez(cx, theta, gamma)) / nx, y = (yz * perez(cy, theta, gamma)) / ny;
      const X = (x / Math.max(1e-6, y)) * Y, Z = ((1 - x - y) / Math.max(1e-6, y)) * Y;
      return mul3(XYZ_TO_REC709, [X, Y, Z]).map((v) => Math.max(0, v));
    },
  };
}

// ---- equirectangular maps ----
function frame(up, rotation) {
  const u = vnorm(up), ax = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e1 = vnorm([u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]]);
  let e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  if (rotation) {
    const c = Math.cos(rotation), s = Math.sin(rotation);
    const a = [0, 1, 2].map((k) => e1[k] * c + e2[k] * s), b = [0, 1, 2].map((k) => -e1[k] * s + e2[k] * c);
    e1 = a; e2 = b;
  }
  return { u, e1, e2 };
}
export function envDir(i, j, fx, fy, w, h, up, rotation = 0, out = [0, 0, 0]) {
  const F = frame(up, rotation), phi = (2 * Math.PI * (i + fx)) / w, theta = (Math.PI * (j + fy)) / h;
  const st = Math.sin(theta), ct = Math.cos(theta), cp = Math.cos(phi), sp = Math.sin(phi);
  for (let k = 0; k < 3; k++) out[k] = F.e1[k] * cp * st + F.e2[k] * sp * st + F.u[k] * ct;
  return out;
}
/** Direction → continuous pixel coordinates (x in [0, w), y in [0, h)). */
export function envPixel(dir, w, h, up, rotation = 0) {
  const F = frame(up, rotation), d = vnorm(dir);
  const ct = Math.min(1, Math.max(-1, dot(d, F.u))), theta = Math.acos(ct);
  let phi = Math.atan2(dot(d, F.e2), dot(d, F.e1));
  if (phi < 0) phi += 2 * Math.PI;
  return [(phi / (2 * Math.PI)) * w, (theta / Math.PI) * h];
}
export function bakeEnvMap(fn, w, h, up, rotation = 0) {
  const rgb = new Float32Array(w * h * 4), d = [0, 0, 0];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = fn(envDir(i, j, 0.5, 0.5, w, h, up, rotation, d)), o = (j * w + i) * 4;
    rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2]; rgb[o + 3] = 1;
  }
  return { w, h, rgb };
}
/** An HDRI picture (linear Rec.709, as lib/exr reads it: top row = zenith) → a map in AP1, box-filtered down to ≤ maxW wide. */
export function envFromImage(img, maxW = 2048) {
  const k = Math.max(1, Math.ceil(img.width / maxW)), w = Math.max(1, Math.floor(img.width / k)), h = Math.max(1, Math.floor(img.height / k));
  const rgb = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = j * k; y < Math.min(img.height, (j + 1) * k); y++) for (let x = i * k; x < Math.min(img.width, (i + 1) * k); x++) {
      const o = (y * img.width + x) * 4, R = img.data[o], G = img.data[o + 1], B = img.data[o + 2];
      if (Number.isFinite(R) && Number.isFinite(G) && Number.isFinite(B)) { r += Math.max(0, R); g += Math.max(0, G); b += Math.max(0, B); n++; }
    }
    const c = mul3(REC709_TO_AP1, n ? [r / n, g / n, b / n] : [0, 0, 0]), o = (j * w + i) * 4;
    rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2]; rgb[o + 3] = 1;
  }
  return { w, h, rgb };
}

/**
 * A panorama (as lib/exr reads it) laid out as three.js reads an equirectangular environment (row 0 = straight down, column by
 * atan2(z, x)), so the WebGL engine sees each direction as the WebGPU engine does: nearest of a box-filtered copy ≤ maxW wide.
 */
export function equirectForThree(img, w, h, up, rotation = 0, maxW = 1024) {
  const k = Math.max(1, Math.ceil(img.width / maxW)), sw = Math.max(1, Math.floor(img.width / k)), sh = Math.max(1, Math.floor(img.height / k));
  const out = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const el = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const a = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      const [x, y] = envPixel([Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)], sw, sh, up, rotation);
      const sx = Math.min(sw - 1, Math.floor(x)) * k, sy = Math.min(sh - 1, Math.floor(y)) * k;
      let r = 0, g = 0, b = 0, n = 0;
      for (let v = sy; v < Math.min(img.height, sy + k); v++) for (let u = sx; u < Math.min(img.width, sx + k); u++) {
        const o = (v * img.width + u) * 4, R = img.data[o], G = img.data[o + 1], B = img.data[o + 2];
        if (Number.isFinite(R) && Number.isFinite(G) && Number.isFinite(B)) { r += Math.max(0, R); g += Math.max(0, G); b += Math.max(0, B); n++; }
      }
      const o = (j * w + i) * 4;
      out[o] = n ? r / n : 0; out[o + 1] = n ? g / n : 0; out[o + 2] = n ? b / n : 0; out[o + 3] = 1;
    }
  }
  return out;
}

/**
 * A horizon picture (MW.1090): `img` {width, height, data RGBA 8-bit, sRGB, as a canvas gives it} laid over a COPY of `map`, from
 * the horizon (elevation 0, the picture's bottom row) up to `top` degrees (its top row); across, it wraps once around the map, its
 * left edge at map angle `turn` degrees (positive turns toward the same side as the sky picture's Turn; the map's own angle, so a
 * caller with a rotated map passes turn − rotation). Each map dot in the band takes the picture's color averaged over the dot's
 * area (premultiplied by alpha, in linear light, so a wide picture does not shimmer), mixed over the sky by that alpha. Rows below
 * the horizon and above `top` are not touched. A picture with no transparent dot at all fades out over its top degree.
 *
 * Level rule (`level` = null → computed): level = (mean luminance of the sky's dots in the band before the picture is laid, weighted
 * by solid angle) ÷ (the picture's mean linear luminance over the same dots, weighted by their opacity: transparent dots do not
 * count), so an opaque band's mean equals the sky's there; a given number multiplies the picture's own linear values instead.
 * Night and dusk skies are dim, so they darken the band without a special case.
 */
export function horizonBand(map, img, { up = [0, 0, 1], turn = 0, top = 10, level = null } = {}) {
  const { w, h } = map, rgb = new Float32Array(map.rgb), out = { w, h, rgb };
  top = Math.min(90, Math.max(0.5, Number(top) || 10));
  const W = img.width | 0, H = img.height | 0;
  if (!(W > 0 && H > 0) || !img.data || img.data.length < W * H * 4) return out;
  const lin = new Float32Array(256);
  for (let k = 0; k < 256; k++) lin[k] = srgbToLinear(k / 255);
  let anyClear = false;
  for (let o = 3; o < W * H * 4; o += 4) if (img.data[o] < 255) { anyClear = true; break; }
  const dEl = 180 / h, turn01 = ((((turn || 0) % 360) + 360) % 360) / 360;
  const rows = [];
  for (let j = 0; j < h; j++) {
    const el = 90 - (j + 0.5) * dEl;
    if (el <= 0) break;
    if (el - dEl / 2 >= top) continue;
    rows.push([j, el, Math.max(0, el - dEl / 2), Math.min(top, el + dEl / 2)]);
  }
  // pass 1: each band dot's picture color (linear Rec.709, straight) and opacity
  const cells = [];
  let skyL = 0, skyWt = 0, picL = 0, picA = 0;
  for (const [j, el, e0, e1] of rows) {
    const y0 = (1 - e1 / top) * H, y1 = (1 - e0 / top) * H, ya = Math.min(H - 1, Math.floor(y0)), yb = Math.min(H, Math.max(ya + 1, Math.ceil(y1)));
    const fade = anyClear ? 1 : Math.min(1, Math.max(0, (top - el) / Math.min(1, top)));
    const st = Math.sin(Math.PI * (j + 0.5) / h);
    for (let i = 0; i < w; i++) {
      const u0 = (((i / w - turn01) % 1) + 1) % 1, xa = Math.min(W - 1, Math.floor(u0 * W)), xb = Math.max(xa + 1, Math.ceil((u0 + 1 / w) * W - 1e-9));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const o = (y * W + (x % W)) * 4, al = img.data[o + 3] / 255;
        r += lin[img.data[o]] * al; g += lin[img.data[o + 1]] * al; b += lin[img.data[o + 2]] * al; a += al; n++;
      }
      const o = (j * w + i) * 4, cl = a > 0 ? mul3(REC709_TO_AP1, [r / a, g / a, b / a]) : [0, 0, 0], al = (a / n) * fade;
      cells.push([o, cl, al]);
      skyL += lumA(rgb[o], rgb[o + 1], rgb[o + 2]) * st; skyWt += st;
      picL += lumA(cl[0], cl[1], cl[2]) * al * st; picA += al * st;
    }
  }
  const lv = level == null ? (picL > 0 && skyWt > 0 ? (skyL / skyWt) / (picL / picA) : 1) : level;
  for (const [o, cl, al] of cells) for (let k = 0; k < 3; k++) rgb[o + k] = rgb[o + k] * (1 - al) + cl[k] * lv * al;
  return out;
}

const lumA = (r, g, b) => 0.2722 * r + 0.6741 * g + 0.0537 * b;

// ---- MW.1303: fair-weather clouds and a bluer zenith ----
// The clouds are layered value noise read on a flat layer above the viewer, so they bunch and flatten toward the horizon. cover is
// the share of the sky they take (0 … 1), size 0 (small) … 1 (large), seed a whole number, rotation (radians) turns them about up.
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Our own small integer hash of a lattice point → [0, 1). */
function hash2(x, y, seed) {
  let h = (Math.imul(x, 0x2c1b3c6d) ^ Math.imul(y, 0x297a2d39) ^ Math.imul(seed + 0x3f, 0x5bd1e995)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x6a09e667 | 1);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Five layers, each half as strong and twice as fine, turned a little so the lattice does not show. */
function layers(x, y, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let k = 0; k < 5; k++) {
    sum += amp * valueNoise(x, y, seed + k * 101); norm += amp; amp *= 0.55;
    const nx = 1.6 * x - 1.2 * y + 7.3, ny = 1.2 * x + 1.6 * y + 3.1; x = nx; y = ny;
  }
  return sum / norm;
}
const LAYER_EDGE = 0.055;   // half the width of a cloud's soft edge, in noise units
/** The noise at a direction given as (along e1, along e2, height), the height above the horizon. */
const layerAt = (a, b, c, freq, seed) => { const k = freq / (Math.max(0, c) + 0.12); return layers(a * k + 11.7, b * k + 5.3, seed); };
// the noise level that `cover` of the upper hemisphere is above: read from evenly spread directions, kept by (size, seed)
const LEVELS = new Map();
function levels(freq, seed) {
  const key = freq + '|' + seed;
  let v = LEVELS.get(key);
  if (v) return v;
  const N = 6000;
  v = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    const z = (n + 0.5) / N, r = Math.sqrt(1 - z * z), phi = n * 2.399963229728653;   // the golden angle
    v[n] = layerAt(r * Math.cos(phi), r * Math.sin(phi), z, freq, seed);
  }
  v.sort();
  if (LEVELS.size > 32) LEVELS.clear();
  LEVELS.set(key, v);
  return v;
}
function cloudField({ cover, size = 0.5, seed = 1, up, rotation = 0 }) {
  const c = clamp01(cover), sz = clamp01(size ?? 0.5), sd = Math.floor(Number(seed) || 0) | 0;
  const freq = 2.6 * Math.pow(0.26, sz), F = frame(up, rotation);
  let level = 2;
  if (c >= 1) level = -1;
  else if (c > 0) { const v = levels(freq, sd); level = v[Math.min(v.length - 1, Math.floor((1 - c) * v.length))]; }
  const field = (d) => {   // → how much cloud; field.depth then says how far inside it the direction is (0 edge … 1 middle)
    field.depth = 0;
    if (!(c > 0)) return 0;
    const z = dot(d, F.u);
    if (z <= 0) return 0;
    const n = layerAt(dot(d, F.e1), dot(d, F.e2), z, freq, sd);
    field.depth = smooth(level + 0.03, level + 0.3, n);
    return smooth(level - LAYER_EDGE, level + LAYER_EDGE, n);
  };
  return field;
}
export function cloudCover(dir, up, opts = {}) { return cloudField({ ...opts, up })(vnorm(dir)); }

export function withClouds(map, { cover = 0, size = 0.5, seed = 1, up = [0, 0, 1], rotation = 0, sunDir = null } = {}) {
  const c = clamp01(cover);
  if (!(c > 0)) return map;
  const { w, h } = map, src = map.rgb, rgb = new Float32Array(src), u = vnorm(up), s = sunDir ? vnorm(sunDir) : u;
  // the clear sky's middle luminance (half the sky is brighter, by solid angle) sets how bright a cloud is, so dusk and noon
  // need no special case and the bright ring around the sun does not turn every cloud into a lamp
  const lums = [];
  for (let j = 0; j < h / 2; j++) {
    const st = Math.sin((Math.PI * (j + 0.5)) / h), n = Math.max(1, Math.round(32 * st));
    for (let k = 0; k < n; k++) { const o = (j * w + Math.floor(((k + 0.5) * w) / n)) * 4; if (j % Math.max(1, h >> 7) === 0) lums.push(lumA(src[o], src[o + 1], src[o + 2])); }
  }
  lums.sort((a, b) => a - b);
  let sum = 0, wt = 0;
  for (let j = 0; j < h / 2; j++) {
    const st = Math.sin((Math.PI * (j + 0.5)) / h);
    for (let i = 0; i < w; i += 8) { const o = (j * w + i) * 4; sum += lumA(src[o], src[o + 1], src[o + 2]) * st; wt += st; }
  }
  // (never above about three quarters of the mean: a high sun makes the whole sky even, and clouds must not add light)
  const middle = lums.length ? Math.min(lums[lums.length >> 1], (0.75 * sum) / wt) : 0;
  const field = cloudField({ cover: c, size, seed, up, rotation }), d = [0, 0, 0];
  const F = frame(up, 0), cph = new Float64Array(w), sph = new Float64Array(w);
  for (let i = 0; i < w; i++) { const phi = (2 * Math.PI * (i + 0.5)) / w; cph[i] = Math.cos(phi); sph[i] = Math.sin(phi); }
  for (let j = 0; j < h; j++) {
    const theta = (Math.PI * (j + 0.5)) / h, st = Math.sin(theta), ct = Math.cos(theta);
    if (ct <= 0) break;
    const near = smooth(0, 0.3, ct);   // 0 at the horizon: thinner and paler there
    for (let i = 0; i < w; i++) {
      for (let k = 0; k < 3; k++) d[k] = F.e1[k] * cph[i] * st + F.e2[k] * sph[i] * st + F.u[k] * ct;
      const thick = field(d);
      if (thick <= 0) continue;
      const o = (j * w + i) * 4, toward = Math.max(0, dot(d, s));
      // white at the edges and facing the sun, grayer in the middle (the underside) and under a full sky
      const lit = middle * (2.1 + 0.4 * toward ** 4) * (1 - 0.45 * field.depth * (0.4 + 0.6 * c)) * (1 - 0.3 * c);
      const under = lumA(src[o], src[o + 1], src[o + 2]);
      const alpha = thick * (0.35 + 0.6 * near);
      for (let k = 0; k < 3; k++) {
        const sky = under > 0 ? src[o + k] * (lit / under) : lit;   // the sky's own tint at the cloud's brightness
        const col = lit + (sky - lit) * (0.5 * (1 - near));
        rgb[o + k] = src[o + k] + (col - src[o + k]) * alpha;
      }
    }
  }
  // clouds take light away, whatever the sun's height: hold the whole sky to less than the clear sky's, more so with more cover
  let before = 0, after = 0;
  for (let j = 0; j < h / 2; j++) {
    const st = Math.sin((Math.PI * (j + 0.5)) / h);
    for (let i = 0; i < w; i++) { const o = (j * w + i) * 4; before += lumA(src[o], src[o + 1], src[o + 2]) * st; after += lumA(rgb[o], rgb[o + 1], rgb[o + 2]) * st; }
  }
  const hold = after > 0 ? Math.min(1, ((1 - 0.2 * c) * before) / after) : 1;
  if (hold < 1) for (let o = 0; o < (w * h * 4) / 2; o += 4) { rgb[o] *= hold; rgb[o + 1] *= hold; rgb[o + 2] *= hold; }
  return { w, h, rgb };
}

/** amount 0 … 1: red and green drop with height above the horizon (from a tenth of the way up), then the luminance is put back. */
export function bluer(map, { amount = 0, up = [0, 0, 1] } = {}) {
  const a = clamp01(amount);
  if (!(a > 0)) return map;
  const { w, h } = map, rgb = new Float32Array(map.rgb);
  void up;   // the map's rows are already heights above the horizon (row 0 = up)
  for (let j = 0; j < h; j++) {
    const elev = 90 - (180 * (j + 0.5)) / h, s = smooth(9, 50, elev) * a;
    if (!(s > 0)) continue;
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4, r = rgb[o] * (1 - 0.6 * s), g = rgb[o + 1] * (1 - 0.28 * s), b = rgb[o + 2];
      const before = lumA(rgb[o], rgb[o + 1], rgb[o + 2]), after = lumA(r, g, b), k = after > 0 ? before / after : 1;
      rgb[o] = r * k; rgb[o + 1] = g * k; rgb[o + 2] = b * k;
    }
  }
  return { w, h, rgb };
}

/** The direct sun behind clouds: less for more cover, less again when a cloud stands before it (read over a few degrees). */
export function sunThroughClouds(sunDir, { cover = 0, size = 0.5, seed = 1, up = [0, 0, 1], rotation = 0 } = {}) {
  const c = clamp01(cover);
  if (!(c > 0)) return 1;
  const s = vnorm(sunDir), F = frame(s, 0), field = cloudField({ cover: c, size, seed, up, rotation });
  let here = field(s), n = 1;
  for (const r of [0.025, 0.05]) for (let k = 0; k < 8; k++, n++) {
    const p = (2 * Math.PI * k) / 8;
    here += field(vnorm([0, 1, 2].map((x) => F.u[x] + (F.e1[x] * Math.cos(p) + F.e2[x] * Math.sin(p)) * r)));
  }
  return Math.max(0.05, (1 - 0.88 * c * c) * (1 - 0.4 * (here / n)));
}
/** CDFs for importance sampling: a pixel's weight = luminance × sin θ (its solid angle); rows by the marginal, then a column. */
export function envTables(map) {
  const { w, h, rgb } = map, marginal = new Float32Array(h + 1), conditional = new Float32Array(h * (w + 1));
  let total = 0;
  for (let j = 0; j < h; j++) {
    const st = Math.sin((Math.PI * (j + 0.5)) / h);
    let row = 0;
    conditional[j * (w + 1)] = 0;
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4;
      row += Math.max(1e-12, lumA(rgb[o], rgb[o + 1], rgb[o + 2])) * st;
      conditional[j * (w + 1) + i + 1] = row;
    }
    for (let i = 1; i <= w; i++) conditional[j * (w + 1) + i] /= row;
    total += row;
    marginal[j + 1] = total;
  }
  for (let j = 1; j <= h; j++) marginal[j] /= total;
  return { marginal, conditional, total };
}
/** The first index i in [0, n) with cdf[i + 1] > u (cdf has n + 1 entries, 0 … 1). */
function findCdf(cdf, off, n, u) {
  let lo = 0, hi = n - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[off + mid + 1] > u) hi = mid; else lo = mid + 1; }
  return lo;
}
export function sampleEnv(map, T, u, v, up, rotation, out) {
  const { w, h } = map;
  const j = findCdf(T.marginal, 0, h, u), pj = T.marginal[j + 1] - T.marginal[j];
  const fy = pj > 0 ? (u - T.marginal[j]) / pj : 0.5;
  const o = j * (w + 1), i = findCdf(T.conditional, o, w, v), pi = T.conditional[o + i + 1] - T.conditional[o + i];
  const fx = pi > 0 ? (v - T.conditional[o + i]) / pi : 0.5;
  envDir(i, j, fx, fy, w, h, up, rotation, out);
  const st = Math.sin((Math.PI * (j + fy)) / h);
  return st > 0 ? (pj * pi * w * h) / (2 * Math.PI * Math.PI * st) : 0;
}
export function envPdf(map, T, dir, up, rotation) {
  const { w, h } = map, [x, y] = envPixel(dir, w, h, up, rotation);
  const i = Math.min(w - 1, Math.max(0, Math.floor(x))), j = Math.min(h - 1, Math.max(0, Math.floor(y)));
  const pj = T.marginal[j + 1] - T.marginal[j], o = j * (w + 1), pi = T.conditional[o + i + 1] - T.conditional[o + i];
  const st = Math.sin((Math.PI * y) / h);
  return st > 0 ? (pj * pi * w * h) / (2 * Math.PI * Math.PI * st) : 0;
}
/** Nearest-pixel lookup: the same pixel the sampling tables describe (so the pdf and the radiance agree). */
export function lookupEnv(map, dir, up, rotation, out = [0, 0, 0]) {
  const { w, h, rgb } = map, [x, y] = envPixel(dir, w, h, up, rotation);
  const i = Math.min(w - 1, Math.max(0, Math.floor(x))), j = Math.min(h - 1, Math.max(0, Math.floor(y))), o = (j * w + i) * 4;
  out[0] = rgb[o]; out[1] = rgb[o + 1]; out[2] = rgb[o + 2];
  return out;
}
