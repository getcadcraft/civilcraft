/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — DOM-free library: it returns codes and paths; every word a person reads comes from the app (t()). */
/**
 * vault-backup.js — a whole project folder into one zip and back (0.15 MW.776). DOM-free; works on any VaultFs (vault-fs.js).
 * The zip is "stored" (not compressed) without the 64-bit extension, written and read here: no dependency.
 *
 *   makeBackup(fsx, { limits }) → { ok, parts: Uint8Array[], files, bytes } | { ok: false, code: 'too_big'|'too_many'|'bad_name'|'read', path? }
 *       every file and folder, .ccvault included; lock files left out (the vault's check-outs, office and drawing lock files)
 *   readBackup(u8, { limits })  → { ok, entries: [{ path, dir, bytes }] } | { ok: false, code: 'not_zip'|'compressed'|'damaged'|'outside'|'duplicate'|'too_big'|'too_many', path? }
 *       the whole zip is refused when one name would leave the folder
 *   planRestore(fsx, entries, sub) → { ok, items: [{ path, entry, state }], counts, otherVault } | { ok: false, code: 'outside' }
 *       state: 'new' (would be written) · 'same' · 'differs' (there with other content) · 'blocked' (a file or folder is in the way) ·
 *       'vault' (the folder holds another Documents history, so this backup's history is left out) · 'lock'
 *   restore(fsx, entries, sub)  → { ok, written: [path], left: n, failed: [path] }     never overwrites
 */
import { cleanRel, VAULT_DIR } from './vault-fs.js';

/** What one backup may hold: it is built and read in memory, and a zip without the 64-bit extension ends at 4 GiB and 65,535 entries. */
export const LIMITS = { bytes: 1024 * 1024 * 1024, files: 60000 };
const LOG = VAULT_DIR + '/log.jsonl', SNAP = VAULT_DIR + '/vault.json';

/** Lock files are about who has something open now; they mean nothing in a copy. */
export function isLockPath(path) {
  const p = String(path).toLowerCase(), name = p.slice(p.lastIndexOf('/') + 1);
  return ('/' + p).includes('/' + VAULT_DIR + '/locks/') || name.startsWith('~$') || name.startsWith('.~lock.') || /\.(dwl|dwl2|crswap)$/.test(name);
}
const inVault = (path) => path.split('/')[0].toLowerCase() === VAULT_DIR;
const safe = (path) => { try { return cleanRel(path) === path; } catch { return false; } };

// ---------------------------------------------------------------------------- zip (stored)

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const dos = (ms) => {
  const d = new Date(ms > 315532800000 ? ms : Date.now());   // the format starts in 1980
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
};
const rec = (size, fields) => { const b = new Uint8Array(size), v = new DataView(b.buffer); for (const [at, n, x] of fields) if (n === 2) v.setUint16(at, x, true); else v.setUint32(at, x >>> 0, true); return b; };

/** [{ name, bytes, mtime }] → the parts of a zip, in order (a name ending "/" is an empty folder). */
export function zipParts(entries) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const e of entries) {
    const name = enc.encode(e.name), data = e.bytes || new Uint8Array(0), crc = crc32(data), { time, date } = dos(e.mtime || 0);
    const head = rec(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x0800], [10, 2, time], [12, 2, date], [14, 4, crc], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]]);
    parts.push(head, name, data);
    central.push(rec(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [12, 2, time], [14, 2, date], [16, 4, crc], [20, 4, data.length], [24, 4, data.length],
      [28, 2, name.length], [38, 4, e.name.endsWith('/') ? 0x10 : 0], [42, 4, off]]), name);
    off += head.length + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  return [...parts, ...central, rec(22, [[0, 4, 0x06054b50], [8, 2, entries.length], [10, 2, entries.length], [12, 4, size], [16, 4, off]])];
}

export function readBackup(u8, { limits = LIMITS } = {}) {
  const no = (code, path) => ({ ok: false, code, ...(path !== undefined ? { path } : {}) });
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= 0 && i >= u8.length - 22 - 65535; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) return no('not_zip');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true), total = 0;
  if (count === 0xffff || at === 0xffffffff) return no('too_big');
  if (count > limits.files) return no('too_many');
  const entries = [], seen = new Set(), dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > u8.length || v.getUint32(at, true) !== 0x02014b50) return no('damaged');
    const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), comp = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const raw = dec.decode(u8.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    const dir = raw.endsWith('/'), path = dir ? raw.slice(0, -1) : raw;
    if (path.includes('\\') || !safe(path)) return no('outside', raw);
    if (method !== 0 || flags & 1 || comp !== size) return no('compressed', raw);
    if (seen.has(path)) return no('duplicate', raw);
    seen.add(path);
    total += size;
    if (total > limits.bytes) return no('too_big');
    if (local + 30 > u8.length || v.getUint32(local, true) !== 0x04034b50) return no('damaged', raw);
    const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (from + size > u8.length) return no('damaged', raw);
    const bytes = u8.subarray(from, from + size);
    if (crc32(bytes) !== crc) return no('damaged', raw);
    entries.push({ path, dir, bytes });
  }
  return { ok: true, entries };
}

// ---------------------------------------------------------------------------- back up

