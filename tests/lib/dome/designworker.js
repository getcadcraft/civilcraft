/* SPDX-License-Identifier: Apache-2.0 */
/**
 * designworker.js — the fine build off the page's thread (0.12 DOME.32, lane speed). A module worker, started by panel.js:
 *   new Worker(new URL('./designworker.js', import.meta.url), { type: 'module' })
 * In:  { id, raw (what the person typed, plain), spec (the cleaned spec pack or null), opt ({ rebarResult? }), words (the drawing's labels) }
 * Out: { id, type: 'done', result (plainResult of design(): plain data), ms (design() alone), ms2 (with the sheet) }  or  { id, type: 'error', message }.
 * The page cancels by terminating the worker (the latest change wins) and falls back to the page's thread when a worker cannot be made.
 * The plan sheet (`sheet`: the entity list the panel draws) is made here too: for a general-builder shape it reads the units that are not sent back.
 */
import { design } from './index.js';
import { sheetEnts } from './drawings.js';
import { plainResult } from './plainresult.js';

self.onmessage = (ev) => {
  const { id, raw, spec, opt, words } = ev.data || {};
  const t0 = Date.now();
  try {
    const r = design(raw, spec || null, opt || {});
    const t1 = Date.now();
    let sheet = null;
    try { sheet = sheetEnts(r, words || {}); } catch { sheet = null; }   // the page draws it itself when it is missing
    const p = plainResult(r);
    if (sheet) p.sheet = sheet;
    self.postMessage({ id, type: 'done', result: p, ms: t1 - t0, ms2: Date.now() - t0 });
  } catch (e) { self.postMessage({ id, type: 'error', message: String((e && e.message) || e) }); }
};
