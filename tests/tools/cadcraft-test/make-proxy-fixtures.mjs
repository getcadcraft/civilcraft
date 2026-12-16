#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-proxy-fixtures.mjs (MW.513): small made-up drawings holding objects of an invented program, each with a saved picture:
 * fixtures/proxy/objects.dwg (R2000, two proxy entities) and objects.dxf (the same two, ASCII).
 *   node tools/cadcraft-test/make-proxy-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dev = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev', f)).href);
const { REC } = await dev('dwg/proxy-graphics.js');
const { writeDwg } = await dev('dwg/write.js');
const OUT = path.join(ROOT, 'tools/cadcraft-test/fixtures/proxy');
fs.mkdirSync(OUT, { recursive: true });

function rec(type, build) {
  const parts = [];
  const w = { i: (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); }, d: (v) => { const b = Buffer.alloc(8); b.writeDoubleLE(v); parts.push(b); }, raw: (b) => parts.push(Buffer.from(b)) };
  w.p = (x, y, z = 0) => { w.d(x); w.d(y); w.d(z); };
  build(w);
  let body = Buffer.concat(parts); body = Buffer.concat([body, Buffer.alloc((4 - (body.length & 3)) & 3)]);
  const h = Buffer.alloc(8); h.writeUInt32LE(body.length + 8, 0); h.writeUInt32LE(type, 4);
  return Buffer.concat([h, body]);
}
const picture = (records) => { const body = Buffer.concat(records), h = Buffer.alloc(8); h.writeUInt32LE(body.length + 8, 0); h.writeUInt32LE(records.length, 4); return Buffer.concat([h, body]); };
const byObject = [rec(REC.COLOR, (w) => w.i(256))];
export const PICTURES = [
  // a "door": a frame, its swing and a name, in the object's own colour
  picture([...byObject,
    rec(REC.POLYLINE, (w) => { w.i(5); w.p(1000, 1000); w.p(2000, 1000); w.p(2000, 1100); w.p(1000, 1100); w.p(1000, 1000); }),
    rec(REC.ARC, (w) => { w.p(1000, 1100); w.d(1000); w.p(0, 0, 1); w.p(1, 0, 0); w.d(Math.PI / 2); w.i(0); }),
    rec(REC.POLYLINE, (w) => { w.i(2); w.p(1000, 1100); w.p(1000, 2100); }),
    rec(REC.TEXT, (w) => { w.p(1200, 1300); w.p(0, 0, 1); w.p(1, 0, 0); w.i(4); w.raw(Buffer.from('D-01\0\0\0\0')); w.d(150); w.d(1); w.d(0); })]),
  // a "tank": two circles
  picture([...byObject,
    rec(REC.CIRCLE, (w) => { w.p(3200, 1500); w.d(500); w.p(0, 0, 1); }),
    rec(REC.CIRCLE, (w) => { w.p(3200, 1500); w.d(350); w.p(0, 0, 1); })]),
];
const APP = 'XxBase|Product Desc: Example Plant Program|Company: Example';
const NAMES = ['XX_DOOR', 'XX_TANK'];
/** A proxy entity's own data: its class number (bit-long, 32-bit form). */
const ownData = (num) => { const bits = [0, 0]; const b = Buffer.alloc(4); b.writeInt32LE(num); for (const x of b) for (let i = 7; i >= 0; i--) bits.push((x >> i) & 1); const out = Buffer.alloc(Math.ceil(bits.length / 8)); bits.forEach((v, i) => { out[i >> 3] |= v << (7 - (i & 7)); }); return { data: out.toString('base64'), n: bits.length }; };

const layers = [{ name: '0', color: { index: 7 } }, { name: 'EQUIP', color: { index: 1 } }];
const model = {
  classes: NAMES.map((n, i) => ({ num: 500 + i, dxfName: n, cppName: 'XxDb' + n, appName: APP, proxyFlags: 1023, isEntity: true, wasZombie: false })),
  tables: { layers },
  blocks: [{ name: '*Model_Space', entities: [
    { type: 'LINE', layer: '0', start: { x: 0, y: 0, z: 0 }, end: { x: 4200, y: 0, z: 0 } },
    ...PICTURES.map((g, i) => ({ type: 'ACAD_PROXY_ENTITY', layer: 'EQUIP', color: { index: 256 }, raw: { ver: 15, ...ownData(500 + i), h: [], gfx: g.toString('base64') } })),
  ] }],
};
fs.writeFileSync(path.join(OUT, 'objects.dwg'), writeDwg(model, { version: 'AC1015' }).bytes);

const L = [];
const g = (c, v) => L.push(String(c), String(v));
g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1015'); g(0, 'ENDSEC');
g(0, 'SECTION'); g(2, 'CLASSES'); for (const n of NAMES) { g(0, 'CLASS'); g(1, n); g(2, 'XxDb' + n); g(3, APP); g(90, 1023); g(280, 0); g(281, 1); } g(0, 'ENDSEC');
g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, 2); for (const l of layers) { g(0, 'LAYER'); g(2, l.name); g(70, 0); g(62, l.color.index); g(6, 'CONTINUOUS'); } g(0, 'ENDTAB'); g(0, 'ENDSEC');
g(0, 'SECTION'); g(2, 'ENTITIES');
g(0, 'LINE'); g(5, 'A0'); g(8, '0'); g(10, 0); g(20, 0); g(11, 4200); g(21, 0);
PICTURES.forEach((p, i) => {
  g(0, 'ACAD_PROXY_ENTITY'); g(5, 'B' + i); g(100, 'AcDbEntity'); g(8, 'EQUIP'); g(100, 'AcDbProxyEntity'); g(90, 498); g(91, 500 + i); g(92, p.length);
  const hex = p.toString('hex').toUpperCase(); for (let k = 0; k < hex.length; k += 254) g(310, hex.slice(k, k + 254));
  g(93, 32); g(310, 'F4010000'); g(94, 0);
});
g(0, 'ENDSEC'); g(0, 'EOF');
fs.writeFileSync(path.join(OUT, 'objects.dxf'), L.join('\r\n') + '\r\n');
console.log('written', OUT);
