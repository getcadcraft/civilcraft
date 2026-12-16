#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-fx1026-1027.mjs — 0.15 FX.1026 (a part's bodies list and balloons on bodies) and FX.1027 (assistant tools: notes, balloons, weld symbols,
 * alignment lines, drawing_export). A part with five bodies: two identical plates (40 x 20 x 10), one other plate (60 x 20 x 5), two identical pins.
 *   node tools/partcraft-test/test-fx1026-1027.mjs
 */
import { partModules, PartSession } from '../cli/headless/part.mjs';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/partcraft/dev/');
const m = await partModules();
const imp = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const FE = await imp('feature-edit.js'), DT = await imp('drawing-tools.js'), BL = await imp('drawing-body-list.js'), D = await imp('drawing.js'), DDM = await imp('drawing-dims.js'), DI = await imp('drawing-items.js');
const { checkSchema } = await import(pathToFileURL(path.join(ROOT, 'lib/pyhost/schema.js')).href);
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const TOOLS = [...FE.TOOL_DEFS, ...DT.DRAWING_TOOL_DEFS];
const written = [];
const fresh = (extra = {}) => {
  const s = new PartSession(m.P.newPart('T'), m);
  const ctx = { prefix: 'Assistant: ', part: () => s.part, regen: () => s.regen(), built: async () => {},
    commit: (label, fn) => { s.hist.push(s.part, label); return fn(); }, change: (label, fn) => { s.hist.push(s.part, label); return fn(); },
    revert: async () => { s.undo(1, { any: true }); s.hist.redoStack.length = 0; }, ...extra };
  const call = async (name, a = {}) => { const d = TOOLS.find((x) => x.name === name); if (!d) throw new Error('no tool ' + name); const p = checkSchema(d.inputSchema, a); if (p.length) throw new Error('schema: ' + p.join(' ')); return d.exec(ctx, a); };
  const fails = async (name, a, re, msg) => { let e = null; try { await call(name, a); } catch (x) { e = x; } ok(e && re.test(e.message), msg + ' refused (' + (e ? e.message : 'no error') + ')'); };
  return { s, ctx, call, fails };
};
async function fiveBodies(T) {
  const plate = async (x, w, h, depth) => {
    const r = await T.call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [x, 0], opposite: [x + w, h] }] });
    await T.call('feature_add', { kind: 'extrude', inputs: { sketch: r.feature.name || r.feature.id, depth } });
  };
  await plate(0, 40, 20, 10); await plate(60, 40, 20, 10); await plate(120, 60, 20, 5); await plate(200, 8, 8, 30); await plate(230, 8, 8, 30);
}

section('FX.1026: the bodies list');
{
  const T = fresh();
  await fiveBodies(T);
  const r = T.s.regen();
  const groups = BL.bodyGroups(T.s.part, r);
  ok(groups.length === 3, 'five bodies in three lines', groups.map((g) => g.qty));
  ok(groups.find((g) => g.qty === 2 && Math.abs(g.size[0] - 40) < 0.01), 'two identical 40 x 20 x 10 plates counted together');
  ok(groups.filter((g) => g.qty === 2).length === 2 && groups.filter((g) => g.qty === 1).length === 1, 'two pairs and one single');
  ok(groups.every((g, i) => g.item === i + 1), 'item numbers 1..n in order');
  const rows = BL.bodyListRows(T.s.part, r);
  ok(rows.length === 4 && rows[0].length === 6 && rows[1][1] === '2', 'the table: header + 3 lines, qty column', rows[1]);
  const nums = BL.bodyNumbers(T.s.part, r);
  ok(nums.size === 5 && new Set(nums.values()).size === 3, 'every body has an item number, shared by identical ones');
  // mass
  T.s.part.material = { name: 'Steel', density: 7.85 };
  const g2 = BL.bodyGroups(T.s.part, T.s.regen());
  const plate = g2.find((g) => g.qty === 2 && Math.abs(g.size[0] - 40) < 0.01);
  ok(plate && Math.abs(plate.grams - 40 * 20 * 10 * 7.85 / 1000) < 0.05, 'mass of one plate from volume x density: ' + plate?.grams);
  ok(BL.bodyListRows(T.s.part, T.s.regen())[1][5].endsWith(' g'), 'mass written in grams');
  // one body: no list
  const one = fresh();
  await one.call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [10, 10] }] });
  await one.call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 10 } });
  ok(BL.bodyListRows(one.s.part, one.s.regen()).length === 0, 'a part with one body has no bodies list');
}

