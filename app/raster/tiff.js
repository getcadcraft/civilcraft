/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — tag numbers and field names. */
/**
 * tiff.js — our own TIFF reader for scanned drawings and large pictures (0.7 LC.6; tiles 0.16). DOM-free; the file is untrusted.
 * From the TIFF 6.0 specification (Adobe, 1992), its technical note on JPEG (compression 7), the BigTIFF header (magic 43,
 * 64-bit offsets) and ITU-T T.6: uncompressed, PackBits, LZW (with the horizontal predictor), CCITT Group 4 and baseline JPEG;
 * 1/2/4/8/16 bits, grey, palette and RGB(A); strips or tiles; interleaved or separate color planes; several pages; reduced
 * copies (NewSubfileType bit 0, or sub-pages by tag 330). Deflate, the old JPEG form, Group 3, CMYK and progressive JPEG
 * are refused with a key, never guessed.
 *
 *   tiffInfo(bytes)              → { pages: [{ w, h, bits, samples, compression, dpi? }] }   (reads directories only; capped)
 *   readTiff(bytes, page = 0)    → { w, h, channels: 1 | 3, data: Uint8Array (interleaved, 8 bit), bilevel: bool, dpi?: { x, y } }
 *   isTiff(bytes)                → true when the header says II*\0, MM\0* or the 64-bit form
 *   tiffLayout(bytes)            → { pages } as openTiff lists them, without waiting (bytes in memory)
 *   await openTiff(source, { cacheBytes })   source = { size, read(offset, length) → bytes | ArrayBuffer (may be a promise) }
 *        → { pages: [{ w, h, tileW, tileH, tiled, bits, kind, dpi?, levels: [{ w, h }] }],
 *            await readRegion(page, level, x, y, w, h) → { w, h, rgb, alpha | null },   (only the tiles or strips that touch it)
 *            stats: { reads, bytes, tiles } }
 *   bytesSource(bytes), blobSource(blob)   sources that count their reads (reads, bytesRead)
 */
import { MAX_BYTES, MAX_PAGES, MAX_PIXELS, refuse, checkSize, bytesOf } from './util.js';
import { readJpeg } from './jpeg.js';
import { decodeG4 } from './ccitt.js';

export function isTiff(b) {
  b = bytesOf(b);
  return b.length > 8 && ((b[0] === 0x49 && b[1] === 0x49 && (b[2] === 42 || b[2] === 43) && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && (b[3] === 42 || b[3] === 43)));
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };
const MAX_DIRS = MAX_PAGES * 4;   // pages and their reduced copies

/** The directories of a file, as a generator: it yields [offset, length] and is given those bytes, so the same code reads
 *  bytes in memory at once and a file that is read piece by piece. → { dirs: [Map tag → values, with .sub], le, big } */
