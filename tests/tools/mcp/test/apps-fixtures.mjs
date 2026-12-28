/* SPDX-License-Identifier: Apache-2.0 */
/** MW.1614: the files the view tests open: the sample house, and a small DXF with three layers (6000 x 4000). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export function threeLayerDxf() {
  const o = [];
  const w = (...p) => { for (const v of p) o.push(String(v)); };
  w(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const [n, c] of [['Walls', 7], ['Doors', 1], ['Notes', 3]]) w(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS');
  w(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const line = (l, a, b) => w(0, 'LINE', 8, l, 10, a[0], 20, a[1], 11, b[0], 21, b[1]);
  line('Walls', [0, 0], [6000, 0]); line('Walls', [6000, 0], [6000, 4000]); line('Walls', [6000, 4000], [0, 4000]); line('Walls', [0, 4000], [0, 0]);
  w(0, 'CIRCLE', 8, 'Doors', 10, 3000, 20, 2000, 40, 500);
  w(0, 'ARC', 8, 'Doors', 10, 1500, 20, 1000, 40, 500, 50, 0, 51, 90);
  w(0, 'TEXT', 8, 'Notes', 10, 500, 20, 500, 40, 200, 1, 'Hello <b>room</b>');
  line('Notes', [4000, 500], [5500, 500]);
  w(0, 'ENDSEC', 0, 'EOF');
  return o.join('\n') + '\n';
}

export function fixtures() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1614-'));
  fs.copyFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'), path.join(dir, 'house.ifc'));
  fs.writeFileSync(path.join(dir, 'three.dxf'), threeLayerDxf());
  return dir;
}
