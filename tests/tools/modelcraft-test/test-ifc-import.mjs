#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ifc-import.mjs — ModelCraft opens IFC (io/ifc-read.js + io/ifc-graft.js) on BimCraft's sample house: levels, named
 * elements with tags, classes and read-only data, shared shapes, Undo, save and reload, a model far from the origin, and
 * ModelCraft's own IFC read back. No browser, no solid engine (openings are cut in the page: browser-ifc-import.mjs).
 *   node tools/modelcraft-test/test-ifc-import.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/modelcraft/dev', f)));
const { readIfc } = await load('io/ifc-read.js');
const { buildMeshes, graftIfc } = await load('io/ifc-graft.js');
const { Model } = await load('model.js');
const { exportIFC } = await load('io.js');
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const words = (k, v) => (k.startsWith('ifc.in.tag.') ? k.slice(11) : k + (v ? ' ' + Object.values(v).join(' ') : ''));
const open = async (bytes, m = new Model()) => {
  const pkg = await readIfc(bytes);
  const meshes = await buildMeshes(pkg.shapes);
  const r = m.change('open', (mm) => { const x = graftIfc(mm, pkg, meshes, { name: 'house', t: words }); mm.place(mm.root, x.def.id, I); return x; }, ['root']);
  return { m, pkg, r };
};
const elements = (m) => { const out = []; for (const d of m.defs.values()) for (const i of d.insts.values()) if (i.ifc) out.push(i); return out; };

const sample = fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'));
const { m, r } = await open(sample);
assert.equal(r.report.elements, 48);
assert.deepEqual(m.storeys.map((s) => s.name), ['Level 1', 'Level 2']);
assert.ok(Math.abs(m.storeys[1].elevation - 2.8) < 1e-12);
const door = elements(m).find((i) => i.name === 'Entry door with sidelites');
assert.equal(door.tag, 'door'); assert.equal(door.ifcClass, 'door'); assert.equal(door.ifc.cls, 'IfcDoor'); assert.equal(door.ifc.mark, 'D1');
assert.ok(door.ifc.props.some(([k, v]) => k === 'Qto_DoorBaseQuantities.Width' && v === '1524'));
assert.equal(elements(m).filter((i) => i.tag === 'wall').length, 13);
assert.ok(r.report.materials.includes('Wood studs'));
const saved = JSON.stringify(m.toJSON());
const again = new Model(); again.load(JSON.parse(saved));
assert.equal(elements(again).length, 48);
assert.deepEqual(elements(again).find((i) => i.name === door.name).ifc, door.ifc);
m.undo(); assert.equal(m.root.insts.size, 0); m.redo(); assert.equal(m.root.insts.size, 1);
console.log('  ok   sample house: 48 elements, 2 levels, tags, data, save / reload, undo');

// ModelCraft's own IFC, read back
const own = await open(new TextEncoder().encode(exportIFC(m, { name: 'own' })));
assert.equal(own.r.report.elements, 48);
assert.equal(elements(own.m).filter((i) => i.tag === 'wall').length, 13);
console.log('  ok   an IFC written by ModelCraft opens again');

// far from the origin: moved there, and the offset is reported
const box = new Model();
const d = box.newDef('group', 'Far'); 
const { addPolygon } = await load('model.js');
addPolygon(d, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
const far = I.slice(); far[12] = 500000; far[13] = 4000000;
box.place(box.root, d.id, far);
const f = await readIfc(new TextEncoder().encode(exportIFC(box, { name: 'far' })));
assert.deepEqual(f.origin, [500000, 4000000, 0]);
console.log('  ok   a model far from the origin is moved there');

// .ifczip: a stored ZIP made here
const { crc32 } = await load('skp/zip.js');
const zipOf = (name, data) => {
  const n = new TextEncoder().encode(name), u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [...u16(v & 65535), ...u16(v >>> 16)];
  const crc = crc32(data) >>> 0, head = [...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(n.length), ...u16(0)];
  const local = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...head, ...n];
  const central = [...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...n];
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(1), ...u16(1), ...u32(central.length), ...u32(local.length + data.length), ...u16(0)];
  return Uint8Array.from([...local, ...data, ...central, ...end]);
};
assert.equal((await readIfc(zipOf('house.ifc', new Uint8Array(sample)))).elements.length, 48);
console.log('  ok   an .ifczip opens');

