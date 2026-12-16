#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
/**
 * CivilCraft: the color of a selected object's outline and grips in the plan (0.15 VX.9) without a browser. The plan's layers (scene.js LAYERS)
 * carry a display color already; layerHandleColor gives it (3:1 fallback, switch off = the normal color). No file format changes.
 *   node bin/test-civilcraft-layer-color.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'public_html/assets/apps/civilcraft/dev');
let pass = 0, fail = 0;
const ok = (c, what, d) => { if (c) pass++; else { fail++; console.log('  FAIL  ' + what + (d !== undefined ? ' - ' + JSON.stringify(d).slice(0, 300) : '')); } };

const H = await import(path.join(APP, 'handles-layer-cv.js'));
const S = await import(path.join(APP, 'scene.js'));
const colors = { red: '#b3122e', blue: '#1e48c8', green: '#17703a', ink: '#17202b', pale: '#f4f4f4' };
const colorOf = (tok) => colors[tok] || (/^#[0-9a-f]{6}$/i.test(tok || '') ? tok : colors.ink);
const L = S.LAYERS;
ok(['C-ROAD-CNTR', 'C-GRAD-PADS', 'C-STRM-STRC', 'C-STRM-PIPE', 'C-GRAD-FEAT'].every((n) => L.find((l) => l.name === n)?.token), 'the five layers the selection draws on carry a display color');
ok(H.layerHandleColor(L, 'C-ROAD-CNTR', true, '#ffffff', colorOf, '#000000') === '#b3122e', 'on: an alignment takes the color of its layer (center line, red)');
ok(H.layerHandleColor(L, 'C-GRAD-FEAT', true, '#ffffff', colorOf, '#000000') === '#17703a', 'on: a feature line takes green');
ok(H.layerHandleColor(L, 'C-ROAD-CNTR', false, '#ffffff', colorOf, '#000000') === '#000000', 'off: the normal color');
ok(H.layerHandleColor(L, 'NOPE', true, '#ffffff', colorOf, '#000000') === '#000000', 'a layer the plan does not know: the normal color');
ok(H.layerHandleColor([{ name: 'X', token: 'pale' }], 'X', true, '#ffffff', colorOf, '#000000') === '#000000', 'a color under 3:1 on the background: the normal color');
ok(H.layerHandleColor([{ name: 'X', token: 'pale' }], 'X', true, '#101010', colorOf, '#ffffff') === '#f4f4f4', 'the same color on a dark background shows, so it is used');
const mem = (v) => ({ getItem: () => v });
ok(H.readHandlesSetting(mem(null)) && !H.readHandlesSetting(mem('{"handlesLayer":false}')) && H.readHandlesSetting(mem('{bad')), 'the Global switch: on unless it is false');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
