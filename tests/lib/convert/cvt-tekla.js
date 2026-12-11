/* i18n-ignore-file: developer errors only; copied from cadcraft-convert crates/cvt-tekla-wasm/js/cvt-tekla.js (ws11a 1c09eb7) with this line added. */
// Copyright 2026 CadCraft
// SPDX-License-Identifier: Apache-2.0
// Tekla Structures model folder -> STEP or IFC in the browser, with cvt-tekla.wasm (CVT.2).
// DOM-free ES module: works in a page, a Worker and Node 18+. It never uploads anything: the files the person
// picked are read in the page and handed to the module in memory.
//
//   import { TeklaConverter } from './cvt-tekla.js';
//   const tc = await TeklaConverter.load('/convert/cvt-tekla.wasm');   // URL, bytes or a compiled WebAssembly.Module
//   // files: the FileList of <input type="file" webkitdirectory> (or [{path, size, bytes}] / [{path, size, arrayBuffer()}])
//   const { bytes, report, needed } = await tc.convert(files, { to: 'step' }, (p) => console.log(p));
//
// Which files are read (and why) is in docs/tekla/BROWSER.md. Only those are read from disk: for a 200 MB model
// folder that is the database, the profile catalog, NC1 headers, drawing metadata and two settings files.
// The module traps on an internal error (panic = abort); a new TeklaConverter is then needed (load() again,
// pass the compiled module to skip the download).

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Path of a picked file relative to the picked folder ('/' between parts). */
export function relativePath(f) {
  if (typeof f.path === 'string' && f.path && !f.webkitRelativePath) return f.path.replace(/\\/g, '/').replace(/^\/+/, '');
  const w = (f.webkitRelativePath || '').replace(/\\/g, '/');
  if (w) return w.split('/').slice(1).join('/'); // drop the picked folder's own name
  return f.name;
}

async function bytesOf(f) {
  if (f.bytes) return f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
  return new Uint8Array(await f.arrayBuffer());
}

export class TeklaConverter {
  /** @param {string|URL|ArrayBuffer|Uint8Array|WebAssembly.Module} source */
  static async load(source) {
    let module = source;
    if (!(source instanceof WebAssembly.Module)) {
      let bytes = source;
      if (typeof source === 'string' || source instanceof URL) {
        const r = await fetch(source);
        if (!r.ok) throw new Error(`cvt-tekla.wasm: HTTP ${r.status}`);
        bytes = await r.arrayBuffer();
      }
      module = await WebAssembly.compile(bytes);
    }
    const instance = await WebAssembly.instantiate(module, {});
    return new TeklaConverter(module, instance);
  }

  constructor(module, instance) {
    this.module = module;
    this.x = instance.exports;
  }

  _result() {
    const x = this.x;
    const p = x.cvt_result_ptr() >>> 0; // memory can pass 2 GB: read pointers unsigned
    const n = x.cvt_result_len() >>> 0;
    return new Uint8Array(x.memory.buffer, p, n).slice();
  }

  _put(bytes) {
    const p = this.x.cvt_alloc(bytes.length) >>> 0;
    new Uint8Array(this.x.memory.buffer, p, bytes.length).set(bytes);
    return p;
  }

  _call(name, input) {
    const b = typeof input === 'string' ? enc.encode(input) : input;
    const p = this._put(b);
    const ok = this.x[name](p, b.length);
    this.x.cvt_free(p, b.length);
    const r = this._result();
    if (!ok) throw new Error(dec.decode(r).replace(/^error: /, ''));
    return r;
  }

  /** Which of the picked files the converter reads: {model_dir, db1, files: [paths], ...}. */
  needed(files) {
    const listing = Array.from(files, (f) => [relativePath(f), Number(f.size ?? (f.bytes ? f.bytes.length : 0))]);
    return JSON.parse(dec.decode(this._call('cvt_tekla_needed', JSON.stringify(listing))));
  }

  /**
   * Convert a picked model folder.
   * @param files  FileList / File[] from a folder picker, or [{path, size, bytes}]
   * @param opts   {to: 'step'|'ifc', schema: 'ap214'|'ap242'|'ifc2x3'|'ifc4', assemblies: 'all'|'multi', holes: true,
   *               file_name, timestamp}
   * @param onProgress  ({stage: 'read'|'convert'|'done', done, total})
   * @returns {bytes: Uint8Array, report: {summary, report}, needed}
   */
  async convert(files, opts = {}, onProgress = () => {}) {
    const list = Array.from(files);
    const needed = this.needed(list);
    const want = new Set(needed.files);
    const pick = list.filter((f) => want.has(relativePath(f)));
    this.x.cvt_tekla_reset();
    let done = 0;
    for (const f of pick) {
      const b = await bytesOf(f);
      const path = enc.encode(relativePath(f));
      const pp = this._put(path);
      const dp = this.x.cvt_alloc(b.length) >>> 0; // the module keeps this memory
      new Uint8Array(this.x.memory.buffer, dp, b.length).set(b);
      this.x.cvt_tekla_add(pp, path.length, dp, b.length);
      this.x.cvt_free(pp, path.length);
      onProgress({ stage: 'read', done: ++done, total: pick.length });
    }
    onProgress({ stage: 'convert', done: 0, total: 1 });
    const bytes = this._call('cvt_tekla_convert', JSON.stringify(opts));
    this.x.cvt_tekla_report();
    const report = JSON.parse(dec.decode(this._result()));
    this.x.cvt_tekla_reset(); // drop the handed-over files; wasm memory itself does not shrink
    onProgress({ stage: 'done', done: 1, total: 1 });
    return { bytes, report, needed };
  }
}
