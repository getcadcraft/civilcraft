/* SPDX-License-Identifier: Apache-2.0 */
/*
 * help-panel.js — the in-app help (docs/HELP-SPEC.md). Loaded by app-shell.inc on every app page.
 * The topics come from the build's own compiled help module, import('app-help') through the
 * build's import map, so they match the version running and work with no connection.
 *
 * Opens with F1 (captured before the app's own keys) or any [data-help-open] button; Esc inside
 * it closes it. It is a side panel, not a dialog: the drawing stays usable beside it. Key and
 * wheel events that start inside the panel stop at its edge, so typing in the search box never
 * reaches the app's command line or shortcuts.
 *
 * window.cadcraftHelp = {open(slug?), close(), toggle()} lets an app open a topic (e.g. a HELP command); saveOffline() / removeOffline() /
 * offlineStatus() are the Offline help add-on's hooks (it saves the whole help of the person's language on the device).
 *
 * Languages (docs/LANG.md § Help): the panel's own words are shell strings (window.ccShellT, app-shell.js); the topics
 * come from help.<locale>.js beside help.js for the page's locale, then its language (es-MX, es), else help.js. A topic
 * still in English in a translated help says so (shell.help.untranslated).
 *
 * Packed editions (0.14 "Studio size", Lane H): the edition keeps only the English index (`remote: 1` in it); the other languages' indexes
 * and every topic's text come from assets/js/help-fetch.js: a saved copy on the device, else GET /api/v1/help/… on the site (data, never a
 * script), then saved. Offline with no saved copy the panel still lists the topics and says that one topic's text needs the internet once.
 */
import { detect, apply, describe, search, excerpt, LABELS, label, wnOs, wnEdition, wnVersion, wnFetch, wnLoad, wnSave, wnFresh, renderMarkdown, WN_TOKEN_RE, WN_PERSONAL_FRESH } from './help-core.js';

const T = (k, v) => (window.ccShellT ? window.ccShellT(k, v) : k);
const LOCALE = (window.ccShellT && window.ccShellT.locale()) || document.documentElement.lang || 'en';
const primary = (l) => String(l || 'en').split('-')[0];
/** Links to the website: on the site they are root-relative; the browser edition (static files anywhere) sets
 *  data-site on the panel (https://getcadcraft.com) so /tutorials… still reaches the site. */
const SITE = ((document.querySelector('[data-help-panel]') || { dataset: {} }).dataset.site || '').replace(/\/+$/, '');
const siteHref = (h) => (SITE && h.startsWith('/') ? SITE + h : h);
function siteLinks(scopeEl) {
  if (!SITE) return;
  for (const a of scopeEl.querySelectorAll('a[href^="/"]')) a.setAttribute('href', siteHref(a.getAttribute('href')));
}

const STORE = 'cadcraft.help.ctx';
const root = document.querySelector('[data-help-panel]');
const openers = document.querySelectorAll('[data-help-open]');
let help = null;           // compiled data
const extra = [];          // add-on help: [{scope, name, topics}] (cadcraftHelp.addTopics; assets/js/addons.js)
let loadError = null;
let ctx = loadCtx();       // reader context (null = show every variant)
let history = [];          // [{view, slug, scope, q}]
let returnFocus = null;

function loadCtx() {
  const auto = detect();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved === 'all') return null;
    if (saved && typeof saved === 'object') return { ...auto, os: saved.os || auto.os, browser: saved.browser || auto.browser, input: saved.input || auto.input };
  } catch (_) { /* storage blocked: use detection */ }
  return auto;
}
function saveCtx(v) {
  try { localStorage.setItem(STORE, JSON.stringify(v)); } catch (_) {}
}

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

/** help.<l>.js URLs to try for the page's locale: [locale, its language] (never English or the pseudo-locale). Each
 *  file's own ?v= comes from the offline list (#cc-offline) when it is there — the URL "Save for offline" kept —, and a
 *  locale is tried only when its file is listed (so no 404 in the console); without a list (dev shell) it is tried. */
function localeUrls() {
  const chain = [...new Set([LOCALE, primary(LOCALE)])].filter((l) => l && l !== 'en' && l !== 'en-XA');
  if (!chain.length) return [];
  let base;
  try { base = new URL(import.meta.resolve('app-help'), location.href); } catch (_) { return []; }
  let listed = null;
  try { listed = JSON.parse(document.getElementById('cc-offline').textContent).urls || null; } catch (_) { listed = null; }
  const out = [];
  for (const l of chain) {
    const u = new URL('help.' + l + '.js', base);
    if (listed) {
      const hit = listed.find((x) => x.split('?')[0] === u.pathname);
      if (hit) out.push(new URL(hit, location.href).href);
    } else {
      u.search = base.search;
      out.push(u.href);
    }
  }
  return out;
}

