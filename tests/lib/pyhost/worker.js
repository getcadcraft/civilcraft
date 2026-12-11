/* SPDX-License-Identifier: Apache-2.0 */
/**
 * worker.js — the Python worker (PY.1): a module worker in the browser, a worker thread in Node. Stop = terminate this worker;
 * the page starts a fresh one for the next run. Messages (JSON only):
 *   page → worker   { type: 'run', id, job: { lang?, source, file, offset, budget, app, tools, extras, inputs, words }, runtime: { wasm, stdlib, luaJs?, luaWasm? } }
 *                   (lang: 'python' | 'lua', absent = python; a Lua job loads lua-runner.js and the Lua engine on demand)
 *                   { type: 'reply', cid, ok, value | error }      the answer to a { type: 'call' }
 *                   { type: 'preload', runtime, words }
 *   worker → page   { type: 'out', id, stream: 'out' | 'err', text } · { type: 'load', file, loaded, total }
 *                   { type: 'call', id, cid, name, args } · { type: 'done', id, result } · { type: 'ready' }
 */
import { runScript, preloadRuntime } from './runner.js';
import { useCatalog } from './words.js';

let port;
if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof WorkerGlobalScope === 'undefined') {
  const { parentPort } = process.getBuiltinModule('worker_threads');
  port = { post: (m) => parentPort.postMessage(m), on: (fn) => parentPort.on('message', fn) };
} else {
  port = { post: (m) => self.postMessage(m), on: (fn) => { self.onmessage = (e) => fn(e.data); } };
}

const waiting = new Map();
let cid = 0;
const call = (id, name, args) => new Promise((resolve, reject) => { const c = ++cid; waiting.set(c, { resolve, reject }); port.post({ type: 'call', id, cid: c, name, args }); });
const load = (p) => port.post({ type: 'load', ...p });

port.on(async (m) => {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'reply') {
    const w = waiting.get(m.cid);
    if (w) { waiting.delete(m.cid); if (m.ok) w.resolve(m.value); else w.reject(new Error(m.error)); }
  } else if (m.type === 'preload') {
    useCatalog(m.words);
    try { await preloadRuntime(m.runtime, load); } catch { /* the first run says why */ }
    port.post({ type: 'ready' });
  } else if (m.type === 'run') {
    useCatalog(m.job && m.job.words);
    let result;
    try {
      // MW.578: a job with lang 'lua' goes to the Lua runner, imported only now; no lang = Python, as before
      const run = m.job && m.job.lang === 'lua' ? (await import('./lua-runner.js')).runLua : runScript;
      result = await run(m.job, { runtime: m.runtime, progress: load, out: (stream, text) => { if (text) port.post({ type: 'out', id: m.id, stream, text }); }, call: (name, args) => call(m.id, name, args) });
    } catch (e) { result = { ok: false, error: { message: e && e.message ? String(e.message) : String(e), line: null, kind: 'host' } }; }
    port.post({ type: 'done', id: m.id, result });
  }
});
port.post({ type: 'ready' });
