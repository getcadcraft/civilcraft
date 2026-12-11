#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** laytrans.mjs — MW.371 LAYTRANS and nested layer filters in Node: pairing, translating (model, sheets, blocks, viewports), the standard's properties, one undo step,
 *  the map file, untrusted data, the file round trip, and filters inside filters. node tools/cadcraft-test/laytrans.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const I18n = await imp('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const L = await imp('laytrans.js');
const LF = await imp('layerfilters.js');
const F = await imp('classes-file.js');
const { readDxf, writeDxf } = await imp('dxf.js'), { writeDxf2000 } = await imp('dxf2000.js');
const { saveDwg } = await imp('dwg-save.js'), { importDwg } = await imp('dwg-import.js'), { readDwg } = await imp('dwg/read.js');
const line = (layer, y = 0) => ({ type: 'line', layer, x1: 0, y1: y, x2: 10, y2: y });

function sample() {
  const d = new Doc();
  for (const [n, c] of [['WALLS', 1], ['S-WALL', 2], ['DIMS', 3], ['FURN', 4], ['KEEP', 5]]) d.addLayer({ name: n, color: c, linetype: n === 'DIMS' ? 'DASHED' : 'Continuous' });
  let ids = {};
  d.change('seed', () => {
    ids.w = d.add(line('WALLS', 0)).id; ids.s = d.add(line('S-WALL', 1)).id; ids.d = d.add(line('DIMS', 2)).id; ids.f = d.add(line('FURN', 3)).id; ids.k = d.add(line('KEEP', 4)).id; ids.z = d.add(line('0', 5)).id;
    d.defineBlock({ name: 'B', base: { x: 0, y: 0 }, entities: [line('WALLS', 0), line('0', 1)] });
    d.add({ type: 'insert', layer: 'FURN', block: 'B', x: 0, y: 0, sx: 1, sy: 1, rot: 0 });
    d.setLayouts([{ name: 'A-1', paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0 }, entities: new Map() }]);
  });
  d.change('sheet', () => { ids.t = d.add({ ...line('DIMS', 9) }, d.layouts[0].entities).id; ids.v = d.add({ type: 'viewport', layer: '0', x: 100, y: 100, w: 100, h: 100, cx: 0, cy: 0, s: 1, frz: ['WALLS', 'KEEP'], lov: { WALLS: { color: 2 }, FURN: { color: 3 } } }, d.layouts[0].entities).id; });
  return { d, ids };
}
const STD = [{ name: 'A-WALL', color: 30, linetype: 'DASHED', lineweight: 0.35 }, { name: 'A-ANNO-DIMS', color: '#00ff00', linetype: 'Continuous', lineweight: 0.18 }, { name: 'A-FURN', color: 8, linetype: 'Continuous', lineweight: -3 }];

section('pairing');
{ const p = L.autoPair(['wall', 'Dims', 'x', '0', 'Defpoints', 'FURN'], ['WALL', 'DIMS', 'A-FURN', 'furn']);
  ok(JSON.stringify(p) === JSON.stringify([{ from: 'wall', to: 'WALL' }, { from: 'Dims', to: 'DIMS' }, { from: 'FURN', to: 'furn' }]), 'equal names pair in any case; layer 0 and Defpoints never', JSON.stringify(p));
  ok(L.autoPair(['A', 'B'], ['a', 'b'], new Set(['A'])).length === 1, 'layers already paired are left alone'); }

