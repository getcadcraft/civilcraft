/* SPDX-License-Identifier: Apache-2.0 */
/**
 * words.js — how this library says its words (docs/LANG.md § Shared libraries). The library has no page and no catalog of its own:
 * each module keeps an English table `MESSAGES` (keys under its own prefix) and reads it through `msg(key, fills)` made by makeMsg().
 * A page that loaded i18n.js (globalThis.ccI18n) with the key in its language file shows that language; Node, tests and any host
 * without the keys read the English in the table. Fills are written {name}; a literal brace is doubled.
 */
const FILL_RE = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function makeMsg(MESSAGES) {
  return function msg(key, fills = {}) {
    const i18n = globalThis.ccI18n;
    if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
    const s = MESSAGES[key];
    if (s === undefined) return key;
    return s.replace(FILL_RE, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
  };
}
