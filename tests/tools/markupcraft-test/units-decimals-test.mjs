#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** units-decimals-test.mjs — FX.1121: the number of decimals a measurement label shows is a setting (auto keeps today's labels). node tools/markupcraft-test/units-decimals-test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/markupcraft/dev');
const I18N = await import(pathToFileURL(path.join(APP, 'i18n.js')).href);
I18N.init?.({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const U = await import(pathToFileURL(path.join(APP, 'units.js')).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + ' ' + x); } };
const mm = 29998.4;   // 29.9984 m
ok(typeof U.setMeasureDecimals === 'function', 'units.js has setMeasureDecimals');
const g = (u) => U.formatLength(mm, u);
ok(g('m') === '29.998 m', 'auto: metres keep 3 decimals', g('m'));
ok(g('ft') === "98.42'", 'auto: feet keep 2 decimals', g('ft'));
U.setMeasureDecimals?.(1); ok(g('m') === '30.0 m', '1 decimal: 30.0 m', g('m'));
U.setMeasureDecimals?.(0); ok(g('m') === '30 m', '0 decimals: 30 m', g('m'));
U.setMeasureDecimals?.(2); ok(g('m') === '30.00 m' && g('ft') === "98.42'", '2 decimals', g('m') + ' ' + g('ft'));
ok(/123\.46/.test(U.formatArea(123456789, 'm')), 'area follows (2 decimals)', U.formatArea(123456789, 'm'));
U.setMeasureDecimals?.(4); ok(g('m') === '29.9984 m', '4 decimals', g('m'));
U.setMeasureDecimals?.(null); ok(g('m') === '29.998 m', 'auto again', g('m'));
U.setMeasureDecimals?.(9); ok(g('m') === '29.998 m', 'a value out of range falls back to auto', g('m'));
ok(g('ft-in') === U.formatLength(mm, 'ft-in') && /^\d+'-/.test(g('ft-in')), 'feet and inches are fractions, unchanged');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
