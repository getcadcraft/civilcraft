/* SPDX-License-Identifier: Apache-2.0 */
/**
 * owndata.js — the RF and high-speed add-on's format for "Your own data" (0.12 EC.23; DOM-free).
 *
 *   cadcraft-eye-mask   a mask text file (masks.js parseMask / writeMask: name, bit, swing, keepout, keepin, source, checked). A kept mask appears in the mask picker beside the
 *                       named ones, labelled as the person's own, with `checked` exactly as their file says (never raised by us). The set's source line (title, edition of their
 *                       document) is shown with every result made on it. We ship no mask of PCI Express, Serial ATA or DDR; the three unchecked named shapes point here.
 *
 *   registerRfFormats()
 *   maskFromSet(opened) → a mask like the NAMED ones: { id: 'own:<set id>', name, bit, swing, source, checked, polygons, own: true, sourceLine }
 */
import { registerFormat } from '../owndata/owndata.js';
import { parseMask } from './masks.js';
import { msg } from './messages.js';

export const MASK_FORMAT = 'cadcraft-eye-mask';
// the add-on id the Library keeps beside the set (3 to 60 characters; the add-on's own id `rf` is two, so the set says rf-highspeed)
const MSG = { bad: () => msg('rf.say.owndata.problem_bad_line'), unknown: () => msg('rf.say.owndata.problem_unknown_statement'), empty: () => msg('rf.say.owndata.problem_no_polygon') };

export function parseEyeMask(text) {
  const r = parseMask(text);
  const problems = r.problems.map((p) => ({ line: p.line, message: MSG[p.message] ? MSG[p.message]() : p.message, code: 'rf.' + p.message }));
  if (problems.length) return { ok: false, name: '', summary: [], problems };
  const m = r.mask, out = m.polygons.filter((p) => p.kind === 'keepout').length, inn = m.polygons.length - out;
  const summary = [msg('rf.say.owndata.summary_polygons', { name: m.name || msg('rf.say.owndata.no_name'), out, inn })];
  if (m.bit) summary.push(m.swing ? msg('rf.say.owndata.bit_rate_swing', { bit: m.bit, swing: m.swing }) : msg('rf.say.owndata.bit_rate_bit_s', { bit: m.bit }));
  summary.push(m.checked ? msg('rf.say.owndata.marked_checked') : msg('rf.say.owndata.marked_not_checked'));
  return { ok: true, name: m.name, text, summary, problems: [] };
}

export function registerRfFormats() {
  registerFormat({ format: MASK_FORMAT, version: 1, addon: 'rf-highspeed', label: msg('rf.say.owndata.eye_mask'), accept: ['.mask', '.txt'], parse: parseEyeMask });
}

export function maskFromSet(opened) {
  const r = parseMask(opened.text);
  const s = opened.source || {};
  return { ...r.mask, id: 'own:' + opened.id, name: opened.name || r.mask.name, own: true, sourceLine: [s.title, s.edition].filter(Boolean).join(', ') };
}
