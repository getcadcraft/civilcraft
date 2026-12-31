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
 *
 * The land book (LR.8: state.land, landbook.js) is in a project only once it has land items, so its first item went out as the
 * whole book, one value: of two first items made at the same moment only the later stayed, and undoing the first one took away
 * everybody's. The host therefore starts a session with an empty book, which everyone gets with the project: from then on each
 * land item goes as an item. Its counter is each person's own too, with numbers from the same ranges. (The host of an older
 * version sends no book: then the first item is the whole book, as it was, so that every window still shows the same.)
 */

import { pack, unpack, joinPageInvite } from './live-client.js';
import { stateCore, messages, canonical } from './live-state.js';
import { t } from './i18n.js';
import { attachPresence, pointsBox } from './live-presence.js';
import { emptyBook, bookEmpty } from './landbook.js';
import { KEYS } from './history/index.js';

export const SCHEMA = 1;
export const ID_BLOCK = 1e6;
const CORE = stateCore({
  lists: { 'state/alignments': 'id', 'state/offsetAlignments': 'id', 'state/pads': 'id', 'state/features': 'id', 'state/parcels': 'id', 'state/gis/layers': 'id', 'state/gis/maps': 'id', 'state/surface/breaklines': 'id', points: 'n', 'state/land/records': 'id', 'state/land/walks': 'id', 'state/land/proposals': 'id', 'state/land/rules': 'id', 'state/land/models': 'id' },   // 0.13 LR.8: the land book's lists merge per item, so the phone's walk and the office's records both stay
  personal: ['state/seq'],
  depth: 3,
});
const LAND_LISTS = ['records', 'walks', 'proposals', 'rules', 'models'];
const inBook = (op) => Array.isArray(op.path) && op.path[0] === 'state' && op.path[1] === 'land' && op.path.length > 2;
/** The steps between two documents, without the land book's counter. */
const steps = (a, b) => CORE.diff(a, b).filter((op) => !(inBook(op) && op.path[2] === 'seq'));

export function createLive(getProject) {
  let client = null, g = 0, queued = false, joined = false;
  const P = () => getProject();
  const num = (s) => +String(s).replace(/^\D+/, '');
  const arr = (pts) => (Array.isArray(pts) ? pts : pts && typeof pts.toArray === 'function' ? pts.toArray() : []);   // 0.11: the project's points are a table; Live diffs arrays
  const landNums = (book) => LAND_LISTS.flatMap((k) => (book[k] || []).map((x) => num(x?.id)));
  const after = (nums, from, below = Infinity) => nums.reduce((m, n) => (n >= m && n < below ? n + 1 : m), from);
  /** A state as the session has it: the land book's counter is not this person's but the one after the numbers no person has as a range. */
  const shared = (json) => { const s = JSON.parse(json); if (s.land) s.land.seq = after(landNums(s.land), 1, ID_BLOCK); return s; };
  const doc = () => ({ state: shared(P().snapshot()), points: arr(P().points) });
  /** This person's own counter for land items: in their range, after their items, never back. */
  function claimLand() {
    const s = P().state;
    if (!client || !client.c || !s.land) return;
    const lo = client.c * ID_BLOCK, hi = lo + ID_BLOCK, had = s.land.seq;
    const next = after(landNums(s.land), had > lo && had < hi ? had : lo + 1, hi);
    if (next === had) return;
    s.land.seq = next;
    P().h?.sync?.(s, { keys: ['k:land'] });
  }
  function claimIds() {
    if (!client || !client.c) return;
    const s = P().state, lo = client.c * ID_BLOCK, hi = lo + ID_BLOCK;
    let next = lo + 1;
    const see = (id) => { const n = num(id); if (n > lo && n < hi && n >= next) next = n + 1; };
    for (const k of ['alignments', 'offsetAlignments', 'pads', 'features', 'parcels']) for (const x of s[k] || []) see(x.id);
    for (const x of s.gis?.layers || []) see(x.id);
    s.seq = Math.max(next, s.seq > lo && s.seq < hi ? s.seq : 0);
    if (client.role === 'host' && !joined) s.land ||= emptyBook();
    P().h?.sync?.(s, { keys: [KEYS, 'k:seq', 'k:land'] });   // 0.11 (live-fix-11): the claimed counter into the chunk table, not a step (as takeIdBlock does)
    claimLand();
  }
  function releaseIds() {
    const s = P().state;
    let top = s.seq || 1;
    for (const k of ['alignments', 'offsetAlignments', 'pads', 'features', 'parcels']) for (const x of s[k] || []) top = Math.max(top, num(x.id) + 1 || 0);
    s.seq = top;
    if (s.land && bookEmpty(s.land)) delete s.land;   // no land items came: no book, as before the session
    else if (s.land) s.land.seq = after(landNums(s.land), s.land.seq || 1);
    P().h?.sync?.(s, { keys: [KEYS, 'k:seq', 'k:land'] });
  }
  /** Ops into the project: its state through restore() (which keeps the TIN and the display), the points as a new array. */
  function put(ops) {
    const p = P(), d = doc(), pts = d.points;
    d.points = pts.slice();
    if (!d.state.land && ops.some(inBook)) d.state.land = emptyBook();
    CORE.apply(d, ops);
    if (d.state.land) d.state.land.seq = p.state.land?.seq || 1;
    const seq = p.state.seq;
    p.restore(JSON.stringify(Object.assign(d.state, { seq })));
    claimLand();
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
    snapshot() { const d = doc(); return pack({ v: SCHEMA, state: JSON.stringify(d.state), points: d.points }); },
    load(bytes) {
      const x = unpack(bytes);
      if (!x || x.v !== SCHEMA || typeof x.state !== 'string') throw new Error('live snapshot: unknown format');   // i18n-ignore (protocol)
      const p = P(), seq = p.state.seq, landSeq = p.state.land?.seq;
      p.restore(JSON.stringify(Object.assign(JSON.parse(x.state), { seq })));
      if (p.state.land && landSeq) p.state.land.seq = landSeq;
      joined = true;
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
            const a = { state: shared(top.json), points: pts0 || arr(top.pts || p.points) }, b = doc();
            const ops = steps(a, b);
            if (ops.length) { const mark = { o: 'g', g: 's' + (++g) }; client.localChange({ label: args[0] || '', ops: [mark, ...ops], inverse: [mark, ...steps(b, a)] }); }
            claimLand();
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
  return joinPageInvite(app, fileHost, w, createLiveAdapter, () => t('live.guest'));
}
