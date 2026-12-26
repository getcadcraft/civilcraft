/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bulk-toggle.js — "Enable all" / "Disable all" engine (T11).
 * Uses the public AddonLoader.setEnabled only; never mutates add-on state directly.
 * Pure module: `loader` is injected, so it runs in Node tests and in the browser shell.
 */

/** Topological order by manifest.needs. Enable: dependencies first; disable: reverse. */
export function dependencyOrder(entries, enabling) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const state = new Map();   // 0 unvisited, 1 visiting, 2 done
  const out = [];
  const visit = (id, stack = []) => {
    if (state.get(id) === 2 || !byId.has(id)) return;
    if (state.get(id) === 1) return;   // cycle: keep current order, do not recurse forever
    state.set(id, 1);
    const e = byId.get(id);
    const needs = Array.isArray(e.manifest?.needs) ? e.manifest.needs
      : (Array.isArray(e.needs) ? e.needs : []);
    for (const dep of needs) {
      const depId = typeof dep === 'string' ? dep : (dep && dep.id);
      if (depId && byId.has(depId)) visit(depId, [...stack, id]);
    }
    state.set(id, 2);
    out.push(e);
  };
  for (const e of entries) visit(e.id);
  return enabling ? out : out.reverse();
}

/** Active add-ons that still depend on `id` right now. */
export function activeDependents(entries, id, activeNow) {
  return entries.filter((x) => activeNow.has(x.id) && x.id !== id
    && (x.manifest?.needs || x.needs || []).some((d) => (typeof d === 'string' ? d : d?.id) === id));
}

/** Static preview of skipped ids (before any toggle starts). */
export function skippedIds(entries, enabling, activeIds = new Set()) {
  const skipped = new Map();
  for (const e of entries) {
    if (e.state === 'refused') {
      skipped.set(e.id, `refused: ${e.reason || 'unsigned'}`);
      continue;
    }
    if (!enabling && activeIds.has(e.id)) {
      const dependents = activeDependents(entries, e.id, activeIds);
      if (dependents.length) skipped.set(e.id, `required-by: ${dependents.map((d) => d.id).join(', ')}`);
    }
  }
  return skipped;
}

/**
 * Switch all add-ons of the current app in dependency order, fail-soft.
 * opts: { enabled: true|false, confirm?: boolean, onProgress?: (done, total, id) => void,
 *         isActive?: (entry) => boolean, scope?: 'this-app' }
 */
export async function bulkSetEnabled(loader, opts = {}) {
  const enabled = !!opts.enabled;
  const confirm = opts.confirm === true;
  if (!confirm) {
    return {
      ok: false, preview: true, enabled,
      wouldToggle: (loader.list ? loader.list() : []).map((e) => ({ id: e.id, from: e.state, to: enabled ? 'active' : 'off' })),
      reason: 'confirmation-required',
    };
  }
  const entries = dependencyOrder(loader.list ? loader.list() : [], enabled);
  const isActive = opts.isActive || ((e) => e.state === 'active' || e.state === 'ready');
  const activeNow = new Set(entries.filter(isActive).map((e) => e.id));
  const report = { ok: true, enabled, done: [], failed: [], skipped: [], reloadNeeded: [], byId: {} };

  let n = 0;
  for (const e of entries) {
    n++;
    if (e.state === 'refused') {
      const reason = `refused: ${e.reason || 'unsigned'}`;
      report.skipped.push({ id: e.id, reason });
      report.byId[e.id] = { status: 'skipped', reason };
      continue;
    }
    // Dependencies must be checked against the LIVE active set: dependents disabled earlier
    // in the same reverse-order pass no longer hold this add-on back.
    if (!enabled && activeNow.has(e.id)) {
      const dependents = activeDependents(entries, e.id, activeNow);
      if (dependents.length) {
        const reason = `required-by: ${dependents.map((d) => d.id).join(', ')}`;
        report.skipped.push({ id: e.id, reason });
        report.byId[e.id] = { status: 'skipped', reason };
        continue;
      }
    }
    const want = enabled ? (e.state !== 'active' && e.state !== 'ready') : activeNow.has(e.id);
    if (!want) {
      report.byId[e.id] = { status: 'unchanged', state: e.state };
      continue;
    }
    try {
      const res = await loader.setEnabled(e.id, enabled);
      if (res === false) {
        report.failed.push({ id: e.id, reason: 'setEnabled returned false' });
        report.byId[e.id] = { status: 'failed', reason: 'setEnabled returned false' };
      } else {
        report.done.push({ id: e.id, to: enabled ? 'active' : 'off' });
        report.byId[e.id] = { status: 'done', to: enabled ? 'active' : 'off' };
        if (e.reloadNeeded) report.reloadNeeded.push(e.id);
        if (!enabled) activeNow.delete(e.id);
      }
    } catch (err) {
      const reason = err && err.message ? err.message : String(err);
      report.failed.push({ id: e.id, reason });
      report.byId[e.id] = { status: 'failed', reason };
    }
    if (typeof opts.onProgress === 'function') opts.onProgress(n, entries.length, e.id);
  }
  report.ok = report.failed.length === 0;
  return report;
}
