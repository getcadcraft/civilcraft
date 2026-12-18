// SPDX-License-Identifier: Apache-2.0
// container.js — the outer container of .nwd / .nwc coordination files: which named streams a file holds and their bytes.
// Our own reading of real files (see NOTES.md). It does NOT read the model tree, properties or viewpoints.
// `inflate` is passed in (zlib.inflateSync in Node; a zlib-format inflater in a browser) and returns a Uint8Array.

const MAGIC = '#LcUStream-V1.1 binary ';
const MAX_ENTRIES = 4096;

const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to));

/** True when the bytes start like a .nwd / .nwc container. */
export const isNwd = (bytes) => bytes.length > MAGIC.length && ascii(bytes, 0, MAGIC.length) === MAGIC;

function lineAt(b, at) {
  const end = b.indexOf(10, at);
  if (end < 0 || end - at > 200) throw new Error('nwd: unterminated header line');
  return { text: ascii(b, at, end), next: end + 1 };
}

/** Offset of the last header line that introduces the directory (the one that says utf8). */
function findDirectory(b) {
  for (let i = b.length - MAGIC.length; i > 0; i--) {
    if (b[i] !== 0x23 || ascii(b, i, i + MAGIC.length) !== MAGIC) continue;
    const end = b.indexOf(10, i);
    if (end > 0 && end - i <= 200 && ascii(b, i, end).includes(' utf8 ')) return i;
  }
  throw new Error('nwd: no stream directory (cut off, or a layout this reader does not know)');
}

/** -> { header, writer, entries: [{ name, offset, length, kind, indexLength }] } */
export function readContainer(bytes, inflate) {
  if (!isNwd(bytes)) throw new Error('nwd: not a .nwd or .nwc file');
  const header = lineAt(bytes, 0).text;
  const dirLine = lineAt(bytes, findDirectory(bytes));
  // zero bytes pad from the line to the next multiple of 8, where the compressed directory starts
  const d = inflate(bytes.subarray((dirLine.next + 7) & ~7));
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let p = 0;
  const u32 = () => { const x = v.getUint32(p, true); p += 4; return x; };
  const u64 = () => { const x = v.getBigUint64(p, true); p += 8; return Number(x); };
  if (u32() !== 0xffffffff) throw new Error('nwd: unknown directory layout');
  const count = u32();
  if (count > MAX_ENTRIES) throw new Error('nwd: implausible directory');
  const entries = [];
  for (let k = 0; k < count; k++) {
    const n = u32();
    if (p + n > d.length) throw new Error('nwd: directory name runs past the end');
    const name = new TextDecoder().decode(d.subarray(p, p + n));
    p += (n + 4) & ~3;          // name, a NUL, padded to 4
    u32();                      // 1 in every file seen
    p = (p + 7) & ~7;           // the 64-bit fields are 8-aligned
    const offset = u64(), length = u64(), kind = u32(), indexLength = u32(); // kind: 4 on the chunked stream, else 0
    if (offset + length > bytes.length) throw new Error(`nwd: stream ${name} runs past the end of the file`);
    entries.push({ name, offset, length, kind, indexLength });
  }
  return { header, writer: dirLine.text, entries };
}

/** The unpacked bytes of one directory entry. Chunked: u32 chunk size, the chunks, then a packed table of chunk lengths. */
export function readStream(bytes, entry, inflate) {
  const body = bytes.subarray(entry.offset, entry.offset + entry.length);
  if (!entry.indexLength) return inflate(body);
  const table = inflate(body.subarray(body.length - entry.indexLength));
  const t = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const n = t.getUint32(4, true);
  if (8 + 4 * n > table.length) throw new Error(`nwd: chunk table of ${entry.name} is too short`);
  const parts = [];
  let at = 4, total = 0;
  for (let i = 0; i < n; i++) {
    const len = t.getUint32(8 + 4 * i, true);
    const part = inflate(body.subarray(at, at + len));
    parts.push(part); total += part.length; at += len;
  }
  if (at !== body.length - entry.indexLength) throw new Error(`nwd: chunks of ${entry.name} do not fill the stream`);
  const out = new Uint8Array(total);
  let o = 0;
  for (const part of parts) { out.set(part, o); o += part.length; }
  return out;
}
