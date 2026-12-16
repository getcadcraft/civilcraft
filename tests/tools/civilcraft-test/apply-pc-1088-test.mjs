#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply-pc-1088-test.mjs — FX.1088: pads and corridors wait for Apply (pending copy on the object). DOM-free.
 *   node tools/civilcraft-test/apply-pc-1088-test.mjs
 * A pad's elevation / slopes / walls and a corridor's stations / widths / templates change the pending copy only: the graded surface is NOT rebuilt (same
 * object back from graded()), the plan keeps the applied values; Apply re-grades once in ONE undo step; discard drops; an edit made straight on the object
 * (its name, a corner moved on the plan) is carried into the pending copy; the file keeps the pending copy, and an 'auto' edit works at once as before.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), AD = await mod('apply-draft.js'), PC = await mod('apply-pc.js'), CO = await mod('corridor.js');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, x !== '' ? JSON.stringify(x).slice(0, 300) : ''); } };
const p = new PJ.Project();
const pts = []; let n = 1; for (let x = -40; x <= 240; x += 8) for (let y = -40; y <= 160; y += 8) pts.push({ n: String(n++), x, y, z: 100 + 0.02 * x });
p.setPoints(pts, 'x');
p.change('seed', (s) => {
  s.pads.push({ id: 'p1', name: 'Pad A', pts: [{ x: 120, y: 90 }, { x: 160, y: 90 }, { x: 160, y: 130 }, { x: 120, y: 130 }], z: 104, cut: 2, fill: 3 });
  s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 20, r: 0 }, { x: 200, y: 20, r: 0 }], pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 200, z: 103, L: 0 }], corridor: { on: true, ...CO.defaultAssembly('m'), step: 20, from: 0, to: 150 } });
  s.seq = 50;
});
const pad = () => p.state.pads[0], cor = () => p.state.alignments[0].corridor;
const g0 = p.graded(); 
ok(g0.items.some((i) => i.id === 'p1') && g0.items.some((i) => i.id === 'a1'), 'the pad and the corridor are graded', g0.items.map((i) => i.id));

// ---- a pad: elevation, slopes and walls wait
const dz = p.padsDeps();
PC.editPad(p, 'p1', 'z', (x) => { x.z = 106; });
PC.editPad(p, 'p1', 'cut', (x) => { x.cut = 4; });
PC.editPad(p, 'p1', 'sides', (x) => { x.sides = { edges: [{ wall: true }], wallT: 0.3, wallLimit: 1, maxSlope: null, u: 'm' }; });
ok(pad().pend?.z === 106 && pad().pend.cut === 4 && pad().z === 104 && pad().cut === 2 && !pad().sides, 'a pad change waits as its pending copy; the applied pad is unchanged', pad());
ok(p.padsDeps() === dz && p.graded() === g0, 'no re-grade while it waits (same dependency string, the same graded object)');
ok(AD.changedFields(pad()).sort().join() === 'cut,sides,z', 'the note names what is waiting', AD.changedFields(pad()));
ok(g0.items.find((i) => i.id === 'p1').rays[0].z0 === 104, 'the graded pad still has the applied elevation');
// an edit straight on the pad (name, a corner moved on the plan) is carried into the pending copy
p.change('name', (s) => { s.pads[0].name = 'Renamed'; });
p.change('corner', (s) => { s.pads[0].pts[2].x = 165; });
ok(pad().pend.name === 'Renamed' && pad().pend.pts[2].x === 165 && pad().pend.z === 106, 'a name or corner edited at once is kept in the pending copy', pad().pend);
ok(p.padsDeps() !== dz, 'a moved corner is not held back: the plan re-grades (geometry is applied at once)');
const g1 = p.graded();
const depth0 = p.undoDepth?.() ?? null;
PC.applyPad(p, 'p1', 'Apply pad changes');
ok(!pad().pend && pad().z === 106 && pad().cut === 4 && pad().sides?.edges?.[0]?.wall && pad().pts[2].x === 165 && pad().name === 'Renamed', 'Apply makes the pending copy the pad', pad());
const g2 = p.graded();
ok(g2 !== g1 && g2.items.find((i) => i.id === 'p1').rays[0].z0 === 106, 'Apply re-grades with the new elevation');
p.undo();
ok(pad().pend?.z === 106 && pad().z === 104 && p.graded().items.find((i) => i.id === 'p1').rays[0].z0 === 104, 'ONE undo step takes the Apply back (the changes wait again)', pad());
p.redo();
ok(!pad().pend && pad().z === 106, 'redo applies again');
// discard
PC.editPad(p, 'p1', 'z', (x) => { x.z = 110; });
ok(pad().pend?.z === 110, 'a new change waits');
PC.discardPad(p, 'p1', 'Discard');
ok(!pad().pend && pad().z === 106, 'Discard drops it');
// auto = at once
const ga = p.graded();
PC.editPad(p, 'p1', 'z', (x) => { x.z = 107; }, { auto: true });
ok(!pad().pend && pad().z === 107 && p.graded() !== ga, '"Apply each change at once": the pad is re-graded as before');
// editing back to the applied value leaves nothing waiting
PC.editPad(p, 'p1', 'z', (x) => { x.z = 108; });
PC.editPad(p, 'p1', 'z', (x) => { x.z = 107; });
ok(!pad().pend, 'a change typed back to the applied value is no change');
// a ramp: corner elevations rise with the pad on Apply
p.change('ramp', (s) => { for (const q of s.pads[0].pts) q.z = 107; });
PC.editPad(p, 'p1', 'z', (x) => { const d = 109 - x.z; x.z = 109; for (const q of x.pts) if (Number.isFinite(q.z)) q.z += d; });
p.change('corner2', (s) => { s.pads[0].pts[0].x = 118; });
ok(pad().pend.pts[0].x === 118 && pad().pend.pts[0].z === 109 && pad().pend.pts[1].z === 109, 'a corner moved while the rise waits keeps the waiting rise', pad().pend.pts);
PC.applyPad(p, 'p1', 'Apply');
ok(pad().z === 109 && pad().pts.every((q) => q.z === 109) && pad().pts[0].x === 118, 'Apply: corners and elevation together');

