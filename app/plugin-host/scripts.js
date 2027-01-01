/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scripts.js — debug script folder access (ТЗ-004.01 H3).
 *
 * scripts_list / scripts_read work ONLY inside the single folder the person selected in
 * Settings › Add-ons ("Folders it may use"). No arbitrary filesystem paths, no escaping via "..",
 * symlinks outside (or inside) the folder are refused, file size/count and read time are bounded.
 * `fs` and `path` are injected by the desktop host (Node fs/promises + node:path); a browser page
 * without a filesystem adapter simply answers { ok: false, code: 'no_dir' }.
 */

export const SCRIPT_LIMITS = Object.freeze({
  maxFiles: 200,
  maxBytes: 256 * 1024,
  maxTotalBytes: 1024 * 1024,
  maxDepth: 4,
  timeoutMs: 2000,
});

const SEG_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,120}$/;
const ok = (v) => ({ ok: true, ...v });
const fail = (code, message = '') => ({ ok: false, code, message: message || code });
const isPy = (n) => String(n).match(/\.py$/i);

/** Validate a plugin-supplied relative path; returns a POSIX-style relative path or null. */
export function cleanPath(input, ext = '.py') {
  if (typeof input !== 'string' || !input || input.includes('\0') || input.includes('\\')) return null;
  if (input.startsWith('/') || input.match(/^[a-z]:/i)) return null;
  const parts = input.split('/');
  if (!parts.length || parts.length > 8) return null;
  for (const p of parts) {
    if (!p.match(SEG_RE) || p === '.' || p === '..') return null;
  }
  const last = parts[parts.length - 1];
  if (!last.toLowerCase().endsWith(String(ext).toLowerCase())) return null;
  return parts.join('/');
}
export const cleanScriptPath = (input) => cleanPath(input, '.py');

export function createScriptsHost({ allowedDir = null, fs = null, path = null, limits = SCRIPT_LIMITS } = {}) {
  let dir = allowedDir;
  let rootPromise = null;

  const ready = async () => {
    if (!fs || !path || !dir || typeof dir !== 'string') return { error: fail('no_dir') };
    if (rootPromise) return rootPromise;
    rootPromise = Promise.resolve(fs.realpath(dir)).then((r) => ({ root: r }), () => ({ error: fail('no_dir', 'the selected folder does not exist') }));
    return rootPromise;
  };
  const inside = (root, full) => {
    const rel = path.relative(root, full);
    return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };
  const withTimeout = (promise, ms) => {
    if (!ms || typeof setTimeout !== 'function') return promise;
    let timer;
    return Promise.race([
      promise,
      new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('read timed out'), { code: 'timeout' })), ms); }),
    ]).finally(() => clearTimeout(timer));
  };

  const api = {
    allowed: () => !!dir,
    get allowedDir() { return dir; },
    limits: () => limits,
    configure(next) {
      dir = typeof next === 'string' && next.trim() ? next.trim() : null;
      rootPromise = null;
      return dir;
    },
    async list() {
      const r = await ready();
      if (r.error) return r.error;
      const { root } = r;
      const files = [];
      let seen = 0;
      const walk = async (rel, depth) => {
        if (depth > limits.maxDepth || seen >= limits.maxFiles * 2) return;
        const at = rel ? path.join(root, rel) : root;
        let entries;
        try { entries = await fs.readdir(at, { withFileTypes: true }); } catch { return; }
        for (const ent of entries) {
          seen++;
          if (seen >= limits.maxFiles * 2) break;
          const name = rel ? rel + '/' + ent.name : ent.name;
          const full = path.join(root, name);
          let st;
          try { st = await fs.lstat(full); } catch { continue; }
          // Symlinks are never followed (neither inside nor outside the allowed folder).
          if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) continue;
          if (st.isDirectory()) { await walk(name, depth + 1); continue; }
          if (!isPy(name)) continue;
          if (st.size > limits.maxBytes || files.length >= limits.maxFiles) continue;
          files.push({ name, size: st.size, modified: Math.floor(st.mtimeMs || 0) });
        }
      };
      try { await withTimeout(walk('', 0), limits.timeoutMs); }
      catch (e) { return fail(e && e.code === 'timeout' ? 'timeout' : 'io', e && e.message); }
      const total = files.reduce((s, f) => s + f.size, 0);
      if (total > limits.maxTotalBytes) return fail('total_size', 'the debug folder is too large');
      files.sort((a, b) => a.name.localeCompare(b.name));
      return ok({ dir, files, count: files.length });
    },
    read: (name) => api.readPath(name),
    async readPath(name, { ext = '.py', maxBytes = limits.maxBytes } = {}) {
      const clean = cleanPath(name, ext);
      if (!clean) return fail('bad_path', 'only relative ' + ext + ' paths inside the selected folder');
      const r = await ready();
      if (r.error) return r.error;
      const { root } = r;
      const full = path.join(root, clean);
      if (!inside(root, full)) return fail('outside', 'path outside the allowed folder');
      let st;
      try { st = await fs.lstat(full); } catch { return fail('missing'); }
      if (st.isSymbolicLink()) return fail('symlink', 'symlinks are not allowed');
      if (!st.isFile()) return fail('missing', 'not a file');
      if (st.size > maxBytes) return fail('size', 'file exceeds the size limit');
      try {
        const real = await fs.realpath(full);
        if (!inside(root, real)) return fail('outside', 'resolved path outside the allowed folder');
        const bytes = await withTimeout(Promise.resolve(fs.readFile(real)), limits.timeoutMs);
        let text, size;
        if (typeof bytes === 'string') {
          text = bytes;
          size = typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length;
        } else if (bytes instanceof Uint8Array || bytes instanceof ArrayBuffer) {
          const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          size = u.byteLength;
          text = new TextDecoder().decode(u);
        } else if (bytes && typeof bytes.arrayBuffer === 'function') {
          const u = new Uint8Array(await bytes.arrayBuffer());
          size = u.byteLength;
          text = new TextDecoder().decode(u);
        } else return fail('io', 'the filesystem adapter returned an unknown value');
        if (size > maxBytes) return fail('size', 'file exceeds the size limit');
        return ok({ name: clean, size, text });
      } catch (e) {
        return fail(e && e.code === 'timeout' ? 'timeout' : 'missing', e && e.message);
      }
    },
  };
  return api;
}
