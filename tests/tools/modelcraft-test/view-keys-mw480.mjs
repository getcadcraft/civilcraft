#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** view-keys-mw480.mjs: the Modeler's view keys (dev/view-keys.js), DOM-free. node tools/modelcraft-test/view-keys-mw480.mjs */
import { viewKey } from '../../public_html/assets/apps/modelcraft/dev/view-keys.js';
let pass = 0, fail = 0;
const is = (got, want, what) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? '  ok    ' : '  FAIL  ') + what + (ok ? '' : ' got ' + JSON.stringify(got))); };
const k = (code, o = {}, s = {}) => viewKey({ code, ...o }, s);
for (const [c, v, m] of [['1', 'front', 'back'], ['3', 'right', 'left'], ['7', 'top', 'bottom']]) {
  is(k('Numpad' + c), { view: v }, 'pad ' + c);
  is(k('Numpad' + c, { ctrl: true }), { view: m }, 'pad Ctrl+' + c);
  is(k('Digit' + c, {}, { rowOn: true }), { view: v }, 'row ' + c + ' on');
  is(k('Digit' + c, { ctrl: true }, { rowOn: true }), { view: m }, 'row Ctrl+' + c + ' on');
  is(k('Digit' + c), null, 'row ' + c + ' off');
  is(k('Digit' + c, { ctrl: true }), null, 'row Ctrl+' + c + ' off');
}
is(k('Numpad5'), { persp: true }, 'pad 5'); is(k('Digit5', {}, { rowOn: true }), { persp: true }, 'row 5 on'); is(k('Digit5'), null, 'row 5 off');
is(k('NumpadDecimal'), { frame: true }, 'pad .'); is(k('Period', {}, { rowOn: true }), { frame: true }, 'period on'); is(k('Period'), null, 'period off');
is(k('Digit5', { ctrl: true }, { rowOn: true }), null, 'Ctrl+5 is no view');
for (const c of ['Digit0', 'Digit2', 'Digit4', 'Digit6', 'Digit8', 'Digit9', 'KeyA', 'Numpad2']) is(k(c, {}, { rowOn: true }), null, c + ' is no view');
is(k('Digit1', { alt: true }, { rowOn: true }), null, 'Alt+1 no'); is(k('Digit1', { shift: true }, { rowOn: true }), null, 'Shift+1 no');
is(k('Digit1', {}, { rowOn: true, busy: true }), null, 'row 1 busy: value box');
is(k('Digit1', { ctrl: true }, { rowOn: true, busy: true }), null, 'row Ctrl+1 busy');
is(k('Numpad1', {}, { busy: true }), null, 'pad 1 busy'); is(k('Numpad1', { ctrl: true }, { busy: true }), { view: 'back' }, 'pad Ctrl+1 busy (as before)');
is(viewKey({}), null, 'no code'); is(viewKey(null), null, 'null');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
