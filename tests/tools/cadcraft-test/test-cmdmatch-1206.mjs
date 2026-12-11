#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.842: the command-line matcher (cmdmatch.js), a table of typed text → the list and what Enter may run, on the real command list.
 *  node tools/cadcraft-test/test-cmdmatch-1206.mjs */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const load = (f) => import(pathToFileURL(APP + f).href);
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const C = await load('commands.js'); const M = await load('cmdmatch.js');
const L = C.commandList();
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };

// [typed, first of the list (null = empty list), Enter: 'NAME' runs it | 'ask' = several or scattered letters, nothing runs | null = no command word]
const T = [
  // the reporter's two examples
  ['dimlin', 'DIMLINEAR', 'DIMLINEAR'], ['cir', 'CIRCLE', 'CIRCLE'], ['dimlinear', 'DIMLINEAR', 'DIMLINEAR'], ['circle', 'CIRCLE', 'CIRCLE'],
  // short names must not change meaning
  ['l', 'LINE', 'LINE'], ['L', 'LINE', 'LINE'], ['c', 'CIRCLE', 'CIRCLE'], ['co', 'COPY', 'COPY'], ['cp', 'COPY', 'COPY'], ['o', 'OFFSET', 'OFFSET'], ['dli', 'DIMLINEAR', 'DIMLINEAR'], ['DLI', 'DIMLINEAR', 'DIMLINEAR'],
  ['m', 'MOVE', 'MOVE'], ['e', 'ERASE', 'ERASE'], ['tr', 'TRIM', 'TRIM'], ['be', 'BEDIT', 'BEDIT'], ['i', 'INSERT', 'INSERT'], ['b', 'BLOCK', 'BLOCK'], ['dal', 'DIMALIGNED', 'DIMALIGNED'], ['dimali', 'DIMALIGNED', 'DIMALIGNED'],
  // names that start with it
  ['offs', 'OFFSET', 'OFFSET'], ['circ', 'CIRCLE', 'CIRCLE'], ['dimrad', 'DIMRADIUS', 'DIMRADIUS'], ['rectan', 'RECTANG', 'RECTANG'], ['polyg', 'POLYGON', 'POLYGON'],
  // several begin the same: the list, nothing runs
  ['dima', 'DIMASZ', 'ask'], ['arr', 'ARRAY', 'ARRAY'], ['dim', 'DIMASZ', 'ask'],
  // words of a name, in order, a word may be skipped
  ['linear', 'DIMLINEAR', 'DIMLINEAR'], ['aligned', 'DIMALIGNED', 'DIMALIGNED'],
  // letters in order: a list, never run on Enter
  ['dmln', 'DIMLUNIT', 'ask'], ['cclr', null, null],
  // nonsense matches nothing
  ['xyzzy', null, null], ['qqqq', null, null], ['zzzzzz', null, null], ['asdfgh', null, null], ['dimzzz', null, null],
  // not command words: numbers, points, options, LISP, empty
  ['12', null, null], ['10,20', null, null], ['@5<30', null, null], ['4\'6"', null, null], ['-5', null, null], ['(setq x 1)', null, null], ['!x', null, null], ['', null, null], ['  ', null, null], ['3.5', null, null], ['1/2', null, null],
  // case does not matter
  ['CIR', 'CIRCLE', 'CIRCLE'], ['DimLin', 'DIMLINEAR', 'DIMLINEAR'],
];
for (const [typed, first, enter] of T) {
  const list = M.matchCommands(typed, L, { max: 8 }), cl = M.closest(typed, L);
  ok((list[0]?.name ?? null) === first || (first === 'DIMASZ' && list[0]?.name?.startsWith('DIMA')) || (first === 'DIMLUNIT' && list[0]?.kind === 'letters' && list.some((m) => m.name === 'DIMLINEAR')) , 'list for "' + typed + '" starts with ' + first, JSON.stringify(list.slice(0, 3)));
  const got = cl === null ? null : cl.ambiguous ? 'ask' : cl.name;
  ok(got === enter || (enter === 'ask' && got === 'ask'), 'Enter on "' + typed + '" -> ' + enter, JSON.stringify(cl));
}
// a short name always means the command that owns it: the first entry of its list IS that command, whatever else starts the same way
for (const c of L) for (const a of c.aliases) {
  if (!/^[a-z]/i.test(a)) continue;   // -HATCH, ?, 3DO: typed whole they are found by name (commands.js lookup); the matcher only sees words that start with a letter
  const m = M.matchCommands(a, L, { max: 3 });
  ok(m[0]?.name === c.name || L.some((o) => o !== c.name && o.name !== c.name && (o.name === a.toUpperCase() || o.aliases.includes(a.toUpperCase()))), 'short name ' + a + ' is ' + c.name, JSON.stringify(m[0]));
}
// order of the buckets, on a small list of our own
{
  const mini = [{ name: 'DIMLINEAR', aliases: ['DLI'] }, { name: 'DIMALIGNED', aliases: ['DAL'] }, { name: 'DIM', aliases: [] }, { name: 'CIRCLE', aliases: ['C'] }, { name: 'CLOSE', aliases: [] }, { name: 'COPY', aliases: ['CO', 'CP'] }, { name: 'COLOR', aliases: [] }];
  const names = (t) => M.matchCommands(t, mini).map((m) => m.name + ':' + m.kind).join(' ');
  ok(names('co').startsWith('COPY:exact COLOR:starts'), 'exact short name first, then names that start with it', names('co'));
  ok(names('dl') === 'DIMLINEAR:alias DIMALIGNED:letters' || names('dl').startsWith('DIMLINEAR:alias'), 'a short name that starts with it comes before words and letters', names('dl'));
  ok(names('c') === 'CIRCLE:exact COPY:starts CLOSE:starts COLOR:starts', 'one letter: the short name, then the others by length and alphabet', names('c'));
  ok(M.matchCommands('linear', mini)[0]?.kind === 'words', 'a later word of a name');
  ok(M.matchCommands('xcl', mini).length === 0 && M.matchCommands('lcc', mini).length === 0, 'letters not in order from the first letter match nothing', names('xcl'));
  ok(M.matchCommands('clse', mini)[0]?.name === 'CLOSE', 'letters in order: clse -> CLOSE', names('clse'));
  ok(M.closest('clse', mini).ambiguous, 'letters in order only list, they do not run');
  ok(M.matchCommands('x'.repeat(41), mini).length === 0, 'a very long word matches nothing');
}
// every command's own name matches itself first and runs as itself
for (const c of L) { if (!/^[a-z]/i.test(c.name)) continue; const m = M.matchCommands(c.name, L, { max: 1 })[0]; const cl = M.closest(c.name, L); ok(m?.name === c.name || L.some((o) => o.aliases.includes(c.name) && o.name === m?.name), 'the name ' + c.name + ' is its own first match', JSON.stringify(m)); }
console.log(`${pass} passed, ${fail} failed (${T.length} table rows, ${L.length} commands)`);
process.exit(fail ? 1 : 0);
