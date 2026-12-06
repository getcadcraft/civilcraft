/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cc-sitelink: the live link between a CivilCraft site and a BimCraft model (0.13 FX.720, lane site-link). Host-free: no DOM, no app imports.
 * Every object on the site has ONE owner app that authors its geometry; the other app holds it as a real object of its own, shows it and
 * schedules it, and may change a short list of parameters (ALLOWED) that go back as a CHANGE for the owner to apply and send again.
 * Same shape as lib/partlink (package, book, store, channel), for many objects at once. docs/0.13-fx/SITE-SPEC.md 2.4 says why.
 *
 *   makePackage({ link, rev, from, units, origin, crs, objects, now }) → package (JSON-safe; meshes as base64 Float64 / Uint32, never Float32)
 *   readPackage(raw) → package or throws SiteLinkError(code)           raw = text or an object, untrusted: bounded, cleaned
 *   objectHash(obj) → 16 hex (FNV-1a 64 of the canonical kind + data)  diff(book, pkg) → { added, changed, removed, same }
 *   makeChange({ link, id, baseHash, from, set, now }) → change        readChange(raw) → change or throws
 *   encodeMesh({ pos, idx }) / decodeMesh(data) → { pos: Float64Array, idx: Uint32Array }   (data = { pos, idx, n } as the ground and surfaces carry them)
 *   class SiteBook                                                    rows { id, kind, owner, hash, rev, local, state, pending, lost[] }
 *   memoryStore() · idbStore(indexedDB, name) · openChannel(BroadcastChannel, name)
 *   psetRows(link) · linkedRows(row) → rows for CadCraft_SiteLink (the site) and CadCraft_SiteLinked (each element)
 *   fnv64(text) → 16 hex · newLinkId() · isLinkId(s)
 *
 * Package units are 'm' or 'ft'. Lengths are relative to `origin` (the project coordinates of the package's 0,0,0), which stays the same for a link.
 */

export const FORMAT = 'cadcraft-site-link';
export const CHANGE_FORMAT = 'cadcraft-site-change';
export const VERSION = 1;
export const KINDS = ['ground', 'wall', 'road', 'kerb', 'lot', 'fence', 'bldg', 'site', 'region'];
export const OWNER_OF = { ground: 'civilcraft', wall: 'civilcraft', road: 'civilcraft', kerb: 'civilcraft', lot: 'civilcraft', fence: 'civilcraft', bldg: 'bimcraft', site: 'bimcraft', region: 'bimcraft' };
export const STATES = ['linked', 'changed-there', 'changed-here', 'conflict', 'removed-there'];
export const ALLOWED = { wall: ['thickness', 'topA', 'topB'], lot: ['boundary', 'angle', 'traffic', 'region', 'stallW', 'stallL', 'aisleW'] };
export const LIMITS = { bytes: 256 * 1024 * 1024, objects: 20000, stalls: 5000, ring: 4000, points: 2000000, text: 200, units: ['m', 'ft'] };
export const PSET = 'CadCraft_SiteLink', LINKED_PSET = 'CadCraft_SiteLinked';
export const QUERY = 'sitelink';
export const FILE_SUFFIX = '.ccsitelink.json';

export class SiteLinkError extends Error {
  constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; }
}
const fail = (code, vars) => { throw new SiteLinkError(code, vars); };
const text = (v, n = LIMITS.text) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------- ids
const LINK_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isLinkId = (s) => typeof s === 'string' && LINK_RE.test(s);
const ID_RE = /^(ground|site|(wall|road|kerb|lot|fence|bldg|region):[A-Za-z0-9_$.:-]{1,120})$/;
export const isObjectId = (s) => typeof s === 'string' && s.length <= 140 && ID_RE.test(s);
export function newLinkId(rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  return b64(rand(12)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------------------------------------------------------------- hash: FNV-1a 64 (two 32-bit halves; 0x100000001b3 = 2^40 + 0x1b3)
export function fnv64(s) {
  let hi = 0xcbf29ce4, lo = 0x84222325;
  const step = (byte) => {
    lo = (lo ^ byte) >>> 0;
    const a = (lo & 0xffff) * 0x1b3, b = (lo >>> 16) * 0x1b3 + (a >>> 16);
    const nlo = (((b & 0xffff) << 16) | (a & 0xffff)) >>> 0, carry = Math.floor(b / 65536);
    hi = (Math.imul(hi, 0x1b3) + carry + ((lo << 8) >>> 0)) >>> 0;
    lo = nlo;
  };
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 256) step(c); else { step(c & 255); step(c >> 8); } }
  return hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
}
/** Canonical JSON: keys sorted at every level, no spaces. */
export function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
export const objectHash = (obj) => fnv64(obj.kind + '|' + canon(obj.data));

