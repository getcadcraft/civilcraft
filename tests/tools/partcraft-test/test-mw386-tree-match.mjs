#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mw386-tree-match.mjs — 0.14 MW.386: the tree search matcher (pieces, * ?, escapes, case, accents, several words), the history filter and the assembly Parts fields. No browser.
 *   node tools/partcraft-test/test-mw386-tree-match.mjs [--verbose] */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const { compile } = await import(DEV + 'tree-match.js');
const HF = await import(DEV + 'history-folders.js');
const { asmRows } = await import(DEV + 'asm-tree.js');
const m = (q, ...f) => compile(q)(f);
ok(compile('  ') === null, 'blank = nothing asked');
ok(m('m6', 'M6x16') && !m('m7', 'M6x16'), 'a piece, case ignored');
ok(m('M6*', 'M6x16') && m('M6*', 'M6x20') && !m('M6*', 'M8x20'), 'M6*');
ok(m('M?x20', 'M6x20') && m('M?x20', 'M8x20') && !m('M?x20', 'M6x16'), 'M?x20');
ok(m('bracket-??-L', 'bracket-01-L') && !m('bracket-??-L', 'bracket-01-R') && !m('bracket-??-L', 'bracket-1-L'), 'bracket-??-L');
ok(!m('M6', ''), 'empty field never matches');
ok(!m('x*', 'M6x16'), 'a pattern covers the whole field, not a piece');
ok(m('*x*', 'M6x16') && m('*', 'anything') && m('**', 'a'), 'stars');
ok(m('a*b*c', 'aXXbYYc') && !m('a*b*c', 'aXXbYY') && m('a*a', 'aaa'), 'several stars, backtracking');
ok(m('a\\*b', 'xa*by') && !m('a\\*b', 'axb'), 'escaped star is a piece with a star');
ok(m('a\\?*', 'a?z') && !m('a\\?*', 'abz'), 'escaped ? then a star');
ok(m('a\\\\*', 'a\\z'), 'escaped backslash');
ok(m('ECROU*', 'écrou M8') && m('ecrou', 'Écrou'), 'accents folded');
ok(m('bolt M6*', 'Bolt', 'M6x20') && !m('bolt M6*', 'Bolt', 'M8x20'), 'several words, each against any field');
ok(m('(', 'a (b') && m('[a-z]+', 'q [a-z]+ q') && !m('[a-z]+', 'abc'), 'regex characters are plain');
const f = { id: 'f1', name: 'Cut-extrude 1' };
const ctx = { result: () => ({}), names: () => ['wall'] };
ok(HF.passes(f, { text: 'cut*' }, ctx) && HF.passes(f, { text: 'cut' }, ctx) && !HF.passes(f, { text: 'extrude*' }, ctx) && HF.passes(f, { text: 'w?ll' }, ctx), 'history: name and dimension names');
// assembly rows
const nm = { i1: 'M6x16', i2: 'M6x20', i3: 'M8x20', i4: 'bracket-01-L', i5: 'bracket-02-L', i6: 'bracket-01-R', s1: 'Sub', i7: 'bracket-03-L' };
const flat = [{ kind: 'inst', id: 'i1', depth: 0 }, { kind: 'inst', id: 'i2', depth: 0 }, { kind: 'inst', id: 'i3', depth: 0 }, { kind: 'inst', id: 'i4', depth: 0 }, { kind: 'inst', id: 'i5', depth: 0 }, { kind: 'inst', id: 'i6', depth: 0 }, { kind: 'sub', id: 's1', depth: 0 }, { kind: 'inst', id: 'i7', depth: 1 }];
const names = (k, id) => nm[id];
const ids = (q, fields) => asmRows(flat, names, { query: q, fields }).filter((r) => r.kind === 'inst').map((r) => r.id).join(',');
ok(ids('M6*') === 'i1,i2', 'assembly M6*');
ok(ids('M?x20') === 'i2,i3', 'assembly M?x20');
ok(ids('bracket-??-L') === 'i4,i5,i7', 'assembly: the sub-assembly opens to show the one inside');
const rows = asmRows(flat, names, { query: 'bracket-03*' });
ok(rows.map((r) => r.id).join(',') === 's1,i7' && rows[0].open, 'the group is open while searching');
const fl = (k, id) => (id === 'i3' ? ['', 'PN-0042', 'steel plate.pc', 'Steel', 'A plate'] : []);
ok(ids('PN-00*', fl) === 'i3' && ids('steel', fl) === 'i3' && ids('*.pc', fl) === 'i3' && ids('PN-00*') === '', 'assembly: number, file, material, description');
ok(ids('') === 'i1,i2,i3,i4,i5,i6,i7', 'no query: all parts');
console.log(`mw386 tree match: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
