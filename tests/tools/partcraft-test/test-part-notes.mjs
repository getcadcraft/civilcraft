#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part-notes.mjs — 0.13 MW.65: numbered notes pinned to the part (part-notes.js): clean and limits, add / edit / remove /
 * renumber, following a rebuild (rides with the face, lost when gone, found again), CSV, file round trip, an older reader ignores
 * the key. No kernel, no browser.
 *   node tools/partcraft-test/test-part-notes.mjs [--verbose] [--old <path to a released part.js>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
const en = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
I18N.init({ locale: 'en', strings: en });
const P = await import(DEV + 'part.js');
const N = await import(DEV + 'part-notes.js');
const S = await import(DEV + 'sketch.js');

const mk = () => { const p = P.newPart('T'); p.features.push({ id: 'f1', type: 'sketch', name: 'Base sketch', plane: { kind: 'base', name: 'top' }, sketch: { entities: [], constraints: [] } }, { id: 'f2', type: 'extrude', name: 'Extrude 2' }); p.seq = 3; return p; };
// a fake rebuild: a block whose top face is at z = h
const regen = (h, hole = true) => {
  const faces = [{ name: 'f2.top', at: [5, 5, h], type: 'plane', n: [0, 0, 1], area: 100 }, { name: 'f2.side', at: [0, 5, h / 2], type: 'plane', n: [-1, 0, 0], area: 50 }];
  const edges = [{ at: [5, 0, h], a: [0, 0, h], b: [10, 0, h], len: 10, type: 'line', faces: ['f2.top', 'f2.side'] }];
  if (hole) { faces.push({ name: 'f3.wall', at: [5, 5, h / 2], type: 'cylinder', area: 20 }); edges.push({ at: [6, 5, h], a: [6, 5, h], b: [6, 5, h], len: 6.28, type: 'circle', circ: { c: [5, 5, h], n: [0, 0, 1], r: 1 }, faces: ['f2.top', 'f3.wall'] }); }
  return { faces, edges };
};
const REF = { top: { name: 'f2.top', at: [5, 5, 10] }, hole: { kind: 'edge', name: 'f2.top|f3.wall', faces: ['f2.top', 'f3.wall'], at: [6, 5, 10] }, corner: { kind: 'vertex', name: 'f2.side|f2.top', at: [0, 0, 10] } };

console.log('== add, limits, clean');
const p = mk();
ok(N.addNote(p, { text: '  ', on: { kind: 'face', ref: REF.top }, at: [5, 5, 10] }).error === 'notes.err.empty', 'empty text refused');
ok(N.addNote(p, { text: 'x', on: { kind: 'face', ref: { name: 'bad name', at: [0, 0, 0] } }, at: [0, 0, 0] }).error === 'notes.err.where', 'a reference nobody can keep is refused');
const a = N.addNote(p, { text: 'check flatness', on: { kind: 'face', ref: REF.top }, at: [3, 4, 10], by: 'Ana', date: '2026-12-04' });
const b = N.addNote(p, { text: 'deburr', on: { kind: 'edge', ref: REF.hole }, at: [6, 5, 10] });
const c = N.addNote(p, { text: 'datum', on: { kind: 'point', ref: REF.corner }, at: [0, 0, 10] });
ok(a.n === 1 && b.n === 2 && c.n === 3 && p.notes.length === 3, 'numbers 1, 2, 3');
ok(/^\d{4}-\d{2}-\d{2}$/.test(b.date) && b.by === '', 'date is an ISO day, by may be empty');
ok(N.addNote(p, { text: 'a'.repeat(3000), on: { kind: 'face', ref: REF.top }, at: [0, 0, 0] }).text.length === 2000, 'text is cut at 2,000 characters');
N.removeNote(p, 4);
const big = mk(); big.notes = Array.from({ length: 2000 }, (_, i) => ({ id: 'n' + i, n: i + 1, text: 't', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0], by: '', date: '', done: false, lost: false }));
ok(N.addNote(big, { text: 'one more', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0] }).error === 'notes.err.many', '2,000 notes is the limit');
ok(N.cleanNotes(Array.from({ length: 2100 }, (_, i) => ({ text: 't' + i, on: { kind: 'face', ref: REF.top }, at: [0, 0, 0] }))).length === 2000, 'a file with 2,100 keeps 2,000');
const cl = N.cleanNotes([{ text: 'a', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0], n: 5 }, { text: 'b', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0], n: 5 }, { text: 5 }, null, { text: 'c', on: { kind: 'nope', ref: {} }, at: [0, 0, 0] }, { text: 'd', on: { kind: 'sketch', ref: { feature: 'f1' } }, at: [1, 2, 3], done: 1 }]);
ok(cl.length === 3 && new Set(cl.map((x) => x.n)).size === 3 && new Set(cl.map((x) => x.id)).size === 3, 'broken notes dropped, clashing numbers and ids made unique');
ok(cl[2].done === true && cl[2].on.kind === 'sketch', 'a sketch note is kept');

