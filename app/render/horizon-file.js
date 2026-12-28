/* SPDX-License-Identifier: Apache-2.0 */
/**
 * horizon-file.js — reads a horizon picture (MW.1090) a person chose: PNG, JPEG or WebP only (no SVG), at most 64 MB, decoded with
 * createImageBitmap onto a canvas no wider (or higher) than 8192, then getImageData. The file is untrusted: the size and the type
 * are checked before it is decoded and the pixel count before it is drawn. Needs a browser (canvas); the rest of the renderer is DOM-free.
 *
 *   readHorizonFile(file) → Promise<{width, height, data: Uint8ClampedArray RGBA}>   rejects with an Error whose `code` is
 *   'too_big' | 'bad_type' | 'pixels' (the words render.horizon.too_big / bad_type / pixels) or the decoder's own message.
 */
export const MAX_HORIZON_BYTES = 64 * 1024 * 1024, MAX_HORIZON_SIDE = 8192, MAX_HORIZON_PIXELS = 100e6;

const fail = (code) => Object.assign(new Error(code), { code });
export async function readHorizonFile(file) {
  if (!file || file.size > MAX_HORIZON_BYTES) throw fail('too_big');
  if (!/\.(png|jpe?g|webp)$/i.test(file.name || '') || (file.type && !/^image\/(png|jpeg|webp)$/.test(file.type))) throw fail('bad_type');
  const bmp = await createImageBitmap(file);
  try {
    if (!(bmp.width > 0 && bmp.height > 0) || bmp.width * bmp.height > MAX_HORIZON_PIXELS) throw fail('pixels');
    const k = Math.min(1, MAX_HORIZON_SIDE / bmp.width, MAX_HORIZON_SIDE / bmp.height), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0, w, h);
    return { width: w, height: h, data: cx.getImageData(0, 0, w, h).data };
  } finally { bmp.close?.(); }
}
