#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-template.mjs — 0.15 MW.663: drawing templates (drawing-template.js) and the own border (drawing-border.js):
 * the record, applying it, the file, an SVG, DXF or DWG read as a border (scale, shape, fields), the composed sheet and its exports, and
 * the file version of a part and an assembly that keep a border.
 *   node tools/partcraft-test/test-drawing-template.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);

const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await pc('part.js'), T = await pc('drawing-template.js'), B = await pc('drawing-border.js'), D = await pc('drawing.js'), A = await pc('assembly.js');
const { sheetSvg } = await pc('drawing-svg.js');
const { sheetDxf } = await pc('drawing-dxf.js');
const { sheetDwgModel } = await pc('drawing-dwg.js');
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ---- the record
const drawing = { section: { of: 'front' }, detail: null, notes: [], lineGroup: 0.5, projection: 'first', title: { company: 'Acme Works', title: 'Bracket', number: 'N-1', drawnBy: 'RK' } };
const tpl = T.fromDrawing(drawing, '  Office A3  ');
ok(tpl.name === 'Office A3' && tpl.sheet === 'a3' && tpl.portrait === false && tpl.settings.lineGroup === 0.5 && tpl.settings.projection === 'first' && !tpl.border, 'the record: ' + JSON.stringify(tpl));
ok(tpl.title.company === 'Acme Works' && tpl.title.drawnBy === 'RK' && !('title' in tpl.title) && !('number' in tpl.title), 'only the title cells that are the same from part to part');
ok(T.readTemplate({ name: '', settings: {} }) === null && T.readTemplate({ name: 'x', settings: { lineGroup: 3 } }) === null && T.readTemplate({ name: 'x', sheet: 'a9' }) === null && T.readTemplate(null) === null, 'bad records are refused');
const target = { section: null, detail: null, notes: [], standard: 'asme', sheet: 'a4', portrait: true, border: { w: 1 }, title: { number: 'N-7', company: 'Old' } };
T.applyTemplate(target, tpl);
ok(!target.standard && !target.sheet && !target.portrait && !target.border && target.lineGroup === 0.5 && target.title.company === 'Acme Works' && target.title.number === 'N-7', 'apply replaces settings and fills the cells: ' + JSON.stringify(target));
const again = { section: { of: 'front' }, detail: null, notes: [], sheets: [{ id: 's2' }], dims: [{}], title: { number: 'N-7' }, revisions: [{ rev: 'A' }] };
ok(T.hasWork(again) && !T.hasWork({ section: null, detail: null, notes: [] }), 'hasWork');
T.newFromTemplate(again, tpl);
ok(!again.section && !again.sheets && !again.dims && again.title.number === 'N-7' && again.revisions.length === 1 && again.lineGroup === 0.5, 'starting again keeps title block and revisions only');
const text = T.toFileText([tpl]);
ok(JSON.stringify(T.readFileText(text)) === JSON.stringify([tpl]), 'file round trip');
for (const bad of ['nope', '{"kind":"other"}', text.replace('"version": 1', '"version": 9'), '{"app":"PartCraft","kind":"drawing-templates","version":1,"templates":[]}']) {
  let threw = false; try { T.readFileText(bad); } catch { threw = true; }
  ok(threw, 'refused file: ' + bad.slice(0, 30));
}

// ---- an SVG as a border: an A3 page in another unit (viewBox 4200 × 2970), so the scale is the viewBox's
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4200 2970" width="420mm" height="297mm">
 <rect x="100" y="100" width="4000" height="2770" fill="none" stroke="#000" stroke-width="7"/>
 <line x1="2400" y1="2400" x2="4100" y2="2400" stroke="#000" stroke-width="1"/>
 <polyline points="2400,2870 2400,2400" fill="none" stroke="#000"/>
 <text x="2450" y="2500" font-size="50">{title}</text>
 <text x="2450" y="2600" font-size="40" font-family="Comic Sans MS">{date} / {company} / {nope}</text>
 <image x="0" y="0" width="100" height="100" href="data:image/png;base64,AAAA"/>
