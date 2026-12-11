#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-refpic-pc.mjs: 0.14 MW.206: reference pictures in a PartCraft part file (refpic-file.js + part.js): kept on save and open, version 9
 * (a released PartCraft refuses it), an older file opens as before, a damaged list is cleaned, one undo step a change without copying the
 * picture. No kernel, no browser.
 *   node tools/partcraft-test/test-refpic-pc.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '../../public_html/assets/apps/partcraft/');
const DEV = APP + 'dev/';
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js');
const R = await import(DEV + 'refpic.js');
const F = await import(DEV + 'refpic-file.js');

const TOP = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };   // PartCraft's Top plane
const png = 'data:image/png;base64,' + 'A'.repeat(200_000);
const mk = (id, img, data = png) => ({ ...R.newPic({ id, name: 'bracket ' + id, data, iw: 400, ih: 300, plane: R.planeFrame(TOP.o, TOP.n, TOP.x), width: 100, center: [10, 20] }), img });

console.log('== the list in the part');
const part = P.newPart('T');
ok(!F.usesRefPics(part) && F.picsOf(part).length === 0, 'a new part has none');
ok(P.fileVersion(part) === 2 && !/refpic/.test(P.toJSON(part)), 'a part without pictures is written as before (version 2)');
F.setPics(part, [mk('r1', 'i1'), mk('r2', 'i2')]);
ok(part.refpics.length === 2 && part.refpicData.length === 2 && part.refpics[0].data === undefined, 'placements and picture data are kept apart');
const text = P.toJSON(part);
ok(JSON.parse(text).version === 9 && P.fileVersion(part) === 9, 'a part with pictures says version 9');
const back = P.readPart(text);
ok(F.picsOf(back).length === 2 && F.picsOf(back)[0].data === png && F.picsOf(back)[0].width === 100 && F.picsOf(back)[0].cx === 10 && F.picsOf(back)[0].cy === 20, 'saved and opened: same pictures, place and size');
ok(JSON.stringify(back.refpics[0].plane) === JSON.stringify(part.refpics[0].plane), 'the plane is the same, bit for bit');
ok(F.takeDropped() === 0, 'nothing dropped');
const cur = APP + 'current/part.js';
if (fs.existsSync(cur)) {
  const released = Number(/export const VERSION = (\d+)/.exec(fs.readFileSync(cur, 'utf8'))?.[1]);
  ok(released < 9, 'the released reader (version ' + released + ') is below 9: it refuses the file and does not drop the pictures');
}

console.log('== an older file and a damaged list');
const old = P.readPart(JSON.stringify({ format: JSON.parse(text).format, version: 2, name: 'old', features: [] }));
ok(!('refpics' in old) && !('refpicData' in old), 'an older file opens with no new keys');
const bad = JSON.parse(text);
bad.refpics.push({ ...bad.refpics[0] }, { ...bad.refpics[0], id: 'r3', img: 'gone' }, { ...bad.refpics[0], id: 'r4', width: -1 }, null, 7);
bad.refpics[1].plane = { o: [0, 0, 0], n: [0, 0, 0], x: [1, 0, 0] };
const cleaned = P.readPart(JSON.stringify(bad));
ok(cleaned.refpics.length === 1 && cleaned.refpics[0].id === 'r1' && cleaned.refpicData.length === 1, 'twice the same id, no data, a bad width, a bad plane, junk: left out, with their data');
ok(F.takeDropped() === 6 && F.takeDropped() === 0, 'the count of those left out is told once');
bad.refpics = 'nonsense';
ok(!('refpics' in P.readPart(JSON.stringify(bad))), 'a list that is not a list opens the part without pictures');
const script = JSON.parse(text); script.refpicData[0].data = 'data:text/html;base64,AAAA';
ok(P.readPart(JSON.stringify(script)).refpics.length === 1, 'data that is not a png, jpeg or webp is left out');

console.log('== undo');
const doc = P.readPart(text);
const h = new P.History();
h.push(doc, 'move picture');
F.setPics(doc, F.picsOf(doc).map((p) => (p.id === 'r1' ? R.moveBy(p, [0, 0, 0], [5, 0, 0]) : p)));
h.push(doc, 'delete picture');
const moveBytes = h.bytes;
F.setPics(doc, F.picsOf(doc).filter((p) => p.id !== 'r2'));
h.settle(doc);
ok(moveBytes < 5000, 'a move costs little: the picture itself is not copied (' + moveBytes + ' bytes)');
ok(h.bytes - moveBytes < 450_000, 'a delete holds one copy of that picture (' + (h.bytes - moveBytes) + ' bytes, two a character)');
h.undo(doc);
ok(F.picsOf(doc).length === 2 && F.picsOf(doc)[1].data === png, 'undo brings the deleted picture back with its data');
h.undo(doc);
ok(F.picsOf(doc)[0].cx === 10, 'undo takes the move back');
h.redo(doc);
ok(F.picsOf(doc)[0].cx === 15, 'redo moves it again');
F.setPics(doc, []);
ok(!('refpics' in doc) && !('refpicData' in doc) && P.fileVersion(doc) === 2, 'the last picture removed: both keys go, version 2 again');

console.log('== scale from a known distance, on the Top plane');
const pic = mk('r9', 'i9');
const A = R.picToWorld(pic, 100, 150), B = R.picToWorld(pic, 300, 150);
const s = R.scaleBy2(pic, A, B, 50).pic;
const d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
ok(Math.abs(d(R.picToWorld(s, 100, 150), R.picToWorld(s, 300, 150)) - 50) < 1e-12, 'the two points are 50 mm apart');
ok(d(R.picToWorld(s, 100, 150), A) < 1e-12, 'the first one stayed where it was');
ok(Math.abs(R.picToWorld(s, 100, 150)[1]) < 1e-12, 'still in the Top plane');

console.log('== a straightened picture keeps the typed proportions');
const { straightSide, lengthMm } = await import(DEV + 'refpic-pc.js');
for (const [w, hh, most] of [[210, 297, 600], [297, 210, 2048], [6000, 4000, 1000], [215.9, 279.4, 2048]]) {
  const m = straightSide(w, hh, most), img = { w: 4, h: 4, data: new Uint8ClampedArray(64) };
  const out = R.rectify(img, [[0, 0], [4, 0], [4, 4], [0, 4]], w, hh, { maxPx: m });
  const got = w * out.h / out.w;
  ok(m <= most && m >= most / 2 && Math.abs(got - hh) < 1e-9 * hh, `${w} x ${hh}: ${out.w} x ${out.h} px reads back ${got}`);
}
ok(lengthMm('50') === 50 && lengthMm('29,7 cm') === 297 && lengthMm('2 in') === 50.8 && Number.isNaN(lengthMm('-3')) && Number.isNaN(lengthMm('x')), 'typed lengths: mm, cm with a comma, inches; no minus, no words');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
