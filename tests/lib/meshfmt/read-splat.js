/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-splat.js — Gaussian splats as a coloured point set (CVT.3). Two containers:
 *   .splat  the flat "antimatter" layout: 32 bytes a splat — position 3 × float32, scale 3 × float32, colour RGBA 4 × uint8,
 *           rotation (quaternion, w x y z) 4 × uint8.
 *   .spz    Niantic's compressed layout (Spz, MIT): gzip of a 16-byte header (magic 0x5053474e "NGSP", version u32, numPoints u32,
 *           shDegree u8, fractionalBits u8, flags u8, reserved u8), then arrays: positions (24-bit signed fixed point × 3 each,
 *           value / 2^fractionalBits), alphas (u8), colours (u8 × 3, = SH0 · 0.282095 + 0.5), scales (u8 × 3, log: v/16 − 10),
 *           rotations (v1/v2: 3 bytes — the three smallest components; v3: 4 bytes smallest-three), spherical harmonics (not read).
 * Only the centres and base colours are kept (partial: the ellipsoid shapes, opacity and view-dependent colour are not drawn). A cloud
 * of more than `limit` splats is thinned evenly. Splat files are Y-down in most captures; the points are returned as stored (up 'y'
 * flipped so the scene stands up: x, −y, −z is NOT applied — captures differ — the viewer shows them as stored).
 *   readSplat(bytes, { limit }) / readSpz(bytes, { limit }) → async scene
 */
import { newScene, note, u8, dvOf, inflate, isGzip, bad, startsWith } from './core.js';

