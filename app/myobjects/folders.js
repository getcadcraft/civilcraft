/* SPDX-License-Identifier: Apache-2.0 */
/**
 * folders.js: the folder tree of "My objects" (0.14 MW.503), DOM-free and server-free (tools/modelcraft-test/test-myobjects-folders.mjs).
 * A folder is a path "Kitchen/Sinks" (up to 4 levels, each 1-40 characters: the same rule as the server's filing, LibraryPrivate::cleanFolder).
 * An object's folder is a path string ("" = top level). Every plan* function returns the list of {uuid, folder} changes to send; nothing is changed here.
 */
export const DEPTH = 4, PART = 40;

/** "Kitchen / Sinks/" → "Kitchen/Sinks"; null when it is not a folder (too deep, a part too long); "" for the top level. */
export function cleanPath(s) {
  const parts = String(s ?? '').split('/').map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p !== '');
  if (parts.length > DEPTH || parts.some((p) => [...p].length > PART)) return null;
  return parts.join('/');
}
export const baseName = (p) => String(p).split('/').pop();
export const parentOf = (p) => String(p).split('/').slice(0, -1).join('/');
export const join = (a, b) => (a ? a + '/' : '') + b;
export const depthOf = (p) => (p ? String(p).split('/').length : 0);
/** true when `p` is `root` or inside it */
export const within = (p, root) => !!root && (p === root || String(p).startsWith(root + '/'));

/** A part has no "/" and is a valid name: → the clean name or null. */
export function cleanName(s) {
  const n = String(s ?? '').replace(/\s+/g, ' ').trim();
  return n && !n.includes('/') && [...n].length <= PART ? n : null;
}

/** All folder paths in use or empty, with the ones above them, sorted by name. */
export function folderPaths(cards, empties = []) {
  const set = new Set();
  const add = (p) => { const parts = String(p || '').split('/').filter(Boolean); for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/')); };
  for (const c of cards) add(c.folder);
  for (const e of empties) add(e);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** → { path:'', name:'', children:[node], objects:[card] } (children and objects sorted by name) */
export function buildTree(cards, empties = []) {
  const root = { path: '', name: '', children: [], objects: [] }, nodes = new Map([['', root]]);
  for (const p of folderPaths(cards, empties)) {
    const n = { path: p, name: baseName(p), children: [], objects: [] };
    nodes.set(p, n); nodes.get(parentOf(p)).children.push(n);
  }
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' });
  for (const c of cards) (nodes.get(c.folder || '') || root).objects.push(c);
  for (const n of nodes.values()) { n.objects.sort(byName); n.children.sort(byName); }
  return root;
}
/** Objects in a folder and every folder inside it. */
export const objectsIn = (cards, path) => cards.filter((c) => within(c.folder || '', path));

/** Move one object into a folder ("" = top level). */
export function planMoveObject(cards, uuid, folder) {
  const f = cleanPath(folder), c = cards.find((x) => x.uuid === uuid);
  if (f === null || !c) return { error: 'folder' };
  return (c.folder || '') === f ? { changes: [] } : { changes: [{ uuid, folder: f }] };
}
/** Re-root every path under `from` to `to` (rename and move are the same thing); empties follow. */
export function planMoveFolder(cards, from, to, empties = []) {
  const f = cleanPath(from), t = cleanPath(to);
  if (!f || t === null || !t) return { error: 'folder' };
  if (f === t) return { changes: [], empties: empties.slice(), map: (p) => p };
  if (within(t, f)) return { error: 'inside' };               // a folder cannot go into itself
  const re = (p) => (within(p, f) ? t + p.slice(f.length) : p);
  const all = folderPaths(cards, empties);
  if (all.includes(t) && t !== f) return { error: 'exists' };
  if (all.filter((p) => within(p, f)).some((p) => depthOf(re(p)) > DEPTH)) return { error: 'deep' };
  const changes = cards.filter((c) => within(c.folder || '', f)).map((c) => ({ uuid: c.uuid, folder: re(c.folder) }));
  return { changes, empties: empties.map(re), map: re };
}
/** Drag a folder into another ("" = top level): it keeps its own name. */
export function planDropFolder(cards, from, into, empties = []) {
  return planMoveFolder(cards, from, join(cleanPath(into) || '', baseName(from)), empties);
}
/** Remove a folder, not its objects: they go up to its parent; folders inside it go up a level with them. */
export function planRemoveFolder(cards, path, empties = []) {
  const f = cleanPath(path); if (!f) return { error: 'folder' };
  const up = parentOf(f), re = (p) => (p === f ? up : within(p, f) ? join(up, p.slice(f.length + 1)) : p);
  const changes = cards.filter((c) => within(c.folder || '', f)).map((c) => ({ uuid: c.uuid, folder: re(c.folder) }));
  return { changes, empties: empties.filter((e) => e !== f).map(re), map: re };
}
/** Search all objects: name, maker, model, category or folder (every word must be in one of them). → [{ card, folder }] */
export function search(cards, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return cards.filter((c) => { const hay = [c.name, c.maker, c.model, c.category, c.folder].join(' \n ').toLowerCase(); return words.every((w) => hay.includes(w)); });
}
/** Empty folders that are still empty (an object arrived in some: they are real folders now). */
export const stillEmpty = (cards, empties) => empties.filter((e) => !cards.some((c) => within(c.folder || '', e)));
