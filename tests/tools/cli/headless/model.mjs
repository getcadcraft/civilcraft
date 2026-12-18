/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.mjs: a ModelCraft model to a picture with no window and no graphics card (MW.938).
 *
 *   const r = await renderModel(file, { width, height, samples, seconds, scene, denoise, threads, format, onProgress, companion })
 *     → { bytes, format, width, height, samples, seconds, ms, traceMs, mean: [r, g, b] (0…255), threads, denoised, scene, notes }
 *
 * No second renderer: the model is read by ModelCraft's own readers (.modelcraft, glTF / GLB, OBJ), turned into the scene
 * by its adapter (render-mc.js), packed by the path tracer's packer (render/pt-pack.js) and traced by the reference path
 * tracer (render/pt-ref.js) in worker threads (render-worker.mjs), then denoised and graded as the Render dialog does. Every
 * module is loaded from the app's own folder (apps.mjs); nothing is copied here.
 *
 * The camera is the file's saved view (or a saved scene, by name or number), else the whole model framed from the usual
 * three-quarter direction. Render settings are the ones saved in the file (sky, exposure, ground, sun …). The samples
 * differ pixel by pixel from the window's graphics-card picture; the light they converge to is the same.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { load, appDir, vendorDir } from './apps.mjs';

export const MODEL_INPUTS = ['modelcraft', 'json', 'gltf', 'glb', 'obj'];
export const RENDER_OUTPUTS = ['png', 'exr'];
export const MAX_SIDE = 8192;
export const MAX_SAMPLES = 16384;
const DEFAULT_SIZE = [1280, 720];
const MAX_INPUT = 200 * 1048576;

const extOf = (p) => path.extname(String(p)).slice(1).toLowerCase();

/**
 * A file named beside a glTF or OBJ (its .bin, .mtl or a texture): by its base name, in the model's own folder only, so
 * nothing outside it is read. `companion(path)` may refuse or answer otherwise (the assistant tools confine paths).
 */
function companions(dir, companion) {
  return async (uri) => {
    let name = String(uri).split(/[\\/]/).pop();
    try { name = decodeURIComponent(name); } catch { /* as written */ }
    if (!name || name === '.' || name === '..') return null;
    let p = path.join(dir, name);
    try {
      if (companion) p = companion(p);
      else if (path.dirname(fs.realpathSync(p)) !== fs.realpathSync(dir)) return null;   // a link leading elsewhere
      if (!p || fs.statSync(p).size > MAX_INPUT) return null;
      return new Uint8Array(fs.readFileSync(p));
    } catch { return null; }
  };
}

/** A picture (PNG or JPEG) as RGBA rows top-down, or null when it cannot be read here. */
async function readPicture(base64) {
  const bytes = new Uint8Array(Buffer.from(String(base64), 'base64'));
  const [P, J] = await Promise.all([load('modelcraft', 'raster/png.js'), load('modelcraft', 'raster/jpeg.js')]);
  let im;
  try { im = P.isPng(bytes) ? await P.readPng(bytes) : J.isJpeg(bytes) ? J.readJpeg(bytes) : null; } catch { return null; }
  if (!im) return null;
  const n = im.w * im.h, c = im.channels, data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const g = c < 3;
    data[i * 4] = im.data[i * c];
    data[i * 4 + 1] = im.data[i * c + (g ? 0 : 1)];
    data[i * 4 + 2] = im.data[i * c + (g ? 0 : 2)];
    data[i * 4 + 3] = c === 4 || c === 2 ? im.data[i * c + c - 1] : 255;
  }
  return { w: im.w, h: im.h, data };
}

