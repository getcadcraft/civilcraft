/* SPDX-License-Identifier: Apache-2.0 */
/**
 * folder-source.js: "My objects" kept in a folder the person picks (MW.1814), so a shared or synced folder carries them from computer to computer with no
 * sign-in. DOM-free and wordless (tools/myobjects/test-myobjects-folder.mjs); the panel is my-objects.js. Nothing here syncs: the files are the library.
 * The folder is a small object, rel "/"-separated, "" the folder itself:
 *   list(rel) → [{ name, dir }]          one level, hidden entries left out
 *   read(rel, max) → text | null         null when the file is larger than max bytes; throws when it is gone or is not UTF-8
 *   write(rel, text)  remove(rel) (a file, or an empty folder)  mkdir(rel)  move(from, to) (a file: write, read back, then remove; never over a file)
 * Adapters: handleFolder(the browser's directory handle), desktopFolder(the desktop app's bridge, path), memoryFolder() for tests.
 * Errors are Error(code): 'gone' | 'exists' | 'bad' (name) | 'deep' | 'inside' | 'big' | 'write'.
 */
export const DEPTH = 4, MAX_OBJECTS = 2000, MAX_BYTES = 2 * 1000 * 1000, MAX_FILES = 6000, MAX_DIRS = 2000;
/** The wording a sync program puts in the name of the copy it leaves when two computers changed one file. */
export const COPY_MARKS = [/ ?\([^()]*conflicted copy[^()]*\)/i, /\.sync-conflict-[A-Za-z0-9-]+/i, / \(1\)/];
const EXT = /(\.item)?\.json$/i;

/** The check "Keep a file" and the folder scan share: an object file's text → the item, or null. */
export function readItemText(text) {
  let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return null; }
  return j && typeof j === 'object' && !Array.isArray(j) && j.format === 'cadcraft-library-item' ? j : null;
}

const join = (a, b) => (a ? a + '/' : '') + b;
const parentOf = (p) => p.split('/').slice(0, -1).join('/');
const baseName = (p) => p.split('/').pop();
const within = (p, root) => p === root || p.startsWith(root + '/');
const low = (s) => s.normalize('NFC').toLowerCase();
const str = (v, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');

/** A name a person typed, made safe to be one file or folder name on any system, or ''. */
export function safeName(s, max = 80) {
  let n = String(s ?? '').replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  n = [...n].slice(0, max).join('').replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n) ? n + '_' : n;
}

