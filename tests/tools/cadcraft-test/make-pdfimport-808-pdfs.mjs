#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.808: small PDFs written by hand (no other program's file): tiling-pattern fills and pictures under clip paths.
 *  Usage: node make-pdfimport-808-pdfs.mjs <outdir>  → fills.pdf, clips.pdf; test-pdfimport-plus.mjs imports the builders. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Objects (strings, or { dict, stream }) numbered from 1; object 1 is the catalog → the file's bytes. */
function pdfOf(objs) {
  let out = '%PDF-1.7\n';
  const at = [];
  objs.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n` + (typeof o === 'string' ? o : `<< ${o.dict} /Length ${o.stream.length} >>\nstream\n${o.stream}\nendstream`) + '\nendobj\n';
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
const page = (content, resources, extra) => pdfOf([
  '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 4 0 R /Resources ${resources} >>`,
  { dict: '', stream: content }, ...extra]);
const cell = (content, size, matrix = null) => ({ dict: `/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 ${size} ${size}] /XStep ${size} /YStep ${size} /Resources << >>${matrix ? ` /Matrix [${matrix.join(' ')}]` : ''}`, stream: content });

/** The pattern cells: what each should become is in the test. */
export const CELLS = {
  P1: cell('0.5 w 0 0 m 10 10 l S -1 9 m 1 11 l S 9 -1 m 11 1 l S', 10),                       // 45°, lines 10/√2 apart
  P2: cell('0.5 w 0 4 m 8 4 l S', 8, [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), -Math.sin(Math.PI / 6), Math.cos(Math.PI / 6), 0, 0].map((v) => +v.toFixed(8))),   // 30°, 8 apart
  P3: cell('1 0 0 RG 0.5 w 0 5 m 10 5 l S 5 0 m 5 10 l S', 10),                                 // crossed, 10 apart, red
  P4: cell('0 0 0 rg 5 3 m 6.1 3 7 3.9 7 5 c 7 6.1 6.1 7 5 7 c 3.9 7 3 6.1 3 5 c 3 3.9 3.9 3 5 3 c f', 10),   // dots
  P5: cell('0.5 w 0 4 m 3 4 l S', 8),                                                            // dashed lines
};
export function fillsPdf(names = Object.keys(CELLS), { stroke = true } = {}) {
  const paint = stroke ? 'B' : 'f';
  const boxes = names.map((n, i) => `/Pattern cs /${n} scn ${20 + (i % 3) * 130} ${170 - Math.floor(i / 3) * 140} 100 80 re ${paint}`).join('\n');
  const res = `<< /Pattern << ${names.map((n, i) => `/${n} ${5 + i} 0 R`).join(' ')} >> >>`;
  return page('0 0 0 RG 1 w\n' + boxes, res, names.map((n) => CELLS[n]));
}
/** 4 x 4 picture drawn 60 x 60 pt under: a rectangle clip, a triangle, an L (concave), no clip, and a clip that hides it. */
export function clipsPdf() {
  const img = { dict: '/Type /XObject /Subtype /Image /Width 4 /Height 4 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode', stream: Array.from({ length: 16 }, (_, i) => (i % 2 ? 'cc3300' : '0066cc')).join('') + '>' };
  const draw = (x, y, clip) => `q ${clip} 60 0 0 60 ${x} ${y} cm /Im Do Q`;
  const content = [
    draw(20, 200, '30 210 40 30 re W n'),
    draw(120, 200, '120 200 m 180 200 l 150 260 l h W n'),
    draw(220, 200, '220 200 m 280 200 l 280 220 l 240 220 l 240 260 l 220 260 l h W n'),
    draw(20, 80, ''),
    draw(120, 80, '300 10 20 20 re W n'),
    draw(220, 80, '0 0 400 300 re W n'),   // a clip round the whole page: no clip on the picture
  ].join('\n');
  return page(content, '<< /XObject << /Im 5 0 R >> >>', [img]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'fills.pdf'), fillsPdf());
  fs.writeFileSync(path.join(out, 'diag.pdf'), fillsPdf(['P1']));
  fs.writeFileSync(path.join(out, 'clips.pdf'), clipsPdf());
}