section('FX.1026: balloons that point at bodies');
{
  const T = fresh();
  await fiveBodies(T);
  const r = T.s.regen(), part = T.s.part;
  const basis = D.VIEWS.front;
  const ids = BL.bodyGroups(part, r).flatMap((g) => g.ids);
  const hit = BL.bodyPointInView(part, r, ids[0], basis);
  ok(hit && hit.uv.length === 2, 'a point on a body seen in the front view', hit);
  const o = [hit.point[0] + 0, hit.point[1], 500], got = BL.bodyHit(part, r, o, [0, 0, -1]);
  ok(got && got.id === ids[0], 'a ray from the viewer meets that body first', got?.id);
  // the tool
  part.drawing = { section: null, detail: null, notes: [], rings: true };
  const out = await T.call('drawing_describe');
  ok(out.bodies.length === 3 && out.bodies[0].ids.length >= 1, 'drawing_describe lists the bodies list', out.bodies);
  const b = await T.call('drawing_item_add', { kind: 'balloon', view: 'front', body: ids[0] });
  ok(b.item && b.kind === 'balloon', 'balloon added on a body');
  const bb = T.s.part.drawing.items.find((q) => q.id === b.item);
  ok(bb.body === ids[0] && bb.p.length === 3, 'it keeps the body id and a point on it');
  await T.fails('drawing_item_add', { kind: 'balloon', view: 'front', body: 'f999' }, /not a body/, 'a balloon on a body that is not there');
  await T.fails('drawing_item_add', { kind: 'balloon', view: 'nope', body: ids[0] }, /needs "view"/, 'a balloon on a view that is not there');
  // file reader keeps it
  const back = m.P.readPart(JSON.parse(JSON.stringify(T.s.part)));
  ok(back.drawing.items.some((q) => q.kind === 'balloon' && q.body === ids[0]), 'the file reader keeps a balloon on a body');
  // composing: the number is the line of the bodies list
  const data = D.meshViews(r.mesh, { M: m.man });
  const sheet = D.composeSheet(data, { name: 'T', drawing: T.s.part.drawing, model: DDM.dimModel(T.s.part, r, null) });
  const ent = sheet.items.find((q) => q.kind === 'balloon');
  const want = String(BL.bodyNumbers(part, r).get(ids[0]));
  ok(ent && ent.text === want && !ent.lost && ent.body === ids[0], 'the balloon on the sheet shows the item number ' + want, ent && { text: ent.text, lost: ent.lost });
  ok(ent && ent.box && ent.anchor, 'it has a box and an anchor point');
  // a second balloon on an identical body shows the same number
  const twin = BL.bodyGroups(part, r).find((g) => g.ids.length === 2).ids;
  await T.call('drawing_item_add', { kind: 'balloon', view: 'front', body: twin[1] });
  const sheet2 = D.composeSheet(data, { name: 'T', drawing: T.s.part.drawing, model: DDM.dimModel(T.s.part, r, null) });
  const nums = sheet2.items.filter((q) => q.kind === 'balloon').map((q) => q.text);
  ok(nums.length === 2, 'two balloons composed', nums);
  // body gone: ? and lost
  const dr = JSON.parse(JSON.stringify(T.s.part.drawing)); dr.items[0].body = 'f777';
  const s3 = D.composeSheet(data, { name: 'T', drawing: dr, model: DDM.dimModel(T.s.part, r, null) });
  ok(s3.items.find((q) => q.kind === 'balloon').lost === true, 'a balloon whose body is gone is marked lost');
  // reader refuses a bad body id
  const bad = JSON.parse(JSON.stringify(T.s.part)); bad.drawing.items[0].body = 'x; drop';
  let err = null; try { m.P.readPart(bad); } catch (e) { err = e; }
  ok(err, 'a balloon with a bad body id is refused by the file reader');
  // the bodies list as a table
  const tl = await T.call('drawing_item_add', { kind: 'bodies_list', at: [10, 200] });
  ok(tl.lines === 3, 'bodies list placed as a table with 3 lines', tl);
  const one = fresh();
  await one.call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [10, 10] }] });
  await one.call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 10 } });
  one.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  await one.fails('drawing_item_add', { kind: 'bodies_list' }, /fewer than two bodies/, 'a bodies list for a one-body part');
}

