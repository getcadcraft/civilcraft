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
function finish(S, P, C, total, limit, fmt) {
  const n = P.length / 3; const step = n > limit ? n / limit : 1; const m = Math.floor(n / step);
  const Pn = new Float32Array(m * 3), Cn = new Uint8Array(m * 3);
  for (let i = 0; i < m; i++) { const k = Math.floor(i * step); Pn.set(P.subarray(k * 3, k * 3 + 3), i * 3); Cn.set(C.subarray(k * 3, k * 3 + 3), i * 3); }
  S.points = { P: Pn, C: Cn, count: m, of: total };
  S.info = { splats: total, shown: m, format: fmt };
  if (m < total) note(S, 'the splat cloud was thinned evenly to ' + m + ' of ' + total + ' points');
  note(S, 'splat shapes, opacity and view-dependent colour are not drawn: centres and base colours only');
  return S;
}
export async function readSplat(input, opts = {}) {
  const b = u8(input); const S = newScene('Gaussian splat', 'ydown', null);
  if (b.length < 32 || b.length % 32) { if (b.length < 32) throw bad('SPLAT', 'the file is shorter than one splat'); note(S, 'the file ends in a partial splat, which was left out'); }
  const n = Math.floor(b.length / 32), dv = dvOf(b); const P = new Float32Array(n * 3), C = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const o = i * 32; P[i * 3] = dv.getFloat32(o, true); P[i * 3 + 1] = dv.getFloat32(o + 4, true); P[i * 3 + 2] = dv.getFloat32(o + 8, true); C[i * 3] = b[o + 24]; C[i * 3 + 1] = b[o + 25]; C[i * 3 + 2] = b[o + 26]; if (!Number.isFinite(P[i * 3] + P[i * 3 + 1] + P[i * 3 + 2])) { P[i * 3] = P[i * 3 + 1] = P[i * 3 + 2] = 0; } }
  return finish(S, P, C, n, opts.limit || DEFAULT_LIMIT, 'splat');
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
  const P = new Float32Array(n * 3), C = new Uint8Array(n * 3); const sc = 1 / (1 << frac);
  for (let i = 0; i < n * 3; i++) { const o = 16 + i * 3; let v = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); if (v & 0x800000) v |= ~0xffffff; P[i] = v * sc; }
  const co = 16 + n * 9 + n;   // after positions and alphas
  for (let i = 0; i < n * 3; i++) C[i] = b[co + i];
  const S1 = finish(S, P, C, n, opts.limit || DEFAULT_LIMIT, 'spz'); S1.info.version = ver; S1.info.shDegree = sh; return S1;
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
  const P = new Float32Array(total * 3), C = new Uint8Array(total * 3);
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
      if (level === 0) { P[n * 3] = dv.getFloat32(o, true); P[n * 3 + 1] = dv.getFloat32(o + 4, true); P[n * 3 + 2] = dv.getFloat32(o + 8, true); C[n * 3] = b[o + 40]; C[n * 3 + 1] = b[o + 41]; C[n * 3 + 2] = b[o + 42]; }
      else {
        const bi = Math.min(bcount - 1, Math.floor(i / bsz)), c = centers + bi * bstore, k = blk / 2 / range;
        for (let a = 0; a < 3; a++) P[n * 3 + a] = dv.getFloat32(c + a * 4, true) + (dv.getUint16(o + a * 2, true) - range) * k;
        C[n * 3] = b[o + 20]; C[n * 3 + 1] = b[o + 21]; C[n * 3 + 2] = b[o + 22];
      }
    }
    off = data + cnt * per;
  }
  const S1 = finish(S, P.subarray(0, n * 3), C.subarray(0, n * 3), n, opts.limit || DEFAULT_LIMIT, 'ksplat'); S1.info.compressionLevel = level; return S1;
}

