/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: diagnostics are read by assistants (MCP), not shown on the page. */
/**
 * files.js — read-only access to plugin sources (ТЗ-007 FR-2): numbered lines, content search, metadata.
 * All paths go through registry.resolve() — denyRead, symlinks, traversal and the 2 MB cap are enforced there.
 */
import { isDenied, isDirEntry, isSymEntry, MAX_FILE_BYTES, textOf } from './registry.js';

const BINARY_CHECK = (() => {
  const bad = [];
  for (let c = 0; c < 32; c++) if (c !== 9 && c !== 10 && c !== 13) bad.push(c);
  return new Set(bad);
})();

/** Split text into lines keeping each line's original terminator (\r\n, \n or \r). */
export function splitLines(text) {
  const out = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 13 || c === 10) {
      let end = i + 1;
      if (c === 13 && text.charCodeAt(i + 1) === 10) end = i + 2;
      out.push({ text: text.slice(start, i), eol: text.slice(i, end), number: out.length + 1 });
      i = end - 1;
      start = end;
    }
  }
  if (start < text.length) out.push({ text: text.slice(start), eol: '', number: out.length + 1 });
  return out;
}

export function isBinary(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const n = Math.min(u.byteLength, 8192);
  let bad = 0;
  for (let i = 0; i < n; i++) if (BINARY_CHECK.has(u[i])) bad++;
  return bad > 0;
}

const globToRe = (glob) => new RegExp('^' + String(glob || '*').replace(/\\/g, '/')
  .split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$', 'i');

export function createFileTools(reg) {
  const { fs, path } = reg;

  const bytesOf = async (r) => {
    const b = await fs.readFile(r.abs);
    return typeof b === 'string' ? new TextEncoder().encode(b) : (b instanceof Uint8Array ? b : new Uint8Array(b));
  };

  /** Walk readable files under a folder (denyRead, symlinks and the file cap enforced). */
  const walk = async (plugin, folder = '', glob = null, limit = 10000) => {
    const p = await reg.get(plugin);
    const base = folder ? folder.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '') : '';
    const re = glob ? globToRe(glob) : null;
    const out = [];
    const rec = async (rel, depth) => {
      if (depth > 8 || out.length >= limit) return;
      const abs = rel ? path.join(p.root, rel) : p.root;
      let entries;
      try { entries = await fs.readdir(abs, { withFileTypes: true }); } catch { return; }
      for (const e of (entries || [])) {
        if (out.length >= limit) return;
        const name = typeof e === 'string' ? e : String(e.name || '');
        const child = rel ? rel + '/' + name : name;
        if (!name || name.startsWith('.') || /^backup/i.test(name) || isDenied(child, p.denyRead)) continue;
        if (isSymEntry(e)) continue;
        const isDir = isDirEntry(e);
        if (isDir) { await rec(child, depth + 1); continue; }
        if (re && !re.test(child) && !re.test(name)) continue;
        try {
          const st = await (fs.lstat ? fs.lstat(path.join(p.root, child)) : fs.stat(path.join(p.root, child)));
          if (st && Number(st.size || 0) <= MAX_FILE_BYTES) out.push({ rel: child, size: Number(st.size || 0) });
        } catch { /* unreadable */ }
      }
    };
    await rec(base, 1);
    return out.sort((a, b) => a.rel.localeCompare(b.rel));
  };

  const info = async (plugin, filePath) => {
    const r = await reg.resolve(plugin, filePath);
    const bytes = await bytesOf(r);
    const bin = isBinary(bytes);
    const lines = bin ? null : splitLines(textOf(bytes)).length;
    return {
      ok: true, plugin: r.plugin.id, path: r.rel, abs: r.abs,
      size: r.size, bytes: bytes.byteLength, lines,
      modified: r.mtimeMs ? new Date(r.mtimeMs).toISOString() : null, mtimeMs: r.mtimeMs || 0,
      sha256: await reg.shaOf(r.abs), type: r.type,
      encoding: bin ? 'binary' : 'utf-8', binary: bin,
      hostVersion: reg.hostVersion, pluginVersion: r.plugin.version,
    };
  };

  const read = async (plugin, filePath, { startLine, endLine, maxChars = 60000 } = {}) => {
    const r = await reg.resolve(plugin, filePath);
    const bytes = await bytesOf(r);
    const sha256 = await reg.shaOf(r.abs);
    if (isBinary(bytes)) {
      return {
        ok: false, code: 'binary', plugin: r.plugin.id, path: r.rel,
        size: bytes.byteLength, sha256, type: r.type, encoding: 'binary',
        message: 'Binary file (' + r.type + ', ' + bytes.byteLength + ' bytes): text reading is not supported.',
        hostVersion: reg.hostVersion, pluginVersion: r.plugin.version,
      };
    }
    const text = textOf(bytes);
    const rows = splitLines(text);
    const from = Math.max(1, Math.min(rows.length, Number(startLine) || 1));
    const to = Math.max(from, Math.min(rows.length, Number(endLine) || rows.length));
    const limit = Math.min(200000, Math.max(100, Number(maxChars) || 60000));
    const picked = [];
    let chars = 0, truncated = false;
    for (let i = from - 1; i < to; i++) {
      const row = rows[i];
      const prefix = String(row.number).padStart(5, ' ') + ': ';
      if (chars + prefix.length + row.text.length + row.eol.length > limit) { truncated = true; break; }
      picked.push(prefix + row.text + row.eol);
      chars += prefix.length + row.text.length + row.eol.length;
    }
    return {
      ok: true, plugin: r.plugin.id, path: r.rel, size: bytes.byteLength,
      lines: rows.length, encoding: 'utf-8', sha256,
      startLine: from, endLine: truncated && picked.length ? from + picked.length - 1 : to,
      truncated, content: picked.join(''),
      hostVersion: reg.hostVersion, pluginVersion: r.plugin.version,
    };
  };

  const search = async (plugin, query, { folder, glob, regex = false, limit = 50 } = {}) => {
    if (typeof query !== 'string' || !query) throw new Error('plugin_file_search needs a query.');
    let matcher;
    try {
      matcher = regex ? new RegExp(query, 'i') : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    } catch { throw new Error('Invalid regular expression: ' + query); }
    const cap = Math.min(200, Math.max(1, Number(limit) || 50));
    const files = await walk(plugin, folder, glob, 10000);
    const hits = [];
    for (const f of files) {
      if (hits.length >= cap) break;
      const bytes = await bytesOf(await reg.resolve(plugin, f.rel));
      if (isBinary(bytes)) continue;
      const rows = splitLines(textOf(bytes));
      for (const row of rows) {
        if (hits.length >= cap) break;
        if (matcher.test(row.text)) {
          matcher.lastIndex = 0;
          hits.push({ path: f.rel, line: row.number, snippet: row.text.slice(0, 300) });
        }
      }
    }
    return {
      ok: true, plugin: String(plugin), query, regex: !!regex,
      total: hits.length, truncated: hits.length >= cap, results: hits,
      hostVersion: reg.hostVersion,
    };
  };

  return { read, search, info, walk };
}
