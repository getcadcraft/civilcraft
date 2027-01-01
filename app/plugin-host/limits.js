/* SPDX-License-Identifier: Apache-2.0 */
/**
 * limits.js — execution limits and cancellation for plugins (ТЗ-004.01 H5).
 * Standard / Extended profiles bound wall time, VM/worker fuel and memory; a user or host AbortSignal
 * cancels a running job. No Python VM lives here — this is the host's governor for whatever runs.
 */

import { LIMIT_PROFILES } from './abi.js';

const coded = (code, message) => Object.assign(new Error(message || code), { code });

export function profileLimit(name, profiles = LIMIT_PROFILES) {
  const key = String(name || 'standard');
  if (!Object.prototype.hasOwnProperty.call(profiles, key)) throw coded('profile', 'unknown limit profile ' + key);
  return Object.freeze(profiles[key]);
}

/** Create a governor for one plugin run. */
export function createLimitGovernor({ profile = 'standard', profiles = LIMIT_PROFILES, now = () => Date.now(), makeAbortController = null } = {}) {
  let current = profileLimit(profile, profiles);
  let usedFuel = 0;
  let running = null;

  const start = ({ signal = null, timeoutMs = null, profileName = null } = {}) => {
    if (running) running.cancel('cancelled');
    const lim = profileName ? profileLimit(profileName, profiles) : current;
    const AC = makeAbortController || (typeof AbortController === 'function' ? AbortController : null);
    const ctrl = AC ? new AC() : null;
    const startedAt = now();
    usedFuel = 0;
    let timer = null, reason = null;
    const stop = (why) => {
      if (reason) return;
      reason = why;
      try { ctrl && ctrl.abort(why); } catch { /* gone */ }
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const limit = timeoutMs === null ? lim.timeoutMs : Number(timeoutMs);
    if (Number.isFinite(limit) && limit > 0 && typeof setTimeout === 'function') {
      timer = setTimeout(() => stop(coded('timeout', 'plugin run exceeded ' + limit + ' ms')), limit);
    }
    const onOuter = () => stop(coded('cancelled', 'plugin run cancelled'));
    if (signal) {
      if (signal.aborted) onOuter();
      else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', onOuter, { once: true });
    }
    const check = () => {
      if (reason) throw reason;
      if (usedFuel > lim.fuel) { stop(coded('fuel', 'plugin run exceeded its fuel limit')); throw reason; }
    };
    const ctx = {
      signal: ctrl ? ctrl.signal : null,
      limit: lim,
      check,
      consumeFuel(n = 1) { usedFuel += Math.max(0, Number(n) || 0); check(); return usedFuel; },
      elapsedMs: () => now() - startedAt,
      cancel: (why = 'cancelled') => stop(coded(why, 'plugin run ' + why)),
      close() {
        if (timer) clearTimeout(timer);
        if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onOuter);
        if (running === ctx) running = null;
      },
      get reason() { return reason; },
    };
    running = ctx;
    return ctx;
  };

  /** Run an async (or sync) function under the profile's limits; resolves to its value or rejects with a coded error. */
  async function run(fn, opts = {}) {
    const ctx = start(opts);
    try {
      const p = Promise.resolve().then(() => fn(ctx));
      const out = await (ctx.signal && typeof Promise.race === 'function'
        ? Promise.race([p, new Promise((_, rej) => ctx.signal.addEventListener('abort', () => rej(ctx.reason || coded('cancelled')), { once: true }))])
        : p);
      if (ctx.reason) throw ctx.reason;
      return out;
    } finally { ctx.close(); }
  }

  return {
    get profile() { return current.name; },
    setProfile(name) { current = profileLimit(name, profiles); return current.name; },
    profiles: () => profiles,
    fuel: () => usedFuel,
    start,
    run,
  };
}
