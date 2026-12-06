/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the open solver readers' messages; the add-on's lang/en.json carries the same keys. */
/**
 * os-msg.js — the English table of the words this library's readers (VTK, force files, code_aster results) show a person, and the
 * `msg()` that reads them (lib/opensolvers; docs/LANG.md "Shared libraries"). DOM-free, imports nothing, so Node tests read exactly
 * this English. The add-on's lang/en.json carries the same keys (prefixes `osvtk.` and `osaster.`): a thrown error keeps its `key` and
 * `fills`, and the panel asks the page's language for them (`why()` in os-panel.js).
 */
export const MESSAGES = {
  'osvtk.text_expected': 'VTK: text expected',
  'osvtk.not_vtk': 'This is not a legacy VTK file (the first line is not "# vtk DataFile Version").',
  'osvtk.binary': 'This VTK file is binary. Ask the converter for ASCII (the README of the case gives the option).',
  'osvtk.third_line': 'VTK: the third line must be ASCII.',
  'osvtk.whole_number': 'VTK: a whole number was expected for {what}, found "{found}"',
  'osvtk.numbers_end': 'VTK: {what} ends early or holds "{found}" (number {i} of {count})',
  'osvtk.cells_short': 'VTK: the cell list is shorter than its header says',
  'osvtk.cells_long': 'VTK: the cell list is longer than its cells',
  'osvtk.connectivity': 'VTK: CONNECTIVITY expected after OFFSETS',
  'osvtk.dataset': 'VTK: only UNSTRUCTURED_GRID and POLYDATA files are read (this one is {dataset}).',
  'osvtk.point_data': 'VTK: POINT_DATA says {says} but the file has {has} points',
  'osvtk.cell_data': 'VTK: CELL_DATA says {says} but the file has {has} cells',
  'osvtk.comps': 'VTK: SCALARS {name} has a bad component count',
  'osvtk.keyword': 'VTK: the keyword "{keyword}" is not one this reader knows',
  'osvtk.no_dataset': 'VTK: no DATASET line',
  'osvtk.cell_types': 'VTK: {cells} cells but {types} cell types',
  'osvtk.cell_point': 'VTK: a cell names point {point} but the file has {points} points',
  'osvtk.no_forces': 'No force rows were found in this file.',
  'osaster.node_mismatch': 'The result has node {top} but the mesh here has {n} nodes. Mesh with the element size the case was written with, then import again.',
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

/** An Error with the English message, remembering its key and fills so a panel can say it in the page's language. */
export function oserror(key, fills = {}) {
  const e = new Error(msg(key, fills));
  e.key = key; e.fills = fills;
  return e;
}
