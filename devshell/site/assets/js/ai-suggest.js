/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages; what a person reads goes through app-ai-suggest.js and the shell's language file. */
/**
 * ai-suggest.js — Suggest mode (0.8 round 2, ai-trust_PART_2, AC.12; docs/AI-CONNECT-SPEC.md § 3.1): an assistant allowed to *Suggest* but not
 * to *Edit* does not change the document. Each of its edit calls becomes an item in a **change set**; the person looks at the set (drawn on
 * the drawing or model by the app's `ghost` adapter, or listed) and accepts or rejects it whole or item by item. DOM-free, no imports,
 * tested in Node (bin/test-suggest.mjs). The panel is app-ai-suggest.js.
 *
 *   const sug = createSuggestions({ apply, step, rev, now, uid, gapMs, max, ghost, log })
 *     apply(item, set)  runs the item's tool for real, as the menu would (host.control.runTool: the dispatcher with Edit allowed) →
 *                       its result; throws (ToolError or Error) when it cannot
 *     step(label, fn)   the app's ONE undo step (host.control.step); one step per accept action, labelled "Assistant: <set title>"
 *     rev()             optional: a number that changes whenever the document does (the undo stack length); items recorded under an older
 *                       number are marked stale (the document moved on: accept still works, the person is told)
 *     serial()          optional (MW.1546): identifies the model state (the newest change's serial), so an undo followed by another edit is
 *                       seen too; used instead of rev() when both the item and the app have one
 *     ghost             optional adapter { show(items), clear(), focus(item) } that draws the pending items over the drawing or model
 *     log(entry)        optional: the activity log (ai-activity.js) — every record / accept / reject is one entry
 *   sug.suggest        pass as host.control.configure({ suggest: sug.suggest }): (tool, args, ctx) → { id }   (core.mjs § opts.suggest)
 *
 * Items of one client that arrive less than `gapMs` apart (default 90 s) join the open set, so "draw the stair, then dimension it" is
 * ONE set the person can take whole or in part. `sug.begin(client, title)` / `sug.end()` let a transport group explicitly.
 *
 * Waiting items can be kept: `sug.snapshot()` is plain data to store, `cleanSnapshot(stored, { app, now, maxAgeMs })` checks what was stored
 * (UNTRUSTED), `sug.restore(clean)` puts them back as waiting, marked kept. Neither applies anything: only accept() runs a tool.
 *
 * A set: { id, client, app, title, createdAt, state: 'pending'|'accepted'|'rejected'|'partial'|'closed', items[] }
 * An item: { id, tool, title, args, would, summary, ghosts, state: 'pending'|'accepted'|'rejected'|'failed', error, result, undo,
 *            at, baseRev, baseSerial, session, staleSince, told, stale }
 */

export const FORMAT = 'cadcraft-suggestions';
export const LIMITS = Object.freeze({ sets: 50, items: 200, args: 4000, title: 120, error: 300, client: 80, note: 500, diff: 50, value: 120 });
/** MW.1546: the words an assistant gets when something it made has gone out of date. `kinds` = which of 'preview' and 'suggestion'. */
export function staleHint(kinds) {
  const p = kinds.includes('preview'), s = kinds.includes('suggestion');
  return 'The model changed after ' + (p && s ? 'these previews and suggestions were' : p ? 'this preview was' : 'this suggestion was') + ' made. Make a fresh ' + (p && s ? 'one of each' : p ? 'preview' : 'suggestion') + ' from the model as it is now.'
    + (p ? ' The person cannot apply an out-of-date preview.' : '') + (s ? ' The person can still accept a stale suggestion.' : '');
}
/** What a suggestion is about, to know when a later one replaces it: the tool and the elements it names, else all its arguments. */
const targetOf = (tool, args) => {
  const a = args && typeof args === 'object' ? args : {};
  const ids = ['guid', 'guids', 'id', 'ids', 'handle', 'handles'].filter((k) => a[k] !== undefined).map((k) => a[k]);
  try { return tool + ' ' + JSON.stringify(ids.length ? ids : a); } catch { return tool; }
};
const STATES = ['pending', 'accepted', 'rejected', 'failed'];
const WOULD = 20000;   // a kept preview longer than this is kept as its counts and ids only