const DEFAULT_LIMIT = 200000;
/** shapes: { Sc (3 lengths a splat), Q (w x y z), O (opacity) } of the same count as P, or null. With shapes, unusable splats (NaN or infinite, a zero or negative size, a zero quaternion) are dropped and counted, opacity is clamped to 0..1, the quaternion is made unit length, and thinning keeps whole splats. */
function finish(S, P, C, total, limit, fmt, shp) {
  let dropped = 0;
  if (shp) {
    const n0 = P.length / 3, keep = new Uint8Array(n0); let kept = 0;
    for (let i = 0; i < n0; i++) {
      const sx = shp.Sc[i * 3], sy = shp.Sc[i * 3 + 1], sz = shp.Sc[i * 3 + 2], qw = shp.Q[i * 4], qx = shp.Q[i * 4 + 1], qy = shp.Q[i * 4 + 2], qz = shp.Q[i * 4 + 3];
      const ql = Math.hypot(qw, qx, qy, qz), x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (!(Number.isFinite(x + y + z) && sx > 0 && sy > 0 && sz > 0 && sx < 1e9 && sy < 1e9 && sz < 1e9 && ql > 1e-12 && Number.isFinite(ql) && Number.isFinite(shp.O[i]))) continue;
      keep[i] = 1; kept++;
      shp.Q[i * 4] = qw / ql; shp.Q[i * 4 + 1] = qx / ql; shp.Q[i * 4 + 2] = qy / ql; shp.Q[i * 4 + 3] = qz / ql;
      shp.O[i] = Math.min(1, Math.max(0, shp.O[i]));
    }
    dropped = n0 - kept;
    if (dropped) {
      const P2 = new Float32Array(kept * 3), C2 = new Uint8Array(kept * 3), S2 = new Float32Array(kept * 3), Q2 = new Float32Array(kept * 4), O2 = new Float32Array(kept);
      let k = 0;
      for (let i = 0; i < n0; i++) if (keep[i]) { P2.set(P.subarray(i * 3, i * 3 + 3), k * 3); C2.set(C.subarray(i * 3, i * 3 + 3), k * 3); S2.set(shp.Sc.subarray(i * 3, i * 3 + 3), k * 3); Q2.set(shp.Q.subarray(i * 4, i * 4 + 4), k * 4); O2[k] = shp.O[i]; k++; }
      P = P2; C = C2; shp = { Sc: S2, Q: Q2, O: O2 };
    }
  }
  const n = P.length / 3; const step = n > limit ? n / limit : 1; const m = Math.floor(n / step);
  const Pn = new Float32Array(m * 3), Cn = new Uint8Array(m * 3);
  const Sn = shp ? new Float32Array(m * 3) : null, Qn = shp ? new Float32Array(m * 4) : null, On = shp ? new Float32Array(m) : null;
  for (let i = 0; i < m; i++) {
    const k = Math.floor(i * step); Pn.set(P.subarray(k * 3, k * 3 + 3), i * 3); Cn.set(C.subarray(k * 3, k * 3 + 3), i * 3);
    if (shp) { Sn.set(shp.Sc.subarray(k * 3, k * 3 + 3), i * 3); Qn.set(shp.Q.subarray(k * 4, k * 4 + 4), i * 4); On[i] = shp.O[k]; }
  }
  S.points = { P: Pn, C: Cn, count: m, of: total };
  if (shp) S.points.shapes = { scale: Sn, rot: Qn, opacity: On };
  S.info = { splats: total, shown: m, format: fmt };
  if (shp) S.info.dropped = dropped;
  if (m < total) note(S, 'the splat cloud was thinned evenly to ' + m + ' of ' + total + ' points');
  if (dropped) note(S, dropped + ' splats with a zero size, a zero rotation or a value that is not a number were left out', dropped);
  note(S, shp ? 'view-dependent colour is not drawn: base colours only' : 'splat shapes, opacity and view-dependent colour are not drawn: centres and base colours only');
  return S;
}
const f16 = (h) => { const e = (h >> 10) & 31, f = h & 1023, s = h & 0x8000 ? -1 : 1; return e === 0 ? s * f * 5.960464477539063e-8 : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); };
const shapeBuf = (n) => ({ Sc: new Float32Array(n * 3), Q: new Float32Array(n * 4), O: new Float32Array(n) });
export async function readSplat(input, opts = {}) {
  const b = u8(input); const S = newScene('Gaussian splat', 'ydown', null);
  if (b.length < 32 || b.length % 32) { if (b.length < 32) throw bad('SPLAT', 'the file is shorter than one splat'); note(S, 'the file ends in a partial splat, which was left out'); }
  const n = Math.floor(b.length / 32), dv = dvOf(b); const P = new Float32Array(n * 3), C = new Uint8Array(n * 3), shp = opts.shapes ? shapeBuf(n) : null;
  for (let i = 0; i < n; i++) { const o = i * 32; if (shp) { for (let a = 0; a < 3; a++) shp.Sc[i * 3 + a] = dv.getFloat32(o + 12 + a * 4, true); shp.O[i] = b[o + 27] / 255; for (let a = 0; a < 4; a++) shp.Q[i * 4 + a] = (b[o + 28 + a] - 128) / 128; } P[i * 3] = dv.getFloat32(o, true); P[i * 3 + 1] = dv.getFloat32(o + 4, true); P[i * 3 + 2] = dv.getFloat32(o + 8, true); C[i * 3] = b[o + 24]; C[i * 3 + 1] = b[o + 25]; C[i * 3 + 2] = b[o + 26]; if (!Number.isFinite(P[i * 3] + P[i * 3 + 1] + P[i * 3 + 2])) { P[i * 3] = P[i * 3 + 1] = P[i * 3 + 2] = 0; } }
  return finish(S, P, C, n, opts.limit || DEFAULT_LIMIT, 'splat', shp);
}
export async function readSpz(input, opts = {}) {
  let b = u8(input); const S = newScene('Gaussian splat', 'ydown', null);
  if (isGzip(b)) b = u8(await inflate(b, 'gzip'));
  if (b.length < 16) throw bad('SPZ', 'the file is too short');
  const dv = dvOf(b); if (dv.getUint32(0, true) !== 0x5053474e) throw bad('SPZ', 'the header is not NGSP');
  const ver = dv.getUint32(4, true), n = dv.getUint32(8, true), sh = b[12], frac = b[13];
  if (ver < 1 || ver > 3) throw bad('SPZ', 'version ' + ver + ' is not read');
  if (n > 50000000) throw bad('SPZ', 'the point count is not usable');
  const pEnd = 16 + n * 9; if (b.length < pEnd + n * 4) throw bad('SPZ', 'the data is cut short');
  const rotB = ver >= 3 ? 4 : 3; if (opts.shapes && b.length < 16 + n * (9 + 1 + 3 + 3 + rotB)) throw bad('SPZ', 'the data is cut short');
  const P = new Float32Array(n * 3), C = new Uint8Array(n * 3), shp = opts.shapes ? shapeBuf(n) : null; const sc = 1 / (1 << frac);
  for (let i = 0; i < n * 3; i++) { const o = 16 + i * 3; let v = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); if (v & 0x800000) v |= ~0xffffff; P[i] = v * sc; }
  const co = 16 + n * 9 + n;   // after positions and alphas
  for (let i = 0; i < n * 3; i++) C[i] = b[co + i];
  if (shp) {
    const ao = 16 + n * 9, so = co + n * 3, ro = so + n * 3;
    for (let i = 0; i < n; i++) {
      shp.O[i] = b[ao + i] / 255;
      for (let a = 0; a < 3; a++) shp.Sc[i * 3 + a] = Math.exp(b[so + i * 3 + a] / 16 - 10);
      let w, x, y, z;
      if (rotB === 3) { x = b[ro + i * 3] / 127.5 - 1; y = b[ro + i * 3 + 1] / 127.5 - 1; z = b[ro + i * 3 + 2] / 127.5 - 1; w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); }
      else {   // the three smallest components of 10 bits each (a sign bit and 9 bits of magnitude), and the index of the largest in the top 2 bits
        const v = (b[ro + i * 4] | (b[ro + i * 4 + 1] << 8) | (b[ro + i * 4 + 2] << 16) | (b[ro + i * 4 + 3] << 24)) >>> 0, big = v >>> 30, c = [0, 0, 0, 0]; let rest = v, sum = 0;
        for (let k = 3; k >= 0; k--) { if (k === big) continue; const mag = rest & 511, neg = (rest >> 9) & 1; rest >>>= 10; const val = (Math.SQRT1_2 * mag) / 511; c[k] = neg ? -val : val; sum += c[k] * c[k]; }
        c[big] = Math.sqrt(Math.max(0, 1 - sum)); [x, y, z, w] = c;
      }
      shp.Q[i * 4] = w; shp.Q[i * 4 + 1] = x; shp.Q[i * 4 + 2] = y; shp.Q[i * 4 + 3] = z;
    }
  }
  const S1 = finish(S, P, C, n, opts.limit || DEFAULT_LIMIT, 'spz', shp); S1.info.version = ver; S1.info.shDegree = sh; return S1;
}

