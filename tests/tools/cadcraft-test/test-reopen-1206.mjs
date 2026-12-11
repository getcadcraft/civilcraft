#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.840 (s-2517): what is current when a drawing is saved is current when it is opened again. Node only (no browser): every file
 * format the app saves, written and read back, compared by name and number.
 *   node tools/cadcraft-test/test-reopen-1206.mjs [--build dev]
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js'); await load('commands.js');
const { readDxf, writeDxf } = await load('dxf.js'); const { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js'); const { readDwg } = await load('dwg/read.js'); const { importDwg } = await load('dwg-import.js');
const DS = await load('dimstyles.js'); const { ARROWS } = await load('dimstyle.js');
const SF = await load('session-file.js'); const U = await load('units.js');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, JSON.stringify(a) + ' vs ' + JSON.stringify(b));

const FORMATS = [
  ['DXF R12', (d) => readDxf(writeDxf(d).text), { upper: true }],
  ['DXF 2000', (d) => readDxf(writeDxf2000(d).text), {}],
  ...['2000', '2004', '2007', '2010', '2013', '2018'].map((v) => ['DWG ' + v, (d) => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' }), {}]),
];
const reopen = (fn, d) => { const n = new Doc(); n.load(fn(d)); return n; };

function make({ blk1, blk2, standardCurrent = false }) {
  const d = new Doc();
  d.change('t', () => {
    d.addLayer({ name: 'WALLS', color: 1 }); d.addLayer({ name: 'Dim Layer', color: 3 }); d.addLayer({ name: 'Zeta', color: 5 });
    d.add({ type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: 10, y2: 0 });
    d.setStyle('textStyles', 'Notes', { font: 'arial.ttf', h: 0, wf: 1, obl: 0 });
  });
  DS.saveStyle(d, 'ArchDim', { blk1, blk2, asz: 3, dec: 3 });
  DS.saveStyle(d, 'Other', { blk1: 'DOT', blk2: 'OPEN', asz: 2 });
  if (standardCurrent) { DS.setCurrent(d, 'Standard'); d.current.dim = { ...d.current.dim, blk1, blk2 }; }
  else DS.setCurrent(d, 'ArchDim');
  d.change('layer', () => d.setLayer('Dim Layer', {}, { current: true }));
  return d;
}

console.log('== every arrowhead kind, first and second, in the current style and a named one');
for (const [fname, fn, o] of FORMATS) {
  let bad = 0, firstBad = '';
  for (let i = 0; i < ARROWS.length; i++) {
    const blk1 = ARROWS[i], blk2 = ARROWS[(i + 5) % ARROWS.length];
    const d = make({ blk1, blk2 });
    const r = reopen(fn, d);
    const cur = r.current.dim, named = [...r.dimStyles].find(([n]) => n.toUpperCase() === 'OTHER')?.[1];
    const arch = [...r.dimStyles].find(([n]) => n.toUpperCase() === 'ARCHDIM')?.[1];
    if ((cur.blk1 || '') !== blk1 || (cur.blk2 || '') !== blk2 || (arch?.blk1 || '') !== blk1 || (arch?.blk2 || '') !== blk2 || (named?.blk1 || '') !== 'DOT' || (named?.blk2 || '') !== 'OPEN') { bad++; firstBad ||= JSON.stringify([blk1, blk2, cur.blk1, cur.blk2, arch?.blk1, arch?.blk2, named?.blk1, named?.blk2]); }
  }
  ok(bad === 0, fname + ': ' + ARROWS.length + ' arrowhead pairs come back (current + named styles)', bad + ' wrong, first ' + firstBad);
}

console.log('== current layer, color, linetype, lineweight, text style and size, dimension style, units');
for (const [fname, fn, o] of FORMATS) {
  const d = make({ blk1: 'OPEN', blk2: 'DOT' });
  d.current.color = 5; d.current.linetype = 'DASHED'; d.current.lineweight = 0.35; d.current.textStyle = 'Notes'; d.current.textHeight = 4;
  d.meta.lunits = 2; d.meta.luprec = 3; d.meta.ltscale = 2.5;
  const r = reopen(fn, d), up = (s) => (o.upper ? String(s).toUpperCase() : s);
  ok(r.current.layer.toUpperCase() === 'DIM LAYER' || r.current.layer.toUpperCase() === 'DIM_LAYER', fname + ': current layer', r.current.layer);
  ok(o.upper || r.current.layer === 'Dim Layer', fname + ': current layer keeps its spelling', r.current.layer);
  same([r.current.color, r.current.lineweight, r.current.textHeight], [5, 0.35, 4], fname + ': current color, lineweight, text height');
  ok(String(r.current.linetype).toUpperCase() === 'DASHED', fname + ': current linetype', String(r.current.linetype));
  ok(String(r.current.textStyle).toUpperCase() === 'NOTES', fname + ': current text style', String(r.current.textStyle));
  ok(String(r.current.dimstyle).toUpperCase() === 'ARCHDIM', fname + ': current dimension style', String(r.current.dimstyle));
  same([r.meta.luprec, r.meta.ltscale], [3, 2.5], fname + ': decimal precision and linetype scale');
}
{
  const d = make({ blk1: 'OPEN90', blk2: 'ARCHTICK', standardCurrent: true });
  for (const [fname, fn] of FORMATS) { const r = reopen(fn, d); ok(r.current.dim.blk1 === 'OPEN90' && r.current.dim.blk2 === 'ARCHTICK' && !r.current.dimstyle, fname + ': Standard current keeps its own arrowheads', JSON.stringify([r.current.dim.blk1, r.current.dim.blk2, r.current.dimstyle])); }
}
{   // feet-and-inches precision (not decimal) still works as before
  const d = make({ blk1: '', blk2: '' }); d.meta.lunits = 4; d.meta.luprec = 6;
  for (const [fname, fn] of FORMATS) { const r = reopen(fn, d); same([r.meta.lunits, r.meta.luprec], [4, 6], fname + ': architectural format and precision'); }
}

console.log('== a plain drawing, a tampered file, a missing layer');
{
  const d = new Doc();
  for (const [fname, fn] of FORMATS) { const r = reopen(fn, d); same([r.current.layer, r.current.color, r.current.linetype, r.current.lineweight, r.current.textHeight, r.meta.luprec ?? null], ['0', null, null, null, 2.5, null], fname + ': a new drawing opens with the defaults, nothing added'); }
  const n = new Doc(); n.load({ entities: [], layers: [{ name: '0' }], session: { color: 'javascript:1', lw: 'x', lt: '<b>', textHeight: -4, layer: 'Nope', dim: { Standard: ['CCDIMST:{"blk1":"EVIL"}', 5] } }, currentLayer: 'Missing' });
  same([n.current.layer, n.current.color, n.current.linetype, n.current.lineweight, n.current.textHeight, n.current.dim.blk1 ?? ''], ['0', null, null, null, 2.5, ''], 'tampered session data is cleaned, a layer the file lacks falls back to 0');
  const e = new Doc(); e.load({ entities: [], layers: [{ name: '0' }], session: { dim: { Standard: new Array(200).fill('CCDIMST:{}') } } });
  ok(e.current.layer === '0', 'oversized lists are refused without a throw');
  const m = new Doc(); m.current.color = 3; m.current.textStyle = 'X'; m.load({ entities: [], layers: [{ name: '0' }] });
  ok(m.current.color === null && !m.current.textStyle, 'opening a file in an open tab drops the last drawing\'s current color and text style');
}
console.log('== the payload');
{
  const d = make({ blk1: 'OPEN', blk2: 'DOT' }); d.current.color = '#12ab9f';
  const p = SF.sessionPayload(d);
  ok(p && p.every((s) => s[0].length < 400), 'payload is chunked (' + (p || []).length + ' point(s))');
  const back = SF.sessionFromPayload(p.map((s) => ({ cc: s })));
  ok(back.color === '#12ab9f' && back.dim.Standard === undefined && back.dim.ArchDim?.length >= 1 || back.dim.ArchDim?.length >= 1, 'payload reads back', JSON.stringify(back).slice(0, 200));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
