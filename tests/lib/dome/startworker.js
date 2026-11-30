/* SPDX-License-Identifier: Apache-2.0 */
/**
 * startworker.js — one way to start every module Worker of the Dome generator (0.12 DOME.32): the design build (designworker.js), the bar layout (rebarworker.js) and the
 * shell analysis (fe3/worker.js). Host-free, no DOM. A page that is cross-origin isolated (SuperCad Studio) refuses a worker script that carries no COEP header of its own
 * (ERR_BLOCKED_BY_RESPONSE, reported only as an error event). The order is therefore: the worker file itself -> a module worker started from a blob: bootstrap that imports the
 * same file (it inherits the page's policy) -> the caller's own fall-back (the page's thread). The blob start is remembered, so only the first worker of a page pays for the try.
 *
 *   startWorker(url, { message, onmessage, onerror }) -> { terminate(), how() } | null
 *     url        URL or string of the worker file
 *     message    the first message, posted after the start (and again after a restart through the blob)
 *     onmessage  every message from the worker
 *     onerror    called once when no way of starting is left, or when the worker fails after it has answered (ev = the error event or an Error)
 *   null = no Worker here (or none could be made): the caller runs on the page.
 */
let blobFirst = false;
const canBlob = () => typeof Blob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
const spawn = (url, viaBlob) => new Worker(viaBlob ? URL.createObjectURL(new Blob([`import ${JSON.stringify(String(url.href || url))};`], { type: 'text/javascript' })) : url, { type: 'module' });

export function startWorker(url, h = {}) {
  if (typeof Worker === 'undefined') return null;
  let w = null, got = false, dead = false, blob = false;
  const fail = (ev) => { if (!dead) { dead = true; try { if (w) w.terminate(); } catch { /* gone */ } if (h.onerror) h.onerror(ev); } };
  const post = () => { try { w.postMessage(h.message); } catch (e) { fail(e); } };
  const begin = (viaBlob) => {
    let x;
    try { x = spawn(url, viaBlob); } catch { return false; }
    w = x; blob = viaBlob;
    x.onmessage = (ev) => { got = true; if (!dead && h.onmessage) h.onmessage(ev); };
    x.onerror = (ev) => {
      if (dead || x !== w) return;
      if (!got && !blob && canBlob()) {   // the direct start was refused: once more through the blob
        if (ev && ev.preventDefault) ev.preventDefault();
        try { x.terminate(); } catch { /* gone */ }
        blobFirst = true;
        if (begin(true)) { post(); return; }
      }
      fail(ev);
    };
    return true;
  };
  if (!begin(blobFirst && canBlob())) { if (blobFirst || !canBlob() || !begin(true)) return null; blobFirst = true; }
  post();
  return { terminate() { dead = true; try { if (w) w.terminate(); } catch { /* gone */ } }, how: () => (blob ? 'blob' : 'direct') };
}
