/* SPDX-License-Identifier: Apache-2.0 */
/**
 * owndata.js — the Firmware add-on's format for "Your own data" (0.12 EC.23; DOM-free).
 *
 *   cadcraft-rule-texts   a plain text file of the person's own rule wording, taken from THEIR copy of the document: one rule per line,
 *                         `<rule id><space or tab><text>`; ids like `11.4`, `Rule 11.4`, `Dir 4.1`; a line whose first character is '#' is a comment; blank lines are ignored.
 *                         When a set is in use a finding shows the person's text beside our rule number; with none, findings read as before.
 *
 * We do not hold the document and ship none of its words (misra.js): this file is read, kept and shown back as the person's own; nothing else here has a rule's text.
 *
 *   parseRuleTexts(text) → { ok, rules: [{ id, text }], problems: [{ line, message }] }
 *   ruleTextMap(text) → { '11.4': 'text…', 'dir 4.1': … }   (ids as `n.n`, directives as `dir n.n`)
 *   registerFirmwareFormats()
 */
import { registerFormat } from '../owndata/owndata.js';
import { RULES } from './misra.js';
import { msg } from './messages.js';

export const TEXTS_FORMAT = 'cadcraft-rule-texts';
const LINE = /^(?:(rule|dir(?:ective)?)[ \t]+)?(\d{1,3}\.\d{1,3})(?:[ \t]+|[ \t]*[:\-][ \t]*)(\S.*)$/i;
const MAX_TEXT = 1000;
const ours = new Set(RULES.map((r) => r.rule));

export function parseRuleTexts(text) {
  const rules = [], problems = [], seen = new Set();
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim();
    if (!s || s.startsWith('#')) return;
    const m = LINE.exec(s);
    if (!m) { problems.push({ line: i + 1, message: msg('firmware.say.owndata.a_line_must_start_with_a'), code: 'fw.line' }); return; }
    const id = (/^dir/i.test(m[1] || '') ? 'dir ' : '') + m[2].replace(/\b0+(\d)/g, '$1');
    if (seen.has(id)) { problems.push({ line: i + 1, message: msg('firmware.say.owndata.rule_appears_twice', { id }), code: 'fw.dup', about: id }); return; }
    if (m[3].length > MAX_TEXT) { problems.push({ line: i + 1, message: msg('firmware.say.owndata.the_text_is_longer_than_characters', { max_text: MAX_TEXT }), code: 'fw.long' }); return; }
    seen.add(id); rules.push({ id, text: m[3].trim() });
  });
  if (!rules.length && !problems.length) problems.push({ line: 0, message: msg('firmware.say.owndata.the_file_has_no_rule_lines'), code: 'fw.empty' });
  return { ok: rules.length > 0 && problems.length === 0, rules, problems };
}

export const ruleTextMap = (text) => Object.fromEntries(parseRuleTexts(text).rules.map((r) => [r.id, r.text]));

export function registerFirmwareFormats() {
  registerFormat({
    format: TEXTS_FORMAT, version: 1, addon: 'firmware', label: msg('firmware.say.owndata.rule_texts'), accept: ['.txt'],
    parse(text, fileName = '') {
      const r = parseRuleTexts(text);
      if (!r.ok) return { ok: false, name: '', summary: [], problems: r.problems };
      const mine = r.rules.filter((x) => ours.has(x.id)).length;
      return { ok: true, name: String(fileName || '').replace(/\.[A-Za-z0-9]{1,8}$/, ''), text, summary: [msg(r.rules.length > mine ? 'firmware.say.owndata.rules_counted_others_kept' : 'firmware.say.owndata.rules_counted', { count: r.rules.length, mine })], problems: [] };
    },
  });
}
