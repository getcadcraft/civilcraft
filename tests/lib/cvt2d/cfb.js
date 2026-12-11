/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * cfb.js — a reader for OLE / Compound File Binary containers (Altium .SchDoc / .PcbDoc, legacy Office files), written from the public
 * [MS-CFB] layout: 512 / 4096-byte sectors, the FAT with its DIFAT, the mini-FAT and mini-stream for streams under 4096 bytes, the directory tree.
 *   readCfb(bytes) → Map(path → Uint8Array)   paths like "Board6/Data", the root entry omitted
 */
const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export function readCfb(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!(b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0)) throw new Error('Not an OLE compound file');
  const ss = 1 << u16(b, 30), ms = 1 << u16(b, 32), nFat = u32(b, 44), dirStart = u32(b, 48), miniCut = u32(b, 56), miniStart = u32(b, 60), nMini = u32(b, 64), difStart = u32(b, 68), nDif = u32(b, 72);
  const sec = (i) => (i + 1) * ss;
  const fatSecs = []; for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const s = u32(b, 76 + i * 4); if (s < 0xfffffffa) fatSecs.push(s); }
  let d = difStart; for (let k = 0; k < nDif && d < 0xfffffffa; k++) { const o = sec(d); for (let i = 0; i < ss / 4 - 1 && fatSecs.length < nFat; i++) { const s = u32(b, o + i * 4); if (s < 0xfffffffa) fatSecs.push(s); } d = u32(b, o + ss - 4); }
  const fat = []; for (const s of fatSecs) { const o = sec(s); for (let i = 0; i < ss / 4; i++) fat.push(u32(b, o + i * 4)); }
  const chain = (start, tab) => { const out = []; let s = start, guard = 0; while (s < 0xfffffffa && guard++ < 5_000_000) { out.push(s); s = tab[s]; } return out; };
  const readChain = (start) => { const secs = chain(start, fat), out = new Uint8Array(secs.length * ss); secs.forEach((s, i) => out.set(b.subarray(sec(s), sec(s) + ss), i * ss)); return out; };
  const dir = readChain(dirStart);
  const entries = []; for (let o = 0; o + 128 <= dir.length; o += 128) { const nl = u16(dir, o + 64); const name = nl > 2 ? new TextDecoder('utf-16le').decode(dir.subarray(o, o + nl - 2)) : ''; entries.push({ name, type: dir[o + 66], left: u32(dir, o + 68), right: u32(dir, o + 72), child: u32(dir, o + 76), start: u32(dir, o + 116), size: u32(dir, o + 120) }); }
  const miniFatBytes = nMini ? readChain(miniStart) : new Uint8Array(0), miniFat = []; for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(u32(miniFatBytes, i));
  const root = entries[0], miniStream = root && root.start < 0xfffffffa ? readChain(root.start) : new Uint8Array(0);
  const streamOf = (e) => {
    if (e.size < miniCut) { const secs = chain(e.start, miniFat), out = new Uint8Array(secs.length * ms); secs.forEach((s, i) => out.set(miniStream.subarray(s * ms, s * ms + ms), i * ms)); return out.subarray(0, e.size); }
    return readChain(e.start).subarray(0, e.size);
  };
  const out = new Map();
  const walk = (idx, prefix) => {
    if (idx >= entries.length || idx === 0xffffffff) return;
    const e = entries[idx];
    walk(e.left, prefix); walk(e.right, prefix);
    if (e.type === 2) out.set(prefix + e.name, streamOf(e));
    else if (e.type === 1) walk(e.child, prefix + e.name + '/');
  };
  if (root) walk(root.child, '');
  return out;
}
