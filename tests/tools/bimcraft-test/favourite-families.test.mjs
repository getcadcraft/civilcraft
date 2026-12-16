/* SPDX-License-Identifier: Apache-2.0 */
// MW.750: favourite families: kept outside the project, offered first, copied in when used, saved to a file and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../../public_html/assets/apps/bimcraft/dev/ifc/api.js';
import { init } from '../../public_html/assets/apps/bimcraft/dev/i18n.js';
import { newBuilding, stackLevels } from '../../public_html/assets/apps/bimcraft/dev/new-model.js';
import { IfcEditor } from '../../public_html/assets/apps/bimcraft/dev/ifc-edit.js';
import { ModelWriter } from '../../public_html/assets/apps/bimcraft/dev/model-write.js';
import { readLevels } from '../../public_html/assets/apps/bimcraft/dev/model-levels.js';
import { drawWalls, placeOpening, op } from '../../public_html/assets/apps/bimcraft/dev/model-ops.js';
import { readWalls } from '../../public_html/assets/apps/bimcraft/dev/model-walls.js';
import { readOpenings } from '../../public_html/assets/apps/bimcraft/dev/model-openings.js';
import { readMaterials, saveMaterial } from '../../public_html/assets/apps/bimcraft/dev/project-materials.js';
import { newFamily, saveFamily, newSize, readFamilies, readFamilyElements, familyWriter } from '../../public_html/assets/apps/bimcraft/dev/family-ops.js';
import { familyFor } from '../../public_html/assets/apps/bimcraft/dev/family-model.js';
import * as F from '../../public_html/assets/apps/bimcraft/dev/favourite-families.js';

