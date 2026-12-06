#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-construction-1203b.mjs — FX.800 (s-2457): construction feature lines + plan view attributes. DOM-free.
 *   node bin/test-civilcraft-construction-1203b.mjs [--build dev]
 * Worked by hand on flat ground z = 100 (a grid every 10 ft, x 0..200, y 0..160):
 *   - a closed design line 40 x 40 at z 102: proposed area 1,600 sq ft, fill 1,600 x 2 = 3,200 cu ft; made a construction element it
 *     grades NOTHING (no proposed surface, no fill); switched off again it is back to 1,600 / 3,200 (its earlier use restored);
 *   - a construction line beside a pad changes none of the pad's figures (fill identical to the pad alone);
 *   - a closed construction line 10 x 10 used as a clip cuts a pad exactly like an ordinary line: 200 cu ft less (10 x 10 x 2);
 *   - a terrain of one ordinary line (40 x 40 ring at z 102: 1,600 sq ft) and one construction line: only the ordinary one is a
 *     breakline; a construction ring as the terrain boundary still gives 1,600 sq ft; a filter picks the ordinary line only;
 *   - a road with a width target on a construction line (y = -20): the right edge of pavement goes to y = -20 from station 100 to 300
 *     (9 of 17 sections), the same with construction hidden and the same as with an ordinary line.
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
const FL = await imp('featureline.js');
const TN = await imp('terrains.js');
const TF = await imp('terrain-filters.js');
const SC = await imp('scene.js');
const TU = await imp('targets-ui.js');
const CO = await imp('corridor.js');
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  return p;
}
const sqp = (x0, y0, x1, y1, z) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z }));
const line = (id, name, pts, extra = {}) => ({ id, name, pts, closed: true, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
const edit = (p, id, fn) => p.change('edit', (s) => { const i = s.features.findIndex((f) => f.id === id); s.features[i] = { ...fn(s.features[i]), id }; });

section('The line: the switch, its file form, untrusted data');
{
  const f = FL.cleanFeature({ id: 'f1', name: 'Ditch', pts: [{ x: 0, y: 0, z: 1 }, { x: 5, y: 0, z: 1 }], use: 'design' });
  const c = FL.withConstruction(f, true);
  ok(FL.isConstruction(c) && c.construction === true && c.use === 'off' && c.was === 'design', 'on: use becomes off (an older build draws it and grades nothing), earlier use kept in `was`', c);
  const b = FL.withConstruction(c, false);
  ok(!('construction' in b) && !('was' in b) && b.use === 'design', 'off again: the earlier use (design) is back, no leftover keys', b);
  ok(FL.withConstruction(c, true) === c && FL.withConstruction(f, false) === f, 'switching to the state it is in changes nothing');
  const j = FL.cleanFeature(JSON.parse(JSON.stringify(c)));
  ok(j.construction === true && j.use === 'off' && j.was === 'design', 'cleanFeature keeps it through a file');
  const bad = FL.cleanFeature({ name: 'x', pts: f.pts, use: 'eg', construction: 'yes', was: 'rm -rf' });
  ok(!('construction' in bad) && !('was' in bad) && bad.use === 'eg', 'a hostile value (string true, odd was) is dropped', bad);
  const bad2 = FL.cleanFeature({ name: 'x', pts: f.pts, construction: true, was: 'bogus', use: 'eg' });
  ok(bad2.construction === true && bad2.use === 'off' && !('was' in bad2), 'construction forces use off; an unknown was is dropped', bad2);
  // DXF/DWG extended data round trip (when someone chooses to include construction elements in an export)
  const cad = FL.cadPolyline(c), back = FL.featureFromCad(cad.pts, cad.closed, cad.xdata, 'ft');
  ok(back && back.construction === true && back.use === 'off', 'the extended data carries it back from a DXF', back);
  const plain = FL.cadPolyline(f), pb = FL.featureFromCad(plain.pts, plain.closed, plain.xdata, 'ft');
  ok(pb && !pb.construction && pb.use === 'design', 'an ordinary line still reads back as before');
}

section('Grades nothing: a design line as construction');
{
  const p = site();
  p.change('f', (s) => s.features.push(line('f1', 'Edge', sqp(40, 40, 80, 80, 102), { use: 'design' })));
  const z = (x, y) => p.graded().surface?.elevationAt(x, y);
  ok(near(z(60, 60), 102, 1e-6), 'as a design line: 102 inside');
  const v0 = p.volumes(0.5);
  ok(near(v0.fill, 3200, 25), 'fill 1,600 x 2 = 3,200 cu ft: ' + v0.fill);
  const n = p.undoStack.length;
  edit(p, 'f1', (f) => FL.withConstruction(f, true));
  ok(p.undoStack.length === n + 1, 'the switch is one undo step');
  ok(!p.graded().surface, 'as a construction element: no proposed surface at all');
  ok(p.volumes(0.5) === null, 'no volumes at all (nothing is graded)');
  edit(p, 'f1', (f) => FL.withConstruction(f, false));
  ok(near(z(60, 60), 102, 1e-6) && near(p.volumes(0.5).fill, v0.fill, 1e-6), 'switched off: back to 102 and the same fill (use restored)');
  p.undo(); ok(FL.isConstruction(p.state.features[0]) && !p.graded().surface, 'undo brings the construction element back');
}

section('A construction line beside a pad changes nothing of the pad');
{
  const a = site(), b = site();
  const pad = { id: 'p1', name: 'A', pts: sqp(40, 40, 80, 80).map(({ x, y }) => ({ x, y })), z: 102, cut: 2, fill: 2 };
  a.change('t', (s) => s.pads.push(pad));
  b.change('t', (s) => { s.pads.push(pad); s.features.push(line('f1', 'Control', [{ x: 100, y: 40, z: 105 }, { x: 150, y: 90, z: 110 }], { closed: false, construction: true })); });
  const va = a.volumes(0.5), vb = b.volumes(0.5);
  ok(near(va.fill, vb.fill, 1e-9) && near(va.cut, vb.cut, 1e-9), 'same fill and cut: ' + va.fill.toFixed(2) + ' / ' + vb.fill.toFixed(2));
  ok(near(a.graded().surface.elevationAt(120, 60), b.graded().surface.elevationAt(120, 60), 1e-9), 'the ground under the line is untouched (100)');
  ok(b.egBreaklines().length === 0, 'it is no breakline of the existing ground');
}

section('As a clip shape: cuts like an ordinary line');
{
  const run = (extra) => {
    const p = site();
    p.change('t', (s) => {
      s.pads.push({ id: 'p1', name: 'A', pts: sqp(40, 40, 80, 80).map(({ x, y }) => ({ x, y })), z: 102, cut: 2, fill: 2 });
      s.features.push(line('f1', 'Hole', sqp(50, 50, 60, 60, 100), extra));
      s.merge = { order: {}, clips: [{ id: 'cl1', name: 'C', shape: { kind: 'feature', id: 'f1' }, mode: 'out', targets: ['p1'] }] };
    });
    return p;
  };
  const plain = run({}), cons = run({ construction: true });
  const whole = site(); whole.change('t', (s) => s.pads.push({ id: 'p1', name: 'A', pts: sqp(40, 40, 80, 80).map(({ x, y }) => ({ x, y })), z: 102, cut: 2, fill: 2 }));
  const vp = plain.volumes(0.5).fill, vc = cons.volumes(0.5).fill, vw = whole.volumes(0.5).fill;
  ok(near(vp, vc, 1e-9), 'identical fill as an ordinary clip line: ' + vc.toFixed(2));
  ok(near(vw - vc, 200, 1.5), 'the hole takes 10 x 10 x 2 = 200 cu ft off: ' + (vw - vc).toFixed(2));
  ok(near(cons.graded().surface.elevationAt(55, 55), 100, 1e-9) && near(cons.graded().surface.elevationAt(45, 45), 102, 1e-9), 'ground 100 in the hole, 102 beside it');
  ok(!cons.graded().items.some((i) => i.id === 'f1'), 'the construction line is no grading item of its own');
}

section('Terrains and filters');
{
  const p = site();
  p.change('t', (s) => { s.features.push(line('f1', 'Ordinary', sqp(40, 40, 80, 80, 102), { tag: 'Pond' })); s.features.push(line('f2', 'Control', sqp(100, 40, 140, 80, 105), { tag: 'Pond', construction: true })); });
  const tn = { id: 'tn1', name: 'T', on: true, features: ['f1', 'f2'], points: [], boundary: null, holes: [] };
  const d = TN.terrainData(tn, p.state.features, [], 'ft');
  ok(d.breaklines.length === 1 && d.breaklines[0].feature === 'f1', 'a terrain takes the ordinary line only as a breakline', d.breaklines.map((b) => b.feature));
  ok(d.missing.features === 0, 'a construction line is not counted missing');
  const tb = { ...tn, features: [], boundary: 'f2' };
  const B = TN.buildTerrain(tb, p.state.features, [], 'ft');
  ok(B.outer && B.outer.length === 4, 'a construction ring still works as the terrain boundary (outline kept)', B.outer?.length);
  const ids = TF.matchingIds({ tag: 'Pond' }, p.state.features);
  ok(ids.length === 1 && ids[0] === 'f1', 'a filter on the tag picks the ordinary line only', ids);
  ok(TF.matchLine({ tag: 'Pond' }, p.state.features[1], new Map()) === false, 'matchLine says no to a construction line');
}

section('A template target on a construction line, shown or hidden');
{
  const road = (cons) => {
    const p = new Project(), pts = []; let n = 1;
    for (let x = -100; x <= 500; x += 50) for (let y = -150; y <= 150; y += 50) pts.push({ n: String(n++), x, y, z: 100, d: 'GND' });
    p.setPoints(pts, 'flat');
    p.change('r', (s) => {
      s.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 400, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 400, z: 100, L: 0 }], corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 25 } });
      s.features = [line('f1', 'Widening', [{ x: 100, y: -20, z: 99 }, { x: 300, y: -20, z: 99 }], { closed: false, ...(cons ? { construction: true } : {}) })];
      s.alignments[0].corridor.targets = CO.cleanTargets([{ side: 'R', what: 'width', part: 'eop', from: { kind: 'feature', id: 'f1' } }]);
    });
    return p;
  };
  const edgeY = (p) => p.graded().items.find((x) => x.kind === 'corridor').sections.filter((s) => s.sta >= 100 && s.sta <= 300).map((s) => s.R[1].y);
  const pc = road(true), po = road(false);
  const it = pc.graded().items.find((x) => x.kind === 'corridor');
  ok(edgeY(pc).length === 9 && edgeY(pc).every((y) => near(y, -20, 1e-9)), 'the right edge of pavement is on the construction line (y = -20) at 9 sections', edgeY(pc));
  ok(it.targets[0].found === 9 && it.targets[0].of === 17, 'reached at 9 of 17 sections', it.targets);
  ok(JSON.stringify(edgeY(pc)) === JSON.stringify(edgeY(po)), 'the same as with an ordinary line');
  pc.setDisplay('construction', false);   // hiding is a view setting only
  ok(edgeY(pc).every((y) => near(y, -20, 1e-9)), 'hidden (Show > Construction elements off): it still drives the target');
  const src = TU.targetSources(pc, pc.state.alignments[0]);
  ok(src.length === 1 && /construction/i.test(src[0].label), 'the target list names it a construction element', src[0]?.label);
}

