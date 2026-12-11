/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dwg3d-fixture.mjs — a small drawing with 3D content, made here (never a customer file), as DXF text and as DWG bytes (MW.587):
 *   model space: a 3DSOLID box 40 × 30 × 20 (layer SOLIDS), a box of twelve 3DFACE triangles 10 × 10 × 10 at x 100 (layer FACES),
 *   an open sheet of two 3DFACEs (layer SHEET), a LINE (2D) and a CIRCLE (2D);
 *   blocks: BRACKET (a 3DSOLID box 20 × 10 × 5, base point 0), PIN (a 3DSOLID cylinder r 2, h 15), PLATE (a 3DSOLID box 60 × 40 × 3 holding one PIN
 *   insert: a nested block); model space inserts BRACKET twice (one turned 90°), PIN once, PLATE once (scaled 1), FLAT (2D only) once.
 *   node tools/partcraft-test/dwg3d-fixture.mjs <dir>   writes <dir>/dwg3d.dxf and <dir>/dwg3d.dwg
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeDwg } from '../../lib/dwg/write.js';

const F = await import('../acis/fixtures.mjs');
const here = path.dirname(fileURLToPath(import.meta.url));
void here;

const sat = (b) => (b.b ? b.b : b).sat();
const cyl = () => F.frustum(2, 2, 0, 15, 400);
const SOL = { box: () => F.box(0, 0, 0, 40, 30, 20, 400), bracket: () => F.box(0, 0, 0, 20, 10, 5, 400), pin: cyl, plate: () => F.box(0, 0, 0, 60, 40, 3, 400) };
const base = (layer) => ({ layer, color: { index: 256 }, linetype: 'ByLayer', lineweight: -1 });
const P = (x, y, z) => ({ x, y, z });

function cube(x, y, z, s, layer) {
  const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((q) => P(x + q[0] * s, y + q[1] * s, z + q[2] * s));
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const out = [];
  for (const [a, b, c, d] of quads) { out.push({ ...base(layer), type: '3DFACE', points: [v[a], v[b], v[c], v[c]], invisibleEdges: 0 }); out.push({ ...base(layer), type: '3DFACE', points: [v[a], v[c], v[d], v[d]], invisibleEdges: 0 }); }
  return out;
}
const solidEnt = (name, layer) => ({ ...base(layer), type: '3DSOLID', acis: { format: 'sat', version: 400, data: sat(SOL[name]()) } });
const insert = (block, x, y, z, rot = 0, sc = 1) => ({ ...base('0'), type: 'INSERT', block, insert: P(x, y, z), scale: { x: sc, y: sc, z: sc }, rotation: rot, extrusion: P(0, 0, 1), attribs: [] });

export function model() {
  const ms = [
    solidEnt('box', 'SOLIDS'), ...cube(100, 0, 0, 10, 'FACES'),
    { ...base('SHEET'), type: '3DFACE', points: [P(200, 0, 0), P(210, 0, 0), P(210, 10, 0), P(200, 10, 0)], invisibleEdges: 0 },
    { ...base('SHEET'), type: '3DFACE', points: [P(210, 0, 0), P(220, 0, 0), P(220, 10, 5), P(210, 10, 0)], invisibleEdges: 0 },
    { ...base('0'), type: 'LINE', start: P(0, 0, 0), end: P(50, 50, 0) }, { ...base('0'), type: 'CIRCLE', center: P(0, 0, 0), radius: 5, extrusion: P(0, 0, 1) },
    insert('BRACKET', 0, 100, 0), insert('BRACKET', 50, 100, 0, Math.PI / 2), insert('PIN', 100, 100, 0), insert('PLATE', 0, 200, 0), insert('FLAT', 0, 300, 0),
  ];
  return {
    version: 'AC1015', codepage: 'ANSI_1252',
    header: { INSUNITS: 4, MEASUREMENT: 1 },
    tables: { linetypes: [], styles: [], layers: ['0', 'SOLIDS', 'FACES', 'SHEET'].map((n) => ({ name: n, color: { index: 7 }, linetype: 'Continuous', lineweight: -3, plot: true })) },
    blocks: [
      { name: '*Model_Space', entities: ms }, { name: '*Paper_Space', entities: [] },
      { name: 'BRACKET', base: P(0, 0, 0), entities: [solidEnt('bracket', '0')] },
      { name: 'PIN', base: P(0, 0, 0), entities: [solidEnt('pin', '0')] },
      { name: 'PLATE', base: P(0, 0, 0), entities: [solidEnt('plate', '0'), insert('PIN', 30, 20, 3)] },
      { name: 'FLAT', base: P(0, 0, 0), entities: [{ ...base('0'), type: 'LINE', start: P(0, 0, 0), end: P(5, 5, 0) }] },
    ],
    layouts: [], objects: [],
  };
}

const enc = (s) => { let o = ''; for (const ch of s) { const c = ch.charCodeAt(0); o += c >= 0x21 && c <= 0x7e ? String.fromCharCode(0x9f - c) : ch; } return o; };
export function dxfText(m = model()) {
  const out = [];
  const g = (c, v) => out.push(String(c).padStart(3, ' '), String(v));
  let h = 0x100;
  const ent = (e) => {
    g(0, e.type); g(5, (h++).toString(16).toUpperCase()); g(8, e.layer);
    if (e.type === '3DSOLID') { g(100, 'AcDbModelerGeometry'); g(70, 1); for (const l of e.acis.data.split('\n')) g(1, enc(l)); return; }
    if (e.type === '3DFACE') { g(100, 'AcDb3dFace'); e.points.forEach((p, i) => { g(10 + i, p.x); g(20 + i, p.y); g(30 + i, p.z); }); return; }
    if (e.type === 'LINE') { g(10, e.start.x); g(20, e.start.y); g(30, e.start.z); g(11, e.end.x); g(21, e.end.y); g(31, e.end.z); return; }
    if (e.type === 'CIRCLE') { g(10, e.center.x); g(20, e.center.y); g(30, e.center.z); g(40, e.radius); return; }
    if (e.type === 'INSERT') { g(2, e.block); g(10, e.insert.x); g(20, e.insert.y); g(30, e.insert.z); g(41, e.scale.x); g(42, e.scale.y); g(43, e.scale.z); g(50, e.rotation * 180 / Math.PI); }
  };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1015'); g(9, '$INSUNITS'); g(70, m.header.INSUNITS); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, m.tables.layers.length);
  for (const l of m.tables.layers) { g(0, 'LAYER'); g(2, l.name); g(70, 0); g(62, 7); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'BLOCKS');
  for (const b of m.blocks) {
    if (/^\*model_space$/i.test(b.name) || /^\*paper_space$/i.test(b.name)) continue;
    g(0, 'BLOCK'); g(5, (h++).toString(16).toUpperCase()); g(8, '0'); g(2, b.name); g(70, 0); g(10, 0); g(20, 0); g(30, 0); g(3, b.name);
    for (const e of b.entities) ent(e);
    g(0, 'ENDBLK'); g(5, (h++).toString(16).toUpperCase()); g(8, '0');
  }
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const e of m.blocks[0].entities) ent(e);
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\n') + '\n';
}
export const dwgBytes = (m = model(), version = 'AC1015') => writeDwg(m, { version }).bytes;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2]) {
  fs.mkdirSync(process.argv[2], { recursive: true });
  fs.writeFileSync(path.join(process.argv[2], 'dwg3d.dxf'), dxfText());
  fs.writeFileSync(path.join(process.argv[2], 'dwg3d.dwg'), dwgBytes());
  console.log('written to', process.argv[2]);
}
