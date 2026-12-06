#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-landxml-join.mjs: GH.26 (civilcraft#10). A LandXML alignment whose second element starts away from where the first ends used to be
 * rebuilt as one continuous alignment, the start silently replaced. A line join consistent with its printed coordinate intervals can be adjusted with a note.
 * A conflict refuses that alignment and reports its source location. Valid siblings and files our own writer makes still read.
 * Coordinates in the file are northing, easting. Worked by hand in the comments.
 *   node bin/test-civilcraft-landxml-join.mjs [--build dev|x.y]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const LX = await mod('landxml.js'), AL = await mod('alignment.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' -> ' + JSON.stringify(x).slice(0, 300) : '')); } };

const file = (unit, als) => `<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-12-04" time="10:00:00">
  <Units>${unit === 'm' ? '<Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter"/>' : '<Imperial linearUnit="foot" areaUnit="squareFoot" volumeUnit="cubicFoot"/>'}</Units>
  <Alignments>${als}</Alignments></LandXML>`;
const line = (s, e) => `<Line><Start>${s}</Start><End>${e}</End></Line>`;
const al = (name, ...els) => `<Alignment name="${name}" length="200" staStart="0"><CoordGeom>${els.join('')}</CoordGeom></Alignment>`;
const run = (xml) => LX.readLandXml(xml);

// The issue's file: two tangents on the east axis, the second one's supplied start 0.20 north of where the first ends (E 100.00, N 0.20 against N 0.00).
const conflict = al('Join conflict', line('0.00 0.00', '0.00 100.00'), line('0.20 100.00', '0.00 200.00'));
const control = al('Join control', line('0.00 0.00', '0.00 100.00'), line('0.00 100.00', '0.00 200.00'));
let r = run(file('m', control));
ok(r.alignments.length === 1 && r.alignments[0].pis.length === 3, 'the connected control reads: one alignment, three PIs', r.alignments.length);
ok(!r.notes.some((n) => /Join control/.test(n)), 'the control has no note', r.notes);
r = run(file('m', conflict));
ok(r.alignments.length === 0, 'the 0.20 m gap refuses the alignment (none imported)', r.alignments.length);
const note = r.notes.find((n) => /Join conflict/.test(n));
ok(note, 'a note names the alignment', r.notes);
ok(note && /element 2/.test(note) && /0\.200 m/.test(note) && /100\.000, 0\.000/.test(note), 'the note says which element, how far (0.200 m) and where (east 100, north 0)', note);
// the other alignments of the file still come in
r = run(file('m', conflict + control));
ok(r.alignments.length === 1 && r.alignments[0].name === 'Join control', 'in a file of both, the control still imports and the conflict does not', r.alignments.map((a) => a.name));
// 0.00 and 0.004 share a possible position. The finer northing fits both intervals and the outer endpoints stay exact.
const roundedLines = [line('0.00 0.00', '0.00 100.00'), line('0.004 100.00', '0.00 200.00')];
for (const unit of ['m', 'ft']) {
  r = run(file(unit, al('Rounded ' + unit, ...roundedLines)));
  const pis = r.alignments[0]?.pis;
  ok(r.alignments.length === 1 && pis?.length === 3 && pis[0].x === 0 && pis[0].y === 0 && pis[1].x === 100 && pis[1].y === 0.004
    && pis[2].x === 200 && pis[2].y === 0, unit + ': the 0.004 gap fits both written cells with exact outer endpoints', r.notes);
  ok(r.notes.length === 1 && /was adjusted.*kept its supplied endpoints/.test(r.notes[0]), unit + ': an adjustment is reported', r.notes);
}
r = run(file('m', al('Adjusted join, bad length', ...roundedLines).replace('length="200"', 'length="200.250000"')));
ok(r.alignments.length === 0 && /skipped.*coordinate precision/.test(r.notes.join(' ')), 'a compatible rounded join cannot excuse a 250 mm total contradiction', r.notes);
r = run(file('m', al('Over', line('0.00 0.00', '0.00 100.00'), line('0.025 100.00', '0.00 200.00'))));
ok(r.alignments.length === 0 && r.notes.length === 1 && /0\.025 m/.test(r.notes[0]), '25 mm gap is refused and reported', r.notes);
// 0.00 and 0.05 ft have disjoint hundredth-foot intervals, even though the gap is smaller than 20 mm.
r = run(file('ft', al('Feet near', line('0.00 0.00', '0.00 100.00'), line('0.05 100.00', '0.00 200.00'))));
ok(r.alignments.length === 0 && /0\.050 ft/.test(r.notes.join(' ')), 'feet: a disjoint 0.05 ft join is refused and reported in feet', r.notes);
r = run(file('ft', al('Feet far', line('0.00 0.00', '0.00 100.00'), line('0.10 100.00', '0.00 200.00'))));
ok(r.alignments.length === 0 && /0\.100 ft/.test(r.notes.join(' ')), 'feet: 0.10 ft gap is refused and the note counts in feet', r.notes);
// a gap at a curve: line, arc, line (R 50 m, a quarter turn left from the east axis at N 0, centre (E 100, N 50)): the arc starts at E 100, N 0 and ends at E 150, N 50
const arc = (s, c, e) => `<Curve rot="ccw" radius="50" crvType="arc"><Start>${s}</Start><Center>${c}</Center><End>${e}</End><PI>0.00 150.00</PI></Curve>`;
const arcRun = [line('0.00 0.00', '0.00 100.00'), arc('0.00 100.00', '50.00 100.00', '50.00 150.00'), line('50.00 150.00', '150.00 150.00')];
const arcLength = (200 + 25 * Math.PI).toFixed(10);
r = run(file('m', al('Arc ok', ...arcRun).replace('length="200"', 'length="' + arcLength + '"')));
ok(r.alignments.length === 1 && r.alignments[0].pis.length === 3 && r.alignments[0].pis[1].r === 50, 'a line - arc - line that joins reads (R 50)', r.alignments[0]?.pis);
r = run(file('m', al('Arc wrong total', ...arcRun)));
ok(r.alignments.length === 0 && /Arc wrong total.*skipped.*coordinate precision/.test(r.notes.join(' ')), 'the former 200 m arc total conflicts with the supplied geometry', r.notes);
r = run(file('m', al('Arc gap', line('0.00 0.00', '0.00 100.00'), arc('0.30 100.00', '50.00 100.00', '50.00 150.00'), line('50.00 150.00', '150.00 150.00'))));
ok(r.alignments.length === 0 && /element 2/.test(r.notes.join(' ')) && /0\.300 m/.test(r.notes.join(' ')), 'a 0.30 m gap before the arc is refused (element 2)', r.notes);
r = run(file('m', al('Arc exit', line('0.00 0.00', '0.00 100.00'), arc('0.00 100.00', '50.00 100.00', '50.00 150.00'), line('50.50 150.00', '150.00 150.00'))));
ok(r.alignments.length === 0 && /element 3/.test(r.notes.join(' ')) && /0\.500 m/.test(r.notes.join(' ')), 'a 0.50 m gap after the arc is refused (element 3)', r.notes);

// files our own writer makes read back whole (tangents, a curve, a spiral) in metres and feet
for (const units of ['m', 'ft']) {
  const k = units === 'm' ? 1 : 3.280839895;
  const pisPlain = [{ x: 0, y: 0, r: 0 }, { x: 300 * k, y: 0, r: 80 * k }, { x: 300 * k, y: 250 * k, r: 0 }];
  const pisSpiral = [{ x: 0, y: 0, r: 0 }, { x: 400 * k, y: 0, r: 120 * k, ls1: 40 * k, ls2: 40 * k }, { x: 400 * k, y: 300 * k, r: 0 }];
  const als = [['Plain', pisPlain], ['Spiral', pisSpiral]].map(([name, pis]) => { const a = AL.buildAlignment({ pis, start: 0 }); return { name, alignment: a, ok: a.ok }; });
  ok(als.every((a) => a.ok), units + ': the test alignments build');
  const xml = LX.writeLandXml({ name: 'rt', units, points: [], surfaces: [], alignments: als.map((a) => ({ name: a.name, alignment: a.alignment })), date: new Date('2026-12-04T00:00:00Z') });
  const back = run(xml);
  ok(back.alignments.length === 2 && !back.notes.some((n) => /not imported/.test(n)), units + ': our own writer\'s file reads back, both alignments, no gap note', back.notes);
}
console.log(`test-civilcraft-landxml-join: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