</svg>`;
const r = T.borderFromSvg(svg, 420, 297, 'office.svg');
const xs = r.border.lines.flatMap((g) => [g[0], g[2]]), ys = r.border.lines.flatMap((g) => [g[1], g[3]]);
ok(near(Math.min(...xs), 10) && near(Math.max(...xs), 410) && near(Math.min(...ys), 10) && near(Math.max(...ys), 287), 'the viewBox is stretched to the sheet, y up: ' + [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
ok(r.border.lines.length === 6 && r.border.lines.filter((g) => g[4]).length === 4, 'rect, line, polyline; the wide stroke takes the border pen');
const tq = r.border.texts[0];
ok(tq.text === '{title}' && near(tq.x, 245) && near(tq.y, 47) && near(tq.size, 5), 'text place and size: ' + JSON.stringify(tq));
ok(r.left.pictures === 1 && r.left.fonts.length === 1, 'picture and font reported: ' + JSON.stringify(r.left));
// a smaller drawing inside the page keeps its place (not moved to the corner)
const inner = T.borderFromSvg('<svg viewBox="0 0 420 297" width="420mm" height="297mm"><line x1="100" y1="50" x2="200" y2="50" stroke="black"/></svg>', 420, 297);
ok(near(inner.border.lines[0][0], 100) && near(inner.border.lines[0][1], 247), 'a line keeps its place on the page: ' + inner.border.lines[0]);
const onA2 = T.borderFromSvg(svg, 594, 420);
ok(near(Math.max(...onA2.border.lines.flatMap((g) => [g[0], g[2]])), 410 * 594 / 420), 'the same shape scales to A2');
const throws = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
ok(/2 %/.test(throws(() => T.borderFromSvg(svg, 279.4, 215.9))), 'another shape is refused');
ok(/page size/.test(throws(() => T.borderFromSvg('<svg><line x1="0" y1="0" x2="9" y2="9"/></svg>', 420, 297))), 'no page size is refused');
ok(throws(() => T.borderFromSvg('hello', 420, 297)) !== '', 'not an SVG is refused');
ok(B.fillFields('{title} {nope} {date}', { title: 'A', date: 'B' }) === 'A {nope} B', 'fields');
ok(B.readBorder({ w: 420, h: 297, lines: [[0, 0, NaN, 1]], texts: [] }) === null && B.readBorder({ w: 420, h: 297, lines: [], texts: [] }) === null, 'bad border data');

// ---- MW.749: a border from a DXF and a DWG drawing
const F = await import('./border-cad-files.mjs');
const { readDxfModel } = await pc('dxfread/dxf-model.js'), { readDwg } = await pc('dwg/read.js');
for (const [kind, model] of [['DXF', readDxfModel(F.a3Border())], ['DWG', readDwg(await F.a3Dwg())]]) {
  const c = T.borderFromModel(model, 420, 297, 'a3');
  const cx = c.border.lines.flatMap((g) => [g[0], g[2]]), cy = c.border.lines.flatMap((g) => [g[1], g[3]]);
  ok(c.scale === 1 && !c.centred && !c.unitless, kind + ' at real size where it was drawn: ' + [c.scale, c.centred, c.unitless]);
  ok(near(Math.min(...cx), 10) && near(Math.max(...cx), 410) && near(Math.min(...cy), 10) && near(Math.max(...cy), 287), kind + ' extents: ' + [Math.min(...cx), Math.max(...cx), Math.min(...cy), Math.max(...cy)]);
  const w = c.border.texts.map((q) => q.text);
  ok(w.includes('DRAWING TITLE') && w.includes('{title}') && w.includes('{company}') && w.includes('SHEET OF WORKS') && w.includes('ACME WORKS') && w.includes('GENERAL NOTES') && w.length === 6, kind + ' words: ' + w.join('|'));
  const t1 = c.border.texts.find((q) => q.text === 'DRAWING TITLE');
  ok(near(t1.x, 233) && near(t1.y, 40) && Math.abs(t1.size - 3.5 / 0.718) < 1e-5, kind + ' block text place and size: ' + JSON.stringify(t1));
  ok(c.border.lines.filter((g) => g[4]).length === 4, kind + ' the wide polyline takes the border pen: ' + c.border.lines.filter((g) => g[4]).length);
  const circle = c.border.lines.filter((g) => Math.abs(Math.hypot(g[0] - 60, g[1] - 30) - 8) < 1e-5);
  ok(circle.length >= 16, kind + ' the circle is drawn within its radius: ' + circle.length);
  ok(!c.left.hatch && Object.keys(c.left.other).length === 0, kind + ' nothing left out: ' + JSON.stringify(c.left));
}
ok(T.borderFromModel(readDxfModel(F.a3Border({ hatch: true })), 420, 297).left.hatch === 1, 'the hatch is counted');
// a title block kept in a layout (paper space) is read from it, not from the model's geometry
const inPaper = (e) => e.replace('0\nLINE\n', '0\nLINE\n67\n1\n');
const psText = F.dxfOf(F.line(0, 0, 5000, 5000) + [F.line(10, 10, 410, 10), F.line(410, 10, 410, 287), F.line(410, 287, 10, 287), F.line(10, 287, 10, 10)].map(inPaper).join(''));
for (const [kind, model] of [['DXF', readDxfModel(psText)], ['DWG', readDwg((await pc('dwg/write.js')).writeDwg(readDxfModel(psText), { version: 'AC1018' }).bytes)]]) {
  const ps = T.borderFromModel(model, 420, 297);
  ok(ps.layout && ps.scale === 1 && ps.border.lines.length === 4, kind + ' paper space: ' + JSON.stringify([ps.layout, ps.scale, ps.border.lines.length]));
}
const mt = T.borderFromModel(readDxfModel(F.dxfOf(['{title}', '\\{date\\}', '{\\fArial;Bold}'].map((v, i) => '0\nMTEXT\n8\n0\n10\n20\n20\n' + (30 + 10 * i) + '\n40\n4\n1\n' + v + '\n').join(''))), 420, 297).border.texts.map((q) => q.text);
ok(mt.join('|') === '{title}|{date}|Bold', 'fields in multiline text keep their braces: ' + mt.join('|'));
const small = T.borderFromModel(readDxfModel(F.a3Border()), 297, 210);
ok(Math.abs(small.scale - 190 / 277) < 1e-12 && small.centred, 'an A3 border on A4 is scaled and says so: ' + small.scale);
ok(Math.abs(Math.max(...small.border.lines.flatMap((g) => [g[1], g[3]])) - 200) < 1e-5, 'with a 10 mm margin');
const inch = T.borderFromModel(readDxfModel(F.dxfOf(F.line(0.5, 0.5, 16, 0.5) + F.line(16, 0.5, 16, 11), { units: 1 })), 431.8, 279.4);
ok(inch.scale === 1 && near(inch.border.lines[0][0], 12.7) && near(inch.border.lines[0][2], 406.4), 'inches become millimeters: ' + inch.border.lines[0]);
const plan = T.borderFromModel(readDxfModel(F.dxfOf(F.line(0, 0, 20000, 0) + F.line(0, 0, 0, 13850), { units: 0 })), 420, 297);
ok(plan.unitless && Math.abs(plan.scale - 0.02) < 1e-12, 'a 1:50 frame is fitted at 1:50: ' + plan.scale);
ok(/6000/.test(throws(() => T.borderFromModel(readDxfModel(F.tooBig()), 420, 297))), 'too many lines are refused');
ok(/200 text/.test(throws(() => T.borderFromModel(readDxfModel(F.dxfOf(Array.from({ length: 201 }, (_, i) => F.text(10, 10 + i, 2, 'x')).join(''))), 420, 297))), 'too many words are refused');
ok(/No lines or text/.test(throws(() => T.borderFromModel(readDxfModel(F.dxfOf('')), 420, 297))), 'an empty drawing is refused');

// ---- the sheet and the files
const data = { views: Object.fromEntries(['front', 'top', 'right', 'iso'].map((k) => [k, { visible: [[0, 0, 50, 0], [0, 0, 0, 30]], hidden: [], box: { u0: 0, v0: 0, u1: 50, v1: 30 } }])) };
const compose = (extra) => D.composeSheet(data, { name: 'Bracket', date: new Date('2026-12-13T10:00:00Z'), drawing: { section: null, detail: null, notes: [], title: { company: 'Acme Works', tolerance: '0.1' }, ...extra } });
const own = compose({ border: r.border }), std = compose({});
const words = own.texts.map((q) => q.text);
ok(own.ownBorder === 'drawn' && words.includes('Bracket') && words.includes('2026-12-13 / Acme Works / {nope}'), 'fields filled on the sheet: ' + words);
ok(!words.includes(I18N.t('drawing.tb.company')) && std.texts.some((q) => q.text === I18N.t('drawing.tb.company')) && !std.ownBorder, 'the built-in title block makes way');
ok(words.some((w) => /PartCraft/.test(w)) && words.some((w) => /0\.1/.test(w)), 'the "drawn with" notice and a tolerance the border does not ask for stay');
const heavy = own.strokes.find((s) => s.width === 0.7).segs;
ok(heavy.length === 4, 'the border pen holds the wide lines only: ' + heavy.length);
const off = compose({ border: r.border, sheet: 'ansi-b' });
ok(off.ownBorder === 'shape' && off.texts.some((q) => q.text === I18N.t('drawing.tb.company')), 'a sheet of another shape keeps the built-in block and says so');
const pdf = (await D.toPdf(own)).bytes;
let pdfText = Buffer.from(pdf).toString('latin1');
if (/FlateDecode/.test(pdfText)) { const { inflateSync } = await import('node:zlib'); const i = pdfText.indexOf('stream\n') + 7, j = pdfText.indexOf('\nendstream'); pdfText = inflateSync(Buffer.from(pdf).subarray(i, j)).toString('latin1'); }
ok(pdfText.includes('(Bracket)') && pdfText.includes('2026-12-13 / Acme Works'), 'PDF has the filled words');
ok(sheetSvg(own).includes('>Bracket</text>'), 'SVG has them');
ok(sheetDxf(own).includes('2026-12-13 / Acme Works'), 'DXF has them');
ok(sheetDwgModel(own).blocks[0].entities.some((e) => e.type === 'TEXT' && e.value === 'Bracket'), 'the DWG model has them');

// ---- the files
const part = P.newPart('X'); part.drawing = P.readDrawing({ section: null, detail: null, notes: [], border: r.border });
ok(part.drawing.border.lines.length === 6 && P.fileVersion(part) === 67, 'a part keeps the border and says version 67: ' + P.fileVersion(part));
ok(P.readPart(JSON.parse(P.toJSON(part))).drawing.border.texts.length === 2, 'saved and read');
const bare = P.newPart('Y'); bare.drawing = P.readDrawing({ section: null, detail: null, notes: [] });
ok(P.fileVersion(bare) < 67, 'no border, no new version');
ok(A.fileVersion({ drawing: part.drawing, instances: [], joints: [], parts: {} }) === 20, 'an assembly drawing with a border says version 20');
let threw = false; try { P.readDrawing({ notes: [], border: { w: 420 } }); } catch { threw = true; }
ok(threw, 'a damaged border refuses the file');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
