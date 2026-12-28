#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.1363: gif-read.js against files made by gif-write.js and by hand (interlace, disposal 2 and 3, deferred clear).   node tools/modelcraft-test/test-gif-read.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGif, interlaceRows } from '../../public_html/assets/apps/modelcraft/dev/gif-read.js';
import { gifBytes, gifEncoder, gifPalette } from '../../public_html/assets/apps/modelcraft/dev/gif-write.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const solid = (w, h, c) => { const f = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < f.length; i += 4) f.set(c, i); return f; };
const at = (f, w, x, y) => [...f.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];

t('frames, delays, loop and colors from gif-write', () => {
  const frames = [solid(5, 4, [255, 0, 0, 255]), solid(5, 4, [0, 255, 0, 255]), solid(5, 4, [0, 0, 255, 255])];
  const g = readGif(gifBytes(frames, { w: 5, h: 4, delayMs: 70, loop: 3 }));
  assert.equal(g.frames.length, 3); assert.equal(g.loop, 3); assert.deepEqual(g.frames.map((f) => f.delayMs), [70, 70, 70]);
  assert.deepEqual(at(g.frames[1].rgba, 5, 2, 2), [0, 255, 0, 255]);
});
t('see-through frames, own delays, no loop block', () => {
  const a = solid(6, 6, [10, 20, 30, 255]), b = solid(6, 6, [0, 0, 0, 0]);
  b.set([200, 0, 0, 255], 0);
  const enc = gifEncoder({ w: 6, h: 6, palette: gifPalette([a, b], { transparent: true }), delayMs: 100, loop: null, transparent: true });
  enc.add(a, 40); enc.add(b, 250); enc.add(a, 1000);
  const g = readGif(enc.finish());
  assert.equal(g.loop, null);
  assert.deepEqual(g.frames.map((f) => f.delayMs), [40, 250, 1000]);
  assert.deepEqual(at(g.frames[1].rgba, 6, 0, 0), [200, 0, 0, 255]);
  assert.equal(at(g.frames[1].rgba, 6, 3, 3)[3], 0, 'the frame before is cleared');
  assert.deepEqual(at(g.frames[2].rgba, 6, 3, 3), [10, 20, 30, 255]);
});

// hand-built files: uncompressed LZW (a clear code before the width would grow)
function lzwRaw(px, min) {
  const clear = 1 << min, end = clear + 1, width = min + 1, codes = [clear];
  let since = 0;
  for (const p of px) { codes.push(p); if (++since === (1 << min) - 2) { codes.push(clear); since = 0; } }
  codes.push(end);
  let bits = 0, held = 0; const out = [];
  for (const c of codes) { bits |= c << held; held += width; while (held >= 8) { out.push(bits & 255); bits >>>= 8; held -= 8; } }
  if (held) out.push(bits & 255);
  const blocks = [min];
  for (let i = 0; i < out.length; i += 255) { const part = out.slice(i, i + 255); blocks.push(part.length, ...part); }
  blocks.push(0);
  return blocks;
}
const w16 = (v) => [v & 255, v >> 8];
const PAL = [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255];
const file = (w, h, frames) => Uint8Array.from([...Buffer.from('GIF89a'), ...w16(w), ...w16(h), 0x81, 0, 0, ...PAL,
  ...frames.flatMap((f) => [0x21, 0xf9, 4, (f.disposal || 0) << 2 | (f.clearIx !== undefined ? 1 : 0), ...w16(f.delay ?? 5), f.clearIx ?? 0, 0,
    0x2c, ...w16(f.x || 0), ...w16(f.y || 0), ...w16(f.w), ...w16(f.h), f.interlace ? 0x40 : 0, ...(f.lzw || lzwRaw(f.px, 2))]), 0x3b]);

