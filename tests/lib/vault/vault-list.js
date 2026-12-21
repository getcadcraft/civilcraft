/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — DOM-free library: it returns codes and rows; every word a person reads comes from the app (t()), e.g. the header words handed to listCsv. */
/**
 * vault-list.js — a list of every file of the project folder as a spreadsheet (0.16 MW.1076). DOM-free; works on any VaultFs (vault-fs.js).
 *
 *   listFolder(fsx, { files, facts, kinds, limits, onProgress, cancelled })
 *       → { ok: true, rows, skipped } | { ok: false, code: 'too_many'|'cancelled' }
 *     rows (sorted by folder, then name): { name, folder, kind, size, mtime, added, rev, state, lockedBy, note, objects, sheets }
 *       folder = the path inside the project without the name ('' = the top). size and mtime come from stat() and are '' when the
 *       folder kind has none. The tracked fields come from the record with the same path in `files` (the vault's file records,
 *       archived ones too: state 'archived'); an untracked file leaves them ''. `added` is the time of the first revision, never
 *       invented from the changed time.
 *     facts(path, bytes) → { objects, sheets: [] } | null    handed in by the app, called one file at a time, only for the kinds in
 *       `kinds`, only up to 20 MB each and for at most 2,000 files; a file it cannot read (null, a throw) gives empty cells; the files
 *       it was not asked about (too big, over the count, or it could not read) are counted in `skipped`.
 *   listCsv(rows, L) → text    L = { head: [12 words], archived } — columns: Name, Folder, Kind, Size (bytes), Last changed, Added to Documents,
 *       Revision, State, Checked out by, Note, Objects, Sheets. CRLF lines, a UTF-8 byte order mark first, local dates, a cell starting
 *       with = + - @ tab or CR gets a leading '. These are the same rules as the start screen's recent-files list (host.js recentCsv),
 *       written again here because a lib file cannot import host.js.
 */
import { VAULT_DIR } from './vault-fs.js';
import { isLockPath } from './vault-backup.js';
import { kindOf } from './vault.js';

export const LIST_LIMITS = { files: 60000, factsFiles: 2000, factsBytes: 20 * 1024 * 1024 };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);   // the plain string compare the panel uses

export async function listFolder(fsx, { files = [], facts = null, kinds = [], limits = LIST_LIMITS, onProgress, cancelled } = {}) {
  const found = [];
  const walk = async (dir) => {
    for (const e of await fsx.list(dir)) {
      const path = dir ? dir + '/' + e.name : e.name;
      if (!dir && e.name.toLowerCase() === VAULT_DIR) continue;
      if (isLockPath(e.dir ? path + '/' : path)) continue;
      if (e.dir) { if (!(await walk(path))) return false; } else found.push(path);
      if (found.length > limits.files) return false;
    }
    return true;
  };
  if (!(await walk(''))) return { ok: false, code: 'too_many' };
  const rec = new Map(files.map((f) => [f.path, f]));
  const rows = [];
  let skipped = 0, read = 0;
  for (let i = 0; i < found.length; i++) {
    if (cancelled?.()) return { ok: false, code: 'cancelled' };
    const path = found[i], cut = path.lastIndexOf('/'), name = path.slice(cut + 1);
    const kind = rec.get(path)?.kind || kindOf(path);
    let s = null;
    try { s = fsx.stat ? await fsx.stat(path) : null; } catch { s = null; }
    const f = rec.get(path), first = f?.revs?.[0], last = f?.revs?.[f.revs.length - 1];
    const row = { name, folder: cut < 0 ? '' : path.slice(0, cut), kind, size: Number.isFinite(s?.size) ? s.size : '', mtime: Number.isFinite(s?.mtime) ? s.mtime : '',
      added: first?.at || '', rev: f ? (f.rev || last?.rev || '') : '', state: f ? (f.archived ? 'archived' : f.state || '') : '', lockedBy: f?.lock?.user || '',
      note: last?.note || '', objects: '', sheets: [] };
    if (facts && kinds.includes(kind)) {
      if (read >= limits.factsFiles || (Number.isFinite(row.size) && row.size > limits.factsBytes)) skipped++;
      else {
        read++;
        try {
          const bytes = await fsx.read(path);
          if (bytes && bytes.length > limits.factsBytes) skipped++;
          else {
            const r = bytes ? await facts(path, bytes) : null;
            if (r && typeof r === 'object') { row.objects = Number.isFinite(r.objects) ? r.objects : ''; row.sheets = Array.isArray(r.sheets) ? r.sheets.map(String) : []; }
            else skipped++;
          }
        } catch { skipped++; }
        onProgress?.(i + 1, found.length);
      }
    }
    rows.push(row);
  }
  rows.sort((a, b) => cmp(a.folder, b.folder) || cmp(a.name, b.name));
  return { ok: true, rows, skipped };
}

const two = (n) => String(n).padStart(2, '0');
function stamp(v) {
  if (v === '' || v == null) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
}
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function listCsv(rows, { head = [], archived = 'archived', state = (s) => s } = {}) {
  const lines = [head.map(cell).join(',')];
  for (const r of rows) {
    lines.push([r.name, r.folder, r.kind, r.size, stamp(r.mtime), stamp(r.added), r.rev, r.state === 'archived' ? archived : r.state ? state(r.state) : '', r.lockedBy, r.note,
      r.objects, (r.sheets || []).join('; ')].map(cell).join(','));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}
