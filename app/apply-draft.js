/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply-draft.js — the Apply pattern (0.15 FX.1070, request s-2670). No DOM. A new terrain template or clip boundary starts as a DRAFT: it is in the
 * project (so it can be edited, saved and reopened) but nothing is computed from it until the person presses Apply. A change to an applied one waits
 * as a PENDING copy on the object until Apply. The model reads only the applied state (`applied(list)`), so a draft or a pending change costs no rebuild.
 *
 *   x.draft = true            a draft: the object holds what the person has set so far (a missing value is simply absent)
 *   x.pend  = { …fields }     pending changes to an applied object: the whole working copy except `id` (equal to the applied one = no pend)
 *
 *   applied(list)             the list the model computes from: drafts left out, pending copies stripped (the same array when there is none)
 *   working(x)                what the panel shows and edits: the pending copy over the applied object (a draft is its own working copy)
 *   isDraft(x), hasPend(x), pendingCount(list)
 *   edit(x, fn, { auto })     run fn(workingCopy) the right way: a draft in place; auto = at once on the applied object; otherwise on the pending copy
 *   commit(x)                 Apply: the pending copy (or the draft) becomes the object; draft/pend are gone
 *   drop(x)                   Cancel the pending changes
 *
 * Files: drafts are saved under their own key (an older build never sees them); a pending copy rides in the applied object and an older build
 * ignores the key. Both are cleaned on load by the project (cleanDraftShapes for the shapes).
 */

const META = new Set(['id', 'draft', 'pend']);
const clone = (v) => JSON.parse(JSON.stringify(v));

export const isDraft = (x) => !!x?.draft;
export const hasPend = (x) => !!x?.pend;
export const pendingCount = (list) => (list || []).filter((x) => x.draft || x.pend).length;

function strip(x) { const { pend, draft, ...r } = x; return r; }

/** The list the model works from. */
export function applied(list) {
  if (!list || !list.some((x) => x.draft || x.pend)) return list;
  return list.filter((x) => !x.draft).map((x) => (x.pend ? strip(x) : x));
}
export function working(x) { return x.pend ? { id: x.id, ...clone(x.pend) } : x; }

const body = (x) => { const o = {}; for (const k of Object.keys(x)) if (!META.has(k)) o[k] = x[k]; return o; };
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(v) { if (Array.isArray(v)) return v.map(sortKeys); if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])); return v; }

export function edit(x, fn, { auto = false, st = null } = {}) {
  if (x.draft) { fn(x, st); return; }
  if (auto && !x.pend) { fn(x, st); return; }
  if (auto) { const w = working(x); fn(w, st); replace(x, w); return; }
  const w2 = x.pend ? { id: x.id, ...clone(x.pend) } : { id: x.id, ...clone(body(x)) };
  fn(w2, st);
  const next = body(w2);
  if (same(next, body(x))) delete x.pend; else x.pend = clone(next);
}
function replace(x, w) {
  for (const k of Object.keys(x)) if (k !== 'id') delete x[k];
  Object.assign(x, clone(body(w)));
}
export function commit(x) {
  if (x.draft) { delete x.draft; return; }
  if (x.pend) replace(x, { id: x.id, ...x.pend });
}
export function drop(x) { delete x.pend; }

/** 0.15 FX.1088 (pads and corridors): what a live object holds without the bookkeeping, copied (taken before an edit, handed to rebase after it). */
export const snapBody = (x) => clone(body(x));
/**
 * 0.15 FX.1088: an edit that was made straight on an object that also has pending changes (its name, a corner dragged on the plan, a switch that is
 * never held back): what that edit changed is carried into the pending copy too, so Apply does not undo it. `before` = snapBody(x) taken before the
 * edit; `adjust(key, value, x)` may reshape a value on its way in. When the two copies end up equal the pending copy goes away.
 */
export function rebase(x, before, adjust = null) {
  if (!x?.pend) return;
  const now = body(x);
  for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (same(before[k] ?? null, now[k] ?? null)) continue;
    if (now[k] === undefined) delete x.pend[k]; else x.pend[k] = adjust ? adjust(k, clone(now[k]), x) : clone(now[k]);
  }
  if (same(now, x.pend)) delete x.pend;
}

/** The file's drafts: [{…draft fields}] without the flag (the project puts it back on load). */
export function splitDrafts(list) {
  const keep = [], drafts = [];
  for (const x of list || []) (x.draft ? drafts.push(strip(x)) : keep.push(x));
  return { keep, drafts };
}

/** Which fields of an applied object have pending changes: ['surface', 'shapes', …] (the keys that differ; shapes and clip count as one). */
export function changedFields(x) {
  if (!x?.pend) return [];
  const a = body(x), b = x.pend, out = new Set();
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k] ?? null, b[k] ?? null)) out.add(k === 'clip' || k === 'shapes' ? 'shapes' : k === 'terrain' ? 'surface' : k);
  return [...out];
}