/** The URL a help file is asked for: the one "Save for offline" kept (with its own ?v=) when the page lists it, else this one. */
function listedUrl(u) {
  let listed = null;
  try { listed = JSON.parse(document.getElementById('cc-offline').textContent).urls || null; } catch (_) { listed = null; }
  const hit = listed && listed.find((x) => x.split('?')[0] === u.pathname);
  return hit ? new URL(hit, location.href).href : u.href;
}

let helpUrl = null;        // the file the index came from (the chunks and the search text sit beside it)
let helpLoc = 'en';
const detail = new Map();  // PERF.60: name ('c3', 'search') → Promise of the file's default export
let searchReady = false;
let remote = null;         // packed edition (0.14): {app, build} — the help text is not in the edition; help-fetch.js brings it
let hfMod = null;
/** help-fetch.js, loaded only when a packed edition needs it (an older edition or dev shell copy may not carry it: null). */
function hf() { return hfMod || (hfMod = import('./help-fetch.js').then((m) => m.default, () => null)); }
/** app + build of the build this page runs, from where its English index lives (assets/apps/<app>/<build>/help/). */
function buildOf() {
  for (const spec of ['app-help-en', 'app-help']) {
    try {
      const m = /\/assets\/apps\/([a-z0-9-]+)\/([^/]+)\/help\//.exec(new URL(import.meta.resolve(spec), location.href).pathname);
      if (m) return { app: m[1], build: m[2] };
    } catch (_) { /* not mapped */ }
  }
  return null;
}
/** The index of another language in a packed edition: saved copy first, then the site. null → keep the English index. */
async function remoteIndex(chain) {
  const f = await hf();
  if (!f || !remote) return null;
  for (const l of chain) { const d = await f.savedPart(remote.app, remote.build, l, 'index'); if (d && d.topics) return { d, l }; }
  for (const l of chain) {
    try { const d = await f.part(remote.app, remote.build, l, 'index', SITE); if (d && d.topics) return { d, l }; }
    catch (e) { if (e && e.code === 'offline') return null; /* no help in this language here: next, then English */ }
  }
  return null;
}

async function ensureLoaded() {
  if (help || loadError) return;
  for (const url of localeUrls()) {
    try { help = (await import(url)).default; helpUrl = url; break; } catch (_) { /* not translated: next, then English */ }
  }
  if (!help) {
    // 0.13 PERF.60: a build with the lean English index maps it as app-help-en (help.en.js: titles and search words; the topics' text comes by chunk)
    try { const u = import.meta.resolve('app-help-en'); help = (await import(u)).default; helpUrl = u; } catch (_) { /* an older build: the whole module below */ }
  }
  if (!help) {
    try {
      help = (await import('app-help')).default;
    } catch (e) {
      loadError = e;
    }
  }
  let loc = null;
  if (help && help.lean) {
    const m = /help\.(.+)\.js(?:\?|$)/.exec(new URL(helpUrl, location.href).pathname + '?');
    helpLoc = m ? m[1] : 'en';
    // 0.14: a packed edition's English index says the rest of the help is on the site
    if (help.remote === 1 && helpLoc === 'en') {
      remote = buildOf();
      const chain = [...new Set([LOCALE, primary(LOCALE)])].filter((l) => l && l !== 'en' && l !== 'en-XA');
      if (remote && chain.length) {
        const r = await remoteIndex(chain);
        if (r) { help = r.d; helpLoc = r.l; }
      }
    } else if (help.remote === 1) remote = buildOf();
    for (const t of help.topics) t.text = '';   // the search text comes in with the first search
  }
}

/** A lean index's file beside it: help.<locale>.<name>.js (name c3 = the topics' text in chunk 3, search = every topic's plain text).
 *  In a packed edition the file is not there: a saved copy or the site answers (data), see help-fetch.js. */
const detailFail = new Map();   // name → why it could not be had ('offline' | 'missing' | 'bad')
function detailOf(name) {
  if (!detail.has(name)) {
    let p;
    if (remote) {
      p = hf().then(async (f) => {
        if (!f) { detailFail.set(name, 'missing'); return null; }
        try { const d = await f.part(remote.app, remote.build, helpLoc, name, SITE); detailFail.delete(name); return d; }
        catch (e) { detailFail.set(name, (e && e.code) || 'missing'); return null; }
      });
    } else {
      const u = new URL(helpUrl, location.href);
      u.pathname = u.pathname.replace(/help\.[^/]+\.js$/, 'help.' + helpLoc + '.' + name + '.js');
      u.search = '';
      p = import(listedUrl(u)).then((m) => m.default, () => null);
    }
    detail.set(name, p);
    if (remote) p.then((d) => { if (d === null) detail.delete(name); });   // a failed ask is made again next time
  }
  return detail.get(name);
}
const needsHtml = (t) => !!help && help.lean === 1 && t.html === undefined && t.c !== undefined;
async function ensureHtml(t) {
  const d = await detailOf('c' + t.c);
  const h = d && d[t.scope + '/' + t.slug];
  if (typeof h === 'string') { t.html = h; t.fail = null; return; }
  if (remote && !d) { t.fail = detailFail.get('c' + t.c) || 'missing'; return; }   // 0.14: leave html unset; render says what is needed
  t.html = '';
}
async function ensureSearch() {
  if (searchReady || !help || help.lean !== 1) return;
  const d = await detailOf('search');
  if (d) for (const t of help.topics) { const x = d[t.scope + '/' + t.slug]; if (typeof x === 'string') t.text = x; }
  searchReady = true;
}

