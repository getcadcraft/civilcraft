/* SPDX-License-Identifier: Apache-2.0 */
/**
 * kept.js — what the add-on keeps of a relief (MW.96). DOM-free, no dependency.
 *
 * The SETTINGS travel with the drawing: a small record on the relief's toolpath lines (`packSettings`, well under 2000 characters).
 * The PICTURE stays on the computer that made it, in the add-on's own storage, as 8-bit base64 reduced to at most 256 on the long
 * side (`packPicture`), found again by the record's checksum (`checksum`).
 *
 *   record      { v: 1, relief: id, name, settings: { rel… }, pic: { name, w, h, sum } | null }
 *   id-only     { v: 1, relief: id }                         (the other lines of the relief carry only this)
 */
export const RECORD_MAX = 2000;       // characters of JSON a record may take
export const PIC_LONG = 256;          // the longest side of a picture kept on this computer
export const PIC_KEEP = 8;            // pictures kept; the oldest goes first

const str = (v, n) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);

/** The settings named by `keys`, with only numbers, text and ticks (nothing else is kept). → plain object */
export function packSettings(S, keys) {
  const out = {};
  for (const k of keys) {
    const v = S[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = str(v, 80);
  }
  return out;
}

/** A kept settings object → the settings as the panel holds them: a value is taken when it has the type of the default, else the default. */
export function unpackSettings(rec, defaults, keys) {
  const src = rec && typeof rec === 'object' ? rec : {};
  const out = {};
  for (const k of keys) {
    const d = defaults[k], v = src[k];
    if (typeof d === 'number') out[k] = typeof v === 'number' && Number.isFinite(v) ? v : d;
    else if (typeof d === 'boolean') out[k] = typeof v === 'boolean' ? v : d;
    else if (typeof d === 'string') out[k] = typeof v === 'string' ? str(v, 80) : d;
    else out[k] = d;
  }
  return out;
}

/** The record for the first line(s) of a relief. → { v, relief, name, settings, pic } */
export function makeRecord({ id, name, settings, pic }) {
  return { v: 1, relief: str(id, 40), name: str(name, 80), settings, pic: pic ? { name: str(pic.name, 80), w: pic.w | 0, h: pic.h | 0, sum: str(pic.sum, 16) } : null };
}

/** The id-only mark of the other lines. */
export const markOf = (id) => ({ v: 1, relief: str(id, 40) });

/** One record of unknown origin → a safe one, or null. The id-only mark comes back as { v, relief } with no settings. Never throws. */
export function cleanRecord(r) {
  try {
    if (!r || typeof r !== 'object' || r.v !== 1 || typeof r.relief !== 'string' || !r.relief || r.relief.length > 40) return null;
    if (r.settings === undefined) return { v: 1, relief: r.relief };
    if (!r.settings || typeof r.settings !== 'object' || Array.isArray(r.settings)) return null;
    const settings = {};
    for (const [k, v] of Object.entries(r.settings)) {
      if (!/^[A-Za-z][A-Za-z0-9]{0,30}$/.test(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) settings[k] = v; else if (typeof v === 'boolean') settings[k] = v; else if (typeof v === 'string') settings[k] = str(v, 80);
    }
    let pic = null;
    const p = r.pic;
    if (p && typeof p === 'object' && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && typeof p.sum === 'string' && /^[0-9a-f]{1,16}$/.test(p.sum)) pic = { name: str(p.name, 80), w: p.w, h: p.h, sum: p.sum };
    const out = { v: 1, relief: r.relief, name: str(r.name, 80), settings, pic };
    return JSON.stringify(out).length <= RECORD_MAX ? out : null;
  } catch { return null; }
}

/** A list of records (one per line, in any order, with id-only marks) → one entry per relief that has a full record: [{ ...record, n: lines }]. Never throws. */
export function cleanKept(list) {
  const byId = new Map();
  try {
    for (const raw of Array.isArray(list) ? list : []) {
      const r = cleanRecord(raw);
      if (!r) continue;
      let e = byId.get(r.relief);
      if (!e) byId.set(r.relief, (e = { rec: null, n: 0 }));
      e.n++;
      if (r.settings && !e.rec) e.rec = r;
    }
  } catch { /* what is read so far stands */ }
  const out = [];
  for (const e of byId.values()) if (e.rec) out.push({ ...e.rec, n: e.n });
  return out;
}

/** FNV-1a over the 8-bit grey values and the size. → 8 hex digits. The same picture always gives the same sum; a changed one does not. */
export function checksum(image) {
  let a = 0x811c9dc5;
  const mix = (b) => { a = Math.imul(a ^ (b & 255), 0x01000193) >>> 0; };
  for (const n of [image.w, image.h]) { mix(n); mix(n >> 8); mix(n >> 16); }
  const d = image.data;
  for (let i = 0; i < d.length; i++) mix(Math.round(Math.max(0, Math.min(1, d[i])) * 255));
  return a.toString(16).padStart(8, '0');
}

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (s) => { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; };

/** A picture → what is kept on this computer: { w, h, data (8-bit, base64), from: { w, h } } reduced to at most PIC_LONG on the long side by block averages. */
export function packPicture(image, long = PIC_LONG) {
  const { w, h, data } = image;
  const k = Math.max(w, h) > long ? long / Math.max(w, h) : 1;
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const out = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const y0 = Math.floor((j * h) / H), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * h) / H));
    for (let i = 0; i < W; i++) {
      const x0 = Math.floor((i * w) / W), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * w) / W));
      let s = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += data[y * w + x]; n++; }
      out[j * W + i] = Math.round(Math.max(0, Math.min(1, s / n)) * 255);
    }
  }
  return { w: W, h: H, data: b64(out), from: { w, h } };
}

/** What packPicture made (or anything alike) → { w, h, data: Float32Array } or null when it is broken. Never throws. */
export function unpackPicture(rec) {
  try {
    if (!rec || !Number.isInteger(rec.w) || !Number.isInteger(rec.h) || rec.w < 1 || rec.h < 1 || rec.w * rec.h > 1e6 || typeof rec.data !== 'string') return null;
    const bytes = unb64(rec.data);
    if (bytes.length !== rec.w * rec.h) return null;
    const data = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) data[i] = bytes[i] / 255;
    return { w: rec.w, h: rec.h, data };
  } catch { return null; }
}

/** The kept pictures' order after one more is added: [oldest … newest] → { list, drop } (drop = the sums to remove from storage). */
export function keepOrder(list, sum, max = PIC_KEEP) {
  const l = (Array.isArray(list) ? list : []).filter((s) => typeof s === 'string' && s !== sum);
  l.push(sum);
  const drop = l.length > max ? l.splice(0, l.length - max) : [];
  return { list: l, drop };
}
