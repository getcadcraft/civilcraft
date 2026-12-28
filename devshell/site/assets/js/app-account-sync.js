/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — lab-only English stand-ins (owner rule: no new key in lang/shell/en.json for a lab-only change). Each word goes through `t`, which asks the shell's
   ccShellT first, so a language file that gains these keys later wins without a code change. */
/**
 * app-account-sync.js — the account's own settings and sets, in every app (owner 2026-12-12: "global ... palettes, swatches, app settings, etc., separate json objects").
 * app-shell.inc loads this module in lab builds, beside app-addons-account-mount.js; it fills Settings › Global › "Account sync" (the hidden fieldset
 * [data-account-sync-set] in app-settings.inc) and makes window.ccAccountSync, one per page.
 *
 * THE RULES ARE THE SERVER'S. Everything that decides what is kept, merged, refused, deleted or restored is core/classes/AccountSets.php behind /api/v1/sets. This
 * file keeps a local copy (so everything works signed out and offline), sends what changed with the revision it last saw, and applies what the server answers.
 * It has no merge, conflict or deletion rule and not even the list of storage keys: it asks the server which keys a settings object may hold (?action=keys).
 * Every accepted change is a revision the server keeps, and a bundle of the current sets is filed to the member's MeCentral vault (AccountSetsVault), so
 * "History / Restore", "Download my backup" and "Restore from a backup file" are the way back if a sync ever goes wrong. A new or empty device can never wipe
 * the account: the server only adds and merges by changes.
 *
 * OBJECTS (each its own JSON object on the account, one record each here):
 *   settings 'global'        what every app shares (Settings › Global: cc-settings-global, units, theme, layout ...)
 *   settings 'app-<slug>'    one app's own settings (toolbar order, panel places, its options)
 *   colors 'my-colors'       the swatches added with +
 *   palette <uuid>           a named palette          (a collection: the app lists / saves / removes them: ccAccountSync.sets('palette'))
 *   materials <uuid>         a named set of materials (same)
 * An object the app owns (settings, my-colors) is a PROVIDER: register({kind, key, name, get() → value | null, set(value)}); the shell registers 'global' and this
 * app's settings itself. A collection is local records the app manages through sets(kind).
 *
 *   ccAccountSync.register(provider)           add / replace a provider
 *   ccAccountSync.registerSettings(slug, {omit, applied})   replace this app's settings provider (omit: {storage key: [JSON properties kept out of the sync, e.g. what
 *                                              an app syncs as its own objects]}; applied(): called after settings from the account were written)
 *   ccAccountSync.touch(kind, key)             the app changed that object: keep it now, send it a moment later when signed in
 *   ccAccountSync.sets(kind)                   → { list(), save(name, value, id?), remove(id) } for a collection
 *   ccAccountSync.openSets(spec)               a dialog over a collection (list, Use, History, Restore, Delete, Save, import / export a .json)
 *   ccAccountSync.me() → the signed-in user {name, email, …} · signOut() revokes this tab's library token (what is kept on this device stays)
 *   ccAccountSync.syncAll() · status() · signedIn() · signIn(done) · backup() · restoreFile(file) · history(kind, key) · restore(kind, key, rev)
 * Words and the clock: times always show with their time zone.
 */
const TOKEN = /^ccu_[A-Za-z0-9]{20,80}$/, API = '/api/v1/sets';
const DAY_MS = 86400000;

