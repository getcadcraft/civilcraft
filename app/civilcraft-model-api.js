/* SPDX-License-Identifier: Apache-2.0 */
/**
 * civilcraft-model-api.js — CivilCraft's own app-level add-on API (TZ-002, add-on API 1.5 / A.3).
 *
 * The one permission that opens model writes is "model.edit" in addon.json. Without it the add-on keeps
 * exactly the shared read API (current/read/onChange and the capability probes) and gets no write methods.
 * With it, `civilApi(base, addon, opts)` adds a thin gated wrapper over Project's transactional methods:
 *   edit(label, fn, opts)              → p.change(label, (s) => fn(s), opts)
 *   editPointTable(label, fn, opts)    → p.editPointTable(label, (ed, s) => fn(ed, s), opts)
 *   editPoints(label, fn, opts)        → p.editPoints(label, (pts, s) => fn(pts, s), opts)  (legacy)
 *   editGis(label, fn)                 → p.editGis(label, (map, s) => fn(map, s))
 *   editGisPoints(label, fn)           → p.editGisPoints(label, (map, s, ed) => fn(map, s, ed))
 *   setTin(label, tin, fn?)            → p.setTin(label, tin, fn ? (s) => fn(s) : null)
 *   undo() / redo() / nextId(prefix)   → p.undo() / p.redo() / p.nextId(prefix)
 *
 * Contract:
 *  - No write callback ever receives the Project object: only state, PointEditor, the GIS features Map or a TIN;
 *    the history, autosave and surface rebuilds stay driven by Project's own touch('change').
 *  - label: non-empty string, at most 120 chars; prefixed with "addon.<id>: " for undo/autosave attribution.
 *  - Invalid arguments throw TypeError before Project is called (no undo step, no version bump).
 *  - One successful write = exactly one undo step; a throw in fn rolls the state back (also for editGis,
 *    editPoints and setTin, whose Project methods do not roll back state on their own).
 *  - Every successful write registers { [addon.id]: addon.version } in p.usesAddons and calls Project.stamp,
 *    so "This file uses …" and offerAddons work for add-ons that edited the model.
 *  - api.model.read(fn) stays backwards-compatible and read-only by contract; write through it is forbidden.
 */

import { Project } from './project.js';

export const MODEL_EDIT_PERMISSION = 'model.edit';
export const ATTRIBUTION_PREFIX = 'addon.';
export const LABEL_MAX = 120;

export function hasModelEdit(addon) {
  return !!(addon && Array.isArray(addon.manifest?.permissions) && addon.manifest.permissions.includes(MODEL_EDIT_PERMISSION));
}

export function attributedLabel(addon, label) {
  if (typeof label !== 'string' || !label.trim() || label.length > LABEL_MAX || /[\u0000-\u001f\u007f]/.test(label)) {
    throw new TypeError('model write: label must be a non-empty string of at most ' + LABEL_MAX + ' characters');
  }
  return ATTRIBUTION_PREFIX + addon.id + ': ' + label;
}

function checkFn(fn, method) {
  if (typeof fn !== 'function') throw new TypeError('model.' + method + ': fn must be a function');
}

/** Validate and copy the allowed Project.change / editPointTable options; unknown keys are ignored. */
function checkOpts(opts) {
  if (opts === undefined || opts === null) return undefined;
  if (typeof opts !== 'object' || Array.isArray(opts)) throw new TypeError('model write: opts must be an object');
  const out = {};
  if (opts.keys !== undefined) {
    if (!Array.isArray(opts.keys) || !opts.keys.every((k) => typeof k === 'string')) throw new TypeError('model write: opts.keys must be an array of strings');
    out.keys = [...opts.keys];
  }
  if (opts.settle !== undefined) {
    if (typeof opts.settle !== 'boolean') throw new TypeError('model write: opts.settle must be a boolean');
    out.settle = opts.settle;
  }
  if (opts.refOk !== undefined) {
    if (typeof opts.refOk !== 'boolean') throw new TypeError('model write: opts.refOk must be a boolean');
    out.refOk = opts.refOk;
  }
  return out;
}

