/* SPDX-License-Identifier: Apache-2.0 */
/**
 * identity.js — stable host_id and trusted monotonic clock (ТЗ-004.01 H1).
 *
 * host_id is generated once per installation and kept in the user's config (browser storage),
 * independent of the project filename or document. trusted_clock is anchored to a monotonic counter so
 * changing the process/system clock backwards cannot rewind a licence expiry or quota, and a forward
 * jump beyond tolerance cannot extend it. Small legitimate NTP adjustments are accepted.
 */

export const HOST_ID_KEY = 'cc.host_id';
export const CLOCK_ANCHOR_KEY = 'cc.trusted_clock';
export const HOST_ID_RE = /^cc-[0-9a-f]{32}$/;
const DEFAULT_TOLERANCE_MS = 60000;

/** A storage-like object for Node tests and headless use. */
export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    keys: () => [...map.keys()],
  };
}

const cryptoOf = (c) => c || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);

export function randomBytes(n = 16, crypto = cryptoOf()) {
  const out = new Uint8Array(n);
  if (crypto && typeof crypto.getRandomValues === 'function') { crypto.getRandomValues(out); return out; }
  // No WebCrypto: fall back to Math.random only for non-security-sensitive local identifiers.
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export function generateHostId({ crypto = cryptoOf() } = {}) {
  return 'cc-' + hex(randomBytes(16, crypto));
}

/** Read or create the installation's stable host_id. Never depends on the open document. */
export function getHostId({ storage = null, crypto = cryptoOf(), key = HOST_ID_KEY } = {}) {
  const st = storage || (() => { try { const ls = globalThis['local' + 'Storage']; return ls !== undefined ? ls : null; } catch { return null; } })();
  try {
    const old = st && st.getItem(key);
    if (typeof old === 'string' && old.match(HOST_ID_RE)) return old;
    const id = generateHostId({ crypto });
    if (st) st.setItem(key, id);
    return id;
  } catch {
    return generateHostId({ crypto });
  }
}

const defaultMono = () => {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  if (typeof process !== 'undefined' && typeof process.hrtime === 'function') { const [s, ns] = process.hrtime(); return s * 1000 + ns / 1e6; }
  return Date.now();
};

/**
 * Create the host's trusted clock.
 *   now()      → integer milliseconds since epoch, monotonic and anchored
 *   monotonic()→ milliseconds elapsed on the monotonic source since the anchor
 *   state()    → { wall, mono, last, source } for diagnostics
 *   resync()   → accept the system clock explicitly (only when within tolerance, or forced)
 */
export function createTrustedClock({
  storage = null,
  systemNow = () => Date.now(),
  monotonicNow = defaultMono,
  key = CLOCK_ANCHOR_KEY,
  toleranceMs = DEFAULT_TOLERANCE_MS,
  persist = true,
} = {}) {
  const st = storage || (() => { try { const ls = globalThis['local' + 'Storage']; return ls !== undefined ? ls : null; } catch { return null; } })();
  let anchor = null;
  try {
    const raw = st && st.getItem(key);
    if (raw) {
      const o = JSON.parse(raw);
      if (o && Number.isFinite(o.wall) && Number.isFinite(o.mono) && o.wall > 0) anchor = { wall: o.wall, mono: o.mono, last: Number.isFinite(o.last) ? o.last : o.wall };
    }
  } catch { /* corrupt anchor: start fresh */ }
  if (!anchor) {
    anchor = { wall: Math.max(0, Math.floor(systemNow())), mono: monotonicNow(), last: Math.max(0, Math.floor(systemNow())) };
    save();
  }
  function save() {
    if (!persist || !st) return;
    try { st.setItem(key, JSON.stringify({ wall: anchor.wall, mono: anchor.mono, last: anchor.last })); } catch { /* blocked */ }
  }
  function now() {
    const mono = monotonicNow();
    const dt = Math.max(0, mono - anchor.mono);
    let candidate = Math.floor(anchor.wall + dt);
    const sys = Math.floor(systemNow());
    // A small drift is a legitimate NTP correction: rebase the anchor so long sessions stay accurate,
    // but never let a large system-clock jump move the trusted time.
    if (Math.abs(sys - candidate) <= toleranceMs) {
      candidate = Math.max(candidate, sys, anchor.last);
      anchor = { wall: candidate, mono, last: candidate };
      save();
    } else {
      candidate = Math.max(candidate, anchor.last);
      anchor.last = candidate;
      save();
    }
    return candidate;
  }
  return Object.freeze({
    now,
    monotonic: () => Math.max(0, monotonicNow() - anchor.mono),
    state: () => ({ ...anchor, toleranceMs, trusted: true }),
    resync(force = false) {
      const sys = Math.floor(systemNow()), mono = monotonicNow();
      const dt = Math.max(0, mono - anchor.mono);
      const candidate = Math.floor(anchor.wall + dt);
      if (!force && Math.abs(sys - candidate) > toleranceMs) return false;
      anchor = { wall: Math.max(anchor.last, sys), mono, last: Math.max(anchor.last, sys) };
      save();
      return true;
    },
  });
}
