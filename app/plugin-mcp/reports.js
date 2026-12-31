/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — report text and diagnostics are read by assistants (MCP), not shown on the page. */
/**
 * reports.js — read and compare plugin reports in reportsDir (ТЗ-007 FR-4, §6.2).
 * Read-only, no GUI required. runId comes from a sidecar .run.json or from report metadata.
 */
import { cleanRelative, guardFail, isDenied, isSymEntry, textOf } from './registry.js';

const FORMATS = { '.md': 'markdown', '.txt': 'text', '.json': 'json', '.csv': 'csv', '.pdf': 'pdf' };

/** Parse RFC-4180 CSV into header + rows (quoted commas, CRLF and LF). */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const header = rows[0] || [];
  return { header, rows: rows.slice(1).filter((r) => r.some((x) => String(x).trim() !== '')).map((r) => {
    const o = {};
    header.forEach((h, i) => { if (h) o[h.trim()] = r[i] ?? ''; });
    return o;
  }) };
}

export const pickMeta = (text) => {
  const s = String(text || '');
  const runId = (s.match(/<!--\s*runId:\s*([A-Za-z0-9_.:-]+)\s*-->/i)
    || s.match(/^\s*["']?runId["']?\s*[:=]\s*["']([A-Za-z0-9_.:-]+)["']/im)
    || s.match(/\*\*Run ID:\*\*\s*([A-Za-z0-9_.:-]+)/i) || [])[1] || null;
  const status = (s.match(/\b(FAIL|ERROR)\b/i) ? 'fail' : s.match(/\bWARNING\b/i) ? 'warning' : 'ok');
  const script = (s.match(/\*\*Script:\*\*\s*([^\n`]+)/i) || s.match(/^\s*["']?script["']?\s*[:=]\s*["']([^"'\n]+)/im) || [])[1] || null;
  const fields = {};
  for (const m of s.matchAll(/^\s*\|\s*([A-Za-z][A-Za-z0-9 _/-]{1,48}?)\s*\|\s*([-+]?\d[\d.,]*(?:\s*[A-Za-z%°/0-9^.-]+)?)\s*\|/gm)) {
    fields[m[1].trim().toLowerCase().replace(/\s+/g, '_')] = m[2].trim();
  }
  return { runId, status, script: script ? script.trim() : null, fields };
};

const numeric = (s) => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const m = String(s || '').trim().match(/^[-+]?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) return null;
  const v = Number(m[0].replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
};

/**
 * Resolve a report path: absolute inside a registered reportsDir or relative to it.
 * Returns { plugin, abs, name, format, rel }.
 */
export async function resolveReport(reg, pluginOrPath, maybePath = null) {
  let pluginId = null, input = maybePath;
  if (maybePath === null) { input = pluginOrPath; }
  else if (pluginOrPath && typeof pluginOrPath === 'string' && !pluginOrPath.match(/^[/\\]|^[a-z]:/i)) { pluginId = pluginOrPath; }
  const raw = typeof input === 'string' ? input.replace(/^~/, reg.homeDir()) : '';
  const isAbs = reg.path.isAbsolute(raw.replace(/\\/g, '/'));
  const clean = isAbs ? reg.path.normalize(raw.replace(/\\/g, '/')) : cleanRelative(raw);
  const candidates = [];
  if (pluginId) { candidates.push({ plugin: await reg.get(pluginId) }); }
  else {
    for (const p of (await reg.all()).values()) candidates.push({ plugin: p });
  }
  for (const { plugin } of candidates) {
    const dir = reg.expand(plugin.reportsDir);
    const abs = isAbs ? clean : reg.path.join(dir, clean);
    const relDir = reg.path.relative(dir, abs);
    if (!relDir || relDir === '..' || String(relDir).startsWith('..' + reg.path.sep) || reg.path.isAbsolute(relDir)) continue;
    if (isDenied(relDir, plugin.denyRead)) guardFail('denied', 'Reading "' + clean + '" is forbidden by the plugin access policy.');
    let st;
    try { st = await (reg.fs.lstat ? reg.fs.lstat(abs) : reg.fs.stat(abs)); } catch { continue; }
    if (st && st.isSymbolicLink && st.isSymbolicLink()) continue;
    if (!st || (st.isFile !== undefined ? !st.isFile() : false)) continue;
    const name = reg.path.basename(abs);
    const ext = reg.path.extname(name).toLowerCase();
    return { plugin, abs, name, format: FORMATS[ext] || ext.replace(/^\./, ''), rel: clean, size: Number(st.size || 0), mtimeMs: Number(st.mtimeMs || st.mtime || 0) };
  }
  guardFail('not_found', 'No report "' + String(input || '') + '" in the registered plugin reports directories.');
}

const sidecar = async (reg, r) => {
  try {
    const raw = await reg.fs.readFile(r.abs + '.run.json');
    return JSON.parse(textOf(raw));
  } catch { return null; }
};

export function createReportTools(reg) {
  const list = async ({ plugin, script, since, limit = 100 } = {}) => {
    const plugins = plugin ? [await reg.get(plugin)] : [...(await reg.all()).values()];
    const cap = Math.min(1000, Math.max(1, Number(limit) || 100));
    const sinceMs = since ? Date.parse(String(since)) : NaN;
    const out = [];
    for (const p of plugins) {
      const dir = reg.expand(p.reportsDir);
      let entries;
      try { entries = await reg.fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of (entries || [])) {
        if (out.length >= cap) break;
        const name = typeof e === 'string' ? e : String(e.name || '');
        if (!name || name.match(/\.run\.json$/) || name.startsWith('.') || isDenied(name, p.denyRead)) continue;
        const ext = reg.path.extname(name).toLowerCase();
        if (!FORMATS[ext]) continue;
        const abs = reg.path.join(dir, name);
        let st;
        try { st = await (reg.fs.lstat ? reg.fs.lstat(abs) : reg.fs.stat(abs)); } catch { continue; }
        if (!st || (typeof st.isSymbolicLink === 'function' ? st.isSymbolicLink() : !!st.isSymbolicLink)) continue;
        const mtimeMs = Number(st.mtimeMs || st.mtime || 0);
        if (Number.isFinite(sinceMs) && mtimeMs < sinceMs) continue;
        const meta = await sidecar(reg, { abs });
        let parsed = null;
        if (!meta && ['.md', '.txt', '.json'].includes(ext)) {
          try { parsed = pickMeta(textOf(await reg.fs.readFile(abs))); } catch { /* ignore */ }
        }
        const stem = name.slice(0, -ext.length);
        const runId = meta?.runId || parsed?.runId || (stem.match(/[_-](run-[A-Za-z0-9]+)$/i) || [])[1] || null;
        const scriptId = meta?.script || parsed?.script || (p.manifest.scripts || []).find((s) => s.reports && s.reports.includes(name))?.id
          || reg.path.basename(stem).replace(/[_-]?(?:report|check)$/i, '') || stem;
        if (script && String(scriptId).toLowerCase() !== String(script).toLowerCase() && !stem.toLowerCase().includes(String(script).toLowerCase())) continue;
        out.push({
          path: abs, name, plugin: p.id, script: String(scriptId), runId,
          format: FORMATS[ext], size: Number(st.size || 0),
          createdAt: mtimeMs ? new Date(mtimeMs).toISOString() : null,
          status: meta?.status || parsed?.status || 'ok',
          hostVersion: meta?.hostVersion || reg.hostVersion,
          pluginVersion: meta?.pluginVersion || p.version,
        });
      }
    }
    return { ok: true, total: out.length, reports: out.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, cap), hostVersion: reg.hostVersion };
  };

  const read = async (path, { offset = 0, limit = 200 } = {}) => {
    const r = await resolveReport(reg, path);
    const meta = await sidecar(reg, r);
    const bytes = await reg.fs.readFile(r.abs);
    const text = textOf(bytes);
    const base = { ok: true, path: r.abs, name: r.name, plugin: r.plugin.id, format: r.format, size: r.size,
      createdAt: r.mtimeMs ? new Date(r.mtimeMs).toISOString() : null,
      runId: meta?.runId || null, status: meta?.status || null,
      pluginVersion: meta?.pluginVersion || r.plugin.version, hostVersion: meta?.hostVersion || reg.hostVersion };
    if (r.format === 'csv') {
      const csv = parseCsv(text);
      const off = Math.max(0, Number(offset) || 0), cap = Math.min(5000, Math.max(1, Number(limit) || 200));
      return { ...base, header: csv.header, totalRows: csv.rows.length, offset: off, limit: cap, rows: csv.rows.slice(off, off + cap), truncated: off + cap < csv.rows.length };
    }
    if (r.format === 'json') {
      try {
        const parsed = JSON.parse(text);
        return { ...base, text, json: parsed, fields: pickMeta(text).fields };
      } catch { return { ...base, text, fields: pickMeta(text).fields, warning: 'Invalid JSON' }; }
    }
    if (r.format === 'pdf') {
      if (typeof reg.pdfText === 'function') {
        try { const extracted = await reg.pdfText(r.abs); return { ...base, text: extracted }; } catch { /* fall through */ }
      }
      return { ...base, text: null, message: 'PDF text parser is not available in this host; the saved report is at ' + r.abs };
    }
    const m = pickMeta(text);
    return { ...base, text, fields: m.fields, script: m.script, runId: base.runId || m.runId, status: base.status || m.status };
  };

  const summary = async (path) => {
    const r = await read(path, { limit: 1 });
    const text = r.text || '';
    const csvRows = r.rows || [];
    const controlNumbers = {};
    for (const [k, v] of Object.entries(r.fields || {})) {
      const n = numeric(v);
      if (n !== null) {
        controlNumbers[k] = n;
        const spaced = k.replace(/(volume|area|elevation|point|count|cut|fill)(m3|m2|m|count)$/i, '$1_$2');
        if (spaced !== k) controlNumbers[spaced] = n;
      }
    }
    const labels = ['cut', 'fill', 'cutvolume', 'fillvolume', 'volume', 'area', 'points', 'elevation', 'length', 'total', 'net'];
    for (const m of text.matchAll(/([A-Za-z][A-Za-z0-9 _/-]{1,40})\s*[:=]\s*([-+]?\d[\d,]*(?:\.\d+)?)\s*(m3|m²|m2|m|pts?|points?)?/gi)) {
      const key = m[1].trim().toLowerCase().replace(/\s+/g, '_');
      if (labels.some((l) => key.includes(l)) && controlNumbers[key] === undefined) controlNumbers[key] = numeric(m[2]);
    }
    if (r.format === 'csv' && csvRows.length) {
      for (const col of r.header || []) {
        const vals = csvRows.map((row) => numeric(row[col])).filter((x) => x !== null);
        if (vals.length) controlNumbers['csv.' + col + '.sum'] = Math.round(vals.reduce((a, b) => a + b, 0) * 1e6) / 1e6;
      }
    }
    const warnings = [...text.matchAll(/^\s*(?:[-*]\s*)?(WARNING|WARN|Note):\s*(.+)$/gim)].map((m) => m[2].trim());
    const problemsSection = text.match(/##\s*Problems\b([\s\S]*?)(?=\n##\s|$)/i);
    const problems = problemsSection ? problemsSection[1].split(/\n/).map((x) => x.replace(/^\s*[-*\d.)]+\s*/, '').trim()).filter(Boolean) : [];
    const status = r.status || (text.match(/\bFAIL\b|\bERROR\b/i) ? 'fail' : warnings.length || text.match(/\bWARNING\b/i) ? 'warning' : 'ok');
    return { ...r, status, controlNumbers, warnings, problems, rowCount: csvRows.length || null };
  };

  const diff = async (a, b) => {
    const A = await summary(a), B = await summary(b);
    const keys = [...new Set([...Object.keys(A.controlNumbers), ...Object.keys(B.controlNumbers)])];
    const fields = keys.map((key) => {
      const x = A.controlNumbers[key] ?? null, y = B.controlNumbers[key] ?? null;
      return { field: key, a: x, b: y, delta: x !== null && y !== null ? Math.round((y - x) * 1e6) / 1e6 : null };
    });
    let rows = null;
    if (A.format === 'csv' && B.format === 'csv') {
      const keyCol = (A.header || []).find((c) => c.match(/^(id|n|point|station|no|name)$/i)) || A.header?.[0];
      if (keyCol) {
        const byA = new Map((A.rows || []).map((r) => [String(r[keyCol]), r]));
        const byB = new Map((B.rows || []).map((r) => [String(r[keyCol]), r]));
        rows = [];
        for (const k of new Set([...byA.keys(), ...byB.keys()])) {
          const ra = byA.get(k), rb = byB.get(k);
          if (!ra || !rb) { rows.push({ key: k, state: ra ? 'removed' : 'added' }); continue; }
          const changes = [];
          for (const col of A.header || []) if (String(ra[col]) !== String(rb[col])) changes.push({ column: col, a: ra[col], b: rb[col] });
          if (changes.length) rows.push({ key: k, state: 'changed', changes });
        }
      }
    }
    return { ok: true, a: A.path, b: B.path, status: { a: A.status, b: B.status }, fields, rows, hostVersion: reg.hostVersion };
  };

  return { list, read, summary, diff, resolve: (p) => resolveReport(reg, p) };
}