section('FX.1027: notes, leaders, weld symbols, alignment lines');
{
  const T = fresh();
  await fiveBodies(T);
  T.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  const n = await T.call('drawing_item_add', { kind: 'note', sheet: 's1', at: [30, 40], text: 'Break all edges\nDeburr', bold: true });
  const note = T.s.part.drawing.items.find((q) => q.id === n.item);
  ok(note.kind === 'note' && note.s.includes('\\P') && note.bold, 'a note with two lines');
  await T.fails('drawing_item_add', { kind: 'note' }, /needs "text"/, 'a note without text');
  await T.fails('drawing_item_add', { kind: 'note', sheet: 's9', text: 'x' }, /no sheet/, 'a note on a missing sheet');
  const l = await T.call('drawing_item_add', { kind: 'leader', view: 'front', at: [5, 5], off: [15, 10], text: 'R2 typical' });
  ok(T.s.part.drawing.items.find((q) => q.id === l.item).head === 'arrow', 'a leader with an arrow');
  const w = await T.call('drawing_item_add', { kind: 'weld', view: 'front', at: [0, 0], arrow: { type: 'fillet', size: '6' }, field: true, tail: 'GMAW' });
  const sym = T.s.part.drawing.notes.find((q) => q.id === w.item);
  ok(sym.kind === 'weld' && sym.arrow.type === 'fillet' && sym.field === true, 'a fillet weld symbol with the field flag');
  await T.fails('drawing_item_add', { kind: 'weld', view: 'front' }, /needs "arrow" or "other"/, 'a weld symbol with no side');
  const g = await T.call('drawing_item_add', { kind: 'guide', sheet: 's1', a: [20, 20], b: [220, 20], spacing: 'even' });
  ok(T.s.part.drawing.items.find((q) => q.id === g.item).kind === 'guide', 'an alignment line');
  await T.fails('drawing_item_add', { kind: 'guide', sheet: 's1', a: [20, 20], b: [20, 20] }, /not valid/, 'a zero length alignment line');
  const n2 = await T.call('drawing_item_add', { kind: 'note', sheet: 's1', at: [60, 80], text: 'A', on: g.item, t: 0.25 });
  const q2 = T.s.part.drawing.items.find((q) => q.id === n2.item);
  ok(q2.on === g.item && q2.t === 0.25, 'a note put on the line at t 0.25');
  await T.fails('drawing_item_add', { kind: 'note', sheet: 's1', at: [60, 80], text: 'A', on: 'a999' }, /no alignment line/, 'a note on a line that is not there');
  const w2 = await T.call('drawing_item_add', { kind: 'weld', view: 'front', at: [0, 0], other: { type: 'v' }, on: g.item, t: 0.8 });
  ok(T.s.part.drawing.notes.find((q) => q.id === w2.item).on === g.item, 'a weld symbol on the line');
  const d = await T.call('drawing_describe');
  ok(d.items.length === 4 && d.symbols.length === 2 && d.symbols.every((s) => s.kind === 'weld'), 'describe lists items and symbols: ' + d.items.length + ' / ' + d.symbols.length);
  const back = m.P.readPart(JSON.parse(JSON.stringify(T.s.part)));
  ok(back.drawing.items.length === 4 && back.drawing.notes.length === 2, 'the file reader keeps them all');
  // settle with a composed sheet: the two items end on the line
  const r = T.s.regen();
  const data = D.meshViews(r.mesh, { M: m.man });
  const T2 = fresh({ compose: async (dd) => (d2, sid) => D.composeSheet(data, { name: 'T', drawing: d2, sheetId: sid, model: DDM.dimModel(T2.s.part, T2.s.regen(), null) }) });
  await fiveBodies(T2);
  T2.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  const g2 = await T2.call('drawing_item_add', { kind: 'guide', sheet: 's1', a: [30, 30], b: [230, 30] });
  await T2.call('drawing_item_add', { kind: 'note', sheet: 's1', at: [100, 100], text: 'Item', on: g2.item, t: 0.5 });
  const sh = D.composeSheet(D.meshViews(T2.s.regen().mesh, { M: m.man }), { name: 'T', drawing: T2.s.part.drawing, model: DDM.dimModel(T2.s.part, T2.s.regen(), null) });
  const e = sh.items.find((q) => q.kind === 'note');
  const cy = (e.box[1] + e.box[3]) / 2;
  ok(Math.abs(cy - 30) < 0.01 && Math.abs(e.box[0] - 130) < 0.01, 'the note stands on the line: left middle at (130, 30)', e.box);
  await T.call('drawing_item_delete', { item: g.item });
  ok(!T.s.part.drawing.items.find((q) => q.id === n2.item).on, 'deleting the line frees what sat on it');
  await T.call('drawing_item_delete', { item: w.item });
  ok(T.s.part.drawing.notes.length === 1, 'a weld symbol deleted');
  await T.fails('drawing_item_delete', { item: 'a9999' }, /no note, balloon or symbol/, 'a delete of something that is not there');
  const before = T.s.hist.undoStack.length;
  await T.call('drawing_item_add', { kind: 'note', text: 'u' });
  ok(T.s.hist.undoStack.length === before + 1, 'one undo step for an item');
}

