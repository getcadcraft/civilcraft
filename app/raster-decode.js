/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer messages */
/**
 * raster-decode.js — the pixel work of raster.js on an open geotiff.js image, and the page's way to run it in
 * raster-worker.js (PERF.81 step 2). Decoding and resampling a large GeoTIFF held the page for about a second. No
 * imports: a Worker has no import map. Page and Worker run these same functions, so a file decodes to the same numbers
 * either way.
 *
 *   decoders.window(image, { c0, r0, c1, r1, step, nx, ny, tileHeight, nodata, dtype, scale, offset }, { signal, progress })
 *     → { z: Float64Array }          every step-th cell of the window (NaN = nodata, scale/offset applied)
 *   decoders.sample(image, { w, h, nodata, dtype, scale, offset }, { signal }) → { min, max }   of a w × h sample
 *   decoders.image(image, { width, height }) → { rgba: Uint8ClampedArray }   RGBA at that size (bilinear)
 *   await offPage(op, file, meta, { signal, progress, makeWorker }) → decoders[op]'s answer, worked out in a Worker;
 *     null when no Worker can do it here (the caller then runs decoders[op] on the page). `makeWorker` is for tests.
 */

export function tagArr(fd, name) {
  try { return fd.hasTag(name) ? Array.from(fd.getValue(name) || []) : null; } catch { return null; }
}

/** A cell's value: NaN for nodata, else scale and offset applied. */
export function cleanValue(src, v) {
  if (src.nodata != null && (v === src.nodata || (Number.isNaN(src.nodata) && Number.isNaN(v)))) return NaN;
  if (!Number.isFinite(v)) return NaN;
  // float32 files often store nodata as the float32 rounding of a double (−3.4028235e38): compare at float32 too
  if (src.nodata != null && src.dtype === 'float32' && Math.fround(src.nodata) === v) return NaN;
  return v * src.scale + src.offset;
}

const cancelled = () => Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
const aborted = (signal) => { if (signal?.aborted) throw cancelled(); };
const tick = () => new Promise((r) => setTimeout(r, 0));

export const decoders = {
  async window(image, src, { signal = null, progress = null } = {}) {
    const { c0, r0, c1, r1, step, nx, ny } = src, width = c1 - c0;
    const z = new Float64Array(nx * ny);
    const put = (row, data, rowInData) => {
      const j = (row - r0) / step, base = rowInData * width;
      for (let i = 0; i < nx; i++) z[j * nx + i] = cleanValue(src, data[base + i * step]);
    };
    // rows in bands of ≤ ~4 M cells; when the step skips whole bands of the file's blocks, read only the rows needed
    const bandRows = Math.max(1, Math.min(r1 - r0, Math.floor(4e6 / width)));
    if (step >= Math.max(8, src.tileHeight || 1)) {
      for (let j = 0; j < ny; j++) {
        aborted(signal);
        const row = r0 + j * step;
        const [data] = await image.readRasters({ window: [c0, row, c1, row + 1], samples: [0], signal: signal || undefined });
        put(row, data, 0);
        if (progress && j % 16 === 0) { progress(j / ny); await tick(); }
      }
    } else {
      for (let rs = r0; rs < r1; rs += bandRows) {
        aborted(signal);
        const re = Math.min(r1, rs + bandRows);
        const [data] = await image.readRasters({ window: [c0, rs, c1, re], samples: [0], signal: signal || undefined });
        for (let row = rs; row < re; row++) if ((row - r0) % step === 0) put(row, data, row - rs);
        if (progress) { progress((re - r0) / (r1 - r0)); await tick(); }
      }
    }
    aborted(signal);
    return { z };
  },

  async sample(image, src, { signal = null } = {}) {
    let min = Infinity, max = -Infinity;
    const [data] = await image.readRasters({ samples: [0], width: src.w, height: src.h, resampleMethod: 'nearest', signal: signal || undefined });
    for (let i = 0; i < data.length; i++) { const v = cleanValue(src, data[i]); if (v < min) min = v; if (v > max) max = v; }
    return { min, max };
  },

  async image(image, { width: w, height: h }) {
    const rgb = await image.readRGB({ width: w, height: h, enableAlpha: true, interleave: true, resampleMethod: 'bilinear' });
    const n = w * h, rgba = new Uint8ClampedArray(n * 4), ch = rgb.length / n;
    const bits = Math.max(...(tagArr(image.fileDirectory, 'BitsPerSample') || [8]));
    const k8 = bits > 8 ? 255 / (2 ** bits - 1) : 1;
    for (let i = 0; i < n; i++) {
      rgba[4 * i] = rgb[ch * i] * k8; rgba[4 * i + 1] = rgb[ch * i + 1] * k8; rgba[4 * i + 2] = rgb[ch * i + 2] * k8;
      rgba[4 * i + 3] = ch >= 4 ? rgb[ch * i + 3] * k8 : 255;
    }
    return { rgba };
  },
};

const START_MS = 15000;   // a Worker that says nothing for this long never loaded: the page decodes

/** One Worker per job, stopped when it has answered or the job is cancelled (its memory goes with it). */
export function offPage(op, file, meta, { signal = null, progress = null, makeWorker = null } = {}) {
  if (!makeWorker && (typeof Worker !== 'function' || typeof import.meta.resolve !== 'function')) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(cancelled()); return; }
    let w, geotiff;
    try {
      geotiff = import.meta.resolve('geotiff');   // the Worker has no import map: the page hands it the address
      w = makeWorker ? makeWorker() : new Worker(new URL('./raster-worker.js', import.meta.url), { type: 'module', name: 'raster decode' });
    } catch { resolve(null); return; }
    let over = false, start = 0;
    const onAbort = () => end(reject, cancelled());
    const end = (settle, value) => {
      if (over) return;
      over = true; clearTimeout(start); signal?.removeEventListener('abort', onAbort); w.terminate();
      settle(value);
    };
    start = setTimeout(() => end(resolve, null), START_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    w.onerror = (e) => { e?.preventDefault?.(); end(resolve, null); };
    w.onmessage = (e) => {
      const m = e.data;
      if (m.ready) clearTimeout(start);
      else if (m.progress !== undefined) progress?.(m.progress);
      else if (m.error !== undefined) end(reject, new Error(m.error));
      else end(resolve, m.result || null);   // no result: geotiff.js did not load in the Worker
    };
    try { w.postMessage({ op, geotiff, file, meta, progress: !!progress }); } catch { end(resolve, null); }
  });
}
