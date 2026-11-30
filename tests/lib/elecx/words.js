/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the exchange format's messages; tools/lowvolt/sync.mjs copies the file, and the keys are in the add-on's lang/en.json. */
/**
 * words.js: the English text of the reasons exchange.js gives when a file cannot be read (no page, no catalog here). A page in another language shows the
 * add-on's translation; Node and the tests read this table. The same keys are in tools/lowvolt/src/lowvolt/lang/en.json.
 */
export const MESSAGES = {
  'elecx.err.notfile': 'Not an electrical exchange file.',
  'elecx.err.format': 'The file does not say it is a {format} file.',
  'elecx.err.version': 'The file is version {version}; this reader knows version {known}.',
  'elecx.err.id.missing': 'A row of {kind} has no id.',
  'elecx.err.id.twice': 'The id {id} is used twice in {kind}.',
  'elecx.err.link': '{kind} {id}: {field} points to {to}, which is not in the file.',
  'elecx.err.nopanel': 'Circuit {id} has no panel.',
  'elecx.err.load': 'Circuit {id} lists the load {load}, which is not in the file.',
  'elecx.err.rating': 'Circuit {id}: the device rating must be over 0 A.',
  'elecx.err.negative': 'Cable {id}: {field} cannot be negative.',
  'elecx.err.pf': 'Load {id}: the power factor must be over 0 and at most 1.',
  'elecx.err.loop': 'Panel {id} feeds itself through its own circuits.',
  'elecx.err.json': 'The file is not JSON: {why}'
};

/** The text of a key: the page's catalog when it has the key (globalThis.ccI18n, set by i18n.js), else the English table; {fills} are filled either way. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  return s === undefined ? key : s.replace(/\{(\w+)\}/g, (m, k) => (k in fills ? String(fills[k]) : m));
}