function* directoryWalk(size) {
  if (!(size > 8)) refuse('not_tiff');
  const head = yield [0, Math.min(16, size)];
  if (!isTiff(head)) refuse('not_tiff');
  const le = head[0] === 0x49, view = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);
  const big = view(head).getUint16(2, le) === 43;
  const u64 = (dv, o) => { const hi = dv.getUint32(o + (le ? 4 : 0), le), lo = dv.getUint32(o + (le ? 0 : 4), le), v = hi * 4294967296 + lo; if (!Number.isSafeInteger(v)) refuse('damaged'); return v; };
  if (big && (head.length < 16 || view(head).getUint16(4, le) !== 8)) refuse('damaged');
  const first = big ? u64(view(head), 8) : view(head).getUint32(4, le);
  const nLen = big ? 8 : 2, entry = big ? 20 : 12, offLen = big ? 8 : 4, inline = big ? 8 : 4;
  const seen = new Set();
  let total = 0;
  function* oneDir(off) {
    if (seen.has(off) || off + nLen > size || total >= MAX_DIRS) return null;   // a loop, or a directory outside the file
    seen.add(off); total++;
    const nb = view(yield [off, nLen]);
    const n = big ? u64(nb, 0) : nb.getUint16(0, le);
    if (n > 4096 || off + nLen + n * entry + offLen > size) refuse('damaged');
    const block = yield [off + nLen, n * entry + offLen], dv = view(block);
    const tags = new Map();
    for (let i = 0; i < n; i++) {
      const e = i * entry, tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), count = big ? u64(dv, e + 4) : dv.getUint32(e + 4, le);
      const each = TYPE_SIZE[type] || 0;
      if (!each || count > 1e8) continue;
      const cap = Math.min(count, type === 2 ? 4096 : 1 << 20), bytesLen = each * count;
      let data = block, at = e + (big ? 12 : 8);
      if (bytesLen > inline) {
        const p = big ? u64(dv, at) : dv.getUint32(at, le);
        if (p + bytesLen > size) refuse('damaged');
        data = yield [p, cap * each]; at = 0;
      }
      const d = view(data), vals = [];
      if ((tag === 347) && (type === 7 || type === 1)) { tags.set(tag, data.slice(at, at + cap)); continue; }
      for (let k = 0; k < cap; k++) {
        const p = at + k * each;
        vals.push(type === 3 ? d.getUint16(p, le) : type === 4 || type === 13 ? d.getUint32(p, le) : type === 16 || type === 18 ? u64(d, p) : type === 1 || type === 7 || type === 2 || type === 6 ? data[p] : type === 5 ? d.getUint32(p, le) / (d.getUint32(p + 4, le) || 1) : type === 8 ? d.getInt16(p, le) : type === 9 ? d.getInt32(p, le) : d.getUint32(p, le));
      }
      tags.set(tag, vals);
    }
    const next = big ? u64(dv, n * entry) : dv.getUint32(n * entry, le);
    return { tags, next };
  }
  const dirs = [];
  let off = first;
  while (off && dirs.length < MAX_PAGES * 2) {
    const r = yield* oneDir(off);
    if (!r) break;
    r.tags.sub = [];
    for (const s of (r.tags.get(330) || []).slice(0, 16)) { const sr = yield* oneDir(s); if (sr) r.tags.sub.push(sr.tags); }
    dirs.push(r.tags);
    off = r.next;
  }
  if (!dirs.length) refuse('damaged');
  return { dirs, le, big };
}

function walkNow(b) {
  if (b.length > MAX_WHOLE) refuse('too_big');
  const g = directoryWalk(b.length);
  let s = g.next();
  while (!s.done) s = g.next(b.subarray(s.value[0], s.value[0] + s.value[1]));
  return s.value;
}
const MAX_WHOLE = 2 * 1024 * 1024 * 1024;   // a file held in memory and read by its tiles

function directories(b) {
  if (b.length > MAX_BYTES) refuse('too_big');
  if (!isTiff(b)) refuse('not_tiff');
  return walkNow(b);
}

const one = (tags, k, d) => (tags.has(k) && tags.get(k).length ? tags.get(k)[0] : d);

function describe(t) {
  const w = one(t, 256, 0), h = one(t, 257, 0), bits = (t.get(258) || [1])[0], samples = one(t, 277, 1), comp = one(t, 259, 1);
  const unit = one(t, 296, 2), xr = one(t, 282, 0), yr = one(t, 283, 0);
  const dpi = xr > 0 && yr > 0 && unit !== 1 ? { x: unit === 3 ? xr * 2.54 : xr, y: unit === 3 ? yr * 2.54 : yr } : null;
  return { w, h, bits, samples, compression: comp, photometric: one(t, 262, 1), ...(dpi ? { dpi } : {}) };
}

export function tiffInfo(bytes) {
  const { dirs } = directories(bytesOf(bytes));
  return { pages: dirs.map(describe) };
}

