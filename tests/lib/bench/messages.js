/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of cc-bench (lib/bench)'s messages; the same keys are in the add-on's lang/en.json. */
/**
 * messages.js — the sentences cc-bench (lib/bench) says to a person (errors, problems, notes), keys `ccbench.*` (docs/LANG.md § Shared libraries).
 * cc-bench (lib/bench) runs on pages and in Node (tests), so it loads no language file of its own: msg() asks the page's catalog through
 * globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}. Imports nothing.
 */

export const MESSAGES = {
  "ccbench.analysis.corner": "the corner frequency must be between 0 and half the sample rate",
  "ccbench.analysis.lengths": "channels of different lengths",
  "ccbench.analysis.ends_early": "the expression ends too soon",
  "ccbench.analysis.integ": "integ needs a channel",
  "ccbench.analysis.unknown_function": "unknown function {name}",
  "ccbench.analysis.unknown_channel": "unknown channel {name}",
  "ccbench.codes.set_c_digits": "set C needs an even number of digits",
  "ccbench.codes.set_b_char": "character not in set B",
  "ccbench.codes.ean13_invalid": "not a valid EAN-13 number",
  "ccbench.codes.qr_too_long_versions": "too long for versions 1 to 4",
  "ccbench.codes.qr_too_long": "too long for this version and level",
  "ccbench.learn.labels": "needs one label for each picture",
  "ccbench.learn.classes": "needs at least two classes",
  "ccbench.learn.good_pictures": "needs at least three good pictures",
  "ccbench.learn.not_model": "not a model file",
  "ccbench.mdf4.not_mdf": "not an MDF file",
  "ccbench.mdf4.version3": "an MDF 3 file: only MDF 4 is read",
  "ccbench.mdf4.link_outside": "a block link points outside the file",
  "ccbench.mdf4.broken_block": "a broken block at {at}",
  "ccbench.mdf4.no_header": "no header block",
  "ccbench.mdf4.table_interpolated": "table, interpolated",
  "ccbench.mdf4.table": "table",
  "ccbench.mdf4.not_applied": "not applied (type {type})",
  "ccbench.mdf4.channel_kind": "channel kind {kind}",
  "ccbench.mdf4.outside_record": "outside the record",
  "ccbench.mdf4.float_bits": "float of {bits} bits",
  "ccbench.mdf4.data_type": "data type {type}",
  "ccbench.scpi.not_block": "not a block",
  "ccbench.scpi.bad_block_length": "bad block length",
  "ccbench.sequence.block_of": "(block of {n} bytes)",
  "ccbench.sample.name": "Supply and load check",
  "ccbench.sample.unit": "Simulated 10 ohm load",
  "ccbench.sample.step.volt": "Set 5 V",
  "ccbench.sample.step.limit": "Limit 1 A",
  "ccbench.sample.step.on": "Output on",
  "ccbench.sample.step.settle": "Settle",
  "ccbench.sample.step.v1": "Load voltage",
  "ccbench.sample.step.i1": "Load current",
  "ccbench.sample.step.p1": "Load power",
  "ccbench.sample.step.f1": "Signal frequency",
  "ccbench.sample.step.vpp": "Signal peak to peak",
  "ccbench.sample.step.off": "Output off",
  "ccbench.sets.not_index": "not an index file",
  "ccbench.sets.index_short": "index file is cut short",
  "ccbench.sets.not_catalogue": "not a catalogue",
  "ccbench.tdms.void": "void",
  "ccbench.tdms.extended_float": "extended float",
  "ccbench.tdms.extended_float_unit": "extended float with unit",
  "ccbench.tdms.single_float_unit": "single float with unit",
  "ccbench.tdms.double_float_unit": "double float with unit",
  "ccbench.tdms.fixed_point": "fixed point",
  "ccbench.tdms.complex_single": "complex single",
  "ccbench.tdms.complex_double": "complex double",
  "ccbench.tdms.daqmx": "DAQmx raw data",
  "ccbench.tdms.type": "type {type}",
  "ccbench.tdms.bad_path": "bad object path",
  "ccbench.tdms.not_tdms": "not a TDMS file",
  "ccbench.vision.template_larger": "the template is larger than the picture",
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
