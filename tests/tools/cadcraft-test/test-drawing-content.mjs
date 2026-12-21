#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Content from a drawing (drawing-content.js): listing, each "comes with it" rule, keep and replace, a nested block, one
 * undo step, other units, through DXF and DWG files written and read back. Node only.
 *   node tools/cadcraft-test/test-drawing-content.mjs [--write <dir>]    (--write keeps the sample DXF / DWG there)
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js'); const { lookup } = await load('commands.js');
const { readDxf, writeDxf } = await load('dxf.js'); const { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js'); const { readDwg } = await load('dwg/read.js'); const { importDwg } = await load('dwg-import.js');
const C = await load('drawing-content.js');
const DS = await load('dimstyles.js'); const TS = await load('textstyles.js');
const { DIM_DEFAULTS } = await load('dims.js');
const { withGradient } = await load('hatch-gradient.js'); const { withReal } = await load('hatch-real.js');

let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const names = (l, kind) => l.filter((x) => x.kind === kind).map((x) => x.name).sort();

/** The office drawing: two layers (one dashed), a dimension style on its own text style, a block, a nested block. */
function office(units = 'millimeters') {
  const d = new Doc();
  d.meta.units = units;
  d.change('t', () => {
    d.setLayerState({ current: '0', list: [...d.layerState().list,
      { name: 'A-WALL', color: 5, on: true, frozen: false, locked: false, plot: true, linetype: 'DASHED', lineweight: 0.5 },
      { name: 'A-DOOR', color: 3, on: true, frozen: false, locked: false, plot: true, linetype: 'Continuous', lineweight: -3 },
      { name: 'A-HW', color: 2, on: true, frozen: false, locked: false, plot: true, linetype: 'OFFICEDASH', lineweight: -3 }] });
    d.setStyle('linetypes', 'OFFICEDASH', { name: 'OFFICEDASH', description: 'office dash', pattern: [3, -1] });
    d.setStyle('textStyles', 'NOTES', { font: 'Courier New', h: 0, wf: 0.8, obl: 0 });
    d.setStyle('textStyles', 'TAGS', { font: 'Nowhere Sans', h: 0, wf: 1, obl: 0 });
    d.setStyle('dimStyles', 'OFFICE', { ...DIM_DEFAULTS, txt: 3.5, asz: 3, txsty: 'NOTES', blk1: 'DOT', blk2: 'DOT' });
    d.defineBlock({ name: 'HANDLE', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: 'A-HW', cx: 0, cy: 0, r: 25 }] });
    d.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: 'A-DOOR', x1: 0, y1: 0, x2: 900, y2: 0 },
      { type: 'insert', layer: 'A-DOOR', block: 'HANDLE', x: 800, y: 40, sx: 1, sy: 1, rot: 0 },
      { type: 'text', layer: 'A-DOOR', x: 10, y: 10, h: 100, s: 'D', style: 'TAGS', rot: 0 }] });
    d.add({ type: 'insert', block: 'DOOR', layer: 'A-DOOR', x: 0, y: 0, sx: 1, sy: 1, rot: 0 });
    d.add({ type: 'line', layer: 'A-WALL', x1: 0, y1: 0, x2: 5000, y2: 0 });
    d.add({ type: 'line', layer: 'A-HW', x1: 0, y1: 10, x2: 50, y2: 10 });
    // MW.1150: the fills the other drawing's hatches carry
    const sq = (x) => [x, 0, x + 10, 0, x + 10, 10, x, 10];
    d.add({ type: 'hatch', layer: '0', loops: [sq(0)], solid: false, pattern: 'ZIGZAG', pscale: 1, patdef: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 2, dashes: [3, -1] }, { angle: 135, x: 0, y: 0, dx: 0, dy: 2, dashes: [3, -1] }] });
    d.add({ type: 'hatch', layer: '0', loops: [sq(20)], solid: false, pattern: 'ANSI31', pscale: 1 });
    d.add(withGradient({ type: 'hatch', layer: '0', loops: [sq(40)], solid: true, pattern: 'SOLID' }, { n: 'SPHERICAL', a: 0, c: 1, o: 0, t: 1, c1: '#ff0000', c2: '#00ff00' }));
    d.add(withGradient({ type: 'hatch', layer: '0', loops: [sq(60)], solid: true, pattern: 'SOLID' }, { s: [[0, '#ff0000'], [0.5, '#00ff00'], [1, '#0000ff']], a: 0.5 }));
    d.add(withGradient({ type: 'hatch', layer: '0', loops: [sq(80)], solid: true, pattern: 'SOLID' }, { n: 'SPHERICAL', a: 0, c: 1, o: 0, t: 1, c1: '#ff0000', c2: '#00ff00' }));   // equal to the first: folds
  });
  return d;
}
const state = (d) => JSON.stringify([d.layerState(), [...d.linetypes], [...d.textStyles], [...d.dimStyles], [...d.blocks], d.current.dim]);