const EN = {
  legend: 'Account sync',
  acct_legend: 'Your account',
  acct_as: 'Signed in as {name} ({email}).',
  acct_out: 'You are not signed in. Your settings and sets stay on this device until you sign in.',
  acct_profile: 'Online profile',
  acct_manage: 'Manage account',
  acct_signout: 'Sign out',
  acct_signed_out: 'Signed out. Your settings and sets stay on this device.',
  acct_loading: 'Checking your account…',
  acct_fail: 'Could not read your account details. The sign-in may have ended.',
  acct_site: 'You are not signed in on the website either. Sign in opens the sign-in page.',
  hint: 'Your settings, swatches, palettes and material sets are kept in this browser and, when you are signed in, on your account too, so every device and app has them. The account decides how to combine what your devices send, by changes: a new computer never empties it. Every change is kept as a version you can go back to, and a copy is filed in your MeCentral vault.',
  last: 'Last synced: {when}',
  never: 'Last synced: never',
  now: 'Sync now',
  signin: 'Sign in',
  signed_out: 'Not signed in: everything stays on this device until you sign in.',
  syncing: 'Syncing with your account…',
  result: 'Synced. Came down: {pulled}. Went up: {pushed}. Merged: {merged}. Kept both versions: {conflicts}.',
  refused: '{n} could not be kept on the account (too large, or not accepted).',
  backup: 'Download my backup',
  restorefile: 'Restore from a backup file…',
  backup_done: 'Backup saved: {n} sets.',
  restorefile_done: 'Restored {n} sets from the file. Nothing already on your account was removed.',
  applied: 'Settings from your account were applied. Reload this page to see all of them.',
  reload: 'Reload',
  what: 'What syncs',
  obj_global: 'Global settings',
  obj_app: 'Settings of {app}',
  obj_colors: 'My colors (swatches)',
  obj_palette: 'Palettes: {n}',
  obj_materials: 'Material sets: {n}',
  state_local: 'this device only',
  state_wait: 'waiting to sync',
  state_synced: 'synced',
  state_refused: 'the account did not accept it',
  err_signin: 'Your sign-in ended. Sign in again.',
  err_closed: 'Syncing to accounts is not open to everyone yet. Everything stays on this device.',
  err_size: 'That is too large to keep on the account (4 MB at most). Export it to a file instead.',
  err_network: 'Your account could not be reached. Check the connection.',
  err_server: 'The account did not accept that. Try again later.',
  err_bad: 'That is not a set this version can read.',
  close: 'Close',
  use: 'Use',
  delete: 'Delete',
  history: 'History',
  restore: 'Restore this version',
  restored: 'Restored version {rev} as the newest one.',
  rev: 'Version {rev}, {when}, {kb} KB',
  rev_now: 'current',
  save: 'Save to my account',
  export: 'Export to a file',
  import: 'Import from a file',
  name: 'Name',
  none: 'Nothing saved on your account yet.',
  none_local: 'Nothing kept yet. Sign in to sync what you keep with your account.',
  saved: 'Saved.',
  synced: 'In sync with your account.',
  used: 'Now using {name}.',
  nothing: 'There is nothing to save yet.',
  where: 'Kept on this device. When you are signed in they are also kept on your account, which combines what each of your devices sends and keeps every version. Only you can see them, and nothing goes into the drawing until you use one.',
};
const t = (key, vars) => {
  const full = 'shell.sync.' + key;
  let s = null;
  try { s = typeof window !== 'undefined' && typeof window.ccShellT === 'function' ? window.ccShellT(full, vars) : null; } catch { s = null; }
  if (s && s !== full) return s;
  return String(EN[key] != null ? EN[key] : key).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? vars[k] : '{' + k + '}'));
};
const when = (ms) => { try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZoneName: 'short' }); } catch { return new Date(ms).toISOString(); } };

