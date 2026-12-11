#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw158-gif.mjs — MW.158: PartCraft's own GIF writer (gif-write.js), read back with a small reader of our own.
 *   node tools/partcraft-test/test-mw158-gif.mjs
 */
import { gifBytes, gifDelays, gifPalette } from '../../public_html/assets/apps/partcraft/dev/gif-write.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

/** Just enough of GIF89a to read what we write; throws on anything out of place. */
function read(b) {
  let at = 0;
  const u8 = () => { if (at >= b.length) throw new Error('past the end'); return b[at++]; };
  const u16 = () => u8() | (u8() << 8);
  const text = (n) => String.fromCharCode(...Array.from({ length: n }, u8));
  const blocks = () => { const out = []; for (let n = u8(); n; n = u8()) for (let i = 0; i < n; i++) out.push(u8()); return out; };
  const g = { sig: text(6), w: u16(), h: u16(), frames: [], clears: 0, loop: null };
  const flags = u8(); u8(); u8();
  g.table = Array.from({ length: 2 << (flags & 7) }, () => [u8(), u8(), u8()]);
  let delay = null;
  for (;;) {
    const tag = u8();
    if (tag === 0x3b) break;
    if (tag === 0x21) {
      const label = u8();
      if (label === 0xff) { const name = text(u8()); const d = blocks(); if (name === 'NETSCAPE2.0' && d[0] === 1) g.loop = d[1] | (d[2] << 8); }
      else if (label === 0xf9) { const d = blocks(); delay = d[1] | (d[2] << 8); }
      else blocks();
      continue;
    }
    if (tag !== 0x2c) throw new Error('unknown block ' + tag);
    u16(); u16();
    const w = u16(), h = u16(); u8();
    const min = u8(), data = blocks();
    const clear = 1 << min, end = clear + 1;
    let size = min + 1, dict = [], held = 0, bits = 0, p = 0, prev = null;
    const px = [];
    const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = dict[end] = null; size = min + 1; prev = null; };
    reset();
    for (;;) {
      while (held < size) { if (p >= data.length) throw new Error('no end code'); bits |= data[p++] << held; held += 8; }
      const code = bits & ((1 << size) - 1); bits >>>= size; held -= size;
      if (code === clear) { g.clears++; reset(); continue; }
      if (code === end) break;
      let s = dict[code];
      if (!s) { if (code !== dict.length || !prev) throw new Error('bad code ' + code); s = [...prev, prev[0]]; }
      if (prev && dict.length < 4096) { dict.push([...prev, s[0]]); if (dict.length === 1 << size && size < 12) size++; }
      for (const v of s) px.push(v);
      prev = s;
    }
    if (px.length !== w * h) throw new Error(`${px.length} pixels for ${w} × ${h}`);
    g.frames.push({ w, h, px, delay });
  }
  g.rest = b.length - at;
  return g;
}

const frame = (w, h, color) => {
  const f = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f.set([...color(x, y), 255], (y * w + x) * 4);
  return f;
};
/** Every pixel's palette color against what went in: the largest difference in any channel. */
const worst = (g, i, rgba) => {
  let m = 0;
  g.frames[i].px.forEach((idx, j) => { const c = g.table[idx]; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(c[k] - rgba[j * 4 + k])); });
  return m;
};
/** Repeatable noise. */
const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;

console.log('\n== header, screen, loop, frames, delays');
{
  const a = frame(7, 5, (x) => (x < 3 ? [200, 30, 30] : [20, 60, 200])), b = frame(7, 5, (x, y) => (y < 2 ? [200, 30, 30] : [20, 60, 200]));
  const g = read(gifBytes([a, b, a], { w: 7, h: 5, delayMs: 1000 / 15 }));
  ok(g.sig === 'GIF89a' && g.w === 7 && g.h === 5 && g.rest === 0, 'GIF89a, 7 × 5, ends with the trailer');
  ok(g.loop === 0, 'the loop block says for ever');
  ok(g.frames.length === 3 && g.frames.every((f) => f.w === 7 && f.h === 5), 'three frames');
  ok(g.frames.map((f) => f.delay).join() === '7,6,7', 'delays 7, 6, 7 hundredths at 15 a second');
  ok(worst(g, 0, a) === 0 && worst(g, 1, b) === 0 && worst(g, 2, a) === 0, 'two colors come back exactly');
}
ok(gifDelays(60, 1000 / 15).reduce((s, v) => s + v, 0) === 400 && gifDelays(48, 1000 / 12).reduce((s, v) => s + v, 0) === 400, '4 seconds stay 4 seconds at 15 and at 12 a second');

console.log('\n== 1 color, 256 colors');
{
  const one = frame(40, 30, () => [18, 52, 86]), g = read(gifBytes([one], { w: 40, h: 30, delayMs: 100 }));
  ok(worst(g, 0, one) === 0 && g.table.length === 2 && g.frames[0].delay === 10, 'a one-color frame');
  const all = frame(64, 16, (x, y) => { const v = (y * 64 + x) % 256; return [v, 255 - v, (v * 7) & 255]; });
  ok(gifPalette([all]).length === 256, 'a 256-color frame gets 256 entries');
  const g2 = read(gifBytes([all], { w: 64, h: 16, delayMs: 100 }));
  ok(g2.table.length === 256 && worst(g2, 0, all) === 0, 'and comes back exactly');
}

console.log('\n== a full code table, more colors than the palette holds');
{
  const r = random(7), pick = Array.from({ length: 256 }, (_, i) => [i, (i * 5) & 255, 255 - i]);
  const noise = frame(200, 150, () => pick[r()]);
  const bytes = gifBytes([noise, noise], { w: 200, h: 150, delayMs: 100 });
  const g = read(bytes);
  ok(g.clears > 4, `the table filled and was cleared (${g.clears} clear codes in two frames)`);
  ok(worst(g, 0, noise) === 0 && worst(g, 1, noise) === 0, 'every pixel index comes back');
  const r2 = random(99), many = frame(180, 120, () => [r2(), r2(), r2()]);
  ok(gifPalette([many]).length <= 256, 'the palette never has more than 256 entries');
  const g3 = read(gifBytes([many], { w: 180, h: 120, delayMs: 100 }));
  ok(g3.frames.length === 1 && worst(g3, 0, many) < 80, `random colors: no channel further off than ${worst(g3, 0, many)}`);
}

console.log('\n== many sizes (code width changes at the end of the data)');
{
  let bad = 0;
  for (const colors of [2, 3, 5, 17, 200]) {
    const r = random(colors);
    for (let w = 1; w <= 700; w++) {
      const f = frame(w, 1, () => { const v = r() % colors; return [v, v, v]; });
      try { if (worst(read(gifBytes([f], { w, h: 1, delayMs: 50 })), 0, f) !== 0) bad++; } catch { bad++; }
    }
  }
  ok(bad === 0, `3500 lengths read back (${bad} wrong)`);
}

console.log('\n== a shaded picture with two part colors');
{
  const shade = (c, k) => c.map((v) => Math.round(v * k));
  const f = frame(240, 160, (x, y) => (x < 40 || x > 200 ? [240, 240, 240 - (y >> 3)] : x < 120 ? shade([192, 24, 24], 0.5 + y / 320) : shade([32, 80, 192], 0.5 + y / 320)));
  const g = read(gifBytes([f], { w: 240, h: 160, delayMs: 100 }));
  ok(worst(g, 0, f) <= 8, `shaded colors stay within ${worst(g, 0, f)} of 255`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