/** The file → { model, cam, style, view (the saved view's object), notes }. */
export async function openModelFile(file, { companion = null } = {}) {
  const ext = extOf(file);
  if (!MODEL_INPUTS.includes(ext)) throw new Error('A model is a .modelcraft, .gltf, .glb or .obj file: ' + file);
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error(file + ' is not a file.');
  if (st.size > MAX_INPUT) throw new Error(file + ' is larger than 200 MB.');
  const [M, C, mats, shading, images] = await Promise.all([load('modelcraft', 'model.js'), load('modelcraft', 'camera.js'), load('modelcraft', 'render/materials.js'), load('modelcraft', 'shading/doc.js'), load('modelcraft', 'shading/images.js')]);
  const model = new M.Model(), cam = new C.Camera(), notes = [];
  mats.setDocumentMaterials([]); mats.setDocumentDecals([]);   // nothing left from a file rendered before
  let view = null;
  const bytes = new Uint8Array(fs.readFileSync(file));
  const name = path.basename(file).replace(/\.[^.]+$/, '');
  if (ext === 'modelcraft' || ext === 'json') {
    let j;
    try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error(file + ' is not a ModelCraft model (it is not readable JSON).'); }
    if (!j || j.format !== 'modelcraft') throw new Error(file + ' is not a ModelCraft model.');
    model.setImages(j.images);
    model.load(j);
    const table = new shading.MaterialTable({ resolveImage: async (key) => {
      if (!key.startsWith('img:')) return null;
      const im = model.images.get(key.slice(4));
      const px = im ? await readPicture(im.data) : null;
      return px ? images.resample(px, true) : null;
    } });
    table.load(j.materials || null);
    await table.prepare();
    view = j.view && typeof j.view === 'object' ? j.view : null;
  } else {
    const resolve = companions(path.dirname(path.resolve(file)), companion);
    if (ext === 'obj') {
      const { readObj, importObj } = await load('modelcraft', 'io/obj.js');
      const obj = await readObj(bytes, { resolve });
      model.change('import', (m) => { const x = importObj(m, obj, name); m.place(m.root, x.def.id, identity()); return x; });
    } else {
      const { readGltf, parseContainer } = await load('modelcraft', 'io/gltf-read.js');
      const { importGltfScene } = await load('modelcraft', 'io/gltf-import.js');
      const { json } = parseContainer(bytes);
      if ([].concat(json.extensionsRequired || []).includes('KHR_draco_mesh_compression')) throw new Error('This glTF uses Draco compression, which needs a window to unpack. Save it without compression.');
      const meshoptDir = vendorDir('meshoptimizer');
      const decoder = meshoptDir && ['meshopt_decoder.mjs', 'meshopt_decoder.module.js'].map((f) => path.join(meshoptDir, f)).find((p) => fs.existsSync(p));
      const scene = await readGltf(bytes, { resolve, meshopt: decoder ? async () => (await import(decoder)).MeshoptDecoder : undefined });
      model.change('import', (m) => { const x = importGltfScene(m, scene, name); m.place(m.root, x.def.id, identity()); return x; });
    }
  }
  return { model, cam, style: null, view, notes };
}

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Put the camera where the picture is taken from: a saved scene, else the file's view, else the whole model framed. */
export async function aim(opened, { scene = null, width, height }) {
  const { model, cam, view } = opened;
  const { cleanScene } = await load('modelcraft', 'model.js');
  let style = null, sceneName = null;
  cam.setSize(width, height);
  if (scene !== null && scene !== undefined && scene !== '') {
    const list = model.scenes || [], want = String(scene);
    let i = list.findIndex((s) => String(s.name).toLowerCase() === want.toLowerCase());
    if (i < 0 && /^[1-9]\d*$/.test(want)) i = Number(want) - 1;
    const s = list[i];
    if (!s) throw new Error('No scene ' + JSON.stringify(want) + '. Scenes: ' + (list.map((x) => x.name).join(', ') || 'none') + '.');
    if (s.vis) model.applyVis(s.vis);
    cam.set(s.cam); style = s.style; sceneName = s.name;
  } else {
    const v = view && cleanScene({ name: 'v', cam: view.cam, style: view.style });
    if (v) { cam.set(v.cam); style = v.style; }
  }
  const bb = model.bbox();
  if (!sceneName && !(view && view.cam)) cam.fit(bb);
  cam.setSize(width, height);
  cam.clip(bb ? Math.max(Math.hypot(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) / 2, 1) : 5);
  return { style: style || cleanScene({ name: 'v', cam: cam.toJSON(), style: {} }).style, sceneName };
}

const share = (a) => {
  const src = ArrayBuffer.isView(a) ? a : new Uint32Array(a);
  const out = new src.constructor(new SharedArrayBuffer(src.byteLength));
  out.set(src);
  return out;
};

