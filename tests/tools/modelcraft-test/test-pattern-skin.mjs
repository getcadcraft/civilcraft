#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pattern-skin.mjs: known answers for the Pattern modifier (MW.300): struts and joints, outline only, perforated and
 * honeycomb skins closed and manifold, the dual of an icosphere, open input, the estimate against the result.
 *   node tools/modelcraft-test/test-pattern-skin.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const PS = await imp('mesh/pattern-skin.js'), PR = await imp('mesh/primitives.js'), MD = await imp('mesh/modifiers.js');
const mod = (params) => Object.assign(MD.newMod('pattern'), { params: MD.MODS.pattern.clean({ ...MD.MODS.pattern.defaults, ...params }) });
const P = (o) => MD.MODS.pattern.clean({ ...MD.MODS.pattern.defaults, ...o });
/** Every edge used by exactly two triangles/faces going opposite ways, and the signed volume. */
function topo(m) {
  const cnt = new Map(); let bad = 0, non = 0;
  const cs = [];
  for (let f = 0; f < m.nf; f++) { if (m.faceDead(f)) continue; const c = m.faceCorners(f, cs).map((h) => m.hV[h]); for (let k = 0; k < c.length; k++) { const a = c[k], b = c[(k + 1) % c.length], key = a + ':' + b; cnt.set(key, (cnt.get(key) || 0) + 1); } }
  for (const [k, v] of cnt) { const [a, b] = k.split(':'); if (v !== 1 || cnt.get(b + ':' + a) !== 1) { if (cnt.get(b + ':' + a) === undefined) bad++; else non++; } }
  const i = m.info();
  return { open: bad, non, closed: i.closed, volume: i.volume, faces: i.faces };
}
const ico = (subdiv = 1) => PR.makePrimitive('icosphere', { r: 1, subdiv });
const cubeTri = () => { const c = PR.makePrimitive('cube', { size: 2 }); return c; };

console.log('== wireframe');
{
  const c = PR.makePrimitive('cube', { size: 2 });
  const edges = 12, verts = 8, sides = 8;
  const r = PS.pattern(c, P({ kind: 'wireframe', thickness: 0.1, detail: 8, join: false, outline: true }));
  ok(r.info.pieces === edges + verts, 'cube outline: 12 struts and 8 joints', JSON.stringify(r.info));
  ok(r.mesh.faceCount === edges * (4 * sides - 4) + verts * PS.estimate(c, P({ kind: 'balls', detail: 8, ball: 0.1 })).tris / 8, 'cube wireframe triangle count', String(r.mesh.faceCount));
  const t = topo(r.mesh);
  ok(t.open === 0 && t.non === 0 && t.volume > 0, 'every piece is closed and points outward (volume > 0)', JSON.stringify(t));
  ok(r.info.open === 0, 'the open-edge count is 0');
  // a triangulated cube: outline-only gives 12 (the diagonals are coplanar), without it 18
  const tc = PR.makePrimitive('cube', { size: 2 });
  const T = tc.triangulate({ hidden: true }), pts = [], faces = [];
  for (let v = 0; v < tc.nv; v++) pts.push([tc.P[v * 3], tc.P[v * 3 + 1], tc.P[v * 3 + 2]]);
  for (let i = 0; i < T.n; i++) faces.push([0, 1, 2].map((k) => tc.hV[T.tri[i * 3 + k]]));
  const { Mesh } = await imp('mesh.js'), tri = Mesh.fromLists(pts, faces);
  ok(tri.faceCount === 12, 'the cube is 12 triangles');
  ok(PS.estimate(tri, P({ outline: true })).struts === 12, 'outline only on the triangulated cube: 12 struts');
  ok(PS.estimate(tri, P({ outline: false })).struts === 18, 'all edges: 18 struts');
  const sq = PS.pattern(c, P({ section: 'square', join: false, thickness: 0.1 }));
  ok(topo(sq.mesh).open === 0 && sq.info.pieces === 12 + 8, 'square section: 12 struts, 8 cube joints, closed');
  const ic = ico(1), ri = PS.pattern(ic, P({ thickness: 0.04, join: false }));
  ok(ri.info.pieces === ic.info().edges + ic.info().verts, 'icosphere: a strut per edge and a joint per vertex', JSON.stringify([ri.info.pieces, ic.info().edges, ic.info().verts]));
  ok(topo(ri.mesh).open === 0, 'icosphere pieces closed');
  const e = PS.estimate(ic, P({ thickness: 0.04, join: false }));
  ok(Math.abs(e.tris - ri.info.tris) <= 0.1 * ri.info.tris, 'estimate within 10 % (wireframe)', `${e.tris} vs ${ri.info.tris}`);
  const b = PS.pattern(c, P({ kind: 'balls', ball: 0.2, join: false }));
  ok(b.info.pieces === 8 && !b.mesh.info().boundary, 'balls: a sphere at each of 8 vertices', JSON.stringify(b.info));
  const bs = PS.pattern(c, P({ kind: 'balls', ball: 0.2, struts: true, thickness: 0.05, join: false }));
  ok(bs.info.pieces === 8 + 12 + 0 || bs.info.pieces === 20, 'balls with struts: 8 balls and 12 struts', String(bs.info.pieces));
  const big = PS.pattern(ico(3), P({ thickness: 0.01, detail: 12 }));
  ok(big.info.big === false, 'a modest mesh runs');
  const huge = PS.pattern(ico(6), P({ thickness: 0.001, detail: 12 }));
  ok(huge.info.big === true && huge.notes.includes('pattern_big') && huge.mesh.faceCount === ico(6).faceCount, 'a very dense mesh asks first: unchanged, estimate over the limit', String(huge.info.estimate));
}

