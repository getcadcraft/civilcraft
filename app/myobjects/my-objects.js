/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: EN holds the English fallback of every key; a host's language file (myobj.*) says the same and wins when it has the key */
/**
 * my-objects.js: the "My objects" panel (0.12 PO.3, session sheets-detail-12): a person's own private Library objects, in an app that has no Library
 * panel of its own (DetailCraft, TakeoffCraft, MarkupCraft, SuperCad Studio). Canonical here (lib/myobjects/); each host carries a byte-identical copy in
 * <app>/dev/myobjects/ (node tools/myobjects/sync.mjs; nobody edits a copy). What stays per app: its own `uses` (what "Use" does for that app).
 * Built on the API of 0.11 PO.1: GET / POST / DELETE /api/v1/library/my-items (Bearer token from /library/connect, kept in sessionStorage only), and
 * GET /api/v1/library/items/{uuid}/{version}/item.json for one object. Nothing is stored in the app's own file. The API is closed (404) to everyone but
 * staff and lab testers until .env LIBRARY_PRIVATE=1; the panel then says so in plain words.
 *
 *   mountMyObjects({ app, doc?, t?, status?, uses?, accepts? }) → { open(), close(), refresh(), dialog, state() }
 *     app      the host's slug ('detailcraft' ...): the sign-in page and the sessionStorage key `<app>.library.token`
 *     t        the host's translate function (key, vars); a key it does not know falls back to the English here
 *     status   (text) the host's status line, called with what happened
 *     uses     [{ id, label, title?, run(card, io) → text | void }]   what "Use" does here; io = { item() → item.json, preview() → svg text, close() }
 *     accepts  [{ pick: '.json', read(file) → item | null }]            files "Keep a file" takes besides an item.json (default none)
 *   class MyObjectsClient: list, keep, remove, itemJson, previewText (Bearer; every answer is untrusted: the DOM is built from text only)
 */
import * as F from './folders.js';
import { KeepStore, sizeText } from './keep-store.js';

export const API = '/api/v1/library';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s) => UUID.test(String(s || ''));
const MAX_ITEM_BYTES = 8 * 1024 * 1024;
const TOKEN = /^ccu_[A-Za-z0-9]{20,80}$/;

const EN = {
  'myobj.title': 'My objects',
  'myobj.intro': 'Your own objects, kept private on your account: only you (and staff, for takedowns) can see them.',
  'myobj.signin.intro': 'Sign in to the library to see and keep your own objects.',
  'myobj.signin': 'Sign in to the library',
  'myobj.signout': 'Sign out of the library',
  'myobj.signed': 'Signed in to the library.',
  'myobj.signin.ended': 'The library sign-in ended. Sign in again.',
  'myobj.search': 'Search',
  'myobj.search.label': 'Search your objects by name, maker or model',
  'myobj.count': '{n} of {limit} objects',
  'myobj.count.plain': '{n} objects',
  'myobj.empty': 'You have not kept any objects yet. Choose "Keep a file" to add one.',
  'myobj.nomatch': 'No object matches.',
  'myobj.loading': 'Loading your objects...',
  'myobj.private': 'Private',
  'myobj.version': 'version {v}',
  'myobj.remove': 'Remove',
  'myobj.remove.ask': 'Remove "{name}" from My objects?',
  'myobj.remove.yes': 'Remove it',
  'myobj.remove.no': 'Keep it',
  'myobj.removed': 'Removed "{name}" from My objects.',
  'myobj.keep': 'Keep a file',
  'myobj.keep.help': 'An object file (item.json from the Library) joins My objects.',
  'myobj.kept': 'Kept "{name}" in My objects.',
  'myobj.kept.n': 'Kept {n} objects in My objects.',
  'myobj.keep.bad': '{file} is not an object file this panel keeps.',
  'myobj.keep.fail': '{file}: {why}',
  'myobj.use.busy': 'Working...',
  'myobj.close': 'Close',
  'myobj.closed': 'My objects is not open to your account yet.',
  'myobj.unreachable': 'The library could not be reached.',
  'myobj.answered': 'The library answered {status}.',
  'myobj.nopreview': 'No picture',
  'myobj.cat': 'Category',
  'myobj.folder.new': 'New folder',
  'myobj.folder.new.in': 'New folder inside',
  'myobj.folder.name': 'Folder name',
  'myobj.folder.ok': 'OK',
  'myobj.folder.cancel': 'Cancel',
  'myobj.folder.rename': 'Rename',
  'myobj.folder.remove': 'Remove folder',
  'myobj.folder.top': 'All objects (top level)',
  'myobj.folder.n': '{n} objects',
  'myobj.folder.made': 'Made the folder "{name}".',
  'myobj.folder.renamed': 'Renamed to "{name}".',
  'myobj.folder.removed': 'Removed the folder "{name}": its objects are one level up, none deleted.',
  'myobj.folder.moved': 'Moved to "{name}".',
  'myobj.folder.top.moved': 'Moved to the top level.',
  'myobj.folder.bad': 'A folder name is 1 to {part} characters, with no "/".',
  'myobj.folder.exists': 'A folder with that name is already there.',
  'myobj.folder.inside': 'A folder cannot go inside itself.',
  'myobj.folder.deep': 'Folders go {depth} levels deep at most.',
  'myobj.folder.fail': 'Could not file it: {why}',
  'myobj.folder.empty.note': 'An empty folder is kept on this computer only until it holds an object.',
  'myobj.move': 'Move to',
  'myobj.move.label': 'Move "{name}" to a folder',
  'myobj.drag.hint': 'Drag a row onto a folder, or out of this window onto the view.',
  'myobj.in': 'in {folder}',
  'myobj.keep.local': 'Keep on this computer',
  'myobj.keep.local.title': 'Store this folder\'s object files in this browser to list and use them with no connection. This computer only.',
  'myobj.keep.refresh': 'Refresh',
  'myobj.keep.refresh.title': 'Fetch the folder again from your account (needs a connection).',
  'myobj.keep.stop': 'Stop keeping',
  'myobj.keep.stop.title': 'Delete this folder\'s stored copy from this computer. Your account is not changed.',
  'myobj.keep.mark': 'On this computer {size}',
  'myobj.keep.done': 'Kept "{name}" on this computer: {n} objects, {size}.',
  'myobj.keep.refreshed': 'Refreshed "{name}": {n} objects, {size}.',
  'myobj.keep.stopped': 'Stopped keeping "{name}". The room is free again.',
  'myobj.keep.busy': 'Keeping {n} of {total}...',
  'myobj.keep.full': 'This browser has no room to keep it (or refuses to store files). Nothing was stored.',
  'myobj.keep.unavailable': 'This browser does not allow storing files here (private window or storage turned off). Nothing was stored.',
  'myobj.keep.failed': 'Could not store the files. Nothing was stored.',
  'myobj.keep.offline': 'No connection: showing the objects kept on this computer.',
  'myobj.keep.offline.only': 'Only kept folders are listed while there is no connection.',
  'myobj.keep.size': 'Kept on this computer: {size}',
  'myobj.keep.local.off': 'Not on this computer',
};
const fmt = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m));