// ---------------------------------------------------------------- the local store (shared by every app on this origin)
const mem = new Map();
let dbp = null;
const db = () => dbp || (dbp = new Promise((ok) => {
  try {
    const r = indexedDB.open('cc-account-sync', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('objs', { keyPath: 'k' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(null);
  } catch { ok(null); }
}));
const tx = async (mode, fn) => {
  const d = await db();
  if (!d) return null;
  return new Promise((ok) => { const x = d.transaction('objs', mode), q = fn(x.objectStore('objs')); if (q) { q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } x.oncomplete = () => ok(q ? q.result : true); x.onerror = () => ok(null); });
};
const kk = (kind, id) => kind + ':' + id;
const local = {
  async all() { return (await db()) ? (await tx('readonly', (s) => s.getAll())) || [] : [...mem.values()]; },
  async put(r) { r.k = kk(r.kind, r.id); if (await db()) await tx('readwrite', (s) => s.put(r)); else mem.set(r.k, r); },
  async del(kind, id) { if (await db()) await tx('readwrite', (s) => s.delete(kk(kind, id))); else mem.delete(kk(kind, id)); },
  async get(kind, id) { return (await db()) ? (await tx('readonly', (s) => s.get(kk(kind, id)))) || null : mem.get(kk(kind, id)) || null; },
};
const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'a' + Date.now().toString(16) + Math.random().toString(16).slice(2, 10)).toLowerCase();

// ---------------------------------------------------------------- the account: sign-in and the one call
export function createAccountSync({ app = 'cadcraft', fetchFn = null, session = null, store = null, desktop } = {}) {
  const slug = String(app).replace(/[^a-z0-9-]/g, '') || 'cadcraft';
  const KEY = slug + '.library.token';
  const ss = () => { try { return session || window.sessionStorage; } catch { return null; } };
  const token = () => {
    try {
      const s = ss(), raw = s ? s.getItem(KEY) : null;
      if (!raw) return null;
      if (raw[0] === '{') { const o = JSON.parse(raw); return o && typeof o.token === 'string' && o.token && (!o.expires_at || Date.parse(o.expires_at) > Date.now()) ? o.token : null; }
      return TOKEN.test(raw) ? raw : null;
    } catch { return null; }
  };
  // FX.1291: in the desktop shell (Studio and its app windows) the one sign-in is the shell's own device sign-in (the token stays in the system credential store, the
  // page never holds it, and a pop-up to /library/connect has no site to open there). So there the account is read from `cadcraftDesktop.account`, a press of Sign in starts the
  // shell's sign-in (the person approves it in their browser), and every call goes through `cadcraftDesktop.cloud.request`. On the web nothing changes.
  const deskOf = () => { try { const d = desktop !== undefined ? desktop : (typeof window !== 'undefined' ? window.cadcraftDesktop : null); return d && d.account && d.cloud && typeof d.cloud.request === 'function' ? d : null; } catch { return null; } };
  let dState = null, dWatch = 0;
  const signedIn = () => (deskOf() ? !!(dState && dState.state === 'signed_in') : !!token());
  /** Ask the shell who is signed in; tell the listeners when that changed. → true when signed in. */
  async function refreshDesk() {
    const d = deskOf();
    if (!d) return false;
    const was = signedIn();
    try { dState = await d.account.status(); } catch { dState = null; }
    if (was !== signedIn()) { meCache = null; emit(); }
    return signedIn();
  }
  const OUT_KEY = slug + '.library.signedout';
  const flagged = () => { try { const s = ss(); return !!(s && s.getItem(OUT_KEY)); } catch { return false; } };
  const L = store || local;
  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  const listeners = new Set();
  const emit = () => { for (const f of listeners) { try { f(); } catch { /* a listener's own */ } } try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cc-account-sync')); } catch { /* no window */ } };

  async function call(path, { method = 'GET', body = null } = {}) {
    const d = deskOf();
    if (d) {
      let r;
      try { r = await d.cloud.request({ method, path: API + path, ...(body ? { body: JSON.stringify(body), contentType: 'application/json' } : {}) }); }
      catch (e) {
        const m = String((e && e.message) || e);
        if (/^signed_out/.test(m)) { dState = { state: 'signed_out' }; emit(); throw fail('signin'); }
        if (/^not_allowed|^off:/.test(m)) throw fail('closed');
        throw fail('network');
      }
      let j = null; try { j = r.json(); } catch { /* not JSON */ }
      if (r.status === 401) { dState = { state: 'signed_out' }; emit(); throw fail('signin'); }
      if (r.status === 404 && (!j || j.code === 'not_found')) throw fail('closed');
      if (r.status < 200 || r.status > 299 || !j || j.status === 'error') throw fail(r.status === 413 ? 'size' : (j && j.code) || 'server', j && j.error);
      return j.data || {};
    }
    const tk = token();
    if (!tk) throw fail('signin');
    let res;
    try { res = await (fetchFn || fetch)(API + path, { method, headers: { Accept: 'application/json', Authorization: 'Bearer ' + tk, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, credentials: 'omit' }); }
    catch { throw fail('network'); }
    let j = null;
    try { j = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401) { try { const s = ss(); if (s) s.removeItem(KEY); } catch { /* blocked */ } throw fail('signin'); }
    if (res.status === 404 && (!j || j.code === 'not_found')) throw fail('closed');
    if (!res.ok || !j || j.status === 'error') throw fail(res.status === 413 ? 'size' : (j && j.code) || 'server', j && j.error);
    return j.data || {};
  }
  /**
   * Pick up the website sign-in: a page of getcadcraft.com whose visitor is already signed in to the website asks /api/account/library-session for this app's token (the one the
   * Connect page would mint), so nobody is asked twice. Signed out of the website, throttled, or not on the site (a packed edition, Studio): nothing changes. → true when signed in.
   */
  let autoTried = 0;
  async function autoConnect(explicit = false) {
    if (deskOf()) return refreshDesk();   // the shell's sign-in is the only one there
    if (token()) return true;
    if (!explicit && flagged()) return false;   // the person signed out in this tab: stay signed out until they sign in
    if (typeof location === 'undefined' || !/(^|\.)getcadcraft\.com$/.test(location.hostname) || (!explicit && Date.now() - autoTried < 60000)) return false;   // by itself at most once a minute; a press of Sign in always asks
    autoTried = Date.now();
    try {
      const res = await (fetchFn || fetch)('/api/account/library-session', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'app=' + encodeURIComponent(slug), credentials: 'same-origin' });
      const j = await res.json();
      if (!res.ok || !j || !j.data || typeof j.data.token !== 'string' || !TOKEN.test(j.data.token)) return false;
      const s = ss();
      if (s) { s.setItem(KEY, JSON.stringify({ token: j.data.token, expires_at: j.data.expires_at || null })); s.removeItem(OUT_KEY); }
      if (j.data.user) meCache = j.data.user;
      emit();
      return true;
    } catch { return false; }
  }
  /** The desktop shell's sign-in: it shows a code and opens getcadcraft.com/device in the browser; look every two seconds until the person has approved it (or it ended). */
  function deskSignIn(done) {
    const d = deskOf();
    clearInterval(dWatch);
    const stop = () => { clearInterval(dWatch); dWatch = 0; };
    d.account.signIn().then((st) => { dState = st || null; emit(); }, () => { /* the shell says why in its own sign-in window */ });
    let n = 0;
    dWatch = setInterval(async () => {
      if (++n > 330) { stop(); return; }
      await refreshDesk();
      if (dState && dState.state === 'signed_in') { stop(); if (done) done(); }
      else if (dState && dState.state === 'signed_out' && n > 2) { stop(); }
    }, 2000);
  }
  function signIn(done) {
    if (deskOf()) { deskSignIn(done); return; }
    autoConnect(true).then((ok) => { if (ok) { if (done) done(); } else popupSignIn(done); });
  }
  function popupSignIn(done) {
    const url = '/library/connect?app=' + slug;
    const onMsg = (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'cadcraft-library-token' || e.data.app !== slug) return;
      if (typeof e.data.token !== 'string' || !TOKEN.test(e.data.token)) return;
      window.removeEventListener('message', onMsg);
      try { const s = ss(); if (s) { s.setItem(KEY, JSON.stringify({ token: e.data.token, expires_at: e.data.expires_at || null })); s.removeItem(OUT_KEY); } } catch { /* blocked */ }
      if (done) done(); emit();
    };
    window.addEventListener('message', onMsg);
    if (!window.open(url, 'cc-library-connect', 'width=600,height=720')) { window.removeEventListener('message', onMsg); location.assign(url); }
  }

  // ---- what the last sync did ----
  const STATUS_KEY = 'cc-account-sync-status';
  const status = () => { try { return JSON.parse(localStorage.getItem(STATUS_KEY) || '{}') || {}; } catch { return {}; } };
  const setStatus = (res) => {
    const s = status();
    if (res.ok) { s.lastSyncedAt = Date.now(); s.last = { pulled: res.pulled, pushed: res.pushed, merged: res.merged, conflicts: res.conflicts, refused: res.refused }; }
    s.lastCode = res.ok ? '' : res.code || 'server';
    try { localStorage.setItem(STATUS_KEY, JSON.stringify(s)); } catch { /* blocked */ }
    emit();
  };

  let meCache = null;

  // ---- providers: the objects the app (or the shell) owns ----
  const providers = new Map();
  const register = (p) => { if (p && p.kind && p.key && typeof p.get === 'function' && typeof p.set === 'function') providers.set(kk(p.kind, p.key), p); };
  /** Look at every provider: an object whose value is not what this device last kept becomes a change to send. */
  async function collect() {
    for (const p of providers.values()) {
      if (typeof p.prepare === 'function' && signedIn()) { try { await p.prepare(); } catch { /* none */ } }
      let v = null;
      try { v = p.get(); } catch { v = null; }
      if (!v) continue;
      const old = await L.get(p.kind, p.key);
      if (old && !old.dirty && JSON.stringify(old.value) === JSON.stringify(v)) continue;
      if (old && old.dirty && JSON.stringify(old.value) === JSON.stringify(v)) continue;
      await L.put({ ...(old || { rev: 0 }), id: p.key, kind: p.kind, name: p.name || p.key, value: v, dirty: true, deleted: false, updatedAt: Date.now(), provider: true });
    }
  }
  const timers = new Map();
  async function touch(kind, key) {
    const p = providers.get(kk(kind, key));
    if (!p) return;
    await collect();
    if (signedIn()) { clearTimeout(timers.get(kk(kind, key))); timers.set(kk(kind, key), setTimeout(() => { syncAll(); }, 1500)); }
  }

  let running = null, appliedNote = false;
  /** The one sync: send what changed here, take what the server answers. No rule of ours decides anything. */
  function syncAll() {
    if (running) return running;
    running = (async () => {
      const res = { ok: true, pulled: 0, pushed: 0, merged: 0, conflicts: 0, refused: 0 };
      if (!signedIn()) return { ...res, ok: false, code: 'signin' };
      try {
        await collect();
        const rows = await L.all();
        const pushes = rows.filter((r) => r.dirty).map((r) => (r.deleted ? { kind: r.kind, key: r.id, deleted: true, base: r.rev || null } : { kind: r.kind, key: r.id, name: r.name, base: r.rev || null, value: r.value }));
        const have = {};
        for (const r of rows) if (r.rev) have[r.kind + ':' + r.id] = r.rev;
        const d = await call('', { method: 'POST', body: { action: 'sync', pushes, have } });
        for (const r of d.results || []) {
          const rec = await L.get(r.kind, r.key);
          if (!rec) continue;
          if (r.ok) {
            rec.dirty = false; rec.err = '';
            if (r.state === 'deleted' || r.state === 'noop') { await L.del(rec.kind, rec.id); continue; }
            if (r.state === 'kept') rec.deleted = false;   // the server did not honour the deletion: the set comes back down
            if (r.state === 'merged') res.merged++; else if (r.state === 'conflict') res.conflicts++;
            if (['created', 'updated', 'merged', 'restored'].includes(r.state)) res.pushed++;
            if (['created', 'updated', 'same', 'restored'].includes(r.state)) rec.rev = r.rev;
            await L.put(rec);
          } else { rec.err = r.code || 'server'; res.refused++; await L.put(rec); }
        }
        for (const s of d.sets || []) {
          const rec = await L.get(s.kind, s.key);
          if (s.deleted) { if (rec && !rec.dirty) await L.del(s.kind, s.key); continue; }
          if (rec && rec.dirty) continue;   // a refused push: keep what the person has
          const p = providers.get(kk(s.kind, s.key));
          let value = s.value;
          if (p && s.value) {
            try { await p.set(s.value); const now = p.get(); if (now) value = now; } catch { /* the provider's own */ }
            if (p.kind === 'settings') appliedNote = true;
          }
          await L.put({ id: s.key, kind: s.kind, name: s.name, value, rev: s.rev, dirty: false, deleted: false, updatedAt: Date.parse(s.updated_at || '') || Date.now(), provider: !!p });
          res.pulled++;
        }
      } catch (e) { const bad = { ...res, ok: false, code: e && e.code ? e.code : 'server' }; if (bad.code !== 'signin') setStatus(bad); else emit(); return bad; }
      setStatus(res);
      return res;
    })().finally(() => { running = null; });
    return running;
  }

  const history = (kind, key) => call('?action=history&kind=' + encodeURIComponent(kind) + '&key=' + encodeURIComponent(key));
  const restore = async (kind, key, rev) => { await call('', { method: 'POST', body: { action: 'restore', kind, key, rev } }); return syncAll(); };
  const backup = async () => { const d = await call('?action=backup'); saveFile('cadcraft-account-backup-' + new Date().toISOString().slice(0, 10), JSON.stringify(d, null, 1)); return d; };
  async function restoreFile(file) {
    if (!file || file.size > 64 * 1048576) throw fail('size');
    let doc; try { doc = JSON.parse(await file.text()); } catch { throw fail('bad'); }
    const r = await call('', { method: 'POST', body: { action: 'import', backup: doc } });
    await syncAll();
    return r.results || [];
  }
  // ---- who is signed in, and signing out (the library sign-in of this tab) ----
  async function me(force = false) {
    if (meCache && !force) return meCache;
    if (deskOf()) {
      let r;
      try { r = await deskOf().cloud.request({ method: 'GET', path: '/api/v1/me' }); } catch { throw fail('network'); }
      let j = null; try { j = r.json(); } catch { /* not JSON */ }
      if (r.status === 401) { dState = { state: 'signed_out' }; emit(); throw fail('signin'); }
      if (r.status < 200 || r.status > 299 || !j || !j.data || !j.data.user) throw fail('server');
      meCache = j.data.user;
      return meCache;
    }
    const tk = token();
    if (!tk) throw fail('signin');
    let res;
    try { res = await (fetchFn || fetch)('/api/v1/me', { headers: { Accept: 'application/json', Authorization: 'Bearer ' + tk }, credentials: 'omit' }); } catch { throw fail('network'); }
    let j = null; try { j = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401) { try { const s = ss(); if (s) s.removeItem(KEY); } catch { /* blocked */ } throw fail('signin'); }
    if (!res.ok || !j || !j.data || !j.data.user) throw fail('server');
    meCache = j.data.user;
    return meCache;
  }
  /** Revoke this tab's library token and forget it. Everything kept on this device stays; it just stops syncing until the next sign-in. */
  async function signOut() {
    if (deskOf()) { try { dState = await deskOf().account.signOut(); } catch { dState = { state: 'signed_out' }; } meCache = null; emit(); return; }
    const tk = token();
    if (tk) { try { await (fetchFn || fetch)('/api/v1/logout', { method: 'POST', headers: { Accept: 'application/json', Authorization: 'Bearer ' + tk }, credentials: 'omit' }); } catch { /* offline: the token is forgotten here anyway */ } }
    try { const s = ss(); if (s) { s.removeItem(KEY); s.setItem(OUT_KEY, '1'); } } catch { /* blocked */ }
    meCache = null;
    emit();
  }
  const keysFor = async () => (await call('?action=keys&app=' + encodeURIComponent(slug))).keys || null;

  // ---- collections: named sets the app manages (palettes, material sets) ----
  const sets = (kind) => ({
    async list() { return (await L.all()).filter((r) => r.kind === kind && !r.deleted).sort((a, b) => b.updatedAt - a.updatedAt); },
    async save(name, value, id = null) {
      const rows = await L.all(), same = id ? rows.find((x) => x.kind === kind && x.id === id) : rows.find((x) => x.kind === kind && !x.deleted && x.name === name);
      const rec = { ...(same || { id: uid(), kind, rev: 0 }), name, value, dirty: true, deleted: false, updatedAt: Date.now() };
      await L.put(rec); emit();
      if (signedIn()) syncAll();
      return rec.id;
    },
    async remove(id) { const r = await L.get(kind, id); if (!r) return; if (r.rev) { r.deleted = true; r.dirty = true; await L.put(r); } else await L.del(kind, id); emit(); if (signedIn()) syncAll(); },
  });

  if (deskOf()) { refreshDesk(); if (typeof addEventListener === 'function') addEventListener('focus', () => { refreshDesk(); }); }   // read the shell's sign-in now and whenever the window comes back
  return { bearer: token, slug, register, touch, sets, syncAll, status, signedIn, signIn, autoConnect, signOut, me, backup, restoreFile, history, restore, keysFor, collect, providers, store: L, call, onChange: (f) => { listeners.add(f); return () => listeners.delete(f); }, appliedNote: () => appliedNote, clearApplied: () => { appliedNote = false; emit(); } };
}

function saveFile(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) + '.json';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const why = (code) => t(code === 'bad' ? 'err_bad' : ['signin', 'closed', 'size', 'network'].includes(code) ? 'err_' + code : 'err_server');
const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (k === 'class') n.className = v; else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v); else if (k === 'style') n.setAttribute('style', v); else if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, String(v)); }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};

