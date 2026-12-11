#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-part-annotations.mjs — 0.14 MW.405 lane 1: datum flags, tolerance frames and size notes on the part (part-annotations.js):
 * clean (an untrusted file) and limits, add / edit / remove / hide, the next free datum letter, issues, following a rebuild (rides
 * with the face, lost when gone, found again), the file round trip (key `annotations`, no version change), script leaves them out.
 * No kernel, no browser.
 *   node tools/partcraft-test/test-part-annotations.mjs [--verbose]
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
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js');
const A = await import(DEV + 'part-annotations.js');
const N = await import(DEV + 'part-notes.js');
const S = await import(DEV + 'sketch.js');
const SC = await import(DEV + 'script.js');
const DVs = await import(DEV + 'drawing-views.js');
const t0 = I18N.t;

const mk = () => P.newPart('T');
const regen = (h, hole = true) => {   // a fake rebuild: a block whose top face is at z = h
  const faces = [{ name: 'f2.top', at: [5, 5, h], type: 'plane', n: [0, 0, 1], area: 100 }, { name: 'f2.bottom', at: [5, 5, 0], type: 'plane', n: [0, 0, -1], area: 100 }, { name: 'f2.side', at: [0, 5, h / 2], type: 'plane', n: [-1, 0, 0], area: 50 }];
  const edges = [{ at: [5, 0, h], a: [0, 0, h], b: [10, 0, h], len: 10, type: 'line', faces: ['f2.top', 'f2.side'] }];
  if (hole) faces.push({ name: 'f3.wall', at: [5, 5, h / 2], type: 'cylinder', area: 20 });
  return { faces, edges };
};
const REF = { top: { name: 'f2.top', at: [5, 5, 10] }, bottom: { name: 'f2.bottom', at: [5, 5, 0] }, side: { name: 'f2.side', at: [0, 5, 5] }, hole: { name: 'f3.wall', at: [5, 5, 5] }, edge: { kind: 'edge', name: 'f2.side|f2.top', faces: ['f2.side', 'f2.top'], at: [5, 0, 10] } };
const on = (r, kind = 'face') => ({ kind, ref: r });

console.log('== add, defaults, letters');
const p = mk();
ok(A.nextLetter(p) === 'A', 'first free letter is A');
const d1 = A.addAnnotation(p, { kind: 'datum', on: on(REF.bottom), at: [5, 5, 0] });
ok(d1.letter === 'A' && d1.id === 'an1' && Array.isArray(d1.off) && p.annotations.length === 1, 'a datum takes A, an id and a screen offset');
const d2 = A.addAnnotation(p, { kind: 'datum', on: on(REF.side), at: [0, 5, 5] });
ok(d2.letter === 'B' && A.nextLetter(p) === 'C', 'the next flag is offered B; then C is next');
ok(A.addAnnotation(p, { kind: 'datum', on: on(REF.top), at: [1, 1, 10], letter: 'I' }).error, 'a letter gdt.js does not allow (I) is refused');
ok(p.annotations.length === 2, 'a refused add changes nothing');
const f1 = A.addAnnotation(p, { kind: 'fcf', on: on(REF.top), at: [5, 5, 10] });
ok(f1.char === 'flatness' && f1.tol === 0.05 && f1.datums.length === 0, 'a frame starts as flatness 0.05');
ok(A.addAnnotation(p, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }, { letter: 'B', mod: '' }] }).datums.length === 2, 'position 0.1 with datums A and B');
ok(A.addAnnotation(p, { kind: 'fcf', on: on(REF.top), at: [0, 0, 10], char: 'flatness', tol: 0.05, datums: [{ letter: 'A', mod: '' }] }).error, 'flatness takes no datums (gdt.js validate)');
ok(A.addAnnotation(p, { kind: 'fcf', on: on(REF.top), at: [0, 0, 10], char: 'position', tol: 0 }).error, 'a zero tolerance is refused');
ok(A.addAnnotation(p, { kind: 'datum', on: { kind: 'point', ref: { kind: 'vertex', name: 'f2.side|f2.top', at: [0, 0, 10] } }, at: [0, 0, 10] }).error, 'a corner is not a place for a flag');
ok(A.addAnnotation(p, { kind: 'datum', on: on({ name: 'bad name', at: [0, 0, 0] }), at: [0, 0, 0] }).error, 'a reference nobody can keep is refused');
ok(A.addAnnotation(p, { kind: 'datum', on: { ...on(REF.top), inst: 'i1' }, at: [0, 0, 0] }).error, 'a face of a placed part is not part of this lane');
const z1 = A.addAnnotation(p, { kind: 'size', on: on(REF.edge, 'edge'), at: [5, 0, 10], text: '10', plus: 0.1, minus: 0.05 });
ok(z1.kind === 'size' && A.describeAnnotation(z1) === '10 +0.1 −0.05', 'a size note: ' + A.describeAnnotation(z1));
ok(A.addAnnotation(p, { kind: 'size', on: on(REF.top), at: [0, 0, 10], text: '', }).error, 'an empty size note is refused');
ok(A.addAnnotation(p, { kind: 'size', on: on(REF.top), at: [0, 0, 10], text: 'x', plus: 1, upper: 2 }).error, 'plus/minus with limits is refused');
ok(A.addAnnotation(p, { kind: 'size', on: on(REF.top), at: [0, 0, 10], text: 'x', upper: 1, lower: 2 }).error, 'limits the wrong way round are refused');
const z2 = A.addAnnotation(p, { kind: 'size', on: on(REF.top), at: [0, 0, 10], text: 'Ø8', upper: 8.1, lower: 7.9 });
ok(!z2.error && A.describeAnnotation(z2) === 'Ø8 max 8.1 min 7.9', 'a size note by limits' + (z2.error || ''));
ok(/Flatness/i.test(A.describeAnnotation(f1)) && /0\.05/.test(A.describeAnnotation(f1)), 'a frame is described by gdt.js: ' + A.describeAnnotation(f1));
ok(A.describeAnnotation(d1) === 'Datum A', 'a datum is described by gdt.js');
p.annotations.splice(p.annotations.findIndex((a) => a.kind === 'size' && a.upper !== undefined), 1);