/** Record the add-on in the file's usesAddons and refresh Project.stamp (AL.6, "This file uses …"). */
export function stampAddonUse(p, addon, stamp = null) {
  if (!p || !addon) return;
  p.usesAddons = { ...(p.usesAddons || {}), [addon.id]: String(addon.manifest?.version || addon.version || '') };
  try {
    if (typeof stamp === 'function') { stamp(p); return; }
    if (typeof Project.stamp === 'function') Project.stamp(p);
    else if (typeof globalThis.window !== 'undefined' && globalThis.window.ccAddonsFile) globalThis.window.ccAddonsFile.stamp({ addons: p.usesAddons }, []);
  } catch { /* the record is a courtesy: never stop an edit */ }
}

/** The gated write methods, or {} when the manifest has no "model.edit". */
export function modelWriteApi(base, addon, opts = {}) {
  if (!hasModelEdit(addon)) return {};
  const getProject = opts.getProject || (() => {
    const h = typeof globalThis.window !== 'undefined' ? globalThis.window.ccAddonModel : null;
    return h && typeof h.read === 'function' ? h.read((p) => p) : null;
  });
  const stamp = opts.stamp || null;
  const done = (p) => { stampAddonUse(p, addon, stamp); return true; };
  const need = () => {
    const p = getProject();
    if (!p || typeof p.change !== 'function') throw new Error('this app has no editable model host');
    return p;
  };
  /** Project methods without a try/catch rollback of state mutations: roll back on a throw here. */
  const rollback = (p, fn) => { try { return fn(); } catch (e) { p.h.rollback(p.state); throw e; } };

  return {
    edit(label, fn, o) {
      const full = attributedLabel(addon, label); checkFn(fn, 'edit'); const options = checkOpts(o);
      const p = need();
      return rollback(p, () => p.change(full, (s) => fn(s), options || {})) ? done(p) : false;
    },
    editPointTable(label, fn, o) {
      const full = attributedLabel(addon, label); checkFn(fn, 'editPointTable'); const options = checkOpts(o);
      const p = need();
      return rollback(p, () => p.editPointTable(full, (ed, s) => fn(ed, s), options || {})) ? done(p) : false;
    },
    editPoints(label, fn, o) {
      const full = attributedLabel(addon, label); checkFn(fn, 'editPoints'); const options = checkOpts(o);
      const p = need();
      const ok = rollback(p, () => p.editPoints(full, (pts, s) => fn(pts, s), options || {}));
      return ok ? done(p) : false;
    },
    editGis(label, fn) {
      const full = attributedLabel(addon, label); checkFn(fn, 'editGis');
      const p = need();
      const ok = rollback(p, () => p.editGis(full, (map, s) => fn(map, s)));
      return ok ? done(p) : false;
    },
    editGisPoints(label, fn) {
      const full = attributedLabel(addon, label); checkFn(fn, 'editGisPoints');
      const p = need();
      return rollback(p, () => p.editGisPoints(full, (map, s, ed) => fn(map, s, ed))) ? done(p) : false;
    },
    setTin(label, tin, fn = null) {
      const full = attributedLabel(addon, label);
      if (tin !== null && (typeof tin !== 'object' || Array.isArray(tin))) throw new TypeError('model.setTin: tin must be an object or null');
      if (fn !== null && fn !== undefined && typeof fn !== 'function') throw new TypeError('model.setTin: fn must be a function');
      const p = need();
      const ok = rollback(p, () => p.setTin(full, tin, fn ? (s) => fn(s) : null));
      return ok ? done(p) : false;
    },
    undo() { return need().undo(); },
    redo() { return need().redo(); },
    nextId(prefix) {
      if (typeof prefix !== 'string') throw new TypeError('model.nextId: prefix must be a string');
      return need().nextId(prefix);
    },
  };
}

/** Extend the shared add-on API with CivilCraft's gated write methods (only for "model.edit"). */
export function civilApi(base, addon, opts = {}) {
  const writes = modelWriteApi(base, addon, opts);
  return Object.keys(writes).length ? { ...base, model: { ...(base && base.model), ...writes } } : base;
}

export default civilApi;
