/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plainresult.js — the dome design's result as plain data (0.12 DOME.32, lane speed). Host-free, no DOM.
 *
 * The fine build runs in a module Worker (designworker.js) and its result comes back to the page by structured clone. design()'s result is plain data except three
 * things, all handled here (nothing else in it is a function, class instance, THREE object or host handle; `functionPaths` proves it for any result):
 *   1. `built.layout.meridian.point`  the meridian's curve function. `plainResult` leaves the figures, `reviveResult` puts the curve back from `meridian(design)`.
 *   2. `built.layout.infos` and `.main` (not enumerable, so never copied): the general builder's units with their opening surfaces (functions over typed figures).
 *      Only drawings of a free shape and the opening drawings read them, so they come back LAZILY: the first read builds the design once more on the page
 *      (`rebuild`, the page's own thread, as before the worker), and `result.fromWorker.rebuilt` says whether that ever happened.
 *   3. a ramp row's `frame.f.at`: not enumerable since this lane (ramps.js `frameOf`), nothing on the page reads it.
 *
 *   plainResult(r)  → a copy of r whose layout is structured-clone safe (shares everything else with r; r is not changed)
 *   reviveResult(p, { rebuild, ms }) → p (a clone that came back) made whole again: meridian.point, lazy infos / main
 *   functionPaths(o) → ['a.b.c', ...] every function reachable by enumerable keys (the test: [] after plainResult)
 */
import { meridian } from './geometry.js';

/** Paths (dotted) of every function found through enumerable own keys; a shared object is visited once. */
export function functionPaths(root, limit = 50) {
  const out = [], seen = new Set();
  const walk = (o, path) => {
    if (out.length >= limit || o === null || o === undefined) return;
    if (typeof o === 'function') { out.push(path); return; }
    if (typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    for (const k of Object.keys(o)) walk(o[k], path ? path + '.' + k : k);
  };
  walk(root, '');
  return out;
}

export function plainResult(r) {
  const L = r.built.layout, m = L.meridian;
  const layout = { ...L };
  if (m && typeof m === 'object') { const { point, ...figures } = m; layout.meridian = figures; }
  const lazy = { infos: !!L.infos, main: !!L.main };
  return { ...r, built: { ...r.built, layout }, lazy };
}

/** The meridian's figures stay as built; only the curve function is taken from a fresh meridian(design), whose constants are the same. */
export function reviveResult(p, opt = {}) {
  const L = p.built.layout, lazy = p.lazy || { infos: false, main: false };
  delete p.lazy;
  if (L.meridian && typeof L.meridian.point !== 'function') {
    const fresh = meridian(p.design);
    Object.defineProperty(L.meridian, 'point', { value: fresh.point, enumerable: false, writable: true, configurable: true });
  }
  const info = { rebuilt: false, ms: Number(opt.ms) || 0 };
  let whole = null;
  const full = () => { if (!whole) { info.rebuilt = true; whole = typeof opt.rebuild === 'function' ? opt.rebuild() : null; } return whole; };
  for (const k of ['infos', 'main']) {
    if (!lazy[k]) continue;
    Object.defineProperty(L, k, { enumerable: false, configurable: true, get() { const w = full(); const v = w ? w.built.layout[k] : undefined; Object.defineProperty(L, k, { value: v, enumerable: false, configurable: true, writable: true }); return v; } });
  }
  Object.defineProperty(p, 'fromWorker', { value: info, enumerable: false, configurable: true });
  return p;
}