const source = office();
const files = {
  'DXF R12': readDxf(writeDxf(source).text),
  'DXF 2000': readDxf(writeDxf2000(source).text),
};
const dwg = saveDwg(source, { version: '2018' });
const bytes = dwg.bytes;
files.DWG = importDwg(readDwg(bytes), { versionTag: new TextDecoder().decode(bytes.subarray(0, 6)) });
const wi = process.argv.indexOf('--write');
if (wi > 0) {
  const dir = process.argv[wi + 1]; fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'office.dxf'), writeDxf2000(source).text);
  fs.writeFileSync(path.join(dir, 'office.dwg'), bytes);
  // MW.1150: a file with 300 different patterns, for the browser's timing check
  const many = new Doc();
  many.change('t', () => { for (let i = 0; i < 300; i++) many.add({ type: 'hatch', layer: '0', loops: [[0, 0, 10, 0, 10, 10, 0, 10]], solid: false, pattern: 'P' + i, pscale: 1, patdef: [{ angle: i % 180, x: 0, y: 0, dx: 0, dy: 1 + i / 100, dashes: [] }] }); });
  fs.writeFileSync(path.join(dir, 'many.dxf'), writeDxf2000(many).text);
}

ok(lookup('CONTENT') === undefined || lookup('CONTENT').name === 'CONTENT', 'the name CONTENT is free or ours');
ok(lookup('ADC') === undefined || lookup('ADC').name === 'CONTENT', 'the alias ADC is free or ours');

