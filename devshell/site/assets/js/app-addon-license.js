// SPDX-License-Identifier: Apache-2.0
// app-addon-license.js — mounts `api.license` in the add-on host (0.8 AL.15; spec § 11.3). DOM-free, no network.
//
// The account sync (app-addons-account.js) hands every resolved item here (`setItems(items)`); a paid item carries its signed `entitlement` token.
// addons.js asks `window.ccAddonLicense(id)` for the add-on's `api.license` (addon-license.js makeLicense) and `window.ccAddonLicenseGate(id)` before
// it loads a paid item's code: a paid item without a live, verified entitlement does not load; the free part of a "free + paid features" add-on is a
// separate free listing and never asks. The items (and their tokens) are cached by the account module, so a token works offline until its `exp`
// (30 days after the last sync), and never past the entitlement's own end.
import { makeLicense } from './addon-license.js';
import { ENTITLEMENT_KEYS } from './addon-license-keys.js';

const items = new Map();   // id → { paid, token }
const licenses = new Map();   // id → { token, lic }
const paidIds = new Set();    // 0.9 OF.4/OF.5: every paid listing the page knows (app-shell.inc), so a paid package that is NOT on this device's list
                              // (a file someone handed over) is still gated: no live entitlement, no load

function keyOf(token, keys) {
  try {
    const p = JSON.parse(atob(String(token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    return Object.prototype.hasOwnProperty.call(keys, p.kid) ? keys[p.kid] : null;
  } catch { return null; }
}

/** Replace what is known from a resolved list (every sync, and the cached list at start). */
export function setItems(list) {
  items.clear();
  for (const i of Array.isArray(list) ? list : []) if (i && typeof i.id === 'string') items.set(i.id, { paid: !!i.paid, token: typeof i.entitlement === 'string' ? i.entitlement : null });
}

/** The license object for one add-on; null when nothing is held (the loader then uses its inert one). */
export function licenseFor(id, { keys = ENTITLEMENT_KEYS, now } = {}) {
  const it = items.get(id);
  if (!it || !it.token) return null;
  const publicKey = keyOf(it.token, keys);
  if (!publicKey) return null;
  const old = licenses.get(id);
  if (old && old.token === it.token && old.publicKey === publicKey && old.now === now) return old.lic;
  const lic = makeLicense({ item: id, token: it.token, publicKey, ...(now ? { now } : {}) });
  licenses.set(id, { token: it.token, publicKey, now, lic });
  return lic;
}

/** The paid listing ids (0.9 OF.4): an id here is paid even when this device's list does not name it. */
export function setPaid(ids) { paidIds.clear(); for (const id of Array.isArray(ids) ? ids : []) if (typeof id === 'string') paidIds.add(id); }

/** null = go ahead; else the reason a paid item's code must not load. */
export async function gate(id, opts = {}) {
  const it = items.get(id);
  if (!it && paidIds.has(id)) return 'paid:no-entitlement';
  if (!it || !it.paid) return null;
  const lic = licenseFor(id, opts);
  if (!lic) return 'paid:no-entitlement';
  await lic.ready;
  return lic.active() ? null : 'paid:' + lic.state().reason;
}

export function install(win = globalThis) {
  win.ccAddonLicense = (id) => licenseFor(id);
  win.ccAddonLicenseGate = (id) => gate(id);
  win.ccAddonLicenseSet = setItems;
  win.ccAddonLicensePaid = setPaid;
}
if (typeof window !== 'undefined') install(window);
