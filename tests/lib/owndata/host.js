/* SPDX-License-Identifier: Apache-2.0 */
/**
 * host.js — the store an add-on's main.js builds for its panel (0.12 EC.23): the account backend over the host's api.ownData, the device backend over the
 * add-on's api.storage, and the auto backend that picks between them. One implementation for every add-on and every app.
 *
 *   ownDataStore(api) → store    (api = what an add-on gets: api.storage, and api.ownData when the manifest lists the permission library.data)
 * The host (add-on API 1.5, assets/js/addons.js ownDataHost) holds the person's Library sign-in and talks to the Library; this add-on never sees the token. Where
 * api.ownData is absent (an older host, Studio, an app with no Library sign-in, or a manifest without the permission) the device backend is the only one.
 */
import { createStore, deviceBackend, autoBackend } from './owndata.js';

/** The account backend: api.ownData, same contract as the store's backend (list / get / put / remove, signedIn, where). Null when the host gives none. */
export function hostAccount(ownData) {
  if (!ownData || typeof ownData.signedIn !== 'function' || typeof ownData.list !== 'function') return null;
  return {
    where: () => 'account',
    signedIn: () => { try { return !!ownData.signedIn(); } catch { return false; } },
    list: (format) => ownData.list(format),
    get: (id) => ownData.get(id),
    put: (rec) => ownData.put(rec),
    remove: (id) => ownData.remove(id),
  };
}

export function ownDataStore(api) {
  const device = deviceBackend(api.storage);
  return createStore({ backend: autoBackend({ account: hostAccount(api && api.ownData), device }) });
}
