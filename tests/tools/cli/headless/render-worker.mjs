/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render-worker.mjs: one thread of model.mjs's renderer (MW.938). 'trace': this thread's rows (every n-th, so a thread never
 * writes a pixel another does) one sample at a time, through the app's reference path tracer, into shared sums; the first
 * sample always finishes (a whole picture), later ones stop at the deadline. 'denoise': its share of the denoiser's tiles.
 */
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const d = workerData;
const app = (file) => import(pathToFileURL(path.join(d.appDir, file)).href);

if (d.kind === 'trace') {
  const [{ makeTracer }, { SHARED }] = await Promise.all([app('render/pt-ref.js'), app('render/pt-ref-job.js')]);
  const s = d.shared;
  const pk = { header: s[SHARED.header], tris: s[SHARED.tris], attrs: s[SHARED.attrs], nodes: s[SHARED.nodes], mats: s[SHARED.mats], ldat: s[SHARED.ldat], textures: s[SHARED.textures] };
  const tracer = makeTracer(pk, { mask: s[SHARED.mask], caustics: false });
  let last = 0;
  outer: for (let sample = 0; sample < d.spp; sample++) {
    for (let y = d.k; y < d.h; y += d.n) {
      if (sample > 0 && d.deadline && Date.now() >= d.deadline) break outer;
      tracer.render({ spp: 1, s0: sample, accum: d.accum, aux: d.aux, x0: 0, y0: y, x1: d.w, y1: y + 1 });
    }
    if (Date.now() - last > 500 || sample === d.spp - 1) { last = Date.now(); parentPort.postMessage({ passes: sample + 1 }); }
  }
} else {
  const { readTza, unet } = await app('render/pt-denoise.js');
  const net = readTza(d.weights);
  for (let i = d.k; i < d.jobs.length; i += d.n) {
    const x = d.jobs[i];
    parentPort.postMessage({ tile: i, out: unet(net, x).d });
  }
}
parentPort.postMessage({ done: true });