export class MyObjectsClient {
  constructor({ token = null, fetchFn = null, onEnd = null, say = (k, v) => fmt(EN[k] || k, v) } = {}) {
    this.token = token; this.fetch = fetchFn || ((...a) => fetch(...a)); this.onEnd = onEnd; this.say = say;
  }
  async call(path, { method = 'GET', body = null } = {}) {
    const headers = { Accept: 'application/json', Authorization: 'Bearer ' + this.token };
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try { res = await this.fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'omit' }); }
    catch { throw new Error(this.say('myobj.unreachable')); }
    let json = null; try { json = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401) { this.token = null; if (this.onEnd) this.onEnd(); const e = new Error(this.say('myobj.signin.ended')); e.status = 401; throw e; }
    if (res.status === 404 && /my-items/.test(path)) { const e = new Error(this.say('myobj.closed')); e.status = 404; e.closed = true; throw e; }
    if (!res.ok || !json || json.status === 'error') {
      const msg = json && typeof json.message === 'string' && json.message ? json.message.slice(0, 300) : (json && typeof json.error === 'string' ? json.error.slice(0, 300) : this.say('myobj.answered', { status: res.status }));
      const e = new Error(msg); e.status = res.status; throw e;
    }
    return json.data ?? {};
  }
  /** → { items[], page, per, total, limit } (a plain list: data items are left out by the API) */
  async list({ q = '', page = 1, per = 48 } = {}) {
    const p = new URLSearchParams(); if (q) p.set('q', q); p.set('page', String(page)); p.set('per', String(per));
    const d = await this.call('/my-items?' + p);
    return { items: Array.isArray(d.items) ? d.items.filter((x) => x && isUuid(x.uuid)) : [], page: +d.page || 1, per: +d.per || per, total: +d.total || 0, limit: +d.limit || 0 };
  }
  /** Every object (pages of 100), with its folder: → { items[], total, limit, folders[] } */
  async listAll() {
    let page = 1, items = [], r;
    do { r = await this.list({ page, per: 100 }); items = items.concat(r.items); page++; } while (items.length < r.total && r.items.length && page <= 30);
    return { items, total: r.total, limit: r.limit };
  }
  /** File an object in a folder ("" = top level); its tags stay. */
  async file(uuid, folder, tags = []) { if (!isUuid(uuid)) throw new Error('not an object id'); return this.call('/my-items', { method: 'POST', body: { action: 'file', uuid, folder, tags } }); }
  async keep(item, sourceName = '') { return this.call('/my-items', { method: 'POST', body: { item, source_name: String(sourceName).slice(0, 160) } }); }
  async remove(uuid) { if (!isUuid(uuid)) throw new Error('not an object id'); return this.call('/my-items?uuid=' + uuid, { method: 'DELETE' }); }
  async itemJson(uuid, version) {
    if (!isUuid(uuid) || !(Number.isInteger(+version) && +version > 0)) throw new Error('not an object version');
    let res;
    try { res = await this.fetch(API + '/items/' + uuid + '/' + (+version) + '/item.json?dynamic=1', { headers: { Authorization: 'Bearer ' + this.token }, credentials: 'omit' }); }
    catch { throw new Error(this.say('myobj.unreachable')); }
    if (!res.ok) throw new Error(this.say('myobj.answered', { status: res.status }));
    const text = await res.text();
    if (text.length > MAX_ITEM_BYTES) throw new Error('the object file is larger than 8 MB');
    try { return JSON.parse(text); } catch { throw new Error('the object file is not valid'); }
  }
  /** The object's drawing (preview.svg) as text, or null (same origin only; the cookie or the token answers). */
  async previewText(url) {
    let u; try { u = new URL(String(url), location.href); } catch { return null; }
    if (u.origin !== location.origin) return null;
    try { const r = await this.fetch(u.href, { headers: { Authorization: 'Bearer ' + this.token } }); if (!r.ok) return null; const s = await r.text(); return /<svg[\s>]/.test(s) ? s : null; } catch { return null; }
  }
}

