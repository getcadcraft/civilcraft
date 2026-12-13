/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * rs-ctb-read.js — the Chitubox family reader (roadmap CVT.3): .cbddlp / .photon (magic 0x12FD0019), CTB version 2 (0x12FD0086, v2), CTB version 3 (0x12FD0086, v3),
 * CTB versions 4 and 5 in the plain layout (0x12FD0106, and 0x12FD0086 with version 4/5, which a real converter's file used) and the encrypted-settings layout (0x12FD0107,
 * AES-256-CBC settings, v4 and v5), with the per-layer keystream cipher. Our own code, the writers (rs-cbddlp.js, rs-ctb.js, rs-ctb3.js) run backwards, from the same
 * documents they cite (the catibo format .adoc; docs/resin-formats/ctb-v3-v5-SPEC.md) and the bytes of a real file (a .ctb converted by a third-party program from a
 * PrusaSlicer .sl1, 2026-12-10). No other program's source was read.
 * The file is read by its STRUCTURE (offsets, size fields), not by trusting the magic and version pairing: the real file carries magic 0x12FD0086 with version 5.
 *
 *   readCtb(bytes: Uint8Array) → Promise<{
 *     format: 'cbddlp' | 'ctb', version: 2..5, style: 'cbddlp' | 'p' | 'e', resolution: { x, y }, displayMm: { x, y, z }, pixelMm: { x, y }, layerHeight (mm), layers: N,
 *     settings: { exposure, bottomExposure, bottomLayers, liftHeight, liftSpeed, retractSpeed, lightOff, … }  (s, mm, mm/min),
 *     thumbnails: [{ w, h, rgba: Uint8ClampedArray }], printer, software, info: { …header fields… },
 *     layer(i) → Promise<Uint8Array(x * y)> the 8-bit gray picture, decoded (and deciphered) on demand, layerInfo(i) → { z, exposure, lightOff, … } }>
 *   Everything malformed throws an Error whose message starts "ctb:".
 */
const KEY_HEX = 'D05B8E3371DE3D1AE54F22DDDF5BFD94AB5D643A9D7EBFAF4203F310D8522AEA', IV_HEX = '0F010A05050B060708060A0C0C0D090F';   // the spec's fixed AES constants (§6.8)
const hex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const ADDS = [0xD8A83423, 0xD8A83424];   // the spec's constant, and the one the v2 document printed

/** The layer keystream (spec §2.2) over `data`; the same call enciphers and deciphers. */
export function keystreamXor(data, seed, layer, add = ADDS[0]) {
  const init = (Math.imul(seed >>> 0, 0x2D83CDAC) + add) >>> 0;
  const k0 = Math.imul((Math.imul(layer >>> 0, 0x1E1530CD) + 0xEC3D47CD) >>> 0, init) >>> 0;
  const out = new Uint8Array(data.length);
  let k = k0;
  for (let j = 0; j < data.length; j += 4) {
    for (let b = 0; b < 4 && j + b < data.length; b++) out[j + b] = data[j + b] ^ ((k >>> (8 * b)) & 0xff);
    k = (k + init) >>> 0;
  }
  return out;
}

/** RLE7 → 7-bit codes; throws unless the runs fill exactly n. */
export function decodeRle7(b, n) {
  const out = new Uint8Array(n);
  let at = 0, o = 0;
  while (at < b.length) {
    const first = b[at++], code = first & 0x7f;
    let run = 1;
    if (first & 0x80) {
      const l = b[at];
      if (l === undefined) throw new Error('ctb: run length missing');
      let len;
      if ((l & 0x80) === 0) len = 1; else if ((l & 0xc0) === 0x80) len = 2; else if ((l & 0xe0) === 0xc0) len = 3; else if ((l & 0xf0) === 0xe0) len = 4; else throw new Error('ctb: bad run length marker');
      if (at + len > b.length) throw new Error('ctb: run length cut');
      run = b[at] & (len === 1 ? 0x7f : len === 2 ? 0x3f : len === 3 ? 0x1f : 0x0f);
      for (let k = 1; k < len; k++) run = run * 256 + b[at + k];
      at += len;
    }
    if (o + run > n) throw new Error('ctb: runs overflow the picture');
    if (code) out.fill(code, o, o + run);
    o += run;
  }
  if (o !== n) throw new Error(`ctb: runs fill ${o} of ${n} pixels`);
  return out;
}

