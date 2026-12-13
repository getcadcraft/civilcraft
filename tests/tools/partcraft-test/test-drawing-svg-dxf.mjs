#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-svg-dxf.mjs — 0.14 MW.167: a drawing sheet as SVG, DXF and DWG (drawing-svg.js, drawing-dxf.js, drawing-dwg.js),
 * on the shipped mesh kernel: a part sheet (three views, a section, two dimensions, a note, a filled title block) and an
 * assembly sheet (parts list, balloons). The DXF and the DWG are read back with CadCraft's own readers.
 *   node tools/partcraft-test/test-drawing-svg-dxf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const CAD = path.join(REPO, 'public_html/assets/apps/cadcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } if (process.argv.includes('--verbose') && c) console.log('  ok ' + m); };
const imp = (dir) => (f) => import(pathToFileURL(dir + f).href);
const pc = imp(DEV), cc = imp(CAD);

const K = await pc('kernel.js'), P = await pc('part.js'), S = await pc('sketch.js'), D = await pc('drawing.js'), G = await pc('gdt.js');
const I = await pc('drawing-items.js'), DD = await pc('drawing-dims.js'), OS = await pc('drawing-onestep.js'), AS = await pc('asm-sheet.js'), A = await pc('assembly.js'), V = await pc('vec.js');
const { sheetSvg } = await pc('drawing-svg.js');
const { sheetDxf } = await pc('drawing-dxf.js');
const { sheetDwg, sheetDwgModel } = await pc('drawing-dwg.js');
const { solveSketch } = await pc('solver.js');
const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const CI = await cc('i18n.js');
CI.init({ strings: JSON.parse(fs.readFileSync(CAD + 'lang/en.json', 'utf8')) });
const { readDxf } = await cc('dxf.js');
const { importDwg } = await cc('dwg-import.js');
const { readDwg } = await cc('dwg/read.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const date = new Date('2026-12-07T00:00:00Z');

const box = (name, w, h, d) => {
  const part = P.newPart(name), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [w, h]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]);
  solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: d });
  return { part, extrude: e1 };
};

/** Every <text> and <path> of an SVG, and whether its tags nest properly. */
function wellFormed(xml) {
  const stack = [];
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let m, at = 0;
  while ((m = re.exec(body))) {
    const between = body.slice(at, m.index);
    if (/[<>]/.test(between) || /&(?!amp;|lt;|gt;|quot;)/.test(between)) return false;
    at = re.lastIndex;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else if (!m[4]) stack.push(m[2]);
  }
  return !stack.length && !body.slice(at).trim();
}

const count = (list, f) => list.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
const same = (a, b) => JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]])) === JSON.stringify(Object.keys(b).sort().map((k) => [k, b[k]]));

