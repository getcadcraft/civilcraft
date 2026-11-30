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
.myobj-dlg{max-width:min(760px,96vw);width:100%;padding:0;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px;background:var(--bs-body-bg,var(--bg,Canvas));color:var(--bs-body-color,var(--ink,CanvasText));font:14px/1.4 system-ui,sans-serif}
.myobj-dlg::backdrop{background:rgba(0,0,0,.4)}
.myobj-in{display:flex;flex-direction:column;gap:10px;padding:14px 16px;max-height:86vh}
.myobj-hd{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.myobj-hd h2{margin:0;font-size:1.15rem}
.myobj-note{margin:0;opacity:.75}.myobj-count{opacity:.75;font-size:.9em}
.myobj-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.myobj-bar input[type=search]{flex:1 1 200px;min-width:0;padding:4px 8px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:4px;background:transparent;color:inherit}
.myobj-btn{padding:4px 10px;border:1px solid color-mix(in srgb,currentColor 40%,transparent);border-radius:4px;background:transparent;color:inherit;cursor:pointer;font:inherit}
.myobj-btn:hover{background:color-mix(in srgb,currentColor 10%,transparent)}.myobj-btn.primary{background:var(--bs-primary,#2563eb);color:#fff;border-color:transparent}
.myobj-btn[disabled]{opacity:.5;cursor:default}
.myobj-list{list-style:none;margin:0;padding:0;overflow:auto;display:grid;gap:8px;min-height:60px}
.myobj-card{display:flex;gap:10px;align-items:center;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:6px;padding:6px 8px}
.myobj-prev{flex:0 0 84px;height:64px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:4px;overflow:hidden;color:#555;font-size:.75em}
.myobj-prev img{max-width:100%;max-height:100%}
.myobj-meta{flex:1 1 auto;min-width:0}.myobj-name{font-weight:600;overflow-wrap:anywhere}.myobj-sub{opacity:.75;font-size:.88em;overflow-wrap:anywhere}
.myobj-badge{display:inline-block;margin-left:6px;padding:0 6px;border-radius:9px;border:1px solid color-mix(in srgb,currentColor 40%,transparent);font-size:.78em;font-weight:400}
.myobj-act{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.myobj-say{min-height:1.3em;margin:0}.myobj-say.err{color:var(--bs-danger,#b91c1c)}
.myobj-ft{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap}
`;

export function mountMyObjects({ app, doc = document, t = null, status = null, uses = [], accepts = [] } = {}) {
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
  $.q = el('input', { type: 'search', maxLength: 200, 'aria-label': say('myobj.search.label'), placeholder: say('myobj.search.label'), 'data-myobj-q': '' });
  $.go = el('button', { type: 'submit', className: 'myobj-btn' }, say('myobj.search'));
  $.bar = el('form', { className: 'myobj-bar', onsubmit: (e) => { e.preventDefault(); q = $.q.value.trim(); refresh(); } }, $.q, $.go);
  $.file = el('input', { type: 'file', multiple: true, hidden: true, accept: ['.json', ...accepts.map((a) => a.pick)].join(','), 'data-myobj-file': '' });
  $.file.addEventListener('change', async () => { const fs = [...$.file.files]; $.file.value = ''; if (fs.length) await keepFiles(fs); });
  $.keep = el('button', { type: 'button', className: 'myobj-btn', title: say('myobj.keep.help'), 'data-myobj-keep': '', onClick: () => $.file.click() }, say('myobj.keep'));
  $.sign = el('button', { type: 'button', className: 'myobj-btn primary', 'data-myobj-signin': '', onClick: signIn }, say('myobj.signin'));
  $.out = el('button', { type: 'button', className: 'myobj-btn', 'data-myobj-signout': '', onClick: () => { token = null; ls.set(KEY, null); cards = []; render(); } }, say('myobj.signout'));
  $.list = el('ul', { className: 'myobj-list', 'data-myobj-list': '' });
  $.intro = el('p', { className: 'myobj-note', 'data-myobj-intro': '' });
  const x = el('button', { type: 'button', className: 'myobj-btn', 'data-myobj-close': '', onClick: () => close() }, say('myobj.close'));
  $.dlg = el('dialog', { className: 'myobj-dlg', 'data-myobj': '', 'aria-label': say('myobj.title') },
    el('div', { className: 'myobj-in' }, el('div', { className: 'myobj-hd' }, el('h2', {}, say('myobj.title')), $.count),
      $.intro, $.bar, $.list, $.say, el('div', { className: 'myobj-ft' }, el('span', { className: 'myobj-bar' }, $.keep, $.sign, $.out, $.file), x)));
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

  function card(c) {
    const busy = (b, on) => { b.disabled = on; };
    const acts = el('div', { className: 'myobj-act' });
    for (const u of uses) {
      const b = el('button', { type: 'button', className: 'myobj-btn primary', title: u.title || '', 'data-myobj-use': u.id }, u.label);
      b.addEventListener('click', async () => {
        busy(b, true); tell(say('myobj.use.busy'));
        const io = { item: () => client().itemJson(c.uuid, c.version), preview: () => client().previewText(c.preview_url), close };
        try { const r = await u.run(c, io); tell(typeof r === 'string' ? r : ''); } catch (e) { tell(e && e.message ? e.message : String(e), true); } finally { busy(b, false); }
      });
      acts.append(b);
    }
    const rm = el('button', { type: 'button', className: 'myobj-btn', 'data-myobj-remove': '' }, say('myobj.remove'));
    rm.addEventListener('click', () => {
      const yes = el('button', { type: 'button', className: 'myobj-btn primary', 'data-myobj-remove-yes': '' }, say('myobj.remove.yes'));
      const no = el('button', { type: 'button', className: 'myobj-btn' }, say('myobj.remove.no'));
      const ask = el('span', { className: 'myobj-sub' }, say('myobj.remove.ask', { name: c.name }) + ' ');
      acts.replaceChildren(ask, yes, no);
      no.addEventListener('click', () => render());
      yes.addEventListener('click', async () => {
        try { await client().remove(c.uuid); cards = cards.filter((k) => k !== c); total = Math.max(0, total - 1); tell(say('myobj.removed', { name: c.name })); render(); }
        catch (e) { tell(e.message, true); render(); }
      });
    });
    acts.append(rm);
    const sub = [c.maker, c.model].filter(Boolean).join(' ');
    return el('li', { className: 'myobj-card', 'data-myobj-card': c.uuid },
      previewBox(c),
      el('div', { className: 'myobj-meta' },
        el('div', { className: 'myobj-name' }, c.name || '-', el('span', { className: 'myobj-badge' }, say('myobj.private'))),
        sub ? el('div', { className: 'myobj-sub' }, sub) : null,
        el('div', { className: 'myobj-sub' }, [c.category, say('myobj.version', { v: c.version })].filter(Boolean).join(' - '))),
      acts);
  }

  function render() {
    const on = !!token && !closed;
    $.intro.textContent = !token ? say('myobj.signin.intro') : closed ? say('myobj.closed') : say('myobj.intro');
    $.bar.hidden = !on; $.keep.hidden = !on; $.sign.hidden = !!token; $.out.hidden = !token;
    $.count.textContent = on && total ? (limit ? say('myobj.count', { n: total, limit }) : say('myobj.count.plain', { n: total })) : '';
    if (!on) { $.list.replaceChildren(); return; }
    $.list.replaceChildren(...(cards.length ? cards.map(card) : [el('li', { className: 'myobj-note', 'data-myobj-empty': '' }, loading ? say('myobj.loading') : q ? say('myobj.nomatch') : say('myobj.empty'))]));
  }

  async function refresh() {
    if (!token) { cards = []; total = 0; render(); return; }
    const my = ++loading; render();
    try {
      const r = await client().list({ q });
      if (my !== loading) return;
      cards = r.items.map((x) => ({ uuid: x.uuid, version: +x.version || 1, name: String(x.name || ''), maker: String(x.maker || ''), model: String(x.model || ''), category: String(x.category || ''), kind: String(x.kind || ''), preview_url: x.preview_url || '' }));
      total = r.total; limit = r.limit; closed = false;
    } catch (e) { if (my !== loading) return; cards = []; total = 0; closed = !!e.closed; tell(e.message, !e.closed); }
    loading = 0; render();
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
  return { open, close, refresh, dialog: $.dlg, state: () => ({ signedIn: !!token, total, limit, cards: cards.map((c) => ({ ...c })), closed }) };
}
