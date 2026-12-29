/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: worker plumbing, no words for people. */
/**
 * warp-worker.js — map warp planning (basemap.js planWarp) off the page, for warp-plan.js. A worker has no import map and
 * crs.js imports 'proj4' by name, so the page sends proj4's own address and the two definitions instead.
 * In: { id, lib, from, to, local, gt, w, h, opts } — `from` the layer's definition, `to` the project's, `local` the
 * project's local system (or null), `gt` picture pixel → layer system. Out: { id, plan } or { id, failed: true }.
 */
import { planWarp, pixelToSystem } from './basemap.js';

let proj4 = null;
const converters = new Map();

/** Grid → project coordinates, as frame(crs).fromGrid (crs.js). */
function fromGrid(l) {
  if (!l) return (x, y) => [x, y];
  const c = Math.cos(l.rotation * Math.PI / 180), s = Math.sin(l.rotation * Math.PI / 180), k = l.scale;
  return (gx, gy) => { const dx = (gx - l.to[0]) / k, dy = (gy - l.to[1]) / k; return [l.from[0] + c * dx + s * dy, l.from[1] - s * dx + c * dy]; };
}

export function planJob(lib4, { from, to, local, gt, w, h, opts }) {
  const key = from + '\u0000' + to;
  let t = converters.get(key);
  if (!t) { t = lib4(from, to); if (converters.size > 64) converters.clear(); converters.set(key, t); }
  const place = fromGrid(local);
  return planWarp((u, v) => {
    try { const g = t.forward(pixelToSystem(gt, u, v)); return place(g[0], g[1]); } catch { return null; }
  }, w, h, opts);
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async ({ data }) => {
    try {
      proj4 ||= (await import(data.lib)).default;
      self.postMessage({ id: data.id, plan: planJob(proj4, data) });
    } catch { self.postMessage({ id: data.id, failed: true }); }
  };
}
