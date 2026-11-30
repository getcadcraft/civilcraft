/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lib/schematic/interchange — schematic files of two other programs, read and written (0.12 CL.7). DOM-free; the only imports are inside this folder.
 *
 *   FORMATS.asc        .asc        plain-text schematic files  (read from example files, not from a published specification)
 *   FORMATS.kicad_sch  .kicad_sch  S-expression schematic files (from the project's published developer documentation)
 *
 * Both readers give the same thing, a PLAN, and both writers take one:
 *   plan = {
 *     format, title,
 *     parts:  [{ type, tag, values: {key: 'text'}, x, y, pins: { pinId: [x, y] }, extra?, notes?: [{why, text}], fileType? }],   our part types; x, y, pins in our drawing units
 *     nets:   [{ name, ground, pins: [[partIndex, pinId], ...] }],                                                                 what the file's geometry joins
 *     notes:  [{ kind, text, raw: [lines or items], why, format, name?, count? }],      everything we have no part for: listed, and written back word for word
 *     directives: [{ text, kind: 'analysis'|'model'|'param'|'other', raw?, format?, consumed? }],                               SPICE cards found in text
 *     analyses: [{ type: 'op'|'tran'|'ac', ...panel fields, card }]
 *   }
 * The add-on turns a plan into a sheet and back (circuit core/files.js). Tables of symbols: symbols.js.
 */
import { readAsc, writeAsc, decodeText } from './ltspice.js';
import { readKicad, writeKicad } from './kicad.js';
export { readAsc, writeAsc, readKicad, writeKicad, decodeText };
export { normValue, toDialect, valueOf } from './units.js';
export { analysisCard } from './spicevals.js';
export { LT_SYMBOLS, KICAD_SYMBOLS } from './symbols.js';

export const FORMATS = {
  asc: { id: 'asc', ext: '.asc', mime: 'text/plain', read: readAsc, write: writeAsc },
  kicad_sch: { id: 'kicad_sch', ext: '.kicad_sch', mime: 'text/plain', read: readKicad, write: writeKicad },
};
/** The format of a file by its name, else by its first characters; null when neither says. */
export function detect(name, text) {
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.asc')) return 'asc';
  if (n.endsWith('.kicad_sch')) return 'kicad_sch';
  const t = String(text || '').slice(0, 200).trimStart();
  if (/^\(kicad_sch\b/.test(t)) return 'kicad_sch';
  if (/^version\s+\d/i.test(t)) return 'asc';
  return null;
}
