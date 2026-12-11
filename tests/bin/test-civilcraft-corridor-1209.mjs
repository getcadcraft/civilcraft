#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-corridor-1209.mjs — s-2564 (2026-12-09): station boxes (10+00 or 1000, Pick), no end condition on a corridor side, rebuild, and the
 * corridor rows after a station change. DOM-free.
 *   node bin/test-civilcraft-corridor-1209.mjs [--build dev]
 * Worked by hand: flat ground z = 100, straight alignment 0..1000 at z = 103, lane 12 ft at 2 %, shoulder 4 ft at 4 %.
 *   edge of lane 102.76, edge of shoulder 102.60 at 16 ft out. With no end condition the section stops there:
 *   half section (3 + 2.76)/2 x 12 + (2.76 + 2.60)/2 x 4 = 34.56 + 10.72 = 45.28 sq ft; both sides 90.56 sq ft; x 1,000 ft = 90,560 cu ft (±1.5 %).
 *   With the daylight (fill 3:1, 2.60 high -> 7.8 ft more): 110,840 cu ft as in the corridors-1203 test.
 *   Metric: station 1+234.567 = 1234.567 m; feet: 10+00 = 1000, 12+34.5 = 1234.5, -0+50 = -50.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const CO = await imp('corridor-objects.js');
const SB = await imp('station-box.js');
const RS = await imp('restation.js');
const TP = await imp('templates.js');
const { buildAlignment } = await imp('alignment.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

const ground = () => { const p = new Project(), pts = []; let n = 1; for (let x = -100; x <= 1100; x += 25) for (let y = -100; y <= 100; y += 25) pts.push({ n: String(n++), x, y, z: 100, d: 'G' }); p.setPoints(pts, 'ground'); return p; };
const al = (id, name, y, z, corridor) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor });
const asm = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
const roundTrip = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const fillOf = (p) => p.volumes(1).fill;
const itemOf = (p) => p.graded().items.find((x) => x.id === 'a1');
const rel = (a, b) => Math.abs(a - b) / b;

section('Stations: 10+00 and 1000 read the same');
{
  const R = SB.readStation;
  ok(R('10+00', 'ft') === 1000 && R('1000', 'ft') === 1000, '10+00 = 1000 (ft)');
  ok(near(R('12+34.5', 'ft'), 1234.5) && near(R(' 12+34.50 ', 'ft'), 1234.5), '12+34.5 = 1234.5, spaces ignored');
  ok(R('-0+50', 'ft') === -50 && R('0+00', 'ft') === 0 && R('0', 'ft') === 0, 'negative and zero stations');
  ok(near(R('1+234.567', 'm'), 1234.567) && near(R('1234.567', 'm'), 1234.567), 'metres: 1+234.567 = 1234.567');
  ok(R('', 'ft') === null && R('   ', 'ft') === null, 'an empty box = no station (null: the alignment start or end)');
  ok(R('abc', 'ft') === undefined && R('10+', 'ft') === undefined && R('1e', 'ft') === undefined && R('10++00', 'ft') === undefined, 'not stations are refused (undefined)');
  const a = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], start: 500 });
  ok(near(SB.stationAtPoint(a, { x: 300, y: 25 }).sta, 800), 'Pick: a place 300 ft along an alignment that starts at 5+00 reads 8+00', SB.stationAtPoint(a, { x: 300, y: 25 }));
  const out = SB.stationAtPoint(a, { x: 1400, y: 0 });
  ok(out && out.outside === true && near(out.sta, 1500), 'Pick past the end: the end station, marked outside', out);
  ok(SB.stationAtPoint(null, { x: 0, y: 0 }) === null && SB.stationAtPoint(a, { x: NaN, y: 0 }) === null, 'no alignment or a bad point gives nothing');
}

section('A corridor follows its stations (it rebuilds on every change)');
{
  const p = ground();
  p.change('a', (s) => { s.alignments.push(al('a1', 'Main', 0, 103, { ...asm })); });
  const full = fillOf(p), n0 = itemOf(p).sections.length;
  ok(rel(full, 110840) < 0.01 && n0 === 101, 'whole alignment: fill 110,840 cu ft, 101 sections', [full, n0]);
  let from = null;
  p.change('range', (s) => { CO.setCorridorRange(s, 'a1', SB.readStation('2+00', 'ft'), SB.readStation('600', 'ft')); });
  const it = itemOf(p);
  ok(near(it.from, 200) && near(it.to, 600) && it.sections.length === 41, 'From 2+00 To 600: sections 200 to 600 (41), no button needed', [it.from, it.to, it.sections.length]);
  ok(rel(fillOf(p), 110840 * 0.4) < 0.02, 'and the fill follows (40 % of the length)', fillOf(p));
  p.change('r2', (s) => { s.alignments[0].corridor.from = 300; });
  ok(near(itemOf(p).from, 300), 'a change of one station box moves the corridor at once');
  const noStamp = (x) => { const j = x.toJSON(); delete j.saved; return JSON.stringify(j); };
  const before = noStamp(p);
  const fills = fillOf(p); p.rebuildDerived();
  ok(near(fillOf(p), fills, 1e-6) && noStamp(p) === before, 'Rebuild gives the same corridor and changes nothing in the file');
  const steps = p.undoStack.length;
  p.rebuildDerived();
  ok(p.undoStack.length === steps, 'Rebuild is no undo step');
  void from;
}