section('translate: objects, blocks, sheets, viewports, new layers from the standard');
{ const { d, ids } = sample();
  const u0 = d.undoStack.length, cur0 = d.current.layer;
  const pairs = [{ from: 'WALLS', to: 'A-WALL' }, { from: 'S-WALL', to: 'A-WALL' }, { from: 'DIMS', to: 'A-ANNO-DIMS' }];
  const r = L.translate(d, pairs, STD);
  ok(r.ok && r.layers === 3 && r.created === 2 && r.moved === 5, 'three layers translated, two new layers made, five objects moved', JSON.stringify(r));
  ok(d.undoStack.length === u0 + 1, 'one undo step');
  ok(d.get(ids.w).layer === 'A-WALL' && d.get(ids.s).layer === 'A-WALL' && d.get(ids.d).layer === 'A-ANNO-DIMS', 'model objects moved (two layers merged into one)');
  ok(d.layouts[0].entities.get(ids.t).layer === 'A-ANNO-DIMS', 'objects on a sheet moved too');
  ok(d.blocks.get('B').entities[0].layer === 'A-WALL' && d.blocks.get('B').entities[1].layer === '0', 'objects inside blocks moved; layer 0 inside a block stays');
  ok(!d.layers.has('WALLS') && !d.layers.has('S-WALL') && !d.layers.has('DIMS'), 'the emptied layers are gone');
  ok(d.layers.has('KEEP') && d.layers.has('FURN') && d.get(ids.k).layer === 'KEEP', 'unpaired layers stay as they were');
  const a = d.layers.get('A-WALL'), b = d.layers.get('A-ANNO-DIMS');
  ok(a.color === 30 && a.linetype === 'DASHED' && a.lineweight === 0.35, 'a new layer takes the standard\'s color, linetype and lineweight', JSON.stringify(a));
  ok(b.color === '#00ff00' && b.lineweight === 0.18, 'also a true color and a lineweight');
  const vp = d.layouts[0].entities.get(ids.v);
  ok(JSON.stringify(vp.frz) === JSON.stringify(['A-WALL', 'KEEP']) && Object.keys(vp.lov).sort().join() === 'A-WALL,FURN', 'the layers frozen in a viewport and its overrides follow the names', JSON.stringify([vp.frz, vp.lov]));
  d.undo();
  ok(d.layers.has('WALLS') && d.layers.has('DIMS') && !d.layers.has('A-WALL') && d.get(ids.w).layer === 'WALLS' && d.blocks.get('B').entities[0].layer === 'WALLS' && d.layouts[0].entities.get(ids.t).layer === 'DIMS', 'one undo puts every layer and object back');
  ok(JSON.stringify(d.layouts[0].entities.get(ids.v).frz) === '["WALLS","KEEP"]' && d.current.layer === cur0, 'and the viewport and the current layer');
  d.redo(); ok(d.layers.has('A-WALL') && !d.layers.has('WALLS'), 'redo translates again'); }
{ // the current layer is one of the translated: the target becomes current
  const { d } = sample(); d.change('c', () => d.setLayer('WALLS', {}, { current: true }));
  L.translate(d, [{ from: 'WALLS', to: 'A-WALL' }], STD);
  ok(d.current.layer === 'A-WALL', 'the current layer was translated: the new layer is current', d.current.layer); }
{ // a target that exists in the drawing keeps its own properties; the standard names it in another case
  const { d, ids } = sample(); d.addLayer({ name: 'A-Wall', color: 99 });
  const r = L.translate(d, [{ from: 'WALLS', to: 'A-WALL' }], STD);
  ok(r.ok && r.created === 0 && d.get(ids.w).layer === 'A-Wall' && d.layers.get('A-Wall').color === 99, 'an existing target (any case) is used as it is; nothing new is made', JSON.stringify(r)); }
{ // a new layer that the standard does not list takes the source layer's look
  const { d } = sample();
  L.translate(d, [{ from: 'DIMS', to: 'NEW-ONE' }], []);
  ok(d.layers.get('NEW-ONE').color === 3 && d.layers.get('NEW-ONE').linetype === 'DASHED', 'a typed name that is not in the standard keeps the source layer\'s look'); }

{ // the same layer in other capitals takes the standard's spelling (no merge, no new layer)
  const { d, ids } = sample(); const u0 = d.undoStack.length;
  const r = L.translate(d, [{ from: 'Furn'.replace('Furn', 'FURN'), to: 'Furn' }], STD);
  ok(r.ok && d.layers.has('Furn') && !d.layers.has('FURN') && d.undoStack.length === u0 + 1 && d.get(ids.f).layer === 'Furn', 'a layer paired with its own name in other capitals is renamed to the standard\'s spelling, objects follow', JSON.stringify(r)); }
