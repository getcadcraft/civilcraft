/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * rs-goo-read.js — the Elegoo GOO file reader (roadmap CVT.3): the bytes of a .goo in, the print settings, the previews and a lazy layer decoder out.
 * Our own code, the writer (rs-goo.js) run backwards, from Elegoo's published "Goo Format Spec V1.2" and the bytes of a real file (a .goo converted by a
 * third-party program from a PrusaSlicer .sl1, 2026-12-10). No other program's source was read.
 *
 * What the real file settled (the spec leaves these open, see rs-goo.js): the numbers are big-endian, and the 8-bit image checksum is the
 * INVERSE of the byte sum (255 - sum, mod 256), not the sum and not its negation. The reader accepts all three ('sum', 'negsum', 'inv'), finds out from the
 * first layer whose stored byte fits only one, and reports it in info.checksum. The file's version tag may be newer than 1.2 ("V3.0" was seen); the
 * header and layer fields read the same.
 *
 *   readGoo(bytes: Uint8Array) → {
 *     format: 'goo', version: 'V3.0', resolution: { x, y }, displayMm: { x, y, z }, pixelMm: { x, y }, layerHeight (mm), layers: N,
 *     settings: { exposure, bottomExposure, bottomLayers, liftHeight, liftSpeed, retractSpeed, lightOff, … }  (s, mm, mm/min),
 *     thumbnails: [{ w, h, rgba: Uint8ClampedArray }], software, printer, profile, time, info: { …every header field by name… },
 *     layer(i) → Promise<Uint8Array(x * y)> the 8-bit gray picture, decoded on demand, layerInfo(i) → { z, exposure, … } }
 *   Everything malformed throws an Error whose message starts "goo:".
 */
const MAGIC = [0x07, 0x00, 0x00, 0x00, 0x44, 0x4c, 0x50, 0x00];
const ENDING = [0x00, 0x00, 0x00, ...MAGIC];
const SUMS = ['negsum', 'sum', 'inv'];

class In {
  constructor(b, le) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.o = 0; this.le = le; }
  need(n, what) { if (this.o + n > this.b.length) throw new Error(`goo: the file ends inside ${what}`); }
  i16(w) { this.need(2, w); const x = this.v.getInt16(this.o, this.le); this.o += 2; return x; }
  i32(w) { this.need(4, w); const x = this.v.getInt32(this.o, this.le); this.o += 4; return x; }
  f32(w) { this.need(4, w); const x = this.v.getFloat32(this.o, this.le); this.o += 4; return x; }
  u8(w) { this.need(1, w); return this.b[this.o++]; }
  raw(n, w) { this.need(n, w); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; }
  str(n, w) { const s = this.raw(n, w); let e = s.indexOf(0); if (e < 0) e = n; return String.fromCharCode(...s.subarray(0, e)); }
  crlf(w) { const d = this.raw(2, w); if (d[0] !== 0x0d || d[1] !== 0x0a) throw new Error(`goo: missing delimiter after ${w}`); }
}

/** One image-data field → 8-bit gray. `found.mode` learns the checksum formula; `want` (when known) must match. */
export function decodeGooImage(data, w, h, want, found) {
  const n = w * h;
  if (data.length < 2) throw new Error('goo: image data too short');
  if (data[0] !== 0x55) throw new Error('goo: image data does not start with 0x55');
  let sum = 0;
  for (let i = 1; i < data.length - 1; i++) sum = (sum + data[i]) & 0xff;
  const stored = data[data.length - 1];
  const fits = { sum: stored === sum, negsum: stored === ((-sum) & 0xff), inv: stored === ((255 - sum) & 0xff) };
  if (!(want ? fits[want] : fits.sum || fits.negsum || fits.inv)) throw new Error(`goo: image checksum is ${stored}, bytes add up to ${sum}`);
  if (found && !want) { const ok = SUMS.filter((k) => fits[k]); if (ok.length === 1) found.mode = ok[0]; }
  const out = new Uint8Array(n), end = data.length - 1;
  let at = 1, o = 0, prev = 0;
  const take = () => { if (at >= end) throw new Error('goo: chunk runs past the image data'); return data[at++]; };
  while (at < end) {
    const b0 = take(), type = b0 >> 6, code = (b0 >> 4) & 3, nib = b0 & 15;
    let value, run;
    if (type === 2) {                                   // diff from the previous pixel; code bit 5 = negative, bit 4 = a one-byte run follows
      value = prev + ((code & 2) ? -nib : nib);
      run = (code & 1) ? take() : 1;
      if (value < 0 || value > 255) throw new Error('goo: a diff chunk leaves 0..255');
    } else {
      value = type === 0 ? 0 : type === 3 ? 255 : take();
      run = 0;
      for (let k = 0; k < code; k++) run = run * 256 + take();   // length bytes, most significant first; the nibble is the lowest part
      run = run * 16 + nib;
    }
    if (run < 1) throw new Error('goo: a chunk with run length 0');
    if (o + run > n) throw new Error('goo: chunks fill more than the layer');
    out.fill(value, o, o + run);
    o += run; prev = value;
  }
  if (o !== n) throw new Error(`goo: chunks fill ${o} of ${n} pixels`);
  return out;
}