let cssDone = false;
const CSS = `
.myobj-dlg{max-width:min(760px,96vw);width:100%;padding:0}
.myobj-in{display:flex;flex-direction:column;max-height:86vh}
.myobj-body{display:flex;flex-direction:column;gap:10px;overflow:auto;min-height:0}
.myobj-hd .myobj-count{margin-right:auto}
.myobj-note{margin:0;opacity:.75}.myobj-count{opacity:.75;font-size:.9em}
.myobj-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.myobj-bar input[type=search]{flex:1 1 200px;min-width:0}
.myobj-list{list-style:none;margin:0;padding:0;overflow:auto;display:grid;gap:8px;min-height:60px}
.myobj-card{display:flex;gap:10px;align-items:center;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:6px;padding:6px 8px}
.myobj-prev{flex:0 0 84px;height:64px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:4px;overflow:hidden;color:#555;font-size:.75em}
.myobj-prev img{max-width:100%;max-height:100%}
.myobj-meta{flex:1 1 auto;min-width:0}.myobj-name{font-weight:600;overflow-wrap:anywhere}.myobj-sub{opacity:.75;font-size:.88em;overflow-wrap:anywhere}
.myobj-badge{display:inline-block;margin-left:6px;padding:0 6px;border-radius:9px;border:1px solid color-mix(in srgb,currentColor 40%,transparent);font-size:.78em;font-weight:400}
.myobj-act{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.myobj-folder{list-style:none}.myobj-sub-list{list-style:none;margin:6px 0 0 18px;display:grid;gap:8px;border-left:2px solid color-mix(in srgb,currentColor 15%,transparent);padding-left:8px}
.myobj-frow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:4px 6px;border-radius:6px;border:1px dashed transparent}
.myobj-frow.over,.myobj-topdrop.over>.myobj-frow{border-color:var(--bs-primary,#2563eb);background:color-mix(in srgb,var(--bs-primary,#2563eb) 12%,transparent)}
.myobj-tog{background:none;border:0;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:0}
.myobj-move{max-width:9em}.myobj-ask{display:block}
.myobj-card[draggable=true]{cursor:grab}
.myobj-say{min-height:1.3em;margin:0}.myobj-say.err{color:var(--bs-danger,#b91c1c)}
`;

export const VIEW_MIME = 'application/x-cadcraft-myobject';   // a row dragged out of the panel onto a host's view (a host that sets viewDrag)
const MOVE_MIME = 'application/x-cadcraft-myobject-move';

