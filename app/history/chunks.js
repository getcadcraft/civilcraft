/* SPDX-License-Identifier: Apache-2.0 */
/**
 * chunks.js — a JSON document cut into chunks (0.10 PERF.21 / PERF.24). Host-free: no DOM, no app code.
 *
 * Undo by whole-document JSON costs the document's size at every edit and keeps a copy of it per step. Here the document
 * is cut into chunks, each one string: a top-level key is one chunk, and a top-level array of objects with an `id` is one
 * chunk per element plus one for the order. An edit then changes a few chunks; a history step and an autosave write hold
 * only those.
 *
 *   key             chunk
 *   `k:<name>`      the whole value of top-level key <name>
 *   `o:<name>`      the ids of array <name>, in order (a JSON array of strings)
 *   `e:<name>:<id>` one element of array <name> (when its elements have unique ids)
 *   `#keys`         the order of the top-level keys (JSON array)
 *
 * `spec` (all optional):
 *   arrays  { name: 'id' }   top-level arrays cut per element, by that property (members: 'id')
 *   autoArrays 'id'          every top-level array is cut per element by that property (when its elements have unique ones)
 *   view    (state) => object   what is cut (default: the state itself): a state that keeps display settings or caches
 *                          outside its history returns the part that is history
 *   revive  (key, value, state) => value   after a chunk is parsed back into `state` (a cache the chunk does not hold)
 *   blobs   ['mesh']         properties of an element that hold long strings (an opened mesh as base64): their text is written once and
 *                            used again while the strings are the same ones, so a step costs nothing for a mesh it did not change
 *
 * join(split(x)) deep-equals JSON.parse(JSON.stringify(view(x))): the same values, the same key order.
 */

export const KEYS = '#keys';
const NAME_OK = /^[A-Za-z0-9_$-]{1,60}$/;

const idOf = (e, prop) => {
  const v = e && typeof e === 'object' && !Array.isArray(e) ? e[prop] : undefined;
  return typeof v === 'string' && v !== '' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
};

/** The ids of `arr` when every element is an object with a unique id, else null (the array stays one chunk). */
function idsOf(arr, prop) {
  const ids = new Array(arr.length), seen = new Set();
  for (let i = 0; i < arr.length; i++) {
    const id = idOf(arr[i], prop);
    if (id === null || seen.has(id)) return null;
    seen.add(id); ids[i] = id;
  }
  return ids;
}

const eKey = (name, id) => 'e:' + name + ':' + id;
// `arrays: { name: 'id' }` names the lists cut per element; `autoArrays: 'id'` cuts every top-level list (a list without unique ids stays one chunk anyway)
const idProp = (spec, name) => (spec.arrays && spec.arrays[name]) || spec.autoArrays || null;
const isByIdArray = (spec, name, v) => Array.isArray(v) && NAME_OK.test(name) && !!idProp(spec, name);

// ---- long strings held by an element (spec.blobs) ----
const BLOB_AT = 1e5;            // a string this long (or more) makes its object worth keeping
const TEXTS = new WeakMap();    // the blob object → { rest, big, head, full }
const MARK = '\u0001blob\u0001';

/** The long strings of `o` and the JSON of everything else in it, or null when it holds none. */
function blobShape(o) {
  if (!o || typeof o !== 'object') return null;
  const big = [], rest = [];
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === 'string' && v.length >= BLOB_AT) { big.push(v); rest.push([k]); } else rest.push([k, v]);
  }
  return big.length ? { big, rest: JSON.stringify(rest) } : null;
}
const sameShape = (c, s) => !!c && c.rest === s.rest && c.big.length === s.big.length && c.big.every((v, i) => v === s.big[i]);
const headOf = (el, prop) => JSON.stringify(el, function (k, v) { return this === el && k === prop ? MARK : v; });

/** JSON.stringify(el), byte for byte; an element with a long blob gives the very string it gave last time while nothing in it changed. */
function chunkText(el, spec) {
  if (spec.blobs && el && typeof el === 'object') {
    for (const prop of spec.blobs) {
      const o = el[prop], shape = blobShape(o);
      if (!shape) continue;
      const head = headOf(el, prop), mark = JSON.stringify(MARK), at = head.indexOf(mark);
      if (at < 0) break;
      let c = TEXTS.get(o);
      if (!sameShape(c, shape)) c = null;
      if (c && c.head === head) return c.full;
      // the blob's own text is cut out of the last string (no second copy is held) or written now
      const text = c ? c.full.slice(c.at, c.at + c.len) : JSON.stringify(o);
      const full = head.slice(0, at) + text + head.slice(at + mark.length);
      TEXTS.set(o, { ...shape, head, full, at, len: text.length });
      return full;
    }
  }
  return JSON.stringify(el);
}

