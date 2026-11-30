#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-measure-tools.mjs — CivilCraft 0.12 SU.2032 (suggestion #2032): the two-point 3D measure, station / offset along any line,
 * and the plan labels (measure-tools.js), DOM-free, in Node; the labels in the project file, one undo step, the plan scene and the R12 DXF.
 *
 *   node bin/test-civilcraft-measure-tools.mjs [--build dev|x.y] [--verbose]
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
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const M = await mod('measure-tools.js');
const PJ = await mod('project.js');
const DXF = await mod('dxf.js');
const SC = await mod('scene.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);

section('two-point 3D measure');
{
  const m = M.twoPoint({ x: 1000, y: 2000, z: 100 }, { x: 1030, y: 2040, z: 98 });
  near(m.h, 50, 1e-12, 'horizontal distance 30-40-50'); near(m.dz, -2, 1e-12, 'elevation difference -2');
  near(m.slope, Math.hypot(50, 2), 1e-12, 'slope distance √(50² + 2²)'); near(m.grade, -4, 1e-12, 'grade -4 %'); near(m.ratio, 25, 1e-12, 'slope 25:1 (H:1)');
  ok(M.ratioText(m.ratio) === '25.00:1' && M.gradeText(m.grade) === '-4.00%' && M.gradeText(4) === '+4.00%', 'texts 25.00:1, -4.00%, +4.00%');
  const flat = M.twoPoint({ x: 0, y: 0, z: 5 }, { x: 10, y: 0, z: 5 });
  ok(flat.ratio === Infinity && M.ratioText(flat.ratio) === 'flat' && flat.grade === 0, 'level: ratio "flat", grade 0');
  const noz = M.twoPoint({ x: 0, y: 0, z: null }, { x: 3, y: 4, z: 7 });
  ok(noz.h === 5 && noz.dz === null && noz.slope === null && noz.grade === null && noz.ratio === null, 'one end without an elevation: horizontal values only');
  ok(M.twoPoint({ x: 0, y: 0 }, { x: NaN, y: 0 }) === null, 'a bad point: null');
  const txt = M.twoPointText(m, { units: 'ft', dec: 2 }).split('\n');
  ok(txt[0] === '3D measure (ft)' && txt.includes('Horizontal distance\t50.00 ft') && txt.includes('Slope (H:1)\t25.00:1') && txt.includes('Grade\t-4.00%') && txt.includes('Elevation difference\t-2.00 ft'), 'copy text: one value per line, a tab between name and value');
  ok(txt.includes('Start\tN 2000.00, E 1000.00, El 100.00') && txt.includes('End\tN 2040.00, E 1030.00, El 98.00'), 'copy text: start and end northing, easting, elevation');
  ok(txt.some((l) => l.startsWith('Bearing\tN 36°52')), 'copy text: the bearing (N 36°52\'12" E)');
}

section('station and offset along any line');
{
  const line = { kind: 'feature', ref: { kind: 'feature', id: 'f1' }, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], closed: false };
  let so = M.stationOffset(line, 40, -5);
  near(so.sta, 40, 1e-12, 'station 40 on the first side'); near(so.off, 5, 1e-12, 'a point below an eastbound line is 5 to the RIGHT (+)');
  so = M.stationOffset(line, 103, 20);
  near(so.sta, 120, 1e-12, 'station 120 on the second side (100 + 20)'); near(so.off, 3, 1e-12, 'east of a northbound line is 3 to the right (+)');
}

{
  const line = { kind: 'feature', ref: { kind: 'feature', id: 'f1' }, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], closed: false };
  const so = M.stationOffset(line, -10, 2);
  ok(so.outside === true && so.sta === 0, 'before the start: station 0, flagged outside');
  ok(M.stationOffset(line, 50, 10).off < 0, 'north of an eastbound line: left (-)');
  const ring = { kind: 'pad', ref: { kind: 'pad', id: 'd1' }, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], closed: true };
  near(M.stationOffset(ring, 0.5, 5).sta, 35, 1e-12, 'a closed shape runs its closing side too (station 35 of 40)');
}

