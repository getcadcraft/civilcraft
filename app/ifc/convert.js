/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * convert.js — the one door every app's IFC export goes through when the person picks a schema (IFC 4.3 across the suite, 0.11 IFC43.1).
 * An app writes the schema it always wrote (IFC4, or IFC2X3 where it must); this moves the finished file to the schema chosen.
 * DOM-free.
 *
 *   SCHEMA_CHOICES = [{ key: 'IFC4X3_ADD2', short: '4.3' }, { key: 'IFC4', short: '4' }, { key: 'IFC2X3', short: '2x3' }]
 *   schemaOf(bytes) → 'IFC2X3' | 'IFC4' | 'IFC4X3' | null          (the FILE_SCHEMA line)
 *   canConvert(from, to) → bool                                   (IFC2X3 → IFC4, IFC2X3 → IFC4X3 (through IFC4), IFC4 → IFC4X3; same → same)
 *   convertIfc(bytes, target) → { bytes, schema, converted: bool, changed, counts, problems: [{ code, severity, id, cls, text }] }
 *       target 'IFC4X3_ADD2' | 'IFC4X3' | 'IFC4' | 'IFC2X3'. A pair it cannot do is returned UNCHANGED with problem 'convert.unsupported'
 *       (never a half-converted file): the app says so and offers what it can.
 *
 * Words for the pick (neutral keys the apps share, English in each app's own file): ifc.schema.label "IFC version", ifc.schema.43
 * "IFC 4.3 (ADD2)", ifc.schema.4 "IFC4 (ADD2 TC1)", ifc.schema.2x3 "IFC2x3", ifc.schema.note.43 "Written as IFC4, then moved to 4.3 with
 * every value checked against the 4.3 schema; nothing is left out without a note.".
 */

import { upgradeToIfc43 } from './upgrade.js';
import { upgradeToIfc4 } from './upgrade23.js';

export const SCHEMA_CHOICES = Object.freeze([
  Object.freeze({ key: 'IFC4X3_ADD2', short: '4.3' }), Object.freeze({ key: 'IFC4', short: '4' }), Object.freeze({ key: 'IFC2X3', short: '2x3' }),
]);

const norm = (s) => (/^IFC4X3/i.test(s || '') ? 'IFC4X3' : /^IFC4/i.test(s || '') ? 'IFC4' : /^IFC2X3/i.test(s || '') ? 'IFC2X3' : null);

export function schemaOf(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 8192)));
  const m = /FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(head);
  return m ? norm(m[1]) : null;
}

export const canConvert = (from, to) => { from = norm(from); to = norm(to); return !!from && !!to && (from === to || (from === 'IFC4' && to === 'IFC4X3') || (from === 'IFC2X3' && (to === 'IFC4' || to === 'IFC4X3'))); };

export function convertIfc(bytes, target = 'IFC4X3_ADD2') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const from = schemaOf(b), to = norm(target);
  const none = (code, text) => ({ bytes: b, schema: from, converted: false, changed: 0, counts: {}, problems: [{ code, severity: 'error', id: null, cls: null, text }] });
  if (!from) return none('convert.unknown', 'The file does not name an IFC schema.');
  if (!to) return none('convert.target', 'Unknown IFC schema ' + target + '.');
  if (from === to) return { bytes: b, schema: from, converted: false, changed: 0, counts: {}, problems: [] };
  if (!canConvert(from, to)) return none('convert.unsupported', 'A ' + from + ' file cannot be moved to ' + to + ': a newer IFC schema is never written back as an older one.');
  let cur = b, problems = [], counts = {}, changed = 0;
  if (from === 'IFC2X3') {   // upgrade23.js: refuses (ok false) rather than hand back a half-converted file
    const r = upgradeToIfc4(cur);
    problems = r.problems; counts = r.counts; changed = r.changed;
    if (!r.ok) return { bytes: b, schema: from, converted: false, changed: 0, counts, problems };
    cur = r.bytes;
    if (to === 'IFC4') return { bytes: cur, schema: 'IFC4', converted: true, changed, counts, problems };
  }
  const r = upgradeToIfc43(cur);
  return { bytes: r.bytes, schema: 'IFC4X3', converted: true, changed: changed + r.changed, counts: { ...counts, ...r.counts }, problems: problems.concat(r.problems) };
}
