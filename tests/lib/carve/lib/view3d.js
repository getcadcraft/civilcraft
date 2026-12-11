/* SPDX-License-Identifier: Apache-2.0 */
/**
 * view3d.js — lib/carve: a carved block (the height field of sim.js) as a lit surface you can turn. DOM-free, no library.
 *   viewQuads(S, { yaw, pitch, zoom, width, height, step, exag }) → { quads, step, exag, cols, rows }
 *     quads: [{ p: [x0,y0,x1,y1,x2,y2,x3,y3] (pixels), c: [r,g,b], d: depth }] sorted far → near, to be filled in order (painter's method).
 *   stepFor(S, maxCells) → the sampling step (in cells) that keeps the drawing to about maxCells quads.
 *   exagFor(S, depth) → how much the depth is stretched so a groove can be seen (1 = true scale).
 * yaw turns about the vertical axis, pitch tips the block towards the viewer (0 = from the side, π/2 = from above). z = 0 the top, below it negative.
 */
export const VIEW_DEFAULTS = { yaw: -0.6, pitch: 0.9, zoom: 1 };
export function stepFor(S, maxCells = 9000) { return Math.max(1, Math.ceil(Math.sqrt((S.w * S.h) / maxCells))); }
export function exagFor(S, depth) {
  const size = Math.max(S.w, S.h) * S.res;
  return Math.min(6, Math.max(1, (0.12 * size) / Math.max(depth || 1, 0.1)));
}
const clampPitch = (p) => Math.min(Math.PI / 2, Math.max(0.1, p));
export function clampView(v) {
  return { yaw: Number.isFinite(v.yaw) ? v.yaw : VIEW_DEFAULTS.yaw, pitch: clampPitch(Number.isFinite(v.pitch) ? v.pitch : VIEW_DEFAULTS.pitch), zoom: Math.min(8, Math.max(0.3, Number.isFinite(v.zoom) ? v.zoom : 1)) };
}
export function viewQuads(S, o = {}) {
  const { yaw, pitch, zoom } = clampView(o);
  const width = o.width || 480, height = o.height || 360;
  const step = Math.max(1, Math.round(o.step || stepFor(S)));
  const exag = o.exag || 1;
  const cols = Math.floor((S.w - 1) / step), rows = Math.floor((S.h - 1) / step);
  const out = { quads: [], step, exag, cols, rows };
  if (cols < 1 || rows < 1) return out;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const W = S.w * S.res, H = S.h * S.res, R = Math.hypot(W, H) / 2, scale = (zoom * Math.min(width, height) * 0.46) / R;
  const proj = (i, j, z) => {
    const x = i * S.res - W / 2, y = j * S.res - H / 2, zz = z * exag;
    const rx = x * cy - y * sy, ry = x * sy + y * cy;      // turned about the vertical (z) axis
    return [width / 2 + rx * scale, height / 2 - (ry * sp + zz * cp) * scale, ry * cp - zz * sp];   // [screen x, screen y, depth towards the viewer]
  };
  const Z = (i, j) => S.z[Math.min(S.h - 1, j) * S.w + Math.min(S.w - 1, i)];
  const L = (() => { const a = [-0.4, 0.5, 0.8], n = Math.hypot(...a); return a.map((v) => v / n); })();   // the light, from the upper left
  const items = [];
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    const i = a * step, j = b * step, i1 = i + step, j1 = j + step;
    const z00 = Z(i, j), z10 = Z(i1, j), z11 = Z(i1, j1), z01 = Z(i, j1);
    const dzx = ((z10 + z11) - (z00 + z01)) / (2 * step * S.res), dzy = ((z01 + z11) - (z00 + z10)) / (2 * step * S.res);
    const nl = Math.hypot(dzx * exag, dzy * exag, 1), n = [-dzx * exag / nl, -dzy * exag / nl, 1 / nl];
    const lit = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    const zm = (z00 + z10 + z11 + z01) / 4, deep = Math.min(1, -zm / Math.max(1e-6, o.depth || 1));
    const k = 0.35 + 0.65 * lit, base = [226 - 70 * deep, 190 - 80 * deep, 140 - 70 * deep];
    const p0 = proj(i, j, z00), p1 = proj(i1, j, z10), p2 = proj(i1, j1, z11), p3 = proj(i, j1, z01);
    items.push({ p: [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]], c: base.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))), d: (p0[2] + p1[2] + p2[2] + p3[2]) / 4 });
  }
  items.sort((u, v) => u.d - v.d);   // far first
  out.quads = items;
  return out;
}
/** Paint the quads on a 2D context (the page's canvas). */
export function paintQuads(ctx, view, width, height) {
  ctx.clearRect(0, 0, width, height);
  for (const q of view.quads) {
    ctx.fillStyle = 'rgb(' + q.c[0] + ',' + q.c[1] + ',' + q.c[2] + ')'; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(q.p[0], q.p[1]); ctx.lineTo(q.p[2], q.p[3]); ctx.lineTo(q.p[4], q.p[5]); ctx.lineTo(q.p[6], q.p[7]); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