function readHeader(bytes, le) {
  const r = new In(bytes, le), h = {};
  h.version = r.str(4, 'version');
  const magic = r.raw(8, 'magic tag');
  if (!MAGIC.every((m, i) => magic[i] === m)) throw new Error('goo: bad magic tag');
  h.software = r.str(32, 'software'); h.softwareVersion = r.str(24, 'software version'); h.time = r.str(24, 'file time');
  h.printerName = r.str(32, 'printer name'); h.printerType = r.str(32, 'printer type'); h.profileName = r.str(32, 'profile name');
  h.antiAlias = r.i16('anti-aliasing'); h.greyLevel = r.i16('grey level'); h.blurLevel = r.i16('blur level');
  h.smallPreview = r.raw(2 * 116 * 116, 'small preview'); r.crlf('the small preview');
  h.bigPreview = r.raw(2 * 290 * 290, 'big preview'); r.crlf('the big preview');
  h.layerCount = r.i32('total layers');
  h.xRes = r.i16('x resolution'); h.yRes = r.i16('y resolution');
  h.xMirror = r.u8('x mirror'); h.yMirror = r.u8('y mirror');
  h.xSize = r.f32('x size'); h.ySize = r.f32('y size'); h.zSize = r.f32('z size');
  h.layerThickness = r.f32('layer thickness'); h.exposure = r.f32('exposure');
  h.delayMode = r.u8('delay mode'); h.turnOffTime = r.f32('turn off time');
  for (const k of ['bottomBeforeLift', 'bottomAfterLift', 'bottomAfterRetract', 'beforeLift', 'afterLift', 'afterRetract', 'bottomExposure']) h[k] = r.f32(k);
  h.bottomLayers = r.i32('bottom layers');
  for (const k of ['bottomLiftDistance', 'bottomLiftSpeed', 'liftDistance', 'liftSpeed', 'bottomRetractDistance', 'bottomRetractSpeed', 'retractDistance', 'retractSpeed',
    'bottomLiftDistance2', 'bottomLiftSpeed2', 'liftDistance2', 'liftSpeed2', 'bottomRetractDistance2', 'bottomRetractSpeed2', 'retractDistance2', 'retractSpeed2']) h[k] = r.f32(k);
  h.bottomPwm = r.i16('bottom PWM'); h.pwm = r.i16('PWM'); h.advanceMode = r.u8('advance mode');
  h.printSeconds = r.i32('printing time'); h.volumeMm3 = r.f32('volume'); h.weightG = r.f32('weight'); h.price = r.f32('price');
  h.priceUnit = r.str(8, 'price unit'); h.layerOffset = r.i32('layer offset'); h.grayScale = r.u8('gray scale level'); h.transitionLayers = r.i16('transition layers');
  if (h.layerOffset !== r.o) throw new Error(`goo: layer offset is ${h.layerOffset}, the header ends at ${r.o}`);
  if (h.layerCount < 0) throw new Error('goo: negative layer count');
  if (h.xRes < 1 || h.yRes < 1) throw new Error('goo: the resolution is not positive');
  if (h.layerCount > bytes.length) throw new Error('goo: the layer count is larger than the file');
  return { h, r };
}

