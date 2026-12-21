/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — DOM-free library: its literals are file data and errors for developers; every word a person reads comes from the app (t()), e.g. bomCsv's labels. */
/**
 * vault.js — cc-vault, a project document manager on any folder (0.8 SU.1058 with LC.8's asks, session `sx-vault`;
 * plan docs/0.8-PART2.md § SU.1058). DOM-free; works on a VaultFs (vault-fs.js), so Node tests, Studio and the browser run
 * the same code. No server: a shared or synced folder is enough (cloud mode with server-side locks is a later step).
 * Canonical here (lib/vault); CadCraft's copy is written by `node tools/vault/sync.mjs`.
 *
 * Archive (MW.733) puts a file away: `archived` is set, the state and every file on disk stay as they are. An archived file takes
 * no change but `unarchive`. A build older than this one reports the two events as `bad_event` and shows the file as not archived.
 *
 * Proposals (MW.1186): a person who cannot check a file out sends changes to it. The drawing as sent is kept at
 * `.ccvault/proposals/<file id>/<n>.<ext>` and the log gets `proposal` and, when the holder has answered, `proposal_closed`
 * (the counts of changed objects accepted and declined, a note). A build older than this one reports the two events as `bad_event`
 * and goes on; it shows no proposals.
 *
 * On disk, inside the project folder:
 *   .ccvault/vault.json         { format 'cc-vault-1', name, created, seq, logSize, settings, files: { <id>: FileRec } }
 *                               a snapshot: rebuilt from the log whenever the log is ahead of it (or it is missing/broken)
 *   .ccvault/log.jsonl          append-only, one event per line: { v: 1, seq, at (ISO), by, machine, type, id?, … } — the truth
 *   .ccvault/locks/<id>.json    a check-out: { user, machine, at, note } made with an exclusive create; gone on check-in
 *   .ccvault/locks/_mutex.json  held for the few milliseconds a change takes (exclusive create; broken after 30 s, logged)
 *   .ccvault/revs/<id>/<sha256> the bytes of every revision, named by their SHA-256 (the same bytes are kept once)
 *   .ccvault/proposals/<id>/<n>.<ext> a proposal's drawing, as sent (n counts up per file)
 *
 * FileRec = { id, path, kind, number?, state: 'wip'|'review'|'released'|'obsolete', rev ('A.1' … 'A', see vault-rev.js),
 *             next? (the letter a new revision is heading to, while it has no check-in yet), sha, size, created, updated,
 *             approver?, archived?: { by, at, reason },
 *             proposals?: [{ n, by, at, base: { rev, sha }, note, sha, size, ext, state: 'open'|'closed', accepted?, declined?, answer?: { by, at, note } }], uses: [Link] (vault-links.js), revs: [{ rev, sha, size, at, by, note, approver?, released? }],
 *             lock: { user, machine, at, note } | null   (a mirror of the lock file; the lock file decides) }
 *
 * States and rules:
 *   wip ──submit──▶ review ──approve (an approver's name)──▶ released ──obsolete──▶ obsolete
 *    ▲               │reject                                   │check out with newRevision
 *    └───────────────┘◀──────────────────────────────────────────┘   (A → B.1 on the first check-in; undo goes back to A)
 *   Only a wip file is checked out; only the lock holder (same user and machine) checks in, undoes or restores; released and
 *   in-review files are read-only; submit needs a check-in since the last release and no lock; a lock can be broken by an
 *   admin (anyone when settings.admins is empty) with a reason, which goes in the log.
 *
 *   await initVault(fs, { name, settings }, ctx) → { ok, vault } | { ok: false, code: 'exists' }
 *   await openVault(fs, ctx) → Vault | null (no vault in that folder)
 *   ctx = { user, machine, now = Date.now, randomBytes(n), sleep(ms), mutexWaitMs = 8000, mutexStaleMs = 30000, indexer }
 *
 *   Vault: state() · files() (with the live lock and `stale`) · file(id) · byPath(path) · scan() (untracked / missing / modified)
 *          add(path, { kind, note, uses, number }) · checkOut(id, { note, newRevision }) · checkIn(id, { note, uses, keep })
 *          undoCheckOut(id, { revert }) · submit(id, { note }) · reject(id, { reason }) · approve(id, { approver, note })
 *          obsolete(id, { reason }) · archive(id, { reason }) · unarchive(id) · rename(id, newPath) · breakLock(id, { reason }) · restore(id, rev) · setSettings(patch)
 *          copyTo(otherFs, [{ id } | { path }], { sub, withUses, from, onProgress }) → { ok, inVault, folder, copied, skipped, failed }
 *          folders() → every folder a file may be moved into · moveFiles([{ id } | { path }], folder, { onProgress }) → { ok, folder, moved, skipped, left, broken }
 *   A file that changes place (rename, moveFiles) keeps its id, so its history, lock and revision copies stay with it. The copy is
 *   written and read back before the original is removed; any error leaves the original. The `rename` event's `relink` makes
 *   the links recorded on other files follow.
 *          propose(id, bytes, { note, ext, base }) · proposals(id) · proposalBytes(id, n) · closeProposal(id, n, { accepted, declined, note }) (MW.1186)
 *          revBytes(id, rev) · history(id) · events() · verify() → [problems]
 *   Every change returns { ok: true, … } or { ok: false, code, … } (codes: no_user, not_found, exists, missing_file, outside,
 *   locked, not_locked, not_holder, released, in_review, obsolete, state, checked_out, nothing_to_submit, no_approver,
 *   not_approver, approver_is_author, no_reason, not_admin, no_rev, busy, archived, not_archived, copy_failed, bad_folder, same_folder, bad_proposal, too_big, too_many, no_proposal, proposal_closed).
 *
 *   replay(text) → { state, problems }   the log alone → the vault's files (what vault.json must equal)
 */
import { VAULT_DIR, cleanRel, toU8 } from './vault-fs.js';
import { firstWip, nextWip, released, isWip, parseRev, letterAt, indexOf } from './vault-rev.js';
import { indexLinks, resolveRef, linkTarget } from './vault-links.js';

export const FORMAT = 'cc-vault-1';
export const STATES = ['wip', 'review', 'released', 'obsolete'];
export const PATHS = {
  json: VAULT_DIR + '/vault.json', log: VAULT_DIR + '/log.jsonl', locks: VAULT_DIR + '/locks',
  mutex: VAULT_DIR + '/locks/_mutex.json', revs: VAULT_DIR + '/revs', proposals: VAULT_DIR + '/proposals',
};
export const MAX_OPEN_PROPOSALS = 20;           // MW.1186: open proposals on one file
export const MAX_REVISION_BYTES = 256 * 1024 * 1024;   // one revision's bytes, and so one proposal's (the vault had no limit before; this is the one limit now)
export const DEFAULT_SETTINGS = { revSkip: '', approvers: [], admins: [], approverNotAuthor: false, staleLockDays: 14 };
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
const dec = (b) => new TextDecoder().decode(b);
const lockPath = (id) => PATHS.locks + '/' + id + '.json';
const blobPath = (id, sha) => PATHS.revs + '/' + id + '/' + sha;
const proposalPath = (id, n, ext) => PATHS.proposals + '/' + id + '/' + n + '.' + ext;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const fail = (code, extra = {}) => ({ ok: false, code, ...extra });
const ID_RE = /^f[a-z2-7]{12}$/;
const SHA_RE = /^[0-9a-f]{64}$/;

