/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of cc-em (lib/em)'s messages; the same keys are in the add-on's lang/en.json. */
/**
 * messages.js — the sentences cc-em (lib/em) says to a person (errors, problems, notes), keys `ccem.*` (docs/LANG.md § Shared libraries).
 * cc-em (lib/em) runs on pages and in Node (tests), so it loads no language file of its own: msg() asks the page's catalog through
 * globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}. Imports nothing.
 */

export const MESSAGES = {
  "ccem.k.two_inductors": "K needs two different inductors",
  "ccem.k.range": "coupling coefficient must be between -1 and 1",
  "ccem.k.bad_value": "bad coupling value",
  "ccem.digital.pulse_fit": "duty and edge time do not fit in one period",
  "ccem.digital.coupling_range": "coupling must be above 0 and below 1",
  "ccem.ibis.too_many_lines": "The file has more than 400,000 lines; it was not read.",
  "ccem.ibis.not_table_row": "Line {line}: not a table row.",
  "ccem.ibis.no_version": "No [IBIS Ver] keyword: this may not be an IBIS file.",
  "ccem.ibis.no_model": "The file has no [Model].",
  "ccem.models.nested_subckt": "Line {line}: a subcircuit inside a subcircuit definition is not read.",
  "ccem.models.no_ends": "Line {line}: .subckt {name} has no .ends.",
  "ccem.models.unsupported": "Model {name} is a {kind} device: the solver has no such device, so the card is left out.",
  "ccem.models.deep": "Subcircuits nest deeper than 20 at {name} (a loop?).",
  "ccem.spice.param": "Line {line}: the parameter {name} is not a plain number (expressions are not worked out).",
  "ccem.spice.undefined_subckt": "Line {line}: {name} uses a subcircuit that this deck does not define ({sub}).",
  "ccem.spice.deep": "Line {line}: subcircuits nest deeper than 20 (a loop?).",
  "ccem.spread.needs_tolerance": "The rule \"{rule}\" needs a tolerance such as 5%.",
  "ccem.power.duplicate": "duplicate element name {name}",
  "ccem.power.bad_value": "{name} has value {value}; it must be above zero.",
  "ccem.power.no_ground": "No node is ground (\"0\"); the circuit has no reference.",
  "ccem.power.no_ground_fix": "Name one node 0.",
  "ccem.power.bad_gate": "{name}: the gate period must be above zero.",
  "ccem.power.singular_start_detail": "The circuit cannot be solved in its starting switch state (a node or loop is not determined).",
  "ccem.power.singular_start": "The circuit cannot be solved in its starting switch state.",
  "ccem.power.too_many_steps": "The run stopped after {steps} steps.",
  "ccem.power.singular_after": "The circuit cannot be solved after {name} switched at t = {t} s.",
  "ccem.table.not_row": "not a table row: {text}",
  "ccem.table.no_points": "no points at {at}",
  "ccem.table.other_points": "the row at {at} has other current points than the first row",
  "ccem.table.empty": "empty table",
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
