/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library; its errors are codes (the app words them). */
/**
 * container.js — the two outer layouts of .sldprt / .sldasm files (0.12 ORS4.17), as named streams.
 *
 *  - 'records' (files written since 2015): a run of records, each laid out like a ZIP local file header after a 4-byte
 *    mark: u16 20, u16 6, u16 8 (deflate), 4 bytes of time, CRC-32, packed size, size, name length (all little endian),
 *    the name with the two halves of every byte swapped, then raw deflate data. Worked out from the bytes of real files;
 *    a record counts only when it inflates to exactly its size with a matching CRC-32.
 *  - 'compound' (2014 and earlier): a Microsoft compound file (OLE2), read per the published MS-CFB specification.
 *
 *   openContainer(bytes) → { layout, names: [string], read(name, max?) → Promise<Uint8Array|null>, size(name) }
 *   inflate(bytes, format, max) → Promise<Uint8Array>   ('deflate-raw' | 'deflate')
 * Throws SwError { code, params }. Nothing in the file is run; every offset and size is checked.
 */
export class SwError extends Error {
  constructor(code, params = {}) { super(code + ' ' + JSON.stringify(params)); this.code = code; this.params = params; }
}
export const LIMITS = { file: 400 * 1048576, entry: 200 * 1048576, total: 600 * 1048576, records: 20000, name: 260 };

let CRC = null;
export function crc32(b) {
  if (!CRC) {
    CRC = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c; }
  }
  let c = -1;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/** Inflates with a hard cap on the output. Bytes after the end of the compressed stream are an error to the platform, so
 *  the caller passes exactly the packed bytes. */
export async function inflate(data, format, max) {
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  writer.write(data).catch(() => {});
  writer.close().catch(() => {});
  const reader = ds.readable.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { reader.cancel().catch(() => {}); throw new SwError('ccsw.err.too_big', {}); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---- the record layout (2015 and later) -------------------------------------------------------------------------------

function openRecords(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const found = new Map();                                                 // name → candidates in file order
  let count = 0;
  for (let i = b.indexOf(0x14); i >= 0 && i + 26 <= b.length; i = b.indexOf(0x14, i + 1)) {
    if (b[i + 1] !== 0 || b[i + 2] !== 6 || b[i + 3] !== 0 || b[i + 4] !== 8 || b[i + 5] !== 0) continue;
    const crc = v.getUint32(i + 10, true), packed = v.getUint32(i + 14, true), size = v.getUint32(i + 18, true), nl = v.getUint32(i + 22, true);
    const at = i + 26 + nl;
    if (!nl || nl > LIMITS.name || at + packed > b.length || size > LIMITS.entry) continue;
    let name = '';
    let ok = true;
    for (let k = 0; k < nl; k++) {
      const c = b[i + 26 + k], ch = ((c << 4) | (c >> 4)) & 255;
      if (ch < 32 || ch > 126) { ok = false; break; }
      name += String.fromCharCode(ch);
    }
    if (!ok) continue;
    if (++count > LIMITS.records) break;
    let list = found.get(name);
    if (!list) found.set(name, list = []);
    list.push({ at, packed, size, crc });
  }
  return found;
}

// ---- the compound file layout (MS-CFB) --------------------------------------------------------------------------------

const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const END = 0xfffffffe;

function openCompound(b) {
  if (b.length < 512) throw new SwError('ccsw.err.damaged', { what: 'compound header' });
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o) => { if (o + 4 > b.length) throw new SwError('ccsw.err.damaged', { what: 'compound offset' }); return v.getUint32(o, true); };
  const shift = v.getUint16(30, true), miniShift = v.getUint16(32, true);
  if (!(shift === 9 || shift === 12) || miniShift !== 6) throw new SwError('ccsw.err.damaged', { what: 'compound sector size' });
  const sec = 1 << shift, maxSectors = Math.ceil(b.length / sec) + 1;
  const sector = (n) => {
    const o = (n + 1) * sec;
    if (n >= maxSectors || o >= b.length) throw new SwError('ccsw.err.damaged', { what: 'compound sector' });
    return b.subarray(o, Math.min(b.length, o + sec));
  };
  // the sector allocation table, through the header's list and the chain of further lists
  const fatSectors = [];
  for (let k = 0; k < 109; k++) { const s = u32(76 + 4 * k); if (s < END - 3) fatSectors.push(s); }
  let dif = u32(68);
  for (let k = 0; k < u32(72) && dif < END - 3; k++) {
    if (k > maxSectors) throw new SwError('ccsw.err.damaged', { what: 'compound table' });
    const o = (dif + 1) * sec;
    for (let j = 0; j < sec / 4 - 1; j++) { const s = u32(o + 4 * j); if (s < END - 3) fatSectors.push(s); }
    dif = u32(o + sec - 4);
  }
  if (fatSectors.length > maxSectors) throw new SwError('ccsw.err.damaged', { what: 'compound table' });
  const fat = [];
  for (const s of fatSectors) { const o = (s + 1) * sec; for (let j = 0; j < sec / 4; j++) fat.push(u32(o + 4 * j)); }
  const chain = (start, table, limit) => {
    const out = [];
    for (let s = start; s !== END && s < END - 3; s = table[s]) {
      out.push(s);
      if (out.length > limit || s >= table.length) throw new SwError('ccsw.err.damaged', { what: 'compound chain' });
    }
    return out;
  };
  const gather = (sectors, size, get, step) => {
    if (size > LIMITS.entry || size > sectors.length * step) throw new SwError('ccsw.err.damaged', { what: 'compound stream' });
    const out = new Uint8Array(size);
    for (let k = 0, at = 0; k < sectors.length && at < size; k++, at += step) out.set(get(sectors[k]).subarray(0, Math.min(step, size - at)), at);
    return out;
  };
  const dirChain = chain(u32(48), fat, maxSectors);
  const dir = gather(dirChain, dirChain.length * sec, sector, sec);
  const dv = new DataView(dir.buffer);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length && entries.length < LIMITS.records; o += 128) {
    const nl = Math.min(64, dv.getUint16(o + 64, true));
    let name = '';
    for (let k = 0; k + 2 < nl; k += 2) name += String.fromCharCode(dv.getUint16(o + k, true));
    entries.push({ name, kind: dir[o + 66], left: dv.getUint32(o + 68, true), right: dv.getUint32(o + 72, true), child: dv.getUint32(o + 76, true), start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true) });
  }
  if (!entries.length || entries[0].kind !== 5) throw new SwError('ccsw.err.damaged', { what: 'compound directory' });
  let mini = null, miniFat = null;
  const miniData = () => {
    if (!mini) {
      mini = gather(chain(entries[0].start, fat, maxSectors), entries[0].size, sector, sec);
      miniFat = [];
      for (const s of chain(u32(60), fat, maxSectors)) { const o = (s + 1) * sec; for (let j = 0; j < sec / 4; j++) miniFat.push(u32(o + 4 * j)); }
    }
    return mini;
  };
  const streams = new Map();
  const seen = new Set();
  const stack = [[entries[0].child, '']];
  while (stack.length) {
    const [id, path] = stack.pop();
    if (id >= entries.length || seen.has(id)) continue;
    seen.add(id);
    const e = entries[id];
    stack.push([e.left, path], [e.right, path]);
    if (e.kind === 1) stack.push([e.child, path + e.name + '/']);
    else if (e.kind === 2) {
      streams.set(path + e.name, {
        size: e.size,
        get: () => {
          if (e.size < u32(56)) {
            const m = miniData();
            return gather(chain(e.start, miniFat, m.length / 64 + 1), e.size, (s) => m.subarray(s * 64, s * 64 + 64), 64);
          }
          return gather(chain(e.start, fat, maxSectors), e.size, sector, sec);
        },
      });
    }
  }
  return streams;
}

