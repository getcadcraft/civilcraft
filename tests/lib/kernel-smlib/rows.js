/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-kernel-smlib is a library; its errors are codes (krn.err.*), the host words them. */
/**
 * rows.js — cc-kernel-smlib: the face and edge tables of the kernel contract (docs/apps/kernel.md "Face and edge rows": the record
 * shape `meshfaces.js` documents), made from a solid's exact topology (the JSON of tools/kernel-smlib/bind/bind_topo.cpp). DOM-free.
 *
 *   uniqueFaceNames(faces) → [name]   the kernel keeps one name per face and gives every piece of a split face the same one; a row
 *       name must be unique, so pieces after the first read `name#1`, `name#2`, … in order of position (x, then y, then z of the
 *       face's inside point). A face with no name is `f<index>`.
 *   toRows(topology) → { faces: [face row], edges: [edge row], seams: [edge row] }
 *       face row: { name, type, area, at, n?, o?, axis?, r?, k?, c?, R?, index, kind, base }   (index = the face's place in the solid;
 *         kind = the surface record's kind, 'nurbs' included; base = the kernel's own name; type 'other' for anything the contract's
 *         five classes do not cover)
 *       edge row: { faces: [nameA, nameB] (sorted), key, at, a, b, len, type: 'line' | 'circle' | 'curve', circ?, index }
 *       seams: the kernel's seam edges (one face on both sides) and poles (no curve): not edges between faces, kept apart.
 */

const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function uniqueFaceNames(faces) {
  const groups = new Map();
  faces.forEach((f, i) => { const base = f.name || 'f' + i; if (!groups.has(base)) groups.set(base, []); groups.get(base).push(i); });
  const out = new Array(faces.length);
  for (const [base, list] of groups) {
    list.sort((p, q) => cmp(faces[p].at, faces[q].at) || p - q);
    list.forEach((i, k) => { out[i] = k ? base + '#' + k : base; });
  }
  return out;
}

function faceRow(f, name, index) {
  const s = f.s, row = { name, type: 'other', area: f.area, at: f.at.slice(), index, kind: s.kind, base: f.name, out: f.out };
  if (s.kind === 'plane') { row.type = 'plane'; row.n = s.n.map((x) => x * (f.out < 0 ? -1 : 1)); row.o = s.o.slice(); }
  else if (s.kind === 'cylinder') { row.type = 'cylinder'; row.axis = { o: s.o.slice(), d: s.z.slice() }; row.r = s.r; }
  else if (s.kind === 'cone') { row.type = 'cone'; row.axis = { o: s.o.slice(), d: s.z.slice() }; row.k = Math.tan(s.a); }
  else if (s.kind === 'sphere') { row.type = 'sphere'; row.c = s.o.slice(); row.r = s.r; }
  else if (s.kind === 'torus') { row.type = 'torus'; row.axis = { o: s.o.slice(), d: s.z.slice() }; row.R = s.R; row.r = s.r; }
  return row;
}

export function toRows(topo) {
  const names = uniqueFaceNames(topo.faces);
  const faces = topo.faces.map((f, i) => faceRow(f, names[i], i));
  const edges = [], seams = [], byPair = new Map();
  topo.edges.forEach((e, index) => {
    const a = topo.vertices[e.v[0]], b = topo.vertices[e.v[1]];
    const fs = e.faces.filter((i) => i >= 0);
    const row = { faces: fs.map((i) => names[i]).sort(), key: '', at: (e.mid || a).slice(), a: a.slice(), b: b.slice(), len: e.len, type: 'curve', index };
    if (e.c && e.c.kind === 'line') row.type = 'line';
    else if (e.c && e.c.kind === 'circle') { row.type = 'circle'; row.circ = { c: e.c.c.slice(), n: cross(e.c.x, e.c.y), r: e.c.a }; }
    if (!e.c || new Set(fs).size < 2) { row.key = row.faces.join('|') + '~' + index; row.seam = true; seams.push(row); return; }
    const pair = row.faces.join('|');
    if (!byPair.has(pair)) byPair.set(pair, []);
    byPair.get(pair).push(row); edges.push(row);
  });
  for (const [pair, list] of byPair) {
    if (list.length === 1) { list[0].key = pair; continue; }
    list.slice().sort((p, q) => cmp(p.at, q.at) || p.index - q.index).forEach((row, k) => { row.key = pair + '#' + k; });
  }
  return { faces, edges, seams };
}
