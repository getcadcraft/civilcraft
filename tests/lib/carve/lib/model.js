/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — a 3D model file read into triangles, for a relief (lib/carve). DOM-free, no library. MW.234.
 *   readModel(name, bytes) → { format: 'stl' | 'obj', n, pos: Float64Array(9n) }   by the file's extension; an unknown one is tried as STL
 *   readStl(bytes) → the same: binary (80 bytes of header, a count, 50 bytes a triangle) or text ("vertex x y z", three to a triangle)
 *   readObj(text)  → the same: "v x y z" and "f" with v, v/vt, v//vn, v/vt/vn and counting back from the end (negative); a face with more
 *                    than three corners is split into triangles from its first corner. Everything else in the file is passed over.
 * The units of the file do not matter: the relief's width and depth are typed in millimeters. A triangle with a number that is not finite is
 * left out. Errors carry a `key` of the add-on's words.
 */
export const MAX_TRIANGLES = 3e6;

const fail = (key, params) => { throw Object.assign(new Error(key), { key, params }); };
const TD = new TextDecoder();

/** Collects triangles into a growing Float64Array. */
function collector() {
  let pos = new Float64Array(9 * 1024), n = 0;
  return {
    add(a) {
      for (let k = 0; k < 9; k++) if (!Number.isFinite(a[k])) return;
      if (n >= MAX_TRIANGLES) fail('carve.err.model.many', { max: MAX_TRIANGLES });
      if (9 * (n + 1) > pos.length) { const bigger = new Float64Array(pos.length * 2); bigger.set(pos); pos = bigger; }
      pos.set(a, 9 * n); n++;
    },
    done(format) {
      if (!n) fail('carve.err.model.empty');
      return { format, n, pos: pos.slice(0, 9 * n) };
    },
  };
}

function binaryStl(u8, count) {
  if (count > MAX_TRIANGLES) fail('carve.err.model.many', { max: MAX_TRIANGLES });
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = collector(), a = new Array(9);
  for (let t = 0; t < count; t++) {
    const at = 84 + 50 * t + 12;   // past the facet normal, which is not used
    for (let k = 0; k < 9; k++) a[k] = dv.getFloat32(at + 4 * k, true);
    out.add(a);
  }
  return out.done('stl');
}

function textStl(text) {
  const out = collector(), a = new Array(9), re = /\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi;
  let k = 0, m;
  while ((m = re.exec(text))) {
    a[k] = Number(m[1]); a[k + 1] = Number(m[2]); a[k + 2] = Number(m[3]);
    k += 3;
    if (k === 9) { out.add(a); k = 0; }
  }
  return out.done('stl');
}

export function readStl(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const count = u8.length >= 84 ? new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(80, true) : -1;
  // a binary file says how long it is; many of them also begin with the word "solid", so the length is believed first
  if (count > 0 && u8.length === 84 + 50 * count) return binaryStl(u8, count);
  const head = TD.decode(u8.subarray(0, Math.min(u8.length, 2000)));
  if (/^\s*solid\b/i.test(head) && /\b(facet|vertex)\b/i.test(head)) return textStl(TD.decode(u8));
  if (count > 0 && u8.length > 84 + 50 * count) return binaryStl(u8, count);   // some writers add bytes after the last triangle
  fail('carve.err.model');
}

export function readObj(text) {
  const v = [], out = collector(), a = new Array(9);
  const put = (slot, i) => { a[slot] = v[3 * i]; a[slot + 1] = v[3 * i + 1]; a[slot + 2] = v[3 * i + 2]; };
  for (const line of String(text).replace(/\\\r?\n/g, ' ').split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'v') v.push(Number(w[1]), Number(w[2]), Number(w[3]));
    else if (w[0] === 'f') {
      const have = v.length / 3, ids = [];
      for (let k = 1; k < w.length; k++) {
        const i = parseInt(w[k], 10);
        if (!i) { if (w[k].startsWith('#')) break; continue; }
        const at = i > 0 ? i - 1 : have + i;
        if (at >= 0 && at < have) ids.push(at);
      }
      for (let k = 2; k < ids.length; k++) { put(0, ids[0]); put(3, ids[k - 1]); put(6, ids[k]); out.add(a); }
    }
  }
  return out.done('obj');
}

export function readModel(name, bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return /\.obj$/i.test(String(name)) ? readObj(TD.decode(u8)) : readStl(u8);
}
