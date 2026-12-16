/* SPDX-License-Identifier: Apache-2.0 */
// MW.687: favourite materials: kept outside the project, offered first, copied in when used, saved to a file and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../../public_html/assets/apps/bimcraft/dev/ifc/api.js';
import { init } from '../../public_html/assets/apps/bimcraft/dev/i18n.js';
import { newBuilding, stackLevels } from '../../public_html/assets/apps/bimcraft/dev/new-model.js';
import { IfcEditor } from '../../public_html/assets/apps/bimcraft/dev/ifc-edit.js';
import { ModelWriter } from '../../public_html/assets/apps/bimcraft/dev/model-write.js';
import { readLevels } from '../../public_html/assets/apps/bimcraft/dev/model-levels.js';
import { drawWalls, op } from '../../public_html/assets/apps/bimcraft/dev/model-ops.js';
import { readWalls } from '../../public_html/assets/apps/bimcraft/dev/model-walls.js';
import { readMaterials, saveMaterial, MATERIAL_PSET } from '../../public_html/assets/apps/bimcraft/dev/project-materials.js';
import { readPatterns, writePatterns } from '../../public_html/assets/apps/bimcraft/dev/hatch-patterns.js';
import * as F from '../../public_html/assets/apps/bimcraft/dev/favourite-materials.js';
import { paintOp, readPaint } from '../../public_html/assets/apps/bimcraft/dev/paint-bim.js';
import { readRecords } from '../../public_html/assets/apps/bimcraft/dev/photo-materials.js';
import { material, setDocumentMaterials } from '../../public_html/assets/apps/bimcraft/dev/render/materials.js';

