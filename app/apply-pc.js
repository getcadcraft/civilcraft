/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply-pc.js — the Apply step for pads and corridors (0.15 FX.1088). No DOM. The same draft pattern as apply-draft.js (a pending copy `pend` on the
 * object, shown by the panel, ignored by the model until Apply), for the two objects that are re-worked on every change: a pad's elevation and slopes,
 * a corridor's stations, widths and templates.
 *
 *   editPad(project, id, label, fn(workingCopy, state), { auto })        one undo step; waits as the pad's pending copy unless `auto`
 *   applyPad(project, ids, label) / discardPad(project, ids, label)      Apply: the pending copy becomes the pad, one re-grade, ONE undo step
 *   editCorridor(project, key, label, fn(workingCopy, state), { auto })  key = the alignment's id (its own corridor) or a cr<n> id
 *   applyCorridor(project, keys, label) / discardCorridor(...)
 *   padOf(state, id) / corridorOf(state, key) / waitingPads(state) / waitingCorridors(state)
 * Edits made straight on an object with changes waiting (its name, a corner dragged on the plan) are carried into the pending copy by Project.change.
 */
import * as AD from './apply-draft.js';
import { findCorridor } from './corridor-objects.js';

export const padOf = (state, id) => (state.pads || []).find((p) => p.id === id) || null;
export const corridorOf = (state, key) => findCorridor(state, key)?.c || null;
export const waitingPads = (state) => (state.pads || []).filter((p) => p.pend);
export const waitingCorridors = (state) => (state.alignments || []).flatMap((a) => [a.corridor, ...(a.corridors || [])]).filter((c) => c?.pend);

export function editPad(project, id, label, fn, { auto = false } = {}) {
  return project.change(label, (st) => { const p = padOf(st, id); if (p) AD.edit(p, fn, { auto, st }); }, { keys: project.keysOf('pads', id), settle: true });
}
export function applyPad(project, ids, label) {
  const list = [ids].flat();
  return project.change(label, (st) => { for (const id of list) { const p = padOf(st, id); if (p) AD.commit(p); } }, { keys: project.keysOf('pads', list), settle: true });
}
export function discardPad(project, ids, label) {
  const list = [ids].flat();
  return project.change(label, (st) => { for (const id of list) { const p = padOf(st, id); if (p) AD.drop(p); } }, { keys: project.keysOf('pads', list), settle: true });
}
const aidOf = (state, key) => findCorridor(state, key)?.a.id;
export function editCorridor(project, key, label, fn, { auto = false } = {}) {
  const aid = aidOf(project.state, key);
  return project.change(label, (st) => { const c = corridorOf(st, key); if (c) AD.edit(c, fn, { auto, st }); }, { keys: project.keysOf('alignments', aid), settle: true });
}
export function applyCorridor(project, keys, label) {
  const list = [keys].flat();
  return project.change(label, (st) => { for (const k of list) { const c = corridorOf(st, k); if (c) AD.commit(c); } }, { keys: project.keysOf('alignments', list.map((k) => aidOf(project.state, k))), settle: true });
}
export function discardCorridor(project, keys, label) {
  const list = [keys].flat();
  return project.change(label, (st) => { for (const k of list) { const c = corridorOf(st, k); if (c) AD.drop(c); } }, { keys: project.keysOf('alignments', list.map((k) => aidOf(project.state, k))), settle: true });
}