/** After an element was read back from `str`: keep that string for it, so it is not written (and held) a second time. */
function keepText(el, str, spec) {
  if (!spec.blobs || !el || typeof el !== 'object') return;
  for (const prop of spec.blobs) {
    const o = el[prop], shape = blobShape(o);
    if (!shape) continue;
    const head = headOf(el, prop), mark = JSON.stringify(MARK), at = head.indexOf(mark), len = str.length - head.length + mark.length;
    if (at >= 0 && len > 0 && str.startsWith(head.slice(0, at)) && str.endsWith(head.slice(at + mark.length))) TEXTS.set(o, { ...shape, head, full: str, at, len });
    return;
  }
}

/** Calls fn(key, string) for every chunk of `state` (no list is built: a big state is cut in one pass). */
export function eachChunk(state, spec, fn) {
  const src = spec.view ? spec.view(state) : state;
  const names = Object.keys(src);
  fn(KEYS, JSON.stringify(names));
  for (const name of names) {
    const v = src[name];
    const ids = isByIdArray(spec, name, v) ? idsOf(v, idProp(spec, name)) : null;
    if (!ids) { const s = JSON.stringify(v); if (s !== undefined) fn('k:' + name, s); continue; }
    fn('o:' + name, JSON.stringify(ids));
    const pre = 'e:' + name + ':';
    for (let i = 0; i < v.length; i++) fn(pre + ids[i], chunkText(v[i], spec));
  }
}

/** Every chunk of `state` as [key, string] pairs. */
export function split(state, spec = {}) {
  const out = [];
  eachChunk(state, spec, (k, s) => { out.push([k, s]); });
  return out;
}

/**
 * The chunks named in `keys` only, as a Map key → string (null = that chunk is not in the state now). The element index of an
 * array is built once per call (pointers, no serializing). A key that is no chunk of the state's present shape gives null.
 */
// perf-finish-11 (PERF.21, the civil lane's Inbox): the id index of a by-id list is kept between calls, per array object, so a hinted edit IN PLACE of a few
// elements of a 20,000-element list does not rebuild it (7 ms a step). It is used only when the hint names no structural chunk of that list (`o:` / `k:`),
// the array is the same object of the same length, and every element the hint names is still at its indexed place with that id; anything else (a list that
// grew, shrank, was reordered or replaced, an id that moved or changed) rebuilds the index from the whole list, as every call did before. A hint names every
// chunk that changed (ChunkHistory's contract: Project.verifyHints checks it), so elements it does not name kept their ids and the index stays true.
const INDEX = new WeakMap();   // array → { prop, len, ids, pos: Map id → index }
function freshIndex(arr, prop) {
  const ids = idsOf(arr, prop);
  if (!ids) { INDEX.delete(arr); return null; }
  const pos = new Map(); for (let i = 0; i < ids.length; i++) pos.set(ids[i], i);
  const c = { prop, len: arr.length, ids, pos }; INDEX.set(arr, c); return c;
}
export function serializeKeys(state, spec, keys) {
  const src = spec.view ? spec.view(state) : state;
  const out = new Map(), idx = new Map();
  const wanted = new Map();   // list name → the element ids the hint names, or true when it names the list's order or its whole value
  for (const key of keys) {
    const kind = key.slice(0, 2);
    if (kind === 'o:' || kind === 'k:') wanted.set(key.slice(2), true);
    else if (kind === 'e:') { const rest = key.slice(2), c = rest.indexOf(':'), name = rest.slice(0, c); const w = wanted.get(name); if (w !== true) { if (w) w.push(rest.slice(c + 1)); else wanted.set(name, [rest.slice(c + 1)]); } }
  }
  const index = (name) => {
    let m = idx.get(name);
    if (!m) {
      const arr = src[name];
      let c = null;
      if (isByIdArray(spec, name, arr)) {
        const prop = idProp(spec, name), w = wanted.get(name);
        c = INDEX.get(arr);
        const ok = c && c.prop === prop && c.len === arr.length && Array.isArray(w) && w.every((id) => { const i = c.pos.get(id); return i !== undefined && idOf(arr[i], prop) === id; });
        if (!ok) c = freshIndex(arr, prop);
      }
      m = c ? { ids: c.ids, has: (id) => c.pos.has(id), get: (id) => arr[c.pos.get(id)] } : { ids: null };
      idx.set(name, m);
    }
    return m;
  };
  for (const key of keys) {
    if (key === KEYS) { out.set(key, JSON.stringify(Object.keys(src))); continue; }
    const kind = key.slice(0, 2), rest = key.slice(2);
    if (kind === 'k:') {
      const v = src[rest];
      const m = v !== undefined && isByIdArray(spec, rest, v) ? index(rest) : null;
      out.set(key, v === undefined || (m && m.ids) ? null : JSON.stringify(v));
    } else if (kind === 'o:') {
      const m = src[rest] !== undefined ? index(rest) : null;
      out.set(key, m && m.ids ? JSON.stringify(m.ids) : null);
    } else if (kind === 'e:') {
      const c = rest.indexOf(':'), name = rest.slice(0, c), id = rest.slice(c + 1);
      const m = src[name] !== undefined ? index(name) : null;
      out.set(key, m && m.ids && m.has(id) ? chunkText(m.get(id), spec) : null);
    }
  }
  return out;
}

