/* SPDX-License-Identifier: Apache-2.0 */
/**
 * runner.js — runs one Python script on CPython's WebAssembly build for WASI (PY.1). DOM-free: a worker or Node.
 * Same sealed sandbox as PartCraft's Script workspace: a fresh interpreter in its own WebAssembly instance per run that sees
 * only an in-memory file tree (the standard library, /tmp) and one device, /dev/cs. No network, no real files, no JavaScript
 * reachable from Python, standard library only.
 *
 * The host call. Python writes a JSON request to /dev/cs and reads the answer. The page's tools live on the main thread, so
 * the answer is not ready at once: the WASI `fd_read` import is wrapped with JSPI (WebAssembly.Suspending) and the program's
 * entry with WebAssembly.promising, so the WebAssembly stack is suspended until `io.call(name, args)` settles and Python sees an
 * ordinary blocking read. (No SharedArrayBuffer: the apps are not cross-origin isolated.) Needs JSPI: Chromium 137+, Node 24
 * with --experimental-wasm-jspi; `jspiAvailable()` says whether this engine has it.
 *
 *   runScript({ source, file, offset, budget, app, tools }, { runtime: { wasm, stdlib }, out(stream, text), call(name, args), progress(p) })
 *     → { ok, error?: { message, line, kind } }            kind: 'error' | 'budget' | 'host'
 *   preloadRuntime({ wasm, stdlib }, progress) → loads and keeps the compiled runtime (one per worker)
 */
import { MemFS, Wasi, WasiExit, unzip } from './wasi.js';
import { PRELUDE } from './prelude.js';
import { say, english } from './words.js';

export const jspiAvailable = () => typeof WebAssembly !== 'undefined' && typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function';

const NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined' && typeof WorkerGlobalScope === 'undefined';
let rt = null, loading = null, loadedKey = '';
/** PY.4: where "Keep Python on this device" stores the two runtime files (Cache Storage, the page and its worker both read it). */
export const RUNTIME_CACHE = 'cc-addon-python:v1';
export const OFFLINE_MESSAGE = english('pyhost.runtime.offline');   // the English; a run says it through say()

/** Bytes of a file: fetched (with progress), or in Node read from disk when the name is a path. */
async function bytesOf(url, onProgress, label, hint = 0) {
  if (NODE && !/^(https?|blob|data):/.test(url)) {
    const b = new Uint8Array(await process.getBuiltinModule('fs').promises.readFile(url));
    onProgress && onProgress({ file: label, loaded: b.length, total: b.length });
    return b;
  }
  // PY.4: a copy kept on this device ("Keep Python on this device", Cache Storage) comes first, so a run works with no connection at all.
  let r = null;
  try { if (typeof caches !== 'undefined') { const c = await caches.open(RUNTIME_CACHE); r = (await c.match(url)) || null; } } catch { r = null; }
  if (!r) {
    try { r = await fetch(url); } catch { throw new Error(say('pyhost.runtime.offline')); }
    if (!r.ok) throw new Error(say('pyhost.runtime.fetch', { status: r.status }));
  }
  const total = (r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length'))) || hint;   // an encoded body arrives larger than its content-length: the hint is the plain size
  if (!r.body || !onProgress) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader(), chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    onProgress({ file: label, loaded, total: Math.max(total, loaded) });
  }
  const all = new Uint8Array(loaded);
  let p = 0;
  for (const c of chunks) { all.set(c, p); p += c.length; }
  return all;
}

/** CPython, loaded once: the compiled module and the standard library's directory (shared by every run, read only). */
export async function preloadRuntime(runtime, progress) {
  const key = runtime.wasm + '|' + runtime.stdlib;
  if (rt && loadedKey === key) return rt;
  if (!loading || loadedKey !== key) {
    loadedKey = key;
    loading = (async () => {
      const [wasm, stdlib] = await Promise.all([bytesOf(runtime.wasm, progress, 'python.wasm', runtime.sizes?.wasm), bytesOf(runtime.stdlib, progress, 'python-stdlib.zip', runtime.sizes?.stdlib)]);
      const module = await WebAssembly.compile(wasm);
      const tree = new MemFS();
      for (const [name, bytes] of await unzip(stdlib)) tree.writeFile('/lib/python3.14/' + name, bytes);
      tree.mkdirp('/lib/python3.14/lib-dynload');
      rt = { module, lib: tree.lookup('/lib') };
      return rt;
    })().catch((e) => { loading = null; rt = null; throw e; });
  }
  return loading;
}

