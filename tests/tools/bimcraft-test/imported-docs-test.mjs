#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * imported-docs-test.mjs — suggestion #1993 (2026-11-24): schedules, rooms and framing levels of a model OPENED from another program. Node, cc-ifc.
 *   node tools/bimcraft-test/imported-docs-test.mjs
 * Files: the public samples in /var/www/CADCRAFT/testfiles/samples (Revit's Duplex, IFC 2x3; the IFC4 sample house) and one BimCraft-written showcase
 * file (its own elements must NOT be listed again as "imported"). Checks the counts against the file itself and the sizes against its attributes.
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
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await import(path.join(APP, 'ifc/api.js'));
const { IfcModel } = await import(path.join(APP, 'ifc-model.js'));
const D = await import(path.join(APP, 'imported-docs.js'));
const H = await import(path.join(APP, 'imported-host.js'));

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };
const fmtLen = (mm) => String(Math.round(mm)), fmtArea = (mm2) => (mm2 / 1e6).toFixed(2);

async function open(file) {
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const model = await quiet((b) => eng.load(b))(new Uint8Array(fs.readFileSync(file)));
  const api = eng.api, mid = model.modelID;
  const host = { model: () => model, ifc: () => eng };
  const levels = model.storeys ? model.storeys.map((s) => ({ id: s.expressID ?? s.id, name: s.name })) : [];
  return { eng, model, api, mid, host, levels };
}
const count = (text, cls) => (text.match(new RegExp('=\\s*' + cls + '\\(', 'g')) || []).length;

// ---------------------------------------------------------------------------------------------------- Revit's Duplex (IFC 2x3)
{
  const file = path.join(SAMPLES, 'Ifc2x3_Duplex_Architecture.ifc');
  if (!fs.existsSync(file)) { console.log('  skip: ' + file + ' is not here'); }
  else {
    console.log('== Duplex (Revit 2011, IFC 2x3)');
    const text = fs.readFileSync(file, 'utf8');
    const { model, api, mid, host, levels } = await open(file);
    ok(levels.length === 4, 'four levels: ' + levels.map((l) => l.name).join(', '));
    const own = D.cadcraftIds(api, mid);
    ok(own.size === 0, 'nothing in it was written by BimCraft');
    const s = H.openedSchedules(host, { levels, fmtLen, fmtArea });
    const doors = count(text, 'IFCDOOR'), windows = count(text, 'IFCWINDOW'), spaces = count(text, 'IFCSPACE'), walls = count(text, 'IFCWALL') + count(text, 'IFCWALLSTANDARDCASE');
    ok(s.doors.rows.length === doors, 'doors: ' + s.doors.rows.length + ' rows, the file has ' + doors);
    ok(s.windows.rows.length === windows, 'windows: ' + s.windows.rows.length + ' rows, the file has ' + windows);
    const wn = s.walls.nums.reduce((a, r) => a + r[0], 0);
    ok(wn === walls, 'walls by type: ' + s.walls.rows.length + ' types, ' + wn + ' walls, the file has ' + walls);
    ok(s.rooms.rows.length === spaces, 'rooms: ' + s.rooms.rows.length + ' rows, the file has ' + spaces + ' IfcSpaces');
    // a door's size is the file's own OverallWidth × OverallHeight (#6652: 1.25 × 2.01 m)
    const d = s.doors.list.find((x) => x.id === 6652);
    ok(d && Math.abs(d.width - 1250) < 0.5 && Math.abs(d.height - 2010) < 0.5, 'door #6652 is 1250 × 2010 mm, as the file says', JSON.stringify(d && [d.width, d.height]));
    ok(s.doors.list.every((x) => x.wall), 'every door names the wall it is in');
    // sill = the window's placement height over its level's (the file's own numbers: Revit filed two clerestory windows under "Roof", 3658 mm below it)
    const lvName = (id) => levels.find((l) => l.id === id)?.name;
    ok(s.windows.list.every((x) => x.sill !== null) && s.windows.list.filter((x) => /^Level/.test(lvName(x.storey))).every((x) => x.sill >= 0 && x.sill < 3000), 'every window has a sill height; on Level 1 and 2 between 0 and 3 m',
      s.windows.list.map((x) => Math.round(x.sill)).join(','));
    // rooms have an outline and a positive area; every level that has spaces
    ok(s.rooms.list.every((r) => r.poly.length >= 3 && r.area > 1e6 && r.perimeter > 1000), 'every room has an outline, an area over 1 m² and a perimeter');
    const lvls = new Set(s.rooms.list.map((r) => r.storey));
    ok(lvls.size >= 2, 'rooms on ' + lvls.size + ' levels');
    // walls measured from the shape: lengths between 0.1 m and 40 m, thicknesses between 50 and 600 mm
    const wallLens = s.walls.nums.map((r) => r[1] / r[0]);
    ok(wallLens.every((x) => x > 100 && x < 40000), 'wall lengths are lengths (mean per type ' + wallLens.map((x) => Math.round(x)).join(', ') + ' mm)');
    ok(s.walls.rows.every((r) => r[0]), 'every wall row names its type');
    // framing: the file's beams and members are on some level; every level with shapes is found
    const fr = H.framingLevels(model);
    const beams = count(text, 'IFCBEAM') + count(text, 'IFCMEMBER') + count(text, 'IFCCOLUMN');
    ok([...fr.values()].reduce((a, k) => a + k.length, 0) === beams, 'framing: ' + beams + ' beams, members and columns on ' + fr.size + ' level(s)');
    const withShapes = H.levelsWithShapes(model);
    ok(levels.filter((l) => withShapes.has(l.id)).length >= 3, 'levels with something on them: ' + levels.filter((l) => withShapes.has(l.id)).map((l) => l.name).join(', '));
    // merge into a drawn model's (empty) schedules: totals made again
    const all = { doors: { rows: [], nums: [], ids: [] }, windows: { rows: [], nums: [], ids: [] }, walls: { rows: [], nums: [], ids: [] }, rooms: { rows: [], nums: [], ids: [] } };
    D.mergeSchedules(all, s, { fmtLen, fmtArea, t: (k, v) => k + (v ? JSON.stringify(v) : '') });
    ok(all.doors.total[0].includes('"n":' + doors) && all.rooms.rows.length === spaces && all.walls.total[2] === String(walls), 'merged: the totals count every row');
    // a room at a point: imported rooms of one level and the point inside one of them
    const lv = s.rooms.list[0].storey, rs = H.openedRooms(host, lv);
    ok(rs.length >= 1 && rs.every((r) => r.storey === lv), 'openedRooms: ' + rs.length + ' rooms on the first room\'s level');
  }
}

