/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of cc-grid (lib/grid)'s messages; the same keys are in the add-on's lang/en.json. */
/**
 * messages.js — the sentences cc-grid (lib/grid) says to a person (errors, problems, notes), keys `ccgrid.*` (docs/LANG.md § Shared libraries).
 * cc-grid (lib/grid) runs on pages and in Node (tests), so it loads no language file of its own: msg() asks the page's catalog through
 * globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}. Imports nothing.
 */

export const MESSAGES = {
  "ccgrid.xml.empty": "empty",
  "ccgrid.xml.too_large": "too large",
  "ccgrid.xml.text_outside_root": "text outside the root element",
  "ccgrid.xml.comment_open": "comment is not closed",
  "ccgrid.xml.cdata": "CDATA section",
  "ccgrid.xml.pi_open": "processing instruction is not closed",
  "ccgrid.xml.doctype": "a DOCTYPE or other declaration is not read",
  "ccgrid.xml.end_tag": "end tag",
  "ccgrid.xml.end_tag_mismatch": "end tag </{name}> does not match <{open}>",
  "ccgrid.xml.second_root": "a second root element",
  "ccgrid.xml.element_name": "element name",
  "ccgrid.xml.attr_name": "attribute name in <{element}>",
  "ccgrid.xml.attr_no_value": "attribute {name} has no value",
  "ccgrid.xml.attr_not_quoted": "attribute {name} is not quoted",
  "ccgrid.xml.attr_not_closed": "attribute {name} is not closed",
  "ccgrid.xml.lt_in_value": "\"<\" in the value of {name}",
  "ccgrid.xml.attr_twice": "attribute {name} twice in <{element}>",
  "ccgrid.xml.element_open": "<{name}> is not closed",
  "ccgrid.xml.no_root": "no root element",
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  if (s === undefined) return key;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