/** A 7-bit code → 8-bit gray (spec §2.1). */
const expand7 = (c) => (c ? (c << 1) | 1 : 0);

/** cbddlp RLE1 (one level set): bit 7 lit, low 7 bits the run. → Uint8Array of 0/1. */
function decodeRle1(d, n, into, k) {
  let o = 0;
  for (const b of d) {
    const run = b & 0x7f;
    if (run === 0) throw new Error('ctb: zero-length RLE1 run');
    if (o + run > n) throw new Error('ctb: an RLE1 run goes past the picture');
    if (b & 0x80) for (let q = 0; q < run; q++) into[o + q]++;
    o += run;
  }
  if (o !== n) throw new Error(`ctb: RLE1 fills ${o} of ${n} pixels`);
  return k;
}

/** A preview record at `recAt` (width, height, data offset, data length) → { w, h, rgba }; the RGB15-RLE words, red 15-11, green 10-6, flag 5, blue 4-0. */
function preview(v, bytes, recAt) {
  if (!recAt || recAt + 16 > bytes.length) return null;
  const w = v.getUint32(recAt, true), h = v.getUint32(recAt + 4, true), at = v.getUint32(recAt + 8, true), len = v.getUint32(recAt + 12, true);
  if (!w || !h || w > 4096 || h > 4096 || at + len > bytes.length) return null;
  const rgba = new Uint8ClampedArray(w * h * 4), n = w * h;
  let o = 0;
  const put = (x, cnt) => {
    const r = (x >> 11) & 31, g = (x >> 6) & 31, b = x & 31;
    const R = (r << 3) | (r >> 2), G = (g << 3) | (g >> 2), B = (b << 3) | (b >> 2);
    if (o + cnt > n) throw new Error('ctb: a preview runs past its picture');
    for (let q = 0; q < cnt; q++, o++) { rgba[o * 4] = R; rgba[o * 4 + 1] = G; rgba[o * 4 + 2] = B; rgba[o * 4 + 3] = 255; }
  };
  for (let p = at; p + 2 <= at + len; p += 2) {
    const x = v.getUint16(p, true);
    if (x & 0x20) { const c = (v.getUint16(p + 2, true) & 0xfff) + 1; p += 2; put(x & ~0x20, c); } else put(x, 1);
  }
  if (o !== n) throw new Error('ctb: a preview does not fill its picture');
  return { w, h, rgba };
}
const str = (b, at, n) => new TextDecoder().decode(b.subarray(at, at + n)).replace(/\0+$/, '');

const subtle = () => globalThis.crypto.subtle;
const aesKey = (use) => subtle().importKey('raw', hex(KEY_HEX), 'AES-CBC', false, [use]);
/** AES-256-CBC without padding, decrypting whole blocks (WebCrypto only strips PKCS7: a padding block is made by encrypting nothing with the IV set to the last cipher block). */
async function aesDecryptBlocks(c) {
  if (c.length % 16 || !c.length) throw new Error('ctb: AES data is not whole blocks');
  const pad = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: c.slice(c.length - 16) }, await aesKey('encrypt'), new Uint8Array(0)));
  const all = new Uint8Array(c.length + 16); all.set(c); all.set(pad, c.length);
  return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: hex(IV_HEX) }, await aesKey('decrypt'), all)).slice(0, c.length);
}
async function aesEncryptBlocks(d) {
  return new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: hex(IV_HEX) }, await aesKey('encrypt'), d)).slice(0, d.length);
}

export async function readCtb(bytes) {
  if (bytes.length < 0x70) throw new Error('ctb: the file is shorter than its header');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = v.getUint32(0, true);
  if (magic === 0x12fd0107) return readE(bytes, v);
  if (magic === 0x12fd0019 || magic === 0x12fd0086 || magic === 0x12fd0106) return readP(bytes, v, magic);
  throw new Error('ctb: not a Chitubox file (magic ' + magic.toString(16) + ')');
}

const need = (bytes, o, n, w) => { if (!(o >= 0) || o + n > bytes.length) throw new Error(`ctb: ${w} lies outside the file`); };

