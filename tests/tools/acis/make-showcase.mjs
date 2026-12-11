#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-showcase.mjs — fixtures/showcase/cadcraft-acis-solids.dwg (0.7 D7.25): the hand-made solids of fixtures.mjs, ours
 * (CC0), scaled to millimetres and set out in a row, each on its own layer, as an R2000 DXF of SAT (oda-fixture.py --one)
 * that the ODA File Converter (a black box) saves as DWG 2018 — so the file holds SAB its modeler wrote. Made once:
 * refuses to overwrite (--force to make it again).
 *
 *   node tools/acis/make-showcase.mjs [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as F from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'fixtures/showcase/cadcraft-acis-solids.dwg');
if (fs.existsSync(OUT) && !process.argv.includes('--force')) { console.log(OUT + ' is there (--force to make it again)'); process.exit(0); }
const W = path.join(ROOT, '..', 'testfiles/acis/showcase');
fs.rmSync(W, { recursive: true, force: true });
fs.mkdirSync(path.join(W, 'sat'), { recursive: true });
fs.mkdirSync(path.join(W, 'src'), { recursive: true });

/** SAT 400 text + a body transform: scale s, then move by t (docs/ACIS-READER.md § 4) */
function placed(b, s, t) {
  const sat = b.sat(400);
  const lines = sat.split('\n');
  const n = lines.slice(3).filter((l) => l.endsWith('#')).length;   // records after the three header lines
  lines[3] = lines[3].replace(/^body \$-1 \$(\d+) \$-1 \$-1 #$/, (m, lump) => 'body $-1 $' + lump + ' $-1 $' + n + ' #');
  return lines.join('\n').replace('End-of-ACIS-data', `transform $-1 1 0 0 0 1 0 0 0 1 ${t.join(' ')} ${s} no_rotate no_reflect no_shear #\nEnd-of-ACIS-data`);
}
const row = [
  ['boxWithHole', F.boxWithHole(4, 1.5, 3, 400), [0, 0, 0]],
  ['cylinder', F.frustum(5, 5, 0, 10, 400), [1500, 0, 0]],
  ['cone', F.frustum(4, 0, 0, 9, 400), [2800, 0, 0]],
  ['frustum', F.frustum(5, 2, 0, 6, 400), [4000, 0, 0]],
  ['sphere', F.fullSphere(3, 400), [5200, 0, 300]],
  ['hemisphere', F.hemisphere(3, 400), [6200, 0, 0]],
  ['torus', F.fullTorus(5, 1.5, 400), [7700, 0, 150]],
  ['warped', F.warpedBox(400), [9000, -500, 200]],
];
row.forEach(([name, b, t], k) => fs.writeFileSync(path.join(W, 'sat', `${k + 1}-${name}.sat`), placed(b, 100, t), 'latin1'));
execFileSync(path.join(ROOT, 'tools/civilcraft-test/venv/bin/python'), ['-I', path.join(ROOT, 'tools/acis/oda-fixture.py'), path.join(W, 'sat'), path.join(W, 'src/cadcraft-acis-solids.dxf'), '--one']);
fs.mkdirSync(path.join(W, 'dwg'), { recursive: true });
try { execFileSync('xvfb-run', ['-a', path.join(ROOT, 'tools/civilcraft-test/venv/dwg-readers/oda/AppRun'), path.join(W, 'src'), path.join(W, 'dwg'), 'ACAD2018', 'DWG', '0', '1', '*.dxf'], { stdio: 'ignore' }); } catch { /* the converter's exit code says nothing */ }
const made = path.join(W, 'dwg/cadcraft-acis-solids.dwg');
if (!fs.existsSync(made)) { console.error('the converter wrote no DWG'); process.exit(1); }
fs.copyFileSync(made, OUT);
console.log('wrote ' + OUT + ' (' + fs.statSync(OUT).size + ' bytes)');
