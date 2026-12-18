#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheet-export.mjs: sheets as vector PDF (io/sheet-pdf.js) and layered DXF (io/sheet-dxf.js): page sizes, a 1:50 length on
 * the page, text with its characters, the eight layers, title block text as text, and the DXF read back by CadCraft's reader.
 *   node tools/modelcraft-test/test-sheet-export.mjs [outdir]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js'), S = await imp('sheet-model.js'), V = await imp('sheet-views.js');
const X = await imp('io/sheet-export.js'), { sheetsPdf } = await imp('io/sheet-pdf.js'), { sheetDxf, dxfText, clipSegment } = await imp('io/sheet-dxf.js');
const { readTtf } = await imp('report/pdf-font.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

ok(X.pickSheets('1, 3-4', 5).join() === '0,2,3' && X.pickSheets('2', 2).join() === '1', 'a list of sheets');
ok(X.pickSheets('', 3) === null && X.pickSheets('4', 3) === null && X.pickSheets('2-1', 3) === null && X.pickSheets('a', 3) === null, 'a bad list of sheets is refused');
ok(clipSegment([0, 0], [10, 0], [2, -1, 3, 2]).join() === '2,0,5,0' && clipSegment([0, 5], [10, 5], [2, -1, 3, 2]) === null, 'clipping');
ok(dxfText('Łódź 5%%') === '\\U+0141\\U+00F3d\\U+017A 5% %', 'DXF text escapes', dxfText('Łódź 5%%'));

// a 4 m wide block seen from the front at 1:50 is 80 mm on the page
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const m = new M.Model();
m.change('build', (d) => {
  const wall = d.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
  const id = d.place(d.root, wall.id, T(0, 0, 0)); d.root.insts.get(id).m = [4, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1];
});
const view = await V.vectorView(m, { std: 'front' }, { style: 'dashed', scale: 50 });
ok(view.body.includes('data-layer="edges"'), 'the line groups keep their kind');
const over = '<line x1="60" y1="150" x2="140" y2="150" stroke="#000" stroke-width="0.18"/>';
const page = (sheet, views, extra) => S.sheetSvg(sheet, views, { words: { project: 'Project', number: 'Sheet' }, values: { project: 'Dom w Łodzi', number: extra }, title: extra });
let sh = S.emptySheets(), r = S.addSheet(sh, { size: 'A3' }); sh = r.sheets; r = S.addSheet(sh, { size: 'ANSI B', orient: 'portrait' }); sh = r.sheets;
const v1 = { id: 'v1', x: 100, y: 100, w: view.w, h: view.h, viewBox: view.viewBox, body: view.body, caption: 'Front  1:50',
  over: '<g data-note="n1" data-kind="chain">' + over + '<text x="100" y="149" font-size="3.5" text-anchor="middle" transform="rotate(0 100 149)">4000</text></g>'
    + '<g data-note="n2" data-kind="note"><line x1="100" y1="100" x2="150" y2="60" stroke="#000" stroke-width="0.25"/><polygon points="100,100 103,98 102,97" fill="#000" stroke="none"/><text x="151" y="60" font-size="3.5">Brick</text></g>' };
const png = { kind: 'image' };
const v2 = { id: 'v2', x: 90, y: 200, w: 60, h: 40, viewBox: [0, 0, 600, 400], body: '<image x="0" y="0" width="600" height="400" preserveAspectRatio="none" href="data:test"/>', caption: 'Shaded  not to scale' };
const items = [X.sheetItems(page(sh.list[0], [v1], 'S-01')), X.sheetItems(page(sh.list[1], [v2], 'S-02'))];
ok(items[0].w === 420 && items[0].h === 297 && items[1].w === 279.4 && items[1].h === 431.8, 'page sizes', items.map((p) => p.w + 'x' + p.h).join());
const xs = items[0].items.filter((i) => i.kind === 'path' && (i.layer === 'CREASE' || i.layer === 'OUTLINE')).flatMap((i) => i.cmds).filter((c) => c.length === 3).map((c) => c[1]);
ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 80) < 0.01, '4 m at 1:50 is 80 mm on the page', Math.max(...xs) - Math.min(...xs));
const layers = new Set(items[0].items.map((i) => i.layer));
for (const l of ['CREASE', 'DIMENSIONS', 'TEXT', 'TITLEBLOCK']) ok(layers.has(l), 'items on ' + l, [...layers].join());

