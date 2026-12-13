/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * rs-pwmx-read.js — the Anycubic Photon Workshop reader (roadmap CVT.3): .pwmx and the family that shares its container (.pwms .pwma .pw0 .pwx ...) and .pws (bit planes),
 * file versions 1, 515, 516, 517, 518. Our own code, the writer (rs-pwmx.js) run backwards, from docs/resin-formats/anycubic-pwmx-SPEC.md and the bytes of a real file (a .pwmx
 * converted by a third-party program from a PrusaSlicer .sl1, 2026-12-10). No other program's source was read.
 * What the real file settled: its PREVIEW length field counts the prefix too (28 + the pixel bytes), where the spec measured 12 + the pixel bytes; the reader takes the
 * pixels from the fixed offset and the next section from the file mark, so both read. Lift and retract speeds are stored in mm/s (the spec says so); settings report mm/min,
 * like every other format here.
 *
 *   readPwmx(bytes: Uint8Array, { ext?: 'pwmx' | 'pws' }) → {
 *     format: 'pwmx' | 'pws', version, resolution: { x, y }, displayMm: { x, y }, pixelMm: { x, y }, layerHeight (mm), layers: N,
 *     settings: { exposure, bottomExposure, bottomLayers, liftHeight, liftSpeed, retractSpeed, lightOff, … }, thumbnails: [{ w, h, rgba: Uint8ClampedArray }],
 *     printer, info: { header, mark, machine, records },
 *     layer(i) → Promise<Uint8Array(x * y)> 8-bit gray (nibble n -> n * 17 for 4-bit pictures), decoded on demand, layerInfo(i) → { exposure, liftHeight, litPixels, … } }
 *   Everything malformed throws an Error whose message starts "pwmx:".
 */
const T = (() => { const t = new Uint16Array(256); for (let i = 0; i < 256; i++) { let v = i; for (let k = 0; k < 8; k++) v = v & 1 ? (v >>> 1) ^ 0xa001 : v >>> 1; t[i] = v; } return t; })();
const crc16 = (d, end) => { let r = 0; for (let i = 0; i < end; i++) r = ((r << 8) & 0xffff) ^ T[((r >> 8) ^ T[d[i]]) & 0xff]; return (T[r & 0xff] * 256 + T[r >> 8]) & 0xffff; };

/** Four-bit runs (spec 6.2) → 8-bit gray; a trailing 2-byte CRC is checked when there is one. `crc`: 'ok' | 'bad' | 'none'. */
export function decode4(data, w, h) {
  const n = w * h, gray = new Uint8Array(n);
  let at = 0, o = 0;
  while (o < n) {
    if (at >= data.length) throw new Error('pwmx: 4-bit data ends before the picture is full');
    const b = data[at], nib = b >> 4;
    let run;
    if (nib === 0 || nib === 15) { if (at + 1 >= data.length) throw new Error('pwmx: 4-bit long code cut off'); run = ((b & 15) << 8) | data[at + 1]; at += 2; } else { run = b & 15; at += 1; }
    if (run === 0) throw new Error('pwmx: zero-length run');
    if (o + run > n) throw new Error('pwmx: runs overflow the picture');
    gray.fill(nib === 0 ? 0 : nib === 15 ? 255 : nib * 17, o, o + run);
    o += run;
  }
  const rest = data.length - at;
  if (rest === 0) return { gray, crc: 'none' };
  if (rest !== 2) throw new Error(`pwmx: ${rest} stray bytes after the picture`);
  const c = crc16(data, at);
  return { gray, crc: data[at] === (c >> 8) && data[at + 1] === (c & 0xff) ? 'ok' : 'bad' };
}