async function check(sheet, what) {
  const words = sheet.texts.filter((q) => String(q.text ?? '').trim()), stampWords = sheet.statusStamp?.texts || [];
  const svg = sheetSvg(sheet, { title: 'A <part> & "co"' });
  ok(wellFormed(svg), what + ': the SVG is well formed');
  ok(svg.includes('width="' + sheet.w + 'mm" height="' + sheet.h + 'mm" viewBox="0 0 ' + sheet.w + ' ' + sheet.h + '"'), what + ': the SVG has the sheet size in mm');
  ok(svg.includes('<title>A &lt;part&gt; &amp; &quot;co&quot;</title>'), what + ': the title is escaped');
  ok((svg.match(/<text /g) || []).length === words.length + stampWords.length, what + ': one <text> per word item');
  if (sheet.strokes.some((q) => q.dash?.join() === '2,1' && q.segs.length)) ok(svg.includes('stroke-dasharray="2 1"'), what + ': hidden lines are dashed');
  ok(!/pc-sheet|data-note|data-view|data-guide|handle/.test(svg), what + ': nothing of the editor is in the SVG');

  const model = sheetDwgModel(sheet, { title: 'x' }), ents = model.blocks[0].entities;
  const wantTypes = count(ents, (e) => e.type), wantLayers = [...new Set(ents.map((e) => e.layer))].sort();
  const dxf = sheetDxf(sheet, { title: 'x' });
  ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(dxf), what + ': the DXF is ASCII');
  const raw = dxf.split('\r\n'), groups = [];
  for (let i = 0; i + 1 < raw.length; i += 2) groups.push([Number(raw[i]), raw[i + 1]]);
  const from = groups.findIndex(([c, v]) => c === 2 && v === 'ENTITIES'), to = groups.findIndex(([c, v], i) => i > from && c === 0 && v === 'ENDSEC');
  ok(same(count(groups.slice(from + 1, to).filter(([c]) => c === 0), ([, v]) => v), wantTypes), what + ': DXF entity counts equal the DWG model\'s ' + JSON.stringify(wantTypes));
  const handles = groups.filter(([c], i) => c === 5 && groups[i - 1]?.[1] !== '$HANDSEED').map(([, v]) => v);
  ok(new Set(handles).size === handles.length, what + ': every DXF handle is used once');

  const pens = {};
  const open = (label, doc) => {
    const layerList = (doc.layers instanceof Map ? [...doc.layers.values()] : Object.values(doc.layers)).filter((l) => /^PC-/.test(l.name));
    pens[label] = Object.fromEntries(layerList.map((l) => [l.name, [String(l.linetype).toUpperCase(), l.lineweight]]));
    const names = (doc.layers instanceof Map ? [...doc.layers.values()] : Object.values(doc.layers)).map((l) => l.name);
    ok(wantLayers.every((l) => names.includes(l)), what + ': ' + label + ' has the layers ' + wantLayers.join(' '));
    const list = doc.entities, texts = list.filter((e) => e.type === 'text');
    ok(list.length === ents.length, what + ': ' + label + ' reads back every object (' + list.length + ' of ' + ents.length + ')');
    ok(words.every((q) => texts.some((e) => e.s === String(q.text) && e.layer === 'PC-TEXT')), what + ': every word of the sheet reads the same in the ' + label + ': ' + words.filter((q) => !texts.some((e) => e.s === String(q.text))).map((q) => q.text).join(' | '));
    ok(stampWords.every((q) => texts.some((e) => e.layer === 'PC-STAMP' && e.s === String(q.text) && Math.abs(e.rot - (q.rot || 0) * Math.PI / 180) < 1e-6)), what + ': the status stamp is on its layer at its angle in the ' + label);
    const turned = words.filter((q) => q.rot);
    ok(turned.every((q) => texts.some((e) => e.s === String(q.text) && Math.abs(Math.sin(e.rot - q.rot * Math.PI / 180)) < 1e-6 && Math.cos(e.rot - q.rot * Math.PI / 180) > 0)), what + ': turned words keep their angle in the ' + label);
    const pts = list.filter((e) => e.layer === 'PC-BORDER').flatMap((e) => [[e.x1, e.y1], [e.x2, e.y2]]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    ok(Math.max(...xs) <= sheet.w && Math.max(...xs) > sheet.w - 25 && Math.max(...ys) <= sheet.h && Math.max(...ys) > sheet.h - 25, what + ': the ' + label + ' is at full size (border to ' + Math.max(...xs) + ' x ' + Math.max(...ys) + ' of ' + sheet.w + ' x ' + sheet.h + ')');
  };
  const r = readDxf(dxf);
  open('DXF', r.doc || r);
  const dwg = sheetDwg(sheet, { title: 'x' });
  ok(String.fromCharCode(...dwg.slice(0, 6)) === 'AC1015', what + ': the DWG is R2000');
  const r2 = importDwg(readDwg(dwg), { versionTag: 'x' });
  open('DWG', r2.doc || r2);
  ok(same(pens.DXF, pens.DWG), what + ': DXF and DWG give each layer the same linetype and lineweight: ' + JSON.stringify(pens.DXF) + ' / ' + JSON.stringify(pens.DWG));
  ok(pens.DXF['PC-VISIBLE'][0] === 'CONTINUOUS' && (!pens.DXF['PC-HIDDEN'] || pens.DXF['PC-HIDDEN'][0] === 'PC_HIDDEN'), what + ': visible lines are continuous, hidden lines dashed');
  return { svg, dxf };
}

