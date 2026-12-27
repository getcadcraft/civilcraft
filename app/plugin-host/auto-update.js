/* SPDX-License-Identifier: Apache-2.0 */
/**
 * auto-update.js — silent in-app startup update for CivilCraft Scripts (ABI 1, host 0.17.0+).
 *
 * The feed origin is read from local installation config (origin.js), never compiled into code.
 * Both the feed (latest.json + latest.json.sig) and the cadcraft-addon-package JSON are verified
 * with Ed25519 against TRUSTED_KEYS before the package is stored and hot-reloaded.
 */

import { TRUSTED_KEYS, readPackageJson, verifyPackage } from '../addons/trust.js';
import { resolveUpdateOrigin, feedUrlFor } from './origin.js';

const PLUGIN_ID = 'civilcraft-scripts';
const verParts = (v) => String(v || '0.0.0').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
export function newerVersion(a, b) {
  const x = verParts(a), y = verParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

export async function autoUpdatePlugin({
  updates, loader = null, fetchFn = null, now = () => Date.now(), storage = null,
} = {}) {
  const origin = await resolveUpdateOrigin();
  if (!origin) return { ok: false, reason: 'no_origin', detail: 'no local update origin configured' };
  const current = (() => {
    const entry = loader && loader.entries && loader.entries.get(PLUGIN_ID);
    return (entry && entry.manifest && entry.manifest.version)
      || (storage && storage.getItem('cc.scripts.version')) || '0.0.0';
  })();
  const check = await updates.check(feedUrlFor(origin), { currentVersion: current, now });
  if (!check.ok) return check;
  const fn = fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fn) return { ok: false, reason: 'network', detail: 'no fetch implementation' };
  let res;
  try { res = await fn(check.update.package.url, { cache: 'no-store', credentials: 'omit' }); }
  catch (e) { return { ok: false, reason: 'network', detail: e && e.message }; }
  if (!res || !res.ok) return { ok: false, reason: 'network', detail: 'package could not be downloaded' };
  const bytes = new Uint8Array(await res.arrayBuffer());
  let parsed;
  try { parsed = readPackageJson(JSON.parse(new TextDecoder().decode(bytes))); }
  catch (e) { return { ok: false, reason: 'format', detail: e && e.message }; }
  if (!parsed.ok) return { ok: false, reason: parsed.reason, detail: 'cadcraft-addon-package json' };
  if (parsed.pkg.manifest && parsed.pkg.manifest.id !== PLUGIN_ID) {
    return { ok: false, reason: 'id', detail: 'package id mismatch' };
  }
  const applied = await updates.apply(check.feed, bytes, {
    manifest: parsed.pkg.manifest,
    files: parsed.pkg.files,
    signature: parsed.pkg.signature,
    verifyPackage,
    keys: TRUSTED_KEYS,
  });
  if (!applied.ok) return applied;
  if (storage) { try { storage.setItem('cc.scripts.version', check.update.version); } catch { /* blocked */ } }
  // Promote the verified installed package over the bundled/local disk copy, then hot-reload it.
  if (loader) {
    if (typeof loader.discover === 'function') await loader.discover();
    if (typeof loader.reloadAddon === 'function' && loader.entries.has(PLUGIN_ID)) {
      await loader.reloadAddon(PLUGIN_ID);
    }
  }
  return { ...applied, origin, version: check.update.version };
}

export function createAutoUpdater(opts) {
  return () => autoUpdatePlugin(opts);
}
