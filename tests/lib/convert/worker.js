/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the loader's own words are developer errors, format names and report ids; what a person reads is worded by each app. */
/**
 * worker.js — the converter in a Web Worker, so opening a big file never freezes the page (CVT.1).
 *
 *   const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
 *   w.postMessage({ id: 1, op: 'init', base: '/assets/convert/wasm/' });
 *   w.postMessage({ id: 2, op: 'open', bytes, name: 'part.stp' }, [bytes.buffer]);   // -> { id, ok, doc, summary }
 *   w.postMessage({ id: 3, op: 'save', doc, format: 'step' });                         // -> { id, ok, bytes }
 *   ops: init, open, json, measure, validate, save, close. Progress: { id, progress: { phase, module, bytes, total } }.
 * Errors come back as { id, ok: false, error }.
 */
import { createConverter } from './convert.js';

let cv = null;
const docs = new Map();
let next = 1;

self.onmessage = async (ev) => {
  const m = ev.data || {};
  const reply = (body, transfer) => self.postMessage({ id: m.id, ...body }, transfer || []);
  const onProgress = (progress) => self.postMessage({ id: m.id, progress });
  try {
    if (m.op === 'init') {
      cv = createConverter({ base: m.base });
      return reply({ ok: true });
    }
    if (!cv) throw new Error('worker: init first');
    if (m.op === 'open') {
      const doc = await cv.open(m.bytes, { name: m.name, module: m.module, onProgress });
      const h = next++;
      docs.set(h, doc);
      return reply({ ok: true, doc: h, module: doc.module, summary: doc.summary });
    }
    const doc = docs.get(m.doc);
    if (!doc) throw new Error('worker: no such document');
    if (m.op === 'json') return reply({ ok: true, json: await doc.json() });
    if (m.op === 'measure') return reply({ ok: true, measure: await doc.measure() });
    if (m.op === 'validate') return reply({ ok: true, validate: await doc.validate() });
    if (m.op === 'save') {
      const bytes = await doc.save(m.format, { onProgress });
      return reply({ ok: true, bytes }, [bytes.buffer]);
    }
    if (m.op === 'close') { doc.close(); docs.delete(m.doc); return reply({ ok: true }); }
    throw new Error('worker: unknown op ' + m.op);
  } catch (e) {
    reply({ ok: false, error: String((e && e.message) || e) });
  }
};
