/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: tool definitions, diagnostics and audit entries are read by assistants (MCP), not shown on the page. */
/**
 * registry.js — plugin registry, safe read-only filesystem access and script discovery (ТЗ-007 FR-1, FR-2, §5).
 *
 * Pure module: Node fs/path/crypto or the desktop bridge are injected, so the same code runs in
 * CivilCraft's window, in headless Studio and in Node tests. No DOM, no plugin code execution here.
 *
 *   const hub = await createRegistry({ fs, path, home, pluginRoots, hostVersion, sha256 });
 *   await hub.refresh();
 *   hub.plugins();                     // [{ id, name, version, origin, path, enabled, scriptsCount, reportsDir, hostVersion }]
 *   hub.describe('civilcraft-scripts');// full manifest + effective policies + status
 *   await hub.scripts('civilcraft-scripts', opts);
 *   await hub.tree('civilcraft-scripts', opts);
 *   await hub.resolve(plugin, path);   // { abs, rel, full, size, mtimeMs, type } or throws GuardError
 */
import { lsGet, lsSet } from './storage.js';

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_LIST_FILES = 10000;
export const SCRIPT_EXTS = ['.py', '.js', '.mjs', '.cjs', '.lua', '.scr', '.lisp', '.lsp', '.craft'];
export const DEFAULT_DENY = Object.freeze([
  'update-key.pem', '*.pem', '*.key', '*.p12', '*.pfx', '*.asc', '*.gpg', '*.jks',
  '.env', '.env.*', 'billing-secrets.sh', '*billing-secrets*', '*billing*', '*secret*',
  '*token*', '*license-key*', 'backups/*', '**/backups/**', '.git/*', '**/.git/**',
  'node_modules/*', '**/node_modules/**',
]);

export class GuardError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

export const guardFail = (code, message) => { throw new GuardError(code, message); };

/** Match a POSIX relative path against a manifest glob (* within a segment, ** across segments). */
export function matchGlob(rel, pattern) {
  const p = String(pattern || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!p) return false;
  const parts = String(rel).replace(/\\/g, '/').split('/');
  const pats = p.split('/');
  const match = (pi, si) => {
    if (pi === pats.length) return si === parts.length;
    const seg = pats[pi];
    if (seg === '**') return match(pi + 1, si) || (si < parts.length && match(pi, si + 1));
    if (si >= parts.length) return false;
    const re = new RegExp('^' + seg.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$', 'i');
    return re.test(parts[si]) && match(pi + 1, si + 1);
  };
  return match(0, 0);
}

export const isDenied = (rel, deny = DEFAULT_DENY) => {
  const list = Array.isArray(deny) && deny.length ? [...DEFAULT_DENY, ...deny] : DEFAULT_DENY;
  return list.some((p) => matchGlob(rel, p));
};

/** Dirent methods (Node fs) and bridge plain objects ({ name, dir }) have different shapes. */
export const isDirEntry = (e) => typeof e === 'string' ? true
  : !!(e && (typeof e.isDirectory === 'function' ? e.isDirectory() : (e.isDirectory || e.dir)));
export const isSymEntry = (e) => !!(e && typeof e === 'object'
  && (typeof e.isSymbolicLink === 'function' ? e.isSymbolicLink() : e.isSymbolicLink));

export const textOf = (v) => {
  if (typeof v === 'string') return v;
  if (v instanceof Uint8Array) return new TextDecoder('utf-8', { fatal: false }).decode(v);
  if (v instanceof ArrayBuffer) return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(v));
  return '';
};

/** Portable sha256: injected node:crypto hash, else WebCrypto, else null (callers degrade gracefully). */
export async function digestBytes(bytes, sha256Fn) {
  if (typeof sha256Fn === 'function') return await sha256Fn(bytes);
  const g = globalThis;
  const sub = g.crypto && g.crypto.subtle;
  if (sub && typeof sub.digest === 'function') {
    const buf = bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(String(bytes));
    const out = await sub.digest('SHA-256', buf);
    return [...new Uint8Array(out)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return null;
}

/** Parse `export const SCRIPT_CATALOG = [...]` from an embedded ABI 1 plugin package. */
export function extractScriptCatalog(text) {
  const m = /(?:export\s+)?const\s+SCRIPT_CATALOG\s*=\s*(\[)/.exec(String(text || ''));
  if (!m) return null;
  let depth = 0, inStr = false, quote = '', escaped = false;
  const start = m.index + m[0].length - 1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === quote) inStr = false;
      continue;
    }
    if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; } } }
  }
  return null;
}