for (const [fmt, src] of Object.entries(files)) {
  const doc = new Doc(); doc.meta.units = 'millimeters';
  const l = C.listContent(src, doc);
  ok(['A-DOOR', 'A-HW', 'A-WALL'].every((n) => l.layers.some((x) => x.name === n)) && !l.layers.some((x) => x.name === '0' || /^defpoints$/i.test(x.name)), fmt + ': layers listed, without 0 and Defpoints', JSON.stringify(l.layers.map((x) => x.name)));
  ok(['DOOR', 'HANDLE'].every((n) => l.blocks.some((x) => x.name === n)) && !l.blocks.some((x) => x.name.startsWith('*') || x.name.startsWith('CADCRAFT')), fmt + ': named blocks listed', JSON.stringify(l.blocks.map((x) => x.name)));
  ok(l.blocks.find((x) => x.name === 'DOOR')?.objects === 3, fmt + ': objects counted');
  ok(l.linetypes.some((x) => x.name.toUpperCase() === 'DASHED') && l.linetypes.some((x) => x.name.toUpperCase() === 'OFFICEDASH'), fmt + ': linetypes listed', JSON.stringify(l.linetypes.map((x) => x.name)));
  ok(l.textStyles.some((x) => x.name === 'NOTES') && l.textStyles.find((x) => x.name === 'Standard')?.exists === true, fmt + ': text styles, Standard marked as here');
  ok(l.dimStyles.find((x) => x.name === 'OFFICE')?.textStyle === 'NOTES' && l.dimStyles.find((x) => x.name === 'Standard')?.exists === true, fmt + ': dimension styles with their text style', JSON.stringify(l.dimStyles));

  // a layer brings its linetype; a dimension style brings its text style; one undo takes all of it back
  const before = state(doc), steps = doc.undoStack.length;
  const r = C.bringIn(doc, src, { layers: ['A-WALL'], dimStyles: ['OFFICE'] }, { fontMissing: () => false });
  ok(doc.layers.get('A-WALL')?.color === 5 && doc.layers.get('A-WALL').linetype.toUpperCase() === 'DASHED', fmt + ': A-WALL blue and dashed', JSON.stringify(doc.layers.get('A-WALL')));
  ok([...doc.linetypes.keys()].some((n) => n.toUpperCase() === 'DASHED'), fmt + ': the dashed linetype is loaded');
  ok(DS.findName(doc, 'OFFICE') && TS.findName(doc, 'NOTES') && DS.styleOf(doc, 'OFFICE').txsty === 'NOTES', fmt + ': OFFICE and NOTES exist', JSON.stringify(DS.styleOf(doc, 'OFFICE')?.txsty));
  ok(DS.styleOf(doc, 'OFFICE').blk1 === 'DOT' && DS.styleOf(doc, 'OFFICE').txt === 3.5, fmt + ': arrowheads and text size come too', JSON.stringify([DS.styleOf(doc, 'OFFICE').blk1, DS.styleOf(doc, 'OFFICE').txt]));
  ok(!doc.layers.has('A-DOOR') && !doc.blocks.size, fmt + ': nothing unasked');
  ok(doc.undoStack.length === steps + 1, fmt + ': one undo step');
  ok(names(r.added, 'layers').join() === 'A-WALL' && names(r.added, 'textStyles').join() === 'NOTES', fmt + ': the result names what came', JSON.stringify(r.added));
  doc.undo();
  ok(state(doc) === before, fmt + ': one Undo takes all of it back');
  doc.redo();
  ok(doc.layers.has('A-WALL') && DS.findName(doc, 'OFFICE'), fmt + ': Redo brings it again');

  // keep and replace
  doc.setLayer('A-WALL', { color: 1, on: false });
  let k = C.bringIn(doc, src, { layers: ['A-WALL'] });
  ok(doc.layers.get('A-WALL').color === 1 && names(k.kept, 'layers').join() === 'A-WALL' && !k.added.length, fmt + ': kept stays red and is named', JSON.stringify(k));
  k = C.bringIn(doc, src, { layers: ['A-WALL'] }, { replace: true });
  ok(doc.layers.get('A-WALL').color === 5 && doc.layers.get('A-WALL').on === false && names(k.replaced, 'layers').join() === 'A-WALL', fmt + ': replace turns it blue, off stays off', JSON.stringify(k));
  doc.undo();
  ok(doc.layers.get('A-WALL').color === 1, fmt + ': Undo of a replace');

  // a block brings nested blocks, layers, their linetypes and text styles
  const b = new Doc(); b.meta.units = 'millimeters';
  const b0 = state(b);
  const rb = C.bringIn(b, src, { blocks: ['DOOR'] }, { fontMissing: (f) => /nowhere/i.test(f) });
  ok(b.blocks.has('DOOR') && b.blocks.has('HANDLE'), fmt + ': the nested block came');
  ok(b.layers.has('A-DOOR') && b.layers.has('A-HW') && !b.layers.has('A-WALL'), fmt + ': the block\'s layers came', JSON.stringify([...b.layers.keys()]));
  ok([...b.linetypes.keys()].some((n) => n.toUpperCase() === 'OFFICEDASH'), fmt + ': a nested block\'s layer linetype came', JSON.stringify([...b.linetypes.keys()]));
  ok(TS.findName(b, 'TAGS') && rb.fonts.some((f) => /nowhere/i.test(f.font)), fmt + ': the text style came and the missing font is named', JSON.stringify(rb.fonts));
  b.undo();
  ok(state(b) === b0, fmt + ': one Undo takes the block and what it needed');
  b.redo();
  // replacing a block redefines it, nested ones too, and counts the inserts
  b.change('t', () => { b.add({ type: 'insert', block: 'DOOR', layer: '0', x: 0, y: 0, sx: 1, sy: 1, rot: 0 }); b.defineBlock({ name: 'HANDLE', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: '0', cx: 0, cy: 0, r: 1 }] }); b.defineBlock({ ...b.blocks.get('DOOR'), entities: [b.blocks.get('DOOR').entities[0]] }); });
  const kb = C.bringIn(b, src, { blocks: ['DOOR'] });
  ok(b.blocks.get('DOOR').entities.length === 1 && b.blocks.get('HANDLE').entities[0].r === 1 && names(kb.kept, 'blocks').includes('DOOR'), fmt + ': a block here is kept without Replace');
  const rr = C.bringIn(b, src, { blocks: ['DOOR'] }, { replace: true });
  ok(b.blocks.get('DOOR').entities.length === 3 && b.blocks.get('HANDLE').entities[0].r === 25, fmt + ': Replace redefines it and its nested block');
  ok(rr.replaced.find((x) => x.name === 'DOOR')?.inserts === 1, fmt + ': the inserts that follow are counted', JSON.stringify(rr.replaced));
}

