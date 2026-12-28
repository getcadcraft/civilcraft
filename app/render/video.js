/* SPDX-License-Identifier: Apache-2.0 */
/**
 * video.js — frames to a video file in the browser (0.6 LC.10), with the browser's own encoder: WebCodecs `VideoEncoder`
 * (VP9, else VP8) → webm.js (ours) → a .webm file. No encoder (an older browser) → the frames as numbered PNG pictures in a
 * ZIP, which any video editor turns into a video. Nothing leaves the computer. Shared by ModelCraft and BimCraft: canonical
 * in modelcraft/dev/render/, byte-identical copy in bimcraft/dev/render/ (node tools/render/sync.mjs).
 *
 *   videoSupport(w, h, fps) → Promise<{webm: {codec, id} | null, mp4: {codec} | null}>   what this browser can encode at that size
 *   createVideoSink({kind 'webm' | 'mp4' | 'png', w, h, fps})   (mp4: H.264 through WebCodecs in our own MP4 file, mp4.js; 0.7 RN.10) → Promise<{add(canvas, i), finish() → {blob, ext, mime}, abort()}>
 *     add() takes the finished frame's canvas (any size: it is drawn at w × h) and waits when the encoder is busy.
 *
 * w and h are made even (VP8/VP9 4:2:0 need it); key frames every 2 seconds (a cluster each, so players seek).
 *
 * Sound (MW.1333): createVideoSink({…, audio: {sampleRate: 48000, channels: 1 | 2, pcm: [Float32Array per channel], fadeOut?}})
 *   writes a sound track with the browser's own AudioEncoder at finish(): the sound is cut (or filled with silence) to the
 *   pictures added, with a fade over the last `fadeOut` seconds. Opus in WebM; AAC in MP4, else Opus in MP4.
 *   audioSupport('webm' | 'mp4', channels) → {codec, id} | null. No sound for the ZIP. Without `audio` nothing changes.
 */
import { WebmWriter, zipStored } from './webm.js';
import { Mp4Writer } from './mp4.js';

// 0.7 RN.10: H.264 for MP4 (High, then Main, then Baseline at level 5.1 / 4.0), in the AVC format (length-prefixed NAL units, so
// the encoder hands the avcC record over as decoderConfig.description)
const AVC = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033', 'avc1.640028', 'avc1.42e028'];   // i18n-ignore: codec strings
const CODECS = [
  { codec: 'vp09.00.10.08', id: 'V_VP9' },   // i18n-ignore: codec strings
  { codec: 'vp8', id: 'V_VP8' },   // i18n-ignore: codec strings
];

export const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const bitrate = (w, h, fps) => Math.round(Math.min(40e6, Math.max(1e6, w * h * fps * 0.12)));

export async function videoSupport(w, h, fps) {
  const VE = globalThis.VideoEncoder;
  if (!VE || !globalThis.VideoFrame) return { webm: null, mp4: null };
  let mp4 = null;
  for (const codec of AVC) {
    try {
      const r = await VE.isConfigSupported({ codec, width: even(w), height: even(h), bitrate: bitrate(w, h, fps), framerate: fps, avc: { format: 'avc' } });
      if (r && r.supported) { mp4 = { codec }; break; }
    } catch { /* not this profile */ }
  }
  for (const c of CODECS) {
    try {
      const r = await VE.isConfigSupported({ codec: c.codec, width: even(w), height: even(h), bitrate: bitrate(w, h, fps), framerate: fps });
      if (r && r.supported) return { webm: c, mp4 };
    } catch { /* this codec string is not known here */ }
  }
  return { webm: null, mp4 };
}

export const SOUND_RATE = 48000;
const soundConfig = (codec, channels) => ({ codec, sampleRate: SOUND_RATE, numberOfChannels: channels, bitrate: channels > 1 ? 160000 : 96000, ...(codec === 'mp4a.40.2' ? { aac: { format: 'aac' } } : {}) });   // i18n-ignore: codec strings

export async function audioSupport(kind, channels = 2) {
  const AE = globalThis.AudioEncoder;
  if (!AE || !globalThis.AudioData || (kind !== 'webm' && kind !== 'mp4')) return null;
  for (const c of kind === 'mp4' ? [{ codec: 'mp4a.40.2', id: 'mp4a' }, { codec: 'opus', id: 'Opus' }] : [{ codec: 'opus', id: 'A_OPUS' }]) {   // i18n-ignore: codec strings
    try { const r = await AE.isConfigSupported(soundConfig(c.codec, channels)); if (r && r.supported) return c; } catch { /* not this one */ }
  }
  return null;
}