/** 16-bit words (RGB565) → RGBA. */
function rgb565(bytes, w, h, le) {
  const out = new Uint8ClampedArray(w * h * 4), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < w * h; i++) {
    const x = v.getUint16(i * 2, le), r = (x >> 11) & 31, g = (x >> 5) & 63, b = x & 31;
    out[i * 4] = (r << 3) | (r >> 2); out[i * 4 + 1] = (g << 2) | (g >> 4); out[i * 4 + 2] = (b << 3) | (b >> 2); out[i * 4 + 3] = 255;
  }
  return out;
}

export function readGoo(bytes) {
  let hr = null; const errs = [];
  let le = false;
  for (const cand of [false, true]) {   // big-endian first: the order every real file seen uses
    try { hr = readHeader(bytes, cand); le = cand; break; } catch (e) { errs.push(e.message); }
  }
  if (!hr) throw new Error(errs[0]);
  const { h, r } = hr;
  const index = [];
  for (let i = 0; i < h.layerCount; i++) {
    const w = `layer ${i}`, L = {};
    L.pauseFlag = r.i16(w); L.pauseZ = r.f32(w); L.z = r.f32(w); L.exposure = r.f32(w); L.offTime = r.f32(w);
    L.beforeLift = r.f32(w); L.afterLift = r.f32(w); L.afterRetract = r.f32(w);
    for (const k of ['liftDistance', 'liftSpeed', 'liftDistance2', 'liftSpeed2', 'retractDistance', 'retractSpeed', 'retractDistance2', 'retractSpeed2']) L[k] = r.f32(w);
    L.pwm = r.i16(w); r.crlf(`the definition of ${w}`);
    L.dataSize = r.i32(w);
    if (L.dataSize < 2) throw new Error(`goo: ${w} has a data size of ${L.dataSize}`);
    L.dataAt = r.o; r.raw(L.dataSize, `${w} image data`); r.crlf(w);
    index.push(L);
  }
  const tail = r.raw(ENDING.length, 'the ending string');
  if (!ENDING.every((m, i) => tail[i] === m) || r.o !== bytes.length) throw new Error('goo: bad ending string');
  const found = { mode: null };
  const thumbs = [[h.bigPreview, 290], [h.smallPreview, 116]].map(([p, n]) => ({ w: n, h: n, rgba: rgb565(p, n, n, le) }));
  const out = {
    format: 'goo', version: h.version, resolution: { x: h.xRes, y: h.yRes }, displayMm: { x: h.xSize, y: h.ySize, z: h.zSize },
    pixelMm: { x: h.xSize / h.xRes, y: h.ySize / h.yRes }, layerHeight: h.layerThickness, layers: h.layerCount,
    settings: { exposure: h.exposure, bottomExposure: h.bottomExposure, bottomLayers: h.bottomLayers, liftHeight: h.liftDistance, liftSpeed: h.liftSpeed, retractSpeed: h.retractSpeed,
      retractHeight: h.retractDistance, lightOff: h.turnOffTime, bottomLiftHeight: h.bottomLiftDistance, pwm: h.pwm, bottomPwm: h.bottomPwm, antiAlias: h.antiAlias,
      printSeconds: h.printSeconds, volumeMl: h.volumeMm3 / 1000, weightG: h.weightG },
    thumbnails: thumbs, software: h.software + (h.softwareVersion ? ' ' + h.softwareVersion : ''), printer: h.printerName, profile: h.profileName, time: h.time,
    info: { ...h, smallPreview: undefined, bigPreview: undefined, byteOrder: le ? 'little' : 'big', get checksum() { return found.mode || 'either'; } },
    layerInfo: (i) => { const L = index[i]; if (!L) throw new Error(`goo: no layer ${i}`); return { z: L.z, exposure: L.exposure, ...L }; },
    layer: async (i) => {
      const L = index[i];
      if (!L) throw new Error(`goo: no layer ${i}`);
      return decodeGooImage(bytes.subarray(L.dataAt, L.dataAt + L.dataSize), h.xRes, h.yRes, found.mode, found);
    },
  };
  return out;
}