export class SuggestError extends Error {
  constructor(code, message, next = '') { super(message); this.name = 'SuggestError'; this.code = code; this.next = next; }
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').trim().slice(0, n);
const clone = (v) => { try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return null; } };
/** Property rows an app gave with a suggestion: [{ element, property, old, value }], cut and cleaned. */
const diffOf = (v) => (Array.isArray(v) ? v.slice(0, LIMITS.diff).filter((d) => d && typeof d === 'object').map((d) => {
  const val = (x) => (x === null || x === undefined ? '' : clean(x, LIMITS.value));
  return { element: val(d.element), property: val(d.property), old: val(d.old), value: val(d.value) };
}) : []);
const listOf = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const countOf = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : Array.isArray(v) ? v.length : 0);

/**
 * What an item would do, in a shape the panel can word: {added, changed, removed} counts and the ids, read from the `would` the tool's
 * preview returned (the apps' previews all say added / changed / removed; others give `count`, `created`, `deleted`, `updated`). Nothing
 * here parses the free text of a tool's arguments: they are shown as given, cut, never acted on (rule 36).
 */
export function summarize(tool, would) {
  const w = would && typeof would === 'object' ? would : {};
  const pick = (...keys) => { for (const k of keys) if (w[k] !== undefined) return w[k]; return undefined; };
  const added = pick('added', 'adds', 'created', 'add');
  const changed = pick('changed', 'changes', 'updated', 'modified');
  const removed = pick('removed', 'deleted', 'removes', 'remove');
  const ids = (v) => listOf(v).map((x) => (x && typeof x === 'object' ? x.id : x)).filter((x) => x !== undefined && x !== null && x !== '').map((x) => String(x).slice(0, 80)).slice(0, 200);
  const s = { added: countOf(added), changed: countOf(changed), removed: countOf(removed), ids: { added: ids(added), changed: ids(changed), removed: ids(removed) } };
  if (!s.added && typeof pick('count') === 'number') s.added = countOf(pick('count'));
  if (typeof w.undo === 'string') s.undo = clean(w.undo, LIMITS.title);
  s.known = !!(s.added || s.changed || s.removed);
  s.tool = String(tool && tool.name || tool || '');
  return s;
}

/**
 * The shapes to draw for an item: `would.ghost` when the tool's preview gives drawable shapes ([{ op: 'add'|'change'|'remove', kind,
 * id?, … }], in document units), else just the ids by operation, which an app highlights (selecting, tinting) instead of drawing.
 */
export function ghostsOf(item) {
  const w = item && item.would && typeof item.would === 'object' ? item.would : {};
  const shapes = Array.isArray(w.ghost) ? w.ghost.filter((g) => g && typeof g === 'object').slice(0, 500).map((g) => ({ ...g, op: ['add', 'change', 'remove'].includes(g.op) ? g.op : 'add' })) : [];
  const ids = item && item.summary ? item.summary.ids : { added: [], changed: [], removed: [] };
  return { shapes, ids, drawable: shapes.length > 0 };
}

/** A preview fit to keep: itself when small and it says what the item does, else the counts and ids the panel shows. */
function keptWould(item) {
  const w = clone(item.would), s = item.summary || {};
  const small = w && JSON.stringify(w).length <= WOULD ? w : null;
  if (small && (summarize(item.tool, small).known || !s.known)) return small;
  const part = (k) => (s.ids && s.ids[k] && s.ids[k].length === s[k] && s[k] ? s.ids[k] : s[k] || 0);
  return { added: part('added'), changed: part('changed'), removed: part('removed'), ...(s.undo ? { undo: s.undo } : {}) };
}

/**
 * A stored snapshot, checked: a cleaned copy or null. The text may have been edited by anyone, so nothing in it is trusted: only known fields
 * are copied, strings are cut, counts are recomputed from `would`, and every item comes back as waiting.
 */
