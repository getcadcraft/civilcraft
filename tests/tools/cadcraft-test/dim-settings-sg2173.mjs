#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dim-settings-sg2173.mjs — dimension settings survive save and reopen (suggestion 2173): the current settings, the current
 * dimension style and each dimension's own adjustments, in DXF R12, DXF 2000 and DWG; a typed setting marks the drawing
 * unsaved; DIMSTYLE and its aliases open the style manager; no command typed bare fails with an error.
 *
 *   node tools/cadcraft-test/dim-settings-sg2173.mjs [--build dev|x.y]
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const i = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', i > 0 ? process.argv[i + 1] : 'dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js');
const { Engine } = await load('commands.js');
const { readDxf, writeDxf } = await load('dxf.js');
const { writeDxf2000 } = await load('dxf2000.js');
const { importDwg } = await load('dwg-import.js');
const { saveDwg } = await load('dwg-save.js');
const { readDwg } = await load('dwg/read.js');
const { Tracker } = await load('dwg-journal.js');
const Ds = await load('dimstyles.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

function harness(extra = {}) {
  const doc = new Doc(), log = [];
  const host = { cursor: { x: 0, y: 0 }, selection: new Set(), shift: false, print: (s) => log.push(String(s)), prompt() {}, setSelection: (s) => { host.selection = new Set(s); },
    preview() {}, pickAt: () => null, pickWindow: () => [], zoomExtents() {}, zoomWindow() {}, ...extra };
  const eng = new Engine(doc, host);
  const type = async (...lines) => { for (const l of lines) { eng.text(l); await new Promise((r) => setTimeout(r, 0)); } };
  return { doc, host, eng, log, type };
}
const FORMATS = {
  'DXF R12': (d) => readDxf(writeDxf(d).text),
  'DXF 2000': (d) => readDxf(writeDxf2000(d).text),
  'DWG 2000': (d) => importDwg(readDwg(saveDwg(d, { version: '2000' }).bytes), { versionTag: 'x' }),
  'DWG 2018': (d) => importDwg(readDwg(saveDwg(d, { version: '2018' }).bytes), { versionTag: 'x' }),
};
const reopen = (d, fmt) => { const b = new Doc(); b.load(FORMATS[fmt](d)); return b; };
const dimsOf = (d) => [...d.model.values()].filter((e) => e.type === 'dim');
const KEYS = ['txt', 'asz', 'exe', 'exo', 'gap', 'scale', 'dec'];
const pick = (st) => KEYS.map((k) => k + '=' + st[k]).join(' ');

// 1. settings typed while Standard is current, and per-dimension adjustments
const a = harness();
await a.type('DIMTXT', '5', 'DIMASZ', '4', 'DIMDEC', '3', 'DIMSCALE', '2', 'DIMEXO', '1.5', 'DIMEXE', '2.5', 'DIMGAP', '1.25');
await a.type('DIMALIGNED', '0,0', '1000.5,0', '500,100', 'DIMLINEAR', '0,200', '1000.25,200', '500,300');
{
  const [d0, d1] = dimsOf(a.doc);
  a.doc.change('t', () => {
    a.doc.update(d0.id, { ...d0, tp: { x: 123.5, y: 150.25 }, trot: 0.3, text: 'about <>' });
    a.doc.update(d1.id, { ...d1, obl: 1.2, st: { ...d1.st, dec: 1, asz: 7, txt: 9, tad: 0, just: 1, clrt: 3, clrd: 1, suf: ' mm', pre: '~', lfac: 2, dsep: ',', tol: 'sym', tp: 0.5, tm: 0.5, tih: true, blk1: 'DOT', blk2: 'ARCHTICK' } });
  });
}
const OWN = ['txt', 'asz', 'dec', 'tad', 'just', 'clrt', 'clrd', 'suf', 'pre', 'lfac', 'dsep', 'tol', 'tp', 'tm', 'tih', 'blk1', 'blk2'];
const near = (x, y) => Math.abs(x - y) < 1e-6;
for (const fmt of Object.keys(FORMATS)) {
  const b = reopen(a.doc, fmt), [d0, d1] = dimsOf(b), [s0, s1] = dimsOf(a.doc);
  ok(pick(b.current.dim) === pick(a.doc.current.dim), fmt + ': the current dimension settings come back', pick(b.current.dim));
  ok(d0 && d0.tp && near(d0.tp.x, 123.5) && near(d0.tp.y, 150.25) && near(d0.trot, 0.3) && d0.text === 'about <>', fmt + ': moved, rotated and overridden dimension text comes back', JSON.stringify(d0 && [d0.tp, d0.trot, d0.text]));
  const bad = OWN.filter((k) => String(d1.st[k]) !== String(s1.st[k]));
  ok(near(d1.obl, 1.2) && !bad.length, fmt + ": a dimension's own settings come back", bad.map((k) => k + '=' + d1.st[k]).join(' '));
  ok(pick(d0.st) === pick(s0.st), fmt + ': the other dimension keeps its settings', pick(d0.st));
}

// 2. a named style that is current stays current; Standard keeps its own settings
Ds.saveStyle(a.doc, 'Big', { ...a.doc.current.dim, txt: 12, dec: 4 }, { makeCurrent: true });
await a.type('DIMALIGNED', '0,400', '500,400', '250,450');
for (const fmt of Object.keys(FORMATS)) {
  const b = reopen(a.doc, fmt);
  ok(Ds.currentName(b).toLowerCase() === 'big' && b.current.dim.txt === 12 && b.current.dim.dec === 4, fmt + ': the current style is still current', Ds.currentName(b) + ' ' + pick(b.current.dim));
  ok(pick(Ds.styleOf(b, 'Standard')) === pick(Ds.styleOf(a.doc, 'Standard')), fmt + ': Standard keeps its settings', pick(Ds.styleOf(b, 'Standard') || {}));
  const c = reopen(b, fmt);   // a second round changes nothing
  ok(Ds.currentName(c).toLowerCase() === 'big' && pick(Ds.styleOf(c, 'Standard')) === pick(Ds.styleOf(a.doc, 'Standard')), fmt + ': and the same after a second save and reopen');
}
// 3. back on Standard after another style: what is typed now is what gets saved
Ds.setCurrent(a.doc, 'Standard');
await a.type('DIMTXT', '7');
for (const fmt of Object.keys(FORMATS)) {
  const b = reopen(a.doc, fmt);
  ok(Ds.currentName(b) === 'Standard' && b.current.dim.txt === 7, fmt + ': a setting typed after switching back to Standard is saved', Ds.currentName(b) + ' txt=' + b.current.dim.txt);
}
// 4. changing a setting marks the drawing unsaved, and the autosave journal asks for a new base
for (const [lines, label] of [[['DIMTXT', '9'], 'DIMTXT'], [['DIMLUNIT', '4'], 'DIMLUNIT'], [['DIMTEXTUNIT', 'CM'], 'DIMTEXTUNIT']]) {
  const h = harness();
  const tr = new Tracker(h.doc); h.doc.on(() => tr.observe(h.doc));
  await h.type(...lines);
  ok(h.doc.dirty && tr.broken, label + ': the drawing is unsaved and the autosave will write it');
}
{ const h = harness(); await h.type('DIMTXT', '2.5', ''); ok(!h.doc.dirty || h.doc.current.dim.txt !== 2.5, 'the same value leaves a saved drawing saved'); }
{ const h = harness(); Ds.saveStyle(h.doc, 'A', { ...h.doc.current.dim, txt: 3 }); h.doc.markSaved(); Ds.setCurrent(h.doc, 'A'); ok(h.doc.dirty, 'setting another style current marks the drawing unsaved'); }
// 5. DIMSTYLE and its aliases open the manager; no command typed bare fails
for (const name of ['DIMSTYLE', 'D', 'DDIM', 'DST', 'dimstyle']) {
  let opened = 0;
  const h = harness({ dimStyleManager: async () => { opened++; } });
  await h.type(name);
  ok(opened === 1, name + ' opens the Dimension Style Manager', h.log.join(' | '));
}
console.log(`dim-settings-sg2173: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
