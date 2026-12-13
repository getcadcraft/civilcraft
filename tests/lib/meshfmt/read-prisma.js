/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-prisma.js — Prisma3D projects (.prisma: a zip holding "<name>/<name>.proj", res/ textures and a screenshot; CVT.3 wave 2). The .proj is one MessagePack value
 * (a 4-byte prefix first); its layout was worked out from the five sample files:
 *   [ settings, objects, materials, meshes ]   objects: [id, name, [components], parentId (-1 none), active, ...]; components "PTransform" (localPosition, localEulerAnglesHint
 *   in degrees, localScale as JSON text) and "PMeshRenderer" (pMesh {id}, materials {ids}); materials: [id, ?, [name, color {r,g,b,a} JSON, texture path ...]];
 *   meshes: [id, ?, ?, face normals, triangle corner indices (3 per face), uvs per corner, positions (x,y,z per vertex), ...].
 * Unity-style world (left-handed, Y up, Euler order Z then X then Y): transforms are applied there, then z is negated (faces re-wound) like the Blitz3D reader.
 * Not read: textures and UVs, skinning, animation, lights, cameras, a material's other properties.
 *   readPrisma(bytes) → async scene (up 'y')
 */
import { newScene, note, u8, dvOf, asText, inflate, MeshBuilder, sane, bad, mmul, Tm, Sm, Rm, I4 } from './core.js';

function msgpack(d) {   // → value; arrays and maps as JS arrays / objects, bin as Uint8Array
  const dv = dvOf(d); let o = 0;
  const str = (n) => { const s = asText(d.subarray(o, o + n)); o += n; return s; };
  const arr = (n) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = val(); return out; };
  const map = (n) => { const out = {}; for (let i = 0; i < n; i++) { const k = val(); out[String(k)] = val(); } return out; };
  const val = () => {
    const b = d[o++];
    if (b <= 0x7f) return b; if (b >= 0xe0) return b - 256;
    if (b >= 0xa0 && b <= 0xbf) return str(b & 0x1f);
    if (b >= 0x90 && b <= 0x9f) return arr(b & 15);
    if (b >= 0x80 && b <= 0x8f) return map(b & 15);
    switch (b) {
      case 0xc0: return null; case 0xc2: return false; case 0xc3: return true;
      case 0xca: { const v = dv.getFloat32(o); o += 4; return v; }
      case 0xcb: { const v = dv.getFloat64(o); o += 8; return v; }
      case 0xcc: return d[o++];
      case 0xcd: { const v = dv.getUint16(o); o += 2; return v; }
      case 0xce: { const v = dv.getUint32(o); o += 4; return v; }
      case 0xcf: { const v = Number(dv.getBigUint64(o)); o += 8; return v; }
      case 0xd0: return dv.getInt8(o++);
      case 0xd1: { const v = dv.getInt16(o); o += 2; return v; }
      case 0xd2: { const v = dv.getInt32(o); o += 4; return v; }
      case 0xd3: { const v = Number(dv.getBigInt64(o)); o += 8; return v; }
      case 0xd9: { const n = d[o++]; return str(n); }
      case 0xda: { const n = dv.getUint16(o); o += 2; return str(n); }
      case 0xdb: { const n = dv.getUint32(o); o += 4; return str(n); }
      case 0xc4: { const n = d[o++]; const v = d.subarray(o, o + n); o += n; return v; }
      case 0xc5: { const n = dv.getUint16(o); o += 2; const v = d.subarray(o, o + n); o += n; return v; }
      case 0xc6: { const n = dv.getUint32(o); o += 4; const v = d.subarray(o, o + n); o += n; return v; }
      case 0xdc: { const n = dv.getUint16(o); o += 2; return arr(n); }
      case 0xdd: { const n = dv.getUint32(o); o += 4; return arr(n); }
      case 0xde: { const n = dv.getUint16(o); o += 2; return map(n); }
      default: throw bad('PRISMA', 'an unknown MessagePack byte 0x' + b.toString(16));
    }
  };
  return val();
}

