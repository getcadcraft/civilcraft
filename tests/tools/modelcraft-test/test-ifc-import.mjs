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
