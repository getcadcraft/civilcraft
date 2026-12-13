/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-3ds.js — 3D Studio .3ds (CVT.3). From the published chunk layout (the 3DS file format notes: a chunk is u16 id + u32 length
 * including its 6-byte header; 0x4D4D main → 0x3D3D editor → 0x4000 named object → 0x4100 triangle mesh → 0x4110 vertices,
 * 0x4120 faces, 0x4130 material groups, 0x4140 texture coordinates). Vertices in a .3ds are stored in world space (the 0x4160 matrix
 * only records the pivot), so they are used as stored. Materials: 0xAFFF → 0xA000 name, 0xA020 diffuse colour. 0x0100 master scale.
 * Not read: the key-framer (0xB000: animation, instances), lights, cameras, smoothing groups, textures (names only).
 *   read3ds(bytes) → scene   (Z up, units unknown)
 */
import { newScene, note, dvOf, u8, MeshBuilder, sane, bad, startsWith } from './core.js';

export function sniff3ds(b) { return b.length > 6 && b[0] === 0x4d && b[1] === 0x4d; }

export function read3ds(input) {
  const b = u8(input); const dv = dvOf(b); const S = newScene('3ds', 'z', null);
  if (!sniff3ds(b)) throw bad('3DS', 'it does not start with the 3DS main chunk');
  const mats = new Map(); let scale = 1;
  const zstr = (o, end) => { let s = ''; while (o < end && b[o]) s += String.fromCharCode(b[o++]); return [s, o + 1]; };
  const kids = (o, end, fn, depth = 0) => {
    if (depth > 24) throw bad('3DS', 'chunks nest too deeply');
    while (o + 6 <= end) { const id = dv.getUint16(o, true), len = dv.getUint32(o + 2, true); if (len < 6 || o + len > end + 0) { if (o + len > end) { note(S, 'a chunk runs past the end of its parent'); return; } } fn(id, o + 6, o + len, depth); o += len; }
  };
  const color = (o, end) => { let c = null; kids(o, end, (id, s) => { if (id === 0x0011 || id === 0x0013 && false) c = [dv.getUint8(s) / 255, dv.getUint8(s + 1) / 255, dv.getUint8(s + 2) / 255, 1]; if (id === 0x0010) c = [dv.getFloat32(s, true), dv.getFloat32(s + 4, true), dv.getFloat32(s + 8, true), 1]; if (id === 0x0012 && !c) c = [dv.getUint8(s) / 255, dv.getUint8(s + 1) / 255, dv.getUint8(s + 2) / 255, 1]; }); return c; };
  const material = (o, end) => { let name = '', diff = null; kids(o, end, (id, s, e) => { if (id === 0xA000) name = zstr(s, e)[0]; else if (id === 0xA020) diff = color(s, e); else if (id === 0xA200) note(S, 'texture maps are not read'); }); if (name) mats.set(name, diff); };
  const trimesh = (name, o, end) => {
    let P = null, faces = null; const groups = []; let uv = false;
    kids(o, end, (id, s, e) => {
      if (id === 0x4110) { const n = dv.getUint16(s, true); if (s + 2 + n * 12 > e) throw bad('3DS', 'the vertex list is cut short'); P = new Float64Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = dv.getFloat32(s + 2 + i * 4, true); }
      else if (id === 0x4120) {
        const n = dv.getUint16(s, true); if (s + 2 + n * 8 > e) throw bad('3DS', 'the face list is cut short'); faces = new Int32Array(n * 3);
        for (let i = 0; i < n; i++) { faces[i * 3] = dv.getUint16(s + 2 + i * 8, true); faces[i * 3 + 1] = dv.getUint16(s + 4 + i * 8, true); faces[i * 3 + 2] = dv.getUint16(s + 6 + i * 8, true); }
        kids(s + 2 + n * 8, e, (id2, s2, e2) => { if (id2 === 0x4130) { const [mn, p] = zstr(s2, e2); const c = dv.getUint16(p, true); const list = []; for (let i = 0; i < c && p + 2 + i * 2 + 2 <= e2; i++) list.push(dv.getUint16(p + 2 + i * 2, true)); groups.push([mn, list]); } });
      } else if (id === 0x4140) uv = true;
    });
    if (!P || !faces) { note(S, 'an object with no triangles'); return; }
    const mb = new MeshBuilder(name); mb.P = Array.from(P);
    const col = new Array(faces.length / 3).fill(null);
    for (const [mn, list] of groups) { const c = mats.get(mn) || null; if (c) for (const f of list) if (f < col.length) col[f] = c; }
    const any = col.some(Boolean);
    for (let f = 0; f < faces.length / 3; f++) mb.f([faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2]], any ? (col[f] || [0.8, 0.8, 0.8, 1]) : null);
    const m = sane(mb.done(), S); if (m) S.meshes.push(m);
    if (uv) note(S, 'texture coordinates are not kept');
  };
  const walk = (id, s, e, depth) => {
    if (id === 0x4D4D) kids(s, e, walk, depth + 1);
    else if (id === 0x3D3D) kids(s, e, (i2, s2, e2, d) => {
      if (i2 === 0x0100) scale = dv.getFloat32(s2, true) || 1;
      else if (i2 === 0xAFFF) material(s2, e2);
    }, depth + 1);
  };
  const n = b.length; const top = dv.getUint16(0, true); if (top !== 0x4D4D) throw bad('3DS', 'no main chunk');
  walk(0x4D4D, 6, Math.min(n, dv.getUint32(2, true) || n), 0);
  // second pass for objects: materials are read first so groups can be coloured (they come first in practice, but not always)
  const objs = (id, s, e, depth) => {
    if (id === 0x4D4D) kids(s, e, objs, depth + 1);
    else if (id === 0x3D3D) kids(s, e, (i2, s2, e2) => { if (i2 === 0x4000) { const [name, p] = zstr(s2, e2); kids(p, e2, (i3, s3, e3) => { if (i3 === 0x4100) trimesh(name, s3, e3); else if (i3 === 0x4600) note(S, 'lights are not read'); else if (i3 === 0x4700) note(S, 'cameras are not read'); }); } }, depth + 1);
    else if (id === 0xB000) note(S, 'animation and instances (key-framer) are not read');
  };
  objs(0x4D4D, 6, Math.min(n, dv.getUint32(2, true) || n), 0);
  kids(6, Math.min(n, dv.getUint32(2, true) || n), (id) => { if (id === 0xB000) note(S, 'animation and instances (key-framer) are not read'); });
  S.info.masterScale = scale;
  if (!S.meshes.length) throw bad('3DS', 'no mesh was found');
  return S;
}