// ---------------------------------------------------------------- the dialog over a collection (palettes, material sets)
function openSets(acc, spec) {
  const status = h('p', { class: 'shell-hint-text', role: 'status' }), list = h('div', { style: 'display:flex;flex-direction:column;gap:.25rem' });
  const nameIn = h('input', { type: 'text', class: 'field-cc', maxlength: 80, spellcheck: false, autocomplete: 'off', value: spec.nameOf ? spec.nameOf() : '' });
  const pick = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const signRow = h('div', {});
  const say = (s) => { status.textContent = s; };
  const coll = acc.sets(spec.kind);
  const badge = (l) => (l.err ? t('state_refused') : !acc.signedIn() ? t('state_local') : l.dirty || !l.rev ? t('state_wait') : t('state_synced'));
  async function render() {
    const rows = await coll.list();
    signRow.replaceChildren(...(acc.signedIn() ? [] : [h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: () => acc.signIn(() => doSync()) }, t('signin'))]));
    list.replaceChildren(...rows.map((l) => {
      const useB = h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: async () => { try { const ok = spec.fromFile(l.value); if (!ok) { say(t('err_bad')); return; } await spec.use(ok, l.name); say(t('used', { name: l.name })); } catch (e) { say(why(e && e.code)); } } }, spec.useLabel || t('use'));
      const kids = [h('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis' }, l.name), h('span', { class: 'shell-hint-text' }, badge(l)), useB];
      const more = h('div', { style: 'display:none;flex-direction:column;gap:.125rem;margin:.125rem 0 .375rem 1rem' });
      if (acc.signedIn() && l.rev) {
        kids.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: async () => {
          if (more.style.display === 'flex') { more.style.display = 'none'; return; }
          more.style.display = 'flex'; more.replaceChildren(h('span', { class: 'shell-hint-text' }, t('syncing')));
          try {
            const hs = await acc.history(l.kind, l.id);
            more.replaceChildren(...hs.revisions.map((r) => h('div', { style: 'display:flex;gap:.5rem;align-items:center' },
              h('span', { style: 'flex:1' }, t('rev', { rev: r.rev, when: when(Date.parse(r.at)), kb: Math.max(1, Math.round(r.bytes / 1024)) }) + (r.rev === hs.current ? ' · ' + t('rev_now') : '')),
              h('button', { type: 'button', class: 'btn-line btn-xs-cc', disabled: r.deleted || r.rev === hs.current, onclick: async () => { try { await acc.restore(l.kind, l.id, r.rev); await render(); say(t('restored', { rev: r.rev })); } catch (e) { say(why(e && e.code)); } } }, t('restore')))));
          } catch (e) { more.replaceChildren(h('span', { class: 'shell-hint-text' }, why(e && e.code))); }
        } }, t('history')));
      }
      kids.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc btn-danger', 'aria-label': t('delete') + ' ' + l.name, onclick: async () => { await coll.remove(l.id); await render(); } }, t('delete')));
      return h('div', {}, h('div', { style: 'display:flex;gap:.5rem;align-items:center;flex-wrap:wrap' }, ...kids), more);
    }));
    if (!rows.length) say(acc.signedIn() ? t('none') : t('none_local'));
  }
  async function doSync() {
    if (!acc.signedIn()) { await render(); return; }
    say(t('syncing'));
    const r = await acc.syncAll();
    await render();
    say(r.ok ? (r.refused ? t('err_size') : t('synced')) : why(r.code));
  }
  const dlg = h('dialog', { 'aria-labelledby': 'cc-sync-sets-h' });
  const close = () => { dlg.close(); };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.append(
    h('div', { class: 'dlg-head-cc' }, h('h2', { id: 'cc-sync-sets-h', style: 'flex:1;margin:0' }, spec.title), h('button', { type: 'button', class: 'btn-icon-cc', 'aria-label': t('close'), onclick: close }, h('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' }))),
    h('div', { class: 'dlg-body-cc', style: 'display:flex;flex-direction:column;gap:.5rem;min-width:min(30rem,80vw)' },
      h('p', { class: 'shell-hint-text' }, spec.intro || ''), status, list, signRow,
      h('label', {}, t('name')), nameIn,
      h('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: async () => { const v = await spec.current(); if (!v) { say(t('nothing')); return; } await coll.save(nameIn.value.trim() || (spec.nameOf ? spec.nameOf() : spec.kind), v); await render(); say(t('saved')); } }, t('save')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: async () => { const v = await spec.current(); if (!v) { say(t('nothing')); return; } const name = nameIn.value.trim() || (spec.nameOf ? spec.nameOf() : spec.kind); saveFile(name, JSON.stringify({ cadcraft: spec.kind, version: 1, name, value: v }, null, 1)); } }, t('export')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: () => pick.click() }, t('import')), pick),
      h('p', { class: 'shell-hint-text' }, t('where'))),
    h('div', { class: 'dlg-foot-cc' }, h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: close }, t('close'))));
  pick.addEventListener('change', async () => {
    const f = pick.files[0]; pick.value = '';
    if (!f) return;
    try {
      if (f.size > 16 * 1048576) { say(t('err_size')); return; }
      const j = JSON.parse(await f.text()), v = spec.fromFile(j && j.cadcraft === spec.kind ? j.value : j);
      if (!v) { say(t('err_bad')); return; }
      await spec.use(v, (j && j.name) || f.name.replace(/\.json$/i, ''));
      say(t('used', { name: (j && j.name) || f.name }));
    } catch { say(t('err_bad')); }
  });
  document.body.append(dlg);
  dlg.showModal();
  render().then(() => { if (acc.signedIn()) doSync(); });
}

