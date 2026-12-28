/* SPDX-License-Identifier: Apache-2.0 */
/**
 * i18n.js — language files for the CadCraft apps (docs/LANG.md). One module, DOM-optional, no dependencies.
 *
 * Canonical copy: public_html/assets/js/i18n.js (owner: 0.4 session `lang`). Every app build carries a byte-identical
 * copy as dev/i18n.js (`node tools/lang/sync.mjs` copies, `--check` compares) so a build stays self-contained:
 * cache-busted by its import map, saved for offline, frozen with a release, shipped in the app's own repo.
 *
 * The page is rendered with the strings already chosen (PHP `Lang`, the same rules), and the catalog it used is
 * embedded once per page as <script type="application/json" id="cc-lang">{locale, chain, strings}</script>. t() reads
 * that on first use, so it is synchronous: no fetch, works offline, matches the server.
 *
 *   import { t } from "./i18n.js";   (double quotes here: worker linkers read single-quoted paths in comments as imports)
 *   t('sheets.count', { n: 3 })        → "3 sheets"
 *   t('save.done', { file: name })     → "Saved Plans.pdf."
 *
 * Strings are plain text (never HTML): put them in the page with textContent / el(). A string is either text with
 * {name} fills, or a plural object {"=0": …, "one": …, "other": …} chosen by the number in the fill `n`
 * (exact "=n" first, then the locale's CLDR category, then "other"). "{{" and "}}" are literal braces.
 * A key no file has comes back as the key itself and is remembered in missing() (tests fail on it).
 *
 * Deferred namespaces (0.13 PERF.55): the server may ship only the shell's keys and the keys a page reads at start, and list the rest
 * in the catalog's `deferred` map ({"<first key segment>": "<url of a .json file with that group's keys>"}). The first t() or has()
 * that asks for a key of such a group loads its file (a synchronous request for a small static file, so t() stays synchronous),
 * lays it into the catalog and answers as if it had been there; preload() fetches groups ahead without blocking, and catalog()
 * (what a Worker is handed) loads every group first. A page with no `deferred` map behaves exactly as before.
 */

const KEY_RE = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const FILL_RE = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
export const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];
export const DEFAULT_LOCALE = 'en';
/** Languages written right to left (by base language subtag). */
export const RTL = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'ha', 'he', 'khw', 'ks', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi']);
export const isRtl = (loc = locale()) => RTL.has(String(loc).split('-')[0]);

let state = null;            // {locale, chain, strings, deferred, loaded, loader}
const missingKeys = new Set();
const pluralCache = new Map();

/** Use this catalog (tests, the dev shell, or a page without the embedded tag). */
export function init({ locale = DEFAULT_LOCALE, chain = null, strings = {}, deferred = null, loader = null } = {}) {
  state = { locale, chain: chain || [locale], strings: strings || {}, deferred: deferred && typeof deferred === 'object' && Object.keys(deferred).length ? { ...deferred } : null, loaded: new Set(), loader, syncLoads: 0 };
  missingKeys.clear();
  if (typeof document !== 'undefined' && document.documentElement) {
    if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
    const dir = RTL.has(locale.split('-')[0]) ? 'rtl' : 'ltr';
    if (document.documentElement.dir !== dir) document.documentElement.dir = dir;
  }
  return state;
}

/** Read the catalog the server embedded (#cc-lang). No tag (or not a browser) → English with no strings. */
function boot() {
  if (state) return state;
  let data = null;
  try {
    const tag = typeof document !== 'undefined' ? document.getElementById('cc-lang') : null;
    if (tag) data = JSON.parse(tag.textContent || 'null');
  } catch { data = null; }
  if (!data || typeof data !== 'object' || typeof data.strings !== 'object') data = { locale: DEFAULT_LOCALE, strings: {} };
  return init(data);
}

/** The group a key belongs to: its first segment ("cmd.line.name" → "cmd"); null for a key with no dot. */
const groupOf = (key) => { const i = String(key).indexOf('.'); return i > 0 ? key.slice(0, i) : null; };

