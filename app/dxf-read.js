/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dxf-read.js — readDxfAsync(file) → Promise<model>: the model readDxfModel (dxf-model.js) gives, read in a module worker
 * (dxf-worker.js) so a big drawing no longer freezes the page (PERF.81 step 2). One worker per file, ended when it has
 * answered. Where no worker can be used (none here, it cannot load or start, it dies), the file is read on the page as
 * before. A file the reader refuses is refused with the reader's own message, without a second try.
 */
import { readDxfModel, MESSAGES } from './dxf-model.js';
import { Unpacker } from './dwg/model-pack.js';

const START_MS = 15000;

export async function readDxfAsync(file, { makeWorker = null } = {}) {
  return (await offPage(file, makeWorker)) || readDxfModel(await file.text());
}

/** The reader's messages in the page's language, or null (no catalog: the worker speaks English). */
function strings() {
  const i18n = globalThis.ccI18n, out = {};
  for (const k of Object.keys(MESSAGES)) if (i18n?.has?.(k)) out[k] = i18n.t(k, { line: '{line}' });
  return Object.keys(out).length ? out : null;
}

/** → the model, or null when the page has to read the file itself. */
function offPage(file, makeWorker) {
  if (!makeWorker && typeof Worker !== 'function') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    let w;
    try { w = makeWorker ? makeWorker() : new Worker(new URL('./dxf-worker.js', import.meta.url), { type: 'module', name: 'dxf read' }); } catch { resolve(null); return; }
    let model = null, targets = null;
    const unpacker = new Unpacker();
    const end = (settle, value) => { clearTimeout(timer); w.onmessage = null; w.terminate(); settle(value); };
    const timer = setTimeout(() => end(resolve, null), START_MS);
    w.onmessage = ({ data: m }) => {
      try {
        if (m.ready) clearTimeout(timer);
        else if (m.error) end(reject, Object.assign(new Error(m.error.message), { name: m.error.name }));
        else if (m.head) { model = m.head; targets = m.lists.map((l) => (l.kind === 'objects' ? model.objects : model.blocks[l.block].entities)); }
        else if (m.chunk || m.items) { for (const item of m.chunk ? unpacker.unpack(m.chunk) : m.items) targets[m.list].push(item); }
        else end(resolve, m.model || (m.done ? model : null));
      } catch { end(resolve, null); }
    };
    w.onerror = (e) => { e?.preventDefault?.(); end(resolve, null); };
    try { w.postMessage({ file, strings: strings() }); } catch { end(resolve, null); }
  });
}
