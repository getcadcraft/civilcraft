/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scan-dots.js — a point-cloud scan in a rendered picture (MW.1190). DOM-free. The scan's points become one small triangle each,
 * turned to face the eye of the picture, wearing one matte look whose picture is a colour cube; the fast render and the path
 * tracer take them as any other mesh (position, normal and uv, so the tracer's layouts stay the same).
 *
 *   scan = { id, positions: Float32Array (scan units, 3 a point), colors: Uint8Array (3 a point, 0 … 255) | null,
 *            matrix: number[16] column-major (scan units → model metres), spacing: mm (the scan's own, as drawn), count: points in the file }
 *   DOT_LOOK                    the look key of the dots ('img:scandots'), its picture is scene.images[DOT_IMAGE]
 *   paletteBytes() → Uint8Array 512 × 512 × 4, rows bottom-up (what packScene takes for an img: look)
 *   colorUV(r, g, b, out?) → [u, v]    where that colour sits in the picture (6 bits a channel: 64³ = 262,144 = 512²; the colour is
 *                                      reduced to the nearest of them, at most 4 of 255 off)
 *   autoSize(spacingMm) → metres       the dot size that just closes the gaps (2.6 x the spacing across: measured in the reference tracer)
 *   clipScan(scan, planes) → scan      the points with n·p ≤ d in the model (render-core's clip planes); a scan is never changed
 *   thinScans(scans, limit) → scans    every scan thinned evenly, the sum kept at or under limit
 *   dotGeometry(scan, { size (metres, 0 = automatic), eye: [x, y, z] }) → { position, normal, uv, count }
 */

export const DOT_IMAGE = 'scandots';
export const DOT_LOOK = 'img:' + DOT_IMAGE;
export const DOT_LIMIT = 2000000;
const N = 512;
const GRAY = 160;

const expand = (v) => (v << 2) | (v >> 4);
const six = (c) => Math.min(63, (c + 2) >> 2);

/** The colour cube as a 512 × 512 picture, rows bottom-up: texel (x, row) holds colour index row*512 + x = r + 64 g + 4096 b. */
export function paletteBytes() {
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    px[i * 4] = expand(i & 63); px[i * 4 + 1] = expand((i >> 6) & 63); px[i * 4 + 2] = expand((i >> 12) & 63); px[i * 4 + 3] = 255;
  }
  return px;
}

/** [u, v] of the texel centre for a colour (v counted from the bottom row, as three.js reads a picture). */
export function colorUV(r, g, b, out = [0, 0]) {
  const i = six(r) + 64 * six(g) + 4096 * six(b);
  out[0] = ((i & 511) + 0.5) / N; out[1] = ((i >> 9) + 0.5) / N;
  return out;
}

export function autoSize(spacingMm) {
  const s = Math.max(spacingMm, 0.1) / 1000;
  return 2.6 * s;   // measured: a triangle of about twice a cell's area leaves no gap on a grid (one cell's area leaves 40 % open); circumradius 1.3 s
}

/** The scan's points inside the model's section planes. */
export function clipScan(scan, planes) {
  if (!planes || !planes.length) return scan;
  const m = scan.matrix, P = scan.positions, n = P.length / 3, keep = new Uint8Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    let ok = 1;
    for (const p of planes) if (p.n[0] * wx + p.n[1] * wy + p.n[2] * wz > p.d + 1e-9) { ok = 0; break; }
    keep[i] = ok; k += ok;
  }
  if (k === n) return scan;
  const positions = new Float32Array(3 * k), colors = scan.colors ? new Uint8Array(3 * k) : null;
  for (let i = 0, j = 0; i < n; i++) {
    if (!keep[i]) continue;
    positions.set(P.subarray(3 * i, 3 * i + 3), 3 * j);
    if (colors) colors.set(scan.colors.subarray(3 * i, 3 * i + 3), 3 * j);
    j++;
  }
  return { ...scan, positions, colors };
}

/** Evenly thinned: points i = floor(j * n / keep). */
function thinOne(scan, keep) {
  const n = scan.positions.length / 3;
  if (keep >= n) return scan;
  const positions = new Float32Array(3 * keep), colors = scan.colors ? new Uint8Array(3 * keep) : null;
  for (let j = 0; j < keep; j++) {
    const i = Math.floor((j * n) / keep);
    positions.set(scan.positions.subarray(3 * i, 3 * i + 3), 3 * j);
    if (colors) colors.set(scan.colors.subarray(3 * i, 3 * i + 3), 3 * j);
  }
  return { ...scan, positions, colors, spacing: scan.spacing * Math.sqrt(n / keep) };   // fewer points, wider gaps
}
export function thinScans(scans, limit = DOT_LIMIT) {
  const total = scans.reduce((a, s) => a + s.positions.length / 3, 0);
  if (total <= limit) return scans;
  return scans.map((s) => thinOne(s, Math.max(1, Math.floor(((s.positions.length / 3) * limit) / total))));
}

/** One small triangle a point, turned to the eye. */
export function dotGeometry(scan, { size = 0, eye }) {
  const P = scan.positions, n = P.length / 3, m = scan.matrix;
  const R = (size > 0 ? size : autoSize(scan.spacing)) / 2;   // circumradius
  const position = new Float32Array(9 * n), normal = new Float32Array(9 * n), uv = new Float32Array(6 * n);
  const c = [0, 0], cos = [Math.cos(0), Math.cos((2 * Math.PI) / 3), Math.cos((4 * Math.PI) / 3)], sin = [Math.sin(0), Math.sin((2 * Math.PI) / 3), Math.sin((4 * Math.PI) / 3)];
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    let dx = eye[0] - wx, dy = eye[1] - wy, dz = eye[2] - wz;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    // u = d × (0, 0, 1) (or × (1, 0, 0) when d is vertical), v = d × u
    let ux = dy, uy = -dx, uz = 0;
    let ul = Math.hypot(ux, uy);
    if (ul < 1e-6) { ux = 0; uy = dz; uz = -dy; ul = Math.hypot(uy, uz) || 1; }
    ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    for (let q = 0; q < 3; q++) {
      const a = R * cos[q], b = R * sin[q], o = 9 * i + 3 * q;
      position[o] = wx + ux * a + vx * b; position[o + 1] = wy + uy * a + vy * b; position[o + 2] = wz + uz * a + vz * b;
      normal[o] = dx; normal[o + 1] = dy; normal[o + 2] = dz;
    }
    if (scan.colors) colorUV(scan.colors[3 * i], scan.colors[3 * i + 1], scan.colors[3 * i + 2], c); else colorUV(GRAY, GRAY, GRAY, c);
    for (let q = 0; q < 3; q++) { uv[6 * i + 2 * q] = c[0]; uv[6 * i + 2 * q + 1] = c[1]; }
  }
  return { position, normal, uv, count: n };
}