/** Build a JSON Schema from the plugin catalog's `fields` descriptors. */
export function schemaFromFields(fields) {
  const props = {}, required = [];
  for (const f of Array.isArray(fields) ? fields : []) {
    if (!f || !f.name) continue;
    const opts = f.type === 'select' && Array.isArray(f.options) ? f.options.map((o) => (o && typeof o === 'object' ? o.value : o)) : null;
    const type = f.type === 'bool' ? 'boolean'
      : opts ? (opts.every((v) => typeof v === 'number') ? 'number' : 'string')
        : f.type === 'number' ? 'number' : 'string';
    const prop = { type, title: String(f.label || f.name) };
    if (f.default !== undefined) prop.default = f.default;
    if (opts) prop.enum = opts;
    if (f.placeholder) prop.description = String(f.placeholder);
    if (f.required) required.push(f.name);
    props[f.name] = prop;
  }
  return { type: 'object', properties: props, ...(required.length ? { required } : {}) };
}

/** Minimal adapter over the desktop bridge (cadcraftDesktop) when Node fs is not injected. */
export function bridgeFs(bridge) {
  if (!bridge || typeof bridge.readFile !== 'function') return null;
  const enc = (s) => new TextEncoder().encode(String(s || ''));
  const normalized = async (path, p) => p.resolve(String(path || ''));
  return {
    async readFile(file) {
      const b = await bridge.readFile(String(file));
      return typeof b === 'string' ? enc(b) : b;
    },
    async stat(file) {
      if (typeof bridge.stat === 'function') {
        const s = await bridge.stat(String(file));
        if (!s) return null;
        return { size: Number(s.size || 0), mtimeMs: Number(s.mtimeMs || s.mtime || 0) };
      }
      const b = await bridge.readFile(String(file));
      const size = typeof b === 'string' ? enc(b).byteLength : b && b.byteLength ? b.byteLength : 0;
      return { size, mtimeMs: 0 };
    },
    async lstat(file) { return this.stat(file); },
    async readdir(dir) {
      if (typeof bridge.listDir !== 'function') return [];
      const rows = await bridge.listDir(String(dir));
      return (rows || []).map((r) => typeof r === 'string' ? { name: r, isDir: false, isFile: true }
        : { name: String(r.name || ''), isDir: !!r.dir, isFile: !r.dir });
    },
    async realpath(file) { return normalized(file, bridge.__path || { resolve: (x) => String(x) }); },
  };
}

const defaultPath = {
  sep: '/',
  isAbsolute: (s) => s.startsWith('/') || /^[a-z]:[/\\]/i.test(s),
  join: (...a) => a.filter(Boolean).join('/').replace(/\/{2,}/g, '/'),
  resolve: (...a) => {
    const last = a[a.length - 1] || '';
    return defaultPath.isAbsolute(last) ? last.replace(/\\/g, '/') : '/' + String(last).replace(/\\/g, '/');
  },
  relative: (a, b) => String(b).replace(/\\/g, '/').replace(String(a).replace(/\\/g, '/'), '').replace(/^\/+/, ''),
  basename: (s) => String(s).replace(/\\/g, '/').split('/').pop() || '',
  dirname: (s) => String(s).replace(/\\/g, '/').replace(/\/[^/]*$/, '') || '/',
  extname: (s) => { const b = defaultPath.basename(s); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
  normalize: (s) => String(s).replace(/\\/g, '/'),
};

/** Normalize a plugin-relative or absolute-inside-root path; rejects traversal, NUL, Windows drives. */
export function cleanRelative(input) {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) guardFail('bad_path', 'A file path is required.');
  let s = input.trim().replace(/\\/g, '/');
  if (/^[a-z]:/i.test(s)) guardFail('outside', 'Absolute paths outside the plugin root are not allowed.');
  if (s.startsWith('/')) guardFail('outside', 'Absolute paths are only accepted inside the registered plugin root.');
  const parts = [];
  for (const seg of s.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') guardFail('outside', 'Path escapes the plugin root (".." is not allowed).');
    parts.push(seg);
  }
  if (!parts.length) guardFail('bad_path', 'A file path inside the plugin root is required.');
  return parts.join('/');
}

const languageOf = (ext) => ({
  '.py': 'python', '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
  '.lua': 'lua', '.scr': 'autolisp', '.lisp': 'autolisp', '.lsp': 'autolisp', '.craft': 'craftscript',
}[String(ext || '').toLowerCase()] || String(ext || '').replace(/^\./, '') || 'unknown');

const inside = (p, root, full) => {
  const rel = p.relative(root, full);
  return !!rel && rel !== '..' && !rel.startsWith('..' + p.sep) && !p.isAbsolute(rel);
};

