/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view3d.js (0.12 CL.4) — a small software renderer for board3d scenes: orthographic camera turned by yaw and pitch, a z-buffer, flat shading from two lights, 2x2 supersampling
 * for smooth edges. DOM-free: it fills an RGBA byte array, which the panel puts on a canvas (and the canvas gives the PNG). Nothing is sent anywhere, no WebGL needed, so it
 * works the same in every browser and in Node.
 *
 * Why not the apps' own viewers: PartCraft's and BimCraft's views are WebGL scenes tied to their documents and to a host page; the Board design add-on is one panel in a 2-D
 * app, with no scene to hand them. The board is a few thousand triangles, which a scanline rasteriser draws in a few tens of milliseconds. The mesh helpers (triangulation,
 * prisms, closed-mesh volume) ARE reused, from enclosure.js, through board3d.js.
 *
 * Camera: yaw turns the board about the vertical axis, pitch tips it from looking straight down (0) to looking from the side (π/2) and on to the underside (π).
 * The scene is scaled to fit the view; zoom 1 shows the whole board.
 */
const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c)); const v = m ? parseInt(m[1], 16) : 0x888888; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

/** The rotation of a view as a 3x3 row matrix: world (x, y, z up) → camera (x right, y up on the screen, z toward the viewer). */
export function viewMatrix(yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // first about z by yaw, then tip about x by pitch (0 = camera above, looking down; the camera moves toward the front edge, so z points up on the screen)
  return [[cy, -sy, 0], [sy * cp, cy * cp, sp], [-sy * sp, -cy * sp, cp]];
}
const mul = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];

/**
 * renderScene(scene, { width, height, yaw, pitch, zoom, bg, ss }) → { width, height, data: Uint8ClampedArray (RGBA), triangles, ms }.
 * scene = { meshes } from board3d(). bg = '#rrggbb' or null (transparent). ss = samples per side (2).
 */
