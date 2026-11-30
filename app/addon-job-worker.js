/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — no words; error codes only */
/**
 * addon-job-worker.js — the module worker that runs one add-on job off the page's thread (FX.647: api.jobs.run, addons.js).
 * Canonical copy: public_html/assets/js/addon-job-worker.js; every app build carries a byte-identical copy as dev/addon-job-worker.js
 * (`node tools/shell/sync.mjs`). One worker per job; the page ends it when the job is done or stopped.
 *
 * page → worker   {t: 'run', url, fn, args}   url = a module of the add-on's own package (checked on the page), fn = its export
 *                 {t: 'cancel'}               Stop: ctx.cancelled() turns true; the page ends the worker after a short grace
 * worker → page   {t: 'progress', f, detail}  from ctx.progress(f, detail), at most every 50 ms (and always at 1)
 *                 {t: 'done', value}          the function's result (structured clone; ArrayBuffers in it are moved, not copied)
 *                 {t: 'error', code, message}
 * The function is called as fn(args, ctx), ctx = { progress(f, detail), cancelled() }; it may be async.
 */
let cancelled = false, last = 0;
const transferables = (v, out = [], depth = 0) => {
  if (!v || typeof v !== 'object' || depth > 6) return out;
  if (v instanceof ArrayBuffer) { if (!out.includes(v)) out.push(v); return out; }
  if (ArrayBuffer.isView(v)) { if (v.buffer instanceof ArrayBuffer && !out.includes(v.buffer)) out.push(v.buffer); return out; }
  if (Array.isArray(v)) { for (const x of v) transferables(x, out, depth + 1); return out; }
  for (const k of Object.keys(v)) transferables(v[k], out, depth + 1);
  return out;
};
self.onmessage = async (ev) => {
  const m = ev.data || {};
  if (m.t === 'cancel') { cancelled = true; return; }
  if (m.t !== 'run') return;
  try {
    const mod = await import(m.url);
    const fn = mod[m.fn];
    if (typeof fn !== 'function') throw Object.assign(new Error(m.fn + ' is not a function of the job module'), { code: 'bad_fn' });
    const ctx = {
      cancelled: () => cancelled,
      progress(f, detail) {
        const t = Date.now();
        if (t - last < 50 && f < 1) return;
        last = t;
        self.postMessage({ t: 'progress', f: Math.max(0, Math.min(1, +f || 0)), detail: detail ?? null });
      },
    };
    const value = await fn(m.args, ctx);
    let list = [];
    try { list = transferables(value); } catch { list = []; }
    self.postMessage({ t: 'done', value }, list);
  } catch (e) {
    self.postMessage({ t: 'error', code: (e && e.code) || (cancelled ? 'cancelled' : 'job_failed'), message: String((e && e.message) || e).slice(0, 500) });
  }
};
