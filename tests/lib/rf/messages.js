/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the RF add-on's messages; the same keys are in the add-on's lang/en.json. */
/**
 * messages.js — the sentences the RF add-on (lib/rf) says to a person (problems, notes, report text), keys `rf.say.*` (docs/LANG.md § Shared libraries).
 * The engines run on pages and in Node (tests), so they load no language file of their own: msg() asks the page's catalog through
 * globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}; {{ and }} are literal braces. Imports nothing.
 */

export const MESSAGES = {
  "rf.say.hb.the_card_is_not_supported": "the card {tk} is not supported",
  "rf.say.hb.needs_a_name_two_nodes_and": "{tk} needs a name, two nodes and a value",
  "rf.say.hb.bad_value": "bad value {tk}",
  "rf.say.hb.needs_a_name_and_two_nodes": "{tk} needs a name and two nodes",
  "rf.say.hb.g_card_g_name_n_n": "G card: G name n+ n- c+ c- poly a1 a2 …",
  "rf.say.hb.bad_coefficient": "bad coefficient",
  "rf.say.hb.t_card_t_name_n_n": "T card: T name n+ n- c+ c- imax vs",
  "rf.say.hb.imax_and_vs_must_be_above": "imax and vs must be above zero",
  "rf.say.hb.m_card_m_name_d_g": "M card: M name d g s kp vt lambda",
  "rf.say.hb.the_element_is_not_supported": "the element {tk} is not supported",
  "rf.say.hb.no_hb_card": "no .hb card",
  "rf.say.hb.this_circuit_with_this_many_lines": "This circuit with this many lines needs {nUnk} unknowns; the limit is {max_unknowns}. Use fewer harmonics, a lower order or fewer nodes.",
  "rf.say.owndata.no_name": "(no name)",
  "rf.say.owndata.bit_rate_bit_s": "bit rate {bit} bit/s",
  "rf.say.owndata.eye_mask": "Eye mask",
  "rf.say.owndata.problem_bad_line": "a line that could not be read (check the numbers: bit and swing above 0, polygons of at least three x,y pairs)",
  "rf.say.owndata.problem_unknown_statement": "a statement this file format does not know (it knows name, bit, swing, keepout, keepin, source, checked)",
  "rf.say.owndata.problem_no_polygon": "the file has no keepout or keepin polygon",
  "rf.say.owndata.summary_polygons": "{name}: {out} keep-out and {inn} keep-in polygons",
  "rf.say.owndata.bit_rate_swing": "bit rate {bit} bit/s, swing {swing} V",
  "rf.say.owndata.marked_checked": "marked \"checked against the standard\" in your file: that is your statement, not ours",
  "rf.say.owndata.marked_not_checked": "marked \"not checked against the standard\" (checked no)",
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
