#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * titleblock-test.mjs — FX.1118: the sheet number read from a title block is never a transformer vector group (YNd11), and a labelled
 * drawing number (DWG NO NPT-E-GA-001) is read whole. Plain sheet numbers keep working. Run: node tools/markupcraft-test/titleblock-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { readTitleBlock } = await import(path.join(REPO, 'public_html/assets/apps/markupcraft/dev/titleblock.js'));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + ' ' + x); } };

const vp = { transform: [1, 0, 0, -1, 0, 1000], width: 1000, height: 1000 };
const item = (str, x, yUp, size = 12) => ({ str, transform: [size, 0, 0, size, x, yUp], width: str.length * size * 0.5 });
const read = (...items) => readTitleBlock(items, vp);

console.log('== synthetic');
ok(read(item('YNd11', 500, 400), item('A-101', 800, 80), item('FLOOR PLAN', 800, 120, 20)).number === 'A-101', 'A-101 wins over YNd11');
ok(read(item('YNd11', 500, 400)) === null, 'a lone YNd11 is no sheet number');
for (const g of ['YNd11', 'Dyn11', 'Yzn1', 'Dd0', 'YNyn0', 'Yy0', 'DYN5']) ok(!read(item(g, 800, 80))?.number, g + ' is a vector group');
for (const n of ['A-101', 'A1.01', 'KA1-1', 'M-201A', 'E2.1', 'A101']) ok(read(item(n, 800, 80))?.number === n.toUpperCase(), n + ' is still a sheet number');
ok(read(item('DWG NO NPT-E-GA-001', 800, 80), item('YNd11', 300, 500)).number === 'NPT-E-GA-001', 'a labelled drawing number is read whole');
ok(read(item('Drawing No. E-GA-01', 800, 80)).number === 'E-GA-01', 'Drawing No. label');

console.log('== the showcase sheets');
const pdfjs = await import(path.join(REPO, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs'));
for (const rev of ['B', 'C']) {
  const f = path.join(REPO, `fixtures/showcase/cadcraft-substation-rev-${rev}.pdf`);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(f)), useSystemFonts: true }).promise;
  const page = await doc.getPage(1);
  const r = readTitleBlock((await page.getTextContent()).items, page.getViewport({ scale: 1 }));
  ok(r && r.number === 'NPT-E-GA-001', `rev ${rev}: the sheet number is NPT-E-GA-001`, JSON.stringify(r));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