export function cleanSnapshot(data, { app = null, now = Date.now(), maxAgeMs = Infinity } = {}) {
  const d = data && typeof data === 'object' ? data : null;
  if (!d || d.format !== FORMAT || d.v !== 1 || (d.app ?? null) !== app || !Array.isArray(d.sets)) return null;
  const time = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= now + 86400000 ? v : null);
  const savedAt = time(d.savedAt);
  if (savedAt === null || now - savedAt > maxAgeMs) return null;
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const sets = [];
  for (const s of d.sets.slice(0, LIMITS.sets)) {
    if (!obj(s) || !Array.isArray(s.items)) continue;
    const kept = time(s.kept) ?? savedAt;
    if (now - kept > maxAgeMs) continue;
    const items = [];
    for (const i of s.items.slice(0, LIMITS.items)) {
      if (!obj(i)) continue;
      const tool = clean(i.tool, LIMITS.title);
      if (!tool) continue;
      let argText = '';
      try { argText = JSON.stringify(i.args ?? {}); } catch { argText = ''; }
      let would = clone(i.would);
      if (would && JSON.stringify(would).length > WOULD) would = null;
      const diff = diffOf(i.diff);
      items.push({ id: clean(i.id, 80), tool, title: clean(i.title, LIMITS.title) || tool, args: argText && argText.length <= LIMITS.args ? clone(i.args ?? {}) : { truncated: true, bytes: argText.length },
        would, summary: summarize(tool, would), ...(diff.length ? { diff } : {}), at: time(i.at) ?? kept });
    }
    if (items.length) sets.push({ id: clean(s.id, 80), client: clean(s.client, LIMITS.client) || null, app, title: clean(s.title, LIMITS.title), createdAt: time(s.createdAt) ?? kept, kept, items });
  }
  const dropped = Number.isInteger(d.dropped) && d.dropped > 0 ? Math.min(d.dropped, LIMITS.sets * LIMITS.items) : 0;
  return sets.length ? { format: FORMAT, v: 1, app, savedAt, ...(dropped ? { dropped } : {}), sets } : null;
}

