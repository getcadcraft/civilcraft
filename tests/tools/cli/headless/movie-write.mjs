/* SPDX-License-Identifier: Apache-2.0 */
/**
 * movie-write.mjs: a run of frames as ONE file, with Node built-ins only (MW.1377). Written from the public descriptions of the
 * formats: animated PNG (acTL, fcTL, fdAT chunks of the PNG extension), baseline JPEG (ITU-T T.81, the Annex K tables) and AVI
 * (RIFF, one Motion JPEG video stream with an index). The GIF writer is BimCraft's own (gif-write.js, loaded by the caller).
 *
 *   decodePng(bytes)                          -> { w, h, rgb }   the 8-bit RGB PNG files ifc-raster.mjs writes (row filter 0)
 *   apngBytes(pngs, { delayMs, plays })       -> Uint8Array      the frames' own compressed data, so nothing is redrawn
 *   jpegBytes(rgb, w, h, quality = 90)        -> Uint8Array
 *   aviBytes(jpegs, { w, h, fps })            -> Uint8Array
 */
import zlib from 'node:zlib';

let CRC = null;
function crc32(b) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function pngChunks(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length), out = [];
  if (b.length < 16 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  for (let i = 8; i + 12 <= b.length;) { const n = b.readUInt32BE(i); out.push({ type: b.toString('ascii', i + 4, i + 8), data: b.subarray(i + 8, i + 8 + n) }); i += 12 + n; }
  return out;
}
export function decodePng(bytes) {
  const c = pngChunks(bytes), head = c.find((x) => x.type === 'IHDR').data;
  const w = head.readUInt32BE(0), h = head.readUInt32BE(4);
  if (head[8] !== 8 || head[9] !== 2) throw new Error('This reader takes 8-bit RGB PNG files.');
  const raw = zlib.inflateSync(Buffer.concat(c.filter((x) => x.type === 'IDAT').map((x) => x.data)), { maxOutputLength: (w * 3 + 1) * h });
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    if (raw[y * (w * 3 + 1)] !== 0) throw new Error('This reader takes PNG files with unfiltered rows.');
    rgb.set(raw.subarray(y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1)), y * w * 3);
  }
  return { w, h, rgb };
}

export function apngBytes(pngs, { delayMs, plays = 0 }) {
  if (!pngs.length) throw new Error('A film needs at least one frame.');
  const parts = pngs.map(pngChunks), ihdr = parts[0].find((x) => x.type === 'IHDR').data;
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
  const out = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('acTL', u32(pngs.length, plays))];
  let seq = 0;
  parts.forEach((p, i) => {
    const fc = Buffer.alloc(26);
    fc.writeUInt32BE(seq++, 0); fc.writeUInt32BE(ihdr.readUInt32BE(0), 4); fc.writeUInt32BE(ihdr.readUInt32BE(4), 8);
    fc.writeUInt16BE(Math.max(1, Math.min(65535, Math.round(delayMs))), 20); fc.writeUInt16BE(1000, 22);   // delay as ms / 1000; no dispose, no blend
    out.push(chunk('fcTL', fc));
    const data = Buffer.concat(p.filter((x) => x.type === 'IDAT').map((x) => x.data));
    out.push(i === 0 ? chunk('IDAT', data) : chunk('fdAT', Buffer.concat([u32(seq++), data])));
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(out));
}

// ---- baseline JPEG, 4:4:4 ----
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const QL = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...new Array(32).fill(99)];
const DCL = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const DCC = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const hex = (s) => s.match(/../g).map((x) => parseInt(x, 16));
const ACL = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], hex('01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa')];
const ACC = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], hex('000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa')];
const codes = ([counts, vals]) => { const m = []; let code = 0, k = 0; for (let len = 1; len <= 16; len++) { for (let i = 0; i < counts[len - 1]; i++) m[vals[k++]] = [code++, len]; code <<= 1; } return m; };
const COS = (() => { const t = new Float64Array(64); for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) t[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * x + 1) * u * Math.PI / 16); return t; })();