/** A section's heading: shell.help.section.<key> when translated, else the compiled (English) name. */
function sectionName(key) {
  const k = 'shell.help.section.' + key;
  const v = T(k);
  return v !== k ? v : (help.sections[key] || '');
}

// ---------------------------------------------------------------- frame

const ui = {};
function build() {
  root.replaceChildren();
  ui.search = el('input', { type: 'search', class: 'help-search', placeholder: T('shell.help.search'), 'aria-label': T('shell.help.search'), autocomplete: 'off', spellcheck: 'false' });
  ui.search.addEventListener('input', () => {
    const q = ui.search.value.trim();
    if (q) show({ view: 'search', q }, true);
    else show({ view: 'index' }, true);
  });
  ui.back = el('button', { type: 'button', class: 'help-icon', 'aria-label': T('shell.help.back'), title: T('shell.help.back'), onclick: back },
    el('i', { class: 'bi bi-arrow-left', 'aria-hidden': 'true' }));
  ui.home = el('button', { type: 'button', class: 'help-icon', 'aria-label': T('shell.help.all_topics'), title: T('shell.help.all_topics'), onclick: () => { ui.search.value = ''; show({ view: 'index' }); } },
    el('i', { class: 'bi bi-list-ul', 'aria-hidden': 'true' }));
  ui.close = el('button', { type: 'button', class: 'help-icon', 'aria-label': T('shell.help.close'), title: T('shell.help.close.title'), onclick: close },
    el('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' }));
  ui.ctxLine = el('div', { class: 'help-ctx' });
  ui.body = el('div', { class: 'help-body', tabindex: '-1' });
  root.append(
    el('div', { class: 'help-head' },
      el('p', { class: 'help-title', id: 'help-title' }, el('i', { class: 'bi bi-question-circle', 'aria-hidden': 'true' }), ' ' + T('shell.help.title')),
      ui.back, ui.home, ui.close),
    el('div', { class: 'help-tools' }, ui.search),
    el('div', { class: 'help-about' }, document.querySelector('[data-newhere]') ? el('button', { type: 'button', class: 'help-link', 'data-newhere-open': '' }, el('i', { class: 'bi bi-signpost-split', 'aria-hidden': 'true' }), ' ' + T('shell.newhere.title')) : null, ' ', el('button', { type: 'button', class: 'help-link', 'data-about-open': '' }, el('i', { class: 'bi bi-info-circle', 'aria-hidden': 'true' }), ' ' + T('shell.about.title', { app: document.querySelector('[data-about]')?.dataset.name || '' })),
      // MW.1278: the session's activity log (app-activity-log.js, where the page loaded it)
      window.ccActivityLog ? el('button', { type: 'button', class: 'help-link', 'data-activity-log-open': '' }, el('i', { class: 'bi bi-card-list', 'aria-hidden': 'true' }), ' ' + window.ccActivityLog.label()) : null,
      // BK.124: Help opens the assistant (the Ask box; app-ai-ask.js shows the button once the app attached it and answers the click)
      ' ', el('button', { type: 'button', class: 'help-link', 'data-ask-open': '', hidden: !(window.ccAsk && window.ccAsk.state && window.ccAsk.state().attached) }, el('i', { class: 'bi bi-chat-dots', 'aria-hidden': 'true' }), ' ' + T('shell.assist.help'))),
    ui.ctxLine,
    ui.body,
  );
  ui.wn = el('button', { type: 'button', class: 'help-link', 'data-whatsnew-open': '', onclick: openWhatsNew }, el('i', { class: 'bi bi-stars', 'aria-hidden': 'true' }), ' ' + T('shell.help.whatsnew'));
  // owner 2026-12-06: the shared script also runs in the released 0.12.1 and older pages; the What's new entry belongs to dev builds and to 0.13 and newer only
  if (!wnOn()) { wnEmpty = true; ui.wn.hidden = true; }
  const kept = wnLoad(wnEnv().app);
  if (kept && kept.data.releases.length === 0 && wnFresh(kept, wnEnv())) { wnEmpty = true; ui.wn.hidden = true; }
  root.querySelector('.help-about').prepend(ui.wn, ' ');
  root.setAttribute('aria-labelledby', 'help-title');
  renderCtx(false);
}

