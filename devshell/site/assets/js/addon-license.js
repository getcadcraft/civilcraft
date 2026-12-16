// SPDX-License-Identifier: Apache-2.0
// addon-license.js — what `api.license` is made of (0.8 AL.15; docs/0.8-ADDON-LIBRARY-SPEC.md § 11.3).
//
// DOM-free. A paid add-on is handed a SIGNED ENTITLEMENT with the resolved list (/api/v1/account/addons, `entitlement` on each paid item):
// `base64url(payload).base64url(signature)`, Ed25519 over "cc-entitlement-v1\n" + the payload JSON (AddonEntitlements.php). The signature is
// checked here with the public key the build carries; the token works offline until its `exp` (30 days after the last sync) and never past the
// entitlement's own end. Nothing here talks to a server, and an add-on makes no licence-server calls of its own (spec § 11.5).
//
//   const lic = makeLicense({ item: 'acme.pipes', token, publicKey, now: () => Date.now() });
//   await lic.ready;            // verified once
//   lic.has('export-dxf')       // a paid feature: true only when the token lists it, or lists none (the whole item was bought)
//   lic.active()                // is the item itself licensed right now
//   lic.state()                 // { ok, reason: 'ok'|'none'|'bad-signature'|'expired'|'other-item'|'unsupported', expires, permanent, days_left, major }
//                               // `permanent`: a permanent unlock token (exp year 9999, perm true); it never expires, `expires` is null
//
// Fail closed: no token, a bad signature, another item's token or a missing Ed25519 in the browser all answer false. The free part of a
// "free + paid features" listing never calls this, so it works without paying.

const PREFIX = 'cc-entitlement-v1\n';
const DAY = 86400000;

/** A permanent unlock (MK.8): `exp` 9999-12-31 and `perm` true, both signed. It is bound to the account, the item and the major version. */
export const PERM_EXP = 253402300799;   // 9999-12-31 23:59:59 UTC: older builds, which know no `perm`, accept it as a far date
export function isPermanent(p) { return !!p && p.perm === true && Number.isFinite(p.exp) && p.exp >= PERM_EXP; }

function unb64u(s) {
  const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** Verify one token. → { ok, reason, payload }. `now` in ms. */
export async function verifyEntitlement(token, publicKeyB64, now = Date.now(), subtle = globalThis.crypto && globalThis.crypto.subtle) {
  if (typeof token !== 'string' || token.split('.').length !== 2) return { ok: false, reason: 'none' };
  if (!subtle) return { ok: false, reason: 'unsupported' };
  let payloadBytes, sig, pub;
  try {
    const [p, s] = token.split('.');
    payloadBytes = unb64u(p); sig = unb64u(s);
    const raw = atob(publicKeyB64); pub = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) pub[i] = raw.charCodeAt(i);
  } catch (e) { return { ok: false, reason: 'bad-signature' }; }
  let good = false;
  try {
    const key = await subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
    const msg = new Uint8Array(PREFIX.length + payloadBytes.length);
    for (let i = 0; i < PREFIX.length; i++) msg[i] = PREFIX.charCodeAt(i);
    msg.set(payloadBytes, PREFIX.length);
    good = await subtle.verify({ name: 'Ed25519' }, key, sig, msg);
  } catch (e) { return { ok: false, reason: 'unsupported' }; }
  if (!good) return { ok: false, reason: 'bad-signature' };
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(payloadBytes)); } catch (e) { return { ok: false, reason: 'bad-signature' }; }
  if (!payload || payload.v !== 1 || !Number.isFinite(payload.exp)) return { ok: false, reason: 'bad-signature' };
  if (isPermanent(payload)) return { ok: true, reason: 'ok', payload };   // a permanent unlock: no end, inside the signature
  if (payload.exp * 1000 <= now) return { ok: false, reason: 'expired', payload };
  return { ok: true, reason: 'ok', payload };
}

/** The `api.license` object for one add-on. `now` is a function returning ms (tests move it). */
export function makeLicense({ item, token, publicKey, now = () => Date.now(), subtle } = {}) {
  let res = { ok: false, reason: 'none' };
  const ready = (async () => {
    res = await verifyEntitlement(token, publicKey, now(), subtle);
    if (res.ok && res.payload.item !== item) res = { ok: false, reason: 'other-item' };
    return res;
  })();
  // The signature was checked once; the clock is read on every call, so a token that runs out while the app is open stops working.
  const live = () => res.ok && (isPermanent(res.payload) || res.payload.exp * 1000 > now());
  return {
    ready,
    active: () => live(),
    has(feature) {
      if (!live()) return false;
      const f = res.payload.features;
      return !Array.isArray(f) || f.length === 0 || f.includes(String(feature));
    },
    state() {
      const perm = !!res.payload && isPermanent(res.payload);
      const exp = res.payload && !perm ? res.payload.exp * 1000 : null;   // a permanent unlock has none
      const reason = res.ok && !live() ? 'expired' : res.reason;
      return { ok: live(), reason, expires: exp, permanent: perm, days_left: exp ? Math.max(0, Math.floor((exp - now()) / DAY)) : 0,
               major: res.payload ? res.payload.major : null, source: res.payload ? res.payload.src : null };
    },
  };
}

/** Does a version fit what was bought? A one-time purchase covers its major; `major` null = every version. */
export function coversVersion(state, version) {
  if (!state || !state.ok) return false;
  if (state.major === null || state.major === undefined) return true;
  const m = parseInt(String(version).split('.')[0], 10);
  return Number.isFinite(m) && m <= state.major;
}