// ---------------------------------------------------------------- Settings › Global › Your account
async function fillAccount(acc, set) {
  if (!set) return;
  const site = /(^|\.)getcadcraft\.com$/.test(location.hostname) ? '' : 'https://getcadcraft.com';   // a packed edition or Studio has no account pages of its own
  set.replaceChildren();
  const who = h('p', { role: 'status' }), msg = h('p', { class: 'shell-hint-text', role: 'status' });
  const profile = h('a', { class: 'btn-line btn-sm-cc', href: site + '/account/profile', target: '_blank', rel: 'noopener' }, t('acct_profile'));
  const manage = h('a', { class: 'btn-line btn-sm-cc', href: site + '/account', target: '_blank', rel: 'noopener' }, t('acct_manage'));
  const outB = h('button', { type: 'button', class: 'btn-line btn-sm-cc btn-danger' }, t('acct_signout')), inB = h('button', { type: 'button', class: 'btn-line btn-sm-cc' }, t('signin'));
  set.append(h('legend', {}, t('acct_legend')), who, h('div', { class: 'shell-btns' }, profile, manage, outB, inB), msg);
  async function paint() {
    const up = acc.signedIn();
    outB.hidden = !up; inB.hidden = up; profile.hidden = !up; manage.hidden = !up;
    if (!up) { who.textContent = t('acct_out'); return; }
    who.textContent = t('acct_loading');
    try { const u = await acc.me(); who.textContent = t('acct_as', { name: u.name || u.email, email: u.email }); msg.textContent = ''; }
    catch (e) { if (acc.signedIn()) who.textContent = t('acct_fail'); else paint(); }
  }
  outB.addEventListener('click', async () => { outB.disabled = true; await acc.signOut(); outB.disabled = false; await paint(); msg.textContent = t('acct_signed_out'); });
  inB.addEventListener('click', () => acc.signIn(() => { paint(); }));
  acc.onChange(() => { paint(); });
  set.addEventListener('pointerenter', () => { if (acc.signedIn()) paint(); });
  set.hidden = false;
  await paint();
}