export function createSuggestions(o = {}) {
  const now = o.now || (() => Date.now());
  const gapMs = o.gapMs ?? 90000;
  const maxSets = o.max ?? LIMITS.sets;
  let seq = 0;
  const uid = o.uid || ((p) => p + (++seq).toString(36) + now().toString(36).slice(-4));
  const sets = [];
  const listeners = new Set();
  let open = null;            // { client, title } while a transport groups explicitly
  let focusId = null;
  const note = (entry) => { try { if (o.log) o.log(entry); } catch { /* the log never breaks a suggestion */ } };
  const emit = (why) => {
    try { if (o.ghost) { const p = pendingItems(); if (p.length && o.ghost.show) o.ghost.show(p, { focus: focusId }); else if (o.ghost.clear) o.ghost.clear(); } } catch { /* a drawing adapter's trouble */ }
    for (const fn of listeners) { try { fn(why); } catch { /* a listener */ } }
  };
  const revNow = () => { try { return o.rev ? o.rev() : null; } catch { return null; } };
  const serialNow = () => { try { return o.serial ? o.serial() ?? null : null; } catch { return null; } };

  const setState = (s) => {
    const n = s.items.length, p = s.items.filter((i) => i.state === 'pending').length, a = s.items.filter((i) => i.state === 'accepted').length, r = s.items.filter((i) => i.state === 'rejected').length, f = s.items.filter((i) => i.state === 'failed').length;
    s.state = p ? (a || r || f ? 'partial' : 'pending') : a && !r && !f ? 'accepted' : r && !a && !f ? 'rejected' : n ? 'closed' : 'closed';
    return s.state;
  };
  // MW.1546: by the change serial where the app gives one (an undo then another edit has the same stack length); else by rev, as before
  const staleNow = (it) => {
    const n = serialNow(), bySerial = n !== null && it.baseSerial !== null && it.baseSerial !== undefined;
    const r = bySerial ? n : revNow(), base = bySerial ? it.baseSerial : it.baseRev;
    it.stale = it.state === 'pending' && r !== null && base !== null && base !== r;
    if (!it.stale) it.staleSince = null; else if (!it.staleSince) it.staleSince = now();
    return it.stale;
  };
  const pendingItems = () => sets.flatMap((s) => s.items.filter((i) => i.state === 'pending').map((i) => ({ ...i, set: s.id })));
  const find = (id) => sets.find((s) => s.id === id) || null;

  const api = {
    format: FORMAT,
    hint: staleHint,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /** Group the next suggestions from `client` into one set (until end()). */
    begin(client, title) { open = { client: clean(client || '', LIMITS.client), title: clean(title || '', LIMITS.title) }; return api; },
    end() { open = null; return api; },

    /** The dispatcher's seam: opts.suggest(tool, args, ctx). Returns { id } = the change set's id. */
    suggest(tool, args, ctx = {}) {
      const client = clean(ctx.client || (open && open.client) || '', LIMITS.client) || null;
      const t = now();
      let s = open ? sets.find((x) => !x.kept && (x.state === 'pending' || x.state === 'partial')) : null;
      if (!s || (open && s.client !== client)) s = sets.slice().reverse().find((x) => !x.kept && x.client === client && (x.state === 'pending' || x.state === 'partial') && t - x.updatedAt < gapMs) || null;
      if (!s) {
        s = { id: uid('cs'), client, app: ctx.app || o.app || null, title: (open && open.title) || '', createdAt: t, updatedAt: t, state: 'pending', items: [] };
        sets.push(s);
        while (sets.length > maxSets) { const gone = sets.findIndex((x) => x.state !== 'pending' && x.state !== 'partial'); sets.splice(gone < 0 ? 0 : gone, 1); }
      }
      if (s.items.length >= LIMITS.items) throw new SuggestError('too_many', 'This change set already holds ' + LIMITS.items + ' suggestions.', 'Ask the person to accept or reject the pending ones first.');
      let argText = '';
      try { argText = JSON.stringify(args ?? {}); } catch { argText = ''; }
      const item = {
        id: uid('ci'), tool: String(tool && tool.name || tool), title: clean(tool && tool.title || tool && tool.name || tool, LIMITS.title),
        args: argText.length <= LIMITS.args ? clone(args) : { truncated: true, bytes: argText.length },
        would: clone(ctx.would), summary: summarize(tool, ctx.would), state: 'pending', error: null, result: null, undo: null, at: t, baseRev: revNow(), baseSerial: serialNow(), session: ctx.session && ctx.session.id !== undefined ? ctx.session.id : null, staleSince: null, told: false, stale: false,
      };
      item.ghosts = ghostsOf(item);
      const diff = diffOf(ctx.diff);
      if (diff.length) item.diff = diff;
      try { if (o.ghost && o.ghost.record) o.ghost.record(item, ctx); } catch { /* a drawing adapter's trouble */ }
      // MW.1546: an older suggestion this one replaces (same assistant, same tool, same elements) is not announced as stale
      if (item.session !== null) for (const x of sets) for (const i of x.items) if (i.session === item.session && targetOf(i.tool, i.args) === targetOf(item.tool, item.args)) i.told = true;
      s.items.push(item);
      s.updatedAt = t;
      if (!s.title) s.title = item.title;
      else if (s.items.length > 1 && !open) s.title = clean(s.items[0].title + ' and ' + (s.items.length - 1) + ' more', LIMITS.title);
      setState(s);
      note({ time: new Date(t).toISOString(), client, tool: item.tool, group: 'edit', outcome: 'suggested', changeSet: s.id, item: item.id, summary: item.summary, undo: null });
      emit('suggest');
      return { id: s.id, item: item.id };
    },

    list() { return sets.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, stale: staleNow(i) })) })); },
    get(id) { const s = find(id); return s ? { ...s, items: s.items.map((i) => ({ ...i, stale: staleNow(i) })) } : null; },
    pending: pendingItems,
    counts() { const p = pendingItems(); return { sets: sets.filter((s) => s.state === 'pending' || s.state === 'partial').length, items: p.length, stale: p.filter((i) => staleNow(i)).length }; },
    /** MW.1546: the waiting suggestions of one assistant session that went out of date and it has not been told of, once each. */
    takeStale(session) {
      if (session === undefined || session === null) return [];
      const out = [];
      for (const s of sets) for (const it of s.items) {
        if (it.state !== 'pending' || it.told || it.session !== session || !staleNow(it)) continue;
        it.told = true;
        out.push({ kind: 'suggestion', id: it.id, title: it.title, since: new Date(it.staleSince).toISOString() });
      }
      return out;
    },
    focus(itemId) { focusId = itemId || null; emit('focus'); },

    /**
     * Accept the pending items of a set (or just `itemIds`): they are run in order through `apply`, together as ONE undo step labelled
     * "Assistant: <title>". An item that cannot run is marked failed with the reason; the rest still run. → { applied, failed, set }.
     */
    async accept(setId, itemIds = null, by = 'person') {
      const s = find(setId);
      if (!s) throw new SuggestError('not_found', 'There is no change set ' + setId + '.', 'List the pending sets first.');
      if (typeof o.apply !== 'function') throw new SuggestError('unsupported', 'This app cannot apply a suggestion yet.', 'Ask the person to allow Edit instead.');
      const want = itemIds ? new Set(itemIds) : null;
      const todo = s.items.filter((i) => i.state === 'pending' && (!want || want.has(i.id)));
      if (!todo.length) return { applied: 0, failed: 0, set: api.get(setId) };
      let applied = 0, failed = 0;
      const label = 'Assistant: ' + clean(todo.length === s.items.length ? s.title : todo.length === 1 ? todo[0].title : todo[0].title + ' and ' + (todo.length - 1) + ' more', LIMITS.title);
      const run = async () => {
        for (const it of todo) {
          const wasStale = staleNow(it);
          try {
            it.result = clone(await o.apply(it, s));
            it.state = 'accepted'; it.error = null; applied++;
            if (it.result && typeof it.result.undo === 'string') it.undo = clean(it.result.undo, LIMITS.title);
          } catch (e) {
            it.state = 'failed'; failed++;
            it.error = clean(e && e.message || String(e), LIMITS.error);
          }
          it.stale = false;
          note({ time: new Date(now()).toISOString(), client: s.client, tool: it.tool, group: 'edit', outcome: it.state === 'accepted' ? 'accepted' : 'error', changeSet: s.id, item: it.id, by, stale: wasStale || undefined, message: it.error || undefined, undo: label, summary: it.summary });
        }
      };
      if (typeof o.step === 'function') await o.step(label, run); else await run();
      todo.forEach((it) => { if (it.state === 'accepted') it.undo = it.undo || label; });
      s.updatedAt = now();
      setState(s);
      emit('accept');
      return { applied, failed, undo: label, set: api.get(setId) };
    },

    /** Reject the pending items of a set (or just `itemIds`). Nothing is run; the drawing never changed. `why` = the person's note: the item is sent back with it. */
    reject(setId, itemIds = null, by = 'person', why = '') {
      const sentBack = clean(why, LIMITS.note);
      const s = find(setId);
      if (!s) throw new SuggestError('not_found', 'There is no change set ' + setId + '.', 'List the pending sets first.');
      const want = itemIds ? new Set(itemIds) : null;
      let n = 0;
      for (const it of s.items) {
        if (it.state !== 'pending' || (want && !want.has(it.id))) continue;
        it.state = 'rejected'; n++;
        if (sentBack) it.note = sentBack;
        note({ message: sentBack || undefined, time: new Date(now()).toISOString(), client: s.client, tool: it.tool, group: 'edit', outcome: 'rejected', changeSet: s.id, item: it.id, by, summary: it.summary });
      }
      s.updatedAt = now();
      setState(s);
      if (n) emit('reject');
      return { rejected: n, set: api.get(setId) };
    },

    acceptAll(by) { return Promise.all(sets.filter((s) => s.state === 'pending' || s.state === 'partial').map((s) => api.accept(s.id, null, by))); },
    rejectAll(by) { return sets.filter((s) => s.state === 'pending' || s.state === 'partial').map((s) => api.reject(s.id, null, by)); },

    /** Drop the finished sets (accepted, rejected, closed): the person's "Clear" button. Pending ones stay. */
    clearDone() { for (let i = sets.length - 1; i >= 0; i--) if (sets[i].state !== 'pending' && sets[i].state !== 'partial') sets.splice(i, 1); emit('clear'); },

    /** The sets with waiting items, and only those items, as plain data to keep. `keep(setId)` narrows to the sets of one file. */
    snapshot(keep = null) {
      const out = [];
      for (const s of sets) {
        if (keep && !keep(s.id)) continue;
        const items = s.items.filter((i) => i.state === 'pending').map((i) => ({ id: i.id, tool: i.tool, title: i.title, args: clone(i.args), would: keptWould(i), summary: clone(i.summary), ...(i.diff ? { diff: clone(i.diff) } : {}), at: i.at }));
        if (items.length) out.push({ id: s.id, client: s.client, app: s.app, title: s.title, createdAt: s.createdAt, ...(s.kept ? { kept: s.kept } : {}), items });
      }
      return { format: FORMAT, v: 1, app: o.app || null, savedAt: now(), sets: out };
    },

    /**
     * Put kept sets (from cleanSnapshot) back as waiting, marked kept → the number of items added. Nothing is applied, and the drawing
     * adapter records no draft (there was no preview of them here). Kept items do not join a set an assistant is still adding to.
     */
    restore(snapshot) {
      let n = 0;
      const taken = new Set(sets.flatMap((s) => [s.id, ...s.items.map((i) => i.id)]));
      const idFor = (id, p) => { let x = id; while (!x || taken.has(x)) x = uid(p); taken.add(x); return x; };
      for (const k of (snapshot && Array.isArray(snapshot.sets) ? snapshot.sets : [])) {
        const kept = k.kept || snapshot.savedAt;
        const s = { id: idFor(k.id, 'cs'), client: k.client, app: k.app || o.app || null, title: k.title, createdAt: k.createdAt, updatedAt: -Infinity, state: 'pending', kept, items: [] };
        for (const i of k.items) {
          const item = { id: idFor(i.id, 'ci'), tool: i.tool, title: i.title, args: clone(i.args), would: clone(i.would), summary: clone(i.summary), state: 'pending', error: null, result: null, undo: null, at: i.at, baseRev: null, baseSerial: null, session: null, staleSince: null, told: false, stale: false, kept: true };
          item.ghosts = ghostsOf(item);
          if (i.diff) item.diff = clone(i.diff);
          s.items.push(item); n++;
        }
        if (!s.items.length) continue;
        setState(s);
        sets.push(s);
        note({ time: new Date(now()).toISOString(), client: s.client, tool: s.items[0].tool, group: 'edit', outcome: 'restored', changeSet: s.id, message: s.items.length + ' kept', undo: null });
      }
      if (n) emit('restore');
      return n;
    },

    /** The document was replaced (a file opened): pending suggestions pointed at the old one, so they are closed, not applied. */
    reset(why = 'document changed') { let n = 0; for (const s of sets) for (const it of s.items) if (it.state === 'pending') { it.state = 'rejected'; it.error = clean(why, LIMITS.error); n++; } sets.forEach(setState); open = null; focusId = null; if (n) emit('reset'); return n; },
  };
  return api;
}

