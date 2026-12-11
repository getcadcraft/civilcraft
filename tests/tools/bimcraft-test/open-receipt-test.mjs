#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * open-receipt-test.mjs — 0.14 MW.123: the opening receipt (open-receipt.js). Node, cc-ifc.
 *   node tools/bimcraft-test/open-receipt-test.mjs        (also: node bin/test-bimcraft.mjs --open-receipt)
 * Group sums on the public samples against the files' own text, the fixture's loose opening and door, a model drawn with BimCraft
 * (saved and reopened), and an empty model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const SAMPLES = path.join(ROOT, '..', 'testfiles/samples');
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const I = await import(pathToFileURL(path.join(APP, 'i18n.js')).href);
I.init({ strings: en });
const t = I.t;
const imp = (f) => import(path.join(APP, f));
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const R = await imp('open-receipt.js');
const { fixtureIfc } = await import('./ifc-fixture.mjs');

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };
async function openBytes(bytes) {
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const model = await quiet((b) => eng.load(b))(bytes);
  return { eng, model, api: eng.api, mid: model.modelID };
}
const count = (text, ...cls) => cls.reduce((s, c) => s + (text.match(new RegExp('=\\s*' + c + '\\(', 'g')) || []).length, 0);
const len = (o) => Object.values(o).reduce((s, a) => s + a.length, 0);
function sums(r, text, name) {
  const walls = count(text, 'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE'), openings = count(text, 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE');
  const doors = count(text, 'IFCDOOR', 'IFCDOORSTANDARDCASE'), windows = count(text, 'IFCWINDOW', 'IFCWINDOWSTANDARDCASE');
  ok(r.walls.total === walls && len(r.walls.groups) === walls, name + ': wall groups add up to the file\'s ' + walls, [r.walls.total, len(r.walls.groups)]);
  ok(new Set(Object.values(r.walls.groups).flat()).size === walls, name + ': every wall is in exactly one group');
  ok(r.openings.total === openings && len(r.openings.groups) === openings, name + ': opening groups add up to the file\'s ' + openings, [r.openings.total, len(r.openings.groups)]);
  ok(r.doors.total === doors && len(r.doors.groups) === doors && r.windows.total === windows && len(r.windows.groups) === windows, name + ': doors ' + doors + ' and windows ' + windows + ' add up');
  ok(r.items.length === walls + openings + doors + windows && r.items.every((x) => x.group && x.kind), name + ': one item per element, each with a kind and a group');
  const csv = R.receiptCsv(r, t);
  ok(csv.trim().split('\r\n').length >= r.items.length + 1 && csv.startsWith('Id,GlobalId,Name,Kind,Group'), name + ': CSV has a heading and a line per element');
  const text2 = R.receiptText(r, t, { file: name });
  ok(text2.includes('Walls: ' + walls) && text2.includes('Openings: ' + openings) && !/rcpt\./.test(text2 + csv), name + ': the text has the totals and no bare key');
  console.log('     walls ' + JSON.stringify(Object.fromEntries(Object.entries(r.walls.groups).map(([k, a]) => [k, a.length]))) + ' why ' + JSON.stringify(Object.fromEntries(Object.entries(r.walls.why).map(([k, a]) => [k, a.length])))
    + ' layered ' + r.walls.layered.length + ' curved ' + r.walls.curved.length);
  console.log('     openings ' + JSON.stringify(Object.fromEntries(Object.entries(r.openings.groups).map(([k, a]) => [k, a.length]))) + ' doors ' + JSON.stringify([r.doors.groups.inOpening.length, r.doors.groups.unhosted.length])
    + ' windows ' + JSON.stringify([r.windows.groups.inOpening.length, r.windows.groups.unhosted.length]) + ' foreign ' + r.foreign);
}

for (const name of ['Ifc2x3_Duplex_Architecture.ifc', 'Ifc4_SampleHouse.ifc', 'AC20-FZK-Haus.ifc']) {
  const file = path.join(SAMPLES, name);
  if (!fs.existsSync(file)) { console.log('  skip: ' + file + ' is not here'); continue; }
  console.log('== ' + name);
  const { api, mid, model } = await openBytes(new Uint8Array(fs.readFileSync(file)));
  const t0 = performance.now(), r = R.receipt(api, mid, model);
  console.log('     (' + (performance.now() - t0).toFixed(0) + ' ms)');
  sums(r, fs.readFileSync(file, 'utf8'), name);
  ok(r.foreign === true && r.walls.groups.editable.length === 0, name + ': from another program; no wall of it is read by the drawing tools');
  ok(r.walls.why.stated.every((id) => r.walls.groups.shape.includes(id) && r.walls.layered.includes(id) && !r.walls.why.noAxis.includes(id)), name + ': "states a centre line and thickness" walls have both');
  ok(r.openings.show.filled.every((id) => r.doors.ids.includes(id) || r.windows.ids.includes(id)) && r.openings.show.empty.every((id) => r.walls.ids.includes(id)), name + ': what stands for the openings: fillers, hosts');
}

console.log('== fixture: a box of walls, and an opening that cuts nothing, a door in no opening');
{
  const text = fixtureIfc({ loose: true });
  const { api, mid, model } = await openBytes(new TextEncoder().encode(text));
  const r = R.receipt(api, mid, model);
  sums(r, text, 'fixture');
  ok(r.openings.total === 2 && r.openings.groups.filled.length === 1 && r.openings.groups.orphan.length === 1, 'openings: 1 filled, 1 belongs to no wall', r.openings.groups);
  ok(r.doors.total === 2 && r.doors.groups.unhosted.length === 1 && r.doors.groups.inOpening.length === 1, 'doors: 1 in no opening, 1 in an opening', r.doors.groups);
  ok(r.items.find((x) => x.id === r.doors.groups.unhosted[0])?.name === 'D-900', 'the door in no opening is D-900');
  ok(r.openings.show.orphan.length === 0 && r.openings.show.filled.length === 1, 'nothing to select for the loose opening');
  ok(r.walls.groups.shape.length === 6 && r.walls.why.noAxis.length === 6 && r.walls.why.noLayers.length === 6 && r.walls.why.stated.length === 0, 'the fixture walls: fixed shape, no centre line, no layer thickness', r.walls.why);
}

console.log('== a wall with no shape; an arc segment in an indexed centre line');
{
  // W-102's representation taken away; W-101 given an Axis that is an indexed curve with one arc in it
  let text = fixtureIfc().replace(/(=IFCWALL\([^\n]*'W-102'[^\n]*,#\d+),#\d+,('W-102')/, '$1,$,$2');
  const m = text.match(/=IFCWALL\([^\n]*'W-101'[^\n]*,(#\d+),'W-101'/);
  const shape = text.match(new RegExp('^' + m[1] + '=IFCPRODUCTDEFINITIONSHAPE\\(\\$,\\$,\\((#\\d+)\\)\\);', 'm'));
  text = text.replace(shape[0], m[1] + '=IFCPRODUCTDEFINITIONSHAPE($,$,(' + shape[1] + ',#9003));')
    .replace(/ENDSEC;\nEND-ISO/, "#9001=IFCCARTESIANPOINTLIST2D(((0.,0.),(5000.,500.),(10000.,0.)));\n#9002=IFCINDEXEDPOLYCURVE(#9001,(IFCARCINDEX((1,2,3))),.F.);\n#9003=IFCSHAPEREPRESENTATION($,'Axis','Curve2D',(#9002));\nENDSEC;\nEND-ISO");
  const { api, mid, model } = await openBytes(new TextEncoder().encode(text));
  const r = R.receipt(api, mid, model), nameOf = (id) => r.items.find((x) => x.id === id)?.name;
  ok(r.walls.groups.noShape.length === 1 && nameOf(r.walls.groups.noShape[0]) === 'W-102' && r.walls.groups.shape.length === 5, 'W-102 without a representation: no shape', r.walls.groups);
  ok(r.walls.curved.length === 1 && nameOf(r.walls.curved[0]) === 'W-101' && !r.walls.why.noAxis.includes(r.walls.curved[0]), 'W-101 with an arc in its centre line: curved', r.walls.curved);
}

console.log('== a model drawn with BimCraft');
{
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MW = await imp('model-walls.js'), M = await imp('model-modify.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js');
  const blank = N.newBuilding({ name: 'Receipt', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'r.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const a = await openBytes(new TextEncoder().encode(blank));
  const empty = R.receipt(a.api, a.mid, a.model);
  ok(empty.walls.total === 0 && empty.openings.total === 0 && empty.items.length === 0 && empty.foreign === false, 'an empty model: all zero, not foreign', empty.walls);
  ok(R.receiptText(empty, t).includes('Walls: 0') && R.receiptCsv(empty, t).trim().split('\r\n').length === 1, 'an empty model: text and CSV still write');
  const ed = new IfcEditor(WebIFC, a.eng);
  let snap = OPS.snapshotModel(ed);
  ed.modelChange(OPS.drawWalls({ storey: snap.levels[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }));
  snap = OPS.snapshotModel(ed);
  ed.modelChange(OPS.placeOpening({ wall: snap.walls[0].guid, typeKey: 'door-single', offset: 2500, width: 900, height: 2100, sill: 0, face: 'left' }), { label: 'Door', verb: 'Placed' });
  const b = await openBytes(ed.save());
  const r = R.receipt(b.api, b.mid, b.model);
  ok(r.walls.total === 1 && r.walls.groups.editable.length === 1, 'saved and reopened: 1 wall, editable', r.walls.groups);
  ok(r.openings.total === 1 && r.openings.groups.filled.length === 1 && r.doors.groups.inOpening.length === 1, '1 opening filled by its door', r.openings.groups);
  ok(r.foreign === false, 'not foreign: no receipt by itself');
  ed.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(ed).levels[0].guid, segs: [{ a: [0, 4000], b: [4000, 4000], bulge: 0.4 }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }));
  const c = await openBytes(ed.save());
  const r2 = R.receipt(c.api, c.mid, c.model);
  ok(r2.walls.curved.length === 1, 'a curved wall is counted as curved', r2.walls.curved);

  console.log('== what the receipt says a fixed-shape wall allows');
  const f = await openBytes(new TextEncoder().encode(fixtureIfc()));
  const fr = R.receipt(f.api, f.mid, f.model), wf = new ModelWriter(WebIFC, f.api, f.mid);
  ok(M.movables(wf).filter((x) => x.kind === 'wall').length === 0, 'the Move tool does not take walls from another program');
  const fed = new IfcEditor(WebIFC, f.eng), gone = fed.removeElements([fr.walls.groups.shape[1]], { label: 'wall' });
  ok(gone.removed.includes(fr.walls.groups.shape[1]), 'but they can be deleted', gone);
}

console.log('== hostile names in the CSV');
{
  const csv = R.receiptCsv({ items: [{ id: 1, guid: 'g', name: '=HYPERLINK("x"),y', kind: 'wall', group: 'shape' }] }, t);
  ok(csv.split('\r\n')[1] === '#1,g,"\'=HYPERLINK(""x""),y",Wall,Fixed shape', 'a name that looks like a formula is written as text, quoted', csv);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