function renderCtx(expanded) {
  const hadFocus = ui.ctxLine.contains(document.activeElement);
  ui.ctxLine.replaceChildren();
  // Re-rendering removes the focused control; keep focus in the panel so Esc and typing still land here.
  if (hadFocus) queueMicrotask(() => { const f = ui.ctxLine.querySelector('select, button'); (f || ui.body).focus({ preventScroll: true }); });
  if (!expanded) {
    ui.ctxLine.append(
      el('span', { text: ctx ? T('shell.help.ctx.for', { what: describe(ctx) }) : T('shell.help.ctx.all') }), ' ',
      el('button', { type: 'button', class: 'help-link', onclick: () => renderCtx(true) }, T('shell.help.ctx.change')),
    );
    return;
  }
  const cur = ctx || detect();
  const select = (dim, name) => {
    const s = el('select', { 'aria-label': name, class: 'help-select' },
      Object.keys(LABELS[dim]).filter(() => dim !== 'shell').map((k) => el('option', { value: k, selected: cur[dim] === k }, label(dim, k, true))));
    s.addEventListener('change', () => { ctx = { ...(ctx || detect()), [dim]: s.value }; saveCtx({ os: ctx.os, browser: ctx.browser, input: ctx.input }); refresh(); renderCtx(true); });
    return el('label', { class: 'help-field' }, el('span', { text: name }), s);
  };
  ui.ctxLine.append(
    select('os', T('shell.help.ctx.os')), select('browser', T('shell.help.ctx.browser')), select('input', T('shell.help.ctx.input')),
    el('label', { class: 'help-check' },
      el('input', { type: 'checkbox', checked: !ctx, onchange: (e) => { ctx = e.target.checked ? null : detect(); saveCtx(ctx ? null : 'all'); refresh(); renderCtx(true); } }),
      ' ' + T('shell.help.ctx.show_all')),
    el('button', { type: 'button', class: 'help-link', onclick: () => { saveCtx(null); ctx = detect(); refresh(); renderCtx(false); } }, T('shell.help.ctx.this_computer')),
    el('button', { type: 'button', class: 'help-link', onclick: () => renderCtx(false) }, T('shell.help.ctx.done')),
  );
}

function refresh() {
  if (ctx) ctx.net = navigator.onLine === false ? 'offline' : 'online';
  apply(ui.body, ctx);
  root.classList.toggle('is-offline', navigator.onLine === false);
}

// ---------------------------------------------------------------- views

function allTopics() { return extra.length ? help.topics.concat(...extra.map((x) => x.topics)) : help.topics; }
function topicsOf(scope) { return allTopics().filter((t) => t.scope === scope); }
function find(scope, slug) { return allTopics().find((t) => t.scope === scope && t.slug === slug) || null; }
const isAddon = (scope) => extra.some((x) => x.scope === scope);

/** Add an add-on's compiled help ({name, topics: [...]} as bin/build-help.php writes it) under its own heading. The
 *  topics are scoped "addon:<id>" (they have no page on the website). Replaces an earlier call for the same id. */
function addTopics(id, data) {
  if (!data || !Array.isArray(data.topics) || !/^[a-z][a-z0-9.-]{1,63}$/.test(String(id))) return false;
  const scope = 'addon:' + id;
  const topics = data.topics.filter((t) => t && typeof t.slug === 'string' && typeof t.title === 'string' && typeof t.html === 'string')
    .map((t) => ({ ...t, scope, section: t.section || 'reference', summary: String(t.summary || ''), keywords: Array.isArray(t.keywords) ? t.keywords : [],
      headings: Array.isArray(t.headings) ? t.headings : [], text: String(t.text || '') }));
  const at = extra.findIndex((x) => x.scope === scope);
  const entry = { scope, name: String(data.name || id), topics };
  if (at >= 0) extra[at] = entry; else extra.push(entry);
  if (help && !root.hidden) render();
  return true;
}

function show(state, replace = false) {
  if (replace && history.length) history[history.length - 1] = state; else history.push(state);
  render();
}
function back() {
  if (history.length > 1) { history.pop(); render(); }
}

