/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-vtk.js — VTK data files as a surface (CVT.3): legacy .vtk (ASCII and BINARY, big-endian; DATASET POLYDATA and
 * UNSTRUCTURED_GRID, file versions 2–5) and XML .vtu (UnstructuredGrid) / .vtp (PolyData) with ascii, base64 and appended raw or
 * base64 data, optionally zlib-compressed. From the VTK file-format documents (Kitware, "VTK File Formats"). The outside is shown:
 * surface cells as they are (triangle, strip, polygon, pixel, quad), volume cells (tetra, voxel, hexahedron, wedge, pyramid and their
 * quadratic forms by their corner points) by the faces only one cell has, turned outward. Fields (POINT_DATA / CELL_DATA) are not read
 * (the Open solver cases add-on reads them for results). Structured grids / image data and line cells are counted, not drawn.
 *   readVtk(bytes) → async scene   (Z up, units unknown)
 * The legacy ASCII reader of the Open solver cases add-on (lib/opensolvers/os-vtk.js) reads the same ASCII files for study results;
 * this one is for opening a file as geometry and adds BINARY and XML.
 */
import { newScene, note, asText, u8, dvOf, parseXml, kid, kids, nums, b64, inflate, MeshBuilder, sane, bad, LIMITS, startsWith } from './core.js';

const FACES = {
  10: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]], 24: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]],
  12: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], 25: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  11: [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [1, 3, 7, 5], [3, 2, 6, 7], [2, 0, 4, 6]],
  13: [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], 26: [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]],
  14: [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], 27: [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
};
const NCORNER = { 22: 3, 23: 4, 24: 4, 25: 8, 26: 6, 27: 5 };

/** cells: array of { type, ids } over points P → a MeshBuilder with the outside. */
function surface(P, cells, S, name) {
  const mb = new MeshBuilder(name); mb.P = Array.from(P); const nv = P.length / 3;
  const polys = []; const shared = new Map(); let lines = 0, other = 0;
  const cen = (ids) => { let x = 0, y = 0, z = 0; for (const i of ids) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; } return [x / ids.length, y / ids.length, z / ids.length]; };
  for (const c of cells) {
    let { type, ids } = c; if (NCORNER[type]) { ids = ids.slice(0, NCORNER[type]); }
    if (type === 5 || type === 7 || type === 9 || type === 22 || type === 23) polys.push(ids);
    else if (type === 8) polys.push([ids[0], ids[1], ids[3], ids[2]]);
    else if (type === 6) { for (let k = 0; k + 2 < ids.length; k++) polys.push(k % 2 ? [ids[k + 1], ids[k], ids[k + 2]] : [ids[k], ids[k + 1], ids[k + 2]]); }
    else if (FACES[type]) {
      const cc = cen(ids);
      for (const f of FACES[type]) {
        const fi = f.map((k) => ids[k]); if (fi.some((v) => v === undefined)) continue;
        const key = [...fi].sort((a, b) => a - b).join(','); if (shared.has(key)) shared.set(key, null); else shared.set(key, { fi, cc });
      }
    } else if (type === 1 || type === 2 || type === 3 || type === 4) lines++; else other++;
  }
  for (const v of shared.values()) {
    if (!v) continue; const f = v.fi; const a = f[0] * 3, b = f[1] * 3, c = f[2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const fc = cen(f);
    polys.push((n[0] * (fc[0] - v.cc[0]) + n[1] * (fc[1] - v.cc[1]) + n[2] * (fc[2] - v.cc[2])) < 0 ? [...f].reverse() : f);
  }
  for (const p of polys) mb.f(p.filter((v) => v >= 0 && v < nv));
  if (lines) note(S, 'line and vertex cells are not drawn', lines); if (other) note(S, 'cells of unsupported types were left out', other);
  return mb;
}