export function mountMyObjects({ app, doc = document, t = null, status = null, uses = [], accepts = [], viewDrag = false } = {}) {
  if (!app || !/^[a-z0-9-]+$/.test(app)) throw new Error('mountMyObjects: app');
  const say = (k, v) => { let r = ''; try { r = t ? t(k, v) : ''; } catch { r = ''; } return r && r !== k ? r : fmt(EN[k] || k, v); };
  const KEY = app + '.library.token';
  const ls = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* blocked */ } } };
  const readToken = () => { try { const o = JSON.parse(ls.get(KEY) || 'null'); if (o && TOKEN.test(o.token || '') && (!o.expires_at || Date.parse(o.expires_at) > Date.now())) return o.token; } catch { /* none */ } return null; };
  let token = readToken(), cards = [], total = 0, limit = 0, closed = false, q = '', loading = 0;
  const el = (tag, props = {}, ...kids) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === 'className') e.className = v; else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role') e.setAttribute(k, v === true ? '' : v); else if (k === 'onClick') e.addEventListener('click', v); else e[k] = v; }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : doc.createTextNode(String(c)));
    return e;
  };
  if (!cssDone && doc.head) { cssDone = true; doc.head.append(el('style', { 'data-myobj-css': '' }, CSS)); }
  const client = () => new MyObjectsClient({ token, onEnd: () => { token = null; ls.set(KEY, null); }, say });
  const $ = {};
  $.say = el('p', { className: 'myobj-say', role: 'status', 'aria-live': 'polite', 'data-myobj-say': '' });
  const tell = (text, bad = false) => { $.say.textContent = text || ''; $.say.className = 'myobj-say' + (bad ? ' err' : ''); if (text && status) { try { status(text); } catch { /* host line gone */ } } };
  $.count = el('span', { className: 'myobj-count', 'data-myobj-count': '' });
  $.q = el('input', { type: 'search', className: 'field-cc', maxLength: 200, 'aria-label': say('myobj.search.label'), placeholder: say('myobj.search.label'), 'data-myobj-q': '' });
  $.go = el('button', { type: 'submit', className: 'myobj-btn btn-line btn-sm-cc' }, say('myobj.search'));
  $.newf = el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc', 'data-myobj-newfolder': '', onClick: () => newFolder('') }, say('myobj.folder.new'));
  $.q.addEventListener('input', () => { q = $.q.value.trim(); render(); });
  $.bar = el('form', { className: 'myobj-bar', onsubmit: (e) => { e.preventDefault(); q = $.q.value.trim(); render(); } }, $.q, $.go, $.newf);
  $.ask = el('div', { className: 'myobj-ask', 'data-myobj-ask': '' });
  $.offl = el('p', { className: 'myobj-note', 'data-myobj-offline': '', hidden: true });
  $.file = el('input', { type: 'file', multiple: true, hidden: true, accept: ['.json', ...accepts.map((a) => a.pick)].join(','), 'data-myobj-file': '' });
  $.file.addEventListener('change', async () => { const fs = [...$.file.files]; $.file.value = ''; if (fs.length) await keepFiles(fs); });
  $.keep = el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc', title: say('myobj.keep.help'), 'data-myobj-keep': '', onClick: () => $.file.click() }, say('myobj.keep'));
  $.sign = el('button', { type: 'button', className: 'myobj-btn btn-plot btn-sm-cc', 'data-myobj-signin': '', onClick: signIn }, say('myobj.signin'));
  $.out = el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc', 'data-myobj-signout': '', onClick: () => { token = null; ls.set(KEY, null); cards = []; render(); } }, say('myobj.signout'));
  $.list = el('ul', { className: 'myobj-list', 'data-myobj-list': '' });
  $.intro = el('p', { className: 'myobj-note', 'data-myobj-intro': '' });
  const x = el('button', { type: 'button', 'data-myobj-close': '', 'aria-label': say('myobj.close'), title: say('myobj.close'), onClick: () => close() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
  $.dlg = el('dialog', { className: 'myobj-dlg', 'data-myobj': '', 'aria-label': say('myobj.title') },
    el('div', { className: 'myobj-in' }, el('div', { className: 'myobj-hd dlg-head-cc' }, el('h2', {}, say('myobj.title')), $.count, x),
      el('div', { className: 'myobj-body dlg-body-cc' }, $.intro, $.offl, $.bar, $.ask, $.list, $.say),
      el('div', { className: 'myobj-ft dlg-foot-cc' }, $.keep, $.sign, $.out, $.file)));
  $.dlg.addEventListener('cancel', () => { /* Escape closes: the dialog's own behaviour */ });
  doc.body.append($.dlg);

  function signIn() {
    const url = '/library/connect?app=' + encodeURIComponent(app);
    const onMsg = (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'cadcraft-library-token' || e.data.app !== app) return;
      if (typeof e.data.token !== 'string' || !TOKEN.test(e.data.token)) return;
      window.removeEventListener('message', onMsg);
      token = e.data.token; ls.set(KEY, JSON.stringify({ token, expires_at: e.data.expires_at || null }));
      tell(say('myobj.signed')); refresh();
    };
    window.addEventListener('message', onMsg);
    const w = window.open(url, 'cc-library-connect', 'width=600,height=720');
    if (!w) { window.removeEventListener('message', onMsg); location.assign(url); }
  }

  const previewBox = (c) => {
    const box = el('div', { className: 'myobj-prev', 'aria-hidden': 'true' });
    let u = null; try { u = c.preview_url ? new URL(String(c.preview_url), location.href) : null; } catch { u = null; }
    if (u && u.origin === location.origin && /^https?:$/.test(u.protocol)) {
      const img = el('img', { src: u.href, alt: '', loading: 'lazy' });
      img.addEventListener('error', () => box.replaceChildren(say('myobj.nopreview')));
      box.append(img);
    } else box.append(say('myobj.nopreview'));
    return box;
  };

  // ---- folders (0.14 MW.503): the folder of an object is the server's own filing (POST action:"file"); an empty folder is only a name kept here ----
  const EMPTY_KEY = 'cadcraft.myobjects.emptyfolders';
  const lsl = { get() { try { const a = JSON.parse(localStorage.getItem(EMPTY_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && F.cleanPath(x)) : []; } catch { return []; } }, set(a) { try { localStorage.setItem(EMPTY_KEY, JSON.stringify(a)); } catch { /* blocked: the folder lasts until reload */ } } };
  let empties = lsl.get(), collapsed = new Set(), offline = false, keptRecs = [], keptFolders = [], dragging = null, asking = null, busy = false;
  const store = new KeepStore();
  const setEmpties = (a) => { empties = [...new Set(a)]; lsl.set(empties); };
  const keptSet = () => new Set(keptRecs.map((r) => r.uuid));
  const folderKept = (path) => keptFolders.some((k) => F.within(path, k));
  const keptBytes = (path) => keptRecs.filter((r) => F.within(r.folder || '', path)).reduce((n, r) => n + (r.bytes || 0), 0);
  const errKey = { inside: 'myobj.folder.inside', exists: 'myobj.folder.exists', deep: 'myobj.folder.deep', folder: 'myobj.folder.bad' };
  const planErr = (r) => say(errKey[r.error] || 'myobj.folder.bad', { part: F.PART, depth: F.DEPTH });
  const loadKept = async () => { try { keptRecs = await store.all(); keptFolders = await store.folders(); } catch { keptRecs = []; keptFolders = []; } };

  /** An object's file: from the account; when there is no connection, from the copy kept on this computer. */
  async function itemOf(c) {
    if (!c.offline) {
      try { return await client().itemJson(c.uuid, c.version); }
      catch (e) { if (e.status) throw e; }
    }
    let r = null; try { r = await store.get(c.uuid); } catch { r = null; }
    if (!r || !r.text) throw new Error(say('myobj.unreachable'));
    return JSON.parse(r.text);
  }

  async function applyChanges(changes) {
    const cl = client();
    for (const ch of changes) {
      const c = cards.find((k) => k.uuid === ch.uuid); if (!c) continue;
      await cl.file(c.uuid, ch.folder, c.tags || []);
      c.folder = ch.folder;
    }
  }
  /** keep the kept copy in step with the folders: new paths for renamed folders, drop what left a kept folder */
  async function syncKept(map = (p) => p) {
    if (!keptFolders.length) return;
    const folders = [...new Set(keptFolders.map(map))];
    const recs = [];
    for (const r of keptRecs) { const c = cards.find((k) => k.uuid === r.uuid); const f = c ? c.folder || '' : map(r.folder || ''); if (folders.some((k) => F.within(f, k))) recs.push({ ...r, folder: f }); }
    try { await store.replaceAll(folders, recs); } catch { /* the old copy stays */ }
    await loadKept();
  }
  async function filing(plan, okText, map) {
    if (plan.error) { tell(planErr(plan), true); return false; }
    try {
      if (plan.changes.length) { tell(say('myobj.use.busy')); await applyChanges(plan.changes); }
      if (plan.empties) setEmpties(F.stillEmpty(cards, plan.empties));
      await syncKept(map);
      if (okText) tell(okText);
      render(); return true;
    } catch (e) { tell(say('myobj.folder.fail', { why: e.message }), true); await refresh(); return false; }
  }
  const moveObject = async (uuid, folder) => {
    const c = cards.find((k) => k.uuid === uuid); if (!c || offline) return;
    const f = F.cleanPath(folder);
    await filing(F.planMoveObject(cards, uuid, folder), f ? say('myobj.folder.moved', { name: f }) : say('myobj.folder.top.moved'));
    setEmpties(F.stillEmpty(cards, empties)); render();
  };
  const dropFolder = (from, into) => { const plan = F.planDropFolder(cards, from, into, empties); return filing(plan, say('myobj.folder.moved', { name: into || '-' }), plan.map); };

  function askName(title, initial, onOk) {
    asking = { title, initial, onOk }; render();
    const i = $.ask.querySelector('input'); if (i) { i.focus(); i.select(); }
  }
  function newFolder(parent) {
    askName(say(parent ? 'myobj.folder.new.in' : 'myobj.folder.new') + (parent ? ' "' + F.baseName(parent) + '"' : ''), '', async (name) => {
      const n = F.cleanName(name); if (!n) { tell(say('myobj.folder.bad', { part: F.PART }), true); return false; }
      const path = F.join(parent, n);
      if (F.cleanPath(path) === null) { tell(say('myobj.folder.deep', { depth: F.DEPTH }), true); return false; }
      if (F.folderPaths(cards, empties).includes(path)) { tell(say('myobj.folder.exists'), true); return false; }
      setEmpties([...empties, path]); collapsed.delete(parent); tell(say('myobj.folder.made', { name: n }) + ' ' + say('myobj.folder.empty.note')); return true;
    });
  }
  function renameFolder(path) {
    askName(say('myobj.folder.rename') + ' "' + F.baseName(path) + '"', F.baseName(path), async (name) => {
      const n = F.cleanName(name); if (!n) { tell(say('myobj.folder.bad', { part: F.PART }), true); return false; }
      const plan = F.planMoveFolder(cards, path, F.join(F.parentOf(path), n), empties);
      return filing(plan, say('myobj.folder.renamed', { name: n }), plan.map);
    });
  }
  const removeFolder = (path) => { const plan = F.planRemoveFolder(cards, path, empties); return filing(plan, say('myobj.folder.removed', { name: F.baseName(path) }), plan.map); };

  // ---- kept on this computer ----
  const storeError = (e) => say(e && e.message === 'full' ? 'myobj.keep.full' : e && e.message === 'unavailable' ? 'myobj.keep.unavailable' : 'myobj.keep.failed');
  async function keepLocal(path, again = false) {
    if (offline || busy) return;
    const objs = F.objectsIn(cards, path); busy = true;
    const cl = client(), fresh = new Map();
    try {
      let n = 0;
      for (const c of objs) {
        tell(say('myobj.keep.busy', { n: ++n, total: objs.length }));
        const item = await cl.itemJson(c.uuid, c.version), text = JSON.stringify(item);
        fresh.set(c.uuid, { uuid: c.uuid, version: c.version, card: { ...c }, folder: c.folder || '', text, bytes: new Blob([text]).size });
      }
    } catch (e) { busy = false; tell(e.message, true); return; }
    const folders = [...new Set([...keptFolders, path])];
    const recs = new Map();
    for (const r of keptRecs) { const c = cards.find((k) => k.uuid === r.uuid); if (c && folders.some((k) => F.within(c.folder || '', k)) && !F.within(c.folder || '', path)) recs.set(r.uuid, { ...r, folder: c.folder || '' }); }
    for (const [k, v] of fresh) recs.set(k, v);
    try { await store.replaceAll(folders, [...recs.values()]); }
    catch (e) { busy = false; tell(storeError(e), true); render(); return; }
    busy = false; await loadKept();
    tell(say(again ? 'myobj.keep.refreshed' : 'myobj.keep.done', { name: F.baseName(path), n: objs.length, size: sizeText(keptBytes(path)) })); render();
  }
  async function stopKeeping(path) {
    const folders = keptFolders.filter((k) => k !== path);
    const recs = keptRecs.filter((r) => folders.some((k) => F.within(r.folder || '', k)));
    try { await store.replaceAll(folders, recs); } catch (e) { tell(storeError(e), true); return; }
    await loadKept(); tell(say('myobj.keep.stopped', { name: F.baseName(path) })); render();
  }

  // ---- drag ----
  const dragOf = (e, mime) => { try { const j = JSON.parse(e.dataTransfer.getData(mime) || 'null'); return j && typeof j === 'object' ? j : null; } catch { return null; } };
  const hasMove = (e) => e.dataTransfer && [...e.dataTransfer.types].includes(MOVE_MIME);
  function dropTarget(elm, path) {
    elm.addEventListener('dragover', (e) => { if (!hasMove(e) || offline) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; elm.classList.add('over'); });
    elm.addEventListener('dragleave', () => elm.classList.remove('over'));
    elm.addEventListener('drop', (e) => {
      elm.classList.remove('over'); const d = hasMove(e) ? dragOf(e, MOVE_MIME) : null; if (!d || offline) return;
      e.preventDefault(); e.stopPropagation();
      if (d.kind === 'object') moveObject(d.uuid, path); else if (d.kind === 'folder') dropFolder(d.path, path);
    });
  }
  const closeForView = () => { if (viewDrag && dragging && dragging.kind === 'object' && $.dlg.open) $.dlg.close(); };
  $.dlg.addEventListener('dragover', (e) => { if (e.target === $.dlg) closeForView(); });   // the pointer left the panel: let the view take it

  function card(c, flat) {
    const acts = el('div', { className: 'myobj-act' });
    for (const u of uses) {
      const b = el('button', { type: 'button', className: 'myobj-btn btn-plot btn-sm-cc', title: u.title || '', 'data-myobj-use': u.id }, u.label);
      b.addEventListener('click', async () => {
        b.disabled = true; tell(say('myobj.use.busy'));
        const io = { item: () => itemOf(c), preview: () => client().previewText(c.preview_url), close };
        try { const r = await u.run(c, io); tell(typeof r === 'string' ? r : ''); } catch (e) { tell(e && e.message ? e.message : String(e), true); } finally { b.disabled = false; }
      });
      acts.append(b);
    }
    if (!offline) {
      const sel = el('select', { className: 'field-cc myobj-move', 'aria-label': say('myobj.move.label', { name: c.name }), title: say('myobj.move'), 'data-myobj-move': '' },
        el('option', { value: '', textContent: say('myobj.move') + '...' }), el('option', { value: '/', textContent: say('myobj.folder.top') }), ...F.folderPaths(cards, empties).map((p) => el('option', { value: p, textContent: p })));
      sel.addEventListener('change', () => { const v = sel.value; sel.value = ''; if (v) moveObject(c.uuid, v === '/' ? '' : v); });
      acts.append(sel);
      const rm = el('button', { type: 'button', className: 'myobj-btn btn-line btn-danger btn-sm-cc', 'data-myobj-remove': '' }, say('myobj.remove'));
      rm.addEventListener('click', () => {
        const yes = el('button', { type: 'button', className: 'myobj-btn btn-plot btn-danger btn-sm-cc', 'data-myobj-remove-yes': '' }, say('myobj.remove.yes'));
        const no = el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc' }, say('myobj.remove.no'));
        const ask = el('span', { className: 'myobj-sub' }, say('myobj.remove.ask', { name: c.name }) + ' ');
        acts.replaceChildren(ask, yes, no);
        no.addEventListener('click', () => render());
        yes.addEventListener('click', async () => {
          try { await client().remove(c.uuid); cards = cards.filter((k) => k !== c); total = Math.max(0, total - 1); await syncKept(); tell(say('myobj.removed', { name: c.name })); render(); }
          catch (e) { tell(e.message, true); render(); }
        });
      });
      acts.append(rm);
    }
    const sub = [c.maker, c.model].filter(Boolean).join(' ');
    const li = el('li', { className: 'myobj-card', 'data-myobj-card': c.uuid, draggable: 'true' },
      previewBox(c),
      el('div', { className: 'myobj-meta' },
        el('div', { className: 'myobj-name' }, c.name || '-', el('span', { className: 'myobj-badge' }, say('myobj.private')),
          keptSet().has(c.uuid) ? el('span', { className: 'myobj-badge', 'data-myobj-kept': '', title: say('myobj.keep.local.title') }, say('myobj.keep.mark', { size: '' }).trim()) : null),
        sub ? el('div', { className: 'myobj-sub' }, sub) : null,
        el('div', { className: 'myobj-sub' }, [c.category, say('myobj.version', { v: c.version }), flat && c.folder ? say('myobj.in', { folder: c.folder }) : ''].filter(Boolean).join(' - '))),
      acts);
    li.addEventListener('dragstart', (e) => {
      e.stopPropagation(); dragging = { kind: 'object', uuid: c.uuid };
      e.dataTransfer.effectAllowed = 'copyMove';
      if (!offline) e.dataTransfer.setData(MOVE_MIME, JSON.stringify(dragging));
      if (viewDrag) e.dataTransfer.setData(VIEW_MIME, JSON.stringify({ uuid: c.uuid, version: c.version, name: c.name, offline: !!c.offline }));
    });
    li.addEventListener('dragend', (e) => { const was = dragging; dragging = null; if (viewDrag && was && !$.dlg.open && e.dataTransfer.dropEffect === 'none') open(); });
    return li;
  }

  function folderRow(n) {
    const kids = el('ul', { className: 'myobj-sub-list' });
    const count = F.objectsIn(cards, n.path).length, kept = folderKept(n.path);
    const open_ = !collapsed.has(n.path);
    const tog = el('button', { type: 'button', className: 'myobj-tog', 'aria-expanded': String(open_), 'data-myobj-toggle': '', title: n.path, onClick: () => { if (collapsed.has(n.path)) collapsed.delete(n.path); else collapsed.add(n.path); render(); } },
      el('i', { className: 'bi ' + (open_ ? 'bi-folder2-open' : 'bi-folder'), 'aria-hidden': 'true' }), ' ', el('span', { className: 'myobj-fname' }, n.name));
    const btn = (label, attr, fn, title, danger) => el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc' + (danger ? ' btn-danger' : ''), title: title || '', [attr]: '', onClick: fn }, label);
    const acts = el('div', { className: 'myobj-act' });
    if (!offline) {
      acts.append(btn('+', 'data-myobj-newin', () => newFolder(n.path), say('myobj.folder.new.in') + ' "' + n.name + '"'), btn(say('myobj.folder.rename'), 'data-myobj-folder-rename', () => renameFolder(n.path)), btn(say('myobj.folder.remove'), 'data-myobj-folder-remove', () => removeFolder(n.path), '', true));
      if (!kept) acts.append(btn(say('myobj.keep.local'), 'data-myobj-keep-local', () => keepLocal(n.path), say('myobj.keep.local.title')));
      else acts.append(btn(say('myobj.keep.refresh'), 'data-myobj-keep-refresh', () => keepLocal(n.path, true), say('myobj.keep.refresh.title')), btn(say('myobj.keep.stop'), 'data-myobj-keep-stop', () => stopKeeping(n.path), say('myobj.keep.stop.title')));
    }
    const head = el('div', { className: 'myobj-frow', 'data-myobj-dropfolder': n.path, draggable: offline ? null : 'true' }, tog, el('span', { className: 'myobj-count' }, say('myobj.folder.n', { n: count })),
      kept ? el('span', { className: 'myobj-badge', 'data-myobj-folder-kept': n.path, title: say('myobj.keep.size', { size: sizeText(keptBytes(n.path)) }) }, say('myobj.keep.mark', { size: sizeText(keptBytes(n.path)) })) : null, acts);
    head.addEventListener('dragstart', (e) => { e.stopPropagation(); dragging = { kind: 'folder', path: n.path }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData(MOVE_MIME, JSON.stringify(dragging)); });
    head.addEventListener('dragend', () => { dragging = null; });
    dropTarget(head, n.path);
    if (open_) { for (const ch of n.children) kids.append(folderRow(ch)); for (const c of n.objects) kids.append(card(c)); }
    return el('li', { className: 'myobj-folder', 'data-myobj-folder': n.path }, head, open_ ? kids : null);
  }

  function render() {
    const on = !!token && !closed;
    $.intro.textContent = !token ? say('myobj.signin.intro') : closed ? say('myobj.closed') : say('myobj.intro');
    $.bar.hidden = !on; $.keep.hidden = !on || offline; $.newf.hidden = !on || offline; $.sign.hidden = !!token; $.out.hidden = !token;
    $.count.textContent = on && total ? (limit && !offline ? say('myobj.count', { n: total, limit }) : say('myobj.count.plain', { n: total })) : '';
    $.offl.hidden = !(on && offline); $.offl.textContent = on && offline ? say('myobj.keep.offline') + ' ' + say('myobj.keep.offline.only') : '';
    if (!on) { $.list.replaceChildren(); $.ask.replaceChildren(); return; }
    if (asking) {
      const i = el('input', { type: 'text', className: 'field-cc', maxLength: 80, value: asking.initial, 'aria-label': say('myobj.folder.name'), placeholder: say('myobj.folder.name'), 'data-myobj-ask-input': '' });
      const go = async () => { const a = asking; if (await a.onOk(i.value)) { if (asking === a) asking = null; render(); } };
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); asking = null; render(); } });
      $.ask.replaceChildren(el('div', { className: 'myobj-bar' }, el('strong', {}, asking.title), i, el('button', { type: 'button', className: 'myobj-btn btn-plot btn-sm-cc', 'data-myobj-ask-ok': '', onClick: go }, say('myobj.folder.ok')), el('button', { type: 'button', className: 'myobj-btn btn-line btn-sm-cc', onClick: () => { asking = null; render(); } }, say('myobj.folder.cancel'))));
    } else $.ask.replaceChildren();
    if (q) {
      const hits = F.search(cards, q);
      $.list.replaceChildren(...(hits.length ? hits.map((c) => card(c, true)) : [el('li', { className: 'myobj-note', 'data-myobj-empty': '' }, say('myobj.nomatch'))]));
      return;
    }
    if (!cards.length && !empties.length) { $.list.replaceChildren(el('li', { className: 'myobj-note', 'data-myobj-empty': '' }, loading ? say('myobj.loading') : say('myobj.empty'))); return; }
    const tree = F.buildTree(cards, offline ? [] : empties);
    const top = el('li', { className: 'myobj-folder myobj-topdrop', 'data-myobj-droptop': '' }, el('div', { className: 'myobj-frow' }, el('i', { className: 'bi bi-collection', 'aria-hidden': 'true' }), ' ', el('span', { className: 'myobj-fname' }, say('myobj.folder.top'))));
    dropTarget(top, '');
    $.list.replaceChildren(...(offline ? [] : [top]), ...tree.children.map(folderRow), ...tree.objects.map((c) => card(c)));
  }

  async function refresh() {
    if (!token) { cards = []; total = 0; render(); return; }
    const my = ++loading; render();
    try {
      const r = await client().listAll();
      if (my !== loading) return;
      cards = r.items.map((x) => ({ uuid: x.uuid, version: +x.version || 1, name: String(x.name || ''), maker: String(x.maker || ''), model: String(x.model || ''), category: String(x.category || ''), kind: String(x.kind || ''), preview_url: x.preview_url || '', folder: F.cleanPath(x.folder) || '', tags: Array.isArray(x.tags) ? x.tags.map(String) : [] }));
      total = r.total; limit = r.limit; closed = false; offline = false;
      setEmpties(F.stillEmpty(cards, empties));
    } catch (e) {
      if (my !== loading) return;
      cards = []; total = 0; closed = !!e.closed; offline = false;
      if (!e.status && !e.closed) {   // no connection: the folders kept on this computer
        await loadKept();
        if (keptRecs.length) { offline = true; cards = keptRecs.map((r) => ({ ...r.card, folder: r.folder || '', offline: true })); total = cards.length; tell(say('myobj.keep.offline')); loading = 0; render(); return; }
      }
      tell(e.message, !e.closed);
    }
    await loadKept(); loading = 0; render();
  }

  async function keepFiles(files) {
    let n = 0, last = '';
    for (const f of files) {
      let item = null;
      try {
        const extra = accepts.find((a) => f.name.toLowerCase().endsWith(String(a.pick).toLowerCase()));
        if (extra) item = await extra.read(f);
        else if (f.size <= MAX_ITEM_BYTES) { const j = JSON.parse(await f.text()); if (j && typeof j === 'object' && j.format === 'cadcraft-library-item') item = j; }
      } catch { item = null; }
      if (!item) { tell(say('myobj.keep.bad', { file: f.name }), true); continue; }
      try { await client().keep(item, f.name); n++; last = String(item.name || f.name); }
      catch (e) { tell(say('myobj.keep.fail', { file: f.name, why: e.message }), true); if (e.status === 401 || e.closed) break; }
    }
    if (n) tell(n === 1 ? say('myobj.kept', { name: last }) : say('myobj.kept.n', { n }));
    await refresh();
  }

  function open() { token = readToken() || token; closed = false; if (!$.dlg.open) $.dlg.showModal(); tell(''); render(); refresh(); }
  function close() { if ($.dlg.open) $.dlg.close(); }
  render();
  return { open, close, refresh, dialog: $.dlg, item: (c) => itemOf(c), state: () => ({ signedIn: !!token, total, limit, cards: cards.map((c) => ({ ...c })), closed, offline, folders: F.folderPaths(cards, empties), kept: keptFolders.slice() }) };
}