/**
 * .ksplat — the compressed splat container of the GaussianSplats3D viewer (MIT, mkkellogg). Layout read from the five sample files (sizes agree to the byte):
 *   4096-byte file header: u8 version major, u8 minor, u16 0, u32 maxSections, u32 sectionCount, u32 maxSplats, u32 splatCount, u16 compressionLevel, f32 x3 scene center ...
 *   per section: 1024-byte header (u32 splatCount, u32 maxSplats, u32 bucketSize, u32 bucketCount, f32 bucketBlockSize, u16 bucketStorageBytes, u32 compressionScaleRange @24,
 *   u32 storageBytes, u32 fullBuckets, u32 partialBuckets, u16 shDegree @40), then u32 x partialBuckets (their fill counts), f32 x3 per bucket (centers), then the splats.
 *   level 0: 44 bytes (f32 position, f32 scale x3, f32 rotation x4, u8 rgba); level 1 and 2: 24 bytes (u16 x3 position = bucket center + (q - range) * blockSize / 2 / range,
 *   f16 scale x3, f16 rotation x4, u8 rgba); spherical harmonics (after each splat: 4, 2 or 1 byte per coefficient) are skipped.
 * Centers and base colors only, like .splat. Returns the same scene.
 */
export async function readKsplat(input, opts = {}) {
  const b = u8(input); const S = newScene('Gaussian splat', 'ydown', null);
  if (b.length < 5120) throw bad('KSPLAT', 'the file is shorter than its headers');
  const dv = dvOf(b), level = dv.getUint16(20, true), sections = dv.getUint32(8, true), total = dv.getUint32(16, true);
  if (b[0] !== 0 || level > 2 || sections < 1 || sections > 64 || total > 50000000) throw bad('KSPLAT', 'the header is not one this reader knows (version ' + b[0] + '.' + b[1] + ', compression ' + level + ')');
  const P = new Float32Array(total * 3), C = new Uint8Array(total * 3), shp = opts.shapes ? shapeBuf(total) : null;
  let n = 0, off = 4096; const SHB = [4, 2, 1][level], SHN = [0, 9, 24, 45];
  for (let s = 0; s < sections; s++) {
    if (off + 1024 > b.length) throw bad('KSPLAT', 'a section header is cut off');
    const h = off, cnt = dv.getUint32(h, true), bsz = dv.getUint32(h + 8, true), bcount = dv.getUint32(h + 12, true), blk = dv.getFloat32(h + 16, true), bstore = dv.getUint16(h + 20, true);
    const range = dv.getUint32(h + 24, true) || 32767, partial = dv.getUint32(h + 36, true), shDeg = dv.getUint16(h + 40, true);
    const per = (level === 0 ? 44 : 24) + (SHN[Math.min(shDeg, 3)] || 0) * 3 * 0 + (SHN[Math.min(shDeg, 3)] || 0) * SHB;
    const centers = h + 1024 + partial * 4, data = centers + bcount * bstore;
    if (data + cnt * per > b.length || bsz < 1) throw bad('KSPLAT', 'the splat data is cut short');
    for (let i = 0; i < cnt && n < total; i++, n++) {
      const o = data + i * per;
      if (level === 0) { P[n * 3] = dv.getFloat32(o, true); P[n * 3 + 1] = dv.getFloat32(o + 4, true); P[n * 3 + 2] = dv.getFloat32(o + 8, true); C[n * 3] = b[o + 40]; C[n * 3 + 1] = b[o + 41]; C[n * 3 + 2] = b[o + 42];
        if (shp) { for (let a = 0; a < 3; a++) shp.Sc[n * 3 + a] = dv.getFloat32(o + 12 + a * 4, true); for (let a = 0; a < 4; a++) shp.Q[n * 4 + a] = dv.getFloat32(o + 24 + a * 4, true); shp.O[n] = b[o + 43] / 255; } }
      else {
        const bi = Math.min(bcount - 1, Math.floor(i / bsz)), c = centers + bi * bstore, k = blk / 2 / range;
        for (let a = 0; a < 3; a++) P[n * 3 + a] = dv.getFloat32(c + a * 4, true) + (dv.getUint16(o + a * 2, true) - range) * k;
        C[n * 3] = b[o + 20]; C[n * 3 + 1] = b[o + 21]; C[n * 3 + 2] = b[o + 22];
        if (shp) { for (let a = 0; a < 3; a++) shp.Sc[n * 3 + a] = f16(dv.getUint16(o + 6 + a * 2, true)); for (let a = 0; a < 4; a++) shp.Q[n * 4 + a] = f16(dv.getUint16(o + 12 + a * 2, true)); shp.O[n] = b[o + 23] / 255; }
      }
    }
    off = data + cnt * per;
  }
  const sub = (a, k) => a.subarray(0, n * k);
  const S1 = finish(S, P.subarray(0, n * 3), C.subarray(0, n * 3), n, opts.limit || DEFAULT_LIMIT, 'ksplat', shp ? { Sc: sub(shp.Sc, 3), Q: sub(shp.Q, 4), O: sub(shp.O, 1) } : null); S1.info.compressionLevel = level; return S1;
}



