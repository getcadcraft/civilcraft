#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.376: makes the test PDFs with our own Plot to PDF: main.pdf (picture, dashed pieces, two weights, ten doors), scan.pdf (one picture),
 *  hatch.pdf (a 45 degree line-hatched box, a center line drawn as pieces, a 1000 mm dimension line). Usage: node make-pdfimport-376-pdfs.mjs <outdir> */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
const { registerHooks } = await import('node:module');
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const pdfjs = await import(pathToFileURL(path.join(ROOT, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
(await load('pdfhost.js')).configurePdf({ pdfjs });
const { Doc } = await load('doc.js'), Pl = await load('plot.js'), Ps = await load('plotstyle.js'), Pc = await load('pictures.js');
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const make = async (name, fill) => {
  const d = new Doc(); d.change('t', () => fill(d));
  const pdf = await Pl.toPdf(Pl.displayList(d, Pl.modelSheet(d, { area: Pl.extentsOf(d), paper: 'iso-a4', n: 1 }), { style: Ps.builtinTable('colour') }), { title: 'src' });
  fs.writeFileSync(path.join(out, name), pdf.bytes);
};
const pic = (d, x, y, rot) => {
  const rgb = new Uint8Array(8 * 4 * 3).map((_, i) => (i * 37) & 255);
  Pc.addPicture(d, 'pic.png', Pc.pngFromPixels({ w: 8, h: 4, rgb }));
  d.defineBlock(Pc.pictureBlock('*I1', { file: 'pic.png', x: 0, y: 0, ux: 2, uy: 0, vx: 0, vy: 2, w: 8, h: 4 }));
  d.add({ type: 'insert', block: '*I1', x, y, sx: 1, sy: 1, rot, layer: '0', color: null });
};
await make('main.pdf', (d) => {
  d.add({ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lt: 'DASHED', lw: 0.5 });
  d.add({ type: 'line', x1: 0, y1: 40, x2: 200, y2: 40, lw: 1 });
  for (let i = 0; i < 10; i++) { const x = 10 + i * 18, y = 100; d.add({ type: 'line', x1: x, y1: y, x2: x + 9, y2: y }); d.add({ type: 'arc', cx: x, cy: y, r: 9, a0: 0, a1: Math.PI / 2 }); d.add({ type: 'line', x1: x, y1: y, x2: x, y2: y + 9 }); }
  pic(d, 120, 60, 0.3);
});
{   // a scan: one page that is only a picture (written by hand: Plot to PDF always draws a frame)
  const w = 8, h = 4, raw = Buffer.from(new Uint8Array(w * h * 3).map((_, i) => (i * 37) & 255));
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
    null, null];
  const content = 'q 180 0 0 90 10 5 cm /Im0 Do Q';
  const parts = [Buffer.from('%PDF-1.4\n')], offs = [];
  const put = (n, body) => { offs[n] = parts.reduce((t, x) => t + x.length, 0); parts.push(Buffer.from(n + ' 0 obj\n'), ...body, Buffer.from('\nendobj\n')); };
  for (let n = 1; n <= 3; n++) put(n, [Buffer.from(objs[n - 1])]);
  put(4, [Buffer.from('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream')]);
  put(5, [Buffer.from('<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ' + raw.length + ' >>\nstream\n'), raw, Buffer.from('\nendstream')]);
  const xref = parts.reduce((t, x) => t + x.length, 0);
  parts.push(Buffer.from('xref\n0 6\n0000000000 65535 f \n' + [1, 2, 3, 4, 5].map((n) => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'));
  fs.writeFileSync(path.join(out, 'scan.pdf'), Buffer.concat(parts));
}
await make('hatch.pdf', (d) => {
  d.add({ type: 'poly', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }], closed: true, lw: 0.5 });
  for (let k = -50; k <= 90; k += 10) { const x0 = Math.max(0, k), x1 = Math.min(100, 60 + k); d.add({ type: 'line', x1: x0, y1: x0 - k, x2: x1, y2: x1 - k, lw: 0.13 }); }   // 45 degrees, ends on the box
  // a center line drawn as pieces: long 25, gap 5, short 5, gap 5
  let x = 0; for (let i = 0; i < 4; i++) { d.add({ type: 'line', x1: x, y1: 90, x2: x + 25, y2: 90 }); x += 30; d.add({ type: 'line', x1: x, y1: 90, x2: x + 5, y2: 90 }); x += 10; } d.add({ type: 'line', x1: x, y1: 90, x2: x + 25, y2: 90 });
  d.add({ type: 'line', x1: 0, y1: 120, x2: 1000 / 50, y2: 120, lw: 0.35 });   // 20 units: "1000 mm drawn at 1:50"
});
console.log('made', fs.readdirSync(out).join(' '));
