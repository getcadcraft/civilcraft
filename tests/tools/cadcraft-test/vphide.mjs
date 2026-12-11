#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vphide.mjs — MW.306 (hide picked objects in one viewport only), in Node: the engine (vphide.js), the draw path (walk.js, plot.js and PDF),
 * undo, copies of a viewport, the file round trip (classes-file.js through DXF R12, DXF 2000, DWG 2000–2018) and untrusted payloads.
 *   node tools/cadcraft-test/vphide.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const I18n = await imp('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const H = await imp('vphide.js');
const F = await imp('classes-file.js');
const { walk, frozenSet, frozenKey } = await imp('walk.js');
const { readDxf, writeDxf } = await imp('dxf.js');
const { writeDxf2000 } = await imp('dxf2000.js');
const { saveDwg } = await imp('dwg-save.js');
const { importDwg } = await imp('dwg-import.js');
const { readDwg } = await imp('dwg/read.js');
const Pl = await imp('plot.js');
const { builtinTable } = await imp('plotstyle.js');
const rec = () => { const r = { strokes: [], texts: [] }; return { r, out: { stroke: (c, ps, lw) => r.strokes.push({ c, n: ps.length }), fill() {}, text: (c) => r.texts.push(c), point() {}, viewport() {} } }; };
const line = (y) => ({ type: 'line', layer: '0', x1: 0, y1: y, x2: 10, y2: y, color: null });

section('hide and show: one undo step each');
const d = new Doc();
let ids;
d.change('seed', () => { ids = [0, 1, 2, 3].map((y) => d.add(line(y)).id); d.setLayouts([{ name: 'A-101', paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0 }, entities: new Map() }]); });
const sheet = d.layouts[0].entities;
let vpA, vpB;
d.change('vps', () => { vpA = d.add({ type: 'viewport', x: 100, y: 150, w: 150, h: 150, cx: 5, cy: 2, s: 5 }, sheet); vpB = d.add({ type: 'viewport', x: 300, y: 150, w: 150, h: 150, cx: 5, cy: 2, s: 5 }, sheet); });
const U0 = d.undoStack.length;
const r1 = H.hideObjects(d, vpA, [ids[0], ids[2]], { map: sheet });
ok(r1.hidden === 2 && r1.total === 2 && d.undoStack.length === U0 + 1, 'two objects hidden in viewport A: one undo step', JSON.stringify(r1));
ok(H.hiddenCount(sheet.get(vpA.id)) === 2 && H.hiddenCount(sheet.get(vpB.id)) === 0, 'the list is on A only; B hides nothing');
ok(H.hiddenIds(d, sheet.get(vpA.id)).sort().join() === [ids[0], ids[2]].sort().join(), 'the list resolves back to those two objects');
ok(d.model.size === 4 && [...d.model.values()].every((e) => !e.hidden), 'the model still holds every object, none changed');
const r1b = H.hideObjects(d, vpA, [ids[0]], { map: sheet });
ok(r1b.hidden === 0 && d.undoStack.length === U0 + 1, 'hiding one already hidden changes nothing and makes no undo step');
d.undo();
ok(H.hiddenCount(sheet.get(vpA.id)) === 0, 'undo: nothing hidden');
d.redo();
ok(H.hiddenCount(sheet.get(vpA.id)) === 2, 'redo: hidden again');
const r2 = H.showObjects(d, vpA, [ids[0]], { map: sheet });
ok(r2.shown === 1 && r2.total === 1 && H.hiddenCount(sheet.get(vpA.id)) === 1, 'show one picked object: one left');
H.showObjects(d, vpA, null, { map: sheet });
ok(!('hid' in sheet.get(vpA.id)), 'show all removes the list');
d.undo();
ok(H.hiddenCount(sheet.get(vpA.id)) === 1, 'show all is one undo step');
ok(H.hideObjects(d, vpA, [999999], { map: sheet }).hidden === 0, 'an object that is not there is ignored');

