/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads goes through window.ccShellT (shell language files); the literals here are errors for developers. */
/**
 * addons.js — the add-on loader every app uses (0.4 item A.2, session shell; docs/0.4-PART2.md § Track A; the full
 * add-on spec is docs/ADDONS-SPEC.md, session addons). No dependencies; DOM-optional.
 *
 * Canonical copy: public_html/assets/js/addons.js (owner: session shell). Every app build carries a byte-identical copy as
 * dev/addons.js (`node tools/shell/sync.mjs` copies, `--check` compares). It finds add-ons relative to its own URL, so the
 * copy in a build (or a browser edition folder) finds that build's add-ons.
 *
 *   import { AddonLoader } from "./addons.js";      (double quotes: worker linkers read single-quoted paths as imports)
 *   const loader = new AddonLoader({
 *     app: 'cadcraft', apiVersion: '1.0',
 *     makeApi: (base, addon) => ({ ...base, def, toolbar, panel, … }),   // the app's own API (A.3; A.6 for the shared parts)
 *   });
 *   await loader.start();          // find, check, import, activate(api) — never throws; the app keeps working
 *   loader.list();                 // every add-on found: {id, name, version, source, state, reason, manifest}
 *
 * WHERE ADD-ONS COME FROM (in this order; the first copy of an id wins):
 *   bundled    <build>/addons/index.json  {"addons": ["electrical", …]} — folders shipped inside the app build. The
 *              self-hosted browser edition uses the same file: drop a folder into addons/ and add its name there.
 *   installed  IndexedDB "cadcraft-addons" (store packages) — installed from the directory (A.7) through installPackage().
 * An add-on folder: addon.json + its entry module + optional lang/<locale>.json and help/help.js (compiled help).
 *
 * addon.json (checked here; anything wrong = "refused" with the reason, listed in Settings › Add-ons):
 *   id           "electrical" or "com.example.tool" — lower case letters, digits, "." and "-", 2–64, starts with a letter
 *   name         shown in Settings (≤ 60)
 *   version      semver "1.2.3"
 *   apps         ["cadcraft"] — must include this app
 *   api          "1" or "1.0" — the add-on API it needs: the same major as the app's, and a minor no newer
 *   license      SPDX id ("Apache-2.0")
 *   entry        "./main.js" — inside the folder (no "..", no URL)
 *   permissions  ["commands", "objects", …] — shown in Settings (JS add-ons have the page's access; reviewed + signed)
 *   description, author, homepage, lang ("./lang/"), help ("./help/help.js") — optional
 *   kind         "lang" = a language add-on: no entry, no code; only langFor (docs/guides/addons/language-files.md); "addon" = an ordinary
 *                code add-on (same as leaving kind out); anything else is refused
 *   langFor      [{addon: "<id>", lang: "./pid/"}] — language files laid over ANOTHER add-on's strings (adds a language, fixes
 *                words): only keys that add-on's en.json has, with the same {fills}. Any add-on may carry it; kind "lang" must.
 *                An add-on's strings = its own lang/, then the published pack layer (ccLangPacks), then these (loadStrings).
 *   default      "on" (the default) or "off": a BUNDLED add-on that starts off until the person switches it on (0.5,
 *                api.default-off; Apparel). Ignored for installed packages: installing one is already the person's choice.
 * The entry exports activate(api) (sync or async; may return a deactivate function) and optionally deactivate(api).
 *
 * TRUST (decision 14 / A.8): bundled add-ons are part of the build. Installed ones must pass AddonLoader.verify(pkg)
 * (the signature check A.8 supplies; until then nothing verifies) unless developer mode is on (localStorage
 * "cc-addons-dev" = "1"), in which case they load with a warning in Settings.
 *
 * FAILURE: an entry that does not import, an activate() that throws, rejects or takes over 10 s → the add-on is switched
 * off (remembered, with the reason), a shell message says so once, and the app carries on. The user can switch it on again.
 *
 * ON / OFF: per app, localStorage "cc-addons:<app>" {off: {id: reason}, on: {id: true}} — `on` remembers a default-off
 * bundled add-on the person switched on. Switching on activates at once; switching off
 * calls its deactivate (and the cleanups it registered) — what it cannot undo goes on reload, and Settings says so.
 *
 * The base API every add-on gets (apps add their own on top through makeApi):
 *   api.version            the app's add-on API version ("1.0")
 *   api.app                {slug, name}
 *   api.addon              {id, name, version}
 *   api.t(key, vars)       the add-on's own strings (lang/<locale>.json, then its language, then en), as i18n.js t()
 *   api.url(path)          a URL for one of its own files (works for installed add-ons too)
 *   api.storage            {get(key), set(key, value), remove(key)} — JSON in localStorage "cc-addon:<app>:<id>:"
 *   api.onDeactivate(fn)   cleanup to run when it is switched off
 *   api.log(...)           console.info with the add-on's id
 *   api.help(topics)       add compiled help topics to the help panel (done for you when addon.json has "help")
 *   api.renderEngines.register(def) / .remove(id)   (1.4, 0.8 RE.7, needs engine.run) a render engine; see ADDONS-SPEC § 16
 *   api.assistant.ask(text)  (MW.1399) a question to the person's own assistant through the Ask box; manifest permission "assistant"
 *   api.tools.add / granted   (1.6, MW.599) assistant tools, only where the host page has a tool hub (window.ccAddonTools); ADDONS-SPEC § 11
 *   api.ui.panelTab · api.rules · api.model   (1.4, 0.8 REG.1 step 4) the host APIs every app shares — see sharedApi below and hostApi()
 *   api.model.pickPoint({ prompt, signal })   (1.7, 0.14 MW.507; only where the app's model host has it: PartCraft, ModelCraft — check typeof first) asks the person
 *                          for one click on the model → { point: [x, y, z], normal: [x, y, z] | null } in millimetres in the same axes as model.addBodies, or null
 *                          when they press Esc or Enter, the signal is aborted, another pick starts or the add-on is switched off. normal is the clicked face's, towards the viewer.
 *   api.ownData            (1.5, 0.12 EC.23, needs library.data) the person's own data kept in their Library as kind `data`: signedIn(), list(format),
 *                          get(id), put({id?, name, description, sourceName, block}), remove(id). The host holds the sign-in; see ownDataHost below and ADDONS-SPEC § 21
 *   api.ui.busy(title, async (job) => …, opts)   (FX.647) the shell's "working on it" card (app-busy.js): job.stage / count / progress / signal; ADDONS-SPEC § 22
 *   api.jobs.run(path, fn, args, {onProgress, signal, transfer})   (FX.647, needs jobs.run) one of its own modules' functions in a worker (jobsHost below)
 */

import { CIVIL_HOST_ABI, checkPluginManifest } from './plugin-host/abi.js';

export const LOADER_VERSION = 1;
const NO_LICENSE = Object.freeze({ ready: Promise.resolve({ ok: false, reason: 'none' }), active: () => false, has: () => false, state: () => ({ ok: false, reason: 'none', expires: null, days_left: 0, major: null, source: null }) });
export const ACTIVATE_TIMEOUT = 10000;
export const ID_RE = /^[a-z][a-z0-9.-]{1,63}$/;
export const SEMVER_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})(?:-[0-9A-Za-z.-]{1,40})?$/;
export const PERM_RE = /^[a-z][a-z0-9.-]{0,31}$/;   // a dot is allowed for the dotted names (engine.run, 0.8 RE.7)
const SPDX_RE = /^[A-Za-z0-9.+-]{2,40}(?: (?:AND|OR|WITH) [A-Za-z0-9.+-]{2,40})*$/;

const g = globalThis;
const T = (k, v) => (typeof window !== 'undefined' && window.ccShellT ? window.ccShellT(k, v) : k);

/** "1" / "1.2" / "1.2.3" → [major, minor] or null. */
/**
 * Add-on data kept on an app's own records (0.5 AO.6): MarkupCraft markups and TakeoffCraft items carry `xd` =
 * { <add-on id>: { kind, v, data } } — kind '' (data on an ordinary record) or one of the add-on's types, v its data version,
 * data any JSON (≤ 12 000 characters per add-on, ≤ 20 add-ons). Read from files and the clipboard, so untrusted: anything
 * else is dropped. Without the add-on it is kept as it is. → a clean copy, or undefined when nothing is left.
 */
export function cleanAddonData(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = {};
  for (const [id, x] of Object.entries(v).slice(0, 20)) {
    if (!ID_RE.test(id) || /\.\.|--|[.-]$/.test(id) || !x || typeof x !== 'object' || Array.isArray(x)) continue;
    const kind = typeof x.kind === 'string' && /^([a-z][a-z0-9-]{0,40})?$/.test(x.kind) ? x.kind : null;
    const ver = Number.isInteger(x.v) && x.v >= 1 && x.v <= 9999 ? x.v : null;
    let json;
    try { json = JSON.stringify(x.data ?? null); } catch { continue; }
    if (kind === null || ver === null || json.length > 12000) continue;
    out[id] = { kind, v: ver, data: JSON.parse(json) };
  }
  return Object.keys(out).length ? out : undefined;
}

export function apiParts(v) {
  const m = /^(\d{1,3})(?:\.(\d{1,3}))?(?:\.\d{1,3})?$/.exec(String(v ?? ''));
  return m ? [Number(m[1]), Number(m[2] || 0)] : null;
}

/** MW.1612: what a .ts add-on is told outside developer mode (and a signed one always: a Library package is never compiled in the browser). */
export const TS_REFUSED = 'TypeScript add-ons are packed to JavaScript before they are added; see the add-on guide';   // i18n-ignore (a developer's message; no new shell words)