console.log('== follow a rebuild');
N.resolveNotes(p, regen(10));
ok(!p.notes.some((n) => n.lost), 'same part: nothing lost');
const ch = N.resolveNotes(p, regen(25));
ok(ch === 3 && Math.abs(p.notes[0].at[2] - 25) < 1e-9 && p.notes[0].at[0] === 3 && p.notes[0].at[1] === 4, 'note 1 rides up with the top face, keeps its place across');
ok(Math.abs(p.notes[1].at[2] - 25) < 1e-9 && Math.abs(Math.hypot(p.notes[1].at[0] - 5, p.notes[1].at[1] - 5) - 1) < 1e-9, 'note 2 stays on the hole rim');
ok(Math.abs(p.notes[2].at[2] - 25) < 1e-9, 'note 3 follows its corner');
N.resolveNotes(p, regen(25, false));
ok(p.notes[1].lost && !p.notes[0].lost && !p.notes[2].lost, 'hole deleted: note 2 is lost');
ok(Math.abs(p.notes[1].at[2] - 25) < 1e-9, 'a lost note stays at its last place');
N.resolveNotes(p, { faces: [], edges: [] });
ok(p.notes[0].lost === false, 'a rebuild with no named geometry judges nothing');
N.resolveNotes(p, regen(25));
ok(!p.notes[1].lost, 'found again: lost cleared');
const sk = N.addNote(p, { text: 'line', on: { kind: 'sketch', ref: { feature: 'f1', item: 'O' } }, at: [1, 1, 0] });
N.resolveNotes(p, regen(25)); ok(!sk.lost, 'a sketch note stays while its step exists');
p.features.splice(0, 1); N.resolveNotes(p, regen(25)); ok(sk.lost, 'a sketch note is lost when its step is gone');

console.log('== done, filter, counts, renumber, CSV');
N.editNote(p, 1, { done: true });
let k = N.counts(p);
ok(k.open === 2 && k.done === 1 && k.lost === 1, 'counts: open 2, done 1, lost (the sketch note) apart');
ok(N.filtered(p, { filter: 'open' }).map((n) => n.n).join() === '2,3' && N.filtered(p, { filter: 'done' }).length === 1 && N.filtered(p, { filter: 'lost' }).length === 1, 'filters');
ok(N.filtered(p, { query: 'DEBURR' }).length === 1, 'search is not case-sensitive');
ok(N.editNote(p, 2, { text: '' }).error === 'notes.err.empty', 'edit to empty text refused');
N.removeNote(p, 2);
N.renumber(p);
N.removeNote(p, 3);   // the sketch note, now number 3 after renumber
ok(p.notes.map((n) => n.n).join() === '1,2', 'renumber after delete: 1, 2');
const csv = N.notesCsv(p);
const lines = csv.trim().split('\r\n');
ok(lines[0] === 'Number,Note,On,By,Date,State' && /^1,check flatness,Face of Extrude 2,Ana,2026-12-04,Done$/.test(lines[1]), 'CSV header and row');
N.editNote(p, 1, { text: '=1+1, "x"' });
ok(N.notesCsv(p).split('\r\n')[1].startsWith(`1,"'=1+1, ""x"""`), 'CSV: quotes doubled, a leading = defused');

