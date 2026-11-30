/* SPDX-License-Identifier: Apache-2.0 */
/**
 * audit.js — a change history that shows when it was edited, and baselines (0.12 EC.22). DOM-free, synchronous, no imports.
 *
 *   entry    { n, at (ISO time), who, what, detail, prev (the hash of the entry before, 64 zeros for the first), hash }
 *            hash = SHA-256( prev + '\n' + canonical({ n, at, who, what, detail }) )      — a hash chain: change, remove or reorder any
 *            entry and every later hash stops matching (verifyHistory names the first entry that does not).
 *   baseline { id, name, at, who, n (the history entry that recorded it), digest (SHA-256 of the canonical content), items: { key: digest } }
 *            `items` holds one digest per named thing, so two baselines (or a baseline and today) can be compared without keeping copies.
 *
 * What the chain proves: that the list is in one piece as it was written. It does NOT prove who wrote an entry or when: the name and the time
 * are what the program was told, and somebody who rewrites the whole list and recomputes every hash leaves a valid chain. A baseline's digest
 * written down elsewhere (a signed report, a printed page) is what ties the history to a moment.
 *
 * SHA-256 is written out here from FIPS 180-4 (the constants are the first 32 bits of the fractional parts of the cube roots of the first 64
 * primes, computed below rather than typed) and checked in bin/test-safety.mjs against the FIPS 180-4 / NIST example digests.
 */

// ---- SHA-256 (FIPS 180-4 § 4.1.2, § 4.2.2, § 5.1.1, § 6.2) ----
const K = (() => {
  const out = [], primes = [];
  for (let c = 2; primes.length < 64; c++) if (primes.every((p) => c % p)) primes.push(c);
  for (const p of primes) { const r = Math.cbrt(p); out.push(Math.floor((r - Math.floor(r)) * 4294967296) >>> 0); }
  return out;
})();
const H0 = (() => { const out = [], primes = [2, 3, 5, 7, 11, 13, 17, 19]; for (const p of primes) { const r = Math.sqrt(p); out.push(Math.floor((r - Math.floor(r)) * 4294967296) >>> 0); } return out; })();
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** UTF-8 bytes of a string (lone surrogates become U+FFFD, as TextEncoder does). */
export function utf8(str) {
  const s = String(str), out = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00); }
    else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
/** SHA-256 of a string (as UTF-8) or of an array of bytes → 64 lower-case hex digits. */
export function sha256(input) {
  const bytes = typeof input === 'string' ? utf8(input) : Array.from(input), bits = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bits / 4294967296), lo = bits >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const h = H0.slice(), w = new Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = ((bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) | (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3]) >>> 0;
    for (let i = 16; i < 64; i++) { const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0; h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** One text for one value whatever the key order: object keys sorted, no spaces, undefined and functions left out, non-finite numbers as null. */
export function canonical(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
  if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => canonical(x)).join(',') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function').sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return 'null';
}
export const digest = (v) => sha256(canonical(v));

// ---- the history ----
export const ZERO = '0'.repeat(64);
export const HISTORY_LIMITS = { entries: 100000, who: 120, what: 80, detail: 600 };
const BAD = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f\\u202a-\\u202e\\u2066-\\u2069]', 'g');
const txt = (v, n) => String(v ?? '').replace(BAD, '').slice(0, n);
const body = (e) => ({ n: e.n, at: e.at, who: e.who, what: e.what, detail: e.detail });
export const entryHash = (prev, e) => sha256(prev + '\n' + canonical(body(e)));

/**
 * Append one entry to a history (an array, changed in place) and return it. `who` is the signed-in person's name or a typed one; an empty
 * name is recorded as empty, never invented. `at` defaults to now.
 */
