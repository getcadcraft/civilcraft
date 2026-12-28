/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: developer messages carried back to raster.js */
/**
 * raster-worker.js — decodes a GeoTIFF off the page (PERF.81 step 2). Started by raster-decode.js offPage, one job each;
 * never imported by a page.
 *
 * Message in:   { op: 'window'|'sample'|'image', geotiff (the library's address), file, meta, progress }
 * Messages out: { ready: true } · { progress: fraction } · { result } (typed arrays moved) · { error } ·
 *               {} when geotiff.js does not load here (the page decodes then)
 */
import { decoders } from './raster-decode.js';

self.onmessage = async (e) => {
  const { op, geotiff, file, meta, progress } = e.data;
  let fromBlob;
  try { ({ fromBlob } = await import(geotiff)); } catch { self.postMessage({}); return; }
  try {
    const image = await (await fromBlob(file)).getImage(0);
    const result = await decoders[op](image, meta, { progress: progress ? (f) => self.postMessage({ progress: f }) : null });
    self.postMessage({ result }, Object.values(result).filter(ArrayBuffer.isView).map((a) => a.buffer));
  } catch (err) { self.postMessage({ error: String(err?.message || err) }); }
};
self.postMessage({ ready: true });