console.log('== MW.251: For the assistant, answers');
{
  const q = mk();
  const n1 = N.addNote(q, { text: 'make this an M6 thread', on: { kind: 'face', ref: REF.top }, at: [5, 5, 10] });
  ok(!('ai' in n1) && !('replies' in n1), 'a plain note carries neither field');
  ok(N.editNote(q, 1, { ai: true }).ai === true && !('ai' in N.editNote(q, 1, { ai: false })), 'the tick goes on and off (off = no key)');
  N.editNote(q, 1, { ai: true });
  ok(N.addReply(q, 'nope', { text: 'x' }) === null && N.addReply(q, 1, { text: '  ' }).error === 'notes.err.empty', 'no such note / empty answer');
  const r = N.addReply(q, 1, { text: 'done, M6 x 1', by: 'helper' });
  ok(r.by === 'helper' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(r.date), 'an answer is signed and timed');
  ok(N.addReply(q, 1, { text: 'b'.repeat(3000) }).text.length === 2000, 'an answer is cut at 2,000 characters');
  for (let i = 0; i < 18; i++) N.addReply(q, 1, { text: 'more ' + i });
  ok(q.notes[0].replies.length === 20 && N.addReply(q, 1, { text: 'one more' }).error === 'notes.err.replies', '20 answers is the limit');
  const c = N.cleanNotes([{ ...JSON.parse(JSON.stringify(q.notes[0])), ai: 'yes', replies: [null, { text: 5 }, { text: ' ' }, { text: 'k', by: 'x'.repeat(99), date: 'junk' }, ...Array(30).fill({ text: 'z', date: '2026-12-07T10:00:00Z' })] }]);
  ok(!('ai' in c[0]) && c[0].replies.length === 20 && c[0].replies[0].by.length === 60 && c[0].replies[0].date === '' && c[0].replies[1].date === '2026-12-07T10:00:00Z', 'a file: broken answers dropped, 20 kept, a tick only when true');
  const hole = N.addNote(q, { text: 'gone', on: { kind: 'edge', ref: REF.hole }, at: [6, 5, 10], ai: true });
  N.addReply(q, hole.id, { text: 'looking' });
  N.resolveNotes(q, regen(10, false));
  ok(hole.lost && N.filtered(q, { filter: 'lost' }).some((x) => x.id === hole.id && x.ai && x.replies.length === 1), 'a lost note is still listed, with its tick and answer');
  const rp = P.readPart(P.toJSON(Object.assign(P.newPart('A'), { notes: JSON.parse(JSON.stringify(q.notes)) })));
  ok(JSON.stringify(rp.notes) === JSON.stringify(q.notes), 'tick and answers round trip through the file (key `notes`, no version change: an older reader ignores what it does not know)');
}

