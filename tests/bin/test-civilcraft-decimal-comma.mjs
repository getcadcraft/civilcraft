#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-decimal-comma.mjs — a decimal comma typed in a number box is read as a decimal, never dropped, DOM-free, in Node.
 *
 *   node bin/test-civilcraft-decimal-comma.mjs [--build dev|x.y] [--verbose]
 *
 * "1,5" is 1.5 and never 15: the offset surface's height and name, a pad or point elevation, Civil input, the circle's
 * radius, a slope, a GIS table cell, a traverse leg; "1,200" stays 1200 where the language writes a decimal point and is 1.2 where it writes
 * a decimal comma; what cannot be read is refused; a number box (an English browser drops the comma there) reads it too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
// the surface modules import the bundled libraries by their bare names, as the app's import map lists them
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
const strings = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const lang = (locale) => I18N.init({ locale, strings });
lang('en');
const U = await mod('units.js');
const SURF = await mod('surface-offset.js');
const PE = await mod('point-edit.js');
const DP = await mod('design-points.js');
const SO = await mod('station-offset.js');
const ARC = await mod('drawing-arcs.js');
const SIDES = await mod('sides.js');
const GIS = await mod('gis-table-run.js');
const PARCELS = await mod('parcels.js');
const TV = await mod('traverse.js');

