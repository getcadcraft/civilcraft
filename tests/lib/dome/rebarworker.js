/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rebarworker.js: lays the bars out off the page's thread (0.12.1, lane rebar2). A module worker, started by panel.js:
 *   new Worker(new URL('./rebarworker.js', import.meta.url), { type: 'module' })
 * In:  { raw (what the person typed), spec (the cleaned spec pack or null) }      Out: { type: 'done', rebar (packRebar: plain data), ms } or { type: 'error', message }.
 * The page cancels by terminating the worker. It runs the whole design() with the layout asked for (`layBars`), then sends back only the bar result.
 */
import { design } from './index.js';
import { packRebar } from './rebar.js';

self.onmessage = (ev) => {
  const { raw, spec } = ev.data || {};
  const t0 = Date.now();
  try {
    const r = design(raw, spec || null, { layBars: true });
    self.postMessage({ type: 'done', rebar: packRebar(r.rebar), ms: Date.now() - t0 });
  } catch (e) { self.postMessage({ type: 'error', message: String((e && e.message) || e) }); }
};