section('an object with no key gets one in the same undo step');
const d1 = new Doc(); d1.stableKeys = false;
let a1, vp1; d1.change('s', () => { a1 = d1.add(line(0)).id; d1.setLayouts([{ name: 'S', paper: { w: 100, h: 100, unit: 'mm', x0: 0, y0: 0 }, entities: new Map() }]); });
d1.change('v', () => { vp1 = d1.add({ type: 'viewport', x: 50, y: 50, w: 50, h: 50, cx: 0, cy: 0, s: 1 }, d1.layouts[0].entities); });
ok(!d1.model.get(a1).key, 'no key to start with');
const n0 = d1.undoStack.length;
H.hideObjects(d1, vp1, [a1], { map: d1.layouts[0].entities });
ok(!!d1.model.get(a1).key && H.hiddenCount(d1.layouts[0].entities.get(vp1.id)) === 1 && d1.undoStack.length === n0 + 1, 'key given, hidden, one step');
d1.undo();
ok(!d1.model.get(a1).key, 'undo takes the key back too');

section('the draw path: screen and plot');
H.hideObjects(d, vpA, [ids[0], ids[2]], { map: sheet });   // (A hid one; now two)
let w = rec(); walk(d, d.model.values(), w.out, { frozen: frozenSet(sheet.get(vpA.id)) });
ok(w.r.strokes.length === 2, 'walk with A\'s set: 2 of 4 lines', String(w.r.strokes.length));
w = rec(); walk(d, d.model.values(), w.out, { frozen: frozenSet(sheet.get(vpB.id)) });
ok(w.r.strokes.length === 4, 'walk with B\'s set (hides nothing): all 4 lines', String(w.r.strokes.length));
w = rec(); walk(d, d.model.values(), w.out);
ok(w.r.strokes.length === 4, 'the model itself: all 4 lines');
ok(frozenKey(frozenSet(sheet.get(vpA.id))) !== frozenKey(frozenSet(sheet.get(vpB.id))), 'A and B keep separate pictures (different cache keys)');
const dl = Pl.displayList(d, Pl.layoutSheet(d, d.layouts[0]), { style: builtinTable('colour') });
const segs = dl.views.slice(0, 2).map((v) => v.strokes.reduce((n, x) => n + x.prims.length, 0));
ok(segs[0] === 2 && segs[1] === 4, 'plot: viewport A draws 2 lines, B draws 4', JSON.stringify(segs));
const pdf = await Pl.toPdfPages([dl], { title: 't' });
ok(pdf.bytes && pdf.bytes.length > 500, 'and it plots to PDF');
const e = sheet.get(vpA.id);
ok(frozenSet({ ...e, hid: [] }) === null, 'an empty list is no list');

section('copies of a viewport take the list along');
let cp; d.change('copy', () => { cp = d.add({ ...sheet.get(vpA.id), x: 100, y: 20 }, sheet); });
ok(H.hiddenCount(sheet.get(cp.id)) === 2, 'a copy hides the same two objects');
H.showObjects(d, cp, null, { map: sheet });
ok(H.hiddenCount(sheet.get(cp.id)) === 0 && H.hiddenCount(sheet.get(vpA.id)) === 2, 'showing them in the copy leaves the original alone');

