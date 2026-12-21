#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-restore-pc.mjs — 0.14 MW.357: partcraft/dev/restore-pc.js (restore points of a part) on the store it shares with ModelCraft
 * (cadcraft/dev/restore-core.js): add, rename, remove, the limits with their codes, the round trip through the part file, bringing a
 * point back in place as one undo step with the points kept, automatic points dropped before named ones, an old file without points.
 *   node tools/partcraft-test/test-restore-pc.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { partModules } from '../cli/headless/part.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dev = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/partcraft/dev', f)).href);
const m = await partModules();
const I = await dev('i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await dev('sketch.js'), R = await dev('restore-pc.js'), RC = R.RC;
const P = m.P;

let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ok   ' + msg); } else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };

const part = P.newPart('Block');
const bs = S.newSketch(); S.addRect(bs, [0, 0], [100, 60]);
const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bs });
P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 10 });
const nA = part.features.length;

console.log('\n== an old part has no points and opens unchanged');
ok(R.readData(part).list.length === 0 && !part.addonData, 'no points, no add-on data');
const plain = P.toJSON(part);
ok(!/restorepoints/.test(plain), 'the file of a part without points does not mention them');
ok(P.readPart(plain).features.length === nA, 'it opens as before');

console.log('\n== add, list, rename, remove');
const pA = await R.makePoint(part, 'A', { img: 'data:image/jpeg;base64,/9j/AAAA', at: 1000 });
ok(R.addTo(part, pA).ok, 'point A added');
ok(R.readData(part).list[0].img === pA.img && R.readData(part).list[0].name === 'A', 'the picture and the name are kept');
ok(!/restorepoints/.test(await RC.unpackSnapshot(pA.z)), 'a point does not hold the points');
const fs2 = P.addFeature(part, 'fillet', { edges: [], radius: 1 });   // a second change after A
const pB = await R.makePoint(part, 'B', { at: 2000 });
ok(R.addTo(part, pB).ok && R.readData(part).list.map((p) => p.name).join() === 'A,B', 'point B added after A');
R.rename(part, pB.id, 'B2');
ok(R.readData(part).list[1].name === 'B2', 'renamed');
const pC = await R.makePoint(part, 'C', { at: 3000 });
R.addTo(part, pC); R.remove(part, pC.id);
ok(R.readData(part).list.length === 2, 'removed');

console.log('\n== the round trip through the file');
const file = P.toJSON(part);
const back = P.readPart(file);
ok(R.readData(back).list.length === 2 && R.readData(back).list[0].z === pA.z, 'both points are in the reopened part');
ok(R.readData(back).list[0].img === pA.img, 'the picture came back');

console.log('\n== restore in place: one step, the points stay');
const hist = new P.History();
const before = part.features.length;
hist.push(part, 'Restore: A');
R.putBack(part, await R.textOf(R.readData(part).list[0]));
ok(part.features.length === nA && nA < before, `the part is as A was (${before} → ${part.features.length} features)`);
ok(R.readData(part).list.length === 2, 'both points are still listed');
const u = hist.undo(part);
ok(u && u.label === 'Restore: A' && part.features.length === before, 'one Undo brings the later state back', { label: u?.label, n: part.features.length });
ok(R.readData(part).list.length === 2, 'the points are still listed after Undo');
hist.redo(part);
ok(part.features.length === nA, 'Redo restores again');

console.log('\n== limits, with codes');
const small = { maxPoints: 3, maxTotal: 1000 };
let list = [];
for (let i = 0; i < 3; i++) { const r = RC.addPoint(list, { id: 'n' + i, name: 'n' + i, at: i, bytes: 1, z: 'AAAA' }, small); ok(r.ok, 'named point ' + i + ' fits'); list = r.list; }
const over = RC.addPoint(list, { id: 'x', name: 'x', at: 9, bytes: 1, z: 'AAAA' }, small);
ok(!over.ok && over.code === 'restore.err.count' && over.list.length === 3, 'a 4th named point is refused with its code, nothing dropped');
const fat = RC.addPoint([], { id: 'f', name: 'f', at: 1, bytes: 1, z: 'A'.repeat(1001) }, small);
ok(!fat.ok && fat.code === 'restore.err.size', 'a point over the size limit is refused with its code');
const pic = RC.addPoint([], { id: 'g', name: 'g', at: 1, bytes: 1, z: 'A'.repeat(600), img: 'data:image/jpeg;base64,' + 'A'.repeat(500) }, small);
ok(!pic.ok && pic.code === 'restore.err.size', 'the picture counts in the size');