section('Plan view attributes: construction, text, dimensions');
{
  const sc = () => ({ layers: SC.LAYERS, items: [
    { layer: 'C-GRAD-FEAT', kind: 'poly', pts: [] }, { layer: 'C-GRAD-CONS', kind: 'poly', pts: [], dashed: true },
    { layer: 'C-GRAD-PADS', kind: 'text', text: 'pad' }, { layer: 'C-ANNO-LABL', kind: 'text', text: '5.00' }, { layer: 'C-ANNO-LABL', kind: 'poly', pts: [] },
    { layer: 'C-TOPO-MAJR', kind: 'poly', pts: [] }] });
  ok(SC.LAYERS.some((l) => l.name === 'C-GRAD-CONS' && l.aci === 200), 'the layer exists (own colour)');
  ok(SC.applyViewAttributes(sc(), {}).items.length === 6, 'all on: nothing removed');
  const a = SC.applyViewAttributes(sc(), { construction: false });
  ok(a.items.length === 5 && !a.items.some((i) => i.layer === 'C-GRAD-CONS'), 'construction off: only its items go');
  const b = SC.applyViewAttributes(sc(), { text: false });
  ok(b.items.length === 5 && !b.items.some((i) => i.kind === 'text' && i.layer === 'C-GRAD-PADS') && b.items.some((i) => i.layer === 'C-ANNO-LABL' && i.kind === 'text'), 'text off: names and labels go, the dimension labels stay');
  const c = SC.applyViewAttributes(sc(), { dimensions: false });
  ok(c.items.length === 4 && !c.items.some((i) => i.layer === 'C-ANNO-LABL'), 'dimensions off: both items of the dimension layer go');
  const all = SC.applyViewAttributes(sc(), { construction: false, text: false, dimensions: false });
  ok(all.items.length === 2, 'all three off: the lines of the drawing stay');
}

