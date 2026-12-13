/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-b3d.js — Blitz3D models (.b3d; CVT.3 wave 2). The format is a public chunk file ("BB3D", then tag + int32 length chunks): TEXS / BRUS (textures, brushes: not
 * read beyond a brush's color), NODE (name, position x3, scale x3, rotation quaternion w x y z, then MESH, BONE, KEYS, ANIM and child NODE chunks); MESH holds a brush id,
 * VRTS (flags 1 normals, 2 colors; texture sets; per vertex x y z [normal] [r g b a] [uv]) and TRIS (brush id, then triangle triplets). The world is left-handed and Y up: node
 * transforms are applied in that space, then z is negated (a right-handed Y-up scene; faces re-wound) so the viewer's Y-up to Z-up step is the same as for every other format.
 * Not read: textures and UVs, bones and weights, animation keys, vertex normals (the viewer smooths its own).
 *   readB3d(bytes) → scene (up 'y', unit unknown)
 */
import { newScene, note, u8, dvOf, MeshBuilder, sane, bad, mmul, Tm, Sm, I4 } from './core.js';

const tag = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
function quat(w, x, y, z) {   // → row-vector 4x4 rotation
  const l = Math.hypot(w, x, y, z) || 1; w /= l; x /= l; y /= l; z /= l;
  const m = I4();
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + w * z); m[2] = 2 * (x * z - w * y);
  m[4] = 2 * (x * y - w * z); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + w * x);
  m[8] = 2 * (x * z + w * y); m[9] = 2 * (y * z - w * x); m[10] = 1 - 2 * (x * x + y * y);
  return m;
}

export function readB3d(input) {
  const b = u8(input), dv = dvOf(b), S = newScene('Blitz3D', 'y', null);
  if (b.length < 12 || tag(b, 0) !== 'BB3D') throw bad('B3D', 'it does not start with BB3D');
  const end0 = Math.min(b.length, 8 + dv.getInt32(4, true));
  const brushes = [];
  let meshes = 0, nodes = 0;
  const cstr = (o, end) => { let e = o; while (e < end && b[e]) e++; return [new TextDecoder('latin1').decode(b.subarray(o, e)), e + 1]; };
  const chunks = (o, end) => { const out = []; while (o + 8 <= end) { const n = dv.getInt32(o + 4, true); if (n < 0 || o + 8 + n > end) break; out.push({ id: tag(b, o), s: o + 8, e: o + 8 + n }); o += 8 + n; } return out; };
  for (const c of chunks(12, end0)) if (c.id === 'BRUS') {
    const n = dv.getInt32(c.s, true), tx = dv.getInt32(c.s + 4, true) || 0; let o = c.s + 4 + 4; void tx;
    for (let i = 0; i < n && o < c.e; i++) { const [name, p] = cstr(o, c.e); const r = dv.getFloat32(p, true), g = dv.getFloat32(p + 4, true), bl = dv.getFloat32(p + 8, true), a = dv.getFloat32(p + 12, true); o = p + 20 + 4 * dv.getInt32(c.s + 4, true); brushes.push({ name, rgba: [r, g, bl, a] }); }
  }
  const node = (c, parent) => {
    nodes++; let [name, o] = cstr(c.s, c.e);
    const f = (k) => dv.getFloat32(o + k * 4, true);
    const local = mmul(mmul(Sm(f(3), f(4), f(5)), quat(f(6), f(7), f(8), f(9))), Tm(f(0), f(1), f(2)));
    const world = mmul(local, parent); o += 40;
    for (const s of chunks(o, c.e)) {
      if (s.id === 'NODE') node(s, world);
      else if (s.id === 'MESH') mesh(s, world, name);
    }
  };
  const mesh = (c, world, name) => {
    let o = c.s + 4; const mb = new MeshBuilder(name || 'mesh'); let nv = 0;
    for (const s of chunks(o, c.e)) {
      if (s.id === 'VRTS') {
        const flags = dv.getInt32(s.s, true), sets = dv.getInt32(s.s + 4, true), size = dv.getInt32(s.s + 8, true);
        const per = 12 + (flags & 1 ? 12 : 0) + (flags & 2 ? 16 : 0) + sets * size * 4;
        if (sets < 0 || size < 0 || per <= 0) throw bad('B3D', 'a vertex block is not usable');
        nv = Math.floor((s.e - s.s - 12) / per);
        for (let i = 0; i < nv; i++) { const p = s.s + 12 + i * per; mb.v(dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true)); }
      } else if (s.id === 'TRIS') {
        const brush = dv.getInt32(s.s, true), col = brush >= 0 && brushes[brush] ? brushes[brush].rgba : null;
        for (let p = s.s + 4; p + 12 <= s.e; p += 12) mb.f([dv.getInt32(p, true), dv.getInt32(p + 4, true), dv.getInt32(p + 8, true)], col);
      }
    }
    // node transform in the left-handed space, then z negated and faces re-wound for the right-handed Y-up scene
    const fl = mmul(world, Sm(1, 1, -1));
    const m = mb.done(fl); if (!m) return;
    const clean = sane(m, S); if (clean) { S.meshes.push(clean); meshes++; }
  };
  for (const c of chunks(12, end0)) if (c.id === 'NODE') node(c, I4());
  if (!meshes) throw bad('B3D', 'it holds no mesh');
  note(S, 'textures, UV coordinates, bones and animation are not read');
  S.info = { meshes, nodes };
  return S;
}