export async function sha256Hex(bytes) {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error('vault: SHA-256 is not available here (crypto.subtle)');
  return [...new Uint8Array(await s.digest('SHA-256', toU8(bytes)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The kind of a file from its name (what the panel shows and the link indexer reads). */
export function kindOf(path) {
  const n = String(path).toLowerCase();
  if (n.endsWith('.partcraft-asm.json')) return 'assembly';
  if (n.endsWith('.partcraft.json')) return 'part';
  const ext = n.slice(n.lastIndexOf('.') + 1);
  return { dwg: 'dwg', dxf: 'dxf', pdf: 'pdf', ifc: 'ifc', ifczip: 'ifc', ifcjson: 'ifc', step: 'step', stp: 'step', stl: 'mesh', obj: 'mesh', '3mf': 'mesh',
    png: 'image', jpg: 'image', jpeg: 'image', csv: 'table', xlsx: 'table', txt: 'text', md: 'text', docx: 'document' }[ext] || 'other';
}

/**
 * A destination folder as typed → its clean project-relative form ('' = the top of the project), or null when a folder of that
 * name cannot be used: the vault's own and other dot folders (scan() does not look in them), characters Windows or a browser
 * refuses, or deeper than scan() looks.
 */
export function cleanFolder(name) {
  const s = String(name ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!s) return '';
  const parts = s.split('/').map((p) => p.trim());
  if (parts.length > 8 || parts.some((p) => !p || p.length > 120 || p.startsWith('.') || p.startsWith('~$') || /[<>:"|?*\u0000-\u001f]/.test(p) || /[. ]$/.test(p))) return null;
  return parts.join('/');
}
const parentOf = (path) => path.split('/').slice(0, -1).join('/');
const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
const sameBytes = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/** A settings object with every key, each value checked (vault.json is untrusted). */
export function cleanSettings(raw = {}) {
  const s = { ...DEFAULT_SETTINGS };
  const names = (v) => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 200) : []);
  if (typeof raw.revSkip === 'string') s.revSkip = raw.revSkip.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 20);
  try { letterAt(1, s.revSkip); } catch { s.revSkip = ''; }
  s.approvers = names(raw.approvers);
  s.admins = names(raw.admins);
  s.approverNotAuthor = raw.approverNotAuthor === true;
  if (Number.isFinite(raw.staleLockDays) && raw.staleLockDays > 0 && raw.staleLockDays <= 3650) s.staleLockDays = raw.staleLockDays;
  return s;
}

// ---------------------------------------------------------------------------- the reducer (live changes and replay share it)

const READS = 4;   // the events this reducer knows: 2 = archive / unarchive, 3 = rename with relink, 4 = proposal / proposal_closed (an older snapshot is rebuilt from the log)

function emptyState() { return { format: FORMAT, reads: READS, name: '', created: null, seq: 0, settings: { ...DEFAULT_SETTINGS }, files: {} }; }

/** Apply one event to the state (in place). Throws on an event that cannot apply (replay reports it). */
export function applyEvent(st, ev) {
  const f = ev.id ? st.files[ev.id] : null;
  const need = () => { if (!f) throw new Error('event ' + ev.seq + ': no file ' + ev.id); return f; };
  switch (ev.type) {
    case 'init': st.name = String(ev.name || ''); st.created = ev.at; st.settings = cleanSettings(ev.settings || {}); break;
    case 'settings': st.settings = cleanSettings({ ...st.settings, ...(ev.settings || {}) }); break;
    case 'add':
      if (f) throw new Error('event ' + ev.seq + ': ' + ev.id + ' added twice');
      st.files[ev.id] = { id: ev.id, path: ev.path, kind: ev.kind, ...(ev.number ? { number: ev.number } : {}), state: 'wip', rev: ev.rev,
        sha: ev.sha, size: ev.size, created: ev.at, updated: ev.at, uses: ev.uses || [],
        revs: [{ rev: ev.rev, sha: ev.sha, size: ev.size, at: ev.at, by: ev.by, note: ev.note || '' }], lock: null };
      break;   // ev.from (a file copied from another project, see copyTo) is read from the log by the History list only
    case 'checkout': need().lock = { user: ev.by, machine: ev.machine, at: ev.at, note: ev.note || '' }; if (ev.next) { f.next = ev.next; f.state = 'wip'; } break;
    case 'checkin':
      need();
      if (!ev.same) {
        f.rev = ev.rev; f.sha = ev.sha; f.size = ev.size;
        f.revs.push({ rev: ev.rev, sha: ev.sha, size: ev.size, at: ev.at, by: ev.by, note: ev.note || '' });
        delete f.next;
      }
      if (ev.uses) f.uses = ev.uses;
      if (ev.number !== undefined) { if (ev.number) f.number = ev.number; else delete f.number; }
      if (!ev.keep) f.lock = null;
      break;
    case 'undo-checkout': case 'lock-broken':
      need().lock = null;
      if (f.next) { delete f.next; f.state = 'released'; }
      break;
    case 'submit': need().state = 'review'; break;
    case 'reject': need().state = 'wip'; break;
    case 'approve': {
      need();
      const rel = released(f.rev);
      f.rev = rel; f.state = 'released'; f.approver = ev.approver;
      f.revs.push({ rev: rel, sha: f.sha, size: f.size, at: ev.at, by: ev.by, note: ev.note || '', approver: ev.approver, released: true });
      break;
    }
    case 'obsolete': need().state = 'obsolete'; break;
    case 'archive': need().archived = { by: ev.by, at: ev.at, reason: String(ev.reason || '') }; break;
    case 'unarchive': delete need().archived; break;
    case 'rename': {
      need().path = ev.to;
      if (ev.relink) {   // the links recorded on other files follow it
        const hit = (l) => l && l.kind !== 'part' && l.path && same(l.path, ev.from);
        for (const x of Object.values(st.files)) if (x.uses?.some(hit)) x.uses = x.uses.map((l) => (hit(l) ? { ...l, path: ev.to } : l));
      }
      break;
    }
    case 'proposal': {
      need();
      (f.proposals ||= []).push({ n: ev.n, by: ev.by, at: ev.at, base: ev.base || {}, note: ev.note || '', sha: ev.sha, size: ev.size, ext: ev.ext, state: 'open' });
      break;
    }
    case 'proposal_closed': {
      const p = need() && (f.proposals || []).find((x) => x.n === ev.n);
      if (!p) throw new Error('event ' + ev.seq + ': no proposal ' + ev.n + ' on ' + ev.id);
      p.state = 'closed'; p.accepted = ev.accepted | 0; p.declined = ev.declined | 0; p.answer = { by: ev.by, at: ev.at, note: ev.note || '' };
      break;
    }
    case 'restore': need(); break;
    case 'mutex-broken': break;
    default: throw new Error('event ' + ev.seq + ': unknown type ' + ev.type);
  }
  if (f && st.files[ev.id]) st.files[ev.id].updated = ev.at;
  st.seq = ev.seq;
  return st;
}

/** The log's text → the state it describes, and what was wrong with it (a torn last line is skipped and reported). */
export function replay(text) {
  const st = emptyState(), problems = [];
  const lines = String(text || '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  lines.forEach((line, i) => {
    let ev;
    try { ev = JSON.parse(line); } catch { problems.push({ code: i === lines.length - 1 ? 'torn_tail' : 'bad_line', line: i + 1 }); return; }
    if (!ev || ev.v !== 1 || !Number.isInteger(ev.seq)) { problems.push({ code: 'bad_event', line: i + 1 }); return; }
    if (ev.seq !== st.seq + 1) problems.push({ code: 'seq_gap', line: i + 1, expected: st.seq + 1, got: ev.seq });
    try { applyEvent(st, ev); } catch (e) { problems.push({ code: 'bad_event', line: i + 1, detail: e.message }); }
  });
  return { state: st, problems };
}

/** vault.json as read from disk → a checked state, or null when it is not a vault file. */
function readSnapshot(bytes) {
  if (!bytes) return null;
  let j;
  try { j = JSON.parse(dec(bytes)); } catch { return null; }
  if (!j || j.format !== FORMAT || !j.files || typeof j.files !== 'object' || !Number.isInteger(j.seq)) return null;
  for (const [id, f] of Object.entries(j.files)) {
    if (!ID_RE.test(id) || !f || f.id !== id || typeof f.path !== 'string' || !STATES.includes(f.state) || !parseRev(f.rev) || !SHA_RE.test(f.sha) || !Array.isArray(f.revs)) return null;
    const a = f.archived;
    if (a !== undefined && !(a && typeof a === 'object' && typeof a.by === 'string' && typeof a.reason === 'string')) return null;
  }
  j.settings = cleanSettings(j.settings || {});
  return j;
}

// ---------------------------------------------------------------------------- open / init

function defaults(ctx = {}) {
  const rb = ctx.randomBytes || ((n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
  return {
    user: String(ctx.user ?? '').trim().slice(0, 80), machine: String(ctx.machine ?? '').trim().slice(0, 80) || 'this computer',
    now: ctx.now || (() => Date.now()), randomBytes: rb, sleep: ctx.sleep || ((ms) => new Promise((r) => setTimeout(r, ms))),
    mutexWaitMs: ctx.mutexWaitMs ?? 8000, mutexStaleMs: ctx.mutexStaleMs ?? 30000, indexer: ctx.indexer || indexLinks,
  };
}

export async function initVault(fsx, { name = '', settings = {} } = {}, ctx = {}) {
  const v = new Vault(fsx, ctx);
  if (!v.ctx.user) return fail('no_user');
  if ((await fsx.read(PATHS.json)) || (await fsx.read(PATHS.log))) return fail('exists');
  const r = await v.mutate(async (st, emit) => {
    if (st.seq) return fail('exists');
    emit({ type: 'init', name: String(name).trim().slice(0, 120), settings: cleanSettings(settings) });
    return { ok: true };
  });
  return r.ok ? { ok: true, vault: v } : r;
}

export async function openVault(fsx, ctx = {}) {
  if (!(await fsx.read(PATHS.json)) && !(await fsx.read(PATHS.log))) return null;
  return new Vault(fsx, ctx);
}

// ---------------------------------------------------------------------------- Vault

export class Vault {
  constructor(fsx, ctx = {}) { this.fs = fsx; this.ctx = defaults(ctx); }

  newId() { const a = 'abcdefghijklmnopqrstuvwxyz234567'; return 'f' + [...this.ctx.randomBytes(12)].map((b) => a[b & 31]).join(''); }
  iso() { return new Date(this.ctx.now()).toISOString(); }

  /** The state as it is on disk now: vault.json, or the log replayed when the log is ahead of it. */
  async state() { return (await this.load()).st; }
  async load() {
    const snap = readSnapshot(await this.fs.read(PATHS.json));
    let logSize = null;
    if (this.fs.stat) logSize = (await this.fs.stat(PATHS.log))?.size ?? 0;
    const current = snap && snap.reads >= READS;
    if (current && logSize !== null && snap.logSize === logSize) return { st: snap, logSize, rebuilt: false };
    const logBytes = (await this.fs.read(PATHS.log)) || new Uint8Array(0);
    if (current && snap.logSize === logBytes.length) return { st: snap, logSize: logBytes.length, rebuilt: false };
    const { state, problems } = replay(dec(logBytes));
    // the lock files decide who holds what; the replayed mirror follows them
    for (const f of Object.values(state.files)) f.lock = (await this.readLock(f.id)) ? f.lock : null;
    return { st: state, logSize: logBytes.length, rebuilt: true, problems };
  }

  async readLock(id) {
    const b = await this.fs.read(lockPath(id));
    if (!b) return null;
    try { const l = JSON.parse(dec(b)); return l && typeof l.user === 'string' ? { user: l.user, machine: String(l.machine || ''), at: l.at, note: String(l.note || '') } : null; } catch { return null; }
  }
  lockInfo(lock, st) {
    if (!lock) return null;
    const age = this.ctx.now() - Date.parse(lock.at);
    return { ...lock, mine: same(lock.user, this.ctx.user) && same(lock.machine, this.ctx.machine), stale: Number.isFinite(age) && age > st.settings.staleLockDays * 86400000 };
  }

  // ---- the mutex: one change at a time, across every person and machine using the folder

  async lockMutex() {
    const me = { user: this.ctx.user, machine: this.ctx.machine, at: this.iso(), nonce: [...this.ctx.randomBytes(8)].map((b) => b.toString(16).padStart(2, '0')).join('') };
    const t0 = this.ctx.now();
    let broke = null;
    for (let i = 0; ; i++) {
      if (await this.fs.create(PATHS.mutex, enc(me))) { this.held = me.nonce; return { broke }; }
      const b = await this.fs.read(PATHS.mutex);
      let cur = null;
      try { cur = b ? JSON.parse(dec(b)) : null; } catch { cur = { at: 0 }; }
      if (cur && this.ctx.now() - Date.parse(cur.at || 0) > this.ctx.mutexStaleMs) {
        // stale (a crash mid-change): break it, but only if it is still the same one
        const again = await this.fs.read(PATHS.mutex);
        if (again && b && dec(again) === dec(b)) { await this.fs.remove(PATHS.mutex); broke = { user: cur.user || '', machine: cur.machine || '', at: cur.at || '' }; continue; }
      }
      if (this.ctx.now() - t0 > this.ctx.mutexWaitMs) throw Object.assign(new Error('vault: the folder is busy'), { code: 'busy' });
      await this.ctx.sleep(5 + (this.ctx.randomBytes(1)[0] % 25) + Math.min(i, 10) * 3);
    }
  }
  async unlockMutex() {
    const b = await this.fs.read(PATHS.mutex);
    try { if (b && JSON.parse(dec(b)).nonce === this.held) await this.fs.remove(PATHS.mutex); } catch { /* not ours */ }
    this.held = null;
  }

  /** Run one change: fn(state, emit) under the mutex; the events it emitted go to the log, then vault.json. */
  async mutate(fn) {
    if (!this.ctx.user) return fail('no_user');
    let m;
    try { m = await this.lockMutex(); } catch (e) { if (e.code === 'busy') return fail('busy'); throw e; }
    try {
      const { st, logSize } = await this.load();
      const evs = [];
      const emit = (ev) => {
        const full = { v: 1, seq: st.seq + 1, at: this.iso(), by: this.ctx.user, machine: this.ctx.machine, ...ev };
        applyEvent(st, full);
        evs.push(full);
        return full;
      };
      if (m.broke) emit({ type: 'mutex-broken', held: m.broke });
      const r = await fn(st, emit);
      if (!evs.length) return r;
      const text = new TextEncoder().encode(evs.map((e) => JSON.stringify(e)).join('\n') + '\n');
      if (this.fs.append) await this.fs.append(PATHS.log, text);
      else { const old = (await this.fs.read(PATHS.log)) || new Uint8Array(0); const n = new Uint8Array(old.length + text.length); n.set(old); n.set(text, old.length); await this.fs.write(PATHS.log, n); }
      st.logSize = logSize + text.length;
      await this.fs.write(PATHS.json, new TextEncoder().encode(JSON.stringify(st, null, 1) + '\n'));
      return r;
    } finally { await this.unlockMutex(); }
  }

  // ---- reads

  async files() {
    const st = await this.state();
    const out = [];
    for (const f of Object.values(st.files)) out.push({ ...f, lock: this.lockInfo(await this.readLock(f.id), st) });
    return out.sort((a, b) => (a.path.toLowerCase() < b.path.toLowerCase() ? -1 : 1));
  }
  async file(id) { return (await this.files()).find((f) => f.id === id) || null; }
  async byPath(path) { return (await this.files()).find((f) => same(f.path, path)) || null; }

  /** The folder against the vault: files nobody added, added files that are gone, and files changed since their revision. */
  async scan({ depth = 8, hash = true } = {}) {
    const st = await this.state();
    const seen = [];
    const walk = async (dir, level) => {
      for (const e of await this.fs.list(dir)) {
        if (e.name.startsWith('.') || e.name.startsWith('~$')) continue;
        const rel = dir ? dir + '/' + e.name : e.name;
        if (e.dir) { if (level < depth) await walk(rel, level + 1); } else seen.push(rel);
      }
    };
    await walk('', 0);
    const tracked = Object.values(st.files);
    const untracked = seen.filter((p) => !tracked.some((f) => same(f.path, p)));
    const missing = [], modified = [];
    for (const f of tracked) {
      if (!seen.some((p) => same(p, f.path))) { missing.push(f.id); continue; }
      if (hash) { const b = await this.fs.read(f.path); if (b && (await sha256Hex(b)) !== f.sha) modified.push(f.id); }
    }
    return { untracked, missing, modified };
  }

  async revBytes(id, rev) {
    const st = await this.state();
    const f = st.files[id];
    const r = f && (rev ? [...f.revs].reverse().find((x) => x.rev === rev) : f.revs[f.revs.length - 1]);
    if (!r) return null;
    if (r.size === 0) return new Uint8Array(0);
    return this.fs.read(blobPath(id, r.sha));
  }

  async events() {
    const b = await this.fs.read(PATHS.log);
    return b ? dec(b).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  }
  async history(id) { return (await this.events()).filter((e) => e.id === id).reverse(); }

  /** Everything that should hold, checked: vault.json = the log replayed, every revision's bytes there with their hash, locks. */
  async verify() {
    const problems = [];
    const logBytes = (await this.fs.read(PATHS.log)) || new Uint8Array(0);
    const { state, problems: lp } = replay(dec(logBytes));
    problems.push(...lp.map((p) => ({ ...p, where: 'log' })));
    const snap = readSnapshot(await this.fs.read(PATHS.json));
    if (!snap) problems.push({ code: 'no_snapshot' });
    else {
      if (snap.logSize !== logBytes.length) problems.push({ code: 'snapshot_behind', seq: snap.seq, logSeq: state.seq });
      const strip = (fs) => JSON.stringify(Object.values(fs).map(({ lock, ...r }) => r).sort((a, b) => (a.id < b.id ? -1 : 1)));
      if (strip(snap.files) !== strip(state.files)) problems.push({ code: 'snapshot_differs' });
    }
    for (const f of Object.values(state.files)) {
      for (const r of f.revs) {
        if (r.size === 0) continue;
        const b = await this.fs.read(blobPath(f.id, r.sha));
        if (!b) problems.push({ code: 'rev_missing', id: f.id, rev: r.rev });
        else if ((await sha256Hex(b)) !== r.sha) problems.push({ code: 'rev_damaged', id: f.id, rev: r.rev });
      }
      const lock = await this.readLock(f.id);
      if (!!lock !== !!f.lock) problems.push({ code: 'lock_mirror', id: f.id, file: !!lock, log: !!f.lock });
    }
    for (const e of await this.fs.list(PATHS.locks)) {
      const id = e.name.replace(/\.json$/, '');
      if (!e.dir && id !== '_mutex' && ID_RE.test(id) && !state.files[id] && (await this.readLock(id))) problems.push({ code: 'orphan_lock', id });
    }
    return problems;
  }

  // ---- changes

  async storeBlob(id, bytes) {
    const sha = await sha256Hex(bytes);
    if (bytes.length) await this.fs.create(blobPath(id, sha), bytes);   // false = the same bytes are there already
    return sha;
  }
  holder(lock) { return lock && same(lock.user, this.ctx.user) && same(lock.machine, this.ctx.machine); }
  async index(path, bytes, given) { if (given) return given; try { return (await this.ctx.indexer(path, bytes)) || {}; } catch { return {}; } }

  add(path, { kind, note = '', uses, number } = {}) {
    return this.mutate(async (st, emit) => {
      try { path = cleanRel(path); } catch { return fail('outside'); }
      if (path.split('/')[0].toLowerCase() === VAULT_DIR) return fail('outside');
      if (Object.values(st.files).some((f) => same(f.path, path))) return fail('exists');
      const bytes = await this.fs.read(path);
      if (!bytes) return fail('missing_file');
      let id; do id = this.newId(); while (st.files[id]);
      const sha = await this.storeBlob(id, bytes);
      const ix = await this.index(path, bytes, uses ? { uses, number } : null);
      const ev = emit({ type: 'add', id, path, kind: kind || kindOf(path), rev: firstWip(st.settings.revSkip), sha, size: bytes.length,
        uses: ix.uses || [], ...(number || ix.number ? { number: String(number || ix.number).slice(0, 60) } : {}), note: String(note).slice(0, 500) });
      return { ok: true, id, rev: ev.rev };
    });
  }

  checkOut(id, { note = '', newRevision = false } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const held = await this.readLock(id);
      if (held) return fail('locked', { lock: this.lockInfo(held, st) });
      if (f.state === 'review') return fail('in_review');
      if (f.state === 'obsolete') return fail('obsolete');
      if (f.state === 'released' && !newRevision) return fail('released');
      const lock = { user: this.ctx.user, machine: this.ctx.machine, at: this.iso(), note: String(note).slice(0, 500) };
      if (!(await this.fs.create(lockPath(id), enc(lock)))) return fail('locked', { lock: this.lockInfo(await this.readLock(id), st) });
      const next = f.state === 'released' ? nextWip(f.rev, st.settings.revSkip).split('.')[0] : undefined;
      emit({ type: 'checkout', id, note: lock.note, ...(next ? { next } : {}) });
      return { ok: true, lock, ...(next ? { next } : {}) };
    });
  }

  checkIn(id, { note = '', uses, number, keep = false } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const lock = await this.readLock(id);
      if (!lock) return fail('not_locked');
      if (!this.holder(lock)) return fail('not_holder', { lock: this.lockInfo(lock, st) });
      const bytes = await this.fs.read(f.path);
      if (!bytes) return fail('missing_file');
      const sha = await sha256Hex(bytes);
      const unchanged = sha === f.sha && !f.next;
      const ix = await this.index(f.path, bytes, uses ? { uses, number } : null);
      let rev = f.rev;
      if (!unchanged) { await this.storeBlob(id, bytes); rev = f.next ? f.next + '.1' : nextWip(f.rev, st.settings.revSkip); }
      if (!keep) await this.fs.remove(lockPath(id));
      emit({ type: 'checkin', id, note: String(note).slice(0, 500), ...(unchanged ? { same: true } : { rev, sha, size: bytes.length }),
        uses: ix.uses || f.uses, ...(ix.number !== undefined || number !== undefined ? { number: String(number ?? ix.number ?? '').slice(0, 60) } : {}), ...(keep ? { keep: true } : {}) });
      return { ok: true, rev, same: unchanged };
    });
  }

  undoCheckOut(id, { revert = false } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const lock = await this.readLock(id);
      if (!lock) return fail('not_locked');
      if (!this.holder(lock)) return fail('not_holder', { lock: this.lockInfo(lock, st) });
      if (revert) { const b = f.size === 0 ? new Uint8Array(0) : await this.fs.read(blobPath(id, f.sha)); if (!b) return fail('no_rev'); await this.fs.write(f.path, b); }
      await this.fs.remove(lockPath(id));
      emit({ type: 'undo-checkout', id, ...(revert ? { revert: true } : {}) });
      return { ok: true, state: f.state, rev: f.rev };
    });
  }

  submit(id, { note = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (f.state !== 'wip') return fail('state', { state: f.state });
      if (await this.readLock(id)) return fail('checked_out');
      if (!isWip(f.rev)) return fail('nothing_to_submit');
      emit({ type: 'submit', id, note: String(note).slice(0, 500) });
      return { ok: true };
    });
  }

  reject(id, { reason = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (f.state !== 'review') return fail('state', { state: f.state });
      emit({ type: 'reject', id, reason: String(reason).slice(0, 500) });
      return { ok: true };
    });
  }

  approve(id, { approver = '', note = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (f.state !== 'review') return fail('state', { state: f.state });
      const who = String(approver).trim().slice(0, 80);
      if (!who) return fail('no_approver');
      if (st.settings.approvers.length && !st.settings.approvers.some((a) => same(a, who))) return fail('not_approver');
      if (st.settings.approverNotAuthor && same(f.revs[f.revs.length - 1].by, who)) return fail('approver_is_author');
      const ev = emit({ type: 'approve', id, approver: who, note: String(note).slice(0, 500) });
      return { ok: true, rev: st.files[id].rev, at: ev.at };
    });
  }

  obsolete(id, { reason = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (f.state !== 'released') return fail('state', { state: f.state });
      if (await this.readLock(id)) return fail('checked_out');
      emit({ type: 'obsolete', id, reason: String(reason).slice(0, 500) });
      return { ok: true };
    });
  }

  /** Put a file away. Nothing moves or goes on disk; the state and revision stay. */
  archive(id, { reason = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (await this.readLock(id)) return fail('checked_out');
      if (f.state === 'review') return fail('in_review');
      const why = String(reason).trim().slice(0, 500);
      if (!why) return fail('no_reason');
      emit({ type: 'archive', id, reason: why });
      return { ok: true };
    });
  }

  unarchive(id) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (!f.archived) return fail('not_archived');
      emit({ type: 'unarchive', id });
      return { ok: true, state: f.state, rev: f.rev };
    });
  }

  // ---- changing a file's place: copy, read back, write the log, and only then remove the original
  /** What is at a path, the case of its letters aside: 'file', 'dir' (both also: a file where a folder is needed → 'file') or null. */
  async at(path) {
    const parts = path.split('/');
    let dir = '';
    for (let i = 0; i < parts.length; i++) {
      const hits = (await this.fs.list(dir)).filter((e) => same(e.name, parts[i]));
      const e = hits.find((x) => x.name === parts[i]) || hits[0];
      if (!e) return null;
      dir = dir ? dir + '/' + e.name : e.name;
      if (i === parts.length - 1) return e.dir ? 'dir' : (await this.fs.read(dir)) ? 'file' : null;   // (null: a removed file's leftover)
      if (!e.dir) return 'file';
    }
    return null;
  }
  /** Write a copy at `to` (nothing there may be replaced) and read it back. false = no good copy; whatever this wrote is taken away. */
  async copyChecked(to, bytes) {
    if (await this.at(to)) return false;
    try {
      // a strict exclusive create keeps the bytes as they are; the best-effort one is for the vault's own JSON, so plain write there
      if (this.fs.exclusive) { if (!(await this.fs.create(to, bytes))) return false; } else await this.fs.write(to, bytes);
      const back = await this.fs.read(to);
      if (sameBytes(back, bytes) || (!back && !bytes.length)) return true;
    } catch (e) { console.warn('vault: copy to ' + to + ' failed', e); }
    try { await this.fs.remove(to); } catch { /* the original is still where it was */ }
    return false;
  }
  /** After the change is on record: remove the original, unless it changed since it was copied. → true when it is gone. */
  async dropOriginal(from, bytes) {
    try {
      const now = await this.fs.read(from);
      if (now && !sameBytes(now, bytes)) return false;
      await this.fs.remove(from);
      return true;
    } catch { return false; }
  }

  async rename(id, newPath) {
    let copy = null, r;
    try {
      r = await this.mutate(async (st, emit) => {
        const f = st.files[id];
        if (!f) return fail('not_found');
        if (f.archived) return fail('archived');
        try { newPath = cleanRel(newPath); } catch { return fail('outside'); }
        if (newPath.split('/')[0].toLowerCase() === VAULT_DIR) return fail('outside');
        const lock = await this.readLock(id);
        if (lock && !this.holder(lock)) return fail('locked', { lock: this.lockInfo(lock, st) });
        if (f.state === 'released' || f.state === 'review') return fail(f.state === 'released' ? 'released' : 'in_review');
        if (Object.values(st.files).some((x) => x.id !== id && same(x.path, newPath))) return fail('exists');
        const bytes = await this.fs.read(f.path);
        if (!bytes) return fail('missing_file');
        const from = f.path;
        if (!same(newPath, from)) {
          if (await this.at(newPath)) return fail('exists');
          if (!(await this.copyChecked(newPath, bytes))) return fail('copy_failed');
          copy = { from, to: newPath, bytes };
        } else await this.fs.write(newPath, bytes);
        emit({ type: 'rename', id, from, to: newPath, relink: true });
        return { ok: true, path: newPath, from };
      });
    } catch (e) {
      // the record could not be written: keep whichever file the record names now; when it cannot be read, keep both
      let now = null;
      try { now = (await this.state()).files[id]?.path; } catch { now = null; }
      if (copy && now === copy.from) { try { await this.fs.remove(copy.to); } catch { /* a spare copy stays */ } }
      if (!copy || now !== copy.to) throw e;
      r = { ok: true, path: copy.to, from: copy.from };
    }
    if (r.ok && copy && !(await this.dropOriginal(copy.from, copy.bytes))) r.left = copy.from;
    return r;
  }

  /** The same for a file that is not in the vault: there is nothing to record, the copy and the removal are all. */
  async moveLoose(from, to) {
    let copy = null;
    const r = await this.mutate(async (st) => {
      try { from = cleanRel(from); to = cleanRel(to); } catch { return fail('outside'); }
      if ([from, to].some((p) => p.split('/')[0].toLowerCase() === VAULT_DIR)) return fail('outside');
      if (Object.values(st.files).some((x) => same(x.path, to))) return fail('exists');
      if (Object.values(st.files).some((x) => same(x.path, from))) return fail('state');
      const bytes = await this.fs.read(from);
      if (!bytes) return fail('missing_file');
      if (await this.at(to)) return fail('exists');
      if (!(await this.copyChecked(to, bytes))) return fail('copy_failed');
      copy = { from, to, bytes };
      return { ok: true, path: to, from };
    });
    if (r.ok && !(await this.dropOriginal(copy.from, copy.bytes))) r.left = copy.from;
    return r;
  }

  /** Every folder of the project a file may be moved into, empty ones too. */
  async folders({ depth = 8, max = 500 } = {}) {
    const out = [];
    const walk = async (dir, level) => {
      for (const e of await this.fs.list(dir)) {
        if (!e.dir || e.name.startsWith('.') || e.name.startsWith('~$') || out.length >= max) continue;
        const rel = dir ? dir + '/' + e.name : e.name;
        out.push(rel);
        if (level < depth) await walk(rel, level + 1);
      }
    };
    await walk('', 1);
    return out.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  }

  /**
   * Move several files into one folder, one change at a time, so a stop part way leaves every file whole in one place.
   * items: { id } (in the vault) or { path } (not in it). Nothing is overwritten: a name the folder already has is skipped.
   * → { ok, folder, moved: [{ from, to }], skipped: [{ path, code, lock? }], left: [original paths that could not be removed],
   *     broken: [{ path (a moved file or one that links to it), uses (where the linked file is now) }] }
   */
  async moveFiles(items, folder, { onProgress } = {}) {
    if (!this.ctx.user) return fail('no_user');
    const wanted = cleanFolder(folder);
    if (wanted === null) return fail('bad_folder');
    // an existing folder keeps its own spelling; a file where a folder is needed stops everything before anything moves
    let dest = '';
    for (const part of wanted ? wanted.split('/') : []) {
      const hits = (await this.fs.list(dest)).filter((e) => same(e.name, part));
      const e = hits.find((x) => x.dir && x.name === part) || hits.find((x) => x.dir);
      if (!e && hits.length && (await this.fs.read(dest ? dest + '/' + hits[0].name : hits[0].name))) return fail('bad_folder');
      dest = dest ? dest + '/' + (e ? e.name : part) : (e ? e.name : part);
    }
    const moved = [], skipped = [], left = [];
    let n = 0;
    for (const item of items) {
      onProgress?.(++n, items.length);
      const f = item.id ? (await this.state()).files[item.id] : null;
      const from = f ? f.path : item.path;
      if (!from) { skipped.push({ path: String(item.id), code: 'not_found' }); continue; }
      if (same(parentOf(from), dest)) { skipped.push({ path: from, code: 'here' }); continue; }
      const to = dest ? dest + '/' + nameOf(from) : nameOf(from);
      let r;
      try { r = f ? await this.rename(item.id, to) : await this.moveLoose(from, to); } catch (e) { console.warn('vault: move of ' + from + ' failed', e); r = fail('copy_failed'); }
      if (!r.ok) { skipped.push({ path: from, code: r.code, ...(r.lock ? { lock: r.lock } : {}) }); continue; }
      moved.push({ from, to, ...(f ? { id: item.id } : {}) });
      if (r.left) left.push(r.left);
    }
    let broken = [];
    try { broken = await this.brokenLinks(moved); } catch (e) { console.warn('vault: links could not be checked', e); }
    return { ok: true, folder: dest, moved, skipped, left, broken };
  }

  /** The links, as the files themselves write them, that reached a file before this move and do not now. */
  async brokenLinks(moved) {
    if (!moved.length) return [];
    const low = (p) => p.toLowerCase();
    const toNew = new Map(moved.map((m) => [low(m.from), m.to])), toOld = new Map(moved.map((m) => [low(m.to), m.from]));
    const files = Object.values((await this.state()).files);
    const sources = files.map((f) => ({ path: f.path, uses: f.uses || [] }));
    for (const m of moved) {
      if (m.id) continue;
      const bytes = await this.fs.read(m.to);
      if (bytes) sources.push({ path: m.to, uses: (await this.index(m.from, bytes)).uses || [] });
    }
    const out = [], seen = new Set();
    for (const s of sources) {
      const oldPath = toOld.get(low(s.path)) || s.path;
      for (const link of s.uses) {
        if (link.kind === 'part' || !link.ref) continue;
        const before = resolveRef(oldPath, link.ref);
        // the record already follows a moved file, also when the written link stopped reaching it at an earlier move
        const onRecord = link.path && toOld.has(low(link.path)) && before ? link.path : null;
        if (!before) continue;
        const goneTo = toNew.get(low(before));
        if (oldPath === s.path && !goneTo && !onRecord) continue;
        const target = onRecord || goneTo || before;
        if (!onRecord && !goneTo && !files.some((f) => same(f.path, target)) && !(await this.at(target))) continue;   // it led nowhere before too
        const now = resolveRef(s.path, link.ref);
        if (now && same(now, target)) continue;
        if (!seen.has(s.path + '\n' + target)) { seen.add(s.path + '\n' + target); out.push({ path: s.path, uses: target }); }
      }
    }
    return out;
  }

  // ---- copy files into another project folder (MW.887). This project is only read.

  /** The bytes a copy of one vault file takes: your own check-out = the file in the folder, else the newest check-in. */
  async copySource(f) {
    const lock = await this.readLock(f.id);
    if (lock && this.holder(lock)) {
      const b = await this.fs.read(f.path);
      if (b) return { bytes: b, source: 'working' };
    }
    const bytes = await this.revBytes(f.id);
    if (!bytes) return null;
    const onDisk = lock && !this.holder(lock) ? null : await this.fs.read(f.path);
    return { bytes, source: 'checkin', ...(lock && !this.holder(lock) ? { lockedBy: lock.user } : onDisk && !sameBytes(onDisk, bytes) ? { changed: true } : {}) };
  }

  /** The items and, with withUses, every file they use (links of vault-links.js, parts by number), each once. */
  async copyList(items, st, withUses) {
    const files = Object.values(st.files);
    const out = [], seen = new Set();
    const push = (f, path) => {
      const p = f ? f.path : path;
      if (!p || seen.has(p.toLowerCase())) return;
      seen.add(p.toLowerCase());
      out.push(f ? { f, path: p } : { f: null, path: p });
    };
    for (const item of items) {
      if (!item.id) { push(files.find((x) => same(x.path, item.path)), item.path); continue; }
      const f = st.files[item.id];
      if (f) push(f); else out.push({ f: null, path: null, id: item.id });
    }
    for (let i = 0; i < out.length; i++) {   // the list grows while it is walked
      const x = out[i];
      if (!x.path) continue;
      let uses = x.f?.uses || [];
      if (!x.f) { const b = await this.fs.read(x.path); uses = b ? (x.uses = (await this.index(x.path, b)).uses || []) : []; }
      if (!withUses) continue;
      for (const link of uses) {
        const t = linkTarget(st.files, link);
        if (t) push(t);
        else if (link.kind !== 'part' && link.path && (await this.at(link.path)) === 'file') push(null, link.path);
      }
    }
    return out;
  }

  /**
   * Copy files into another project folder. Nothing there is replaced and nothing here changes. When that folder has a vault,
   * each copy is a new file in it (its own id, the first revision, `from` = this project's name on the `add` event); history,
   * revisions and check-outs stay here. A file keeps the folder it is in, under `sub`, so relative links still reach.
   * → { ok, inVault, folder, copied: [{ from, to, source: 'checkin'|'working'|'file', lockedBy?, changed? }],
   *     skipped: [{ path, code: 'exists' }], failed: [{ path, code }] } | { ok: false, code: 'no_user'|'bad_folder'|'same_folder' }
   */
  async copyTo(otherFs, items, { sub = '', withUses = false, from = '', onProgress } = {}) {
    if (otherFs === this.fs) return fail('same_folder');
    const other = new Vault(otherFs, this.ctx);
    const inVault = !!(await otherFs.read(PATHS.json)) || !!(await otherFs.read(PATHS.log));
    if (inVault && !this.ctx.user) return fail('no_user');
    const wanted = cleanFolder(sub);
    if (wanted === null) return fail('bad_folder');
    // folders already there keep their own spelling; a file where a folder is needed gives null
    const placed = async (path) => {
      let dir = '';
      const parts = path.split('/');
      for (const part of parts.slice(0, -1)) {
        const hits = (await otherFs.list(dir)).filter((e) => same(e.name, part));
        const e = hits.find((x) => x.dir && x.name === part) || hits.find((x) => x.dir);
        if (!e && hits.length && (await otherFs.read(dir ? dir + '/' + hits[0].name : hits[0].name))) return null;
        dir = dir ? dir + '/' + (e ? e.name : part) : (e ? e.name : part);
      }
      return dir ? dir + '/' + parts[parts.length - 1] : parts[parts.length - 1];
    };
    let folder = '';
    if (wanted) {
      const probe = await placed(wanted + '/x');
      if (probe === null) return fail('bad_folder');
      folder = probe.slice(0, -2);
    }
    const st = await this.state();
    const list = await this.copyList(items, st, withUses);
    const dest = new Map();   // source path (lower case) → where its copy goes; a skipped one is at that name already
    for (const x of list) if (x.path) dest.set(x.path.toLowerCase(), folder ? folder + '/' + x.path : x.path);
    const copied = [], skipped = [], failed = [];
    let n = 0;
    for (const x of list) {
      onProgress?.(++n, list.length);
      if (!x.path) { failed.push({ path: String(x.id), code: 'not_found' }); continue; }
      try {
        const to = await placed(dest.get(x.path.toLowerCase()));
        if (to === null) { failed.push({ path: x.path, code: 'bad_folder' }); continue; }
        let src;
        if (x.f) src = await this.copySource(x.f);
        else { const b = await this.fs.read(x.path); src = b ? { bytes: b, source: 'file' } : null; }
        if (!src) { failed.push({ path: x.path, code: x.f ? 'no_rev' : 'missing_file' }); continue; }
        const { bytes, ...how } = src;
        let r;
        if (!inVault) r = (await other.at(to)) ? fail('exists') : (await other.copyChecked(to, bytes)) ? { ok: true } : fail('copy_failed');
        else r = await other.addCopy(to, bytes, await this.copyRecord(x, src, to, st, dest), from);
        if (r.ok) copied.push({ from: x.path, to, ...how });
        else if (r.code === 'exists') skipped.push({ path: x.path, code: 'exists' });
        else failed.push({ path: x.path, code: r.code });
      } catch (e) { console.warn('vault: copy of ' + x.path + ' failed', e); failed.push({ path: x.path, code: 'copy_failed' }); }
    }
    return { ok: true, inVault, folder, copied, skipped, failed };
  }

  /** What the other vault records about a copy: its kind, number and links, the links pointed at where the copies are. */
  async copyRecord(x, src, to, st, dest) {
    let uses = x.f ? x.f.uses || [] : x.uses || [], number = x.f?.number;
    if (x.f && src.source === 'working') {   // the links and number as the working file has them, when they can be read from it
      const ix = await this.index(x.path, src.bytes);
      if (ix.uses?.length) uses = ix.uses;
      if (ix.number) number = ix.number;
    } else if (!x.f) number = (await this.index(x.path, src.bytes)).number;
    uses = uses.map((l) => {
      if (l.kind === 'part' || !l.ref) return l;
      const t = linkTarget(st.files, l)?.path || l.path;
      return { ...l, path: (t && dest.get(t.toLowerCase())) || resolveRef(to, l.ref) };
    });
    return { kind: x.f ? x.f.kind : kindOf(x.path), uses, number };
  }

  /** Write bytes at `path` and record them as a new file, in one change; no good record = the written file is taken away. */
  async addCopy(path, bytes, { kind, uses, number }, from) {
    let wrote = false, id;
    try {
      return await this.mutate(async (st, emit) => {
        if (Object.values(st.files).some((f) => same(f.path, path)) || (await this.at(path))) return fail('exists');
        if (!(await this.copyChecked(path, bytes))) return fail('copy_failed');
        wrote = true;
        do id = this.newId(); while (st.files[id]);
        const sha = await this.storeBlob(id, bytes);
        const ev = emit({ type: 'add', id, path, kind, rev: firstWip(st.settings.revSkip), sha, size: bytes.length, uses,
          ...(number ? { number: String(number).slice(0, 60) } : {}), note: '', ...(from ? { from: String(from).slice(0, 120) } : {}) });
        return { ok: true, id, rev: ev.rev };
      });
    } catch (e) {
      let recorded = true;
      try { recorded = !!(await this.state()).files[id]; } catch { recorded = true; }   // unreadable record: keep the file
      if (wrote && !recorded) { try { await this.fs.remove(path); } catch { /* a spare copy stays */ } }
      if (recorded && id && wrote) return { ok: true, id };
      throw e;
    }
  }

  breakLock(id, { reason = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const why = String(reason).trim().slice(0, 500);
      if (!why) return fail('no_reason');
      if (st.settings.admins.length && !st.settings.admins.some((a) => same(a, this.ctx.user))) return fail('not_admin');
      const lock = await this.readLock(id);
      if (!lock) return fail('not_locked');
      await this.fs.remove(lockPath(id));
      emit({ type: 'lock-broken', id, reason: why, lock });
      return { ok: true, lock };
    });
  }

  // ---- proposals (MW.1186): changes sent by someone who has not got the file checked out

  /** The proposals of one file, oldest first (open and closed). */
  async proposals(id) { const f = (await this.state()).files[id]; return f ? (f.proposals || []).map((p) => ({ ...p })) : []; }
  /** A proposal's drawing as it was sent. */
  async proposalBytes(id, n) {
    const p = (await this.state()).files[id]?.proposals?.find((x) => x.n === n);
    return p ? this.fs.read(proposalPath(id, p.n, p.ext)) : null;
  }
  /**
   * Keep a proposal for a file: `bytes` is the drawing as sent, `base` the revision it was made from (the file's newest one when
   * omitted). Refusals: not_found, archived, obsolete, missing_file (the file is gone from the folder), bad_proposal (not a drawing of the
   * file's kind), too_big, too_many (20 open), no_rev.
   */
  propose(id, bytes, { note = '', ext = '', base = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      if (f.state === 'obsolete') return fail('obsolete');
      if (!(await this.fs.read(f.path))) return fail('missing_file');
      const want = f.path.slice(f.path.lastIndexOf('.') + 1).toLowerCase();
      const e = String(ext || want).toLowerCase().replace(/^\./, '');
      let b;
      try { b = toU8(bytes); } catch { return fail('bad_proposal'); }
      if (e !== want || !/^[a-z0-9]{1,5}$/.test(e) || !b.length) return fail('bad_proposal');
      if (b.length > MAX_REVISION_BYTES) return fail('too_big', { limit: MAX_REVISION_BYTES });
      const r = (base ? [...f.revs].reverse().find((x) => x.rev === base) : f.revs[f.revs.length - 1]);
      if (!r) return fail('no_rev');
      const list = f.proposals || [];
      if (list.filter((p) => p.state === 'open').length >= MAX_OPEN_PROPOSALS) return fail('too_many', { limit: MAX_OPEN_PROPOSALS });
      const n = list.reduce((m, p) => Math.max(m, p.n), 0) + 1;
      const sha = await sha256Hex(b);
      await this.fs.write(proposalPath(id, n, e), b);
      emit({ type: 'proposal', id, n, base: { rev: r.rev, sha: r.sha }, note: String(note).slice(0, 500), sha, size: b.length, ext: e });
      return { ok: true, n, base: r.rev };
    });
  }
  /** The holder answers: how many changed objects were accepted and declined, and a note. The proposal and its bytes stay. */
  closeProposal(id, n, { accepted = 0, declined = 0, note = '' } = {}) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const p = (f.proposals || []).find((x) => x.n === n);
      if (!p) return fail('no_proposal');
      if (p.state !== 'open') return fail('proposal_closed');
      const lock = await this.readLock(id);
      if (!lock) return fail('not_locked');
      if (!this.holder(lock)) return fail('not_holder', { lock: this.lockInfo(lock, st) });
      const a = Math.max(0, Math.min(1e6, Math.trunc(Number(accepted)) || 0)), d = Math.max(0, Math.min(1e6, Math.trunc(Number(declined)) || 0));
      emit({ type: 'proposal_closed', id, n, accepted: a, declined: d, note: String(note).slice(0, 500) });
      return { ok: true, accepted: a, declined: d };
    });
  }

  restore(id, rev) {
    return this.mutate(async (st, emit) => {
      const f = st.files[id];
      if (!f) return fail('not_found');
      if (f.archived) return fail('archived');
      const lock = await this.readLock(id);
      if (!lock) return fail('not_locked');
      if (!this.holder(lock)) return fail('not_holder', { lock: this.lockInfo(lock, st) });
      const r = [...f.revs].reverse().find((x) => x.rev === rev);
      if (!r) return fail('no_rev');
      const b = r.size === 0 ? new Uint8Array(0) : await this.fs.read(blobPath(id, r.sha));
      if (!b) return fail('no_rev');
      await this.fs.write(f.path, b);
      emit({ type: 'restore', id, rev });
      return { ok: true };
    });
  }

  setSettings(patch = {}) {
    return this.mutate(async (st, emit) => {
      if (st.settings.admins.length && !st.settings.admins.some((a) => same(a, this.ctx.user))) return fail('not_admin');
      const next = cleanSettings({ ...st.settings, ...patch });
      emit({ type: 'settings', settings: next });
      return { ok: true, settings: next };
    });
  }
}

export { indexOf };
