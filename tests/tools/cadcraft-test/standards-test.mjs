#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Check standards (MW.240), engine only: the standards file round trip, each finding kind, each fix and its undo, the ignore
 * list through DXF and DWG, the order and switches of the checks.   node tools/cadcraft-test/standards-test.mjs
 */
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { Doc } = await load('doc.js');
const S = await load('standards.js'); const F = await load('standards-file.js');
const { readDxf, writeDxf } = await load('dxf.js'); const { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js'); const { readDwg } = await load('dwg/read.js'); const { importDwg } = await load('dwg-import.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };
const J = JSON.stringify;
const line = (layer, extra = {}) => ({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 5, layer, ...extra });

/** Everything a fix may touch, as one comparable text. */
const state = (d) => J({ layers: [...d.layers.values()], cur: d.current.layer, dim: d.current.dim, objs: [d.model, ...d.layouts.map((l) => l.entities)].map((m) => [...m.values()].sort((a, b) => a.id - b.id)),
  blocks: [...d.blocks.values()].sort((a, b) => a.name.localeCompare(b.name)), ts: [...d.textStyles], ds: [...d.dimStyles], lt: [...d.linetypes], lunits: d.meta.lunits ?? null });

function office() {
  const d = new Doc();
  d.change('x', () => {
    d.addLayer({ name: 'WALL', color: 1 }); d.addLayer({ name: 'TEXT', color: 3 });
    d.setStyle('textStyles', 'TEXT', { font: 'Arial', h: 2.5, wf: 1, obl: 0 });
    d.setStyle('linetypes', 'FENCE', { name: 'FENCE', description: 'fence', pattern: [6, -2] });
    d.setStyle('dimStyles', 'OFFICE', { ...d.current.dim, txt: 2.5 });
    d.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [line('0')] });
    d.add({ type: 'insert', block: 'DOOR', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: 'WALL' });
  });
  return d;
}

console.log('== the standards file');
const src = office();
const std = S.standardsFromDoc(src, { name: 'Office', rules: { colorByLayer: true, linetypeByLayer: true, lineweightByLayer: true, textHeights: [2.5, 5] } });
const back = S.parseStandards(S.writeStandards(std));
ok(!back.error && J(back.standards) === J(std), 'write and read give the same standard');
ok(std.layers.some((l) => l.name === 'WALL' && l.color === 1) && std.textStyles.some((s) => s.name === 'TEXT' && s.h === 2.5) && std.linetypes[0].name === 'FENCE' && std.blocks[0].name === 'DOOR' && std.dimStyles.some((s) => s.name === 'OFFICE'), 'layers, styles, linetype, block, dimension style are in it');
ok(S.parseStandards('{').error === 'json' && S.parseStandards('{"format":"x"}').error === 'format' && S.parseStandards(J({ format: S.FORMAT, version: 9 })).error === 'version', 'bad files are refused with a reason');
ok(S.check(src, std).findings.length === 0, 'the drawing it came from has no finding', J(S.check(src, std).findings));
for (const [how, make] of [['DXF R12', () => readDxf(writeDxf(src).text)], ['DXF 2000', () => readDxf(writeDxf2000(src).text)], ['DWG', () => { const b = saveDwg(src).bytes; return importDwg(readDwg(b), { versionTag: new TextDecoder().decode(b.subarray(0, 6)) }); }]]) {
  const d = new Doc(); d.load(make());
  const door = d.blocks.get('DOOR');
  ok(door && S.blockHash(door) === std.blocks[0].hash, how + ': the block keeps its print', door && S.blockHash(door) + ' / ' + std.blocks[0].hash + ' ' + J(door));
}

