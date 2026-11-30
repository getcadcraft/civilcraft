/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source table of this module's messages; the same keys are in the add-on's lang/en.json. */
/**
 * msg.js — the words the DOM-free loads engine hands to a person. The English table is the source; the same keys are in lang/en.json.
 * msg() prefers the page's catalog (globalThis.ccI18n, set by i18n.js) and falls back to this table, so Node and the tests read English with no init.
 */
export const MESSAGES = {
  'eul.err.singular': 'singular heat balance',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') {
    const n = fills.n;
    s = s['=' + n] !== undefined ? s['=' + n] : s[new Intl.PluralRules('en').select(Number(n))] ?? s.other;
  }
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