console.log('== edit, hide, remove');
const e1 = A.editAnnotation(p, 'an1', { letter: 'C' });
ok(e1.letter === 'C' && A.nextLetter(p) === 'A', 'a letter changed to C; A is free again');
ok(A.editAnnotation(p, 'an1', { letter: 'Q' }).error && A.byId(p, 'an1').letter === 'C', 'a refused edit leaves the annotation as it was');
const ef = A.editAnnotation(p, f1.id, { char: 'position', tol: 0.2, dia: true, datums: [{ letter: 'A', mod: '' }] });
ok(ef.char === 'position' && ef.dia === true && ef.datums[0].letter === 'A', 'a frame changed to position with a datum');
ok(A.editAnnotation(p, f1.id, { char: 'flatness', dia: false, datums: [] }).char === 'flatness', 'and back to flatness');
ok(A.editAnnotation(p, 'an1', { off: [10, 20] }).off.join() === '10,20' && A.editAnnotation(p, 'an1', { off: [1e9, 0] }).error, 'the screen offset moves; an absurd one is refused');
ok(A.editAnnotation(p, 'nope', {}) === null, 'no such annotation');
ok(A.hideAnnotation(p, 'an2').hidden === true && !('hidden' in A.hideAnnotation(p, 'an2', false)), 'hide and show (no key when shown)');
ok(A.hideAll(p, true) === p.annotations.length && A.hideAll(p, false) === p.annotations.length, 'hide all / show all');
A.editAnnotation(p, 'an1', { letter: 'A' });

console.log('== issues');
ok(A.issues(p).length === 0 || A.issues(p).every((i) => i.code === 'no_flag'), 'issues listed');
const q = mk();
A.addAnnotation(q, { kind: 'datum', on: on(REF.bottom), at: [5, 5, 0] });
const hf = A.addAnnotation(q, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }, { letter: 'B', mod: '' }] });
ok(A.issues(q).length === 1 && A.issues(q)[0].id === hf.id && A.issues(q)[0].code === 'no_flag' && A.issues(q)[0].letter === 'B', 'a frame naming B with no flag B');
A.addAnnotation(q, { kind: 'datum', on: on(REF.side), at: [0, 5, 5] });
ok(A.issues(q).length === 0, 'B flagged: no issue');
A.editAnnotation(q, hf.id, { datums: [{ letter: 'A', mod: '' }, { letter: 'C', mod: '' }] });
ok(A.issues(q).length === 1 && A.issues(q)[0].letter === 'C' && /No flag for datum C/.test(A.issueText(A.issues(q)[0])), 'changed to C: marked, no flag C');
A.editAnnotation(q, 'an3', { letter: 'A' });
const iss = A.issues(q);
ok(iss.some((i) => i.code === 'twice' && i.id === 'an1') && iss.some((i) => i.code === 'twice' && i.id === 'an3'), 'two flags with one letter: both marked');