function packBits(src, out, outLen) {
  let i = 0, o = 0;
  while (i < src.length && o < outLen) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { const c = Math.min(n + 1, src.length - i, outLen - o); out.set(src.subarray(i, i + c), o); i += n + 1; o += c; }
    else if (n !== -128) { const c = Math.min(1 - n, outLen - o); out.fill(src[i++] ?? 0, o, o + c); o += c; }
  }
  return o;
}

/** TIFF LZW (MSB first, "early change" at 511/1023/2047). Output is capped at outLen. */
const LZ_PFX = new Int32Array(4096), LZ_SFX = new Uint8Array(4096), LZ_LEN = new Int32Array(4096);
function lzw(src, out, outLen) {
  let bits = 0, nb = 0, ip = 0, o = 0, next = 258, width = 9, prev = -1;
  for (let i = 0; i < 256; i++) { LZ_PFX[i] = -1; LZ_SFX[i] = i; LZ_LEN[i] = 1; }
  while (o < outLen) {
    while (nb < width && ip < src.length) { bits = (bits << 8) | src[ip++]; nb += 8; if (nb > 24) { /* keep within 32 bits */ } }
    if (nb < width) break;
    const code = (bits >>> (nb - width)) & ((1 << width) - 1);
    nb -= width; bits &= (1 << nb) - 1;
    if (code === 257) break;
    if (code === 256) { next = 258; width = 9; prev = -1; continue; }
    let entry = code;
    if (code >= next) {
      if (prev < 0 || code > next) refuse('damaged');   // a code that was never defined
      entry = prev;
    }
    // write the string of `entry` (length LZ_LEN) backwards, then (for the new-code case) its first byte again
    const len = LZ_LEN[entry], extra = code >= next ? 1 : 0, total = len + extra;
    if (o + total > outLen) { const room = outLen - o; if (room <= 0) break; }
    let p = o + len - 1, c = entry;
    while (c >= 0 && p >= o) { if (p < outLen) out[p] = LZ_SFX[c]; p--; c = LZ_PFX[c]; }
    const first = out[o];
    if (extra && o + len < outLen) out[o + len] = first;
    if (prev >= 0 && next < 4096) { LZ_PFX[next] = prev; LZ_SFX[next] = first; LZ_LEN[next] = LZ_LEN[prev] + 1; next++; }
    o += total;
    prev = code >= next && !extra ? prev : code;
    if (extra) prev = next - 1;
    if (next >= 4095) width = 12; else if (next >= 2047) width = 12; else if (next >= 1023) width = 11; else if (next >= 511) width = 10; else width = 9;
  }
  return Math.min(o, outLen);
}

/** A directory → the page as it is decoded, or a refusal with its key. */
function layoutOf(t) {
  const d = describe(t), { w, h, bits, samples, compression, photometric } = d;
  if (!(w >= 1 && h >= 1) || w > 1e6 || h > 1e6) refuse('size');
  const planar = one(t, 284, 1) === 2 && samples > 1;
  if (![1, 2, 4, 8, 16].includes(bits)) refuse('bits', String(bits));
  if (![1, 2, 3, 4].includes(samples)) refuse('samples', String(samples));
  if (![0, 1, 2, 3].includes(photometric) && !(photometric === 6 && compression === 7)) refuse('photometric', String(photometric));
  if (![1, 4, 5, 7, 32773].includes(compression)) refuse('compression', compression === 8 || compression === 32946 ? 'deflate' : String(compression));
  if (compression === 4 && (bits !== 1 || samples !== 1)) refuse('compression', 'g4');
  if (compression === 7 && (bits !== 8 || (samples !== 1 && samples !== 3))) refuse('compression', 'jpeg');
  if (photometric === 3 && samples !== 1) refuse('photometric', 'palette');
  const predictor = one(t, 317, 1);
  if (predictor !== 1 && compression !== 4 && compression !== 7 && !(predictor === 2 && (bits === 8 || bits === 16))) refuse('predictor', String(predictor));
  const tiled = t.has(322) || t.has(324);
  const tw = tiled ? one(t, 322, 0) : w, th = tiled ? one(t, 323, 0) : Math.max(1, Math.min(h, one(t, 278, h) || h));
  if (!(tw >= 1 && th >= 1) || tw > 1e6 || th > 1e6 || (tiled && tw * th > 16e6)) refuse('damaged');
  const offsets = tiled ? t.get(324) : t.get(273), counts = tiled ? t.get(325) : t.get(279);
  const nx = Math.ceil(w / tw), ny = Math.ceil(h / th), planes = planar ? samples : 1;
  if (!offsets || !offsets.length || offsets.length < nx * ny * planes) refuse('damaged');
  const extra = one(t, 338, 0);
  const alphaAt = (extra === 1 || extra === 2) && ((photometric === 2 && samples === 4) || (photometric <= 1 && samples === 2)) ? samples - 1 : -1;
  const cm = t.get(320);
  const channels = photometric === 2 || photometric === 6 ? (samples >= 3 ? 3 : 1) : photometric === 3 && cm ? 3 : compression === 7 && samples === 3 ? 3 : 1;
  return { ...d, planar, planes, predictor, fill: one(t, 266, 1), tiled, tw, th, nx, ny, offsets, counts, cm, alphaAt, channels, tables: t.get(347) || null, subtype: one(t, 254, 0) };
}

