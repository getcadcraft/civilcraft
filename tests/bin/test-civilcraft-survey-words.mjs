#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-survey-words.mjs — the counted sentences of the survey check on import (survey.js, as gis-cad-ui.js words it) and of
 * Terrain from contour lines read right for one and for many. No browser.   node bin/test-civilcraft-survey-words.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/civilcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
let pass = 0, fail = 0;
const is = (got, want, m) => { if (got === want) pass++; else { fail++; console.log('FAIL ' + m + '\n  got  ' + got + '\n  want ' + want); } };
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { t } = I18N;
const { checkSurvey, toProblems } = await mod('survey.js');

// the lines of the check, from the check itself: the dialog's list and the rows in Problems
const lines = (points) => toProblems(checkSurvey({ header: { INSUNITS: 6 }, projectUnit: 'm', crs: { epsg: 25832 }, points }).issues, { file: 'one.dxf' }).map((q) => t(q.msg.key, q.msg.vars)).join(' | ');
const at = (...zs) => zs.map((z, i) => ({ x: i * 10, y: 0, z }));
const site = [100, 101, 102, 103, 104, 105, 106, 107], a = at(100, 101);
is(lines([...a, a[1]]), '1 point sits on top of another point at the same level.', 'one doubled point');
is(lines([...a, ...a]), '2 points sit on top of another point at the same level.', 'two doubled points');
is(lines([...a, { ...a[1], z: 105 }]), '1 point sits on top of another point with a different level.', 'one point at another level');
is(lines([...a, { ...a[0], z: 104 }, { ...a[1], z: 105 }]), '2 points sit on top of another point with a different level.', 'two points at another level');
is(lines(at(...site, 0)), '1 level is exactly 0 while the typical level is 103. It looks like a missing height.', 'one level at 0');
is(lines(at(...site, 0, 0)), '2 levels are exactly 0 while the typical level is 102.5. They look like missing heights.', 'two levels at 0');
is(lines(at(...site, 900)).replace(/ \(.*/, ''), '1 level is far from the rest', 'one level far off');
is(lines(at(...site, 900, 901)).replace(/ \(.*/, ''), '2 levels are far from the rest', 'two levels far off');

// the sentences around it: key, fills, for one, for many (the take box gets its count as text)
const both = (key, vars, one, many, n = [1, 4]) => { is(t(key, { ...vars, n: n[0] }), one, key + ', one'); is(t(key, { ...vars, n: n[1] }), many, key + ', many'); };
both('cad.sv.issues', {}, 'The check found 1 thing to look at; it is listed in Problems.', 'The check found 4 things to look at; they are listed in Problems.');
both('cad.sv.added', { file: 'one.dxf' }, '1 survey point from a level in one.dxf.', '4 survey points from levels in one.dxf.');
both('cad.sv.take', { text: 1, attr: 0 }, 'Take 1 level as a survey point (1 from text, 0 from block attributes)', 'Take 1,200 levels as survey points (1 from text, 0 from block attributes)', ['1', '1,200']);
both('cad.sv.take.own', { text: 1, attr: 0 }, 'Take 1 level (1 from text, 0 from block attributes)', 'Take 1,200 levels (1 from text, 0 from block attributes)', ['1', '1,200']);
both('cad.sv.what', {}, '1 survey point with a level from text or an attribute.', '4 survey points with levels from text and attributes.');
both('cad.sv.what.own', {}, '1 level for a surface of its own. The ground and the survey points stay as they are.', '4 levels for a surface of their own. The ground and the survey points stay as they are.');
both('sx.su911.summary', { used: 1, dropped: 0 }, 'Lines used: 1, left out: 0. 1 thing to look at.', 'Lines used: 1, left out: 0. 4 things to look at.');
is(I18N.missing().join(), '', 'every word asked for is in en.json');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
