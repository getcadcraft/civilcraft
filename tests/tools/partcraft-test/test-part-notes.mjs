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
const sk = N.addNote(p, { text: 'line', on: { kind: 'sketch', ref: { feature: 'f1', item: 'e3' } }, at: [1, 1, 0] });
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

console.log('== file');
const S = await import(DEV + 'sketch.js');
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
} else console.log('  (no --old given: older reader not run)');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