/** Lay a loaded group's keys into the catalog (never over a key already there: an add-on or pack may have set it). */
function lay(s, group, data) {
  s.loaded.add(group);
  if (!data || typeof data !== 'object') return;
  for (const k of Object.keys(data)) {
    if (s.under && s.under.has(k) && s.under.get(k) === undefined) s.under.set(k, data[k]);   // overlaid: this is what overlay(null) gives back
    else if (!Object.prototype.hasOwnProperty.call(s.strings, k)) s.strings[k] = data[k];
  }
}

/** Lay a file's keys in and mark every group that points at the same file as read (several small groups share one file). */
function layFile(s, url, group, data) {
  lay(s, group, data);
  for (const g of Object.keys(s.deferred)) if (s.deferred[g] === url) s.loaded.add(g);
}

/** Read one deferred group now (synchronously). A file that cannot be read leaves its keys missing, as a key no file has. */
function loadGroup(s, group) {
  if (s.loaded.has(group)) return;
  const url = s.deferred[group];
  let data = null;
  try {
    if (s.loader) data = s.loader(url, group);
    else if (typeof XMLHttpRequest !== 'undefined') {
      const x = new XMLHttpRequest();
      x.open('GET', url, false);
      x.send(null);
      if (x.status === 200) data = JSON.parse(x.responseText);
    }
  } catch { data = null; }
  s.syncLoads++;
  layFile(s, url, group, data);
}

/** Make sure the group of this key is in the catalog (a no-op for a page with no deferred groups, a key already there, or a group already read). */
function need(s, key) {
  if (!s.deferred || Object.prototype.hasOwnProperty.call(s.strings, key)) return;
  const g = groupOf(key);
  if (g !== null && s.deferred[g] !== undefined && !s.loaded.has(g)) loadGroup(s, g);
}

/** Groups not read yet (empty for a page with no deferred groups). */
export function pending() { const s = boot(); return s.deferred ? Object.keys(s.deferred).filter((g) => !s.loaded.has(g)) : []; }

/** {groups, loaded, syncLoads}: how the deferred groups went on this page (tests and tools/perf read it). */
export function loadStats() { const s = boot(); return { groups: s.deferred ? Object.keys(s.deferred).length : 0, loaded: s.loaded.size, syncLoads: s.syncLoads }; }

/** Fetch groups ahead of their first use without blocking (a module that knows what it will read next calls this). Resolves when they are in. */
export function preload(groups) {
  const s = boot();
  const want = (Array.isArray(groups) ? groups : [groups]).filter((g) => s.deferred && s.deferred[g] !== undefined && !s.loaded.has(g));
  return Promise.all(want.map(async (g) => {
    try {
      const r = s.loader ? await s.loader(s.deferred[g], g) : await fetch(s.deferred[g], { credentials: 'same-origin' }).then((x) => (x.ok ? x.json() : null));
      layFile(s, s.deferred[g], g, r);
    } catch { layFile(s, s.deferred[g], g, null); }
  })).then(() => undefined);
}

/** The locale the page runs in ("en", "es-MX", "en-XA" for the pseudo-locale). */
export function locale() { return boot().locale; }

/** Is there a string for this key (in any file of the chain)? */
export function has(key) { const s = boot(); need(s, key); return Object.prototype.hasOwnProperty.call(s.strings, key); }

/** The catalog in use, {locale, chain, strings}, plain data to post to a Worker: a worker has no page and no #cc-lang tag,
 * so it calls init(catalog()) with what the page sends it (docs/LANG.md § Workers). */
export function catalog() { const s = boot(); if (s.deferred) for (const g of Object.keys(s.deferred)) loadGroup(s, g); return { locale: s.locale, chain: [...s.chain], strings: s.strings }; }

/** The catalog's strings as an object that reads a group when a key of it is looked at (for code that takes a whole table, as DetailCraft's problem checks do);
 *  not for postMessage (a Worker gets catalog()). A page with no deferred groups gets the plain strings. */
