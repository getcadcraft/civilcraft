/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer errors only; the app words what a person reads. */
/**
 * tekla.js — the page side of "open a Tekla model folder" (CVT.2): is this folder a model, is a STEP export going to need very large
 * memory, and run the converter (cvt-tekla.wasm) in a worker. DOM-free apart from the Worker. The person's files stay on their computer.
 *   files: [{ path, file }] with paths relative to the picked folder ('/' between parts)
 */
import { CONVERT_BASE, MODULE_BYTES } from './host.js';

/** The model database the converter will take: the first .db1 (by name) in the folder, else in its first subfolder that has one. */
export function teklaDb(files) {
  const dbs = files.filter(({ path }) => {
    const parts = path.split('/'), name = parts[parts.length - 1].toLowerCase();
    return parts.length <= 2 && name.endsWith('.db1') && !name.startsWith('xslib');
  });
  const by = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return dbs.filter((f) => !f.path.includes('/')).sort(by)[0] || dbs.sort(by)[0] || null;
}

/** The database's size once unpacked (a gzip file ends with it), or null when the file is not gzip. */
export async function unpackedBytes(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b || file.size < 18) return null;
  return new DataView(await file.slice(file.size - 4).arrayBuffer()).getUint32(0, true);
}

/**
 * STEP holds every solid in memory at once. Wasm memory measured on two sample models (docs/tekla/SIGNOFF.md on ws11a, 0.14 gaps pass):
 * a 15 MB database needs 650 MB, a 25 MB one 2,227 MB (their IFC: 164 and 198 MB). Above the first, or on a phone or small computer, the
 * app asks first; nothing between the two sizes has been measured.
 */
export const MEASURED = [{ db: 15, memory: '0.65' }, { db: 25, memory: '2.2' }];
export const WARN_DB_BYTES = 16e6;
export function stepRisk(dbBytes, nav = typeof navigator !== 'undefined' ? navigator : null) {
  const small = !!nav && (nav.userAgentData?.mobile === true || /Android|iPhone|iPad|Mobile/.test(nav.userAgent || '') || (nav.deviceMemory || 8) <= 4);
  if (dbBytes >= WARN_DB_BYTES) return small ? 'large-small-device' : 'large';
  return small ? 'small-device' : null;
}

/** → { done: Promise<{ bytes, summary, counts, read }>, cancel() }. The rejection carries `trap` or `cancelled`. */
export function runTekla(files, opts, { onProgress, base = CONVERT_BASE } = {}) {
  const url = new URL('cvt-tekla.wasm', new URL(base, typeof location !== 'undefined' ? location.href : undefined)).href;
  // a blob stub, as in host.js: the app pages are cross-origin isolated
  const stub = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./tekla-worker.js', import.meta.url).href)};`], { type: 'text/javascript' }));
  const w = new Worker(stub, { type: 'module', name: 'model folder converter' });
  let fail = null;
  const done = new Promise((resolve, reject) => {
    fail = reject;
    w.onerror = () => reject(new Error('the converter did not start'));
    w.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.ready) { w.postMessage({ url, files, opts, size: MODULE_BYTES.tekla }); return; }   // posted before the worker's import ran, a message can be lost
      if (m.progress) { onProgress && onProgress(m.progress); return; }
      if (m.ok) resolve(m); else reject(Object.assign(new Error(m.error || 'converter error'), { trap: !!m.trap }));
    };
  }).finally(() => { w.terminate(); URL.revokeObjectURL(stub); });
  return { done, cancel: () => fail(Object.assign(new Error('cancelled'), { cancelled: true })) };
}