console.log('== MW.700: drawing on the picture');
{
  const M = await import(DEV + 'note-marks.js');
  const PIC = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const oval = { kind: 'oval', color: 'red', width: 3, points: [[100, 80], [160, 140]] };
  const arrow = { kind: 'arrow', color: 'blue', width: 7, points: [[300, 200], [170, 120]] };
  const q = mk();
  const plain = N.addNote(q, { text: 'no drawing', on: { kind: 'face', ref: REF.top }, at: [5, 5, 10], pic: PIC, date: '2026-12-01' });
  const before = JSON.stringify(q.notes);
  ok(!('marks' in plain) && JSON.stringify(N.cleanNotes(q.notes)) === before && !/marks/.test(P.toJSON(Object.assign(P.newPart('A'), { notes: q.notes }))), 'a note without marks: no key, read and written byte for byte as before');
  const empty = N.addNote(q, { text: 'e', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0], pic: PIC, marks: [] });
  ok(!('marks' in empty), 'an empty drawing writes no key');
  N.editNote(q, 1, { marks: [oval, arrow] });
  ok(q.notes[0].marks.length === 2 && q.notes[0].pic === PIC, 'marks kept beside the clean picture');
  ok(JSON.stringify(N.cleanNotes(q.notes)[0].marks) === JSON.stringify([oval, arrow]), 'and read back as they were');
  const rt = P.readPart(P.toJSON(Object.assign(P.newPart('A'), { notes: JSON.parse(JSON.stringify(q.notes)) })));
  ok(JSON.stringify(rt.notes) === JSON.stringify(q.notes), 'file round trip');
  N.editNote(q, 1, { marks: [] });
  ok(!('marks' in q.notes[0]) && JSON.stringify(q.notes[0]) === JSON.stringify(plain), 'all marks removed: the key goes');
  const nopic = N.addNote(q, { text: 'n', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0], marks: [oval] });
  N.editNote(q, nopic.id, { marks: [oval] });
  ok(!('marks' in nopic) && !('marks' in N.cleanNotes([{ ...nopic, marks: [oval] }])[0]), 'no picture, no marks');
  const bad = [null, { ...oval, kind: 'star' }, { ...oval, color: 'green' }, { ...oval, width: 50 }, { ...oval, points: [[1, 1]] }, { ...oval, points: [[1, 'x'], [2, 2]] }, { ...oval, points: [[1e9, 0], [2, 2]] }, { kind: 'pen', color: 'black', width: 3, points: [[1.26, 2], [3, 4], [5, 6]], junk: 1 }];
  const cm = N.cleanMarks(bad);
  ok(cm.length === 1 && cm[0].points[0][0] === 1.3 && !('junk' in cm[0]), 'broken strokes dropped, coordinates to a tenth');
  ok(N.cleanMarks(Array(150).fill(oval)).length === N.MAX_MARKS && N.cleanMarks(Array(9).fill({ kind: 'pen', color: 'red', width: 3, points: Array.from({ length: 600 }, (_, i) => [i, 1]) })).reduce((n, m) => n + m.points.length, 0) <= N.MAX_MARK_POINTS, 'limits: 100 strokes, 4,000 points');
  // the rendering helper on a context that only writes down what it is asked
  const calls = [];
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { o[k] = v; calls.push(['=' + String(k), v]); return true; } });
  M.drawMarks(g, [oval, arrow, { kind: 'box', color: 'yellow', width: 3, points: [[50, 60], [20, 10]] }, { kind: 'pen', color: 'black', width: 7, points: [[0, 0], [5, 5], [9, 1]] }]);
  const named = (k) => calls.filter((c) => c[0] === k);
  ok(named('ellipse')[0].slice(1, 5).join() === '130,110,30,30', 'circle: centre and radii from the two corners');
  ok(named('rect')[0].slice(1).join() === '20,10,30,50', 'box drawn whichever way it was dragged');
  ok(named('fill').length === 1 && named('moveTo').some((c) => c[1] === 170 && c[2] === 120), 'arrow head filled, its tip on the second point');
  ok(named('=strokeStyle').map((c) => c[1]).join() === [M.INK.red, M.INK.blue, M.INK.yellow, M.INK.black].join() && named('=lineWidth').map((c) => c[1]).join() === '3,7,3,7', 'colors and widths');
  ok(await M.renderMarked(PIC, []) === PIC, 'nothing drawn: the picture itself');
  const NT = await import(DEV + 'note-tools.js');
  N.editNote(q, 1, { marks: [oval] });
  ok(NT.noteRow(q, q.notes[0]).marked === true && !('marked' in NT.noteRow(q, q.notes[1])), 'notes_list marks a note with marks');
}