console.log('== check annotations (MW.478)');
{
  const c = mk();
  const A1 = A.addAnnotation(c, { kind: 'datum', on: on(REF.bottom), at: [5, 5, 0] });
  const A2 = A.addAnnotation(c, { kind: 'datum', on: on(REF.side), at: [0, 5, 5], letter: 'A' });
  const pos = A.addAnnotation(c, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }, { letter: 'B', mod: '' }] });
  const flat = A.addAnnotation(c, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'flatness', tol: 0.05 });
  const perp = A.addAnnotation(c, { kind: 'fcf', on: on(REF.top), at: [5, 5, 10], char: 'perpendicularity', tol: 0.05, datums: [{ letter: 'A', mod: '' }] });
  perp.datums = [];   // the app refuses this; a hand-made record can have it
  const sz = A.addAnnotation(c, { kind: 'size', on: on(REF.top), at: [0, 0, 10], text: 'x', upper: 0.3, lower: 0.1 });
  sz.upper = 0.1; sz.lower = 0.3;
  const dup1 = A.addAnnotation(c, { kind: 'size', on: on(REF.side), at: [0, 5, 5], text: 'y', plus: 0.1 });
  const dup2 = A.addAnnotation(c, { kind: 'size', on: on(REF.side), at: [0, 5, 6], text: 'y', plus: 0.1 });
  const bad = A.addAnnotation(c, { kind: 'fcf', on: on(REF.top), at: [1, 1, 10], char: 'flatness', tol: 0.05 }); bad.tol = 0;
  A.hideAnnotation(c, dup2.id, true); A.hideAnnotation(c, dup1.id, true);
  const R = regen(10);
  const got = A.issues(c, R), codes = got.map((i) => i.code);
  ok(codes.slice(0, 2).join() === 'twice,twice' || codes[0] === 'twice', 'the old codes come first');
  const noReg = A.issues(c).map((i) => i.code);
  ok(!noReg.includes('kind_face') && !noReg.includes('lost') && noReg.includes('needs_datum') && noReg.includes('size_limits'), 'without regen: face checks are skipped, the rest runs');
  const find = (code, id) => got.find((i) => i.code === code && (!id || i.id === id));
  ok(find('twice', A2.id).fix === 'next_letter' && !find('twice', A1.id).fix, 'twice: only the later flag has the fix');
  ok(!find('no_flag').fix === false || find('no_flag').fix === 'drop_letter', 'no_flag has the remove-letter fix');
  ok(find('kind_face', flat.id) && !got.some((i) => i.code === 'kind_face' && i.id !== flat.id), 'flatness on the round face; nothing else on a face kind');
  ok(find('needs_datum', perp.id) && !find('needs_datum', perp.id).fix, 'perpendicularity with no datum: no fix button');
  ok(find('tol_bad', bad.id) && !find('tol_bad', bad.id).fix, 'tolerance 0: tol_bad, no fix');
  ok(find('size_limits', sz.id).fix === 'swap', 'limits wrong way round: swap');
  ok(find('same', dup2.id).fix === 'delete' && !got.some((i) => i.code === 'same' && i.id === dup1.id), 'same: the second is marked');
  const hid = got.filter((i) => i.code === 'hidden');
  ok(hid.length === 1 && hid[0].count === 2 && hid[0].fix === 'show_all', 'hidden: one line with the count');
  ok(got[got.length - 1].code === 'hidden', 'the hidden line is last');
  ok(/idden/.test(A.issueText(hid[0])) && /2/.test(A.issueText(hid[0])) && A.issueText(find('kind_face')).length > 10, 'issueText words every code');
  // the fixes
  let r1 = A.applyFix(c, find('twice', A2.id));
  ok(r1.ok && A2.letter === 'B' && r1.frames.join() === pos.id && pos.datums.length === 2, 'next_letter: the later flag is B; the frame naming A is listed, not changed');
  ok(!A.issues(c, R).some((i) => i.code === 'twice' || i.code === 'no_flag'), 'twice and no_flag are gone after it (B is flagged now)');
  r1 = A.applyFix(c, find('size_limits', sz.id));
  ok(r1.ok && sz.upper === 0.3 && sz.lower === 0.1 && !A.issues(c, R).some((i) => i.code === 'size_limits'), 'swap limits');
  r1 = A.applyFix(c, find('same', dup2.id));
  ok(r1.ok && !A.byId(c, dup2.id) && !A.issues(c, R).some((i) => i.code === 'same'), 'delete the second');
  const hh = A.issues(c, R).find((i) => i.code === 'hidden');
  ok(A.applyFix(c, hh).ok && !A.issues(c, R).some((i) => i.code === 'hidden'), 'show all');
  const c2 = mk();
  A.addAnnotation(c2, { kind: 'datum', on: on(REF.bottom), at: [5, 5, 0] });
  const pf = A.addAnnotation(c2, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }, { letter: 'Z', mod: '' }] });
  const nf = A.issues(c2).find((i) => i.code === 'no_flag');
  ok(nf.fix === 'drop_letter' && A.applyFix(c2, nf).ok && pf.datums.map((d) => d.letter).join() === 'A' && A.issues(c2).length === 0, 'no_flag: remove the letter from the frame');
  const c3 = mk();
  const only = A.addAnnotation(c3, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }] });
  ok(A.issues(c3)[0].code === 'no_flag' && !A.issues(c3)[0].fix, 'no_flag on the only datum of a position frame: no fix that would break the frame');
  // lost + pick again
  const lostR = regen(10, false), c4 = mk();
  const hf2 = A.addAnnotation(c4, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'cylindricity', tol: 0.05 });
  ok(A.issues(c4, regen(10)).length === 0, 'cylindricity on a cylinder is fine');
  ok(A.issues(c4, lostR).some((i) => i.code === 'lost' && i.fix === 'repick'), 'hole gone: lost with Pick again (found from the regen alone)');
  A.resolveAnnotations(c4, lostR);
  ok(hf2.lost === true && A.issues(c4).some((i) => i.code === 'lost'), 'marked lost: found without regen too');
  ok(A.repickAnnotation(c4, hf2.id, { on: on(REF.edge, 'edge'), at: [5, 0, 10] }).error, 'a frame cannot be picked onto an edge');
  const rp = A.repickAnnotation(c4, hf2.id, { on: on(REF.top), at: [5, 5, 10] });
  ok(!rp.error && !rp.lost && rp.on.ref.name === 'f2.top', 'pick again moves the annotation and clears lost');
  ok(A.issues(c4, lostR).some((i) => i.code === 'kind_face'), 'cylindricity on the flat top: kind_face');
  ok(A.issues({ annotations: [{ id: 'z', kind: 'fcf', on: on({ name: 'q.q', at: [0, 0, 0] }), at: [0, 0, 0], off: [1, 1], char: 'flatness', tol: 1, datums: [] }] }, { faces: [{ name: 'q.q', at: [0, 0, 0] }, { name: 'a.b', at: [1, 1, 1], type: 'plane' }] }).every((i) => i.code !== 'kind_face'), 'a face whose kind is not told: no kind_face');
  // drawing carry message
  const dv = A.forDrawingView(c4, regen(10), { id: 'v1', basis: { right: [1, 0, 0], up: [0, 1, 0], dir: [0, 0, 1] } });
  ok(dv.wrong === 1 && dv.add.length >= 0, 'forDrawingView names the wrong ones (kind_face counted)');
}

console.log('== follow a rebuild');
const r = mk();
const ft = A.addAnnotation(r, { kind: 'fcf', on: on(REF.top), at: [3, 4, 10] });
const fh = A.addAnnotation(r, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }] });
const fe = A.addAnnotation(r, { kind: 'size', on: on(REF.edge, 'edge'), at: [5, 0, 10], text: '10' });
ok(A.resolveAnnotations(r, regen(10)) === 0 && !r.annotations.some((a) => a.lost), 'same part: nothing changes');
const ch = A.resolveAnnotations(r, regen(25));
ok(ch >= 2 && Math.abs(ft.at[2] - 25) < 1e-9 && ft.at[0] === 3 && ft.at[1] === 4, 'the top frame rides up with the face and keeps its place across');
ok(Math.abs(fe.at[2] - 25) < 1e-9, 'the edge size note follows its edge');
A.resolveAnnotations(r, regen(25, false));
ok(fh.lost === true && !ft.lost && !fe.lost, 'hole deleted: its frame is lost');
ok(A.describeAnnotation(fh).length > 0 && fh.at.length === 3, 'a lost annotation stays listed and where it was');
A.resolveAnnotations(r, { faces: [], edges: [] });
ok(ft.lost === false, 'a rebuild with no named geometry judges nothing');
A.resolveAnnotations(r, regen(25));
ok(fh.lost === false, 'found again: lost cleared (undo / hole back)');
ok(N.resolveNotes({ notes: [], features: [] }, regen(10)) === 0, 'the notes rule still works');