section('what is refused or skipped');
{ const { d, ids } = sample();
  const r = L.translate(d, [{ from: '0', to: 'A-WALL' }, { from: 'NOPE', to: 'A-WALL' }, { from: 'FURN', to: 'FURN' }, { from: 'KEEP', to: 'A-KEEP' }, { from: 'KEEP', to: 'A-OTHER' }, { from: 'DIMS', to: 'a/b' }], STD);
  ok(r.ok && r.layers === 1 && r.skipped.map((s) => s.why).sort().join() === 'fixed,missing,name,same,twice', 'layer 0, a missing layer, itself, a repeat and a bad name are skipped and reported', JSON.stringify(r.skipped));
  ok(d.get(ids.z).layer === '0' && d.layers.has('0'), 'layer 0 is untouched'); }
{ const { d } = sample();
  const r = L.translate(d, [{ from: 'WALLS', to: 'S-WALL' }, { from: 'S-WALL', to: 'FURN' }], STD);
  ok(!r.ok && r.error === 'chain' && d.layers.has('WALLS') && d.undoStack.length === 2, 'a layer that is a target and also translated is refused and nothing changes', JSON.stringify(r)); }
{ const { d } = sample(); ok(L.translate(d, [], STD).error === 'nothing', 'no pairs: nothing to translate'); }

section('the map file');
{ const text = L.mapFile([{ from: 'WALLS', to: 'A-WALL' }, { from: 'DIMS', to: 'A-ANNO-DIMS' }], STD);
  const m = L.cleanMap(JSON.parse(text));
  ok(m.pairs.length === 2 && m.standard.length === 3 && m.standard[1].color === '#00ff00', 'a map file reads back: pairs and the standard');
  ok(L.cleanMap({ format: 'other', version: 1, pairs: [] }) === null && L.cleanMap(null) === null && L.cleanMap({ format: L.MAP_FORMAT, version: 2 }) === null, 'a file of another format or version is not read');
  const bad = L.cleanMap({ format: L.MAP_FORMAT, version: 1, pairs: [{ from: 'A', to: 'B' }, { from: 'a', to: 'C' }, { from: 'x/y', to: 'Z' }, { from: 3, to: 'Q' }, null, { from: 'G', to: '' }], standard: [{ name: 'S', color: 999, lineweight: 99, linetype: 5 }, { name: '' }, 'junk'] });
  ok(bad.pairs.length === 1 && bad.pairs[0].to === 'B' && bad.standard.length === 1 && bad.standard[0].color === 7 && bad.standard[0].lineweight === -3, 'untrusted data is cleaned: repeats, bad names, numbers out of range', JSON.stringify(bad)); }

section('a drawing with thousands of layers');
{ const d = new Doc(); const n = 3000;
  d.change('s', () => { for (let i = 0; i < n; i++) { d.addLayer({ name: 'OLD-' + i, color: (i % 250) + 1 }); d.add(line('OLD-' + i, i)); } });
  const pairs = Array.from({ length: n }, (_, i) => ({ from: 'OLD-' + i, to: 'NEW-' + (i % 30) }));
  const t0 = Date.now(), r = L.translate(d, pairs, []);
  ok(r.ok && r.layers === n && r.moved === n && d.layers.size === 31 && Date.now() - t0 < 20000, '3000 layers into 30: ' + r.layers + ' layers, ' + (Date.now() - t0) + ' ms', JSON.stringify(r).slice(0, 80)); }

section('after translating: DXF and DWG keep the layers');
{ const { d, ids } = sample(); L.translate(d, [{ from: 'WALLS', to: 'A-WALL' }, { from: 'DIMS', to: 'A-ANNO-DIMS' }], STD);
  for (const [label, read] of [['DXF 2000', () => readDxf(writeDxf2000(d).text)], ['DWG 2018', () => importDwg(readDwg(saveDwg(d, { version: '2018' }).bytes), { versionTag: 'x' })]]) {
    const b = new Doc(); b.load(read());
    const names = [...b.layers.keys()].map((x) => x.toUpperCase());
    ok(names.includes('A-WALL') && names.includes('A-ANNO-DIMS') && !names.includes('WALLS') && !names.includes('DIMS'), label + ': the new layers are there and the old ones are not', names.join());
    const lw = [...b.layers.values()].find((l) => l.name.toUpperCase() === 'A-WALL');
    ok(lw && lw.linetype.toUpperCase() === 'DASHED', label + ': A-WALL keeps its linetype', JSON.stringify(lw)); } }

