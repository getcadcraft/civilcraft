/* SPDX-License-Identifier: Apache-2.0 */
/**
 * points-paint-worker.js — draws the plan's survey points on a canvas of its own, off the page's thread (PERF.81 step 2-3,
 * s-2887). Started by points-painter.js; never imported by a page. Where the computer draws canvases without the graphics
 * card (many Linux desktops), stroking several hundred thousand crosses took ~330 ms of the page's time on every repaint
 * (survey-500k, measured 2026-12-14); here it takes the same time without holding the pointer, panning or typing.
 *
 * Messages in:
 *   { type: 'points', id, n, x, y }                        the points (Float64Arrays, moved here); replaces the last set
 *   { type: 'paint', seq, id, w, h, dpr, zoom, cx, cy, color }   draw them for that view
 * Messages out:
 *   { type: 'ready', ok }                                  ok false: no 2D canvas in a worker here (the page draws them itself)
 *   { type: 'painted', seq, id, view, bitmap }             an ImageBitmap of w*dpr x h*dpr device pixels (moved)
 */
import { strokeCrosses } from './points-paint.js';

let pts = null, canvas = null, ctx = null;
try {
  canvas = new OffscreenCanvas(1, 1);
  ctx = canvas.getContext('2d');
} catch { ctx = null; }
self.postMessage({ type: 'ready', ok: !!(ctx && typeof canvas.transferToImageBitmap === 'function') });

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'points') { pts = { id: m.id, n: m.n, x: m.x, y: m.y }; return; }
  if (m.type !== 'paint' || !ctx || !pts || pts.id !== m.id) return;
  const W = Math.max(1, Math.round(m.w * m.dpr)), H = Math.max(1, Math.round(m.h * m.dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
  strokeCrosses(ctx, pts, m);
  const bitmap = canvas.transferToImageBitmap();
  self.postMessage({ type: 'painted', seq: m.seq, id: m.id, view: { w: m.w, h: m.h, dpr: m.dpr, zoom: m.zoom, cx: m.cx, cy: m.cy, color: m.color }, bitmap }, [bitmap]);
};
