#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.957: small PDFs written by hand (no other program's file): an ellipse, a spline, a slot and a rounded rectangle; color
 *  gradients (pattern and `sh`); tiling patterns of dots, curves, dashes and a picture.
 *  Usage: node make-pdfimport-957-pdfs.mjs <outdir>  → curves.pdf, fills957.pdf; test-pdfimport-plus.mjs imports the builders. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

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
const page = (content, resources = '<< >>', extra = []) => pdfOf([
  '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 4 0 R /Resources ${resources} >>`,
  { dict: '', stream: content }, ...extra]);

const K = 4 * (Math.SQRT2 - 1) / 3;
const f = (v) => +v.toFixed(5);
/** An ellipse (center, semi-axes, turn in degrees) as four cubics; `quarters` of them, from the end of the major axis. */
export function ellipsePath(cx, cy, a, b, deg, quarters = 4) {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  const P = (x, y) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
  const q = [[[a, b * K], [a * K, b], [0, b]], [[-a * K, b], [-a, b * K], [-a, 0]], [[-a, -b * K], [-a * K, -b], [0, -b]], [[a * K, -b], [a, -b * K], [a, 0]]];
  return `${P(a, 0)} m ` + q.slice(0, quarters).map((k) => k.map((p) => P(...p)).join(' ') + ' c').join(' ') + (quarters === 4 ? ' h' : '');
}
/** A stadium (slot): two straight sides and two half circles, each half circle two cubics. */
function slot(x, y, len, r) {
  const k = K * r;
  return `${x} ${y - r} m ${x + len} ${y - r} l ${x + len + k} ${y - r} ${x + len + r} ${y - k} ${x + len + r} ${y} c ${x + len + r} ${y + k} ${x + len + k} ${y + r} ${x + len} ${y + r} c `
    + `${x} ${y + r} l ${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y} c ${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r} c h`;
}
function roundRect(x, y, w, h, r) {
  const k = K * r;
  return `${x + r} ${y} m ${x + w - r} ${y} l ${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r} c ${x + w} ${y + h - r} l ${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h} c `
    + `${x + r} ${y + h} l ${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r} c ${x} ${y + r} l ${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y} c h`;
}
export const SPLINE_PATH = '30 60 m 60 120 100 120 120 80 c 140 40 170 30 200 70 c 215 90 240 95 260 60 c';
export function curvesPdf() {
  return page(['0 0 0 RG 1 w', ellipsePath(100, 220, 70, 35, 20) + ' S', SPLINE_PATH + ' S', slot(230, 230, 80, 25) + ' S', roundRect(280, 40, 100, 120, 15) + ' S',
    ellipsePath(100, 150, 50, 20, 0, 2) + ' S'].join('\n'));
}

const ramp = (c0, c1) => `<< /FunctionType 2 /Domain [0 1] /C0 [${c0}] /C1 [${c1}] /N 1 >>`;
const axial = (coords, fn) => `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [${coords}] /Function ${fn} /Extend [true true] >>`;
const tile = (content, size, res = '<< >>') => ({ dict: `/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 ${size} ${size}] /XStep ${size} /YStep ${size} /Resources ${res}`, stream: content });
const DOT = '0 0 0 rg 5 3 m 6.1 3 7 3.9 7 5 c 7 6.1 6.1 7 5 7 c 3.9 7 3 6.1 3 5 c 3 3.9 3.9 3 5 3 c f';
/** A gradient rectangle (pattern), one painted with `sh` under a clip, a radial circle, a three-color one, and cells of dots, curves, a picture. */
export function fillsPdf957() {
  const objs = [
    `<< /Type /Pattern /PatternType 2 /Shading ${axial('20 0 120 0', ramp('1 0 0', '0 0 1'))} >>`,                       // 5  G1: red → blue, left to right
    axial('150 200 150 280', ramp('0 1 0', '1 1 0')),                                                                    // 6  Sh1: green → yellow, upward
    `<< /ShadingType 3 /ColorSpace /DeviceRGB /Coords [330 240 0 330 240 45] /Function ${ramp('1 1 1', '0 0.5 0')} /Extend [true true] >>`,   // 7  Sh2
    axial('20 0 120 0', '<< /FunctionType 3 /Domain [0 1] /Functions [' + ramp('1 0 0', '0 1 0') + ramp('0 1 0', '0 0 1') + '] /Bounds [0.5] /Encode [0 1 0 1] >>'),   // 8  Sh3
    tile(DOT, 10),                                                                                                       // 9  dots
    tile('0.5 w 0 4 m 2 8 6 8 8 4 c S', 8),                                                                              // 10 curves
    tile('q 3 0 0 3 3 3 cm /Im Do Q', 10, '<< /XObject << /Im 12 0 R >> >>'),                                            // 11 a picture
    { dict: '/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode', stream: '00000000>' },
  ];
  const res = '<< /Pattern << /G1 5 0 R /Dots 9 0 R /Curves 10 0 R /Pic 11 0 R >> /Shading << /Sh1 6 0 R /Sh2 7 0 R /Sh3 8 0 R >> >>';
  const content = ['0 0 0 RG 1 w',
    '/Pattern cs /G1 scn 20 200 100 80 re f',
    'q 150 200 100 80 re W n /Sh1 sh Q',
    'q ' + ellipsePath(330, 240, 45, 45, 0) + ' W n /Sh2 sh Q',
    'q 20 110 100 60 re W n /Sh3 sh Q',
    '/Pattern cs /Dots scn 150 100 100 70 re B',
    '/Pattern cs /Curves scn 280 100 100 70 re B',
    '/Pattern cs /Pic scn 150 20 100 60 re B',
  ].join('\n');
  return page(content, res, objs);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'curves.pdf'), curvesPdf());
  fs.writeFileSync(path.join(out, 'fills957.pdf'), fillsPdf957());
}
