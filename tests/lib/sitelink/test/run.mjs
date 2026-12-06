#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// Own cases for lib/sitelink (0.13 FX.720): hash, package round trip, untrusted input, diff, SiteBook states, conflict rule, 64-bit at 1e6 m offsets, store.
import * as L from '../index.js';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const throws = (n, fn, code) => { try { fn(); ok(n, false, 'did not throw'); } catch (e) { ok(n, e.code === code, e.code || e.message); } };

// FNV-1a 64 against BigInt
const fnvBig = (s) => { let h = 0xcbf29ce484222325n; for (const b of Buffer.from(s, 'latin1')) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; } return h.toString(16).padStart(16, '0'); };
for (const s of ['', 'a', 'foobar', 'ground|{"n":3}', 'x'.repeat(5000)]) ok('fnv64 ' + s.slice(0, 8), L.fnv64(s) === fnvBig(s), [L.fnv64(s), fnvBig(s)]);
ok('canon sorts keys', L.canon({ b: 1, a: [2, { d: 1, c: 2 }] }) === '{"a":[2,{"c":2,"d":1}],"b":1}');

const link = L.newLinkId();
ok('link id', L.isLinkId(link), link);
const mesh = (dx = 0) => L.encodeMesh({ pos: [0 + dx, 0, 0, 10 + dx, 0, 0, 0, 10, 1], idx: [0, 1, 2] });
const mk = (extra = {}) => L.makePackage({ link, rev: 1, from: 'civilcraft', units: 'ft', origin: { x: 1e6, y: 2e6, z: 100 }, objects: [{ id: 'ground', kind: 'ground', name: 'EG', data: mesh() }, ...(extra.objects || [])], ...extra, objects: [{ id: 'ground', kind: 'ground', name: 'EG', data: mesh(extra.dx || 0) }, ...(extra.objects || [])] });
const p1 = mk();
ok('package has owner + hash', p1.objects[0].owner === 'civilcraft' && /^[0-9a-f]{16}$/.test(p1.objects[0].hash));
const back = L.readPackage(L.packageText(p1));
ok('round trip: same objects and hashes', back.objects.length === 1 && back.objects[0].hash === p1.objects[0].hash && back.link === link && back.rev === 1);
ok('hash stable when package is rebuilt', mk().objects[0].hash === p1.objects[0].hash);
ok('hash changes with the data', mk({ dx: 1 }).objects[0].hash !== p1.objects[0].hash);
// a hash written in the file is not believed
const forged = JSON.parse(L.packageText(p1)); forged.objects[0].hash = 'deadbeefdeadbeef';
ok('forged hash replaced', L.readPackage(forged).objects[0].hash === p1.objects[0].hash);