/** Layer pictures from a table of { dataAt, len }: deciphered with the seed when there is one, RLE7 decoded, expanded to 8 bits. */
function rle7Layers(bytes, w, h, seed, table) {
  const px = w * h;
  let add = 0;   // which of the two cipher constants works for this file (the first layer's run lengths must fill the picture)
  return async (i) => {
    const t = table[i];
    if (!t) throw new Error(`ctb: no layer ${i}`);
    need(bytes, t.dataAt, t.len, `layer ${i} data`);
    const d = bytes.subarray(t.dataAt, t.dataAt + t.len);
    let code;
    if (!seed) code = decodeRle7(d, px);
    else {
      let err = null;
      for (let k = 0; k < ADDS.length; k++) {
        const c = (add + k) % ADDS.length;
        try { code = decodeRle7(keystreamXor(d, seed, i, ADDS[c]), px); add = c; err = null; break; } catch (e) { err = e; }
      }
      if (err) throw err;
    }
    const out = new Uint8Array(px);
    for (let k = 0; k < px; k++) out[k] = expand7(code[k]);
    return out;
  };
}

function readP(bytes, v, magic) {
  const u = (o) => v.getUint32(o, true), f = (o) => v.getFloat32(o, true);
  const ver = u(4);
  if (ver < 2 || ver > 5) throw new Error(`ctb: version ${ver} is not read`);
  if (magic === 0x12fd0019 && ver !== 2) throw new Error('ctb: a cbddlp is version 2');
  const rawX = u(0x34), rawY = u(0x38);
  const isInt = (n) => Number.isInteger(n) && n >= 1 && n < 65536;
  const resX = isInt(rawX) ? rawX : Math.round(f(0x34)), resY = isInt(rawY) ? rawY : Math.round(f(0x38));
  if (!isInt(resX) || !isInt(resY)) throw new Error('ctb: the resolution is not sane');
  const h = { magic, version: ver, buildX: f(8), buildY: f(12), buildZ: f(16), height: f(0x1c), layerHeight: f(0x20), exposure: f(0x24), bottomExposure: f(0x28), lightOff: f(0x2c),
    bottomLayers: u(0x30), resX, resY, largeAt: u(0x3c), tableAt: u(0x40), count: u(0x44), smallAt: u(0x48), seconds: u(0x4c), projection: u(0x50),
    paramAt: u(0x54), paramSize: u(0x58), levelSets: u(0x5c), pwm: v.getUint16(0x60, true), bottomPwm: v.getUint16(0x62, true), seed: u(0x64), slicerAt: u(0x68), slicerSize: u(0x6c) };
  if (h.count > bytes.length / 4) throw new Error('ctb: the layer count is larger than the file');
  need(bytes, h.paramAt, 40, 'the print-parameter block'); need(bytes, h.slicerAt, 56, 'the slicer block');
  const p = h.paramAt;
  const param = { bottomLift: f(p), bottomLiftSpeed: f(p + 4), lift: f(p + 8), liftSpeed: f(p + 12), retractSpeed: f(p + 16), volumeMl: f(p + 20), massG: f(p + 24), cost: f(p + 28),
    bottomLightOff: f(p + 32), lightOff: f(p + 36) };
  const s = h.slicerAt;
  const slicer = { machineAt: u(s + 28), machineLen: u(s + 32), aaLevel: u(s + 44), swVersion: u(s + 48), v4At: ver >= 4 ? u(s + 64) : 0 };
  const machine = slicer.machineLen ? str(bytes, slicer.machineAt, Math.min(slicer.machineLen, 256)) : '';
  let v4 = null, resin = null;
  if (ver >= 4 && slicer.v4At && slicer.v4At + 84 <= bytes.length) {
    const b = slicer.v4At;
    v4 = { bottomRetractSpeed: f(b), restAfterRetract: f(b + 24), restAfterLift: f(b + 28), restBeforeLift: f(b + 32), resinAt: u(b + 80) };
    if (ver === 5 && v4.resinAt) resin = readResin(bytes, v, v4.resinAt);
  }
  // layers: cbddlp keeps one RLE1 picture a level set (levelSets groups of count entries); the CTB family one RLE7 stream per layer
  const isCbd = magic === 0x12fd0019, groups = isCbd ? Math.max(1, h.levelSets) : 1;
  need(bytes, h.tableAt, h.count * groups * 36, 'the layer table');
  const table = [];
  for (let i = 0; i < h.count * groups; i++) {
    const t = h.tableAt + i * 36;
    const e = { z: f(t), exposure: f(t + 4), lightOff: f(t + 8), dataAt: u(t + 12), len: u(t + 16) };
    need(bytes, e.dataAt, e.len, `layer ${i} data`);
    if (!isCbd && ver >= 3 && u(t + 24) === 84 && e.dataAt >= 84) {   // the 84-byte extension just before the picture: per-layer lift and retract values
      const x = e.dataAt - 84;
      e.ext = { lift: f(x + 40), liftSpeed: f(x + 44), lift2: f(x + 48), liftSpeed2: f(x + 52), retractSpeed: f(x + 56), restBeforeLift: f(x + 68), restAfterLift: f(x + 72), restAfterRetract: f(x + 76), pwm: f(x + 80) };
    }
    table.push(e);
  }
  const dec = isCbd ? async (i) => {
    const px = resX * resY, sum = new Uint8Array(px), N = groups;
    for (let k = 0; k < N; k++) { const t = table[i + k * h.count]; decodeRle1(bytes.subarray(t.dataAt, t.dataAt + t.len), px, sum, k); }
    const g = new Uint8Array(px);
    for (let q = 0; q < px; q++) g[q] = Math.round(255 * sum[q] / N);
    return g;
  } : rle7Layers(bytes, resX, resY, h.seed, table);
  const thumbs = [preview(v, bytes, h.largeAt), preview(v, bytes, h.smallAt)].filter(Boolean);
  const lh = h.layerHeight;
  return {
    format: isCbd ? 'cbddlp' : 'ctb', version: ver, style: isCbd ? 'cbddlp' : 'p', resolution: { x: resX, y: resY }, displayMm: { x: h.buildX, y: h.buildY, z: h.buildZ },
    pixelMm: { x: h.buildX / resX, y: h.buildY / resY }, layerHeight: lh, layers: h.count,
    settings: { exposure: h.exposure, bottomExposure: h.bottomExposure, bottomLayers: h.bottomLayers, liftHeight: param.lift, liftSpeed: param.liftSpeed, retractSpeed: param.retractSpeed,
      lightOff: h.lightOff, bottomLiftHeight: param.bottomLift, bottomLiftSpeed: param.bottomLiftSpeed, bottomLightOff: param.bottomLightOff, pwm: h.pwm, bottomPwm: h.bottomPwm,
      antiAlias: isCbd ? h.levelSets : slicer.aaLevel, printSeconds: h.seconds, volumeMl: param.volumeMl, massG: param.massG, cost: param.cost, ...(v4 ? { bottomRetractSpeed: v4.bottomRetractSpeed } : {}) },
    thumbnails: thumbs, printer: machine, software: '', profile: resin ? resin.name : '', time: '',
    info: { header: h, param, slicer, v4, resin, encrypted: !isCbd && !!h.seed },
    layerInfo: (i) => { const t = table[i]; if (!t) throw new Error(`ctb: no layer ${i}`); return { z: t.z, exposure: t.exposure, lightOff: t.lightOff, ...(t.ext || {}) }; },
    layer: dec,
  };
}

