/* SPDX-License-Identifier: Apache-2.0 */
/**
 * reports.js — local report storage for ABI 1 plugins.
 *
 * Automatic saves go to <home>/Documents/civilcraft-scripts-report (the user's Documents folder)
 * through the desktop shell's cadcraftDesktop bridge; the same folder is the source for the Report button.
 * The SAVE button in a report window uses saveDialog so the user can pick any folder/path.
 * Without a desktop bridge (web edition), SAVE falls back to a browser download.
 */

const g = typeof globalThis !== 'undefined' ? globalThis : {};
const bridge = () => g.cadcraftDesktop || (typeof window !== 'undefined' && window.cadcraftDesktop) || null;
const trimSep = (s) => String(s || '').replace(/[\\/]+$/, '');
const sepOf = (s) => (String(s || '').includes('\\') ? '\\' : '/');
const safeName = (s) => String(s || '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'report';
/** Report file name matches the script name: 01_project_report.py → 01_project_report.md. */
const reportFileName = (s) => {
  const base = String(s || '').replace(/[\\/]/g, '_').replace(/\.(py|m?js|md|csv)$/i, '');
  return safeName(base) + '.md';
};
const bytesOf = (text) => new TextEncoder().encode(String(text ?? ''));
const textOf = (bytes) => new TextDecoder().decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));

const lsGet = (key) => { try { return (g.localStorage && g.localStorage.getItem(key)) || ''; } catch { return ''; } };
const lsSet = (key, val) => { try { if (g.localStorage) g.localStorage.setItem(key, String(val)); } catch { /* blocked */ } };
let grantDeclined = false;   // per session only: never block a later restart with a stale localStorage flag

async function homeDir() {
  const b = bridge();
  if (!b) return '';
  if (typeof b.homeDir === 'function') {
    try { const h = await b.homeDir(); if (typeof h === 'string' && h.trim()) return trimSep(h.trim()); }
    catch { /* optional */ }
  }
  if (b.env && (b.env.HOME || b.env.USERPROFILE)) return trimSep(b.env.HOME || b.env.USERPROFILE);
  if (typeof b.info === 'function') {
    try {
      const inf = await b.info();
      if (inf && typeof inf === 'object') {
        const h = inf.home || inf.homeDir || inf.userHome || inf.homePath ||
          (inf.documents ? String(inf.documents).replace(/[\\/](Documents|\u0414\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u044b)$/i, '') : '');
        if (typeof h === 'string' && h.trim()) return trimSep(h.trim());
      }
    } catch { /* optional */ }
  }
  // Desktop shell 0.16 exposes neither homeDir nor env; derive home from the local add-ons pointer
  // written by install.sh and resolved by AddonLoader (<home>/.config/civilcraft/addons).
  const ptr = (typeof b.localAddonsDir === 'string' && b.localAddonsDir) ||
    (typeof g.ccLocalAddonsDir === 'string' && g.ccLocalAddonsDir) || lsGet('cc.addons.dir');
  if (ptr) {
    const m = String(ptr).match(/^(.+?)[\\/](?:\.config[\\/])?civilcraft[\\/]addons$/i);
    if (m) return trimSep(m[1]);
  }
  return '';
}

export async function documentsDir() {
  const b = bridge();
  if (b && typeof b.documentsDir === 'string' && b.documentsDir.trim()) return trimSep(b.documentsDir.trim());
  if (b && typeof b.documentsDir === 'function') {
    try { const d = await b.documentsDir(); if (typeof d === 'string' && d.trim()) return trimSep(d.trim()); }
    catch { /* optional */ }
  }
  if (g.ccReportsDir) return trimSep(g.ccReportsDir);
  const custom = lsGet('cc.reports.dir');
  if (custom) return trimSep(custom);
  const home = await homeDir();
  if (!home) return '';
  return trimSep(home) + sepOf(home) + 'Documents' + sepOf(home) + 'civilcraft-scripts-report';
}

function browserDownload(text, name) {
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  const blob = new Blob([String(text ?? '')], { type: 'text/markdown;charset=utf-8' });
  a.href = URL.createObjectURL(blob);
  a.download = name || 'report.md';
  (document.body || document.documentElement).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}

async function writeText(path, text) {
  const b = bridge();
  if (!b || typeof b.writeFile !== 'function') return false;
  await b.writeFile(path, bytesOf(text));
  return true;
}

