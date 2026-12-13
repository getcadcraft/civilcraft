/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * rs-sl1-read.js — the SL1 archive reader (roadmap CVT.3): a zip of config.ini, one gray PNG a layer, optional prusaslicer.ini and thumbnail/*.png.
 * Our own code from the ZIP and PNG specifications and the bytes of a real PrusaSlicer .sl1 (2026-12-10); no other program's source was read.
 * Zip: central directory, stored or deflated entries (inflated with the browser's / Node's DecompressionStream), no zip64, no encryption, CRC-32 checked.
 * PNG: 8-bit gray (layers) and 8-bit gray / RGB / RGBA (thumbnails) without interlace, filters 0-4, CRCs checked.
 *
 *   readSl1(bytes: Uint8Array) → Promise<{
 *     format: 'sl1', version: '', resolution: { x, y }, displayMm: { x, y, z } | null, pixelMm: { x, y } | null, layerHeight (mm), layers: N,
 *     settings: { exposure, bottomExposure, bottomLayers, printSeconds, volumeMl, material, … }, thumbnails: [{ w, h, png: Uint8Array }],
 *     printer, profile, time, info: { config, printer (the prusaslicer.ini keys) },
 *     layer(i) → Promise<Uint8Array(x * y)> decoded on demand, layerInfo(i) → { name } }>
 *   Everything malformed throws an Error whose message starts "sl1:".
 */
import { crc32 } from './rs-png.js';

async function inflate(bytes, format) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The zip's directory: [{ name, read() → Promise<Uint8Array> }] — nothing is inflated until read() is called. */
export function openZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('sl1: not a zip (no end record)');
  const n = dv.getUint16(end + 10, true);
  let at = dv.getUint32(end + 16, true);
  const out = [];
  for (let k = 0; k < n; k++) {
    if (at + 46 > bytes.length || dv.getUint32(at, true) !== 0x02014b50) throw new Error('sl1: bad zip directory');
    const flags = dv.getUint16(at + 8, true), method = dv.getUint16(at + 10, true), crc = dv.getUint32(at + 16, true), csize = dv.getUint32(at + 20, true), usize = dv.getUint32(at + 24, true);
    const nl = dv.getUint16(at + 28, true), xl = dv.getUint16(at + 30, true), cl = dv.getUint16(at + 32, true), off = dv.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nl));
    if (flags & 1) throw new Error('sl1: the zip is encrypted');
    out.push({
      name, size: usize,
      async read() {
        if (off + 30 > bytes.length || dv.getUint32(off, true) !== 0x04034b50) throw new Error('sl1: bad zip local header');
        const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        const raw = bytes.subarray(start, start + csize);
        let data;
        if (method === 0) data = raw;
        else if (method === 8) data = await inflate(raw, 'deflate-raw');
        else throw new Error('sl1: zip method ' + method);
        if (data.length !== usize) throw new Error('sl1: size of ' + name);
        if (crc32(data) !== crc) throw new Error('sl1: crc of ' + name);
        return data;
      },
    });
    at += 46 + nl + xl + cl;
  }
  return out;
}

/** A PNG file → { w, h, channels, data } (8-bit samples, rows unfiltered). */
export async function decodePng(bytes) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || sig.some((b, i) => bytes[i] !== b)) throw new Error('sl1: png signature');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let at = 8, w = 0, h = 0, ct = -1, seenEnd = false;
  const idat = [];
  while (at + 12 <= bytes.length && !seenEnd) {
    const len = dv.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + len > bytes.length) throw new Error('sl1: png chunk runs past the end');
    const body = bytes.subarray(at + 8, at + 8 + len);
    if (crc32(bytes.subarray(at + 4, at + 8 + len)) !== dv.getUint32(at + 8 + len)) throw new Error('sl1: png crc of ' + type);
    if (type === 'IHDR') {
      w = dv.getUint32(at + 8); h = dv.getUint32(at + 12); ct = body[9];
      if (body[8] !== 8 || ![0, 2, 6].includes(ct) || body[12] !== 0) throw new Error('sl1: png is not 8-bit gray / RGB / RGBA without interlace');
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') seenEnd = true;
    at += 12 + len;
  }
  if (!seenEnd || !w || !h) throw new Error('sl1: png incomplete');
  const ch = ct === 0 ? 1 : ct === 2 ? 3 : 4, stride = w * ch;
  const joined = new Uint8Array(idat.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of idat) { joined.set(p, o); o += p.length; }
  const raw = await inflate(joined, 'deflate');
  if (raw.length !== (stride + 1) * h) throw new Error('sl1: png data length');
  const data = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? data[dst + x - ch] : 0, b = y ? data[dst - stride + x] : 0, c = x >= ch && y ? data[dst - stride + x - ch] : 0;
      let p;
      if (f === 0) p = 0;
      else if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else throw new Error('sl1: png filter ' + f);
      data[dst + x] = (raw[src + x] + p) & 0xff;
    }
  }
  return { w, h, channels: ch, data };
}

