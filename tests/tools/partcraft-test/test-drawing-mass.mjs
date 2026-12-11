#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-mass.mjs — 0.14 MW.464: the mass cell of the title block (drawing-mass.js, composeSheet in drawing.js, part.js title fields).
 *   node tools/partcraft-test/test-drawing-mass.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const imp = (f) => import(pathToFileURL(DEV + f).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');

const MS = await imp('drawing-mass.js'), D = await imp('drawing.js'), P = await imp('part.js'), I18N = await imp('i18n.js'), { sheetSvg } = await imp('drawing-svg.js'), { sheetDxf } = await imp('drawing-dxf.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });

// the text rule
const T = (g, o = {}, partial = false) => MS.massText({ g, partial }, o);
eq(T(785), '785 g', 'grams, no decimals above 10 g');
eq(T(8.46), '8.5 g', 'one decimal under 10 g');
eq(T(999.6), '1.000 kg', 'rounds into kilograms');
eq(T(1250), '1.250 kg', 'kilograms, three decimals under 10 kg');
eq(T(12500), '12.50 kg', 'kilograms, two decimals from 10 kg');
eq(T(100, { inch: true }), '3.53 oz', 'ounces under a pound');
eq(T(453.59237, { inch: true }), '1.00 lb', 'a pound');
eq(T(450, { inch: true }), '15.9 oz', 'ounces just under a pound');
eq(T(2000, { inch: true }), '4.41 lb', 'pounds');
eq(T(2000, {}, true), '>= 2.000 kg', 'partial is marked');
eq(MS.massText(null), '—', 'no material: a dash');
eq(MS.massGrams({ volume: 100000, density: 7.85 }), 785, 'volume x density (steel block 100 x 50 x 20)');
eq(MS.massGrams({ volume: 200000, density: 7.85 }), 1570, 'doubles with the depth');
eq(MS.massGrams({ volume: 100000, density: null }), null, 'no density');
eq(MS.asmMass([{ massTotal: 100 }, { massTotal: 50 }]).g, 150, 'assembly total');
ok(MS.asmMass([{ massTotal: 100 }, { massTotal: null }]).partial === true, 'a part with no material marks the total');
eq(MS.asmMass([{ massTotal: null }]), null, 'nothing weighed: null');
for (const s of [true, false]) { const w = MS.cellWidths(s); eq(w.material + w.mass + (s ? 60 + 20 + 0 : 60 + 20) , s ? 60 + 20 + 60 : 60 + 20 + 100, 'widths with status ' + s + ' fill the old material width'); }
eq(MS.partMass({ material: { name: 'Steel', density: 7.85 } }, { stats: { volume: 100000 } }).g, 785, 'partMass');
eq(MS.partMass({}, { stats: { volume: 100000 } }), null, 'partMass without material');
eq(MS.partMass({ material: { density: 7.85 } }, { stats: { volume: 100000 }, faceBody: true }, () => ({ reference: 1, volume: 40000 })).g, 314, 'partMass leaves reference bodies out');

// the sheet
const box = (x, y, z) => ({ positions: new Float32Array([0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z]), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) });
const date = new Date('2026-12-09T00:00:00Z');
const sheet = (o) => D.composeSheet(D.meshViews(box(100, 50, 20), { iso: true }), { name: 'Block', date, ...o });
const cell = (s, label) => { const i = s.texts.findIndex((q) => q.text === label); return i < 0 ? null : s.texts.find((q, j) => j > i && Math.abs(q.x - s.texts[i].x) < 1e-9 && q.y < s.texts[i].y && s.texts[i].y - q.y < 8)?.text ?? ''; };
const steel = { name: 'Steel', density: 7.85 };
let s = sheet({ material: 'Steel', mass: MS.partMass({ material: steel }, { stats: { volume: 100000 } }) });
eq(cell(s, 'Mass'), '785 g', 'the cell shows 785 g');
eq(cell(s, 'Material'), 'Steel', 'material cell');
eq(sheet({ material: 'Steel', mass: null }).texts.find((q) => q.text === '—') ? 1 : 0, 1, 'a dash with no mass');
eq(cell(sheet({ drawing: { units: { unit: 'in', style: 'decimal' } }, material: 'Steel', mass: { g: 1000, partial: false } }), 'Mass'), '2.20 lb', 'inch drawing: pounds');
eq(cell(sheet({ drawing: { title: { mass: '0.8 kg', material: 'Brass' } }, material: 'Steel', mass: { g: 785 } }), 'Mass'), '0.8 kg', 'typed mass wins');
eq(cell(sheet({ drawing: { title: { material: 'Brass' } }, material: 'Steel', mass: { g: 785 } }), 'Material'), 'Brass', 'typed material wins');
eq(cell(sheet({ drawing: { title: {} }, material: 'Steel', mass: { g: 785 } }), 'Mass'), '785 g', 'reset (field removed): the part value is back');
// the cells fill the block's width, with and without the status cell
for (const status of [null, 'review']) {
  const sh = sheet({ drawing: status ? { status: { key: status } } : {}, material: 'Steel', mass: { g: 1 } });
  const m = sh.titleCells.Material, k = sh.titleCells.Mass, co = sh.titleCells.Company, no = sh.titleCells['Drawing no.'];
  ok(m && k && co && no, 'material and mass cells listed' + (status ? ' with status' : ''));
  if (m && k) {
    const fit = (co.x + co.w - no.x) / 180;
    ok(Math.abs(k.x + k.w - (co.x + co.w)) < 1e-9, 'mass cell ends at the block edge' + (status ? ' (with status)' : ''));
    ok(Math.abs(m.x + m.w - k.x) < 1e-9, 'mass starts where material ends');
    ok(Math.abs(m.w - (status ? 38 : 70) * fit) < 1e-9 && Math.abs(k.w - (status ? 22 : 30) * fit) < 1e-9, 'widths ' + (status ? '38 + 22' : '70 + 30'));
  }
}
// a long material name stays inside its cell
const long = sheet({ material: 'Polyetheretherketone (PEEK) glass filled 30 %', mass: { g: 785 } });
ok(long.texts.every((q) => q.text.length < 80), 'a long material is cut to fit');
// the writers read the same list
const svg = sheetSvg(s, { title: 'x' }), dxf = sheetDxf(s, { title: 'x' });
ok(svg.includes('785 g') && svg.includes('Mass'), 'SVG has the mass cell');
ok(dxf.includes('785 g') && dxf.includes('Mass'), 'DXF has the mass cell');
// the part file keeps typed material and mass, and writes nothing when unused
const part = P.newPart('p'); part.drawing = { title: { material: 'Brass', mass: '0.8 kg' } };
const back = P.readPart(JSON.parse(JSON.stringify(P.toJSON(part))));
eq(back.drawing?.title?.mass, '0.8 kg', 'typed mass survives save and open');
eq(back.drawing?.title?.material, 'Brass', 'typed material survives save and open');
console.log(`test-drawing-mass: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
