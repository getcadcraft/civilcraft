/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the loader's own words are developer errors, format names and report ids; what a person reads is worded by each app. */
/**
 * convert.js — the one loader for CadCraft's format conversion engine (roadmap CVT.1, owner 2026-12-04:
 * "the in-app loader is built NOW, in the lab").
 *
 * The engine is Rust (workspace cadcraft-convert on workstation11a, crates cvt-*), compiled to ONE WebAssembly
 * module PER FORMAT (owner 2026-12-04): cvt-step.wasm, cvt-iges.wasm, cvt-fcstd.wasm, ... and cvt-core.wasm (no
 * format: reads the neutral model's JSON, validates and measures it). This file picks the module a file's
 * extension (or its first bytes) names, fetches it only when it is first needed (with progress), opens the file
 * into the neutral model, and writes the neutral model out as a file through the target format's module.
 *
 * DOM-free: runs in a page, in a Web Worker (worker.js) and in Node 18+ (the tests). No dependency.
 *
 *   import { createConverter } from './convert.js';
 *   const cv = createConverter({ base: '/assets/convert/wasm/' });      // where the cvt-*.wasm files are served
 *   const doc = await cv.open(bytes, { name: 'part.stp', onProgress: (p) => … });
 *   doc.summary            // { format, counts: { bodies, faces, … }, notes: [...], losses: {...} }
 *   await doc.json()       // the neutral model (canonical JSON text)
 *   await doc.measure()    // { area, volume, bbox }
 *   await doc.save('step') // Uint8Array of a STEP file (same module, or the target format's module)
 *   doc.close()
 *
 * Module ABI (crates/cvt-wasm): cvt_alloc / cvt_free, cvt_open / cvt_open_json -> handle (0 = refused), the
 * result of each call in cvt_result_ptr / cvt_result_len, cvt_json, cvt_summary, cvt_measure, cvt_validate,
 * cvt_encode(h, format), cvt_close, cvt_formats. A module that traps (a panic is an abort in the browser build)
 * is thrown away and fetched again from the cache on the next call.
 */
import { MODULES, moduleFor, modulesFor, moduleForBytes } from './formats.js';
import { FLAGS, canRead, canConvert } from './flags.js';

// The zip crate pulls getrandom's JS backend into every wasm32 build, which leaves three wasm-bindgen placeholder
// imports in the modules. Nothing calls them when reading or writing (no randomness is used), so these stubs fail
// loudly if that ever changes instead of doing something silent.
const fail = (name) => () => { throw new Error('cvt module called ' + name); };
const IMPORTS = {
  __wbindgen_placeholder__: { __wbindgen_describe: fail('__wbindgen_describe') },
  __wbindgen_externref_xform__: {
    __wbindgen_externref_table_grow: fail('__wbindgen_externref_table_grow'),
    __wbindgen_externref_table_set_null: fail('__wbindgen_externref_table_set_null'),
  },
};

