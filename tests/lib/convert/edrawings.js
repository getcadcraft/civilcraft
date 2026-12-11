/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: file-format words and developer errors; what a person reads is worded by each app. */
/**
 * edrawings.js — eDrawings parts and assemblies (.eprt, .easm, CVT.3 wave 2) read in the page. Worked out from the bytes of real files only
 * (no vendor program, SDK or source code): a small header, then a zip archive whose `eModel` member is a text line ";; HSF V19.10 " followed
 * by a stream of one-byte opcodes. After an `I` record the opcode `Z` starts a zlib-compressed run (it ends with `z`). Inside it the model
 * is a tree of segments `(` <length byte> <name> … `)`; each part segment holds one shell, `S` 0x10 0x00, a u32 point count, that many
 * float32 triples (metres), one flag byte (1), a u32 byte length and a face list: one byte 0x20, then for every face a u32 vertex count
 * and that many u32 point indices. Every real file tried holds triangles only. Parts of an assembly are stored already placed, so
 * no placement is read. Tried on four NIST parts that have a STEP file to compare with (volume and box agree to 0.06%) and five assemblies.
 * Not read: colors, the other HSF records (cameras, lights, edges, text), exact surfaces (the file holds none). The archive is untrusted:
 * sizes and indices are checked and capped.
 *
 *   const r = await readEdrawings(bytes) → { parts: [{ name, faces: [{ loops: [[[x, y, z] …]] }] }], notes: [], counts: { parts, triangles } }
 */
import { zipMembers } from './threedxml.js';

export class EdrawingsError extends Error { constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; } }
const bad = (code, vars) => { throw new EdrawingsError(code, vars); };

export const MAX_TRIANGLES = 3000000;
const MAX_STREAM = 800 * 1024 * 1024;

async function inflateZlib(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const out = new Uint8Array(await new Response(s).arrayBuffer());
  if (out.length > MAX_STREAM) bad('edrawings.too_big');
  return out;
}

/** The opcode stream of an `eModel` member: everything after the header line, with its compressed run inflated. */
async function opcodes(model) {
  const head = new TextDecoder('latin1').decode(model.subarray(0, 40));
  if (!/^;; HSF V\d+\.\d+/.test(head)) bad('edrawings.not_hsf');
  // the compressed run: opcode Z, then a zlib header (78 xx)
  let z = -1;
  for (let i = 0; i < Math.min(model.length - 2, 64); i++) if (model[i] === 0x5a && model[i + 1] === 0x78) { z = i + 1; break; }
  if (z < 0) return model;   // not compressed: the stream is plain
  const head2 = model.subarray(0, z - 1);
  // the run ends where the zlib stream does; a byte or two of record framing may follow it
  let inflated = null;
  for (let cut = 0; cut <= 6 && !inflated; cut++) {
    try { inflated = await inflateZlib(model.subarray(z, model.length - cut)); } catch { /* try a shorter run */ }
  }
  if (!inflated) bad('edrawings.inflate');
  const out = new Uint8Array(head2.length + inflated.length);
  out.set(head2, 0); out.set(inflated, head2.length);
  return out;
}

/** Shells of the opcode stream, in order: [{ name, points: Float32Array (metres, xyz…), polys: Uint32Array[] }]. */
function shellsOf(d) {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const out = [];
  let i = 0;
  while (i + 12 < d.length) {
    if (d[i] !== 0x53 || d[i + 1] !== 0x10 || d[i + 2] !== 0x00) { i++; continue; }
    const n = dv.getUint32(i + 3, true), p0 = i + 7, e = p0 + n * 12;
    if (n < 3 || n > 20000000 || e + 6 > d.length) { i++; continue; }
    const L = dv.getUint32(e + 1, true), q = e + 5;
    if (d[e] !== 1 || q + L > d.length || L < 5 || (L - 1) % 4 !== 0 || d[q] !== 0x20) { i++; continue; }
    // the face list must run exactly to its length with every index in range
    const polys = [];
    let p = q + 1, ok = true;
    const end = q + L;
    while (p < end) {
      const c = dv.getUint32(p, true);
      if (c < 3 || p + 4 + c * 4 > end) { ok = false; break; }
      const idx = new Uint32Array(c);
      for (let k = 0; k < c; k++) { const v = dv.getUint32(p + 4 + k * 4, true); if (v >= n) { ok = false; break; } idx[k] = v; }
      if (!ok) break;
      polys.push(idx);
      p += 4 + c * 4;
      if (polys.length > MAX_TRIANGLES) bad('edrawings.too_many_faces');
    }
    if (!ok || p !== end) { i++; continue; }
    const points = new Float32Array(n * 3);
    for (let k = 0; k < n * 3; k++) points[k] = dv.getFloat32(p0 + k * 4, true);
    if (!points.every(Number.isFinite)) { i++; continue; }
    // the segment name: `(` <length> <name> `~` shortly before
    let name = '';
    const back = new TextDecoder('latin1').decode(d.subarray(Math.max(0, i - 48), i));
    const tail = back.slice(Math.max(0, back.lastIndexOf('(')));
    const m = /^\(([\x01-\x40])([ -~]+)~/.exec(tail);
    if (m && m[2].length >= m[1].charCodeAt(0)) name = m[2].slice(0, m[1].charCodeAt(0));
    out.push({ name, points, polys });
    i = end;
  }
  return out;
}

export async function readEdrawings(input) {
  let bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let at = -1;
  for (let i = 0; i < Math.min(bytes.length - 4, 4096); i++) if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 3 && bytes[i + 3] === 4) { at = i; break; }
  if (at < 0) bad('edrawings.not_zip');
  let members;
  try { members = zipMembers(bytes.subarray(at)); } catch (e) { members = zipMembers(bytes); }
  const m = members.get('emodel');
  if (!m) bad('edrawings.no_model');
  const stream = await opcodes(await m.read());
  const shells = shellsOf(stream);
  if (!shells.length) bad('edrawings.no_shell');
  const notes = [];
  const parts = [];
  let triangles = 0;
  shells.forEach((sh, k) => {
    const faces = [];
    const P = (i) => [sh.points[i * 3] * 1000, sh.points[i * 3 + 1] * 1000, sh.points[i * 3 + 2] * 1000];
    for (const idx of sh.polys) {
      faces.push({ loops: [Array.from(idx, P)] });
      triangles += idx.length - 2;
    }
    parts.push({ name: sh.name || 'Part ' + (k + 1), faces, colour: null, solid: false });
  });
  notes.push('Read as triangles: the eDrawings file holds a triangle mesh, not exact surfaces. Colors and other display records are not read.');
  return { parts, notes, counts: { parts: parts.length, occurrences: parts.length, triangles } };
}
