/* SPDX-License-Identifier: Apache-2.0 */
/**
 * isolated-project.js — isolated test project for civil_addon_probe / civil_addon_selftest (T8).
 * Never touches the open document; creates a temporary snapshot in a caller-provided store.
 */

/** Deep, JSON-safe snapshot of a plain project state. */
export function snapshotProject(project) {
  if (!project) return null;
  const state = typeof project.state === 'object' && project.state ? project.state : project;
  return JSON.parse(JSON.stringify(state));
}

/** Create a temporary project controller backed by an in-memory snapshot. */
export function createIsolatedProject(project, store = new Map(), key = 'addon-selftest') {
  const original = snapshotProject(project);
  const copy = original ? JSON.parse(JSON.stringify(original)) : null;
  store.set(key, copy);
  return {
    key,
    state: () => copy,
    restore: () => { if (original) store.set(key, JSON.parse(JSON.stringify(original))); },
    dispose: () => { store.delete(key); },
    changed: false,
  };
}

/** Filter actions that may run automatically in selftest (no network, no destructive writes). */
export function selftestAllowed(action) {
  return !action.destructive && !action.needsNetwork && !action.needsFile && action.group === 'read';
}