/**
 * A PLY in the splat layout: binary little-endian `vertex` rows read by the header's property list (any order, extra properties such as f_rest_* and normals are skipped).
 * color = 0.5 + 0.28209479 x f_dc (clamped to a byte), opacity = 1 / (1 + exp(-value)), scale = exp(scale_n), rotation = rot_0..3 (w x y z) made unit length.
 * A header without the splat properties (or not binary little-endian) is refused with `err.notSplat = true` and a plain reason, so the caller can use the point cloud route.
 *   readSplatPly(bytes, { limit, shapes }) → the same scene as readSplat
 */
const PLY_SIZE = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
export async function readSplatPly(input, opts = {}) {
  const b = u8(input), S = newScene('Gaussian splat', 'ydown', null);
  const refuse = (why) => Object.assign(bad('PLY splat', why), { notSplat: true });
  if (!startsWith(b, 'ply')) throw refuse('it does not start with the PLY marker');
  const head = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 65536))), endAt = head.indexOf('end_header');
  if (endAt < 0) throw refuse('the header is not closed');
  let bodyAt = endAt + 'end_header'.length; if (b[bodyAt] === 13) bodyAt++; if (b[bodyAt] === 10) bodyAt++;
  const lines = head.slice(0, endAt).split(/\r?\n/).map((l) => l.trim().split(/\s+/)); let fmt = '';
  const els = []; let cur = null;
  for (const l of lines) {
    if (l[0] === 'format') fmt = l[1];
    else if (l[0] === 'element') { cur = { name: l[1], count: Number(l[2]), props: [] }; els.push(cur); }
    else if (l[0] === 'property' && cur) { if (l[1] === 'list') cur.list = true; else cur.props.push({ name: l[2], type: l[1] }); }
  }
  if (fmt !== 'binary_little_endian') throw refuse('only binary little-endian rows are read here');
  const vi = els.findIndex((e) => e.name === 'vertex'); if (vi < 0) throw refuse('there is no vertex element');
  if (els.some((e) => e.name === 'face' && e.count > 0)) throw refuse('the file has faces');
  let off = bodyAt; for (let k = 0; k < vi; k++) { if (els[k].list) throw refuse('an element before the vertices has lists'); off += els[k].count * els[k].props.reduce((a, p) => a + (PLY_SIZE[p.type] || 0), 0); }
  const V = els[vi]; if (V.list) throw refuse('the vertex element has lists');
  const at = {}; let stride = 0;
  for (const p of V.props) { const sz = PLY_SIZE[p.type]; if (!sz) throw refuse('the property type ' + p.type + ' is not read'); at[p.name] = { o: stride, t: p.type }; stride += sz; }
  const need = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'].filter((k) => !at[k]);
  if (need.length) throw refuse('the vertex rows lack ' + need.join(', '));
  if (!(V.count >= 0) || V.count > 50000000) throw bad('PLY splat', 'the vertex count is not usable');
  const n = V.count; if (off + n * stride > b.length) throw bad('PLY splat', 'the data is cut short');
  const dv = dvOf(b), get = (name, row) => { const a = at[name], o = off + row * stride + a.o; switch (a.t) { case 'float': case 'float32': return dv.getFloat32(o, true); case 'double': case 'float64': return dv.getFloat64(o, true); case 'uchar': case 'uint8': return b[o]; case 'char': case 'int8': return dv.getInt8(o); case 'short': case 'int16': return dv.getInt16(o, true); case 'ushort': case 'uint16': return dv.getUint16(o, true); case 'int': case 'int32': return dv.getInt32(o, true); default: return dv.getUint32(o, true); } };
  const P = new Float32Array(n * 3), C = new Uint8Array(n * 3), shp = shapeBuf(n), byte = (v) => Math.max(0, Math.min(255, Math.round((0.5 + 0.28209479 * v) * 255)));
  for (let i = 0; i < n; i++) {
    P[i * 3] = get('x', i); P[i * 3 + 1] = get('y', i); P[i * 3 + 2] = get('z', i);
    for (let a = 0; a < 3; a++) { C[i * 3 + a] = byte(get('f_dc_' + a, i)); shp.Sc[i * 3 + a] = Math.exp(get('scale_' + a, i)); }
    shp.O[i] = 1 / (1 + Math.exp(-get('opacity', i)));
    for (let a = 0; a < 4; a++) shp.Q[i * 4 + a] = get('rot_' + a, i);
  }
  return finish(S, P, C, n, opts.limit || DEFAULT_LIMIT, 'ply', opts.shapes ? shp : null);
}

/** Is this file a Gaussian splat capture? The three splat extensions, or a PLY whose header has the splat properties (scale_0, rot_0, opacity) and no faces. `file` is a File or Blob with a name. */
export async function isSplatFile(file) {
  const name = (file && file.name) || '';
  if (/\.(splat|spz|ksplat)$/i.test(name)) return true;
  if (!/\.ply$/i.test(name) || typeof file.slice !== 'function') return false;
  const head = new TextDecoder('latin1').decode(await file.slice(0, 65536).arrayBuffer()), end = head.indexOf('end_header');
  if (!head.startsWith('ply') || end < 0) return false;
  const h = head.slice(0, end), faces = /^element\s+(face|tristrips)\s+(\d+)/m.exec(h);
  return !(faces && +faces[2] > 0) && /\bproperty\s+\w+\s+scale_0\b/.test(h) && /\bproperty\s+\w+\s+rot_0\b/.test(h) && /\bproperty\s+\w+\s+opacity\b/.test(h);
}