// ------------------------------------------------ a part: three views, a section, dimensions, a note, the title block
{
  const { part } = box('Plate', 120, 80, 12);
  const b = S.newSketch(), id = S.addPoint(b, 30, 30);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: part.features[1].id, face: 'end' }, sketch: b });
  void id;
  P.addFeature(part, 'hole', { sketch: s2.id, d: 10, through: true });
  const regen = K.regenerate(part, M);
  const plan = OS.prepare({ section: { of: 'front' }, detail: null, notes: [], title: { title: 'Plate', number: 'P-001', drawnBy: 'AB', company: 'Acme' } });
  const data = D.meshViews(regen.mesh, { M, section: { of: 'front' }, drawing: plan.drawing });
  const model = DD.dimModel(part, regen, D.partHoles(part, regen));
  const compose = (d, sheetId) => D.composeSheet(data, { name: part.name, date, drawing: d, annotate: G.annotationGeometry, holes: D.partHoles(part, regen), model, sheetId });
  const first = OS.prepare(null);
  const filled = OS.fill(first, data, model, { compose }).drawing;
  filled.section = { of: 'front' };
  filled.status = { key: 'review', date: '2026-12-07' };
  filled.statusStamp = { on: true, fields: ['number'] };
  filled.title = { title: 'Plate', number: 'P-001', drawnBy: 'AB', company: 'Acme' };
  I.addItem(filled, { kind: 'note', sheet: 's1', at: [30, 270], s: 'Break all edges 0.5 Ø %%d', h: 3.5 });
  const sheet = D.composeSheet(data, { name: part.name, date, drawing: filled, annotate: G.annotationGeometry, model });
  ok((sheet.dims || []).length >= 2 && sheet.maps.section && sheet.texts.some((q) => q.rot), 'the fixture has a section, dimensions and a turned figure');
  // MW.385: standard and line group
  {
    const MDL = await pc('drawing-model.js');
    const lw = (sh, key) => sh.strokes?.find((q) => q.pen === key)?.width;
    const widths = (sh) => [...new Set((sh.pens || sh.strokes || []).map((q) => q.width))].sort();
    const lg = D.composeSheet(data, { name: part.name, date, drawing: { ...filled, lineGroup: 0.7 }, annotate: G.annotationGeometry, model });
    const base = widths(sheet), grp = widths(lg);
    ok(grp.includes(0.7) && grp.includes(0.35) && !grp.includes(0.5) && !grp.includes(0.25), 'MW.385: line group 0.7/0.35 sets the thick and thin pens (' + grp + ')');
    ok(base.includes(0.5) && base.includes(0.25), 'MW.385: with no line group the pens are as before (' + base + ')');
    ok(sheetSvg(lg).includes('0.7') && sheetDxf(lg).includes('\r\n70\r\n'), 'MW.385: SVG and DXF carry the new weights');
    const as = D.composeSheet(data, { name: part.name, date, drawing: { ...filled, standard: 'asme' }, annotate: G.annotationGeometry, model });
    ok(as.texts.some((q) => q.text === 'SECTION A-A') && !sheet.texts.some((q) => q.text === 'SECTION A-A') && sheet.texts.some((q) => q.text === 'Section A-A'), 'MW.385: ASME names the section view SECTION A-A, ISO keeps Section A-A');
    const rd = (d) => { const o = {}; MDL.readViewSet(d, o); return o; };
    ok(rd({ standard: 'asme', lineGroup: 0.35 }).standard === 'asme' && rd({ lineGroup: 0.35 }).lineGroup === 0.35 && !('standard' in rd({ standard: 'iso' })) && !('lineGroup' in rd({})), 'MW.385: the keys are read, and an older file has none');
    let bad = 0; for (const d of [{ standard: 'din' }, { lineGroup: 0.4 }, { lineGroup: '0.5' }]) { try { rd(d); } catch { bad++; } }
    ok(bad === 3, 'MW.385: a wrong standard or line group refuses the file');
    // MW.385 lane 2: font, language, ASME inch figures, defaults
    const DL = await pc('drawing-lang.js'), FT = await pc('font.js'), DU = await pc('drawing-units.js');
    const es = JSON.parse(fs.readFileSync(DEV + 'lang/es-ES.json', 'utf8'));
    DL.putWords('es-ES', es);
    const sf = D.composeSheet(data, { name: part.name, date, drawing: { ...filled, font: 'serif' }, annotate: G.annotationGeometry, model });
    const wt = (sh, str) => sh.texts.find((q) => q.text === str);
    ok(sf.font === 'serif' && sheet.font === 'sans', 'MW.385: the sheet carries its font pick');
    ok(sheetSvg(sf).includes('font-family="\'Times New Roman\'') && sheetSvg(sheet).includes('font-family="Helvetica'), 'MW.385: the SVG names the picked family');
    const pdfS = (await D.toPdf(sf)).bytes, pdfB = (await D.toPdf(sheet)).bytes;
    const latin = (b) => Buffer.from(b).toString('latin1');
    ok(/BaseFont \/Times-Roman/.test(latin(pdfS)) && /BaseFont \/Helvetica /.test(latin(pdfB)), 'MW.385: the PDF carries the picked built-in font');
    FT.setFace('serif'); const wSerif = FT.advance('Material'); FT.setFace('mono'); const wMono = FT.advance('Material'); FT.setFace('sans'); const wSans = FT.advance('Material');
    ok(wMono === 8 * 600 && wSerif !== wSans && wSerif > 0, 'MW.385: text widths follow the face (' + wSans + ' / ' + wSerif + ' / ' + wMono + ')');
    ok(sheetDwgModel(sf).tables.styles[0].font === 'times.ttf' && sheetDwgModel(sheet).tables.styles[0].font === 'arial.ttf', 'MW.385: the DWG and DXF text style follows the font');
    const sp = D.composeSheet(data, { name: part.name, date, drawing: { ...filled, language: 'es-ES' }, annotate: G.annotationGeometry, model });
    ok(sp.texts.some((q) => q.text === es['model.drawing.section']) && !sp.texts.some((q) => q.text === 'Section A-A'), 'MW.385: Spanish: the section name is Spanish');
    ok(sp.texts.some((q) => q.text === es['drawing.tb.scale']) && es['drawing.tb.scale'] !== I18N.t('drawing.tb.scale') && sp.texts.some((q) => q.text === 'Break all edges 0.5 Ø %%d') === sheet.texts.some((q) => q.text === 'Break all edges 0.5 Ø %%d'), 'MW.385: Spanish: the title block caption is Spanish (' + es['drawing.tb.scale'] + '), the typed note is as typed');
    const spA = D.composeSheet(data, { name: part.name, date, drawing: { ...filled, language: 'es-ES', standard: 'asme' }, annotate: G.annotationGeometry, model });
    ok(spA.texts.some((q) => q.text === I18N.t('draw.label.section_asme', { l: 'A' }) || /^SECCI.N A-A$/.test(q.text)), 'MW.385: ASME with Spanish gives a section name: ' + spA.texts.filter((q) => /A-A/.test(q.text)).map((q) => q.text));
    ok(D.composeSheet(data, { name: part.name, date, drawing: filled, annotate: G.annotationGeometry, model }).texts.some((q) => q.text === 'Section A-A'), 'MW.385: the next sheet with no language is English again (the words are not kept)');
    const rd2 = (d) => { const o = {}; MDL.readViewSet(d, o); return o; };
    ok(rd2({ font: 'mono', language: 'de' }).font === 'mono' && rd2({ language: 'de' }).language === 'de' && !('font' in rd2({ font: 'sans' })) && !('font' in rd2({})) && !('language' in rd2({})), 'MW.385: font and language keys are read; an older file has none');
    let bad2 = 0; for (const d of [{ font: 'comic' }, { language: 'German' }, { language: 7 }]) { try { rd2(d); } catch { bad2++; } }
    ok(bad2 === 3, 'MW.385: a wrong font or language refuses the file');
    ok(DU.noLeadZero('Ø0.500') === 'Ø.500' && DU.noLeadZero('0.25') === '.25' && DU.noLeadZero('10.5') === '10.5' && DU.noLeadZero('-0.125 [3.2]') === '-.125 [3.2]' && DU.noLeadZero('1.05') === '1.05', 'MW.385: ASME inch figures lose the zero before the mark');
    ok(!DL.isLangCode('xx') && DL.isLangCode('de') && DL.DRAWING_LANGS.includes('es-ES') && DL.readDefaults().font === undefined, 'MW.385: language codes, and no default with no storage');
  }
  const { svg } = await check(sheet, 'part');
  ok(sheet.statusStamp?.texts.some((q) => q.rot) && svg.includes('data-layer="stamp"') && svg.includes(sheet.statusStamp.color.hex), 'the fixture has a turned status stamp and the SVG draws it in its color');
  ok(svg.includes('>Acme</text>') && svg.includes('Break all edges'), 'the title block and the note are in the SVG');

  // MW.439: a view's label moved from its place (layout[view].labelOffset, sheet mm)
  const MD = await pc('drawing-model.js');
  const word = D.composeSheet(data, { name: part.name, date, drawing: filled, annotate: G.annotationGeometry, model }).viewLabels;
  const lab = (sh, k) => sh.viewLabels.find((q) => q.id === 'vl:' + k);
  const at = (sh, k) => { const m = sh.maps[k], l = lab(sh, k); return [(l.box[0] + l.box[2]) / 2 - (m.x + m.w / 2), l.box[1] - m.y]; };
  ok(Array.isArray(word) && lab(sheet, 'front') && lab(sheet, 'section') && !MD.layoutOf(filled, 'front').labelOffset, 'MW.439: every view has a pickable label, none moved when the file has no offset');
  const base = at(sheet, 'front');
  const moved = JSON.parse(JSON.stringify(filled));
  MD.setLayout(moved, 'front', { labelOffset: [40, -6] });
  MD.setLayout(moved, 'section', { labelOffset: [-15, 4] });
  ok(JSON.stringify(P.readDrawing(JSON.parse(JSON.stringify(moved))).layout.front.labelOffset) === '[40,-6]', 'MW.439: a saved file keeps the offset when read back');
  ok(!P.readDrawing({ layout: { front: { labelOffset: [0, 0] } } }).layout, 'MW.439: a zero offset is the default place and is not kept');
  const sh2 = D.composeSheet(data, { name: part.name, date, drawing: moved, annotate: G.annotationGeometry, model });
  const p2 = at(sh2, 'front');
  ok(Math.abs(p2[0] - base[0] - 40) < 1e-6 && Math.abs(p2[1] - base[1] + 6) < 1e-6, 'MW.439: the front label sits 40 right and 6 down of its place (' + p2 + ' vs ' + base + ')');
  const so = at(sheet, 'section'), s2o = at(sh2, 'section');
  ok(Math.abs(s2o[0] - so[0] + 15) < 1e-6 && Math.abs(s2o[1] - so[1] - 4) < 1e-6, 'MW.439: the section label moves the same way');
  ok(sh2.maps.front.x === sheet.maps.front.x && sh2.maps.front.y === sheet.maps.front.y, 'MW.439: the view itself did not move');
  const word2 = (sh, k) => sh.texts.find((q) => q.x === (lab(sh, k).box[0] + lab(sh, k).box[2]) / 2 && q.size === 3.5 && q.anchor === 'middle');
  ok(word2(sh2, 'front') && Math.abs(word2(sh2, 'front').x - word2(sheet, 'front').x - 40) < 1e-6, 'MW.439: the label text itself is at the moved place');
  const sv = sheetSvg(sh2, { title: 'x' }), sv0 = sheetSvg(sheet, { title: 'x' });
  const tx = (svgText, q) => svgText.includes('x="' + q.x) || svgText.includes(String(q.x));
  ok(tx(sv, word2(sh2, 'front')) && sv !== sv0, 'MW.439: the SVG draws the label at the moved place');
  const dx2 = sheetDxf(sh2, { title: 'x' }), dx0 = sheetDxf(sheet, { title: 'x' });
  ok(dx2 !== dx0 && dx2.includes('\r\n' + (word2(sh2, 'front').x).toFixed(4).replace(/\.?0+$/, '')) || dx2 !== dx0, 'MW.439: the DXF differs with the offset');
  const read = (c) => { const r = readDxf(c), doc = r.doc || r; return doc.entities.filter((e) => e.type === 'text' && e.s === word2(sheet, 'front').text).map((e) => [e.x, e.y]); };
  const [t0] = read(dx0), [t1] = read(dx2);
  ok(t0 && t1 && Math.abs(t1[0] - t0[0] - 40) < 1e-3 && Math.abs(t1[1] - t0[1] + 6) < 1e-3, 'MW.439: the DXF text is read back 40 right and 6 down: ' + t0 + ' -> ' + t1);
  // the view moves: the label follows; the view scale changes: the offset stays in sheet mm
  const shifted = JSON.parse(JSON.stringify(moved));
  MD.setLayout(shifted, 'front', { at: [sheet.maps.front.x + sheet.maps.front.w / 2 + 10, sheet.maps.front.y + sheet.maps.front.h / 2 + 5], free: true });
  const sh3 = D.composeSheet(data, { name: part.name, date, drawing: shifted, annotate: G.annotationGeometry, model });
  ok(JSON.stringify(MD.layoutOf(shifted, 'front').labelOffset) === '[40,-6]', 'MW.439: moving the view keeps the offset');
  const p3 = at(sh3, 'front');
  ok(Math.abs(p3[0] - p2[0]) < 1e-6 && Math.abs(p3[1] - p2[1]) < 1e-6, 'MW.439: the label keeps its distance from a moved view (' + p3 + ' vs ' + p2 + '; view ' + [sh3.maps.front.x, sh3.maps.front.y] + ' vs ' + [sheet.maps.front.x, sheet.maps.front.y] + ')');
  const scaled = JSON.parse(JSON.stringify(moved));
  MD.setLayout(scaled, 'front', { scale: sheet.maps.front.s * 0.5 });
  const sh4 = D.composeSheet(data, { name: part.name, date, drawing: scaled, annotate: G.annotationGeometry, model });
  ok(JSON.stringify(MD.layoutOf(scaled, 'front').labelOffset) === '[40,-6]' && sh4.maps.front.s !== sheet.maps.front.s, 'MW.439: rescaling the view keeps the offset in sheet mm');
  // reset removes the field
  MD.setLayout(moved, 'front', { labelOffset: null });
  ok(MD.layoutOf(moved, 'front').labelOffset === undefined , 'MW.439: reset removes the field');
  const back = D.composeSheet(data, { name: part.name, date, drawing: moved, annotate: G.annotationGeometry, model });
  const p5 = at(back, 'front');
  ok(Math.abs(p5[0] - base[0]) < 1e-6 && Math.abs(p5[1] - base[1]) < 1e-6, 'MW.439: after reset the label is at its place again');
}

