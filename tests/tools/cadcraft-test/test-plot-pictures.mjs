#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plot-pictures.mjs (MW.192): the BMP and TIFF a plot is saved as (dev/plot-pictures.js), read back by our own
 * readers (pictures.js decodeBmp, raster/tiff.js readTiff), and the JPEG resolution header.
 *   node tools/cadcraft-test/test-plot-pictures.mjs      Node only, a second.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };

const P = await load('plot-pictures.js'), { decodeBmp } = await load('pictures.js'), { readTiff } = await load('raster/tiff.js'), { pngSize } = await load('plot.js');

/** A pixel block where every pixel differs from its neighbours, so a swapped row or channel shows. */
function block(w, h) {
  const d = new Uint8Array(w * h * 4), rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, c = [(x * 37 + 1) & 255, (y * 53 + 2) & 255, (x + y * 7 + 3) & 255];
    d.set([...c, 255], k * 4); rgb.set(c, k * 3);
  }
  return { rgb, read: (y, n) => d.subarray(y * w * 4, (y + n) * w * 4) };
}
const join = (parts) => new Uint8Array(Buffer.concat(parts));
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

for (const [w, h] of [[1, 1], [2, 3], [3, 2], [5, 4], [7, 600], [8, 257]]) {   // odd widths for the row padding; over one band of rows
  const px = block(w, h), name = w + ' x ' + h;
  const bmp = join(P.bmpParts(w, h, 300, px.read)), dv = new DataView(bmp.buffer, bmp.byteOffset), stride = Math.ceil(w * 3 / 4) * 4;
  ok(bmp.length === 54 + stride * h && bmp.length === P.pictureFileSize('bmp', w, h) && dv.getUint32(2, true) === bmp.length, name + ' BMP: rows padded to 4 bytes, size in the header', bmp.length);
  ok(dv.getUint16(28, true) === 24 && dv.getUint32(30, true) === 0 && dv.getInt32(22, true) === h, name + ' BMP: 24-bit, uncompressed, bottom-up');
  ok(dv.getInt32(38, true) === 11811 && dv.getInt32(42, true) === 11811, name + ' BMP: 300 dpi is 11811 pixels per meter', dv.getInt32(38, true));
  const b = decodeBmp(bmp);
  ok(b && b.w === w && b.h === h && same(b.rgb, px.rgb), name + ' BMP reads back the same pixels');
  const tif = join(P.tiffParts(w, h, 150, px.read)), t = readTiff(tif);
  ok(tif.length === P.pictureFileSize('tiff', w, h), name + ' TIFF: size as foretold', tif.length);
  ok(t.w === w && t.h === h && t.channels === 3 && same(t.data, px.rgb), name + ' TIFF reads back the same pixels');
  ok(t.dpi && t.dpi.x === 150 && t.dpi.y === 150, name + ' TIFF reads back 150 dpi', JSON.stringify(t.dpi));
}
// see-through is laid over white: fully clear is white, half black is mid grey
const clear = () => new Uint8Array([0, 0, 0, 0, 0, 0, 0, 128]);
ok(same(readTiff(join(P.tiffParts(2, 1, 72, clear))).data, [255, 255, 255, 127, 127, 127]), 'TIFF: white behind');
ok(same(decodeBmp(join(P.bmpParts(2, 1, 72, clear))).rgb, [255, 255, 255, 127, 127, 127]), 'BMP: white behind');

ok(P.pictureDpi('') === 300 && P.pictureDpi('abc') === 300 && P.pictureDpi(10) === 72 && P.pictureDpi(5000) === 1200 && P.pictureDpi('150') === 150, 'dpi: 72 to 1200, 300 when empty');
ok(P.jpegQuality(undefined) === 90 && P.jpegQuality(0) === 1 && P.jpegQuality(250) === 100 && P.jpegQuality('75') === 75, 'quality: 1 to 100, 90 when empty');
const a4 = (d) => pngSize(297, 210, d);
ok(a4(150).w === 1754 && a4(150).h === 1240 && a4(300).w === 3508 && a4(300).h === 2480 && !a4(300).capped, 'A4 landscape pixel sizes at 150 and 300 dpi');
const huge = pngSize(1189, 841, 1200);
ok(huge.capped && P.pictureFileSize('bmp', huge.w, huge.h) < P.MAX_PICTURE_BYTES && P.pictureFileSize('tiff', huge.w, huge.h) < P.MAX_PICTURE_BYTES, 'the size cap holds an A0 at 1200 dpi under 1 GB');
ok(P.pictureFileSize('tiff', 20000, 20000) > P.MAX_PICTURE_BYTES, 'a 400 megapixel TIFF would be over the limit');

const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const j = P.jfifDensity(jpg, 600);
ok(j[13] === 1 && (j[14] << 8 | j[15]) === 600 && (j[16] << 8 | j[17]) === 600 && j.length === jpg.length && jpg[13] === 0, 'JPEG: 600 dpi written in the JFIF header, the input untouched');
const other = new Uint8Array(30).fill(1);
ok(P.jfifDensity(other, 300) === other, 'a file with no JFIF header is left as it is');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