console.log('== perforated and honeycomb');
{
  const cyl = PR.makePrimitive('cylinder', { r: 1, h: 2, segs: 16 });
  const per = PS.pattern(cyl, P({ kind: 'perforated', thickness: 0.1, wall: 0.05, hole: 0.2, detail: 6 }));
  const t = topo(per.mesh);
  ok(t.open === 0 && t.non === 0 && t.closed && t.volume > 0, 'perforated cylinder: closed, manifold, outward', JSON.stringify(t));
  ok(per.info.slivers === 0, 'no sliver on a plain cylinder', String(per.info.slivers));
  const e = PS.estimate(cyl, P({ kind: 'perforated', thickness: 0.1, wall: 0.05, hole: 0.2, detail: 6 }));
  ok(Math.abs(e.tris - per.info.tris) <= 0.1 * per.info.tris, 'estimate within 10 % (perforated)', `${e.tris} vs ${per.info.tris}`);
  const ic = ico(1);
  const hon = PS.pattern(ic, P({ kind: 'honeycomb', thickness: 0.05, wall: 0.04, dual: false, coplanar: 1 }));
  const th = topo(hon.mesh);
  ok(th.open === 0 && th.non === 0 && th.closed, 'honeycomb on the faces: closed and manifold', JSON.stringify(th));
  const du = PS.pattern(ic, P({ kind: 'honeycomb', thickness: 0.05, wall: 0.04, dual: true }));
  const td = topo(du.mesh);
  ok(td.open === 0 && td.non === 0 && td.closed, 'honeycomb on the dual: closed and manifold', JSON.stringify(td));
  ok(Math.abs(PS.estimate(ic, P({ kind: 'honeycomb', thickness: 0.05, wall: 0.04, dual: true })).tris - du.info.tris) <= 0.1 * du.info.tris, 'estimate within 10 % (honeycomb)');
  // the dual of an icosphere: 12 five-sided cells and the rest six-sided
  for (const s of [1, 2]) {
    const m = ico(s), { P: Pp, faces } = PS.facesOf(m), d = PS.dualOf(Pp, faces), sizes = {};
    for (const c of d.polys) sizes[c.length] = (sizes[c.length] || 0) + 1;
    ok(sizes[5] === 12 && Object.keys(sizes).every((k) => k === '5' || k === '6') && d.polys.length === m.info().verts, `dual of the icosphere (subdiv ${s}): 12 pentagons, the rest hexagons`, JSON.stringify(sizes));
  }
  // coplanar faces merge: a triangulated cube has 6 polygons
  const c = PR.makePrimitive('cube', { size: 2 }), T = c.triangulate({ hidden: true }), pts = [], faces = [];
  for (let v = 0; v < c.nv; v++) pts.push([c.P[v * 3], c.P[v * 3 + 1], c.P[v * 3 + 2]]);
  for (let i = 0; i < T.n; i++) faces.push([0, 1, 2].map((k) => c.hV[T.tri[i * 3 + k]]));
  ok(PS.mergeFlat(c.P, faces, 5).length === 6, 'a triangulated cube merges back to 6 polygons');
  // a gently curving surface does not chain into one polygon
  ok(PS.mergeFlat(ico(2).P, PS.facesOf(ico(2)).faces, 5).length > 100, 'a sphere does not merge into one piece');
}

console.log('== open input and the stack');
{
  const pl = PR.makePrimitive('grid', { size: 2, x: 3, y: 3 });
  const w = PS.pattern(pl, P({ kind: 'perforated', thickness: 0.05, wall: 0.04, hole: 0.2, coplanar: 1 }));
  ok(w.mesh.faceCount > 0 && w.info.open > 0, 'open border input: no failure, open edges reported', String(w.info.open));
  const r = MD.evaluate(ico(1), [mod({ kind: 'wireframe', thickness: 0.04, join: false })]);
  ok(r.mesh.faceCount > 0 && r.info[0].pattern.tris === r.mesh.faceCount, 'evaluate() runs the modifier and reports its info');
  const clean = MD.cleanMods([{ type: 'pattern', params: { kind: 'nonsense', thickness: -4, detail: 99 } }]);
  ok(clean[0].params.kind === 'wireframe' && clean[0].params.thickness > 0 && clean[0].params.detail === 12, 'untrusted settings are cleaned');
}
console.log(`pattern-skin: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