// a format without a module of its own, and the module that writes it
const WRITTEN_BY = { ifc: 'step' };

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Reads a fetch Response body with progress (bytes so far, total when the server says it). */
async function readWithProgress(res, onBytes) {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !res.body.getReader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onBytes(buf.length, total || buf.length);
    return buf;
  }
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes(got, total);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** One instantiated module and the calls on it. */
class Instance {
  constructor(name, instance) {
    this.name = name;
    this.x = instance.exports;
  }
  put(bytes) {
    const p = this.x.cvt_alloc(bytes.length) >>> 0;   // a pointer past 2 GB comes back negative
    new Uint8Array(this.x.memory.buffer, p, bytes.length).set(bytes);
    return p;
  }
  result() {
    return new Uint8Array(this.x.memory.buffer, this.x.cvt_result_ptr() >>> 0, this.x.cvt_result_len() >>> 0).slice();
  }
  text() { return dec.decode(this.result()); }
  /** Calls `fn` with the bytes in module memory; returns [status, result bytes]. */
  withBytes(bytes, fn) {
    const p = this.put(bytes);
    try { return [fn(p, bytes.length), this.result()]; } finally { this.x.cvt_free(p, bytes.length); }
  }
  open(bytes) {
    const [h, r] = this.withBytes(bytes, (p, n) => this.x.cvt_open(p, n));
    if (!h) throw new Error(dec.decode(r).replace(/^error: /, ''));
    return { handle: h, summary: JSON.parse(dec.decode(r)) };
  }
  openJson(text) {
    const [h, r] = this.withBytes(enc.encode(text), (p, n) => this.x.cvt_open_json(p, n));
    if (!h) throw new Error(dec.decode(r).replace(/^error: /, ''));
    return { handle: h, summary: JSON.parse(dec.decode(r)) };
  }
  call(fn, h) {
    const n = this.x[fn](h);
    const r = this.result();
    if (!n) throw new Error(dec.decode(r).replace(/^error: /, ''));
    return r;
  }
  encode(h, format) {
    // wasm has no clock: a writer that dates its file (IGES) reads the time the host gives it
    if (this.x.cvt_set_time) this.x.cvt_set_time(Math.floor(Date.now() / 1000));
    const [n, r] = this.withBytes(enc.encode(format), (p, len) => this.x.cvt_encode(h, p, len));
    if (!n) throw new Error(dec.decode(r).replace(/^error: /, ''));
    return r;
  }
  close(h) { this.x.cvt_close(h); }
  formats() { return JSON.parse(dec.decode(this.call('cvt_formats'))); }
}

/**
 * @param {object} opt
 * @param {string} opt.base   URL (or path, for Node with a custom fetch) of the folder holding cvt-<module>.wasm
 * @param {Function} [opt.fetch]  fetch to use (default globalThis.fetch)
 * @param {object|null} [opt.flags]  the switches (flags.js); a format or pair that is off is refused. null = none (engine measurement runs only)
 */