// the current dimension style replaced: dimensions follow, and Undo puts the settings for new ones back
{
  const src = files['DXF 2000'];
  const d = new Doc();
  DS.saveStyle(d, 'OFFICE', { ...DIM_DEFAULTS, txt: 9 }, { makeCurrent: true });
  C.bringIn(d, src, { dimStyles: ['OFFICE'] }, { replace: true });
  ok(d.current.dim.txt === 3.5 && DS.styleOf(d, 'OFFICE').txt === 3.5, 'current style replaced');
  d.undo();
  ok(d.current.dim.txt === 9 && DS.styleOf(d, 'OFFICE').txt === 9, 'Undo restores the current style too', String(d.current.dim.txt));
  d.redo();
  ok(d.current.dim.txt === 3.5, 'Redo applies it again', String(d.current.dim.txt));
}

// other units: the definition keeps its numbers; the insertion scale is INSERT, File's
{
  const d = new Doc(); d.meta.units = 'inches';
  const r = C.bringIn(d, files['DXF 2000'], { blocks: ['DOOR'] });
  ok(Math.abs(r.scale - 1 / 25.4) < 1e-15 && r.note && d.blocks.get('DOOR').entities[0].x2 === 900, 'millimeter block in an inch drawing: scale 1/25.4, said', JSON.stringify([r.scale, r.note]));
  const std = [...d.linetypes.values()].find((x) => x.name.toUpperCase() === 'OFFICEDASH');
  ok(!!std, 'the office linetype came');
  C.bringIn(d, files['DXF 2000'], { linetypes: ['DASHED'] });
  const dashed = [...d.linetypes.values()].find((x) => x.name.toUpperCase() === 'DASHED');
  ok(dashed?.pattern[0] === 0.5, 'a standard linetype takes the numbers of this drawing\'s units', JSON.stringify(dashed));
}

