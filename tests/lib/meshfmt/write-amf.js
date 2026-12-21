/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — text written into a file-format document (format keywords and object names), never shown on screen */
/**
 * write-amf.js — a list of triangle meshes as Additive Manufacturing File Format text (.amf, ISO/ASTM 52915), plain XML (not zipped).
 * DOM-free, no dependency.
 *
 *   objects = [{ name, color, positions, indices }]   as write-vrml.js (the numbers are in `from` units)
 *   amfText(objects, { from = 'mm', unit = 'millimeter', name }) → string
 *       unit  'millimeter' (default), 'inch' or 'meter': the unit written in <amf unit=…>; the numbers are converted to it
 * One <object> per object, a <color> (0 to 1) when it has one, one <mesh> with its <vertices> and one <volume> of <triangle>s.
 * An object without a triangle throws a worded error.
 */
import { checkObjects, rgbOf, fmt } from './write-vrml.js';

const MM = { millimeter: 1, inch: 25.4, meter: 1000 };
const FROM = { mm: 1, in: 25.4, m: 1000 };
export const AMF_UNITS = Object.keys(MM);
const esc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function amfText(objects, opts = {}) {
  checkObjects(objects);
  const unit = MM[opts.unit] ? opts.unit : 'millimeter', k = (FROM[opts.from] || 1) / MM[unit];
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', `<amf unit="${unit}" version="1.1">`];
  if (opts.name) out.push(`  <metadata type="name">${esc(opts.name)}</metadata>`);
  objects.forEach((o, n) => {
    const rgb = rgbOf(o.color), P = o.positions, I = o.indices;
    out.push(`  <object id="${n}">`, `    <metadata type="name">${esc(o.name || 'Object ' + n)}</metadata>`);
    if (rgb) out.push(`    <color><r>${fmt(rgb[0])}</r><g>${fmt(rgb[1])}</g><b>${fmt(rgb[2])}</b></color>`);
    out.push('    <mesh>', '      <vertices>');
    for (let i = 0; i < P.length; i += 3) out.push(`        <vertex><coordinates><x>${fmt(P[i] * k)}</x><y>${fmt(P[i + 1] * k)}</y><z>${fmt(P[i + 2] * k)}</z></coordinates></vertex>`);
    out.push('      </vertices>', '      <volume>');
    for (let i = 0; i + 2 < I.length; i += 3) out.push(`        <triangle><v1>${I[i]}</v1><v2>${I[i + 1]}</v2><v3>${I[i + 2]}</v3></triangle>`);
    out.push('      </volume>', '    </mesh>', '  </object>');
  });
  out.push('</amf>');
  return out.join('\n') + '\n';
}
