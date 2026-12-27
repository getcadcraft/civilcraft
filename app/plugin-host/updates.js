/* SPDX-License-Identifier: Apache-2.0 */
/**
 * updates.js — signed update feed, ABI gate and atomic update/rollback (ТЗ-004.01 H8).
 *
 * latest.json is signed with Ed25519 by a trusted key; its ABI is checked before any package bytes
 * are loaded. Installing is an atomic staged swap with a saved previous record for rollback.
 * Dev-mode bypass requires an explicit flag and emits a warning; store builds never accept a feed.
 */

import { ed25519Verify, TRUSTED_KEYS, sha256Hex, bytesOf } from '../addons/trust.js';
import { CIVIL_HOST_ABI, SUPPORTED_ABIS, checkPluginManifest, checkAbi } from './abi.js';

export const UPDATE_FEED_FORMAT = 'cadcraft-plugin-update-feed';
export const UPDATE_FEED_VERSION = 1;
export const FEED_TOLERANCE_MS = 5 * 60 * 1000;
export const MAX_FEED_BYTES = 256 * 1024;

const verParts = (v) => String(v || '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
export function newerVersion(a, b) {
  const x = verParts(a), y = verParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** The exact text an Ed25519 signature over latest.json covers. */
export function feedDigest(feed) {
  const p = feed.package || {};
  return [
    UPDATE_FEED_FORMAT + ' ' + UPDATE_FEED_VERSION,
    String(feed.id) + ' ' + String(feed.version) + ' ' + String(feed.abi),
    String(feed.publishedAt),
    String(p.sha256 || '') + ' ' + String(p.size ?? '') + ' ' + String(p.url || ''),
  ].join('\n') + '\n';
}

const bad = (reason, detail = '', update = null) => ({ ok: false, reason, detail, update });

/**
 * Verify latest.json. ABI is validated before the package is fetched; a wrong-ABI feed never loads.
 * `now` should be the host's trusted clock.
 */
export async function verifyUpdateFeed(feed, {
  keys = TRUSTED_KEYS, abi = CIVIL_HOST_ABI, currentVersion = '0.0.0',
  now = () => Date.now(), maxFutureMs = FEED_TOLERANCE_MS, verify = ed25519Verify,
} = {}) {
  if (!feed || typeof feed !== 'object' || Array.isArray(feed) || feed.format !== UPDATE_FEED_FORMAT) return bad('format', 'latest.json format');
  if (feed.feedVersion !== undefined && feed.feedVersion !== UPDATE_FEED_VERSION) return bad('format', 'latest.json feedVersion');
  const p = feed.package;
  if (typeof feed.id !== 'string' || !/^[a-z][a-z0-9.-]{1,63}$/.test(feed.id)) return bad('format', 'feed id');
  if (typeof feed.version !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(feed.version)) return bad('format', 'feed version');
  if (!Number.isFinite(Number(feed.publishedAt))) return bad('format', 'publishedAt');
  if (!p || typeof p.url !== 'string' || !/^https:\/\/[^\s"'<>]+$/.test(p.url) || !/^[0-9a-f]{64}$/.test(String(p.sha256 || '')) || !Number.isInteger(p.size) || p.size < 0) return bad('format', 'package descriptor');
  const sg = feed.signature;
  if (!sg || sg.alg !== 'Ed25519' || typeof sg.key !== 'string' || typeof sg.sig !== 'string') return bad('unsigned', 'missing Ed25519 signature');
  const gate = checkAbi(feed.abi);
  if (!gate.ok) return bad('abi', 'unsupported abi ' + String(feed.abi));
  // Signature over the canonical digest: an untrusted feed cannot pass.
  const pub = Object.prototype.hasOwnProperty.call(keys, sg.key) ? keys[sg.key] : null;
  if (!pub) return bad('key', 'untrusted signing key');
  let sig, key;
  try {
    const b64 = (s) => { const bin = atob(String(s)); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    sig = b64(sg.sig); key = b64(pub);
  } catch { return bad('signature', 'bad base64'); }
  let good = false;
  try { good = await verify(key, sig, new TextEncoder().encode(feedDigest(feed))); } catch { good = false; }
  if (!good) return bad('signature', 'Ed25519 verification failed');
  if (Number(feed.publishedAt) > now() + maxFutureMs) return bad('stale', 'feed timestamp is in the future');
  if (currentVersion && !newerVersion(feed.version, currentVersion)) return bad('version', 'no newer version');
  const update = { id: feed.id, version: feed.version, abi: gate.abi, publishedAt: Number(feed.publishedAt), package: { ...p }, key: sg.key };
  return { ok: true, reason: '', detail: '', update };
}

/** Signed-key manager with atomic staged swap and rollback. */
export function createUpdateManager({
  store = null, fetchFn = null, keys = TRUSTED_KEYS, abi = CIVIL_HOST_ABI,
  currentVersion = '0.0.0', now = () => Date.now(), bundledOnly = false,
  devMode = false, verifyPackage = null,
} = {}) {
  const get = async (k) => (store ? await store.get(k) : null);
  const put = async (rec) => (store ? await store.put(rec) : null);
  const del = async (k) => (store ? await store.del(k) : null);
  const stageKey = (id) => id + '.stage';
  const backupKey = (id) => id + '.previous';

  return {
    currentVersion: () => currentVersion,
    setStore: (s) => { store = s; },
    async check(feedUrl, opts = {}) {
      if (bundledOnly) return bad('bundled-only', 'store builds do not install updates');
      const fn = fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
      if (!fn) return bad('network', 'no fetch implementation');
      let feed;
      try {
        const res = await fn(String(feedUrl), { cache: 'no-store', credentials: 'omit' });
        if (!res || !res.ok) return bad('network', 'latest.json could not be read');
        const text = await res.text();
        if (text.length > MAX_FEED_BYTES * 2) return bad('size', 'feed is too large');
        feed = JSON.parse(text);
      } catch (e) { return bad('format', e && e.message); }
      const r = await verifyUpdateFeed(feed, { keys, abi, currentVersion, now, ...opts });
      return r.ok ? { ...r, feed } : r;
    },
    /**
     * Apply a verified feed with package bytes. Checks sha256, the package's own manifest ABI and
     * (when given) its Ed25519 package signature before swapping. On failure the previous record is
     * restored. Dev-mode bypass (allowUnsignedDev) is refused in store builds.
     */
    async apply(feed, packageBytes, { allowUnsignedDev = false, signature = null, manifest = null, files = null } = {}) {
      if (bundledOnly) return bad('bundled-only', 'store builds do not install updates');
      let warning = '';
      let check;
      if (allowUnsignedDev && devMode) {
        check = { ok: true, update: { id: feed.id, version: feed.version, abi: feed.abi, package: feed.package || {} } };
        warning = 'dev-mode: unsigned update feed';
      } else {
        check = await verifyUpdateFeed(feed, { keys, abi, currentVersion, now });
        if (!check.ok) return check;
      }
      const update = check.update;
      const bytes = await bytesOf(packageBytes);
      if (bytes.length !== update.package.size) return bad('size', 'package size does not match the feed');
      const digest = await sha256Hex(bytes);
      if (digest !== update.package.sha256) return bad('signature', 'package sha256 does not match the feed');
      if (manifest) {
        const pm = checkPluginManifest(manifest, { abi });
        if (!pm.ok) return bad(pm.reason, 'package manifest: ' + pm.detail);
      }
      if (typeof verifyPackage === 'function') {
        const pkg = { manifest: manifest || JSON.parse(new TextDecoder().decode(bytes)), files: files || { 'addon.json': bytes }, signature };
        const v = await verifyPackage(pkg, { keys });
        if (!v.ok) return bad('signature', 'package signature: ' + v.reason);
      }
      const id = update.id;
      const old = await get(id);
      const staged = { id: stageKey(id), version: update.version, abi: update.abi, bytes, signature, installedAt: now() };
      const backup = { id: backupKey(id), record: old, at: now() };
      const record = { id, version: update.version, abi: update.abi, bytes, signature, manifest, files, previousId: backupKey(id), installedAt: now() };
      try {
        await put(staged);
        await put(backup);
        await put(record);
        await del(stageKey(id));
        return { ok: true, reason: '', warning, update, rolledBack: false };
      } catch (e) {
        try { if (old) await put(old); else await del(id); } catch { /* best effort */ }
        try { await del(stageKey(id)); } catch { /* best effort */ }
        return { ok: false, reason: 'rollback', detail: e && e.message, rolledBack: true };
      }
    },
    /** Restore the last working version. → {ok, version} */
    async rollback(id) {
      const b = await get(backupKey(id));
      if (!b || !b.record) return { ok: false, reason: 'no_backup' };
      try {
        await put(b.record);
        await del(backupKey(id));
        return { ok: true, version: b.record.version || '' };
      } catch (e) { return { ok: false, reason: 'rollback', detail: e && e.message }; }
    },
    history: async (id) => { const b = await get(backupKey(id)); return b && b.record ? [b.record] : []; },
  };
}
