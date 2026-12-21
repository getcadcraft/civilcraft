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

// ---- 0.16 MW.1119: groups inside groups
const tree = () => {
  const p = P.newPart('T');
  p.params = { vars: ['width', 'leg_h', 'leg_w', 'foot_d'].map((name, i) => ({ name, expr: String(i + 1) })), links: [] };
  for (const g of ['Frame', 'Legs', 'Feet']) G.addGroup(p, g);
  G.setGroup(p, 'leg_h', 'Legs'); G.setGroup(p, 'leg_w', 'Legs'); G.setGroup(p, 'foot_d', 'Feet');
  return p;
};
test('nesting: the Goal tree, its paths, its order', () => {
  const p = tree();
  assert.ok(G.setParent(p, 'Legs', 'Frame') && G.setParent(p, 'Feet', 'Legs'));
  assert.deepEqual(G.pathOf(p, 'Feet'), ['Frame', 'Legs', 'Feet']);
  assert.equal(G.depthOf(p, 'Feet'), 3);
  assert.deepEqual(G.childrenOf(p, 'Frame'), ['Legs']);
  assert.deepEqual(G.within(p, 'Frame'), ['Frame', 'Legs', 'Feet']);
  assert.equal(names(p), 'widthleg_hleg_wfoot_d');
  assert.deepEqual(G.arrange(p.params.vars, p.paramGroups).groups.map((g) => g.name + g.depth), ['Frame1', 'Legs2', 'Feet3']);
});
test('nesting: each refusal', () => {
  const p = tree();
  G.addGroup(p, 'Deep');
  assert.ok(G.setParent(p, 'Legs', 'Frame') && G.setParent(p, 'Feet', 'Legs'));
  assert.equal(G.setParent(p, 'Legs', 'Legs'), false);
  assert.equal(G.parentError(p, 'Legs', 'Legs'), 'loop');
  assert.equal(G.parentError(p, 'Frame', 'Feet'), 'loop');
  assert.equal(G.parentError(p, 'Deep', 'Feet'), 'deep');
  assert.equal(G.parentError(p, 'Legs', 'Frame'), 'same');
  assert.equal(G.parentError(p, 'Frame', null), 'same');
  assert.equal(G.parentError(p, 'Nope', 'Frame'), 'unknown');
  assert.equal(G.setParent(p, 'Frame', 'Feet'), false);
  assert.equal(G.setParent(p, 'Deep', 'Feet'), false);
  assert.ok(G.setParent(p, 'Legs', null) && !('parent' in p.paramGroups.find((g) => g.name === 'Legs')));
});
test('nesting: a file with a loop and one with four levels reads safely', () => {
  const j = JSON.parse(P.toJSON(tree()));
  j.paramGroups = [{ name: 'Frame', parent: 'Feet' }, { name: 'Legs', parent: 'Frame' }, { name: 'Feet', parent: 'Legs' }, { name: 'Solo', parent: 'Ghost' }, { name: 'Me', parent: 'Me' }];
  const q = P.readPart(JSON.stringify(j));
  assert.deepEqual(q.paramGroups.map((g) => g.name), ['Frame', 'Legs', 'Feet', 'Solo', 'Me']);
  for (const g of q.paramGroups) assert.ok(G.depthOf(q, g.name) <= 3 && G.depthOf(q, g.name) >= 1);
  assert.ok(!q.paramGroups.find((g) => g.name === 'Solo').parent && !q.paramGroups.find((g) => g.name === 'Me').parent);
  assert.equal(G.orderedVars(q).length, 4, 'no parameter lost');
  const k = JSON.parse(P.toJSON(tree()));
  k.paramGroups = [{ name: 'A' }, { name: 'B', parent: 'A' }, { name: 'C', parent: 'B' }, { name: 'D', parent: 'C' }];
  const r = P.readPart(JSON.stringify(k));
  assert.ok(r.paramGroups.every((g) => G.depthOf(r, g.name) <= 3));
  assert.ok(!r.paramGroups.find((g) => g.name === 'D').parent, 'the fourth level becomes a top group');
});
test('nesting: remove and rename with children; move among siblings only', () => {
  const p = tree();
  G.addGroup(p, 'Top2');
  G.setParent(p, 'Legs', 'Frame'); G.setParent(p, 'Feet', 'Legs');
  assert.ok(G.renameGroup(p, 'Legs', 'Limbs'));
  assert.equal(p.paramGroups.find((g) => g.name === 'Feet').parent, 'Limbs');
  assert.ok(G.removeGroup(p, 'Limbs'));
  assert.equal(p.paramGroups.find((g) => g.name === 'Feet').parent, 'Frame', 'children move up');
  assert.equal(p.params.vars.find((v) => v.name === 'leg_h').group, undefined);
  assert.ok(G.removeGroup(p, 'Frame'));
  assert.ok(!('parent' in p.paramGroups.find((g) => g.name === 'Feet')));
  const q = tree();
  G.addGroup(q, 'Top2'); G.setParent(q, 'Legs', 'Frame');   // Frame > Legs ; Feet ; Top2
  assert.equal(G.moveGroup(q, 'Legs', -1), false, 'only child: nowhere to go');
  assert.ok(G.moveGroup(q, 'Frame', 1));
  assert.deepEqual(G.treeOrder(q.paramGroups).map((g) => g.name), ['Feet', 'Frame', 'Legs', 'Top2']);
  assert.equal(G.nameError(q, 'legs'), 'twice');
});
test('nesting: a part without parent lists and saves exactly as before', () => {
  const p = tree();
  const a = G.arrange(p.params.vars, p.paramGroups);
  assert.deepEqual(a.groups.map((g) => g.name), ['Frame', 'Legs', 'Feet']);
  assert.ok(!P.toJSON(p).includes('"parent"'));
  assert.equal(P.toJSON(P.readPart(P.toJSON(p))), P.toJSON(p));
});
test('nesting: saved and read back; undo puts a group back where it was', () => {
  const p = tree();
  G.setParent(p, 'Legs', 'Frame'); G.setParent(p, 'Feet', 'Legs'); G.setFolded(p, 'Frame', true);
  const json = P.toJSON(p), q = P.readPart(json);
  assert.deepEqual(q.paramGroups, [{ name: 'Frame', folded: true }, { name: 'Legs', parent: 'Frame' }, { name: 'Feet', parent: 'Legs' }]);
  assert.equal(P.toJSON(q), json);
  const h = new P.History();
  h.push(q, 'Put parameter group inside another');
  G.setParent(q, 'Feet', null);
  assert.ok(h.undo(q));
  assert.equal(q.paramGroups.find((g) => g.name === 'Feet').parent, 'Legs');
});
console.log(`\n${n} tests passed`);