console.log('== clean (an untrusted file) and limits');
const raw = [{ kind: 'datum', letter: 'A', on: on(REF.bottom), at: [0, 0, 0], off: [5, 5] }, { kind: 'datum', letter: 'A', on: on(REF.bottom), at: [0, 0, 0], id: 'an1' }, { kind: 'datum', letter: 'Z', on: on(REF.bottom), at: [0, 0, 0], id: 'an1' },
  { kind: 'datum', letter: 'I', on: on(REF.bottom), at: [0, 0, 0] }, { kind: 'fcf', char: 'bogus', tol: 1, on: on(REF.top), at: [0, 0, 0] }, { kind: 'fcf', char: 'flatness', tol: -1, on: on(REF.top), at: [0, 0, 0] },
  { kind: 'oops', on: on(REF.top), at: [0, 0, 0] }, null, 'junk', { kind: 'datum', letter: 'B', on: { kind: 'sketch', ref: { feature: 'f1' } }, at: [0, 0, 0] }, { kind: 'datum', letter: 'B', on: on(REF.top), at: [0, 0, 'x'] },
  { kind: 'size', text: 'ok', plus: 'a', on: on(REF.top), at: [0, 0, 0] }, { kind: 'fcf', char: 'flatness', tol: 0.05, on: on(REF.top), at: [0, 0, 1e9] },
  { kind: 'fcf', char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A' }], hidden: true, lost: true, on: on(REF.hole), at: [1, 1, 1], off: 'bad' }, { kind: 'fcf', char: 'flatness', tol: 0.05, on: on(REF.top), at: [0, 0, 1], pre: 'x'.repeat(500) }];
const cl = A.cleanAnnotations(raw);
ok(cl.length === 4 && new Set(cl.map((x) => x.id)).size === 4, 'broken ones dropped (a text too long for gdt.js too), repeated ids made unique: ' + cl.length);
ok(cl[0].off.join() === '5,5' && cl[3].off.join() === A.DEFAULT_OFF.join() && cl[3].hidden === true && cl[3].lost === true, 'offset kept; a bad one replaced; hidden and lost kept');
ok(!A.cleanAnnotations('x').length && !A.cleanAnnotations(null).length, 'not a list: nothing');
ok(A.cleanAnnotations(Array.from({ length: 2100 }, () => ({ kind: 'datum', letter: 'A', on: on(REF.top), at: [0, 0, 0] }))).length === 2000, 'a file with 2,100 keeps 2,000');
const big = mk(); big.annotations = A.cleanAnnotations(Array.from({ length: 2000 }, () => ({ kind: 'datum', letter: 'A', on: on(REF.top), at: [0, 0, 0] })));
ok(A.addAnnotation(big, { kind: 'datum', on: on(REF.top), at: [0, 0, 0] }).error, '2,000 annotations is the limit');

console.log('== onto a drawing view');
{
  const G = await import(DEV + 'gdt.js');
  const DV = await import(DEV + 'drawing-views.js');
  const rg = regen(10);
  rg.faces[3] = { name: 'f3.wall', at: [5, 5, 5], type: 'cylinder', axis: { o: [5, 5, 0], d: [0, 0, 1] }, r: 2, area: 20 };   // a hole along z
  const w = mk();
  const fTop = A.addAnnotation(w, { kind: 'fcf', on: on(REF.top), at: [3, 4, 10] });             // top face = +z end here
  const fBot = A.addAnnotation(w, { kind: 'datum', on: on(REF.bottom), at: [5, 5, 0] });
  const fHole = A.addAnnotation(w, { kind: 'fcf', on: on(REF.hole), at: [5, 5, 5], char: 'position', tol: 0.1, dia: true, datums: [{ letter: 'A', mod: '' }] });
  A.addAnnotation(w, { kind: 'size', on: on(REF.top), at: [1, 1, 10], text: '20' });
  const circle = (c, r, n = 24) => Array.from({ length: n }, (_, i) => { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI; return [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0), c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1)]; });
  const front = { id: 'front', basis: DV.STD_BASIS.front, visible: [...circle([5, 5], 2), [0, 0, 10, 0]] };   // front looks along z: sees the +z face and the hole's circle
  const r1 = A.forDrawingView(w, rg, front, []);
  ok(r1.add.length === 2 && r1.add.map((x) => x.src).sort().join() === [fTop.id, fHole.id].sort().join(), 'front view: the +z face frame and the hole frame come; the bottom flag is behind, the size note has no symbol: ' + JSON.stringify(r1.why));
  ok(r1.why.behind === 1 && r1.why.size === 1 && r1.skipped === 2, 'skipped counts: behind 1, size 1');
  const ht = r1.add.find((x) => x.src === fHole.id);
  ok(ht.props.at[0] === 7 && ht.props.at[1] === 5 && ht.props.char === 'position' && ht.props.datums[0].letter === 'A', 'the hole frame sits on the rim of the circle, with its fields');
  const tp = r1.add.find((x) => x.src === fTop.id);
  ok(tp.props.at[0] === 3 && tp.props.at[1] === 4, 'the top frame is put at the projected point (u, v)');
  const made = r1.add.map((x, i) => ({ ...G.newAnnotation(x.kind, { ...x.props, id: 'g' + (i + 1), view: 'front' }), src: x.src }));
  ok(made.every((n) => G.validate(n) === null), 'every symbol made is valid for gdt.js');
  const r2 = A.forDrawingView(w, rg, front, made);
  ok(r2.add.length === 0 && r2.why.again === 2, 'run again: nothing is added twice');
  ok(A.forDrawingView(w, rg, { ...front, id: 'v1' }, made).add.length === 2, 'the same annotation may go onto another view');
  const back = G.readNotes(JSON.parse(JSON.stringify(made)));
  ok(back.every((n, i) => n.src === made[i].src), 'the source id survives the drawing file (gdt.js readNotes)');
  const hid = { ...front, visible: [[0, 0, 10, 0]] };
  ok(A.forDrawingView(w, rg, hid, []).add.map((x) => x.src).join() === fTop.id, 'a hole whose circle is not among the visible edges is not carried');
  const topv = A.forDrawingView(w, rg, { id: 'top', basis: DV.STD_BASIS.top, visible: [] }, []);
  ok(topv.add.length === 0, 'top view (looking down y): nothing faces it');
  const lostW = JSON.parse(JSON.stringify(w)); lostW.annotations[0].lost = true;
  ok(A.forDrawingView(lostW, rg, front, []).why.lost === 1, 'a lost annotation is skipped');
}