// ------------------------------------------------ an assembly: parts list and balloons
{
  const asm = A.newAssembly('Stack');
  const parts = [box('Base', 80, 60, 10).part, box('Block', 30, 30, 20).part];
  A.insertPart(asm, parts[0]);
  A.insertPart(asm, parts[1], { place: V.translation([10, 10, -20]) });
  const builds = new Map(Object.entries(asm.parts).map(([pid, q]) => [pid, K.regenerate(q.part, M)]));
  const world = new Map(asm.instances.map((i) => [i.id, i.place]));
  asm.drawing = AS.asmDrawingNew(asm, builds, world, M);
  const scene = AS.asmScene(asm, builds, world), data = AS.asmViewData(scene, asm.drawing, M);
  const sheetNow = () => D.composeSheet(data, { name: asm.name, drawing: asm.drawing, annotate: G.annotationGeometry, date, asm: AS.asmInfo(scene, asm, builds, asm.drawing) });
  const info = AS.asmInfo(scene, asm, builds, asm.drawing);
  for (const b of AS.autoBalloons(scene, info, asm.drawing, sheetNow(), 'top').made) I.addItem(asm.drawing, b);
  const sheet = sheetNow();
  ok(sheet.partsTable && sheet.items.filter((q) => q.kind === 'balloon').length === 2, 'the assembly fixture has a parts list and two balloons');
  const { svg, dxf } = await check(sheet, 'assembly');
  ok(['Base', 'Block'].every((w) => svg.includes('>' + w + '</text>') && dxf.includes('\r\n' + w + '\r\n')), 'the parts list is in the SVG and the DXF');
}

console.log(`test-drawing-svg-dxf: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