export async function makeBackup(fsx, { limits = LIMITS } = {}) {
  const out = [];
  let bytes = 0;
  const no = (code, path) => ({ ok: false, code, ...(path !== undefined ? { path } : {}) });
  const take = async (path, name) => {
    if (!safe(path)) return no('bad_name', name);
    const st = fsx.stat ? await fsx.stat(path) : null;
    if (st && bytes + (st.size || 0) > limits.bytes) return no('too_big');   // before reading it
    let data = await fsx.read(path);
    if (!data) { if (st?.size) return no('read', path); data = new Uint8Array(0); }
    bytes += data.length;
    if (bytes > limits.bytes) return no('too_big');
    out.push({ name: path, bytes: data, mtime: st?.mtime });
    return null;
  };
  // the log and the snapshot first: a revision is stored before the log names it, so a change made while we read cannot leave a hole
  const first = [];
  for (const p of [LOG, SNAP]) if (await fsx.read(p)) { first.push(p); const bad = await take(p, p); if (bad) return bad; }
  const walk = async (dir) => {
    const list = await fsx.list(dir);
    for (const e of list) {
      const path = dir ? dir + '/' + e.name : e.name;
      if (isLockPath(e.dir ? path + '/' : path) || first.includes(path)) continue;
      if (/[\\/]/.test(e.name)) return no('bad_name', path);
      if (e.dir) { const bad = await walk(path); if (bad) return bad; }
      else { const bad = await take(path, path); if (bad) return bad; }
      if (out.length > limits.files) return no('too_many');
    }
    if (dir && !list.length) out.push({ name: dir + '/', bytes: new Uint8Array(0) });
    return out.length > limits.files ? no('too_many') : null;
  };
  const bad = await walk('');
  if (bad) return bad;
  return { ok: true, parts: zipParts(out), files: out.filter((e) => !e.name.endsWith('/')).length, bytes };
}

// ---------------------------------------------------------------------------- restore

/** What is at a path now: 'file', 'dir', 'blocked' (a file where a folder is needed) or null. */
async function at(fsx, path, lists) {
  const parts = path.split('/');
  for (let i = 0; i < parts.length; i++) {
    const parent = parts.slice(0, i).join('/'), here = parts.slice(0, i + 1).join('/'), last = i === parts.length - 1;
    if (!lists.has(parent)) lists.set(parent, new Map((await fsx.list(parent)).map((e) => [e.name, e.dir])));
    let isDir = lists.get(parent).get(parts[i]);
    // not listed under this very name: a folder that ignores capitals may still hold it
    if (isDir === undefined && ((fsx.stat && (await fsx.stat(here))) || (!fsx.stat && (await fsx.read(here))))) isDir = false;
    if (isDir === undefined) return null;
    if (!last && !isDir) return 'blocked';
    if (last) return isDir ? 'dir' : 'file';
  }
  return null;
}
const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function planRestore(fsx, entries, sub = '') {
  let pre = '';
  if (sub) {
    if (!safe(sub) || sub.split('/').some((p) => p.toLowerCase() === VAULT_DIR)) return { ok: false, code: 'outside' };
    pre = sub + '/';
  }
  const lists = new Map();
  const hasVault = entries.some((e) => !e.dir && inVault(e.path));
  let otherVault = false;
  if (hasVault) {
    const theirs = entries.find((e) => e.path === LOG)?.bytes;
    const [log, snap] = [await fsx.read(pre + LOG), await fsx.read(pre + SNAP)];
    // only the very same history (an earlier restore of this backup, perhaps unfinished) is filled up; two are never mixed
    otherVault = !!(log || snap) && !(log && theirs && sameBytes(log, theirs));
  }
  const items = [];
  for (const entry of entries) {
    const path = pre + entry.path;
    let state;
    if (isLockPath(entry.dir ? entry.path + '/' : entry.path)) state = 'lock';
    else {
      const there = await at(fsx, path, lists);
      if (entry.dir) state = there === 'dir' ? 'same' : there ? 'blocked' : 'new';
      else if (there === 'file') { const have = await fsx.read(path); state = sameBytes(have || new Uint8Array(0), entry.bytes) ? 'same' : 'differs'; }
      else if (there) state = 'blocked';
      else state = otherVault && inVault(entry.path) ? 'vault' : 'new';
    }
    items.push({ path, entry, state });
  }
  const counts = { new: 0, same: 0, differs: 0, blocked: 0, vault: 0, lock: 0 };
  for (const i of items) if (!i.entry.dir) counts[i.state]++;
  return { ok: true, items, counts, otherVault };
}

export async function restore(fsx, entries, sub = '') {
  const plan = await planRestore(fsx, entries, sub);
  if (!plan.ok) return plan;
  // the history's index last: an interrupted restore never leaves a vault that names revisions not yet written
  const rank = (i) => (i.path.endsWith('/' + SNAP) || i.path === SNAP ? 2 : i.path.endsWith('/' + LOG) || i.path === LOG ? 1 : 0);
  const written = [], failed = [];
  for (const i of plan.items.filter((x) => x.state === 'new').sort((a, b) => rank(a) - rank(b))) {
    try {
      if (await at(fsx, i.path, new Map())) continue;   // it appeared since the list was made: left as it is
      if (i.entry.dir) { await fsx.mkdir?.(i.path); continue; }
      if (rank(i) && failed.length) { failed.push(i.path); continue; }
      await fsx.write(i.path, i.entry.bytes);
      written.push(i.path);
    } catch { failed.push(i.path); }
  }
  const files = plan.items.filter((i) => !i.entry.dir && i.state !== 'lock').length;
  return { ok: !failed.length, written, left: files - written.length - failed.length, failed };
}