/** The sound exactly `samples` long (cut, or filled with silence), fading to nothing over the last `fade` samples. */
export function fitSound(pcm, samples, fade = 0) {
  return pcm.map((ch) => {
    const out = new Float32Array(samples);
    out.set(ch.length > samples ? ch.subarray(0, samples) : ch);
    const n = Math.min(samples, Math.round(fade));
    for (let i = 0; i < n; i++) out[samples - n + i] *= n > 1 ? (n - 1 - i) / (n - 1) : 0;
    return out;
  });
}

/** The OpusHead record (RFC 7845 §5.1) when the encoder does not hand one over. */
export function opusHead(channels, preSkip = 312, rate = SOUND_RATE) {
  const b = new Uint8Array(19), v = new DataView(b.buffer);
  b.set(new TextEncoder().encode('OpusHead'));
  b[8] = 1; b[9] = channels; v.setUint16(10, preSkip, true); v.setUint32(12, rate, true);
  return b;
}

/**
 * Encode `audio` for a video of `seconds` → {codec, packets: [{data, samples}], head, preSkip, config, samples, channels}.
 * Opus: the lead-in the encoder adds (pre-skip) is covered by extra samples at the end, so what is heard is as long as the pictures.
 */
async function encodeSound(audio, seconds, sup) {
  if (audio.sampleRate !== SOUND_RATE) throw new Error('sound: 48 kHz');   // i18n-ignore: a programming error
  const channels = Math.min(2, Math.max(1, audio.pcm.length)), samples = Math.round(seconds * SOUND_RATE);
  const pcm = fitSound(audio.pcm.slice(0, channels), samples, (audio.fadeOut || 0) * SOUND_RATE);
  const opus = sup.codec === 'opus', FRAME = opus ? 960 : 1024;
  const feed = opus ? Math.ceil((samples + 312 + 648) / FRAME) * FRAME : samples;
  const packets = [];
  let failed = null, description = null;
  const enc = new AudioEncoder({
    output(chunk, meta) {
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      const d = meta?.decoderConfig?.description;
      if (d && !description) description = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0));
      packets.push({ data: b, samples: FRAME });
    },
    error(e) { failed = e; },
  });
  enc.configure(soundConfig(sup.codec, channels));
  for (let at = 0; at < feed && !failed; at += FRAME) {
    const n = Math.min(FRAME, feed - at), data = new Float32Array(n * channels);
    for (let c = 0; c < channels; c++) if (at < samples) data.set(pcm[c].subarray(at, Math.min(samples, at + n)), c * n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SOUND_RATE, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((at * 1e6) / SOUND_RATE), data });
    try { enc.encode(ad); } finally { ad.close(); }
    while (enc.encodeQueueSize > 50) await new Promise((r) => setTimeout(r, 5));
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
  let head = null, preSkip = 0;
  if (opus) {
    head = description && description.length >= 19 && String.fromCharCode(...description.subarray(0, 8)) === 'OpusHead' ? description : opusHead(channels);   // i18n-ignore: the record's name
    preSkip = head[10] | (head[11] << 8);
    // only the packets that are needed: the lead-in plus the sound
    packets.length = Math.min(packets.length, Math.ceil((samples + preSkip) / FRAME));
  } else {
    if (!description) throw new Error('no-sound-encoder');
    head = description;
  }
  return { codec: sup.codec, packets, head, preSkip, samples, channels };
}

/** A canvas of exactly w × h holding the frame (the renderer's canvas is the right size already; this copes when not). */
function frameCanvas(src, w, h, keep) {
  if (src.width === w && src.height === h) return src;
  const c = keep.c || (keep.c = Object.assign(document.createElement('canvas'), { width: w, height: h }));
  c.getContext('2d').drawImage(src, 0, 0, w, h);
  return c;
}

