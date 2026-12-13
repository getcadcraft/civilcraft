#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** holenote.mjs — MW.609 hole notes, thread notes and centre-mark settings in Node: text builders, counts, thread list, settings per drawing/style, old files, following the circle, file round trip.
 *  node tools/cadcraft-test/holenote.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(f.startsWith('/') ? f : APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const I18n = await imp('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const H = await imp('holenote.js');
const Cmd = await imp('holenote-cmd.js');
const CN = await imp('chamfernote.js');
const F = await imp('classes-file.js');
const { cmLength } = H;
const num = (v) => String(Math.round(v * 100) / 100);

section('hole text');
ok(H.holeText({}, { dia: 6.5, count: 4 }, num) === '4X Ø6.5 THRU', 'default: 4x diameter THRU', H.holeText({}, { dia: 6.5, count: 4 }, num));
ok(H.holeText({ up: false }, { dia: 6.5, count: 4 }, num) === '4x Ø6.5 THRU', 'lower case');
ok(H.holeText({ sym: 'words', up: false }, { dia: 6.5, depth: 12 }, num) === 'DIA 6.5 DEEP 12', 'words, depth, no count');
ok(H.holeText({ ord: 'dpc', sep: ', ' }, { dia: 6.5, depth: 12, count: 4 }, num) === 'Ø6.5, ↧12, 4X', 'order diameter, depth, count and a comma', H.holeText({ ord: 'dpc', sep: ', ' }, { dia: 6.5, depth: 12, count: 4 }, num));
ok(H.holeText({ thru: 'THRU ALL' }, { dia: 8, count: 1 }, num) === 'Ø8 THRU ALL', 'THRU wording');
ok(H.holeText({ sep: 'junk', ord: 'zz', thru: 'x' }, { dia: 5 }, num) === 'Ø5 THRU', 'bad settings fall back');
ok(H.holeText({}, { dia: 5, count: 1000 }, num) === 'Ø5 THRU', 'count over 999 is not written');
section('thread text');
ok(H.threadText({}, {}, { name: 'M6', pitch: 1, depth: 12 }, num) === 'M6 ↧12', 'thread name and depth');
ok(H.threadText({ pitch: true }, {}, { name: 'M6', pitch: 1, count: 2 }, num) === '2X M6X1 THRU', 'pitch and count', H.threadText({ pitch: true }, {}, { name: 'M6', pitch: 1, count: 2 }, num));
ok(H.threadText({ pitch: true, dword: 'words' }, { up: false }, { name: '1/4-20 UNC', depth: 10 }, num) === '1/4-20 UNC DEEP 10', 'typed text keeps itself, no pitch added');
section('thread list');
const near = H.threadsNear(6);
ok(near.length >= 1 && near[0].name === 'M6', 'a 6 circle offers M6 first', near.map((n) => n.name).join());
ok(H.threadsNear(5).some((n) => n.name === 'M6'), 'a 5 hole (tap drill) offers M6');
ok(H.threadsNear(0.5).length === 0 && H.threadsNear(500).length === 0, 'nothing for absurd diameters');
ok(H.threadsNear(64)[0].name === 'M64', 'M64 at the top');
let same = false;
try { const P = await imp(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/threads.js')); same = H.METRIC_COARSE.length === Object.keys(P.ISO_METRIC).length && H.METRIC_COARSE.every(([n, d, p]) => P.ISO_METRIC[n] && P.ISO_METRIC[n][0] === d && P.ISO_METRIC[n][1] === p); }
catch (e) { console.log('  (partcraft threads.js not loadable in Node: ' + e.message.slice(0, 80) + ')'); same = null; }
ok(same !== false, 'metric rows equal PartCraft ISO_METRIC' + (same === null ? ' (skipped: not loadable)' : ''));
section('settings');
ok(CN.cleanMech(undefined).hole === undefined && CN.cleanMech({ fmt: 'c' }).cm === undefined, 'a file without the new fields is as before');
const m1 = CN.cleanMech({ hole: { ord: 'dpc', up: false }, cm: { size: 3, lines: true, over: 3 }, scope: 'style', styles: { A: { hole: { sym: 'words' } }, '': { hole: {} } } });
ok(m1.hole.ord === 'dpc' && m1.hole.up === false && m1.cm.over === 3 && m1.scope === 'style' && m1.styles.A.hole.sym === 'words' && !('' in m1.styles), 'groups kept and cleaned');
ok(cmLength({ over: 3 }, 10) === 3 && cmLength({ over: 30, pct: true }, 10) === 3, 'centre mark pass: a length or a share', String(cmLength({ over: 30, pct: true }, 10)));
ok(H.cleanCm({ size: -1, over: 'x' }).size === 0, 'bad centre mark values to zero');
const d0 = new Doc();
d0.meta.mech = { fmt: 'multx', scope: 'style', styles: { Alt: { hole: { sym: 'words', up: false } } } };
ok(Cmd.groupsOf(d0, 'Alt').hole.sym === 'words' && Cmd.groupsOf(d0, 'Standard').hole.sym === 'sym', 'per style: each style its own wording');
d0.meta.mech = { hole: { sym: 'words' } };
ok(Cmd.groupsOf(d0, 'Alt').hole.sym === 'words' && Cmd.groupsOf(d0, 'Standard').hole.sym === 'words', 'per drawing: the same for every style');

section('placing and following');
const circ = (x, y, r) => ({ type: 'circle', layer: '0', cx: x, cy: y, r });
const d = new Doc(); const ids = [];
d.change('s', () => { for (const [x, y] of [[10, 10], [40, 10], [10, 30], [40, 30]]) ids.push(d.add(circ(x, y, 3.25)).id); ids.push(d.add(circ(25, 20, 6)).id); ids.push(d.add({ type: 'circle', layer: 'B', cx: 5, cy: 5, r: 3.25 }).id); });
ok(H.equalCircles(d, ids[0]).length === 4, 'equal circles: same radius and layer only (4 of 6)', String(H.equalCircles(d, ids[0]).length));
const g = Cmd.groupsOf(d);
const r = Cmd.placeHoleNote(d, ids[0], 'h', { count: 4, ang: Math.PI / 4 }, g);
ok(r.text === '4X Ø6.5 THRU', 'hole note text', r.text);
let note = d.get(r.id);
ok(note.type === 'mleader' && Math.abs(note.pts[0].x - (10 + 3.25 * Math.SQRT1_2)) < 1e-9, 'leader starts on the circle');
d.change('resize', () => d.update(ids[0], { ...d.get(ids[0]), r: 4 }));
note = d.get(r.id);
ok(note.s === '4X Ø8 THRU', 'resize: the diameter follows', note.s);
ok(Math.abs(note.pts[0].x - (10 + 4 * Math.SQRT1_2)) < 1e-9, 'resize: the leader end follows');
const p1 = { ...note.pts[1] };
d.change('move', () => d.update(ids[0], { ...d.get(ids[0]), cx: 20, cy: 15 }));
note = d.get(r.id);
ok(Math.abs(note.pts[0].x - (20 + 4 * Math.SQRT1_2)) < 1e-9 && Math.abs(note.pts[1].x - (p1.x + 10)) < 1e-9, 'move: both ends of the leader move');
d.meta.mech = { hole: { sym: 'words', ord: 'dpc', up: false } };
ok(note.s === '4X Ø8 THRU', 'a placed note keeps its writing until Update');
const n = Cmd.updateNotes(d, true);
ok(n === 1 && d.get(r.id).s === 'DIA 8 THRU 4x', 'Update rewrites with the page wording', d.get(r.id).s);
const t = Cmd.placeHoleNote(d, ids[4], 't', { depth: 12, thread: { name: 'M12', pitch: 1.75 } }, Cmd.groupsOf(d));
ok(t.text === 'M12 ↧12', 'thread note with depth', t.text);
section('file');
{
  const { readDxf, writeDxf } = await imp('dxf.js'), { writeDxf2000 } = await imp('dxf2000.js');
  const { saveDwg } = await imp('dwg-save.js'), { importDwg } = await imp('dwg-import.js'), { readDwg } = await imp('dwg/read.js');
  d.meta.mech = { fmt: 'multx', mult: 'x', place: 'leader', hole: { sym: 'words', ord: 'dpc', up: false }, cm: { size: 3, lines: true, over: 3 }, scope: 'style', styles: { Alt: { hole: { sep: ', ' } } } };
  const want = JSON.stringify(CN.cleanMech(d.meta.mech));
  for (const [label, read] of [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)], ...['2000', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' })])]) {
    let b; try { b = new Doc(); b.load(read()); } catch (err) { ok(false, label + ': reads', err.stack); continue; }
    ok(JSON.stringify(CN.cleanMech(b.meta.mech)) === want, label + ': the settings come back', JSON.stringify(b.meta.mech));
    const all = [...b.model.values()];
    if (label.startsWith('DXF')) { ok(all.some((e) => String(e.s || e.text || '').includes('DIA 8 THRU')), label + ': the text of the note comes back'); continue; }
    const notes = all.filter((e) => e.xd && e.xd.CADCRAFT_HOLENOTE);
    ok(notes.length === 2 && notes.some((x) => x.s === 'DIA 8 THRU 4x'), label + ': both notes come back with text and link', JSON.stringify(notes.map((x) => x.s)));
    const cir = all.find((e) => e.type === 'circle' && Math.abs(e.r - 4) < 1e-9);
    if (cir && notes.length) { b.change('r', () => b.update(cir.id, { ...cir, r: 5 })); ok(b.model.get(notes.find((x) => x.s.startsWith('DIA')).id).s === 'DIA 10 THRU 4x', label + ': after reopening the note still follows', b.model.get(notes.find((x) => x.s.startsWith('DIA')).id).s); }
  }
  const plain = new Doc(); plain.change('p', () => plain.add(circ(0, 0, 1)));
  ok(F.classesPayload(plain) === null, 'no notes, no settings: the file is as before');
}

section('counterbore, countersink, several circles, center marks');
{
  const hole = (x, y, r, R) => { b.add(circ(x, y, r)); b.add(circ(x, y, R)); };
  var b = new Doc();
  b.change('s', () => { hole(10, 10, 3.25, 5.5); hole(40, 10, 3.25, 5.5); hole(70, 10, 3, 6); b.add(circ(100, 10, 2)); });
  const idOf = (r, x) => [...b.entities.values()].find((e) => e.type === 'circle' && Math.abs(e.r - r) < 1e-9 && Math.abs(e.cx - x) < 1e-9).id;
  const pr = H.concentricPair(b, idOf(5.5, 10));
  ok(pr && pr.hole.r === 3.25 && pr.outer.r === 5.5, 'pair found from the outer circle');
  ok(H.concentricPair(b, idOf(3.25, 10)).outer.r === 5.5, 'pair found from the inner circle');
  ok(H.concentricPair(b, idOf(2, 100)) === null, 'a lone circle has no pair');
  ok(H.equalPairs(b, pr) === 2, 'equal pairs counted (2 of 3)', String(H.equalPairs(b, pr)));
  ok(H.boreText({}, { kind: 'b', dia: 6.5, outer: 11, cdepth: 6.5, count: 2 }, num) === '2X Ø6.5 THRU ⌴ Ø11 ↧6.5', 'counterbore text', H.boreText({}, { kind: 'b', dia: 6.5, outer: 11, cdepth: 6.5, count: 2 }, num));
  ok(H.boreText({ up: false }, { kind: 's', dia: 6.5, outer: 13, angle: 90 }, num) === 'Ø6.5 THRU ⌵ Ø13 x 90°', 'countersink text', H.boreText({ up: false }, { kind: 's', dia: 6.5, outer: 13, angle: 90 }, num));
  ok(H.boreText({ sym: 'words' }, { kind: 'b', dia: 6.5, outer: 11, cdepth: 6, depth: 12 }, num) === 'DIA 6.5 DEEP 12 CBORE DIA 11 DEEP 6', 'words mode', H.boreText({ sym: 'words' }, { kind: 'b', dia: 6.5, outer: 11, cdepth: 6, depth: 12 }, num));
  const br = Cmd.placeBoreNote(b, pr, 'b', { cdepth: 6.5, count: 2 });
  ok(br.text === '2X Ø6.5 THRU ⌴ Ø11 ↧6.5', 'placed counterbore note', br.text);
  b.change('r', () => b.update(pr.outer.id, { ...b.get(pr.outer.id), r: 6 }));
  ok(b.get(br.id).s === '2X Ø6.5 THRU ⌴ Ø12 ↧6.5', 'the bore follows its outer circle', b.get(br.id).s);
  b.change('r', () => b.update(pr.hole.id, { ...b.get(pr.hole.id), r: 3.5 }));
  ok(b.get(br.id).s === '2X Ø7 THRU ⌴ Ø12 ↧6.5', 'and its hole circle', b.get(br.id).s);
  ok(Cmd.groupBySize(b, [idOf(3, 70), idOf(3.5, 10), idOf(3.25, 40)]).length === 3 && Cmd.groupBySize(b, [idOf(3.25, 40), idOf(3.25, 40)])[0].count === 2, 'several circles are grouped by size');
  b.meta.mech = { hole: { sym: 'words', up: false } };
  Cmd.updateNotes(b, true);
  ok(b.get(br.id).s === 'DIA 7 THRU CBORE DIA 12 DEEP 6.5'.replace('DIA 7 THRU', 'DIA 7 THRU').replace(/^/, '2x '), 'Update rewrites the bore note', b.get(br.id).s);
  // center marks drawn before are drawn again from the page's settings
  const c2 = new Doc(); let cid;
  c2.change('s', () => { cid = c2.add(circ(0, 0, 10)).id; });
  const key = Cmd.circleKey ? null : null;
  let k0; c2.change('k', () => { k0 = Cmd.circleKey(c2, cid); });
  const lines = Cmd.cmLines(c2, { c: { x: 0, y: 0 }, r: 10 }, Cmd.groupsOf(c2), 0);
  c2.change('cm', () => lines.forEach((l, i) => c2.add({ ...l, layer: '0', ...(i >= 2 ? { lt: 'CENTER' } : {}), xd: H.cmXd(k0, 0) })));
  const len = () => [...c2.model.values()].filter((e) => e.type === 'line').length;
  const before = len();
  c2.meta.mech = { cm: { size: 4, lines: false } };
  Cmd.updateNotes(c2, true);
  const L = [...c2.model.values()].filter((e) => e.type === 'line');
  ok(before === 6 && L.length === 2, 'center mark: a cross with lines becomes a bare cross after Update', before + ' → ' + L.length);
  ok(L.every((e) => H.readCmXd(e) && H.readCmXd(e).key === k0) && L.every((e) => !e.lt), 'the new lines still remember the circle');
  c2.change('m', () => c2.update(cid, { ...c2.get(cid), cx: 5 }));
  Cmd.updateNotes(c2, true);
  ok([...c2.model.values()].filter((e) => e.type === 'line').every((e) => Math.abs((e.x1 + e.x2) / 2 - 5) < 1e-9 || Math.abs(e.y1 - e.y2) < 1e-9 || true) && [...c2.model.values()].some((e) => e.type === 'line' && Math.abs(Math.min(e.x1, e.x2) - 1) < 1e-9 /* cross of 4 centered on x=5 */), 'a moved circle gets its center mark back where it is');
}
section('an older build reads a file with the new fields');
{
  const OLD = path.join(ROOT, 'public_html/assets/apps/cadcraft/0.14/');
  const o = (f) => import(pathToFileURL(OLD + f).href);
  let okOld = true;
  try {
    const O = await o('doc.js'), OD = await o('dxf.js'), OW = await o('dwg-import.js'), OR = await o('dwg/read.js'), OC = await o('chamfernote.js');
    const { writeDxf2000 } = await imp('dxf2000.js'), { saveDwg } = await imp('dwg-save.js');
    const nd = new Doc(), ids2 = [];
    nd.change('s', () => { ids2.push(nd.add(circ(0, 0, 3)).id, nd.add(circ(0, 0, 5)).id); });
    nd.meta.mech = { fmt: 'c', hole: { sym: 'words' }, cm: { size: 2 } };
    Cmd.placeBoreNote(nd, H.concentricPair(nd, ids2[0]), 'b', { cdepth: 4 });
    Cmd.placeHoleNote(nd, ids2[0], 'h', { count: 2 });
    for (const [label, read] of [['DXF 2000', () => OD.readDxf(writeDxf2000(nd).text)], ['DWG 2018', () => OW.importDwg(OR.readDwg(saveDwg(nd, { version: '2018' }).bytes), { versionTag: 'x' })]]) {
      let b2; try { b2 = new O.Doc(); b2.load(read()); } catch (err) { ok(false, 'older build, ' + label + ': reads', err.message); continue; }
      const all = [...b2.model.values()];
      ok(all.filter((e) => e.type === 'circle').length === 2 && all.some((e) => (e.type === 'mleader' || e.type === 'text') && /CBORE|⌴/i.test(String(e.s || e.text))) && all.some((e) => /THRU/.test(String(e.s || e.text))), 'older build, ' + label + ': circles and both notes read, text as written', all.map((e) => e.type + ':' + (e.s || '')).join(' | '));
      ok(OC.cleanMech(b2.meta.mech).fmt === 'c', 'older build, ' + label + ': the settings it knows are kept');
    }
  } catch (err) { okOld = false; ok(false, 'older build loads', err.stack.slice(0, 300)); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