section('FX.1027: drawing_export');
{
  const T = fresh({ allowed: (g) => g !== 'blocked', files: async (f, sid) => [{ name: 'x.' + f, bytes: new Uint8Array([1, 2, 3]), mime: 'application/octet-stream', sid }], write: async (f, a) => { written.push([f.name, a.path || null]); return a.path ? { path: a.path } : { downloaded: f.name }; } });
  await fiveBodies(T);
  await T.fails('drawing_export', { format: 'pdf' }, /no drawing yet/, 'an export with no drawing');
  T.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  const r = await T.call('drawing_export', { format: 'pdf' });
  ok(r.bytes === 3 && r.downloaded === 'x.pdf', 'pdf: bytes counted, downloaded', r);
  const r2 = await T.call('drawing_export', { format: 'dxf', sheet: 's1', path: '/tmp/a.dxf' });
  ok(r2.path === '/tmp/a.dxf' && written.length === 2, 'dxf to a path');
  await T.fails('drawing_export', { format: 'svg', path: '/tmp/a.pdf' }, /ends in \.svg/, 'a wrong extension');
  await T.fails('drawing_export', { format: 'svg', sheet: 's7' }, /no sheet/, 'a sheet that is not there');
  const B = fresh({ allowed: () => false, files: async () => [] });
  B.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  await B.fails('drawing_export', { format: 'pdf' }, /Export permission/, 'no export permission');
}

section('FX.1026: the file reader still takes assembly balloons');
{
  const items = [];
  const d = { items: [{ id: 'a1', kind: 'balloon', view: 'front', inst: 'i1', p: [0, 0, 0], at: [1, 1], off: [5, 5] }, { id: 'a2', kind: 'balloon', view: 'front', body: 'f3@f5#1', p: [0, 0, 0], at: [1, 1], off: [5, 5] }] };
  const out = {};
  DI.readItems(d, out);
  ok(out.items.length === 2 && out.items[0].inst === 'i1' && out.items[1].body === 'f3@f5#1', 'an assembly balloon (inst) and a body balloon (body) both read');
  void items;
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