section('No end condition: the simple assembly');
{
  const p = ground();
  p.change('a', (s) => { s.alignments.push(al('a1', 'Main', 0, 103, { ...asm })); });
  const steps = p.undoStack.length;
  p.change('noend', (s) => { s.alignments[0].corridor.noEnd = { L: true, R: true }; });
  ok(p.undoStack.length === steps + 1, 'one undo step');
  const v = fillOf(p), mid = itemOf(p).sections.find((x) => Math.abs(x.sta - 500) < 1e-6);
  ok(rel(v, 90560) < 0.015, 'both sides: 90,560 cu ft by hand (the pavement only), got ' + v.toFixed(0), v);
  const dlL = mid.L[3], shL = mid.L[2], dlR = mid.R[3];
  ok(near(Math.abs(shL.y), 16, 1e-6) && Math.abs(dlL.y - shL.y) < 0.02 && near(dlL.z, shL.z, 1e-9), 'the section ends at 16 ft out (the shoulder edge), no side slope', [shL, dlL]);
  ok(Math.abs(Math.abs(dlR.y) - 16) < 0.02 && near(dlR.z, 102.6, 1e-6), 'right side the same, at 102.60', dlR);
  p.change('left only', (s) => { s.alignments[0].corridor.noEnd = { L: true }; });
  const m2 = itemOf(p).sections.find((x) => Math.abs(x.sta - 500) < 1e-6);
  ok(Math.abs(Math.abs(m2.L[3].y) - 16) < 0.02 && Math.abs(Math.abs(m2.R[3].y) - 23.8) < 0.05, 'left only: the right side still reaches the ground at 23.8 ft', [m2.L[3].y, m2.R[3].y]);
  p.undo();
  ok(rel(fillOf(p), 90560) < 0.015, 'Undo returns the previous step');
  p.undo();
  ok(rel(fillOf(p), 110840) < 0.01, 'and Undo again returns the daylight');
}

section('No end condition: parts, templates, files');
{
  const p = ground();
  const parts = { L: [{ type: 'lane', w: 12, slope: 0.02 }, { type: 'shoulder', w: 4, slope: 0.04 }, { type: 'daylight', cut: 2, fill: 3 }], R: [{ type: 'lane', w: 12, slope: 0.02 }, { type: 'shoulder', w: 4, slope: 0.04 }, { type: 'daylight', cut: 2, fill: 3 }] };
  p.change('a', (s) => { s.alignments.push(al('a1', 'Main', 0, 103, { ...asm, parts })); });
  ok(rel(fillOf(p), 110840) < 0.01, 'a corridor from parts: the daylight as before');
  p.change('noend', (s) => { s.alignments[0].corridor.noEnd = { L: true, R: true }; });
  ok(rel(fillOf(p), 90560) < 0.015, 'parts: no end condition gives the pavement only', fillOf(p));
  const q = roundTrip(p);
  ok(canon(q.state.alignments[0].corridor.noEnd) === canon({ L: true, R: true }) && rel(fillOf(q), 90560) < 0.015, 'it survives save and reopen');
  const j = JSON.parse(JSON.stringify(p.toJSON())); j.alignments[0].corridor.noEnd = { L: 'yes', R: 1, X: true };
  ok(!('noEnd' in Project.fromJSON(j).project.state.alignments[0].corridor), 'untrusted values are dropped on load');
  j.alignments[0].corridor.noEnd = { L: true, R: false, X: true };
  ok(canon(Project.fromJSON(j).project.state.alignments[0].corridor.noEnd) === canon({ L: true }), 'only true on L or R is kept');
  const old = ground(); old.change('a', (s) => { s.alignments.push(al('a1', 'Main', 0, 103, { ...asm })); });
  ok(!JSON.stringify(old.toJSON()).includes('noEnd'), 'an old corridor writes no new key');

  // templates: lanes only, end condition none (daylight) versus no end condition
  const EX = TP.exampleTemplates('ft');
  const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
  const t = ground();
  const reg = (extra) => [{ from: 0, L: { uses: [{ tpl: 'tp1' }], ...extra }, R: { uses: [{ tpl: 'tp1' }], ...extra } }];
  t.change('road', (s) => { s.templates = [tpl('lanes', 'tp1'), tpl('daylight', 'tp3')]; s.seq = 20; s.alignments.push(al('a1', 'Main', 0, 103, { ...asm, regions: reg({ end: null }) })); });
  const withDay = fillOf(t), secDay = itemOf(t).sections.find((x) => Math.abs(x.sta - 500) < 1e-6);
  ok(Math.abs(Math.abs(secDay.L[3].y) - 12) > 1, 'templates, end condition none: the side slope runs to the ground (' + secDay.L[3].y.toFixed(2) + ' ft)');
  t.change('noend', (s) => { const r = s.alignments[0].corridor.regions[0]; r.L.noEnd = true; r.R.noEnd = true; });
  const secNo = itemOf(t).sections.find((x) => Math.abs(x.sta - 500) < 1e-6);
  ok(Math.abs(Math.abs(secNo.L[3].y) - 12) < 0.02 && Math.abs(Math.abs(secNo.R[3].y) - 12) < 0.02, 'templates, no end condition: the section ends at the lane edge, 12 ft', [secNo.L[3].y, secNo.R[3].y]);
  ok(rel(fillOf(t), 69120) < 0.015, 'and the fill is the 12 ft lanes only, 2 x 34.56 sq ft x 1,000 ft = 69,120 cu ft by hand (' + fillOf(t).toFixed(0) + '; with the side slope ' + withDay.toFixed(0) + ')');
  const t2 = roundTrip(t);
  ok(t2.state.alignments[0].corridor.regions[0].L.noEnd === true && t2.state.alignments[0].corridor.regions[0].R.noEnd === true, 'region noEnd survives save and reopen');
  const jt = JSON.parse(JSON.stringify(t.toJSON())); jt.alignments[0].corridor.regions[0].L.noEnd = 'x';
  ok(!('noEnd' in Project.fromJSON(jt).project.state.alignments[0].corridor.regions[0].L), 'an untrusted noEnd is dropped');
  const jt2 = JSON.parse(JSON.stringify(t.toJSON())); jt2.alignments[0].corridor.regions[0].L.end = { tpl: 'tp3' };
  ok(!('noEnd' in Project.fromJSON(jt2).project.state.alignments[0].corridor.regions[0].L), 'an end template and noEnd together: the template wins, noEnd is dropped');
}

