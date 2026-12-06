/* SPDX-License-Identifier: Apache-2.0 */
/**
 * offline.js — Python with no connection (PY.4). The runtime is two files, python.wasm and python-stdlib.zip (about 7 MB over the network,
 * 12.5 MB kept), the same ones PartCraft's Script workspace uses. Three ways they are on the device when the network is gone:
 *   1. Studio: the packed app carries /assets/vendor/cpython-wasi, because this add-on's code names it (the packer follows every
 *      /assets/vendor/<lib>/ a build's code names), so a run needs no network at all.
 *   2. "Save for offline" in a browser: while this add-on is switched on, the app's save list gets the two URLs (keepList below,
 *      through window.ccOfflineExtra, the hook the app's saver already reads).
 *   3. "Keep Python on this device" (this file): the two files go into Cache Storage under RUNTIME_CACHE, which the runner reads first.
 * Nothing here runs at start: status() only looks, keep() runs when the person presses the button.
 *   makeOffline({ urls: { wasm, stdlib }, sizes?, caches?, fetch?, storage? }) → { status(), keep(onProgress), forget() }
 *   status() → 'kept' | 'not'            keep(onProgress({ loaded, total })) → { ok, error? }
 */
import { RUNTIME_CACHE } from './lib/runner.js';
import { say } from './lib/words.js';

export function makeOffline({ urls, sizes = {}, caches = globalThis.caches, fetch: f = globalThis.fetch && globalThis.fetch.bind(globalThis), storage = globalThis.navigator && globalThis.navigator.storage } = {}) {
  const list = [urls.wasm, urls.stdlib];
  return {
    async status() {
      if (!caches) return 'not';
      try {
        const c = await caches.open(RUNTIME_CACHE);
        for (const u of list) if (!(await c.match(u))) return 'not';
        return 'kept';
      } catch { return 'not'; }
    },
    async keep(onProgress = () => {}) {
      if (!caches) return { ok: false, error: say('pyhost.keep.nocache') };
      const total = (sizes.wasm || 0) + (sizes.stdlib || 0);
      let loaded = 0;
      try {
        const c = await caches.open(RUNTIME_CACHE);
        for (const u of list) {
          const r = await f(u);
          if (!r.ok) throw new Error(say('pyhost.runtime.fetch', { status: r.status }));
          // read the body (with progress) and store a plain copy: the stored response never depends on the network's encoding
          const reader = r.body && r.body.getReader ? r.body.getReader() : null;
          let bytes;
          if (reader) {
            const chunks = []; let n = 0;
            for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; loaded += value.length; onProgress({ loaded, total: Math.max(total, loaded) }); }
            bytes = new Uint8Array(n); let p = 0; for (const ch of chunks) { bytes.set(ch, p); p += ch.length; }
          } else { bytes = new Uint8Array(await r.arrayBuffer()); loaded += bytes.length; onProgress({ loaded, total: Math.max(total, loaded) }); }
          await c.put(u, new Response(bytes, { headers: { 'Content-Type': u.endsWith('.wasm') ? 'application/wasm' : 'application/zip' } }));
        }
        try { if (storage && storage.persist) await storage.persist(); } catch { /* the browser decides */ }
        return { ok: true };
      } catch (e) {
        try { const c = await caches.open(RUNTIME_CACHE); for (const u of list) await c.delete(u); } catch { /* none */ }
        return { ok: false, error: e && e.message ? String(e.message) : String(e) };
      }
    },
    async forget() { try { return await caches.delete(RUNTIME_CACHE); } catch { return false; } },
  };
}

/** Add the runtime's URLs to what the app's "Save for offline" keeps (window.ccOfflineExtra, read by assets/js/app-offline.js; MarkupCraft
 *  sets its own). Returns the function that puts things back. Same-origin paths only. */
export function keepList(urls, win = globalThis.window) {
  if (!win) return () => {};
  const before = win.ccOfflineExtra;
  const mine = () => urls.map((u) => { try { const x = new URL(u, win.location.href); return x.pathname; } catch { return null; } }).filter(Boolean);
  const wrapper = () => { let other = []; try { other = typeof before === 'function' ? before() || [] : []; } catch { other = []; } return [...other, ...mine()]; };
  win.ccOfflineExtra = wrapper;
  return () => { if (win.ccOfflineExtra === wrapper) { if (before === undefined) delete win.ccOfflineExtra; else win.ccOfflineExtra = before; } };
}
