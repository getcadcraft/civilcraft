#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.859: command names in the interface language (cmdnames.js): the label list matches ui.inc, the collisions of translated labels with English
 *  names and short names in three languages, and the precedence.  node tools/cadcraft-test/test-cmdnames-1214.mjs */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const load = (f) => import(pathToFileURL(APP + f).href);
const json = (l) => JSON.parse(fs.readFileSync(APP + 'lang/' + l + '.json', 'utf8'));
const I18n = await load('i18n.js');
const use = (l) => I18n.init({ locale: l, strings: json(l) });
use('en');
const C = await load('commands.js');
// the command modules the page loads for their side effect (they add commands): the same list cadcraft.js imports
for (const m of fs.readFileSync(APP + 'cadcraft.js', 'utf8').matchAll(/^import '\.\/([^']+)';/gm)) { try { await load(m[1]); } catch (e) { console.log('  (not loaded in Node: ' + m[1] + ': ' + e.message.slice(0, 80) + ')'); } }
const N = await load('cmdnames.js');
const size = () => C.commandList().length;
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };

// 1. UI_LABELS is what ui.inc puts on its buttons
{
  const s = fs.readFileSync(APP + 'ui.inc', 'utf8'), found = new Set();
  for (const re of [/\['([^'\n]+)',\s*(?:'[a-z0-9-]+',\s*)?Lang::t\('([^']+)'/g, /data-cmd="([^"<]+)"[^\n]*?>(?:<(?:span|i)\b[^\n>]*?>(?:<\/i>)?)*<\?= Lang::e\('([^']+)'/g])
    for (const m of s.matchAll(re)) if (!m[1].includes(' ')) found.add(m[1] + ':' + m[2]);
  const have = new Set(N.UI_LABELS.map((p) => p.join(':')));
  const miss = [...found].filter((p) => !have.has(p)), extra = [...have].filter((p) => !found.has(p));
  ok(found.size > 250 && !miss.length && !extra.length, 'UI_LABELS = the labels of ui.inc (' + found.size + ')', 'missing ' + miss.join(' ') + ' | gone ' + extra.join(' '));
}

// 2. English: no translated names at all
ok(N.translatedNames({ lookup: C.lookup, size: size() }).length === 0, 'English: the table is empty');
ok(N.resolveTyped('linia', C.lookup, N.translatedNames({ lookup: C.lookup, size: size() })) === null, 'English: a Polish name is unknown');

// 3. three languages: collisions and precedence
for (const lang of ['pl', 'de', 'ru']) {
  use(lang);
  const table = N.translatedNames({ lookup: C.lookup, size: size() });
  ok(table.length > 150, lang + ': names built', String(table.length));
  ok(N.translatedNames({ lookup: C.lookup, size: size() }) === table, lang + ': built once per language');
  const byKey = new Map();
  for (const e of table) { if (!byKey.has(e.key)) byKey.set(e.key, new Map()); byKey.get(e.key).set(e.name, e.label); }
  const english = [], shared = [];
  for (const [key, cmds] of byKey) {
    const label = [...cmds.values()][0], own = C.lookup(key);   // the label, typed without accents, is an English name or short name
    if (own && (cmds.size > 1 || !cmds.has(own.name))) english.push(label + ' (' + [...cmds.keys()].join(', ') + ') = English ' + own.name);
    if (own) ok(N.resolveTyped(key, C.lookup, table) === null, lang + ': English wins for ' + key);
    else if (cmds.size > 1) {
      shared.push(label + ': ' + [...cmds.keys()].join(', '));
      const r = N.resolveTyped(label.replace(/\s/g, ''), C.lookup, table);
      ok(r?.ambiguous?.length === cmds.size && !r.name, lang + ': shared label offers all, runs none: ' + label, JSON.stringify(r));
    } else {
      const r = N.resolveTyped(label.replace(/\s/g, ''), C.lookup, table);
      ok(C.lookup(label.replace(/\s/g, '')) || r?.name === [...cmds.keys()][0], lang + ': label typed as one word runs its command: ' + label, JSON.stringify(r));
    }
  }
  console.log(`\n${lang}: ${table.length} names. Translated labels that are an English name or short name of another command (English wins): ${english.length ? '\n  ' + english.join('\n  ') : 'none'}`);
  console.log(`${lang}: labels two or more commands carry (both offered, neither run): ${shared.length ? '\n  ' + shared.join('\n  ') : 'none'}`);
}

// 4. accents, case, spaces, prefixes of other input
use('pl');
let T = N.translatedNames({ lookup: C.lookup, size: size() });
const run = (w) => N.resolveTyped(w, C.lookup, T)?.name ?? null;
for (const [w, c] of [['Linia', 'LINE'], ['LINIA', 'LINE'], ['Okrąg', 'CIRCLE'], ['okrag', 'CIRCLE'], ['OKRĄG', 'CIRCLE'], ['Łuk', 'ARC'], ['luk', 'ARC'], ['Przesuń', 'MOVE'], ['przesun', 'MOVE'], ['WymiarLiniowy', 'DIMLINEAR'], ['prostokat', 'RECTANG']]) ok(run(w) === c, 'pl: ' + w + ' is ' + c, String(run(w)));
for (const w of ['LINE', 'L', 'line', '_linia', '-linia', '.linia', "'linia", '10,20', '@5<30', '(linia)', '!linia', 'xyzzy', 'lini', '']) ok(run(w) === null, 'pl: not a translated name: ' + JSON.stringify(w), String(run(w)));
ok(N.matchLocal('lini', T).prefix.some((e) => e.name === 'LINE' && e.label === 'Linia'), 'pl: autocomplete knows LINE from "lini"');
// the person's own short name is looked up first
const mine = (w) => (String(w).toUpperCase() === 'LINIA' ? C.lookup('CIRCLE') : C.lookup(w));
ok(N.resolveTyped('linia', mine, T) === null, "a person's own short name wins over a translated name");

// precedence on a made-up table: a label that IS an English name, a short name, and a label two commands carry
{
  const made = N.buildNames([['CIRCLE', 'a'], ['MOVE', 'b'], ['ERASE', 'c'], ['COPY', 'd'], ['COPYCLIP', 'd']], { lookup: C.lookup, known: () => true, tr: (k) => ({ a: 'Line', b: 'L', c: 'Cópia…', d: 'Dwa (razy)' }[k]) });
  ok(C.lookup('line').name === 'LINE' && N.resolveTyped('line', C.lookup, made) === null, 'a label equal to another command\'s English name: English wins');
  ok(N.resolveTyped('l', C.lookup, made) === null, 'a label equal to a short name: the short name wins');
  ok(N.resolveTyped('copia', C.lookup, made)?.name === 'ERASE', 'the button\'s "…" is not part of the name');
  ok(N.resolveTyped('dwa', C.lookup, made)?.ambiguous?.join() === 'COPY,COPYCLIP', 'shared label: both, neither run');
}

// 5. other scripts
use('ru'); T = N.translatedNames({ lookup: C.lookup, size: size() });
const ruLine = json('ru')['ui.line'], ruCircle = json('ru')['ui.circle'];
ok(run(ruLine) === 'LINE' && run(ruCircle) === 'CIRCLE', 'ru: ' + ruLine + ', ' + ruCircle, run(ruLine) + ' ' + run(ruCircle));
use('el'); T = N.translatedNames({ lookup: C.lookup, size: size() });
const elLine = json('el')['ui.line'];
ok(run(elLine) === 'LINE' && run(elLine.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()) === 'LINE', 'el: ' + elLine + ' with and without its accent', String(run(elLine)));
ok(N.foldName('й') !== N.foldName('и') && N.foldName('が') !== N.foldName('か'), 'letters that only look accented stay apart (й/и, が/か)');
ok(N.foldName('ё') === N.foldName('е'), 'ё is typed as е');
for (const [l, key] of [['ja', 'ui.line'], ['zh-Hans', 'ui.circle'], ['ar', 'ui.line'], ['he', 'ui.line'], ['hi', 'ui.line'], ['ko', 'ui.circle'], ['th', 'ui.line']]) {
  use(l); T = N.translatedNames({ lookup: C.lookup, size: size() });
  const w = json(l)[key].replace(/\s/g, ''), want = key === 'ui.line' ? 'LINE' : 'CIRCLE', r = N.resolveTyped(w, C.lookup, T);
  ok(r?.name === want || r?.ambiguous?.includes(want), l + ': ' + w + ' is ' + want, JSON.stringify(r));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