init({ strings: JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/lang/en.json', import.meta.url))) });
const suffix = (n, i) => n + ' (favourite' + (i > 1 ? ' ' + i : '') + ')';
async function model(bytes) {
  const api = new W.IfcAPI(); await api.Init({ manifold: false });
  const mid = api.OpenModel(bytes || new TextEncoder().encode(newBuilding({ name: 'Favourites', levels: stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc' })));
  const ed = new IfcEditor(W, { api, modelID: mid });
  return { ed, api, mid, w: () => new ModelWriter(W, api, mid), change: (o) => ed.modelChange(o) };
}
const PATTERN = { name: 'DOTS', description: 'test', lines: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 10, dashes: [] }] };
const oak = { id: 'material-oak-1', name: 'Office oak', category: 'Wood', defaultThickness: 19.05, color: '#8a5a3b', fill: 'diagonal', fillColor: '#333333', notes: 'from A', pattern: 'DOTS' };

async function favouriteFromA() {
  const a = await model();
  a.change(op((w) => { writePatterns(w, [PATTERN]); saveMaterial(w, oak); return []; }));
  const m = readMaterials(a.w()).find((x) => x.id === oak.id);
  return F.fromMaterial(m, readPatterns(a.w()));
}

test('a favourite is first in a new project, is copied in with its pattern when used, and travels in the file', async () => {
  const fav = await favouriteFromA(), b = await model();
  const list = F.offerMaterials(readMaterials(b.w()), [fav], [], suffix);
  assert.equal(list[0].material.name, 'Office oak');
  assert.equal(list[0].inProject, false);
  assert.ok(!readMaterials(b.w()).some((m) => m.name === 'Office oak'), 'listing writes nothing');
  const level = readLevels(b.w())[0];
  b.change(drawWalls({ storey: level.guid, typeKey: 'ext-2x6', segs: [{ a: [0, 0], b: [4000, 0] }], height: 2700 }));
  const wall = readWalls(b.w())[0];
  let used = null;
  b.change(paintOp({ ids: [wall.id], favourite: fav, copyName: suffix, done: (id) => { used = id; } }));
  assert.equal(used, oak.id);
  setDocumentMaterials([]);   // a clean session: only the file says what the id is
  const again = await model(b.ed.save());
  const m = readMaterials(again.w()).find((x) => x.id === oak.id);
  assert.equal(m.name, 'Office oak'); assert.equal(m.color, '#8a5a3b'); assert.equal(m.pattern, 'DOTS'); assert.equal(m.defaultThickness, 19.05);
  assert.deepEqual(readPatterns(again.w()).find((p) => p.name === 'DOTS').lines, PATTERN.lines);
  assert.equal(readPaint(again.api, again.mid).get(readWalls(again.w())[0].id).all, oak.id);
  assert.equal(material(oak.id).name, 'Office oak');
  b.ed.undo();   // one step takes back both the copy and the paint
  assert.ok(!readMaterials(b.w()).some((x) => x.id === oak.id));
  assert.equal(readPaint(b.api, b.mid).size, 0);
});

test('a name clash keeps the project material; the favourite is offered beside it, and copied only once', async () => {
  const b = await model();
  const gyp = readMaterials(b.w()).find((m) => m.id === 'material-gypsum');
  const fav = F.fromMaterial({ ...gyp, color: '#112233' });
  const offer = F.offerMaterials(readMaterials(b.w()), [fav], [], suffix)[0];
  assert.equal(offer.material.name, 'Gypsum board (favourite)');
  assert.equal(offer.material.id, 'material-gypsum-fav');
  b.change(op((w) => { F.adoptMaterial(w, fav, suffix); return []; }));
  b.change(op((w) => { F.adoptMaterial(w, fav, suffix); return []; }));
  const all = readMaterials(b.w());
  assert.equal(all.find((m) => m.id === 'material-gypsum').color, gyp.color);
  assert.equal(all.filter((m) => m.color === '#112233').length, 1);
  assert.equal(F.offerMaterials(all, [fav], [], suffix)[0].inProject, true);
  // renamed in the favourites list: the copy already here is still the one offered
  assert.equal(F.offerMaterials(all, [{ ...fav, material: { ...fav.material, name: 'My gypsum' } }], [], suffix)[0].material.id, 'material-gypsum-fav');
  // the same as the project's own: no second copy
  assert.equal(F.offerMaterials(readMaterials((await model()).w()), [F.fromMaterial(gyp)], [], suffix)[0].inProject, true);
  // the project's copy changed: the favourite it came from can be updated from it
  assert.equal(F.staleFavourite({ ...gyp, color: '#445566' }, [fav]).favId, 'material-gypsum');
  assert.equal(F.freeFavId('material-gypsum', [fav]), 'material-gypsum-fav');
});

test('a photo favourite carries its texture into the project that uses it', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==';
  const fav = F.fromPhotoRecord({ id: 'photo-0a0b0c0d', name: 'Old brick', size: 0.9, rough: 0.8, bump: 1, color: '#884433', png });
  const b = await model(), level = readLevels(b.w())[0];
  b.change(drawWalls({ storey: level.guid, typeKey: 'ext-2x6', segs: [{ a: [0, 0], b: [4000, 0] }], height: 2700 }));
  b.change(paintOp({ ids: [readWalls(b.w())[0].id], favourite: fav, copyName: suffix }));
  const again = await model(b.ed.save());
  assert.equal(readRecords(again.api, again.mid).records[0].png, png);
  assert.equal(readPaint(again.api, again.mid).get(readWalls(again.w())[0].id).all, 'photo-0a0b0c0d');
  assert.equal(F.resolvePhoto(readRecords(again.api, again.mid).records, fav, suffix).inProject, true);
});

test('save to a file, remove all, read it back; a wrong file is refused; the store keeps the order', async () => {
  const fav = await favouriteFromA();
  await F.clear();
  await F.put({ ...fav, made: '2026-01-02' });
  await F.put({ ...F.fromMaterial({ ...oak, id: 'material-z', name: 'Second', pattern: undefined }), made: '2026-01-03' });
  await F.put({ ...fav, material: { ...fav.material, name: 'Renamed oak' } });
  assert.deepEqual(F.list().map(F.nameOfRecord), ['Renamed oak', 'Second']);
  const text = F.exportText(F.list()), before = structuredClone(F.list());
  await F.clear(); assert.equal(F.list().length, 0);
  const read = F.importText(text); await F.put(...read.records);
  assert.equal(read.bad, 0); assert.deepEqual(F.list(), before);
  await F.remove('material-z'); assert.equal(F.list().length, 1);
  assert.throws(() => F.importText('{"format":"other"}'), /matfav\.err\.file/);
  assert.throws(() => F.importText('nonsense'), /matfav\.err\.file/);
  assert.equal(F.importText(JSON.stringify({ format: F.FORMAT, version: 1, materials: [{ favId: 'x', kind: 'material' }] })).bad, 1);
  assert.ok(MATERIAL_PSET);
});