export function appendEntry(history, { who = '', what = '', detail = '', at = null } = {}) {
  if (history.length >= HISTORY_LIMITS.entries) return null;
  const prev = history.length ? history[history.length - 1].hash : ZERO;
  const t = Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at)).toISOString() : new Date().toISOString();
  const e = { n: history.length + 1, at: t, who: txt(who, HISTORY_LIMITS.who).trim(), what: txt(what, HISTORY_LIMITS.what), detail: txt(detail, HISTORY_LIMITS.detail), prev };
  e.hash = entryHash(prev, e);
  history.push(e); return e;
}

/**
 * Check the chain. → { ok, entries, firstBad (1-based entry number, or null), reason: 'hash' | 'prev' | 'number' | 'shape' | null, head (the last hash) }
 * 'hash': the entry's content no longer gives its hash (it was edited). 'prev': it does not follow the one before (one was removed, added or
 * moved). 'number': the numbering has a hole.
 */
export function verifyHistory(history) {
  if (!Array.isArray(history)) return { ok: false, entries: 0, firstBad: 1, reason: 'shape', head: ZERO };
  let prev = ZERO;
  for (let i = 0; i < history.length; i++) {
    const e = history[i], bad = (reason) => ({ ok: false, entries: history.length, firstBad: i + 1, reason, head: prev });
    if (!e || typeof e !== 'object' || typeof e.hash !== 'string') return bad('shape');
    if (e.n !== i + 1) return bad('number');
    if (e.prev !== prev) return bad('prev');
    if (entryHash(prev, e) !== e.hash) return bad('hash');
    prev = e.hash;
  }
  return { ok: true, entries: history.length, firstBad: null, reason: null, head: prev };
}

/** A history read from a file: kept exactly as it is (cleaning it would hide an edit), bounded, with anything that is not an entry dropped. */
export function readHistory(raw) {
  const out = [];
  for (const e of Array.isArray(raw) ? raw.slice(0, HISTORY_LIMITS.entries) : []) {
    if (!e || typeof e !== 'object') continue;
    out.push({ n: Number.isFinite(e.n) ? e.n : 0, at: String(e.at ?? '').slice(0, 40), who: String(e.who ?? '').slice(0, HISTORY_LIMITS.who), what: String(e.what ?? '').slice(0, HISTORY_LIMITS.what), detail: String(e.detail ?? '').slice(0, HISTORY_LIMITS.detail), prev: String(e.prev ?? '').slice(0, 64), hash: String(e.hash ?? '').slice(0, 64) });
  }
  return out;
}

// ---- baselines ----
/**
 * A baseline of `items` ({ key: any JSON value }: one entry per requirement, FMEA row, tree … whatever the caller names).
 * → { id, name, at, who, n, digest, items: { key: digest } }; the caller appends the history entry and passes its number as n.
 */
export function makeBaseline(items, { id, name = '', who = '', at = null, n = 0 } = {}) {
  const per = {}; for (const k of Object.keys(items).sort()) per[k] = digest(items[k]);
  const t = Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at)).toISOString() : new Date().toISOString();
  return { id: txt(id, 64), name: txt(name, 120), at: t, who: txt(who, HISTORY_LIMITS.who).trim(), n, digest: digest(per), items: per };
}
/** What differs between two { key: digest } maps (a baseline's `items` and another's, or today's). → { added[], removed[], changed[], same } */
export function compareBaselines(a, b) {
  const A = a || {}, B = b || {}, added = [], removed = [], changed = []; let same = 0;
  for (const k of Object.keys(B)) { if (!(k in A)) added.push(k); else if (A[k] !== B[k]) changed.push(k); else same++; }
  for (const k of Object.keys(A)) if (!(k in B)) removed.push(k);
  return { added: added.sort(), removed: removed.sort(), changed: changed.sort(), same };
}
/** A baseline read from a file is trusted only as far as its own digest: → true when `digest` still matches its `items`. */
export const baselineIntact = (b) => !!b && typeof b === 'object' && b.items && typeof b.items === 'object' && digest(b.items) === b.digest;
