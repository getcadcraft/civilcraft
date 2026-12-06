/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the add-on's engine messages; tools/lowvolt/sync.mjs copies the file, and the keys are in the add-on's lang/en.json. */
/**
 * words.js: the English text of what the low-voltage engine itself says where it has no page (why a pack or a table was not read, what was read from it,
 * the labels of the two file kinds, the note on a pack made from a project, the drawing's fallback words). A page in another language shows the add-on's
 * translation; Node and the tests read this table. The same keys are in tools/lowvolt/src/lowvolt/lang/en.json.
 */
export const MESSAGES = {
  'lowvolt.lib.ikmin': 'Ik min',
  'lowvolt.lib.own.json': 'not valid JSON',
  'lowvolt.lib.own.format': 'not a rule pack file (it must say format cadcraft-lowvolt-rules, version 1)',
  'lowvolt.lib.own.id': 'the pack needs an id',
  'lowvolt.lib.own.empty': 'the pack holds no usable value',
  'lowvolt.lib.own.values': '{n} values for {name}',
  'lowvolt.lib.own.values.region': '{n} values for {name} ({region})',
  'lowvolt.lib.own.skipped': '{n} left out (a setting this calculation does not have, or a value out of range): {list}',
  'lowvolt.lib.own.unread': '{n} marked "not checked against the standard" in the file',
  'lowvolt.lib.own.tablelong': 'the table is longer than 8000 characters',
  'lowvolt.lib.own.badline': 'not a size and amperes: "{text}"',
  'lowvolt.lib.own.noline': 'no size and amperes line found',
  'lowvolt.lib.own.sizes': '{n} sizes, {first} to {last} mm2',
  'lowvolt.lib.own.label.rules': 'Rule pack',
  'lowvolt.lib.own.label.table': 'Cable capacity table',
  'lowvolt.lib.own.cite': 'Your own data',
  'lowvolt.lib.own.nolonger': 'the kept pack no longer reads',
  'lowvolt.sample.project': 'Workshop',
  'lowvolt.sample.source': 'Transformer T1',
  'lowvolt.sample.main': 'Main board',
  'lowvolt.sample.workshop': 'Workshop board',
  'lowvolt.sample.feeder': 'Feeder to workshop board',
  'lowvolt.sample.charging': 'Vehicle charging',
  'lowvolt.sample.chargepoints': 'Charging points',
  'lowvolt.sample.compressor': 'Compressor',
  'lowvolt.sample.compmotor': 'Compressor motor',
  'lowvolt.sample.sockets': 'Sockets',
  'lowvolt.sample.outlets': 'Socket outlets',
  'lowvolt.sample.lighting': 'Lighting',
  'lowvolt.sample.luminaires': 'Luminaires',
  'lowvolt.lib.project': 'Low-voltage calculation',
  'lowvolt.lib.rules.fromproject': 'Made from the settings of a project; no value was read in a standard.'
};

/** The text of a key: the page's catalog when it has the key (globalThis.ccI18n, set by i18n.js), else the English table; {fills} are filled either way. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  return s === undefined ? key : s.replace(/\{(\w+)\}/g, (m, k) => (k in fills ? String(fills[k]) : m));
}