// ---------------------------------------------------------------- Settings › Global › Account sync
async function fillGlobal(acc, set) {
  if (!set) return;
  set.replaceChildren();
  const legend = h('legend', {}, t('legend'));
  const lastEl = h('p', { role: 'status' }), msgEl = h('p', { class: 'shell-hint-text', role: 'status' }), whatEl = h('ul', { class: 'shell-hint-text', style: 'margin:.25rem 0 .5rem 1.25rem;padding:0' });
  const applied = h('p', { class: 'shell-hint-text' }, t('applied'), ' ', h('button', { type: 'button', class: 'btn-line btn-xs-cc', onclick: () => location.reload() }, t('reload')));
  applied.hidden = true;
  const nowB = h('button', { type: 'button', class: 'btn-line btn-sm-cc' }, t('now')), inB = h('button', { type: 'button', class: 'btn-line btn-sm-cc' }, t('signin'));
  const bkB = h('button', { type: 'button', class: 'btn-line btn-sm-cc' }, t('backup')), rsB = h('button', { type: 'button', class: 'btn-line btn-sm-cc' }, t('restorefile'));
  const rsF = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  set.append(legend, h('p', { class: 'shell-hint-text' }, t('hint')), lastEl, h('div', { class: 'shell-btns' }, nowB, inB, bkB, rsB, rsF), msgEl, applied, h('p', { class: 'shell-hint-text' }, t('what')), whatEl);
  const label = (r) => (r.kind === 'settings' ? (r.id === 'global' ? t('obj_global') : t('obj_app', { app: r.id.replace(/^app-/, '') })) : r.kind === 'colors' ? t('obj_colors') : r.name);
  const state = (r) => (r.err ? t('state_refused') : !acc.signedIn() ? t('state_local') : r.dirty || !r.rev ? t('state_wait') : t('state_synced'));
  async function paint() {
    const st = acc.status(), up = acc.signedIn();
    lastEl.textContent = st.lastSyncedAt ? t('last', { when: when(st.lastSyncedAt) }) : t('never');
    nowB.disabled = !up; bkB.disabled = !up; rsB.disabled = !up; inB.hidden = up;
    if (!up) msgEl.textContent = t('signed_out'); else if (st.lastCode) msgEl.textContent = why(st.lastCode);
    applied.hidden = !acc.appliedNote();
    const rows = await acc.store.all();
    const single = rows.filter((r) => (r.kind === 'settings' || r.kind === 'colors') && !r.deleted).sort((a, b) => (a.id === 'global' ? -1 : b.id === 'global' ? 1 : a.id.localeCompare(b.id)));
    const n = (k) => rows.filter((r) => r.kind === k && !r.deleted).length;
    whatEl.replaceChildren(...single.map((r) => h('li', {}, label(r) + ' — ' + state(r))),
      ...(n('palette') ? [h('li', {}, t('obj_palette', { n: n('palette') }))] : []), ...(n('materials') ? [h('li', {}, t('obj_materials', { n: n('materials') }))] : []));
  }
  const errOr = (e) => why(e && e.code);
  nowB.addEventListener('click', async () => { msgEl.textContent = t('syncing'); nowB.disabled = true; const r = await acc.syncAll(); await paint(); msgEl.textContent = r.ok ? t('result', r) + (r.refused ? ' ' + t('refused', { n: r.refused }) : '') : why(r.code); });
  inB.addEventListener('click', () => acc.signIn(async () => { await paint(); nowB.click(); }));
  bkB.addEventListener('click', async () => { try { const d = await acc.backup(); msgEl.textContent = t('backup_done', { n: (d.sets || []).length }); } catch (e) { msgEl.textContent = errOr(e); } });
  rsB.addEventListener('click', () => rsF.click());
  rsF.addEventListener('change', async () => { const f = rsF.files[0]; rsF.value = ''; if (!f) return; msgEl.textContent = t('syncing'); try { const r = await acc.restoreFile(f); await paint(); msgEl.textContent = t('restorefile_done', { n: r.filter((x) => x.ok).length }); } catch (e) { msgEl.textContent = errOr(e); } });
  acc.onChange(() => { paint(); });
  set.addEventListener('pointerenter', paint);
  set.hidden = false;
  await collectSafe(acc);
  await paint();
}
async function collectSafe(acc) { try { await acc.collect(); } catch { /* the page's own */ } }