/** Auto-save a script report into <Documents>/civilcraft-scripts-report, with no dialog. */
export async function save({ text, title = '', script = '', name: fileName = '' } = {}) {
  const body = String(text ?? '');
  if (!body) return null;
  const name = fileName ? safeName(fileName) : reportFileName(script || title || 'report');
  const b = bridge();
  const dir = await documentsDir();
  const fallback = () => {
    // Web edition or a shell that refuses the path: keep the last report locally without asking to save.
    if (body.length <= 256 * 1024) lsSet('cc.reports.fallback', JSON.stringify({ title, name, text: body, time: Date.now() }));
    return { path: '', dir, name, title, text: body, time: Date.now() };
  };
  if (!b || !dir || typeof b.writeFile !== 'function') return fallback();
  const attempt = async (folder) => {
    const path = trimSep(folder) + sepOf(folder) + name;
    try {
      if (await writeText(path, body)) {
        lsSet('cc.reports.last', path);
        return { path, dir: folder, name, title, text: body, time: Date.now() };
      }
    } catch (e) { lsSet('cc.reports.lastError', String(e && (e.code || e.message) || e)); return null; }
    return null;
  };
  let saved = await attempt(dir);
  if (saved) return saved;
  // If the folder is missing, try to create it silently via any bridge primitive, then retry.
  const dirExists = typeof b.stat === 'function' ? !!(await b.stat(trimSep(dir)).catch(() => null)) : true;
  if (!dirExists) {
    try { if (b.connect && typeof b.connect.mkdirp === 'function') await b.connect.mkdirp(trimSep(dir)); }
    catch { /* no silent mkdir on this shell */ }
    saved = await attempt(dir);
    if (saved) return saved;
  }
  // If the subfolder does not exist yet, try the Documents root.
  const parent = trimSep(dir).replace(/[\\/]civilcraft-scripts-report$/i, '');
  if (parent && parent !== trimSep(dir)) {
    saved = await attempt(parent);
    if (saved) { lsSet('cc.reports.dir', parent); return saved; }
  }
  // The shell only allows writes inside folders the person has granted. Ask for the folder once, never per run.
  if (typeof b.openFolderDialog === 'function' && !grantDeclined) {
    let chosen = null;
    try {
      chosen = await b.openFolderDialog({ title: 'Select the civilcraft-scripts-report folder in Documents' });
    } catch { /* cancelled */ }
    if (chosen) {
      lsSet('cc.reports.dir', trimSep(chosen));
      saved = await attempt(trimSep(chosen));
      if (saved) return saved;
    } else grantDeclined = true;
  }
  return fallback();
}

/** Read the newest auto-saved report from the Documents folder (source of truth for the Report button). */
export async function latest() {
  const b = bridge();
  const dir = await documentsDir();
  if (!b || !dir || typeof b.listDir !== 'function' || typeof b.readFile !== 'function') {
    try { const f = JSON.parse(lsGet('cc.reports.fallback') || 'null'); if (f && f.text) return f; } catch { /* none */ }
    return null;
  }
  try {
    const entries = await b.listDir(trimSep(dir));
    const files = (Array.isArray(entries) ? entries : [])
      .filter((e) => e && !e.dir && /\.md$/i.test(e.name || ''));
    if (!files.length) {
      try { const f = JSON.parse(lsGet('cc.reports.fallback') || 'null'); if (f && f.text) return f; } catch { /* none */ }
      return null;
    }
    const last = lsGet('cc.reports.last');
    const items = await Promise.all(files.map(async (e) => {
      const path = trimSep(dir) + sepOf(dir) + e.name;
      let mtime = 0;
      if (typeof b.stat === 'function') {
        try { const s = await b.stat(path); mtime = Number(s && (s.mtime ?? s.mtimeMs)) || 0; }
        catch { /* stat is optional */ }
      }
      return { name: e.name, path, mtime, last: path === last };
    }));
    items.sort((x, y) => (y.mtime - x.mtime) || (Number(y.last) - Number(x.last)) ||
      String(y.name).localeCompare(String(x.name)));
    const pick = items[0];
    const bytes = await b.readFile(pick.path);
    if (bytes === null || bytes === undefined) return null;
    const text = textOf(bytes);
    const head = /^#\s+(.+)$/m.exec(text);
    return { path: pick.path, dir, name: pick.name, text, title: head ? head[1].trim() : pick.name.replace(/\.md$/i, '') };
  } catch {
    try { const f = JSON.parse(lsGet('cc.reports.fallback') || 'null'); if (f && f.text) return f; } catch { /* none */ }
    return null;
  }
}

/** Read the report of ONE specific script (<stem>.md), so REPORT never opens a neighbour's report. */
export async function forScript({ script = '', title = '' } = {}) {
  const name = reportFileName(script || title || 'report');
  const fallback = () => {
    try {
      const f = JSON.parse(lsGet('cc.reports.fallback') || 'null');
      return f && f.text && (f.name === name || f.title === title) ? f : null;
    } catch { return null; }
  };
  const b = bridge();
  const dir = await documentsDir();
  if (!b || !dir || typeof b.readFile !== 'function') return fallback();
  const path = trimSep(dir) + sepOf(dir) + name;
  try {
    const bytes = await b.readFile(path);
    if (bytes === null || bytes === undefined) return fallback();
    const text = textOf(bytes);
    const head = /^#\s+(.+)$/m.exec(text);
    return { path, dir, name, text, title: head ? head[1].trim() : name.replace(/\.md$/i, '') };
  } catch { return fallback(); }
}

/** Save a report to a folder/path chosen by the user through the OS save dialog. */
export async function saveAs({ text, title = '', script = '', defaultPath = '' } = {}) {
  const body = String(text ?? '');
  if (!body) return null;
  const b = bridge();
  const name = reportFileName(script || title || 'report');
  if (!b || typeof b.saveDialog !== 'function') {
    browserDownload(body, name);
    return name;
  }
  const base = defaultPath || lsGet('cc.reports.saveDir') || await documentsDir();
  const suggested = base ? (/\.md$/i.test(base) ? base : trimSep(base) + sepOf(base) + name) : name;
  let path = null;
  try {
    path = await b.saveDialog({
      title: 'Save report',
      defaultPath: suggested,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
  } catch { /* cancelled */ }
  if (!path) return null;
  try {
    await writeText(path, body);
    const at = String(path).lastIndexOf('/') >= 0 ? String(path).lastIndexOf('/') : String(path).lastIndexOf('\\');
    if (at > 0) lsSet('cc.reports.saveDir', String(path).slice(0, at));
    return String(path);
  } catch { return null; }
}

export function createReportsHost() {
  return { documentsDir, save, latest, forScript, saveAs };
}