// hostile input: odd names and values are dropped, nothing is thrown
{
  const l = C.listContent({ layers: [null, { name: 5 }, { name: 'ok' }], blocks: [{ name: '*D1', entities: [] }, { name: 'x' }], linetypes: [{ name: 'bad', pattern: ['a'] }], textStyles: [[1, {}], ['t', null]], dimStyles: 'no' }, new Doc());
  ok(l.layers.length === 1 && !l.blocks.length && !l.linetypes.length && l.textStyles.length === 1 && l.dimStyles.length === 1, 'untrusted tables are cleaned', JSON.stringify(l));
  const many = C.listContent({ layers: Array.from({ length: C.LIST_CAP + 7 }, (_, i) => ({ name: 'L' + i })) }, new Doc());
  ok(many.layers.length === C.LIST_CAP && many.more.layers === 7, 'a heading is capped, with the rest counted');
}

// MW.1150: hatch patterns and gradient fills from another drawing
for (const fmt of ['DXF 2000', 'DWG']) {
  const src = files[fmt];
  const l = C.listContent(src, new Doc());
  ok(l.hatches.length === 1 && l.hatches[0].name === 'ZIGZAG' && l.hatches[0].usable && l.hatches[0].lines.length === 2, fmt + ': ZIGZAG listed, ANSI31 (built in) is not', JSON.stringify(l.hatches.map((h) => h.name)));
  ok(l.gradients.length === 2 && l.gradients.some((g) => g.gradient.n === 'SPHERICAL' && g.uses === 2) && l.gradients.some((g) => g.gradient.s?.length === 3), fmt + ': two gradients, equal ones folded, stops kept', JSON.stringify(l.gradients.map((g) => [g.name, g.uses])));
  const doc = new Doc(); doc.meta.units = 'millimeters';
  const text = JSON.stringify([doc.layerState(), [...doc.blocks]]), steps = doc.undoStack.length;
  const mine = new Map(), lib = new Map(), grads = new Map();
  const pick = { hatches: ['ZIGZAG'], gradients: l.gradients.map((g) => g.key) };
  let r = C.takeFills(pick, { src, mmPerUnit: 1, mine, fileLib: lib, grads, keepMine: true });
  ok(r.added.length === 3 && lib.has('ZIGZAG') && mine.has('ZIGZAG') && grads.size === 2, fmt + ': added to the session list, Your patterns and Your gradients', JSON.stringify(r));
  ok(lib.get('ZIGZAG').lines[0].dy === 2 && lib.get('ZIGZAG').lines[0].dashes.join() === '3,-1', fmt + ': lines unscaled in the same units');
  r = C.takeFills(pick, { src, mmPerUnit: 1, mine, fileLib: lib, grads, keepMine: true });
  ok(r.kept.length === 3 && !r.added.length && !r.replaced.length, fmt + ': same names are kept', JSON.stringify(r));
  mine.set('ZIGZAG', { description: '', lines: [{ angle: 0, x: 0, y: 0, dx: 0, dy: 9, dashes: [] }] });
  r = C.takeFills({ hatches: ['ZIGZAG'] }, { src, mmPerUnit: 1, mine, fileLib: lib, grads, keepMine: true, replace: true });
  ok(r.replaced.length === 1 && mine.get('ZIGZAG').lines[0].dy === 2, fmt + ': Replace overwrites', JSON.stringify(r));
  ok(JSON.stringify([doc.layerState(), [...doc.blocks]]) === text && doc.undoStack.length === steps, fmt + ': the drawing is untouched, no undo step');
  const lib2 = new Map(), inch = C.takeFills({ hatches: ['ZIGZAG'] }, { src, mmPerUnit: 25.4, mine: new Map(), fileLib: lib2, grads: new Map() });
  ok(Math.abs(lib2.get('ZIGZAG').lines[0].dy - 2 / 25.4) < 1e-8 && Math.abs(inch.scale - 1 / 25.4) < 1e-15, fmt + ': a millimeter pattern in an inch drawing is scaled by 1/25.4', JSON.stringify(lib2.get('ZIGZAG')));
}
{
  // a pattern with too many lines or dashes is listed as not usable; 300 patterns list fast; a real-size pattern keeps its kind
  const one = (n, lines) => ({ type: 'hatch', layer: '0', loops: [[0, 0, 1, 0, 1, 1]], solid: false, pattern: n, pscale: 1, patdef: lines });
  const ln = { angle: 0, x: 0, y: 0, dx: 0, dy: 1, dashes: [1, -1] };
  const ents = [one('TOOMANY', Array.from({ length: 65 }, () => ln)), one('TOOLONG', [{ ...ln, dashes: Array.from({ length: 33 }, () => 1) }]), one('DIFF', [ln]), one('DIFF', [{ ...ln, dy: 2 }]), one('DIFF', [ln]),
    ...Array.from({ length: 300 }, (_, i) => one('P' + i, [{ ...ln, dy: 1 + i }]))];
  const t0 = performance.now();
  const l = C.listContent({ entities: ents, blocks: [{ name: 'B', entities: [one('INBLOCK', [ln])] }], layouts: [{ name: 'S', entities: [one('ONSHEET', [ln])] }] }, new Doc());
  const ms = performance.now() - t0;
  console.log('  300+ patterns listed in ' + ms.toFixed(1) + ' ms');
  ok(ms < 1000 && l.hatches.length === 300 + 5, 'many patterns listed fast', ms + ' ' + l.hatches.length);
  ok(l.hatches.find((h) => h.name === 'TOOMANY').usable === false && l.hatches.find((h) => h.name === 'TOOMANY').why === 'lines', 'too many lines: not usable, with the reason');
  ok(l.hatches.find((h) => h.name === 'TOOLONG').usable === false && l.hatches.find((h) => h.name === 'TOOLONG').why === 'dashes', 'too many dashes: not usable, with the reason');
  ok(l.hatches.find((h) => h.name === 'DIFF').differs === true && l.hatches.find((h) => h.name === 'DIFF').lines[0].dy === 1 && l.hatches.find((h) => h.name === 'DIFF').uses === 3, 'same name, other lines: the first is kept and flagged');
  ok(l.hatches.some((h) => h.name === 'INBLOCK') && l.hatches.some((h) => h.name === 'ONSHEET'), 'hatches inside blocks and on sheets are read');
  const lib = new Map(), r = C.takeFills({ hatches: ['TOOMANY', 'P5'] }, { src: { entities: ents }, fileLib: lib });
  ok(r.unusable.length === 1 && r.unusable[0].why === 'lines' && lib.has('P5') && !lib.has('TOOMANY'), 'an unusable pattern is not brought in');
  const hostile = C.listContent({ entities: [null, { type: 'hatch', pattern: 'X', patdef: [{ angle: NaN, x: 0, y: 0, dx: 0, dy: 1, dashes: [] }] }, { type: 'hatch', pattern: 7 }, { type: 'hatch', xd: { CADCRAFT_GRAD: 5 } }] }, new Doc());
  ok(hostile.hatches.length === 1 && !hostile.hatches[0].usable && hostile.hatches[0].why === 'values', 'values that are not numbers: not usable', JSON.stringify(hostile.hatches));
  const real = { kind: 'brick', bond: 'stretcher', length: 225, height: 75, joint: 10 };
  const rl = C.listContent({ entities: [withReal({ type: 'hatch', layer: '0', loops: [[0, 0, 1, 0, 1, 1]], solid: false }, real)] }, new Doc());
  ok(rl.hatches.length === 1 && rl.hatches[0].real?.kind === 'brick', 'a real-size pattern is listed with its sizes', JSON.stringify(rl.hatches));
  const m = new Map(); C.takeFills({ hatches: [rl.hatches[0].name] }, { src: { entities: [withReal({ type: 'hatch', layer: '0', loops: [[0, 0, 1, 0, 1, 1]], solid: false }, real)], meta: { units: 'millimeters' } }, mmPerUnit: 25.4, fileLib: m });
  ok(Math.abs([...m.values()][0].real.length - 225 / 25.4) < 1e-9, 'real-size sizes follow the unit scale');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
