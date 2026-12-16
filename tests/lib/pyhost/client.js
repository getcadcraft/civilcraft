/* SPDX-License-Identifier: Apache-2.0 */
/**
 * client.js — the page's side of the Python host (PY.1). Host-neutral: it needs a way to start a worker and the host's call handler.
 *
 *   const py = createPyHost({ workerUrl, runtime: { wasm, stdlib }, spawn?, handler(name, args) → Promise, onOutput(stream, text), onLoad({file, loaded, total}) })
 *   const result = await py.run({ lang?: 'lua', source, file?, offset?, budget?, timeMs?, app, tools, inputs? })   (inputs: PY.3, a plain object a script reads as cadcraft.inputs)
 *       → { ok, error?: { message, line, kind } }   kind: 'error' | 'budget' | 'time' | 'stopped' | 'host'
 *   py.stop()          terminate the worker now (ends a script mid-loop or mid-call); the run resolves with kind 'stopped'
 *   py.running · py.dispose()
 * `spawn(url)` → { postMessage(m), terminate(), onmessage: (m) => … }; the default is a module Worker. One run at a time.
 * Limits: `budget` = lines of Python (checked every 1000; default 5,000,000), `timeMs` = wall clock (default 120,000); a script
 * that waits for a slow tool is not cut off by the line budget, only by time.
 */
import { say, workerWords } from './words.js';

export const DEFAULT_BUDGET = 5e6;
export const DEFAULT_TIME_MS = 120000;

export function browserSpawn(url) {
  // A page that is cross-origin isolated (PartCraft: COEP) refuses a worker whose script comes without the same header; a worker made from a
  // Blob stub that imports the real module inherits the page's policy (the way PartCraft starts its own workers).
  let target = url;
  if (typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated) {
    const abs = new URL(url, location.href).href;
    target = URL.createObjectURL(new Blob([`import ${JSON.stringify(abs)};`], { type: 'text/javascript' }));
    setTimeout(() => URL.revokeObjectURL(target), 60000);
  }
  const w = new Worker(target, { type: 'module' });
  const h = { postMessage: (m) => w.postMessage(m), terminate: () => w.terminate(), onmessage: null };
  w.onmessage = (e) => h.onmessage && h.onmessage(e.data);
  w.onerror = (e) => h.onmessage && h.onmessage({ type: 'crash', message: e && e.message ? String(e.message) : say('pyhost.run.worker-stopped') });
  return h;
}

export function createPyHost({ workerUrl, runtime, spawn = browserSpawn, handler, onOutput = () => {}, onLoad = () => {} }) {
  let worker = null, ready = null, cur = null;
  const start = () => {
    ready = new Promise((resolve) => {
      worker = spawn(workerUrl);
      worker.onmessage = (m) => {
        if (!m) return;
        if (m.type === 'ready') resolve();
        else if (m.type === 'load') onLoad(m);
        else if (m.type === 'out') { if (cur && m.id === cur.id) onOutput(m.stream, m.text); }
        else if (m.type === 'call') onCall(m);
        else if (m.type === 'done') { if (cur && m.id === cur.id) cur.finish(m.result); }
        else if (m.type === 'crash') { if (cur) cur.finish({ ok: false, error: { message: m.message, line: null, kind: 'host' } }); }
      };
    });
  };
  const onCall = async (m) => {
    let reply;
    try { reply = { ok: true, value: await handler(m.name, m.args) }; } catch (e) { reply = { ok: false, error: e && e.message ? String(e.message) : String(e) }; }
    if (cur && m.id === cur.id && worker) { try { worker.postMessage({ type: 'reply', cid: m.cid, ...reply }); } catch { /* terminated meanwhile */ } }
  };
  const kill = () => { if (worker) { try { worker.terminate(); } catch { /* gone */ } worker = null; ready = null; } };
  let seq = 0;
  const api = {
    get running() { return !!cur; },
    /** Start the worker and fetch the runtime now (so the first Run is quick). */
    preload() { if (!worker) start(); worker.postMessage({ type: 'preload', runtime, words: workerWords() }); return ready; },
    run(job) {
      if (cur) return Promise.reject(new Error(say('pyhost.run.busy')));
      if (!worker) start();
      const id = ++seq;
      return new Promise((resolve) => {
        let timer = null;
        const done = (result) => { if (cur && cur.id === id) { clearTimeout(timer); cur = null; resolve(result); } };
        cur = { id, finish: done, stop: (error) => { kill(); done({ ok: false, error }); } };
        timer = setTimeout(() => cur && cur.id === id && cur.stop({ message: say('pyhost.run.timeout', { n: Math.round((job.timeMs || DEFAULT_TIME_MS) / 1000) }), line: null, kind: 'time' }), job.timeMs || DEFAULT_TIME_MS);
        ready.then(() => { if (cur && cur.id === id && worker) worker.postMessage({ type: 'run', id, runtime, job: { lang: job.lang === 'lua' ? 'lua' : undefined, source: job.source, file: job.file, offset: job.offset, budget: job.budget || DEFAULT_BUDGET, app: job.app, tools: job.tools, extras: job.extras, inputs: job.inputs, step: job.step, session: job.session, words: workerWords() } }); });
      });
    },
    stop() { if (cur) cur.stop({ message: say('pyhost.run.stopped'), line: null, kind: 'stopped' }); },
    dispose() { api.stop(); kill(); },
  };
  return api;
}
