/* SPDX-License-Identifier: Apache-2.0 */
/**
 * border-cad-files.mjs — MW.749: small A3 borders for test-drawing-template.mjs and its browser step: an ASCII DXF text
 * (lines, a heavy polyline, an arc, a circle, TEXT, MTEXT, a title block inserted with attributes, optionally a hatch) and
 * the same drawing written as DWG by the app's own writer.
 *   node tools/partcraft-test/border-cad-files.mjs <folder>    writes a3.dxf a3.dwg a3-hatch.dxf too-big.dxf
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');
const pc = (f) => import(pathToFileURL(DEV + f).href);

const g = (...pairs) => { let s = ''; for (let i = 0; i < pairs.length; i += 2) s += pairs[i] + '\n' + pairs[i + 1] + '\n'; return s; };
export const line = (x1, y1, x2, y2, layer = '0') => g(0, 'LINE', 8, layer, 10, x1, 20, y1, 11, x2, 21, y2);
export const text = (x, y, h, value) => g(0, 'TEXT', 8, '0', 10, x, 20, y, 40, h, 1, value);

/** An ASCII DXF of the given entities (and block definitions), in the given $INSUNITS. */
export function dxfOf(entities, { units = 4, blocks = '' } = {}) {
  return g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, units, 0, 'ENDSEC')
    + g(0, 'SECTION', 2, 'BLOCKS') + blocks + g(0, 'ENDSEC') + g(0, 'SECTION', 2, 'ENTITIES') + entities + g(0, 'ENDSEC', 0, 'EOF');
}

export function a3Border({ hatch = false } = {}) {
  const frame = g(0, 'LWPOLYLINE', 8, '0', 90, 4, 70, 1, 43, 0.7, 10, 10, 20, 10, 10, 410, 20, 10, 10, 410, 20, 287, 10, 10, 20, 287);
  const block = g(0, 'BLOCK', 8, '0', 2, 'TB', 70, 2, 10, 0, 20, 0)
    + line(0, 0, 180, 0) + line(0, 40, 180, 40) + line(0, 0, 0, 40) + line(0, 20, 180, 20) + text(3, 30, 3.5, 'DRAWING TITLE')
    + g(0, 'ATTDEF', 8, '0', 10, 3, 20, 23, 40, 5, 1, '', 3, 'Title', 2, 'TITLE', 70, 0)
    + g(0, 'ENDBLK', 8, '0');
  const insert = g(0, 'INSERT', 8, '0', 66, 1, 2, 'TB', 10, 230, 20, 10)
    + g(0, 'ATTRIB', 8, '0', 10, 233, 20, 33, 40, 5, 1, 'Placeholder', 2, 'TITLE', 70, 0)
    + g(0, 'ATTRIB', 8, '0', 10, 233, 20, 17, 40, 3, 1, 'Company here', 2, 'COMPANY', 70, 0)
    + g(0, 'ATTRIB', 8, '0', 10, 233, 20, 12, 40, 3, 1, 'SHEET OF WORKS', 2, 'OTHER', 70, 0)
    + g(0, 'SEQEND', 8, '0');
  const extra = g(0, 'ARC', 8, '0', 10, 30, 20, 30, 40, 10, 50, 0, 51, 90) + g(0, 'CIRCLE', 8, '0', 10, 60, 20, 30, 40, 8)
    + g(0, 'MTEXT', 8, '0', 10, 20, 20, 280, 40, 4, 71, 1, 1, 'ACME WORKS\\PGENERAL NOTES')
    + (hatch ? g(0, 'HATCH', 8, '0', 10, 0, 20, 0, 30, 0, 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 2, 72, 0, 73, 1, 93, 3, 10, 100, 20, 100, 10, 120, 20, 100, 10, 110, 20, 120, 97, 0, 75, 0, 76, 1, 98, 0) : '');
  return dxfOf(frame + insert + extra, { blocks: block });
}

export async function a3Dwg() {
  const { readDxfModel } = await pc('dxfread/dxf-model.js');
  const { writeDwg } = await pc('dwg/write.js');
  const r = writeDwg(readDxfModel(a3Border()), { version: 'AC1018' });
  return r.bytes || r;
}

/** 7000 lines: over the border's limit. */
export const tooBig = () => dxfOf(Array.from({ length: 7000 }, (_, i) => line(10 + (i % 400), 10, 10 + (i % 400), 20 + (i % 200))).join(''));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2];
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'a3.dxf'), a3Border());
  fs.writeFileSync(path.join(out, 'a3-hatch.dxf'), a3Border({ hatch: true }));
  fs.writeFileSync(path.join(out, 'a3.dwg'), await a3Dwg());
  fs.writeFileSync(path.join(out, 'too-big.dxf'), tooBig());
  console.log('wrote 4 files to ' + out);
}
