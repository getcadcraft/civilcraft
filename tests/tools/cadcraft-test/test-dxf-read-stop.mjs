#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MW.1114: Stop while a drawing is read. Node only: dxf-read-async.js with a stand-in Worker (the real worker needs a browser) and with
 * the page-thread path. Checks: a signal already aborted rejects with `stopped` before anything is sent; Stop while the worker reads
 * rejects that read with `stopped`, ends the worker (terminate), a late message of it reaches nothing, and the next read of the same
 * bytes starts a fresh worker (the locale sent again) and gives the same drawing as before; onProgress ends at total; reads that pass no
 * signal behave as before.   node tools/cadcraft-test/test-dxf-read-stop.mjs
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };

const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });

// a stand-in Worker: answers like dxf-worker.js (head, then 2 items at a time, then done), one message every few ms
const made = [];
globalThis.Worker = class {
  constructor() { this.l = { message: [], error: [] }; this.timers = []; this.sent = []; this.terminated = false; made.push(this); setTimeout(() => this.emit('message', { ready: true }), 1); }
  addEventListener(k, f) { (this.l[k] ||= []).push(f); }
  removeEventListener(k, f) { this.l[k] = (this.l[k] || []).filter((x) => x !== f); }
  emit(k, data) { for (const f of [...(this.l[k] || [])]) f({ data }); }
  postMessage(m) {
    this.sent.push(m);
    if (!m.id) return;
    const say = (d, ms) => this.timers.push(setTimeout(() => { if (!this.terminated) this.emit('message', { id: m.id, ...d }); }, ms));
    say({ head: { entities: [], meta: {} }, lists: [{ n: 6 }] }, 2);
    for (let i = 0; i < 3; i++) say({ list: 0, items: [{ t: 'line', i: i * 2 }, { t: 'line', i: i * 2 + 1 }] }, 10 + i * 20);
    say({ done: true }, 80);
  }
  terminate() { this.terminated = true; this.timers.forEach(clearTimeout); }
};
const R = await load('dxf-read-async.js');
const bytes = new TextEncoder().encode('0\nEOF\n');
const opts = { from: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stopped = (p) => p.then(() => null, (e) => e);

// no signal: as before
const base = await R.readDxfAsync(bytes, opts);
ok(base.drawing.entities.length === 6 && made.length === 1, 'a read with no signal gives its 6 objects from one worker');

// onProgress ends at total
const seen = []; const again = await R.readDxfAsync(bytes, { ...opts, onProgress: (d, t) => seen.push([d, t]) });
ok(seen.length >= 2 && seen[0][0] === 0 && seen.every((s) => s[1] === 6) && seen.at(-1)[0] === 6, 'onProgress runs from 0 to the total', JSON.stringify(seen));
ok(made.length === 1, 'the worker is kept between reads');

// already aborted: rejects before anything is sent
const c0 = new AbortController(); c0.abort();
const sentBefore = made[0].sent.length;
const e0 = await stopped(R.readDxfAsync(bytes, { ...opts, signal: c0.signal }));
ok(e0?.stopped === true && !e0.workerDied && made[0].sent.length === sentBefore && !made[0].terminated, 'an aborted signal rejects with stopped and sends nothing');

// Stop while it reads
const c1 = new AbortController();
const p1 = stopped(R.readDxfAsync(bytes, { ...opts, signal: c1.signal, onProgress: () => {} }));
await sleep(25); c1.abort();
const e1 = await p1;
ok(e1?.stopped === true && !e1.workerDied, 'Stop while the worker reads rejects with stopped');
ok(made[0].terminated, 'the worker was ended');
made[0].emit('message', { id: 99, done: true }); made[0].emit('error', {});   // a late word of the old worker: nothing happens
await sleep(5);

// the next read: fresh worker, locale again, same drawing
const after = await R.readDxfAsync(bytes, opts);
ok(made.length === 2 && made[1].sent.some((m) => m.lang) === !!(I18n.catalog && I18n.catalog()), 'the next read starts a fresh worker (locale sent again)');
ok(JSON.stringify(after.drawing) === JSON.stringify(base.drawing), 'a later read of the same bytes gives the same drawing as before');

// two reads, one stopped: the other goes on and the worker stays
const ca = new AbortController();
const pa = stopped(R.readDxfAsync(bytes, { ...opts, signal: ca.signal })), pb = R.readDxfAsync(bytes, opts);
await sleep(25); ca.abort();
const [ea, rb] = [await pa, await pb];
ok(ea?.stopped === true && rb.drawing.entities.length === 6 && !made.at(-1).terminated, 'stopping one of two reads leaves the other to finish');

// the page-thread path (small file, no worker): signal checked before and after
const c2 = new AbortController(); c2.abort();
ok((await stopped(R.readDxfAsync(bytes, { signal: c2.signal })))?.stopped === true, 'the page-thread read honours an aborted signal');
const seen2 = []; const small = await R.readDxfAsync(bytes, { onProgress: (d, t) => seen2.push([d, t]) });
ok(!!small.drawing && seen2.at(-1)?.[0] === seen2.at(-1)?.[1], 'the page-thread read ends its progress at total');

console.log(`dxf-read-stop: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
