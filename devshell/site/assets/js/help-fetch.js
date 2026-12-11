/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — no words of its own; the panel (help-panel.js) says what happened. */
/*
 * help-fetch.js — help text for packed editions (Studio, browser-edition zips; 0.14 "Studio size", Lane H).
 *
 * A packed edition keeps only the English index of its help. What a person opens comes, in this order, from
 *   (a) the build's own file (site-hosted apps and older editions: help-panel.js imports it, this module is not asked),
 *   (b) a saved copy on this device (IndexedDB "cadcraft-help", one store for every app of the same origin; Studio's eight
 *       app windows share it), then
 *   (c) the site: GET <site>/api/v1/help/<app>/<build>/<locale>[/<part>] (HelpPayload), saved afterwards.
 * The answer is DATA (JSON), never a script: nothing fetched is imported or evaluated. A part's sha256 (from the manifest) is
 * the hash of the exact text after `"data":` in the part's answer; it is checked before anything is saved.
 *
 *   ccHelpFetch.part(app, build, locale, name, site) → Promise<data>      rejects {code}: 'offline' | 'no_locale' | 'missing' | 'bad'
 *   ccHelpFetch.manifest(app, build, locale, site)   → Promise<manifest>
 *   ccHelpFetch.saveAll(app, build, locale, site, onProgress?) → Promise<{saved, bytes}>   the whole help of one language (Offline help add-on)
 *   ccHelpFetch.removeAll(app?)                      → Promise<void>      every saved copy (of one app, or all)
 *   ccHelpFetch.saved(app?)                          → Promise<[{app, build, locale, parts, bytes}]>
 * Old builds' copies are dropped when a newer build of the same app saves.
 */
const DB = 'cadcraft-help';
const PARTS = 'parts';
const MANI = 'manifests';
const DEFAULT_SITE = 'https://getcadcraft.com';

let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no storage')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(PARTS); r.result.createObjectStore(MANI); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('blocked'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idbGet(store, key) { try { return await req((await db()).transaction(store).objectStore(store).get(key)); } catch (_) { return undefined; } }
async function idbPut(store, key, value) { try { const t = (await db()).transaction(store, 'readwrite'); t.objectStore(store).put(value, key); await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); return true; } catch (_) { return false; } }
async function idbKeys(store) { try { return await req((await db()).transaction(store).objectStore(store).getAllKeys()); } catch (_) { return []; } }
async function idbDelete(store, keys) {
  if (!keys.length) return;
  try { const t = (await db()).transaction(store, 'readwrite'); for (const k of keys) t.objectStore(store).delete(k); await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (_) { /* nothing to drop */ }
}

const OK_APP = /^[a-z0-9-]{1,40}$/;
const OK_BUILD = /^(?:dev|\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)$/;
const OK_LOCALE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;
const OK_PART = /^(?:index|search|c\d{1,3})$/;
const key = (app, build, locale, part) => [app, build, locale, part].join('|');
const fail = (code, extra) => Object.assign(new Error('help ' + code), { code }, extra || {});
const base = (site) => String(site || DEFAULT_SITE).replace(/\/+$/, '');

async function sha256Hex(text) {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) return null;   // no secure context: the copy is saved unchecked
  const d = new Uint8Array(await s.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, (b) => (b < 16 ? '0' : '') + b.toString(16)).join('');
}

async function getJson(url) {
  let r;
  try { r = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } }); } catch (_) { throw fail('offline'); }
  if (r.status === 404) {
    let code = '';
    try { code = (await r.json()).code || ''; } catch (_) { /* no body */ }
    throw fail(code === 'no_help_for_locale' ? 'no_locale' : 'missing');
  }
  if (!r.ok) throw fail('offline', { status: r.status });   // 429 and 5xx: ask again later
  return r;
}

const manifests = new Map();   // this page's answers: app|build|locale → Promise<manifest>
function manifest(app, build, locale, site) {
  if (!OK_APP.test(app) || !OK_BUILD.test(build) || !OK_LOCALE.test(locale)) return Promise.reject(fail('bad'));
  const k = [app, build, locale].join('|');
  if (!manifests.has(k)) {
    manifests.set(k, getJson(base(site) + '/api/v1/help/' + app + '/' + build + '/' + locale).then((r) => r.json()).then((m) => {
      if (!m || m.format !== 'cadcraft-help' || !Array.isArray(m.parts)) throw fail('bad');
      return m;
    }));
    manifests.get(k).catch(() => manifests.delete(k));
  }
  return manifests.get(k);
}