console.log('== 0.14 MW.65 lane 2: sketch notes, assembly notes');
{
  const A = await import(DEV + 'assembly.js');
  const sp = mk();
  const sk1 = S.newSketch(); S.addRect(sk1, [0, 0], [10, 10]);
  const sf = P.addFeature(sp, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk1 });
  const itemId = sk1.entities.find((e) => e.type === 'line')?.id;
  const sn = N.addNote(sp, { text: 'this edge is the datum', on: { kind: 'sketch', ref: { feature: sf.id, item: itemId } }, at: [5, 0, 0] });
  ok(sn.on.kind === 'sketch' && sn.on.ref.item === itemId, 'a sketch note keeps its feature and item');
  N.resolveNotes(sp, regen(10));
  ok(!sp.notes[0].lost, 'sketch item still there: not lost');
  sk1.entities = sk1.entities.filter((e) => e.id !== itemId);
  N.resolveNotes(sp, regen(10));
  ok(sp.notes[0].lost, 'item deleted: the sketch note is lost');
  sk1.entities.push({ id: itemId, type: 'point', x: 0, y: 0 });
  N.resolveNotes(sp, regen(10));
  ok(!sp.notes[0].lost, 'item back: found again');
  sp.features = sp.features.filter((f) => f.id !== sf.id);
  N.resolveNotes(sp, regen(10));
  ok(sp.notes[0].lost, 'the sketch step deleted: lost');
  // an assembly
  const blk = P.newPart('T'); { const k = S.newSketch(); S.addRect(k, [0, 0], [10, 10]); const f = P.addFeature(blk, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: k }); P.addFeature(blk, 'extrude', { sketch: f.id, depth: 5 }); }
  N.addNote(blk, { text: 'own note', on: { kind: 'face', ref: REF.top }, at: [3, 4, 10] });
  const asm = A.newAssembly('A1');
  A.insertPart(asm, blk); A.insertPart(asm, blk);
  const i1 = asm.instances[1].id;
  const an = N.addNote(asm, { text: 'check this face', on: { kind: 'face', ref: REF.top, inst: i1 }, at: [3, 4, 10], by: 'Ana' });
  ok(an.on.inst === i1 && asm.notes.length === 1, 'an assembly note holds the instance');
  const bo = (id) => (asm.instances.some((i) => i.id === id) ? { part: blk, regen: regen(25) } : null);
  N.resolveAsmNotes(asm, bo);
  ok(!asm.notes[0].lost && Math.abs(asm.notes[0].at[2] - 25) < 1e-9, 'the note follows the face in the part\'s own axes');
  const bo2 = (id) => (asm.instances.some((i) => i.id === id) ? { part: blk, regen: { faces: [{ name: 'f9.x', at: [0, 0, 0], type: 'plane', n: [0, 0, 1] }], edges: [] } } : null);
  N.resolveAsmNotes(asm, bo2);
  ok(asm.notes[0].lost, 'the face gone from the part: lost');
  A.removeInstance(asm, i1);
  N.resolveAsmNotes(asm, (id) => (asm.instances.some((i) => i.id === id) ? { part: blk, regen: regen(10) } : null));
  ok(asm.notes[0].lost, 'the instance deleted: lost, still listed');
  const asm2 = A.newAssembly('A2'); A.insertPart(asm2, blk);
  const own = N.partNotesIn(asm2);
  ok(own.length === 1 && own[0].ro && own[0].inst === asm2.instances[0].id && /Face of/.test(own[0].label) && own[0].partName, 'a placed part\'s own notes come as read-only rows with the part\'s name');
  ok(N.counts(asm2, own).open === 1 && N.filtered(asm2, { extra: own, query: asm2.instances[0].name }).length === 1, 'counted and searchable by the part\'s name');
  ok(/^"?T 1"?,/m.test(N.notesCsv(asm2, own).split('\r\n')[1] || '') || N.notesCsv(asm2, own).split('\r\n')[1].includes('own note'), 'CSV carries them');
  N.addNote(asm2, { text: 'asm note', on: { kind: 'face', ref: REF.top, inst: asm2.instances[0].id }, at: [0, 0, 10] });
  const back2 = A.readAssembly(JSON.parse(A.toJSON(asm2)));
  ok(back2.notes?.length === 1 && back2.notes[0].on.inst === asm2.instances[0].id && back2.notes[0].text === 'asm note', 'assembly file round trip keeps the notes');
  ok(back2.version === A.fileVersion(asm2) && !('notes' in JSON.parse(A.toJSON(A.newAssembly('E')))), 'no version change, no key without notes');
  const raw = JSON.parse(A.toJSON(asm2)); raw.notes.push({ text: 'no inst', on: { kind: 'face', ref: REF.top }, at: [0, 0, 0] });
  ok(A.readAssembly(raw).notes.length === 1, 'an assembly note with no instance is dropped');
}

