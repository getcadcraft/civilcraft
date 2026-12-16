/* SPDX-License-Identifier: Apache-2.0 */
// Makes the PDF fixtures of the formats tests by hand (no PDF library): node make-pdfs.mjs. The output files are kept next to this script.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const L = (s) => Buffer.from(s, 'latin1');
const content = `q 1 0 0 rg 20 20 100 60 re f Q
q 0 0 1 RG 3 w [6 3] 0 d 20 100 m 80 160 140 160 180 100 c S Q
q 0.1 0.8 0.2 0.1 k 150 20 m 190 20 l 190 60 l h f* Q
q /G0 gs 0 g 40 120 40 30 re f Q
BT /F1 18 Tf 30 170 Td (Hello PDF) Tj ET
q 10 10 280 190 re W n 0 0 0 RG 1 w 0 0 m 300 200 l S Q
BT /F1 12 Tf 30 150 Td [(Ka) 120 (rning)] TJ ET
q 0.5 g /Sh sh Q
`;
const res = '<< /ExtGState << /G0 << /ca 0.5 >> >> /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> >> /Shading << /Sh << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 1 1] /Function << /FunctionType 2 /Domain [0 1] /N 1 >> >> >> >>';

function build(objs, { trailerExtra = '', noXref = false } = {}) {
  const parts = [L('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n')], offs = [];
  let at = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(at);
    const body = Buffer.isBuffer(o) ? o : L(o);
    const b = Buffer.concat([L(`${i + 1} 0 obj\n`), body, L('\nendobj\n')]);
    parts.push(b); at += b.length;
  });
  if (!noXref) {
    const x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    parts.push(L(x + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R ${trailerExtra} >>\nstartxref\n${at}\n%%EOF\n`));
  } else parts.push(L(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\n`));
  return Buffer.concat(parts);
}
const stream = (dict, data) => Buffer.concat([L(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, L('\nendstream')]);
const page = (c) => ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources ${res} /Contents 4 0 R >>`, c];

fs.writeFileSync(path.join(dir, '10-minimal.pdf'), build(page(stream('', L(content)))));
fs.writeFileSync(path.join(dir, '11-flate.pdf'), build(page(stream('/Filter /FlateDecode', zlib.deflateSync(L(content))))));
fs.writeFileSync(path.join(dir, '12-encrypted.pdf'), build(page(stream('', L(content))), { trailerExtra: '/Encrypt << /Filter /Standard /V 2 /R 3 /O (x) /U (y) /P -4 >>' }));
fs.writeFileSync(path.join(dir, '13-damaged.pdf'), build(page(stream('', L(content))), { noXref: true }));

// a cross-reference stream and an object stream, Flate with the PNG "up" predictor
{
  const objstmObjs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources ${res} /Contents 5 0 R >>`];
  let head = '', body = '';
  objstmObjs.forEach((o, i) => { head += `${i + 1} ${body.length} `; body += o + '\n'; });
  const objstm = zlib.deflateSync(L(head + body));
  const parts = [L('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n')], offs = {};
  let at = parts[0].length;
  const put = (n, b) => { offs[n] = at; const x = Buffer.concat([L(`${n} 0 obj\n`), b, L('\nendobj\n')]); parts.push(x); at += x.length; };
  put(4, stream(`/Type /ObjStm /N 3 /First ${head.length} /Filter /FlateDecode`, objstm));
  put(5, stream('/Filter /FlateDecode', zlib.deflateSync(L(content))));
  // xref stream (obj 6): W [1 2 1]; entries 0..6
  const rows = [];
  const row = (t, a, b) => rows.push(Buffer.from([t, (a >> 8) & 255, a & 255, b]));
  row(0, 0, 255); row(2, 4, 0); row(2, 4, 1); row(2, 4, 2); row(1, offs[4], 0); row(1, offs[5], 0);
  const xrefAt = at; row(1, xrefAt, 0);
  // PNG "up" predictor, 4 columns
  const raw = Buffer.concat(rows), out = [];
  for (let r = 0; r < rows.length; r++) { out.push(Buffer.from([2])); const cur = raw.subarray(r * 4, r * 4 + 4), prev = r ? raw.subarray((r - 1) * 4, r * 4) : Buffer.alloc(4); out.push(Buffer.from(cur.map((v, i) => (v - prev[i]) & 255))); }
  const xs = zlib.deflateSync(Buffer.concat(out));
  parts.push(Buffer.concat([L('6 0 obj\n'), stream('/Type /XRef /Size 7 /W [1 2 1] /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 4 >>', xs), L('\nendobj\n')]));
  parts.push(L(`startxref\n${xrefAt}\n%%EOF\n`));
  fs.writeFileSync(path.join(dir, '14-xrefstream.pdf'), Buffer.concat(parts));
}
// two pages, a form XObject and a JPEG picture (the bytes are a stand-in: the reader hands them on, it does not decode them)
{
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 200 100] /Resources << /XObject << /Fm0 6 0 R /Im0 7 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 8 0 R /Resources << /XObject << /Fm0 6 0 R >> >> >>',
    stream('', L('q 1 0 0 1 10 10 cm /Fm0 Do Q q 64 0 0 32 120 40 cm /Im0 Do Q')),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 50 50]', L('0 0 1 rg 0 0 40 40 re f')),
    stream('/Type /XObject /Subtype /Image /Width 32 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', jpeg),
    stream('', L('/Fm0 Do')),
  ];
  fs.writeFileSync(path.join(dir, '15-pages-form-image.pdf'), build(objs));
}
console.log('fixtures written in ' + dir);