// ---------------------------------------------------------------- the page: the shell's own providers and the global object
function settingsProvider(acc, slug, section, opts = {}) {
  const omit = opts.omit || {};
  let allowed = null;
  const read = () => {
    const keys = {};
    for (const k of allowed || []) {
      let v = null; try { v = localStorage.getItem(k); } catch { v = null; }
      if (typeof v !== 'string') continue;
      if (omit[k]) { try { const o = JSON.parse(v); if (o && typeof o === 'object' && !Array.isArray(o)) { for (const p of omit[k]) delete o[p]; v = JSON.stringify(o); } } catch { /* not JSON: whole */ } }
      keys[k] = v;
    }
    return Object.keys(keys).length ? { keys } : null;
  };
  return {
    kind: 'settings', key: section, name: section === 'global' ? 'Global settings' : 'Settings of ' + slug,
    async prepare() { if (allowed) return; try { const k = await acc.keysFor(); allowed = (k && k[section === 'global' ? 'global' : 'app']) || []; } catch { /* signed out or closed: asked again later */ } },
    get() { return allowed ? read() : null; },
    set(value) {
      const written = [];
      for (const [k, v] of Object.entries((value && value.keys) || {})) {
        if (!(allowed || []).includes(k) || typeof v !== 'string') continue;
        let out = v;
        if (omit[k]) { try { const mine = JSON.parse(localStorage.getItem(k) || '{}'), theirs = JSON.parse(v); for (const p of omit[k]) if (mine && p in mine) theirs[p] = mine[p]; out = JSON.stringify(theirs); } catch { /* whole */ } }
        let old = null; try { old = localStorage.getItem(k); } catch { old = null; }
        if (old === out) continue;
        try { localStorage.setItem(k, out); written.push([k, out, old]); } catch { /* blocked or full */ }
      }
      for (const [k, nv, ov] of written) { try { window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: nv, oldValue: ov, storageArea: localStorage, url: location.href })); } catch { /* none */ } }
      if (written.length && opts.applied) { try { opts.applied(); } catch { /* the app's own */ } }
    },
  };
}

