/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of Bus analysis page helpers (lib/buslab)'s messages; the same keys are in the add-on's lang/en.json (docs/LANG.md, Shared libraries). */
/**
 * messages.js — every sentence Bus analysis page helpers (lib/buslab) says to a person (problems, errors, report text), keys `busanalysis.m.lab.*`.
 * The library runs in a page and in Node (tests, Studio runs), so it loads no language file of its own: msg() asks the page's
 * catalog through globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}; "{{" and "}}" are
 * literal braces. Imports nothing.
 */
export const MESSAGES = {
  // runner
  'busanalysis.m.lab.runner.the_run_brought_back_no': 'the run brought back no result',
  // ui
  'busanalysis.m.lab.ui.odd_number_of_hex_digits': 'odd number of hex digits',
  // zip
  'busanalysis.m.lab.zip.not_a_zip_file': 'not a zip file',
  'busanalysis.m.lab.zip.the_zip_file_is_cut': 'the zip file is cut off',
  'busanalysis.m.lab.zip.compressed_entry': 'compressed entry {name}',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') s = s['=' + fills.n] ?? (Number(fills.n) === 1 ? s.one : s.other) ?? s.other;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