// ---------------------------------------------------------------- base64 (typed arrays, 64-bit)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 3 * 8192) {
    let s = '';
    const end = Math.min(bytes.length, i + 3 * 8192);
    for (let j = i; j < end; j += 3) {
      const n = (bytes[j] << 16) | ((bytes[j + 1] || 0) << 8) | (bytes[j + 2] || 0);
      s += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (j + 1 < bytes.length ? B64[n >> 6 & 63] : '=') + (j + 2 < bytes.length ? B64[n & 63] : '=');
    }
    parts.push(s);
  }
  return parts.join('');
}
const REV = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) REV[B64.charCodeAt(i)] = i;
function unb64(s) {
  if (typeof s !== 'string' || s.length % 4) fail('sl.err.mesh');
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0, out = new Uint8Array(s.length / 4 * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const c0 = REV[s.charCodeAt(i)], c1 = REV[s.charCodeAt(i + 1)], c2 = s[i + 2] === '=' ? 0 : REV[s.charCodeAt(i + 2)], c3 = s[i + 3] === '=' ? 0 : REV[s.charCodeAt(i + 3)];
    if ((c0 | c1 | c2 | c3) < 0) fail('sl.err.mesh');
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (o < out.length) out[o++] = n >> 16 & 255;
    if (o < out.length) out[o++] = n >> 8 & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
/** { pos: base64 Float64 xyz…, idx: base64 Uint32 triples, n: points } from { pos: Float64Array | number[], idx }. */
export function encodeMesh({ pos, idx }) {
  const P = Float64Array.from(pos), I = Uint32Array.from(idx);
  return { pos: b64(new Uint8Array(P.buffer)), idx: b64(new Uint8Array(I.buffer)), n: P.length / 3 };
}
/** → { pos: Float64Array, idx: Uint32Array }; throws sl.err.mesh for a damaged or inconsistent one. */
export function decodeMesh(d, { maxPoints = LIMITS.points } = {}) {
  if (!d || typeof d !== 'object' || !Number.isInteger(d.n) || d.n < 0) fail('sl.err.mesh');
  if (d.n > maxPoints) fail('sl.err.toobig', { n: d.n, max: maxPoints });
  const pb = unb64(d.pos), ib = unb64(d.idx);
  if (pb.length !== d.n * 24 || ib.length % 12) fail('sl.err.mesh');
  const pos = new Float64Array(pb.buffer, pb.byteOffset, d.n * 3), idx = new Uint32Array(ib.buffer, ib.byteOffset, ib.length / 4);
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) fail('sl.err.mesh');
  for (let i = 0; i < idx.length; i++) if (idx[i] >= d.n) fail('sl.err.mesh');
  return { pos, idx };
}

// ---------------------------------------------------------------- cleaning each kind's data (untrusted)
const num = (v, d = 0) => (fin(v) ? v : d);
const pt2 = (p) => (Array.isArray(p) && fin(p[0]) && fin(p[1]) ? [p[0], p[1]] : null);
function ring(r, max = LIMITS.ring) {
  if (!Array.isArray(r) || r.length > max) fail('sl.err.ring', { max });
  const out = r.map(pt2);
  if (out.some((p) => !p)) fail('sl.err.ring', { max });
  return out;
}
const meshData = (d) => { decodeMesh(d); return { pos: d.pos, idx: d.idx, n: d.n }; };
const CLEAN = {
  ground: (d) => meshData(d),
  wall: (d) => ({ path: ring(d.path), outer: ring(d.outer), top: (Array.isArray(d.top) ? d.top : []).slice(0, LIMITS.ring).map((v) => num(v)), bottom: (Array.isArray(d.bottom) ? d.bottom : []).slice(0, LIMITS.ring).map((v) => num(v)),
    thickness: num(d.thickness), pad: text(d.pad, 64), edge: Number.isInteger(d.edge) ? d.edge : 0, length: num(d.length), maxH: num(d.maxH) }),
  road: (d) => ({ part: text(d.part, 40), side: text(d.side, 8), alignment: { id: text(d.alignment?.id, 64), name: text(d.alignment?.name) }, ...meshData(d), area: num(d.area), length: num(d.length) }),
  kerb: (d) => ({ side: text(d.side, 8), alignment: { id: text(d.alignment?.id, 64), name: text(d.alignment?.name) }, ...meshData(d), h: num(d.h), w: num(d.w), length: num(d.length) }),
  lot: (d) => {
    const stalls = Array.isArray(d.stalls) ? d.stalls : [];
    if (stalls.length > LIMITS.stalls) fail('sl.err.stalls', { max: LIMITS.stalls });
    const o = d.opts || {}, c = d.counts || {}, tb = d.table || {};
    return { boundary: ring(d.boundary), opts: { angle: num(o.angle), traffic: text(o.traffic, 20), region: text(o.region, 40), stallW: num(o.stallW), stallL: num(o.stallL), aisleW: num(o.aisleW) },
      stalls: stalls.map((s) => ({ c: ring(s.c, 4), k: ['s', 'a', 'v'].includes(s.k) ? s.k : 's' })), counts: { s: num(c.s), a: num(c.a), v: num(c.v), total: num(c.total) },
      table: { region: text(tb.region, 40), read: tb.read === true, source: text(tb.source) }, surface: d.surface ? meshData(d.surface) : null };
  },
  fence: (d) => JSON.parse(JSON.stringify(d && typeof d === 'object' ? d : {})),
  bldg: (d) => ({ ring: ring(d.ring), z: num(d.z), name: text(d.name) }),
  site: (d) => ({ ring: ring(d.ring) }),
  region: (d) => ({ ring: ring(d.ring), kind: text(d.kind, 30), depth: num(d.depth), name: text(d.name) }),
};

function cleanObject(o) {
  if (!o || typeof o !== 'object' || !KINDS.includes(o.kind) || !isObjectId(o.id) || o.id.split(':')[0] !== o.kind) fail('sl.err.object');
  return { id: o.id, kind: o.kind, owner: OWNER_OF[o.kind], name: text(o.name), data: CLEAN[o.kind](o.data && typeof o.data === 'object' ? o.data : {}) };
}
const cleanOrigin = (o) => (o && fin(o.x) && fin(o.y) && fin(o.z) ? { x: o.x, y: o.y, z: o.z } : fail('sl.err.origin'));
const cleanCrs = (c) => (c && typeof c === 'object' && (text(c.name) || text(c.code)) ? { name: text(c.name), code: text(c.code, 40) } : null);

// ---------------------------------------------------------------- the package
/** The owner's answers to changes it was sent: [{ id, ok, problems: [code] }] — a refusal comes back with the owner's problem codes. */
const cleanReplies = (r) => (Array.isArray(r) ? r.slice(0, 200).filter((x) => x && isObjectId(x.id)).map((x) => ({ id: x.id, ok: x.ok === true, problems: (Array.isArray(x.problems) ? x.problems : []).slice(0, 8).map((c) => text(c, 80)) })) : []);
/** objects: [{ id, kind, name, data }] (data as the kinds list in SITE-SPEC 2.4). The hash of each is worked out here. */
export function makePackage({ link, rev = 1, from, units, origin, crs = null, objects, replies = [], now = new Date().toISOString() }) {
  if (!isLinkId(link)) fail('sl.err.link');
  if (!['civilcraft', 'bimcraft'].includes(from)) fail('sl.err.from');
  if (!LIMITS.units.includes(units)) fail('sl.err.units');
  if (!Number.isInteger(rev) || rev < 0) fail('sl.err.rev');
  const list = (objects || []).map(cleanObject);
  if (list.length > LIMITS.objects) fail('sl.err.objects', { max: LIMITS.objects });
  const seen = new Set();
  for (const o of list) { if (seen.has(o.id)) fail('sl.err.dup', { id: o.id }); seen.add(o.id); }
  return { format: FORMAT, version: VERSION, link, rev, from, at: now, units, origin: cleanOrigin(origin), crs: cleanCrs(crs), objects: list.map((o) => ({ ...o, hash: objectHash(o) })), replies: cleanReplies(replies) };
}

/** A package from the store or a file (untrusted) → the package with every object cleaned and its hash worked out again (a wrong hash in the file is not believed). */
export function readPackage(raw) {
  let j = raw;
  if (typeof raw === 'string') {
    if (raw.length > LIMITS.bytes) fail('sl.err.toobig', { n: raw.length, max: LIMITS.bytes });
    try { j = JSON.parse(raw); } catch { fail('sl.err.format'); }
  }
  if (!j || typeof j !== 'object' || j.format !== FORMAT) fail('sl.err.format');
  if (!Number.isInteger(j.version) || j.version < 1 || j.version > VERSION) fail('sl.err.version', { v: j.version });
  if (!isLinkId(j.link)) fail('sl.err.link');
  if (!['civilcraft', 'bimcraft'].includes(j.from)) fail('sl.err.from');
  if (!LIMITS.units.includes(j.units)) fail('sl.err.units');
  if (!Array.isArray(j.objects)) fail('sl.err.objects', { max: LIMITS.objects });
  if (j.objects.length > LIMITS.objects) fail('sl.err.objects', { max: LIMITS.objects });
  const objects = [], seen = new Set();
  for (const o of j.objects) {
    const c = cleanObject(o);
    if (c.owner !== j.from) continue;   // a package carries only what its sender owns
    if (seen.has(c.id)) fail('sl.err.dup', { id: c.id });
    seen.add(c.id);
    objects.push({ ...c, hash: objectHash(c) });
  }
  return { link: j.link, rev: Number.isInteger(j.rev) && j.rev >= 0 ? j.rev : 0, from: j.from, at: text(j.at, 40), units: j.units, origin: cleanOrigin(j.origin), crs: cleanCrs(j.crs), objects, replies: cleanReplies(j.replies) };
}
/** The package as a text file (`<name>.ccsitelink.json`). */
export const packageText = (pkg) => JSON.stringify({ format: FORMAT, version: VERSION, ...pkg });
export const isSiteLinkFile = (file) => /\.ccsitelink\.json$/i.test(file?.name || '');

// ---------------------------------------------------------------- the change a non-owner sends back
export function makeChange({ link, id, baseHash = '', from, set, now = new Date().toISOString() }) {
  if (!isLinkId(link)) fail('sl.err.link');
  if (!isObjectId(id)) fail('sl.err.object');
  const kind = id.split(':')[0], allowed = ALLOWED[kind];
  if (!allowed) fail('sl.err.notallowed', { kind });
  if (!['civilcraft', 'bimcraft'].includes(from)) fail('sl.err.from');
  const clean = {};
  for (const [k, v] of Object.entries(set || {})) {
    if (!allowed.includes(k)) fail('sl.err.notallowed', { kind, field: k });
    clean[k] = k === 'boundary' ? ring(v) : typeof v === 'string' ? text(v, 40) : fin(v) ? v : fail('sl.err.value', { field: k });
  }
  if (!Object.keys(clean).length) fail('sl.err.empty');
  return { format: CHANGE_FORMAT, version: VERSION, link, id, baseHash: text(baseHash, 32), from, at: now, set: clean };
}
export function readChange(raw) {
  let j = raw;
  if (typeof raw === 'string') { try { j = JSON.parse(raw); } catch { fail('sl.err.format'); } }
  if (!j || j.format !== CHANGE_FORMAT) fail('sl.err.format');
  if (!Number.isInteger(j.version) || j.version < 1 || j.version > VERSION) fail('sl.err.version', { v: j.version });
  return makeChange({ link: j.link, id: j.id, baseHash: j.baseHash, from: j.from, set: j.set, now: text(j.at, 40) });
}

// ---------------------------------------------------------------- the state of each linked object
/** Compare a package with what a book holds: by id, hash against hash. `removed` = rows the sender owns that its package no longer has. */
export function diff(book, pkg) {
  const added = [], changed = [], same = [], removed = [], have = new Set();
  for (const o of pkg.objects) {
    have.add(o.id);
    const r = book.get(o.id);
    if (!r) added.push(o); else if (r.hash === o.hash && r.state !== 'removed-there') same.push(o); else changed.push(o);
  }
  for (const r of book.list()) if (r.owner === pkg.from && !have.has(r.id)) removed.push(r);
  return { added, changed, removed, same };
}

/**
 * linked → changed-there (a package arrived that differs: the person sees the bar) → linked again once applied.
 * linked → changed-here (this side sent a change request) → linked when the owner's next package carries it, or conflict when the owner refused.
 * Both sides changed one object: the owner's version wins (the package), and what this side changed is kept in `lost` with a Restore.
 */
export class SiteBook {
  constructor(rows = [], meta = {}) { this.map = new Map(); for (const r of rows) this.map.set(r.id, { lost: [], pending: null, ...r }); this.meta = { link: '', rev: 0, auto: false, ...meta }; }
  get(id) { return this.map.get(id) || null; }
  list() { return [...this.map.values()]; }
  count(state) { return this.list().filter((r) => r.state === state).length; }
  /** A package arrived (not yet applied). → { added, changed, removed } counts, and the rows are marked. A package older than the one taken is ignored (null). */
  receive(pkg) {
    if (this.meta.link && pkg.link !== this.meta.link) fail('sl.err.otherlink');
    if (pkg.rev && pkg.rev <= (this.meta.rev || 0) && this.list().every((r) => r.owner !== pkg.from || r.state === 'linked')) return null;
    for (const rp of pkg.replies || []) {   // the owner's answers: taken (the package carries the result, nothing is lost) or refused
      const r = this.map.get(rp.id);
      if (!r || r.state !== 'changed-here') continue;
      if (r.pending?.change?.at && pkg.at && pkg.at < r.pending.change.at) continue;   // an answer to an older change (a package read again after a reopen)
      if (rp.ok) { r.state = 'linked'; r.pending = null; } else this.refused(rp.id, rp.problems[0] || 'refused');
    }
    const d = diff(this, pkg);
    for (const o of d.added) this.map.set(o.id, { id: o.id, kind: o.kind, owner: o.owner, hash: '', rev: 0, local: null, state: 'changed-there', pending: { hash: o.hash, rev: pkg.rev, kind: 'add' }, lost: [] });
    for (const o of d.changed) {
      const r = this.map.get(o.id);
      if (r.state === 'changed-here' && r.pending?.change) r.lost = [...(r.lost || []), r.pending.change];   // both changed: the owner's wins
      r.state = 'changed-there'; r.pending = { hash: o.hash, rev: pkg.rev, kind: 'change' };
    }
    for (const r of d.removed) { r.state = 'removed-there'; r.pending = { hash: '', rev: pkg.rev, kind: 'remove' }; }
    this.meta.pendingRev = pkg.rev;
    return { added: d.added.length, changed: d.changed.length, removed: d.removed.length, same: d.same.length };
  }
  /** The package was applied: every row it touched is linked at the new hash; `local` maps object id → the element that holds it. */
  applied(pkg, local = new Map()) {
    for (const o of pkg.objects) {
      const r = this.map.get(o.id);
      if (!r) continue;
      r.hash = o.hash; r.rev = pkg.rev; r.state = 'linked'; r.pending = null;
      if (local.has(o.id)) r.local = local.get(o.id);
    }
    for (const r of this.list()) if (r.state === 'removed-there') this.map.delete(r.id);
    this.meta.rev = Math.max(this.meta.rev || 0, pkg.rev || 0); this.meta.link ||= pkg.link; delete this.meta.pendingRev;
  }
  /** This side asked the owner to change `id` (a makeChange result). */
  changedHere(change) {
    const r = this.map.get(change.id);
    if (!r) return null;
    r.state = 'changed-here'; r.pending = { hash: r.hash, rev: r.rev, kind: 'change-request', change };
    return r;
  }
  /** The owner refused a change (`problem` = its code). */
  refused(id, problem) { const r = this.map.get(id); if (!r) return null; r.state = 'conflict'; r.pending = { ...(r.pending || {}), problem: text(problem, 80) }; return r; }
  /** Restore a lost change: it becomes the pending change again (the caller sends it). */
  restore(id, i = 0) {
    const r = this.map.get(id);
    if (!r || !r.lost?.[i]) return null;
    const [change] = r.lost.splice(i, 1);
    return change;
  }
  summary() { return { added: this.list().filter((r) => r.state === 'changed-there' && r.pending?.kind === 'add').length, changed: this.list().filter((r) => r.state === 'changed-there' && r.pending?.kind === 'change').length, removed: this.count('removed-there') }; }
  toJSON() { return this.list(); }
}

// ---------------------------------------------------------------- what the IFC keeps of a link
export function psetRows({ link, rev = 0, from = '', auto = false }) { return [['Link', link], ['Rev', rev], ['From', from], ['Auto', auto ? 'true' : 'false']]; }
export function linkedRows({ link, id, hash, owner, rev = 0 }) { return [['Link', link], ['ObjectId', id], ['Hash', hash], ['Owner', owner], ['Rev', rev]]; }

// ---------------------------------------------------------------- where it waits between the two pages
/** kinds: 'package' (link → newest package), 'change' (link → [changes waiting]), 'book' (name → { rows, meta }). Values are plain JSON. */
export function memoryStore() {
  const m = { package: new Map(), change: new Map(), book: new Map() };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  return {
    async put(kind, key, value) { m[kind].set(key, clone(value)); },
    async get(kind, key) { return m[kind].has(key) ? clone(m[kind].get(key)) : null; },
    async delete(kind, key) { m[kind].delete(key); },
    async keys(kind) { return [...m[kind].keys()]; },
  };
}
/** The same in IndexedDB (both apps are pages of one origin). `idb` = the indexedDB factory; opened when first used. */
export function idbStore(idb, name = 'cadcraft-site-link') {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const rq = idb.open(name, 1);
    rq.onupgradeneeded = () => { for (const k of ['package', 'change', 'book']) rq.result.createObjectStore(k); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => { dbp = null; rej(new SiteLinkError('sl.err.storage')); };
  }));
  const run = async (kind, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const tx = db.transaction(kind, mode), st = tx.objectStore(kind), rq = fn(st);
      tx.oncomplete = () => res(rq ? rq.result : undefined);
      tx.onerror = tx.onabort = () => rej(new SiteLinkError('sl.err.storage'));
    });
  };
  return {
    put: (kind, key, value) => run(kind, 'readwrite', (s) => s.put(value, key)),
    get: async (kind, key) => (await run(kind, 'readonly', (s) => s.get(key))) ?? null,
    delete: (kind, key) => run(kind, 'readwrite', (s) => s.delete(key)),
    keys: async (kind) => (await run(kind, 'readonly', (s) => s.getAllKeys())) || [],
  };
}
/** A tab-to-tab notice (BroadcastChannel): { type: 'package' | 'change', link, rev, from }. A page without BroadcastChannel gets a quiet one (receivers also look when they open and on focus). */
export function openChannel(BC = globalThis.BroadcastChannel, name = 'cadcraft-site-link') {
  if (!BC) return { post() {}, on() {}, close() {} };
  const ch = new BC(name);
  return { post: (msg) => ch.postMessage(msg), on: (fn) => { ch.onmessage = (e) => fn(e.data); }, close: () => ch.close() };
}
/** Each side keeps its own newest package in the store: the key says whose. */
export const packageKey = (link, from) => link + ':' + from;
/** Put a package (and its notice) where the other page finds it. */
export async function publish(store, channel, pkg) {
  await store.put('package', packageKey(pkg.link, pkg.from), pkg);
  channel.post({ type: 'package', link: pkg.link, rev: pkg.rev, from: pkg.from });
}
/** Queue a change for the owner (changes wait as a list per link, oldest first) and tell it. */
export async function sendChange(store, channel, change) {
  const had = (await store.get('change', change.link)) || [];
  await store.put('change', change.link, [...had.filter((c) => c.id !== change.id), change]);
  channel.post({ type: 'change', link: change.link, from: change.from });
}
/** Take every change waiting for a link (they leave the store). → [change] cleaned; a damaged one is dropped. */
export async function takeChanges(store, link) {
  const raw = (await store.get('change', link)) || [];
  await store.delete('change', link);
  const out = [];
  for (const c of raw) { try { out.push(readChange(c)); } catch { /* dropped */ } }
  return out;
}