section('A new start station moves the profile and the corridor with it');
{
  const p = ground();
  p.change('a', (s) => {
    s.alignments.push(al('a1', 'Main', 0, 103, { ...asm, from: 200, to: 800 }));
    s.offsetAlignments = [{ id: 'oa1', name: 'Off', parent: 'a1', hz: [{ sta: 100, off: 12 }, { sta: 900, off: 12 }], from: 100, to: 900, on: true }, { id: 'oa2', name: 'Other', parent: 'a9', hz: [{ sta: 50, off: 5 }] }];
  });
  const f0 = fillOf(p), steps = p.undoStack.length;
  p.change('start', (s) => { s.alignments[0].start = 500; RS.restation(s, 'a1', 500); });
  const a = p.state.alignments[0], it = itemOf(p);
  ok(p.undoStack.length === steps + 1, 'one undo step');
  ok(a.pvis[0].sta === 500 && a.pvis[1].sta === 1500, 'the profile vertices move 500', a.pvis);
  ok(a.corridor.from === 700 && a.corridor.to === 1300 && near(it.from, 700) && near(it.to, 1300), 'the corridor keeps its place: 7+00 to 13+00', [a.corridor.from, a.corridor.to, it.from, it.to]);
  ok(near(fillOf(p), f0, 1) && it.sections.length === 61, 'the same road: same fill (' + fillOf(p).toFixed(0) + ' vs ' + f0.toFixed(0) + '), 61 sections');
  const oa = p.state.offsetAlignments;
  ok(oa[0].hz[0].sta === 600 && oa[0].hz[1].sta === 1400 && oa[0].from === 600 && oa[0].to === 1400, 'an offset alignment that follows it moves too');
  ok(oa[1].hz[0].sta === 50, 'one that follows another alignment is left alone');
  p.undo();
  ok(p.state.alignments[0].start === 0 && p.state.alignments[0].pvis[1].sta === 1000 && p.state.alignments[0].corridor.from === 200 && p.state.offsetAlignments[0].hz[0].sta === 100, 'Undo puts all of it back');
  ok(near(fillOf(p), f0, 1), 'and the road with it');
  const o = { alignments: [{ id: 'x', pvis: [{ sta: 0, z: 1, L: 0 }, { sta: 10.1, z: 2, L: 0 }] }] };
  RS.restation(o, 'x', 0.2);
  ok(o.alignments[0].pvis[1].sta === 10.3, 'no float drift (10.1 + 0.2 = 10.3)', o.alignments[0].pvis[1].sta);
  ok(RS.restation(o, 'nope', 5) === 0 && RS.restation(o, 'x', 0) === 0 && RS.restation(o, 'x', NaN) === 0, 'nothing for an unknown alignment, a zero or a bad step');
  const t2 = { alignments: [{ id: 'x', pvis: [], corridor: { from: 5, regions: [{ from: 5 }], named: [{ key: 'w', rows: [{ sta0: 1, sta1: 2 }] }], pc: { rates: [{ key: 'k', rows: [{ sta: 3 }] }] } }, corridors: [{ id: 'cr1', to: 9 }] }] };
  ok(RS.restation(t2, 'x', 10) === 6 && t2.alignments[0].corridor.pc.rates[0].rows[0].sta === 13 && t2.alignments[0].corridors[0].to === 19 && t2.alignments[0].corridor.named[0].rows[0].sta1 === 12, 'regions, named values, super rows and the other corridors move too');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
