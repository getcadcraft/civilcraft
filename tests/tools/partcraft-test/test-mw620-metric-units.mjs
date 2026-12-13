#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.15 MW.620: centimeters and meters as a part's unit (part-units.js), the sketch grid (sketch-grid.js), Measure's words (measure.js).
// Round trips are exact: ten and a thousand millimeters, the stored model never changes.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const PU = await import(path.join(DEV, 'part-units.js'));
const GR = await import(path.join(DEV, 'sketch-grid.js'));
const DU = await import(path.join(DEV, 'drawing-units.js'));
const P = await import(path.join(DEV, 'part.js'));
const ME = await import(path.join(DEV, 'measure.js'));
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const cm = { unit: 'cm' }, m = { unit: 'm' };

// show / read round trips, exact to the last digit
for (const [u, name] of [[cm, 'cm'], [m, 'm']]) {
  const vals = [0, 1, 0.1, 0.001, 12.7, 25.4, 38.1, 100, 123.456, 999.999, 1000, 4567.891, 100000, 0.0001, -50, -0.5];
  for (const mm of vals) {
    const text = PU.show(mm, 'length', u), back = PU.read(text, 'length', u);
    ok(back.ok && back.value === mm, `${name}: ${mm} → "${text}" → ${back.value}`);
  }
  // a thousand random round trips (seeded)
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  let bad = 0; for (let i = 0; i < 1000; i++) { const mm = Number((rnd() * 20000 - 5000).toFixed(4)); const b = PU.read(PU.show(mm, 'length', u), 'length', u); if (!b.ok || Math.abs(b.value - mm) > 1e-9) bad++; }
  ok(bad === 0, `${name}: 1000 random round trips (${bad} off)`);
}
ok(PU.show(10, 'length', cm) === '1' && PU.show(1000, 'length', m) === '1' && PU.show(25, 'length', cm) === '2.5', 'plain words: 10 mm = 1 cm, 1000 mm = 1 m, 25 mm = 2.5 cm');
ok(PU.show(3, 'length', cm) === '0.3' && PU.show(0.3 * 10, 'length', cm) === '0.3', 'no 0.30000000000000004');
ok(PU.show(1234, 'length', m) === '1.234' && PU.show(7, 'length', m) === '0.007', 'meters: 1.234 and 0.007');
ok(PU.read('2', 'length', cm).value === 20 && PU.read('1.5', 'length', cm).value === 15, 'cm: a bare number is centimeters');
ok(PU.read('2', 'length', m).value === 2000 && PU.read('0.25', 'length', m).value === 250, 'm: a bare number is meters');
ok(PU.read('10mm', 'length', cm).value === 10 && PU.read('1m', 'length', cm).value === 1000 && PU.read('3cm', 'length', m).value === 30, 'a number with a unit is taken as typed');
ok(PU.read('1cm + 2', 'length', cm).value === 30 && PU.read('1m + 2', 'length', m).value === 3000, 'a bare number beside a length is in the part unit');
ok(PU.read('2*3', 'length', cm).value === 60, 'cm: 2*3 is 6 cm');
ok(PU.read('1in', 'length', cm).value === 25.4 && PU.read('1ft', 'length', m).value === 304.8, 'inches and feet typed in a metric part are exact');
ok(PU.read('90', 'angle', cm).value === 90 && PU.read('4', 'count', m).value === 4, 'angles and counts are not scaled');
ok(PU.label(10, cm) === '1 cm' && PU.label(1500, m) === '1.5 m' && PU.label(5, null) === null, 'labels carry the unit');
ok(PU.perUnit(cm) === 10 && PU.perUnit(m) === 1000 && PU.perUnit({ unit: 'in' }) === 25.4 && PU.perUnit(null) === 1, 'millimeters per unit');
ok(PU.markOf(cm) === 'cm' && PU.markOf(null) === 'mm', 'marks');
// the old units are unchanged
const frac = { unit: 'in', style: 'fraction', step: 16 };
ok(PU.read(PU.show(38.1, 'length', frac), 'length', frac).value === 38.1 && PU.read('2', 'length', { unit: 'in' }).value === 50.8, 'inches still read as before');
// the choices
ok(PU.unitsFor('cm').unit === 'cm' && PU.unitsFor('m').unit === 'm' && PU.unitsFor('mm') === null, 'unitsFor');
ok(PU.choiceOf(cm) === 'cm' && PU.choiceOf(m) === 'm' && PU.choiceOf(null) === 'mm' && PU.choiceOf(frac) === 'infrac', 'choiceOf');
ok(DU.choiceOf(cm) === 'cm' && DU.readUnits(cm) === null && DU.readUnits(cm, true).unit === 'cm', 'a drawing never reads cm; the part and Measure do');
ok(DU.readUnits({ unit: 'm', style: 'fraction', step: 8 }, true).style === undefined, 'a meter has no fractions');
PU.useUnits(cm); ok(PU.current().unit === 'cm' && PU.isMetric() && !PU.isInches(), 'use(cm)'); PU.useUnits(null);
// the file
for (const u of [cm, m]) {
  const p = P.newPart(); p.sizeUnits = u;
  const j = P.toJSON(p), back = P.readPart(j);
  ok(JSON.parse(j).sizeUnits.unit === u.unit && back.sizeUnits.unit === u.unit, 'file round trip ' + u.unit);
  ok(JSON.parse(j).version === JSON.parse(P.toJSON(P.newPart())).version, 'no file version change ' + u.unit);
  ok(JSON.stringify(back.features) === '[]', 'unit change touches no feature');
}
const q = P.newPart(); q.measureUnits = cm; ok(P.readPart(P.toJSON(q)).measureUnits?.unit === 'cm', 'Measure unit cm kept in the file');
ok(P.readPart(JSON.stringify({ ...JSON.parse(P.toJSON(P.newPart())), sizeUnits: { unit: 'km' } })).sizeUnits === undefined, 'an unknown unit is ignored (millimeters)');

