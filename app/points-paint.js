/* SPDX-License-Identifier: Apache-2.0 */
/**
 * points-paint.js — the survey points of the plan as crosses (0.10 PERF.32, moved here for PERF.81). DOM-free: the plan
 * (view.js) calls it on the page when the points are few or no worker can draw, and points-paint-worker.js calls the SAME
 * function on its own canvas, so the crosses look the same wherever they were drawn.
 *
 *   strokeCrosses(ctx, pts, v)   ctx in CSS px (already scaled by the device pixel ratio)
 *     pts = { n, x: Float64Array, y: Float64Array }   world coordinates
 *     v   = { zoom, cx, cy, w, h, color }             the plan's view (PlanView fields) and the stroke colour
 */

/** How many crosses past which they are a texture: one cross per 4 px cell, only on the screen. */
export const THIN_FROM = 20000;

export function strokeCrosses(ctx, pp, v) {
  if (!pp.n) return;
  const z = v.zoom, w = v.w, h = v.h, hw = w / 2, hh = h / 2, cx = v.cx, cy = v.cy;
  const m = 40 / z;
  const lox = cx - hw / z - m, hix = cx + hw / z + m, loy = cy - hh / z - m, hiy = cy + hh / z + m;
  ctx.strokeStyle = v.color; ctx.lineWidth = 1.2;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';   // as the plan's linework sets them before the points (the worker's canvas starts with butt ends)
  ctx.beginPath();
  const k = pp.n > 5000 && z < 0.5 ? 1.5 : 2.5;
  let nIn = 0;
  for (let i = 0; i < pp.n; i++) { const x = pp.x[i], y = pp.y[i]; if (x >= lox && x <= hix && y >= loy && y <= hiy) nIn++; }
  // past THIN_FROM points in view they are a texture, not crosses: one cross per 4 px cell, only on the screen (a cross is 5 px wide)
  const thin = nIn > THIN_FROM, cw = Math.ceil(w / 4) + 6, seen = thin ? new Uint8Array(cw * (Math.ceil(h / 4) + 6)) : null;
  for (let i = 0; i < pp.n; i++) {
    const x = pp.x[i], y = pp.y[i];
    if (x < lox || x > hix || y < loy || y > hiy) continue;
    const sx = (x - cx) * z + hw, sy = hh - (y - cy) * z;
    if (thin) { if (sx < -10 || sy < -10 || sx > w + 10 || sy > h + 10) continue; const c = ((sy + 10) >> 2) * cw + ((sx + 10) >> 2); if (seen[c]) continue; seen[c] = 1; }
    ctx.moveTo(sx - k, sy - k); ctx.lineTo(sx + k, sy + k); ctx.moveTo(sx - k, sy + k); ctx.lineTo(sx + k, sy - k);
  }
  ctx.stroke();
}
