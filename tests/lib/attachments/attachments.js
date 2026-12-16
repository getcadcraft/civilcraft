/* SPDX-License-Identifier: Apache-2.0 */
/**
 * attachments.js: files attached to a design (0.15 MW.691; DOM-free). Canonical: lib/attachments/, copied to the apps by
 * tools/attachments/sync.mjs (never edit a copy).
 *
 *   doc.attachments = [{ id, name, type, size, data (base64), added (ISO time) }]     absent when there are none
 *
 * The files travel inside the design file, so the limits keep the design openable. A list is never changed in place: every
 * operation returns a new list (the apps keep the old one for Undo).
 */
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_TOTAL = 25 * 1024 * 1024;
export const MAX_COUNT = 100;
export const MAX_NAME = 120;

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const ID = /^a[0-9a-z]{1,20}$/;
const TYPE = /^[A-Za-z0-9][A-Za-z0-9.+-]{0,60}\/[A-Za-z0-9][A-Za-z0-9.+-]{0,80}$/;

/** A file name without folders or control characters. */
export function cleanName(s) {
  const base = String(s ?? '').replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, '').split(/[\\/]/).pop().trim();
  if (!base || /^\.+$/.test(base)) return 'file';
  if (base.length <= MAX_NAME) return base;
  const dot = base.lastIndexOf('.'), ext = dot > 0 && base.length - dot <= 12 ? base.slice(dot) : '';
  return base.slice(0, MAX_NAME - ext.length) + ext;
}
export const cleanType = (s) => (typeof s === 'string' && TYPE.test(s) ? s.toLowerCase() : 'application/octet-stream');

/** The bytes a base64 string holds, or -1 when it is not base64. */
export function b64Size(s) {
  if (typeof s !== 'string' || s.length % 4 !== 0 || !B64.test(s)) return -1;
  return (s.length / 4) * 3 - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0);
}
export function toB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromB64(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const totalSize = (list) => (list || []).reduce((n, a) => n + a.size, 0);

function freeName(list, name) {
  const have = new Set(list.map((a) => a.name.toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) { const n = cleanName(stem.slice(0, MAX_NAME - ext.length - 6) + ' (' + i + ')' + ext); if (!have.has(n.toLowerCase())) return n; }
}
const newId = (list) => {
  const have = new Set(list.map((a) => a.id));
  for (;;) { const id = 'a' + Math.floor(Math.random() * 36 ** 8).toString(36); if (!have.has(id)) return id; }
};

/** Why a file of this size cannot be added to the list: 'count' | 'big' | 'total' | null. */
export function refusal(list, size) {
  if ((list || []).length >= MAX_COUNT) return 'count';
  if (size > MAX_FILE) return 'big';
  if (totalSize(list) + size > MAX_TOTAL) return 'total';
  return null;
}
/** → { ok: true, list, item } | { ok: false, code } */
export function add(list, { name, type, bytes }, when = new Date()) {
  const have = list || [];
  const code = refusal(have, bytes.length);
  if (code) return { ok: false, code };
  const item = { id: newId(have), name: freeName(have, cleanName(name)), type: cleanType(type), size: bytes.length, data: toB64(bytes), added: when.toISOString().slice(0, 19) + 'Z' };
  return { ok: true, list: [...have, item], item };
}
export function rename(list, id, name) {
  const others = list.filter((a) => a.id !== id), nm = String(name ?? '').trim();
  if (!nm || others.length === list.length) return list;
  const n = freeName(others, cleanName(nm));
  return list.map((a) => (a.id === id ? { ...a, name: n } : a));
}
export const remove = (list, id) => list.filter((a) => a.id !== id);

/** An untrusted file's list → { list, dropped }: a damaged entry or one past a limit is left out and counted. */
export function clean(raw) {
  const out = [], ids = new Set();
  let dropped = 0, total = 0;
  if (raw === undefined || raw === null) return { list: out, dropped };
  if (!Array.isArray(raw)) return { list: out, dropped: 1 };
  for (const a of raw) {
    const size = a && typeof a === 'object' ? b64Size(a.data) : -1;
    if (size < 0 || size > MAX_FILE || total + size > MAX_TOTAL || out.length >= MAX_COUNT) { dropped++; continue; }
    const id = typeof a.id === 'string' && ID.test(a.id) && !ids.has(a.id) ? a.id : newId(out);
    ids.add(id); total += size;
    out.push({ id, name: freeName(out, cleanName(a.name)), type: cleanType(a.type), size, data: a.data, added: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(a.added) ? a.added : '' });
  }
  return { list: out, dropped };
}

/** What a copy may be opened as in the browser's own viewer (chosen by the name's ending, never by what the file claims), or null.
 *  Nothing that can run script is here (no HTML, no SVG, no XML). */
const VIEW = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', txt: 'text/plain;charset=utf-8', md: 'text/plain;charset=utf-8', csv: 'text/plain;charset=utf-8' };
export const viewType = (name) => { const m = /\.([A-Za-z0-9]+)$/.exec(name); const k = m && m[1].toLowerCase(); return k && Object.hasOwn(VIEW, k) ? VIEW[k] : null; };
