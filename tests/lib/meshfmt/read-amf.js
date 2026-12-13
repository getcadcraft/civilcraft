/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-amf.js — Additive Manufacturing File Format .amf (ISO/ASTM 52915; CVT.3). XML, plain or inside a one-file zip (the standard
 * allows ZIP compression). <amf unit> → <object id> → <mesh> → <vertices><vertex><coordinates><x y z>, <volume> → <triangle><v1 v2 v3>.
 * Colour: <color><r g b a> on an object, volume or triangle; <material> colours by id. Units: millimeter (default), inch, feet,
 * meter, micrometer. Not read: constellations, textures, curved-triangle edges (<edge>), metadata.
 *   readAmf(bytes) → async scene   (Z up; unit in metres)
 */
import { newScene, note, asText, u8, parseXml, kid, kids, MeshBuilder, sane, bad, inflate, startsWith, dvOf } from './core.js';

const UNITS = { millimeter: 0.001, inch: 0.0254, feet: 0.3048, meter: 1, micrometer: 1e-6 };

/** The first .amf entry of a zip (stored or deflated), without a zip library. */
async function unzipFirst(b) {
  const dv = dvOf(b); let o = 0;
  while (o + 30 <= b.length && dv.getUint32(o, true) === 0x04034b50) {
    const flags = dv.getUint16(o + 6, true), method = dv.getUint16(o + 8, true); let csize = dv.getUint32(o + 18, true);
    const nl = dv.getUint16(o + 26, true), el = dv.getUint16(o + 28, true); const name = asText(b.subarray(o + 30, o + 30 + nl)); const start = o + 30 + nl + el;
    if (flags & 8 && !csize) { // sizes after the data: find the central directory entry instead
      let e = b.length - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--; const cd = dv.getUint32(e + 16, true); const cn = dv.getUint16(e + 10, true); let q = cd;
      for (let i = 0; i < cn; i++) { const nl2 = dv.getUint16(q + 28, true), el2 = dv.getUint16(q + 30, true), cl = dv.getUint16(q + 32, true); const nm = asText(b.subarray(q + 46, q + 46 + nl2)); if (nm === name) csize = dv.getUint32(q + 20, true); q += 46 + nl2 + el2 + cl; }
    }
    const data = b.subarray(start, start + csize);
    if (/\.amf$/i.test(name) || !/\//.test(name)) return method === 0 ? data : inflate(data, 'deflate-raw');
    o = start + csize;
  }
  throw bad('AMF', 'the zip holds no AMF document');
}

export async function readAmf(input) {
  let b = u8(input); const S = newScene('AMF', 'z', 0.001);
  if (b[0] === 0x50 && b[1] === 0x4b) b = u8(await unzipFirst(b));
  const doc = parseXml(asText(b)); const amf = kid(doc, 'amf'); if (!amf) throw bad('AMF', 'no <amf> element');
  const unit = (amf.attrs.unit || 'millimeter').toLowerCase(); S.unit = UNITS[unit] ?? 0.001; if (!(unit in UNITS)) note(S, 'an unknown unit was read as millimeters');
  const rgba = (c) => { if (!c) return null; const g = (t) => { const k = kid(c, t); return k ? parseFloat(k.text) : NaN; }; const r = g('r'), gg = g('g'), bl = g('b'); if (![r, gg, bl].every(Number.isFinite)) return null; const a = g('a'); return [r, gg, bl, Number.isFinite(a) ? a : 1]; };
  const mats = new Map(); for (const m of kids(amf, 'material')) { const c = rgba(kid(m, 'color')); if (c) mats.set(m.attrs.id, c); }
  for (const obj of kids(amf, 'object')) {
    const mesh = kid(obj, 'mesh'); if (!mesh) continue;
    const verts = kid(mesh, 'vertices'); if (!verts) { note(S, 'an object without vertices'); continue; }
    const P = []; for (const v of kids(verts, 'vertex')) { const c = kid(v, 'coordinates'); const g = (t) => { const k = c && kid(c, t); return k ? parseFloat(k.text) : 0; }; P.push(g('x'), g('y'), g('z')); }
    const objCol = rgba(kid(obj, 'color'));
    const volumes = kids(mesh, 'volume');
    const mb = new MeshBuilder('Object ' + (obj.attrs.id ?? ''));
    mb.P = P; const nv = P.length / 3;
    for (const vol of volumes) {
      const vc = rgba(kid(vol, 'color')) || (vol.attrs.materialid && mats.get(vol.attrs.materialid)) || objCol;
      for (const t of kids(vol, 'triangle')) {
        const ids = ['v1', 'v2', 'v3'].map((k) => { const e = kid(t, k); return e ? parseInt(e.text, 10) : -1; });
        const tc = rgba(kid(t, 'color')) || vc;
        mb.f(ids, tc);
      }
      if (kids(vol, 'metadata').length) { /* names are not kept */ }
    }
    const m = sane(mb.done(), S); if (m) S.meshes.push(m);
    void nv;
  }
  if (kids(amf, 'constellation').length) note(S, 'constellations (arrangements of copies) are not applied');
  if (!S.meshes.length) throw bad('AMF', 'no mesh was found');
  return S;
}
