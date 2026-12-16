/* SPDX-License-Identifier: Apache-2.0 */
/**
 * points-painter.js — the page's half of points-paint-worker.js (PERF.81, s-2887). The plan (view.js) asks it to draw the
 * survey points; it answers at once with the newest picture the worker made, moved and scaled to the current view, and asks
 * the worker for a new one when the view or the points changed. When that one arrives the plan repaints (`onPainted`).
 *
 *   const pp = createPointsPainter({ onPainted, makeWorker, from })
 *   pp.paint(ctx, view, pts, color) → true when it drew (or is drawing) the points; false = draw them on the page as before
 *     (fewer than `from` points, no Worker, no 2D canvas in a worker, or the worker failed)
 *   pp.state() → { mode: 'starting'|'worker'|'off', painted, pending }   (for tests)
 *   pp.close()
 *
 * ctx is the base canvas's context in device pixels (identity transform). Nothing here changes what is drawn: the worker
 * calls the same strokeCrosses as the page. While the picture for the current view is on its way, the last one is drawn
 * where it belongs in the new view (a pan shows the points that were on screen at once; a zoom shows them scaled until the
 * new picture comes, usually one or two frames later).
 */

export const WORKER_FROM = 20000;

let nextId = 1;
const ids = new WeakMap();   // points object → id (the view keeps one object per version of the points)
const idOf = (p) => { let id = ids.get(p); if (!id) ids.set(p, (id = nextId++)); return id; };

export function createPointsPainter({ onPainted = () => {}, makeWorker = null, from = WORKER_FROM } = {}) {
  let mode = 'starting', w = null, sentId = 0, seq = 0, inFlight = 0, want = null, last = null, painted = 0;
  try {
    if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') throw new Error('no worker canvas');
    w = makeWorker ? makeWorker() : new Worker(new URL('./points-paint-worker.js', import.meta.url), { type: 'module', name: 'plan points' });
  } catch { mode = 'off'; w = null; }
  const stop = () => { mode = 'off'; try { w?.terminate(); } catch { /* */ } w = null; last = null; onPainted(); };
  if (w) {
    setTimeout(() => { if (mode === 'starting') stop(); }, 4000);   // a worker that never says it is ready: the page draws the points
    w.onerror = stop;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') { if (!m.ok) stop(); else { mode = 'worker'; onPainted(); } return; }
      if (m.type !== 'painted') return;
      if (m.seq === inFlight) inFlight = 0;
      last?.bitmap?.close?.();
      last = { id: m.id, view: m.view, bitmap: m.bitmap };
      painted++;
      if (want && !same(want, last)) send();   // the view moved on while this one was drawn
      onPainted();
    };
  }
  const same = (a, b) => a.id === b.id && a.view.w === b.view.w && a.view.h === b.view.h && a.view.dpr === b.view.dpr && a.view.zoom === b.view.zoom && a.view.cx === b.view.cx && a.view.cy === b.view.cy && a.view.color === b.view.color;
  function send() {
    if (!w || inFlight || !want) return;
    if (want.id !== sentId) {   // a copy of the points goes to the worker (the plan keeps its own)
      const p = want.pts;
      w.postMessage({ type: 'points', id: want.id, n: p.n, x: p.x.slice(0, p.n), y: p.y.slice(0, p.n) });
      sentId = want.id;
    }
    inFlight = ++seq;
    w.postMessage({ type: 'paint', seq: inFlight, id: want.id, ...want.view });
  }
  return {
    paint(ctx, view, pts, color) {
      if (mode === 'off' || !pts || pts.n < from) return false;
      const v = { w: view.w, h: view.h, dpr: view.dpr, zoom: view.zoom, cx: view.cx, cy: view.cy, color };
      want = { id: idOf(pts), pts, view: v };
      if (mode === 'starting') return true;   // a frame or two without the points while the worker starts
      if (!last || !same(want, last)) send();
      if (!last || last.id !== want.id || last.view.color !== color) return true;   // other points: nothing old to show
      const o = last.view, s = v.zoom / o.zoom;
      if (!(s > 1 / 16 && s < 16)) return true;
      // the last picture where its points are now (screen = (world - centre) * zoom + half the size, y down)
      const dx = v.w / 2 - (o.w / 2) * s + (o.cx - v.cx) * v.zoom, dy = v.h / 2 - (o.h / 2) * s - (o.cy - v.cy) * v.zoom;
      // in device pixels, the picture at its own pixel size times the zoom change: the same view is a plain copy (a CSS size
      // of 815.6 px is a canvas of 816, and drawing 816 pixels into 815.6 would blur every cross)
      const bm = last.bitmap, k = v.dpr / o.dpr;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (s === 1 && k === 1) ctx.drawImage(bm, Math.round(dx * v.dpr), Math.round(dy * v.dpr));
      else ctx.drawImage(bm, dx * v.dpr, dy * v.dpr, bm.width * s * k, bm.height * s * k);
      ctx.restore();
      return true;
    },
    state: () => ({ mode, painted, pending: !!inFlight, drawn: last ? { ...last.view, id: last.id } : null, wanted: want ? { ...want.view, id: want.id } : null }),
    close() { try { w?.terminate(); } catch { /* */ } w = null; mode = 'off'; last?.bitmap?.close?.(); last = null; },
  };
}
