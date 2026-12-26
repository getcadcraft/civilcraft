#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-raster-worker.mjs — CivilCraft's GeoTIFF decoding off the page (PERF.81 step 2): raster-worker.js on a
 * real worker thread gives the same numbers as the same file decoded here (which is what a browser with no Worker does).
 *
 *   node bin/test-civilcraft-raster-worker.mjs [--build dev|x.y] [--verbose]
 *
 * Elevation windows (tiled deflate, striped, row by row), the sample the import dialog shows, pictures (8 and 16 bit, with
 * and without alpha, at full and reduced size), progress, cancel, a damaged file, and every way of falling back to the page.
 * The files are small ones made here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { Worker as Thread } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
if (fs.existsSync(path.join(APP, 'lang/en.json'))) (await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
// geotiff.js reads a File through FileReader (the page and its Workers have it; Node has Blob but not FileReader)
const READER = `globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onload?.(); }, (e) => { this.error = e; this.onerror?.(e); }); }
  abort() { this.onabort?.(new Error('aborted')); }
};`;
(0, eval)(READER);
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const CRS = await mod('crs.js');
CRS.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const R = await mod('raster.js');
const D = await mod('raster-decode.js');
const GW = await mod('geotiff-write.js');
const { fromBlob } = await import('geotiff');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (s) => console.log('\n== ' + s);
const same = (a, b) => !!a && !!b && a.constructor === b.constructor && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const caught = async (p) => { try { await p; return null; } catch (e) { return e; } };
const file = (bytes, name) => new File([bytes], name);

// ---------------------------------------------------------------- raster-worker.js on a worker thread
const threads = { started: 0, answered: 0, stopped: 0 };
const SHIM = `${READER}
const { parentPort, workerData } = require('node:worker_threads');
globalThis.self = { postMessage: (m, t) => parentPort.postMessage(m, t) };
import(workerData).then(() => parentPort.on('message', (data) => self.onmessage({ data })));`;
function makeWorker() {
  const th = new Thread(SHIM, { eval: true, workerData: pathToFileURL(path.join(APP, 'raster-worker.js')).href });
  threads.started++;
  const w = {
    postMessage: (m) => th.postMessage({ ...m, file: m.file.slice(0, m.file.size) }),   // Node clones a Blob, not every File
    terminate: () => { threads.stopped++; th.terminate(); },
  };
  th.on('message', (data) => { if (data.result) threads.answered++; w.onmessage?.({ data }); });
  th.on('error', (e) => w.onerror?.(e));
  return w;
}

// ---------------------------------------------------------------- the files
const W = 300, H = 200;
const values = new Float32Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) values[j * W + i] = (i * 7 + j * 13) % 101 === 0 ? GW.NODATA : 100 + Math.sin(i / 9) * 4 + j / 50;
const demBytes = async (opt) => GW.writeDemTiff({ width: W, height: H, gt: [500000, 2, 0, 3000000, 0, -2], values, epsg: 32614, ...opt });
const tiled = file(await demBytes({ tile: 64 }), 'tiled.tif');
const striped = file(await demBytes({ tiled: false, compress: 'none' }), 'striped.tif');

/** A picture: one uncompressed strip, 8 or 16 bit, RGB or RGBA, georeferenced, in EPSG:32614. */
function picture(w, h, bits, ch) {
  const data = bits === 16 ? new Uint16Array(w * h * ch) : new Uint8Array(w * h * ch);
  for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) % (2 ** bits);
  const tags = [];
  const put = (tag, type, list) => {
    const [size, set] = { 3: [2, 'setUint16'], 4: [4, 'setUint32'], 12: [8, 'setFloat64'] }[type];
    const bytes = new Uint8Array(list.length * size), dv = new DataView(bytes.buffer);
    list.forEach((v, i) => dv[set](i * size, v, true));
    tags.push({ tag, type, count: list.length, bytes });
  };
  put(256, 4, [w]); put(257, 4, [h]); put(258, 3, Array(ch).fill(bits)); put(259, 3, [1]); put(262, 3, [2]); put(273, 4, [0]);
  put(277, 3, [ch]); put(278, 4, [h]); put(279, 4, [data.byteLength]); put(284, 3, [1]);
  if (ch === 4) put(338, 3, [2]);
  put(33550, 12, [0.5, 0.5, 0]); put(33922, 12, [0, 0, 0, 500000, 3000000, 0]);
  put(34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 32614]);
  tags.sort((a, b) => a.tag - b.tag);
  let at = 8 + 2 + tags.length * 12 + 4;
  for (const tg of tags) if (tg.bytes.length > 4) { tg.at = at; at += tg.bytes.length + (tg.bytes.length & 1); }
  new DataView(tags.find((tg) => tg.tag === 273).bytes.buffer).setUint32(0, at, true);
  const out = new Uint8Array(at + data.byteLength), dv = new DataView(out.buffer);
  out.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, 8, true); dv.setUint16(8, tags.length, true);
  tags.forEach((tg, i) => {
    const e = 10 + i * 12;
    dv.setUint16(e, tg.tag, true); dv.setUint16(e + 2, tg.type, true); dv.setUint32(e + 4, tg.count, true);
    if (tg.at === undefined) out.set(tg.bytes, e + 8); else { dv.setUint32(e + 8, tg.at, true); out.set(tg.bytes, tg.at); }
  });
  out.set(new Uint8Array(data.buffer), at);
  return file(out, `picture-${bits}-${ch}.tif`);
}

