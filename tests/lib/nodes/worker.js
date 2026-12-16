/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: nothing here is shown to a person. */
/**
 * worker.js — cc-nodes (MW.886): one unit of a graph worked out off the screen's thread, with the same code as there (graph.js computeJob).
 * In: { id, job }. Out: { id, progress: { pass, of } } now and then in a Repeat zone, then { id, result, ms } or { id, fallback: reason }.
 */
import { computeJob } from './graph.js';

self.onmessage = ({ data: { id, job } }) => {
  try {
    const began = performance.now(), it = computeJob(job);
    let s, said = began;
    while (!(s = it.next()).done) {
      if (s.value && performance.now() - said > 100) { said = performance.now(); self.postMessage({ id, progress: s.value }); }
    }
    self.postMessage({ id, result: s.value, ms: performance.now() - began });
  } catch (e) { self.postMessage({ id, fallback: String(e && e.message || e) }); }
};
