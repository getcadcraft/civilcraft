#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-param-groups.mjs — MW.673, parameter groups (params-groups.js; no page, no kernel): the listing order, the group
 * changes, the part file both ways and one undo.
 *   node tools/partcraft-test/test-param-groups.mjs
 */
import assert from 'node:assert/strict';
const D = '../../public_html/assets/apps/partcraft/dev/';
const G = await import(D + 'params-groups.js');
const P = await import(D + 'part.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ok   ' + name); };
const make = () => {
  const p = P.newPart('T');
  p.params = { vars: ['a', 'b', 'c', 'd', 'e'].map((name, i) => ({ name, expr: String(i + 1) })), links: [] };
  return p;
};
const names = (p) => G.orderedVars(p).map((v) => v.name).join('');

test('no groups and no favorites: the order they were added in; favorites first', () => {
  const p = make();
  assert.equal(names(p), 'abcde');
  p.params.vars[3].fav = true;
  assert.equal(names(p), 'dabce');
});
test('main ones first, then the groups in their order, favorites first inside each', () => {
  const p = make();
  assert.ok(G.addGroup(p, ' Size ') && G.addGroup(p, 'Holes'));
  for (const [v, g] of [['a', 'Holes'], ['b', 'Size'], ['c', 'Size']]) assert.ok(G.setGroup(p, v, g));
  assert.equal(names(p), 'debca'.slice(0, 2) + 'bca');
  p.params.vars[2].fav = true;   // c
  assert.equal(names(p), 'decba');
  assert.ok(G.moveGroup(p, 'Holes', -1));
  assert.equal(names(p), 'deacb');
  assert.ok(!G.moveGroup(p, 'Holes', -1));
  assert.deepEqual(p.params.vars.map((v) => v.name), ['a', 'b', 'c', 'd', 'e'], 'the data keeps its order');
  assert.deepEqual(Object.keys(G.orderedRows({ rows: [{ name: 'r', values: { a: 1, b: 2, d: 4 } }] }, p).rows[0].values), ['d', 'a', 'b']);
});
test('names: empty, taken and too many are refused; rename and delete carry the members', () => {
  const p = make();
  G.addGroup(p, 'Size');
  assert.equal(G.nameError(p, '  '), 'empty');
  assert.equal(G.nameError(p, 'size'), 'twice');
  assert.equal(G.nameError(p, 'size', 'Size'), null);
  G.setGroup(p, 'a', 'Size');
  assert.ok(G.renameGroup(p, 'Size', 'Fit'));
  assert.equal(p.params.vars[0].group, 'Fit');
  assert.ok(G.removeGroup(p, 'Fit'));
  assert.ok(!('paramGroups' in p) && !('group' in p.params.vars[0]));
  for (let i = 0; i < G.MAX_GROUPS; i++) G.addGroup(p, 'g' + i);
  assert.equal(G.nameError(p, 'more'), 'many');
  assert.ok(!G.setGroup(p, 'a', 'nope'));
});
test('the file: saved and read again with the fold, no newer file version', () => {
  const p = make();
  const before = JSON.parse(P.toJSON(p)).version;
  G.addGroup(p, 'Size'); G.addGroup(p, 'Holes'); G.setGroup(p, 'b', 'Size'); G.setFolded(p, 'Holes', true);
  const json = P.toJSON(p), q = P.readPart(json);
  assert.equal(JSON.parse(json).version, before);
  assert.deepEqual(q.paramGroups, [{ name: 'Size' }, { name: 'Holes', folded: true }]);
  assert.equal(q.params.vars[1].group, 'Size');
  assert.equal(P.toJSON(q), json);
});
test('the file: a damaged list is cleaned; a group only a parameter names is added', () => {
  const j = JSON.parse(P.toJSON(make()));
  j.paramGroups = [{ name: 'Size' }, { name: 'size' }, { name: '' }, null, 7, { name: 'x'.repeat(90) }];
  j.params.vars[0].group = 'Extra'; j.params.vars[1].group = 'SIZE'; j.params.vars[2].group = 5;
  const q = P.readPart(JSON.stringify(j));
  assert.deepEqual(q.paramGroups.map((g) => g.name), ['Size', 'x'.repeat(40), 'Extra']);
  assert.deepEqual(q.params.vars.slice(0, 3).map((v) => v.group), ['Extra', 'Size', undefined]);
});
test('delete a group, undo brings it back', () => {
  const p = make();
  G.addGroup(p, 'Size'); G.setGroup(p, 'a', 'Size');
  const h = new P.History();
  h.push(p, 'Delete parameter group');
  G.removeGroup(p, 'Size');
  assert.ok(!p.paramGroups);
  assert.ok(h.undo(p));
  assert.deepEqual(p.paramGroups.map((g) => g.name), ['Size']);
  assert.equal(p.params.vars[0].group, 'Size');
});
console.log(`\n${n} tests passed`);
