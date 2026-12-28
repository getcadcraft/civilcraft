/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fill-raster.js — the plan's fill for a very large list of pieces ({ color, loop }), so pan and zoom stay smooth: zoomed out, one
 * picture of the whole fill (made once per list) is drawn scaled; zoomed in past its detail, only the pieces in view are filled.
 *
 *   paintLargeFill(ctx, view, list, alpha)   ctx = the plan's base canvas; view = PlanView (zoom, dpr, toScreen, toWorld, w, h,
 *                                            worldTransform, origin). The list must not change once drawn (the sources cache it).
 */

export const LARGE_FILL = 40000;   // pieces: below this the plan fills them directly
const SIDE = 4096;                 // the picture's long side in pixels
const made = new WeakMap();

function pathsOf(pieces, ox, oy) {
  const by = new Map();
  for (const b of pieces) {
    let p = by.get(b.color);
    if (!p) by.set(b.color, (p = new Path2D()));
    const L = b.loop;
    p.moveTo(L[0] - ox, L[1] - oy);
    for (let i = 2; i < L.length; i += 2) p.lineTo(L[i] - ox, L[i + 1] - oy);
  }
  return by;
}

function picture(list) {
  let m = made.get(list);
  if (m) return m;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { loop: L } of list) for (let i = 0; i < L.length; i += 2) {
    if (L[i] < minX) minX = L[i];
    if (L[i] > maxX) maxX = L[i];
    if (L[i + 1] < minY) minY = L[i + 1];
    if (L[i + 1] > maxY) maxY = L[i + 1];
  }
  const w = Math.max(maxX - minX, 1e-9), h = Math.max(maxY - minY, 1e-9), k = SIDE / Math.max(w, h);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w * k)); cv.height = Math.max(1, Math.ceil(h * k));
  const g = cv.getContext('2d');
  g.setTransform(k, 0, 0, -k, 0, h * k);
  for (const [color, p] of pathsOf(list, minX, minY)) { g.fillStyle = color; g.fill(p); }
  m = { cv, k, minX, maxY };
  made.set(list, m);
  return m;
}

export function paintLargeFill(ctx, view, list, alpha) {
  const m = picture(list), scale = view.zoom * view.dpr;
  ctx.globalAlpha = alpha;
  if (scale <= m.k * 1.25) {
    const s = view.toScreen(m.minX, m.maxY), f = scale / m.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(m.cv, s.x * view.dpr, s.y * view.dpr, m.cv.width * f, m.cv.height * f);
  } else {
    const a = view.toWorld(0, view.h), b = view.toWorld(view.w, 0);
    const seen = list.filter(({ loop: L }) => {
      let left = true, right = true, below = true, above = true;
      for (let i = 0; i < L.length; i += 2) {
        if (L[i] >= a.x) left = false;
        if (L[i] <= b.x) right = false;
        if (L[i + 1] >= a.y) below = false;
        if (L[i + 1] <= b.y) above = false;
      }
      return !(left || right || below || above);
    });
    view.worldTransform(ctx);
    for (const [color, p] of pathsOf(seen, view.origin.x, view.origin.y)) { ctx.fillStyle = color; ctx.fill(p); }
  }
  ctx.globalAlpha = 1;
}
