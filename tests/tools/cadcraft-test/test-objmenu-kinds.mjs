#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.325: the plain part of the Object menu (objmenu-kinds.js), no browser. node tools/cadcraft-test/test-objmenu-kinds.mjs */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const dev = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/cadcraft/dev');
const K = await import(pathToFileURL(path.join(dev, 'objmenu-kinds.js')).href);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok   ' + m); };
const known = (c) => !['NOPE'].includes(c.split(' ')[0]);

ok(K.kindOf('line') === 'line' && K.kindOf('poly') === 'poly' && K.kindOf('ellipse') === 'other' && K.kindOf('insert') === 'insert', 'types sort into kinds');
ok(K.sharedKind([{ type: 'line' }, { type: 'xline' }]) === 'line', 'a line and an xline share a kind');
ok(K.sharedKind([{ type: 'line' }, { type: 'circle' }]) === '' && K.sharedKind([]) === '', 'mixed or empty has no kind');
ok(JSON.stringify(K.countsOf([{ type: 'line' }, { type: 'circle' }, { type: 'line' }])) === '[{"type":"line","n":2},{"type":"circle","n":1}]', 'counts of each type');
ok(['line', 'poly', 'text', 'hatch', 'insert', 'dim', 'viewport'].every((k) => K.DEFAULT_PANELS[k].length >= 4), 'every named kind has a default panel');
ok(K.DEFAULT_PANELS.line.slice(0, 4).join() === 'TRIM,EXTEND,LENGTHEN,BREAK', 'a line: Trim, Extend, Lengthen, Break first');
ok(K.generalPanel().join() === 'MOVE,COPY,ROTATE,ERASE,MATCHPROP', 'the general panel');
ok(K.panelFor('line', {}, (c) => c !== 'BREAK').join() === 'TRIM,EXTEND,LENGTHEN,OFFSET', 'a command that does not exist is left out');
ok(K.panelFor('line', { line: ['MOVE', 'NOPE'] }, known).join() === 'MOVE', 'a person list wins; unknown dropped');
ok(K.panelFor('line', { line: [] }, known).length === 0, 'an emptied panel stays empty');
ok(JSON.stringify(K.cleanPanels({ line: ['A', 5, '', ' B '], zzz: ['x'], poly: 'no' })) === '{"line":["A","B"]}', 'cleanPanels keeps known kinds, strings only');
ok(K.cleanPanels(null) && Object.keys(K.cleanPanels([1])).length === 0, 'cleanPanels of junk is empty');
ok(K.cleanPanels({ line: Array(30).fill('A') }).line.length === K.MAX_PANEL, 'a panel is capped');
ok(K.parseList('move, copy ;  rotate\nerase,,').join('|') === 'move|copy|rotate|erase', 'parseList splits on commas, semicolons and lines');
ok(K.markWanted({ on: true, busy: false, waiting: false, dialogOpen: false, in3d: false, hitId: 3 }), 'mark wanted when idle over an object');
ok(!K.markWanted({ on: false, hitId: 3 }) && !K.markWanted({ on: true, busy: true, hitId: 3 }) && !K.markWanted({ on: true, hitId: null }) && !K.markWanted({ on: true, waiting: true, hitId: 1 }), 'no mark when off, busy, waiting or over nothing');
ok(K.hasRested({ x: 10, y: 10 }, { x: 12, y: 12 }, 500) && !K.hasRested({ x: 10, y: 10 }, { x: 30, y: 10 }, 500) && !K.hasRested({ x: 0, y: 0 }, { x: 0, y: 0 }, 100), 'rest = still enough for long enough');
// MW.709: arcs, circles, splines, tables, pictures
ok(K.kindOf('arc') === 'arc' && K.kindOf('circle') === 'circle' && K.kindOf('spline') === 'spline', 'arcs, circles and splines have kinds of their own');
ok(['arc', 'circle', 'spline', 'table', 'picture'].every((k) => K.KINDS.includes(k) && K.DEFAULT_PANELS[k].length >= 3), 'the five new kinds each have a default panel');
ok(['LENGTHEN', 'JOIN'].every((c) => K.DEFAULT_PANELS.arc.includes(c)) && ['BREAK', 'OFFSET'].every((c) => K.DEFAULT_PANELS.circle.includes(c)), 'arc: Lengthen, Join; circle: Break, Offset');
ok(K.KIND_FIELDS.arc.join() === 'r,a0,a1' && K.KIND_FIELDS.circle.join() === 'r,d', 'values set in place: arc radius and angles, circle radius or diameter');
const byKind = (e) => (e.tbl ? 'table' : K.kindOf(e.type));
ok(K.sharedKind([{ type: 'insert', tbl: 1 }], byKind) === 'table' && K.sharedKind([{ type: 'insert', tbl: 1 }, { type: 'insert' }], byKind) === '', 'a table and a block are a mixed pick');
ok(JSON.stringify(K.countsOf([{ type: 'insert', tbl: 1 }, { type: 'insert' }], (e) => (e.tbl ? 'table' : e.type))) === '[{"type":"table","n":1},{"type":"insert","n":1}]', 'counts name a table apart from a block');
const sp = K.DEFAULT_PANELS.spline;
ok(K.fitting('spline', sp, [{ fit: [1] }]).length === 4, 'a fit spline: all four entries');
ok(K.fitting('spline', sp, [{}]).join() === 'SPLINEDIT E,SPLINEDIT O X,SPLINEDIT P', 'a control-point spline has no fit points to edit');
ok(K.fitting('spline', [...sp, 'MOVE'], [{}, {}]).join() === 'MOVE', 'two splines: the one-spline entries are left out');
console.log(`\n${n}/${n} passed`);
