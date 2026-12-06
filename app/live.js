/* SPDX-License-Identifier: Apache-2.0 */
/**
 * live.js — CivilCraft's Studio Live adapter (0.5 LV.22, session live-apps; spec docs/STUDIO-LIVE-SPEC.md § 4, keys and
 * `touched` rules docs/LIVE-PROTOCOL.md § 6). DOM-free: tools/live-apps-test/test-state-apps-live.mjs drives it in Node
 * with CivilCraft's own Project (project.js) against the real session server.
 *
 *   const live = createLive(() => project)   → the adapter (spec § 4);  live.bind(client) / live.unbind()
 *   createLiveAdapter({ host })              → Studio's entry point, for window.civilcraft
 *
 * The document is the project's state (as its own undo copies keep it: without the surface's TIN and the display
 * settings) plus its points (held outside those copies, they can be 100 000+). Every edit is one undo step with a copy
 * before it (project.change, editPoints, editGis, setTin); the ops are the difference, through the state core:
 * alignments, pads, feature lines, parcels, GIS layers and maps merge per item and field; points per point number;
 * the surface's own settings (groups, breaklines, boundary…) per field. The TIN is never sent: every window builds it from
 * the points and breaklines. Not shared: GIS layers' features, map pictures, grid shift files and a grid surface loaded
 * from a file (they stay in the window that loaded them). Ids: each person's new objects number from their own range
 * (client c: c × 1e6 + n); `seq` is personal.
 */

import { pack, unpack } from './live-client.js';
import { t } from './i18n.js';
import { attachPresence, pointsBox } from './live-presence.js';

export const SCHEMA = 1;
export const ID_BLOCK = 1e6;
// ---- the state-diff core (the same in ModelCraft's, CivilCraft's and DetailCraft's live.js; session live-apps) -----------
/**
 * stateCore(cfg) → { diff(a, b), apply(root, ops), invert(root, ops), touched(ops, root), keyOf(path) }
 * A document is plain JSON. cfg:
 *   lists    { 'defs': 'id', 'defs/*\/insts': 'id', … }  arrays of objects merged per item (path pattern → id field; * = an item)
 *   atomic   { 'defs/*': { geo: ['verts', 'edges', 'faces'] } }  fields that only make sense together: one structural op
 *   personal ['nextId', 'defs/*\/next']                       never sent (each window's own counters)
 *   depth    how deep plain objects outside lists are merged field by field (default 3)
 * Ops (paths are arrays; an item in a list is '#<id>'):
 *   {o:'add', path, id, v, at}  an item created at its place      key e:<path>/#<id> (c)
 *   {o:'del', path, id}         an item removed                     (d)
 *   {o:'put', path, v | x:1}    one value (x: removed)              in an item: e:<item> field <rest> (p); else meta:<path> (p)
 *   {o:'atom', path, v}         an atomic group of an item          e:<item> (s)
 *   {o:'ord', path, v:[ids]}    a list's order                      meta:<path>.order (p)
 */
