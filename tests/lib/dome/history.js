/* SPDX-License-Identifier: Apache-2.0 */
/**
 * history.js — Undo and Redo for the dome's INPUT, the same in every host (0.12 FX.575, lane wizard; Discord "More DomeCraft bugs": "Undo function doesn't work during the build
 * wizard. Suggested fix: Add undo/redo functionality to the wizard."). DOM-free: bin/test-dome-wizard.mjs runs it in Node.
 *
 *   const h = makeHistory({ limit = 100, windowMs = 1500, now })
 *   h.reset(state)       the present state is `state` and nothing can be undone (the wizard's own first fill, a design opened from the model)
 *   h.record(state)      the panel saved a new state (a string; panel.js hands JSON of { raw, spec }). → true when it was kept
 *   h.undo() / h.redo()  → the state to show now, or null when there is none to go to
 *   h.canUndo() / h.canRedo() / h.depth() / h.redoDepth()
 *
 * One entry per change of a box (a box is committed when it is left or Enter is pressed, so typing in one box is already one change). Changes of the SAME box within `windowMs` of
 * each other (a spinner arrow held down, 3 -> 4 -> 5 -> 6) are one entry. A change of anything else, or a pause, starts a new one. A change after an undo drops what could have been redone.
 * Two states that differ in no value are not an entry.
 */

/** The paths (a.b.0.c) of every leaf that differs between two JSON values, at most `max` (then null: too many to call it one box). */
export function changedPaths(a, b, max = 6) {
  const out = [];
  const walk = (x, y, path) => {
    if (out.length > max) return;
    const ox = x !== null && typeof x === 'object', oy = y !== null && typeof y === 'object';
    if (ox && oy && Array.isArray(x) === Array.isArray(y)) {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      for (const k of keys) walk(x[k], y[k], path ? path + '.' + k : k);
      return;
    }
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push(path);
  };
  walk(a, b, '');
  return out.length > max ? null : out;
}
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const same = (p, q) => !!p && !!q && p.length === q.length && p.every((x, i) => x === q[i]);

export function makeHistory({ limit = 100, windowMs = 1500, now = () => Date.now() } = {}) {
  let past = [], future = [], cur = null, lastPaths = null, lastAt = 0;
  return {
    reset(state) { past = []; future = []; cur = state === undefined ? null : state; lastPaths = null; lastAt = 0; },
    record(state) {
      if (cur === null) { cur = state; return false; }
      if (state === cur) return false;
      const paths = changedPaths(parse(cur), parse(state)), t = now();
      if (paths && paths.length === 0) { cur = state; return false; }   // only the text of the same values (key order): nothing to undo
      future = [];
      if (past.length && lastPaths && same(paths, lastPaths) && t - lastAt < windowMs) { cur = state; lastAt = t; return true; }
      past.push(cur); if (past.length > limit) past.shift();
      cur = state; lastPaths = paths; lastAt = t;
      return true;
    },
    undo() { if (!past.length) return null; future.push(cur); cur = past.pop(); lastPaths = null; return cur; },
    redo() { if (!future.length) return null; past.push(cur); cur = future.pop(); lastPaths = null; return cur; },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    depth: () => past.length,
    redoDepth: () => future.length,
    present: () => cur,
  };
}