/* ---- a picture of the plan (lines, circles, arcs, polylines with bulges), for the card and for a host that stamps a picture ---- */
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export function planSvg(item, max = 1500) {
  const ents = Array.isArray(item?.plan?.entities) ? item.plan.entities.slice(0, max) : [];
  const d = [], xs = [], ys = [];
  const n = (v) => +v.toFixed(2);
  const pt = (x, y) => { xs.push(x); ys.push(y); return n(x) + ' ' + n(-y); };
  const arc = (cx, cy, r, a0, sweep) => {
    const k = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
    let s = 'M' + pt(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    for (let i = 1; i <= k; i++) { const a = a0 + sweep * i / k; s += 'L' + pt(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    return s;
  };
  for (const e of ents) {
    if (!e || typeof e !== 'object') continue;
    if (e.type === 'line' && [e.x1, e.y1, e.x2, e.y2].every(fin)) d.push('M' + pt(e.x1, e.y1) + 'L' + pt(e.x2, e.y2));
    else if (e.type === 'circle' && [e.x, e.y, e.r].every(fin) && e.r > 0) d.push(arc(e.x, e.y, e.r, 0, 2 * Math.PI));
    else if (e.type === 'arc' && [e.x, e.y, e.r, e.a0, e.a1].every(fin) && e.r > 0) {
      const sweep = (((e.a1 - e.a0) % 360) + 360) % 360 || 360;
      d.push(arc(e.x, e.y, e.r, e.a0 * Math.PI / 180, sweep * Math.PI / 180));
    } else if (e.type === 'poly' && Array.isArray(e.pts)) {
      const p = e.pts.slice(0, 2000).filter((q) => Array.isArray(q) && fin(q[0]) && fin(q[1]));
      if (p.length < 2) continue;
      let s = 'M' + pt(p[0][0], p[0][1]);
      for (let i = 0; i < (e.closed ? p.length : p.length - 1); i++) {
        const a = p[i], b = p[(i + 1) % p.length], bulge = fin(a[2]) ? a[2] : 0, ch = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ang = 4 * Math.atan(bulge);
        if (bulge && ch > 0 && Math.abs(ang) > 1e-9) {
          const r = ch / (2 * Math.sin(Math.abs(ang) / 2)), h = r * Math.cos(ang / 2) * Math.sign(ang);
          const cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) / ch * h, cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) / ch * h;
          const a0 = Math.atan2(a[1] - cy, a[0] - cx), k = Math.max(4, Math.ceil(Math.abs(ang) / (Math.PI / 18)));
          for (let j = 1; j <= k; j++) s += 'L' + pt(cx + r * Math.cos(a0 + ang * j / k), cy + r * Math.sin(a0 + ang * j / k));
        } else s += 'L' + pt(b[0], b[1]);
      }
      d.push(s);
    }
  }
  if (!d.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of xs) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  for (const y of ys) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, pad = Math.max(w, h) * 0.04;
  if (!(Math.max(w, h) > 0)) return null;
  const k = 600 / Math.max(w, h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n((w + 2 * pad) * k)}" height="${n((h + 2 * pad) * k)}" viewBox="${n(x0 - pad)} ${n(-y1 - pad)} ${n(w + 2 * pad)} ${n(h + 2 * pad)}"><path d="${d.join('')}" fill="none" stroke="#111" stroke-width="${n(Math.max(w, h) / 300)}" stroke-linejoin="round"/></svg>`;
}

/* ---- the source ---- */
export class FolderSource {
  constructor(folder) { this.folder = folder; this.cards = []; this.folders = []; this.skipped = 0; this.over = 0; }

  /** → { cards, folders, skipped, over }: folders are the real directories, up to four levels. */
  async scan() {
    const cards = [], folders = [];
    let skipped = 0, over = 0, files = 0;
    const walk = async (rel, level) => {
      let ents;
      try { ents = await this.folder.list(rel); } catch (e) { if (!rel) throw e; return; }
      ents.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      const names = new Set(ents.filter((e) => !e.dir).map((e) => low(e.name).replace(EXT, '')));
      for (const e of ents) {
        if (e.name.startsWith('.')) continue;
        const path = join(rel, e.name);
        if (e.dir) { if (level < DEPTH && folders.length < MAX_DIRS) { folders.push(path); await walk(path, level + 1); } continue; }
        if (!/\.json$/i.test(e.name)) continue;
        if (cards.length >= MAX_OBJECTS || files >= MAX_FILES) { over++; continue; }
        files++;
        let text;
        try { text = await this.folder.read(path, MAX_BYTES); } catch { skipped++; continue; }
        if (text === null) { over++; continue; }
        const item = readItemText(text);
        if (!item) { skipped++; continue; }
        const stem = e.name.replace(EXT, '');
        const copy = COPY_MARKS.some((m) => m.test(stem) && names.has(low(stem.replace(m, '').replace(/\.item$/i, ''))));
        cards.push(this.cardOf(path, item, copy));
      }
    };
    await walk('', 0);
    Object.assign(this, { cards, folders, skipped, over });
    return { cards, folders, skipped, over };
  }

  cardOf(path, item, copy = false) {
    return { src: 'folder', id: path, uuid: path, name: str(item.name) || baseName(path).replace(EXT, ''), maker: str(item.maker), model: str(item.model), category: str(item.category),
      version: Number.isInteger(item.version) && item.version > 0 ? item.version : 1, folder: parentOf(path), file: baseName(path), mark: copy ? 'copy' : '', svg: planSvg(item) };
  }

  /** The object file as it is now (read again each time). */
  async item(card) {
    let text;
    try { text = await this.folder.read(card.id, MAX_BYTES); } catch { throw new Error('gone'); }
    const item = text === null ? null : readItemText(text);
    if (!item) throw new Error(text === null ? 'big' : 'bad');
    return item;
  }

  /** The names in a folder now, lower case. A folder that is not there yet has none. */
  async taken(rel) {
    try { return new Set((await this.folder.list(rel)).map((e) => low(e.name))); } catch { return new Set(); }
  }
  /** "name.item.json", or "name (2).item.json" … : nothing in `rel` has it, whatever its capitals. */
  async freeName(rel, stem, ext) {
    const names = await this.taken(rel);
    for (let i = 1; i < 10000; i++) {
      const name = stem + (i > 1 ? ' (' + i + ')' : '') + ext;
      if (!names.has(low(name))) return name;
    }
    throw new Error('exists');
  }

  /** A new object file, never over one that is there. → its path. */
  async keep(item, sourceName = '', folder = '') {
    const stem = safeName(item?.name) || safeName(String(sourceName).replace(EXT, '')) || 'object';
    const text = JSON.stringify(item, null, 1);
    if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('big');
    // "(1)" is what a sync program writes on a clash copy, so our own numbering starts at (2)
    let name = await this.freeName(folder, stem, '.item.json');
    for (let i = 0; i < 5; i++) {   // asked again just before the write: a sync program may have brought a file meanwhile
      const again = await this.freeName(folder, stem, '.item.json');
      if (again === name) break;
      name = again;
    }
    const path = join(folder, name);
    await this.folder.write(path, text);
    return path;
  }

  async remove(card) { try { await this.folder.remove(card.id); } catch { throw new Error('gone'); } }

  async moveTo(card, folder) {
    if (folder === card.folder) return card.id;
    const ext = (EXT.exec(card.file) || ['.json'])[0];
    const to = join(folder, await this.freeName(folder, card.file.slice(0, -ext.length), ext));
    await this.folder.move(card.id, to);
    return to;
  }

  async newFolder(parent, name) {
    const n = safeName(name, 40);
    if (!n || /[/\\]/.test(name)) throw new Error('bad');
    if (parent && parent.split('/').length >= DEPTH) throw new Error('deep');
    if ((await this.taken(parent)).has(low(n))) throw new Error('exists');
    const path = join(parent, n);
    await this.folder.mkdir(path);
    return path;
  }

  /** Move every object and folder under `from` by `re`, then take away the old folders that are empty. */
  async reroot(from, re) {
    const dirs = this.folders.filter((p) => within(p, from));
    for (const p of dirs) { const t = re(p); if (t && t !== p) await this.folder.mkdir(t); }
    for (const c of this.cards.filter((k) => k.folder && within(k.folder, from))) {
      const to = re(c.folder), ext = (EXT.exec(c.file) || ['.json'])[0];
      if (to !== c.folder) await this.folder.move(c.id, join(to, await this.freeName(to, c.file.slice(0, -ext.length), ext)));
    }
    let left = 0;
    for (const p of dirs.sort((a, b) => b.split('/').length - a.split('/').length)) {
      if (re(p) === p) continue;
      try { await this.folder.remove(p); } catch { left++; }   // it holds files that are not objects: they stay where they are
    }
    return left;
  }

  /** Rename or move a folder to the path `to`. → the number of old folders that stayed (they hold other files). */
  async moveFolder(from, to) {
    if (from === to) return 0;
    if (!from || !to) throw new Error('bad');
    if (within(to, from)) throw new Error('inside');
    const deepest = Math.max(...this.folders.filter((p) => within(p, from)).map((p) => p.split('/').length), from.split('/').length);
    if (deepest - from.split('/').length + to.split('/').length > DEPTH) throw new Error('deep');
    if ((await this.taken(parentOf(to))).has(low(baseName(to)))) throw new Error('exists');
    return this.reroot(from, (p) => (within(p, from) ? to + p.slice(from.length) : p));
  }
  async renameFolder(path, name) {
    const n = safeName(name, 40);
    if (!n || /[/\\]/.test(name)) throw new Error('bad');
    return this.moveFolder(path, join(parentOf(path), n));
  }

  /** Remove a folder, not its objects: they go up one level, and folders inside it with them. A folder of the same name up there takes them in. */
  async removeFolder(path) {
    const up = parentOf(path);
    return this.reroot(path, (p) => (p === path ? up : within(p, path) ? join(up, p.slice(path.length + 1)) : p));
  }
}

/* ---- adapters ---- */
const decode = (bytes) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const parts = (rel) => {
  const p = String(rel).split('/').filter((s) => s !== '');
  if (p.some((s) => s === '.' || s === '..' || s.includes('\\'))) throw new Error('bad');
  return p;
};
/** write, read back, and only then remove the old file; a failure removes nothing but what was just written */
async function moveFile(f, from, to) {
  if (from === to) return;
  const text = await f.read(from, Infinity);
  const at = parentOf(to);
  if ((await f.list(at).catch(() => [])).some((e) => low(e.name) === low(baseName(to)))) throw new Error('exists');
  await f.write(to, text);
  let back = null; try { back = await f.read(to, Infinity); } catch { back = null; }
  if (back !== text) throw new Error('write');
  await f.remove(from);
}

export function handleFolder(dir) {
  const walk = async (p, create = false) => { let d = dir; for (const s of p) d = await d.getDirectoryHandle(s, { create }); return d; };
  const f = {
    name: dir.name,
    async list(rel) {
      const out = [];
      for await (const [name, h] of (await walk(parts(rel))).entries()) if (!name.startsWith('.') && !name.endsWith('.crswap')) out.push({ name, dir: h.kind === 'directory' });
      return out;
    },
    async read(rel, max = MAX_BYTES) {
      const p = parts(rel), file = await (await (await walk(p.slice(0, -1))).getFileHandle(p.at(-1))).getFile();
      return file.size > max ? null : decode(await file.arrayBuffer());
    },
    async write(rel, text) {
      const p = parts(rel), h = await (await walk(p.slice(0, -1), true)).getFileHandle(p.at(-1), { create: true });
      const w = await h.createWritable();
      try { await w.write(new TextEncoder().encode(text)); await w.close(); } catch (e) { try { await w.abort(); } catch { /* closed */ } throw e; }
    },
    async remove(rel) { const p = parts(rel); await (await walk(p.slice(0, -1))).removeEntry(p.at(-1)); },
    async mkdir(rel) { await walk(parts(rel), true); },
    move: (from, to) => moveFile(f, from, to),
  };
  return f;
}

/** The desktop app: its own readFile / writeFile (makes the folders) / removeFile / listDir. It has no call that makes or removes a folder, so a new
 *  folder holds a hidden mark file, and a folder left empty is not listed. */
export function desktopFolder(bridge, path) {
  const sep = path.includes('\\') && !path.includes('/') ? '\\' : '/';
  const root = path.length > 1 && path.endsWith(sep) ? path.slice(0, -1) : path;
  const abs = (rel) => [root, ...parts(rel)].join(sep);
  const MARK = '.cc-folder';
  const shows = async (rel, level) => {
    for (const e of (await bridge.listDir(abs(rel))) || []) {
      if (!e.dir) { if (e.name === MARK || !e.name.startsWith('.')) return true; } else if (level < DEPTH && !e.name.startsWith('.') && await shows(join(rel, e.name), level + 1)) return true;
    }
    return false;
  };
  const f = {
    name: root.split(sep).filter(Boolean).pop() || root,
    async list(rel) {
      const out = [];
      for (const e of (await bridge.listDir(abs(rel))) || []) {
        if (!e || !e.name || e.name.startsWith('.')) continue;
        if (e.dir && !(await shows(join(rel, e.name), 1))) continue;
        out.push({ name: e.name, dir: !!e.dir });
      }
      return out;
    },
    async read(rel, max = MAX_BYTES) {
      const bytes = await bridge.readFile(abs(rel));
      return bytes.length > max ? null : decode(bytes);
    },
    async write(rel, text) { await bridge.writeFile(abs(rel), new TextEncoder().encode(text)); },
    async remove(rel) {
      let ents = null; try { ents = await bridge.listDir(abs(rel)); } catch { ents = null; }
      if (!ents) { if (!(await bridge.removeFile(abs(rel)))) throw new Error('gone'); return; }
      if (ents.some((e) => e.name !== MARK)) throw new Error('write');
      if (ents.length) await bridge.removeFile(abs(join(rel, MARK)));
    },
    async mkdir(rel) { await bridge.writeFile(abs(join(rel, MARK)), new Uint8Array(0)); },
    move: (from, to) => moveFile(f, from, to),
  };
  return f;
}

/** A folder in memory, for tests: `files` rel → text. Names are exact (as on a disk that tells capitals apart). */
export function memoryFolder(files = {}, name = 'memory') {
  const map = new Map(Object.entries(files)), dirs = new Set(['']);
  const addDirs = (p) => { const s = p.split('/'); for (let i = 1; i <= s.length; i++) dirs.add(s.slice(0, i).join('/')); };
  for (const k of map.keys()) if (parentOf(k)) addDirs(parentOf(k));
  const f = {
    name, files: map, dirs,
    async list(rel) {
      if (!dirs.has(rel)) throw new Error('gone');
      return [...[...dirs].filter((d) => d && parentOf(d) === rel).map((d) => ({ name: baseName(d), dir: true })), ...[...map.keys()].filter((k) => parentOf(k) === rel).map((k) => ({ name: baseName(k), dir: false }))].filter((e) => !e.name.startsWith('.'));
    },
    async read(rel, max = MAX_BYTES) { if (!map.has(rel)) throw new Error('gone'); const t = map.get(rel); return t.length > max ? null : t; },
    async write(rel, text) { if (parentOf(rel)) addDirs(parentOf(rel)); map.set(rel, text); },
    async remove(rel) {
      if (map.delete(rel)) return;
      if (!dirs.has(rel) || [...map.keys(), ...dirs].some((k) => k.startsWith(rel + '/'))) throw new Error('gone');
      dirs.delete(rel);
    },
    async mkdir(rel) { addDirs(rel); },
    move: (from, to) => moveFile(f, from, to),
  };
  return f;
}