function stateCore(cfg) {
  const lists = cfg.lists || {}, atomic = cfg.atomic || {}, personal = new Set(cfg.personal || []), depth = cfg.depth ?? 3;
  const clone = (v) => (v === undefined || v === null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)));
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const pat = (path) => path.map((s) => (s[0] === '#' ? '*' : s)).join('/');
  const listId = (path) => lists[pat(path)];
  const isPersonal = (path) => personal.has(pat(path));
  const idOf = (x, f) => (x && typeof x === 'object' ? x[f] : undefined);
  const uniqueIds = (arr, f) => { const s = new Set(); for (const x of arr) { const k = idOf(x, f); if (k === undefined || k === null || s.has(k)) return false; s.add(k); } return true; };
  /** An item's value without its personal fields. */
  function strip(path, v) {
    if (!plain(v)) return clone(v);
    const o = {};
    for (const [k, x] of Object.entries(v)) if (!isPersonal([...path, k])) o[k] = plain(x) || Array.isArray(x) ? strip([...path, k], x) : x;
    return o;
  }

  function diff(a, b, path = [], out = { mid: [], post: [] }, lvl = 0) {
    const f = listId(path);
    if (f && Array.isArray(a) && Array.isArray(b) && uniqueIds(a, f) && uniqueIds(b, f)) {
      const A = new Map(a.map((x) => [x[f], x])), B = new Map(b.map((x) => [x[f], x]));
      // removals first, then additions at their final places (ascending): that rebuilds b exactly
      for (const [id] of A) if (!B.has(id)) out.mid.push({ o: 'del', path, id });
      b.forEach((x, at) => { if (!A.has(x[f])) out.mid.push({ o: 'add', path, id: x[f], v: strip([...path, '#' + x[f]], x), at }); });
      for (const x of b) if (A.has(x[f])) item([...path, '#' + x[f]], A.get(x[f]), x, out);
      const was = a.map((x) => x[f]).filter((id) => B.has(id)), now = b.map((x) => x[f]).filter((id) => A.has(id));
      if (was.join('\u0000') !== now.join('\u0000')) out.post.push({ o: 'ord', path, v: b.map((x) => x[f]) });
      return out;
    }
    if (plain(a) && plain(b) && lvl < depth) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const p = [...path, k];
        if (isPersonal(p) || same(a[k], b[k])) continue;
        if (b[k] === undefined) out.mid.push({ o: 'put', path: p, x: 1 });
        else if (a[k] === undefined) out.mid.push({ o: 'put', path: p, v: strip(p, b[k]) });
        else diff(a[k], b[k], p, out, lvl + 1);
      }
      return out;
    }
    if (!same(a, b)) out.mid.push(b === undefined ? { o: 'put', path, x: 1 } : { o: 'put', path, v: strip(path, b) });
    return out;
  }
  /** One item of a list, both sides: its atomic groups, then its fields (lists inside it merge per item too). */
  function item(path, a, b, out) {
    const groups = atomic[pat(path)] || {};
    const inGroup = new Set(Object.values(groups).flat());
    for (const [name, fields] of Object.entries(groups)) {
      if (fields.some((k) => !same(a[k], b[k]))) out.mid.push({ o: 'atom', path: [...path, name], v: Object.fromEntries(fields.filter((k) => b[k] !== undefined).map((k) => [k, clone(b[k])])) });
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const p = [...path, k];
      if (inGroup.has(k) || isPersonal(p) || same(a[k], b[k])) continue;
      if (listId(p)) diff(a[k] || [], b[k] || [], p, out, 0);
      else out.mid.push(b[k] === undefined ? { o: 'put', path: p, x: 1 } : { o: 'put', path: p, v: strip(p, b[k]) });
    }
  }
  const flat = (o) => o.mid.concat(o.post);

  // ---- paths in a document -------------------------------------------------------------------------------------------
  /** The container a path ends in (and its last segment), or null when part of it is gone. */
  function at(root, path) {
    let cur = root;
    for (let i = 0; i < path.length - 1; i++) {
      const s = path[i];
      if (s[0] === '#') { const f = listId(path.slice(0, i)); cur = Array.isArray(cur) ? cur.find((x) => String(idOf(x, f)) === s.slice(1)) : undefined; }
      else cur = cur ? cur[s] : undefined;
      if (cur === undefined || cur === null) return null;
    }
    return { box: cur, last: path[path.length - 1] };
  }
  const get = (root, path) => { if (!path.length) return root; const r = at(root, path); if (!r) return undefined; const s = r.last; if (s[0] === '#') { const f = listId(path.slice(0, -1)); return Array.isArray(r.box) ? r.box.find((x) => String(idOf(x, f)) === s.slice(1)) : undefined; } return r.box[s]; };
  const list = (root, path) => { const v = get(root, path); return Array.isArray(v) ? v : null; };
  /** A list's ids, typed as stored (numbers stay numbers). */
  const idsOf = (root, path) => { const l = list(root, path), f = listId(path); return l ? l.map((x) => idOf(x, f)) : []; };

  function applyOne(root, op) {
    switch (op.o) {
      case 'add': {
        let l = list(root, op.path);
        if (!l) { const r = at(root, op.path); if (!r || r.last[0] === '#') return; r.box[r.last] = l = []; }
        const f = listId(op.path), i = l.findIndex((x) => idOf(x, f) === op.id);
        if (i >= 0) l[i] = clone(op.v); else l.splice(Number.isInteger(op.at) ? Math.min(op.at, l.length) : l.length, 0, clone(op.v));
        return;
      }
      case 'del': { const l = list(root, op.path); if (!l) return; const f = listId(op.path), i = l.findIndex((x) => idOf(x, f) === op.id); if (i >= 0) l.splice(i, 1); return; }
      case 'put': { const r = at(root, op.path); if (!r || r.last[0] === '#') return; if (op.x) delete r.box[r.last]; else r.box[r.last] = clone(op.v); return; }
      case 'atom': {
        const it = get(root, op.path.slice(0, -1)); if (!it) return;
        const fields = (atomic[pat(op.path.slice(0, -1))] || {})[op.path[op.path.length - 1]] || [];
        for (const k of fields) { if (op.v[k] === undefined) delete it[k]; else it[k] = clone(op.v[k]); }
        return;
      }
      case 'ord': {
        const l = list(root, op.path); if (!l) return;
        const f = listId(op.path), by = new Map(l.map((x) => [idOf(x, f), x]));
        const next = op.v.map((id) => by.get(id)).filter(Boolean);
        for (const x of l) if (!next.includes(x)) next.push(x);
        l.splice(0, l.length, ...next);
        return;
      }
      default: return;
    }
  }
  function apply(root, ops) { for (const op of ops) applyOne(root, op); return root; }

  /** The inverse of ops on `root` as it is now; positions follow the ops one by one (a list's ids walked along). */
  function invert(root, ops) {
    const lists2 = new Map();
    const ids = (path) => { const k = path.join('\u0000'); if (!lists2.has(k)) lists2.set(k, idsOf(root, path)); return lists2.get(k); };
    const out = [];
    for (const op of ops) {
      let inv = null;
      if (op.o === 'g') inv = op;
      else if (op.o === 'add' || op.o === 'del') {
        const l = ids(op.path), i = l.indexOf(op.id), x = i >= 0 ? get(root, [...op.path, '#' + op.id]) : undefined;
        inv = x !== undefined ? { o: 'add', path: op.path, id: op.id, v: strip([...op.path, '#' + op.id], x), at: i } : { o: 'del', path: op.path, id: op.id };
        if (op.o === 'add') { if (i < 0) l.splice(Number.isInteger(op.at) ? Math.min(op.at, l.length) : l.length, 0, op.id); }
        else if (i >= 0) l.splice(i, 1);
      } else if (op.o === 'put') { const v = get(root, op.path); inv = v === undefined ? { o: 'put', path: op.path, x: 1 } : { o: 'put', path: op.path, v: clone(v) }; }
      else if (op.o === 'atom') {
        const it = get(root, op.path.slice(0, -1));
        const fields = (atomic[pat(op.path.slice(0, -1))] || {})[op.path[op.path.length - 1]] || [];
        inv = it ? { o: 'atom', path: op.path, v: Object.fromEntries(fields.filter((k) => it[k] !== undefined).map((k) => [k, clone(it[k])])) } : null;
      } else if (op.o === 'ord') {
        const l = ids(op.path);
        inv = { o: 'ord', path: op.path, v: l.slice() };
        const next = op.v.filter((id) => l.includes(id)); for (const id of l) if (!next.includes(id)) next.push(id); l.splice(0, l.length, ...next);
      }
      out.push(inv);
    }
    const r = out.reverse().filter(Boolean);
    const gi = r.findIndex((o) => o.o === 'g'); if (gi > 0) r.unshift(r.splice(gi, 1)[0]);
    return r;
  }

  /** Where an op lands: the innermost list item on its path (key e:…) and the field below it, else a meta key. */
  function keyOf(path) {
    let last = -1;
    for (let i = 0; i < path.length; i++) if (path[i][0] === '#') last = i;
    if (last < 0) return { k: 'meta:' + path.join('/') };
    return { k: 'e:' + path.slice(0, last + 1).join('/'), f: path.slice(last + 1).join('/') };
  }
  /** Every item key an op depends on: the items it sits inside, and items of other lists its value names (cfg.refs). */
  function reads(op) {
    const out = [];
    for (let i = 0; i < op.path.length; i++) if (op.path[i][0] === '#' && i < op.path.length - (op.o === 'add' || op.o === 'del' ? 0 : 1)) out.push('e:' + op.path.slice(0, i + 1).join('/'));
    if (cfg.refs && op.v !== undefined) for (const k of cfg.refs(op)) out.push(k);
    return out;
  }
  function touched(ops) {
    const out = [], seen = new Set();
    const add = (x) => { const k = x.k + '\u0000' + x.m + '\u0000' + (x.f || ''); if (!seen.has(k)) { seen.add(k); out.push(x); } };
    for (const op of ops) {
      if (op.o === 'g') continue;
      if (op.o === 'add' || op.o === 'del') add({ k: 'e:' + [...op.path, '#' + op.id].join('/'), m: op.o === 'add' ? 'c' : 'd' });
      else if (op.o === 'ord') add({ k: 'meta:' + op.path.join('/') + '.order', m: 'p', f: 'v' });
      else if (op.o === 'atom') add({ k: keyOf(op.path.slice(0, -1)).k, m: 's' });
      else if (op.o === 'put') { const { k, f } = keyOf(op.path); add(f ? { k, m: 'p', f } : { k, m: 'p', f: 'v' }); }
      for (const k of reads(op)) if (!out.some((x) => x.k === k && x.m !== 'r')) add({ k, m: 'r' });
    }
    return out;
  }
  return { diff: (a, b) => flat(diff(a, b)), apply, invert, touched, get, idsOf, keyOf, strip };
}