/** Assistants' own tools over a store (read-only: an assistant can see what is pending, never accept its own suggestion). */
export function registerTools(control, sug) {
  const offs = [];
  const T = (def) => { if (control && typeof control.tool === 'function') offs.push(control.tool(def)); };
  T({
    name: 'suggestions_list', group: 'read', title: 'List suggestions',
    description: 'Lists the change sets this assistant suggested, with each item\'s tool, state and what it would add, change or remove. An item the person sent back has state rejected and their note saying why; sentBack lists those together. Returns sets, sentBack and counts. An item with stale true was made before the model last changed: the person can still accept it, and you can make a fresh suggestion from the model as it is now (hint says so when counts.stale is above 0). The person accepts, rejects or sends back in the app; an assistant cannot.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many sets to return, newest first. Default 20.' }, offset: { type: 'integer', minimum: 0, maximum: 1000, description: 'How many sets to skip, newest first. Default 0.' } }, additionalProperties: false },
    run: async (a) => {
      const all = sug.list().reverse();
      const sets = all.slice(a.offset || 0, (a.offset || 0) + (a.limit || 20)).map((s) => ({ id: s.id, state: s.state, title: s.title, client: s.client, ...(s.kept ? { kept: new Date(s.kept).toISOString() } : {}), items: s.items.map((i) => ({ id: i.id, tool: i.tool, state: i.state, added: i.summary.added, changed: i.summary.changed, removed: i.summary.removed, stale: i.stale, error: i.error, ...(i.kept ? { kept: true } : {}), ...(i.note ? { note: i.note } : {}) })) }));
      const sentBack = all.flatMap((s) => s.items.filter((i) => i.note).map((i) => ({ set: s.id, item: i.id, tool: i.tool, title: i.title, args: i.args, note: i.note }))).slice(0, 50);
      const counts = sug.counts();
      return { sets, total: all.length, returned: sets.length, sentBack, counts, ...(counts.stale ? { hint: staleHint(['suggestion']) } : {}) };
    },
    untrusted: true,   // client names and error sentences are data
  });
  return () => offs.forEach((f) => { try { f && f(); } catch { /* gone */ } });
}
