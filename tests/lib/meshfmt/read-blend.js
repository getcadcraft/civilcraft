/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-blend.js — Blender .blend, mesh objects (CVT.3). From the published structure of the format (the .blend file is a header,
 * then blocks "code, size, old address, SDNA index, count" + data, and a DNA1 block whose SDNA tables describe every struct, so the
 * layout is read from the file itself, not assumed): header "BLENDER" + pointer size ('_' 4, '-' 8) + endianness ('v' little, 'V' big)
 * + version, or the 17-byte "BLENDER17-01v0405" form of newer files; gzip and zstd compressed files are unpacked first.
 * Read: every Object of type mesh with its Mesh (vertices from MVert or the "position" layer; faces from MPoly/MLoop, the
 * poly offsets + ".corner_vert" layers of 3.6+/4.x, or legacy MFace), the object's world matrix (obmat, else loc/rot/scale), and the
 * material colour of each face. Not read: modifiers, shape keys, curves / surfaces / text objects, collection instances, parenting
 * of files that store no obmat, UVs, textures, animation, armatures.
 *   readBlend(bytes) → async scene   (Z up, metres)
 */
import { newScene, note, u8, dvOf, inflate, isGzip, bad, MeshBuilder, sane, I4, mmul, Tm, Sm, applyMatrix, detOf, flipFaces, mergeMeshes, startsWith } from './core.js';

const ptrAt = (dv, o, P, le) => (P === 8 ? Number(dv.getBigUint64(o, le)) : dv.getUint32(o, le));   // pointers beyond 2^53 lose precision; equality still holds for a given file
const ptrKey = (dv, o, P, le) => (P === 8 ? dv.getBigUint64(o, le) : BigInt(dv.getUint32(o, le)));