console.log('== the brief\'s three findings');
{
  const d = new Doc();
  d.change('x', () => { d.addLayer({ name: 'WALL', color: 5 }); d.addLayer({ name: 'JUNK' }); d.add(line('JUNK')); d.add(line('0', { color: 1 })); });
  const plain = { ...std, linetypes: [] };
  const r = S.check(d, plain);
  ok(J(r.findings.map((f) => f.code).sort()) === J(['layer-diff', 'layer-extra', 'own-color']), 'WALL differs, JUNK is not in the standard, a red line', J(r.findings.map((f) => f.key)));
  const before = state(d), n = d.undoStack.length;
  const get = (code) => S.check(d, plain).findings.find((f) => f.code === code);
  S.fix(d, plain, get('layer-diff'));
  ok(d.layers.get('WALL').color === 1, 'Fix WALL: red');
  ok(S.fix(d, plain, get('layer-extra')).error === 'target' && d.layers.has('JUNK'), 'a layer with objects needs a target');
  S.fix(d, plain, get('layer-extra'), { target: 'WALL' });
  ok(!d.layers.has('JUNK') && d.model.get(1).layer === 'WALL', 'Fix JUNK: the line is on WALL and JUNK is gone');
  S.fix(d, plain, get('own-color'));
  ok(d.model.get(2).color === null && S.check(d, plain).findings.length === 0 && d.undoStack.length === n + 3, 'Fix the red line: ByLayer; nothing left; three steps');
  d.undo(); d.undo(); d.undo();
  ok(state(d) === before, 'Undo three times restores all');
}

console.log('== every other kind, its fix and its undo');
{
  const d = office();
  d.change('x', () => {
    d.addLayer({ name: 'STRAY' }); d.addLayer({ name: 'EMPTY' });
    d.setStyle('textStyles', 'TEXT', { font: 'Arial', h: 3, wf: 0.8, obl: 0 });
    d.setStyle('linetypes', 'FENCE', null);
    d.setStyle('dimStyles', 'OFFICE', { ...d.dimStyles.get('OFFICE'), txt: 4 });
    d.add(line('WALL', { lt: 'DASHED' })); d.add(line('WALL', { lw: 0.5 })); d.add({ type: 'text', x: 0, y: 0, s: 'a', h: 3, layer: 'TEXT' });
    d.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [line('0'), line('STRAY')] });
    d.defineBlock({ name: 'ODD', base: { x: 0, y: 0 }, entities: [line('0')] });
    d.setMeta({ lunits: 4, units: 'millimeters' });
  });
  const strict = { ...std, units: { insunits: 'inches', lunits: 2 } };
  const r = S.check(d, strict);
  const codes = new Set(r.findings.map((f) => f.code));
  for (const c of ['layer-extra', 'textstyle-diff', 'dimstyle-diff', 'linetype-missing', 'own-linetype', 'own-lineweight', 'text-height', 'block-changed', 'block-unknown', 'block-unused', 'units-insunits', 'units-lunits']) ok(codes.has(c), 'finds ' + c, [...codes].join(' '));
  for (const f of r.findings.filter((x) => x.fix)) {
    const before = state(d), n = d.undoStack.length;
    const res = S.fix(d, strict, f, { target: 'WALL' });
    const gone = !S.check(d, strict).findings.some((x) => x.key === f.key);
    ok(res.ok && gone && d.undoStack.length === n + 1, 'fix ' + f.key + ' (one step)', J(res));
    d.undo();
    ok(state(d) === before, 'undo ' + f.key);
  }
  d.change('x', () => d.setStyle('linetypes', 'FENCE', { name: 'FENCE', description: '', pattern: [1, -1] }));
  const lt = S.check(d, std).findings.find((f) => f.code === 'linetype-diff');
  S.fix(d, std, lt); ok(J(d.linetypes.get('FENCE').pattern) === J([6, -2]), 'fix linetype-diff');
  const before = state(d), n = d.undoStack.length;
  const all = S.fixAll(d, std, 'layer-extra', { target: 'WALL' });
  ok(all.fixed === 2 && !d.layers.has('STRAY') && !d.layers.has('EMPTY') && d.blocks.get('DOOR').entities[1].layer === 'WALL' && d.undoStack.length === n + 1, 'Fix all of one kind: one step, block contents moved too', J(all));
  d.undo(); ok(state(d) === before, 'and one Undo takes it back');
}