function render() {
  const st = history[history.length - 1] || { view: 'index' };
  ui.back.disabled = history.length < 2;
  ui.home.disabled = st.view === 'index' && !ui.search.value.trim();   // 0.12: "All topics" on the index only re-drew the index (it looked dead); greyed there, live on a topic or a search
  ui.body.replaceChildren();
  if (st.view === 'whatsnew') { renderWhatsNew(st); return; }
  if (loadError || !help) {
    ui.body.append(el('div', { class: 'help-empty' },
      el('p', { text: T('shell.help.none') }),
      el('p', {}, T('shell.help.none.tutorials') + ' ', el('a', { href: siteHref('/tutorials'), target: '_blank', rel: 'noopener' }, 'getcadcraft.com/tutorials'))));
    return;
  }
  if (st.view === 'topic') {
    const t = find(st.scope, st.slug);
    if (t && t.fail && needsHtml(t)) { renderNeedsNet(t); refresh(); ui.body.scrollTop = 0; return; }
    if (t && needsHtml(t)) {   // PERF.60: the topic's text is in a chunk of the lean help; read it, then draw this view again
      ui.body.append(el('p', { class: 'help-hint', 'aria-busy': 'true', text: '…' }));
      ensureHtml(t).then(() => { if (history[history.length - 1] === st) render(); });
      return;
    }
    renderTopic(st);
  } else if (st.view === 'search') {
    if (help.lean === 1 && !searchReady) ensureSearch().then(() => { if (history[history.length - 1] === st) render(); });   // titles and keywords answer now, the text a moment later
    renderSearch(st.q);
  } else renderIndex();
  refresh();
  ui.body.scrollTop = 0;
  if (st.hash) {
    const target = ui.body.querySelector('#' + CSS.escape(st.hash));
    if (target) target.scrollIntoView({ block: 'start' });
  }
}

function topicLink(t, extra) {
  return el('a', { href: isAddon(t.scope) ? '#' : siteHref('/tutorials/' + t.scope + '/' + t.slug), class: 'help-topic-link', 'data-help-slug': t.slug, onclick: (e) => { e.preventDefault(); openTopic(t.scope, t.slug); } },
    el('span', { class: 'help-topic-title', text: t.title }),
    el('span', { class: 'help-topic-sum', text: extra || t.summary }));
}

function renderIndex() {
  ui.body.append(el('h2', { class: 'help-h', text: help.name }));
  if (!wnEmpty) ui.body.append(el('ul', { class: 'help-list' }, el('li', {}, el('a', { href: '#', class: 'help-topic-link', 'data-whatsnew-link': '', onclick: (e) => { e.preventDefault(); openWhatsNew(); } },
    el('span', { class: 'help-topic-title', text: T('shell.help.whatsnew') }), el('span', { class: 'help-topic-sum', text: T('shell.help.whatsnew.sum') })))));
  const own = topicsOf(help.app);
  for (const key of Object.keys(help.sections)) {
    const list = own.filter((t) => t.section === key);
    if (!list.length) continue;
    ui.body.append(el('h3', { class: 'help-sec', text: sectionName(key) }), el('ul', { class: 'help-list' }, list.map((t) => el('li', {}, topicLink(t)))));
  }
  for (const x of extra) {
    if (x.topics.length) ui.body.append(el('h3', { class: 'help-sec', text: T('shell.help.addon', { name: x.name }) }), el('ul', { class: 'help-list' }, x.topics.map((t) => el('li', {}, topicLink(t)))));
  }
  const basics = topicsOf(help.common);
  if (basics.length) {
    ui.body.append(el('h3', { class: 'help-sec', text: T('shell.help.basics') }), el('ul', { class: 'help-list' }, basics.map((t) => el('li', {}, topicLink(t)))));
  }
}

function renderSearch(q) {
  const hits = search(allTopics(), q);
  ui.body.append(el('p', { class: 'help-count', text: hits.length ? T('shell.help.hits', { n: hits.length, q }) : T('shell.help.no_hits', { q }) }));
  if (!hits.length) {
    ui.body.append(el('p', { class: 'help-hint', text: T('shell.help.no_hits.hint') }));
    return;
  }
  ui.body.append(el('ul', { class: 'help-list' }, hits.slice(0, 40).map((t) => el('li', {}, topicLink(t, excerpt(t, q))))));
}

/** 0.14: a packed edition with no saved copy and no connection. The index still lists every topic; this one's text needs the internet once. */
function renderNeedsNet(t) {
  const sec = sectionName(t.section);
  ui.body.append(
    el('p', { class: 'help-crumb', text: help.name + (sec ? ' · ' + sec : '') }),
    el('h2', { class: 'help-h', text: t.title }),
    el('p', { class: 'help-summary', text: t.summary }),
    el('div', { class: 'help-needsnet', 'data-help-needsnet': t.fail },
      el('p', { text: T('shell.help.needsnet') }),
      el('p', { text: T('shell.help.needsnet.addon') + ' ' }, el('a', { href: siteHref(OFFLINE_HELP_URL), target: '_blank', rel: 'noopener' }, T('shell.help.needsnet.addon.link'))),
      el('p', {}, el('button', { type: 'button', class: 'help-link', onclick: () => { t.fail = null; render(); } }, T('shell.help.needsnet.retry')))),
  );
}
const OFFLINE_HELP_URL = '/library/addons/offline-help';
window.addEventListener('online', () => { if (help) for (const x of help.topics) if (x.fail) x.fail = null; });