// ---------------------------------------------------------------------------------------------------- the IFC4 sample house (quantity sets)
{
  const file = path.join(SAMPLES, 'Ifc4_SampleHouse.ifc');
  if (fs.existsSync(file)) {
    console.log('== Ifc4_SampleHouse (IFC4, BaseQuantities)');
    const text = fs.readFileSync(file, 'utf8');
    const { api, mid, host, levels } = await open(file);
    const q = D.quantityIndex(api, mid);
    ok(q.size > 0, 'quantities read for ' + q.size + ' elements');
    const s = H.openedSchedules(host, { levels, fmtLen, fmtArea });
    const walls = count(text, 'IFCWALL') + count(text, 'IFCWALLSTANDARDCASE');
    ok(s.walls.nums.reduce((a, r) => a + r[0], 0) === walls, 'walls: ' + walls);
    ok(s.rooms.rows.length === count(text, 'IFCSPACE'), 'rooms: ' + s.rooms.rows.length);
    const fromFile = s.rooms.list.filter((r) => r.areaFrom === 'file');
    ok(fromFile.length >= 1, fromFile.length + ' room area(s) as the file states them; ' + s.rooms.list.map((r) => r.number + ' ' + (r.area / 1e6).toFixed(2) + ' m² (' + r.areaFrom + ', shape ' + (r.shapeArea / 1e6).toFixed(2) + ')').join('; '));
    ok(fromFile.every((r) => Math.abs(r.area - r.shapeArea) / r.area < 0.15), 'the file\'s areas and the cut outlines agree within 15 %');
  }
}

// ---------------------------------------------------------------------------------------------------- a BimCraft-written file: nothing is "imported"
{
  const file = path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc');
  if (fs.existsSync(file)) {
    console.log('== bimcraft-house (written by BimCraft)');
    const { api, mid, host, levels } = await open(file);
    const s = H.openedSchedules(host, { levels, fmtLen, fmtArea });
    ok(D.cadcraftIds(api, mid).size > 0, 'its elements carry CadCraft_ sets');
    ok(!s.doors.rows.length && !s.windows.rows.length && !s.walls.rows.length && !s.rooms.rows.length, 'no row is added for what BimCraft wrote (the drawn schedules list it)',
      [s.doors.rows.length, s.windows.rows.length, s.walls.rows.length, s.rooms.rows.length].join('/'));
  }
}

// ---------------------------------------------------------------------------------------------------- pieces
{
  console.log('== pieces');
  const r = D.minRect([0, 0, 4000, 0, 4000, 200, 0, 200]);
  ok(Math.abs(r.long - 4000) < 1e-6 && Math.abs(r.short - 200) < 1e-6, 'minRect: a 4000 × 200 wall');
  const c = Math.cos(0.5), s2 = Math.sin(0.5), rot = (x, y) => [x * c - y * s2, x * s2 + y * c];
  const r2 = D.minRect([...rot(0, 0), ...rot(3000, 0), ...rot(3000, 300), ...rot(0, 300)]);
  ok(Math.abs(r2.long - 3000) < 0.1 && Math.abs(r2.short - 300) < 0.1, 'minRect: the same turned 28.6°');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