export function jpegBytes(rgb, w, h, quality = 90) {
  if (!(w > 0 && h > 0 && w < 65536 && h < 65536)) throw new Error('A JPEG picture is 1 to 65535 pixels a side.');
  const q = Math.max(1, Math.min(100, quality)), sc = q < 50 ? 5000 / q : 200 - 2 * q;
  const table = (t) => t.map((v) => Math.max(1, Math.min(255, Math.floor((v * sc + 50) / 100))));
  const ql = table(QL), qc = table(QC);
  const out = [];
  const marker = (m, data) => out.push(0xff, m, (data.length + 2) >> 8, (data.length + 2) & 255, ...data);
  out.push(0xff, 0xd8);
  marker(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  marker(0xdb, [0, ...ZZ.map((i) => ql[i]), 1, ...ZZ.map((i) => qc[i])]);
  marker(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
  marker(0xc4, [0x00, ...DCL[0], ...DCL[1], 0x10, ...ACL[0], ...ACL[1], 0x01, ...DCC[0], ...DCC[1], 0x11, ...ACC[0], ...ACC[1]]);
  marker(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]);
  const Hd = [codes(DCL), codes(DCC)], Ha = [codes(ACL), codes(ACC)];
  let acc = 0, n = 0;
  const put = (code, len) => { for (let i = len - 1; i >= 0; i--) { acc = (acc << 1) | ((code >> i) & 1); if (++n === 8) { out.push(acc); if (acc === 0xff) out.push(0); acc = 0; n = 0; } } };
  const category = (v) => { let a = Math.abs(v), s = 0; while (a) { a >>= 1; s++; } return s; };
  const blocks = [new Float64Array(64), new Float64Array(64), new Float64Array(64)], tmp = new Float64Array(64), zz = new Int32Array(64), prev = [0, 0, 0];
  for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const o = (Math.min(h - 1, by + j) * w + Math.min(w - 1, bx + i)) * 3, r = rgb[o], g = rgb[o + 1], b = rgb[o + 2], k = j * 8 + i;
      blocks[0][k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
      blocks[1][k] = -0.168736 * r - 0.331264 * g + 0.5 * b;
      blocks[2][k] = 0.5 * r - 0.418688 * g - 0.081312 * b;
    }
    for (let c = 0; c < 3; c++) {
      const B = blocks[c], Q = c ? qc : ql, t = c ? 1 : 0;
      for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += B[y * 8 + x] * COS[u * 8 + x]; tmp[y * 8 + u] = s; }
      for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * COS[v * 8 + y]; B[v * 8 + u] = s; }
      for (let i = 0; i < 64; i++) zz[i] = Math.max(-1023, Math.min(1023, Math.round(B[ZZ[i]] / Q[ZZ[i]])));
      const diff = zz[0] - prev[c]; prev[c] = zz[0];
      const s = category(diff);
      put(...Hd[t][s]);
      if (s) put(diff < 0 ? diff + (1 << s) - 1 : diff, s);
      let run = 0;
      for (let i = 1; i < 64; i++) {
        if (!zz[i]) { run++; continue; }
        while (run > 15) { put(...Ha[t][0xf0]); run -= 16; }
        const sz = category(zz[i]);
        put(...Ha[t][(run << 4) | sz]);
        put(zz[i] < 0 ? zz[i] + (1 << sz) - 1 : zz[i], sz);
        run = 0;
      }
      if (run) put(...Ha[t][0]);
    }
  }
  while (n) put(1, 1);
  out.push(0xff, 0xd9);
  return Uint8Array.from(out);
}

export function aviBytes(jpegs, { w, h, fps }) {
  if (!jpegs.length) throw new Error('A film needs at least one frame.');
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
  const ascii = (s) => Buffer.from(s, 'ascii');
  const riff = (id, ...data) => { const body = Buffer.concat(data); return Buffer.concat([ascii(id), u32(body.length), body, Buffer.alloc(body.length & 1)]); };
  const list = (type, ...data) => riff('LIST', ascii(type), ...data);
  const biggest = jpegs.reduce((m, j) => Math.max(m, j.length), 0), rate = Math.round(fps * 1000);
  const total = jpegs.reduce((s, j) => s + j.length + 32, 0);
  if (total > 2e9) throw new Error('The film would be larger than 2 GB: make it shorter or smaller.');
  const avih = riff('avih', u32(Math.round(1e6 / fps), Math.round(biggest * fps), 0, 0x10 /* has an index */, jpegs.length, 0, 1, biggest, w, h, 0, 0, 0, 0));
  const rc = Buffer.alloc(8); rc.writeUInt16LE(w, 4); rc.writeUInt16LE(h, 6);
  const strh = riff('strh', ascii('vids'), ascii('MJPG'), u32(0, 0, 0, 1000, rate, 0, jpegs.length, biggest, 0xffffffff, 0), rc);
  const bih = Buffer.alloc(40);
  bih.writeUInt32LE(40, 0); bih.writeInt32LE(w, 4); bih.writeInt32LE(h, 8); bih.writeUInt16LE(1, 12); bih.writeUInt16LE(24, 14); bih.write('MJPG', 16, 'ascii'); bih.writeUInt32LE(w * h * 3, 20);
  const movi = [], index = [];
  let at = 4;   // offsets count from the 'movi' word
  for (const j of jpegs) {
    const c = riff('00dc', Buffer.from(j.buffer, j.byteOffset, j.length));
    index.push(ascii('00dc'), u32(0x10, at, j.length));
    movi.push(c); at += c.length;
  }
  return new Uint8Array(riff('RIFF', ascii('AVI '), list('hdrl', avih, list('strl', strh, riff('strf', bih))), list('movi', ...movi), riff('idx1', ...index)));
}
