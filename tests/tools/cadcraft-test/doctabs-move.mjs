#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** 0.14 MW.482: tabs.move puts a drawing tab at a place in the strip; the open drawing and every store stay as they are.
 *  node tools/cadcraft-test/doctabs-move.mjs */
import { Doc } from '../../public_html/assets/apps/cadcraft/dev/doc.js';
import { createDocTabs } from '../../public_html/assets/apps/cadcraft/dev/doctabs.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const node = () => ({ hidden: false, closest: () => null, replaceChildren() {}, append() {}, querySelector: () => null });
const el = () => ({ addEventListener() {}, append() {}, classList: { add() {}, remove() {} } });
const doc = new Doc();
doc.load({ meta: { name: 'A' } });
const view = { paneDoc: null, panes: null, beforeSwap() {}, afterSwap() {}, invalidate() {}, setPanes(layout, o) { view.laid = { layout, ...o }; view.panes = { list: [{}, {}, {}, {}], active: o.active }; }, fitPaneTo() {}, restorePanes() {} };
const host = { setSelection() {}, report: null, cancelEdit() {} };
const tabs = createDocTabs({ doc, view, engine: { busy: false }, host, strip: node(), el, t: (k) => k, ask: async () => 'cancel', saveCopy: async () => {}, refresh() {} });
await tabs.add({ name: 'B' }); await tabs.add({ name: 'C' }); await tabs.add({ name: 'D' });
const names = () => tabs.list.map((r) => tabs.docOf(r.id).meta.name).join('');
ok(names() === 'ABCD' && tabs.active === 4, 'four drawings in opening order, D open');
const stores = new Map(tabs.list.map((r) => [r.id, r.store]));
const idOf = (n) => tabs.list.find((r) => tabs.docOf(r.id).meta.name === n).id;
ok(tabs.move(idOf('D'), 0) && names() === 'DABC', 'D to the front');
ok(tabs.active === idOf('D') && doc.meta.name === 'D', 'the open drawing did not change');
ok(tabs.list.every((r) => r.store === stores.get(r.id)), 'every store kept');
ok(tabs.move(idOf('D'), 3) && names() === 'ABCD', 'D back to the end');
for (let to = 0; to < 4; to++) {   // every index from every start
  for (const n of 'ABCD') {
    const before = names();
    const moved = tabs.move(idOf(n), to);
    const want = before.replace(n, '').split(''); want.splice(to, 0, n);
    ok(names() === want.join(''), `${n} to ${to} from ${before}`);
    ok(moved === (before.indexOf(n) !== to), `${n} to ${to}: result`);
    ok(tabs.list.length === 4 && new Set(tabs.list.map((r) => r.id)).size === 4, 'no tab lost or doubled');
  }
}
ok(tabs.move(idOf('A'), 99) && names().endsWith('A'), 'an index past the end goes to the end');
ok(tabs.move(idOf("C"), -5) && names().startsWith("C"), 'a negative index goes to the front');
ok(!tabs.move(999, 0) && !tabs.move(idOf('A'), NaN), 'an unknown tab or a bad index is refused');
ok(tabs.list.every((r) => r.store === stores.get(r.id)) && tabs.active === 4, 'stores and active kept after all moves');
const order = tabs.list.map((r) => r.id);
tabs.tile('v');
ok(view.laid.layout === '4' && JSON.stringify(view.panes.list.map((p) => p.docId)) === JSON.stringify(order), 'Tile gives the panes in strip order');
console.log(`doctabs-move: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
