/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; the words an app shows come from its own language file (ifc.schema.* keys). */
/**
 * export-schema.js — the one adapter every app's "Export IFC" goes through to offer the IFC version (IFC 4.3 across the suite, 0.11 IFC43.2).
 * An app writes the IFC4 it always wrote, as text; this moves the finished text to the version the person chose, with convert.js (loaded on
 * first use, so an app that never exports 4.3 never loads the schema tables). DOM-free.
 *
 *   IFC_CHOICES = ['IFC4X3_ADD2', 'IFC4']        the pick; the key of each label is ifc.schema.43 / ifc.schema.4 (LABEL_KEYS)
 *   LABEL_KEYS = { label, '43', '4', '2x3', note43, problems }  → 'ifc.schema.label' …   (English in each app's own file)
 *   lastChoice() / rememberChoice(key)           the last pick, kept in the browser (localStorage, shared by the apps; IFC4X3_ADD2 until one is made)
 *   exportInSchema(text, target = 'IFC4X3_ADD2') → Promise<{ text, schema, converted, refused, problems, errors, warnings, n }>
 *       target IFC4 → an IFC4 text unchanged (an IFC2X3 text is moved to IFC4). IFC4X3 → moved with convertIfc; if that cannot be done (`refused`: true) the ORIGINAL text comes back with the
 *       reason in `problems`, and the caller says so in plain words instead of saving it as 4.3.
 *   noteLines(r, max = 5) → [string]             the first `max` problem texts, ready for an app's status/log
 */
export const IFC_CHOICES = Object.freeze(['IFC4X3_ADD2', 'IFC4']);
export const LABEL_KEYS = Object.freeze({ label: 'ifc.schema.label', '43': 'ifc.schema.43', '4': 'ifc.schema.4', '2x3': 'ifc.schema.2x3', note43: 'ifc.schema.note.43', problems: 'ifc.schema.problems' });
const KEY = 'cc-ifc-schema';

export function lastChoice() {
  try { const v = globalThis.localStorage && globalThis.localStorage.getItem(KEY); return IFC_CHOICES.includes(v) ? v : 'IFC4X3_ADD2'; } catch { return 'IFC4X3_ADD2'; }
}
export function rememberChoice(key) {
  try { if (globalThis.localStorage && IFC_CHOICES.includes(key)) globalThis.localStorage.setItem(KEY, key); } catch { /* private window: the pick is only not remembered */ }
}

export async function exportInSchema(text, target = 'IFC4X3_ADD2') {
  const same = { text, schema: 'IFC4', converted: false, refused: false, problems: [], errors: 0, warnings: 0, n: 0 };
  // the apps' writers give IFC4: IFC4 asked for → as it is; an IFC2X3 text (a 2x3 model being saved) is moved up by convert.js when IFC4 or IFC 4.3 is asked for
  const fileSchema = /FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(String(text).slice(0, 8192))?.[1] || 'IFC4';
  if (/^IFC4/i.test(fileSchema) && !/^IFC4X3/.test(target)) return same;
  if (!/^IFC4/.test(target) && !/^IFC4X3/.test(target)) return same;
  const { convertIfc } = await import('./convert.js');
  const r = convertIfc(new TextEncoder().encode(String(text)), target);
  const errors = r.problems.filter((p) => p.severity === 'error').length;
  const refused = !r.converted;
  if (refused) return { text, schema: r.schema, converted: false, refused: true, problems: r.problems, errors, warnings: r.problems.length - errors, n: r.problems.length };
  return { text: new TextDecoder().decode(r.bytes), schema: r.schema, converted: true, refused: false, problems: r.problems, errors, warnings: r.problems.length - errors, n: r.problems.length };
}

export const noteLines = (r, max = 5) => r.problems.slice(0, max).map((p) => p.text);