export function createConverter({ base, fetch: fetchFn, flags = FLAGS } = {}) {
  if (!base) throw new Error('createConverter: base (where the cvt-*.wasm files are) is required');
  const get = fetchFn || globalThis.fetch.bind(globalThis);
  const root = base.endsWith('/') ? base : base + '/';
  const compiled = new Map();   // module name -> Promise<WebAssembly.Module>
  const live = new Map();       // module name -> Instance

  /** Fetches and compiles a module once (the compiled module is kept; instances are cheap to make again). */
  function compile(name, onProgress) {
    if (!compiled.has(name)) {
      const job = (async () => {
        const t0 = Date.now();
        const res = await get(root + 'cvt-' + name + '.wasm');
        if (!res.ok) throw new Error('cvt-' + name + '.wasm: HTTP ' + res.status);
        const bytes = await readWithProgress(res, (got, total) => onProgress && onProgress({ phase: 'download', module: name, bytes: got, total }));
        onProgress && onProgress({ phase: 'compile', module: name, bytes: bytes.length, total: bytes.length, ms: Date.now() - t0 });
        return WebAssembly.compile(bytes);
      })();
      job.catch(() => compiled.delete(name));
      compiled.set(name, job);
    }
    return compiled.get(name);
  }

  async function instance(name, onProgress) {
    if (live.has(name)) return live.get(name);
    const mod = await compile(name, onProgress);
    const inst = new Instance(name, await WebAssembly.instantiate(mod, IMPORTS));
    live.set(name, inst);
    return inst;
  }

  /** Runs `fn(inst)`; a trap (wasm abort) drops the instance so the next call starts clean. */
  function guarded(inst, fn) {
    try { return fn(inst); } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) live.delete(inst.name);
      throw e;
    }
  }

  /** Which modules may open this file, in order: the one asked for, else by its name's extension, else by its first bytes. */
  function pick(bytes, name, asked) {
    if (asked) return [asked];
    const byName = name ? modulesFor(name, bytes) : [];
    if (byName.length) return byName;
    const byBytes = moduleForBytes(bytes);
    return byBytes ? [byBytes] : [];
  }

  /**
   * Opens a file into the neutral model.
   * @param {Uint8Array|ArrayBuffer} input
   * @param {{name?: string, module?: string, onProgress?: Function}} [o]
   */
  async function open(input, o = {}) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const named = pick(bytes, o.name, o.module);
    const tries = flags ? named.filter((m) => canRead(m, flags)) : named;
    if (!tries.length) throw new Error(named.length ? 'reading ' + named.map((m) => (MODULES[m] || {}).label || m).join(' / ') + ' is switched off' : 'no conversion module for ' + (o.name || 'this file'));
    let last;
    for (const name of tries) {
      const inst = await instance(name, o.onProgress);
      o.onProgress && o.onProgress({ phase: 'open', module: name, bytes: bytes.length, total: bytes.length });
      const t0 = Date.now();
      try {
        const { handle, summary } = guarded(inst, (i) => i.open(bytes));
        o.onProgress && o.onProgress({ phase: 'done', module: name, ms: Date.now() - t0 });
        return makeDoc(inst, handle, summary);
      } catch (e) {
        last = e;   // ".prt" is Creo or NX: try the next module the name allows
      }
    }
    throw last;
  }

  function makeDoc(inst, handle, summary) {
    let closed = false;
    const alive = () => { if (closed) throw new Error('document closed'); };
    return {
      module: inst.name,
      summary,
      /** The neutral model, canonical JSON text. */
      async json() { alive(); return dec.decode(guarded(inst, (i) => i.call('cvt_json', handle))); },
      async validate() { alive(); return JSON.parse(dec.decode(guarded(inst, (i) => i.call('cvt_validate', handle)))); },
      async measure() { alive(); return JSON.parse(dec.decode(guarded(inst, (i) => i.call('cvt_measure', handle)))); },
      /**
       * Writes the document as `format` (a module name: 'step', 'iges', 'fcstd', 'rhino', 'usd', ..., or 'ifc'). The same
       * module writes it when it can; otherwise the neutral model's JSON goes to the target format's module (IFC is written
       * by the STEP module, WRITTEN_BY).
       */
      async save(format, o = {}) {
        alive();
        const target = WRITTEN_BY[format] || (MODULES[format] ? format : null);
        if (!target) throw new Error('no module writes ' + format);
        if (flags && !canConvert(inst.name, format, flags)) throw new Error('writing ' + inst.name + ' as ' + format + ' is switched off');
        if (target === inst.name || (MODULES[inst.name] && MODULES[inst.name].writes && MODULES[inst.name].writes.includes(format))) {
          o.onProgress && o.onProgress({ phase: 'write', module: target });
          return guarded(inst, (i) => i.encode(handle, format));
        }
        const text = await this.json();
        const out = await instance(target, o.onProgress && ((p) => o.onProgress({ ...p, role: 'writer' })));
        o.onProgress && o.onProgress({ phase: 'write', module: target });
        const opened = guarded(out, (i) => i.openJson(text));
        try { return guarded(out, (i) => i.encode(opened.handle, format)); } finally { out.close(opened.handle); }
      },
      close() { if (!closed) { closed = true; try { inst.close(handle); } catch { /* instance gone */ } } },
    };
  }

  /** Opens the neutral model's JSON (from any module) in the core module, or in `module`. */
  async function openJson(text, o = {}) {
    const inst = await instance(o.module || 'core', o.onProgress);
    const { handle, summary } = guarded(inst, (i) => i.openJson(text));
    return makeDoc(inst, handle, summary);
  }

  /** What one module opens and writes, as it says itself. */
  async function formatsOf(name, onProgress) {
    const inst = await instance(name, onProgress);
    return inst.formats();
  }

  return { open, openJson, formatsOf, moduleFor: (name) => moduleFor(name), modules: MODULES };
}
