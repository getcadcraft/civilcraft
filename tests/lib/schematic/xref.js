/* SPDX-License-Identifier: Apache-2.0 */
/** Cross-references between a device's coil and its contacts (IEC 81346 style tags): "sheet.column" locations. */
import { problem } from './model.js';
import { makeMsg } from './words.js';
/* i18n-ignore-start: the English source of the keys below */
export const MESSAGES = {
  'ccsch.xref.device_two_coils': 'Device {device} has two coils ({first} and {second})',
  'ccsch.xref.contacts_no_coil': 'Contact(s) of {device} at {at} have no coil',
  'ccsch.xref.coil_no_contacts': 'Coil {device} at {at} has no contacts anywhere',
};
/* i18n-ignore-end */
const msg = makeMsg(MESSAGES);

export const where = (sch, s) => sch.sheetIndex(s.sheet) + '.' + s.col;

/** → Map(deviceTag → {coil: {id, at}|null, contacts: [{id, at, kind:'NO'|'NC'}]}) and problems (contact with no coil, coil with no contact). */
export function crossRefs(sch) {
  const dev = new Map(), problems = [];
  const get = (t) => { if (!dev.has(t)) dev.set(t, { coil: null, contacts: [] }); return dev.get(t); };
  for (const s of sch.symbols) {
    const t = s.device || s.tag;
    if (s.role === 'coil') {
      const d = get(t);
      if (d.coil) problems.push(problem('coil-twice', 'error', msg('ccsch.xref.device_two_coils', { device: t, first: d.coil.at, second: where(sch, s) }), { symbol: s.id }));
      else d.coil = { id: s.id, at: where(sch, s) };
    } else if (s.role === 'contact-no' || s.role === 'contact-nc') get(t).contacts.push({ id: s.id, at: where(sch, s), kind: s.role === 'contact-no' ? 'NO' : 'NC' });
  }
  for (const [t, d] of dev) {
    if (!d.coil && d.contacts.length) problems.push(problem('contact-no-coil', 'error', msg('ccsch.xref.contacts_no_coil', { device: t, at: d.contacts.map((c) => c.at).join(', ') }), { device: t }));
    if (d.coil && !d.contacts.length) problems.push(problem('coil-no-contact', 'warning', msg('ccsch.xref.coil_no_contacts', { device: t, at: d.coil.at }), { device: t }));
  }
  return { devices: dev, problems };
}

/** The text printed under a coil: "1.4 NO · 2.1 NC" is the plain form (no middle dots in site copy; this is drawing text, joined by spaces). */
export function xrefText(d) {
  return d.contacts.slice().sort((a, b) => a.kind === b.kind ? (a.at < b.at ? -1 : 1) : a.kind === 'NO' ? -1 : 1).map((c) => c.kind + ':' + c.at).join(' ');
}