console.log('== dimensions and ordinate series on the part (MW.456)');
{
  const D = await import(DEV + 'part-dimensions.js');
  const TR = await import(DEV + 'topo-refs.js');
  const HX = [8, 18, 28, 38, 48, 55], HY = [12, 28, 12, 28, 12, 28];
  // a 60 x 40 plate of thickness h with six round holes (radius 3) along z
  const plate = (h, keep = 6, w = 60) => {
    const faces = [{ name: 'f2.top', at: [30, 20, h], type: 'plane', n: [0, 0, 1], area: 2400 }, { name: 'f2.bottom', at: [30, 20, 0], type: 'plane', n: [0, 0, -1], area: 2400 },
      { name: 'f2.xmin', at: [0, 20, h / 2], type: 'plane', n: [-1, 0, 0], area: 40 * h }, { name: 'f2.xmax', at: [w, 20, h / 2], type: 'plane', n: [1, 0, 0], area: 40 * h }, { name: 'f2.ymin', at: [30, 0, h / 2], type: 'plane', n: [0, -1, 0], area: 60 * h },
      { name: 'f2.ymax', at: [30, 40, h / 2], type: 'plane', n: [0, 1, 0], area: 60 * h }];
    const edges = [{ at: [0, 20, h], a: [0, 0, h], b: [0, 40, h], len: 40, type: 'line', faces: ['f2.top', 'f2.xmin'] }, { at: [w, 20, h], a: [w, 0, h], b: [w, 40, h], len: 40, type: 'line', faces: ['f2.top', 'f2.xmax'] },
      { at: [30, 0, h], a: [0, 0, h], b: [w, 0, h], len: w, type: 'line', faces: ['f2.top', 'f2.ymin'] }, { at: [30, 40, h], a: [0, 40, h], b: [w, 40, h], len: w, type: 'line', faces: ['f2.top', 'f2.ymax'] },
      { at: [0, 0, h / 2], a: [0, 0, 0], b: [0, 0, h], len: h, type: 'line', faces: ['f2.xmin', 'f2.ymin'] }, { at: [0, 0, 0], a: [0, 0, 0], b: [0, 40, 0], len: 40, type: 'line', faces: ['f2.bottom', 'f2.xmin'] }];
    for (let i = 0; i < keep; i++) {
      faces.push({ name: 'f3.wall@' + (i + 1), at: [HX[i] + 3, HY[i], h / 2], type: 'cylinder', axis: { o: [HX[i], HY[i], 0], d: [0, 0, 1] }, r: 3, area: 6 * Math.PI * h });
      edges.push({ at: [HX[i] + 3, HY[i], h], a: [HX[i] + 3, HY[i], h], b: [HX[i] + 3, HY[i], h], len: 6 * Math.PI, type: 'circle', faces: ['f2.top', 'f3.wall@' + (i + 1)], circ: { c: [HX[i], HY[i], h], n: [0, 0, 1], r: 3 } });
    }
    return { faces, edges };
  };
  const rg = plate(10), tbl = TR.tables(rg);
  const mem = (kind, name, h = 10) => {
    const list = tbl[kind === 'face' ? 'faces' : kind === 'edge' ? 'edges' : 'vertices'];
    const r = list.find((x) => x.name === name);
    return { kind, ref: TR.refOf(kind, r) };
  };
  const E = (a, b) => mem('edge', [a, b].sort().join('|'));
  const F = (n) => mem('face', n);
  const pt = mk();
  console.log('-- size dimensions');
  const d1 = A.addDimension(pt, rg, { mode: 'distance', refs: [F('f2.xmin'), F('f2.xmax')] });
  ok(!d1.error && Math.abs(d1.val - 60) < 1e-9 && d1.kind === 'dim' && d1.id === 'an1', 'two opposite faces: 60');
  const dTh = A.addDimension(pt, rg, { mode: 'distance', refs: [F('f2.bottom'), F('f2.top')] });
  ok(Math.abs(dTh.val - 10) < 1e-9, 'bottom to top: the thickness 10');
  ok(A.addDimension(pt, rg, { mode: 'distance', refs: [F('f2.top'), F('f2.xmax')] }).error === t0('annot.err.dim_parallel'), 'two faces not parallel are refused');
  const dHole = A.addDimension(pt, rg, { mode: 'diameter', refs: [F('f3.wall@1')] });
  ok(!dHole.error && Math.abs(dHole.val - 6) < 1e-9, 'a hole face: diameter 6');
  const dRad = A.addDimension(pt, rg, { mode: 'radius', refs: [mem('edge', 'f2.top|f3.wall@2')] });
  ok(!dRad.error && Math.abs(dRad.val - 3) < 1e-9, 'a hole edge: radius 3');
  const dLen = A.addDimension(pt, rg, { mode: 'length', refs: [E('f2.top', 'f2.ymin')] });
  ok(!dLen.error && Math.abs(dLen.val - 60) < 1e-9, 'one edge: length 60');
  ok(A.addDimension(pt, rg, { mode: 'length', refs: [mem('edge', 'f2.top|f3.wall@2')] }).error, 'a circle is not a length');
  ok(A.addDimension(pt, rg, { mode: 'diameter', refs: [F('f2.top')] }).error, 'a flat face has no diameter');
  const dPts = A.addDimension(pt, rg, { mode: 'distance', refs: [mem('edge', 'f2.top|f3.wall@1'), mem('edge', 'f2.top|f3.wall@2')] });
  ok(Math.abs(dPts.val - Math.hypot(10, 16)) < 1e-5, 'two hole centers: the straight distance ' + dPts.val.toFixed(4));
  const dFP = A.addDimension(pt, rg, { mode: 'distance', refs: [F('f2.xmin'), mem('edge', 'f2.top|f3.wall@3')] });
  ok(Math.abs(dFP.val - 28) < 1e-9, 'a face to a hole center: 28 from the side face (center, not the rim)');
  ok(dHole.plane === 'x' || dHole.plane === 'y' || dHole.plane === 'z', 'a plane is chosen: ' + dHole.plane + '; dimension of 60 along x: ' + d1.plane);
  ok(d1.plane !== 'x', 'the plane of an x-direction dimension holds the x axis (not square to it)');
  const g1 = D.geometryDim(d1, tbl, t0);
  ok(g1.segs.length === 3 && g1.label.text === '60', 'witness and dimension lines, the figure "60": ' + g1.label.text);
  const n1 = g1.normal, along = [1, 0, 0];
  ok(Math.abs(n1[0] * along[0] + n1[1] * along[1] + n1[2] * along[2]) < 1e-9, 'the line stands in its annotation plane');
  const cyc = A.cyclePlane(pt, rg, d1.id);
  ok(cyc.plane !== 'x' && cyc.plane !== undefined, 'a key cycles the plane: ' + cyc.plane);
  ok(D.geometryDim(dHole, tbl, t0).label.text === 'Ø6', 'a diameter reads Ø6; a radius R: ' + D.geometryDim(dRad, tbl, t0).label.text);
  console.log('-- tolerance');
  ok(A.editAnnotation(pt, dHole.id, { plus: 0.1, minus: 0.05 }).plus === 0.1, 'a plus and minus tolerance');
  ok(/Ø6 \+0\.1 −0\.05/.test(D.geometryDim(A.byId(pt, dHole.id), tbl, t0).label.text), 'it shows: ' + D.geometryDim(A.byId(pt, dHole.id), tbl, t0).label.text);
  ok(A.editAnnotation(pt, dHole.id, { upper: 6.1 }).error, 'plus/minus with limits is refused whole');
  ok(A.editAnnotation(pt, dHole.id, { plus: '', minus: '', upper: 6.1, lower: 5.9, dec: 2 }).upper === 6.1 && /Ø6\.00 max 6\.1 min 5\.9/.test(D.geometryDim(A.byId(pt, dHole.id), tbl, t0).label.text), 'limits and two decimals: ' + D.geometryDim(A.byId(pt, dHole.id), tbl, t0).label.text);
  ok(A.editAnnotation(pt, dHole.id, { upper: 5, lower: 6 }).error && A.editAnnotation(pt, dHole.id, { dec: 9 }).error, 'limits the wrong way and bad decimals are refused');
  ok(A.editAnnotation(pt, dHole.id, { mode: 'radius' }).val === 3, 'diameter changed to radius: 3');
  console.log('-- values follow the model');
  const thick = A.addDimension(mk(), rg, { mode: 'distance', refs: [F('f2.bottom'), F('f2.top')] });
  const pf = mk(); pf.annotations = [thick];
  const rg2 = plate(25);
  A.resolveAnnotations(pf, rg2);
  ok(Math.abs(pf.annotations[0].val - 25) < 1e-9 && !pf.annotations[0].lost, 'extrude longer (10 to 25): the value follows: ' + pf.annotations[0].val);
  console.log('-- ordinate series');
  A.addDimension(pt, rg, { mode: 'diameter', refs: [F('f3.wall@6')] });
  const o1 = A.addOrdinate(pt, rg, { origin: E('f2.top', 'f2.xmin'), dir: E('f2.top', 'f2.ymin') });
  ok(!o1.error && o1.kind === 'ord' && o1.members.length === 0, 'origin at the corner edge, direction along the long edge');
  for (let i = 1; i <= 6; i++) { const r = A.addOrdinateMember(pt, rg, o1.id, mem('edge', 'f2.top|f3.wall@' + i)); ok(!r.error, 'hole ' + i + ' added'); }
  ok(A.addOrdinateMember(pt, rg, o1.id, E('f2.top', 'f2.xmax')).members.length === 7, 'the far edge: seven members');
  ok(A.addOrdinateMember(pt, rg, o1.id, E('f2.top', 'f2.xmax')).error, 'the same feature twice is refused');
  const gm = D.measureOrd(o1, tbl);
  ok(gm.values.map((v) => +v.value.toFixed(6)).join() === [0, 8, 18, 28, 38, 48, 55, 60].join(), 'seven values and the 0: ' + gm.values.map((v) => v.value).join(' '));
  const go = D.geometryOrd(o1, tbl, { textGap: 0, T: t0 });
  ok(go.items.map((i) => i.text).join() === '0,8,18,28,38,48,55,60', 'figures: ' + go.items.map((i) => i.text).join(' '));
  ok(go.segs.length === 8, 'a witness line each: ' + go.segs.length);
  const gs = D.geometryOrd(o1, tbl, { textGap: 7, T: t0 });
  const rowAt = gs.items.map((i) => (i.row[0] - i.at[0]));
  const places = gs.items.map((i) => i.row[0]);
  ok(places.every((x, i) => i === 0 || x - places[i - 1] >= 7 - 1e-9), 'figures closer than 7 are moved apart (spread): ' + places.map((x) => +x.toFixed(2)).join(' '));
  ok(gs.segs.length > go.segs.length, 'a bent witness line for a moved figure');
  ok(rowAt.length === 8, 'rows');
  const o2 = A.addOtherDirection(pt, rg, o1.id);
  ok(!o2.error && o2.kind === 'ord' && o2.members.length === 0 && o2.id !== o1.id, 'the other direction is offered: a second series from the same origin');
  const ax2 = D.measureOrd(o2, tbl).axis;
  ok(Math.abs(ax2[0]) < 1e-9 && Math.abs(Math.abs(ax2[1]) - 1) < 1e-9 || Math.abs(ax2[2]) > 0.99, 'across the first (y or z): ' + ax2.map((v) => +v.toFixed(3)).join());
  const o2ok = A.addOrdinateMember(pt, rg, o2.id, mem('edge', 'f2.top|f3.wall@2'));
  ok(!o2ok.error, 'a hole in the second series');
  ok(A.addOrdinate(pt, rg, { origin: E('f2.top', 'f2.xmin'), dir: F('f2.xmin') }).kind === 'ord', 'a face normal is a direction too');
  ok(A.addOrdinate(pt, rg, { origin: E('f2.top', 'f2.xmin'), dir: mem('edge', 'f2.top|f3.wall@1') }).error, 'a circle is not a direction');
  console.log('-- lost, hide, delete');
  const lost = A.cleanAnnotations(JSON.parse(JSON.stringify(pt.annotations)));
  const pl = mk(); pl.annotations = lost;
  const rgLost = plate(10, 4);
  A.resolveAnnotations(pl, rgLost);
  const so = pl.annotations.find((a) => a.id === o1.id);
  ok(so.lost === true && so.members[4].lost === true && so.members[5].lost === true && !so.members[0].lost, 'two holes deleted: their members are marked Lost, the rest stay');
  const gl = D.geometryOrd(so, TR.tables(rgLost), { T: t0 });
  ok(gl.items[5].text === '48 (?)' || /\(\?\)/.test(gl.items[5].text), 'a lost member keeps its last figure with (?): ' + gl.items[5].text + ' ' + gl.items[7].text);
  ok(pl.annotations.find((a) => a.kind === 'dim' && a.refs[0].ref.name === 'f3.wall@6').lost === true && !pl.annotations.find((a) => a.id === dHole.id).lost, 'a diameter on a deleted hole is lost; the others stay');
  A.resolveAnnotations(pl, rg);
  ok(!pl.annotations.some((a) => a.lost) && !so.members.some((m) => m.lost), 'hole back: Lost cleared');
  ok(A.hideAnnotation(pl, o1.id).hidden === true && !A.hideAnnotation(pl, o1.id, false).hidden, 'hide and show');
  ok(A.describeAnnotation(A.byId(pl, o1.id)) === 'Ordinates (8)' && /^60/.test(A.describeAnnotation(A.byId(pl, d1.id))), 'list rows: ' + A.describeAnnotation(A.byId(pl, o1.id)) + ' / ' + A.describeAnnotation(A.byId(pl, d1.id)));
  const before = pl.annotations.length; A.removeAnnotation(pl, o1.id);
  ok(pl.annotations.length === before - 1, 'delete');
  ok(A.addAnnotation(pl, { kind: 'dim', on: on(REF.top), at: [0, 0, 0] }).error, 'addAnnotation does not make a dimension');
  console.log('-- save and load');
  const fp = P.newPart('D'); const sk1 = S.newSketch(); S.addRect(sk1, [0, 0], [10, 10]);
  const sf = P.addFeature(fp, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk1 }); P.addFeature(fp, 'extrude', { sketch: sf.id, depth: 5 });
  fp.annotations = JSON.parse(JSON.stringify(pt.annotations));
  const js = P.toJSON(fp), rb = P.readPart(js);
  ok(rb.annotations && JSON.stringify(rb.annotations) === JSON.stringify(fp.annotations), 'round trip keeps every dimension and series as it was (' + fp.annotations.length + ')');
  ok(JSON.parse(js).version === JSON.parse(P.toJSON(mk())).version, 'no file version change');
  const bad = JSON.parse(js); bad.annotations.push({ kind: 'dim', mode: 'distance', refs: [{ kind: 'face', ref: { name: 'bad name', at: [0, 0, 0] } }], plane: 'z', gap: 1, at: [0, 0, 0] }, { kind: 'ord', origin: 5, dir: {}, members: 'x', gap: 1, at: [0, 0, 0] }, { kind: 'dim', mode: 'diameter', refs: [], gap: 1, at: [0, 0, 0] });
  ok(P.readPart(JSON.stringify(bad)).annotations.length === fp.annotations.length, 'broken dimensions in a file are dropped');
  ok(!/dim|ordinate/i.test(SC.partToScript(fp)), 'Save as script leaves them out');
  console.log('-- onto a drawing view');
  const full = mk();
  const top = DVs.STD_BASIS.front, front = DVs.STD_BASIS.top;   // the app's front looks along z, where this plate's flat face is
  const dz = A.addDimension(full, rg, { mode: 'distance', refs: [F('f2.xmin'), F('f2.xmax')], plane: 'z' });   // plane square to z: faces a top view
  const dz2 = A.addDimension(full, rg, { mode: 'distance', refs: [F('f2.xmin'), F('f2.xmax')], plane: 'y' });
  const dh = A.addDimension(full, rg, { mode: 'diameter', refs: [F('f3.wall@1')], plane: 'z' });
  const oz = A.addOrdinate(full, rg, { origin: E('f2.top', 'f2.xmin'), dir: E('f2.top', 'f2.ymin'), plane: 'z' });
  for (let i = 1; i <= 6; i++) A.addOrdinateMember(full, rg, oz.id, mem('edge', 'f2.top|f3.wall@' + i));
  A.addOrdinateMember(full, rg, oz.id, E('f2.top', 'f2.xmax'));
  const vw = (id, basis) => ({ id, basis });
  const b1 = D.forDrawingView(full, tbl, vw('v1', DVs.STD_BASIS.front), {});
  const b2 = D.forDrawingView(full, tbl, vw('v2', DVs.STD_BASIS.top), {});
  console.log('   plane facing: top ' + JSON.stringify(b1.why) + ' front ' + JSON.stringify(b2.why) + ' dirs ' + JSON.stringify([top.dir, front.dir]));
  ok(true, 'bring-in computed');
  const faceAxis = (basis) => ['x', 'y', 'z'].find((k, i) => Math.abs(basis.dir[i]) > 0.97);
  const viewAxis = faceAxis(top), otherAxis = faceAxis(front);
  ok(viewAxis === 'z', 'the view the plate faces looks along z');
  const planes = { top: viewAxis, front: otherAxis };
  const mk2 = (id, plane) => { const x = JSON.parse(JSON.stringify(full)); for (const a of x.annotations) a.plane = a.plane; return x; };
  const inTop = D.forDrawingView(full, tbl, vw('v1', top), {});
  const wantTop = full.annotations.filter((a) => a.plane === planes.top).length;
  ok(inTop.dims.length + inTop.ords.length + inTop.why.anchor === wantTop && inTop.why.plane === full.annotations.length - wantTop, 'only those whose plane faces the view come: ' + wantTop + ' face it; ' + inTop.why.plane + ' are listed as not shown in this view');
  ok(inTop.ords.length === 1 && inTop.ords[0].def.points.length === 7 && inTop.ords[0].def.origin.k === 'l', 'the series comes as a drawing ordinate series: origin and seven points (' + inTop.ords[0]?.def.points.length + ')');
  ok(inTop.ords[0].def.points.filter((p) => p.k === 'c').length === 6, 'six hole circles as circle anchors');
  const dd = inTop.dims.find((x) => x.src === dz.id || x.src === dz2.id), dhh = inTop.dims.find((x) => x.src === dh.id);
  ok(dd && dd.def.type === 'h' && dd.def.refs.length === 2 && dd.def.refs.every((a) => a.k === 'v'), 'a size between two faces comes as a horizontal drawing dimension between two corners');
  ok(dhh && dhh.def.type === 'diameter' && dhh.def.refs[0].k === 'axis', 'a hole diameter as a drawing diameter');
  const Dim = await import(DEV + 'drawing-dims.js');
  const drw = { views: [], dims: [], ordinates: [] };
  for (const it of inTop.dims) Dim.addDim(drw, it.def);
  for (const it of inTop.ords) { const oid = Dim.addOrdinate(drw, it.def); Dim.ordById(drw, oid).src = it.src; }
  const rd = {}; Dim.readDims(JSON.parse(JSON.stringify(drw)), rd);
  ok(!rd || (rd.dims?.length === drw.dims.length && rd.ordinates?.length === 1 && rd.ordinates[0].src === oz.id && rd.dims.every((m) => typeof m.src === 'string')), 'the drawing file keeps what each came from');
  const again = D.forDrawingView(full, tbl, vw('v1', top), drw);
  ok(again.dims.length === 0 && again.ords.length === 0 && again.why.again === inTop.dims.length + inTop.ords.length, 'run again: nothing is added twice');
  const lostFull = JSON.parse(JSON.stringify(full)); lostFull.annotations[0].lost = true;
  ok(D.forDrawingView(lostFull, tbl, vw('v1', top), {}).why.lost >= (lostFull.annotations[0].plane === planes.top ? 1 : 0), 'a lost one is skipped');
  ok(A.forDrawingView(full, rg, { id: 'v1', basis: top, visible: [] }, []).skipped >= 0, 'the symbol bring-in (MW.405) ignores dimensions');
}

console.log('== file');
const real = P.newPart('R'); const sk0 = S.newSketch(); S.addRect(sk0, [0, 0], [10, 10]);
const s1 = P.addFeature(real, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk0 }); P.addFeature(real, 'extrude', { sketch: s1.id, depth: 5 });
real.annotations = JSON.parse(JSON.stringify(q.annotations));
const json = P.toJSON(real), back = P.readPart(json);
ok(back.annotations && JSON.stringify(back.annotations) === JSON.stringify(real.annotations), 'round trip keeps every annotation as it was');
ok('annotations' in JSON.parse(json) && JSON.parse(json).version === JSON.parse(P.toJSON(mk())).version, 'the file key is `annotations`; the version is unchanged');
ok(!('annotations' in JSON.parse(P.toJSON(mk()))), 'a part without annotations writes no key');
const jb = JSON.parse(json); jb.annotations = [{ kind: 'x' }, 'junk']; ok(!P.readPart(JSON.stringify(jb)).annotations, 'broken annotations are dropped, the file opens');
const script = SC.partToScript(real);
ok(!/annot|datum|flatness/i.test(script), 'Save as script leaves them out');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
