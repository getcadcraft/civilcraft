#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-proxy-draw.mjs (MW.513): the made-up drawings (make-proxy-fixtures.mjs) open as drawn objects; DXF save keeps or blocks them.
 *  node tools/cadcraft-test/test-proxy-draw.mjs  (Node only, seconds) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dev = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev', f)).href);
const { readDwg } = await dev('dwg/read.js');
const { importDwg } = await dev('dwg-import.js');
const { readDxf } = await dev('dxf.js');
const { writeDxf2000 } = await dev('dxf2000.js');
const { Doc, typeName } = await dev('doc.js');
const FIX = path.join(ROOT, 'tools/cadcraft-test/fixtures/proxy');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x ?? ''); } };

for (const [label, drawing] of [['dwg', importDwg(readDwg(new Uint8Array(fs.readFileSync(path.join(FIX, 'objects.dwg')))))], ['dxf', readDxf(fs.readFileSync(path.join(FIX, 'objects.dxf'), 'utf8'))]]) {
  const px = drawing.entities.filter((e) => e.proxy);
  ok(px.length === 2 && px.every((e) => e.type === 'insert' && e.layer === 'EQUIP'), label + ' two objects', JSON.stringify(drawing.report));
  ok(px.map((e) => e.proxy.kind).join() === 'XX_DOOR,XX_TANK' && px[0].proxy.app === 'Example Plant Program', label + ' kind and program', JSON.stringify(px.map((e) => e.proxy)));
  const blk = drawing.blocks.find((b) => b.name === px[0]?.block);
  ok(blk && blk.entities.map((e) => e.type).join() === 'poly,arc,poly,text' && blk.entities.every((e) => e.layer === '0' && e.color === null), label + ' shapes by the object', JSON.stringify(blk?.entities));
  ok(!drawing.report.skipped.ACAD_PROXY_ENTITY, label + ' not listed as skipped', JSON.stringify(drawing.report.skipped));
  ok(typeName(px[0] || {}) === 'XX_DOOR', label + ' type name');
  ok((drawing.report.notes || []).some((n) => /other programs|dwg\.read\.proxy/.test(n)), label + ' the open report says so', JSON.stringify(drawing.report.notes));
}

const doc = new Doc();
doc.load(readDxf(fs.readFileSync(path.join(FIX, 'objects.dxf'), 'utf8')));
const count = (s, what) => s.split(/\r?\n/).filter((l, i, a) => l === what && a[i - 1]?.trim() === '0').length;
let out = writeDxf2000(doc);
ok(count(out.text, 'ACAD_PROXY_ENTITY') === 2 && count(out.text, 'INSERT') === 0, 'untouched objects go back as themselves', [count(out.text, 'ACAD_PROXY_ENTITY'), count(out.text, 'INSERT')]);
const [door, tank] = doc.all().filter((e) => e.proxy);
doc.change('MOVE', () => { doc.update(door.id, { ...door, x: door.x + 100 }); doc.remove(tank.id); });
out = writeDxf2000(doc);
ok(count(out.text, 'ACAD_PROXY_ENTITY') === 0 && count(out.text, 'INSERT') === 1 && out.report.notes.some((n) => /proxy|other program/.test(n)), 'moved is a block, erased stays erased', [count(out.text, 'ACAD_PROXY_ENTITY'), count(out.text, 'INSERT'), out.report.notes]);
console.log(`proxy-draw: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
