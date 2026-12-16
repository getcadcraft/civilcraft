#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-sheets.mjs — 0.15 MW.654: the sheet sizes (drawing-papers.js), the PNG pixel size and resolution
 * (drawing-png.js), the dimension text height, the view label height (MW.724) and the model line colors on a composed sheet, in the PDF, SVG, DXF and DWG,
 * and reading them from a file.
 *   node tools/partcraft-test/test-drawing-sheets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);

const K = await pc('kernel.js'), P = await pc('part.js'), S = await pc('sketch.js'), D = await pc('drawing.js'), DD = await pc('drawing-dims.js');
const PP = await pc('drawing-papers.js'), PNG = await pc('drawing-png.js'), MDL = await pc('drawing-model.js'), C = await pc('drawing-color.js');
const { sheetSvg } = await pc('drawing-svg.js');
const { sheetDxf } = await pc('drawing-dxf.js');
const { sheetDwg, sheetDwgModel } = await pc('drawing-dwg.js');
const { solveSketch } = await pc('solver.js');
const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

// ---- the size table
for (const [k, w, h] of [['a4x3', 630, 297], ['a4x4', 841, 297], ['a4x5', 1051, 297], ['a3x3', 891, 420], ['a3x4', 1189, 420], ['a3', 420, 297], ['ansi-b', 431.8, 279.4]]) {
  ok(PP.paperOf(k).join() === w + ',' + h && P.SHEET_KEYS.includes(k), k + ' is ' + w + ' × ' + h);
}
ok(PP.sheetLabel('a4x3') === 'A4×3 (630 × 297 mm)' && PP.paperName('ansi-d') === 'ANSI D' && PP.sheetLabel('a3') === 'A3 (420 × 297 mm)', 'labels');
ok(PP.customKey(500, 250) === 'custom:500x250' && PP.paperOf('custom:500x250').join() === '500,250' && PP.paperOf('custom:500x250', true).join() === '500,250', 'a custom size is as typed, whatever the orientation');
ok(PP.customKey(8.5 * 25.4 * 2, 11 * 25.4) === 'custom:431.8x279.4', 'inches become millimeters');
ok(PP.customKey(149, 300) === null && PP.customKey(300, 5001) === null && PP.customKey(NaN, 300) === null && !PP.isPaperKey('custom:10x10') && !PP.isPaperKey('toString') && !PP.isPaperKey('custom:500x250junk'), 'out of range and nonsense are refused');
ok(PP.sheetLabel('custom:500x250') === '500 × 250 mm', 'custom label');

// ---- PNG
const sz = (k, dpi) => { const [w, h] = PP.paperOf(k); return PNG.pngSize(w, h, dpi); };
ok(JSON.stringify(sz('a3', 150)) === '{"w":2480,"h":1754,"dpi":150,"capped":false}', 'A3 at 150 DPI is 2480 × 1754: ' + JSON.stringify(sz('a3', 150)));
ok(sz('a4', 96).w === 1123 && sz('a4', 300).w === 3508 && sz('a4', 300).h === 2480, 'A4 at 96 and 300 DPI');
const big = sz('a0', 300);
ok(big.capped && big.dpi < 300 && big.w * big.h <= PNG.PNG_MAX_PIXELS && big.w <= PNG.PNG_MAX_SIDE, 'A0 at 300 DPI is lowered to fit: ' + JSON.stringify(big));
const long = PNG.pngSize(5000, 150, 300);
ok(long.capped && long.w <= PNG.PNG_MAX_SIDE, 'a very long sheet is lowered by its side: ' + JSON.stringify(long));
const fake = new Uint8Array(33 + 12); fake.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]); fake.set([0, 0, 0, 0, 73, 69, 78, 68], 33);
const res = PNG.withResolution(fake, 150), view = new DataView(res.buffer);
ok(res.length === fake.length + 21 && String.fromCharCode(...res.subarray(37, 41)) === 'pHYs' && view.getUint32(41) === 5906 && res[49] === 1, 'the resolution is written as 5906 pixels per metre');

// ---- a part: a section, two dimensions, a hidden hole
const part = P.newPart('Plate'), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [120, 80]);
S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]); solveSketch(sk);
const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
const hs = S.newSketch(); S.addPoint(hs, 30, 30);
const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hs });
P.addFeature(part, 'hole', { sketch: s2.id, d: 10, through: true });
const regen = K.regenerate(part, M);
const drawing = P.readDrawing({ section: { of: 'front' }, detail: null, notes: [] });
const data = D.meshViews(regen.mesh, { M, section: { of: 'front' }, drawing });
const model = DD.dimModel(part, regen, D.partHoles(part, regen));
const compose = (extra) => D.composeSheet(data, { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: { ...drawing, ...extra }, model, holes: D.partHoles(part, regen) });

