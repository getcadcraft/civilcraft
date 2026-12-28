/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mp4.js — writing an MP4 file from encoded H.264 frames (0.7 RN.10), our own, from the ISO base media file format (ISO/IEC
 * 14496-12: ftyp, moov with one video trak, mdat) and the AVC file format (14496-15: the avc1 sample entry carrying the
 * decoder's avcC record, which WebCodecs' VideoEncoder hands over as `decoderConfig.description`). No DOM. One video track,
 * constant frame rate, every frame's size and place in the sample tables; key frames in stss.
 *
 *   const m = new Mp4Writer({ w, h, fps, avcC: Uint8Array });   m.add(Uint8Array frame (AVC format: length-prefixed NAL units), key)
 *   m.finish() → Uint8Array (the whole file: ftyp, moov, mdat — moov first, so a player can start before the end arrives)
 *   With `audio: {codec 'mp4a' | 'Opus', channels, sampleRate, config (AudioSpecificConfig bytes, mp4a), preSkip (samples)}`
 *   there is a second trak:  m.addAudio(bytes, samples)  packets in order; m.audioSamples = the sound's length in samples (the
 *   edit list drops the encoder's lead-in and stops there). Pictures and sound are stored in chunks of a second each, in turn.
 */

const enc = new TextEncoder();
function box(type, ...parts) {
  const size = 8 + parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(size), v = new DataView(out.buffer);
  v.setUint32(0, size); out.set(enc.encode(type), 4);
  let o = 8;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const full = (type, version, flags, ...parts) => box(type, Uint8Array.of(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts);
function u32s(...xs) { const b = new Uint8Array(xs.length * 4), v = new DataView(b.buffer); xs.forEach((x, i) => v.setUint32(i * 4, x >>> 0)); return b; }
function u16s(...xs) { const b = new Uint8Array(xs.length * 2), v = new DataView(b.buffer); xs.forEach((x, i) => v.setUint16(i * 2, x & 0xffff)); return b; }
const zeros = (n) => new Uint8Array(n);
const MATRIX = u32s(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);   // identity (16.16, last 2.30)

export class Mp4Writer {
  constructor({ w, h, fps, avcC, audio = null }) {
    if (!(w > 0 && h > 0 && fps > 0) || !avcC || !avcC.length) throw new Error('mp4: size, rate and the avcC record');   // i18n-ignore: a programming error
    this.w = w | 0; this.h = h | 0; this.fps = fps; this.avcC = avcC;
    this.timescale = Math.round(fps * 1000); this.dur = 1000;   // each frame lasts 1000 ticks of fps·1000 per second
    this.frames = []; this.keys = [];
    this.audio = audio; this.packets = []; this.audioSamples = 0;
  }
  addAudio(data, samples) {
    if (!this.audio) throw new Error('mp4: no sound track');   // i18n-ignore: a programming error
    this.packets.push({ data, samples });
  }
  add(data, key) { this.frames.push(data); if (key) this.keys.push(this.frames.length); }
  finish() {
    if (this.audio && this.packets.length) return this.#finishWithSound();
    const n = this.frames.length, total = this.dur * n;
    const sizes = this.frames.map((f) => f.length);
    // the sample tables (stco is filled once moov's size is known)
    const stsd = full('stsd', 0, 0, u32s(1), box('avc1', zeros(6), u16s(1), zeros(16), u16s(this.w, this.h), u32s(0x00480000, 0x00480000, 0), u16s(1),
      zeros(32), u16s(0x18, 0xffff), box('avcC', this.avcC)));
    const stts = full('stts', 0, 0, u32s(1, n, this.dur));
    const stss = full('stss', 0, 0, u32s(this.keys.length, ...this.keys));
    const stsc = full('stsc', 0, 0, u32s(1, 1, n, 1));   // one chunk holding every sample
    const stsz = full('stsz', 0, 0, u32s(0, n, ...sizes));
    const build = (chunkOffset) => {
      const stbl = box('stbl', stsd, stts, stss, stsc, stsz, full('stco', 0, 0, u32s(1, chunkOffset)));
      const minf = box('minf', full('vmhd', 0, 1, zeros(8)), box('dinf', full('dref', 0, 0, u32s(1), full('url ', 0, 1))), stbl);
      const mdia = box('mdia', full('mdhd', 0, 0, u32s(0, 0, this.timescale, total), u16s(0x55c4, 0)),
        full('hdlr', 0, 0, u32s(0), enc.encode('vide'), zeros(12), enc.encode('Video\0')), minf);
      const tkhd = full('tkhd', 0, 3, u32s(0, 0, 1, 0, total), zeros(8), u16s(0, 0, 0, 0), MATRIX, u32s(this.w << 16, this.h << 16));
      const mvhd = full('mvhd', 0, 0, u32s(0, 0, this.timescale, total, 0x10000), u16s(0x100, 0), zeros(8), MATRIX, zeros(24), u32s(2));
      return box('moov', mvhd, box('trak', tkhd, mdia));
    };
    const ftyp = box('ftyp', enc.encode('isom'), u32s(0x200), enc.encode('isomiso2avc1mp41'));
    const moovLen = build(0).length, mdatHead = 8, off = ftyp.length + moovLen + mdatHead;
    const moov = build(off);
    const dataLen = sizes.reduce((a, b) => a + b, 0), out = new Uint8Array(ftyp.length + moov.length + mdatHead + dataLen), v = new DataView(out.buffer);
    out.set(ftyp, 0); out.set(moov, ftyp.length);
    let o = ftyp.length + moov.length;
    v.setUint32(o, mdatHead + dataLen); out.set(enc.encode('mdat'), o + 4); o += 8;
    for (const f of this.frames) { out.set(f, o); o += f.length; }
    return out;
  }
  #finishWithSound() {
    const a = this.audio, n = this.frames.length, total = this.dur * n, rate = a.sampleRate;
    const heard = this.audioSamples || this.packets.reduce((s, p) => s + p.samples, 0) - a.preSkip;
    const mediaSamples = this.packets.reduce((s, p) => s + p.samples, 0);
    const heardTicks = Math.round((heard / rate) * this.timescale), movie = Math.max(total, heardTicks);
    // chunks of a second, pictures and sound in turn
    const chunks = [];   // {track, parts, count}
    const perV = Math.max(1, Math.round(this.fps));
    let f = 0, p = 0, at = 0;
    for (let sec = 0; f < n || p < this.packets.length; sec++) {
      const vParts = this.frames.slice(f, f + perV); f += vParts.length;
      if (vParts.length) chunks.push({ track: 0, parts: vParts, count: vParts.length });
      const aParts = [];
      while (p < this.packets.length && (at < (sec + 1) * rate || f >= n)) { aParts.push(this.packets[p].data); at += this.packets[p].samples; p++; }
      if (aParts.length) chunks.push({ track: 1, parts: aParts, count: aParts.length });
    }
    const stsc = (track) => {
      const runs = [];
      chunks.filter((c) => c.track === track).forEach((c, i) => { if (!runs.length || runs[runs.length - 2] !== c.count) runs.push(i + 1, c.count, 1); });
      return full('stsc', 0, 0, u32s(runs.length / 3, ...runs));
    };
    const stts = [];
    for (const k of this.packets) { if (stts.length && stts[stts.length - 1] === k.samples) stts[stts.length - 2]++; else stts.push(1, k.samples); }
    const dinf = () => box('dinf', full('dref', 0, 0, u32s(1), full('url ', 0, 1)));
    const entry = () => {
      const head = [zeros(6), u16s(1), zeros(8), u16s(a.channels, 16, 0, 0), u32s(rate * 65536)];
      if (a.codec === 'Opus') return box('Opus', ...head, box('dOps', Uint8Array.of(0, a.channels), u16s(a.preSkip), u32s(rate), u16s(0), Uint8Array.of(0)));
      // esds: ES descriptor → decoder config (AAC, stream type audio) → the AudioSpecificConfig; then the SL descriptor
      const desc = (tag, ...parts) => { const len = parts.reduce((s, x) => s + x.length, 0), o = new Uint8Array(2 + len); o[0] = tag; o[1] = len; let i = 2; for (const x of parts) { o.set(x, i); i += x.length; } return o; };
      const dec = desc(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), u32s(192000, 128000), desc(5, a.config));
      return box('mp4a', ...head, full('esds', 0, 0, desc(3, u16s(1), Uint8Array.of(0), dec, desc(6, Uint8Array.of(2)))));
    };
    const build = (offsets) => {
      const stco = (track) => { const list = offsets.filter((_, i) => chunks[i].track === track); return full('stco', 0, 0, u32s(list.length, ...list)); };
      const vstbl = box('stbl',
        full('stsd', 0, 0, u32s(1), box('avc1', zeros(6), u16s(1), zeros(16), u16s(this.w, this.h), u32s(0x00480000, 0x00480000, 0), u16s(1), zeros(32), u16s(0x18, 0xffff), box('avcC', this.avcC))),
        full('stts', 0, 0, u32s(1, n, this.dur)), full('stss', 0, 0, u32s(this.keys.length, ...this.keys)), stsc(0),
        full('stsz', 0, 0, u32s(0, n, ...this.frames.map((x) => x.length))), stco(0));
      const video = box('trak', full('tkhd', 0, 3, u32s(0, 0, 1, 0, total), zeros(8), u16s(0, 0, 0, 0), MATRIX, u32s(this.w << 16, this.h << 16)),
        box('mdia', full('mdhd', 0, 0, u32s(0, 0, this.timescale, total), u16s(0x55c4, 0)), full('hdlr', 0, 0, u32s(0), enc.encode('vide'), zeros(12), enc.encode('Video\0')),
          box('minf', full('vmhd', 0, 1, zeros(8)), dinf(), vstbl)));
      const astbl = box('stbl', full('stsd', 0, 0, u32s(1), entry()), full('stts', 0, 0, u32s(stts.length / 2, ...stts)), stsc(1),
        full('stsz', 0, 0, u32s(0, this.packets.length, ...this.packets.map((x) => x.data.length))), stco(1));
      const sound = box('trak', full('tkhd', 0, 3, u32s(0, 0, 2, 0, heardTicks), zeros(8), u16s(0, 0, 0x100, 0), MATRIX, u32s(0, 0)),
        box('edts', full('elst', 0, 0, u32s(1, heardTicks, a.preSkip, 0x10000))),
        box('mdia', full('mdhd', 0, 0, u32s(0, 0, rate, mediaSamples), u16s(0x55c4, 0)), full('hdlr', 0, 0, u32s(0), enc.encode('soun'), zeros(12), enc.encode('Sound\0')),
          box('minf', full('smhd', 0, 0, zeros(4)), dinf(), astbl)));
      return box('moov', full('mvhd', 0, 0, u32s(0, 0, this.timescale, movie, 0x10000), u16s(0x100, 0), zeros(8), MATRIX, zeros(24), u32s(3)), video, sound);
    };
    const ftyp = box('ftyp', enc.encode('isom'), u32s(0x200), enc.encode('isomiso2avc1mp41'));
    let off = ftyp.length + build(chunks.map(() => 0)).length + 8;
    const offsets = chunks.map((c) => { const o = off; off += c.parts.reduce((s, x) => s + x.length, 0); return o; });
    const moov = build(offsets), head = ftyp.length + moov.length, out = new Uint8Array(off), v = new DataView(out.buffer);
    out.set(ftyp, 0); out.set(moov, ftyp.length);
    v.setUint32(head, off - head); out.set(enc.encode('mdat'), head + 4);
    let o = head + 8;
    for (const c of chunks) for (const x of c.parts) { out.set(x, o); o += x.length; }
    return out;
  }
}