section('the lines a person can pick');
{
  const p = new PJ.Project();
  p.change('seed', (s) => {
    s.units = 'ft';
    s.alignments.push({ id: 'a1', name: 'Main St', start: 1000, pis: [{ x: 0, y: 0, r: 0 }, { x: 200, y: 0, r: 0 }], pvis: [] });
    s.features.push({ id: 'f2', name: 'Curb', pts: [{ x: 0, y: 50, z: 10 }, { x: 100, y: 50, z: 12 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 });
    s.pads.push({ id: 'd3', name: 'Pad', pts: [{ x: 300, y: 0 }, { x: 340, y: 0 }, { x: 340, y: 30 }, { x: 300, y: 30 }], z: 20, cut: 2, fill: 2 });
    s.surface.breaklines = [{ name: 'Ditch', pts: [{ x: 0, y: -50 }, { x: 80, y: -50 }] }];
  });
  const E = M.linearElements(p.state, (a) => p.alignment(a));
  ok(['alignment', 'feature', 'breakline', 'pad'].every((k) => E.some((e) => e.kind === k)), 'alignments, feature lines, breaklines and pads are lines to measure along');
  const al = E.find((e) => e.kind === 'alignment'), so = M.stationOffset(al, 120, -8);
  near(so.sta, 1120, 1e-9, 'an alignment keeps its own stations (starts at 10+00)'); near(so.off, 8, 1e-9, '8 right');
  const hit = M.nearestElement(E, { x: 60, y: 48 }, 5);
  ok(hit && hit.el.kind === 'feature', 'the line nearest the click within the tolerance (the curb, 2 away)');
  ok(M.nearestElement(E, { x: 60, y: 25 }, 5) === null, 'nothing within the tolerance: null');
  ok(M.findElement(E, { kind: 'breakline', i: 0, name: 'Ditch' })?.name === 'Ditch' && M.findElement(E, { kind: 'pad', id: 'nope' }) === null, 'a ref finds its line again; a gone one finds nothing');
}

section('labels: text, file, undo, plan, DXF');
{
  const p = new PJ.Project();
  p.change('seed', (s) => {
    s.units = 'ft';
    s.alignments.push({ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 500, y: 0, r: 0 }], pvis: [] });
  });
  const env = { units: 'ft', resolve: (r) => M.findElement(M.linearElements(p.state, (a) => p.alignment(a)), r), zAt: () => 101.234 };
  p.change('add labels', (s) => {
    s.labels = [
      { id: p.nextId('lb'), kind: 'soe', x: 123.45, y: -12.3, ref: { kind: 'alignment', id: 'a1' }, sta: 123.45, off: 12.3, show: { n: false, e: false, z: true }, dec: 2, mm: 2 },
      { id: p.nextId('lb'), kind: 'point', x: 2000, y: 5000, z: 99.5, show: { n: true, e: false, z: true }, dec: 2, mm: 2 },
      { id: p.nextId('lb'), kind: 'slope', x: 0, y: 10, x2: 40, y2: 10, z: 100, z2: 99, show: { n: false, e: false, z: false }, dec: 2, mm: 2 },
    ];
  });
  const [soe, pt, sl] = p.state.labels;
  ok(JSON.stringify(M.labelLines(soe, env)) === JSON.stringify(['STA 1+23.45', '12.30 RT', 'EL 101.23']), 'station / offset / elevation label: STA 1+23.45, 12.30 RT, EL 101.23 (elevation from the surface)');
  ok(JSON.stringify(M.labelLines({ ...soe, show: { z: false } }, env)) === JSON.stringify(['STA 1+23.45', '12.30 RT']), 'its elevation is optional');
  ok(JSON.stringify(M.labelLines(pt, env)) === JSON.stringify(['N 5000.00', 'EL 99.50']), 'point label: northing and elevation, easting switched off (its own snapped elevation wins)');
  ok(JSON.stringify(M.labelLines({ ...pt, show: { n: false, e: false, z: true } }, env)) === JSON.stringify(['EL 99.50']), 'elevation only');
  ok(JSON.stringify(M.labelLines(sl, env)) === JSON.stringify(['2.50% (40.0:1)']), 'slope label: 2.50% (40.0:1)');
  // the line moves: the label follows it; the line goes: the label keeps what it said
  p.change('move', (s) => { s.alignments[0].pis[0].y = -5; s.alignments[0].pis[1].y = -5; });
  ok(M.labelLines(soe, env)[1] === '7.30 RT', 'the alignment moved 5: the offset is worked out again (7.30 RT)');
  p.change('drop', (s) => { s.alignments = []; });
  ok(M.labelLines(soe, env)[0] === 'STA 1+23.45' && M.labelLines(soe, env)[1] === '12.30 RT', 'the alignment deleted: the label keeps its station and offset as placed');
  p.undo(); p.undo();
  // scene items
  const mm = 1 / 40 * 25.4;
  const items = M.labelItems(p.state.labels, env, mm);
  const texts = items.filter((i) => i.kind === 'text');
  ok(texts.length === 3 + 2 + 1 && items.every((i) => i.layer === 'C-ANNO-LABL'), 'six text lines on layer C-ANNO-LABL');
  ok(texts.every((x) => x.mm === 2), '2 mm on paper at any scale');
  const slT = texts.find((x) => x.text.startsWith('2.50%'));
  ok(slT && Math.abs(slT.rot) < 1e-12 && slT.align === 'center' && Math.abs(slT.x - 20) < 1e-9, 'the slope text sits at the middle, along the line');
  const arrow = items.filter((i) => i.kind === 'poly' && i.pts.length === 3);
  ok(arrow.length === 1 && arrow[0].pts[1].x > 20, 'one arrow head, pointing downhill (east: 100 → 99)');
  // file round trip
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  ok(Array.isArray(j.labels) && j.labels.length === 3, 'the labels are in the project file');
  const back = PJ.Project.fromJSON(j).project;
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([q], [r]) => (q < r ? -1 : 1))) : x));
  ok(canon(back.state.labels) === canon(p.state.labels), 'and read back the same');
  const bad = PJ.Project.fromJSON({ ...j, labels: [{ kind: 'nope', x: 1, y: 1 }, { kind: 'point', x: 'a', y: 1 }, { kind: 'slope', x: 1, y: 1, x2: 1, y2: 1 }, { kind: 'point', x: 1, y: 2, dec: 99, mm: -3, show: { n: false } }] }).project;
  ok(bad.state.labels.length === 1 && bad.state.labels[0].dec === 2 && bad.state.labels[0].mm === 2 && bad.state.labels[0].show.n === false && bad.state.labels[0].show.e === true, 'untrusted labels: bad kinds, coordinates and zero-length slopes dropped; decimals and size clamped');
  const none = PJ.Project.fromJSON({ ...j, labels: undefined }).project;
  ok(none.state.labels === undefined && !('labels' in none.toJSON()), 'a file without labels is written without the key (older builds open it unchanged)');
  // undo
  const n0 = p.state.labels.length;
  p.change('add', (s) => { s.labels.push({ id: p.nextId('lb'), kind: 'point', x: 1, y: 1, show: { n: true, e: true, z: true }, dec: 2, mm: 2 }); });
  ok(p.state.labels.length === n0 + 1, 'add one label'); p.undo(); ok(p.state.labels.length === n0, 'one undo step takes it back');
  // DXF
  const { text: dx } = DXF.writeDxf({ units: 'ft', layers: [{ name: 'C-ANNO-LABL', color: 7 }], entities: SC.toDxfEntities({ layers: SC.LAYERS, items }, mm) });
  ok(dx.includes('C-ANNO-LABL') && dx.includes('STA 1+23.45') && dx.includes('2.50% (40.0:1)'), 'the labels reach the R12 DXF on their layer');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