section('file round trip: DXF R12, DXF 2000, DWG 2000–2018');
const keysOf = (doc, vp) => H.hiddenOf(vp).slice().sort().join();
const wantKeys = keysOf(d, sheet.get(vpA.id));
const pts = F.classesPayload(d);
ok(pts && pts.every((p) => /^CCCLS:\d+:/.test(p[0]) && p[0].length <= 245 && /^[\x20-\x7e]*$/.test(p[0])), 'payload: ASCII strings of at most 245 characters');
const files = [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)],
  ...['2000', '2004', '2007', '2010', '2013', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' })])];
for (const [label, read] of files) {
  let b;
  try { b = new Doc(); b.load(read()); } catch (err) { ok(false, label + ': reads', err.stack); continue; }
  const vps = b.layouts.flatMap((l) => [...l.entities.values()].filter((x) => x.type === 'viewport'));
  const withH = vps.filter((x) => x.hid && x.hid.length);
  ok(withH.length === 1 && vps.length === 3, label + ': the one viewport with a list comes back, the other two have none', vps.map((x) => (x.hid || []).length).join('/'));
  const mine = vps.find((x) => x.x === 100 && x.y === 150);
  ok(mine && keysOf(b, mine) === wantKeys, label + ': the same keys on viewport A', mine && keysOf(b, mine));
  const back = H.hiddenIds(b, mine).map((id) => b.model.get(id)).map((x) => x.y1).sort().join();
  ok(back === '0,2', label + ': and they are the same two objects (the lines at y 0 and 2)', back);
  if (label === 'DWG 2018') {
    const x = new Doc(); x.load(read());
    const m2 = [...x.layouts[0].entities.values()].find((v) => v.type === 'viewport' && v.x === 100 && v.y === 150);
    const rr = rec(); walk(x, x.model.values(), rr.out, { frozen: frozenSet(m2) });
    ok(rr.r.strokes.length === 2, 'read back: that viewport draws 2 lines; the other draws 4', String(rr.r.strokes.length));
  }
}
// an old file (no list anywhere): nothing is written
const plain = new Doc(); plain.change('p', () => plain.add(line(0)));
ok(F.classesPayload(plain) === null && !writeDxf(plain).text.includes('CCCLS'), 'no list, no classes: no block written, the file is as before');

section('untrusted payloads');
const bad = (js) => F.classesFromPayload([{ cc: ['CCCLS:1:' + JSON.stringify(js)] }]);
const got = bad({ format: 'cadcraft-classes', version: 1, vh: [{ layout: 'X', i: 0, x: 1, y: 1, w: 1, h: 1, hid: ['ok1', 'bad key!', 5, 'ok1', '../x', 'n' + 'a'.repeat(60)] }, { layout: 3, i: 0, hid: ['x'] }, { layout: 'Y', i: -1, hid: ['x'] }, null] });
ok(got && got.vh.length === 1 && got.vh[0].hid.join() === 'ok1', 'only valid, unique keys of well-formed entries survive', JSON.stringify(got && got.vh));
ok(H.cleanHid('x') === null && H.cleanHid([]) === null && H.cleanHid({}) === null, 'a non-list is dropped');
ok(H.cleanHid(Array.from({ length: 30000 }, (_, i) => 'k' + i)).length === H.MAX_HID, 'the list is capped at ' + H.MAX_HID);
const e9 = F.classesFromPayload([{ cc: ['CCCLS:1:{"format":"cadcraft-classes","version":1,"vh":"nope"}'] }]);
ok(e9 && e9.vh.length === 0, 'vh that is not a list: ignored');

section('scale: thousands of hidden objects');
const dbig = new Doc();
let bigIds, bvp; dbig.change('s', () => { bigIds = []; for (let i = 0; i < 5000; i++) bigIds.push(dbig.add(line(i)).id); dbig.setLayouts([{ name: 'S', paper: { w: 100, h: 100, unit: 'mm', x0: 0, y0: 0 }, entities: new Map() }]); });
dbig.change('v', () => { bvp = dbig.add({ type: 'viewport', x: 50, y: 50, w: 50, h: 50, cx: 0, cy: 0, s: 1 }, dbig.layouts[0].entities); });
const t0 = Date.now();
H.hideObjects(dbig, bvp, bigIds.slice(0, 4000), { map: dbig.layouts[0].entities });
const wb = rec(); walk(dbig, dbig.model.values(), wb.out, { frozen: frozenSet(dbig.layouts[0].entities.get(bvp.id)) });
ok(wb.r.strokes.length === 1000 && Date.now() - t0 < 3000, '4000 of 5000 hidden: 1000 drawn, in ' + (Date.now() - t0) + ' ms');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