/** Run one job in `n` workers; resolves when all are done. */
function inWorkers(n, data, onMessage, signal = null) {
  const url = new URL('./render-worker.mjs', import.meta.url);
  const workers = [];
  let stop = null;
  const stopped = new Promise((_, reject) => { stop = () => reject(signal.reason instanceof Error ? signal.reason : new Error('The render was stopped.')); });
  if (signal?.aborted) return Promise.reject(new Error('The render was stopped.'));
  signal?.addEventListener('abort', stop, { once: true });
  const all = Promise.all(Array.from({ length: n }, (_, k) => new Promise((resolve, reject) => {
    const w = new Worker(url, { workerData: { ...data, k, n } });
    workers.push(w);
    let done = false;
    w.on('message', (m) => { if (m.done) { done = true; resolve(m); } else onMessage?.(k, m); });
    w.on('error', reject);
    w.on('exit', (code) => { if (!done) reject(new Error('A render thread stopped (' + code + ').')); });
  })));
  return Promise.race([all, stopped]).finally(() => { signal?.removeEventListener('abort', stop); for (const w of workers) w.terminate(); });
}

export const defaultThreads = () => Math.max(1, Math.min(32, os.availableParallelism ? os.availableParallelism() : os.cpus().length));

export async function renderModel(file, o = {}) {
  const t0 = Date.now();
  const format = String(o.format || 'png').toLowerCase();
  if (!RENDER_OUTPUTS.includes(format)) throw new Error('The picture is written as .png or .exr.');
  const whole = (v, lo, hi, label) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(label + ' is a whole number from ' + lo + ' to ' + hi + '.'); return n; };
  let w = o.width === undefined ? null : whole(o.width, 16, MAX_SIDE, 'Width');
  let h = o.height === undefined ? null : whole(o.height, 16, MAX_SIDE, 'Height');
  if (w === null && h === null) [w, h] = DEFAULT_SIZE;
  else if (w === null) w = Math.min(MAX_SIDE, Math.round((h * DEFAULT_SIZE[0]) / DEFAULT_SIZE[1]));
  else if (h === null) h = Math.max(16, Math.round((w * DEFAULT_SIZE[1]) / DEFAULT_SIZE[0]));
  const seconds = o.seconds === undefined ? 0 : Number(o.seconds);
  if (!(seconds >= 0) || seconds > 86400) throw new Error('Seconds is a time from 0 to 86400.');
  const threads = o.threads === undefined ? defaultThreads() : whole(o.threads, 1, 64, 'Threads');

  const opened = await openModelFile(file, o);
  const [looks, pack, ref, sampler, job, spec, mix, camera, out, denoiser] = await Promise.all(['render/looks.js', 'render/pt-pack.js', 'render/pt-ref.js', 'render/pt-sampler.js', 'render/pt-ref-job.js', 'render/pt-spec.js', 'render/pt-mix.js', 'render/pt-camera.js', 'render/pt-output.js', 'render/pt-denoise.js'].map((f) => load('modelcraft', f)));
  const { mcScene } = await load('modelcraft', 'render-mc.js');
  const saved = opened.view && typeof opened.view.render === 'object' ? opened.view.render : {};
  const settings = looks.cleanSettings({ ...saved, mode: 'hq' });
  settings.caustics = false;   // light paths need one thread; the tiles here cannot trace them
  if (typeof o.denoise === 'boolean') settings.denoise = o.denoise;
  const target = o.samples === undefined ? looks.QUALITY[settings.quality] : whole(o.samples, 1, MAX_SAMPLES, 'Samples');
  const { style, sceneName } = await aim(opened, { scene: o.scene, width: w, height: h });
  const notes = opened.notes.slice();

  const scene = mcScene(opened.model, opened.cam, style, settings);
  let pk;
  try {
    if (!scene.items.some((it) => !it.lines)) throw new Error('There is nothing to render in this model.');
    // the model's own pictures, as the window hands them to the packer: 512 × 512 layers, rows bottom-up
    const pixels = new Map(), images = await load('modelcraft', 'shading/images.js');
    let unread = 0;
    for (const it of scene.items) {
      const want = [];
      if (it.look && it.look.startsWith('img:')) want.push([it.look, it.look.slice(4)]);
      if (it.maps && !(it.look || '').startsWith('mat:')) for (const id of [it.maps.normal, it.maps.occlusion]) if (id) want.push(['map:' + id, id]);
      for (const [key, id] of want) {
        if (pixels.has(key)) continue;
        const im = scene.images && scene.images[id];
        const px = im ? await readPicture(im.data) : null;
        if (!px) { unread++; pixels.set(key, null); continue; }
        const layer = images.resample(px, true).data;
        for (let i = 3; i < layer.length; i += 4) layer[i] = 255;
        pixels.set(key, layer);
      }
    }
    if (unread) notes.push(unread + ' picture(s) in the model are not PNG or JPEG files that can be read here: those faces are plain.');
    pk = pack.packScene(scene, settings, { w, h, images: pixels });
  } finally { scene.dispose(); }

  const n = w * h, stride = pk.auxStride || 0;
  const accum = new Float64Array(new SharedArrayBuffer(n * 4 * 8));
  const aux = stride ? new Float64Array(new SharedArrayBuffer(n * stride * 4 * 8)) : null;
  const shared = job.shareable(pk, sampler.blueNoise());
  for (const key of Object.keys(shared)) shared[key] = share(shared[key]);
  const nThreads = Math.min(threads, h);
  const passes = new Array(nThreads).fill(0);
  const traceStart = Date.now();
  let told = 0;
  await inWorkers(nThreads, { kind: 'trace', appDir: appDir('modelcraft'), shared, accum, aux, w, h, spp: target, deadline: seconds > 0 ? traceStart + seconds * 1000 : 0 }, (k, m) => {
    passes[k] = m.passes;
    const low = Math.min(...passes);
    if (low > told) { told = low; o.onProgress?.({ stage: 'trace', samples: low, of: target, ms: Date.now() - traceStart }); }
  }, o.signal);
  const traceMs = Date.now() - traceStart;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += accum[i * 4 + 3];
  const samples = Math.round((sum / n) * 10) / 10;

  const hu = new Uint32Array(pk.header);
  const exposure = camera.cameraStops(settings), wb = camera.whiteBalance(settings.whiteBalance);
  const layers = { w, h, accum, aux, stride, nElements: hu[spec.HW.ELEMENTS], groups: pk.groups, objOfId: pk.objOfId, twoLevel: pk.twoLevel, exposure, wb };
  let denoised = false;
  if (settings.denoise && aux && layers.nElements >= 2) {
    o.onProgress?.({ stage: 'denoise' });
    try { layers.denoised = await denoiseInWorkers(denoiser, layers, threads, o.signal); denoised = true; } catch (e) { if (o.signal?.aborted) throw e; notes.push('Not smoothed (' + (e.message || e) + '): the picture keeps its grain.'); }
  }
  const rgba = mix.compose(layers, settings.mix, { exposure, wb, post: settings.post, lut: null });
  const rgb = new Uint8Array(n * 3), mean = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { rgb[i * 3 + k] = rgba[i * 4 + k]; mean[k] += rgba[i * 4 + k]; }
  const bytes = format === 'exr' ? out.exrBytes(layers, { samples: Math.round(samples), app: 'ModelCraft' }) : out.pngBytes(w, h, rgb);
  return { bytes, format, width: w, height: h, samples, asked: target, seconds, traceMs, ms: Date.now() - t0, threads: nThreads, denoised, ...(sceneName ? { scene: sceneName } : {}), mean: mean.map((v) => Math.round((v / n) * 100) / 100), notes };
}