export function openContainer(bytes) {
  try { return open(bytes); } catch (e) { if (e instanceof SwError) throw e; throw new SwError('ccsw.err.damaged', {}); }
}

function open(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length > LIMITS.file) throw new SwError('ccsw.err.too_big', {});
  if (b.length >= 8 && CFB_MAGIC.every((x, i) => b[i] === x)) {
    const streams = openCompound(b);
    return {
      layout: 'compound', names: [...streams.keys()],
      size: (n) => streams.get(n)?.size ?? 0,
      async read(n) { const s = streams.get(n); return s ? s.get() : null; },
    };
  }
  const found = openRecords(b);
  if (!found.size) throw new SwError('ccsw.err.not_solid_model', {});
  let spent = 0;                                                           // every attempt is charged, failed ones too
  const cache = new Map();
  return {
    layout: 'records', names: [...found.keys()],
    size: (n) => found.get(n)?.at(-1).size ?? 0,
    async read(n, max = LIMITS.entry) {
      if (cache.has(n)) return cache.get(n);
      const list = found.get(n);
      if (!list) return null;
      // a later record of the same name replaces an earlier one; only a record whose check sum agrees counts
      for (let k = list.length - 1; k >= 0; k--) {
        const r = list[k];
        if (r.size > max || (spent += r.size + 4096) > LIMITS.total) throw new SwError('ccsw.err.too_big', {});
        let out;
        try { out = await inflate(b.subarray(r.at, r.at + r.packed), 'deflate-raw', r.size); } catch (e) { if (e instanceof SwError) throw e; continue; }
        if (out.length !== r.size || crc32(out) !== r.crc) continue;
        cache.set(n, out);
        return out;
      }
      return null;
    },
  };
}

// ---- the geometry streams inside a Partition stream -------------------------------------------------------------------

const ZLIB_SECOND = [0x01, 0x5e, 0x9c, 0xda];

/** The Parasolid transmit streams a "…-Partition" stream holds. It carries pieces of [size][packed size][zlib data]
 *  (little endian); a piece that starts "PS\0\0" begins a transmit stream and the pieces after it continue it. */
export async function transmitStreams(d, max = LIMITS.entry) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const out = [];
  let parts = null, spent = 0, tries = 0;
  const flush = () => {
    if (!parts) return;
    const n = parts.reduce((a, p) => a + p.length, 0), all = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    out.push(all);
    parts = null;
  };
  for (let i = 8; i + 2 < d.length; i++) {
    if (d[i] !== 0x78 || !ZLIB_SECOND.includes(d[i + 1])) continue;
    const size = v.getUint32(i - 8, true), packed = v.getUint32(i - 4, true);
    if (packed < 3 || i + packed > d.length || !size || size > max) continue;
    if (++tries > 5000) break;
    if ((spent += size + 4096) > 2 * max) throw new SwError('ccsw.err.too_big', {});
    let x;
    try { x = await inflate(d.subarray(i, i + packed), 'deflate', size); } catch (e) { if (e instanceof SwError) throw e; continue; }
    if (x.length !== size) continue;
    if (x[0] === 0x50 && x[1] === 0x53 && x[2] === 0 && x[3] === 0) { flush(); parts = [x]; }
    else if (parts) parts.push(x);
    i += packed - 1;
  }
  flush();
  return out;
}