const kindOf = (l) => (l.photometric === 3 ? 'palette' : l.channels === 3 ? (l.alphaAt >= 0 ? 'rgba' : 'rgb') : l.bits === 1 ? 'bilevel' : 'grey');

/** Segment i of the page: its size in pixels as stored, and its bytes' place. */
function segmentAt(l, col, row, plane, size) {
  const i = (plane * l.ny + row) * l.nx + col;
  const rows = l.tiled ? l.th : Math.min(l.th, l.h - row * l.th);
  const start = l.offsets[i], len = l.counts?.[i] ?? Math.max(0, size - start);
  return { i, rows, start, len: Math.max(0, Math.min(len, size - Math.min(start, size))) };
}

const MAX_SEGMENT = 400e6;   // one decoded strip or tile

/** The bytes of one segment → its samples, 8 bits each (palette indices as they are), rows × l.tw × spp. */
function decodeSegment(l, le, src, rows) {
  const { bits, compression, predictor, photometric, tw } = l;
  const spp = l.planar ? 1 : l.samples;
  if (tw * rows * spp > MAX_SEGMENT) refuse('pixels', tw + 'x' + rows);
  if (l.fill === 2 && compression !== 7) { src = src.slice(); for (let i = 0; i < src.length; i++) { let v = src[i], r = 0; for (let k = 0; k < 8; k++) { r = (r << 1) | (v & 1); v >>= 1; } src[i] = r; } }
  if (compression === 4) {   // coded black = a 1 bit, whatever the photometric says (as libtiff reads it); here already the final gray
    const g = decodeG4(src, tw, rows).data, out = new Uint8Array(tw * rows);
    for (let i = 0; i < out.length; i++) out[i] = (g[i] === 1) === (photometric === 0) ? 0 : 255;
    return out;
  }
  const out = new Uint8Array(tw * rows * spp);
  if (compression === 7) {
    if (!src.length) return out;
    let stream = src;
    if (l.tables && l.tables.length > 4 && src.length > 2 && src[0] === 0xff && src[1] === 0xd8) {   // the shared tables (tag 347) go before this segment's own marks
      const t = l.tables, cut = t[t.length - 2] === 0xff && t[t.length - 1] === 0xd9 ? t.length - 2 : t.length;
      stream = new Uint8Array(cut + src.length - 2); stream.set(t.subarray(0, cut)); stream.set(src.subarray(2), cut);
    }
    if (!(stream[0] === 0xff && stream[1] === 0xd8)) refuse('compression', 'jpeg');
    const j = readJpeg(stream, { rgb: photometric !== 6 });
    const n = Math.min(spp, j.channels), cw = Math.min(tw, j.w), ch = Math.min(rows, j.h);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < n; c++) out[(y * tw + x) * spp + c] = j.data[(y * j.w + x) * j.channels + c];
    return out;
  }
  const rowBytes = Math.ceil((tw * spp * bits) / 8);
  const raw = bits === 8 ? out : new Uint8Array(rowBytes * rows);   // the decoded rows, packed as the file has them
  if (compression === 1) raw.set(src.subarray(0, raw.length));
  else if (compression === 32773) packBits(src, raw, raw.length);
  else if (compression === 5) lzw(src, raw, raw.length);
  if (predictor === 2 && bits === 8) {
    for (let y = 0; y < rows; y++) { const o = y * rowBytes; for (let x = spp; x < rowBytes; x++) raw[o + x] = (raw[o + x] + raw[o + x - spp]) & 0xff; }
  } else if (predictor === 2 && bits === 16) {
    for (let y = 0; y < rows; y++) {
      const o = y * rowBytes;
      for (let x = spp; x < tw * spp; x++) {
        const p = o + x * 2, q = p - spp * 2;
        const a = le ? raw[p] | (raw[p + 1] << 8) : (raw[p] << 8) | raw[p + 1], c = le ? raw[q] | (raw[q + 1] << 8) : (raw[q] << 8) | raw[q + 1], v = (a + c) & 0xffff;
        if (le) { raw[p] = v & 255; raw[p + 1] = v >> 8; } else { raw[p] = v >> 8; raw[p + 1] = v & 255; }
      }
    }
  }
  if (bits === 8) return out;
  const maxv = (1 << Math.min(bits, 8)) - 1;
  for (let y = 0; y < rows; y++) {
    const o = y * rowBytes;
    for (let k = 0; k < tw * spp; k++) {
      if (bits === 16) out[y * tw * spp + k] = raw[o + k * 2 + (le ? 1 : 0)];
      else { const bitPos = k * bits; out[y * tw * spp + k] = (raw[o + (bitPos >> 3)] >> (8 - bits - (bitPos & 7))) & maxv; }
    }
  }
  return out;
}