/** Bit-plane runs (spec 6.1): aa planes of 1-bit runs → 8-bit gray (count * floor(256 / aa) - 1). */
export function decodePlanes(data, w, h, aa) {
  const n = w * h, count = new Uint8Array(n);
  let at = 0;
  for (let k = 0; k < aa; k++) {
    let o = 0;
    while (o < n) {
      if (at >= data.length) throw new Error('pwmx: plane data ends early');
      const b = data[at++], run = b & 127;
      if (run === 0) throw new Error('pwmx: zero-length plane run');
      if (o + run > n) throw new Error('pwmx: plane run overflows');
      if (b & 128) for (let i = o; i < o + run; i++) count[i]++;
      o += run;
    }
  }
  if (at !== data.length) throw new Error('pwmx: bytes left after the last plane');
  const gray = new Uint8Array(n), unit = Math.floor(256 / aa);
  for (let i = 0; i < n; i++) gray[i] = count[i] ? count[i] * unit - 1 : 0;
  return gray;
}

export function readPwmx(bytes, opts = {}) {
  const ext = opts.ext || null;
  if (ext !== null && ext !== 'pwmx' && ext !== 'pws') throw new Error(`pwmx: option ext must be pwmx or pws, not ${JSON.stringify(ext)}`);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), L = bytes.length;
  const u32 = (a) => { if (a < 0 || a + 4 > L) throw new Error('pwmx: read past the end'); return v.getUint32(a, true); };
  const f32 = (a) => { if (a < 0 || a + 4 > L) throw new Error('pwmx: read past the end'); return v.getFloat32(a, true); };
  const text = (a, n) => { if (a < 0 || a + n > L) throw new Error('pwmx: read past the end'); let s = ''; for (let i = 0; i < n && bytes[a + i]; i++) s += String.fromCharCode(bytes[a + i]); return s; };
  if (L < 48 || text(0, 12) !== 'ANYCUBIC') throw new Error('pwmx: bad magic');
  const version = u32(12);
  if (![1, 515, 516, 517, 518].includes(version)) throw new Error(`pwmx: version ${version} is not supported`);
  const markSize = version >= 518 ? 64 : version >= 517 ? 56 : version >= 516 ? 52 : 48;
  const mark = { size: markSize, tableCount: u32(16), headerAddr: u32(20), softwareAddr: u32(24), previewAddr: u32(28), colourAddr: u32(32), layerDefAddr: u32(36), extraAddr: u32(40) };
  let q = 44;
  if (version >= 516) { mark.machineAddr = u32(q); q += 4; }
  mark.pictureAddr = u32(q);
  if (mark.headerAddr !== markSize) throw new Error('pwmx: the header address is not the file mark size');

  const ha = mark.headerAddr;
  if (text(ha, 12) !== 'HEADER') throw new Error('pwmx: HEADER name');
  const hlen = u32(ha + 12);
  const header = {
    pixelPitchUm: f32(ha + 16), layerHeight: f32(ha + 20), exposure: f32(ha + 24), waitBeforeCure: f32(ha + 28), bottomExposure: f32(ha + 32), bottomLayers: f32(ha + 36),
    liftHeight: f32(ha + 40), liftSpeed: f32(ha + 44), retractSpeed: f32(ha + 48), volumeMl: f32(ha + 52), aa: u32(ha + 56), xRes: u32(ha + 60), yRes: u32(ha + 64),
    weight: f32(ha + 68), price: f32(ha + 72), currency: text(ha + 76, 4), perLayer: u32(ha + 80), printSeconds: u32(ha + 84), transitionLayers: u32(ha + 88), transitionType: u32(ha + 92),
    advancedMode: hlen >= 84 ? u32(ha + 96) : null, headerLength: hlen,
  };
  const { xRes: W, yRes: H } = header;
  const aa = Math.max(1, header.aa);
  if (aa > 16) throw new Error(`pwmx: anti-aliasing level ${header.aa}`);
  if (!W || !H || W > 65535 || H > 65535) throw new Error('pwmx: the resolution is not sane');

  let thumbs = [];
  if (mark.previewAddr) {
    const pa = mark.previewAddr;
    if (text(pa, 12) !== 'PREVIEW') throw new Error('pwmx: PREVIEW name');
    const pw = u32(pa + 16), ph = u32(pa + 24);
    if (pw && ph && pw <= 4096 && ph <= 4096 && pa + 28 + pw * ph * 2 <= L) {
      const rgba = new Uint8ClampedArray(pw * ph * 4);
      for (let i = 0; i < pw * ph; i++) {
        const x = v.getUint16(pa + 28 + i * 2, true), r = (x >> 11) & 31, g = (x >> 5) & 63, b = x & 31;
        rgba[i * 4] = (r << 3) | (r >> 2); rgba[i * 4 + 1] = (g << 2) | (g >> 4); rgba[i * 4 + 2] = (b << 3) | (b >> 2); rgba[i * 4 + 3] = 255;
      }
      thumbs = [{ w: pw, h: ph, rgba }];
    }
  }

  const la = mark.layerDefAddr;
  if (text(la, 12) !== 'LAYERDEF') throw new Error('pwmx: LAYERDEF name');
  const N = u32(la + 16);
  if (u32(la + 12) !== 4 + 32 * N) throw new Error('pwmx: LAYERDEF length');
  if (la + 20 + 32 * N > L) throw new Error('pwmx: LAYERDEF runs past the end');
  const records = [];
  for (let i = 0; i < N; i++) {
    const r = la + 20 + 32 * i;
    records.push({ addr: u32(r), len: u32(r + 4), liftHeight: f32(r + 8), liftSpeed: f32(r + 12), exposure: f32(r + 16), thickness: f32(r + 20), litPixels: u32(r + 24) });
  }

  let machine = null;
  if (version >= 516 && mark.machineAddr && text(mark.machineAddr, 7) === 'MACHINE') {
    const m = mark.machineAddr;
    machine = { name: text(m + 16, 96), imageFormat: text(m + 112, 16), displayW: f32(m + 136), displayH: f32(m + 140), zTravel: f32(m + 144) };
  }

  const isPws = ext === 'pws';
  const dispX = header.pixelPitchUm * W / 1000, dispY = header.pixelPitchUm * H / 1000;
  const layerHeight = header.layerHeight || (records[0] && records[0].thickness) || 0;
  const mm = (s) => s * 60;   // mm/s in the file, mm/min in the settings
  return {
    format: isPws ? 'pws' : 'pwmx', version, resolution: { x: W, y: H }, displayMm: machine && machine.displayW > 0 ? { x: machine.displayW, y: machine.displayH, z: machine.zTravel } : { x: dispX, y: dispY },
    pixelMm: { x: header.pixelPitchUm / 1000, y: header.pixelPitchUm / 1000 }, layerHeight, layers: N,
    settings: { exposure: header.exposure, bottomExposure: header.bottomExposure, bottomLayers: Math.round(header.bottomLayers), liftHeight: header.liftHeight, liftSpeed: mm(header.liftSpeed),
      retractSpeed: mm(header.retractSpeed), lightOff: header.waitBeforeCure, antiAlias: header.aa, printSeconds: header.printSeconds, volumeMl: header.volumeMl, transitionLayers: header.transitionLayers },
    thumbnails: thumbs, printer: machine ? machine.name : '', software: '', profile: '', time: '',
    info: { header, mark, machine, records },
    layerInfo: (i) => { const r = records[i]; if (!r) throw new Error(`pwmx: no layer ${i}`); return { exposure: r.exposure, liftHeight: r.liftHeight, liftSpeed: mm(r.liftSpeed), litPixels: r.litPixels, thickness: r.thickness, z: records.slice(0, i + 1).reduce((s, x) => s + (x.thickness || layerHeight), 0) }; },
    layer: async (i) => {
      const r = records[i];
      if (!r) throw new Error(`pwmx: no layer ${i}`);
      if (r.addr + r.len > L) throw new Error(`pwmx: layer ${i} runs past the end of the file`);
      const data = bytes.subarray(r.addr, r.addr + r.len);
      if (isPws) return decodePlanes(data, W, H, aa);
      const d = decode4(data, W, H);
      if (d.crc === 'bad') throw new Error(`pwmx: layer ${i} CRC mismatch`);
      return d.gray;
    },
  };
}