t('interlaced rows come back in order', () => {
  assert.deepEqual(interlaceRows(10), [0, 8, 4, 2, 6, 1, 3, 5, 7, 9]);
  const rows = interlaceRows(10);
  const g = readGif(file(1, 10, [{ w: 1, h: 10, interlace: true, px: rows.map((y) => y % 4) }]));
  for (let y = 0; y < 10; y++) assert.deepEqual(at(g.frames[0].rgba, 1, 0, y).slice(0, 3), PAL.slice((y % 4) * 3, (y % 4) * 3 + 3), 'row ' + y);
  assert.deepEqual(g.notes.map((x) => x.code), ['single']);
});
t('disposal 2 clears the rectangle, 3 restores what was there', () => {
  const g = readGif(file(4, 1, [
    { w: 4, h: 1, px: [1, 1, 1, 1], disposal: 1 },
    { x: 0, w: 2, h: 1, px: [2, 2], disposal: 3 },
    { x: 2, w: 1, h: 1, px: [3], disposal: 2 },
    { x: 3, w: 1, h: 1, px: [2] },
  ]));
  const row = (i) => [0, 1, 2, 3].map((x) => at(g.frames[i].rgba, 4, x, 0).join());
  const R = '255,0,0,255', G = '0,255,0,255', B = '0,0,255,255', N = '0,0,0,0';
  assert.deepEqual(row(1), [G, G, R, R]);
  assert.deepEqual(row(2), [R, R, B, R], '3 restored the two left pixels');
  assert.deepEqual(row(3), [R, R, N, G], '2 cleared the third');
});
t('a delay of 0 or 1 reads as 100 ms; transparent index leaves the canvas', () => {
  const g = readGif(file(2, 1, [{ w: 2, h: 1, px: [1, 1], delay: 0 }, { w: 2, h: 1, px: [0, 2], clearIx: 0, delay: 1 }]));
  assert.deepEqual(g.frames.map((f) => f.delayMs), [100, 100]);
  assert.deepEqual(at(g.frames[1].rgba, 2, 0, 0), [255, 0, 0, 255]);
});
t('a full code table without a clear code keeps 12 bits (deferred clear)', () => {
  // codes: clear, then 6000 literals; the width grows as the reader adds entries and stays at 12 once the table is full
  const px = Array.from({ length: 6000 }, (_, i) => (i * 7 + (i >> 3)) % 4);
  let width = 3, next = 6, first = true, bits = 0, held = 0; const out = [];
  const emit = (c) => { bits |= c << held; held += width; while (held >= 8) { out.push(bits & 255); bits >>>= 8; held -= 8; } };
  emit(4);
  for (const p of px) { emit(p); if (!first && next < 4096) { next++; if (next === 1 << width && width < 12) width++; } first = false; }
  emit(5); if (held) out.push(bits & 255);
  assert.equal(next, 4096);
  const blocks = [2]; for (let i = 0; i < out.length; i += 255) { const part = out.slice(i, i + 255); blocks.push(part.length, ...part); } blocks.push(0);
  const g = readGif(file(100, 60, [{ w: 100, h: 60, lzw: blocks }]));
  for (const i of [0, 4095, 5999]) assert.deepEqual([...g.frames[0].rgba.subarray(i * 4, i * 4 + 3)], PAL.slice(px[i] * 3, px[i] * 3 + 3), 'pixel ' + i);
});
t('limits: thinned keeping the total time, scaled, handed over one at a time', () => {
  const frames = Array.from({ length: 10 }, (_, i) => solid(8, 4, [i * 20, 0, 0, 255]));
  const seen = [];
  const g = readGif(gifBytes(frames, { w: 8, h: 4, delayMs: 50 }), { maxFrames: 4, maxSide: 4, onFrame: (rgba, ms) => seen.push([rgba.length, ms]) });
  assert.equal(g.frames.length, 4); assert.equal(g.width, 4); assert.equal(g.height, 2);
  assert.equal(g.frames.reduce((a, f) => a + f.delayMs, 0), 500);
  assert.ok(g.frames.every((f) => f.rgba === null) && seen.length === 4 && seen[0][0] === 32);
  assert.deepEqual(g.notes.map((x) => x.code), ['thinned', 'scaled']);
});
t('refusals', () => {
  const code = (b) => { try { readGif(b); } catch (e) { return e.code; } return 'none'; };
  assert.equal(code(Uint8Array.from(Buffer.from('PNG not a gif'))), 'not-gif');
  const ok = gifBytes([solid(4, 4, [1, 2, 3, 255])], { w: 4, h: 4, delayMs: 100 });
  assert.equal(code(ok.slice(0, ok.length - 6)), 'truncated');
  assert.equal(code(Uint8Array.from([...Buffer.from('GIF89a'), 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0x3b])), 'too-big');
});
const dir = path.join(ROOT, 'testfiles');
const real = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => /\.gif$/i.test(f)).slice(0, 8) : [];
for (const f of real) t('real file ' + f, () => { const g = readGif(fs.readFileSync(path.join(dir, f)), { maxSide: 256 }); assert.ok(g.frames.length >= 1); });
console.log(`${n} passed (${real.length} real files)`);