/**
 * The samples of one segment (every plane) painted into the window `win` = { x, y, w, h, channels, data, alpha }, the
 * segment's top left corner being at (sx, sy) of the picture. `parts` = the decoded planes (one when interleaved).
 */
function paintSegment(l, parts, rows, sx, sy, win) {
  const { tw, photometric, bits, cm, samples, channels } = l, spp = l.planar ? 1 : samples;
  const x0 = Math.max(win.x, sx), x1 = Math.min(win.x + win.w, sx + tw, l.w), y0 = Math.max(win.y, sy), y1 = Math.min(win.y + win.h, sy + rows, l.h);
  if (x1 <= x0 || y1 <= y0) return;
  const data = win.data, alpha = win.alpha, out = win.channels;
  const at = (c) => (l.planar ? parts[c] : parts[0]), off = (c) => (l.planar ? 0 : c);
  if (l.compression === 4) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const v = parts[0][(y - sy) * tw + x - sx], o = ((y - win.y) * win.w + x - win.x) * out;
      data[o] = v; if (out === 3) data[o + 1] = data[o + 2] = v;
    }
    return;
  }
  // a JPEG segment is already color (or gray): no palette, no scale
  const pal = photometric === 3 && cm, n = 1 << bits;
  const scale = bits === 8 || bits === 16 || l.compression === 7 ? 1 : 255 / ((1 << bits) - 1);
  const straight = !l.planar && channels === 3 && out === 3 && !pal && spp === 3;
  for (let y = y0; y < y1; y++) {
    const row = (y - sy) * tw, wrow = (y - win.y) * win.w - win.x;
    if (straight) { data.set(parts[0].subarray((row + x0 - sx) * 3, (row + x1 - sx) * 3), (wrow + x0) * 3); continue; }
    for (let x = x0; x < x1; x++) {
      const i = (row + x - sx) * spp, o = (wrow + x) * out;
      if (pal) { const idx = parts[0][i]; data[o] = (cm[idx] ?? 0) >> 8; data[o + 1] = (cm[n + idx] ?? 0) >> 8; data[o + 2] = (cm[2 * n + idx] ?? 0) >> 8; }
      else if (channels === 3) { data[o] = at(0)[i + off(0)]; data[o + 1] = at(1)[i + off(1)]; data[o + 2] = at(2)[i + off(2)]; }
      else {
        let v = Math.round(at(0)[i] * scale);
        if (photometric === 0) v = 255 - v;
        data[o] = v; if (out === 3) data[o + 1] = data[o + 2] = v;
      }
      if (alpha) alpha[wrow + x] = Math.round(at(l.alphaAt)[i + off(l.alphaAt)] * scale);
    }
  }
}

