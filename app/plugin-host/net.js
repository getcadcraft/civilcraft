/* SPDX-License-Identifier: Apache-2.0 */
/**
 * net.js — allowlisted outbound network for plugins (ТЗ-004.01 H5).
 * Off by default: consent must be given explicitly by the person, only origins in the host's allowlist
 * are reachable, and outgoing requests are rate-limited, sized and timed out.
 */

export const NET_LIMITS = Object.freeze({
  maxRequests: 10,
  windowMs: 60000,
  timeoutMs: 15000,
  maxBytes: 512 * 1024,
});

const coded = (code, message = '') => Object.assign(new Error(message || code), { code });
const parseOrigin = (url) => {
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    return u.origin;
  } catch { return null; }
};

export function createNetHost({
  fetchFn = null,
  allowedOrigins = [],
  consent = false,
  limits = NET_LIMITS,
  now = () => Date.now(),
} = {}) {
  let origins = new Set(allowedOrigins.map(String).filter((o) => /^https?:\/\/[^\s/]+$/i.test(o)));
  let agreed = !!consent;
  const hits = [];

  const check = (url) => {
    if (!agreed) throw coded('consent', 'network access is off; the person has not allowed it');
    const origin = parseOrigin(url);
    if (!origin) throw coded('url', 'only http(s) URLs without credentials are allowed');
    if (!origins.has(origin)) throw coded('origin', 'origin is not in the host allowlist: ' + origin);
    const t = now();
    while (hits.length && t - hits[0] >= limits.windowMs) hits.shift();
    if (limits.maxRequests > 0 && hits.length >= limits.maxRequests) throw coded('rate', 'network rate limit exceeded');
    hits.push(t);
    return origin;
  };

  return {
    enabled: () => agreed && origins.size > 0,
    consent: () => agreed,
    allowedOrigins: () => [...origins],
    limits: () => limits,
    grantConsent(v = true) { agreed = !!v; return agreed; },
    revokeConsent() { agreed = false; },
    configure({ allowedOrigins: next, consent: nextConsent } = {}) {
      if (Array.isArray(next)) origins = new Set(next.map(String).filter((o) => /^https?:\/\/[^\s/]+$/i.test(o)));
      if (nextConsent !== undefined) agreed = !!nextConsent;
      return this.enabled();
    },
    async request(url, opts = {}) {
      check(url);
      const fn = fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!fn) throw coded('disabled', 'no fetch implementation');
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timeout = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : limits.timeoutMs;
      let timer = null;
      if (ctrl && timeout > 0 && typeof setTimeout === 'function') timer = setTimeout(() => ctrl.abort(), timeout);
      try {
        const res = await fn(url, { ...opts, signal: ctrl ? ctrl.signal : opts.signal, credentials: 'omit', redirect: 'error' });
        // Bounded read: never hand an unbounded body to a plugin.
        if (res && typeof res.arrayBuffer === 'function' && typeof res.text === 'function' && typeof Response === 'function') {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > limits.maxBytes) throw coded('size', 'response exceeds the size limit');
          const headers = new Headers(res.headers);
          headers.delete('content-encoding');
          return new Response(buf, { status: res.status, statusText: res.statusText, headers });
        }
        return res;
      } catch (e) {
        if (e && e.code) throw e;
        throw coded('network', e && e.message);
      } finally { if (timer) clearTimeout(timer); }
    },
    fetch(url, opts = {}) { return this.request(url, opts); },
  };
}