for (const k of ['a4x3', 'custom:500x250']) {
  const q = compose({ sheet: k }), [w, h] = PP.paperOf(k);
  const border = q.strokes.find((s) => s.width === 0.7).segs;
  ok(q.w === w && q.h === h && Math.max(...border.map((g) => g[0])) === w - 10 && Math.min(...border.map((g) => g[1])) === 10, k + ': the sheet and its border');
  const tb = q.titleCells[I18N.t('drawing.tb.title')];
  ok(tb && Math.abs(tb.x - (w - 10 - 180)) < 1e-9 && q.texts.some((x) => x.text === PP.paperName(k)), k + ': the title block is bottom right and names the size');
}

// ---- text height
const sizes = (q) => q.texts.filter((x) => /^(120|80|20)$/.test(x.text)).map((x) => x.size);
const plain = compose({});
ok(sizes(plain).length >= 3 && sizes(plain).every((v) => v === 3.5), 'as before the overall figures are 3.5 mm: ' + sizes(plain));
const five = compose({ textHeight: 5 });
ok(sizes(five).every((v) => v === 5), 'text height 5: every overall figure is 5 mm: ' + sizes(five));
const arrowLen = (q) => Math.max(...q.fills.map((f) => Math.max(...f.pts.map((p) => Math.hypot(p[0] - f.pts[0][0], p[1] - f.pts[0][1])))));
ok(Math.abs(arrowLen(five) / arrowLen(plain) - 5 / 3.5) < 1e-9 || arrowLen(five) > arrowLen(plain), 'arrowheads grow with it');
const map = { toSheet: (u, v) => [u, v], s: 1 };
const lin = { shape: 'linear', a: [0, 0], b: [50, 0], value: 50, kind: 'h' }, m = { type: 'h', off: [0, 10] };
const d35 = DD.drawDim(m, lin, map), d7 = DD.drawDim(m, lin, map, 7);
ok(d35.texts[0].size === 3.5 && d7.texts[0].size === 7 && Math.abs(d7.fills[0].pts[1][0] - d7.fills[0].pts[0][0]) === 6 && d7.segs[0][1] === 2, 'one dimension at 7 mm: figure, arrow and gap double');
const read = (d) => { const o = {}; MDL.readViewSet(d, o); return o; };
const dim = { id: 'm1', view: 'front', type: 'h', refs: [{ k: 'uv', uv: [0, 0] }, { k: 'uv', uv: [120, 0] }], off: [0, -10], th: 3.5 };
const rd = read({ textHeight: 5, dims: [dim] });
ok(rd.textHeight === 5 && rd.dims?.[0].th === 3.5, 'the height and a dimension’s own are read');
ok(!('textHeight' in read({ textHeight: 100 })) && !('textHeight' in read({})), 'a height out of range is dropped');
const both = compose({ textHeight: 5, dims: rd.dims });
ok(both.dims.length === 1 && both.texts.some((x) => x.text === '120' && x.size === 3.5) && both.texts.some((x) => x.text === '120' && x.size === 5), 'the dimension at 3.5 keeps its own beside the 5 mm ones');

