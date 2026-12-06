#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-expr-complete.mjs — name completion in expression fields (MW.4; expr-complete.js), the DOM-free parts:
 * fuzzyScore, tokenAt, entriesFor, suggest.
 *   node tools/partcraft-test/test-expr-complete.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.resolve(HERE, '../../public_html/assets/apps/partcraft/dev') + '/';

export async function runExprCompleteTests({ ok, section }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const X = await import(DEV + 'expr-complete.js');
  const names = (q, es, n) => X.suggest(q, es, n).map((e) => e.name);
  const params = { vars: ['bolt_width', 'cutDepth', 'width', 'wall', 'thick', 'min_gap'].map((name, i) => ({ name, expr: String(i + 1), note: '' })) };
  const values = new Map(params.vars.map((v, i) => [v.name, i + 1]));
  const es = X.entriesFor(params, values);

  section('fuzzy score');
  ok(X.fuzzyScore('wd', 'width') !== null && X.fuzzyScore('dw', 'width') === null, 'letters must come in order');
  ok(X.fuzzyScore('WID', 'width') !== null, 'case is ignored');
  ok(X.fuzzyScore('wid', 'width') > X.fuzzyScore('wid', 'bolt_wid_x'), 'a prefix beats a match in the middle');
  ok(X.fuzzyScore('bw', 'bolt_width') > X.fuzzyScore('bw', 'bobbleware'), 'word starts beat scattered letters');
  ok(X.fuzzyScore('cd', 'cutDepth') !== null, 'camelCase word starts match');
  ok(X.fuzzyScore('zzz', 'width') === null && X.fuzzyScore('widthhh', 'width') === null, 'no match gives null');

  section('token at the caret');
  const tk = (s, c) => X.tokenAt(s, c);
  ok(tk('=wid')?.text === 'wid' && tk('=wid').start === 1, '"=wid" → wid');
  ok(tk('2*thi + 1', 5)?.text === 'thi', 'the name at the caret, not the whole text');
  ok(tk('12.5') === null && tk('1e3') === null && tk('5mm') === null && tk('2.5in') === null && tk('3"') === null, 'numbers and units open nothing');
  ok(tk('') === null && tk('=') === null && tk('2*') === null && tk('(') === null, 'no letters typed → nothing');
  ok(tk('a2')?.text === 'a2' && tk('_x')?.text === '_x', 'a name may hold digits and start with _');

  section('entries and suggestions');
  ok(es.filter((e) => e.kind === 'parameter').length === 6 && es.some((e) => e.name === 'sin' && e.insert === 'sin(') && es.some((e) => e.name === 'pi'), 'parameters, functions (with a bracket) and pi');
  ok(X.entriesFor(params, values, { exclude: 'wall' }).every((e) => e.name !== 'wall'), 'the parameter being defined is not offered');
  ok(X.entriesFor(null, null).every((e) => e.kind !== 'parameter'), 'a part without parameters still offers functions');
  ok(es.find((e) => e.name === 'width').value === 3, 'a parameter carries its value');
  ok(names('wid', es)[0] === 'width', 'wid → width first');
  ok(names('bw', es)[0] === 'bolt_width', 'bw → bolt_width first');
  ok(names('cd', es)[0] === 'cutDepth', 'cd → cutDepth first');
  ok(names('w', es).slice(0, 2).sort().join() === 'wall,width', 'w → wall and width ahead of the rest');
  ok(names('mi', es).slice(0, 2).sort().join() === 'min,min_gap', 'mi → min and min_gap');
  ok(names('s', es, 3).length === 3, 'the list is cut at the limit');
  ok(names('qqq', es).length === 0, 'nothing matches → empty');
  ok(names('pi', es)[0] === 'pi', 'an exact name comes first');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } if (process.argv.includes('--verbose')) console.log((c ? '  ok   ' : '  FAIL ') + m); };
  await runExprCompleteTests({ ok, section: (s) => console.log('== ' + s) });
  console.log(`expr-complete: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
