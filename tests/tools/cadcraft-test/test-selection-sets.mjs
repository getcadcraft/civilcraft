#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-selection-sets.mjs — saved Quick select filters, Quick select at "Select objects", selection sets and CUTBASE
 * (MW.190), in Node (no browser): selsets.js, selsets-file.js through DXF R12, DXF 2000 and DWG, and the commands.
 *
 *   node tools/cadcraft-test/test-selection-sets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);

const I18n = await imp('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const { Engine } = await imp('commands.js');
await imp('selsets-cmd.js');
await imp('objhide-cmd.js');
const S = await imp('selsets.js');
const F = await imp('selsets-file.js');
const G = await imp('geom.js');
const { readDxf, writeDxf } = await imp('dxf.js');
const { writeDxf2000 } = await imp('dxf2000.js');
const { saveDwg } = await imp('dwg-save.js');
const { importDwg } = await imp('dwg-import.js');
const { readDwg } = await imp('dwg/read.js');

function harness() {
  const doc = new Doc();
  const log = [];
  const host = {
    cursor: { x: 0, y: 0 }, selection: new Set(), shift: false,
    print: (s) => log.push(s), prompt: (s) => { host.lastPrompt = s; },
    setSelection: (s) => { host.selection = new Set(s); }, preview: () => {},
    pickAt: (p) => { let best = null, bd = 0.5; for (const e of doc.all()) { const d = G.distToEntity(e, p, doc.blocks); if (d < bd) { bd = d; best = e.id; } } return best; },
    pickWindow: (w, crossing) => doc.all().filter((e) => G.inWindow(e, w, crossing, doc.blocks)).map((e) => e.id),
    zoomExtents: () => {}, zoomWindow: () => {}, revealObjects: (ids) => { host.revealedIds = [...ids]; },
  };
  const eng = new Engine(doc, host);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const type = async (...lines) => { for (const l of lines) { eng.text(l); await tick(); } };
  const ids = {};
  doc.addLayer({ name: 'A', color: 1 });
  doc.addLayer({ name: 'B', color: 3 });
  doc.change('seed', () => {
    ids.small = doc.add({ type: 'circle', layer: 'A', cx: 0, cy: 0, r: 2 }).id;
    ids.big1 = doc.add({ type: 'circle', layer: 'A', cx: 20, cy: 0, r: 8 }).id;
    ids.big2 = doc.add({ type: 'circle', layer: 'B', cx: 40, cy: 0, r: 12 }).id;
    ids.line = doc.add({ type: 'line', layer: 'A', x1: 0, y1: 30, x2: 10, y2: 30 }).id;
    ids.text = doc.add({ type: 'text', layer: 'B', x: 0, y: 50, h: 2.5, rot: 0, s: 'Hello' }).id;
  });
  return { doc, host, eng, log, type, ids, tick };
}
const sorted = (a) => [...a].sort((x, y) => x - y).join(',');

section('saved filters');
{
  const { doc, ids, host, type } = harness();
  const f = doc.change('s', () => S.saveFilter(doc, { name: '  big   circles ', type: 'circle', prop: 'radius', op: '>', value: 5 }));
  ok(f && f.name === 'big circles', 'saved under a tidied name', f && f.name);
  ok(sorted(S.runFilter(doc, S.findFilter(doc, 'BIG CIRCLES'))) === sorted([ids.big1, ids.big2]), 'run: the two circles with radius > 5 (name without regard to case)');
  ok(doc.change('s', () => S.saveFilter(doc, { name: 'x', type: 'circle', prop: 'radius', op: '>', value: NaN })) === null, 'a number that is not one is refused');
  doc.change('s', () => S.saveFilter(doc, { name: 'Big Circles', type: 'circle', prop: 'radius', op: '>', value: 10 }));
  ok(S.listFilters(doc).length === 1 && sorted(S.runFilter(doc, S.listFilters(doc)[0])) === String(ids.big2), 'the same name replaces the filter');
  doc.undo();
  ok(S.listFilters(doc)[0].value === 5, 'undo brings the earlier rule back');
  ok(doc.change('s', () => S.renameFilter(doc, 'big circles', 'large')) && S.findFilter(doc, 'large') && !S.findFilter(doc, 'big circles'), 'rename');
  await type('-QSELECT', 'large');
  ok(sorted(host.selection) === sorted([ids.big1, ids.big2]), '-QSELECT runs a saved filter by name', sorted(host.selection));
  ok(doc.change('s', () => S.deleteFilter(doc, 'large')) && !S.listFilters(doc).length, 'delete');
}

section('Quick select at "Select objects"');
{
  const { doc, ids, type, eng, tick } = harness();
  doc.change('s', () => S.saveFilter(doc, { name: 'big circles', type: 'circle', prop: 'radius', op: '>', value: 5 }));
  await type('MOVE', 'Q', 'big circles');
  ok(eng.waiting?.kind === 'select' && sorted(eng.waiting.set) === sorted([ids.big1, ids.big2]), 'without the dialog: Q asks the filter name and adds the matches');
  await type('', '0,0', '0,100');
  ok(doc.get(ids.big1).cy === 100 && doc.get(ids.big2).cy === 100 && doc.get(ids.small).cy === 0, 'MOVE goes on with those circles');
  const h2 = harness();
  h2.host.quickSelect = async (o) => { h2.seen = o; return { type: 'text', prop: 'layer', op: '=', value: 'B', exclude: false, within: null }; };
  await h2.type('ERASE', 'Q'); await h2.tick();
  ok(h2.seen?.inCommand === true && h2.eng.waiting?.kind === 'select' && sorted(h2.eng.waiting.set) === String(h2.ids.text), 'with the dialog: its rule\'s matches join the command\'s set');
  h2.eng.escape();
}

section('selection sets');
{
  const { doc, ids, host, type, log } = harness();
  const n = doc.change('s', () => S.saveSet(doc, 'A', [ids.big1, ids.line, ids.text]));
  ok(n === 3 && S.findSet(doc, 'a').ids.length === 3, 'a set of three');
  doc.change('e', () => doc.remove(ids.line));
  ok(S.findSet(doc, 'A').ids.length === 2, 'an erased object drops out');
  doc.undo();
  ok(S.findSet(doc, 'A').ids.length === 3, 'undo brings it back into the set');
  host.setSelection(new Set([ids.big1]));
  await type('COPY', '0,0', '0,200', '');
  ok(doc.count() === 6 && S.findSet(doc, 'A').ids.length === 3, 'a copy does not join', S.findSet(doc, 'A').ids.length);
  host.setSelection(new Set([ids.big1, ids.line]));
  await type('COPYCLIP'); await type('PASTEORIG');
  ok(S.findSet(doc, 'A').ids.length === 3, 'a pasted copy does not join', S.findSet(doc, 'A').ids.length);
  host.setSelection(new Set());
  await type('-SELECTIONSET', 'SE', 'A');
  ok(sorted(host.selection) === sorted([ids.big1, ids.line, ids.text]), 'Select picks the members', sorted(host.selection));
  await type('-SELECTIONSET', 'H', 'A');
  ok([ids.big1, ids.line, ids.text].every((id) => !doc.visible(doc.get(id))) && doc.visible(doc.get(ids.big2)), 'Hide hides them (the session hide state)');
  await type('-SELECTIONSET', 'SH', 'A');
  ok([ids.big1, ids.line, ids.text].every((id) => doc.visible(doc.get(id))), 'Show brings them back');
  await type('-SELECTIONSET', 'I', 'A');
  ok(doc.visible(doc.get(ids.big1)) && !doc.visible(doc.get(ids.big2)) && !doc.visible(doc.get(ids.small)), 'Isolate');
  await type('-SELECTIONSET', 'E');
  ok(doc.visible(doc.get(ids.big2)) && doc.visible(doc.get(ids.small)), 'End isolate');
  doc.setLayerProps?.('B', { frozen: true });
  if (!doc.layers.get('B').frozen) doc.change('f', () => { doc.layers.get('B').frozen = true; });
  await type('-SELECTIONSET', 'RV', 'A');
  ok(sorted(host.revealedIds || []) === String(ids.text) && /hidden 0, on layers off or frozen 1, on locked layers 0/.test(log.join('\n')), 'Reveal names the member on a frozen layer', log.at(-1));
  doc.layers.get('B').frozen = false;
  ok(doc.change('r', () => S.renameSet(doc, 'A', 'Doors')) && S.findSet(doc, 'Doors').ids.length === 3 && !S.findSet(doc, 'A'), 'rename keeps the members');
  doc.change('d', () => S.deleteSet(doc, 'Doors'));
  ok(!S.listSets(doc).length && doc.get(ids.big1) && !doc.get(ids.big1).xd?.[S.APP], 'delete: the set and its marks go, the objects stay');
  doc.undo();
  ok(S.findSet(doc, 'Doors')?.ids.length === 3, 'one undo brings the set back');
}

section('file round trip: DXF R12, DXF 2000, DWG 2000–2018');
{
  const { doc, ids } = harness();
  doc.change('s', () => {
    S.saveFilter(doc, { name: 'big circles', type: 'circle', prop: 'radius', op: '>', value: 5.000000000000001 });
    S.saveFilter(doc, { name: 'Wände  "x"', type: 'any', prop: 'layer', op: '*', value: 'A*', exclude: true });
    S.saveSet(doc, 'Außen wall', [ids.big1, ids.line, ids.text]);
    S.saveSet(doc, 'B', [ids.big1]);
    S.saveSet(doc, 'empty', [ids.small]);
  });
  doc.change('e', () => doc.remove(ids.small));
  const want = JSON.stringify(S.listFilters(doc));
  const shape = (d) => S.listSets(d).map((s) => s.name + ':' + s.ids.map((id) => d.model.get(id).type).sort().join('+')).join(' | ');
  const wantSets = shape(doc);
  ok(wantSets === 'Außen wall:circle+line+text | B:circle | empty:', 'before saving', wantSets);
  const files = [['DXF R12', () => readDxf(writeDxf(doc).text)], ['DXF 2000', () => readDxf(writeDxf2000(doc).text)],
    ...['2000', '2004', '2007', '2010', '2013', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(doc, { version: v }).bytes), { versionTag: 'x' })])];
  for (const [label, read] of files) {
    let b;
    try { b = new Doc(); b.load(read()); } catch (err) { ok(false, label + ': reads', err.stack); continue; }
    ok(JSON.stringify(S.listFilters(b)) === want, label + ': the filters come back exactly', JSON.stringify(S.listFilters(b)));
    ok(shape(b) === wantSets, label + ': the sets and their members', shape(b));
    ok(![...b.blocks.keys()].includes(F.SELSETS_BLOCK), label + ': the block that carries them is not a block of the drawing');
  }
  const plain = new Doc(); plain.change('p', () => plain.add({ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1 }));
  ok(F.selsetsPayload(plain) === null && !writeDxf(plain).text.includes(F.SELSETS_BLOCK), 'nothing saved: no block');
  ok(F.selsetsFromPayload([{ cc: ['CCSEL:1:{bad'] }]) === null, 'a broken payload is ignored');
}