section('elevation windows');
for (const [name, f, opt] of [
  ['tiled, the whole file', tiled, {}],
  ['tiled, a window at every 3rd cell', tiled, { c0: 17, r0: 11, c1: 251, r1: 190, step: 3 }],
  ['striped, row by row', striped, { step: 20 }],
]) {
  const src = await R.openRaster([f]);
  const here = [], there = [];
  const a = await R.readWindow(src, { ...opt, progress: (x) => here.push(x) });
  const before = threads.answered;
  const b = await R.readWindow(src, { ...opt, progress: (x) => there.push(x), makeWorker });
  ok(threads.answered === before + 1, name + ': the Worker answered');
  ok(same(a.z, b.z) && a.nx === b.nx && a.ny === b.ny && a.c0 === b.c0 && a.r0 === b.r0 && a.step === b.step, name + ': the same grid from the Worker');
  ok(here.length > 0 && JSON.stringify(here) === JSON.stringify(there), name + ': the same progress');
  ok(a.z.some(Number.isFinite), name + ': has elevations');
}

section('the sample the import dialog shows');
{
  const src = await R.openRaster([tiled]);
  const a = await R.sampleStats(src);
  src.stats = null;
  const before = threads.answered;
  const b = await R.sampleStats(src, { makeWorker });
  ok(threads.answered === before + 1 && JSON.stringify(a) === JSON.stringify(b) && Number.isFinite(a.min) && a.max > a.min, 'the same range from the Worker: ' + JSON.stringify(b));
}

section('pictures');
for (const [bits, ch] of [[8, 3], [8, 4], [16, 3]]) {
  const f = picture(90, 60, bits, ch), name = `${bits} bit, ${ch} channels`;
  const a = await R.readGeoImage(f);
  const before = threads.answered;
  const b = await R.readGeoImage(f, { makeWorker });
  ok(threads.answered === before + 1, name + ': the Worker answered');
  const rest = ({ rgba, ...o }) => JSON.stringify(o);
  ok(same(a.rgba, b.rgba) && a.rgba.length === 90 * 60 * 4 && rest(a) === rest(b), name + ': the same picture and placing from the Worker');
  const meta = { width: 37, height: 23 };   // as a picture over 16 M pixels is read: at a smaller size
  const small = await D.decoders.image(await (await fromBlob(f)).getImage(0), meta);
  const off = await D.offPage('image', f, meta, { makeWorker });
  ok(off && same(small.rgba, off.rgba) && off.rgba.length === 37 * 23 * 4, name + ': the same reduced picture from the Worker');
}

section('cancel');
{
  const src = await R.openRaster([striped]);
  const ctl = new AbortController();
  const err = await caught(R.readWindow(src, { step: 16, signal: ctl.signal, progress: () => ctl.abort(), makeWorker }));
  ok(err?.name === 'AbortError', 'cancel while the Worker reads → AbortError');
  const started = threads.started;
  const early = await caught(R.readWindow(src, { signal: ctl.signal, makeWorker }));
  ok(early?.name === 'AbortError' && threads.started === started, 'cancelled before it starts → AbortError, no Worker');
}

section('a damaged file');
{
  const cut = file((await demBytes({ tile: 64 })).slice(0, -400), 'cut.tif');
  const src = await R.openRaster([cut]);
  const a = await caught(R.readWindow(src, {}));
  const before = threads.started;
  const b = await caught(R.readWindow(src, { makeWorker }));
  ok(a && b && threads.started === before + 1 && a.message === b.message, 'the same words from the Worker: ' + (b?.message || 'no error'));
}

section('falling back to the page');
{
  const src = await R.openRaster([tiled]);
  const want = (await R.readWindow(src, {})).z;
  const stand = (answer) => () => { const w = { postMessage: () => setTimeout(() => answer(w), 0), terminate() {} }; return w; };
  for (const [name, make] of [
    ['no Worker can be made', () => { throw new Error('blocked'); }],
    ['the Worker does not load', stand((w) => w.onerror({ message: 'failed to load' }))],
    ['geotiff.js does not load in it', stand((w) => w.onmessage({ data: {} }))],
    ['the message cannot be sent', () => ({ postMessage() { throw new Error('clone'); }, terminate() {} })],
  ]) {
    const g = await R.readWindow(src, { makeWorker: make });
    ok(same(g.z, want), name + ' → the page reads the same grid');
  }
}
ok(threads.started === threads.stopped, `every Worker was stopped (${threads.started} started, ${threads.stopped} stopped)`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