async function projOf(b) {   // the .proj entry of the zip, by its central directory
  const dv = dvOf(b); let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad('PRISMA', 'it is not a zip package');
  let q = dv.getUint32(e + 16, true); const count = dv.getUint16(e + 10, true);
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(q + 10, true), csize = dv.getUint32(q + 20, true), nl = dv.getUint16(q + 28, true), el = dv.getUint16(q + 30, true), cl = dv.getUint16(q + 32, true), lo = dv.getUint32(q + 42, true);
    const name = asText(b.subarray(q + 46, q + 46 + nl));
    if (/\.proj$/i.test(name)) { const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true); const data = b.subarray(start, start + csize); return method === 0 ? data : inflate(data, 'deflate-raw'); }
    q += 46 + nl + el + cl;
  }
  throw bad('PRISMA', 'the package holds no .proj project file');
}

const jv = (s) => { try { return JSON.parse(s); } catch { return null; } };

export async function readPrisma(input) {
  const b = u8(input), S = newScene('Prisma3D', 'y', null);
  const proj = u8(await projOf(b));
  let v; try { v = msgpack(proj.subarray(4)); } catch (e) { if (e.name === 'MeshFmtError') throw e; throw bad('PRISMA', 'the project data ends early'); }
  if (!Array.isArray(v) || v.length < 4 || !Array.isArray(v[1]) || !Array.isArray(v[3])) throw bad('PRISMA', 'the project layout is not the one this reader knows');
  const objects = v[1], mats = new Map(), meshes = new Map();
  for (const m of v[2] || []) if (Array.isArray(m) && Array.isArray(m[2])) { const c = (m[2].find((p) => p[0] === 'color') || [])[1]; const cc = c && jv(c); if (cc) mats.set(m[0], [cc.r, cc.g, cc.b, cc.a]); }
  for (const m of v[3]) if (Array.isArray(m) && Array.isArray(m[4]) && Array.isArray(m[6])) meshes.set(m[0], m);
  const byId = new Map(objects.map((o) => [o[0], o]));
  const local = (o) => {
    const t = (o[2] || []).find((c) => c[0] === 'PTransform'), g = (n) => { const k = t && t[1].find((x) => x[0] === n); return (k && jv(k[1])) || null; };
    const p = g('localPosition') || { x: 0, y: 0, z: 0 }, r = g('localEulerAnglesHint') || { x: 0, y: 0, z: 0 }, s = g('localScale') || { x: 1, y: 1, z: 1 }, D = Math.PI / 180;
    // Unity: scale, then rotate about Z, X, Y (in that order), then translate; row-vector matrices
    return mmul(mmul(mmul(mmul(Sm(s.x, s.y, s.z), Rm(0, 0, 1, r.z * D)), Rm(1, 0, 0, r.x * D)), Rm(0, 1, 0, r.y * D)), Tm(p.x, p.y, p.z));
  };
  const world = (o, depth = 0) => (o[3] >= 0 && depth < 64 && byId.get(o[3]) ? mmul(local(o), world(byId.get(o[3]), depth + 1)) : local(o));
  let n = 0;
  for (const o of objects) {
    const mr = (o[2] || []).find((c) => c[0] === 'PMeshRenderer'); if (!mr) continue;
    const pm = jv((mr[1].find((x) => x[0] === 'pMesh') || [])[1]), ms = jv((mr[1].find((x) => x[0] === 'materials') || [])[1]);
    const M = pm && meshes.get(pm.id); if (!M) { note(S, 'objects whose mesh is not in the file were left out'); continue; }
    const col = ms && ms.ids && mats.get(ms.ids[0]) || null, mb = new MeshBuilder(String(o[1] || 'mesh'));
    for (const p of M[6]) mb.v(p[0], p[1], p[2]);
    const I = M[4];
    for (let i = 0; i + 2 < I.length; i += 3) mb.f([I[i], I[i + 1], I[i + 2]], col);
    const mesh = mb.done(mmul(world(o), Sm(1, 1, -1))); if (!mesh) continue;
    const clean = sane(mesh, S); if (clean) { S.meshes.push(clean); n++; }
  }
  if (!n) throw bad('PRISMA', 'it holds no mesh');
  note(S, 'textures, UV coordinates, skinning and animation are not read');
  S.info = { meshes: n, objects: objects.length };
  return S;
}