section('CUTBASE');
{
  const { doc, ids, host, eng, type } = harness();
  const steps = doc.undoStack.length;
  await type('CUTBASE', '20,0');
  eng.click({ x: 28, y: 0 }); await new Promise((r) => setTimeout(r, 0));
  eng.click({ x: 5, y: 30 }); await new Promise((r) => setTimeout(r, 0));
  await type('');
  ok(!doc.get(ids.big1) && !doc.get(ids.line) && doc.count() === 3, 'the picked objects are cut', doc.count());
  ok(doc.undoStack.length === steps + 1, 'one undo step', doc.undoStack.length - steps);
  await type('PASTECLIP', '100,100');
  const c = [...host.selection].map((id) => doc.get(id)).find((e) => e.type === 'circle');
  const l = [...host.selection].map((id) => doc.get(id)).find((e) => e.type === 'line');
  ok(c && c.cx === 100 && c.cy === 100 && l && l.x1 === 80 && l.y1 === 130, 'pasted: they hang from the picked point', JSON.stringify([c, l]));
  doc.undo(); doc.undo();
  ok(doc.get(ids.big1) && doc.get(ids.line) && doc.count() === 5, 'one Undo brings the cut objects back');
}

section('add to set, remove from set (MW.379)');
{
  const { doc, ids, host, log } = harness();
  doc.change('s', () => S.saveSet(doc, 'A', [ids.big1]));
  const steps = doc.undoStack.length;
  host.setSelection(new Set([ids.line, ids.text]));
  const { setAction } = await imp('selsets-cmd.js');
  const out = [];
  setAction({ doc, host, print: (x) => out.push(x) }, 'addto', 'a');
  ok(S.findSet(doc, 'A').ids.length === 3, 'two objects joined without saving again', S.findSet(doc, 'A').ids.length);
  ok(doc.undoStack.length === steps + 1, 'one undo step', doc.undoStack.length - steps);
  doc.undo();
  ok(S.findSet(doc, 'A').ids.length === 1, 'undo takes them out again');
  doc.redo();
  setAction({ doc, host, print: (x) => out.push(x) }, 'addto', 'A');
  ok(S.findSet(doc, 'A').ids.length === 3, 'adding again changes nothing');
  host.setSelection(new Set([ids.line]));
  setAction({ doc, host, print: (x) => out.push(x) }, 'removefrom', 'A');
  ok(S.findSet(doc, 'A').ids.length === 2 && !S.findSet(doc, 'A').ids.includes(ids.line), 'removed from the set');
  ok(doc.get(ids.line), 'the object itself stays');
  setAction({ doc, host, print: (x) => out.push(x) }, 'addto', 'A', [ids.small]);
  ok(S.findSet(doc, 'A').ids.includes(ids.small), 'ids given by a drop join');
  ok(doc.change('s', () => S.addToSet(doc, 'nope', [ids.line])) === -1, 'unknown set: -1');
  host.setSelection(new Set());
  const before = doc.undoStack.length;
  setAction({ doc, host, print: (x) => out.push(x) }, 'addto', 'A');
  ok(doc.undoStack.length === before, 'empty selection: no change');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