// ---- view label height (MW.724)
ok(read({ labelHeight: 7 }).labelHeight === 7 && read({ labelHeight: 2.5 }).labelHeight === 2.5 && read({ labelHeight: 10 }).labelHeight === 10, 'label height: read, limits included');
ok([2.4, 10.1, 3.5, NaN, '7', null].every((v) => !('labelHeight' in read({ labelHeight: v }))), 'label height: out of range, not a number and 3.5 are not kept');
const withDetail = (extra) => compose({ detail: { of: 'front', at: [(data.views.front.box.u0 + data.views.front.box.u1) / 2, (data.views.front.box.v0 + data.views.front.box.v1) / 2], r: 12, scale: 2 }, ...extra });
const names = (q) => q.texts.filter((x) => /^(Front|Section A-A|Detail B|A|B)\b/.test(x.text));
const l35 = withDetail({}), l7 = withDetail({ labelHeight: 7 });
for (const re of [/^Front/, /^Section A-A/, /^Detail B/, /^A$/, /^B$/]) {
  const a = l35.texts.filter((x) => re.test(x.text)), b = l7.texts.filter((x) => re.test(x.text));
  ok(a.length && a.length === b.length && a.every((x) => x.size === 3.5) && b.every((x) => x.size === 7), 'label height 7: ' + re + ' is twice as tall (' + names(l35).map((x) => x.text) + ')');
}
ok(JSON.stringify(sizes(l7)) === JSON.stringify(sizes(l35)), 'label height leaves the dimension figures');
ok(withDetail({ textHeight: 5 }).texts.filter((x) => /^Section A-A/.test(x.text)).every((x) => x.size === 3.5), 'the dimension text height does not set the names');
const lab = (q, k) => q.viewLabels.find((v) => v.id === 'vl:' + k), word = (q, re) => q.texts.find((x) => re.test(x.text));
const b35 = lab(l35, 'section').box, b7 = lab(l7, 'section').box, w35 = word(l35, /^Section A-A/), w7 = word(l7, /^Section A-A/);
ok(Math.abs((b7[2] - b7[0]) - 2 * (b35[2] - b35[0])) < 1e-6 && Math.abs(b7[1] - (w7.y - 1.6)) < 1e-9 && Math.abs(b7[3] - (w7.y + 7)) < 1e-9, 'the pick box is scaled with the text');
ok(Math.abs(w7.y - (w35.y - 3.5)) < 1e-9 && w7.y + 7 * 0.75 < l7.maps.section.y && lab(l7, 'section').rest?.[1] === -3.5 && !lab(l35, 'section').rest, 'a taller name stands lower, clear of its view');
const hand = { layout: { section: { labelOffset: [20, -5] } } };
ok(Math.abs(word(withDetail(hand), /^Section A-A/).y - word(withDetail({ ...hand, labelHeight: 7 }), /^Section A-A/).y) < 1e-9, 'a name put by hand keeps its place when the height changes');
ok(sheetSvg(l7).includes('font-size="7"') || /font-size[:=]"?7\b/.test(sheetSvg(l7)), 'SVG has the 7 mm text');

// a name steps below a dimension put under its view (ORS4.11), at 7 mm too, and its pick box goes with it
for (const off of [-24, -28]) {
  const q = compose({ labelHeight: 7, dims: [{ ...dim, off: [0, off] }] });
  const d = q.dims[0], v = lab(q, 'front'), w = word(q, /^Front/);
  ok(d?.box && !(d.box[0] < v.box[2] && d.box[2] > v.box[0] && d.box[1] < w.y + 0.75 * 7 && d.box[3] > w.y), 'dimension ' + off + ' under the view: the 7 mm name is clear of it (' + [w.y, d?.box] + ')');
  ok(Math.abs(v.box[1] - (w.y - 1.6)) < 1e-9 && Math.abs((v.rest?.[1] ?? 0) - (w.y - (q.maps.front.y - 24))) < 1e-9, 'dimension ' + off + ': the pick box and the drag start are where the name is');
}

// the letter at an auxiliary view's arrow, and the view's name
{
  const b = data.views.front.box;
  const auxDrawing = P.readDrawing({ section: null, detail: null, notes: [], views: [{ id: 'v1', type: 'aux', of: 'front', letter: 'C', edge: [[b.u0, b.v0], [b.u1, b.v1]] }] });
  const auxData = D.meshViews(regen.mesh, { M, drawing: auxDrawing });
  const at = (h) => D.composeSheet(auxData, { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: { ...auxDrawing, ...(h && { labelHeight: h }) }, model });
  const small = at(), tall = at(7), letters = (q) => q.texts.filter((x) => x.text === 'C' && x.bold), name = (q) => q.texts.filter((x) => /^View C/.test(x.text));
  ok(letters(small).length === 1 && letters(small)[0].size === 3.5 && letters(tall)[0]?.size === 7 && name(small)[0]?.size === 3.5 && name(tall)[0]?.size === 7, 'auxiliary view: its arrow letter and its name follow the height: ' + small.texts.filter((x) => /C/.test(x.text)).map((x) => x.text + ':' + x.size));
}

// ---- line colors
ok(!plain.lineColors && plain.strokes.every((s) => !s.color && !s.kind), 'all black by default');
const blue = compose({ lineColors: { hidden: '#1447b8', section: '#c0161c' } });
const hidden = blue.strokes.find((s) => s.dash?.join() === '2,1');
ok(hidden.color === '#1447b8' && hidden.segs.length > 0, 'hidden lines are blue on the sheet');
ok(blue.strokes.some((s) => s.kind === 'section' && s.color === '#c0161c' && s.segs.length), 'hatch and cutting line have their own red pens');
ok(sheetSvg(blue).includes('stroke="#1447b8"'), 'SVG has the blue');
const pdf = Buffer.from((await D.toPdf(blue)).bytes);
const zlib = await import('node:zlib');
const from = pdf.indexOf('stream\n') + 7, content = zlib.inflateSync(pdf.subarray(from, pdf.indexOf('\nendstream'))).toString('latin1');
ok(content.includes('0.0784 0.2784 0.7216 RG'), 'PDF has the blue stroke color');
const mod = sheetDwgModel(blue), layer = (n) => mod.tables.layers.find((l) => l.name === n);
ok(layer('PC-HIDDEN').color.index !== 7 && layer('PC-SECTION').color.index !== 7 && layer('PC-VISIBLE').color.index === 7, 'DXF/DWG: the hidden and section layers are colored: ' + mod.tables.layers.map((l) => l.name + ' ' + l.color.index));
const onHidden = mod.blocks[0].entities.filter((e) => e.layer === 'PC-HIDDEN');
ok(onHidden.length > 0 && onHidden.every((e) => e.color.index === 256), 'the hidden lines stay ByLayer');
ok(mod.blocks[0].entities.filter((e) => e.layer === 'PC-SECTION').every((e) => e.lineweight > 0) && mod.tables.linetypes.some((l) => l.name === 'PC_SECTION'), 'section entities say their own width, the cutting line its dashes');
ok(sheetDxf(blue).includes('PC-SECTION') && sheetDwg(blue).length > 1000, 'DXF and DWG are written');
const black = C.blackSheet(blue);
ok(!black.lineColors && black.strokes.every((s) => !s.color) && sheetDwgModel(black).tables.layers.every((l) => l.color.index === 7), 'Print in black: black lines and black layers');
ok(sheetDwgModel(plain).tables.layers.every((l) => l.color.index === 7 && l.name !== 'PC-SECTION' && l.name !== 'PC-TANGENT'), 'an uncolored drawing has the layers it had');
const rc = read({ lineColors: { visible: '#000000', hidden: '#1447B8', other: '#ffffff' } });
ok(JSON.stringify(rc.lineColors) === '{"hidden":"#1447b8"}', 'line colors are read clean');

// ---- the file version
const saved = (d) => { const p = JSON.parse(P.toJSON(part)); p.drawing = d; return JSON.parse(P.toJSON(P.readPart(JSON.stringify(p)))).version; };
for (const [what, d] of [['a long sheet', { sheet: 'a4x3', notes: [] }], ['a custom sheet', { sheet: 'custom:500x250', notes: [] }], ['a text height', { textHeight: 5, notes: [] }], ['a view label height', { labelHeight: 7, notes: [] }], ['a line color', { lineColors: { hidden: '#1447b8' }, notes: [] }]]) {
  ok(saved(d) === 64, what + ' saves as version 64 (' + saved(d) + ')');
}
ok(saved({ sheet: 'a1', notes: [] }) < 64, 'an ordinary sheet keeps its old version');

// ---- MW.829: a view's name of the person's own
{
  const SC = await pc('drawing-sheet-copy.js'), { sheetDxf: dxf } = await pc('drawing-dxf.js');
  const own = 'Housing <A> & "B" side';
  const d = P.readDrawing({ section: { of: 'front' }, detail: null, notes: [], layout: { front: { name: own }, section: { name: 'Cut through the bore' } } });
  ok(d.layout.front.name === own && d.layout.section.name === 'Cut through the bore', 'names are read, < and & as typed');
  const c = MDL.cleanViewName(' one\r\ntwo\u0007 ' + 'x'.repeat(200));
  ok(c.lines && c.cut && c.name.length <= MDL.VIEW_NAME_MAX && c.name.startsWith('one two x') && !/[\u0000-\u001f]/.test(c.name), 'a long name with a line break is cut to one line');
  ok([...MDL.cleanViewName('😀'.repeat(100)).name].length === 80 && !MDL.cleanViewName('ab').cut && !MDL.cleanViewName('  ').name, 'cut by characters, not halves; blank is automatic');
  ok(read({ layout: { front: { name: 'y'.repeat(200) } } }).layout.front.name.length === 80 && !read({ layout: { front: { name: ' \u0001 ' } } }).layout, 'a file name is cleaned on reading');
  let bad = false; try { read({ layout: { front: { name: 7 } } }); } catch { bad = true; }
  ok(bad, 'a name that is not text is refused');
  const q = compose(d), auto = compose({ layout: undefined });
  const has = (sh, re) => sh.texts.filter((x) => re.test(x.text)).length;
  ok(q.texts.some((x) => x.text === own) && q.texts.some((x) => x.text === 'Cut through the bore') && !has(q, /^Front|^Section A-A/), 'the names are under the views instead of the automatic ones');
  ok(q.texts.filter((x) => x.text === 'A').length === auto.texts.filter((x) => x.text === 'A').length && has(q, /^A$/) === 2, 'the section keeps its letters');
  ok(compose({ ...d, viewNames: 'asme' }).texts.some((x) => x.text === 'Cut through the bore'), 'the ASME setting does not put a typed name in capitals');
  ok(compose({ ...d, labelHeight: 7 }).texts.find((x) => x.text === own).size === 7, 'the label height applies');
  const det = { of: 'front', at: [(data.views.front.box.u0 + data.views.front.box.u1) / 2, (data.views.front.box.v0 + data.views.front.box.v1) / 2], r: 12, scale: 2 };
  const asme = compose({ detail: det, viewNames: 'asme', layout: { detail: { name: 'Boss, close up' } } });
  const nm = asme.texts.find((x) => x.text === 'Boss, close up'), sc = asme.texts.find((x) => /^SCALE/.test(x.text) && nm && Math.abs(x.x - nm.x) < 1e-9 && x.y < nm.y);
  ok(nm && sc && !asme.texts.some((x) => /^DETAIL/.test(x.text)), 'ASME detail: the typed name, and the SCALE line stays beneath it');
  ok(compose({ detail: det, layout: { detail: { name: 'Boss' } } }).texts.some((x) => /^Boss \(/.test(x.text)), 'ISO detail: the typed name keeps the scale after it');
  const moved = compose({ layout: { front: { name: own, labelOffset: [20, -5] } } }).texts.find((x) => x.text === own), still = q.texts.find((x) => x.text === own);
  ok(Math.abs(moved.x - still.x - 20) < 1e-9, 'a label moved by hand stays moved');
  ok(dxf(q).includes(own) && dxf(q).includes('Cut through the bore') && sheetSvg(q).includes('Housing &lt;A&gt; &amp;'), 'DXF and SVG carry the names');
  const pdf = D.winAnsi(own);
  ok(!pdf.missing && pdf.str.includes('Housing <A> &'), 'PDF text carries the name');
  const two = JSON.parse(JSON.stringify(d));
  const made = SC.duplicateSheet(two, 's1', { maps: q.maps, scale: q.scale });
  ok(two.layout[made.views.front].name === own && two.layout[made.views.section].name === 'Cut through the bore', 'a duplicated sheet keeps the names');
  const one = JSON.parse(JSON.stringify(d)), copy = MDL.copyView(one, 'front');
  ok(one.layout[copy].name === own, 'a copied view keeps the name');
  MDL.setViewName(one, 'front', '');
  ok(!one.layout.front, 'an empty name is the automatic one again');
  ok(saved(d) === 118 && saved({ layout: { front: { name: 'n' } }, notes: [] }) === 118 && saved({ layout: { front: { free: true } }, notes: [] }) < 118, 'a named view saves as version 118');
}

// ---- MW.737: the snap grid, duplicate sheet, near and far side of a circle
{
  const A = await pc('drawing-anchors.js'), SC = await pc('drawing-sheet-copy.js'), I = await pc('drawing-items.js');
  ok(MDL.snapTo(14.9, 10) === 10 && MDL.snapTo(15, 10) === 20 && MDL.snapTo(-14, 10) === -10 && MDL.snapTo(0.30000000000000004, 0.1) === 0.3 && MDL.snapTo(14.9, 0) === 14.9, 'snap: to the nearest grid line, nothing with no grid');
  const [sx, sy] = MDL.snapMove([12.5, 47], 6, 1, 10);
  ok(12.5 + sx === 20 && 47 + sy === 50, 'snap move: the point ends on the grid');
  ok(read({ grid: { step: 10 } }).grid.step === 10 && !('grid' in read({})), 'the grid is read');
  let refused = 0; for (const bad of [{ step: 0 }, { step: 1000 }, { step: '10' }, {}]) { try { read({ grid: bad }); } catch { refused++; } }
  ok(refused === 4, 'a damaged grid is refused');
  const gridded = compose({ grid: { step: 10 } });
  ok(JSON.stringify(gridded.strokes) === JSON.stringify(plain.strokes) && sheetSvg(gridded) === sheetSvg(plain), 'the grid puts nothing on the composed sheet (no export has it)');
  ok(saved({ grid: { step: 10 }, notes: [] }) === 93 && saved({ notes: [] }) < 93, 'a grid saves as version 93');

  // near and far: a hole and the left edge of the plate, on the top view
  const top = plain.maps.top, pick = (mdl, uv, want) => A.pickAnchor(A.viewCandidates(mdl.ix, top.basis, {}), uv, 0.5, [want]);
  const tb = data.views.top.box, hole = model.holes[0], c = top.project(hole.o);
  const circle = A.stored(pick(model, [c[0] + 5, c[1]], 'circle').anchor), edge = A.stored(pick(model, [tb.u0, (tb.v0 + tb.v1) / 2 + 7], 'line').anchor);
  ok(circle.k === 'c' && edge.k === 'l', 'picked a circle and a straight edge');
  const measure = (tan, mdl = model, type = 'aligned', refs = [circle, edge]) => DD.measureDim({ view: 'top', type, refs, off: [0, 0], ...(tan ? { tan } : {}) }, mdl, top, data);
  const centre = measure().value;
  ok(measure().tangent && Math.abs(measure('near').value - (centre - 5)) < 1e-9 && Math.abs(measure('far').value - (centre + 5)) < 1e-9, 'edge to hole: near and far differ from the center by the radius: ' + [centre, measure('near').value, measure('far').value]);
  // the ends, not only the figure: one stays on the edge, the other is on the circle's near or far side, in either order of picking
  for (const refs of [[circle, edge], [edge, circle]]) {
    const xs = (tan) => { const g = measure(tan, model, 'aligned', refs); return [g.a[0], g.b[0]].sort((a, b) => a - b); };
    const [e0, c0] = xs(null), [e1, c1] = xs('near'), [e2, c2] = xs('far');
    ok(Math.abs(e1 - e0) < 1e-9 && Math.abs(e2 - e0) < 1e-9 && Math.abs(c1 - (c0 - 5)) < 1e-9 && Math.abs(c2 - (c0 + 5)) < 1e-9, 'the edge end stays, the circle end moves by the radius (' + (refs[0] === circle ? 'circle first' : 'edge first') + ')');
  }
  ok(Math.abs(measure('near', model, 'h').value - (centre - 5)) < 1e-9 && Math.abs(measure('far', model, 'h', [edge, circle]).value - (centre + 5)) < 1e-9, 'level, and edge picked first, the same');
  ok(!measure(null, model, 'v').tangent, 'along the edge there is no side to go to');
  const part2 = JSON.parse(JSON.stringify(part)); part2.features.find((f) => f.type === 'hole').d = 16;
  const regen2 = K.regenerate(part2, M), model2 = DD.dimModel(part2, regen2, D.partHoles(part2, regen2));
  ok(Math.abs(measure('near', model2).value - (centre - 8)) < 1e-9 && Math.abs(measure('far', model2).value - (centre + 8)) < 1e-9, 'the hole made bigger: near and far follow');
  const two = read({ dims: [{ id: 'm1', view: 'top', type: 'h', refs: [circle, edge], off: [0, 10], tan: 'far' }] });
  ok(two.dims[0].tan === 'far' && saved({ dims: two.dims, notes: [] }) === 93, 'the side is read and saved as version 93');
  let bad = false; try { read({ dims: [{ id: 'm1', view: 'top', type: 'radius', refs: [circle], off: [0, 0], tan: 'near' }] }); } catch { bad = true; }
  ok(bad, 'a radius dimension cannot have a side');

  // duplicate: a front view, a section of it, a dimension, a note and a table
  const d = P.readDrawing({ section: null, detail: null, notes: [{ id: 'g1', kind: 'datum', view: 'front', at: [0, 0], off: [10, 10], letter: 'A' }], views: [{ id: 'v1', type: 'section', of: 'front', letter: 'C', line: [[tb.u0, 5], [tb.u1, 5]] }] });
  DD.addDim(d, { view: 'front', type: 'h', refs: [{ k: 'uv', uv: [0, 0] }, { k: 'uv', uv: [120, 0] }], off: [0, -10] });
  DD.addDim(d, { view: 'v1', type: 'v', refs: [{ k: 'uv', uv: [0, 0] }, { k: 'uv', uv: [0, 20] }], off: [-10, 0] });
  I.addItem(d, { kind: 'note', sheet: 's1', at: [30, 200], s: 'Deburr', h: 3.5 });
  const g = I.addItem(d, { kind: 'guide', sheet: 's1', a: [20, 100], b: [80, 100], spacing: 'free' });
  I.addItem(d, { kind: 'revtag', sheet: 's1', at: [30, 100], rid: null, on: g, t: 0.2 });
  const full = D.meshViews(regen.mesh, { M, drawing: d }), show = (dr, sheetId) => D.composeSheet(full, { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: dr, model, sheetId });
  const before = show(d, 's1'), was = JSON.stringify(d);
  const made = SC.duplicateSheet(d, 's1', { maps: before.maps });
  const newIds = Object.values(made.views);
  ok(made.id === d.sheets[0].id && newIds.length === 5, 'sheet 1 and its five views are copied: ' + JSON.stringify(made.views));
  const sec = MDL.addedView(d, made.views.v1);
  ok(sec.of === made.views.front && MDL.addedView(d, made.views.front).main === 'front', 'the section points at the copied front view');
  ok(d.dims.length === 4 && d.dims.slice(2).map((m) => m.view).join() === [made.views.front, made.views.v1].join() && new Set(d.dims.map((m) => m.id)).size === 4, 'the dimensions are copied onto the copied views');
  ok(d.items.length === 6 && d.notes.length === 2 && d.items.at(-1).on === d.items.at(-2).id && d.items.at(-1).on !== g, 'notes, symbols and what sits on a line are copied, on the copied line');
  const full2 = D.meshViews(regen.mesh, { M, drawing: d }), after = D.composeSheet(full2, { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: d, model, sheetId: made.id });
  const at = (m) => [m.x + m.w / 2, m.y + m.h / 2];
  ok(['front', 'top', 'right', 'iso', 'v1'].every((k) => at(after.maps[made.views[k]]).every((v, i) => Math.abs(v - at(before.maps[k])[i]) < (k === 'v1' ? 1.5 : 2e-3))), 'every copy stands where its original stands (the section, lined up, within a millimeter or so)');
  const figures = (q) => q.texts.map((x) => x.text).filter((x) => /^\d+(\.\d+)?$/.test(x)).sort().join();
  ok(figures(after) === figures(before), 'the copy has the same figures, overall sizes too: ' + figures(before) + ' / ' + figures(after));
  const back = P.readDrawing(JSON.parse(JSON.stringify(d)));
  ok(back.sheets.length === 1 && back.views.length === 6 && saved(d) === 93, 'the file is read back');
  ok(show(d, 's1').dims.length === 2 && JSON.stringify(JSON.parse(was).dims) === JSON.stringify(d.dims.slice(0, 2)), 'the original sheet is untouched');

  // a view drawn smaller than its sheet's scale, to find room, is copied at the size it is drawn
  const crowded = P.readDrawing({ section: null, detail: null, notes: [], views: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: 'v' + i, type: 'standard', std: 'back' })) });
  const fullC = D.meshViews(regen.mesh, { M, drawing: crowded }), showC = (sheetId) => D.composeSheet(fullC, { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: crowded, model, sheetId });
  const src = showC('s1'), reduced = Object.keys(src.maps).filter((k) => Math.abs(src.maps[k].s - src.scale) > 1e-12);
  const dup = SC.duplicateSheet(crowded, 's1', { maps: src.maps, scale: src.scale });
  const twin = D.composeSheet(D.meshViews(regen.mesh, { M, drawing: crowded }), { name: 'Plate', date: new Date('2026-12-13T00:00:00Z'), drawing: crowded, model, sheetId: dup.id });
  ok(reduced.length > 0 && Object.keys(src.maps).every((k) => twin.maps[dup.views[k]]?.s === src.maps[k].s), 'every copy is drawn at its original\'s scale, reduced ones too: ' + reduced.map((k) => k + ' ' + src.maps[k].s));
}

console.log(`test-drawing-sheets: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