export function lazyStrings() {
  const s = boot();
  if (!s.deferred) return s.strings;
  return new Proxy(s.strings, {
    get(t, k) { if (typeof k === 'string') need(s, k); return t[k]; },
    has(t, k) { if (typeof k === 'string') need(s, k); return k in t; },
  });
}

/** A person's own words (checked by the caller) laid over the catalog; a deferred group read later does not put the built-in
 * text back. Each call replaces the last one; overlay(null) takes them off. */
export function overlay(map) {
  const s = boot();
  if (s.under) for (const [k, v] of s.under) { if (v === undefined) delete s.strings[k]; else s.strings[k] = v; }
  s.under = null;
  if (!map) return;
  s.under = new Map();
  for (const k of Object.keys(map)) {
    s.under.set(k, Object.prototype.hasOwnProperty.call(s.strings, k) ? s.strings[k] : undefined);
    s.strings[k] = map[k];
  }
}

/** Keys asked for that no file has (since init). */
export function missing() { return [...missingKeys]; }

/** The CLDR plural category of n in this locale (Intl.PluralRules; "other" when unavailable). */
export function pluralCategory(n, loc = locale()) {
  let pr = pluralCache.get(loc);
  if (!pr) {
    try { pr = new Intl.PluralRules(loc); } catch { pr = { select: () => 'other' }; }
    pluralCache.set(loc, pr);
  }
  const x = Number(n);
  return Number.isFinite(x) ? pr.select(x) : 'other';
}

/** Pick a plural form: "=n" exactly, else the category, else "other". */
export function choosePlural(forms, n, loc = locale()) {
  if (n !== undefined && n !== null && Object.prototype.hasOwnProperty.call(forms, '=' + n)) return forms['=' + n];
  const cat = n === undefined || n === null ? 'other' : pluralCategory(n, loc);
  return typeof forms[cat] === 'string' ? forms[cat] : forms.other;
}

/** Put the fills into a string ("{name}" → vars.name; unknown fills stay as written). */
export function fill(text, vars = {}) {
  return String(text).replace(FILL_RE, (m, name) => {
    if (m === '{{') return '{';
    if (m === '}}') return '}';
    return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m;
  });
}

/** The string for key in the page's language, with fills. */
export function t(key, vars = {}) {
  const s = boot();
  let v = s.strings[key];
  if (v === undefined && s.deferred) { need(s, key); v = s.strings[key]; }
  if (v === undefined) { missingKeys.add(key); return key; }
  const text = typeof v === 'string' ? v : choosePlural(v, vars.n, s.locale);
  return fill(text ?? key, vars);
}

/** The fill names a string uses (every plural form together), for checks. */
export function fillsOf(value) {
  const out = new Set();
  const scan = (s) => { for (const m of String(s).matchAll(FILL_RE)) if (m[1]) out.add(m[1]); };
  if (typeof value === 'string') scan(value);
  else if (value && typeof value === 'object') Object.values(value).forEach(scan);
  return [...out].sort();
}

export const isKey = (k) => typeof k === 'string' && k.length <= 120 && KEY_RE.test(k);

/** Choose the user's language and remember it (cookie cc_lang, read by the server on the next page). null = automatic. */
export function setLocale(loc) {
  if (typeof document === 'undefined') return;
  const v = loc ? encodeURIComponent(loc) : '';
  document.cookie = 'cc_lang=' + v + '; path=/; SameSite=Lax; max-age=' + (loc ? 31536000 : 0);
}

// globalThis.ccI18n: how shared libraries (lib/dwg, lib/skp, libitem.js — docs/LANG.md § Shared libraries) reach the
// page's language without importing this file; catalog() lets one hand it to its worker.
const api = { t, has, locale, missing, init, setLocale, fill, choosePlural, pluralCategory, catalog, isRtl, preload, pending, loadStats, lazyStrings };
if (typeof globalThis !== 'undefined' && !globalThis.ccI18n) globalThis.ccI18n = api;
export default api;
