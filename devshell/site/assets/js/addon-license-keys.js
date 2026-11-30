// SPDX-License-Identifier: Apache-2.0
// addon-license-keys.js — the entitlement public keys this build trusts, by key id (0.8 AL.15; docs/0.8-ADDON-LIBRARY-SPEC.md § 11.3).
// Empty until the owner creates the key on the server: `sudo -u www-data php bin/addon-entitlement-key.php --create` prints "<key id> <base64 public key>";
// paste that pair below. Until then no token verifies, so every paid add-on stays locked (fail closed). A key id is never reused; a retired key is removed.
export const ENTITLEMENT_KEYS = {
  // 'cc-entitlements-2026-1': '<base64 Ed25519 public key>',
};