// ------------------------------------------------------------------------------------------------- legacy
const TY = { bit: 1, unsigned_char: 1, char: 1, unsigned_short: 2, short: 2, unsigned_int: 4, int: 4, unsigned_long: 8, long: 8, float: 4, double: 8, vtkIdType: 8, signed_char: 1 };
function readNum(dv, o, type, le) {
  switch (type) {
    case 'float': return dv.getFloat32(o, le); case 'double': return dv.getFloat64(o, le);
    case 'int': return dv.getInt32(o, le); case 'unsigned_int': return dv.getUint32(o, le); case 'short': return dv.getInt16(o, le); case 'unsigned_short': return dv.getUint16(o, le);
    case 'char': case 'signed_char': return dv.getInt8(o); case 'unsigned_char': case 'bit': return dv.getUint8(o);
    case 'long': case 'vtkIdType': case 'unsigned_long': return Number(dv.getBigInt64(o, le)); default: return NaN;
  }
}
function legacy(b, S) {
  const dv = dvOf(b); let pos = 0; const n = b.length;
  const line = () => { let e = pos; while (e < n && b[e] !== 10) e++; const s = String.fromCharCode(...b.subarray(pos, Math.min(e, pos + 300))).replace(/\r$/, ''); pos = e + 1; return s; };
  const head = line(); const m = /^#\s*vtk\s+DataFile\s+Version\s+(\d+)\.(\d+)/i.exec(head); if (!m) throw bad('VTK', 'no vtk header line');
  line(); const kind = line().trim().toUpperCase(); const binary = kind === 'BINARY'; if (!binary && kind !== 'ASCII') throw bad('VTK', 'the third line is neither ASCII nor BINARY');
  let dataset = ''; let P = null; const cells = []; const info = {};
  const tok = () => { while (pos < n && (b[pos] === 32 || b[pos] === 10 || b[pos] === 13 || b[pos] === 9)) pos++; const a = pos; while (pos < n && !(b[pos] === 32 || b[pos] === 10 || b[pos] === 13 || b[pos] === 9)) pos++; return a === pos ? null : String.fromCharCode(...b.subarray(a, pos)); };
  const array = (count, type) => {   // count numbers of `type`
    if (count > LIMITS.vertices * 4) throw bad('VTK', 'an array is far too long');
    const out = new Float64Array(count);
    if (binary) { if (b[pos] === 13) pos++; if (b[pos] === 10) pos++; const sz = TY[type]; if (!sz) throw bad('VTK', 'unknown data type ' + type); if (pos + count * sz > n) throw bad('VTK', 'the data is cut short'); for (let i = 0; i < count; i++) out[i] = readNum(dv, pos + i * sz, type, false); pos += count * sz; }
    else for (let i = 0; i < count; i++) { const t = tok(); if (t === null) throw bad('VTK', 'the data is cut short'); out[i] = Number(t); }
    return out;
  };
  for (;;) {
    const t = tok(); if (t === null) break; const K = t.toUpperCase();
    if (K === 'DATASET') { dataset = (tok() || '').toUpperCase(); info.dataset = dataset; }
    else if (K === 'POINTS') { const cnt = parseInt(tok(), 10), type = tok(); if (!(cnt >= 0) || cnt > LIMITS.vertices) throw bad('VTK', 'the point count is not usable'); P = array(cnt * 3, type); }
    else if (K === 'POLYGONS' || K === 'TRIANGLE_STRIPS' || K === 'VERTICES' || K === 'LINES') {
      const cnt = parseInt(tok(), 10); let size = parseInt(tok(), 10);
      if (/OFFSETS/i.test(String(peekTok(b, pos)))) { /* version 5 polydata: OFFSETS then CONNECTIVITY */ }
      if (!(cnt >= 0) || !(size >= 0)) throw bad('VTK', K + ' counts are not usable');
      const a = array(size, 'int');
      let o = 0; for (let i = 0; i < cnt; i++) { const c = a[o++]; const ids = Array.from(a.subarray(o, o + c)); o += c; cells.push({ type: K === 'POLYGONS' ? 7 : K === 'TRIANGLE_STRIPS' ? 6 : K === 'LINES' ? 4 : 1, ids }); }
    }
    else if (K === 'CELLS') {
      const cnt = parseInt(tok(), 10), size = parseInt(tok(), 10);
      if (!(cnt >= 0) || !(size >= 0)) throw bad('VTK', 'CELLS counts are not usable');
      const save = pos; const nx = tok();
      if (nx && nx.toUpperCase() === 'OFFSETS') {   // version 5: OFFSETS <type> then CONNECTIVITY <type>; counts are offsets+1 / connectivity length
        const ot = tok(); const off = array(cnt, ot); const ct = tok(); const ct2 = tok(); const conn = array(size, ct2); void ct;
        for (let i = 0; i + 1 < off.length; i++) cells.push({ type: 0, ids: Array.from(conn.subarray(off[i], off[i + 1])) });
      } else { pos = save; const a = array(size, 'int'); let o = 0; for (let i = 0; i < cnt; i++) { const c = a[o++]; cells.push({ type: 0, ids: Array.from(a.subarray(o, o + c)) }); o += c; } }
    }
    else if (K === 'CELL_TYPES') { const cnt = parseInt(tok(), 10); const ty = array(cnt, 'int'); for (let i = 0; i < cnt && i < cells.length; i++) if (cells[i].type === 0) cells[i].type = ty[i]; }
    else if (K === 'POINT_DATA' || K === 'CELL_DATA') break;
    else if (K === 'DIMENSIONS' || K === 'ORIGIN' || K === 'SPACING' || K === 'ASPECT_RATIO') { tok(); tok(); tok(); }
  }
  if (!P) throw bad('VTK', 'no POINTS');
  if (dataset === 'STRUCTURED_POINTS' || dataset === 'STRUCTURED_GRID' || dataset === 'RECTILINEAR_GRID') note(S, dataset.toLowerCase().replace(/_/g, ' ') + ' data has no surface cells to show');
  if (cells.length === 0 && P.length) { S.points = { P: Float32Array.from(P), C: null, count: P.length / 3, of: P.length / 3 }; }
  const cs = cells.filter((c) => c.type);
  const nv = P.length / 3; for (const c of cs) for (const v of c.ids) if (!(v >= 0 && v < nv)) throw bad('VTK', 'a cell points outside the point list');
  return { P, cells: cs };
}
function peekTok(b, pos) { let p = pos; while (p < b.length && (b[p] === 32 || b[p] === 10 || b[p] === 13)) p++; let a = p; while (p < b.length && b[p] > 32) p++; return String.fromCharCode(...b.subarray(a, p)); }