function readResin(bytes, v, at) {
  if (!at || at + 36 > bytes.length) return null;
  const u = (o) => v.getUint32(at + o, true);
  return { machine: str(bytes, u(8), Math.min(u(28), 256)), type: str(bytes, u(16), Math.min(u(12), 256)), name: str(bytes, u(24), Math.min(u(20), 256)), density: v.getFloat32(at + 32, true) };
}

async function readE(bytes, v) {
  const u = (o) => v.getUint32(o, true);
  const ver = u(16);
  if (ver !== 4 && ver !== 5) throw new Error(`ctb: encrypted layout version ${ver} is not read`);
  if (u(4) !== 288 || u(8) !== 48 || u(20) !== 32) throw new Error('ctb: the encrypted header sizes are wrong');
  const sigAt = u(24);
  need(bytes, 48, 288, 'the settings block'); need(bytes, sigAt, 36, 'the signature');
  const dec = await aesDecryptBlocks(bytes.slice(48, 48 + 288));
  const sv = new DataView(dec.buffer);
  const s = (o) => sv.getUint32(o, true), f = (o) => sv.getFloat32(o, true);
  // the signature (spec 6.7): AES of the SHA-256 of the settings' first 8 bytes; a mismatch means the settings did not decrypt to what the file was written with
  const digest = new Uint8Array(await subtle().digest('SHA-256', dec.slice(0, 8)));
  const want = await aesEncryptBlocks(digest), got = bytes.slice(sigAt, sigAt + 32);
  if (want.length !== got.length || want.some((x, k) => x !== got[k])) throw new Error('ctb: the signature does not match the settings');
  const h = { version: ver, tableAt: s(8), buildX: f(12), buildY: f(16), buildZ: f(20), height: f(32), layerHeight: f(36), exposure: f(40), bottomExposure: f(44), lightOff: f(48), bottomLayers: s(52),
    resX: s(56), resY: s(60), count: s(64), largeAt: s(68), smallAt: s(72), seconds: s(76), projection: s(80), bottomLift: f(84), bottomLiftSpeed: f(88), lift: f(92), liftSpeed: f(96),
    retractSpeed: f(100), volumeMl: f(104), massG: f(108), cost: f(112), bottomLightOff: f(116), pwm: sv.getUint16(124, true), bottomPwm: sv.getUint16(126, true), seed: s(128),
    machineAt: s(160), machineLen: s(164), aaLevel: s(176), bottomRetractSpeed: f(192), resinAt: s(276) };
  if (!h.seed) throw new Error('ctb: the layer seed is 0');
  if (!(h.resX >= 1 && h.resX < 65536 && h.resY >= 1 && h.resY < 65536)) throw new Error('ctb: the resolution is not sane');
  if (h.count > bytes.length / 4) throw new Error('ctb: the layer count is larger than the file');
  need(bytes, h.tableAt, h.count * 16, 'the layer table');
  const table = [];
  for (let i = 0; i < h.count; i++) {
    const t = h.tableAt + i * 16, recAt = u(t);
    need(bytes, recAt, 88, `layer ${i} record`);
    const e = { z: v.getFloat32(recAt + 4, true), exposure: v.getFloat32(recAt + 8, true), lightOff: v.getFloat32(recAt + 12, true), dataAt: u(recAt + 16), len: u(recAt + 24), aesLen: u(recAt + 36) };
    if (e.aesLen) throw new Error('ctb: a layer with an AES-covered part is not read');
    e.ext = { lift: v.getFloat32(recAt + 40, true), liftSpeed: v.getFloat32(recAt + 44, true), retractSpeed: v.getFloat32(recAt + 56, true), pwm: v.getFloat32(recAt + 80, true) };
    need(bytes, e.dataAt, e.len, `layer ${i} data`);
    table.push(e);
  }
  const resin = ver === 5 && h.resinAt ? readResin(bytes, v, h.resinAt) : null;
  const machine = h.machineLen ? str(bytes, h.machineAt, Math.min(h.machineLen, 256)) : '';
  const thumbs = [preview(v, bytes, h.largeAt), preview(v, bytes, h.smallAt)].filter(Boolean);
  return {
    format: 'ctb', version: ver, style: 'e', resolution: { x: h.resX, y: h.resY }, displayMm: { x: h.buildX, y: h.buildY, z: h.buildZ }, pixelMm: { x: h.buildX / h.resX, y: h.buildY / h.resY },
    layerHeight: h.layerHeight, layers: h.count,
    settings: { exposure: h.exposure, bottomExposure: h.bottomExposure, bottomLayers: h.bottomLayers, liftHeight: h.lift, liftSpeed: h.liftSpeed, retractSpeed: h.retractSpeed, lightOff: h.lightOff,
      bottomLiftHeight: h.bottomLift, bottomLiftSpeed: h.bottomLiftSpeed, bottomLightOff: h.bottomLightOff, pwm: h.pwm, bottomPwm: h.bottomPwm, antiAlias: h.aaLevel, printSeconds: h.seconds,
      volumeMl: h.volumeMl, massG: h.massG, cost: h.cost, bottomRetractSpeed: h.bottomRetractSpeed },
    thumbnails: thumbs, printer: machine, software: '', profile: resin ? resin.name : '', time: '',
    info: { header: h, resin, encrypted: true },
    layerInfo: (i) => { const t = table[i]; if (!t) throw new Error(`ctb: no layer ${i}`); return { z: t.z, exposure: t.exposure, lightOff: t.lightOff, ...t.ext }; },
    layer: rle7Layers(bytes, h.resX, h.resY, h.seed, table.map((t) => ({ dataAt: t.dataAt, len: t.len }))),
  };
}