let pass = 0, fail = 0;
const ok = (cond, msg, extra) => { if (cond) { pass++; if (VERBOSE) console.log('  ok  ' + msg); } else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const head = (s) => console.log('== ' + s);
const is = (text, unit, want) => { const r = U.readLength(text, unit); ok(r.ok && Math.abs(r.value - want) < 1e-12, JSON.stringify(text) + ' (' + unit + ') = ' + want, r); };
const refuses = (text, unit) => { const r = U.readLength(text, unit); ok(!r.ok && r.error.includes(text), JSON.stringify(text) + ' refused', r); };

head('a length, English');
is('1,5', 'm', 1.5); is('101,5', 'm', 101.5); is('-0,15', 'm', -0.15); is(',5', 'm', 0.5); is('-,5', 'm', -0.5); is('0,500', 'm', 0.5);
is('1,25', 'ft', 1.25); is('12,5', 'ft', 12.5); is('1234,567', 'm', 1234.567); is('2,5m', 'm', 2.5); is('1,5+2', 'm', 3.5);
is('1,200', 'm', 1200); is('1,234.5', 'ft', 1234.5); is('1,250,400.25', 'm', 1250400.25); is('12,000', 'ft', 12000);
refuses('1,2,3', 'm'); refuses('1.250,5', 'm'); refuses('1, 5', 'm'); refuses('5,', 'm');

head('the offset surface (Surfaces, Offset surface)');
const h = U.readLength('1,5', 'm');
ok(h.ok && SURF.nameFor('Existing ground', h.value) === 'Existing ground +1.50', 'height 1,5 names the copy +1.50', h.ok && SURF.nameFor('Existing ground', h.value));

head('points');
const table = [{ n: '1', x: 0, y: 0, z: 100, d: '' }];
const pe = (patch) => PE.checkPointEdit(table, '1', patch);
ok(pe({ z: '101,5' }).point?.z === 101.5, 'point elevation 101,5', pe({ z: '101,5' }).point?.z);
ok(pe({ x: '5,5' }).point?.x === 5.5, 'point easting 5,5', pe({ x: '5,5' }).point?.x);
ok(pe({ x: '1,250,400.25' }).point?.x === 1250400.25, 'point easting 1,250,400.25');
const none = { indexOfName: () => -1 };
const dp = DP.checkDesignPoint(none, { x: 0, y: 0, z: '1,5', n: 'a' });
ok(dp.point?.z === 1.5, 'design point elevation 1,5', dp.point?.z);

head('Civil input, circle radius, slope, GIS table');
ok(SO.readCoord('5,5', 'm') === 5.5, 'northing 5,5', SO.readCoord('5,5', 'm'));
ok(SO.readCoord('1,250,400.25', 'm') === 1250400.25, 'northing 1,250,400.25');
ok(SO.readOffset('L 2,5') === -2.5, 'offset L 2,5', SO.readOffset('L 2,5'));
ok(ARC.circleFromRadius('7,5').r === 7.5, 'radius 7,5', ARC.circleFromRadius('7,5'));
ok(ARC.circleFromRadius('D 25,5').r === 12.75, 'diameter D 25,5', ARC.circleFromRadius('D 25,5'));
ok(SIDES.parseSlope('1,5:1') === 1.5, 'slope 1,5:1', SIDES.parseSlope('1,5:1'));
ok(SIDES.parseSlope('1,000') === 1000, 'slope 1,000 is a thousand', SIDES.parseSlope('1,000'));
const cell = (raw) => {
  const project = { state: { gis: { layers: [{ id: 'g1', name: 'l', geom: 'point', fields: [{ name: 'h', type: 'number' }] }], maps: [] } }, gisFeatures: new Map([['g1', [{ p: {} }]]]), editGis(label, fn) { this.gisFeatures = fn(this.gisFeatures, this.state); return true; } };
  const r = GIS.editCell(project, 'g1', 0, 'h', raw);
  return r.ok ? project.gisFeatures.get('g1')[0].p.h : null;
};
ok(cell('1,5') === 1.5, 'GIS table cell 1,5', cell('1,5'));
ok(cell('1,200') === 1200, 'GIS table cell 1,200', cell('1,200'));
ok(cell('1,,5') === null, 'GIS table cell 1,,5 is refused, not 15', cell('1,,5'));

head('traverse legs');
const leg = (text, mode = 'angles') => TV.parseTraverse(text, mode).legs[0];
ok(leg('90 101,5 B')?.dist === 101.5 && leg('90 101,5 B')?.name === 'B', 'distance 101,5, not 101 to a station "5"', leg('90 101,5 B'));
ok(leg('N 45 E 1,000.00 B', 'bearings')?.dist === 1000, 'distance 1,000.00 is a thousand, not 1', leg('N 45 E 1,000.00 B', 'bearings'));
ok(leg('270,5 100')?.angle === 270.5, 'angle 270,5', leg('270,5 100'));
ok(leg('270-00-10,100')?.dist === 100, 'a comma after a dashed angle still parts the two', leg('270-00-10,100'));
ok(leg('90,150,B')?.dist === 150, 'a line with no space is still comma-separated', leg('90,150,B'));
ok(leg('270 00 10 100, D')?.name === 'D', 'a comma before the name is still ignored', leg('270 00 10 100, D'));

head('deed calls (commas between words are punctuation)');
const call = (text) => PARCELS.parseCalls(text).calls[0];
ok(call('C R 1,000 RIGHT L 50')?.R === 1000, 'curve radius 1,000 is a thousand, not 1', call('C R 1,000 RIGHT L 50')?.R);
ok(call('C R 100,5 RIGHT L 50')?.R === 100.5, 'curve radius 100,5', call('C R 100,5 RIGHT L 50')?.R);
ok(call('N 45 E 101,5')?.dist === 101.5, 'line distance 101,5', call('N 45 E 101,5')?.dist);
ok(call('N 45 E 1,250.50')?.dist === 1250.5, 'line distance 1,250.50', call('N 45 E 1,250.50')?.dist);
ok(call('thence N 45 E, 125.50')?.dist === 125.5, 'a comma after the bearing is still ignored', call('thence N 45 E, 125.50')?.dist);
ok(call('AZ 135.5,200')?.dist === 200, 'a comma after a decimal azimuth still parts the two', call('AZ 135.5,200')?.dist);

head('a language that writes a decimal comma');
lang('de');
is('1,5', 'm', 1.5); is('1,200', 'm', 1.2); is('1,250,400.25', 'm', 1250400.25); is('1,250.5', 'm', 1250.5);
ok(pe({ z: '1,250' }).point?.z === 1.25, 'point elevation 1,250 is one and a quarter', pe({ z: '1,250' }).point?.z);
lang('en');

head('a number box (<input type="number">)');
let DC = null;
try { DC = await mod('decimal-comma.js'); } catch { DC = null; }
if (!DC) ok(false, 'decimal-comma.js not found: an English browser reads 1,5 in a number box as 15');
else {
  const handlers = {};
  DC.mount({ addEventListener: (type, fn) => { handlers[type] = fn; } }, { browserComma: false });
  const doc = { activeElement: null, defaultView: { Event: class { constructor(type) { this.type = type; } } } };
  class Input {
    #v = ''; #attrs = {}; #on = {};
    tagName = 'INPUT'; type = 'number'; dataset = {}; style = { width: '' }; offsetWidth = 0; readOnly = false; ownerDocument = doc;
    get value() { return this.#v; }
    set value(v) { this.#v = String(v); }
    getAttribute(k) { return this.#attrs[k] ?? null; }
    hasAttribute(k) { return k in this.#attrs; }
    setAttribute(k, v) { this.#attrs[k] = String(v); }
    removeAttribute(k) { delete this.#attrs[k]; }
    addEventListener(type, fn) { this.#on[type] = fn; }
    removeEventListener(type) { delete this.#on[type]; }
    dispatchEvent() {}
    select() {}
    focus() { doc.activeElement = this; handlers.focusin({ target: this }); }
    blur() { doc.activeElement = null; this.#on.focusout?.({ target: this }); }
    type_(text) { this.value = text; }   // what a person typed: into the box as it then is
  }
  const enter = (text) => { const box = new Input(); box.focus(); box.type_(text); const seen = { type: box.type, value: box.value }; box.blur(); return { box, seen }; };
  let { box, seen } = enter('1,5');
  ok(seen.type === 'text' && seen.value === '1.5', 'while typing it is a text box that reads 1,5 as 1.5', seen);
  ok(box.type === 'number' && box.value === '1.5', 'a number box again, showing 1.5', [box.type, box.value]);
  ({ box } = enter('1,200'));
  ok(box.value === '1200', '1,200 is 1200 in English, as the number box itself reads it', box.value);
  ({ box, seen } = enter('1,2,3'));
  ok(seen.value === '' && box.type === 'text', '1,2,3 is no number and stays in view', [seen.value, box.type]);
  ok(box.getAttribute('data-numpad') !== null, 'the number pad still serves the box while it is text');
  ({ box } = enter('7'));
  ok(box.type === 'number' && box.value === '7' && box.getAttribute('data-numpad') === null && box.getAttribute('inputmode') === null, 'left as it was found');
  // the number pad (numpad.js) edits the value key by key: a box it has is left to it, and a half-typed entry comes back
  const padded = new Input(); padded.dataset.npMode = ''; padded.focus();
  ok(padded.type === 'number', 'a box the number pad is taking stays as it is');
  const later = new Input(); later.focus(); later.dataset.npMode = 'decimal';
  for (const part of ['.', '-', '-.']) { later.type_(part); ok(later.value === part, 'the pad gets back a half-typed ' + part, later.value); }
  // pressed where the arrows are (the right end of the box): only a press that steps the box leaves it a number box
  doc.defaultView.getComputedStyle = () => ({ direction: 'ltr', paddingLeft: '8px', paddingRight: '8px' });
  const press = (stepped) => {
    const b = new Input(), at = { target: b, offsetX: 90, clientX: 90, clientY: 5, pointerType: 'mouse' };
    Object.assign(b, { clientWidth: 100, caret: null, setSelectionRange(a, z) { this.caret = [a, z]; }, value: '15' });
    handlers.pointerdown(at); b.focus(); if (stepped) handlers.input({ target: b }); handlers.pointerup(at);
    return b;
  };
  let near = press(false);
  ok(near.type === 'text' && String(near.caret) === '2,2', 'beside the arrows: a caret at the end, so typing does not replace 15', [near.type, near.caret]);
  near = press(true);
  ok(near.type === 'number', 'an arrow stepped the box: it stays a number box', near.type);
  handlers.keydown({ target: near, key: 'Backspace' });
  ok(near.type === 'text' && String(near.caret) === '2,2', 'then Backspace goes on from the end', [near.type, near.caret]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