section('layer filters inside filters');
{ const d = new Doc();
  for (const [n, c, on] of [['A-WALL', 1, true], ['A-WALL-FIRE', 1, true], ['A-DOOR', 2, true], ['S-BEAM', 1, true], ['A-WALL-OFF', 1, false]]) d.addLayer({ name: n, color: c, on });
  LF.saveFilter(d, 'Architecture', { pattern: 'A-*' });
  const r = LF.saveFilter(d, 'Red', { color: 1 }, 'Architecture');
  ok(r.ok && LF.parentOf(d, 'Red') === 'Architecture', 'a filter can be made inside another');
  ok(LF.matchingLayers(d, 'Red').sort().join() === 'A-WALL,A-WALL-FIRE,A-WALL-OFF', 'it lists only the layers that pass both rules', LF.matchingLayers(d, 'Red').join());
  LF.saveFilter(d, 'On', { on: true }, 'Red');
  ok(LF.matchingLayers(d, 'On').sort().join() === 'A-WALL,A-WALL-FIRE', 'three deep: all three rules apply', LF.matchingLayers(d, 'On').join());
  ok(LF.filterTree(d).map((x) => x.depth + x.name).join() === '0Architecture,1Red,2On', 'the tree: parents first, children indented', LF.filterTree(d).map((x) => x.depth + x.name).join());
  ok(LF.setParent(d, 'Architecture', 'On').error === 'parent' && LF.setParent(d, 'Red', 'Red').error === 'parent' && LF.saveFilter(d, 'Architecture', { pattern: 'A-*' }, 'Red').error === 'parent', 'a filter cannot go inside itself or inside one of its own filters');
  ok(LF.saveFilter(d, 'Red', { color: 1 }, 'Nope').error === 'parent', 'a parent that does not exist is refused');
  ok(LF.saveFilter(d, 'Red', { color: 1 }).ok && LF.parentOf(d, 'Red') === 'Architecture', 'saving again without naming a parent keeps it');
  const u = d.undoStack.length; LF.setParent(d, 'Red', null); ok(d.undoStack.length === u + 1 && LF.parentOf(d, 'Red') === null, 'moving it to the top is one undo step');
  d.undo(); ok(LF.parentOf(d, 'Red') === 'Architecture', 'undo puts it back inside');
  LF.renameFilter(d, 'Architecture', 'Arch'); ok(LF.parentOf(d, 'Red') === 'Arch', 'the filters inside follow a renamed parent');
  LF.deleteFilter(d, 'Red'); ok(LF.parentOf(d, 'On') === 'Arch', 'deleting a filter moves the filters inside it up one level', String(LF.parentOf(d, 'On')));
  // saved with the drawing, and untrusted when read
  const pts = F.classesPayload(d);
  ok(pts && pts.length, 'the filters (with their parents) go in the classes payload');
  for (const [label, read] of [['DXF 2000', () => readDxf(writeDxf2000(d).text)], ['DWG 2018', () => importDwg(readDwg(saveDwg(d, { version: '2018' }).bytes), { versionTag: 'x' })]]) {
    const b = new Doc(); b.load(read());
    ok(LF.parentOf(b, 'On') === 'Arch' && LF.matchingLayers(b, 'On').sort().join() === 'A-DOOR,A-WALL,A-WALL-FIRE', label + ': the nesting comes back', JSON.stringify(LF.filtersOf(b).map((f) => [f.name, f.parent])));
  }
  const bad = LF.cleanFilters([{ name: 'A', rule: {}, parent: 'B' }, { name: 'B', rule: {}, parent: 'A' }, { name: 'C', rule: {}, parent: 'C' }, { name: 'D', rule: {}, parent: 'Missing' }, { name: 'E', rule: {}, parent: 'A' }]);
  ok(bad.filter((f) => f.parent).map((f) => f.name + '>' + f.parent).join() === 'B>A,E>A', 'a loop is cut open, a filter inside itself and a missing parent are dropped', JSON.stringify(bad.map((f) => [f.name, f.parent])));
  const good = LF.cleanFilters([{ name: 'A', rule: {} }, { name: 'B', rule: {}, parent: 'a' }]);
  ok(good[1].parent === 'a', 'a good parent is kept (any case)'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