// untrusted input
throws('not json', () => L.readPackage('{nope'), 'sl.err.format');
throws('wrong format', () => L.readPackage({ format: 'x' }), 'sl.err.format');
throws('future version', () => L.readPackage({ ...forged, version: 99 }), 'sl.err.version');
throws('bad link', () => L.readPackage({ ...forged, link: '../x' }), 'sl.err.link');
throws('bad units', () => L.readPackage({ ...forged, units: 'yd' }), 'sl.err.units');
throws('bad origin', () => L.readPackage({ ...forged, origin: { x: 'a' } }), 'sl.err.origin');
{ const f = JSON.parse(JSON.stringify(forged)); f.objects[0].data.n = 5; throws('mesh size mismatch', () => L.readPackage(f), 'sl.err.mesh'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects[0].data.idx = L.encodeMesh({ pos: [0, 0, 0], idx: [0, 1, 99] }).idx; throws('index out of range', () => L.readPackage(f), 'sl.err.mesh'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects[0].data.pos = '!!!!'; throws('bad base64', () => L.readPackage(f), 'sl.err.mesh'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects[0].id = 'wall:../../x'; f.objects[0].kind = 'wall'; throws('bad object id', () => L.readPackage(f), 'sl.err.object'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects.push(JSON.parse(JSON.stringify(f.objects[0]))); throws('duplicate id', () => L.readPackage(f), 'sl.err.dup'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects = new Array(L.LIMITS.objects + 1).fill(f.objects[0]); throws('too many objects', () => L.readPackage(f), 'sl.err.objects'); }
{ const f = JSON.parse(JSON.stringify(forged)); f.objects.push({ id: 'bldg:abc', kind: 'bldg', name: 'B', data: { ring: [[0, 0], [1, 0], [1, 1]], z: 0, name: 'B' } }); ok('an object the sender does not own is dropped', L.readPackage(f).objects.length === 1); }
throws('ring too long', () => L.makePackage({ link, from: 'bimcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, objects: [{ id: 'site', kind: 'site', data: { ring: new Array(L.LIMITS.ring + 1).fill([0, 0]) } }] }), 'sl.err.ring');
ok('control characters cleaned from names', L.readPackage(L.packageText(L.makePackage({ link, from: 'civilcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, objects: [{ id: 'ground', kind: 'ground', name: 'a\u0000b\nc', data: mesh() }] }))).objects[0].name === 'a b c');

// 64-bit survives at 1e6 m offsets
{
  const x = 1234567.123456789, y = 7654321.987654321, z = 1.000000000001;
  const m = L.decodeMesh(L.encodeMesh({ pos: [x, y, z, x + 1, y, z, x, y + 1, z], idx: [0, 1, 2] }));
  ok('Float64 kept to the last bit', m.pos[0] === x && m.pos[1] === y && m.pos[2] === z, [m.pos[0], m.pos[1]]);
  const pk = L.readPackage(L.packageText(L.makePackage({ link, from: 'civilcraft', units: 'm', origin: { x: 1e6, y: 2e6, z: 0 }, objects: [{ id: 'ground', kind: 'ground', data: L.encodeMesh({ pos: [x, y, z, x + 1, y, z, x, y + 1, z], idx: [0, 1, 2] }) }] })));
  ok('...through a whole package', L.decodeMesh(pk.objects[0].data).pos[0] === x && pk.origin.x === 1e6);
}
{ // a big one is quick
  const n = 300000, pos = new Float64Array(n * 3).map((_, i) => i * 0.37), idx = new Uint32Array(300).map((_, i) => i % n);
  const t0 = Date.now(); const d = L.encodeMesh({ pos, idx }); const dec = L.decodeMesh(d); const h = L.objectHash({ kind: 'ground', data: d });
  ok('300k points encode + decode + hash', dec.pos[n * 3 - 1] === pos[n * 3 - 1] && h.length === 16, Date.now() - t0);
}

// diff + book
const book = new L.SiteBook([], { link });
let r = book.receive(p1);
ok('first package: one added', r.added === 1 && book.get('ground').state === 'changed-there');
book.applied(p1, new Map([['ground', 'guid-1']]));
ok('applied: linked at the hash', book.get('ground').state === 'linked' && book.get('ground').hash === p1.objects[0].hash && book.get('ground').local === 'guid-1' && book.meta.rev === 1);
ok('same package again: nothing to do', book.receive({ ...p1 }) === null);
const p2 = mk({ rev: 2, dx: 3 });
ok('diff changed', L.diff(book, p2).changed.length === 1);
r = book.receive(p2);
ok('newer package: one changed', r.changed === 1 && book.summary().changed === 1 && book.get('ground').state === 'changed-there');
book.applied(p2);
ok('applied again', book.get('ground').state === 'linked' && book.meta.rev === 2);
const p3 = L.makePackage({ link, rev: 3, from: 'civilcraft', units: 'ft', origin: p1.origin, objects: [] });
r = book.receive(p3);
ok('object gone in the owner: removed-there', r.removed === 1 && book.get('ground').state === 'removed-there');
book.applied(p3);
ok('removed row dropped after apply', book.get('ground') === null);
throws('another link refused', () => book.receive({ ...p3, link: 'zzzzzzzzzzzz' }), 'sl.err.otherlink');
// objects the other app owns are never deleted by a package
{
  const b = new L.SiteBook([{ id: 'bldg:abc', kind: 'bldg', owner: 'bimcraft', hash: 'h', rev: 1, local: 'g', state: 'linked' }], { link });
  const d = L.diff(b, p1);
  ok('a package never removes the other app\'s objects', d.removed.length === 0);
}

// conflict: owner wins, lost kept, restore
{
  const wallPkg = (t, rev) => L.makePackage({ link, rev, from: 'civilcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, objects: [{ id: 'wall:p1:0', kind: 'wall', data: { path: [[0, 0], [5, 0]], outer: [[0, 0.2], [5, 0.2]], top: [3, 3], bottom: [0, 0], thickness: t, pad: 'p1', edge: 0, length: 5, maxH: 3 } }] });
  const b = new L.SiteBook([], { link });
  const w1 = wallPkg(0.2, 1); b.receive(w1); b.applied(w1);
  const ch = L.makeChange({ link, id: 'wall:p1:0', baseHash: b.get('wall:p1:0').hash, from: 'bimcraft', set: { thickness: 0.3 } });
  b.changedHere(ch);
  ok('changed-here', b.get('wall:p1:0').state === 'changed-here');
  const w2 = wallPkg(0.25, 2); b.receive(w2);
  ok('both changed: owner wins, lost kept', b.get('wall:p1:0').state === 'changed-there' && b.get('wall:p1:0').lost.length === 1 && b.get('wall:p1:0').lost[0].set.thickness === 0.3);
  b.applied(w2);
  ok('lost survives apply', b.get('wall:p1:0').lost.length === 1 && b.get('wall:p1:0').state === 'linked');
  const back2 = b.restore('wall:p1:0');
  ok('restore returns the change and empties lost', back2.set.thickness === 0.3 && b.get('wall:p1:0').lost.length === 0);
  b.changedHere(ch); b.refused('wall:p1:0', 'lot.zero');
  ok('refused → conflict with the owner\'s code', b.get('wall:p1:0').state === 'conflict' && b.get('wall:p1:0').pending.problem === 'lot.zero');
}
// changes
throws('change: field not allowed', () => L.makeChange({ link, id: 'wall:p1:0', from: 'bimcraft', set: { height: 1 } }), 'sl.err.notallowed');
throws('change: kind has none', () => L.makeChange({ link, id: 'ground', from: 'bimcraft', set: { x: 1 } }), 'sl.err.notallowed');
throws('change: empty', () => L.makeChange({ link, id: 'lot:a', from: 'bimcraft', set: {} }), 'sl.err.empty');
ok('change round trip', L.readChange(JSON.stringify(L.makeChange({ link, id: 'lot:a', from: 'bimcraft', set: { angle: 60, region: 'uk-surrey', boundary: [[0, 0], [1, 0], [1, 1]] } }))).set.angle === 60);

// store + channel
{
  const s = L.memoryStore(), posted = [], ch = { post: (m) => posted.push(m), on() {}, close() {} };
  await L.publish(s, ch, p1);
  ok('publish stores and tells', (await s.get('package', L.packageKey(link, 'civilcraft'))).rev === 1 && posted[0].type === 'package');
  await L.sendChange(s, ch, L.makeChange({ link, id: 'lot:a', from: 'bimcraft', set: { angle: 45 } }));
  await L.sendChange(s, ch, L.makeChange({ link, id: 'lot:a', from: 'bimcraft', set: { angle: 30 } }));
  const got = await L.takeChanges(s, link);
  ok('a second change for one object replaces the first; taking empties', got.length === 1 && got[0].set.angle === 30 && (await L.takeChanges(s, link)).length === 0);
}
// replies: the owner's answers travel with its next package; a refusal turns the row to conflict
{
  const b = new L.SiteBook([], { link }), lotPkg = (rev, replies = []) => L.makePackage({ link, rev, from: 'civilcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, replies, objects: [{ id: 'lot:pk1', kind: 'lot', data: { boundary: [[0, 0], [10, 0], [10, 10]], opts: { angle: 90, traffic: 'two', region: 'us', stallW: 2.7, stallL: 5.5, aisleW: 7 }, stalls: [], counts: { s: 0, a: 0, v: 0, total: 0 }, table: { region: 'us', read: false, source: '' } } }] });
  const a = lotPkg(1); b.receive(a); b.applied(a);
  b.changedHere(L.makeChange({ link, id: 'lot:pk1', from: 'bimcraft', set: { region: 'uk-surrey' } }));
  const again = L.readPackage(L.packageText(lotPkg(2, [{ id: 'lot:pk1', ok: false, problems: ['lot.zero'] }])));
  ok('replies survive the file', again.replies.length === 1 && again.replies[0].problems[0] === 'lot.zero');
  b.receive(again);
  ok('a refusal in replies: conflict with the owner\'s code', b.get('lot:pk1').state === 'conflict' && b.get('lot:pk1').pending.problem === 'lot.zero', b.get('lot:pk1'));
  {
  const b2 = new L.SiteBook([], { link }); const a2 = lotPkg(1); b2.receive(a2); b2.applied(a2);
  b2.changedHere(L.makeChange({ link, id: 'lot:pk1', from: 'bimcraft', set: { region: 'uk-surrey' } }));
  const taken = lotPkg(2, [{ id: 'lot:pk1', ok: true, problems: [] }]);
  const changedLot = L.makePackage({ link, rev: 2, from: 'civilcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, replies: [{ id: 'lot:pk1', ok: true, problems: [] }], objects: [{ id: 'lot:pk1', kind: 'lot', data: { ...taken.objects[0].data, opts: { ...taken.objects[0].data.opts, region: 'uk-surrey' } } }] });
  b2.receive(changedLot);
  ok('an accepted change is not a lost change', b2.get('lot:pk1').lost.length === 0 && b2.get('lot:pk1').state === 'changed-there', b2.get('lot:pk1'));
}
{
  const b3 = new L.SiteBook([], { link }); const a3 = lotPkg(1); b3.receive(a3); b3.applied(a3);
  b3.changedHere(L.makeChange({ link, id: 'lot:pk1', from: 'bimcraft', set: { angle: 45 }, now: '2026-12-03T10:00:00.000Z' }));
  const old = L.makePackage({ link, rev: 2, from: 'civilcraft', units: 'm', origin: { x: 0, y: 0, z: 0 }, now: '2026-12-03T09:00:00.000Z', replies: [{ id: 'lot:pk1', ok: true, problems: [] }], objects: a3.objects.map((o) => ({ id: o.id, kind: o.kind, name: o.name, data: o.data })) });
  b3.receive(old);
  ok('an answer older than the waiting change does not clear it', b3.get('lot:pk1').state === 'changed-here', b3.get('lot:pk1').state);
}
ok('replies cleaned: a bad id is dropped', L.readPackage(L.packageText({ ...lotPkg(3), replies: [{ id: '../x', ok: true }] })).replies.length === 0);
}
ok('package key per sender', L.packageKey(link, 'civilcraft') !== L.packageKey(link, 'bimcraft'));
ok('psetRows', L.psetRows({ link, rev: 2, from: 'civilcraft' })[0][1] === link);
console.log(`sitelink: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