const CORE = stateCore({
  lists: { 'state/alignments': 'id', 'state/offsetAlignments': 'id', 'state/pads': 'id', 'state/features': 'id', 'state/parcels': 'id', 'state/gis/layers': 'id', 'state/gis/maps': 'id', 'state/surface/breaklines': 'id', points: 'n', 'state/land/records': 'id', 'state/land/walks': 'id', 'state/land/proposals': 'id', 'state/land/rules': 'id', 'state/land/models': 'id' },   // 0.13 LR.8: the land book's lists merge per item, so the phone's walk and the office's records both stay
  personal: ['state/seq'],
  depth: 3,
});

export function createLive(getProject) {
  let client = null, g = 0, queued = false;
  const P = () => getProject();
  const num = (s) => +String(s).replace(/^\D+/, '');
  const arr = (pts) => (Array.isArray(pts) ? pts : pts && typeof pts.toArray === 'function' ? pts.toArray() : []);   // 0.11: the project's points are a table; Live diffs arrays
  const doc = () => ({ state: JSON.parse(P().snapshot()), points: arr(P().points) });
  function claimIds() {
    if (!client || !client.c) return;
    const s = P().state, lo = client.c * ID_BLOCK, hi = lo + ID_BLOCK;
    let next = lo + 1;
    const see = (id) => { const n = num(id); if (n > lo && n < hi && n >= next) next = n + 1; };
    for (const k of ['alignments', 'offsetAlignments', 'pads', 'features', 'parcels']) for (const x of s[k] || []) see(x.id);
    for (const x of s.gis?.layers || []) see(x.id);
    s.seq = Math.max(next, s.seq > lo && s.seq < hi ? s.seq : 0);
    P().h?.sync?.(s, { keys: ['k:seq'] });   // 0.11 (live-fix-11): the claimed counter into the chunk table, not a step (as takeIdBlock does)
  }
  function releaseIds() {
    const s = P().state;
    let top = s.seq || 1;
    for (const k of ['alignments', 'offsetAlignments', 'pads', 'features', 'parcels']) for (const x of s[k] || []) top = Math.max(top, num(x.id) + 1 || 0);
    s.seq = top;
    P().h?.sync?.(s, { keys: ['k:seq'] });
  }
  /** Ops into the project: its state through restore() (which keeps the TIN and the display), the points as a new array. */
  function put(ops) {
    const p = P(), d = doc(), pts = d.points;
    d.points = pts.slice();
    CORE.apply(d, ops);
    const seq = p.state.seq;
    p.restore(JSON.stringify(Object.assign(d.state, { seq })));
    if (ops.some((o) => o.path && o.path[0] === 'points')) { p.points = d.points; p.pointsVersion++; }
    p.cache?.clear?.();
    p.version++;
    if (!queued) { queued = true; Promise.resolve().then(() => { queued = false; P().emit('change'); }); }
  }
  const live = {
    app: 'civilcraft', schema: SCHEMA,
    get client() { return client; },
    onLocalChange(cb) { live.report = cb; },
    apply(ops) { put(ops); },
    invert(ops) { return CORE.invert(doc(), ops); },
    touched: (ops) => CORE.touched(ops),
    /** EG.41 (studio_PART_2; mount line from civil_PART_3): where a step landed. CivilCraft is one plan, so the sheet is always '' (the site);
     *  the area is the extent of every survey point and outline an op adds, changes or removes (an item that is gone is looked up as it is
     *  now). A step with nothing on the plan (units, display) has no area: under an area scope it is refused, never let through. */
    where(ops) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      let unbounded = false, any = false, n = 0;
      const grow = (x, y) => { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; any = true; };
      const scan = (v, depth = 0) => {
        if (!v || typeof v !== 'object' || depth > 6 || n > 20000) return;
        n++;
        if (Number.isFinite(v.x) && Number.isFinite(v.y)) grow(v.x, v.y);
        for (const k of Object.keys(v)) if (v[k] && typeof v[k] === 'object') scan(v[k], depth + 1);
      };
      const d = doc();
      for (const op of ops || []) {
        if (!op || !Array.isArray(op.path)) continue;
        if (op.o === 'g') continue;
        const i = op.path.findIndex((x) => typeof x === 'string' && x[0] === '#');
        const spatial = op.path[0] === 'points' || ['alignments', 'pads', 'features', 'parcels', 'masses', 'ponds', 'rivers', 'water', 'geo', 'landscape', 'powerlines', 'network'].includes(op.path[1]) || op.path[1] === 'surface';
        if (!spatial) continue;
        if (op.v !== undefined) scan(op.v);
        if (i >= 0 && (op.o === 'del' || op.o === 'put' || op.o === 'atom' || op.v === undefined)) {
          let cur = d; for (let k = 0; k < i; k++) cur = cur ? cur[op.path[k]] : undefined;
          const id = op.path[i].slice(1), item = Array.isArray(cur) ? cur.find((x) => String(x && (x.id ?? x.n)) === id) : undefined;
          if (item) scan(item); else if (op.o === 'del') unbounded = true;
        } else if (i < 0 && op.id !== undefined && op.v === undefined) {   // {o:'del', path: the list, id}
          let cur = d; for (const k of op.path) cur = cur ? cur[k] : undefined;
          const item = Array.isArray(cur) ? cur.find((x) => String(x && (x.id ?? x.n)) === String(op.id)) : undefined;
          if (item) scan(item); else unbounded = true;
        } else if (i < 0 && op.v === undefined) unbounded = true;
      }
      if (!any) return unbounded ? { sheet: '', box: null } : null;
      return { sheet: '', box: unbounded ? null : [box[0], box[1], box[2], box[3]], cur: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] };
    },
    sheetLabel() { return t('live.where.site'); },
    validate() { return null; },
    snapshot() { return pack({ v: SCHEMA, state: P().snapshot(), points: arr(P().points) }); },
    load(bytes) {
      const x = unpack(bytes);
      if (!x || x.v !== SCHEMA || typeof x.state !== 'string') throw new Error('live snapshot: unknown format');   // i18n-ignore (protocol)
      const p = P(), seq = p.state.seq;
      p.restore(JSON.stringify(Object.assign(JSON.parse(x.state), { seq })));
      p.state.surface.tin = null;   // built here from the points, as every window does
      p.points = Array.isArray(x.points) ? x.points : []; p.pointsVersion++;
      p.undoStack = []; p.redoStack = [];
      p.cache?.clear?.();
      claimIds();
      p.version++; p.emit('load');
    },
    hash() { const d = doc(); delete d.state.seq; return canonical(d); },
    bind(c) {
      client = c;
      const p = P();
      p.undoStack = []; p.redoStack = [];
      claimIds();
      c.on('welcome', () => claimIds());
      const orig = {};
      for (const k of ['change', 'editPoints', 'editPointTable', 'editGis', 'setTin']) {
        orig[k] = p[k];
        p[k] = function (...args) {
          const top0 = p.undoStack[p.undoStack.length - 1];
          // 0.11: a points step keeps no copy of the points any more (editPoints too edits the table in place and records only the rows it
          // changed, step.prec): Live needs the before, so it is taken here for both (live-fix-11)
          const pts0 = client && (k === 'editPointTable' || k === 'editPoints') ? arr(p.points) : null;
          const r = orig[k].apply(p, args);
          const top = p.undoStack[p.undoStack.length - 1];
          if (client && top && top !== top0 && !top.live) {
            top.live = true;
            const a = { state: JSON.parse(top.json), points: pts0 || arr(top.pts || p.points) }, b = doc();
            const ops = CORE.diff(a, b);
            if (ops.length) { const mark = { o: 'g', g: 's' + (++g) }; client.localChange({ label: args[0] || '', ops: [mark, ...ops], inverse: [mark, ...CORE.diff(b, a)] }); }
          }
          return r;
        };
      }
      const topLabel = (st) => (st.length ? st[st.length - 1].label || '' : '');
      orig.undo = p.undo; orig.redo = p.redo;
      p.undo = () => { const l = topLabel(client.undoStack); return client.undo() ? l : null; };
      p.redo = () => { const l = topLabel(client.redoStack); return client.redo() ? l : null; };
      live.restore = () => { for (const k of Object.keys(orig)) delete p[k]; };
      return live;
    },
    unbind() { live.restore?.(); releaseIds(); const p = P(); p.undoStack = []; p.redoStack = []; client = null; },
    afterApply() { if (!queued) { queued = true; Promise.resolve().then(() => { queued = false; P().emit('change'); }); } },
  };
  return live;
}