/** Drop what older builds of this app saved. */
async function dropOld(app, build) {
  for (const store of [PARTS, MANI]) {
    const ks = await idbKeys(store);
    await idbDelete(store, ks.filter((k) => { const p = String(k).split('|'); return p[0] === app && p[1] !== build; }));
  }
}

async function fetchPart(app, build, locale, name, site) {
  const m = await manifest(app, build, locale, site);
  const want = m.parts.find((p) => p.name === name);
  if (!want) throw fail('missing');
  const r = await getJson(base(site) + '/api/v1/help/' + app + '/' + build + '/' + locale + '/' + name);
  const text = await r.text();
  const at = text.indexOf(',"data":');
  const end = text.lastIndexOf('}');
  if (at < 0 || end < at) throw fail('bad');
  const raw = text.slice(at + 8, end).trim();
  const got = await sha256Hex(raw);
  if (got !== null && got !== want.sha256) throw fail('bad');
  let data;
  try { data = JSON.parse(raw); } catch (_) { throw fail('bad'); }
  if (!data || typeof data !== 'object') throw fail('bad');
  await dropOld(app, build);
  await idbPut(PARTS, key(app, build, locale, name), { sha: want.sha256, bytes: want.bytes, data, saved: Date.now() });
  await idbPut(MANI, [app, build, locale].join('|'), m);
  return data;
}

/** One part of one language: the saved copy, else the site (then saved). Rejects {code}. */
async function part(app, build, locale, name, site) {
  if (!OK_APP.test(app) || !OK_BUILD.test(build) || !OK_LOCALE.test(locale) || !OK_PART.test(name)) throw fail('bad');
  const have = await idbGet(PARTS, key(app, build, locale, name));
  if (have && have.data) return have.data;
  return fetchPart(app, build, locale, name, site);
}

/** A saved part only, never the network (null when there is none). */
async function savedPart(app, build, locale, name) {
  if (!OK_APP.test(app) || !OK_BUILD.test(build) || !OK_LOCALE.test(locale) || !OK_PART.test(name)) return null;
  const have = await idbGet(PARTS, key(app, build, locale, name));
  return have && have.data ? have.data : null;
}

/** Every part of one language (the Offline help add-on). Skips parts already saved; stops quietly when offline. */
async function saveAll(app, build, locale, site, onProgress) {
  const m = await manifest(app, build, locale, site);
  let saved = 0, bytes = 0, done = 0;
  for (const p of m.parts) {
    if (!(await idbGet(PARTS, key(app, build, locale, p.name)))) {
      await fetchPart(app, build, locale, p.name, site);
      saved++; bytes += p.bytes;
    }
    done++;
    if (onProgress) { try { onProgress({ done, of: m.parts.length, bytes_total: m.bytes_total }); } catch (_) { /* a listener's problem */ } }
  }
  return { saved, bytes, total: m.bytes_total };
}

async function removeAll(app) {
  for (const store of [PARTS, MANI]) {
    const ks = await idbKeys(store);
    await idbDelete(store, app ? ks.filter((k) => String(k).split('|')[0] === app) : ks);
  }
}

async function saved(app) {
  const out = new Map();
  for (const k of await idbKeys(PARTS)) {
    const [a, b, l] = String(k).split('|');
    if (app && a !== app) continue;
    const rec = await idbGet(PARTS, k);
    const id = a + '|' + b + '|' + l;
    const e = out.get(id) || { app: a, build: b, locale: l, parts: 0, bytes: 0 };
    e.parts++; e.bytes += (rec && rec.bytes) || 0;
    out.set(id, e);
  }
  return [...out.values()];
}

const api = { part, savedPart, manifest, saveAll, removeAll, saved };
if (typeof globalThis !== 'undefined') globalThis.ccHelpFetch = api;
export { part, savedPart, manifest, saveAll, removeAll, saved };
export default api;
