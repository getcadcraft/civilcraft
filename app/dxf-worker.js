/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: worker plumbing; the reader's own messages come from dxf-model.js, with the page's strings sent in. */
/**
 * dxf-worker.js — readDxfModel (dxf-model.js) off the page, for dxf-read.js. One { file, strings } in. A big model comes
 * back without its long lists first ({ head, lists }), then each list (a block's entities, the objects) packed into typed
 * arrays (dwg/model-pack.js) and transferred a slice at a time, so the page never rebuilds all of it in one go.
 * Out: { ready }, then { model } | { head, lists } { list, chunk | items }… { done } | { error: { name, message } }.
 */
import { readDxfModel } from './dxf-model.js';
import { Packer, chunkBuffers, PackError } from './dwg/model-pack.js';

const SMALL = 3000, BUDGET = 25000, FALLBACK = 500;

function send(model) {
  const blocks = model.blocks, objects = model.objects;
  const lists = [];   // { kind, block, items }
  blocks.forEach((b, i) => { if (b.entities?.length) lists.push({ kind: 'entities', block: i, items: b.entities }); });
  if (objects.length) lists.push({ kind: 'objects', items: objects });
  if (lists.reduce((n, l) => n + l.items.length, 0) < SMALL) { self.postMessage({ model }); return; }
  const head = { ...model, blocks: blocks.map((b) => (b.entities ? { ...b, entities: [] } : b)), objects: [] };
  self.postMessage({ head, lists: lists.map((l) => ({ kind: l.kind, block: l.block })) });
  const packer = new Packer();
  lists.forEach((l, list) => {
    for (let i = 0; i < l.items.length;) {
      let chunk = null;
      try { chunk = packer.pack(l.items, i, l.items.length, BUDGET); } catch (e) { if (!(e instanceof PackError)) throw e; }
      if (chunk) { self.postMessage({ list, chunk }, chunkBuffers(chunk)); i += chunk.count; }
      else { const items = l.items.slice(i, i + FALLBACK); self.postMessage({ list, items }); i += items.length; }
    }
  });
  self.postMessage({ done: true });
}

self.onmessage = async (e) => {
  const { file, strings } = e.data;
  // the reader takes its words from globalThis.ccI18n; a worker has none, so it gets the page's few
  if (strings) globalThis.ccI18n = { has: (k) => Object.hasOwn(strings, k), t: (k, f = {}) => strings[k].replace(/\{([A-Za-z_]\w*)\}/g, (m, n) => (f[n] != null ? String(f[n]) : m)) };
  try { send(readDxfModel(await file.text())); } catch (err) { self.postMessage({ error: { name: err?.name || 'Error', message: String(err?.message || err) } }); }
};

self.postMessage({ ready: true });
