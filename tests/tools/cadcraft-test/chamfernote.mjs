#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** chamfernote.mjs — MW.336 chamfer notes in Node: measuring, the four writings, placing (leader, along), following the chamfer, one undo step, the file round trip.
 *  node tools/cadcraft-test/chamfernote.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(a), Math.abs(b));
const I18n = await imp('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const N = await imp('chamfernote.js');
const Cmd = await imp('chamfernote-cmd.js');
const F = await imp('classes-file.js');
const { readDxf, writeDxf } = await imp('dxf.js'), { writeDxf2000 } = await imp('dxf2000.js');
const { saveDwg } = await imp('dwg-save.js'), { importDwg } = await imp('dwg-import.js'), { readDwg } = await imp('dwg/read.js');
const num = Cmd.lengthWriter(new Doc());
const line = (x1, y1, x2, y2) => ({ type: 'line', layer: '0', x1, y1, x2, y2 });
function corner(chA, chB, F1 = [0, 0], F2 = [10, 10]) {
  const d = new Doc(); const ids = {};
  d.change('s', () => { ids.a = d.add(line(F1[0], F1[1], chA[0], chA[1])).id; ids.c = d.add(line(chA[0], chA[1], chB[0], chB[1])).id; ids.b = d.add(line(chB[0], chB[1], F2[0], F2[1])).id; });
  return { d, ids };
}

section('measuring');
{ const { d, ids } = corner([8, 0], [10, 2]);
  const m = N.chamferAt(d, ids.c, null);
  ok(m.ok && near(m.d1, 2) && near(m.d2, 2) && near(m.angle, 45) && near(m.len, Math.SQRT2 * 2) && near(m.V.x, 10) && near(m.V.y, 0), '90 degree corner, legs 2 and 2: angle 45', JSON.stringify(m));
  const T = (fmt, mult = 'x') => N.chamferText(m, { fmt, mult }, num);
  ok(T('multx').text === '2 x 45°', 'distance and angle: 2 x 45°', T('multx').text);
  ok(T('multx', '×').text === '2 × 45°', 'with the multiplication sign: 2 × 45°');
  ok(T('multxy').text === '2 x 2', 'two distances: 2 x 2');
  ok(T('c').text === 'C2' && !T('c').fell, 'C and the distance: C2');
  ok(T('lenang').text === '2.83 / 45°', 'length and angle: 2.83 / 45°', T('lenang').text); }
{ const { d, ids } = corner([7, 0], [10, 2]);
  const m = N.chamferAt(d, ids.c, null), T = (fmt) => N.chamferText(m, { fmt, mult: 'x' }, num);
  ok(near(m.d1, 3) && near(m.d2, 2) && near(m.angle, Math.atan2(2, 3) * 180 / Math.PI), 'unequal legs 3 and 2, the angle is taken from the longer leg', JSON.stringify([m.d1, m.d2, m.angle]));
  ok(T('multx').text === '3 x 33.69°', 'written 3 x 33.69°', T('multx').text);
  ok(T('c').text === '3 x 2' && T('c').fell, 'C needs equal legs: written as 3 x 2 and says so'); }
{ const { d, ids } = corner([2, 0], [1, Math.sqrt(3)], [10, 0], [5, 5 * Math.sqrt(3)]);   // sides at 60 degrees
  const m = N.chamferAt(d, ids.c, null);
  ok(m.ok && near(m.d1, 2, 1e-9) && near(m.d2, 2, 1e-9) && near(m.angle, 60, 1e-9), 'a 60 degree corner with legs 2 and 2: angle 60', JSON.stringify([m.d1, m.d2, m.angle])); }
{ // a chamfer in a polyline: a closed rectangle 10 x 6 with one corner cut 2 x 2
  const d = new Doc(); let id;
  d.change('p', () => { id = d.add({ type: 'poly', layer: '0', closed: true, pts: [[0, 0], [8, 0], [10, 2], [10, 6], [0, 6]].map(([x, y]) => ({ x, y, b: 0 })) }).id; });
  const m = N.chamferAt(d, id, { x: 9.1, y: 1.0 });
  ok(m.ok && near(m.d1, 2) && near(m.d2, 2) && m.ref.i === 1, 'a chamfer piece of a closed polyline, picked near it', JSON.stringify(m.ref));
  ok(!N.chamferAt(d, id, { x: 5, y: 0.1 }).ok || N.chamferAt(d, id, { x: 5, y: 0.1 }).d1 > 0, 'another piece of the same polyline is measured as its own corner, or refused'); }
{ const d = new Doc(); let a; d.change('s', () => { a = d.add(line(0, 0, 5, 5)).id; });
  ok(N.chamferAt(d, a, null).code === 'nosides', 'a lone line has no sides: refused in words'); }
{ const { d, ids } = corner([8, 0], [10, 0], [0, 0], [20, 0]);
  ok(N.chamferAt(d, ids.c, null).ok === false, 'sides that are parallel (a straight run) are refused'); }
{ const d = new Doc(); let c; d.change('s', () => { c = d.add({ type: 'circle', layer: '0', cx: 0, cy: 0, r: 1 }).id; });
  ok(N.chamferAt(d, c, null).code === 'notline', 'a circle is not a chamfer'); }

section('placing: a leader or along the chamfer, one undo step, keys');
{ const { d, ids } = corner([8, 0], [10, 2]);
  const u0 = d.undoStack.length, m = N.chamferAt(d, ids.c, null);
  const nid = Cmd.placeNote(d, m, { fmt: 'multx', mult: 'x', place: 'leader' });
  const note = d.get(nid);
  ok(d.undoStack.length === u0 + 1, 'one undo step (keys for the chamfer and its sides are in the same step)');
  ok(note.type === 'mleader' && note.s === '2 x 45°', 'a multileader with the text 2 x 45°', JSON.stringify([note.type, note.s]));
  ok(near(note.pts[0].x, 9) && near(note.pts[0].y, 1), 'its tip is the middle of the chamfer');
  ok(note.pts[1].x > 9 && note.pts[1].y < 1 + 1e-9, 'it goes out toward the cut-off corner, away from the part');
  ok([ids.a, ids.b, ids.c].every((id) => /^[A-Za-z0-9._-]+$/.test(d.get(id).key || '')), 'the chamfer and both sides have keys');
  const ref = N.readNoteXd(note);
  ok(ref && ref.key === d.get(ids.c).key && ref.keys.length === 3 && ref.fmt === 'multx', 'the note keeps which chamfer it belongs to', JSON.stringify(ref));
  d.undo(); ok(!d.get(nid) && !d.get(ids.c).key === !d.get(ids.c).key, 'undo takes the note away'); d.redo();
  const nid2 = Cmd.placeNote(d, N.chamferAt(d, ids.c, null), { fmt: 'c', mult: 'x', place: 'along' });
  const t2 = d.get(nid2);
  ok(t2.type === 'text' && t2.s === 'C2' && near(Math.abs(Math.sin(t2.rot)), Math.SQRT1_2, 1e-9) && Math.cos(t2.rot) > 0, 'along the chamfer: a text turned to the chamfer, readable left to right', JSON.stringify([t2.type, t2.s, t2.rot]));
}

section('the note follows the chamfer');
{ const { d, ids } = corner([8, 0], [10, 2]);
  const nid = Cmd.placeNote(d, N.chamferAt(d, ids.c, null), { fmt: 'multx', mult: 'x', place: 'leader' });
  const u0 = d.undoStack.length;
  // the corner changes: the chamfer's far end and the vertical side move to cut 3 from the top
  d.change('edit', () => { d.update(ids.c, { ...d.get(ids.c), x1: 7, y1: 0 }); d.update(ids.a, { ...d.get(ids.a), x2: 7, y2: 0 }); });
  ok(d.get(nid).s === '3 x 33.69°', 'moving the chamfer end: the text becomes 3 x 33.69°', d.get(nid).s);
  ok(d.undoStack.length === u0 + 1, 'the text change is inside the same undo step');
  d.undo(); ok(d.get(nid).s === '2 x 45°', 'undo brings both the corner and the text back', d.get(nid).s);
  d.change('other', () => { d.add(line(50, 50, 60, 60)); });
  ok(d.get(nid).s === '2 x 45°', 'drawing something else leaves the note alone');
  d.change('del', () => { d.remove ? d.remove(ids.c) : d.delete(ids.c); });
  ok(d.get(nid).s === '2 x 45°', 'when the chamfer is erased the note keeps its last text'); }

section('settings');
{ const s = N.cleanMech({ fmt: 'junk', mult: '*', place: 5 });
  ok(s.fmt === 'multx' && s.mult === 'x' && s.place === 'leader', 'untrusted settings are cleaned to the defaults', JSON.stringify(s));
  ok(N.readNoteXd({ xd: { CADCRAFT_CHAMFERNOTE: [[1000, 'CN1'], [1000, '../x'], [1070, 0], [1000, 'multx'], [1000, 'x']] } }) === null, 'a note with a bad key in its data is ignored');
  ok(N.readNoteXd({ xd: { CADCRAFT_CHAMFERNOTE: [[1000, 'ZZ']] } }) === null, 'unknown data is ignored'); }

section('file round trip: settings and notes through DXF R12, DXF 2000, DWG 2000-2018');
{ const { d, ids } = corner([8, 0], [10, 2]);
  d.meta.mech = { fmt: 'c', mult: '×', place: 'along' };
  const nid = Cmd.placeNote(d, N.chamferAt(d, ids.c, null), { fmt: 'multx', mult: '×', place: 'leader' });
  const pts = F.classesPayload(d);
  ok(pts && pts.length >= 1, 'the settings travel in the classes payload');
  for (const [label, read] of [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)], ...['2000', '2007', '2013', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' })])]) {
    let b; try { b = new Doc(); b.load(read()); } catch (err) { ok(false, label + ': reads', err.stack); continue; }
    ok(JSON.stringify(b.meta.mech) === JSON.stringify({ fmt: 'c', mult: '×', place: 'along' }), label + ': the note settings come back', JSON.stringify(b.meta.mech));
    const notes = [...b.model.values()].filter((e) => e.xd && e.xd.CADCRAFT_CHAMFERNOTE);
    if (label.startsWith('DXF')) {   // a DXF has no multileader of its own: the leader and the text come back as separate objects, without the link
      const texts = [...b.model.values()].filter((e) => (e.type === 'text' || e.type === 'mtext' || e.s) && String(e.s || e.text || '').includes('45°'));
      ok(texts.length >= 1, label + ': the text of the note comes back', JSON.stringify([...b.model.values()].map((e) => e.type)));
      continue;
    }
    ok(notes.length === 1 && notes[0].s === '2 × 45°', label + ': the note comes back with its text and its link', JSON.stringify(notes.map((n) => [n.type, n.s])));
    const lines = [...b.model.values()].filter((e) => e.type === 'line').sort((p, q) => p.x1 - q.x1);
    const ch = lines.find((l) => near(l.x1, 8) && near(l.y1, 0) && near(l.x2, 10));
    if (ch && notes.length) {
      b.change('edit', () => { b.update(ch.id, { ...ch, x1: 7 }); const a = lines.find((l) => near(l.x2, 8) && near(l.y2, 0)); if (a) b.update(a.id, { ...a, x2: 7 }); });
      ok([...b.model.values()].find((e) => e.xd?.CADCRAFT_CHAMFERNOTE).s === '3 × 33.69°', label + ': after reopening, the note still follows its chamfer', [...b.model.values()].find((e) => e.xd?.CADCRAFT_CHAMFERNOTE).s);
    }
  }
  // a drawing with no notes and no settings: nothing new in the file
  const plain = new Doc(); plain.change('p', () => plain.add(line(0, 0, 1, 1)));
  ok(F.classesPayload(plain) === null, 'no notes, no settings: the file is as before');
}

section('quick dimension on a block (not exploded): outline, holes, insertion point');
{ const D = await imp('dims-ors.js');
  const d = new Doc(); let insId;
  d.change('b', () => {
    d.defineBlock({ name: 'PLATE', base: { x: 0, y: 0 }, entities: [{ type: 'poly', layer: '0', closed: true, pts: [[0, 0], [40, 0], [40, 20], [0, 20]].map(([x, y]) => ({ x, y, b: 0 })) }, { type: 'circle', layer: '0', cx: 8, cy: 10, r: 3 }, { type: 'circle', layer: '0', cx: 32, cy: 10, r: 3 }] });
    insId = d.add({ type: 'insert', layer: '0', block: 'PLATE', x: 100, y: 50, sx: 2, sy: 2, rot: 0 }).id;
  });
  const ents = [d.get(insId)], pts = D.qdimPoints(ents, d.blocks), cur = D.qdimCurves(ents, d.blocks);
  const has = (x, y) => pts.some((p) => near(p.x, x) && near(p.y, y));
  ok(has(100, 50) && has(100, 50) && has(180, 50) && has(180, 90) && has(100, 90), 'points: the insertion point and the four corners of the placed outline (scaled 2)', JSON.stringify(pts.length));
  ok(has(116, 70) && has(164, 70), 'points: the centers of the two holes, placed');
  ok(cur.length === 2 && near(cur[0].r, 6) && near(cur[1].c.x, 164), 'curves: the two holes with their size placed (radius 6)', JSON.stringify(cur));
  const unevenId = (() => { let i; d.change('u', () => { i = d.add({ type: 'insert', layer: '0', block: 'PLATE', x: 0, y: 0, sx: 2, sy: 1, rot: 0 }).id; }); return i; })();
  ok(D.qdimCurves([d.get(unevenId)], d.blocks).length === 0, 'a block scaled unevenly: no hole circles (they are no longer circles)');
  const plan = D.planQdim('continuous', { points: pts, curves: cur }, { loc: { x: 140, y: 20 }, rot: 0, st: d.current.dim });
  ok(plan.length >= 3 && plan.every((x) => x.kind === 'linear'), 'a continuous quick dimension of the block makes linear dimensions without exploding it', String(plan.length));
  const n0 = d.model.size; ok(d.get(insId).type === 'insert' && d.model.size === n0, 'the block is still one insert');
  const rad = D.planQdim('diameter', { points: [], curves: cur }, { loc: { x: 140, y: 60 }, st: d.current.dim });
  ok(rad.length === 2 && rad.every((x) => x.kind === 'diameter'), 'diameter mode dimensions both holes', String(rad.length));
}

section('a chamfer between a line and an arc (the arc side is its tangent at the shared end)');
{ // the clean case: bottom side is an arc whose tangent at its end is horizontal; right side is a vertical line; chamfer between them
  const e = new Doc(); const w = {};
  e.change('s', () => {
    w.arc = e.add({ type: 'arc', layer: '0', cx: 0, cy: 10, r: 10, a0: Math.PI, a1: 1.5 * Math.PI }).id;   // ends at (0,0), heading +x there
    w.c = e.add(line(0, 0, 2, 2)).id;     // 45 degrees up
    w.v = e.add(line(2, 2, 2, 12)).id;    // vertical side: the tangent y=0 meets x=2 at the corner (2,0)
  });
  const m = N.chamferAt(e, w.c, null);
  ok(m.ok && near(m.V.x, 2) && near(m.V.y, 0), 'arc and line: the corner is where the arc tangent meets the line', JSON.stringify(m.V));
  ok(m.ok && near(m.d1, 2) && near(m.d2, 2) && near(m.angle, 45), 'arc and line: 2 x 45° read along the tangent', JSON.stringify([m.d1, m.d2, m.angle]));
  const nid = Cmd.placeNote(e, m, { fmt: 'multx', mult: 'x', place: 'leader' });
  ok(e.get(nid).s === '2 x 45°', 'the note for a line-arc chamfer reads 2 x 45°', e.get(nid).s);
  // the arc's own end moves (the arc changes): the note follows
  e.change('edit', () => { e.update(w.c, { ...e.get(w.c), x1: 0, y1: 0, x2: 3, y2: 3 }); e.update(w.v, { ...e.get(w.v), x1: 3, y1: 3, x2: 3, y2: 12 }); });
  ok(e.get(nid).s === '3 x 45°', 'when the corner grows the line-arc note follows: 3 x 45°', e.get(nid).s);
}

section('Mechanical settings: decimals and the count before a note');
{ const { d, ids } = corner([8, 0], [10.25, 2.25], [0, 0], [10.25, 10]);
  const m = N.chamferAt(d, ids.c, null);
  ok(N.cleanMech({ fmt: 'c', dec: 3, count: true }).dec === 3 && N.cleanMech({ dec: 12 }).dec === undefined && N.cleanMech({}).count === undefined, 'cleanMech keeps decimals 0-8 and the count flag only when set');
  ok(JSON.stringify(N.cleanMech({ dec: -1, count: 'yes' })) === JSON.stringify({ fmt: 'multx', mult: 'x', place: 'leader' }), 'a bad decimals or count value is dropped');
  ok(N.countPrefix(4, 'x') === '4x ' && N.countPrefix(4, '×') === '4 × ' && N.countPrefix(1, 'x') === '' && N.countPrefix(0, 'x') === '' && N.countPrefix(1.5, 'x') === '', 'the count before a note: 4x, 4 ×, nothing for 1');
  const w0 = Cmd.lengthWriter(d, { dec: 0 }), w3 = Cmd.lengthWriter(d, { dec: 3 }), wd = Cmd.lengthWriter(d, {});
  ok(w0(2.25) === '2' && w3(2.25) === '2.25' && w3(2.1234567) === '2.123' && wd(2.126) === '2.13', 'note decimals: its own, or the dimensions\' when not set');
  const id4 = Cmd.placeNote(d, m, { fmt: 'multxy', mult: 'x', place: 'leader', dec: 3 }, 4);
  ok(d.get(id4).s === '4x 2.25 x 2.25', 'placed with count 4: "4x 2.25 x 2.25"', d.get(id4).s);
  const r = N.readNoteXd(d.get(id4));
  ok(r && r.n === 4, 'the count is kept in the note\'s data', JSON.stringify(r && r.n));
  d.meta.mech = { fmt: 'multxy', dec: 1 };
  d.change('edit', () => { const c = d.get(ids.c), a = d.get(ids.a); d.update(ids.c, { ...c, x1: 7.5 }); d.update(ids.a, { ...a, x2: 7.5 }); });
  ok(d.get(id4).s === '4x 2.8 x 2.3', 'the count stays and the note decimals apply when the chamfer changes', d.get(id4).s);
}

section('quick dimensions on a block follow it (MW.336)');
{ await imp('dims-ors-cmd.js');
  const A = await imp('dims-assoc.js'), D = await imp('dims-ors.js');
  const d = new Doc(); let insId; const dimIds = [];
  d.change('b', () => {
    d.defineBlock({ name: 'PLATE', base: { x: 0, y: 0 }, entities: [{ type: 'poly', layer: '0', closed: true, pts: [[0, 0], [40, 0], [40, 20], [0, 20]].map(([x, y]) => ({ x, y, b: 0 })) }, { type: 'circle', layer: '0', cx: 8, cy: 10, r: 3 }, { type: 'circle', layer: '0', cx: 32, cy: 10, r: 3 }] });
    insId = d.add({ type: 'insert', layer: '0', block: 'PLATE', x: 100, y: 50, sx: 1, sy: 1, rot: 0 }).id;
  });
  const feats = A.features(d.get(insId), d.blocks);
  ok(feats.some((f) => f.g === 'p') && feats.filter((f) => f.g.startsWith('bc')).length === 4 && feats.filter((f) => f.g.startsWith('bh')).length === 2, 'a block reference offers its insertion point, four outline corners and two holes', feats.map((f) => f.g).join());
  const ents = [d.get(insId)], pts = D.qdimPoints(ents, d.blocks), cur = D.qdimCurves(ents, d.blocks);
  const plan = D.planQdim('continuous', { points: pts, curves: cur }, { loc: { x: 120, y: 30 }, rot: 0, st: d.current.dim });
  const u0 = d.undoStack.length;
  d.change('QDIM', () => { for (const p of plan) { const made = d.add({ type: 'dim', st: { ...d.current.dim }, ...p }); dimIds.push(made.id); A.tieToBlocks(d, made, [insId]); } });
  ok(d.undoStack.length === u0 + 1, 'the quick dimension is one undo step, with its ties');
  const tied = dimIds.map((id) => d.get(id)).filter((x) => A.linkCount(x) > 0);
  ok(tied.length === plan.length && tied.length >= 3, 'every dimension of the block is tied to the reference', tied.length + ' of ' + plan.length);
  const before = dimIds.map((id) => JSON.stringify([d.get(id).p1, d.get(id).p2]));
  d.change('MOVE', () => { const e = d.get(insId); d.update(insId, { ...e, x: e.x + 15, y: e.y - 5 }); });
  const moved = dimIds.map((id) => d.get(id));
  const shifted = moved.every((x, i) => { const o = JSON.parse(before[i]); return near(x.p1.x, o[0].x + 15) && near(x.p1.y, o[0].y - 5) && near(x.p2.x, o[1].x + 15) && near(x.p2.y, o[1].y - 5); });
  ok(shifted, 'moving the block moves every dimension point with it', JSON.stringify(moved[0].p1));
  ok(moved.every((x) => A.linkCount(x) > 0), 'the ties stay after the move');
  d.change('SCALE', () => { const e = d.get(insId); d.update(insId, { ...e, sx: 2, sy: 2 }); });
  const hole = d.get(dimIds[0]);
  const f2 = A.features(d.get(insId), d.blocks);
  const keys = dimIds.map((id) => d.get(id)).flatMap((x) => ['p1', 'p2'].map((k) => [x.assoc && x.assoc[k] && x.assoc[k].g, x[k]])).filter((q) => q[0]);
  ok(keys.length > 0 && keys.every(([g, p]) => { const f = f2.find((q) => q.g === g); return f && near(f.x, p.x) && near(f.y, p.y); }), 'scaling the block (its outline and holes change): the dimensions still sit on their features', JSON.stringify(keys.slice(0, 2)));
  d.change('ROT', () => { const e = d.get(insId); d.update(insId, { ...e, rot: Math.PI / 2 }); });
  const f3 = A.features(d.get(insId), d.blocks);
  const keys3 = dimIds.map((id) => d.get(id)).flatMap((x) => ['p1', 'p2'].map((k) => [x.assoc && x.assoc[k] && x.assoc[k].g, x[k]])).filter((q) => q[0]);
  ok(keys3.every(([g, p]) => { const f = f3.find((q) => q.g === g); return f && near(f.x, p.x) && near(f.y, p.y); }), 'rotating the block: they follow it too');
  d.undo(); d.undo(); d.undo();
  ok(near(d.get(insId).x, 100) && near(d.get(insId).sx, 1), 'undo puts the block back one step at a time');
  // a DWG round trip: the dimensions are still tied afterwards
  const bytes = saveDwg(d, { version: '2018' }).bytes;
  const b = new Doc(); try { b.load(importDwg(readDwg(bytes), { versionTag: 'x' })); } catch (e) { ok(false, 'DWG reads', e.stack); }
  const ins2 = [...b.model.values()].find((e) => e.type === 'insert'), dims2 = [...b.model.values()].filter((e) => e.type === 'dim');
  ok(ins2 && dims2.length === plan.length && dims2.every((x) => (x.assoc ? Object.keys(x.assoc).length : 0) > 0), 'after DWG save and open the dimensions are still tied', [dims2.length, plan.length, dims2.map((x) => Object.keys(x.assoc || {}).length).join()].join(' '));
  if (ins2) { b.change('MOVE', () => b.update(ins2.id, { ...b.get(ins2.id), x: ins2.x + 7 })); const x0 = dims2[0], x1 = b.get(x0.id); ok(near(x1.p1.x, x0.p1.x + 7) || near(x1.p2.x, x0.p2.x + 7), 'and they still follow after reopening', JSON.stringify([x0.p1, x1.p1])); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