/** Chunks (Map key → string) back into a state. */
export function join(chunks, spec = {}) {
  const get = (k) => chunks.get(k);
  const keys = JSON.parse(get(KEYS) || '[]');
  const out = {};
  for (const name of keys) {
    const k = get('k:' + name);
    if (k !== undefined && k !== null) { out[name] = JSON.parse(k); continue; }
    const o = get('o:' + name);
    if (o === undefined || o === null) continue;
    out[name] = JSON.parse(o).map((id) => JSON.parse(get(eKey(name, id))));
  }
  return out;
}

/**
 * Put changed chunks into `state` in place (top-level values are replaced; elements of an array that did not change keep
 * their objects). `set` Map key → string, `del` Set of keys; `all` Map of every chunk after the change (the order chunk is
 * read from it). The key order of the state follows `#keys`.
 */
export function apply(state, spec, set, del, all) {
  const touched = new Set();
  const edits = new Map();   // array name → { set: Map id → string, del: Set id }
  const arr = (name) => { let m = edits.get(name); if (!m) edits.set(name, m = { set: new Map(), del: new Set(), order: false }); return m; };
  const target = state;   // `view` only decides what is cut; the chunks go back into the state itself
  const put = (name, v) => { target[name] = spec.revive ? spec.revive('k:' + name, v, state) : v; touched.add(name); };
  for (const [key, str] of set) {
    const kind = key.slice(0, 2), rest = key.slice(2);
    if (kind === 'k:') put(rest, JSON.parse(str));
    else if (kind === 'o:') arr(rest).order = true;
    else if (kind === 'e:') { const c = rest.indexOf(':'); arr(rest.slice(0, c)).set.set(rest.slice(c + 1), str); }
  }
  for (const key of del) {
    const kind = key.slice(0, 2), rest = key.slice(2);
    if (kind === 'k:') { if (!(('o:' + rest) in objOf(all))) { delete target[rest]; touched.add(rest); } }
    else if (kind === 'o:') arr(rest).order = true;
    else if (kind === 'e:') { const c = rest.indexOf(':'); arr(rest.slice(0, c)).del.add(rest.slice(c + 1)); }
  }
  for (const [name, m] of edits) {
    const o = all.get('o:' + name);
    if (o === undefined || o === null) {                // the array is one chunk now (its k: chunk was set) or gone
      if (!all.has('k:' + name) && name in target) { delete target[name]; touched.add(name); }   // gone: an undo of the edit that made the key
      continue;
    }
    const cur = Array.isArray(target[name]) && !set.has('k:' + name) ? target[name] : [];
    const byId = new Map();
    const prop = idProp(spec, name);
    for (const e of cur) { const id = idOf(e, prop); if (id !== null) byId.set(id, e); }
    for (const id of m.del) byId.delete(id);
    for (const [id, str] of m.set) { const e = JSON.parse(str); keepText(e, str, spec); byId.set(id, e); }
    target[name] = JSON.parse(o).map((id) => {
      let e = byId.get(id);
      if (e === undefined) { const str = all.get(eKey(name, id)); e = JSON.parse(str); keepText(e, str, spec); }   // an element the state did not hold (a chunk set for it was not part of this change)
      return spec.revive ? spec.revive(eKey(name, id), e, state) : e;
    });
    touched.add(name);
  }
  const order = all.get(KEYS);
  if (order !== undefined && order !== null && (set.has(KEYS) || touched.size)) {
    // the keys the chunks know follow `#keys`; a key they do not know (kept outside the history) stays, after them
    const want = JSON.parse(order), have = Object.keys(target);
    const rest = have.filter((k) => !want.includes(k)), inOrder = have.filter((k) => want.includes(k));
    const wanted = want.filter((k) => k in target);
    if (wanted.some((k, i) => k !== inOrder[i]) || inOrder.length !== wanted.length) {
      const held = {};
      for (const k of have) held[k] = target[k];
      for (const k of have) delete target[k];
      for (const k of wanted) target[k] = held[k];
      for (const k of rest) target[k] = held[k];
    }
  }
  return state;
}

const objOf = (m) => { const o = {}; for (const k of m.keys()) o[k] = 1; return o; };

/** Bytes a chunk takes (UTF-16 strings). */
/** Bytes a chunk takes: a string as UTF-16, a Blob or typed array by its size (an extra chunk may hold one). */
export const chunkBytes = (s) => (!s ? 0 : typeof s === 'string' ? s.length * 2 : s.size || s.byteLength || 0);