export async function createVideoSink({ kind = 'webm', w, h, fps = 30, app = 'CadCraft', audio = null } = {}) {
  w = even(w); h = even(h);
  const keep = {};
  let soundSup = null, made = 0;
  if (audio && kind !== 'png') {
    soundSup = await audioSupport(kind, Math.min(2, Math.max(1, audio.pcm.length)));
    if (!soundSup) throw new Error('no-sound-encoder');
  }
  const soundFor = () => encodeSound(audio, made / fps, soundSup);
  if (kind === 'webm') {
    const sup = await videoSupport(w, h, fps);
    if (!sup.webm) throw new Error('no-encoder');
    const track = soundSup ? { channels: Math.min(2, Math.max(1, audio.pcm.length)), sampleRate: SOUND_RATE, head: opusHead(1), preSkip: 312 } : null;
    const writer = new WebmWriter({ codec: sup.webm.id, width: w, height: h, fps, app, audio: track });
    let failed = null;
    const enc = new VideoEncoder({
      output(chunk) {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        try { writer.add(b, chunk.timestamp / 1000, chunk.type === 'key'); } catch (e) { failed = e; }
      },
      error(e) { failed = e; },
    });
    enc.configure({ codec: sup.webm.codec, width: w, height: h, bitrate: bitrate(w, h, fps), framerate: fps, latencyMode: 'quality' });
    return {
      kind, w, h, codec: sup.webm.id,
      async add(canvas, i) {
        if (failed) throw failed;
        while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 10));
        const vf = new VideoFrame(frameCanvas(canvas, w, h, keep), { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        try { enc.encode(vf, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 }); } finally { vf.close(); }
        made = Math.max(made, i + 1);
      },
      async finish() {
        await enc.flush();
        enc.close();
        if (failed) throw failed;
        if (track) {
          const s = await soundFor();
          track.head = s.head; track.preSkip = s.preSkip; track.channels = s.channels;
          const discard = Math.max(0, ((s.packets.length * 960 - s.preSkip - s.samples) * 1e9) / SOUND_RATE);
          s.packets.forEach((p, i) => writer.addAudio(p.data, i * 20, i === s.packets.length - 1 ? discard : 0));
        }
        return { blob: new Blob([writer.finish()], { type: 'video/webm' }), ext: 'webm', mime: 'video/webm' };   // i18n-ignore: media types
      },
      abort() { try { enc.close(); } catch { /* already closed */ } },
    };
  }
  if (kind === 'mp4') {
    const sup = await videoSupport(w, h, fps);
    if (!sup.mp4) throw new Error('no-encoder');
    let failed = null, writer = null;
    const pending = [];
    const enc = new VideoEncoder({
      output(chunk, meta) {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        try {
          const d = meta?.decoderConfig?.description;   // the avcC record (an ArrayBuffer or a view of one)
          if (!writer && d) writer = new Mp4Writer({ w, h, fps, avcC: ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0)) });
          if (writer) { for (const p of pending.splice(0)) writer.add(p.b, p.key); writer.add(b, chunk.type === 'key'); }
          else pending.push({ b, key: chunk.type === 'key' });
        } catch (e) { failed = e; }
      },
      error(e) { failed = e; },
    });
    enc.configure({ codec: sup.mp4.codec, width: w, height: h, bitrate: bitrate(w, h, fps), framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } });
    return {
      kind, w, h, codec: sup.mp4.codec,
      async add(canvas, i) {
        if (failed) throw failed;
        while (enc.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 10));
        const vf = new VideoFrame(frameCanvas(canvas, w, h, keep), { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        try { enc.encode(vf, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 }); } finally { vf.close(); }
        made = Math.max(made, i + 1);
      },
      async finish() {
        await enc.flush();
        enc.close();
        if (failed) throw failed;
        if (!writer) throw new Error('no-encoder');
        if (soundSup) {
          const s = await soundFor();
          writer.audio = { codec: soundSup.id, channels: s.channels, sampleRate: SOUND_RATE, config: s.head, preSkip: s.preSkip };
          writer.audioSamples = s.samples;
          for (const p of s.packets) writer.addAudio(p.data, p.samples);
        }
        return { blob: new Blob([writer.finish()], { type: 'video/mp4' }), ext: 'mp4', mime: 'video/mp4' };   // i18n-ignore: media types
      },
      abort() { try { enc.close(); } catch { /* already closed */ } },
    };
  }
  // pictures: numbered PNG files in a ZIP
  const files = [];
  return {
    kind: 'png', w, h,
    async add(canvas, i) {
      const c = frameCanvas(canvas, w, h, keep);
      const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));   // i18n-ignore: a media type
      files.push({ name: 'frame-' + String(i + 1).padStart(5, '0') + '.png', data: new Uint8Array(await blob.arrayBuffer()) });   // i18n-ignore: file names
    },
    async finish() { return { blob: new Blob([zipStored(files)], { type: 'application/zip' }), ext: 'zip', mime: 'application/zip' }; },   // i18n-ignore: media types
    abort() { files.length = 0; },
  };
}