export function readTiff(bytes, page = 0) {
  const b = bytesOf(bytes);
  const { dirs, le } = directories(b);
  const t = dirs[page];
  if (!t) refuse('page', String(page));
  checkSize(one(t, 256, 0), one(t, 257, 0));
  const l = layoutOf(t), { w, h } = l;
  const win = { x: 0, y: 0, w, h, channels: l.channels, data: new Uint8Array(w * h * l.channels), alpha: null };
  // a page with no data at all in a strip stays as zero samples (white for a white-is-zero scan)
  for (let row = 0; row < l.ny; row++) for (let col = 0; col < l.nx; col++) {
    const parts = [];
    let rows = 0;
    for (let p = 0; p < l.planes; p++) {
      const s = segmentAt(l, col, row, p, b.length);
      rows = s.rows;
      parts.push(decodeSegment(l, le, b.subarray(Math.min(s.start, b.length), Math.min(b.length, s.start + s.len)), s.rows));
    }
    paintSegment(l, parts, rows, col * l.tw, row * l.th, win);
  }
  return { w, h, channels: l.channels, data: win.data, bilevel: l.bits === 1 && l.samples === 1, ...(l.dpi ? { dpi: l.dpi } : {}) };
}

/** The pages of a file with their reduced copies: [{ dir, levels: [dir …] (widest first, the page itself) }]. */
function pagesOf(dirs) {
  const pages = [];
  for (const t of dirs) {
    if ((one(t, 254, 0) & 1) && pages.length) { pages[pages.length - 1].copies.push(t); continue; }
    pages.push({ dir: t, copies: [...t.sub] });
  }
  return pages.map(({ dir, copies }) => {
    const w = one(dir, 256, 0), h = one(dir, 257, 0);
    const smaller = copies.filter((c) => { const cw = one(c, 256, 0), ch = one(c, 257, 0); return cw >= 1 && ch >= 1 && cw < w && ch <= h; });
    smaller.sort((a, b) => one(b, 256, 0) - one(a, 256, 0));
    return { dir, levels: [dir, ...smaller] };
  });
}

/** What openTiff lists for a page. A reduced copy we cannot read is left out; the page itself is refused with its key. */
function listed(p) {
  const l = layoutOf(p.dir);
  const levels = [l];
  for (const c of p.levels.slice(1)) { try { levels.push(layoutOf(c)); } catch { /* left out */ } }
  return { info: { w: l.w, h: l.h, tileW: l.tw, tileH: l.th, tiled: l.tiled, bits: l.bits, kind: kindOf(l), ...(l.dpi ? { dpi: l.dpi } : {}), levels: levels.map((x) => ({ w: x.w, h: x.h })) }, levels };
}

export function tiffLayout(bytes) {
  const { dirs } = walkNow(bytesOf(bytes));
  return { pages: pagesOf(dirs).map((p) => listed(p).info) };
}