// a real part: the stored numbers are the same in every unit
const part = P.newPart('Block');
const mm0 = JSON.stringify(part.features);
for (const u of [cm, m, null, frac]) { if (u) part.sizeUnits = u; else delete part.sizeUnits; }
ok(JSON.stringify(part.features) === mm0, 'features identical after any unit switch');

// Measure's words: lengths, areas, volumes; exact divisions
const L = (mm, u) => ME.lengthWords(mm, u), A = (mm2, u) => ME.areaWords(mm2, u);
ok(L(25, cm) === '2.5 cm' && L(25, m) === '0.025 m' && L(25, null) === '25 mm', 'Measure lengths: 25 mm');
ok(L(1234.5, m) === '1.2345 m' && L(1234.5, cm) === '123.45 cm', 'Measure lengths: 1234.5 mm');
ok(A(100, cm) === '1 cm²' && A(1e6, m) === '1 m²' && A(250, cm) === '2.5 cm²', 'Measure areas: 100 mm² = 1 cm², 1e6 mm² = 1 m²');
const rows = ME.massRows({ mass: 12.5, volume: 2000, area: 1200, centre: [10, 20, 30], tensor: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], exact: true }, cm);
const get = (k) => rows.find((r) => r[0] === k)?.[1];
ok(rows.some((r) => r[1] === '2 cm³') && rows.some((r) => r[1] === '12 cm²') && rows.some((r) => r[1] === '1, 2, 3 cm'), 'mass rows: 2000 mm³ = 2 cm³, 1200 mm² = 12 cm², centre (1, 2, 3) cm: ' + JSON.stringify(rows.slice(0, 4)));
ok(rows.some((r) => r[1] === '12.5 g'), 'mass stays in grams (metric, unchanged)');
const rm = ME.massRows({ mass: 12.5, volume: 2e9, area: 3e6, centre: [1000, 0, 500], tensor: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], exact: true }, m);
ok(rm.some((r) => r[1] === '2 m³') && rm.some((r) => r[1] === '3 m²') && rm.some((r) => r[1] === '1, 0, 0.5 m'), 'mass rows in meters');
ok(ME.infoRows({ kind: 'edge', type: 'line', length: 40 }, cm).some((r) => r[1] === '4 cm'), 'info rows: an edge of 40 mm is 4 cm');
ok(L(25.4, { unit: 'in' }) === '1 in' || L(25.4, { unit: 'in' }).startsWith('1'), 'inches still work in Measure: ' + L(25.4, { unit: 'in' }));