/** File paths from the desktop host's recent-files store (IndexedDB "cadcraft-host", same schema as host.js). */
function recentPaths() {
  if (typeof indexedDB === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const done = (v) => { try { resolve(v); } catch { /* settled */ } };
    try {
      const req = indexedDB.open('cadcraft-host', 1);
      req.onupgradeneeded = () => {
        try { const s = req.result.createObjectStore('recent', { keyPath: 'id' }); s.createIndex('app', 'app'); } catch { /* exists */ }
      };
      req.onerror = () => done([]);
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('recent')) { try { db.close(); } catch { /* closed */ } return done([]); }
          const r = db.transaction('recent', 'readonly').objectStore('recent').getAll();
          r.onsuccess = () => { try { db.close(); } catch { /* closed */ } done((r.result || []).map((e) => e && e.path).filter(Boolean)); };
          r.onerror = () => { try { db.close(); } catch { /* closed */ } done([]); };
        } catch { done([]); }
      };
    } catch { done([]); }
  });
}

/** Create the registry. `opts.fs`/`opts.path` are injected; otherwise the desktop bridge is used. */
export function createRegistry(opts = {}) {
  const g = globalThis;
  const bridge = opts.bridge || (typeof window !== 'undefined' ? window.cadcraftDesktop : null) || g.cadcraftDesktop || null;
  const fs = opts.fs || bridgeFs(bridge) || null;
  const path = opts.path || (bridge && bridge.__path) || defaultPath;
  const sha256Fn = opts.sha256 || null;
  const hostVersion = opts.hostVersion || '0.16.0';
  const envHome = () => (typeof process !== 'undefined' && process && process.env ? process.env.HOME : '') || '';
  let homeCache = typeof opts.home === 'function' ? opts.home() : opts.home || '';
  const home = () => String(homeCache
    || (bridge && (bridge.homeDir && typeof bridge.homeDir === 'function' ? bridge.homeDir() : (bridge.env && bridge.env.HOME)))
    || (typeof window !== 'undefined' && window.__ccHome)
    || envHome()).replace(/[\\/]+$/, '');
  const isFakeHome = (h) => !h || /(^|[\\/])~([\\/]|$)/.test(String(h));
  const stripDocs = (s) => String(s || '').replace(/[\\/](Documents|\u0414\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u044b)([\\/]civilcraft-scripts-report)?$/i, '').replace(/[\\/]+$/, '');
  const deriveHome = (v) => {
    if (typeof v !== 'string') return '';
    const m = v.match(/\/home\/[A-Za-z0-9._-]+/);
    return m ? m[0] : '';
  };
  /** Does the bridge let this home list the addons folder? (The desktop shell may expose only a literal `/home/~` alias.) */
  const homeWorks = async (h) => {
    if (!bridge) return true;
    if (typeof bridge.listDir === 'function') {
      try { const r = await bridge.listDir(h + '/.config/civilcraft/addons'); return Array.isArray(r); } catch { return false; }
    }
    return true;
  };
  /** Bridge home getters can be async in the desktop shell; resolve once before scanning plugin roots. */
  const ensureHome = async () => {
    if (homeCache && !isFakeHome(homeCache)) return homeCache;
    const saved = homeCache;
    const cleanCandidates = [];
    const getters = [];
    if (bridge && typeof bridge.homeDir === 'function') getters.push(() => bridge.homeDir());
    if (bridge && typeof bridge.documentsDir === 'function') getters.push(async () => stripDocs(await bridge.documentsDir()));
    if (bridge && typeof bridge.info === 'function') getters.push(async () => {
      const i = await bridge.info();
      if (!i || typeof i !== 'object') return '';
      const direct = i.home || i.homeDir || i.userHome || i.homePath || stripDocs(i.documents);
      if (typeof direct === 'string' && direct.trim()) return direct;
      for (const v of Object.values(i)) { const h = deriveHome(v); if (h) return h; }
      return '';
    });
    if (typeof window !== 'undefined' && window.__ccShellFlags) {
      const f = window.__ccShellFlags;
      getters.push(async () => deriveHome(JSON.stringify(f)));
    }
    if (bridge && typeof bridge.launchFiles === 'function') getters.push(async () => {
      const files = await bridge.launchFiles();
      for (const f of Array.isArray(files) ? files : []) { const h = deriveHome(String(f)); if (h) return h; }
      return '';
    });
    // The desktop bridge has no homeDir/env in this build: read the shell's own HOME from the process environment.
    if (bridge && typeof bridge.readFile === 'function') getters.push(async () => {
      const read = async (p) => { try { const b = await bridge.readFile(p); return textOf(b); } catch { return ''; } };
      const env = await read('/proc/self/environ');
      const m = env.match(/(?:^|\0)HOME=([^\0]+)/);
      if (m && m[1].startsWith('/') && !isFakeHome(m[1])) return m[1];
      return '';
    });
    // Find the user whose plugin root is installed.
    if (bridge && typeof bridge.listDir === 'function') getters.push(async () => {
      const entries = await bridge.listDir('/home');
      for (const e of (entries || [])) {
        const name = typeof e === 'string' ? e : String(e && (e.name || e.path) || '').replace(/^.*[\\/]/, '');
        if (!name || name.startsWith('.')) continue;
        const h = '/home/' + name;
        const marker = h + '/.config/civilcraft/addons/civilcraft-scripts/plugin.json';
        try { if (typeof bridge.stat === 'function' && await bridge.stat(marker)) return h; } catch { /* try readFile */ }
        try { if (typeof bridge.readFile === 'function' && await bridge.readFile(marker)) return h; } catch { /* not this user */ }
      }
      return '';
    });
    if (typeof indexedDB !== 'undefined') getters.push(async () => {
      const paths = await recentPaths();
      for (const p of paths) { const h = deriveHome(String(p)); if (h) return h; }
      return '';
    });
    if (typeof localStorage !== 'undefined') getters.push(async () => {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i), v = k ? localStorage.getItem(k) : '';
          const h = deriveHome(String(v || ''));
          if (h) return h;
        }
      } catch { /* blocked */ }
      return '';
    });
    for (const get of getters) {
      try {
        const h = await get();
        if (typeof h !== 'string' || !h.trim()) continue;
        const clean = h.trim().replace(/[\\/]+$/, '');
        if (isFakeHome(clean)) continue;
        if (!cleanCandidates.includes(clean)) cleanCandidates.push(clean);
        if (await homeWorks(clean)) { homeCache = clean; return homeCache; }
      } catch { /* bridge member missing or refused */ }
    }
    if (saved && !(await homeWorks(cleanCandidates[0] || ''))) { homeCache = saved; return homeCache; }
    if (cleanCandidates.length && await homeWorks(cleanCandidates[0])) { homeCache = cleanCandidates[0]; return homeCache; }
    if (saved) { homeCache = saved; return homeCache; }
    homeCache = home() || cleanCandidates[0] || '';
    return homeCache;
  };
  const expand = (s) => {
    const str = String(s || '').trim().replace(/\\/g, '/');
    if (/^~(\/|$)/.test(str) || /\/~(\/|$)/.test(str)) {
      const h = home();
      if (!h) return '';
      const rest = str.replace(/^(?:.*\/)?~(?=\/|$)/, '');
      return (h + rest).replace(/\/{2,}/g, '/');
    }
    return str;
  };
  const cfgRoots = () => (Array.isArray(opts.pluginRoots) ? opts.pluginRoots : []).map(expand).filter(Boolean);
  const extraRoots = () => {
    const ptr = (bridge && bridge.localAddonsDir) || (typeof window !== 'undefined' && window.ccLocalAddonsDir) || lsGet('cc.addons.dir') || '';
    const m = String(ptr).match(/^(.+?)[\\/](?:\.config[\\/])?civilcraft[\\/]addons$/i);
    return m ? [m[1]] : [];
  };
  const defaultRoots = () => {
    const h = home();
    const list = h ? [path.join(h, '.config', 'civilcraft', 'addons')] : [];
    const flags = typeof window !== 'undefined' && window.__ccShellFlags;
    if (flags && Array.isArray(flags.roots)) for (const r of flags.roots) list.push(expand(r));
    return [...list, ...extraRoots(), ...cfgRoots()];
  };
  const readText = async (abs) => {
    if (!fs || typeof fs.readFile !== 'function') return null;
    try { return textOf(await fs.readFile(abs)); } catch { return null; }
  };
  const readJson = async (abs) => {
    try { const s = await readText(abs); return s ? JSON.parse(s) : null; } catch { return null; }
  };
  const lstatOf = async (abs) => {
    try { return fs && typeof fs.lstat === 'function' ? await fs.lstat(abs) : fs && typeof fs.stat === 'function' ? await fs.stat(abs) : null; }
    catch { return null; }
  };

  let cache = null, cacheAt = 0;
  const ttl = Number.isFinite(opts.ttlMs) ? opts.ttlMs : 2000;
  const runHistory = [];        // [{ runId, plugin, script, at, status, durationMs, reportPath, sha256, pluginVersion, hostVersion }]
  const checkHistory = [];      // [{ at, plugin, script, status, checks, deviation, reason, version, hostVersion, sha256 }]
  const audit = [];             // [{ time, tool, plugin, script, status, version, hostVersion, sha256 }]
  const state = { origins: {}, enabled: {}, runHistory, checkHistory, audit };

  const noteAudit = (e) => {
    audit.push({ time: new Date().toISOString(), hostVersion, ...e });
    if (audit.length > 2000) audit.shift();
  };
  const noteRun = (e) => {
    runHistory.push({ at: new Date().toISOString(), hostVersion, ...e });
    if (runHistory.length > 500) runHistory.shift();
  };
  const noteCheck = (e) => {
    checkHistory.push({ at: new Date().toISOString(), hostVersion, ...e });
    if (checkHistory.length > 500) checkHistory.shift();
  };

  /** Update origin: manifest update.url, else <home>/.config/civilcraft-scripts-plugin/origin.json (never a secret). */
  const originOf = async (id, manifest) => {
    const url = manifest && manifest.update && typeof manifest.update.url === 'string' ? manifest.update.url : '';
    if (url) { try { return new URL(url).origin; } catch { /* not a URL */ } }
    const h = home();
    if (!h) return null;
    const j = await readJson(path.join(h, '.config', 'civilcraft-scripts-plugin', 'origin.json'));
    return j && typeof j.origin === 'string' ? j.origin : null;
  };

  /** Walk one candidate plugin root one level deep: <root>/<dir>/plugin.json. */
  const scanRoot = async (root) => {
    const out = [];
    if (!fs || typeof fs.readdir !== 'function') return out;
    let entries;
    try { entries = await fs.readdir(root, { withFileTypes: true }); } catch { return out; }
    for (const e of (entries || []).slice(0, MAX_LIST_FILES)) {
      const name = typeof e === 'string' ? e : String(e.name || '');
      if (!name || name.startsWith('.') || /backup/i.test(name)) continue;
      const isDir = isDirEntry(e), isSym = isSymEntry(e);
      if (!isDir || isSym) continue;
      const dir = path.join(root, name);
      const mf = await readJson(path.join(dir, 'plugin.json'));
      const addon = mf ? null : await readJson(path.join(dir, 'addon.json'));
      if (!mf && !addon) continue;
      const manifest = mf || {
        id: addon.id || name, name: addon.name || name, version: addon.version || '0.0.0',
        abi: addon.abi || 1, module: addon.module || 'plugin.mjs', permissions: addon.permissions || [],
      };
      const id = String(manifest.id || name);
      out.push({ id, root: dir, manifest, warnings: mf ? [] : ['plugin.json is missing; degraded to addon.json'] });
    }
    return out;
  };

  const loadAll = async () => {
    await ensureHome();
    const found = new Map();
    for (const root of defaultRoots()) {
      for (const item of await scanRoot(root)) if (!found.has(item.id)) found.set(item.id, item);
    }
    // Add-ons registered by AddonLoader in a running window (kept even when their files live elsewhere).
    const loader = opts.loader || (typeof window !== 'undefined' ? window.ccAddons?.loader : null);
    if (loader && typeof loader.list === 'function') {
      try {
        for (const row of loader.list() || []) {
          const id = String(row && row.id || '');
          if (!id || found.has(id)) continue;
          const dir = row.dir || row.path || null;
          if (!dir) continue;
          const mf = await readJson(path.join(dir, 'plugin.json')) || row.manifest || { id, version: row.version || '0.0.0' };
          found.set(id, { id, root: dir, manifest: mf, warnings: ['loaded from AddonLoader'], enabled: row.state === 'on' });
        }
      } catch { /* loader unavailable */ }
    }
    const plugins = new Map();
    for (const [id, item] of found) {
      const m = item.manifest || {};
      const enabled = item.enabled !== undefined ? !!item.enabled : state.enabled[id] !== undefined ? !!state.enabled[id] : m.enabled !== false;
      const reportsDir = expand(m.reportsDir || (id === 'civilcraft-scripts' ? path.join(home(), 'Documents', 'civilcraft-scripts-report') : path.join(item.root, 'reports')));
      const origin = m.origin || (id === 'civilcraft-scripts' ? await originOf(id, m) : null);
      const denyRead = Array.isArray(m.denyRead) ? m.denyRead : DEFAULT_DENY.slice();
      const allowedReadRoots = Array.isArray(m.allowedReadRoots) ? m.allowedReadRoots.map(expand) : [item.root];
      const entry = {
        ...item, id, enabled, reportsDir, origin, denyRead, allowedReadRoots,
        name: String(m.name || id), version: String(m.version || '0.0.0'), manifest: m,
      };
      plugins.set(id, entry);
    }
    cache = plugins;
    cacheAt = Date.now();
    return plugins;
  };

  const all = async (force = false) => {
    if (!force && cache && Date.now() - cacheAt < ttl) return cache;
    return await loadAll();
  };
  const get = async (id, force = false) => {
    const map = await all(force);
    const p = map.get(String(id || ''));
    if (!p) guardFail('not_found', 'No plugin "' + String(id || '') + '" is installed. Call plugins_list to see the installed plugins.');
    return p;
  };

  /** Resolve a path relative to the plugin root, enforcing denyRead, symlinks, file size and realpath. */
  const resolve = async (pluginId, input, { allowDir = false } = {}) => {
    const p = await get(pluginId);
    const raw = String(input || '').trim().replace(/\\/g, '/');
    let rel;
    if (path.isAbsolute(raw)) {
      const absIn = path.normalize(raw);
      if (!inside(path, p.root, absIn)) guardFail('outside', 'Absolute path is outside the registered plugin root.');
      rel = cleanRelative(path.relative(p.root, absIn));
    } else rel = cleanRelative(raw);
    if (isDenied(rel, p.denyRead)) guardFail('denied', 'Reading "' + rel + '" is forbidden by the plugin access policy (denyRead).');
    const abs = path.join(p.root, rel);
    if (!inside(path, p.root, abs)) guardFail('outside', 'Path resolves outside the plugin root.');
    const st = await lstatOf(abs);
    if (!st) guardFail('missing', 'No such file in plugin "' + p.id + '": ' + rel);
    if (st.isSymbolicLink && st.isSymbolicLink()) guardFail('symlink', 'Symlinks are not allowed: ' + rel);
    if (!allowDir && !(st.isFile !== undefined ? st.isFile() : true)) guardFail('not_file', 'Not a regular file: ' + rel);
    if (typeof fs.realpath === 'function') {
      try {
        const real = await fs.realpath(abs);
        if (!inside(path, p.root, real)) guardFail('outside', 'The resolved path leaves the plugin root (symlink or mount).');
      } catch (e) { if (e instanceof GuardError) throw e; }
    }
    return { plugin: p, rel, abs, size: Number(st.size || 0), mtimeMs: Number(st.mtimeMs || st.mtime || 0), type: languageOf(path.extname(rel)) };
  };

  const shaOf = async (abs) => {
    if (!fs || typeof fs.readFile !== 'function') return null;
    try { return await digestBytes(await fs.readFile(abs), sha256Fn); } catch { return null; }
  };

  const listScripts = async (pluginId, f = {}) => {
    const p = await get(pluginId);
    const scripts = [];
    const seen = new Set();
    const add = async (entry) => {
      const rel = cleanRelative(entry.entry);
      const abs = path.join(p.root, rel);
      if (isDenied(rel, p.denyRead) || seen.has(rel)) return;
      const st = await lstatOf(abs);
      if (!st || (st.isSymbolicLink && st.isSymbolicLink())) return;
      const id = String(entry.id || path.basename(rel).replace(/\.[^.]+$/, ''));
      const schemaRel = entry.paramsSchema && !/^https?:/.test(entry.paramsSchema) ? cleanRelative(entry.paramsSchema) : null;
      const presetRel = entry.presets && !/^https?:/.test(entry.presets) ? cleanRelative(entry.presets) : null;
      const fixtureRel = entry.fixture ? cleanRelative(entry.fixture) : null;
      const stem = path.basename(rel).replace(/\.[^.]+$/, '');
      const hasSchema = !!(schemaRel && await readJson(path.join(p.root, schemaRel))) || !!(await readJson(path.join(p.root, 'schemas', stem + '.json')));
      const hasTests = !!(fixtureRel && (await lstatOf(path.join(p.root, fixtureRel)))) || !!(await lstatOf(path.join(p.root, 'tests', 'fixtures', id))) || !!(await lstatOf(path.join(p.root, 'tests', 'fixtures', stem)));
      const last = [...runHistory].reverse().find((r) => r.plugin === p.id && (r.script === id || r.script === rel));
      seen.add(rel);
      scripts.push({
        id, name: String(entry.name || stem), relativePath: rel,
        language: String(entry.language || languageOf(path.extname(rel))),
        entryPoint: rel, version: String(entry.version || p.version),
        hasSchema, hasTests,
        lastRunAt: last ? last.at : null, lastStatus: last ? last.status : null,
        sha256: await shaOf(abs),
        ...(entry.tags ? { tags: entry.tags } : {}),
        ...(entry.mutates !== undefined ? { mutates: !!entry.mutates } : {}),
        ...(entry.tolerance ? { tolerance: entry.tolerance } : {}),
        ...(entry.reports ? { reports: entry.reports } : {}),
        ...(entry.fixture ? { fixture: fixtureRel } : {}),
        ...(entry.paramsSchema ? { paramsSchema: schemaRel || entry.paramsSchema } : {}),
        ...(entry.presets ? { presets: presetRel || entry.presets } : {}),
      });
    };

    const declared = Array.isArray(p.manifest.scripts) ? p.manifest.scripts : [];
    for (const s of declared) if (s && s.entry) await add(s);

    // Degraded level 2: ABI 1 packages embed their script catalog in core-embedded.mjs / plugin.mjs.
    let embeddedFound = false;
    if (!declared.length) {
      for (const src of ['core-embedded.mjs', 'plugin.mjs', 'catalog.json']) {
        const text = await readText(path.join(p.root, src));
        if (!text) continue;
        let catalog = null;
        if (src.endsWith('.json')) { try { catalog = JSON.parse(text); } catch { /* not JSON */ } }
        else catalog = extractScriptCatalog(text);
        const list = Array.isArray(catalog) ? catalog : Array.isArray(catalog && catalog.scripts) ? catalog.scripts : null;
        if (!list || !list.length) continue;
        embeddedFound = true;
        const coreHash = await shaOf(path.join(p.root, src));
        for (const e of list) {
          const file = String((e && e.file) || '');
          const stem = path.basename(file).replace(/\.[^.]+$/, '');
          const id = stem || String((e && e.id) || '');
          if (!id || isDenied(file, p.denyRead) || seen.has(file)) continue;
          const fields = Array.isArray(e.fields) ? e.fields : [];
          const hasTests = !!(await lstatOf(path.join(p.root, 'tests', 'fixtures', id)));
          const last = [...runHistory].reverse().find((r) => r.plugin === p.id && r.script === id);
          seen.add(file);
          scripts.push({
            id, name: String(e.title || stem), relativePath: file,
            language: 'python', entryPoint: src, version: String(p.version),
            hasSchema: fields.length > 0, hasTests,
            lastRunAt: last ? last.at : null, lastStatus: last ? last.status : null,
            sha256: coreHash, embedded: true, ...(e.id ? { catalogId: String(e.id) } : {}),
            description: String(e.description || ''), schemaInline: schemaFromFields(fields),
            mutates: !/read-only/i.test(String(e.description || '')) && !/^01([^0-9]|$)/.test(id),
          });
        }
        break;
      }
    }

    // Level 3: discover additional script files by extension (complements the manifest).
    if (!embeddedFound) {
      const roots = Array.isArray(p.manifest.scriptDirs) ? p.manifest.scriptDirs : ['scripts', '.'];
    for (const r of roots.slice(0, 8)) {
      let entries;
      try { entries = await fs.readdir(path.join(p.root, r), { withFileTypes: true }); } catch { continue; }
      for (const e of (entries || []).slice(0, MAX_LIST_FILES)) {
        const name = typeof e === 'string' ? e : String(e.name || '');
        if (!name || isDirEntry(e) || isSymEntry(e)) continue;
        const ext = path.extname(name).toLowerCase();
        if (!SCRIPT_EXTS.includes(ext)) continue;
        const rel = r === '.' ? name : path.join(r, name);
        if (isDenied(rel, p.denyRead) || seen.has(rel)) continue;
        await add({ id: path.basename(name, ext), entry: rel, language: languageOf(ext) });
      }
    }
    }
    const folder = f.folder ? cleanRelative(f.folder).toLowerCase() : null;
    const extFilter = f.extension ? String(f.extension).toLowerCase().replace(/^\./, '') : null;
    const tag = f.tag ? String(f.tag).toLowerCase() : null;
    const limit = Math.min(MAX_LIST_FILES, Math.max(1, Number(f.limit) || 200));
    return scripts.filter((s) => (!folder || s.relativePath.toLowerCase().startsWith(folder + '/') || (folder === s.relativePath.toLowerCase()))
      && (!extFilter || path.extname(s.relativePath).toLowerCase() === '.' + extFilter)
      && (!tag || (Array.isArray(s.tags) && s.tags.some((x) => String(x).toLowerCase() === tag))))
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath)).slice(0, limit);
  };

  const tree = async (pluginId, { folder = '', maxDepth = 3 } = {}) => {
    const p = await get(pluginId);
    const depth = Math.min(6, Math.max(1, Number(maxDepth) || 3));
    const base = folder ? cleanRelative(folder) : '';
    const walk = async (rel, level) => {
      const abs = rel ? path.join(p.root, rel) : p.root;
      let entries;
      try { entries = await fs.readdir(abs, { withFileTypes: true }); } catch { return []; }
      const out = [];
      for (const e of (entries || []).slice(0, MAX_LIST_FILES)) {
        const name = typeof e === 'string' ? e : String(e.name || '');
        const child = rel ? rel + '/' + name : name;
        if (!name || name.startsWith('.') || /^backup/i.test(name) || isDenied(child, p.denyRead)) continue;
        const isDir = isDirEntry(e);
        if (isSymEntry(e)) continue;
        if (isDir) out.push({ name, type: 'dir', path: child, ...(level < depth ? { children: await walk(child, level + 1) } : {}) });
        else out.push({ name, type: 'file', path: child });
      }
      return out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    };
    return { plugin: p.id, root: p.root, folder: base || null, maxDepth: depth, entries: await walk(base, 1) };
  };

  return {
    fs, path, home, expand, hostVersion, state,
    get, all, refresh: () => loadAll(true), resolve, shaOf, listScripts, tree,
    noteAudit, noteRun, noteCheck,
    async plugins() {
      const map = await all();
      const out = [];
      for (const p of map.values()) {
        let count = 0;
        try { count = (await listScripts(p.id, { limit: MAX_LIST_FILES })).length; } catch { count = 0; }
        out.push({
          id: p.id, name: p.name, version: p.version, origin: p.origin || null,
          path: p.root, enabled: p.enabled, scriptsCount: count,
          reportsDir: p.reportsDir, hostVersion,
          ...(p.warnings && p.warnings.length ? { warnings: p.warnings } : {}),
        });
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    },
    async diagnostics() {
      const probes = {};
      try {
        if (typeof window !== 'undefined') {
          probes.lsAddonsDir = lsGet('cc.addons.dir');
          probes.lsReportsDir = lsGet('cc.reports.dir');
          probes.location = typeof location !== 'undefined' ? location.href.slice(0, 120) : null;
          probes.localAddonsDir = typeof window.ccLocalAddonsDir === 'string' ? window.ccLocalAddonsDir : null;
          try { probes.flags = JSON.stringify(window.__ccShellFlags || null).slice(0, 600); } catch { /* no flags */ }
        }
        if (bridge) {
          const allKeys = new Set();
          for (let o = bridge; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) allKeys.add(k);
          probes.allBridgeKeys = [...allKeys].filter((k) => !/pass|token|secret|key$/i.test(k)).slice(0, 120);
          for (const k of ['homeDir', 'documentsDir', 'localAddonsDir', 'env', 'home']) probes['typeof_' + k] = typeof bridge[k];
          try { probes.localAddonsValue = typeof bridge.localAddonsDir === 'string' ? bridge.localAddonsDir : null; } catch { /* getter */ }
          const marker = '/home/kat/.config/civilcraft/addons/civilcraft-scripts/plugin.json';
          try { probes.statPlugin = !!(await bridge.stat(marker)); } catch (e) { probes.statPluginErr = String(e && e.message || e).slice(0, 200); }
          try { const b = await bridge.readFile(marker); probes.readPlugin = b ? (b.byteLength || b.length || 1) : 0; } catch (e) { probes.readPluginErr = String(e && e.message || e).slice(0, 200); }
          try { const b = await bridge.readFile('~/.config/civilcraft/addons/civilcraft-scripts/plugin.json'); probes.readTilde = b ? (b.byteLength || b.length || 1) : 0; } catch (e) { probes.readTildeErr = String(e && e.message || e).slice(0, 200); }
          try { probes.statTilde = !!(await bridge.stat('~/.config/civilcraft/addons/civilcraft-scripts/plugin.json')); } catch (e) { probes.statTildeErr = String(e && e.message || e).slice(0, 200); }
          try { const r = await bridge.listDir('~/.config/civilcraft/addons/civilcraft-scripts'); probes.listTilde = (r || []).map((x) => x && x.name).slice(0, 12); } catch (e) { probes.listTildeErr = String(e && e.message || e).slice(0, 200); }
          try { const r = await bridge.listDir('/home/kat/.config/civilcraft/addons/civilcraft-scripts'); probes.listPlugin = (r || []).map((x) => x && x.name).slice(0, 12); } catch (e) { probes.listPluginErr = String(e && e.message || e).slice(0, 200); }
          try { const r = await bridge.listDir('/home/kat/Documents/civilcraft-scripts-report'); probes.listReports = (r || []).map((x) => x && x.name).slice(0, 12); } catch (e) { probes.listReportsErr = String(e && e.message || e).slice(0, 200); }
          try { probes.launchFiles = (await bridge.launchFiles() || []).slice(0, 3); } catch (e) { probes.launchErr = String(e && e.message || e).slice(0, 200); }
          try { probes.info = await bridge.info(); } catch { /* no info */ }
        }
        try { probes.recent = (await recentPaths()).slice(0, 5); } catch { /* no idb */ }
        try { probes.lsKeys = Object.keys(localStorage || {}).slice(0, 40); } catch { /* no storage */ }
      } catch (e) { probes.error = String(e && e.message || e); }
      return { home: home(), roots: defaultRoots(), bridgeKeys: bridge ? Object.keys(bridge) : [],
        flags: typeof window !== 'undefined' && window.__ccShellFlags ? Object.keys(window.__ccShellFlags) : [],
        infoKeys: bridge && typeof bridge.info === 'function' ? Object.keys((await bridge.info().catch(() => null)) || {}) : [], probes };
    },
    async describe(pluginId) {
      const p = await get(pluginId);
      const scripts = await listScripts(p.id, { limit: MAX_LIST_FILES });
      return {
        ...p.manifest, id: p.id, name: p.name, version: p.version,
        origin: p.origin || null, path: p.root, enabled: p.enabled,
        scriptsCount: scripts.length, scripts: scripts.map((s) => s.id),
        reportsDir: p.reportsDir, hostVersion,
        policies: {
          allowedReadRoots: p.allowedReadRoots, denyRead: p.denyRead,
          undoPolicy: p.manifest.undoPolicy || 'per-run',
          readOnlyPluginFiles: true,
        },
        updateStatus: p.origin ? { origin: p.origin, signature: 'verified-required' } : { origin: null },
        ...(p.warnings && p.warnings.length ? { warnings: p.warnings } : {}),
      };
    },
    info() { return { hostVersion, roots: defaultRoots(), ttl, cached: !!cache }; },
    setEnabled(id, on) { state.enabled[String(id)] = !!on; if (cache) cache.delete(String(id)); },
  };
}