export function bytesSource(bytes) {
  const b = bytesOf(bytes);
  const s = { size: b.length, reads: 0, bytesRead: 0, read(o, n) { s.reads++; const out = b.subarray(o, o + n); s.bytesRead += out.length; return out; } };
  return s;
}
export function blobSource(blob) {
  const s = { size: blob.size, reads: 0, bytesRead: 0, async read(o, n) { s.reads++; const out = new Uint8Array(await blob.slice(o, o + n).arrayBuffer()); s.bytesRead += out.length; return out; } };
  return s;
}

export async function openTiff(source, { cacheBytes = 48 * 1024 * 1024 } = {}) {
  const size = source.size;
  const get = async (o, n) => bytesOf(await source.read(o, n));
  const g = directoryWalk(size);
  let step = g.next();
  while (!step.done) step = g.next(await get(step.value[0], step.value[1]));
  const { dirs, le } = step.value;
  const raw = pagesOf(dirs), pages = [];
  let firstError = null;
  for (const p of raw) { try { pages.push(listed(p)); } catch (e) { firstError ||= e; pages.push({ info: null, error: e }); } }
  if (pages[0].error) throw pages[0].error;
  const stats = { reads: 0, bytes: 0, tiles: 0 };
  const cache = new Map();   // decoded segments, least recently used first: a strip serves many windows side by side
  let held = 0;
  const read = async (o, n) => { stats.reads++; stats.bytes += n; return get(o, n); };

  async function segment(l, id, col, row, plane) {
    const s = segmentAt(l, col, row, plane, size), key = id + ':' + s.i;
    const got = cache.get(key);
    if (got) { cache.delete(key); cache.set(key, got); return got; }
    const data = decodeSegment(l, le, s.len ? await read(s.start, s.len) : new Uint8Array(0), s.rows);
    stats.tiles++;
    if (data.length <= cacheBytes) {
      cache.set(key, data); held += data.length;
      for (const [k, v] of cache) { if (held <= cacheBytes) break; cache.delete(k); held -= v.length; }
    }
    return data;
  }

  async function readRegion(page, level, x, y, w, h) {
    const p = pages[page];
    if (!p) refuse('page', String(page));
    if (p.error) throw p.error;
    const l = p.levels[level];
    if (!l) refuse('page', page + '.' + level);
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.min(Math.floor(w), l.w - x); h = Math.min(Math.floor(h), l.h - y);
    checkSize(w, h, 3);
    const win = { x, y, w, h, channels: 3, data: new Uint8Array(w * h * 3), alpha: l.alphaAt >= 0 ? new Uint8Array(w * h) : null };
    const id = page + '.' + level;
    const rowBytes = Math.ceil((l.tw * (l.planar ? 1 : l.samples) * l.bits) / 8);
    // a huge uncompressed strip is read by its rows, not whole (a smaller one is kept: the window beside this one needs it too)
    const byRows = !l.tiled && l.compression === 1 && l.predictor === 1 && rowBytes * l.th > 4 * 1024 * 1024;
    for (let row = Math.floor(y / l.th); row * l.th < y + h; row++) {
      for (let col = Math.floor(x / l.tw); col * l.tw < x + w; col++) {
        const parts = [];
        let rows = 0, top = row * l.th;
        for (let pl = 0; pl < l.planes; pl++) {
          if (byRows) {
            const s = segmentAt(l, col, row, pl, size), from = Math.max(0, y - row * l.th), to = Math.min(s.rows, y + h - row * l.th);
            const n = Math.max(0, Math.min((to - from) * rowBytes, s.len - from * rowBytes));
            parts.push(decodeSegment(l, le, n ? await read(s.start + from * rowBytes, n) : new Uint8Array(0), to - from));
            stats.tiles++; rows = to - from; top = row * l.th + from;
          } else { parts.push(await segment(l, id, col, row, pl)); rows = segmentAt(l, col, row, pl, size).rows; }
        }
        paintSegment(l, parts, rows, col * l.tw, top, win);
      }
    }
    return { w, h, rgb: win.data, alpha: win.alpha };
  }

  return { pages: pages.map((p) => p.info), readRegion, stats, get cached() { return held; } };
}
