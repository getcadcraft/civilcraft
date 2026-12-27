/* SPDX-License-Identifier: Apache-2.0 */
/**
 * warp-plan.js — asks warp-worker.js for map warp plans, so that zooming a map drawn in another coordinate system does
 * not hold the page (PERF.81 step 2). One worker, kept. Where no worker can be used, or it fails once, `usable` turns
 * false, every open request answers null and the page plans as before (gis-map-ui.js).
 */
export function createWarpPlanner({ makeWorker = null, lib = null } = {}) {
  let worker = null, seq = 0, usable = !!makeWorker || typeof Worker === 'function';
  const waiting = new Map();   // id → resolve

  function give() {
    usable = false;
    worker?.terminate(); worker = null;
    for (const done of waiting.values()) done(null);
    waiting.clear();
  }

  function start() {
    const address = lib || import.meta.resolve('proj4');
    worker = makeWorker ? makeWorker() : new Worker(new URL('./warp-worker.js', import.meta.url), { type: 'module', name: 'map warp' });
    worker.onmessage = ({ data }) => {
      if (data.failed) { give(); return; }
      const done = waiting.get(data.id);
      if (done) { waiting.delete(data.id); done(data.plan); }
    };
    worker.onerror = (e) => { e?.preventDefault?.(); give(); };
    return address;
  }

  let address = null;
  return {
    get usable() { return usable; },
    /** job: { from, to, local, gt, w, h, opts } → Promise<plan | null>. */
    plan(job) {
      if (!usable) return Promise.resolve(null);
      return new Promise((resolve) => {
        const id = ++seq;
        try {
          if (!worker) address = start();
          waiting.set(id, resolve);
          worker.postMessage({ id, lib: address, ...job });
        } catch { waiting.delete(id); give(); resolve(null); }
      });
    },
  };
}
