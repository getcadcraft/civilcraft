/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — text written into a file-format document (format keywords and object names), never shown on screen */
/**
 * write-vrml.js — a list of triangle meshes as VRML 97 text (.wrl). Written from the published format, ISO/IEC 14772-1 (nodes
 * Transform, Shape, Appearance, Material, IndexedFaceSet, Coordinate). DOM-free, no dependency.
 *
 *   objects = [{ name, color, positions, indices }]   positions: x y z per point (the numbers of `from` units), indices: three per triangle,
 *                                                     color: '#rrggbb' or [r, g, b] (0 to 1), or none
 *   vrmlText(objects, { from = 'mm', unit = 'mm', up = 'z', name }) → string
 *       from  the unit of the numbers in `objects` ('mm', 'm' or 'in')
 *       unit  the unit the FILE's numbers are written in ('m', 'mm' or 'in'). VRML's own unit is the meter, so 'm' is the choice every
 *             reader takes at true size. The unit is named in the second line of the file (a comment); our own reader takes the numbers
 *             in that unit, other readers take them as meters
 *       up    which axis points up in the objects ('z' or 'y'). VRML is Y up: with 'z' one Transform turns Z up into Y up
 *             (the numbers of the points stay as they are); with 'y' there is no Transform
 * A mirrored or empty object is the caller's business; an object without a triangle throws a worded error.
 */
// the readers' limits (core.js LIMITS; the test checks they are the same). Not imported: PartCraft takes these two writers alone.
export const WRITE_LIMITS = { vertices: 20000000, faces: 20000000 };

export const VRML_UNITS = { m: 1, mm: 0.001, in: 0.0254 };

/** A VRML DEF name: letters, digits and underscore; a leading digit gets an underscore; never empty. */
export function safeName(s, fallback = 'Object') {
  let t = String(s ?? '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!t) t = fallback;
  return /^[0-9]/.test(t) ? '_' + t : t;
}
/** A number with at most 9 significant digits and never an exponent (1e-7 → 0.0000001). */
export function fmt(v) {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-15) return '0';
  const s = String(Number(v.toPrecision(9)));
  if (!/e/i.test(s)) return s;
  const x = Number(s); if (Math.abs(x) >= 1) return BigInt(Math.round(x)).toString();
  const digits = Math.min(30, Math.max(0, -Math.floor(Math.log10(Math.abs(x))) + 8));
  const f = x.toFixed(digits);
  return f.includes('.') ? f.replace(/0+$/, '').replace(/\.$/, '') : f;
}
export const rgbOf = (c) => {
  if (Array.isArray(c) && c.length >= 3) return [c[0], c[1], c[2]].map((v) => Math.min(1, Math.max(0, +v || 0)));
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(c || ''));
  return m ? [1, 2, 3].map((k) => parseInt(m[k], 16) / 255) : null;
};
const clean = (rgb) => rgb.map((v) => fmt(Math.round(v * 1e6) / 1e6)).join(' ');

/** Throws a worded error when an object has no triangle or the lists are too big for the readers (LIMITS). */
export function checkObjects(objects) {
  if (!objects || !objects.length) throw new Error('There is nothing to write: no shape has a triangle.');
  let tris = 0, verts = 0;
  for (const o of objects) {
    const n = Math.floor((o.indices ? o.indices.length : 0) / 3);
    if (!n || !o.positions || o.positions.length < 9) throw new Error(`The shape "${o.name || 'unnamed'}" has no triangles, so no file was written.`);
    tris += n; verts += o.positions.length / 3;
  }
  if (tris > WRITE_LIMITS.faces || verts > WRITE_LIMITS.vertices) throw new Error('This model has more triangles than the file readers accept, so no file was written. Use a coarser chord tolerance.');
  return { tris, verts };
}

export function vrmlText(objects, opts = {}) {
  checkObjects(objects);
  const from = VRML_UNITS[opts.from] || VRML_UNITS.mm, unitKey = VRML_UNITS[opts.unit] ? opts.unit : 'mm', k = from / VRML_UNITS[unitKey];
  const yUp = opts.up === 'y', names = new Map();
  const unitName = { m: 'meter', mm: 'millimeter', in: 'inch' }[unitKey];
  const out = ['#VRML V2.0 utf8', '# unit of the numbers: ' + unitName + (unitKey === 'm' ? ' (the VRML unit)' : ''), '# up axis of the model: ' + (yUp ? 'Y' : 'Z (turned to Y up by the first Transform)')];
  if (opts.name) out.push('# ' + String(opts.name).replace(/[\r\n]+/g, ' '));
  out.push('Transform {' + (yUp ? '' : ' rotation 1 0 0 -1.5707963267948966'), '  children [');
  for (const o of objects) {
    let base = safeName(o.name), n = names.get(base) || 0; names.set(base, n + 1);
    const def = n ? base + '_' + (n + 1) : base, rgb = rgbOf(o.color);
    const pts = [], P = o.positions, I = o.indices;
    for (let i = 0; i < P.length; i += 3) pts.push(fmt(P[i] * k) + ' ' + fmt(P[i + 1] * k) + ' ' + fmt(P[i + 2] * k));
    const faces = []; for (let i = 0; i + 2 < I.length; i += 3) faces.push(I[i] + ',' + I[i + 1] + ',' + I[i + 2] + ',-1');
    out.push(`    DEF ${def} Shape {`);
    if (rgb) out.push(`      appearance Appearance { material Material { diffuseColor ${clean(rgb)} } }`);
    out.push('      geometry IndexedFaceSet {', '        coord Coordinate { point [', '          ' + pts.join(',\n          '), '        ] }', '        coordIndex [', '          ' + faces.join(',\n          '), '        ]', '        solid TRUE', '        ccw TRUE', '        creaseAngle 0.5', '      }', '    }');
  }
  out.push('  ]', '}');
  return out.join('\n') + '\n';
}
