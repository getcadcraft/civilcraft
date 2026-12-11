#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.843 (s-2497): the DOM-free half of the color dialog (parse, layout, hsv) against the table the DXF reader uses (doc.js aciHex). node tools/cadcraft-test/test-colors-1206.mjs */
import { aciLayout, parseColor, hsvToRgb, rgbToHsv, rgbToHex, hexToRgb } from '../../public_html/assets/apps/cadcraft/dev/color-dialog.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const L = aciLayout();
const all = [...L.top.flat(), ...L.bottom.flat()];
ok(all.length === 240 && new Set(all).size === 240 && all.every((n) => n >= 10 && n <= 249), 'the grid holds 10-249 once each');
ok(L.top[0].slice(0, 3).join() === '10,20,30' && L.top[1][0] === 12 && L.top[4][0] === 18, 'top block: 10 20 30 …, then 12, 14, 16, 18');
ok(L.bottom[0][0] === 19 && L.bottom[4][0] === 11 && L.bottom[4][23] === 241, 'bottom block: 19 … 11 (last row 11, 21 … 241)');
ok(L.standard.join() === '1,2,3,4,5,6,7,8,9' && L.grays.join() === '250,251,252,253,254,255', 'standard and gray rows');
const v = (s, n) => JSON.stringify(parseColor(s, n));
ok(v('34') === '{"value":34}' && v('255') === '{"value":255}' && v('256') === 'null' && v('0') === 'null' && v('1000') === 'null', 'numbers 1-255 only');
ok(v('red') === '{"value":1}' && v(' Yellow ') === '{"value":2}' && v('white') === '{"value":7}' && v('grey') === '{"value":8}', 'English names');
ok(v('Rojo', { 1: 'Rojo' }) === '{"value":1}', 'names of the app language');
ok(v('ByLayer') === '{"value":null}' && v('by block') === '{"value":0}', 'ByLayer and ByBlock');
ok(v('#F80') === '{"value":"#ff8800"}' && v('#12AB34') === '{"value":"#12ab34"}' && v('12,171,52') === '{"value":"#0cab34"}' && v('300,1,1') === 'null', 'hex and r,g,b');
ok(v('') === 'null' && v('colour') === 'null' && v('#12') === 'null', 'not a color');
for (const [r, g, b] of [[255, 0, 0], [18, 171, 52], [0, 0, 0], [255, 255, 255], [128, 64, 200]]) { const h = rgbToHsv(r, g, b); const back = hsvToRgb(...h); ok(back.every((x, i) => Math.abs(x - [r, g, b][i]) <= 1), 'hsv round trip ' + [r, g, b]); }
ok(rgbToHex(...hexToRgb('#12ab34')) === '#12ab34' && hexToRgb('#xyz') === null, 'hex');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