init({ strings: JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/lang/en.json', import.meta.url))) });
const suffix = (n, i) => n + ' (favorite' + (i > 1 ? ' ' + i : '') + ')';
async function model() {
  const api = new W.IfcAPI(); await api.Init({ manifold: false });
  const mid = api.OpenModel(new TextEncoder().encode(newBuilding({ name: 'Favourites', levels: stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc' })));
  const ed = new IfcEditor(W, { api, modelID: mid });
  const w = () => { const x = new ModelWriter(W, api, mid); familyWriter(x); return x; };
  return { ed, api, mid, w, change: (o) => ed.modelChange(o) };
}
const oak = { id: 'material-oak-1', name: 'Office oak', category: 'Wood', defaultThickness: 19.05, color: '#8a5a3b', fill: 'solid', fillColor: '#333333', notes: '' };
const level = (m) => readLevels(m.w())[0].guid;
const fams = (m) => readFamilies(m.w()).map((f) => f.name + ':' + f.sizes.map((z) => z.values.Width).join(','));

/** Project A: an edited starter table (wider, of its own material) with a second size. */
async function starredTable() {
  const a = await model();
  a.change(op((w) => { saveMaterial(w, oak); return []; }));
  const recipe = structuredClone(familyFor(a.w(), 'fam-table'));
  delete recipe.revision;
  recipe.params.find((p) => p.key === 'Width').value = 2222;
  recipe.solids[0].material = oak.id;
  a.change(saveFamily(recipe));
  a.change(newSize('fam-table', { name: 'Long', values: { Width: 3333 } }));
  return { a, rec: F.fromFamily(a.w(), 'fam-table') };
}

test('an edited starter is offered in a new project, placed with its sizes and material in one undo step, and stays there when unstarred', async () => {
  const { a, rec } = await starredTable();
  assert.equal(rec.materials.length, 1);
  assert.equal(F.resolve(a.w(), F.cleanRecord(rec), suffix).key, 'fam-table');
  const b = await model(), c = F.cleanRecord(rec);
  const o = F.offers(b.w(), [c], suffix);
  assert.equal(o[0].inProject, false);
  assert.equal(readFamilies(b.w()).length, 0, 'offering writes nothing');
  const values = c.family.sizes.find((z) => z.name === 'Long').values;
  b.change(F.placeOp(c, { storey: level(b), x: 1000, y: 1000, values }, suffix));
  assert.deepEqual(fams(b)[0].split(':')[1].split(',').sort(), c.family.sizes.map((z) => String(z.values.Width)).sort());
  const els = readFamilyElements(b.w());
  assert.equal(els.length, 1);
  assert.equal(els[0].family, 'fam-table');
  assert.equal(els[0].values.Width, 3333);
  assert.ok(readMaterials(b.w()).some((m) => m.name === 'Office oak'));
  assert.equal(F.resolve(b.w(), c, suffix).inProject, true);
  b.change(F.placeOp(c, { storey: level(b), x: 4000, y: 1000, values }, suffix));
  assert.equal(readFamilies(b.w()).length, 1, 'not copied twice');
  b.ed.undo(); b.ed.undo();
  assert.equal(readFamilies(b.w()).length, 0);
  assert.equal(readMaterials(b.w()).some((m) => m.name === 'Office oak'), false);
  b.ed.redo();
  assert.equal(readFamilyElements(b.w()).length, 1);
});

test('a different family of the same name stays and is named; the favourite goes beside it', async () => {
  const { rec } = await starredTable();
  const b = await model(), c = F.cleanRecord(rec);
  const mine = structuredClone(familyFor(b.w(), 'fam-table'));
  delete mine.revision;
  mine.params.find((p) => p.key === 'Width').value = 999;
  b.change(saveFamily(mine));
  const before = JSON.stringify(familyFor(b.w(), 'fam-table'));
  const r = F.resolve(b.w(), c, suffix);
  assert.equal(r.inProject, false);
  assert.equal(r.clash, mine.name);
  assert.equal(r.name, mine.name + ' (favorite)');
  b.change(F.placeOp(c, { storey: level(b), values: c.family.sizes[0].values }, suffix));
  assert.equal(JSON.stringify(familyFor(b.w(), 'fam-table')), before);
  assert.equal(readFamilies(b.w()).length, 2);
  assert.equal(F.resolve(b.w(), c, suffix).name, mine.name + ' (favorite)');
  assert.equal(F.stale(b.w(), 'fam-table', [c], suffix)?.favId, 'fam-table');
});

test('a door family favourite goes into a wall of a new project in one step', async () => {
  const a = await model();
  a.change(newFamily({ name: 'Barn door', category: 'door', key: 'fam-barn0001' }));
  const rec = F.cleanRecord(F.fromFamily(a.w(), readFamilies(a.w())[0].key));
  const b = await model();
  b.change(drawWalls({ storey: level(b), typeKey: 'ext-2x6', segs: [{ a: [0, 0], b: [6000, 0] }], height: 2700 }));
  const wall = readWalls(b.w())[0];
  b.change(placeOpening({ wall: wall.guid, typeKey: rec.family.base, family: 'fav:x', offset: 1000, width: 900, height: 2100 }, (w) => { const got = F.adopt(w, rec, suffix); return { family: got.key, typeKey: got.base }; }));
  const d = readOpenings(b.w())[0];
  assert.equal(d.family, rec.family.key);
  assert.ok(readFamilies(b.w()).some((f) => f.name === 'Barn door'));
});

test('the file a person saves reads back; a damaged one is refused; the store keeps and forgets', async () => {
  const { rec } = await starredTable();
  await F.put(rec);
  assert.equal(F.list().length, 1);
  const text = F.exportText(F.list());
  await F.clear();
  assert.equal(F.list().length, 0);
  const got = F.importText(text);
  assert.equal(got.bad, 0);
  await F.put(...got.records);
  assert.equal(F.list()[0].family.sizes.length, rec.family.sizes.length);
  await F.remove(rec.favId);
  assert.equal(F.list().length, 0);
  assert.throws(() => F.importText('{"format":"x"}'), /famfav\.err\.file/);
  assert.equal(F.importText(JSON.stringify({ format: F.FORMAT, version: 1, families: [{ favId: 'z', kind: 'family', family: {} }] })).bad, 1);
  const long = '0 + ' + '0 + '.repeat(60) + '1';
  const solids = Array.from({ length: 200 }, (_, i) => ({ id: 'b' + i, name: 'Block', op: 'box', x0: long, y0: long, z0: long, x1: long, y1: long, z1: long, style: 'solid' }));
  const big = { ...rec.family, solids, booleans: [], uses: Array.from({ length: 20 }, () => ({ ...rec.family, solids, booleans: [] })) };
  assert.equal(F.cleanRecord({ ...rec, family: big }), null);
  await assert.rejects(F.put({ ...rec, family: big }), /famfav\.err\.size/);
});

test('a family that holds another brings it along; a different held family of the project stays', async () => {
  const a = await model();
  a.change(newFamily({ name: 'Shelf', category: 'furniture', key: 'fam-inner001' }));
  const outer = structuredClone(familyFor(a.w(), 'fam-table'));
  delete outer.revision; delete outer.starter;
  Object.assign(outer, { key: 'fam-outer001', name: 'Unit', parts: [{ id: 'p1', family: 'fam-inner001', at: ['0', '0', '0'], values: {} }] });
  a.change(saveFamily(outer));
  const rec = F.cleanRecord(F.fromFamily(a.w(), 'fam-outer001'));
  assert.deepEqual(rec.family.uses.map((u) => u.name), ['Shelf']);
  const b = await model();
  b.change(newFamily({ name: 'Shelf', category: 'plumbing', key: 'fam-inner001' }));   // the same key, another family
  const theirs = JSON.stringify(familyFor(b.w(), 'fam-inner001'));
  b.change(F.placeOp(rec, { storey: level(b), values: rec.family.sizes[0]?.values || {} }, suffix));
  assert.equal(JSON.stringify(familyFor(b.w(), 'fam-inner001')), theirs);
  const held = familyFor(b.w(), 'fam-outer001').parts[0].family;
  assert.notEqual(held, 'fam-inner001');
  assert.equal(familyFor(b.w(), held).name, 'Shelf (favorite)');
  assert.equal(readFamilyElements(b.w()).length, 1);
  assert.equal(F.resolve(b.w(), rec, suffix).inProject, true);
});
