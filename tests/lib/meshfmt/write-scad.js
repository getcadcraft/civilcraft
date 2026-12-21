/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — text written into a file-format document (script keywords and module names), never shown on screen */
/**
 * write-scad.js — a list of triangle meshes as a script of the .scad kind (text, millimeters, Z up): one `module` per shape, each
 * holding one `polyhedron(points, faces, convexity)` inside `color([r, g, b])`, then the calls at the end. DOM-free, no dependency.
 * Written from the language's published description: a polyhedron face lists its corners CLOCKWISE seen from outside, the opposite
 * of the counter-clockwise triangles our meshes hold, so every triangle (a, b, c) goes out as [a, c, b].
 *
 *   objects = [{ name, color, positions, indices }]   positions: x y z per point (numbers of `from` units), indices: three per triangle,
 *                                                     color: '#rrggbb' or [r, g, b] (0 to 1), or none
 *   scadText(objects, { name, from = 'mm', unit = 'mm', instances }) → { text, report: { objects, triangles, open, calls } }
 *       instances  [{ object: index into objects, matrix: 16 numbers column-major (the translation in `from` units), color? }]
 *                  An object named in `instances` is written once as a module and called once per entry, each call inside
 *                  `multmatrix([[...], [...], [...], [0, 0, 0, 1]])` (rows, as the language writes it). An object no entry names is
 *                  called once, plain. A `color` on an entry paints that call (then the module itself has no color when the entries differ).
 *       open       how many objects are not closed solids (an edge that one face alone owns). They are written all the same, with a
 *                  comment above the module; nothing is healed.
 * A shape without a triangle throws a worded error; so does a model past the readers' limits (the other writers' check).
 */
import { checkObjects, rgbOf, safeName } from './write-vrml.js';

const RESERVED = new Set(['cube', 'sphere', 'cylinder', 'polyhedron', 'union', 'difference', 'intersection', 'hull', 'minkowski', 'translate', 'rotate', 'scale', 'mirror', 'multmatrix', 'color', 'group', 'render', 'circle', 'square', 'polygon', 'text', 'surface', 'import', 'projection', 'offset', 'resize', 'children', 'linear_extrude', 'rotate_extrude', 'for', 'if', 'else', 'let', 'each', 'module', 'function', 'include', 'use', 'true', 'false', 'undef']);
const U = { m: 1, mm: 0.001, in: 0.0254 };

/** A number with at most 6 decimals and never an exponent. */
export function num(v) {
  if (!Number.isFinite(v)) return '0';
  const s = v.toFixed(6);
  const t = s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  return t === '-0' ? '0' : t;
}
const rgbText = (rgb) => '[' + rgb.map((v) => num(Math.round(v * 10000) / 10000)).join(', ') + ']';

/** Edges that one face alone owns, after points at one place are joined: 0 is a closed solid. */
export function openEdges(positions, indices, k = 1) {
  const key = new Map(), id = new Array(positions.length / 3);
  for (let i = 0; i < id.length; i++) {
    const s = num(positions[i * 3] * k) + ',' + num(positions[i * 3 + 1] * k) + ',' + num(positions[i * 3 + 2] * k);
    let j = key.get(s); if (j === undefined) { j = key.size; key.set(s, j); } id[i] = j;
  }
  const dir = new Map();
  for (let t = 0; t + 2 < indices.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = id[indices[t + e]], b = id[indices[t + (e + 1) % 3]];
    if (a === b) continue;
    const kk = a + '>' + b; dir.set(kk, (dir.get(kk) || 0) + 1);
  }
  let open = 0;
  for (const [kk, n] of dir) { const [a, b] = kk.split('>'); if ((dir.get(b + '>' + a) || 0) !== n) open += Math.abs(n - (dir.get(b + '>' + a) || 0)); }
  return open;
}