// ------------------------------------------------------------------------------------------------- XML
const XT = { Int8: [1, 'getInt8'], UInt8: [1, 'getUint8'], Int16: [2, 'getInt16'], UInt16: [2, 'getUint16'], Int32: [4, 'getInt32'], UInt32: [4, 'getUint32'], Int64: [8, 'getBigInt64'], UInt64: [8, 'getBigUint64'], Float32: [4, 'getFloat32'], Float64: [8, 'getFloat64'] };
async function xml(b, S) {
  // an XML file with appended data: the raw bytes after "_" must not go through the text decoder
  let appended = null; const head = asText(b.subarray(0, Math.min(b.length, 4 << 20)));
  const ai = head.indexOf('<AppendedData'); let text = asText(b);
  if (ai >= 0) { const us = b.indexOf(95, ai + 13) ; const start = us; let endTag = -1; for (let i = b.length - 20; i > start; i--) if (b[i] === 60 && b[i + 1] === 47 && b[i + 2] === 65) { endTag = i; break; } const enc = /encoding="(\w+)"/.exec(head.slice(ai, ai + 80)); appended = { enc: enc ? enc[1] : 'raw', data: b.subarray(start + 1, endTag < 0 ? b.length : endTag) }; text = asText(b.subarray(0, ai)) + '<AppendedData encoding="' + appended.enc + '"></AppendedData></VTKFile>'; }
  const doc = parseXml(text); const root = kid(doc, 'VTKFile'); if (!root) throw bad('VTK', 'no VTKFile element');
  const le = (root.attrs.byte_order || 'LittleEndian') === 'LittleEndian'; const h64 = root.attrs.header_type === 'UInt64'; const hs = h64 ? 8 : 4;
  const comp = root.attrs.compressor || null; if (comp && !/zlib/i.test(comp)) throw bad('VTK', 'compressor ' + comp + ' is not supported (zlib is)');
  const grid = kid(root, root.attrs.type); if (!grid) throw bad('VTK', 'no ' + root.attrs.type + ' element');
  const hdr = (dv, o) => (h64 ? Number(dv.getBigUint64(o, le)) : dv.getUint32(o, le));
  async function payload(bytes) {   // [header][data] → data bytes
    const dv = dvOf(bytes);
    if (!comp) { const len = hdr(dv, 0); return bytes.subarray(hs, hs + len); }
    const nb = hdr(dv, 0), bs = hdr(dv, hs), last = hdr(dv, 2 * hs); const sizes = []; for (let i = 0; i < nb; i++) sizes.push(hdr(dv, 3 * hs + i * hs));
    let o = (3 + nb) * hs; const parts = [];
    for (let i = 0; i < nb; i++) { parts.push(await inflate(bytes.subarray(o, o + sizes[i]), 'deflate')); o += sizes[i]; }
    const tot = parts.reduce((s, p) => s + p.length, 0); const out = new Uint8Array(tot); let q = 0; for (const p of parts) { out.set(p, q); q += p.length; } void bs; void last; return out;
  }
  async function read(da) {
    const [sz, fn] = XT[da.attrs.type] || []; if (!sz) throw bad('VTK', 'data type ' + da.attrs.type + ' is not supported');
    const fmt = da.attrs.format || 'ascii'; let raw;
    if (fmt === 'ascii') return Float64Array.from(nums(da.text));
    if (fmt === 'binary') raw = await payload(b64(da.text));
    else if (fmt === 'appended' && appended) { const off = parseInt(da.attrs.offset || '0', 10); const bytes = appended.enc === 'base64' ? b64(asText(appended.data)) : appended.data; raw = await payload(appended.enc === 'base64' ? sliceB64(asText(appended.data), off) : bytes.subarray(off)); }
    else throw bad('VTK', 'data format ' + fmt + ' is not supported');
    const dv = dvOf(raw); const cnt = Math.floor(raw.length / sz); const out = new Float64Array(cnt);
    for (let i = 0; i < cnt; i++) { const v = dv[fn](i * sz, le); out[i] = typeof v === 'bigint' ? Number(v) : v; } return out;
  }
  function sliceB64(str, off) { // offsets in base64 appended data count characters; decode from there (each array is its own base64 run)
    const s = str.replace(/\s+/g, ''); const part = s.slice(off); return b64(part.slice(0, part.length - (part.length % 4))); }
  const pieces = kids(grid, 'Piece'); const mbs = []; let first = true;
  for (const pc of pieces) {
    const ptsNode = kid(pc, 'Points'); const da = ptsNode && kid(ptsNode, 'DataArray'); if (!da) continue;
    const P = await read(da); const cells = [];
    if (root.attrs.type === 'UnstructuredGrid') {
      const c = kid(pc, 'Cells'); if (!c) continue; const g = (nm) => { const d = kids(c, 'DataArray').find((x) => x.attrs.Name === nm); return d ? read(d) : null; };
      const conn = await g('connectivity'), off = await g('offsets'), ty = await g('types'); if (!conn || !off || !ty) throw bad('VTK', 'the Cells arrays are incomplete');
      let s = 0; for (let i = 0; i < off.length; i++) { cells.push({ type: ty[i], ids: Array.from(conn.subarray(s, off[i])) }); s = off[i]; }
    } else {
      for (const [tag, type] of [['Polys', 7], ['Strips', 6], ['Verts', 1], ['Lines', 4]]) { const c = kid(pc, tag); if (!c) continue; const g = (nm) => { const d = kids(c, 'DataArray').find((x) => x.attrs.Name === nm); return d ? read(d) : null; }; const conn = await g('connectivity'), off = await g('offsets'); if (!conn || !off) continue; let s = 0; for (let i = 0; i < off.length; i++) { cells.push({ type, ids: Array.from(conn.subarray(s, off[i])) }); s = off[i]; } }
    }
    const nv = P.length / 3; for (const c of cells) for (const v of c.ids) if (!(v >= 0 && v < nv)) throw bad('VTK', 'a cell points outside the point list');
    mbs.push({ P, cells }); first = false;
  }
  void first; if (!mbs.length) throw bad('VTK', 'no piece with points');
  if (root.attrs.type !== 'UnstructuredGrid' && root.attrs.type !== 'PolyData') throw bad('VTK', root.attrs.type + ' files have no surface cells');
  return mbs;
}

export async function readVtk(input) {
  const b = u8(input); const S = newScene('VTK', 'z', null); let parts;
  if (startsWith(b, '# vtk') || startsWith(b, '#vtk')) parts = [legacy(b, S)];
  else { const h = asText(b.subarray(0, 400)); if (/<VTKFile/.test(h)) parts = await xml(b, S); else throw bad('VTK', 'it is neither a legacy .vtk nor an XML VTK file'); }
  let i = 0; for (const p of parts) { const mb = surface(p.P, p.cells, S, 'VTK ' + (++i)); const m = sane(mb.done(), S); if (m) S.meshes.push(m); }
  if (!S.meshes.length && !S.points) throw bad('VTK', 'no surface cells were found');
  return S;
}