// the grid: whole steps of the unit, the same on every zoom, snapping exact
ok(GR.stepsFor(null).includes(10) && GR.stepsFor(cm).includes(10) && GR.stepsFor(m).includes(1000), 'steps: 10 mm, 1 cm, 1 m');
ok(GR.stepsFor(frac).some((s) => s === 25.4 / 4) && GR.stepsFor({ unit: 'ftin' }).includes(304.8), 'steps: 1/4 in and 1 ft');
for (const [u, name] of [[null, 'mm'], [cm, 'cm'], [m, 'm'], [frac, 'in'], [{ unit: 'ftin' }, 'ftin']]) {
  const list = GR.stepsFor(u);
  ok(list.every((s, i) => i === 0 || s > list[i - 1]), name + ': steps rise');
  for (const px of [0.001, 0.05, 0.5, 1, 4, 20, 200]) { const s = GR.stepFor(u, px); ok(list.includes(s) && (s * px >= GR.MIN_PX || s === list.at(-1)), `${name}: step at ${px} px/mm is ${s}`); }
}
ok(GR.stepFor(cm, 1) === 10 && GR.stepFor(cm, 2) === 5 && GR.stepFor(null, 2) === 5 && GR.stepFor(m, 0.05) === 500, 'zoomed: 1 px/mm gives 1 cm, 2 px/mm 0.5 cm, 0.05 px/mm 0.5 m');
ok(GR.stepWords(10, null) === '10 mm' && GR.stepWords(10, cm) === '1 cm' && GR.stepWords(1000, m) === '1 m', 'words: 10 mm, 1 cm, 1 m');
ok(GR.stepWords(25.4 / 4, frac) === '1/4 in' && GR.stepWords(304.8, { unit: 'ftin' }) === '1 ft' && GR.stepWords(25.4, frac) === '1 in' && GR.stepWords(25.4 * 1.5, frac) === '1 1/2 in', 'words: 1/4 in, 1 ft, 1 in, 1 1/2 in');
ok(GR.snapTo(23.4, 10) === 20 && GR.snapTo(25.1, 10) === 30 && GR.snapTo(-4.9, 10) === 0 && GR.snapTo(-5.1, 10) === -10, 'snapping: nearest line, the origin is a line');
const idx = 3 * 25.4 / 4; ok(GR.snapTo(idx + 0.01, 25.4 / 4) === 19.05, 'three quarters of an inch is 19.05, no float tail: ' + GR.snapTo(idx + 0.01, 25.4 / 4));
ok(GR.snapTo(1e6 + 3, 10) === 1000000, 'far from the origin: still exact');
const ls = GR.lines(10, -25, 25); ok(ls.map((l) => l.v).join() === '-20,-10,0,10,20' && ls.find((l) => l.v === 0).major && !ls.find((l) => l.v === 10).major, 'lines and major lines');
ok(GR.lines(10, 0, 1e6).length === 0, 'a runaway count draws nothing');
// drawing: a stub context counts the lines
let moves = 0; const ctx = { setLineDash() {}, save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo() { moves++; }, lineTo() {} };
const used = GR.draw(ctx, { cx: 0, cy: 0, s: 1 }, { w: 400, h: 200 }, cm); ok(used === 10 && moves > 20, 'draw: 1 cm lines at 1 px/mm: ' + moves + ' lines');
// decimal places kept with the part unit (0.15 MW.620 resume): absent = as before
{
  const c1 = { unit: 'cm', places: 1 }, c3 = { unit: 'cm', places: 3 };
  ok(PU.show(25.4, 'length', c1) === '2.5' && PU.show(25.4, 'length', c3) === '2.540', 'places: 25.4 mm in cm → 2.5 and 2.540');
  ok(PU.show(25.4, 'length', cm) === '2.54', 'places absent: as before (2.54)');
  ok(PU.show(25.4, 'length', { unit: 'in', places: 2 }) === '1.00' && PU.show(30, 'length', { unit: 'in', places: 0 }) === '1', 'places in inches');
  ok(PU.show(25.4, 'length', { unit: 'in' }) === '1', 'inches without places as before');
  ok(PU.show(1.5, 'length', { unit: 'in', style: 'fraction', step: 16, places: 1 }) === PU.show(1.5, 'length', { unit: 'in', style: 'fraction', step: 16 }), 'a fraction keeps its step, places do not touch it');
  PU.useUnits({ unit: 'mm', places: 2 }); ok(PU.current() === null && PU.places() === 2 && PU.show(12.3456, 'length') === '12.35', 'mm part with places: unit stays mm, 12.35');
  PU.useUnits({ unit: 'cm', places: 0 }); ok(PU.places() === 0 && PU.show(123, 'length') === '12', 'cm 0 places'); PU.useUnits(null); ok(PU.places() === null && PU.show(12.3456, 'length') === '12.3456', 'cleared: back to as before');
  ok(PU.read(PU.show(25.4, 'length', c3), 'length', c3).value === 25.4, 'places: read back what is shown');
  ok(DU.readUnits({ unit: 'cm', places: 9 }, true).places === undefined && DU.readUnits({ unit: 'cm', places: 2 }, true).places === 2 && DU.readUnits({ unit: 'cm', places: 2 }) === null, 'places 0 to 4 only; drawings never read cm');
  ok(PU.unitsFor('cm', 16, 3).places === 3 && PU.unitsFor('mm', 16, 1).unit === 'mm' && PU.unitsFor('mm') === null && PU.unitsFor('cm').places === undefined, 'unitsFor with places');
  for (const u of [c3, { unit: 'mm', places: 2 }]) { const p = P.newPart(); p.sizeUnits = u; const j = P.toJSON(p), b = P.readPart(j); ok(b.sizeUnits?.places === u.places && b.sizeUnits.unit === u.unit, 'file round trip places ' + u.unit); ok(JSON.parse(j).version === JSON.parse(P.toJSON(P.newPart())).version, 'no version bump'); }
  const old = P.readPart(P.toJSON(P.newPart())); ok(old.sizeUnits === undefined, 'old file: no unit, as before');
  ok(ME.lengthWords(25.4, c1) === '2.5 cm' && ME.lengthWords(25.4, c3) === '2.540 cm' && ME.areaWords(1000, c1) === '10.0 cm²' && ME.lengthWords(25.4, cm) === '2.54 cm', 'Measure words follow places');
  ok(ME.lengthWords(25.4, { unit: 'mm', places: 2 }) === '25.40 mm' && ME.lengthWords(25.4, null) === '25.4 mm', 'Measure: mm with places, and as before');
  const TV = await import(path.join(DEV, 'tree-value.js'));
  const ex = { type: 'extrude', depth: 25.4 };
  // no language file in node: the key comes back, so check which string the unit picks
  ok(TV.treeValue(ex, (v) => String(v), { show: (v) => PU.show(v, 'length', c1), mark: 'cm' }) === 'tree.val.len' && TV.treeValue(ex, (v) => String(v), { show: () => "1'-0\"", mark: '' }) === "1'-0\"" && TV.treeValue(ex, (v) => String(v)) === 'tree.val.mm', 'history value: unit string with a unit, bare with feet-inches, mm as before');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