/** Check a manifest for this app and API. → {ok, manifest (normalised), reason, detail}. ts: an entry may end .ts (developer mode, a package added in this browser). */
export function checkManifest(raw, { app, apiVersion, ts = false }) {
  const bad = (reason, detail) => ({ ok: false, reason, detail: detail || '', manifest: raw && typeof raw === 'object' ? raw : null });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('manifest', 'addon.json is not an object');
  const m = {};
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id) || /\.\.|--|[.-]$/.test(raw.id)) return bad('manifest', 'id');
  m.id = raw.id;
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60 || /[\u0000-\u001f<>]/.test(raw.name)) return bad('manifest', 'name');
  m.name = raw.name.trim();
  if (typeof raw.version !== 'string' || !SEMVER_RE.test(raw.version)) return bad('manifest', 'version');
  m.version = raw.version;
  if (!Array.isArray(raw.apps) || !raw.apps.length || !raw.apps.every((a) => typeof a === 'string' && /^[a-z0-9-]{1,40}$/.test(a))) return bad('manifest', 'apps');
  m.apps = [...raw.apps];
  const need = apiParts(raw.api), have = apiParts(apiVersion);
  if (!need) return bad('manifest', 'api');
  m.api = String(raw.api);
  if (typeof raw.license !== 'string' || !SPDX_RE.test(raw.license)) return bad('manifest', 'license');
  m.license = raw.license;
  // A language add-on (kind "lang", docs/guides/addons/language-files.md) carries no code: no entry, only lang files for others (langFor).
  // kind "addon" is the ordinary code add-on (the same as no kind; the directory's upload check accepts it, so the loader must too).
  if (raw.kind !== undefined && raw.kind !== 'lang' && raw.kind !== 'addon') return bad('manifest', 'kind');
  if (raw.kind === 'lang') {
    if (raw.entry !== undefined) return bad('manifest', 'entry');
    m.kind = 'lang';
  } else {
    if (typeof raw.entry !== 'string' || !/^(\.\/)?[A-Za-z0-9_][A-Za-z0-9_./-]*\.(m?js|ts)$/.test(raw.entry) || /\.d\.ts$/.test(raw.entry) || raw.entry.includes('..') || raw.entry.includes('//')) return bad('manifest', 'entry');
    m.entry = raw.entry.replace(/^\.\//, '');
  }
  // langFor: [{addon: "<id>", lang: "./pid/"}] — language files this add-on lays over ANOTHER add-on's strings (adds a language, fixes words).
  if (raw.langFor !== undefined) {
    const lf = raw.langFor;
    if (!Array.isArray(lf) || !lf.length || lf.length > 50) return bad('manifest', 'langFor');
    m.langFor = [];
    for (const x of lf) {
      if (!x || typeof x !== 'object' || typeof x.addon !== 'string' || !ID_RE.test(x.addon) || typeof x.lang !== 'string' || x.lang.includes('..') || /^[a-z]+:|^\//i.test(x.lang)) return bad('manifest', 'langFor');
      m.langFor.push({ addon: x.addon, lang: x.lang.replace(/^\.\//, '') });
    }
  } else if (m.kind === 'lang') return bad('manifest', 'langFor');
  const perms = raw.permissions === undefined ? [] : raw.permissions;
  if (!Array.isArray(perms) || perms.length > 20 || !perms.every((p) => typeof p === 'string' && PERM_RE.test(p))) return bad('manifest', 'permissions');
  m.permissions = [...new Set(perms)];
  for (const k of ['description', 'author', 'homepage']) {
    if (raw[k] === undefined) continue;
    if (typeof raw[k] !== 'string' || raw[k].length > (k === 'description' ? 400 : 200) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw[k])) return bad('manifest', k);
    if (k === 'homepage' && !/^https:\/\/[^\s"'<>]+$/.test(raw[k])) return bad('manifest', k);
    m[k] = raw[k];
  }
  if (raw.default !== undefined) {
    if (raw.default !== 'on' && raw.default !== 'off') return bad('manifest', 'default');
    m.default = raw.default;
  }
  for (const k of ['lang', 'help']) {
    if (raw[k] === undefined) continue;
    if (typeof raw[k] !== 'string' || raw[k].includes('..') || /^[a-z]+:|^\//i.test(raw[k])) return bad('manifest', k);
    m[k] = raw[k].replace(/^\.\//, '');
  }
  // 0.8 AL.5: what it reaches outside its own files, and what it needs. imports = { engine: ["process"], host: ["doc.js"] }; signed with the package, checked again at every import.
  if (raw.imports !== undefined) {
    const im = raw.imports;
    if (!im || typeof im !== 'object' || Array.isArray(im)) return bad('manifest', 'imports');
    const out = {};
    if (im.engine !== undefined) { if (!Array.isArray(im.engine) || im.engine.length > 50 || !im.engine.every((x) => typeof x === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(x))) return bad('manifest', 'imports'); out.engine = [...new Set(im.engine)]; }
    if (im.host !== undefined) { if (!Array.isArray(im.host) || im.host.length > 200 || !im.host.every((x) => typeof x === 'string' && cleanSub(x))) return bad('manifest', 'imports'); out.host = [...new Set(im.host)]; }
    m.imports = out;
  }
  if (raw.needs !== undefined) {
    if (!Array.isArray(raw.needs) || raw.needs.length > 30) return bad('manifest', 'needs');
    m.needs = raw.needs.map((x) => (typeof x === 'string' ? { id: x, range: '*' } : x && typeof x.id === 'string' ? { id: x.id, range: typeof x.range === 'string' ? x.range : '*' } : null));
    if (m.needs.includes(null)) return bad('manifest', 'needs');
  }
  // Fit for this app, last: a well-formed add-on for another app or API is "not for this app", not "broken".
  if (!m.apps.includes(app)) return { ok: false, reason: 'app', detail: m.apps.join(', '), manifest: m };
  if (!have || need[0] !== have[0]) return { ok: false, reason: need[0] > (have ? have[0] : 0) ? 'api-newer' : 'api-older', detail: m.api, manifest: m };
  if (need[1] > have[1]) return { ok: false, reason: 'api-newer', detail: m.api, manifest: m };
  if (!ts && /\.ts$/.test(m.entry || '')) return { ok: false, reason: 'ts', detail: TS_REFUSED, manifest: m };
  return { ok: true, manifest: m, reason: '', detail: '' };
}

// ------------------------------------------------------------------ installed packages (IndexedDB)

/** {list(), get(id), put(pkg), del(id)} over IndexedDB "cadcraft-addons" (memory without IndexedDB). */
export function packageStore(factory = g.indexedDB) {
  if (!factory) {
    const mem = new Map(), watchers = [];
    const told = () => { for (const fn of watchers) { try { fn(); } catch { /* a watcher */ } } };
    return { kind: 'memory', list: async () => [...mem.values()], get: async (id) => mem.get(id) || null, put: async (p) => { mem.set(p.id, p); told(); }, del: async (id) => { mem.delete(id); told(); }, watch: (fn) => { watchers.push(fn); } };
  }
  const watchers = [];   // PERF.58: told after every put / del, so the loader can drop the stable-URL caches of a package that is gone (cleanPackageCaches)
  const told = () => { for (const fn of watchers) { try { fn(); } catch { /* a watcher */ } } };
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((resolve, reject) => {
    const req = factory.open('cadcraft-addons', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('packages', { keyPath: 'id' }); };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbp = null; }; resolve(db); };
    req.onerror = () => { dbp = null; reject(req.error); };
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('packages', mode);
      let out;
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      const r = fn(t.objectStore('packages'));
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
    });
  };
  return {
    kind: 'idb',
    list: () => run('readonly', (s) => s.getAll()),
    get: async (id) => (await run('readonly', (s) => s.get(id))) || null,
    put: (p) => run('readwrite', (s) => { s.put(p); }).then((r) => { told(); return r; }),
    del: (id) => run('readwrite', (s) => { s.delete(id); }).then((r) => { told(); return r; }),
    watch: (fn) => { watchers.push(fn); },
  };
}

// ------------------------------------------------------------------ module linking for installed packages

const IMPORT_RE = /(\bimport\s*\(\s*|\bimport\s+(?:[\w*{}\s,]+\s+from\s+)?|\bexport\s+(?:[\w*{}\s,]+\s+)?from\s+)(['"])((?:\.{1,2}\/|(?:engine|host):)[^'"\n]+)\2/g;
/** 0.8 AL.5: the two ways a package reaches outside its own files. engine:<name>/<path> = a module of an engine (lib/<name>), host:<path> = a module the app itself carries. Both must be declared in the manifest's `imports`. */
export const EXTERNAL_RE = /^(engine|host):/;
export const ENGINE_SPEC_RE = /^engine:([a-z][a-z0-9-]{0,40})\/([A-Za-z0-9_][A-Za-z0-9_./-]{0,200})$/;
export const HOST_SPEC_RE = /^host:([A-Za-z0-9_][A-Za-z0-9_./-]{0,200})$/;
const cleanSub = (p) => /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,200}$/.test(p) && !p.split('/').some((x) => x === '..' || x === '.' || x === '');

/** Resolve "./a/../b.js" against a folder path inside a package ("lib/x.js" + "../y.js" → "y.js"). null = leaves it. */
export function joinPath(fromFile, rel) {
  const parts = fromFile.split('/').slice(0, -1);
  for (const seg of rel.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(seg);
  }
  return parts.join('/');
}

// ------------------------------------------------------------------ stable package URLs (PERF.58, part 2, 2026-12-05)
/*
 * An installed package's modules used to be blob: URLs, new every session: no HTTP cache, no V8 code cache, the same import cost on every start. When a
 * service worker controls the page (public_html/sw.js, scope /) the verified package is written to Cache Storage "cc-addon-pkg:<key>" and its files are
 * read from the same-origin URLs /addons/pkg/<key>/<path>; the worker answers those from that cache ONLY (a miss is a 404, never the network, and the server
 * has no such route). Rules, in this order:
 *   - the package has already passed the Ed25519 + sha256 check on THIS start (AddonLoader.discover); an unsigned developer-mode package never takes this path;
 *   - <key> = (loader, a verified package) sha-256 over the package's signature and the resolved external URLs (signatureKey: the signature covers every file's hash and was just checked
 *     against these files, so it names the content, and hashing it costs nothing); without a signature handed over, sha-256 over the sorted (path, bytes) list of what is going to be SERVED (format tag first). Relative imports are left alone (real URLs resolve
 *     them), engine: / host: specifiers are rewritten to their resolved URL first, so the key also covers those URLs: a module that points at an external
 *     URL can never be served for a key that was made with another one. An engine taken from a downloaded package resolves to a per-session blob: URL, so an
 *     add-on that needs one stays on the blob path;

 *   - the first start that finds no cache for its key links through blob: URLs (no extra cost) and the files are written AFTER the add-on is active, in idle time,
 *     and the marker "/addons/pkg-marker/<key>" LAST, so a half-written cache is never used (the worker checks it too). A later
 *     start whose own key matches a marker that names that key and that file count uses the stable URLs and writes nothing. A marker is never trusted for a key the loader did not
 *     just compute from the verified package;
 *   - the same-origin cache is as trusted as IndexedDB, which holds the package anyway; nothing is ever served under /addons/pkg/ that the loader did not put there;
 *   - one fetch of the entry through the worker must answer 200 with the worker's own nosniff header before any URL is handed out (an older worker without the
 *     rule, or a failed write, falls back);
 *   - any throw, a missing controller / caches / crypto: the blob path, exactly as before. Circular imports stay refused (same as the blob path).
 */
export const PKG_CACHE_PREFIX = 'cc-addon-pkg:';
export const PKG_PATH = '/addons/pkg/';
export const PKG_MARKER_PATH = '/addons/pkg-marker/';
export const PKG_RETIRED_PATH = '/addons/pkg-retired/';
export const PKG_GRACE_MS = 30 * 60 * 1000;   // an unused cache is deleted this long after it was first seen unused
const PKG_CLEAN_MAX = 25;
export const PKG_KEY_RE = /^[0-9a-f]{64}$/;
const PKG_FORMAT_TAG = 'cadcraft-addon-pkg-url 1\n';
const PKG_TYPES = { js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', wasm: 'application/wasm', css: 'text/css; charset=utf-8',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', html: 'text/plain; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', woff2: 'font/woff2', bin: 'application/octet-stream' };
export const pkgContentType = (p) => PKG_TYPES[(/\.([A-Za-z0-9]+)$/.exec(p) || [])[1]?.toLowerCase()] || 'application/octet-stream';
const U8 = (typeof Uint8Array === 'function') ? Uint8Array : null;
const enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
async function bytesOfFile(v) {
  if (v instanceof U8) return v;
  if (typeof v === 'string') return enc.encode(v);
  if (v instanceof ArrayBuffer) return new U8(v);
  if (ArrayBuffer.isView(v)) return new U8(v.buffer, v.byteOffset, v.byteLength);
  if (v && typeof v.arrayBuffer === 'function') return new U8(await v.arrayBuffer());
  throw new Error('not a file');
}
/** The key of a set of files about to be served: sha-256 hex over the format tag and, sorted by path, path NUL length NUL bytes LF. */
export async function packageKey(finals, subtle = g.crypto && g.crypto.subtle) {
  if (!subtle || !enc) return null;
  const paths = Object.keys(finals).sort();
  const parts = [enc.encode(PKG_FORMAT_TAG)];
  for (const p of paths) { parts.push(enc.encode(p + '\u0000' + finals[p].length + '\u0000'), finals[p], enc.encode('\n')); }
  let n = 0; for (const x of parts) n += x.length;
  const all = new U8(n); let at = 0; for (const x of parts) { all.set(x, at); at += x.length; }
  return [...new U8(await subtle.digest('SHA-256', all))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/**
 * The key of a package that has just been verified, from its signature (round 2, 2026-12-05): sha-256 over a format tag, the signature's algorithm, key id and value, and the
 * resolved engine:/host: URLs (sorted). The Ed25519 signature covers the manifest, the id, the version and every file's sha-256, and verifyPackage has just checked it
 * against exactly the files in hand, so these bytes name this content; the URLs are what the served modules were rewritten with. A few hundred bytes to hash instead of the
 * whole package (about 5 ms for hvac), which is what makes a start that finds a cache cost no more than a blob start.
 */
export async function signatureKey(signature, ext, subtle = g.crypto && g.crypto.subtle) {
  if (!subtle || !enc || !signature || typeof signature.sig !== 'string' || !signature.sig || typeof signature.key !== 'string') return null;
  const lines = [...ext.entries()].map(([k, v]) => k + '=' + v).sort();
  const bytes = enc.encode('cadcraft-addon-pkg-url 2 signature\n' + String(signature.alg) + '\n' + signature.key + '\n' + signature.sig + '\n' + lines.join('\n') + '\n');
  return [...new U8(await subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pkgHeaders = (p) => ({ 'Content-Type': pkgContentType(p), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
async function readMarker(cache, origin, key) {
  try { const r = await cache.match(origin + PKG_MARKER_PATH + key); const j = r ? await r.json() : null; return j && typeof j === 'object' ? j : null; } catch { return null; }
}

/** The stable-URL half of linkPackage. → {urls, revoke, key} (marker found, probe passed), {miss, key, write} (no cache yet: blob now, write later) or null (blob path). `stable` = {origin, caches, controller, fetch, meta: {id, version, installedAt}, probe}. */
async function linkStable(files, text, ext, stable, isJs) {
  const { origin, caches: cs } = stable;
  if (!cs || !stable.controller || !origin || ![...ext.values()].every((u) => typeof u === 'string' && !/^blob:/.test(u))) return null;
  let finals = null;
  const makeFinals = async () => {   // what is going to be served: modules with engine:/host: rewritten, every other file as it is
    const f = {};
    for (const [p, v] of Object.entries(files)) {
      if (isJs(p)) {
        const out = text[p].replace(IMPORT_RE, (all, head, q, rel) => (EXTERNAL_RE.test(rel) ? head + q + ext.get(rel) + q : all));
        f[p] = out === text[p] && v instanceof U8 ? v : enc.encode(out);
      } else f[p] = await bytesOfFile(v);
    }
    return f;
  };
  // the key: from the verified signature when the loader hands it over (cheap), else from the bytes about to be served
  let key = stable.signature ? await signatureKey(stable.signature, ext, stable.subtle) : null;
  if (!key) { finals = await makeFinals(); key = await packageKey(finals, stable.subtle); }
  if (!key) return null;
  const paths = Object.keys(files);
  const base = origin + PKG_PATH + key + '/';
  const cache = await cs.open(PKG_CACHE_PREFIX + key);
  const marker = await readMarker(cache, origin, key);
  if (!(marker && marker.key === key && marker.files === paths.length)) {
    // No (valid) marker: this start links through blob: URLs, as before, and costs nothing extra. The cache is written AFTER the add-on is active (the loader
    // calls writeCache in idle time), files first and the marker last; the next start finds the marker and uses the stable URLs. A tab closed halfway leaves no marker.
    const write = async () => {
      if (!finals) finals = await makeFinals();
      for (let i = 0; i < paths.length; i += 16) await Promise.all(paths.slice(i, i + 16).map((p) => cache.put(base + p, new Response(finals[p], { status: 200, headers: pkgHeaders(p) }))));
      const meta = stable.meta || {};
      await cache.put(origin + PKG_MARKER_PATH + key, new Response(JSON.stringify({ key, id: meta.id || '', version: meta.version || '', installedAt: meta.installedAt || 0, files: paths.length, at: Date.now() }), { status: 200, headers: { 'Content-Type': 'application/json' } }));   // LAST
      return true;
    };
    return { miss: true, key, write };
  }
  if (await cache.match(origin + PKG_RETIRED_PATH + key)) await cache.delete(origin + PKG_RETIRED_PATH + key);   // in use again: not on its way out
  const probe = stable.probe && stable.probe in files ? stable.probe : paths.find(isJs) || paths[0];
  const r = await stable.fetch(base + probe);
  if (!r || r.status !== 200 || r.headers.get('x-content-type-options') !== 'nosniff' || r.headers.get('cache-control') !== pkgHeaders(probe)['Cache-Control']) return null;   // answered by something else (an older worker, the network)
  try { if (r.body && r.body.cancel) r.body.cancel().catch(() => {}); } catch { /* read enough */ }   // not awaited: the status and headers are all that is checked
  const urls = {};
  for (const p of paths) urls[p] = base + p;
  return { urls, revoke() { /* nothing per page: the caches outlive it, cleanPackageCaches drops the unused ones */ }, key };
}

/**
 * Turn a package's files into URLs: every JS module's relative imports point at the other modules' blob: URLs. Modules
 * must form a tree or DAG (a circle cannot be linked through blob: URLs) → {urls: {path: url}, revoke()} or throws.
 * @param {Object<string, Blob|string|ArrayBuffer|Uint8Array>} files  path inside the package → contents
 * stable (PERF.58 part 2, see above): only passed for a package that has just been verified; with a cache for its key: {urls, revoke, key} with /addons/pkg/ URLs; without one: the blob result plus {pendingKey, writeCache()} (the loader calls it after activation).
 */
/** The libraries' versions a packed Studio page states: <script type="application/json" id="cc-vendor-pins">{"cpython-wasi":"3.14.7",…}</script>; null when the page has none. */
export function readVendorPins(doc = typeof document !== 'undefined' ? document : null) {
  try {
    const tag = doc && doc.getElementById && doc.getElementById('cc-vendor-pins');
    const j = tag ? JSON.parse(tag.textContent) : null;
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch { return null; }
}

export async function linkPackage(files, { createURL = (b) => URL.createObjectURL(b), revokeURL = (u) => URL.revokeObjectURL(u), external = null, stable = null, pins = null, compile = null } = {}) {
  // MW.1612: .ts files are code only where the caller hands over the compiler (developer mode, a package added in this browser): each becomes its .js
  // (addons-ts.js), imports between them included, and the .ts path keeps answering with the same URL (the manifest's entry may name it)
  if (compile && Object.keys(files).some((p) => /\.ts$/.test(p) && !/\.d\.ts$/.test(p))) {
    const c = await compile(files);
    const out = await linkPackage(c.files, { createURL, revokeURL, external, pins });
    for (const [from, to] of Object.entries(c.renamed)) out.urls[from] = out.urls[to];
    out.tsErrors = c.errors;
    return out;
  }
  const isJs = (p) => /\.m?js$/.test(p);
  const text = {};
  const dec = typeof TextDecoder === 'function' ? new TextDecoder() : null;   // PERF.58: a sync decode of the bytes already in memory; Blob.text() per file was ~20 ms of hvac's start
  for (const [p, v] of Object.entries(files)) if (isJs(p)) text[p] = typeof v === 'string' ? v : dec && (v instanceof Uint8Array || v instanceof ArrayBuffer) ? dec.decode(v) : await new Blob([v]).text();
  // 0.14 Studio size (Lane F, Part 2): a packed Studio keeps each shared library only at its version folder (assets/vendor/<lib>/<version>/, no `current` link: a zip or an installer cannot rely on
  // symlinks). A package from the Library names `/assets/vendor/<lib>/current/`; the page says which version each library is (<script id="cc-vendor-pins">), and the same pin the packer
  // writes into the bundled add-ons is applied here, after the signature was checked, to the code that runs. No pins (the site, a browser app) = untouched.
  if (pins) for (const p of Object.keys(text)) text[p] = text[p].replace(/(\/assets\/vendor\/)([a-z0-9._-]+)\/current\//g, (all, head, lib) => (typeof pins[lib] === 'string' && pins[lib] ? head + lib + '/' + pins[lib] + '/' : all));
  const deps = {};
  const ext = new Map();   // engine:/host: specifiers found → URL (resolved by `external`, which also enforces what the manifest declared)
  for (const [p, src] of Object.entries(text)) {
    deps[p] = [];
    for (const m of src.matchAll(IMPORT_RE)) {
      if (EXTERNAL_RE.test(m[3])) { ext.set(m[3], null); continue; }
      const target = joinPath(p, m[3]);
      if (target === null || !(target in files)) throw Object.assign(new Error(p + ' imports ' + m[3] + ', which is not in the add-on'), { code: 'link' });
      deps[p].push(target);
    }
  }
  for (const spec of ext.keys()) {
    if (typeof external !== 'function') throw Object.assign(new Error('imports ' + spec + ', which a package may not do here'), { code: 'link' });
    const u = await external(spec);
    if (!u) throw Object.assign(new Error('imports ' + spec + ', which is not available'), { code: 'link' });
    ext.set(spec, u);
  }
  const order = [], state = {};   // modules, each after the ones it imports
  const visit = (p, stack) => {
    if (state[p] === 2) return;
    if (state[p] === 1) throw Object.assign(new Error('modules import each other in a circle: ' + [...stack, p].join(' → ')), { code: 'link' });
    state[p] = 1;
    for (const d of deps[p] || []) if (isJs(d)) visit(d, [...stack, p]);
    order.push(p);
    state[p] = 2;
  };
  for (const p of Object.keys(text)) visit(p, []);
  // PERF.58 part 2: stable same-origin URLs from the service worker's cache; anything that goes wrong there leaves the blob path below untouched
  if (stable) {
    let r = null;
    try { r = await linkStable(files, text, ext, stable, isJs); } catch (e) { r = null; if (typeof stable.onFallback === 'function') { try { stable.onFallback(e); } catch { /* a listener */ } } }
    if (r && !r.miss) return r;
    var pending = r && r.miss ? r : null;
  }
  const urls = {};
  const made = [];
  for (const [p, v] of Object.entries(files)) {
    if (isJs(p)) continue;
    const type = /\.json$/.test(p) ? 'application/json' : /\.svg$/.test(p) ? 'image/svg+xml' : /\.wasm$/.test(p) ? 'application/wasm' : /\.css$/.test(p) ? 'text/css' : '';
    // PERF.58 (2026-12-03): a data file's blob and URL are made the first time something asks for it (hvac: 172 of 193 files are lang and help files; copying
    // 1.2 MB into blobs and minting 172 URLs cost ~75 of ~95 ms per start). The key is still listed (Object.keys), the value is the same URL, minted once.
    Object.defineProperty(urls, p, {
      enumerable: true, configurable: true,
      get() { const u = createURL(v instanceof Blob ? v : new Blob([v], { type })); made.push(u); Object.defineProperty(urls, p, { value: u, enumerable: true, configurable: true, writable: true }); return u; },
    });
  }
  for (const p of order) {
    const src = text[p].replace(IMPORT_RE, (all, head, q, rel) => head + q + (EXTERNAL_RE.test(rel) ? ext.get(rel) : urls[joinPath(p, rel)]) + q);
    urls[p] = createURL(new Blob([src], { type: 'text/javascript' }));
    made.push(urls[p]);
  }
  const out = { urls, revoke: () => made.forEach((u) => { try { revokeURL(u); } catch { /* gone */ } }) };
  if (typeof pending !== 'undefined' && pending) { out.pendingKey = pending.key; out.writeCache = pending.write; }   // PERF.58: the loader writes the cache once the add-on is active
  return out;
}

// ------------------------------------------------------------------ the add-on's own strings

function fillText(text, vars) {
  return String(text).replace(/\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}
/** Two values (text or plural object) carry the same {fills}. */
function sameFills(a, b) {
  const f = (v) => [...new Set((typeof v === 'string' ? [v] : Object.values(v)).join('\u0000').match(/\{[A-Za-z_][A-Za-z0-9_]*\}/g) || [])].sort().join();
  return f(a) === f(b);
}

function makeT(strings, locale) {
  let pr = null;
  return (key, vars = {}) => {
    const v = strings[key];
    if (v === undefined) return key;
    if (typeof v === 'string') return fillText(v, vars);
    const n = vars.n;
    if (n !== undefined && n !== null && typeof v['=' + n] === 'string') return fillText(v['=' + n], vars);
    let c = 'other';
    try { pr = pr || new Intl.PluralRules(locale); c = n === undefined || n === null ? 'other' : pr.select(Number(n)); } catch { c = 'other'; }
    return fillText(typeof v[c] === 'string' ? v[c] : v.other, vars);
  };
}

// ------------------------------------------------------------------ api.jobs (FX.647, 2026-11-29)
/**
 * api.jobs.run(path, fn, args, { onProgress(f, detail), signal, transfer }) → Promise<result> — run fn(args, ctx) exported by one of the
 * add-on's OWN modules (path inside its folder or package, as api.url takes it) in a module worker, off the page's thread
 * (addon-job-worker.js, one worker per job). ctx = { progress(f 0..1, detail), cancelled() }. signal aborted (e.g. the busy card's
 * job.signal) → the job is told, ended after JOB_GRACE_MS, and the promise rejects with code 'cancelled'. Needs the manifest permission
 * "jobs.run"; without it the add-on has no api.jobs. No Worker (Node tests): the function runs on the page, with the same ctx.
 * Errors carry code: 'cancelled' | 'bad_path' | 'bad_fn' | 'job_failed' | 'worker_failed'.
 */
export const JOBS_PERMISSION = 'jobs.run';
export const JOB_GRACE_MS = 250;
const JOB_FN_RE = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
export function jobsHost(urlFor, { workerUrl = null, makeWorker = null } = {}) {
  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  return {
    run(path, fn, args = null, { onProgress = null, signal = null, transfer = [] } = {}) {
      const url = typeof path === 'string' && !/^[a-z][a-z0-9+.-]*:/i.test(path) ? urlFor(path) : null;   // the add-on's own file, never a URL
      if (!url) return Promise.reject(fail('bad_path', 'jobs.run: a module of the add-on’s own package'));
      if (!JOB_FN_RE.test(String(fn))) return Promise.reject(fail('bad_fn', 'jobs.run: the name of an exported function'));
      if (signal && signal.aborted) return Promise.reject(fail('cancelled'));
      const progress = (f, detail) => { try { if (typeof onProgress === 'function') onProgress(f, detail); } catch { /* add-on */ } };
      const canWork = typeof Worker === 'function' && (workerUrl || makeWorker);
      if (!canWork) {   // on the page: same contract, no thread of its own
        let stop = false;
        signal?.addEventListener('abort', () => { stop = true; }, { once: true });
        return import(url).then(async (mod) => {
          if (typeof mod[fn] !== 'function') throw fail('bad_fn', fn + ' is not a function of the job module');
          const v = await mod[fn](args, { progress, cancelled: () => stop });
          if (stop) throw fail('cancelled');
          return v;
        });
      }
      return new Promise((resolve, reject) => {
        let w;
        try {
          if (makeWorker) w = makeWorker();
          else {
            // started from a blob: stub that imports the worker script, as PartCraft's own workers are: a blob: worker takes the page's
            // cross-origin isolation (PartCraft's page is COEP require-corp), where a worker loaded straight from its URL would need a COEP header of its own
            const stub = URL.createObjectURL(new Blob(['import ' + JSON.stringify(workerUrl) + ';\n'], { type: 'text/javascript' }));
            try { w = new Worker(stub, { type: 'module', name: 'add-on job' }); } finally { setTimeout(() => URL.revokeObjectURL(stub), 60000); }
          }
        } catch (e) { reject(fail('worker_failed', e && e.message)); return; }
        let over = false, grace = null;
        const end = (fnEnd, v) => { if (over) return; over = true; if (grace) clearTimeout(grace); try { w.terminate(); } catch { /* gone */ } signal?.removeEventListener('abort', onAbort); fnEnd(v); };
        const onAbort = () => { try { w.postMessage({ t: 'cancel' }); } catch { /* gone */ } grace = setTimeout(() => end(reject, fail('cancelled')), JOB_GRACE_MS); };
        signal?.addEventListener('abort', onAbort, { once: true });
        w.onmessage = (ev) => {
          const m = ev.data || {};
          if (m.t === 'progress') progress(m.f, m.detail);
          else if (m.t === 'done') { if (signal?.aborted) end(reject, fail('cancelled')); else end(resolve, m.value); }   // a job that saw Stop and returned is still a stopped job (same as on the page)
          else if (m.t === 'error') end(reject, fail(signal?.aborted ? 'cancelled' : (m.code || 'job_failed'), m.message));
        };
        w.onerror = (ev) => { ev.preventDefault?.(); end(reject, fail('worker_failed', ev.message)); };
        try { w.postMessage({ t: 'run', url, fn: String(fn), args }, Array.isArray(transfer) ? transfer : []); } catch (e) { end(reject, fail('job_failed', e && e.message)); }
      });
    },
  };
}

// ------------------------------------------------------------------ api.ownData (add-on API 1.5, 0.12 EC.23)

/**
 * MW.1399 (ADDONS-SPEC § 26): api.assistant for one add-on whose manifest lists "assistant". A thin pass to the page's Ask box (window.ccAsk):
 * the question goes where the person's own questions go, shows in that box's history, and runs under the same permissions and limits. The add-on
 * gets no key, no address and no choice of model. `source` = () → the box (tests pass one).
 *   await ask(text) → { state: 'answer', text } | { state: 'waiting', onAnswer(fn) → off() } | { state: 'none' } | { state: 'failed', message }
 * onAnswer's fn gets one { state: 'answer', text } or { state: 'failed', message } when a connected assistant has replied or the question ended.
 */
export const ASSISTANT_PERMISSION = 'assistant';
export const ASSISTANT_LIMIT = 2000;   // the Ask box cuts a question there (ai-ask.js LIMITS.question)
/** MW.1503: what the person's own engine says about itself ({ model, local }), {} when it says nothing. Studio's entry wins, as in app-ai-ownkey.js. */
export function engineFacts(list = g.ccAskEngines) {
  try {
    const p = Array.isArray(list) ? list.find((x) => x && x.id === 'studio') || list.find((x) => x && x.id === 'own-ai-key') : null;
    const i = p && typeof p.info === 'function' ? p.info() : null;
    return i && i.model ? { model: String(i.model).slice(0, 80), local: i.local === true } : {};
  } catch { return {}; }
}

export function assistantHost(e, source = null) {
  const page = () => (source ? source() : g.ccAsk) || null;
  const ended = (q) => (!q ? { state: 'failed', message: '' } : q.state === 'answered' ? { state: 'answer', text: String(q.answer || ''), ...(q.route === 'engine' ? engineFacts() : {}) }
    : q.state === 'no_route' ? { state: 'none' } : q.state === 'failed' || q.state === 'cancelled' ? { state: 'failed', message: String(q.error || '') } : null);
  return {
    limit: ASSISTANT_LIMIT,
    async ask(text) {
      const p = page();
      if (typeof text !== 'string' || !text.trim()) throw new Error('assistant.ask: a question is needed');
      if (!p || typeof p.ask !== 'function' || (typeof p.state === 'function' && !p.state().attached)) return { state: 'none' };
      let q;
      try { q = await p.ask(text); } catch (err) { return { state: 'failed', message: String((err && err.message) || err) }; }
      const box = p.box, done = ended(q);
      if (done) return done;
      if (!box || typeof box.on !== 'function') return { state: 'failed', message: '' };
      return {
        state: 'waiting',
        onAnswer(fn) {
          let off = null, over = false;
          const stop = () => { over = true; if (off) { off(); off = null; } };
          const look = () => { if (over) return; const r = ended(box.get(q.id)); if (r) { stop(); fn(r); } };
          off = box.on(look);
          if (e && Array.isArray(e.cleanups)) e.cleanups.push(stop);
          look();   // it may have been answered in the meantime
          return stop;
        },
      };
    },
  };
}

/**
 * FX.1331 (ADDONS-SPEC § TeamWork): api.live for one add-on, over whatever TeamWork session this window is in. Safe to call with
 * no session (everything answers false / empty). Other people's state and messages reach the add-on only when they run the
 * same version of it; the rest are listed by players() with same:false. `source` = () → the window's host.live (tests pass one).
 */
export const LIVE_PERMISSION = 'live';
export function liveHost(e, source = null) {
  const id = e.id, version = String(e.manifest.version);
  const find = source || (() => (typeof window !== 'undefined' ? window.ccLive : null));
  const subs = new Map(), offs = [];
  let client = null, unwatch = null, pending = false;
  const emit = (type, data) => { for (const fn of subs.get(type) || []) { try { fn(data); } catch (err) { console.warn('[' + id + '] live ' + type, err); } } };
  const players = () => {
    if (!client) return [];
    const out = [];
    for (const p of client.peers.values()) {
      if (p.c === client.c || p.role === 'assistant' || p.role === 'replica' || p.state === 'gone' || p.state === 'removed' || p.state === 'left') continue;
      const pr = client.presence.get(p.c), a = pr && pr.ad && pr.ad[id];
      const same = !!a && a.v === version;
      out.push({ id: p.c, name: p.name || '', role: p.role, version: a ? a.v : null, same, state: same ? a.s : null });
    }
    return out;
  };
  // several changes in one frame tell the add-on once
  const changedSoon = () => { if (pending) return; pending = true; Promise.resolve().then(() => { pending = false; emit('players'); }); };
  const bind = (c) => {
    if (c === client) return;
    for (const off of offs.splice(0)) off();
    client = c || null;
    if (client) {
      offs.push(client.on('addon-state', changedSoon), client.on('peer', changedSoon));
      offs.push(client.on('addon-message', (m) => {
        if (m.id !== id || m.v !== version) return;
        const p = client.peers.get(m.c);
        emit('message', { from: m.c, mine: m.c === client.c, name: (p && p.name) || '', data: m.d, private: !!m.to });
      }));
      offs.push(client.on('addon-data', (m) => { if (m.id === id && m.v === version) emit('data', { key: m.k, value: m.val, rev: m.rev, from: m.c }); }));
      offs.push(client.on('addon-refuse', (m) => { if (m.id === id) emit('refused', { reason: m.reason, key: m.k }); }));
      offs.push(client.on('welcome', () => emit('change')), client.on('addons', () => emit('change')), client.on('status', () => emit('change')));
    }
    emit('change');
  };
  const watch = () => {
    const lv = find();
    if (lv && !unwatch) { unwatch = lv.on(bind); bind(lv.client); }
    return client && !client.final ? client : null;
  };
  const table = () => { const c = watch(), t = c && c.addons && c.addons.data[id]; return t && t.v === version ? t.keys : {}; };
  // the session's window may appear after the add-on (Studio wires Live on first use): look again while someone listens
  let timer = null;
  e.cleanups.push(() => {
    if (timer) clearInterval(timer);
    if (client) client.setAddonState(id, version, null);
    for (const off of offs.splice(0)) off();
    if (unwatch) unwatch();
    subs.clear(); client = null; unwatch = null;
  });
  return {
    status() {
      const c = watch();
      const on = !!c && !(c.addons && !c.addons.on);
      return { session: !!c, on, canSend: !!c && c.addonsMaySend, messages: !!(c && c.addons), me: c ? { id: c.c, role: c.role, name: (c.o && c.o.name) || '' } : null };
    },
    players: () => { watch(); return players(); },
    state: {
      set: (s) => { const c = watch(); return !!c && c.setAddonState(id, version, s); },
      clear: () => { const c = watch(); if (c) c.setAddonState(id, version, null); },
    },
    send: (data, opts = {}) => { const c = watch(); return !!c && c.sendAddon(id, version, data, opts.to || 0); },
    data: {
      get: (k) => { const r = table()[k]; return r ? { value: r[0], rev: r[1] } : null; },
      keys: () => Object.keys(table()),
      set: (k, value, opts = {}) => { const c = watch(); return !!c && c.setAddonData(id, version, k, value, opts.rev); },
    },
    on(type, fn) {
      if (!subs.has(type)) subs.set(type, new Set());
      subs.get(type).add(fn);
      watch();
      if (!unwatch && !timer && typeof window !== 'undefined') timer = setInterval(() => { if (watch() || unwatch) { clearInterval(timer); timer = null; } }, 1000);
      return () => subs.get(type) && subs.get(type).delete(fn);
    },
  };
}

/**
 * "Your own data": a set an add-on keeps for the person is a private Library item of kind `data`. The host does the talking, with the page's own Library
 * sign-in (sessionStorage `<app>.library.token`, kept by the app's Library panel); the add-on never sees the token, the base path or any other kind of item.
 * Given to an add-on only when its manifest lists the permission `library.data` (AddonLoader.baseApi).
 *   signedIn() → bool · list(format) → [{id, name, format, description, sourceName, updatedAt}] · get(id) → {name, block, description}
 *   put({id?, name, description, sourceName, block}) → {id} · remove(id)
 * Errors carry .code: 'closed' (My objects is not open yet), 'signin', 'server', 'network', 'missing', 'size'.
 * The host forces kind `data`: list asks for it, put writes it, get and remove read the item's own kind first and refuse any other.
 */
export const OWNDATA_PERMISSION = 'library.data';
const OD_BASE = '/api/v1/library';
const OD_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function ownDataHost({ app, fetchFn = null, sessionStore = null } = {}) {
  const slug = String(app || '').replace(/[^a-z0-9-]/g, '');
  const key = slug + '.library.token';
  const fail = (code, message, status) => Object.assign(new Error(message || code), { code, status });
  const ss = () => { try { return sessionStore || g.sessionStorage || null; } catch { return null; } };
  // CadCraft keeps the bare token, BimCraft a JSON {token, expires_at}
  const token = () => {
    try {
      const s = ss(), raw = s && slug ? s.getItem(key) : null;
      if (!raw) return null;
      if (raw[0] === '{') { const o = JSON.parse(raw); return o && typeof o.token === 'string' && o.token && (!o.expires_at || Date.parse(o.expires_at) > Date.now()) ? o.token : null; }
      return raw;
    } catch { return null; }
  };
  const forget = () => { try { const s = ss(); s && s.removeItem(key); } catch { /* the page's own */ } };
  const versions = new Map();
  async function request(path, { method = 'GET', body = null, raw = false } = {}) {
    const tk = token();
    if (!tk) throw fail('signin', 'not signed in');
    const headers = { Accept: 'application/json', Authorization: 'Bearer ' + tk };
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try { res = await (fetchFn || g.fetch)(OD_BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'omit' }); }
    catch { throw fail('network', 'the Library could not be reached'); }
    if (raw && res.ok) return res;
    let json = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    const msg = json && typeof json.message === 'string' ? json.message.slice(0, 300) : '';
    if (res.status === 401) { forget(); throw fail('signin', msg || 'the sign-in ended', 401); }
    if (res.status === 404 && (/my objects is not open/i.test(msg) || (method !== 'DELETE' && path.startsWith('/my-items')))) throw fail('closed', msg || 'My objects is not open yet.', 404);
    if (!res.ok || !json || json.status === 'error') throw fail(res.status === 404 ? 'missing' : res.status === 413 ? 'size' : 'server', msg || 'the Library answered ' + res.status, res.status);
    return json.data ?? {};
  }
  const uuidOf = (id) => { if (!OD_UUID.test(String(id))) throw fail('missing', 'not a Library id'); return String(id).toLowerCase(); };
  // the item's own kind, read from the Library before anything is read or removed; the version rides along
  async function dataItem(uuid) {
    const d = await request('/items/' + uuid);
    const it = d.item || {};
    if (it.kind !== 'data') throw fail('missing', 'that Library item is not a set of your own data');
    const v = Number(it.version || it.latest_version || (Array.isArray(it.versions) && it.versions.length ? Math.max(...it.versions.map((x) => +x.version || 0)) : 0)) || 1;
    return v;
  }
  return Object.freeze({
    signedIn: () => !!token(),
    async list(format) {
      const out = [];
      for (let page = 1; page <= 6; page++) {
        const p = new URLSearchParams({ kind: 'data', page: String(page), per: '48' });
        if (format) p.set('format', String(format));
        const d = await request('/my-items?' + p);
        const items = Array.isArray(d.items) ? d.items : [];
        for (const it of items) {
          if (!it || !OD_UUID.test(String(it.uuid)) || it.kind !== 'data') continue;
          const v = Number(it.version || it.latest_version || it.current_version || 0);
          if (v > 0) versions.set(it.uuid, v);
          out.push({ id: it.uuid, name: it.name, format: it.data_format || format, description: it.description, sourceName: it.source_name || '', updatedAt: it.updated_at || null });
        }
        if (!items.length || out.length >= (+d.total || 0)) break;
      }
      return out;
    },
    async get(id) {
      const uuid = uuidOf(id);
      const v = await dataItem(uuid);
      versions.set(uuid, v);
      const res = await request('/items/' + uuid + '/' + v + '/item.json?dynamic=1', { raw: true });
      let item = null;
      try { item = JSON.parse(await res.text()); } catch { throw fail('server', 'the Library sent a file that is not JSON'); }
      if (!item || typeof item !== 'object' || item.kind !== 'data' || !item.data) throw fail('missing', 'that Library item holds no data');
      return { name: item.name, block: item.data, description: item.description };
    },
    async put({ id, name, description, sourceName, block } = {}) {
      const body = { item: { format: 1, kind: 'data', name, description: description || '', data: block }, source_name: String(sourceName || '').slice(0, 160) };
      if (id) { body.uuid = uuidOf(id); await dataItem(body.uuid); }   // a new version only of a set that is data
      const d = await request('/my-items', { method: 'POST', body });
      const uuid = d.uuid || (d.item && d.item.uuid) || body.uuid;
      if (!uuid || !OD_UUID.test(String(uuid))) throw fail('server', 'the Library did not say where it was kept');
      if (d.version) versions.set(uuid, +d.version); else versions.delete(uuid);
      return { id: uuid };
    },
    async remove(id) {
      const uuid = uuidOf(id);
      await dataItem(uuid);
      await request('/my-items?uuid=' + uuid, { method: 'DELETE' });
      versions.delete(uuid);
    },
  });
}

// ------------------------------------------------------------------ the loader

/** a > b for dotted versions ("0.1.10" > "0.1.8"); a pre-release tag after "-" is ignored. */
function newerVersion(a, b) {
  const p = (v) => String(v || '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

/** Optional shared URL source (off by default; no site URL is hardcoded in the host). */
function sharedAddonsBase(loader) {
  let raw = typeof g.ccAddonsBase === 'string' ? g.ccAddonsBase : '';
  if (!raw) { try { const ls = g['local' + 'Storage']; raw = (ls && ls.getItem('cc.addons.base')) || ''; } catch { /* blocked */ } }
  if (!raw && loader && typeof loader.sharedBase === 'string') raw = loader.sharedBase;
  const s = String(raw || '').trim();
  if (!s || !s.match(/^(?:https?:\/\/[^\s"'<>]+|\/[A-Za-z0-9_./-]*)$/)) return '';
  return s.endsWith('/') ? s : s + '/';
}

/** Absolute path of the local add-ons directory written by the installer.
 *  Desktop shell (0.17) supplies the user's home via cadcraftDesktop.localAddonsDir,
 *  homeDir() or the HOME/USERPROFILE env values; DevTools and window.ccLocalAddonsDir can override. */
function localAddonsDir(loader, bridge) {
  let raw = bridge && typeof bridge.localAddonsDir === 'string' ? bridge.localAddonsDir : '';
  if (!raw && typeof g.ccLocalAddonsDir === 'string') raw = g.ccLocalAddonsDir;
  if (!raw) { try { const ls = g['local' + 'Storage']; raw = (ls && ls.getItem('cc.addons.dir')) || ''; } catch { /* blocked */ } }
  if (!raw && bridge && typeof bridge.homeDir === 'function') {
    try { const h = bridge.homeDir(); if (typeof h === 'string' && h.trim()) raw = h.trim() + '/.config/civilcraft/addons'; } catch { /* blocked */ }
  }
  if (!raw && bridge && bridge.env && typeof bridge.env['HOME'] === 'string' && bridge.env['HOME']) {
    raw = bridge.env['HOME'] + '/.config/civilcraft/addons';
  } else if (!raw && bridge && bridge.env && typeof bridge.env.USERPROFILE === 'string' && bridge.env.USERPROFILE) {
    raw = bridge.env.USERPROFILE + '\\civilcraft\\addons';
  }
  if (!raw && loader && typeof loader.localAddonsDir === 'string') raw = loader.localAddonsDir;
  return String(raw || '').trim();
}

async function readDesktopText(bridge, path) {
  const bytes = await bridge.readFile(path);
  if (bytes === null || bytes === undefined) return null;
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u.byteLength > 512 * 1024) return null;
  return new TextDecoder().decode(u);
}

const resolveRelative = (base, rel) => {
  const parts = String(base || '').split('/').slice(0, -1);
  for (const seg of String(rel || '').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
};

/** Reads a local ES module through the desktop bridge and rewrites relative imports to blob URLs. */
async function loadDesktopModule(bridge, baseDir, rel, cache) {
  const clean = String(rel || '').replace(/^\.\//, '');
  if (!clean.match(/^[A-Za-z0-9_][A-Za-z0-9_./-]*\.m?js$/) || clean.includes('..')) return null;
  if (cache.has(clean)) return cache.get(clean);
  if (cache.size >= 24) return null;
  const promise = (async () => {
    const text = await readDesktopText(bridge, baseDir + '/' + clean);
    if (text === null) return null;
    let body = text;
    for (const m of [...body.matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)]) {
      const target = resolveRelative(clean, m[2]);
      const url = await loadDesktopModule(bridge, baseDir, target, cache);
      if (url) body = body.replace(m[0], 'from "' + url + '"');
    }
    // Dynamic new URL('./file', import.meta.url).href (used for cache-busted core reload).
    for (const m of [...body.matchAll(/new\s+URL\(\s*(['"])(\.[^'"]+)\1\s*,\s*import\.meta\.url\s*\)\s*\.href/g)]) {
      const target = resolveRelative(clean, m[2]);
      const url = await loadDesktopModule(bridge, baseDir, target, cache);
      if (url) body = body.replace(m[0], JSON.stringify(url));
    }
    return typeof URL['createObject' + 'URL'] === 'function'
      ? URL['createObject' + 'URL'](new Blob([body], { type: 'text/javascript' }))
      : null;
  })();
  cache.set(clean, promise);
  return promise;
}

/** Theme-aware inline style for plugin settings gears: build-desktop.mjs links the installed
 *  Studio's CSS, so the gear must carry its own contrast without depending on checkout CSS. */
function gearInlineStyle() {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const space = root && root.getAttribute('data-space');
  const dark = space === 'model' || (!space && typeof matchMedia === 'function'
    && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const fg = dark ? '#E8EEF4' : '#17202B';
  const bg = dark ? '#252D37' : '#FFFFFF';
  const border = dark ? '#6C7A8A' : '#7A8796';
  return 'display:inline-grid;place-items:center;width:1.6rem;height:1.6rem;min-width:1.6rem;padding:0;' +
    'color:var(--ink,' + fg + ');background:var(--sheet-2,' + bg + ');' +
    'border:1px solid var(--line,' + border + ');border-radius:4px;cursor:pointer;font:inherit;line-height:1';
}

/** Opens Settings and selects the given plugin's settingsSection (used by row and panel gears). */
export function openAddonSettings(addonId) {
  const dlg = document.querySelector('[data-app-settings]');
  if (!dlg) return;
  const openBtn = document.querySelector('[data-settings-open]');
  if (openBtn && typeof openBtn['click'] === 'function') openBtn['click']();
  // build-desktop.mjs links the installed Studio's CSS, so centering must be applied in JS,
  // and reapplied while the dialog's content is filled in asynchronously.
  const center = () => {
    if (typeof dlg.getAnimations === 'function') for (const anim of dlg.getAnimations()) anim.cancel();
    dlg.style.position = 'fixed';
    dlg.style.inset = 'auto';
    dlg.style.margin = '0';
    dlg.style.maxWidth = 'calc(100vw - 1rem)';
    dlg.style.maxHeight = 'calc(100dvh - 1rem)';
    const r = dlg.getBoundingClientRect();
    const w = r.width || Math.min(832, window.innerWidth - 16);
    const h = r.height || Math.min(760, window.innerHeight - 16);
    dlg.style.left = Math.max(0, Math.round((window.innerWidth - w) / 2)) + 'px';
    dlg.style['top'] = Math.max(0, Math.round((window.innerHeight - h) / 2)) + 'px';
  };
  center();
  requestAnimationFrame(center);
  for (const ms of [0, 50, 150, 300, 600, 1200]) setTimeout(center, ms);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(center);
    ro.observe(dlg);
    setTimeout(() => ro.disconnect(), 2000);
  }
  if (typeof dlg.ccWhenOpen === 'function') dlg.ccWhenOpen(center);
  const sec = dlg.querySelector('[data-addon-settings^="' + addonId + ':"]');
  if (sec) {
    if (typeof dlg.ccShowSetting === 'function') dlg.ccShowSetting(sec);
    else if (typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ block: 'center' });
  }
}

export class AddonLoader {
  /**
   * @param {object} o
   * @param {string} o.app                app slug
   * @param {string} o.apiVersion         the app's add-on API version ("1.0")
   * @param {Function} [o.makeApi]        (base, addon) → the API object given to activate()
   * @param {string} [o.appName]
   * @param {string|URL} [o.base]         where addons/ is (default: next to this file)
   * @param {object} [o.packages]         packageStore() (tests)
   * @param {object} [o.storage]          localStorage-like (tests)
   * @param {Function} [o.importer]       (url) → module (tests: default dynamic import)
   * @param {Function} [o.fetchJson]      (url) → object|null (tests)
   * @param {string} [o.locale]           page locale (default from the shell catalog)
   */
  constructor(o = {}) {
    if (!o.app || !/^[a-z0-9-]{1,40}$/.test(o.app)) throw new Error('AddonLoader needs the app slug.');
    if (!apiParts(o.apiVersion)) throw new Error('AddonLoader needs the app’s add-on API version.');
    this.app = o.app;
    this.appName = o.appName || this.app;
    this.apiVersion = String(o.apiVersion);
    // ТЗ-004.01: ABI gate for script plugins; stock add-ons (no `abi`) stay on the API version check.
    this.abi = o.abi || (o.pluginHost && o.pluginHost.abi) || (g.ccPluginHost && g.ccPluginHost.abi) || CIVIL_HOST_ABI;
    this.pluginHost = o.pluginHost || g.ccPluginHost || null;
    this.makeApi = o.makeApi || ((base) => base);
    this.licenseFor = typeof o.licenseFor === 'function' ? o.licenseFor : (typeof g.ccAddonLicense === 'function' ? (id) => g.ccAddonLicense(id) : null);   // api.license (0.8 AL.15): app-addon-license.js
    this.base = String(o.base || new URL('./addons/', import.meta.url));
    if (!this.base.endsWith('/')) this.base += '/';
    this.sharedBase = o.sharedBase === undefined ? null : o.sharedBase;   // optional shared URL source
    this.localAddonsDir = o.localAddonsDir || null;   // optional local add-ons folder for desktop
    this.packages = o.packages || packageStore();
    this.storage = o.storage !== undefined ? o.storage : (() => { try { return g.localStorage || null; } catch { return null; } })();
    this.hostBase = String(o.hostBase || new URL('../', this.base));   // where the app's own modules (host:) and its bundled engines (engine:) live: the build folder
    this.askSource = o.askSource || null;   // () → the page's Ask box; window.ccAsk without it (MW.1399)
    this.liveSource = o.liveSource || null;   // () → host.live; window.ccLive without it (FX.1331)
    if (!this.hostBase.endsWith('/')) this.hostBase += '/';
    this.ownDataOpts = { fetchFn: typeof o.fetchFn === 'function' ? o.fetchFn : null, sessionStore: o.sessionStore || null };   // api.ownData (tests pass a fake fetch and sessionStorage)
    // api.jobs (FX.647): the worker script is this file's neighbour (every build carries both); tests may pass makeJobWorker, or null for "no worker"
    this.makeJobWorker = typeof o.makeJobWorker === 'function' ? o.makeJobWorker : null;
    this.jobWorkerUrl = o.jobWorkerUrl !== undefined ? o.jobWorkerUrl : (() => { try { return new URL('./addon-job-worker.js', import.meta.url).href; } catch { return null; } })();
    this.vendorPins = o.vendorPins !== undefined ? o.vendorPins : readVendorPins();   // 0.14 Lane F: {lib: version} a packed Studio page states (see linkPackage); null elsewhere
    this.engineResolver = typeof o.engineResolver === 'function' ? o.engineResolver : null;   // (name, range) → {version, files} | null: a downloaded engine package (AL.5); null = use the app's own copy
    this.engineLinks = new Map();   // 'name@version' → linked engine files, one copy per page however many add-ons use it
    // PERF.58 part 2: stable /addons/pkg/ URLs need a service worker controlling the page and Cache Storage. o.pkgCache = false turns it off, an object
    // {caches, controller, origin, fetch, subtle} stands in for the page's own (tests); otherwise they are read from the page when a package is linked.
    this.pkgCacheOpt = o.pkgCache === undefined ? null : o.pkgCache;
    this.pkgIdle = typeof o.pkgIdle === 'function' ? o.pkgIdle : (fn) => { try { if (typeof g.requestIdleCallback === 'function') g.requestIdleCallback(fn, { timeout: 5000 }); else setTimeout(fn, 300); } catch { setTimeout(fn, 300); } };
    this.pkgWrites = [];   // promises of the idle cache writes (tests wait for them)
    this.pkgGraceMs = typeof o.pkgGraceMs === 'number' ? o.pkgGraceMs : PKG_GRACE_MS;
    this.importer = o.importer || ((u) => import(/* @vite-ignore */ u));
    this.fetchJson = o.fetchJson || (async (u) => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } });
    this.locale = o.locale || (typeof window !== 'undefined' && window.ccShellT && window.ccShellT.locale && window.ccShellT.locale()) || 'en';
    this.localeGiven = !!o.locale;   // FX.437: not given = follow the shell; loadStrings asks it again (see there)
    this.timeout = typeof o.timeout === 'number' ? o.timeout : ACTIVATE_TIMEOUT;
    this.entries = new Map();   // id → entry
    this.listeners = new Set();
    this.said = new Set();
    // a package put or removed (install, update, roll back, Remove): the caches nothing uses any more start their way out (cleanPackageCaches)
    if (typeof this.packages.watch === 'function') this.packages.watch(() => { this.cleanPackageCaches().catch(() => {}); });
    // MW.599: assistant tools from add-ons are opt-in. A host page that has a tool hub sets window.ccAddonTools = { app, apiVersion, loader(loader), api(addonId, track) }
    // before the loader is made; its apps then report that API version and sharedApi() offers api.tools. A page without it is unchanged.
    const toolHost = g.ccAddonTools;
    if (toolHost && toolHost.app === this.app) {
      const want = apiParts(toolHost.apiVersion), have = apiParts(this.apiVersion);
      if (want && (want[0] > have[0] || (want[0] === have[0] && want[1] > have[1]))) this.apiVersion = String(toolHost.apiVersion);
      try { toolHost.loader(this); } catch (e) { try { console.warn('add-on tools:', e); } catch { /* no console */ } }
    }
  }

  /** PERF.58: an add-on linked through blob: URLs because its cache was not there yet gets the cache written now that it is active (idle time; never blocks, never throws). */
  scheduleCacheWrite(e) {
    const l = e.linked;
    if (!l || typeof l.writeCache !== 'function') return;
    const write = l.writeCache;
    l.writeCache = null;
    this.pkgWrites.push(new Promise((resolve) => {
      this.pkgIdle(() => { Promise.resolve().then(write).then(() => resolve(true), (err) => { try { console.info('[add-ons] ' + e.id + ': stable URL cache not written (' + ((err && err.message) || err) + ')'); } catch { /* no console */ } resolve(false); }); });
    }));
  }

  /** The page's stable-URL ingredients, or null when this page cannot use them (no worker in control, no Cache Storage: Studio, a first visit, a blocked worker). */
  pkgEnv() {
    const o = this.pkgCacheOpt;
    if (o === false) return null;
    const env = o || { caches: g.caches, controller: g.navigator && g.navigator.serviceWorker && g.navigator.serviceWorker.controller, origin: g.location && g.location.origin, fetch: typeof g.fetch === 'function' ? g.fetch.bind(g) : null };
    return env.caches && env.controller && typeof env.origin === 'string' && /^https?:\/\//.test(env.origin) && typeof env.fetch === 'function' ? env : null;
  }

  /**
   * Delete the "cc-addon-pkg:<key>" caches no installed package uses (removed, updated, rolled back), bounded to PKG_CLEAN_MAX caches a call. A cache whose
   * marker matches an installed record (id, version, installedAt), or that this page has linked, is kept. The others are first stamped retired and deleted on
   * a later call once `pkgGraceMs` has passed, so a second tab still running the old version can finish its lazy loads (help, data, jobs); a cache with
   * no marker (half-written, or being written right now) goes the same way. {onlyId, grace: 0} (Remove) drops that add-on's caches at once.
   */
  async cleanPackageCaches({ onlyId = null, grace = this.pkgGraceMs, now = Date.now() } = {}) {
    const o = this.pkgCacheOpt;
    const cs = o === false ? null : (o && o.caches) || g.caches;
    const origin = (o && o.origin) || (g.location && g.location.origin);
    const out = { deleted: [], retired: [], kept: [] };
    if (!cs || typeof cs.keys !== 'function' || typeof origin !== 'string') return out;
    const names = (await cs.keys()).filter((k) => k.startsWith(PKG_CACHE_PREFIX) && PKG_KEY_RE.test(k.slice(PKG_CACHE_PREFIX.length))).slice(0, 200);
    if (!names.length) return out;
    let pkgs = [];
    try { pkgs = await this.packages.list(); } catch { return out; }
    const wanted = new Set(pkgs.filter((p) => p && p.manifest).map((p) => p.manifest.id + '@' + p.manifest.version + '@' + (p.installedAt || 0)));
    const live = new Set([...this.entries.values()].map((e) => e.linked && (e.linked.key || e.linked.pendingKey)).filter(Boolean));
    let work = 0;
    for (const name of names) {
      const key = name.slice(PKG_CACHE_PREFIX.length);
      if (live.has(key)) { out.kept.push(key); continue; }
      const c = await cs.open(name);
      const mk = await readMarker(c, origin, key);
      if (mk && mk.key === key && wanted.has(mk.id + '@' + mk.version + '@' + (mk.installedAt || 0))) { out.kept.push(key); continue; }
      if (onlyId && !(mk && mk.id === onlyId)) { out.kept.push(key); continue; }
      if (work >= PKG_CLEAN_MAX) break;
      work++;
      let at = 0;
      try { const r = await c.match(origin + PKG_RETIRED_PATH + key); const j = r ? await r.json() : null; at = j && +j.at || 0; } catch { at = 0; }
      if (onlyId || (at && now - at >= grace)) { await cs.delete(name); out.deleted.push(key); }
      else if (!at) { await c.put(origin + PKG_RETIRED_PATH + key, new Response(JSON.stringify({ at: now }), { status: 200, headers: { 'Content-Type': 'application/json' } })); out.retired.push(key); }
      else out.kept.push(key);
    }
    return out;
  }

  static verify = async () => false;   // A.8 replaces this with the signature check

  get devMode() { try { return !!this.storage && this.storage.getItem('cc-addons-dev') === '1'; } catch { return false; } }
  prefs() {
    try {
      const v = JSON.parse((this.storage && this.storage.getItem('cc-addons:' + this.app)) || '{}');
      const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
      return v && typeof v === 'object' ? { ...v, off: obj(v.off), on: obj(v.on) } : { off: {}, on: {} };
    } catch { return { off: {}, on: {} }; }
  }
  setOff(id, reason) {
    const p = this.prefs();
    if (reason) { p.off[id] = reason; delete p.on[id]; } else { delete p.off[id]; p.on[id] = true; }
    try { this.storage && this.storage.setItem('cc-addons:' + this.app, JSON.stringify(p)); } catch { /* storage blocked */ }
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  changed() { for (const fn of this.listeners) { try { fn(this.list()); } catch { /* listener */ } } }

  /** Every add-on found, in load order. */
  list() {
    return [...this.entries.values()].map((e) => ({ id: e.id, name: e.manifest ? e.manifest.name : e.id, version: e.manifest ? e.manifest.version : '',
      source: e.source, state: e.state, reason: e.reason, detail: e.detail, manifest: e.manifest, reloadNeeded: !!e.reloadNeeded, newer: e.newer || null, tsErrors: e.tsErrors || [] }));
  }

  /** Find, check and activate everything. Never throws. */
  async start() {
    if (this.started) return this.whenStarted ? this.whenStarted.then(() => this.list()) : this.list();
    this.started = true;
    // FX.677: `whenStarted` resolves when this start is over, so a second caller (the account mount, app-addons-account-mount.js) waits for
    // discover() and the activations instead of seeing an empty list and activating the same add-on a second time
    let done; this.whenStarted = new Promise((r) => { done = r; });
    try {
    await this.discover();
    // PERF.52: fetch every ready bundled add-on's entry module at once; activation below stays serial and in the same order
    // (an import() of an already-requested URL resolves from the same module record, so nothing runs twice).
    for (const e of this.entries.values()) {
      if (e.state !== 'ready' || e.source !== 'bundled' || !e.manifest) continue;
      const u = this.urlOf(e, e.manifest.entry);
      if (u) { try { Promise.resolve(this.importer(u)).catch(() => {}); } catch { /* activate() reports it */ } }
    }
    for (const e of this.entries.values()) if (e.state === 'ready') await this.activate(e);
    this.changed();
    this.mountSettings();
    await this.applyAddonParam();
    } finally { done(); }
    this.pkgCleanup = this.cleanPackageCaches().catch(() => null);   // PERF.58 part 2: not awaited; bounded
    return this.list();
  }

  /**
   * "Use now (Browser)" on a Library listing opens the app as <app>?addon=<id>. When that id is one this app already lists and the person has it
   * switched off, switch it on the way Settings does (so it is active this page load and stays their own choice), then drop the parameter from the
   * address. Anything else (no parameter, an unknown or refused id, an unsafe id) is left alone: only what the app already lists can be switched on,
   * so the address can never bring in code. Never throws.
   */
  async applyAddonParam() {
    try {
      if (typeof location === 'undefined') return false;
      const q = new URLSearchParams(location.search);
      if (!q.has('addon')) return false;
      const id = String(q.get('addon') || '');
      let done = false;
      if (/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) {
        const e = this.entries.get(id);
        if (e && e.state === 'off') done = await this.setEnabled(id, true);
      }
      q.delete('addon');
      const rest = q.toString();
      try { history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch { /* no history */ }
      return done;
    } catch { return false; }
  }

  async discover() {
    const add = (e) => {
      const had = this.entries.get(e.id);
      // ABI 1 plugins: bundled copies ship with CivilCraft updates and are discovered first.
      // A strictly newer installed/local/shared copy of the same plugin supersedes the bundled
      // one, so a CivilCraft update cannot shadow the user's plugin with an older bundled build.
      if (had && had.state === 'ready' && e.state === 'ready'
        && had.manifest && e.manifest && had.manifest.plugin && e.manifest.plugin
        && newerVersion(e.manifest.version, had.manifest.version)) {
        this.entries.set(e.id, e);
        return;
      }
      if (!had) this.entries.set(e.id, e);
    };
    const installedCandidates = [];
    // Bundled / edition folder.
    const index = await this.fetchJson(this.base + 'index.json');
    // Owner 2026-11-22: a lab build lists only the add-ons the account chose in the Library (app-addons-index.php marks it {chosen: true});
    // those are the person's choice, so a manifest's default "off" does not apply to them. A switch-off of their own still does.
    this.chosenIndex = !!(index && index.chosen === true);
    const names = index && Array.isArray(index.addons) ? index.addons.filter((n) => typeof n === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(n)) : [];
    // PERF.52: the manifests are read at once (13 serial round trips in CadCraft), then added in index order.
    const raws = await Promise.all(names.map((dir) => this.fetchJson(this.base + dir + '/addon.json')));
    names.forEach((dir, i) => add(this.entryFor(raws[i], { source: 'bundled', root: this.base + dir + '/', key: dir })));
    // Installed.
    let pkgs = [];
    try { pkgs = await this.packages.list(); } catch { pkgs = []; }
    // 0.14 Studio size (Lane F): a package made from ANOTHER app's own copy of an add-on (a variant, record id "<id>@<sha>", `variantFor` = its apps) is not this app's: Studio's
    // eight apps share one store. An entry refused only because it is "not for this app" comes last, so a package that is for this app is the one that counts (first wins).
    const notHere = [];
    for (const pkg of pkgs) {
      if (pkg && Array.isArray(pkg.variantFor) && !pkg.variantFor.includes(this.app)) continue;
      const e = this.entryFor(pkg && pkg.manifest, { source: 'installed', pkg, key: pkg && pkg.id });
      if (e.state === 'ready') {
        let trusted = false;
        try { trusted = await AddonLoader.verify(pkg); } catch { trusted = false; }
        if (!trusted && !this.devMode) { e.state = 'refused'; e.reason = 'unsigned'; }
        else if (!trusted) e.unsigned = true;
        e.verified = trusted;   // PERF.58 part 2: only a package that passed the check on this start may take the stable-URL path
        if (trusted && /\.ts$/.test(e.manifest.entry || '')) { e.state = 'refused'; e.reason = 'ts'; e.detail = TS_REFUSED; }   // MW.1612: a signed package is never compiled here
        if (trusted && e.state === 'ready') installedCandidates.push(e);
      }
      if (e.state === 'refused' && e.reason === 'app') { notHere.push(e); continue; }
      // Owner 2026-12-14 (BimCraft kept running Revit reader 0.1.6 after 0.1.8 was stored, reload after reload): one add-on can have two records here
      // (its own id and a "<id>@<sha>" variant from an earlier list). First wins no longer: a usable record of a NEWER version replaces an installed one.
      const had = this.entries.get(e.id);
      if (had && had.source === 'installed' && e.state === 'ready' && (had.state !== 'ready' || newerVersion(e.manifest.version, had.manifest && had.manifest.version))) { this.entries.set(e.id, e); continue; }
      if (had && e.manifest && had.manifest && newerVersion(e.manifest.version, had.manifest.version)) had.newer = { version: e.manifest.version, state: e.state, reason: e.reason || '' };   // shown by a lab version label
      add(e);
    }
    for (const e of notHere) add(e);
    // Optional shared URL source (off unless configured; nothing is hardcoded in the host).
    const shared = sharedAddonsBase(this);
    if (shared && shared !== this.base) {
      const sIndex = await this.fetchJson(shared + 'index.json');
      const sNames = sIndex && Array.isArray(sIndex.addons)
        ? sIndex.addons.filter((n) => typeof n === 'string' && n.match(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
        : [];
      const sRaws = await Promise.all(sNames.map((dir) => this.fetchJson(shared + dir + '/addon.json')));
      sNames.forEach((dir, i) => {
        if (sRaws[i]) add(this.entryFor(sRaws[i], { source: 'shared', root: shared + dir + '/', key: 'shared:' + dir }));
      });
    }
    // Desktop (Tauri): read the local folder where the installer put the plugin through the
    // cadcraftDesktop bridge, with no site URL, local server or symlinks.
    const bridge = g.cadcraftDesktop;
    if (bridge && typeof bridge.readFile === 'function') {
      let dir = localAddonsDir(this, bridge);
      if (!dir) {
        try {
          const ptr = await this.fetchJson(new URL('../local-addons.json', this.base).href);
          if (ptr && typeof ptr.dir === 'string') dir = ptr.dir.trim();
        } catch { /* no pointer file */ }
      }
      if (dir) {
        dir = dir.replace(/\/+$/, '');
        g.ccLocalAddonsDir = dir;   // lets the plugin host's report service derive <home>/Documents
        try {
          const idxText = await readDesktopText(bridge, dir + '/index.json');
          const idx = idxText ? JSON.parse(idxText) : null;
          const names = idx && Array.isArray(idx.addons)
            ? idx.addons.filter((n) => typeof n === 'string' && n.match(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
            : [];
          for (const name of names) {
            const folder = dir + '/' + name;
            const manText = await readDesktopText(bridge, folder + '/addon.json');
            if (!manText) continue;
            const manifest = JSON.parse(manText);
            const entry = manifest.module || manifest.entry;
            const cache = new Map();
            const entryUrl = entry ? await loadDesktopModule(bridge, folder, String(entry).replace(/^\.\//, ''), cache) : null;
            if (!entryUrl) continue;
            const e = this.entryFor(manifest, { source: 'local', root: null, key: 'local:' + name });
            e.localFiles = { [String(entry).replace(/^\.\//, '')]: entryUrl };
            add(e);
          }
        } catch { /* local folder unavailable: old sources keep working */ }
      }
    }
    // A newer, Ed25519-verified installed package wins over bundled/local disk copies (in-app updates).
    for (const cand of installedCandidates) {
      const cur = this.entries.get(cand.id);
      if (!cur || (cur.source !== 'installed' && newerVersion(cand.manifest.version, cur.manifest && cur.manifest.version))) {
        if (cur) {
          cand.mod = cur.mod; cand.cleanups = cur.cleanups; cand.descriptor = cur.descriptor;
          cand.api = cur.api; cand.state = cur.state; cand.reason = cur.reason; cand.detail = cur.detail;
          cand.linked = cur.linked;
        }
        this.entries.set(cand.id, cand);
      }
    }
  }

  entryFor(raw, { source, root = null, pkg = null, key }) {
    // A script plugin declares `abi`; everything else stays on the stock add-on manifest check.
    const r = raw && typeof raw === 'object' && raw.abi !== undefined
      ? checkPluginManifest(raw, { abi: this.abi, app: this['app'] })
      : checkManifest(raw, { app: this['app'], apiVersion: this.apiVersion });
    const id = r.manifest && typeof r.manifest.id === 'string' && ID_RE.test(r.manifest.id) ? r.manifest.id : source + ':' + key;
    const e = { id, source, root, pkg, manifest: r.manifest, state: r.ok ? 'ready' : 'refused', reason: r.reason, detail: r.detail, cleanups: [], mod: null };
    if (r.ok) {
      const p = this.prefs();
      const off = p.off[id];
      if (off) { e.state = 'off'; e.reason = off === 'user' ? '' : off; }
      else if (source === 'bundled' && r.manifest.default === 'off' && !p.on[id] && !this.chosenIndex) { e.state = 'off'; e.reason = ''; e.defaultOff = true; }
    }
    return e;
  }

  /** URL of a file of an add-on (folder URL, or its blob: URL once linked). */
  urlOf(e, p) {
    const clean = String(p || '').replace(/^\.\//, '');
    if (clean.includes('..')) return null;
    if (e.source === 'installed') return e.linked ? e.linked.urls[clean] || null : null;
    if (e.source === 'local' && e.localFiles) return e.localFiles[clean] || null;
    return new URL(clean, e.root).href;
  }

  /**
   * An add-on's strings, later sources winning (docs/LANG-PACKS.md § Add-ons):
   *   1. its own lang/ folder (en, its language, the exact locale)
   *   2. the published language pack layer addon.<id> (globalThis.ccLangPacks, app-lang-packs.js): translations made after the add-on
   *      shipped, taken only where the add-on's own English hashes the same as the English they were made from
   *   3. language add-ons (kind "lang" or any add-on with langFor naming this id) that are switched on, in load order: only keys this
   *      add-on's en.json has, with the same {fills}
   */
  async loadStrings(e) {
    // FX.437: an app's own loader is made before the shell's deferred script defines ccShellT, so the constructor saw no locale and every
    // add-on of CadCraft and BimCraft stayed English. Ask the shell again now; a locale given to the loader still wins.
    if (!this.localeGiven && typeof window !== 'undefined' && window.ccShellT && window.ccShellT.locale) { const l = window.ccShellT.locale(); if (l) this.locale = l; }
    const want = [...new Set([this.locale, this.locale.split('-')[0], 'en'])].reverse();
    const out = {}, en = {};
    const take = (j, into, onlyKeys) => {
      if (!j || typeof j !== 'object') return;
      for (const [k, v] of Object.entries(j)) {
        if (k[0] === '@' || !(typeof v === 'string' || (v && typeof v === 'object' && typeof v.other === 'string'))) continue;
        if (onlyKeys && (!(k in en) || !sameFills(en[k], v))) continue;
        into[k] = v;
      }
    };
    if (e.manifest.lang) for (const l of want) {
      const u = this.urlOf(e, e.manifest.lang.replace(/\/?$/, '/') + l + '.json');
      const j = u ? await this.fetchJson(u) : null;
      if (l === 'en') take(j, en);
      take(j, out);
    }
    const lp = g.ccLangPacks;
    if (this.locale !== 'en' && lp && typeof lp.addon === 'function' && Object.keys(en).length) {
      try { Object.assign(out, await lp.addon(e.id, this.locale, en)); } catch { /* the pack is an extra */ }
    }
    for (const s of this.entries.values()) {
      if (s === e || s.state === 'off' || s.state === 'refused' || s.state === 'failed' || !s.manifest || !s.manifest.langFor) continue;
      for (const x of s.manifest.langFor) {
        if (x.addon !== e.id) continue;
        for (const l of want) {
          if (l === 'en') continue;
          const u = this.urlOf(s, x.lang.replace(/\/?$/, '/') + l + '.json');
          take(u ? await this.fetchJson(u) : null, out, true);
        }
      }
    }
    return out;
  }

  baseApi(e, strings) {
    const prefix = 'cc-addon:' + this.app + ':' + e.id + ':';
    const st = this.storage;
    return {
      version: this.apiVersion,
      app: { slug: this.app, name: this.appName },
      addon: { id: e.id, name: e.manifest.name, version: e.manifest.version },
      t: makeT(strings, this.locale),
      url: (p) => this.urlOf(e, p),
      storage: {
        get(k) { try { const v = st && st.getItem(prefix + k); return v === null || v === undefined ? null : JSON.parse(v); } catch { return null; } },
        set(k, v) { try { st && st.setItem(prefix + k, JSON.stringify(v)); return true; } catch { return false; } },
        remove(k) { try { st && st.removeItem(prefix + k); } catch { /* blocked */ } },
      },
      onDeactivate: (fn) => { if (typeof fn === 'function') e.cleanups.push(fn); },
      license: (this.licenseFor && this.licenseFor(e.id)) || NO_LICENSE,   // a free add-on never calls it; a paid one asks has()/active() (addon-license.js)
      log: (...a) => { try { console.info('[' + e.id + ']', ...a); } catch { /* no console */ } },
      help: (topics) => { try { if (typeof window !== 'undefined' && window.cadcraftHelp && window.cadcraftHelp.addTopics) window.cadcraftHelp.addTopics(e.id, topics); } catch { /* help panel */ } },
      // 1.5, 0.12 EC.23: only an add-on whose manifest lists "library.data"; without it the property is absent
      ...((e.manifest.permissions || []).includes(OWNDATA_PERMISSION) ? { ownData: ownDataHost({ app: this.app, ...this.ownDataOpts }) } : {}),
      // FX.1331: only an add-on whose manifest lists "live": this window's TeamWork session (liveHost below)
      ...((e.manifest.permissions || []).includes(LIVE_PERMISSION) ? { live: liveHost(e, this.liveSource) } : {}),
      // MW.1399: only an add-on whose manifest lists "assistant": a question to the assistant the person set up, through the page's Ask box (assistantHost below)
      ...((e.manifest.permissions || []).includes(ASSISTANT_PERMISSION) ? { assistant: assistantHost(e, this.askSource) } : {}),
      // FX.647: only an add-on whose manifest lists "jobs.run"; its own modules in a worker (addon-job-worker.js beside this file)
      ...((e.manifest.permissions || []).includes(JOBS_PERMISSION) ? { jobs: jobsHost((p) => this.urlOf(e, p), { workerUrl: this.jobWorkerUrl, makeWorker: this.makeJobWorker }) } : {}),
    };
  }

  /**
   * AL.5 / AL.8: where an `engine:<name>/<path>` or `host:<path>` import of an add-on's package goes. The manifest must declare it
   * (imports.engine / imports.host: signed with the package). An engine is taken from a downloaded engine package when the add-on needs
   * one and the resolver has it, otherwise from the app's own copy of lib/<name> in the build folder. → (spec) → URL, or throws.
   */
  externalFor(manifest) {
    const imp = (manifest && manifest.imports) || {};
    return async (spec) => {
      let m = ENGINE_SPEC_RE.exec(spec);
      if (m) {
        const [, name, path] = m;
        if (!cleanSub(path) || !(imp.engine || []).includes(name)) throw Object.assign(new Error(spec + ' is not declared in the add-on’s imports'), { code: 'link' });
        const need = (manifest.needs || []).find((n) => n.id === 'engine.' + name);
        if (need && this.engineResolver) {
          const r = await this.engineResolver(name, need.range || '*');
          if (r && r.files) {
            const key = name + '@' + r.version;
            if (!this.engineLinks.has(key)) this.engineLinks.set(key, await linkPackage(r.files));
            const u = this.engineLinks.get(key).urls[path];
            if (!u) throw Object.assign(new Error(spec + ' is not in the engine ' + key), { code: 'link' });
            return u;
          }
        }
        return new URL(name + '/' + path, this.hostBase).href;
      }
      m = HOST_SPEC_RE.exec(spec);
      if (m) {
        if (!cleanSub(m[1]) || !(imp.host || []).includes(m[1])) throw Object.assign(new Error(spec + ' is not declared in the add-on’s imports'), { code: 'link' });
        return new URL(m[1], this.hostBase).href;
      }
      throw Object.assign(new Error(spec + ' is not a form an add-on may import'), { code: 'link' });
    };
  }

  /** MW.1612: .ts → .js with the vendored compiler, fetched at this moment only (addons-ts.js beside this file). */
  async compileTs(files, opts) {
    const T2 = await (this.tsModule || import('./addons-ts.js'));
    return T2.compilePackage(files, opts);
  }

  /** Import and activate one add-on; on any failure switch it off with the reason. */
  async activate(e) {
    if (e.state === 'active') return true;
    const LOG = g.ccAboutLog, logStep = LOG?.step?.(LOG.word('shell.actlog.step.addon', { name: e.manifest?.name || e.id }));   // MW.1481
    const fail = (reason, error) => {
      if (this.pluginHost && this.pluginHost.failures) {
        this.pluginHost.failures.record({
          addonId: e.id, version: (e.manifest && e.manifest.version) || '',
          code: reason, reason: (error && (error.message || String(error))) || reason, phase: 'activate',
        });
      }
      logStep?.fail(error);
      e.state = 'failed';
      e.reason = reason;
      e.detail = (error && (error.message || String(error))) || '';
      this.setOff(e.id, 'failed');
      this.runCleanups(e);
      if (!this.said.has(e.id)) {
        this.said.add(e.id);
        const say = typeof window !== 'undefined' && window.ccShellScreen && window.ccShellScreen.say;
        if (say) say(T('shell.addons.failed.say', { name: e.manifest.name }));
      }
      try { console.warn('add-on ' + e.id + ' was switched off:', error); } catch { /* no console */ }
      this.changed();
      return false;
    };
    try {
      if (e.source === 'installed' && !e.linked) {
        const env = e.verified ? this.pkgEnv() : null;
        e.linked = await linkPackage(e.pkg.files || {}, { external: this.externalFor(e.manifest), pins: this.vendorPins,
          compile: !e.verified && this.devMode ? (f) => this.compileTs(f) : null,
          stable: env ? { ...env, meta: { id: e.id, version: e.manifest.version, installedAt: e.pkg.installedAt || 0 }, probe: e.manifest.entry, signature: e.pkg.signature || null, onFallback: (err) => { try { console.info('[add-ons] ' + e.id + ': stable URLs not used (' + ((err && err.message) || err) + ')'); } catch { /* no console */ } } } : null });
      }
      if (typeof g.ccAddonLicenseGate === 'function') { const why = await g.ccAddonLicenseGate(e.id); if (why) return fail('license', new Error(why)); }   // a paid item's code does not load without a live entitlement (AL.15)
      if (e.manifest.kind === 'lang') {   // nothing to run: its files are read by loadStrings() of the add-ons it names
        e.state = 'active'; e.reason = e.unsigned ? 'unsigned-dev' : ''; e.detail = '';
        this.scheduleCacheWrite(e);
        if ([...this.entries.values()].some((t) => t.state === 'active' && e.manifest.langFor.some((x) => x.addon === t.id))) e.reloadNeeded = true;
        this.changed();
        logStep?.end();
        return true;
      }
      e.tsErrors = (e.linked && e.linked.tsErrors) || [];
      if (e.tsErrors.length) this.changed();   // MW.1612: listed on the add-on's row; the add-on still loads
      const entryUrl = this.urlOf(e, e.manifest.entry);
      if (!entryUrl) return fail('entry', new Error(e.manifest.entry));
      const importUrl = e.__reload && entryUrl && !entryUrl.startsWith('blob' + ':')
        ? entryUrl.split('?')[0] + '?ccs_reload=' + e.__reload : entryUrl;
      e.mod = await this.importer(importUrl);
      if (!e.mod || typeof e.mod.activate !== 'function') return fail('entry', new Error('no activate()'));
      // ТЗ-004.01 H2: describe() + ABI gate run before activate() for plugin manifests.
      if (e.manifest.plugin && this.pluginHost) {
        const d = await this.pluginHost.validatePlugin(e, e.mod);
        if (!d.ok) return fail(d.reason, new Error(d.detail || d.reason));
      }
      const strings = await this.loadStrings(e);
      const base = this.baseApi(e, strings);
      const api = this.makeApi(base, { id: e.id, manifest: e.manifest, source: e.source, descriptor: e.descriptor || null, files: e.source === 'installed' && e.pkg ? e.pkg.files : null }) || base;
      e.api = api;
      // ТЗ-004.01 H4/H7: panel and tools from describe() are registered and removed on deactivate.
      if (e.manifest.plugin && this.pluginHost && e.descriptor) {
        this.pluginHost.registerDescriptorTools(e, api);
        this.pluginHost.mountDescriptorPanel(e, api);
      }
      let timer;
      const r = await Promise.race([
        Promise.resolve().then(() => e.mod.activate(api)),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('activate() took longer than ' + Math.round(this.timeout / 1000) + ' s')), this.timeout); }),
      ]).finally(() => clearTimeout(timer));
      if (typeof r === 'function') e.cleanups.push(r);
      if (e.manifest.help) {
        // PERF.52: the add-on's help module is fetched when someone asks for help (F1, a Help button, the palette, cadcraftHelp.*), not at activation.
        // Only where the help panel is on the page; `localStorage cc-addon-help = "eager"` puts the old behaviour back.
        if (this.deferHelp(e, () => this.loadAddonHelp(e, api, base))) { /* later */ } else await this.loadAddonHelp(e, api, base);
      }
      e.state = 'active';
      e.reason = e.unsigned ? 'unsigned-dev' : '';
      e.detail = '';
      this.scheduleCacheWrite(e);
      this.changed();
      logStep?.end();
      return true;
    } catch (error) {
      return fail(e.mod ? 'activate' : 'import', error);
    }
  }

  /** PERF.52: queue an add-on's help load for the first ask. → true when queued (the caller does not load it now). */
  deferHelp(e, fn) {
    let eager = false;
    try { eager = g.localStorage && g.localStorage.getItem('cc-addon-help') === 'eager'; } catch { eager = false; }
    const H = g.cadcraftHelp;
    if (eager || !H || typeof H.addTopics !== 'function' || typeof g.document === 'undefined' || !g.document.addEventListener) return false;
    if (!this.helpPending) {
      this.helpPending = new Map();
      const flush = () => {
        const list = [...this.helpPending.values()];
        this.helpPending.clear();
        return Promise.all(list.map((x) => (x.e.api ? x.fn().catch(() => {}) : null)));   // an add-on switched off meanwhile has no api
      };
      this.flushHelp = flush;
      const ask = () => { if (this.helpPending.size) flush(); };
      g.addEventListener('click', (ev) => { if (ev.target && ev.target.closest && ev.target.closest('[data-help-open]')) ask(); }, true);   // window capture: before the panel's own listeners
      g.addEventListener('keydown', (ev) => { if (ev.key === 'F1') ask(); }, true);
      const panel = g.document.querySelector('[data-help-panel]');   // however it was opened (F1, a button, a command, cadcraftHelp.open): the panel showing is the ask
      if (panel && g.MutationObserver) new g.MutationObserver(() => { if (!panel.hidden) ask(); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
      for (const name of ['open', 'toggle']) { const o = H[name]; if (typeof o === 'function') H[name] = (...a) => { ask(); return o.apply(H, a); }; }
      if (typeof H.load === 'function') { const o = H.load; H.load = async (...a) => { await flush(); return o.apply(H, a); }; }   // the palette searches topics after load()
    }
    this.helpPending.set(e.id, { e, fn });
    return true;
  }

  /** The add-on's help (the page's language first), handed to the help panel. */
  async loadAddonHelp(e, api, base) {
    {
      {
        const helpApi = (d) => (api.help ? api.help(d) : base.help(d));
        // The add-on's help in the page's language: help/help.<locale>.js beside help.js (bin/build-help.php --addon writes them,
        // topics without a translation stay English), the exact locale first, then its language; else the English help.js.
        let done = false;
        if (this.locale && this.locale !== 'en' && this.locale !== 'en-XA' && /help\.js$/.test(e.manifest.help)) {
          for (const l of [...new Set([this.locale, this.locale.split('-')[0]])]) {
            if (l === 'en') continue;
            try {
              const u = this.urlOf(e, e.manifest.help.replace(/help\.js$/, 'help.' + l + '.js'));
              const h = u ? await this.importer(u) : null;
              if (h && h.default) { helpApi(h.default); done = true; break; }
            } catch { /* not translated: the next, then English */ }
          }
        }
        if (!done) {
          try { const h = await this.importer(this.urlOf(e, e.manifest.help)); if (h && h.default) helpApi(h.default); } catch { /* help is optional */ }
        }
      }
    }
  }

  /** Re-imports an active add-on from disk with a cache-busted module URL, without restarting the app. */
  async reloadAddon(id) {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: 'not_found' };
    this.runCleanups(e);
    if (e.mod && typeof e.mod.deactivate === 'function') {
      try { e.mod.deactivate(); } catch { /* best effort */ }
    }
    e.mod = null;
    e.descriptor = null;
    e.api = null;
    e.state = 'ready';
    e.__reload = Date.now();
    // Installed packages are linked from pkg.files: relink so a newly applied version is loaded.
    if (e.source === 'installed' && e.linked) {
      try { e.linked.revoke(); } catch { /* best effort */ }
      e.linked = null;
    }
    // Desktop local source uses blob URLs created at startup; re-read the folder from disk and
    // rebuild fresh blob URLs with rewritten relative imports before re-activating.
    if (e.source === 'local' && g.cadcraftDesktop && typeof g.cadcraftDesktop.readFile === 'function') {
      const dir = localAddonsDir(this, g.cadcraftDesktop);
      const name = String(e.key || '').replace(/^local:/, '') || e.id;
      if (dir && name) {
        const folder = dir.replace(/\/+$/, '') + '/' + name;
        const manText = await readDesktopText(g.cadcraftDesktop, folder + '/addon.json');
        if (manText) {
          try {
            const r = checkPluginManifest(JSON.parse(manText), { abi: this.abi, app: this['app'] });
            if (r.ok) e.manifest = r.manifest;
          } catch { /* keep the previous manifest */ }
        }
        const entry = String((e.manifest && (e.manifest.module || e.manifest.entry)) || 'plugin.mjs').replace(/^\.\//, '');
        const cache = new Map();
        const freshUrl = await loadDesktopModule(g.cadcraftDesktop, folder, entry, cache);
        if (freshUrl) {
          const files = {};
          for (const [k, p] of cache) if (p) files[k] = p;
          files[entry] = freshUrl;
          e.localFiles = files;
        }
      }
    }
    // Bundled/shared sources: re-read the manifest from disk with a cache-busted URL.
    const manUrl = this.urlOf(e, 'addon.json') || this.urlOf(e, 'plugin.json');
    if (manUrl && e.source !== 'installed' && e.source !== 'local') {
      const fresh = await this.fetchJson(manUrl.split('?')[0] + '?ccs_reload=' + e.__reload);
      if (fresh) {
        const r = fresh.abi !== undefined
          ? checkPluginManifest(fresh, { abi: this.abi, app: this['app'] })
          : checkManifest(fresh, { app: this['app'], apiVersion: this.apiVersion });
        if (r.ok) e.manifest = r.manifest;
      }
    }
    const ok = await this.activate(e);
    if (ok && typeof g.dispatchEvent === 'function') g.dispatchEvent(new Event('cc-addons-reloaded'));
    return { ok, version: (e.manifest && e.manifest.version) || '' };
  }

  runCleanups(e) {
    const list = e.cleanups.splice(0).reverse();
    let ok = true;
    for (const fn of list) { try { fn(); } catch { ok = false; } }
    return ok;
  }

  /** Switch an add-on on or off (Settings › Add-ons). */
  async setEnabled(id, on) {
    const e = this.entries.get(id);
    if (!e || e.state === 'refused') return false;
    if (on) {
      if (e.state === 'active') return true;   // already running: activating it again made it add its tools twice and fail ("devices_list is already added")
      this.setOff(id, null);
      e.state = 'ready';
      e.reason = '';
      e.mod = null;
      return this.activate(e);
    }
    this.setOff(id, 'user');
    if (e.state === 'active') {
      let full = true;
      try { if (e.mod && typeof e.mod.deactivate === 'function') await e.mod.deactivate(e.api); } catch { full = false; }
      const had = e.cleanups.length > 0 || (e.mod && typeof e.mod.deactivate === 'function');
      full = this.runCleanups(e) && full && had;
      e.reloadNeeded = !full;
    }
    e.state = 'off';
    e.reason = '';
    this.changed();
    return true;
  }

  // ---------------------------------------------------------------- installed packages (A.7 calls these)

  /** Install (or update) a package {manifest, files: {path: Blob|string}, signature?, source?}. → {ok, reason}. */
  async installPackage(pkg) {
    const ts = this.devMode && !(pkg && pkg.signature);   // MW.1612: .ts only in developer mode, never from a signed Library package
    const r = checkManifest(pkg && pkg.manifest, { app: this.app, apiVersion: this.apiVersion, ts });
    if (!r.ok) return { ok: false, reason: r.reason, detail: r.detail };
    if (!pkg.files || typeof pkg.files !== 'object' || !(r.manifest.entry in pkg.files)) return { ok: false, reason: 'entry' };
    for (const p of Object.keys(pkg.files)) if (p.includes('..') || p.startsWith('/') || /^[a-z]+:/i.test(p)) return { ok: false, reason: 'files', detail: p };
    try { const ext = this.externalFor(r.manifest); await linkPackage(pkg.files, { compile: ts ? (f) => this.compileTs(f, { check: false }) : null, createURL: () => 'blob:check', revokeURL: () => {}, external: async (s) => { await ext(s); return 'blob:check'; } }); } catch (e) { return { ok: false, reason: 'link', detail: e.message }; }
    await this.packages.put({ id: r.manifest.id, manifest: pkg.manifest, files: pkg.files, signature: pkg.signature || null, source: pkg.source || null, installedAt: Date.now() });
    return { ok: true, id: r.manifest.id, reloadNeeded: true };
  }
  async uninstall(id) {
    const e = this.entries.get(id);
    if (e && e.state === 'active') await this.setEnabled(id, false);
    await this.packages.del(id);
    try { for (const p of await this.packages.list()) if (p && p.variantOf === id) await this.packages.del(p.id); } catch { /* the variants of this add-on (0.14 Lane F) stay until the next clean-up */ }
    if (e && e.source === 'installed') { if (e.linked) e.linked.revoke(); this.entries.delete(id); }
    try { await this.cleanPackageCaches({ onlyId: id, grace: 0 }); } catch { /* Cache Storage said no: the next start tries again */ }
    this.changed();
  }

  // ---------------------------------------------------------------- Settings › Add-ons

  /** Fill app-settings.inc's [data-addons-set] (General tab) with one row per add-on. Called by start(). */
  mountSettings(root = typeof document !== 'undefined' ? document.querySelector('[data-addons-set]') : null) {
    if (!root || this.mounted) return;
    this.mounted = true;
    const list = root.querySelector('[data-addons-list]');
    const render = () => {
      const rows = this.list();
      // owner 2026-11-22: a lab build lists only what the account chose, so the section stays (empty) with its Library link
      root.hidden = !rows.length && !this.devMode && !this.chosenIndex;
      if (!root.hidden) { const sec = root.closest('fieldset[data-addons-account-set]'); if (sec) sec.hidden = false; }   // one Add-ons section (owner 2026-12-20): an app without the account part still shows its list
      // add-ons made for another app are folded into one group at the foot (owner 2026-12-20): a list of dashed "Not loaded" cards hid the ones that run
      const other = rows.filter((a) => a.state === 'refused' && a.reason === 'app'), mine = rows.filter((a) => !other.includes(a));
      const extra = typeof this.otherRows === 'function' ? (this.otherRows() || []) : [];   // the account's engines and add-ons for other apps (app-addons-account.js), as cards of the same look
      const kids = mine.map((a, i) => this.row(a, i + 1));
      if (other.length || extra.length) {
        const g = document.createElement('li'); g.className = 'shell-addons-other';
        const dt = document.createElement('details'); dt.className = 'shell-fold';
        const sm = document.createElement('summary'); sm.textContent = 'Engines and add-ons for other apps (' + (other.length + extra.length) + ')';   // lab-only English stand-in (no new key in lang/shell/en.json for a lab-only change)
        const ul = document.createElement('ul'); ul.className = 'shell-addons shell-addons-nested';
        ul.append(...other.map((a, i) => this.row(a, mine.length + i + 1)), ...extra);
        dt.append(sm, ul); g.append(dt);
        if (this.otherOpen) dt.open = true;
        dt.addEventListener('toggle', () => { this.otherOpen = dt.open; });
        kids.push(g);
      }
      list.replaceChildren(...kids);
      const none = root.querySelector('[data-addons-none]');
      if (none) none.hidden = rows.length > 0;
      const dev = root.querySelector('[data-addons-dev]');
      if (dev) dev.hidden = !this.devMode;
    };
    this.on(render);
    render();
  }

  row(a, index) {
    const d = document;
    const el = (tag, attrs = {}, ...kids) => {
      const n = d.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
      for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
      return n;
    };
    const m = a.manifest || {};
    const on = a.state === 'active' || a.state === 'ready';
    const status = a.state === 'refused' ? (a.reason === 'ts' ? TS_REFUSED : T('shell.addons.refused.' + (a.reason || 'manifest'), { app: this.appName, api: a.detail, apps: a.detail }))
      : a.state === 'failed' ? T('shell.addons.failed', { reason: a.detail || a.reason })
        : a.state === 'off' && a.reason === 'failed' ? T('shell.addons.failed.before')
          : a.reloadNeeded ? T('shell.addons.reload')
            : a.reason === 'unsigned-dev' ? T('shell.addons.unsigned_dev') : '';
    const id = 'shell-addon-' + a.id.replace(/[^a-z0-9-]/g, '-');
    const num = index != null ? String(index) + '. ' : '';
    const box = el('input', { type: 'checkbox', id, 'data-addon-toggle': a.id, 'data-addon-index': index != null ? index : '', disabled: a.state === 'refused' });
    box.checked = on;
    box.addEventListener('change', async () => { box.disabled = true; await this.setEnabled(a.id, box.checked); });
    const perms = (m.permissions || []).map((p) => { const k = 'shell.addons.perm.' + p; const v = T(k); return v === k ? (p === LIVE_PERMISSION ? 'TeamWork' : p) : v; })   // a product name: no new shell words while it is lab-only
      // MW.1503: with a model server on this computer as the assistant, the line says that nothing leaves the computer
      .map((v, i) => ((m.permissions || [])[i] === ASSISTANT_PERMISSION && engineFacts().local ? v + ' ' + T('shell.addons.perm.assistant.local') : v));
    // Owner 2026-12-20: ONE add-ons section (Settings > Account), not two. The row is the whole add-on: the switch, name and version, what the account can do with it
    // (rowExtras: update badge, pin, channel, Remove, set by app-addons-account.js), the status when something is wrong, and the license, source, permissions and
    // description folded away behind "About this add-on".
    const ex = typeof this.rowExtras === 'function' ? (this.rowExtras(a) || []) : [];
    const extras = Array.isArray(ex) ? ex : (ex.acts || []), more = Array.isArray(ex) ? [] : (ex.more || []);   // acts: on the row's right (Update, Remove); more: inside the fold (keep a version, lab versions)
    // ABI 1 plugins with a settingsSection() get a gear in their row that opens and selects that section.
    if (m.plugin && on) {
      const settingsTitle = T('shell.settings');
      const gear = el('button', {
        type: 'button', class: 'shell-addon-gear', 'data-addon-settings-open': a.id,
        title: settingsTitle === 'shell.settings' ? 'Settings' : settingsTitle,
        'aria-label': String(a.name || a.id) + ' — Settings',
        style: gearInlineStyle(),
      }, el('i', { class: 'bi bi-gear', 'aria-hidden': 'true' }));
      gear.addEventListener('click', () => openAddonSettings(a.id));
      extras.push(gear);
    }
    const about = el('details', { class: 'shell-fold shell-addon-about' }, el('summary', {}, 'About this add-on'),
      el('ul', { class: 'meta-items shell-addon-meta' },
        m.license ? el('li', {}, T('shell.addons.license', { license: m.license })) : null,
        el('li', {}, T('shell.addons.source.' + (this.chosenIndex && a.source === 'bundled' ? 'installed' : a.source))),   // chosen in the Library (owner 2026-11-22), not "comes with the app"
        perms.length ? el('li', {}, T('shell.addons.perms', { list: perms.join(', ') })) : null),
      m.description ? el('p', { class: 'shell-hint-text' }, m.description) : null,
      more.length ? el('p', { class: 'shell-addon-more' }, ...more) : null);
    return el('li', { class: 'shell-addon', 'data-addon': a.id, 'data-state': a.state },
      el('div', { class: 'shell-addon-head' },
        el('label', { class: 'shell-check', for: id }, num ? el('span', { class: 'shell-addon-num' }, num) : null, box, ' ', el('strong', {}, a.name), ' ', el('span', { class: 'shell-addon-ver' }, a.version)),
        extras.length ? el('span', { class: 'shell-addon-acts' }, ...extras) : null),
      status ? el('p', { class: 'shell-addon-status', role: 'status' }, status) : null,
      // MW.1612: the type errors of a TypeScript add-on in developer mode (it loads all the same): the first 20 as file:line message
      (a.tsErrors || []).length ? el('ul', { class: 'shell-addon-status shell-addon-ts', 'data-addon-ts': true, role: 'status' },
        ...a.tsErrors.slice(0, 20).map((x) => el('li', {}, x.file + ':' + x.line + ' ' + x.message)),
        a.tsErrors.length > 20 ? el('li', {}, 'and ' + (a.tsErrors.length - 20) + ' more') : null) : null,   // i18n-ignore (developer mode only)
      about);
  }
}

// ------------------------------------------------------------------ the API every app shares (A.6)
// The shell's boot (assets/js/app-addons.js) uses it for every app; an app with its own loader (manifest "addons": "own",
// e.g. CadCraft's A.3) builds its API as { ...sharedApi(base, addon, registry), def, … }. registry = {importers: Map,
// exporters: Map, changed()}.

const shellMain = () => document.querySelector('body.app-shell > main');

/** The app's toolbar, the way app-settings.js finds it: <main>'s direct-child role=toolbar, else BimCraft's [data-toolbar]. */
export function findToolbar() {
  const m = shellMain();
  if (!m) return null;
  // 2026-11-09: never the panel manager's pin-tab strips (.shell-pintabs, role=toolbar too, appended to <main> once a panel is pinned or hidden): an add-on's
  // button was built from a pin tab's class (grey fill, white border, icon touching the label: PartCraft's Print stage)
  const isBar = (c) => c.getAttribute('role') === 'toolbar' && !c.classList.contains('shell-pintabs') && !c.closest('.shell-pintabs');
  const direct = [...m.children].find(isBar);
  return direct || [...m.querySelectorAll('[data-toolbar][role="toolbar"], [role="toolbar"]')].find((c) => isBar(c) && c.querySelector('[role="group"] button')) || null;
}

/** The side panel on one side (by shape: an <aside> whose class ends in -left / -right), wherever it is now (panels window). */
export function findPanel(side = 'right') {
  const re = new RegExp('-' + side + '(\\s|$)');
  const m = shellMain();
  const here = m ? [...m.children].find((c) => c.tagName === 'ASIDE' && re.test(c.className)) : null;
  if (here) return here;
  const panels = window.ccShellPanels && window.ccShellPanels.panels ? window.ccShellPanels.panels() : [];
  const p = panels.find((x) => x.id === side && x.inWindow);
  if (p && window.ccShellPanels.window) {
    for (const n of window.ccShellPanels.windows ? window.ccShellPanels.windows() : [1]) {
      const w = window.ccShellPanels.window(n);
      const a = w && [...w.document.querySelectorAll('main.shell-pw-main > aside')].find((c) => re.test(c.className));
      if (a) return a;
    }
  }
  return null;
}

/*
 * Add-on panel sections: folded or open, and their order in the panel (owner 2026-10-24: "store that sort preference (global and per
 * app)"). localStorage "cc-addon-sections:<app>" {order: [section keys], closed: {key: 1}} is this app's; "cc-addon-sections" {order:
 * [add-on ids]} is the order last arranged in any app, used by an app the person has not arranged yet. Per-viewer conveniences:
 * blocked storage = open, in load order.
 */
const SECTION_STORE = 'cc-addon-sections';
const readJson = (k) => { try { const v = JSON.parse(window.localStorage.getItem(k) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const writeJson = (k, v) => { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const strList = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x.length <= 90).slice(0, 200) : []);
export const sectionPrefs = {
  appKey: (app) => SECTION_STORE + ':' + String(app || 'app'),
  // A section the person has not touched follows the host's default: open, or folded when the host sets window.ccAddonSectionsClosed (SuperCad Studio).
  collapsed(app, k) {
    const p = readJson(this.appKey(app)), c = p.closed, o = p.opened;
    if (c && typeof c === 'object' && c[k]) return true;
    if (o && typeof o === 'object' && o[k]) return false;
    return window.ccAddonSectionsClosed === true;
  },
  setCollapsed(app, k, on) {
    const p = readJson(this.appKey(app));
    const c = p.closed && typeof p.closed === 'object' && !Array.isArray(p.closed) ? p.closed : {};
    const o = p.opened && typeof p.opened === 'object' && !Array.isArray(p.opened) ? p.opened : {};
    if (on) { c[k] = 1; delete o[k]; } else { delete c[k]; o[k] = 1; }
    p.closed = c; p.opened = o;
    writeJson(this.appKey(app), p);
  },
  /** A rank for a section key: this app's order first, else the global order by add-on id; unknown = after every known one. */
  rank(app, k) {
    const own = strList(readJson(this.appKey(app)).order);
    if (own.length) { const i = own.indexOf(k); return i < 0 ? Infinity : i; }
    const glob = strList(readJson(SECTION_STORE).order);
    const i = glob.indexOf(k.split(':')[0]);
    return i < 0 ? Infinity : i;
  },
  /** Saves the panel's order: exactly for this app, and by add-on id as the global order (ids arranged here move to the front, in this order). */
  save(app, keys) {
    const p = readJson(this.appKey(app));
    p.order = keys.slice(0, 200);
    writeJson(this.appKey(app), p);
    const ids = [...new Set(keys.map((k) => k.split(':')[0]))];
    const g = readJson(SECTION_STORE);
    g.order = [...ids, ...strList(g.order).filter((x) => !ids.includes(x))].slice(0, 200);
    writeJson(SECTION_STORE, g);
  },
};
const panelSections = (p) => [...p.children].filter((c) => c.classList && c.classList.contains('shell-addon-section'));
/** Puts a new section among the panel's add-on sections by its saved rank (equal ranks keep load order). */
function sectionPlace(p, sec, app) {
  const r = sectionPrefs.rank(app, sec.getAttribute('data-addon-section'));
  const after = panelSections(p).find((s) => sectionPrefs.rank(app, s.getAttribute('data-addon-section')) > r);
  if (after) p.insertBefore(sec, after); else p.append(sec);
  refreshGrips(p);
}
/** The grip shows only when there is something to sort; its name says where the section is now. */
function refreshGrips(p) {
  const all = panelSections(p);
  all.forEach((s, i) => {
    const g = s.querySelector(':scope > .shell-addon-section-h > .shell-addon-section-grip');
    if (!g) return;
    g.hidden = all.length < 2;
    const name = g.getAttribute('data-name') || '';
    g.title = T('shell.addons.sec.move', { name });
    g.setAttribute('aria-label', T('shell.addons.sec.place', { name, n: i + 1, total: all.length }));
  });
}
function saveOrder(p, app) { sectionPrefs.save(app, panelSections(p).map((s) => s.getAttribute('data-addon-section'))); refreshGrips(p); }
/** Drag the grip (the other sections fold to their headings while it moves), or Up / Down / Home / End on it. */
function wireGrip(p, sec, grip, name, app) {
  grip.setAttribute('data-name', name);
  const moveTo = (i) => {
    const all = panelSections(p).filter((s) => s !== sec);
    const at = Math.max(0, Math.min(all.length, i));
    if (at < all.length) p.insertBefore(sec, all[at]); else if (all.length) all[all.length - 1].after(sec);
    saveOrder(p, app);
    grip.focus();
  };
  grip.addEventListener('keydown', (e) => {
    const i = panelSections(p).indexOf(sec);
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: Infinity }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    moveTo(to);
  });
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const from = panelSections(p).indexOf(sec);
    p.classList.add('shell-addon-sorting');
    sec.classList.add('is-dragging');
    let target = null;
    const mark = (y) => {
      const others = panelSections(p).filter((s) => s !== sec);
      // Before the first section whose middle is below the pointer; past them all = the end.
      const i = others.findIndex((s) => { const r = s.getBoundingClientRect(); return y < r.top + r.height / 2; });
      target = i < 0 ? others.length : i;
      others.forEach((s, j) => { s.classList.toggle('is-drop-before', j === target); s.classList.toggle('is-drop-after', target === others.length && j === others.length - 1); });
    };
    const end = (drop) => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', cancel);
      p.classList.remove('shell-addon-sorting');
      sec.classList.remove('is-dragging');
      panelSections(p).forEach((s) => s.classList.remove('is-drop-before', 'is-drop-after'));
      if (drop && target !== null && target !== from) moveTo(target);
    };
    const move = (ev) => mark(ev.clientY);
    const up = () => end(true);
    const cancel = () => end(false);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
    mark(e.clientY);
  });
}

const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const iconClass = (icon) => (typeof icon === 'string' && /^bi-[a-z0-9-]{1,40}$/.test(icon) ? icon : 'bi-puzzle');
/** 0.11 UI.14 (4): api.icons = the one icon family (window.ccIconSet, assets/js/app-workspace-icons.js). node(key|command id|label, {bi}) -> an element or null;
 *  has(key); keys. An add-on's button asks for a drawing by key, command or label; with none (or the set not loaded) the button keeps its Bootstrap glyph, and the miss is
 *  logged in window.ccIconMissing so the inventory sees it (the engine's Map when the set is loaded, else an array). A tool with no key or command asks by
 *  '<addon>:<tool id>' (tools/icons/command-map.json can name it; the last part and the label still match the set's rules). Never the host's or another program's picture. */
const setIcons = () => ({
  get keys() { return (window.ccIconSet && window.ccIconSet.keys) || []; },
  has: (k) => !!(window.ccIconSet && window.ccIconSet.has(k)),
  node(q, o = {}) { const S = window.ccIconSet; if (!S) return null; const k = S.has(q) ? q : S.key(q, o.label || q); if (!k) { try { const M = window.ccIconMissing, m = { block: 'addon', id: String(q), label: o.label || '', addon: o.addon || '' }; if (M && typeof M.set === 'function') M.set('addon|' + m.addon + '|' + m.id, m); else (window.ccIconMissing = M || []).push(m); } catch { /* log only */ } return null; } return S.node(k); },
});

/** The shared API on top of the loader's base API. `track(fn)` registers a cleanup for when the add-on goes off. */
/**
 * api.model.pickPoint, the part every app shares (add-on API 1.7): `ask({ prompt, signal })` is the app's own pick in its view; `life` is aborted when the add-on
 * is switched off. The answer is checked: three finite numbers for the point, a unit normal or none. → Promise<{ point, normal } | null>
 */
export function askPoint(ask, { prompt = '', signal = null } = {}, life = null) {
  const stop = new AbortController(), ends = [signal, life].filter(Boolean);
  const off = () => stop.abort();
  for (const s of ends) { if (s.aborted) return Promise.resolve(null); s.addEventListener('abort', off); }
  const three = (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? [v[0], v[1], v[2]] : null);
  return Promise.resolve()
    .then(() => ask({ prompt: String(prompt || '').slice(0, 300), signal: stop.signal }))
    .then((hit) => {
      const point = !stop.signal.aborted && hit ? three(hit.point) : null;
      if (!point) return null;
      const n = three(hit.normal), len = n ? Math.hypot(...n) : 0;
      return { point, normal: len > 1e-9 ? n.map((v) => v / len) : null };
    })
    .finally(() => { for (const s of ends) s.removeEventListener('abort', off); });
}

// ------------------------------------------------------------------------------------------------------------------------------
// VX.3 (owner 2026-12-15): api.workspace: a CODE add-on brings its own layout ("workspace") to the layout engine, with its own tool column, control
// bar, menus and panels, through calls, not by reaching into the page. Every app that has the layout engine (the page carries #cc-workspace) gets it.
// The add-on side is here; the engine's side is assets/scripts/app-workspace-addon.js. They meet in ONE store, window.ccWorkspaceCode, and the
// event 'cc-workspace-addons'. Docs: ADDONS-SPEC § 15.
// ------------------------------------------------------------------------------------------------------------------------------
/** The apps that have the layout engine: a layout of an add-on that does not list all of them is for the app it runs in alone (see use()). */
export const WORKSPACE_APPS = ['bimcraft', 'cadcraft', 'civilcraft', 'detailcraft', 'markupcraft', 'modelcraft', 'partcraft', 'takeoffcraft'];
const WS_PART = /^[a-z0-9][a-z0-9-]{0,31}$/, WS_SLOT = /^[a-z][a-z0-9-]{0,23}$/, WS_PHONE = '(max-width: 760px)';
const wsStore = () => {
  const g = globalThis;
  return (g.ccWorkspaceCode ||= { layouts: new Map(), blocks: new Map(), menus: [], items: [], runners: new Map(), prev: null });
};
const wsTell = (detail) => { try { const g = globalThis; if (typeof g.dispatchEvent === 'function' && typeof CustomEvent === 'function') g.dispatchEvent(new CustomEvent('cc-workspace-addons', { detail })); } catch { /* no window */ } };

/**
 * workspaceApi(base, addon, host) → the api.workspace object. host.commands = { has(name), run(name) } is the app's own "this add-on's command exists / run it"
 * (CadCraft: the command registry and api.commands.run); an app without a command line leaves it out, and its layouts cannot name `addon:` commands.
 */
export function workspaceApi(base, addon, host = {}) {
  const g = globalThis, store = wsStore(), track = (fn) => base.onDeactivate(fn);
  const shell = () => g.ccShellWorkspace || null;
  const appSlug = base.app && base.app.slug;
  const PREV = 'cc-workspace-prev:' + appSlug;
  const readPrev = () => { try { const v = g.localStorage && g.localStorage.getItem(PREV); return v || null; } catch { return null; } };
  const choice = () => { try { return (shell() && shell().get && shell().get()) || null; } catch { return null; } };
  /** The last choice that was not a code add-on's layout is the one to go back to, however the layout was picked (button, command, Settings). */
  const remember = () => {
    const now = choice();
    if (!now || store.layouts.has(now)) return;
    store.prev = now;
    try { g.localStorage && g.localStorage.setItem(PREV, now); } catch { /* private window */ }
  };
  if (!store.watching && typeof g.addEventListener === 'function') { store.watching = true; g.addEventListener('cc-workspace', remember); }
  const previous = () => store.prev || readPrev() || 'standard';
  const phone = () => !!(g.matchMedia && g.matchMedia(WS_PHONE).matches);
  const ofThisApp = (key) => store.layouts.get(key)?.addon === addon.id;
  const covers = () => WORKSPACE_APPS.every((a) => (addon.manifest.apps || []).includes(a));
  const flag = (key) => 'wsFollowed:' + key;
  (store.storages ||= new Map()).set(addon.id, base.storage); track(() => { if (store.storages.get(addon.id) === base.storage) store.storages.delete(addon.id); });   // VX.8c: the engine's tool column remembers the tool used last in the add-on's own storage

  const parse = (layout) => {
    let obj = layout;
    if (typeof layout === 'string') { try { obj = JSON.parse(layout); } catch { throw new Error('workspace.register: the layout is not JSON'); } }   // i18n-ignore (developer error)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.format !== 'cadcraft-workspace' || typeof obj.id !== 'string') throw new Error('workspace.register: a cadcraft-workspace layout with an id is needed');   // i18n-ignore (developer error)
    return obj;
  };

  const out = {
    /**
     * register(layout, { commands }?) → { key, ok, why(), use(), leave(), isOn(), remove() }. `layout` = a cadcraft-workspace v2 object or its JSON text; it may use the `addon`
     * block and name this add-on's commands as `addon:<COMMAND>`. `commands` = { NAME: { label, icon: 'bi-…', key } } gives those commands their words and icon in menus and tool lists.
     * `keys: 'tools'` (VX.8, CadCraft) lets api.keys.bind({ layout: true }) bind bare letters that act only while this layout is on (docs/ADDONS-SPEC.md, Keys).
     */
    register(layout, info = {}) {
      const obj = parse(layout);
      const key = obj.id === addon.id ? 'addon:' + addon.id : 'addon:' + addon.id + '.' + obj.id;
      const token = {};
      const commands = {};
      for (const [n, v] of Object.entries(info && info.commands && typeof info.commands === 'object' ? info.commands : {})) if (v && typeof v === 'object') commands[String(n).toUpperCase()] = { label: String(v.label || ''), icon: String(v.icon || ''), key: String(v.key || '') };
      store.layouts.set(key, { key, addon: addon.id, layout: JSON.stringify(obj), commands, token, keys: info && info.keys === 'tools' ? 'tools' : '' });   // VX.8: keys: 'tools' = bare letters bound by api.keys act while this layout is on (CadCraft)
      let state = '';
      remember();
      wsTell({ kind: 'layout', key, addon: addon.id });
      try { const l = g.ccWorkspaceEngine && g.ccWorkspaceEngine.layouts && g.ccWorkspaceEngine.layouts().find((x) => x.key === key); if (l && !l.ok) state = l.error || 'invalid'; } catch { /* the engine is not up yet: it reads the layout when it is */ }
      const handle = {
        key,
        get ok() { return !state; },
        why: () => state,
        isOn: () => (g.ccWorkspaceEngine && g.ccWorkspaceEngine.pinned && g.ccWorkspaceEngine.pinned()) === key || choice() === key,
        use() {
          if (store.layouts.get(key)?.token !== token) { state = 'removed'; return false; }
          if (!shell() || !g.ccWorkspaceEngine) { state = 'no-engine'; return false; }
          if (phone()) { state = 'narrow'; return false; }
          { const pin = g.ccWorkspaceEngine.pinned && g.ccWorkspaceEngine.pinned(); if (pin && pin !== key) { state = 'pinned'; return false; } }   // the page address pins a layout (?workspace=): this page keeps it, so say so (why() = 'pinned')
          state = '';
          remember();
          // a layout for the app it runs in alone when the add-on is not for every app: the person's choice for every app stays as it was
          if (!covers() && shell().setPerApp && !(shell().hasOwn && shell().hasOwn())) { shell().setPerApp(true); base.storage.set(flag(key), true); }
          shell().set(key);
          return true;
        },
        leave() {
          if (g.ccWorkspaceEngine && g.ccWorkspaceEngine.pinned && g.ccWorkspaceEngine.pinned() === key) { state = 'pinned'; return false; }   // pinned by the page address: it stays
          if (choice() !== key) return false;
          const followed = base.storage.get(flag(key));
          shell().set(previous());
          if (followed) { base.storage.set(flag(key), false); if (shell().setPerApp) shell().setPerApp(false); }
          return true;
        },
        remove() {
          if (store.layouts.get(key)?.token !== token) return;
          if (choice() === key) handle.leave();   // the layout the person had comes back first, then the layout goes
          store.layouts.delete(key);
          wsTell({ kind: 'layout-removed', key, addon: addon.id });
        },
      };
      track(handle.remove);
      return handle;
    },

    /** block(slot, { render(el, ctx), destroy?() }) → remove(): the content of an `addon` block of this add-on's layout. The engine makes the container. */
    block(slot, def = {}) {
      if (!WS_SLOT.test(String(slot))) throw new Error('workspace.block: a slot name (a–z, 0–9, -)');   // i18n-ignore (developer error)
      if (!def || typeof def.render !== 'function') throw new Error('workspace.block: render(el, ctx) is a function');   // i18n-ignore (developer error)
      const k = addon.id + '\u0000' + slot, entry = { render: def.render, destroy: typeof def.destroy === 'function' ? def.destroy : null };
      store.blocks.set(k, entry);
      wsTell({ kind: 'block', slot, addon: addon.id });
      const remove = () => { if (store.blocks.get(k) === entry) { store.blocks.delete(k); wsTell({ kind: 'block-removed', slot, addon: addon.id }); } };
      track(remove);
      return remove;
    },

    /** menu({ id, label, after?, items: [{ command, label?, key? } | { run, label, key? } | null] }) → remove(): a menu in the menu bar while a layout of THIS add-on is in use. */
    menu(def = {}) {
      if (!WS_PART.test(String(def.id))) throw new Error('workspace.menu: an id (a–z, 0–9, -)');   // i18n-ignore (developer error)
      if (typeof def.label !== 'string' || !def.label.trim() || !Array.isArray(def.items)) throw new Error('workspace.menu: a label and a list of items');   // i18n-ignore (developer error)
      const entry = { addon: addon.id, id: String(def.id), label: def.label.trim().slice(0, 40), after: def.after ? String(def.after) : '', items: cleanItems(def.items) };
      const i = store.menus.findIndex((m) => m.addon === addon.id && m.id === entry.id);
      if (i >= 0) store.menus[i] = entry; else store.menus.push(entry);
      wsTell({ kind: 'menu', addon: addon.id });
      const remove = () => { const j = store.menus.indexOf(entry); if (j >= 0) { store.menus.splice(j, 1); wsTell({ kind: 'menu', addon: addon.id }); } };
      track(remove);
      return remove;
    },

    /** menuItems('<menu id of the layout>', items, { at: 'start' | 'end' }) → remove(): entries in a menu the layout has (e.g. Import and Export in File). */
    menuItems(menu, items, opts = {}) {
      if (!WS_PART.test(String(menu)) || !Array.isArray(items)) throw new Error('workspace.menuItems: a menu id and a list of items');   // i18n-ignore (developer error)
      const entry = { addon: addon.id, menu: String(menu), at: opts && opts.at === 'end' ? 'end' : 'start', items: cleanItems(items) };
      store.items.push(entry);
      wsTell({ kind: 'menu', addon: addon.id });
      const remove = () => { const j = store.items.indexOf(entry); if (j >= 0) { store.items.splice(j, 1); wsTell({ kind: 'menu', addon: addon.id }); } };
      track(remove);
      return remove;
    },

    /** onChange(fn) → off: fn({ key, mine }) after the layout drawn changes; `mine` = it is one of this add-on's layouts. */
    onChange(fn) {
      if (typeof fn !== 'function') throw new Error('workspace.onChange: a function');   // i18n-ignore (developer error)
      const h = (e) => { const key = (e && e.detail && e.detail.key) || 'standard'; try { fn({ key, mine: ofThisApp(key) }); } catch (err) { base.log('workspace.onChange failed', err); } };
      g.addEventListener('cc-workspace-drawn', h);
      const off = () => g.removeEventListener('cc-workspace-drawn', h);
      track(off);
      return off;
    },

    /** current() → { key, mine }: the layout drawn now ('standard' = the app's classic one). */
    current() {
      const key = (g.ccWorkspaceEngine && g.ccWorkspaceEngine.layout) || choice() || 'standard';
      return { key, mine: ofThisApp(key) };
    },
  };
  function cleanItems(items) {
    const list = [];
    for (const it of items.slice(0, 64)) {
      if (it === null || it === undefined) { list.push(null); continue; }
      if (!it || typeof it !== 'object') continue;
      const o = { label: typeof it.label === 'string' ? it.label.slice(0, 60) : '', key: typeof it.key === 'string' ? it.key.slice(0, 16) : '', icon: typeof it.icon === 'string' ? it.icon : '' };
      if (typeof it.command === 'string' && it.command.trim()) o.command = it.command.trim().toUpperCase();
      else if (typeof it.run === 'function' && o.label) o.run = it.run;
      else continue;
      list.push(o);
    }
    return list;
  }
  store.runners.set(addon.id, { has: (n) => !!(host.commands && host.commands.has && host.commands.has(String(n))), run: (n) => (host.commands && host.commands.run ? host.commands.run(String(n)) : null) });
  track(() => { if (store.runners.get(addon.id) && store.runners.get(addon.id).run) store.runners.delete(addon.id); });
  return out;
}

/** 1.8: an exporter's declared dialog fields → the clean list (at most 12; unknown types and bad ids dropped). */
function cleanExportOptions(list) {
  const out = [], seen = new Set();
  for (const o of Array.isArray(list) ? list.slice(0, 12) : []) {
    if (!o || typeof o !== 'object' || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(String(o.id)) || seen.has(o.id) || !['checkbox', 'select', 'number'].includes(o.type)) continue;
    const f = { id: String(o.id), label: String(o.label || o.id).slice(0, 80), type: o.type };
    if (o.type === 'checkbox') f.default = !!o.default;
    if (o.type === 'select') {
      f.choices = (Array.isArray(o.choices) ? o.choices : []).slice(0, 30).map((c) => (c && typeof c === 'object' ? { value: String(c.value), label: String(c.label ?? c.value).slice(0, 80) } : { value: String(c), label: String(c) }));
      if (!f.choices.length) continue;
      f.default = f.choices.some((c) => c.value === String(o.default)) ? String(o.default) : f.choices[0].value;
    }
    if (o.type === 'number') {
      const n = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
      f.min = n(o.min, null); f.max = n(o.max, null); f.step = n(o.step, null);
      const d = n(o.default, f.min ?? 0);
      f.default = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, d));
    }
    seen.add(f.id); out.push(f);
  }
  return out;
}

export function sharedApi(base, addon, registry, host = {}) {
  const track = (fn) => base.onDeactivate(fn);
  const key = (id) => addon.id + ':' + id;
  const ui = {
    toolbarGroup({ id, label, tools = [] } = {}) {
      if (!SAFE_ID.test(String(id))) throw new Error('toolbarGroup: id');
      const tb = findToolbar();
      if (!tb) return null;
      const g0 = tb.querySelector(':scope > [role="group"]');
      const row0 = g0 && g0.querySelector('[class$="-tool-row"]');
      // the model for the add-on's buttons is a core TOOL button of the toolbar's first group row (same classes, same icon-above-label layout), never a pin tab
      const cand = [...tb.querySelectorAll('button:not([hidden])')].filter((b) => !b.hasAttribute('data-addon-tool') && !b.classList.contains('shell-pintab') && /\S/.test(b.className));
      const btn0 = cand.find((b) => /(^|\s)[a-z]+-tool(\s|$)/.test(b.className) && b.querySelector('i, svg') && b.querySelector('span')) || cand.find((b) => /(^|\s)[a-z]+-tool(\s|$)/.test(b.className)) || cand[0] || null;   // a core TOOL button: icon + label, the toolbar's own tool class
      const makeBtn = (t) => {
        if (!SAFE_ID.test(String(t.id))) throw new Error('toolbarGroup: tool id');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = btn0 ? btn0.className.split(/\s+/).filter((c) => !/active|pressed|on$/.test(c)).join(' ') : '';
        b.setAttribute('data-addon-tool', key(t.id));
        b.title = String(t.title || t.label || '');
        b.setAttribute('aria-label', String(t.label || t.id));
        const i = document.createElement('i');
        i.className = 'bi ' + iconClass(t.icon);
        i.setAttribute('aria-hidden', 'true');
        const drawn = t.draw !== false ? setIcons().node(t.key || t.command || key(t.id), { label: t.label, addon: addon.id }) : null;
        if (drawn) { drawn.setAttribute('aria-hidden', 'true'); b.append(drawn); } else b.append(i);
        const span0 = btn0 && [...btn0.children].find((c) => c.tagName === 'SPAN');
        const span = document.createElement('span');
        if (span0) span.className = span0.className;
        span.textContent = String(t.label || t.id);
        b.append(span);
        b.addEventListener('click', (e) => { e.stopPropagation(); try { t.run && t.run(); } catch (err) { base.log('tool failed', err); } });
        return b;
      };
      let el;
      if (g0 && row0) {
        el = document.createElement('div');
        el.className = g0.className;
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', String(label || addon.manifest.name));
        el.setAttribute('data-tb-key', 'addon:' + key(id));
        el.setAttribute('data-addon-group', key(id));
        const lab0 = g0.querySelector('[class$="-tool-label"]');
        if (lab0) { const l = document.createElement(lab0.tagName); l.className = lab0.className; l.setAttribute('aria-hidden', 'true'); l.textContent = String(label || addon.manifest.name); el.append(l); }
        const row = document.createElement('div');
        row.className = row0.className;
        tools.forEach((t) => row.append(makeBtn(t)));
        el.append(row);
        tb.append(el);
      } else {
        // A toolbar without groups (BimCraft): a separator and the buttons in a run of their own.
        el = document.createElement('span');
        el.className = 'shell-addon-run';
        el.setAttribute('data-addon-group', key(id));
        tools.forEach((t) => el.append(makeBtn(t)));
        tb.append(el);
      }
      track(() => el.remove());
      return el;
    },
    panelSection({ id, title, side = 'right', render } = {}) {
      if (!SAFE_ID.test(String(id))) throw new Error('panelSection: id');
      const p = findPanel(side === 'left' ? 'left' : 'right');
      if (!p) return null;
      const d = p.ownerDocument;
      const k = key(id);
      const name = String(title || addon.manifest.name);
      const sec = d.createElement('section');
      sec.className = 'shell-addon-section';
      sec.setAttribute('data-addon-section', k);
      const h = d.createElement('h2');
      h.className = 'shell-addon-section-h';
      // The heading is a disclosure button (folds the body away); the grip beside it moves the section among the panel's add-on sections.
      const tog = d.createElement('button');
      tog.type = 'button';
      tog.className = 'shell-addon-section-tog';
      const chev = d.createElement('i');
      chev.className = 'bi bi-chevron-down';
      chev.setAttribute('aria-hidden', 'true');
      const label = d.createElement('span');
      label.textContent = name;
      tog.append(chev, label);
      const grip = d.createElement('button');
      grip.type = 'button';
      grip.className = 'shell-addon-section-grip';
      const gi = d.createElement('i');
      gi.className = 'bi bi-grip-vertical';
      gi.setAttribute('aria-hidden', 'true');
      grip.append(gi);
      // ABI 1 plugins get the same settings gear in the panel header as in Settings › Add-ons.
      if (addon.manifest && addon.manifest.plugin) {
        const gear = d.createElement('button');
        gear.type = 'button';
        gear.className = 'shell-addon-section-gear';
        gear.setAttribute('data-addon-settings-open', addon.id);
        gear.title = 'Settings';
        gear.setAttribute('aria-label', name + ' — Settings');
        gear.setAttribute('style', gearInlineStyle());
        const gicon = d.createElement('i');
        gicon.className = 'bi bi-gear';
        gicon.setAttribute('aria-hidden', 'true');
        gear.append(gicon);
        gear.addEventListener('click', (ev) => { ev.stopPropagation(); openAddonSettings(addon.id); });
        h.append(tog, gear, grip);
      } else h.append(tog, grip);
      const body = d.createElement('div');
      body.className = 'shell-addon-section-body';
      body.id = 'shell-addon-' + k.replace(/[^a-z0-9-]/g, '-');
      tog.setAttribute('aria-controls', body.id);
      sec.append(h, body);
      const app = base.app && base.app.slug;
      const setOpen = (open, save) => {
        sec.classList.toggle('is-collapsed', !open);
        body.hidden = !open;
        tog.setAttribute('aria-expanded', String(open));
        tog.title = T(open ? 'shell.addons.sec.collapse' : 'shell.addons.sec.expand', { name });
        if (save) sectionPrefs.setCollapsed(app, k, !open);
      };
      setOpen(!sectionPrefs.collapsed(app, k), false);
      // Owner 2026-11-22 (PRO-cad2): when the shell's fold owns this header (data-af on the h2, lock + caret on the right) it is the one fold; this
      // button then only passes the click on to it (two folds on one header undid each other, and the add-on's own hidden body could stay shut).
      tog.addEventListener('click', (ev) => { if (h.hasAttribute('data-af')) { if (body.hidden) setOpen(true, false); return; } setOpen(body.hidden, true); });
      sectionPlace(p, sec, app);
      wireGrip(p, sec, grip, name, app);
      if (typeof render === 'function') { try { render(body); } catch (err) { sec.remove(); refreshGrips(p); throw err; } }
      track(() => { sec.remove(); refreshGrips(p); });
      return body;
    },
    settingsSection({ id, title, render, reset, scope } = {}) {
      if (!SAFE_ID.test(String(id))) throw new Error('settingsSection: id');
      const dlg = document.querySelector('[data-app-settings]');
      if (!dlg) return null;
      // scope 'global' (0.8 REG.1, owner 2026-10-26): a setting that holds for every app (Settings › Global); else the app's own tab
      const general = dlg.querySelector('[data-settings-pane="general"]');
      const pane = (scope === 'global' && general) || dlg.querySelector('[data-settings-pane="app"]') || general;
      const fs = document.createElement('fieldset');
      fs.className = 'shell-set shell-addon-set';
      fs.setAttribute('data-addon-settings', key(id));
      const lg = document.createElement('legend');
      lg.textContent = String(title || addon.manifest.name);
      fs.append(lg);
      pane.append(fs);
      if (typeof render === 'function') { try { render(fs); } catch (err) { fs.remove(); throw err; } }
      const onReset = () => { try { reset && reset(); } catch (err) { base.log('reset failed', err); } };
      dlg.addEventListener('cc-settings-reset', onReset);
      track(() => { fs.remove(); dlg.removeEventListener('cc-settings-reset', onReset); });
      return fs;
    },
  };
  const exts = (list) => (Array.isArray(list) ? list : [list]).map((e) => '.' + String(e).replace(/^\./, '').toLowerCase()).filter((e) => /^\.[a-z0-9][a-z0-9_]{0,15}(\.[a-z0-9][a-z0-9_]{0,15})?$/.test(e));   // .kicad_sch and .circuit.json are extensions too (CL.12, 2026-11-28)
  const files = {
    /**
     * importer({ id, label, extensions, read(file, job), mime?, sniff?(bytes), kind? }) (1.8, 0.15 VX.7): `mime` = more types the file may declare
     * (['application/pdf']); `sniff(first 1024 bytes as a Uint8Array) → boolean` = the file is recognized by its content, whatever its name;
     * `kind` 'vector' | 'image' | 'drawing' says what comes out (the app words its messages and its choice by it). All optional.
     */
    importer({ id, label, extensions, read, mime, sniff, kind } = {}) {
      if (!SAFE_ID.test(String(id)) || typeof read !== 'function') throw new Error('importer: id and read()');
      const entry = { id: key(id), addon: addon.id, label: String(label || id), extensions: exts(extensions), read,
        mime: (Array.isArray(mime) ? mime : mime ? [mime] : []).map((m) => String(m).toLowerCase()).filter((m) => /^[a-z0-9.+-]+\/[a-z0-9.+*-]+$/.test(m)).slice(0, 20),
        sniff: typeof sniff === 'function' ? sniff : null,
        kind: ['vector', 'image', 'drawing'].includes(kind) ? kind : null };
      if (!entry.extensions.length && !entry.sniff) throw new Error('importer: extensions');
      registry.importers.set(entry.id, entry);
      registry.changed();
      track(() => { registry.importers.delete(entry.id); registry.changed(); });
      return entry;
    },
    /**
     * exporter({ id, label, extension | extensions, mime, write(doc, options, info), options?, scope? }) (1.8): `extensions` = several (the first is the
     * file's own); `options` = a short list of fields the app shows in its export dialog, { id, label, type: 'checkbox' | 'select' | 'number',
     * default?, choices?: [{ value, label }] (select), min?, max?, step? (number) }; their values come back as `options` ({ id: value });
     * `scope` 'drawing' (default) | 'selection' (the exporter can write the selection only: the app offers it, and `info.selection` is the
     * list of ids, or null for the whole drawing).
     */
    exporter({ id, label, extension, extensions, mime, write, options, scope } = {}) {
      if (!SAFE_ID.test(String(id)) || typeof write !== 'function') throw new Error('exporter: id and write()');
      const list = exts([...(extension ? [].concat(extension) : []), ...(extensions ? [].concat(extensions) : [])]);
      const entry = { id: key(id), addon: addon.id, label: String(label || id), extension: list[0] || '', extensions: list, mime: typeof mime === 'string' ? mime : 'application/octet-stream', write,
        options: cleanExportOptions(options), scope: scope === 'selection' ? 'selection' : 'drawing' };
      if (!entry.extension) throw new Error('exporter: extension');
      registry.exporters.set(entry.id, entry);
      registry.changed();
      track(() => { registry.exporters.delete(entry.id); registry.changed(); });
      return entry;
    },
  };
  // Add-on API 1.3 (0.8 P.4b, session problems-08): api.problems.source(def) puts an add-on's checks into the shell's Problems
  // (docs/0.8-PROBLEMS-SPEC.md § 2). The store (window.ccProblems, assets/js/app-problems.js) cleans everything the add-on hands it;
  // here the source id is made the add-on's own ("addon.<id>.<source>") and the source goes when the add-on is switched off.
  // A build without Problems (no manifest "problems": true, every frozen release) has no ccProblems: the call returns an inert handle.
  const problems = {
    source(def = {}) {
      if (!SAFE_ID.test(String(def.id))) throw new Error('problems.source: id');
      const id = ('addon.' + addon.id + '.' + def.id).slice(0, 60);
      let real = null, gone = false, pending = null;
      const open = () => {
        if (real || gone || !window.ccProblems) return;
        real = window.ccProblems.source({ ...def, id, kind: def.kind || 'check', label: def.label || addon.manifest.name,
          run: typeof def.run === 'function' ? (ctx) => def.run(ctx) : undefined,
          fix: typeof def.fix === 'function' ? (p, f) => def.fix(p, f) : undefined });
        if (pending) { const [list, opts] = pending; pending = null; real.set(list, opts); }
      };
      if (window.ccProblems) open(); else document.addEventListener('cc-problems-ready', () => { try { open(); } catch (err) { base.log('problems source failed', err); } }, { once: true });
      const handle = {
        id,
        // before the shell module is ready the latest full result is kept and pushed once it is
        set: (list, opts) => { if (real) return real.set(list, opts); pending = [list, opts]; return { added: [], removed: [], changed: [] }; },
        invalidate: (keys) => { if (real) real.invalidate(keys); },
        recheck: () => (real ? real.recheck() : Promise.resolve({ added: [], removed: [], changed: [] })),
        clear: () => { pending = null; if (real) real.clear(); },
        dispose: () => { gone = true; pending = null; if (real) { real.dispose(); real = null; } },
      };
      track(() => handle.dispose());
      return handle;
    },
    /** True when this page has the Problems panel (a dev build with "problems": true). */
    available: () => !!window.ccProblems,
  };
  // Add-on API 1.4 (0.8 REG.1 step 4, session regs_PART_3; rule 39: one shape for every app). The host APIs an add-on uses to see the app's
  // model and to say which rules are in force; each app attaches its end through the object window.ccAddons carries (hostApi below):
  //   api.ui.panelTab({ id, title, render(el) })   a tab in the app's right panel; an app without panel tabs gets a panel section instead
  //   api.rules.provide(provider) / .changed()     one add-on at a time says which rules are in force; the app asks window.ccAddons.rules()
  //   api.model.current() → { name } | null · .read(fn) → fn(reader)'s value · .onChange(fn) → off     the app's open document: what the
  //                                                reader is (a Doc, a Project, a frame model) is the app's to define, by app
  const hostState = (registry.host ||= { rules: null, rulesBy: null, rulesOn: new Set(), model: null, modelOn: new Set() });
  const fire = (set, ...a) => { for (const fn of [...set]) { try { fn(...a); } catch (err) { base.log('listener threw', err); } } };
  const rules = {
    provide(provider) {
      if (!provider || typeof provider !== 'object') throw new Error('rules.provide: (provider)');
      hostState.rules = provider; hostState.rulesBy = addon.id;
      fire(hostState.rulesOn, provider);
      track(() => { if (hostState.rulesBy === addon.id) { hostState.rules = null; hostState.rulesBy = null; fire(hostState.rulesOn, null); } });
    },
    changed() { fire(hostState.rulesOn, hostState.rules); },
  };
  // An app that starts before the add-on loader (the shell boots it after the page) leaves its end on window.ccAddonModel =
  // { current(), read(fn) } and fires 'cc-addon-model-changed' on window after each change; one that owns its loader uses hostApi().
  const mh = () => hostState.model || (typeof window !== 'undefined' && window.ccAddonModel) || null;
  const model = {
    current: () => { try { return mh()?.current?.() ?? null; } catch { return null; } },
    read(fn) {
      if (typeof fn !== 'function') throw new Error('model.read: (fn)');
      const h = mh();
      if (!h?.read) throw new Error('this app has no model host');
      return h.read(fn);
    },
    setTopography(points, file = '') {
      const h = mh();
      if (typeof h?.setTopography !== 'function') return { ok: false, error: 'this app cannot write topography' };
      return h.setTopography(points, file);
    },
    // ТЗ-004.02: read-only surface elevations, graphical footprint input, preview and one-Undo building placement.
    surfaceElevation(x, y, opts = {}) {
      const h = mh();
      return typeof h?.surfaceElevation === 'function' ? h.surfaceElevation(x, y, opts) : null;
    },
    pickFootprint(opts = {}) {
      const h = mh();
      return typeof h?.pickFootprint === 'function' ? h.pickFootprint(opts) : Promise.resolve(null);
    },
    listContours() {
      const h = mh();
      return typeof h?.listContours === 'function' ? h.listContours() : [];
    },
    readIfc(path) {
      const h = mh();
      if (typeof h?.readIfc !== 'function') return Promise.reject(new Error('this app cannot read IFC files'));
      return h.readIfc(path);
    },
    buildingSitePreview(spec) {
      const h = mh();
      return typeof h?.buildingSitePreview === 'function' ? h.buildingSitePreview(spec) : { ok: false, error: 'this app cannot preview building sites' };
    },
    setBuildingSite(spec, opts = {}) {
      const h = mh();
      return typeof h?.setBuildingSite === 'function' ? h.setBuildingSite(spec, opts) : Promise.resolve({ ok: false, error: 'this app cannot place building sites' });
    },
    onChange(fn) {
      if (typeof fn !== 'function') throw new Error('model.onChange: (fn)');
      hostState.modelOn.add(fn);
      const ev = (e) => { try { fn(e?.detail?.why || 'change'); } catch (err) { base.log('onChange threw', err); } };
      if (typeof window !== 'undefined') window.addEventListener('cc-addon-model-changed', ev);
      const off = () => { hostState.modelOn.delete(fn); if (typeof window !== 'undefined') window.removeEventListener('cc-addon-model-changed', ev); };
      track(off);
      return off;
    },
  };
  // Add-on API 1.4, 0.8 DC.117 (session cabinetcraft_hosts): what the app's model host can DO beyond reading, each only when the host says it can (the app puts the functions on the
  // same object as read()): model.capabilities() → ['read', 'bodies', 'rooms']; model.addBodies(group, bodies, { name, label, at }) → n · removeBodies(group, { label }) → boolean ·
  // bodies() → [{ group, name, count }] (display bodies in the app's own model, ONE undo step each, kept in the file; an add-on touches only its own groups: the owner is this add-on's id) ·
  // addBodies / removeBodies / rooms may return a Promise (an app that loads that code on first use): await them.
  // model.rooms() → [{ name, poly [[x, y]…] mm, holes, z mm, area mm2, doors [{ x, y, w }], windows [{ x, y, w, sill }] }] (the rooms the user can pick: ModelCraft's selected floor face).
  // bodies = [{ name, color '#rrggbb', prism: { pts: [[x, y]…] counter-clockwise, z0, z1 } | box: [x0, y0, z0, x1, y1, z1] | mesh: { positions, indices }, opacity?, in? (a name: bodies with
  // the same `in` become one sub-group) }] in millimetres, in the room's axes (x, y plan, z up). PartCraft's own api.model.addBodies (API 1.1) keeps its Y-up world axes.
  const need = (cap, fn) => { const h = mh(); if (!h || typeof h[fn] !== 'function') throw new Error('this app has no ' + cap + ' in its model host'); return h; };
  model.capabilities = () => { const h = mh(); return h ? ['read', ...(typeof h.addBodies === 'function' ? ['bodies'] : []), ...(typeof h.rooms === 'function' ? ['rooms'] : [])] : []; };
  model.addBodies = (group, bodies, opts = {}) => {
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(String(group))) throw new Error('model.addBodies: group id (lower case letters, digits, hyphens)');
    if (!Array.isArray(bodies)) throw new Error('model.addBodies: (group, bodies)');
    return need('bodies', 'addBodies').addBodies(addon.id, String(group), bodies, { ...opts, owner: addon.id, ownerName: addon.manifest.name });
  };
  model.removeBodies = (group, opts = {}) => need('bodies', 'removeBodies').removeBodies(addon.id, String(group), { ...opts, ownerName: addon.manifest.name });
  model.bodies = () => { const h = mh(); return h && typeof h.bodies === 'function' ? h.bodies(addon.id) : []; };
  // 0.12 DOME.13 (session hosts2): an addition inside 1.4's body host, like BimCraft's setVisible (an add-on asks typeof api.model.setVisible === 'function' first): hide or show this add-on's OWN groups
  // through the app's own hide: setVisible(ids, visible) → how many placements the ids name. An id is a group id given to addBodies, or 'group/Name' for the sub-group an `in: 'Name'` made. Not in apps whose host has no setVisible.
  { const setVisible = (ids, visible) => {
      const h = mh();
      if (!h || typeof h.setVisible !== 'function') throw new Error('this app has no setVisible in its model host');
      if (!(Array.isArray(ids) || typeof ids === 'string') || typeof visible !== 'boolean') throw new Error('model.setVisible: (ids, visible)');
      return h.setVisible(addon.id, ids, visible, { ownerName: addon.manifest.name });
    };
    Object.defineProperty(model, 'setVisible', { enumerable: true, get: () => (typeof mh()?.setVisible === 'function' ? setVisible : undefined) });   // present only where the app's model host can do it
  }
  model.rooms = () => { const h = mh(); return h && typeof h.rooms === 'function' ? h.rooms() : []; };
  // 1.7 (0.14 MW.507): one click on the model. Present only where the app's model host can ask for it (pickPoint({ prompt, signal }) → { point, normal } | null).
  { let life = null;
    const pickPoint = (opts = {}) => {
      if (!life) { life = new AbortController(); track(() => life.abort()); }
      return askPoint((o) => need('pickPoint', 'pickPoint').pickPoint(o), opts, life.signal);
    };
    Object.defineProperty(model, 'pickPoint', { enumerable: true, get: () => (typeof mh()?.pickPoint === 'function' ? pickPoint : undefined) });
  }
  if (!ui.panelTab) {
    ui.panelTab = ({ id, title, render } = {}) => ui.panelSection({ id, title, side: 'right', render: (body) => { if (typeof render === 'function') render(body); } });
  }
  // FX.647 (owner 2026-11-28: "a standard interface for any add-on that might take a moment to process something"):
  // api.ui.busy(title, async (job) => …, { delayMs = 300, stop = true }) → the work's own promise. The shell's busy card (app-busy.js,
  // this file's neighbour; the look of ModelCraft's 3D print check): turning ring, the title, job.stage(text), job.count(text),
  // job.progress(0..1 | null), time so far, Stop → job.signal / job.stopped (hand the signal to api.jobs.run). Every app, every build
  // that carries this addons.js; check `if (api.ui.busy)` to run in older ones.
  if (!ui.busy) {
    ui.busy = (title, work, opts = {}) => {
      if (typeof work !== 'function') return Promise.reject(new Error('busy: work must be a function'));
      const label = String(title || addon.manifest.name);
      return import('./app-busy.js').then((B) => B.busy({ ...(opts && typeof opts === 'object' ? opts : {}), title: label }, work));
    };
  }
  // Add-on API 1.5, 0.12 CL.9 (lab builds, which report 1.5): api.ui.palette({ id, title, icon: 'bi-…', render(el), side?: 'left' | 'right' }) → { el, show(), hide(), remove() }.
  // The add-on's own PALETTE. In a layout that has the layout engine's palettes (PRO-cad1 …) it is a real palette of the layout (app-workspace.js addonPalette, app-dock.js):
  // the same head, docked left or right, floated, closed, in a window of its own, its place kept per layout and per app. In every other layout (classic, toolbox, simple-*,
  // an app without the engine, a released build) it is a panel section, exactly what panelSection draws; the engine says which with onMode(on) whenever the layout changes.
  // The element `el` is made and rendered once and moves between the two. A page that does not report 1.5 has no api.ui.palette (add-ons that need it ask for api 1.5).
  const have = apiParts(base.version);
  if (!ui.palette && have && (have[0] > 1 || (have[0] === 1 && have[1] >= 5))) {
    ui.palette = ({ id, title, icon, render, side } = {}) => {
      if (!SAFE_ID.test(String(id))) throw new Error('palette: id');
      const name = String(title || addon.manifest.name);
      const el = document.createElement('div');
      el.className = 'shell-addon-palette';
      el.setAttribute('data-addon-palette', key(id));
      let gone = false, held = null;   // held: the panel section drawn while the layout has no palettes
      const section = () => (held ? held.closest('.shell-addon-section') : null);
      const dropSection = () => { const sec = section(); const p = sec && sec.parentElement; held = null; if (sec) { sec.setAttribute('data-addon-gone', ''); sec.remove(); if (p) refreshGrips(p); } };   // data-addon-gone: the layout engine's homes stack must not put it back (app-workspace.js restoreAll)
      const onMode = (on) => { 
        if (gone) return;
        if (on) { dropSection(); return; }
        if (held && held.isConnected) return;
        held = null;
        try { held = ui.panelSection({ id, title: name, side, render: (body) => { body.append(el); } }) || null; } catch (err) { base.log('palette fallback failed', err); }
      };
      if (typeof render === 'function') render(el);
      let eng = null;
      try { const E = window.ccWorkspaceEngine; eng = E && E.addonPalette ? E.addonPalette.add({ addon: addon.id, id: String(id), title: name, icon: String(icon || ''), side: side === 'left' ? 'left' : 'right', el, onMode }) : null; } catch (err) { base.log('palette failed', err); }
      if (!eng) onMode(false);   // a build or layout engine without palettes: a panel section for good
      const handle = {
        el,
        show() {
          if (eng && eng.show()) return true;
          const sec = section(); if (!sec) return false;
          sec.hidden = false; const tog = sec.querySelector('.shell-addon-section-tog');
          if (tog && tog.getAttribute('aria-expanded') === 'false') tog.click();
          sec.scrollIntoView({ block: 'nearest' }); return true;
        },
        hide() { if (eng && eng.hide()) return; const sec = section(); if (sec) sec.hidden = true; },
        remove() { if (gone) return; gone = true; if (eng) eng.remove(); dropSection(); },
      };
      track(() => handle.remove());
      return handle;
    };
  }
  // Add-on API 1.4, 0.8 RE.7: a render engine. Needs the manifest permission "engine.run"; the script a `run` engine names is read from the add-on's own
  // package (installed files, else its own folder), never from anywhere else. Only apps with render/ (ModelCraft, BimCraft) have the registry.
  const bytesOf = async (path) => {
    const f = addon.files && addon.files[path];
    if (f) return f instanceof Uint8Array ? f : new Uint8Array(typeof f === 'string' ? new TextEncoder().encode(f) : await new Blob([f]).arrayBuffer());
    const r = await fetch(base.url(path));
    if (!r.ok) throw new Error('renderEngines: ' + path);
    return new Uint8Array(await r.arrayBuffer());
  };
  const placeNow = () => (typeof window !== 'undefined' && window.cadcraftDesktop ? 'studio' : 'web');
  const renderEngines = {
    async register(def) {
      if (!(addon.manifest.permissions || []).includes('engine.run')) throw new Error('renderEngines.register: needs the engine.run permission');
      const [E, A] = await Promise.all([import('./render/engines.js'), import('./render/engine-addon.js')]);
      const reg = E.sharedRegistry(placeNow());
      const files = {};
      if (def && def.run && typeof def.run.script === 'string') files[def.run.script] = await bytesOf(def.run.script);
      const r = A.registerAddonEngine(reg, { id: addon.id, name: addon.manifest.name, version: addon.manifest.version, files }, def);
      if (r && r.ok !== false) track(() => A.removeAddonEngines(reg, addon.id));
      return r;
    },
    async remove(id) {
      const E = await import('./render/engines.js');
      const reg = E.sharedRegistry(placeNow());
      const e = reg.get(String(id));
      return e && e.source === 'addon' && e.addon === addon.id ? (reg.unregister(e.id), true) : false;
    },
  };
  // MW.599 (add-on API 1.6): api.tools only where the host page registered a tool hub for this app (window.ccAddonTools, see the constructor)
  const toolHost = typeof window !== 'undefined' ? window.ccAddonTools : null;
  const tools = toolHost && toolHost.app === base.app?.slug ? { tools: toolHost.api(addon.id, track) } : {};
  // VX.3: api.workspace only where the page has the layout engine (app-shell.inc prints #cc-workspace for it)
  const wsOn = typeof document !== 'undefined' && typeof document.getElementById === 'function' && !!document.getElementById('cc-workspace');
  const workspace = wsOn ? { workspace: workspaceApi(base, addon, host) } : {};
  return { ...base, ui, files, problems, rules, model, renderEngines, icons: setIcons(), ...tools, ...workspace };
}

/**
 * What an app attaches to its window.ccAddons so the host APIs above reach its model (add-on API 1.4). `registry` is the one the app
 * made for its loader; the shell's boot (app-addons.js) and CadCraft's own loader spread this into the object they publish.
 *   rules() → the provider the active add-on gave, or null · onRules(fn) → off
 *   setModelHost({ current() → { name } | null, read(fn) → fn(reader), addBodies?, removeBodies?, bodies?, rooms? }) · modelChanged(why)  the app tells its add-ons the document changed
 */
export function hostApi(registry) {
  const st = (registry.host ||= { rules: null, rulesBy: null, rulesOn: new Set(), model: null, modelOn: new Set() });
  return {
    abi: (registry.pluginHost && registry.pluginHost.abi) || CIVIL_HOST_ABI,
    hostBinding: () => registry.pluginHost && registry.pluginHost.binding,
    setPluginHost: (h) => { registry.pluginHost = h; },
    rules: () => st.rules,
    onRules: (fn) => { st.rulesOn.add(fn); return () => st.rulesOn.delete(fn); },
    setModelHost: (h) => { st.model = h && typeof h === 'object' ? h : null; for (const fn of [...st.modelOn]) { try { fn('host'); } catch { /* add-on */ } } },
    modelChanged: (why) => { for (const fn of [...st.modelOn]) { try { fn(why); } catch { /* add-on */ } } },
  };
}


export default AddonLoader;
