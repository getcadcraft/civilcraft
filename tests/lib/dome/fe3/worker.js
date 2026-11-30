/* SPDX-License-Identifier: Apache-2.0 */
/**
 * worker.js: runs the shell analysis off the page's thread (0.12 DOME.11, lane fe3). A module worker:
 *   new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })      (fe3/index.js does this)
 * In:  { kind ('analysis' | 'buckling' | 'cracked', default 'analysis'), d (the resolved design), opt }       Out: { type: 'progress', value: { stage, frac } } now and then, then { type: 'done', result } or { type: 'error', message }.
 * The page cancels by terminating the worker. Only plain data crosses: the design in, typed arrays and plain objects out.
 */
import { runAnalysis } from './analysis.js';
import { runBuckling } from './buckling.js';
import { runCracked } from './cracked.js';
import { runImperfect, runImperfectConverge } from './nonlin.js';
import { cornersSteps } from './convergence.js';
import { drive } from './system.js';

self.onmessage = (ev) => {
  const { d, opt, kind } = ev.data || {}, run = kind === 'buckling' ? runBuckling : kind === 'cracked' ? runCracked : kind === 'imperfect' ? runImperfect : kind === 'imperfectConv' ? runImperfectConverge : kind === 'corners' ? (dd, oo, pp) => drive(cornersSteps(dd, oo), pp) : runAnalysis;   // 0.12.1: three kinds of job, the analysis (default), buckling, cracking and creep
  let last = 0;
  try {
    const result = run(d, opt, (p) => { const t = Date.now(); if (t - last > 80) { last = t; self.postMessage({ type: 'progress', value: p }); } });
    self.postMessage({ type: 'done', result });
  } catch (e) { self.postMessage({ type: 'error', message: String((e && e.message) || e) }); }
};