function renderTopic(st) {
  const t = find(st.scope, st.slug);
  if (!t) { renderIndex(); return; }
  const sec = sectionName(t.section);
  const article = el('article', { class: 'help-topic help-content' });
  article.innerHTML = t.html;   // compiled and escaped by Help.php; never built from page input
  wireLinks(article);
  siteLinks(article);
  const list = topicsOf(t.scope);
  const i = list.indexOf(t);
  const prev = list[i - 1], next = list[i + 1];
  ui.body.append(...[   // a list filtered of its empty places: append() writes a bare null as the word "null" (FX.267)
    el('p', { class: 'help-crumb', text: (t.scope === help.common ? T('shell.help.basics.short') : isAddon(t.scope) ? T('shell.help.addon', { name: extra.find((x) => x.scope === t.scope).name }) : help.name) + (sec ? ' · ' + sec : '') }),
    el('h2', { class: 'help-h', text: t.title }),
    t.lang && primary(t.lang) !== primary(LOCALE) && LOCALE !== 'en-XA' ? el('p', { class: 'help-untranslated', lang: 'en', text: T('shell.help.untranslated') }) : null,
    article,
    el('nav', { class: 'help-pager', 'aria-label': T('shell.help.pager') },
      prev ? el('button', { type: 'button', class: 'help-link', onclick: () => openTopic(prev.scope, prev.slug) }, el('i', { class: 'bi bi-chevron-left', 'aria-hidden': 'true' }), ' ' + prev.title) : el('span'),
      next ? el('button', { type: 'button', class: 'help-link', onclick: () => openTopic(next.scope, next.slug) }, next.title + ' ', el('i', { class: 'bi bi-chevron-right', 'aria-hidden': 'true' })) : el('span')),
    isAddon(t.scope) ? null : el('p', { class: 'help-web' },
      el('a', { href: siteHref('/tutorials/' + t.scope + '/' + t.slug), target: '_blank', rel: 'noopener' }, T('shell.help.web')),
      el('span', { class: 'help-web-off', text: T('shell.help.web.offline') })),
  ].filter(Boolean));
}

function wireLinks(scopeEl) {
  for (const a of scopeEl.querySelectorAll('a[data-topic]')) {
    const [scope, slug] = a.dataset.topic.split('/');
    if (scope === help.app || scope === help.common || isAddon(scope)) {
      a.addEventListener('click', (e) => { e.preventDefault(); openTopic(scope, slug, a.dataset.hash); });
    } else {
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = T('shell.help.link.other_app');
    }
  }
  for (const a of scopeEl.querySelectorAll('a.hx')) a.title = T('shell.help.link.external');
}