console.log('== 0.16 MW.1148: notes on a feature, a body, a parameter and the whole part');
{
  const q = mk(); q.params = { vars: [{ name: 'width', expr: '20' }, { name: 'h', expr: '5' }], links: [] };
  const before = q.notes ? q.notes.length : 0;
  const nf = N.addNote(q, { text: 'check the extrude', on: { kind: 'feature', ref: { feature: 'f2' } } });
  const np = N.addNote(q, { text: 'why 20?', on: { kind: 'param', ref: { name: 'width' } } });
  const nb = N.addNote(q, { text: 'left piece', on: { kind: 'body', ref: { body: 'f2' } } });
  const nw = N.addNote(q, { text: 'whole', on: { kind: 'part' } });
  ok(!nf.error && !np.error && !nb.error && !nw.error && nf.n === 1 && np.n === 2 && nb.n === 3 && nw.n === 4, 'the four kinds are added with no place; numbers run on');
  ok(!('at' in nf) && nw.on.kind === 'part', 'no `at` is kept for them');
  ok(N.addNote(q, { text: 'x', on: { kind: 'feature', ref: { feature: 'bad' } } }).error === 'notes.err.where' && N.addNote(q, { text: 'x', on: { kind: 'param', ref: { name: '1x' } } }).error === 'notes.err.where', 'a bad feature id or parameter name is refused');
  ok(N.addNote(q, { text: 'x', on: { kind: 'face', ref: REF.top } }).error === 'notes.err.where', 'a face note still needs a place');
  N.editNote(q, nf.id, { done: true }); N.editNote(q, np.id, { ai: true }); N.addReply(q, nb.id, { text: 'ok', by: 'A' });
  ok(nf.done && np.ai && nb.replies.length === 1, 'done, For the assistant and answers work on them');
  const rt = N.cleanNotes(JSON.parse(JSON.stringify(q.notes)));
  ok(JSON.stringify(rt) === JSON.stringify(q.notes), 'they survive clean (the file round trip)');
  ok(N.onLabel(q, nf) === 'Feature: Extrude 2' && N.onLabel(q, np) === 'Parameter: width' && N.onLabel(q, nw) === 'Whole part' && N.onLabel(q, nb) === 'Body: Extrude 2', 'the four wordings');
  q.bodyInfo = { f2: { name: 'Left piece' } }; ok(N.onLabel(q, nb) === 'Body: Left piece', 'a body note reads the body\'s own name');
  const rg = { ...regen(10), exact: true, bodies: [{ id: 'f2' }] };
  N.resolveNotes(q, rg);
  ok(q.notes.every((n) => !n.lost), 'all found');
  // lost and found again
  const feat = q.features.pop(); q.params.vars.shift();
  N.resolveNotes(q, { ...rg, bodies: [] });
  ok(q.notes[0].lost && q.notes[1].lost && q.notes[2].lost && !q.notes[3].lost, 'feature, parameter and body gone: lost; the whole-part note never');
  q.features.push(feat); q.params.vars.unshift({ name: 'width', expr: '20' });
  N.resolveNotes(q, rg);
  ok(q.notes.every((n) => !n.lost), 'back again: found again');
  N.resolveNotes(q, { ...regen(10), bodies: [] });
  ok(!q.notes[2].lost, 'a build with no bodies (default kernel) does not judge a body note');
  ok(N.renameParam(q, 'width', 'w2') === 1 && q.notes[1].on.ref.name === 'w2', 'rename follows');
  ok(N.counts(q).lost === 0 && N.notesCsv(q).includes('Whole part'), 'counts and CSV read them');
  const plain = N.cleanNotes([{ text: 'x', on: { kind: 'face', ref: REF.top }, at: [0, 0, 1] }, { text: 'no place', on: { kind: 'face', ref: REF.top } }]);
  ok(plain.length === 1 && Array.isArray(plain[0].at), 'a face note with no place is still dropped');
  // the assistant tools
  const T = await import(DEV + 'note-tools.js');
  const tool = (n) => T.NOTE_TOOL_DEFS.find((d) => d.name === n);
  const part2 = mk(); part2.params = { vars: [{ name: 'width', expr: '20' }], links: [] };
  const ctx = { prefix: '', part: () => part2, regen: () => ({ ...regen(10), exact: true, bodies: [{ id: 'f2' }] }), built: async () => {}, change: (l, fn) => fn() };
  const add = async (a) => tool('note_add').exec(ctx, { text: 't', ...a }, 'Bot');
  const r1 = await add({ feature: 'Extrude 2' }), r2 = await add({ parameter: 'width' }), r3 = await add({ body: 'f2' }), r4 = await add({ part: true }), r5 = await add({ feature: 'f1' });
  ok(r1.note.on.kind === 'feature' && r1.note.on.feature === 'Extrude 2' && r1.note.on.feature_id === 'f2', 'note_add feature by name');
  ok(r2.note.on.kind === 'param' && r2.note.on.parameter === 'width' && r3.note.on.kind === 'body' && r3.note.on.body_id === 'f2' && r4.note.on.kind === 'part' && r5.note.on.feature_id === 'f1', 'note_add parameter, body, part, feature by id');
  const fails = async (a) => { try { await add(a); return ''; } catch (e) { return e.message; } };
  ok((await fails({ feature: 'f99' })).includes('f99') && (await fails({ parameter: 'nope' })).includes('nope') && (await fails({ body: 'f77' })).includes('f77'), 'a wrong feature, parameter or body is refused in words that name it');
  ok((await fails({ feature: 'f1', part: true })).includes('exactly one'), 'exactly one of the targets');
  const lst = await tool('notes_list').exec(ctx, {});
  ok(lst.notes.length === 5 && lst.notes.every((n) => !('at' in n) || n.at === undefined) && lst.counts.open === 5, 'notes_list returns them');
  await tool('note_reply').exec(ctx, { id: 2, text: 'done it' }, 'Bot'); await tool('note_done').exec(ctx, { id: 2 }); await tool('note_update').exec(ctx, { id: 1, text: 'new words' });
  await tool('note_remove').exec(ctx, { id: 4 });
  ok(part2.notes.length === 4 && part2.notes[1].done && part2.notes[1].replies.length === 1 && part2.notes[0].text === 'new words', 'reply, done, update and remove work on them');
}