/** The size in a PNG's header, without decoding it. */
const pngSize = (b) => (b.length >= 24 ? { w: new DataView(b.buffer, b.byteOffset).getUint32(16), h: new DataView(b.buffer, b.byteOffset).getUint32(20) } : null);

const parseIni = (data) => {
  const out = {};
  for (const line of new TextDecoder().decode(data).split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0 && !/^\s*[;#]/.test(line)) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
};
const numOf = (v) => { const x = Number(v); return v !== undefined && v !== '' && Number.isFinite(x) ? x : null; };

export async function readSl1(bytes) {
  const zip = openZip(bytes);
  const cfgEntry = zip.find((e) => e.name === 'config.ini');
  if (!cfgEntry) throw new Error('sl1: no config.ini');
  const config = parseIni(await cfgEntry.read());
  const printerEntry = zip.find((e) => e.name === 'prusaslicer.ini');
  const printer = printerEntry ? parseIni(await printerEntry.read()) : {};
  const pics = zip.filter((e) => /\.png$/i.test(e.name) && !/(^|\/)thumbnail\//i.test(e.name)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (!pics.length) throw new Error('sl1: no layer pictures');
  const first = pngSize(await pics[0].read());
  if (!first) throw new Error('sl1: first layer is not a png');
  const dw = numOf(printer.display_width), dh = numOf(printer.display_height), dz = numOf(printer.max_print_height);
  const thumbs = [];
  for (const e of zip.filter((x) => /(^|\/)thumbnail\/.+\.png$/i.test(x.name))) {
    const png = await e.read(), s = pngSize(png);
    if (s) thumbs.push({ w: s.w, h: s.h, png });
  }
  thumbs.sort((a, b) => b.w * b.h - a.w * a.h);
  const layerHeight = numOf(config.layerHeight) ?? 0;
  return {
    format: 'sl1', version: '', resolution: { x: first.w, y: first.h },
    displayMm: dw && dh ? { x: dw, y: dh, z: dz } : null, pixelMm: dw && dh ? { x: dw / first.w, y: dh / first.h } : null,
    layerHeight, layers: pics.length,
    settings: { exposure: numOf(config.expTime), bottomExposure: numOf(config.expTimeFirst), bottomLayers: numOf(config.numFade), printSeconds: numOf(config.printTime), volumeMl: numOf(config.usedMaterial), material: config.materialName || '' },
    thumbnails: thumbs, printer: printer.printer_settings_id || config.printerModel || printer.printer_model || '', profile: config.printProfile || config.materialName || '',
    time: config.fileCreationTimestamp || '', info: { config, printer, jobDir: config.jobDir || '' },
    layerInfo: (i) => { if (!pics[i]) throw new Error(`sl1: no layer ${i}`); return { name: pics[i].name, z: (i + 1) * layerHeight }; },
    layer: async (i) => {
      if (!pics[i]) throw new Error(`sl1: no layer ${i}`);
      const p = await decodePng(await pics[i].read());
      if (p.w !== first.w || p.h !== first.h) throw new Error(`sl1: layer ${i} is ${p.w} x ${p.h}, the first is ${first.w} x ${first.h}`);
      if (p.channels === 1) return p.data;
      const g = new Uint8Array(p.w * p.h);
      for (let k = 0; k < g.length; k++) g[k] = (p.data[k * p.channels] * 77 + p.data[k * p.channels + 1] * 150 + p.data[k * p.channels + 2] * 29) >> 8;
      return g;
    },
  };
}