/** Studio's entry point: the adapter for the project open in this window (window.civilcraft), or null. */
export function createLiveAdapter({ host } = {}) {
  const app = globalThis.civilcraft;
  if (!app || !app.project) return null;
  const a = createLive(() => app.project);
  const lv = host && host.live;
  if (lv && lv.on) {
    let offs = [];
    const say = (m) => { try { app.say && app.say(m); } catch { /* no status line */ } };
    const off = lv.on((c) => {
      if (c && c.adapter === a) { a.bind(c); offs = messages(c, say); offs.push(attachPresence(c, a, presenceView(app), { t })); app.live = a; }
      else if (!c && a.client) { offs.forEach((f) => f()); a.unbind(); app.live = null; off(); }
    });
  }
  return a;
}
/**
 * Where CivilCraft's pointer is and where others' go (0.9 SU.1112, live-presence.js): plan coordinates (the project's
 * units) on the plan view; the selected object and picked points as boxes. Hidden while the 3D view covers the plan.
 */
export function presenceView(app) {
  const v = () => app.view;
  const find = (st, id) => {
    for (const k of Object.keys(st || {})) { const list = st[k]; if (Array.isArray(list)) { const x = list.find((o) => o && o.id === id); if (x) return x; } }
    return null;
  };
  return {
    get el() { return v() && v().over; },
    toModel(x, y) { const p = v() && v().toWorld(x, y); return p ? [p.x, p.y] : null; },
    toScreen(p) { const s = v() && v().toScreen(p[0], p[1]); return s ? [s.x, s.y] : null; },
    selection: () => {
      const pr = app.project, out = [];
      if (!pr) return out;
      const picked = new Set(app.picked || []);
      if (picked.size) for (const q of pr.points || []) { if (picked.has(String(q.n))) { out.push([q.x, q.y, q.x, q.y]); if (out.length >= 64) break; } }
      const s = app.sel;
      if (s && s.id !== undefined) { const o = find(pr.state, s.id); const b = o ? pointsBox(o, 2) : null; if (b) out.push(b); }
      return out;
    },
    hidden: () => { const d = typeof document !== 'undefined' && document.querySelector('[data-view3d]'); return !!(d && !d.hidden); },
  };
}