section('View attributes are saved with the project; old files open the same');
{
  const p = site();
  ok(p.state.display.construction !== false && p.state.display.textLabels !== false && p.state.display.dimensions !== false && !('construction' in p.state.display), 'defaults: all shown, no key written (files stay byte-identical)');
  const n = p.undoStack.length;
  p.setDisplay('construction', false); p.setDisplay('textLabels', false); p.setDisplay('dimensions', false);
  ok(p.undoStack.length === n, 'view settings are not undo steps');
  const j = JSON.parse(JSON.stringify(p.toJSON())), q = Project.fromJSON(j).project;
  ok(q.state.display.construction === false && q.state.display.textLabels === false && q.state.display.dimensions === false, 'saved and reopened: all three off');
  const old = JSON.parse(JSON.stringify(site().toJSON())); 
  const o = Project.fromJSON(old).project;
  ok(o.state.display.construction !== false && o.state.display.textLabels !== false && o.state.display.dimensions !== false, 'an older file without the keys opens with everything shown');
  const hostile = JSON.parse(JSON.stringify(site().toJSON())); hostile.display.construction = 'no'; hostile.display.dimensions = 0;
  const h = Project.fromJSON(hostile).project;
  ok(h.state.display.construction !== false && h.state.display.dimensions !== false, 'a hostile value (not a true/false) is ignored');
}

section('The project file keeps construction lines and alignments; an older build sees "drawn only"');
{
  const p = site();
  p.change('t', (s) => { s.features.push(FL.withConstruction(line('f1', 'Ctl', [{ x: 0, y: 0, z: 1 }, { x: 50, y: 0, z: 1 }], { closed: false, use: 'design' }), true)); s.alignments.push({ id: 'a1', name: 'Ditch CL', start: 0, pis: [{ x: 0, y: 20, r: 0 }, { x: 100, y: 20, r: 0 }], pvis: [], corridor: null, construction: true }); });
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  ok(j.features[0].use === 'off' && j.features[0].construction === true, 'the file writes use off beside the new key (an older build ignores the key)', j.features[0]);
  const q = Project.fromJSON(j).project;
  ok(q.state.features[0].construction === true && q.state.features[0].was === 'design', 'reopen keeps construction and what it was');
  ok(q.state.alignments[0].construction === true, 'an alignment marked construction survives Save and reopen');
  j.alignments[0].construction = 'x';
  ok(!('construction' in Project.fromJSON(j).project.state.alignments[0]), 'untrusted alignment flag dropped');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