console.log('\n== automatic points go first');
let mix = RC.addPoint([], { id: 'a1', name: 'auto 1', at: 1, bytes: 1, z: 'AAAA', auto: true }, small).list;
mix = RC.addPoint(mix, { id: 'n1', name: 'kept', at: 2, bytes: 1, z: 'AAAA' }, small).list;
mix = RC.addPoint(mix, { id: 'a2', name: 'auto 2', at: 3, bytes: 1, z: 'AAAA', auto: true }, small).list;
const more = RC.addPoint(mix, { id: 'a3', name: 'auto 3', at: 4, bytes: 1, z: 'AAAA', auto: true }, small);
ok(more.ok && more.dropped === 1 && !more.list.some((p) => p.id === 'a1') && more.list.some((p) => p.id === 'n1'), 'the oldest automatic point goes, the named one stays');
const allNamed = RC.addPoint(list, { id: 'a9', name: 'auto', at: 5, bytes: 1, z: 'AAAA', auto: true }, small);
ok(!allNamed.ok && allNamed.list.length === 3, 'with only named points an automatic one is refused: no named point is dropped');
ok(!('auto' in RC.renamePoint(more.list, 'a2', 'mine').find((p) => p.id === 'a2')), 'a renamed automatic point becomes a named one');
// in the part: the limit stopping an automatic point is noted
const pf = P.newPart('Full');
for (let i = 0; i < R.LIMITS.maxPoints; i++) R.addTo(pf, { id: 'k' + i, name: 'k' + i, at: i + 1, bytes: 1, z: 'AAAA' });
const stop = R.addTo(pf, { id: 'z', name: 'z', at: 777, bytes: 1, z: 'AAAA', auto: true });
ok(!stop.ok && R.readData(pf).stopped === 777, 'the part notes when the limit stopped an automatic point');
ok(R.readData(pf).list.length === R.LIMITS.maxPoints, 'and still has all its named points');

console.log('\n== an untrusted file keeps only well-formed points');
const dirty = RC.cleanList([{ id: 'a', name: 'b', at: 1, z: 'AAAA', img: 'javascript:alert(1)' }, { id: 'b', name: 'c', at: 'x', z: 'AA' }, null, 5, { id: 'c', name: 'd', at: 1, z: 'AAAA', img: 'data:image/jpeg;base64,AAAA', auto: true }]);
ok(dirty.length === 2 && !dirty[0].img && dirty[1].img && dirty[1].auto === true, 'bad picture dropped, bad rows dropped');

console.log('\n== MW.731: the file text without the points');
{
  const q = P.readPart(plain);
  R.addTo(q, await R.makePoint(q, 'one', { at: 1 }));
  R.addTo(q, await R.makePoint(q, 'two', { at: 2 }));
  R.addTo(q, await R.makePoint(q, 'three', { at: 3 }));
  q.addonData.other = { keep: 1 };
  const full = P.toJSON(q);
  const cut = R.stripPoints(full);
  ok(cut.n === 3 && cut.size === JSON.stringify(q.addonData.restorepoints.list).length, 'count and size of what is left out', { n: cut.n, size: cut.size });
  ok(cut.text.length < full.length - cut.size + 50 && !/restorepoints/.test(cut.text), 'the text is lighter and holds no points');
  const a = P.readPart(full), b = P.readPart(cut.text);
  delete a.addonData.restorepoints;
  ok(P.toJSON(a) === P.toJSON(b), 'the part is equal, other add-on data stays');
  ok(b.addonData.other.keep === 1, 'another add-on keeps its data');
  const none = R.stripPoints(plain);
  ok(none.n === 0 && none.text === plain, 'a file with no points is left as it is');
  for (const bad of ['junk', 5, null, { list: 'x' }, [1]]) {
    const j = JSON.parse(plain); j.addonData = { restorepoints: bad };
    const c = R.stripPoints(JSON.stringify(j));
    ok(c && c.n === 0 && P.readPart(c.text).features.length === nA, 'a broken points entry does not stop the open: ' + JSON.stringify(bad));
  }
  const au = JSON.parse(full); au.addonData.restorepoints.auto = true;
  ok(R.readData(P.readPart(R.stripPoints(JSON.stringify(au)).text)).auto === true, 'the "a point at every save" switch stays');
  ok(R.stripPoints('{"format":"partcraft-assembly"}') === null && R.stripPoints('not json') === null, 'other files are refused');
  // Remove all as one undo step (the window pushes, then writes an empty list)
  const h2 = new P.History();
  h2.push(q, 'Remove all restore points');
  R.writeData(q, { list: [], auto: false, stopped: 0 });
  ok(R.readData(q).list.length === 0 && q.addonData.other.keep === 1, 'all points removed');
  h2.undo(q);
  ok(R.readData(q).list.length === 3, 'Undo brings them back');
}

console.log('\n== MW.1025: several points at once');
{
  const q = P.readPart(plain);
  for (const n of ['a', 'b', 'c', 'd']) R.addTo(q, await R.makePoint(q, n, { at: 1 }));
  const ids = () => R.readData(q).list.map((p) => p.id);
  const [a, b, c, d] = ids(), list = R.readData(q).list;
  ok(RC.removePoints(list, [b]).map((p) => p.name).join() === 'a,c,d', 'one');
  ok(RC.removePoints(list, new Set([a, c])).map((p) => p.name).join() === 'b,d', 'several, the others in order');
  ok(RC.removePoints(list, [a, b, c, d]).length === 0, 'all');
  ok(RC.removePoints(list, ['nope']).length === 4 && list.length === 4, 'unknown ids are ignored, the list given is not changed');
  q.addonData.restorepoints.stopped = 9;
  const before = RC.pointsBytes(R.readData(q).list), gone = RC.pointsBytes(list.filter((p) => p.id === b || p.id === d));
  const h3 = new P.History();
  h3.push(q, 'Delete 2 restore points');
  R.removeMany(q, [b, d, 'nope']);
  ok(R.readData(q).list.map((p) => p.name).join() === 'a,c' && R.readData(q).stopped === 0, 'removeMany removes them and clears stopped');
  ok(before - RC.pointsBytes(R.readData(q).list) === gone, 'the size freed is pointsBytes before minus after', { before, gone });
  h3.undo(q);
  ok(ids().join() === [a, b, c, d].join(), 'one Undo brings them back');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