/** A browser opening a link with #live=<code> (a page a host serves on the LAN) or ?live=<ROOM>#<secret> joins. */
export async function joinFromPage(app, fileHost, w = globalThis) {
  const lv = fileHost && fileHost.live;
  if (!lv || !app) return false;
  let code = null, link = null, url;
  try { code = lv.pageCode(); } catch { code = null; }
  if (!code && w.location) {
    const q = new URLSearchParams(w.location.search), room = (q.get('live') || '').toUpperCase(), secret = (w.location.hash || '').slice(1);
    if (/^[0-9A-Z]{8}$/.test(room) && /^[A-Za-z0-9_-]{22,43}$/.test(secret)) {
      link = { room, secret };
      url = (w.location.protocol === 'https:' ? 'wss://' : 'ws://') + w.location.host + '/live/relay/join/' + room;
      q.delete('live');
      try { w.history.replaceState(w.history.state, '', w.location.pathname + (q.toString() ? '?' + q : '')); } catch { /* no history */ }
    }
  }
  if (!code && !link) return false;
  const adapter = createLiveAdapter({ host: fileHost });
  if (!adapter) return false;
  await lv.join({ adapter, name: t('live.guest'), code: code || undefined, link: link || undefined, url });
  return true;
}

/** The session's messages, in the app's words, to its status line (`say`). Returns the functions that stop them. */
function messages(c, say) {
  return [
    c.on('refused', (r) => say(t(r.reason === 'locked' ? 'live.refused.locked' : r.reason === 'role' ? 'live.refused.role' : 'live.refused', { what: r.label || '', name: r.byName || t('live.someone') }))),
    c.on('undo-skipped', (r) => say(t('live.undo_skipped', { what: r.label || '', name: r.byName || t('live.someone') }))),
    c.on('ended', () => say(t('live.ended'))),
    c.on('status', ({ status, first }) => {
      // a drop that heals within a moment (or the socket closing as the host ends) is not worth a message
      if (status === 'live') { if (first !== false || c.toldDrop) say(t('live.status.live')); c.toldDrop = false; }
      else if (status === 'reconnecting') setTimeout(() => { if (c.status === 'reconnecting') { c.toldDrop = true; say(t('live.status.reconnecting')); } }, 1500);
      else if (status === 'waiting') say(t('live.status.waiting'));
    }),
  ];
}

/** Stable text for a document (object keys sorted): what the convergence tests compare. */
function canonical(v) {
  const walk = (x) => (Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, walk(x[k])])) : x);
  return JSON.stringify(walk(v));
}