console.log('== the current Standard dimension style is undoable; locked layers stay');
{
  const d = new Doc();
  const s = S.standardsFromDoc(d, {});
  const was = d.current.dim.txt;
  d.current.dim = { ...d.current.dim, txt: was * 2 };
  const f = S.check(d, s).findings.find((x) => x.code === 'dimstyle-diff');
  ok(!!f, 'Standard differs');
  S.fix(d, s, f); ok(d.current.dim.txt === was, 'fixed');
  d.undo(); ok(d.current.dim.txt === was * 2, 'undone');
  d.redo(); ok(d.current.dim.txt === was, 'redone');
  d.change('x', () => { d.addLayer({ name: 'L', locked: true }); d.add(line('L', { color: 2 })); });
  const r = S.fix(d, { ...s, rules: { ...s.rules, colorByLayer: true } }, S.check(d, { ...s, layers: [], rules: { ...s.rules, colorByLayer: true } }).findings.find((x) => x.code === 'own-color'));
  ok(r.left === 1 && r.changed === 0, 'an object on a locked layer is left and counted', J(r));
}

console.log('== the drawing\'s record: attach, ignore, through DXF and DWG');
{
  const d = new Doc();
  d.change('x', () => { d.addLayer({ name: 'JUNK' }); d.add(line('JUNK')); });
  S.attach(d, { name: 'office.ccstandards' });
  const f = S.check(d, std).findings[0];
  S.ignore(d, f, 'Ana Núñez', '2026-12-08');
  const r = S.check(d, std);
  ok(!r.findings.some((x) => x.key === f.key) && r.ignored[0].user === 'Ana Núñez', 'ignored findings move to the Ignored list');
  const want = J(d.meta.standards);
  for (const [how, make] of [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)], ['DWG', () => { const b = saveDwg(d).bytes; return importDwg(readDwg(b), { versionTag: new TextDecoder().decode(b.subarray(0, 6)) }); }]]) {
    const e = new Doc(); e.load(make());
    ok(J(e.meta.standards) === want, how + ' keeps the attached file and the ignored finding', J(e.meta.standards));
    ok(![...e.blocks.keys()].includes(F.STANDARDS_BLOCK), how + ': the record is not shown as a block');
  }
  S.restore(d, f.key);
  ok(S.check(d, std).findings.some((x) => x.key === f.key), 'restore');
  d.undo(); ok(d.meta.standards.ignored.length === 1, 'restore is undoable');
  S.restore(d, f.key); S.detach(d, 'office.ccstandards');
  ok(!d.meta.standards, 'an empty record is dropped');
}

console.log('== the checks: switches and order, merge');
{
  const d = new Doc();
  d.change('x', () => { d.addLayer({ name: 'WALL', color: 5 }); d.addLayer({ name: 'JUNK' }); });
  const routines = [{ id: 'layers-diff', on: true }, { id: 'layers-extra', on: true }];
  ok(S.check(d, std, { routines }).findings.map((f) => f.code).filter((c) => c.startsWith('layer-')).join() === 'layer-diff,layer-extra', 'findings follow the order of the checks');
  ok(S.check(d, std, { routines: [{ id: 'layers-diff', on: false }] }).findings.every((f) => f.code !== 'layer-diff'), 'a check switched off finds nothing');
  const kept = S.parseStandards(S.writeStandards({ ...std, routines })).standards.routines;
  ok(kept.length === S.ROUTINES.length && kept[0].id === 'layers-diff', 'the file keeps the order as its default');
  const other = S.cleanStandards({ layers: [{ name: 'WALL', color: 2 }, { name: 'JUNK', color: 7 }] });
  const m = S.mergeStandards([std, other]);
  ok(m.layers.find((l) => l.name === 'WALL').color === 1 && S.check(d, m).findings.every((f) => f.code !== 'layer-extra'), 'two files: the first wins, names are joined');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