function appSlug() {
  try { const c = JSON.parse(document.getElementById('cc-addons-account').textContent); if (c && c.app) return String(c.app); } catch { /* none */ }
  const m = location.pathname.match(/^\/(?:lab|use|use-stage|try|app)\/([a-z]+)/);
  return m ? m[1] : 'cadcraft';
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.ccAccountSync) {
  const slug = appSlug();
  const acc = createAccountSync({ app: slug });
  const api = {
    ...acc,
    openSets: (spec) => openSets(acc, spec),
    registerSettings: (s, opts) => { acc.register(settingsProvider(acc, s, 'app-' + s, opts)); },
  };
  window.ccAccountSync = api;
  const g = settingsProvider(acc, slug, 'global'), a = settingsProvider(acc, slug, 'app-' + slug);
  acc.register(g); acc.register(a);
  const start = async () => {
    await fillAccount(acc, document.querySelector('[data-account-info-set]'));
    await fillGlobal(acc, document.querySelector('[data-account-sync-set]'));
    if (await acc.autoConnect()) { await fillAccount(acc, document.querySelector('[data-account-info-set]')); acc.syncAll(); }
    // later: when the tab comes back, and every ten minutes while it is open
    document.addEventListener('visibilitychange', async () => { if (!document.hidden && (acc.signedIn() || await acc.autoConnect())) acc.syncAll(); });
    setInterval(() => { if (!document.hidden && acc.signedIn()) acc.syncAll(); }, 10 * 60 * 1000);
    // a settings change in this tab: look again a moment after the last storage write
    let to = 0;
    window.addEventListener('beforeunload', () => { try { acc.collect(); } catch { /* leaving */ } });
    setInterval(() => { clearTimeout(to); to = setTimeout(() => { if (acc.signedIn()) collectSafe(acc); }, 0); }, 120 * 1000);
  };
  // MW.1685: a copy whose host file holds settings keeps them apart from the person's own, so none of it goes to or from an account
  const ready = async () => { if (window.ccHost) { await window.ccHostReady; if (window.ccHost.apart) return; } window.dispatchEvent(new CustomEvent('cc-account-sync-ready')); start(); };
  if (document.readyState === 'complete') ready(); else window.addEventListener('load', ready, { once: true });
}
