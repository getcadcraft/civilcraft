/* SPDX-License-Identifier: Apache-2.0 */
/**
 * open-stop-files.mjs: the large files of the two "Stop while a file is opening" browser checks, made with the app's own writers:
 * STEP, BREP, .3dm, NASTRAN, DXF and DWG, each a wavy sheet closed into a block (or a field of 3D faces) of N × N cells.
 * A test that imports this names the app folder in its `gpu-with` line.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(DEV, f)));
const { shellsOf, facetedStep, facetedBreps } = await imp('convert/faceted.js');
const { write3dm } = await imp('3dm/write.js');
const { writeDwg } = await imp('dwg/write.js');

const Z = (i, j) => 20 + Math.sin(i / 7) * Math.cos(j / 9) * 3;
/** The triangles of a closed block with a wavy top on an N × N grid. */
export function block(N, dx = 0) {
  const P = (i, j, top) => [i + dx, j, top ? Z(i, j) : 0];
  const t = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    t.push([P(i, j, 1), P(i + 1, j, 1), P(i + 1, j + 1, 1)], [P(i, j, 1), P(i + 1, j + 1, 1), P(i, j + 1, 1)]);
    t.push([P(i, j, 0), P(i + 1, j + 1, 0), P(i + 1, j, 0)], [P(i, j, 0), P(i, j + 1, 0), P(i + 1, j + 1, 0)]);
  }
  const side = (a, b, c, d) => t.push([a, c, d], [a, d, b]);
  for (let i = 0; i < N; i++) {
    side(P(i, 0, 0), P(i, 0, 1), P(i + 1, 0, 0), P(i + 1, 0, 1)); side(P(i + 1, N, 0), P(i + 1, N, 1), P(i, N, 0), P(i, N, 1));
    side(P(0, i + 1, 0), P(0, i + 1, 1), P(0, i, 0), P(0, i, 1)); side(P(N, i, 0), P(N, i, 1), P(N, i + 1, 0), P(N, i + 1, 1));
  }
  return t;
}
const shells = (N) => shellsOf([{ name: 'Block', faces: block(N).map((t) => ({ loops: [t] })) }]);
export const step = (N) => Buffer.from(facetedStep(shells(N), { name: 'block' }));
export const brep = (N) => Buffer.from(facetedBreps(shells(N))[0].brep);
export function threedm(count, N) {
  const objects = [];
  for (let k = 0; k < count; k++) {
    const tris = block(N, k * (N + 5)), positions = [], indices = [], at = new Map();
    for (const t of tris) for (const p of t) { const key = p.join(','); let i = at.get(key); if (i === undefined) { i = positions.length / 3; positions.push(...p); at.set(key, i); } indices.push(i); }
    objects.push({ name: 'm' + k, type: 'mesh', positions, indices });
  }
  return Buffer.from(write3dm({ objects }));
}
export function nas(N) {
  const out = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) out.push(`GRID,${j * (N + 1) + i + 1},,${i}.,${j}.,${Z(i, j).toFixed(3)}`);
  let e = 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i + 1; out.push(`CTRIA3,${e++},1,${a},${a + 1},${a + N + 2}`, `CTRIA3,${e++},1,${a},${a + N + 2},${a + N + 1}`); }
  return Buffer.from(out.join('\n') + '\nENDDATA\n');
}
/** N × N 3D faces as a DXF (every four lines carry one value, about 24 lines a face). */
export function dxf(N) {
  const out = ['  0', 'SECTION', '  2', 'HEADER', '  9', '$ACADVER', '  1', 'AC1015', '  9', '$INSUNITS', ' 70', '4', '  0', 'ENDSEC', '  0', 'SECTION', '  2', 'ENTITIES'];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    out.push('  0', '3DFACE', '  8', '0');
    c.forEach(([x, y], k) => out.push(' ' + (10 + k), String(x), ' ' + (20 + k), String(y), ' ' + (30 + k), Z(x, y).toFixed(3)));
  }
  out.push('  0', 'ENDSEC', '  0', 'EOF');
  return Buffer.from(out.join('\n') + '\n');
}
export function dwg(N) {
  const base = { layer: '0', color: { index: 256 }, linetype: 'ByLayer', lineweight: -1 };
  const ms = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) ms.push({ ...base, type: '3DFACE', invisibleEdges: 0, points: [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => ({ x, y, z: Z(x, y) })) });
  return Buffer.from(writeDwg({ version: 'AC1015', codepage: 'ANSI_1252', header: { INSUNITS: 4, MEASUREMENT: 1 },
    tables: { linetypes: [], styles: [], layers: [{ name: '0', color: { index: 7 }, linetype: 'Continuous', lineweight: -3, plot: true }] },
    blocks: [{ name: '*Model_Space', entities: ms }, { name: '*Paper_Space', entities: [] }], layouts: [], objects: [] }, { version: 'AC1015' }).bytes);
}