function openTopic(scope, slug, hash) {
  show({ view: 'topic', scope, slug, hash: hash || null });
  ui.body.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- What's new (FX.470)
// Not a topic of the build: the notes are asked of the site (GET /api/v1/whats-new) when the person opens this view, kept in localStorage for 18 hours (3 hours for the signed-in list, in memory)
// and for offline use. Only app, version, system and edition are sent; a signed-in app also sends its account token in the Authorization header.

const wnShell = () => { try { return JSON.parse(document.getElementById('cc-edition')?.textContent || 'null') || {}; } catch (_) { return {}; } };
function wnEnv() {
  const ed = wnShell();
  const about = document.querySelector('[data-about]');
  const app = root.dataset.app || ed.app || (about && about.dataset.app) || (help && help.app) || '';
  const v = wnVersion(root.dataset.version || ed.version || document.querySelector('[data-about-version]')?.textContent || '');
  return { app, version: v, os: wnOs(navigator, window.cadcraftDesktop), edition: app === 'supercadcraft' ? 'supercad' : wnEdition(window.ccEdition, ed.edition, window.cadcraftDesktop || window.cadcraftStudio || null), locale: LOCALE, site: SITE };
}
function wnOn() { const v = wnEnv().version; if (v === 'dev') return true; const m = /^(\d+)\.(\d+)/.exec(v || ''); return !!m && (+m[1] > 0 || +m[2] >= 13); }
const wnToken = () => { const a = window.ccAddonsAccount; const t = a && typeof a.signedIn === 'function' && a.signedIn() ? a.token : ''; return WN_TOKEN_RE.test(String(t || '')) ? t : ''; };
const wnFlight = {};
let wnEmpty = false;   // the last answer for this app had nothing to show
const wnMem = {};   // this page only: { app: {data, personal} } (the person's own list is never written to storage)

function openWhatsNew() {
  if (!root.childElementCount) build();
  show({ view: 'whatsnew', again: false });
}
async function wnGet(env, again) {
  const token = wnToken();
  const saved = wnLoad(env.app);
  const mem = wnMem[env.app];
  const needPersonal = !!token && !(mem && mem.asked && Date.now() - mem.at < WN_PERSONAL_FRESH);
  if (!again && wnFresh(saved, env) && !needPersonal) return { data: saved.data, personal: (mem && mem.personal) || [], saved: false };
  if (navigator.onLine === false || !env.app) return saved ? { data: saved.data, personal: [], saved: true } : null;
  const flight = wnFlight[env.app] || (wnFlight[env.app] = wnFetch(env, token).finally(() => { delete wnFlight[env.app]; }));   // a re-draw while the answer is on its way (add-ons adding topics) must not ask twice
  const r = await flight;
  if (!r.ok) return saved ? { data: saved.data, personal: [], saved: true } : null;
  const { personal, ...pub } = r.data;
  wnSave(env.app, { at: Date.now(), version: env.version, locale: env.locale, data: pub });
  wnMem[env.app] = { asked: true, at: Date.now(), personal: Array.isArray(personal) ? personal : [] };
  return { data: pub, personal: wnMem[env.app].personal, saved: false };
}
function renderWhatsNew(st) {
  ui.back.disabled = history.length < 2;
  ui.home.disabled = false;
  const env = wnEnv();
  ui.body.append(el('h2', { class: 'help-h', text: T('shell.help.whatsnew') }), el('p', { class: 'help-hint', 'aria-busy': 'true', text: T('shell.help.whatsnew.loading') }));
  wnGet(env, st.again).then((res) => {
    if (history[history.length - 1] !== st) return;
    ui.body.replaceChildren(el('h2', { class: 'help-h', text: T('shell.help.whatsnew') }));
    if (res && !res.data.releases.length) {   // the site has nothing for this app and edition: say so, and take the entries away (nothing to show = nothing offered)
      ui.wn.hidden = true; wnEmpty = true;
      ui.body.append(el('p', { class: 'help-hint', 'data-whatsnew-state': 'empty', text: T('shell.help.whatsnew.empty') })); return;
    }
    if (!res) { ui.body.append(el('p', { class: 'help-hint', 'data-whatsnew-state': 'none', text: T('shell.help.whatsnew.offline') })); return; }
    if (res.saved) ui.body.append(el('p', { class: 'help-hint', 'data-whatsnew-state': 'saved', text: T('shell.help.whatsnew.saved') }));
    if (res.personal.length) {
      ui.body.append(el('h3', { class: 'help-sec', text: T('shell.help.whatsnew.personal') }), el('ul', { class: 'help-list', 'data-whatsnew-personal': '' },
        res.personal.map((p) => el('li', {}, /^https:\/\/getcadcraft\.com\//.test(String(p.url)) ? el('a', { href: p.url, target: '_blank', rel: 'noopener', text: String(p.text) }) : String(p.text)))));
    }
    for (const rel of res.data.releases) {
      const body = renderMarkdown(rel.markdown, { app: help ? help.app : '', common: help ? help.common : '', site: SITE || 'https://getcadcraft.com' });
      if (help) wireLinks(body);
      ui.body.append(el('h3', { class: 'help-sec', text: rel.title }), rel.published ? el('p', { class: 'help-crumb', text: T('shell.help.whatsnew.published', { date: rel.published }) }) : null, body);
    }
    ui.body.append(el('p', { class: 'help-web' }, el('button', { type: 'button', class: 'help-link', onclick: () => show({ view: 'whatsnew', again: true }, true) }, T('shell.help.whatsnew.again'))),
      el('p', { class: 'help-hint', text: T('shell.help.whatsnew.privacy') }));
    refresh();
  });
}

// ---------------------------------------------------------------- open / close

function placeUnderBar() {
  const bar = document.querySelector('.app-bar');
  const r = bar && !(document.body.classList.contains('shell-autohide') && !document.body.classList.contains('shell-reveal')) ? bar.getBoundingClientRect() : null;
  root.style.setProperty('--help-top', (r && r.bottom > 0 ? Math.round(r.bottom) : 0) + 'px');
}

async function open(slug, scope) {
  if (!root.childElementCount) build();
  await ensureLoaded();
  placeUnderBar();
  if (root.hidden) returnFocus = document.activeElement;
  root.hidden = false;
  document.body.classList.add('help-open');
  for (const b of openers) b.setAttribute('aria-expanded', 'true');
  if (slug && scope && help && find(scope, slug)) openTopic(scope, slug);
  else if (slug && help && find(help.app, slug)) openTopic(help.app, slug);
  else if (slug && help && find(help.common, slug)) openTopic(help.common, slug);
  else if (!history.length) show({ view: 'index' });
  else render();
  if (!slug) ui.search.focus();
}

function close() {
  if (root.hidden) return;
  root.hidden = true;
  document.body.classList.remove('help-open');
  for (const b of openers) b.setAttribute('aria-expanded', 'false');
  const f = returnFocus;
  returnFocus = null;
  if (f && document.contains(f) && f !== document.body) { f.blur(); f.focus({ preventScroll: true }); }
}

// An app may say where the person is: window.ccHelpContext() → a topic slug (SuperCad Studio's workspaces and Home pages). Used only when the
// panel is opened with no topic of its own; an app that does not define it behaves as before.
function contextTopic() {
  try { const f = window.ccHelpContext; const s = typeof f === 'function' ? f() : null; return typeof s === 'string' && /^[a-z0-9-]+$/.test(s) ? s : undefined; } catch (_) { return undefined; }
}
function toggle() { root.hidden ? open(contextTopic()) : close(); }

if (root) {
  for (const b of openers) {
    b.hidden = false;
    b.addEventListener('click', toggle);
  }
  // F1 before the app sees it (capture), and stop the browser's own help page.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle();
    }
  }, true);
  // Esc with nothing focused (focus fell back to the page) closes the panel too; Esc in the app stays the app's.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !root.hidden && (document.activeElement === document.body || document.activeElement === null) && !document.querySelector('dialog[open]')) {   // an open dialog (About, Settings) takes its own Esc
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  }, true);
  // Nothing typed or scrolled in the panel reaches the app.
  for (const type of ['keydown', 'keyup', 'keypress', 'wheel', 'pointerdown', 'pointerup', 'pointermove', 'contextmenu']) {
    root.addEventListener(type, (e) => {
      if (type === 'keydown' && e.key === 'Escape' && !e.defaultPrevented) {
        if (e.target === ui.search && ui.search.value) { ui.search.value = ''; show({ view: 'index' }, true); }
        else close();
        e.preventDefault();
      }
      e.stopPropagation();
    });
  }
  window.addEventListener('online', () => { if (!root.hidden) refresh(); });
  window.addEventListener('offline', () => { if (!root.hidden) refresh(); });
  window.addEventListener('resize', () => { if (!root.hidden) placeUnderBar(); });
  // topics() / load(): the command palette (app-palette.js) searches the topics; load() fetches them without opening.
  const topics = () => (help ? allTopics().map((t) => ({ scope: t.scope, slug: t.slug, title: t.title, summary: t.summary, keywords: t.keywords })) : []);
  /** Offline help add-on (0.14): save the whole help of the person's language on this device, from the site (help-fetch.js), when online.
 *  Asked by the add-on's activate() (addons/offline-help/main.js) and by Settings. Packed editions only (the others read help from their own files),
 *  unless opts.force. Said again later (every app start) it does little: when this build and language are saved and checked in the last 6 hours it returns at once.
 *  → {state: 'saved' | 'current' | 'offline' | 'not_needed' | 'unavailable', locale?, bytes?, total?} */
const OFFLINE_KEY = 'cadcraft.help.offline';
async function saveOffline(opts = {}) {
  await ensureLoaded();
  const f = await hf();
  if (!f) return { state: 'unavailable' };
  const where = remote || (opts.force ? buildOf() : null);
  if (!where) return { state: 'not_needed' };
  if (navigator.onLine === false) return { state: 'offline' };
  let rec = null;
  try { rec = JSON.parse(localStorage.getItem(OFFLINE_KEY + ':' + where.app) || 'null'); } catch (_) { rec = null; }
  if (rec && rec.build === where.build && rec.locale0 === LOCALE && Date.now() - rec.at < 6 * 3600 * 1000 && !opts.again) {
    const have = await f.saved(where.app);
    if (have.some((h) => h.build === where.build && h.locale === rec.locale && h.parts >= rec.parts)) return { state: 'current', locale: rec.locale };
  }
  const chain = [...new Set([LOCALE, primary(LOCALE), 'en'])].filter((l) => l && l !== 'en-XA');
  for (const l of chain) {
    try {
      const r = await f.saveAll(where.app, where.build, l, SITE, opts.onProgress);
      const m = await f.manifest(where.app, where.build, l, SITE);
      try { localStorage.setItem(OFFLINE_KEY + ':' + where.app, JSON.stringify({ build: where.build, locale0: LOCALE, locale: l, parts: m.parts.length, at: Date.now() })); } catch (_) { /* storage blocked */ }
      return { state: 'saved', locale: l, bytes: r.bytes, total: r.total };
    } catch (e) {
      if (e && e.code === 'offline') return { state: 'offline' };
      /* no help in this language here (or a bad answer): the next one, then English */
    }
  }
  return { state: 'unavailable' };
}
/** Remove every saved copy of this app's help (the add-on was removed). */
async function removeOffline() {
  const f = await hf();
  const where = remote || buildOf();
  if (f && where) await f.removeAll(where.app);
  try { localStorage.removeItem(OFFLINE_KEY + ':' + (where ? where.app : '')); } catch (_) { /* nothing kept */ }
}
/** How much is saved for this app: [{build, locale, parts, bytes}]. */
async function offlineStatus() {
  const f = await hf();
  const where = remote || buildOf();
  return f && where ? f.saved(where.app) : [];
}

window.cadcraftHelp = { open, close, toggle, addTopics, saveOffline, removeOffline, offlineStatus, load: ensureLoaded, topics, whatsNew: async () => { await open(); openWhatsNew(); } };
}
