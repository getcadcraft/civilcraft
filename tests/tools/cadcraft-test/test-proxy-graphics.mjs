#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-proxy-graphics.mjs (MW.513 lane 1): node tools/cadcraft-test/test-proxy-graphics.mjs  (Node only, milliseconds) */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { readProxyGraphics: rd, proxyBytesFromDxf, REC } = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/dwg/proxy-graphics.js')).href);
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x ?? ''); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
function rec(type, build) {
  const parts = []; const w = { i: (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); }, d: (v) => { const b = Buffer.alloc(8); b.writeDoubleLE(v); parts.push(b); }, raw: (b) => parts.push(Buffer.from(b)) };
  w.p = (x, y, z = 0) => { w.d(x); w.d(y); w.d(z); };
  build && build(w);
  let body = Buffer.concat(parts); const pad = (4 - (body.length & 3)) & 3; body = Buffer.concat([body, Buffer.alloc(pad)]);
  const h = Buffer.alloc(8); h.writeUInt32LE(body.length + 8, 0); h.writeUInt32LE(type, 4);
  return Buffer.concat([h, body]);
}
const cat = (...r) => new Uint8Array(Buffer.concat(r));
// circle + traits
let r = rd(cat(rec(REC.COLOR, w => w.i(3)), rec(REC.LAYER, w => w.i(7)), rec(REC.CIRCLE, w => { w.p(1, 2); w.d(5); w.p(0, 0, 1); })));
ok(r.items.length === 1 && r.items[0].kind === 'circle' && r.items[0].r === 5 && r.items[0].color === 3 && r.items[0].layer === 7, 'circle+traits', JSON.stringify(r));
// unknown skipped by length; next still read
r = rd(cat(rec(999, w => w.raw([1, 2, 3, 4, 5, 6, 7, 8])), rec(REC.XLINE, w => { w.p(0, 0); w.p(1, 1); })));
ok(r.skipped[999] === 1 && r.items[0]?.kind === 'xline', 'unknown skipped');
// arc, ccw and flipped normal
r = rd(cat(rec(REC.ARC, w => { w.p(0, 0); w.d(2); w.p(0, 0, 1); w.p(1, 0); w.d(Math.PI / 2); w.i(0); })));
ok(near(r.items[0].a0, 0) && near(r.items[0].a1, Math.PI / 2), 'arc ccw');
r = rd(cat(rec(REC.ARC, w => { w.p(0, 0); w.d(2); w.p(0, 0, -1); w.p(1, 0); w.d(Math.PI / 2); w.i(0); })));
ok(near(r.items[0].a0, -Math.PI / 2) && near(r.items[0].a1, 0), 'arc flipped normal');
// circle by 3 points, arc by 3 points
r = rd(cat(rec(REC.CIRCLE3, w => { w.p(1, 0); w.p(0, 1); w.p(-1, 0); })));
ok(near(r.items[0].r, 1) && near(r.items[0].center[0], 0), 'circle3');
r = rd(cat(rec(REC.ARC3, w => { w.p(1, 0); w.p(0, 1); w.p(-1, 0); w.i(0); })));
ok(r.items[0].kind === 'arc' && near(r.items[0].a1 - r.items[0].a0, Math.PI), 'arc3');
// polygon filled by trait
r = rd(cat(rec(REC.FILL, w => w.i(1)), rec(REC.POLYGON, w => { w.i(3); w.p(0, 0); w.p(1, 0); w.p(0, 1); })));
ok(r.items[0].kind === 'polygon' && r.items[0].filled === true, 'polygon filled');
// transform and clip
r = rd(cat(rec(REC.PUSH_XFORM, w => { [1, 0, 0, 10, 0, 1, 0, 20, 0, 0, 1, 0, 0, 0, 0, 1].forEach(v => w.d(v)); }), rec(REC.PUSH_CLIP, w => { w.i(3); w.p(0, 0); w.p(1, 0); w.p(0, 1); }), rec(REC.POLYLINE, w => { w.i(2); w.p(0, 0); w.p(1, 1); }), rec(REC.POP_CLIP), rec(REC.POP_XFORM), rec(REC.POLYLINE, w => { w.i(2); w.p(0, 0); w.p(1, 1); })));
ok(r.items[0].pts[0][0] === 10 && r.items[0].pts[0][1] === 20 && r.items[0].clip?.length === 3 && r.items[1].pts[0][0] === 0 && r.items[1].clip === null, 'xform+clip');
// text: 8-bit and 16-bit
const t8 = rec(REC.TEXT, w => { w.p(1, 1); w.p(0, 0, 1); w.p(0, 1); w.i(3); w.raw(Buffer.from('abc\0')); w.d(2.5); w.d(1); w.d(0); });
const t16 = rec(REC.TEXT2, w => { w.p(1, 1); w.p(0, 0, 1); w.p(1, 0); w.i(2); w.raw(Buffer.from('hé\0', 'utf16le').subarray(0, 6)); w.raw([0, 0]); w.d(3); w.d(1); w.d(0); });
r = rd(cat(t8, t16));
ok(r.items[0].text === 'abc' && r.items[0].height === 2.5 && near(r.items[0].rotation, Math.PI / 2), 'text 8-bit', JSON.stringify(r.items[0]));
ok(r.items[1].text === 'hé' && r.items[1].height === 3, 'text 16-bit', JSON.stringify(r.items[1]));
// shell and mesh edges
r = rd(cat(rec(REC.SHELL, w => { w.i(3); w.p(0, 0); w.p(1, 0); w.p(0, 1); w.i(4); w.i(3); w.i(0); w.i(1); w.i(2); })));
ok(r.items.length === 3 && r.items.every(s => s.kind === 'line'), 'shell edges');
r = rd(cat(rec(REC.MESH, w => { w.i(2); w.i(2); w.p(0, 0); w.p(1, 0); w.p(0, 1); w.p(1, 1); })));
ok(r.items.length === 4, 'mesh edges', r.items.length);
// hostile count: no hang, no throw, skipped
r = rd(cat(rec(REC.POLYLINE, w => { w.i(0x7fffffff); w.p(0, 0); })));
ok(r.items.length === 0 && r.skipped[REC.POLYLINE] === 1, 'hostile count');
// truncated stream: what was read, no throw
const full = cat(rec(REC.CIRCLE, w => { w.p(0, 0); w.d(1); w.p(0, 0, 1); }), rec(REC.CIRCLE, w => { w.p(5, 5); w.d(1); w.p(0, 0, 1); }));
r = rd(full.subarray(0, full.length - 10));
ok(r.items.length === 1 && r.truncated === true, 'truncated');
ok(rd(new Uint8Array(0)).items.length === 0 && rd(new Uint8Array([1, 2, 3])).items.length === 0, 'tiny/empty');
// header accepted
const body = cat(rec(REC.CIRCLE, w => { w.p(0, 0); w.d(1); w.p(0, 0, 1); }));
const hdr = Buffer.alloc(8); hdr.writeUInt32LE(body.length + 8, 0); hdr.writeUInt32LE(1, 4);
ok(rd(new Uint8Array(Buffer.concat([hdr, body]))).items.length === 1, 'header');
// DXF chunks give the same shapes as DWG bytes
const hex = Buffer.from(body).toString('hex').toUpperCase();
const dx = rd(proxyBytesFromDxf([[310, hex.slice(0, 20)], [310, hex.slice(20)], [92, 1]]));
ok(JSON.stringify(dx.items) === JSON.stringify(rd(body).items) && dx.items.length === 1, 'dxf == dwg');
// input untouched
const copy = Uint8Array.from(full); rd(full); ok(Buffer.compare(copy, full) === 0, 'bytes untouched');
console.log(`proxy-graphics: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
