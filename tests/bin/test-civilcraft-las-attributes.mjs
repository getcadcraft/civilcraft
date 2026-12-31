#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-las-attributes.mjs — MW.1965: las.js hands over the rest of a LAS or LAZ record (intensity, return number,
 * returns of the pulse, GPS time, color), not only the position and the class. DOM-free, in Node:
 *   - LAS files of all eleven point formats written here field by field in the order and sizes of the ASPRS LAS 1.4
 *     specification (tables of point data record formats 0–10), every bit next to a field set and cleared, with bytes added
 *     after the record: every value comes back; a field the format does not have is null, never 0.
 *   - the header says whether there is color and which GPS time it is (global encoding bit 0).
 *   - without `attributes` a caller gets the four arguments it always got.
 *   - the viewer's own reader (pointcloud.js) reads the same intensities and colors from the same files.
 *   - LAZ: the same through laz-perf's records (a stand-in module that hands the records over, for formats 3 and 7), and the
 *     sample LAZ of this repository through laz-perf itself. That file gives no return numbers (its header counts none); LAZ
 *     with return numbers, GPS time and color is compared with laspy in test-civilcraft-terrain.mjs.
 *   node bin/test-civilcraft-las-attributes.mjs [--build dev|x.y] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
(await mod('crs.js')).setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const LAS = await mod('las.js');
const PC = await mod('pointcloud.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ': ' + JSON.stringify(a) + ' for ' + JSON.stringify(b)));
const section = (s) => console.log('\n== ' + s);
const named = (bytes, name) => { const b = new Blob([bytes]); Object.defineProperty(b, 'name', { value: name }); return b; };

// ---- records, written field by field
const TIME = [1, 3, 4, 5, 6, 7, 8, 9, 10], COLOR = [2, 3, 5, 7, 8, 10], NIR = [8, 10], WAVE = [4, 5, 9, 10];
/** One point's record; `flip` sets every bit and byte that is not under test, so a wrong mask or place shows. */
function record(format, p, extra) {
  const out = [], on = p.flip ? 1 : 0, byte = on ? 255 : 0;
  const put = (n, fn) => { const b = Buffer.alloc(n); fn(b); out.push(b); };
  for (const v of p.at) put(4, (b) => b.writeInt32LE(v));
  put(2, (b) => b.writeUInt16LE(p.intensity));
  if (format < 6) {
    put(1, (b) => b.writeUInt8(p.returnNumber | (p.returnCount << 3) | (on << 6) | (on << 7)));
    put(1, (b) => b.writeUInt8(p.cls | (on ? 0xe0 : 0)));   // class, then synthetic, key-point, withheld
    put(1, (b) => b.writeUInt8(byte));                      // scan angle rank
    put(1, (b) => b.writeUInt8(byte));                      // user data
  } else {
    put(1, (b) => b.writeUInt8(p.returnNumber | (p.returnCount << 4)));
    put(1, (b) => b.writeUInt8(byte));                      // class flags, scanner channel, scan direction, edge
    put(1, (b) => b.writeUInt8(p.cls));
    put(1, (b) => b.writeUInt8(byte));                      // user data
    put(2, (b) => b.writeUInt16LE(on ? 65535 : 0));         // scan angle
  }
  put(2, (b) => b.writeUInt16LE(on ? 65535 : 0));           // point source ID
  if (TIME.includes(format)) put(8, (b) => b.writeDoubleLE(p.gpsTime));
  if (COLOR.includes(format)) for (const v of [p.red, p.green, p.blue]) put(2, (b) => b.writeUInt16LE(v));
  if (NIR.includes(format)) put(2, (b) => b.writeUInt16LE(on ? 65535 : 0));
  if (WAVE.includes(format)) put(29, (b) => b.fill(byte));
  put(extra, (b) => b.fill(byte));                          // bytes a writer adds after the record
  return Buffer.concat(out);
}
function lasFile(format, points, { minor = format > 5 ? 4 : format > 3 ? 3 : 2, encoding = 0, extra = 0 } = {}) {
  const recs = points.map((p) => record(format, p, extra)), size = { 0: 227, 1: 227, 2: 227, 3: 235, 4: 375 }[minor];
  const h = Buffer.alloc(size);
  h.write('LASF', 0, 'latin1'); h.writeUInt16LE(encoding, 6); h.writeUInt8(1, 24); h.writeUInt8(minor, 25);
  h.writeUInt16LE(size, 94); h.writeUInt32LE(size, 96); h.writeUInt8(format, 104); h.writeUInt16LE(recs[0].length, 105);
  if (format < 6) h.writeUInt32LE(points.length, 107);
  if (minor === 4) h.writeBigUInt64LE(BigInt(points.length), 247);
  [0.001, 0.001, 0.01, 500000, 4000000, 100].forEach((v, i) => h.writeDoubleLE(v, 131 + 8 * i));
  [500100, 500000, 4000100, 4000000, 200, 0].forEach((v, i) => h.writeDoubleLE(v, 179 + 8 * i));
  return { bytes: Buffer.concat([h, ...recs]), recs };
}
const pointsOf = (format) => {
  const most = format < 6 ? 7 : 15, cls = format < 6 ? 31 : 200;
  return [
    { at: [1000, 2000, 300], cls: 2, intensity: 1, returnNumber: 1, returnCount: 1, gpsTime: 0.5, red: 1, green: 2, blue: 3, flip: false },
    { at: [1500, -2500, -350], cls: 0, intensity: 0, returnNumber: 0, returnCount: 0, gpsTime: 0, red: 0, green: 0, blue: 0, flip: true },
    { at: [99999, 88888, 777], cls, intensity: 65535, returnNumber: most, returnCount: most, gpsTime: 412345678.123456, red: 65535, green: 40000, blue: 257, flip: false },
    { at: [-7, 8, 9], cls: 6, intensity: 4660, returnNumber: 2, returnCount: 5, gpsTime: -199999999.875, red: 4660, green: 22136, blue: 39612, flip: true },
  ];
};
const wanted = (format, p) => ({
  intensity: p.intensity, returnNumber: p.returnNumber, returnCount: p.returnCount, gpsTime: TIME.includes(format) ? p.gpsTime : null,
  ...(COLOR.includes(format) ? { red: p.red, green: p.green, blue: p.blue } : { red: null, green: null, blue: null }),
});
async function read(file, opts) {
  const h = await LAS.readLasHeader(file), got = [], recs = [];
  const r = await LAS.scanPoints(file, h, (...a) => { got.push(a.slice(0, 4)); recs.push(a.length > 4 ? { ...a[4] } : a.length); }, opts);
  return { h, got, recs, read: r.read };
}

section('LAS, point formats 0 to 10');
for (let format = 0; format <= 10; format++) {
  const pts = pointsOf(format), { bytes } = lasFile(format, pts, { extra: format % 2 ? 5 : 0 });
  const f = named(bytes, `f${format}.las`), a = await read(f, { attributes: true }), b = await read(f);
  same(a.recs, pts.map((p) => wanted(format, p)), `format ${format}: intensity, returns, GPS time and color of every point, null where the format has none`);
  same([a.h.color, a.h.gpsTime], [COLOR.includes(format), TIME.includes(format) ? 'week' : null], `format ${format}: the header says which of them the file holds`);
  ok(a.read === 4 && b.read === 4 && JSON.stringify(a.got) === JSON.stringify(b.got) && a.got.every((q, i) => q[3] === pts[i].cls && Math.abs(q[0] - (500000 + pts[i].at[0] / 1000)) < 1e-6), `format ${format}: positions and classes are the same with and without`);
  same(b.recs, [4, 4, 4, 4], `format ${format}: a caller that does not ask still gets four arguments`);
}

section('which GPS time');
{
  const p = pointsOf(1), time = async (format, encoding, minor) => (await LAS.readLasHeader(named(lasFile(format, p, { encoding, minor }).bytes, 't.las'))).gpsTime;
  same([await time(1, 0), await time(1, 1), await time(6, 16), await time(6, 17), await time(0, 1)], ['week', 'standard', 'week', 'standard', null], 'bit 0 of the global encoding, whatever the other bits; none without GPS time');
  same([await time(1, 1, 0), await time(1, 1, 1), await time(1, 1, 2), await time(1, 1, 3)], ['week', 'week', 'standard', 'standard'], 'LAS 1.0 and 1.1 have week time, whatever stands in the bytes that became the global encoding in 1.2');
}

section('the viewer\'s reader agrees');
for (const format of [0, 2, 3, 5, 7, 8, 10]) {
  const f = named(lasFile(format, pointsOf(format)).bytes, `v${format}.las`), a = await read(f, { attributes: true });
  const cloud = await PC.loadCloud(f, await PC.readCloudInfo(f));
  same([...cloud.inten], a.recs.map((r) => r.intensity), `format ${format}: the same intensities`);
  same(cloud.rgb && [...cloud.rgb], COLOR.includes(format) ? a.recs.flatMap((r) => [r.red >> 8, r.green >> 8, r.blue >> 8]) : null, `format ${format}: the same colors (the viewer keeps the high byte)`);
}

section('LAZ');
/** laz-perf's calls over records that are already unpacked: what las.js does with them, not the unpacking. */
function standIn(recs) {
  const heap = new ArrayBuffer(65536); let next = 8;
  const M = { HEAPU8: new Uint8Array(heap), _malloc: (n) => { const p = next; next += n + 8; return p; }, _free() {} };
  M.LASZip = class { constructor() { this.i = 0; } open() {} getCount() { return recs.length; } getPointLength() { return recs[0].length; } getPoint(at) { M.HEAPU8.set(recs[this.i++], at); } delete() {} };
  return Promise.resolve(M);
}
for (const format of [3, 7]) {
  const pts = pointsOf(format), { bytes, recs } = lasFile(format, pts), size = bytes.readUInt16LE(94), vlr = Buffer.alloc(54);
  vlr.write('laszip encoded', 2, 'latin1'); vlr.writeUInt16LE(22204, 18);
  const laz = Buffer.concat([bytes.subarray(0, size), vlr, bytes.subarray(size)]);
  laz.writeUInt32LE(size + 54, 96); laz.writeUInt32LE(1, 100); laz.writeUInt8(format | 128, 104);
  const a = await read(named(laz, `f${format}.laz`), { attributes: true, lazPerf: standIn(recs) }), b = await read(named(laz, `f${format}.laz`), { lazPerf: standIn(recs) });
  ok(a.h.compressed, `format ${format}: opened as LAZ`);
  same(a.recs, pts.map((p) => wanted(format, p)), `format ${format}: every value of the unpacked record`);
  same(b.recs, [4, 4, 4, 4], `format ${format}: four arguments without`);
}
const WASM = manifest.imports['laz-perf'] && path.join(REPO, 'public_html', manifest.imports['laz-perf']).replace(/\.js$/, '.wasm');
const SAMPLE = path.join(REPO, 'fixtures/showcase/civilcraft-sample-lidar.laz');
if (!WASM || !fs.existsSync(WASM) || !fs.existsSync(SAMPLE)) console.log('  skipped: laz-perf or the sample LAZ is not here');
else {
  globalThis.window = globalThis;   // laz-perf's web build checks it is in a page
  const bytes = fs.readFileSync(SAMPLE), f = named(bytes, 'sample.laz'), h = await LAS.readLasHeader(f);
  const by = [], plain = { n: 0, x: 0, y: 0, z: 0, c: 0 }, full = { n: 0, x: 0, y: 0, z: 0, c: 0 }; let lo = Infinity, hi = -Infinity, color = 0, time = 0;
  const add = (s, x, y, z, c) => { s.n++; s.x += x; s.y += y; s.z += z; s.c += c; };
  const lazPerf = LAS.lazPerf({ wasmBinary: fs.readFileSync(WASM) });
  await LAS.scanPoints(f, h, (x, y, z, c) => add(plain, x, y, z, c), { lazPerf });
  await LAS.scanPoints(f, h, (x, y, z, c, r) => {
    add(full, x, y, z, c);
    by[r.returnNumber] = (by[r.returnNumber] || 0) + 1;
    if (r.intensity < lo) lo = r.intensity; if (r.intensity > hi) hi = r.intensity;
    if (r.red !== null) color++; if (Number.isFinite(r.gpsTime)) time++;
  }, { attributes: true, lazPerf });
  // the header's own table: points by return, fifteen 64-bit counts from byte 255 (all 0 here: no point has a return number)
  const table = Array.from({ length: 15 }, (_, i) => Number(bytes.readBigUInt64LE(255 + 8 * i)));
  ok(full.n === h.count && h.count > 100000, `sample LAZ: ${full.n} of ${h.count} points`);
  same(table.map((_, i) => by[i + 1] || 0), table, 'sample LAZ: points per return as the file\'s header counts them');
  ok(by[0] === full.n, 'sample LAZ: a file without return numbers gives 0, as written, not 1');
  same(full, plain, 'sample LAZ: the same positions and classes with and without');
  const cloud = await PC.loadCloud(f, await PC.readCloudInfo(f), { lazPerf });
  let cLo = Infinity, cHi = -Infinity; for (const v of cloud.inten) { if (v < cLo) cLo = v; if (v > cHi) cHi = v; }
  ok(cloud.n === h.count && cLo === lo && cHi === hi, `sample LAZ: intensity ${lo} to ${hi}, as the viewer reads it`);
  ok(color === 0 && !h.color && time === full.n && h.gpsTime !== null, `sample LAZ (format ${h.format}): GPS time on every point, no color, and the header says so`);
}

console.log(`\n${pass} checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
