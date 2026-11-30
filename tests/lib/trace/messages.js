/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of cc-trace (lib/trace)'s messages; the add-on's lang/en.json carries the same keys. */
/**
 * messages.js — the English words of cc-trace (lib/trace), one table. docs/LANG.md § Shared libraries: the library has no page and no
 * catalog of its own, so Node and the tests read this English; a page in another language is given the same keys (the add-on's lang/en.json
 * carries them under the same names) through setTranslator(), or through the page catalog (globalThis.ccI18n). {fills} are filled in.
 */
export const MESSAGES = {
 "cctrace.noid": "An item has no id.",
 "cctrace.toomany.items": "Too many items (limit {max}).",
 "cctrace.linktype": "Unknown link type \"{type}\".",
 "cctrace.selflink": "An item cannot link to itself ({id}).",
 "cctrace.toomany.links": "Too many links.",
 "cctrace.outcome": "Unknown outcome.",
 "cctrace.notfile": "Not a CadCraft trace file.",
 "cctrace.untested": "{item} has no test that verifies it.",
 "cctrace.unsatisfied": "{id} is not satisfied by any element, design or document.",
 "cctrace.failed": "Test {test} failed for {id}.",
 "cctrace.blocked": "Test {test} is blocked, so {id} is not verified.",
 "cctrace.status": "{id} says \"verified\" but its linked tests do not all pass ({state}).",
 "cctrace.dangling": "A {type} link points at \"{end}\", which is not in the specification.",
 "cctrace.orphan": "{id} names a parent \"{parent}\" that is not in the specification.",
 "cctrace.cycle": "Requirements form a loop: {path}.",
 "cctrace.retired": "{from} {type} {to}: one end is retired.",
 "cctrace.csv.requirement": "Requirement",
 "cctrace.csv.title": "Title",
 "cctrace.csv.status": "Status",
 "cctrace.csv.satisfied": "Satisfied by",
 "cctrace.csv.verified": "Verified by",
 "cctrace.csv.results": "Test results",
 "cctrace.csv.state": "State",
 "cctrace.dhf.empty": "The design history file has no document under \"{section}\".",
 "cctrace.dhf.version": "Document {id} has no version.",
 "cctrace.vee.nodesign": "{id} has no design that satisfies it.",
 "cctrace.vee.notest": "{id} has no test that verifies it.",
 "cctrace.vee.noresult": "Test {test} for {id} has no recorded result.",
 "cctrace.vee.failed": "Test {test} for {id} failed.",
 "cctrace.vee.blocked": "Test {test} for {id} is blocked.",
 "cctrace.vee.designorphan": "Design {id} satisfies no requirement.",
 "cctrace.vee.noimpl": "Design {id} has no implementation.",
 "cctrace.vee.implorphan": "Implementation {id} satisfies no design or requirement.",
 "cctrace.vee.testorphan": "Test {id} verifies no requirement.",
 "cctrace.vee.designnoimpl": "{id} has a design but no implementation.",
 "cctrace.vee.resultorphan": "A result is recorded for \"{id}\", which is not a test in the set.",
 "cctrace.csv.design": "Design",
 "cctrace.csv.implementation": "Implementation",
 "cctrace.csv.test": "Test",
 "cctrace.csv.result": "Result",
 "cctrace.csv.complete": "Complete",
 "cctrace.xml.nottext": "Not text.",
 "cctrace.xml.large": "The file is too large.",
 "cctrace.xml.doctype": "The file has a DOCTYPE or entity declaration. These are refused for safety.",
 "cctrace.xml.comment": "Unclosed comment.",
 "cctrace.xml.cdata": "Unclosed CDATA.",
 "cctrace.xml.declaration": "Unclosed declaration.",
 "cctrace.xml.tag": "Unclosed tag.",
 "cctrace.xml.mismatch": "Mismatched closing tag </{name}>.",
 "cctrace.xml.empty": "Empty tag.",
 "cctrace.xml.elements": "Too many elements.",
 "cctrace.xml.deep": "Nested too deeply.",
 "cctrace.xml.notclosed": "A tag was not closed (<{name}>).",
 "cctrace.xml.root": "A file has exactly one root element.",
 "cctrace.reqif.unreadable": "The file could not be read.",
 "cctrace.reqif.notreqif": "This is not a ReqIF file (the first element is {name}).",
 "cctrace.reqif.nocontent": "The file has no content.",
 "cctrace.reqif.noid": "A SPEC-OBJECT has no IDENTIFIER and was skipped.",
 "cctrace.reqif.dup": "IDENTIFIER {id} appears twice; the later one replaced the earlier.",
 "cctrace.reqif.dupforeign": "Two objects share the id {id}; the later one replaced the earlier.",
 "cctrace.reqif.hier": "A hierarchy entry points at an object that is not in the file.",
 "cctrace.reqif.rel": "A relation points at an object that is not in the file and was skipped.",
 "cctrace.reqif.reltype": "Relation type \"{type}\" is not one we know; it is kept as \"references\".",
};
const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
let translator = null;
/** The add-on's own t(key, vars): a page that has a translation of a key uses it; a key it does not know returns the key itself and falls back to the table. */
export function setTranslator(fn) { translator = typeof fn === 'function' ? fn : null; }
export function msg(key, fills = {}) {
  if (translator) { try { const s = translator(key, fills); if (typeof s === 'string' && s !== key) return s; } catch { /* the table below */ } }
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') s = s['=' + fills.n] ?? (Number(fills.n) === 1 ? s.one : s.other) ?? s.other;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