await assert.rejects(readIfc(new TextEncoder().encode('not a building')), { code: 'ifc.bad' });
// read-only data from a file is checked
const bad = JSON.parse(saved);
for (const def of bad.defs) for (const i of def.insts || []) if (i.ifc) i.ifc = { cls: 5, props: 'x' };
const clean = new Model(); clean.load(bad);
assert.equal(elements(clean).length, 0);
console.log('  ok   damaged input is refused; bad IFC data in a model file is dropped');

// ---- layers: the sample house with IfcPresentationLayerAssignment records over its wall and slab representations ----
const { retag } = await load('io/ifc-graft.js');
const { cleanLayer, MAX_LAYERS } = await load('io/ifc-read.js');
const text = fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'), 'utf8');
const repsOf = (cls) => {
  const out = [];
  for (const mm of text.matchAll(new RegExp('^#\\d+=' + cls + '\\((?:[^,]*,){6}(#\\d+)', 'gm'))) {
    const pds = text.match(new RegExp('^' + mm[1] + '=IFCPRODUCTDEFINITIONSHAPE\\(\\$,\\$,\\(([^)]*)\\)', 'm'));
    if (pds) out.push(...pds[1].split(','));
  }
  return out;
};
let nextId = Math.max(...[...text.matchAll(/^#(\d+)=/gm)].map((x) => +x[1])) + 1;
const withLayers = (list, base = text) => {
  const add = list.map(([name, reps, kind = 'IFCPRESENTATIONLAYERASSIGNMENT']) => '#' + nextId++ + '=' + kind + "('" + name + "',$,(" + reps.join(',') + '),$' + (kind.endsWith('STYLE') ? ',$' : '') + ');').join('\n');
  return new TextEncoder().encode(base.replace('ENDSEC;\nEND-ISO', add + '\nENDSEC;\nEND-ISO'));
};
const wallReps = repsOf('IFCWALL'), slabReps = repsOf('IFCSLAB');
assert.ok(wallReps.length >= 13 && slabReps.length >= 2, 'the sample has wall and slab representations');
const two = withLayers([['A-WALL-EXT', wallReps], ['S-SLAB', slabReps, 'IFCPRESENTATIONLAYERWITHSTYLE']]);
const layered = await readIfc(two);
assert.equal(layered.layers, 2);
const layerCount = (pkg, l) => pkg.elements.filter((e) => e.layer === l).length;
assert.equal(layerCount(layered, 'A-WALL-EXT'), 13);
assert.ok(layerCount(layered, 'S-SLAB') >= 2);
assert.ok(layered.elements.some((e) => !e.layer), 'doors and windows are on no layer');
console.log('  ok   layers read (also the with-style form): walls and slabs on two layers, the rest on none');

const openMode = async (tags, own = []) => {
  const m = new Model();
  for (const nm of own) m.tags.push({ name: nm });
  const pkg = await readIfc(two), meshes = await buildMeshes(pkg.shapes);
  const r = m.change('open', (mm) => { const x = graftIfc(mm, pkg, meshes, { name: 'house', t: words, tags }); mm.place(mm.root, x.def.id, I); return x; }, ['root']);
  return { m, r };
};
const shape = (m) => JSON.stringify({ tags: m.tags.map((g) => g.name).sort(), per: elements(m).map((i) => i.name + '|' + (i.tag || '')).sort() });
const byClass = await openMode('class'), byLayer = await openMode('layer'), none = await openMode('none');
assert.ok(byClass.m.tags.some((g) => g.name === 'wall') && !byClass.m.tags.some((g) => g.name === 'A-WALL-EXT'));
assert.deepEqual(byLayer.m.tags.map((g) => g.name).sort(), ['A-WALL-EXT', 'S-SLAB']);
assert.equal(elements(byLayer.m).filter((i) => i.tag === 'A-WALL-EXT').length, 13);
assert.equal(elements(byLayer.m).filter((i) => !i.tag).length, 48 - elements(byLayer.m).filter((i) => i.tag).length);
assert.equal(elements(byLayer.m).find((i) => i.ifc.layer === 'S-SLAB').ifc.layer, 'S-SLAB');
assert.equal(byLayer.r.report.byClass.wall, 13, 'the class line counts by class in every mode');
assert.equal(byLayer.r.report.layers, 2);
assert.equal(none.m.tags.length, 0); assert.ok(elements(none.m).every((i) => !i.tag && i.ifc.cls));
assert.ok(elements(none.m).some((i) => i.ifc.layer), 'the layer is stored whatever the mode');
console.log('  ok   graft in each mode: class tags, layer tags, none');

// retag back and forth leaves the model as a fresh graft in that mode
for (const [from, to] of [['class', 'layer'], ['layer', 'none'], ['none', 'class'], ['class', 'none'], ['layer', 'class']]) {
  const a = await openMode(from), fresh = await openMode(to);
  a.m.change('retag', (mm) => retag(mm, mm.defs.get(a.r.def.id), to, words));
  assert.equal(shape(a.m), shape(fresh.m), from + ' → ' + to);
}
{
  const a = await openMode('class');
  for (const to of ['layer', 'none', 'class', 'layer', 'class']) a.m.change('retag', (mm) => retag(mm, mm.defs.get(a.r.def.id), to, words));
  assert.equal(shape(a.m), shape(await openMode('class').then((x) => x.m)));
  // saved and loaded, the made-tag mark is still there: the switch to none removes the layer tags
  const b = await openMode('layer'), again = new Model(); again.load(JSON.parse(JSON.stringify(b.m.toJSON())));
  again.change('retag', (mm) => retag(mm, mm.defs.get(b.r.def.id), 'none', words));
  assert.equal(again.tags.length, 0);
  // undo brings the class tags back
  const c = await openMode('class'); c.m.change('retag', (mm) => retag(mm, mm.defs.get(c.r.def.id), 'layer', words));
  c.m.undo(); assert.ok(c.m.tags.some((g) => g.name === 'wall')); c.m.undo(); assert.equal(c.m.root.insts.size, 0);
}
// the person's own tags are kept: reused under layer, still there under none, and the class tag of the same name too
{
  const o = await openMode('layer', ['S-SLAB', 'wall']);
  assert.ok(o.m.tags.some((g) => g.name === 'S-SLAB' && !g.ifcMade), 'own tag reused');
  assert.ok(elements(o.m).some((i) => i.tag === 'S-SLAB'));
  o.m.change('retag', (mm) => retag(mm, mm.defs.get(o.r.def.id), 'none', words));
  assert.deepEqual(o.m.tags.map((g) => g.name).sort(), ['S-SLAB', 'wall']);
  assert.ok(elements(o.m).every((i) => !i.tag));
}
console.log('  ok   retag back and forth equals a fresh graft; undo; own tags kept');

// names are untrusted: control characters out, trimmed, 80 characters; more than 500 layers are capped
assert.equal(cleanLayer('  A\u0000-W\u0007ALL\n  '), 'A -W ALL');
assert.equal(cleanLayer('x'.repeat(300)).length, 80);
{
  const many = Array.from({ length: 520 }, (_, k) => ['L' + k, [wallReps[k % wallReps.length]]]);
  many.unshift(['  bad\u0001name' + 'y'.repeat(300), [slabReps[0]]]);
  const pkg = await readIfc(withLayers(many.map(([n, r]) => [n.replace(/\u0001/g, '\\X\\01'), r])));
  assert.equal(pkg.layers, MAX_LAYERS);
  assert.equal(pkg.layersOver, 521 - MAX_LAYERS);
  assert.ok(pkg.elements.every((e) => !e.layer || e.layer.length <= 80));
}
console.log('  ok   layer names cleaned and cut; layers capped at ' + MAX_LAYERS);
// a file with no layers
assert.equal((await readIfc(sample)).layers, 0);
console.log('  ok   a file with no layers');
