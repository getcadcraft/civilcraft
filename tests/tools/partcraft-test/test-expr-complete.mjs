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

  section('a name that is no parameter yet (MW.830)');
  const N = await import(DEV + 'name-offer.js');
  const P = await import(DEV + 'params.js');
  const U = await import(DEV + 'part-units.js');
  const have = { vars: [{ name: 'wall', expr: '3' }], links: [] };
  const read = (text) => U.read(text, 'length');
  const plan = (s, p = have) => N.planOffer(p, s, read);
  ok(plan('height')?.names.join() === 'height' && plan('height').expr === 'height', 'one unknown name is offered');
  ok(plan('2 * depth + gap').names.join() === 'depth,gap', 'two unknown names, in the order written');
  ok(plan('wall + gap').names.join() === 'gap', 'a known name is not offered');
  ok(plan('height + 5mm').names.join() === 'height' && plan('max(a, pi)').names.join() === 'a', 'units, functions and pi are not names');
  for (const bad of ['sin', '1abc', '2 * sin + gap', 'mm', 'pi', 'deg * 2', 'constructor', 'wall', 'wall +', 'gap +', '3 mm', 'a'.repeat(41)]) ok(plan(bad) === null, `no offer for "${bad.slice(0, 20)}"`);
  const set = plan('width = 40');
  ok(set.expr === 'width' && set.given.get('width') === 40, 'width = 40 creates width with 40');
  ok(plan('width = 1in').given.get('width') === 25.4 && plan('wall = 40') === null && plan('width = tall') === null && plan('width == 40')?.expr === 'width == 40', 'only a new name and a plain size; == stays a comparison');
  ok(N.literalFor(10, 'length') === '10mm' && N.literalFor(30, 'angle') === '30deg' && N.literalFor(4, 'count') === '4' && N.literalFor(-0, 'length') === '0mm', 'the first value is written in the box\'s kind');
  const q = { vars: [], links: [] };
  ok(P.setVar(q, 'h', N.literalFor(25.4 / 3, 'length')).ok && Math.abs(P.evaluateVars(q).values.get('h') - 25.4 / 3) < 1e-14, 'the value reads back to 15 digits');
  ok(P.setVar(q, 'a', N.literalFor(-12.5, 'angle')).ok && P.evaluateVars(q).values.get('a') === -12.5, 'a negative angle reads back');
  const cfg = { rows: [{ name: 'S', values: { wall: 2 } }, { name: 'L', values: {}, off: ['f3'] }], active: 'S' };
  const more = N.withValues(cfg, new Map([['gap', 10]]));
  ok(more.rows.every((r) => r.values.gap === 10) && more.rows[0].values.wall === 2 && more.rows[1].off[0] === 'f3' && more.active === 'S' && cfg.rows[0].values.gap === undefined, 'every configuration gets the new value');
  ok(N.withValues(null, new Map()) === null, 'no configurations, none made');
  ok(N.canCreate(have, 'gap') && !N.canCreate(have, 'wall') && !N.canCreate(have, 'sin') && !N.canCreate(have, 'SIN'), 'canCreate follows the Parameters panel rules');

  // 0.16 MW.1119: groups in the name list
  section('groups in the name list (MW.1119)');
  const gp = { vars: ['width', 'leg_h', 'leg_w', 'foot_d'].map((name, i) => ({ name, expr: String(i + 1), note: '' })) };
  gp.vars[1].group = 'Legs'; gp.vars[2].group = 'Legs'; gp.vars[3].group = 'Feet';
  const groups = [{ name: 'Frame' }, { name: 'Legs', parent: 'Frame' }, { name: 'Feet', parent: 'Legs' }, { name: 'Empty' }];
  const gvals = new Map(gp.vars.map((v, i) => [v.name, i + 1]));
  const plain = X.entriesFor(gp, gvals);
  ok(JSON.stringify(plain) === JSON.stringify(X.entriesFor(gp, gvals, { groups: [] })) && !plain.some((e) => e.kind === 'group' || e.path), 'no groups: the entries are the same as before');
  const ge = X.entriesFor(gp, gvals, { groups });
  ok(ge.find((e) => e.name === 'leg_h').path === 'Frame \u203a Legs' && ge.find((e) => e.name === 'foot_d').path === 'Frame \u203a Legs \u203a Feet' && ge.find((e) => e.name === 'width').path === undefined, 'a parameter carries its group path');
  const grows = ge.filter((e) => e.kind === 'group');
  ok(grows.map((e) => e.name + e.count).join() === 'Frame3,Legs3,Feet1', 'a group row per group that holds a parameter (Empty has none), counting those inside');
  ok(grows[1].within.join() === 'Legs,Feet' && grows[1].insert === '', 'within lists the group and those inside; a group writes nothing');
  ok(names('leg', ge).slice(0, 3).join() === 'leg_h,leg_w,Legs', 'leg: the two parameters, then the group row');
  ok(names('leg', plain).join() === 'leg_h,leg_w', 'without groups, no group row');
  ok(X.suggest('width', ge)[0].name === 'width', 'a parameter named in full still leads');
  const twin = X.entriesFor({ vars: [{ name: 'Legs', expr: '1', group: 'Legs' }] }, new Map(), { groups: [{ name: 'Legs' }] });
  ok(X.suggest('legs', twin).map((e) => e.kind).join() === 'parameter,group', 'a parameter named like a group comes first');
  ok(X.tokenAt('5leg', 4) === null && X.tokenAt('2 + leg', 7).text === 'leg', 'tokenAt still refuses after a digit');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } if (process.argv.includes('--verbose')) console.log((c ? '  ok   ' : '  FAIL ') + m); };
  await runExprCompleteTests({ ok, section: (s) => console.log('== ' + s) });
  console.log(`expr-complete: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