export function scadText(objects, opts = {}) {
  const { tris } = checkObjects(objects);
  const from = U[opts.from] || U.mm, unitKey = U[opts.unit] ? opts.unit : 'mm', k = from / U[unitKey];
  const unitName = { m: 'meters', mm: 'millimeters', in: 'inches' }[unitKey];
  const insts = (opts.instances || []).filter((q) => q && objects[q.object]);
  const names = new Map(), mod = [];
  for (const o of objects) {
    let base = safeName(o.name, 'Object'); if (RESERVED.has(base)) base += '_';
    const n = names.get(base.toLowerCase()) || 0; names.set(base.toLowerCase(), n + 1);
    mod.push(n ? base + '_' + (n + 1) : base);
  }
  const seen = new Set();   // a numbered name may meet another object's own name: step on until it is free
  for (let i = 0; i < mod.length; i++) { let m = mod[i], c = 2; while (seen.has(m.toLowerCase())) m = mod[i].replace(/_\d+$/, '') + '_' + (c++) ; mod[i] = m; seen.add(m.toLowerCase()); }
  const calls = new Map(); objects.forEach((_, i) => calls.set(i, insts.filter((q) => q.object === i)));
  const open = [];
  const body = [];
  objects.forEach((o, i) => {
    const P = o.positions, I = o.indices, np = P.length / 3, nt = Math.floor(I.length / 3);
    const oe = openEdges(P, I, k); if (oe) open.push({ i, oe });
    const cs = calls.get(i), rgbs = cs.map((q) => rgbOf(q.color) || rgbOf(o.color) || null);
    const own = rgbOf(o.color), same = !cs.length || rgbs.every((r) => (r ? rgbText(r) : '') === (rgbs[0] ? rgbText(rgbs[0]) : ''));
    const modRgb = cs.length ? (same ? rgbs[0] : null) : own;
    if (oe) body.push(`// OPEN: "${String(o.name || '').replace(/[\r\n"]+/g, ' ')}" is not a closed solid (${oe} edge${oe === 1 ? '' : 's'} with no partner face); written as it is`);
    body.push(`module ${mod[i]}() {`);
    if (modRgb) body.push(`  color(${rgbText(modRgb)})`);
    const pts = [], fc = [];
    for (let p = 0; p < np; p++) pts.push('[' + num(P[p * 3] * k) + ', ' + num(P[p * 3 + 1] * k) + ', ' + num(P[p * 3 + 2] * k) + ']');
    for (let t = 0; t < nt; t++) fc.push('[' + I[t * 3] + ', ' + I[t * 3 + 2] + ', ' + I[t * 3 + 1] + ']');   // clockwise seen from outside
    const long = np > 200 || nt > 200;
    body.push('  polyhedron(');
    if (long) body.push('    points = [', '      ' + pts.join(',\n      '), '    ],', '    faces = [', '      ' + fc.join(',\n      '), '    ],');
    else body.push('    points = [' + pts.join(', ') + '],', '    faces = [' + fc.join(', ') + '],');
    body.push('    convexity = 10', '  );', '}', '');
  });
  const out = [];
  const callLines = [];
  let ncalls = 0;
  objects.forEach((o, i) => {
    const cs = calls.get(i);
    if (!cs.length) { callLines.push(mod[i] + '();'); ncalls++; return; }
    const modHasColor = (() => { const r = cs.map((q) => rgbOf(q.color) || rgbOf(o.color) || null); return r.every((x) => (x ? rgbText(x) : '') === (r[0] ? rgbText(r[0]) : '')); })();
    for (const q of cs) {
      const m = q.matrix || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const rows = [0, 1, 2].map((r) => '[' + [0, 1, 2, 3].map((c) => num(m[c * 4 + r] * (c === 3 ? k : 1))).join(', ') + ']');
      const rgb = rgbOf(q.color) || rgbOf(o.color);
      callLines.push((!modHasColor && rgb ? `color(${rgbText(rgb)}) ` : '') + `multmatrix([${rows.join(', ')}, [0, 0, 0, 1]]) ${mod[i]}();`); ncalls++;
    }
  });
  const nm = String(opts.name || 'Model').replace(/[\r\n]+/g, ' ');
  out.push('// ' + nm, `// ${unitName}, Z up`, `// ${objects.length} object${objects.length === 1 ? '' : 's'}, ${tris} triangles, ${ncalls} call${ncalls === 1 ? '' : 's'}` + (open.length ? `, ${open.length} open (not closed solids)` : ''), '// the shape of each object, not the steps that made it', '');
  out.push(...body, ...callLines);
  return { text: out.join('\n') + '\n', report: { objects: objects.length, triangles: tris, open: open.length, calls: ncalls } };
}