export function renderScene(scene, o = {}) {
  const t0 = Date.now(), W = Math.max(16, o.width | 0 || 640), H = Math.max(16, o.height | 0 || 440), ss = Math.max(1, Math.min(3, o.ss | 0 || 2)), w = W * ss, h = H * ss;
  const M = viewMatrix(o.yaw ?? 0.6, o.pitch ?? 0.9), zoom = o.zoom > 0 ? o.zoom : 1, bg = o.bg === undefined ? '#e9edf2' : o.bg;
  const pan = o.pan || [0, 0];
  // fit: the bounding sphere of every mesh
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const m of scene.meshes) for (let i = 0; i < m.positions.length; i += 3) { const p = m.positions; if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; if (p[i + 2] < z0) z0 = p[i + 2]; if (p[i + 2] > z1) z1 = p[i + 2]; }
  if (!(x1 >= x0)) return { width: W, height: H, data: new Uint8ClampedArray(W * H * 4), triangles: 0, ms: 0 };
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], R = Math.max(1e-6, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
  // project the 8 corners of the bounding box to size the view from what is really visible (a board seen edge-on fills the view)
  let ex0 = Infinity, ey0 = Infinity, ex1 = -Infinity, ey1 = -Infinity;
  for (const X of [x0, x1]) for (const Y of [y0, y1]) for (const Z of [z0, z1]) { const q = mul(M, [X - c[0], Y - c[1], Z - c[2]]); ex0 = Math.min(ex0, q[0]); ex1 = Math.max(ex1, q[0]); ey0 = Math.min(ey0, q[1]); ey1 = Math.max(ey1, q[1]); }
  const margin = 0.9, scale = (Math.min(w / Math.max(1e-6, ex1 - ex0), h / Math.max(1e-6, ey1 - ey0)) * margin) * zoom, mx = (ex0 + ex1) / 2, my = (ey0 + ey1) / 2;
  const px = (q) => w / 2 + (q[0] - mx) * scale + pan[0] * ss, py = (q) => h / 2 - (q[1] - my) * scale + pan[1] * ss;
  const img = new Float32Array(w * h * 3), depth = new Float32Array(w * h).fill(-Infinity), covered = new Uint8Array(w * h);
  // lights (in camera space): a key light from the upper left front and a soft fill; plus ambient
  const L1 = [-0.45, 0.6, 0.66], L2 = [0.6, -0.2, 0.77], n1 = Math.hypot(...L1), n2 = Math.hypot(...L2);
  for (let k = 0; k < 3; k++) { L1[k] /= n1; L2[k] /= n2; }
  let tris = 0;
  for (const m of scene.meshes) {
    const col = hex(m.color), P = m.positions, V = new Float64Array(P.length);
    for (let i = 0; i < P.length; i += 3) { const q = mul(M, [P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2]]); V[i] = px(q); V[i + 1] = py(q); V[i + 2] = q[2]; }
    const I = m.indices;
    for (let f = 0; f < I.length; f += 3) {
      const a = 3 * I[f], b = 3 * I[f + 1], d = 3 * I[f + 2];
      // normal in camera space from the camera-space triangle (screen y is flipped, depth is z): flat shading, two-sided
      const ux = (V[b] - V[a]) / scale, uy = -(V[b + 1] - V[a + 1]) / scale, uz = V[b + 2] - V[a + 2], vx = (V[d] - V[a]) / scale, vy = -(V[d + 1] - V[a + 1]) / scale, vz = V[d + 2] - V[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz); if (nl < 1e-12) continue; nx /= nl; ny /= nl; nz /= nl;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const sh = Math.min(1.15, 0.38 + 0.62 * Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]) + 0.22 * Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]));
      const r = col[0] * sh, g = col[1] * sh, bl = col[2] * sh; tris++;
      // scanline fill of the triangle (a, b, d) with the depth plane z = z0 + gx·x + gy·y
      const ax = V[a], ay = V[a + 1], bx = V[b], by = V[b + 1], dx = V[d], dy = V[d + 1];
      const den = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay); if (Math.abs(den) < 1e-12) continue;
      const gx = ((V[b + 2] - V[a + 2]) * (dy - ay) - (V[d + 2] - V[a + 2]) * (by - ay)) / den, gy = ((V[d + 2] - V[a + 2]) * (bx - ax) - (V[b + 2] - V[a + 2]) * (dx - ax)) / den;
      const ymin = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5)), ymax = Math.min(h - 1, Math.floor(Math.max(ay, by, dy) - 0.5));
      for (let y = ymin; y <= ymax; y++) {
        const yc = y + 0.5; let xl = Infinity, xr = -Infinity;
        const edge = (p, q, r2, s) => { if ((p <= yc && r2 > yc) || (r2 <= yc && p > yc)) { const tt = (yc - p) / (r2 - p), xx = q + tt * (s - q); if (xx < xl) xl = xx; if (xx > xr) xr = xx; } };
        edge(ay, ax, by, bx); edge(by, bx, dy, dx); edge(dy, dx, ay, ax);
        if (xr < xl) continue;
        const xs = Math.max(0, Math.ceil(xl - 0.5)), xe = Math.min(w - 1, Math.floor(xr - 0.5));
        for (let x = xs; x <= xe; x++) {
          const z = V[a + 2] + gx * (x + 0.5 - ax) + gy * (yc - ay), o2 = y * w + x;
          if (z > depth[o2] - 1e-9 && (z > depth[o2] + 1e-9 || !covered[o2] || m.kind === 'silk')) { depth[o2] = z; covered[o2] = 1; img[3 * o2] = r; img[3 * o2 + 1] = g; img[3 * o2 + 2] = bl; }
        }
      }
    }
  }
  // resolve the supersamples
  const out = new Uint8ClampedArray(W * H * 4), B = bg ? hex(bg) : [0, 0, 0], n = ss * ss;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, cv = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const o2 = (y * ss + j) * w + x * ss + i; if (covered[o2]) { r += img[3 * o2]; g += img[3 * o2 + 1]; b += img[3 * o2 + 2]; cv++; } else if (bg) { r += B[0]; g += B[1]; b += B[2]; } }
    const o3 = 4 * (y * W + x), tot = bg ? n : Math.max(1, cv);
    out[o3] = r / tot; out[o3 + 1] = g / tot; out[o3 + 2] = b / tot; out[o3 + 3] = bg ? 255 : Math.round((255 * cv) / n);
  }
  return { width: W, height: H, data: out, triangles: tris, ms: Date.now() - t0 };
}

/** The standard views: name → { yaw, pitch }. */
export const VIEWS = { angle: { yaw: 0.6, pitch: 0.95 }, top: { yaw: 0, pitch: 0 }, bottom: { yaw: 0, pitch: Math.PI }, front: { yaw: 0, pitch: Math.PI / 2 - 0.12 } };