class BudgetStop extends Error { constructor(n) { super(say('pyhost.run.budget', { n })); this.budget = n; } }

export async function runScript(job, io) {
  if (!jspiAvailable()) return { ok: false, error: { message: say('pyhost.run.jspi'), line: null, kind: 'host' } };
  const P = await preloadRuntime(io.runtime, io.progress);
  const fs = new MemFS();
  fs.root.entries.set('lib', P.lib);
  fs.mkdirp('/tmp');
  fs.writeFile('/run/main.py', PRELUDE);
  const enc = new TextEncoder(), dec = new TextDecoder();
  let answer = new Uint8Array(0), pending = null, error = null;
  const jobReply = { r: { src: String(job.source ?? ''), file: job.file || 'script.py', offset: job.offset | 0, budget: job.budget || 0, app: job.app || '', tools: job.tools || [], extras: job.extras || [], step: !!job.step, session: !!job.session, inputs: job.inputs && typeof job.inputs === 'object' ? job.inputs : {} } };
  const reply = (v) => { answer = enc.encode(JSON.stringify(v)); };
  fs.device('/dev/cs', {
    write(bytes) {
      let name, args;
      try { [name, ...args] = JSON.parse(dec.decode(bytes)); } catch { reply({ e: say('pyhost.host.bad-request') }); return; }
      if (name === 'job') reply(jobReply);
      else if (name === 'error') { error = args[0] && typeof args[0] === 'object' ? args[0] : { message: String(args[0] || ''), line: null, kind: 'error' }; reply({ r: null }); }
      else if (name === 'budget') pending = Promise.reject(new BudgetStop(args[0]));   // the next read throws through the WebAssembly stack: Python cannot catch it
      else if (name === 'tool' || name === 'pause' || name === 'cell') {   // pause: Step (MW.437) and cell: a notebook's next cell (MW.583), the host holds the answer until the person goes on
        pending = Promise.resolve().then(() => io.call(name, args)).then((r) => reply({ r: r === undefined ? null : r }), (e) => reply({ e: e && e.message ? String(e.message) : String(e) }));
      } else reply({ e: say('pyhost.host.unknown-call') });
    },
    read(max) { const o = answer.subarray(0, max); answer = answer.subarray(o.length); return o; },
  });
  const devNode = fs.lookup('/dev/cs');
  const outDec = new TextDecoder(), errDec = new TextDecoder();
  const w = new Wasi({
    args: ['python', '-I', '-B', '-u', '-X', 'utf8', '/run/main.py'], fs,
    stdout: (b) => io.out('out', outDec.decode(b, { stream: true })), stderr: (b) => io.out('err', errDec.decode(b, { stream: true })),
  });
  const imports = w.imports, plainRead = imports.fd_read;
  imports.fd_read = new WebAssembly.Suspending(async (n, iov, cnt, nread) => {
    if (pending && w.fds.get(n)?.node === devNode) { const p = pending; pending = null; await p; }
    return plainRead(n, iov, cnt, nread);
  });
  const inst = await WebAssembly.instantiate(P.module, { wasi_snapshot_preview1: imports });
  w.mem = inst.exports.memory;
  try { await WebAssembly.promising(inst.exports._start)(); } catch (e) {
    if (e instanceof BudgetStop) error = { message: e.message, line: null, kind: 'budget' };
    else if (!(e instanceof WasiExit)) error = error || { message: e && e.message ? String(e.message) : String(e), line: null, kind: 'host' };
  }
  return error ? { ok: false, error } : { ok: true };
}
