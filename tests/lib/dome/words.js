/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the Dome engine's messages; tools/dome/sync.mjs copies the file, and the keys are in the add-on's lang/en.json. */
/**
 * words.js: the English text of the words the Dome engine itself writes where there is no page (reasons a file or a join is refused, drawing labels when the
 * page gives none, the names of files filed with the report binder). A page in another language shows the add-on's translation (the same keys are in the
 * add-on's lang/en.json, the source of which is tools/dome/src/dome/lang/en.json); Node and the tests read this table, so they need no init.
 * Keys that already exist in en.json (dome.w.*) are repeated here only so a bare lib call keeps its English.
 */
export const MESSAGES = {
  'dome.lib.clear': 'Clear height',
  'dome.lib.clear.tip': 'Clear height {len}',
  'dome.lib.binder.report': '{name} calculation report.md',
  'dome.lib.binder.drawings': '{name} calculation drawings (plan and section).pdf',
  'dome.lib.join.openmesh': 'open mesh in {part}',
  'dome.lib.join.volume': 'the volume of {part} came out wrong',
  'dome.lib.join.inside': 'a point {mm} mm inside the neighbor',
  'dome.lib.review.section': '{file}, section “{name}”',
  'dome.lib.review.whole': '{file} (the whole file)',
  'dome.lib.fe.empty': 'the mesh is empty',
  'dome.lib.fe.nocase': 'no such load case: {id}',
  'dome.lib.fe.worker': 'the worker failed',
  'dome.lib.fe.notpd': 'the stiffness matrix is not positive definite at equation {row} (pivot {pivot}): a part of the shell is not held',
  'dome.lib.fe.notheld': 'the model is not held',
  'dome.lib.fe.notheld.shell': 'shell: the model is not held',
  'dome.lib.spec.mine': 'My spec',
  'dome.lib.spec.copy': 'Copy',
  'dome.lib.spec.copyof': 'Copy of {name}',
  'dome.lib.spec.startnote': 'Started from {name}. Lines keep the sources they were read from until you change them. {notes}',
  'dome.lib.spec.ownsource': 'your own spec',
  'dome.lib.spec.p.notrule': '{rule}: not a rule',
  'dome.lib.spec.p.notpattern': '{rule}: not a pattern',
  'dome.lib.spec.p.nosource': '{rule}: has a value and names no source',
  'dome.lib.spec.p.nopage': '{rule}: has a value and no page it was read on',
  'dome.lib.spec.p.nostandard': '{rule}: names a standard the pack does not list',
  'dome.lib.spec.p.pressure': '{rule}: the pressure table is not a wind table of numbers (left out)',
  'dome.lib.spec.p.version': 'not a {format} version 1 pack',
  'dome.lib.spec.p.noid': 'the pack has no usable id',
  'dome.lib.spec.own.notrule': '{rule}: this is not a rule line (it needs a value, a standard and a clause)',
  'dome.lib.spec.own.notpattern': '{rule}: this is not a pattern line',
  'dome.lib.spec.own.nosource': '{rule}: it has a value but no source named',
  'dome.lib.spec.own.nopage': '{rule}: it has a value and no page it was read on',
  'dome.lib.spec.file.none': 'No file text was given.',
  'dome.lib.spec.file.big': 'The file is larger than {kb} KB: a spec file is far smaller than that.',
  'dome.lib.spec.file.json': 'The file is not readable as JSON text. A spec file is the one this panel saves, or a pack file from a spec add-on.',
  'dome.lib.spec.file.object': 'The file does not hold a spec: it should be one JSON object.',
  'dome.lib.spec.file.format': 'This is not a Dome spec file: its format is not “{format}”.',
  'dome.lib.spec.file.version': 'This spec file is version {version}; this generator reads version 1.',
  'dome.lib.spec.file.values': 'The file has no “values” list of rules.',
  'dome.lib.spec.file.unusable': 'The file is not a usable spec.',
  'dome.w.porch': 'Covered porch',
  'dome.w.porchwall': 'Framed wall',
  'dome.w.porchdeep': 'back',
  'dome.w.porchend': 'Porch end from outside',
  'dome.w.furniture': 'furniture line',
  'dome.w.opening': 'Section through opening',
  'dome.lib.headroom.least': 'least headroom'
};

/** The text of a key: the page's catalog when it has the key (globalThis.ccI18n, set by i18n.js), else the English table; {fills} are filled either way. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  return s === undefined ? key : s.replace(/\{(\w+)\}/g, (m, k) => (k in fills ? String(fills[k]) : m));
}