// ---- a corridor: stations, widths, templates wait
const dc = p.gradeDeps(), gc = p.graded();
PC.editCorridor(p, 'a1', 'range', (c) => { c.to = 120; });
PC.editCorridor(p, 'a1', 'lane', (c) => { c.lane = 5; });
PC.editCorridor(p, 'a1', 'regions', (c) => { c.step = 10; });
ok(cor().pend?.to === 120 && cor().pend.lane === 5 && cor().to === 150 && cor().lane === CO.defaultAssembly('m').lane, 'a corridor change waits as its pending copy', cor());
ok(p.gradeDeps() === dc && p.graded() === gc, 'no rebuild while it waits (same dependency string, the same graded object)');
ok(p.corridorEntries()[0].c.to === 150 && !p.corridorEntries()[0].c.pend, 'the model reads the applied corridor');
ok(AD.changedFields(cor()).sort().join() === 'lane,step,to', 'the note names what is waiting', AD.changedFields(cor()));
p.change('on', (s) => { s.alignments[0].corridor.name = 'Main'; });
ok(cor().pend.name === 'Main', 'a name typed at once is kept in the pending copy');
PC.applyCorridor(p, 'a1', 'Apply corridor changes');
ok(!cor().pend && cor().to === 120 && cor().lane === 5 && cor().step === 10, 'Apply: one rebuild with the new stations and widths', cor());
const gd = p.graded().items.find((i) => i.id === 'a1');
ok(gd && gd.to <= 120.01, 'the rebuilt corridor ends at the new station', gd?.to);
p.undo();
ok(cor().pend?.to === 120 && cor().to === 150 && p.graded().items.find((i) => i.id === 'a1').to > 140, 'ONE undo step takes the Apply back', [cor().to, p.graded().items.find((i) => i.id === 'a1').to]);
PC.discardCorridor(p, 'a1', 'Discard');
ok(!cor().pend && cor().to === 150, 'Discard drops it');
// more corridors on the alignment
p.change('more', (s) => { s.alignments[0].corridors = [{ id: 'cr60', name: 'Second', on: false, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 20, from: 150 }]; });
PC.editCorridor(p, 'cr60', 'range', (c) => { c.to = 190; });
const x2 = p.state.alignments[0].corridors[0];
ok(x2.pend?.to === 190 && x2.to === undefined, 'a corridor on its own station range waits too', x2);
// auto
const ga2 = p.graded();
PC.editCorridor(p, 'a1', 'lane', (c) => { c.lane = 4; }, { auto: true });
ok(!cor().pend && cor().lane === 4 && p.graded() !== ga2, '"Apply each change at once": the corridor is rebuilt as before');

// ---- the file keeps what is waiting
PC.editPad(p, 'p1', 'z', (x) => { x.z = 120; });
PC.editCorridor(p, 'a1', 'range', (c) => { c.to = 100; });
const j = JSON.parse(JSON.stringify(p.toJSON()));
ok(j.pads[0].pend?.z === 120 && j.alignments[0].corridor.pend?.to === 100 && j.alignments[0].corridors[0].pend?.to === 190, 'the file holds the pending copies in the objects', [j.pads[0].pend, j.alignments[0].corridor.pend]);
const q = PJ.Project.fromJSON(j).project;
ok(q.state.pads[0].pend?.z === 120 && q.state.pads[0].z === 109 && q.state.alignments[0].corridor.pend?.to === 100 && q.state.alignments[0].corridor.to === 150 && q.state.alignments[0].corridors[0].pend?.to === 190, 'reopened: still waiting, applied values unchanged');
PC.applyPad(q, 'p1', 'a'); PC.applyCorridor(q, ['a1', 'cr60'], 'b');
ok(q.state.pads[0].z === 120 && q.state.alignments[0].corridor.to === 100 && q.state.alignments[0].corridors[0].to === 190 && !q.state.alignments[0].corridors[0].pend, 'reopened file: Apply works');
const k = PJ.Project.fromJSON({ ...j, pads: [{ ...j.pads[0], pend: { name: 'x', pts: [{ x: 0, y: 0 }], z: 'no' } }] }).project;
ok(!k.state.pads[0].pend && k.state.pads[0].z === 109, 'a damaged pending copy is dropped, the pad is kept');
ok(PC.waitingPads(p.state).length === 1 && PC.waitingCorridors(p.state).length === 2, 'what waits can be counted');
console.log(`apply-pc-1088: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