export async function readBlend(input) {
  let b = u8(input); const S = newScene('Blender', 'z', 1);
  if (isGzip(b)) b = u8(await inflate(b, 'gzip'));
  else if (b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd) { const { decompress } = await import('./fzstd.js'); b = u8(decompress(b)); }
  if (!startsWith(b, 'BLENDER')) throw bad('Blender', 'it does not start with BLENDER');
  let hdr, P, le, ver, large = false;
  if (b[7] >= 0x30 && b[7] <= 0x39 && b[9] === 0x2d) { large = true; hdr = 17; P = 8; le = b[12] === 0x76; ver = parseInt(String.fromCharCode(...b.subarray(13, 17)), 10); }   // BLENDER17-01v0405
  else { hdr = 12; P = b[7] === 0x2d ? 8 : 4; le = b[8] === 0x76; ver = parseInt(String.fromCharCode(...b.subarray(9, 12)), 10); }
  S.info.version = ver;
  const dv = dvOf(b); const BH = large ? 32 : (P === 8 ? 24 : 20);
  // blocks
  const blocks = []; let o = hdr; let dna = null;
  while (o + BH <= b.length) {
    const code = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]).replace(/\0+$/, ''); let size, sdna, count, addr;
    if (large) { sdna = dv.getInt32(o + 4, le); addr = dv.getBigUint64(o + 8, le); size = Number(dv.getBigInt64(o + 16, le)); count = Number(dv.getBigInt64(o + 24, le)); }
    else { size = dv.getUint32(o + 4, le); addr = ptrKey(dv, o + 8, P, le); sdna = dv.getUint32(o + 8 + P, le); count = dv.getUint32(o + 12 + P, le); }
    const start = o + BH; if (size < 0 || start + size > b.length) { note(S, 'the file is cut short'); break; }
    if (code === 'ENDB') break;
    const blk = { code, size, sdna, count, addr, start }; blocks.push(blk); if (code === 'DNA1') dna = blk; o = start + size;
  }
  if (!dna) throw bad('Blender', 'no DNA1 block (the layout tables)');
  // SDNA
  let p = dna.start + 8; const names = [], types = [], tlen = [], structs = [];
  const cstr = (at) => { let e = at; while (b[e]) e++; return [String.fromCharCode(...b.subarray(at, e)), e + 1]; };
  const nn = dv.getUint32(p, le); p += 4; for (let i = 0; i < nn; i++) { const [s, e] = cstr(p); names.push(s); p = e; } p = dna.start + (((p - dna.start) + 3) & ~3);
  p += 4; const nt = dv.getUint32(p, le); p += 4; for (let i = 0; i < nt; i++) { const [s, e] = cstr(p); types.push(s); p = e; } p = dna.start + (((p - dna.start) + 3) & ~3);
  p += 4; for (let i = 0; i < nt; i++) { tlen.push(dv.getUint16(p, le)); p += 2; } p = dna.start + (((p - dna.start) + 3) & ~3);
  p += 4; const ns = dv.getUint32(p, le); p += 4;
  const sByName = new Map();
  for (let i = 0; i < ns; i++) {
    const ti = dv.getUint16(p, le), nf = dv.getUint16(p + 2, le); p += 4; const fields = new Map(); let off = 0;
    for (let k = 0; k < nf; k++) {
      const fty = dv.getUint16(p, le), fna = dv.getUint16(p + 2, le); p += 4; const nm = names[fna]; const isPtr = nm[0] === '*' || nm.startsWith('(*');
      let dims = 1; const m = nm.match(/\[(\d+)\]/g); if (m) for (const d of m) dims *= parseInt(d.slice(1), 10);
      const esz = isPtr ? P : tlen[fty]; const clean = nm.replace(/^\**/, '').replace(/\[.*$/, '').replace(/^\(\*/, '').replace(/\)\(.*$/, '');
      fields.set(clean, { off, type: types[fty], ptr: isPtr, dims, esz }); off += esz * dims;
    }
    const st = { name: types[ti], size: tlen[ti], fields }; structs.push(st); sByName.set(st.name, st);
  }
  const A = new Map(); // address → block, sorted for ranges
  const sorted = blocks.filter((x) => x.code !== 'DNA1' && x.size > 0).sort((x, y) => (x.addr < y.addr ? -1 : 1));
  for (const x of blocks) A.set(x.addr, x);
  const find = (addr) => { if (!addr) return null; const e = A.get(addr); if (e) return e; return null; };
  const F = (st, name) => { const s = sByName.get(st); return s ? s.fields.get(name) || null : null; };
  const num = (st, base, name, def = 0) => { const f = F(st, name); if (!f) return def; const t = f.type, at = base + f.off; try {
    if (f.ptr) return ptrAt(dv, at, P, le); if (t === 'int' || t === 'uint') return dv.getInt32(at, le); if (t === 'short') return dv.getInt16(at, le); if (t === 'ushort') return dv.getUint16(at, le); if (t === 'float') return dv.getFloat32(at, le); if (t === 'char') return dv.getInt8(at); if (t === 'uchar') return dv.getUint8(at); return def; } catch { return def; } };
  const ptrOf = (st, base, name) => { const f = F(st, name); return f && f.ptr ? ptrKey(dv, base + f.off, P, le) : 0n; };
  const strOf = (st, base, name) => { const f = F(st, name); if (!f) return ''; const [s] = cstr(base + f.off); return s; };
  const floats = (st, base, name, n) => { const f = F(st, name); if (!f) return null; const a = []; for (let i = 0; i < n; i++) a.push(dv.getFloat32(base + f.off + i * 4, le)); return a; };
  // ----------------------------------------------------------------------------------- materials
  const matColor = (addr) => { const blk = find(addr); if (!blk) return null; const r = num('Material', blk.start, 'r', NaN), g = num('Material', blk.start, 'g', NaN), bl = num('Material', blk.start, 'b', NaN); return [r, g, bl].every(Number.isFinite) ? [r, g, bl, 1] : null; };
  // ----------------------------------------------------------------------------------- meshes
  const meshCache = new Map();
  function layerData(cdName, mb, type, lname) {   // a CustomData's layer of `type` (and name) → { blk, start }
    const cf = F('Mesh', cdName); if (!cf || !sByName.has('CustomData')) return null;
    const cd = mb.start + cf.off; const total = num('CustomData', cd, 'totlayer'); const lay = find(ptrOf('CustomData', cd, 'layers')); if (!lay) return null;
    const ls = sByName.get('CustomDataLayer').size;
    for (let i = 0; i < total; i++) { const at = lay.start + i * ls; if (num('CustomDataLayer', at, 'type') === type && (!lname || strOf('CustomDataLayer', at, 'name') === lname)) { const d = find(ptrOf('CustomDataLayer', at, 'data')); if (d) return d; } }
    return null;
  }
  function readMesh(addr) {
    if (meshCache.has(addr)) return meshCache.get(addr);
    const mb = find(addr); let out = null;
    if (mb && mb.code === 'ME') {
      const name = strOf('Mesh', mb.start, 'id') || ''; const idn = (() => { const idf = F('ID', 'name'); const [s] = cstr(mb.start + idf.off); return s.slice(2); })();
      const nv = num('Mesh', mb.start, 'totvert'), nl = num('Mesh', mb.start, 'totloop', num('Mesh', mb.start, 'corners_num')), np = num('Mesh', mb.start, 'totpoly', num('Mesh', mb.start, 'faces_num')), nfc = num('Mesh', mb.start, 'totface');
      void name;
      let V = null;
      const mv = find(ptrOf('Mesh', mb.start, 'mvert'));
      if (mv && nv) { const sz = sByName.get('MVert').size; if (mv.size >= nv * sz) { V = new Float64Array(nv * 3); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) V[i * 3 + k] = dv.getFloat32(mv.start + i * sz + k * 4, le); } }
      if (!V && nv) { const d = layerData('vdata', mb, 48, 'position') || layerData('vdata', mb, 48, null); if (d && d.size >= nv * 12) { V = new Float64Array(nv * 3); for (let i = 0; i < nv * 3; i++) V[i] = dv.getFloat32(d.start + i * 4, le); } }
      const counts = [], idx = [], mats = [];
      const mp = find(ptrOf('Mesh', mb.start, 'mpoly')), ml = find(ptrOf('Mesh', mb.start, 'mloop'));
      if (mp && ml && np && nl) {
        const ps = sByName.get('MPoly').size, ls = sByName.get('MLoop').size;
        for (let i = 0; i < np; i++) { const at = mp.start + i * ps; const s = num('MPoly', at, 'loopstart'), n = num('MPoly', at, 'totloop'); counts.push(n); mats.push(num('MPoly', at, 'mat_nr')); for (let k = 0; k < n; k++) idx.push(dv.getUint32(ml.start + (s + k) * ls + F('MLoop', 'v').off, le)); }
      } else if (np && nl) {
        const off = find(ptrOf('Mesh', mb.start, 'poly_offset_indices')) || find(ptrOf('Mesh', mb.start, 'face_offset_indices')); const cv = layerData('ldata', mb, 11, '.corner_vert');
        if (off && cv) { const mt = layerData('pdata', mb, 11, 'material_index'); for (let i = 0; i < np; i++) { const s = dv.getInt32(off.start + i * 4, le), e = dv.getInt32(off.start + (i + 1) * 4, le); counts.push(e - s); mats.push(mt && mt.size >= np * 4 ? dv.getInt32(mt.start + i * 4, le) : 0); for (let k = s; k < e; k++) idx.push(dv.getInt32(cv.start + k * 4, le)); } }
      } else if (nfc) {
        const mf = find(ptrOf('Mesh', mb.start, 'mface')); if (mf) { const fs = sByName.get('MFace').size; for (let i = 0; i < nfc; i++) { const at = mf.start + i * fs; const v = ['v1', 'v2', 'v3', 'v4'].map((n) => num('MFace', at, n)); const n = v[3] ? 4 : 3; counts.push(n); mats.push(num('MFace', at, 'mat_nr')); for (let k = 0; k < n; k++) idx.push(v[k]); } }
      }
      if (V && counts.length) {
        const cols = []; const ma = find(ptrOf('Mesh', mb.start, 'mat')); const totcol = num('Mesh', mb.start, 'totcol');
        if (ma && totcol) for (let i = 0; i < totcol; i++) cols.push(matColor(ptrKey(dv, ma.start + i * P, P, le)));
        out = { name: idn, V, counts, idx, mats, cols };
      }
    }
    meshCache.set(addr, out); return out;
  }
  // ----------------------------------------------------------------------------------- objects
  const objs = blocks.filter((x) => x.code === 'OB'); const used = new Set(); const parts = []; let parented = 0, modifiers = 0, nonMesh = 0;
  const worldOf = (blk) => {
    const ob = floats('Object', blk.start, 'obmat', 16) || floats('Object', blk.start, 'object_to_world', 16);
    if (ob && ob.some((v) => v !== 0)) return ob;
    const loc = floats('Object', blk.start, 'loc', 3) || [0, 0, 0], sc = floats('Object', blk.start, 'scale', 3) || floats('Object', blk.start, 'size', 3) || [1, 1, 1], rot = floats('Object', blk.start, 'rot', 3) || [0, 0, 0];
    const cx = Math.cos(rot[0]), sx = Math.sin(rot[0]), cy = Math.cos(rot[1]), sy = Math.sin(rot[1]), cz = Math.cos(rot[2]), sz = Math.sin(rot[2]);
    const Rx = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1], Ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1], Rz = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    let m = mmul(Sm(sc[0], sc[1], sc[2]), mmul(Rx, mmul(Ry, Rz))); m = mmul(m, Tm(loc[0], loc[1], loc[2]));
    if (ptrOf('Object', blk.start, 'parent')) { parented++; }
    return m;
  };
  for (const ob of objs) {
    const type = num('Object', ob.start, 'type'); if (type !== 1) { nonMesh++; continue; }
    const dp = ptrOf('Object', ob.start, 'data'); const mesh = readMesh(dp); if (!mesh) continue;
    used.add(dp); if (F('Object', 'modifiers') && ptrOf('Object', ob.start, 'modifiers') !== 0n) { /* a ListBase: first pointer */ }
    parts.push({ mesh, M: worldOf(ob), name: (() => { const idf = F('ID', 'name'); return cstr(ob.start + idf.off)[0].slice(2); })() });
  }
  if (!parts.length) for (const bl of blocks.filter((x) => x.code === 'ME')) { const m = readMesh(bl.addr); if (m) parts.push({ mesh: m, M: I4(), name: m.name }); }
  if (parented) note(S, 'the parent of an object is not applied where the file stores no world matrix', parented);
  if (nonMesh) note(S, 'objects that are not meshes (curves, lamps, cameras, empties, armatures) are not read', nonMesh);
  note(S, 'modifiers, shape keys, textures and animation are not applied');
  for (const { mesh, M, name } of parts) {
    const mbd = new MeshBuilder(name || mesh.name); mbd.P = Array.from(mesh.V); const nv = mesh.V.length / 3;
    const anyCol = mesh.cols.some(Boolean); let at = 0;
    for (let f = 0; f < mesh.counts.length; f++) { const n = mesh.counts[f]; const ids = mesh.idx.slice(at, at + n); at += n; const c = anyCol ? (mesh.cols[mesh.mats[f]] || [0.8, 0.8, 0.8, 1]) : null; mbd.f(ids, c); }
    void nv; const m = mbd.done(M); if (m) { const s = sane(m, S); if (s) S.meshes.push(s); }
  }
  if (S.meshes.length > 200) { const all = S.meshes.splice(0); S.meshes.push(mergeMeshes(all, 'Blender scene')); }
  if (!S.meshes.length) throw bad('Blender', 'no mesh object was found');
  return S;
}
