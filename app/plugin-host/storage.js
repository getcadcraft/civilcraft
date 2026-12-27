/* SPDX-License-Identifier: Apache-2.0 */
/**
 * storage.js — private plugin key/value store (ТЗ-004.01 H5).
 * Bound to host_id + instance_id + addon id, with key count, value size and total size limits.
 * Used for launch counters, quotas and plugin settings.
 */

export const STORAGE_LIMITS = Object.freeze({
  maxKeys: 200,
  maxValueBytes: 64 * 1024,
  maxTotalBytes: 512 * 1024,
});
export const STORAGE_KEY_RE = /^[A-Za-z0-9_.-]{1,80}$/;
const utf8len = (s) => (typeof TextEncoder === 'function' ? new TextEncoder().encode(s).length : String(s).length);
const fail = (code, message = '') => ({ ok: false, code, message: message || code });
const ok = (v = {}) => ({ ok: true, ...v });

export function createPluginStorage({ storage = null, hostId = '', instanceId = '', addonId = '', limits = STORAGE_LIMITS } = {}) {
  const st = storage || (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } })();
  const prefix = 'cc.plugin:' + String(hostId).replace(/[^a-z0-9-]/gi, '') + ':' +
    String(instanceId).replace(/[^a-z0-9-]/gi, '') + ':' + String(addonId).replace(/[^a-z0-9.-]/gi, '') + ':';
  const full = (k) => prefix + k;
  const keys = () => {
    if (!st || typeof st.keys !== 'function') return [];
    try { return st.keys().filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)); } catch { return []; }
  };
  const read = (k) => { try { const v = st && st.getItem(full(k)); return v === null || v === undefined ? null : JSON.parse(v); } catch { return null; } };
  const write = (k, v) => { try { st && st.setItem(full(k), v); return true; } catch { return false; } };

  return {
    prefix: () => prefix,
    limits: () => limits,
    keys,
    get: read,
    has: (k) => STORAGE_KEY_RE.test(String(k)) && keys().includes(String(k)),
    set(k, value) {
      const key = String(k || '');
      if (!STORAGE_KEY_RE.test(key)) return fail('bad_key');
      if (!st) return fail('no_storage');
      let json;
      try { json = JSON.stringify(value); } catch { return fail('bad_value'); }
      if (json === undefined) return fail('bad_value');
      const size = utf8len(json);
      if (size > limits.maxValueBytes) return fail('limit_value', 'value exceeds ' + limits.maxValueBytes + ' bytes');
      const existing = keys();
      const isNew = !existing.includes(key);
      if (isNew && existing.length >= limits.maxKeys) return fail('limit_keys');
      let total = size;
      for (const other of existing) {
        if (other === key) continue;
        try { const raw = st.getItem(full(other)); total += utf8len(raw || ''); } catch { /* gone */ }
        if (total > limits.maxTotalBytes) return fail('limit_total');
      }
      if (!write(key, json)) return fail('no_storage');
      return ok({ key, size });
    },
    remove(k) {
      try { st && st.removeItem(full(String(k))); } catch { /* blocked */ }
      return ok();
    },
    clear() { for (const k of keys()) { try { st.removeItem(full(k)); } catch { /* blocked */ } } return ok(); },
    stats() {
      let count = 0, bytes = 0;
      for (const k of keys()) { count++; try { bytes += utf8len(st.getItem(full(k)) || ''); } catch { /* gone */ } }
      return { count, bytes, limits };
    },
  };
}
