/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the energy code engine's messages; the add-on's lang/en.json carries the same keys. */
/**
 * messages.js — the sentences the energy code engine says to a person (a project file that cannot be read), keys `ec.lib.*`
 * (docs/LANG.md § Shared libraries). The engine runs in pages and in Node: msg() asks the page's catalog (globalThis.ccI18n)
 * when it has the key, else it uses the English below. Fills are {n}. Imports nothing.
 */
export const MESSAGES = {
  'ec.lib.ribd.empty': 'empty',
  'ec.lib.ribd.stray_end': 'line {n}: an end with no object',
  'ec.lib.ribd.not_understood': 'line {n}: not understood',
  'ec.lib.ribd.value': 'line {n}: value not understood',
  'ec.lib.ribd.not_closed': 'the last object is not closed',
  'ec.lib.ribd.no_ruleset': 'no ruleset line',
};

export function msg(key, fill = {}) {
  let s;
  try { s = globalThis.ccI18n?.has?.(key) ? globalThis.ccI18n.t(key, fill) : undefined; } catch { s = undefined; }
  if (typeof s === 'string') return s;
  s = MESSAGES[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in fill ? String(fill[k]) : m));
}