const font = readTtf(fs.readFileSync(path.join(ROOT, 'public_html/assets/vendor/liberation-sans/2.1.5/LiberationSans-Regular.ttf')));
const pdf = await sheetsPdf(items, { font, title: 'House', image: async () => ({ w: 2, h: 1, rgb: new Uint8Array([255, 0, 0, 0, 0, 255]) }), deflate: async (b) => new Uint8Array(zlib.deflateSync(b)) });
const text = Buffer.from(pdf.bytes).toString('latin1');
ok(text.startsWith('%PDF-1.5') && text.trimEnd().endsWith('%%EOF') && /\/Count 2 /.test(text), 'a PDF of two pages');
ok(text.includes('/MediaBox [0 0 1190.551 841.89]') && text.includes('/MediaBox [0 0 792 1224]'), 'MediaBox of A3 and Tabloid');
ok(text.includes('/FontFile2') && text.includes('/ToUnicode') && text.includes('/Subtype /Image') && pdf.missing === 0, 'font embedded, ToUnicode, the picture, no missing glyph');
const xref = Number(/startxref\n(\d+)/.exec(text)[1]);
ok(text.slice(xref, xref + 4) === 'xref', 'the cross-reference offset');
const offs = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].map((q) => Number(q[1]));
ok(offs.every((o, i) => text.startsWith((i + 1) + ' 0 obj', o)), 'every object is where the table says');

const dxf = sheetDxf(items[0]);
const lines = dxf.split('\r\n'), pairs = [];
for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1]]);
ok(X.LAYERS.length === 8 && X.LAYERS.every((l) => dxf.includes('\r\nLAYER\r\n2\r\n' + l + '\r\n')), 'the eight layers');
ok(dxf.includes('\r\n1\r\nDom w \\U+0141odzi\r\n'), 'title block text as text');
const CAD = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const D = await import(pathToFileURL(path.join(CAD, 'dxf.js')).href);
const read = D.parseDxf || D.readDxf || D.importDxf;
if (read) {
  const doc = await read(dxf);
  const ents = doc.entities || doc.doc?.entities || [];
  const list = Array.isArray(ents) ? ents : [...ents.values()];
  const t = list.find((e) => /Dom w Łodzi/.test(e.s || ''));
  ok(t && t.layer === 'TITLEBLOCK', 'CadCraft reads the title text as text', JSON.stringify([...new Set(list.map((e) => e.type))]) + JSON.stringify(list.filter((e) => e.type === 'text').slice(0, 3)));
} else ok(false, 'no reader', Object.keys(D).join());
// a cut wall with hidden edges dashed: cut, fill and hidden lines reach their own layers
m.change('cut', (d) => { d.addSection([0, 0, 1.5], [0, 0, 1], 'A'); d.sectionView.cuts = true; });
const plan = await V.vectorView(m, { std: 'top' }, { style: 'dashed', scale: 50, hatch: () => ({ kind: 'diagonal', color: '#000000', scale: 1 }) });
const cut = X.sheetItems(page(sh.list[0], [{ ...v1, w: plan.w, h: plan.h, viewBox: plan.viewBox, body: plan.body, over: '' }], 'S-01'));
const cutDxf = sheetDxf(cut), onLayer = (l) => (cutDxf.match(new RegExp('\\r\\n(LINE|SOLID)\\r\\n8\\r\\n' + l + '\\r\\n', 'g')) || []).length;
ok(onLayer('CUT') >= 4 && onLayer('FILL') >= 1, 'a cut view: cut lines and fill on their layers', 'CUT ' + onLayer('CUT') + ' FILL ' + onLayer('FILL'));
if (process.argv[2]) { fs.writeFileSync(path.join(process.argv[2], 'sheets.pdf'), pdf.bytes); fs.writeFileSync(path.join(process.argv[2], 'sheet1.dxf'), dxf); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