/** The window's denoiser network, its tiles spread over worker threads. */
async function denoiseInWorkers(D, L, threads, signal) {
  const vendor = vendorDir('oidn-weights');
  const file = vendor && path.join(vendor, 'rt_hdr_alb_nrm_small.tza');
  if (!file || !fs.existsSync(file)) throw new Error('the denoiser\'s weights are not in this copy of the tools');
  const { w, h, accum, aux, stride } = L, n = w * h;
  const lin = new Float32Array(n * 3), alb = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = accum[i * 4 + 3] || 1, g = aux[i * stride * 4 + 3] || 1;
    for (let k = 0; k < 3; k++) { lin[i * 3 + k] = accum[i * 4 + k] / c; alb[i * 3 + k] = aux[(i * stride) * 4 + k] / g; nrm[i * 3 + k] = aux[(i * stride + 1) * 4 + k] / g; }
  }
  const { input, scale } = D.prepare(lin, alb, nrm, w, h), out3 = new Float32Array(3 * n), tiles = D.tilesFor(w, h, 256, 96);
  const weights = share(new Uint8Array(fs.readFileSync(file)));
  const jobs = tiles.map((t) => D.tileInput(input, w, h, t));
  const nT = Math.min(threads, jobs.length);
  await inWorkers(nT, { kind: 'denoise', appDir: appDir('modelcraft'), weights, jobs }, (k, m) => {
    const x = jobs[m.tile];
    D.placeTile(out3, w, h, tiles[m.tile], m.out, x.w, x.h);
  }, signal);
  return D.finish(out3, w, h, scale);
}
