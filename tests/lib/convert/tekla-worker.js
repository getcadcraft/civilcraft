/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer errors only; the app words what a person reads. */
/**
 * tekla-worker.js — one conversion of a Tekla model folder (CVT.2), off the page's thread. One worker per conversion: the module's memory
 * never shrinks, so the page ends the worker when it has the file. Nothing is sent anywhere: the only request is the module itself.
 *   in:  { url, files: [{ path, file }], opts }      out: { progress } … then { ok, bytes, summary, counts, read } or { ok: false, trap, error }
 */
import { TeklaConverter } from './cvt-tekla.js';

/** The module's bytes, saying how far the download is (the CDN sends it gzipped with no length: the page gives the size). */
async function fetchModule(url, total) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('cvt-tekla.wasm: HTTP ' + res.status);
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    self.postMessage({ progress: { stage: 'download', bytes: got, total: Math.max(total || 0, got) } });
  }
  return new Blob(parts).arrayBuffer();
}

self.onmessage = async (ev) => {
  const { url, files, opts, size } = ev.data || {};
  try {
    const wasm = await fetchModule(url, size);
    self.postMessage({ progress: { stage: 'setup' } });
    const tc = await TeklaConverter.load(wasm);
    const list = files.map(({ path, file }) => ({ path, size: file.size, arrayBuffer: () => file.arrayBuffer() }));
    const r = await tc.convert(list, opts, (progress) => self.postMessage({ progress }));
    const rep = (r.report && r.report.report) || {};
    const counts = rep.parts
      ? { parts: rep.parts.length, written: rep.parts.filter((p) => p.written).length, holes: rep.parts.reduce((n, p) => n + (p.holes || 0), 0) }
      : { withoutBody: (rep.without_body || []).length };
    self.postMessage({ ok: true, bytes: r.bytes, summary: (r.report && r.report.summary) || [], counts, read: r.needed.files.length }, [r.bytes.buffer]);
  } catch (e) {
    // a trap (panic = abort, or an allocation the browser refused) arrives as a WebAssembly.RuntimeError
    const trap = e instanceof WebAssembly.RuntimeError || e instanceof RangeError;
    self.postMessage({ ok: false, trap, error: String((e && e.message) || e) });
  }
};
self.postMessage({ ready: true });
