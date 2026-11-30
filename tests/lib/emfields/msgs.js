/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: English table of the Fields solvers words a person reads (docs/LANG.md, Shared libraries); the add-on's lang/en.json carries the same keys and a page in another language wins through globalThis.ccI18n */
export const MESSAGES = {
  "fields.error.singular": "singular matrix",
  "fields.error.unconnected": "a node is not connected to any known temperature",
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
