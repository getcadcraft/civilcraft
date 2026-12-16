#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: run by node tools/cadcraft-test/toolbar-custom-test.mjs
/**
 * toolbar-custom-test.mjs — MW.496: the pure part of "Customize the toolbar" (assets/scripts/app-workspace-custom.js): the store of hidden buttons
 * and stored orders per layout and group. Nothing here touches a page.   node tools/cadcraft-test/toolbar-custom-test.mjs
 */
import { cleanStore, orderIds, hiddenSet, toggleHidden, moveBefore, moveBy, resetGroup, resetAll, isEmpty } from '../../public_html/assets/scripts/app-workspace-custom.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SHIP = ['move', 'copy', 'mirror', 'rotate', 'trim', 'extend'];
const L = 'pro-cad1', G = 'ribbon/home/modify', H = 'ribbon/home/draw';

console.log('== order');
ok(same(orderIds(SHIP, []), SHIP), 'no stored order: the shipped one');
ok(same(orderIds(SHIP, ['trim', 'move']), ['trim', 'copy', 'mirror', 'rotate', 'move', 'extend']), 'listed buttons take the listed buttons\' places, the rest stay put');
ok(same(orderIds([...SHIP, 'scale'], ['trim', 'move']), ['trim', 'copy', 'mirror', 'rotate', 'move', 'extend', 'scale']), 'a button a later update ships appears in its shipped place');
ok(same(orderIds(SHIP, ['ghost', 'trim', 'move']), ['trim', 'copy', 'mirror', 'rotate', 'move', 'extend']), 'an id the page does not have is ignored');
ok(same(orderIds(['a', 'b'], ['b', 'b', 'a']), ['b', 'a']), 'a repeated id counts once');

console.log('== hide, show');
let S = {};
ok(toggleHidden(S, L, G, 'mirror') === true && hiddenSet(S[L][G]).has('mirror'), 'hide Mirror');
ok(!hiddenSet(S[L][H]).has('mirror') === true || !S[L][H], 'another group is untouched');
ok(toggleHidden(S, L, G, 'mirror') === false && isEmpty(S), 'show it again: the store is empty again');
ok(toggleHidden(S, L, G, 'mirror', true) === true && toggleHidden(S, L, G, 'mirror', true) === true && S[L][G].hidden.length === 1, 'hiding twice stores it once');

console.log('== move');
S = {};
ok(moveBefore(S, L, G, SHIP, 'trim', 'move') && same(orderIds(SHIP, S[L][G].order), ['trim', 'move', 'copy', 'mirror', 'rotate', 'extend']), 'drag Trim before Move');
ok(moveBefore(S, L, G, SHIP, 'trim', 'trim') !== undefined, 'dropping on itself does no harm');
ok(moveBefore(S, L, G, SHIP, 'trim', 'extend') && same(orderIds(SHIP, S[L]?.[G]?.order), ['move', 'copy', 'mirror', 'rotate', 'trim', 'extend']), 'Trim before Extend puts it back where it ships: the stored order is the shipped one, so none is kept');
ok(isEmpty(S), 'the store is empty after moving a button back', S);
ok(moveBy(S, L, G, SHIP, 'copy', 1) && same(orderIds(SHIP, S[L][G].order), ['move', 'mirror', 'copy', 'rotate', 'trim', 'extend']), 'Alt+Right moves the next one along');
ok(moveBy(S, L, G, SHIP, 'move', -1) === false, 'nothing moves before the first');
ok(moveBy(S, L, G, SHIP, 'extend', 1) === false, 'nothing moves after the last');
ok(moveBefore(S, L, G, SHIP, 'nope', null) === false, 'an unknown button is refused');
ok(moveBefore(S, L, G, SHIP, 'move', null) && orderIds(SHIP, S[L][G].order).at(-1) === 'move', 'to the end');

console.log('== reset');
S = {}; toggleHidden(S, L, G, 'mirror'); moveBy(S, L, G, SHIP, 'copy', 1); toggleHidden(S, L, H, 'line'); toggleHidden(S, 'other', G, 'move');
resetGroup(S, L, G);
ok(!S[L]?.[G] && hiddenSet(S[L][H]).has('line') && S.other, 'Reset this group clears that group only');
resetAll(S);
ok(isEmpty(S), 'Reset the whole toolbar clears everything');

console.log('== storage is untrusted');
const c = cleanStore({ [L]: { [G]: { hidden: ['mirror', 3, '<x>', 'mirror'], order: 'no' }, bad: 7 }, '__proto__': { x: { hidden: ['a'] } }, 'a b': { g: { hidden: ['a'] } } });
ok(same(c, { [L]: { [G]: { hidden: ['mirror'], order: [] } } }), 'bad ids, repeats, non-lists and strange layouts are dropped', c);
ok(same(cleanStore(null), {}) && same(cleanStore([1]), {}) && same(cleanStore('x'), {}), 'not an object: empty');
ok(Object.keys(cleanStore(JSON.parse('{"l":' + JSON.stringify(Object.fromEntries(Array.from({ length: 500 }, (_, i) => ['g' + i, { hidden: ['a'] }]))) + '}')).l).length === 80, 'groups are held to 80');
ok(same(cleanStore({ [L]: { [G]: { hidden: [], order: [] } } }), {}), 'an empty group is not kept');
const unknown = cleanStore({ [L]: { [G]: { hidden: ['addon:gone'], order: [] } } });
ok(hiddenSet(unknown[L][G]).has('addon:gone'), 'an id the page lacks today is kept (an add-on may come back)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
