/* SPDX-License-Identifier: Apache-2.0 */
/**
 * failures.js — plugin failure journal (ТЗ-004.01 H5), visible in Activity.
 * Stores cause + plugin version + phase, bounded and never containing secrets.
 */

export const FAILURES_KEY = 'cc.plugin_failures';
export const MAX_FAILURES = 200;

export function createFailureLog({ storage = null, max = MAX_FAILURES, activity = null, now = () => Date.now(), key = FAILURES_KEY } = {}) {
  const subs = new Set();
  let rows = [];
  try {
    const raw = storage && storage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) rows = parsed.slice(0, max);
  } catch { rows = []; }
  const save = () => {
    try { if (storage) storage.setItem(key, JSON.stringify(rows)); } catch { /* storage blocked */ }
  };
  const emit = (row) => {
    for (const fn of subs) { try { fn(row); } catch { /* listener */ } }
    if (activity) {
      try {
        if (typeof activity.push === 'function') activity.push({ type: 'plugin_failure', ...row });
        else if (typeof activity === 'function') activity({ type: 'plugin_failure', ...row });
      } catch { /* Activity is optional */ }
    }
  };
  return {
    record({ addonId = '', version = '', code = 'error', reason = '', phase = 'activate', stack = '' } = {}) {
      const row = {
        at: now(), addonId: String(addonId).slice(0, 80), version: String(version).slice(0, 40),
        code: String(code).slice(0, 60), reason: String(reason || code).slice(0, 400),
        phase: String(phase).slice(0, 40), stack: String(stack || '').slice(0, 600),
      };
      rows = [row, ...rows].slice(0, max);
      save();
      emit(row);
      return row;
    },
    list({ addonId = null, limit = max, since = 0 } = {}) {
      return rows.filter((r) => (!addonId || r.addonId === addonId) && r.at >= since).slice(0, limit);
    },
    clear() { rows = []; save(); },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