console.log('== file');
const real = P.newPart('R'); const sk0 = S.newSketch(); S.addRect(sk0, [0, 0], [10, 10]);
const s1 = P.addFeature(real, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk0 }); P.addFeature(real, 'extrude', { sketch: s1.id, depth: 5 });
real.notes = JSON.parse(JSON.stringify(p.notes));
const json = P.toJSON(real);
const back = P.readPart(json);
ok(back.notes && back.notes.length === real.notes.length && JSON.stringify(back.notes) === JSON.stringify(real.notes), 'round trip keeps every note as it was');
const none = mk(); ok(!('notes' in JSON.parse(P.toJSON(none))), 'a part without notes writes no key');
const j = JSON.parse(json); j.notes = [{ text: 'x' }, 'junk']; ok(!P.readPart(JSON.stringify(j)).notes, 'broken notes are dropped, the file opens');
const oldArg = process.argv.indexOf('--old');
if (oldArg > 0) {
  const OLD = await import(path.resolve(process.argv[oldArg + 1]));
  const o = OLD.readPart(json);
  ok(o && o.features.length === real.features.length && !('notes' in o), 'the released reader opens a file with notes and ignores the key (' + path.basename(path.dirname(path.resolve(process.argv[oldArg + 1]))) + ')');
  // 0.14 MW.65 lane 2: an assembly file with notes opens in the same older release (assembly.js next to part.js) and ignores the key
  const OA = await import(path.join(path.dirname(path.resolve(process.argv[oldArg + 1])), 'assembly.js'));
  const A2 = await import(DEV + 'assembly.js');
  const ba = P.newPart('T'); { const k = S.newSketch(); S.addRect(k, [0, 0], [10, 10]); const f = P.addFeature(ba, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: k }); P.addFeature(ba, 'extrude', { sketch: f.id, depth: 5 }); }
  const aa = A2.newAssembly('A'); A2.insertPart(aa, ba);
  N.addNote(aa, { text: 'x', on: { kind: 'face', ref: REF.top, inst: aa.instances[0].id }, at: [0, 0, 5] });
  let oa = null, oe = null; try { oa = OA.readAssembly(JSON.parse(A2.toJSON(aa))); } catch (e) { oe = e; }
  ok(oa && !oe && oa.instances.length === 1 && !('notes' in oa), 'the older release opens an assembly file with notes and ignores the key' + (oe ? ' (' + oe.message + ')' : ''));
} else console.log('  (no --old given: older reader not run)');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
