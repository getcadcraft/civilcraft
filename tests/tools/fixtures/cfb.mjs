/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cfb.mjs — a small Compound File Binary (MS-CFB, version 3, 512-byte sectors) writer for the generated Revit-format
 * fixtures (tools/fixtures/make-folder.mjs). Written from the MS-CFB specification.
 *
 *   writeCfb([{ path: 'BasicFileInfo', data: Uint8Array }, { path: 'Formats/Latest', data }, …]) → Uint8Array
 *
 * Every stream is padded to at least the 4096-byte mini-stream cutoff, so no mini FAT is needed. Layout as real files
 * tend to have it: header, the first FAT sector, the directory, the streams in the order given, then the other FAT
 * sectors at the end. A copy cut off part-way then has a header that points past its end (caught by a header-only
 * check), while the first FAT sector and the directory survive, so the streams listed first can still be recovered.
 */
const SECTOR = 512, FREESECT = 0xFFFFFFFF, ENDOFCHAIN = 0xFFFFFFFE, FATSECT = 0xFFFFFFFD, NOSTREAM = 0xFFFFFFFF;
const CUTOFF = 4096;

/** MS-CFB name order: shorter first, then upper-case code unit by code unit. */
function cmp(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  const A = a.toUpperCase(), B = b.toUpperCase();
  return A < B ? -1 : A > B ? 1 : 0;
}

export function writeCfb(streams) {
  // Directory tree: root (0), then storages and streams. Siblings form a right-leaning chain (all black), in order.
  const entries = [{ name: 'Root Entry', type: 5, children: [] }];
  const byPath = new Map([['', 0]]);
  const ensure = (p) => {
    if (byPath.has(p)) return byPath.get(p);
    const parent = ensure(p.split('/').slice(0, -1).join('/'));
    const id = entries.length;
    entries.push({ name: p.split('/').pop(), type: 1, children: [] });
    entries[parent].children.push(id);
    byPath.set(p, id);
    return id;
  };
  const data = [];
  for (const s of streams) {
    const parent = ensure(s.path.split('/').slice(0, -1).join('/'));
    const id = entries.length;
    let bytes = s.data instanceof Uint8Array ? s.data : new Uint8Array(s.data);
    if (bytes.length < CUTOFF) { const pad = new Uint8Array(CUTOFF); pad.set(bytes); bytes = pad; }
    entries.push({ name: s.path.split('/').pop(), type: 2, children: [], bytes });
    entries[parent].children.push(id);
    data.push(id);
  }
  for (const e of entries) {
    if (e.name.length > 31) throw new Error('CFB name too long: ' + e.name);
    e.left = e.right = e.child = NOSTREAM;
  }
  for (const e of entries) {
    const kids = e.children.slice().sort((a, b) => cmp(entries[a].name, entries[b].name));
    if (kids.length) {
      e.child = kids[0];
      for (let i = 0; i < kids.length - 1; i++) entries[kids[i]].right = kids[i + 1];
    }
  }

  const dirSectors = Math.ceil(entries.length * 128 / SECTOR);
  const dataSectors = data.reduce((n, id) => n + Math.ceil(entries[id].bytes.length / SECTOR), 0);
  let fatSectors = 1;
  while (fatSectors * 128 < fatSectors + dirSectors + dataSectors) fatSectors++;
  if (fatSectors > 109) throw new Error('CFB too large for a header-only DIFAT');
  const total = fatSectors + dirSectors + dataSectors;
  const fat = new Uint32Array(fatSectors * 128).fill(FREESECT);
  const dirStart = 1;
  const fatPos = [0];
  for (let i = 1; i < fatSectors; i++) fatPos.push(1 + dirSectors + dataSectors + i - 1);
  for (const p of fatPos) fat[p] = FATSECT;
  for (let i = 0; i < dirSectors; i++) fat[dirStart + i] = i === dirSectors - 1 ? ENDOFCHAIN : dirStart + i + 1;
  let next = dirStart + dirSectors;
  for (const id of data) {
    const n = Math.ceil(entries[id].bytes.length / SECTOR);
    entries[id].start = next;
    for (let i = 0; i < n; i++) fat[next + i] = i === n - 1 ? ENDOFCHAIN : next + i + 1;
    next += n;
  }

  const out = new Uint8Array(SECTOR * (1 + total));
  const dv = new DataView(out.buffer);
  // Header
  out.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], 0);
  dv.setUint16(0x18, 0x003E, true); dv.setUint16(0x1A, 0x0003, true); dv.setUint16(0x1C, 0xFFFE, true);
  dv.setUint16(0x1E, 9, true); dv.setUint16(0x20, 6, true);
  dv.setUint32(0x2C, fatSectors, true); dv.setUint32(0x30, dirStart, true); dv.setUint32(0x38, CUTOFF, true);
  dv.setUint32(0x3C, ENDOFCHAIN, true); dv.setUint32(0x40, 0, true); dv.setUint32(0x44, ENDOFCHAIN, true); dv.setUint32(0x48, 0, true);
  for (let i = 0; i < 109; i++) dv.setUint32(0x4C + i * 4, i < fatSectors ? fatPos[i] : FREESECT, true);
  const sec = (n) => SECTOR * (1 + n);
  // FAT
  fatPos.forEach((p, k) => { for (let i = 0; i < 128; i++) dv.setUint32(sec(p) + i * 4, fat[k * 128 + i], true); });
  // Directory
  entries.forEach((e, i) => {
    const o = sec(dirStart) + i * 128;
    for (let k = 0; k < e.name.length; k++) dv.setUint16(o + k * 2, e.name.charCodeAt(k), true);
    dv.setUint16(o + 0x40, (e.name.length + 1) * 2, true);
    out[o + 0x42] = e.type; out[o + 0x43] = 1;
    dv.setUint32(o + 0x44, e.left, true); dv.setUint32(o + 0x48, e.right, true); dv.setUint32(o + 0x4C, e.child, true);
    dv.setUint32(o + 0x74, e.type === 2 ? e.start : e.type === 5 ? ENDOFCHAIN : 0, true);
    dv.setUint32(o + 0x78, e.type === 2 ? e.bytes.length : 0, true);
  });
  for (let i = entries.length; i < dirSectors * 4; i++) {          // unused directory slots
    const o = sec(dirStart) + i * 128;
    dv.setUint32(o + 0x44, NOSTREAM, true); dv.setUint32(o + 0x48, NOSTREAM, true); dv.setUint32(o + 0x4C, NOSTREAM, true);
  }
  for (const id of data) out.set(entries[id].bytes, sec(entries[id].start));
  return out;
}
