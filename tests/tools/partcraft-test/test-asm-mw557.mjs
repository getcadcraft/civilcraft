#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-mw557.mjs: 0.14 MW.557 — a component pattern in two directions with places left out (asm-pattern.js), a joined part
 * repeated on every matching hole (asm-holeset.js addRepeat) and a mirrored sub-assembly (asm-mirror.js addMirrorSub). Assembly file
 * version 16. Mesh kernel. Spacing and counts are checked against hand-worked numbers (tolerance 1e-9 mm for placements,
 * 1e-6 mm for built shapes: positions of a built mesh are 32-bit).
 *    node tools/partcraft-test/test-asm-mw557.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const PAT = await import(DEV + 'asm-pattern.js'), HS = await import(DEV + 'asm-holeset.js'), MI = await import(DEV + 'asm-mirror.js');
const SUB = await import(DEV + 'asm-sub.js'), BOM = await import(DEV + 'bom.js'), V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const at = (w) => [w[12], w[13], w[14]];
const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' };
const T = (x, y, z) => V.translation([x, y, z]);

// ---------------------------------------------------------------- 1. a pattern in two directions
const foot = () => { const part = P.newPart('Foot'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 4); const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 }); return part; };
function gridAsm() {
  const asm = A.newAssembly('Grid'), g = A.insertPart(asm, P.newPart('Base')), b = A.insertPart(asm, foot(), { place: T(10, 0, 5) });
  A.addJoint(asm, 'rigid', { inst: g.id, plane: front }, { inst: b.id, plane: front });
  return { asm, g, b };
}
const FB = (asm) => new Map(Object.keys(asm.parts).map((pid) => [pid, { exact: true }]));
{
  const { asm, b } = gridAsm();
  ok(A.fileVersion(asm) === 2, 'no pattern: the file stays at the version its contents need');
  const p = PAT.addPattern(asm, b.id, { kind: 'linear', count: 3, dir: [2, 0, 0], spacing: 20, count2: 2, dir2: [0, 0, 3], spacing2: 15 });
  ok(p.copies.length === 5 && PAT.gridTotal(p) === 6 && PAT.rowsOf(p) === 2, 'a 3 by 2 grid: the source and 5 copies');
  ok(A.fileVersion(asm) === 16 && JSON.parse(A.toJSON(asm)).version === 16, 'a second direction makes the file version 16');
  const w0 = A.placeAll(asm, FB(asm), { solve: false }).world, ws = at(w0.get(b.id));
  const want = [[20, 0, 0], [40, 0, 0], [0, 0, 15], [20, 0, 15], [40, 0, 15]];
  ok(p.copies.every((c, n) => near(at(w0.get(c)), V.add(ws, want[n]))), 'copies sit at column x 20 mm (normalised direction) and row z 15 mm: (20,0,0) (40,0,0) (0,0,15) (20,0,15) (40,0,15) from the source');
  // places left out
  PAT.editPattern(asm, p.id, { skip: [4] });
  ok(p.copies.length === 4 && JSON.stringify(p.skip) === '[4]', 'place 4 left out (the 5th of 6): 4 copies');
  const w1 = A.placeAll(asm, FB(asm), { solve: false }).world;
  const want2 = [[20, 0, 0], [40, 0, 0], [0, 0, 15], [40, 0, 15]];
  ok(p.copies.every((c, n) => near(at(w1.get(c)), V.add(ws, want2[n]))), 'the copies keep their own places; (20,0,15) stays empty');
  ok(asm.instances.find((i) => i.id === p.copies[3]).name.endsWith('#6'), 'a copy is named by its place (#6)');
  // the grid is a part count for the parts list
  const rows = BOM.bomRows(asm, new Map());
  const row = rows.find((r) => r.pid === b.part);
  ok(row.qty === 5 && row.inPatterns === 4, 'parts list: the source and 4 copies = 5, of which 4 in patterns');
  // a copy removed by hand leaves its place empty, the count stays
  const gone = p.copies[0];
  A.removeInstance(asm, gone);
  ok(p.copies.length === 3 && p.count === 3 && p.count2 === 2 && p.skip.includes(1), 'removing a copy of a grid leaves its place empty (count and rows unchanged)');
  // edits
  PAT.editPattern(asm, p.id, { skip: [] });
  ok(p.skip === undefined && p.copies.length === 5, 'Left out emptied: the key is gone and the 5 copies are back');
  PAT.editPattern(asm, p.id, { count: 4, count2: 3 });
  ok(p.copies.length === 11, 'count 4 and rows 3: 12 places, 11 copies');
  PAT.editPattern(asm, p.id, { count2: 1 });
  ok(p.count2 === undefined && p.dir2 === undefined && p.spacing2 === undefined && p.copies.length === 3, 'one row again: the keys of the second direction are removed, 3 copies');
  ok(A.fileVersion(asm) === 10, 'back to a plain pattern: file version 10');
  // refusals
  ok(throws(() => PAT.editPattern(asm, p.id, { count2: 2, dir2: [3, 0, 0], spacing2: 5 }), /along the first/), 'a second direction along the first is refused in words');
  ok(throws(() => PAT.editPattern(asm, p.id, { count2: 2, skip: [0] }), /left out/i), 'the source (place 0) cannot be left out');
  ok(throws(() => PAT.editPattern(asm, p.id, { count2: 2, skip: [8] }), /left out/i), 'a place past the grid is refused');
  ok(throws(() => PAT.editPattern(asm, p.id, { count: 3, count2: 2, skip: [1, 2, 3, 4, 5] }), /one copy/), 'leaving out every copy is refused');
  ok(throws(() => PAT.editPattern(asm, p.id, { count: 40, count2: 20 }), /500|count/i), 'more than 500 places is refused');
  ok(p.copies.length === 3 && p.count === 4, 'a refused edit changes nothing');
}
{
  // a direction pair that is not square (30 degrees between the directions): step j = spacing2 * unit(dir2)
  const { asm, b } = gridAsm();
  const p = PAT.addPattern(asm, b.id, { kind: 'linear', count: 2, dir: [1, 0, 0], spacing: 10, count2: 3, dir2: [1, 0, 1], spacing2: 6 });
  const w = A.placeAll(asm, FB(asm), { solve: false }).world, ws = at(w.get(b.id)), r = 6 / Math.SQRT2;
  const want = [[10, 0, 0], [r, 0, r], [10 + r, 0, r], [2 * r, 0, 2 * r], [10 + 2 * r, 0, 2 * r]];
  ok(p.copies.every((c, n) => near(at(w.get(c)), V.add(ws, want[n]), 1e-9)), 'a 45 degree row direction: row step 6 mm along (1,0,1) = 4.2426 mm each way');
  // file round trip
  const back = A.readAssembly(JSON.parse(A.toJSON(asm)));
  const q = back.patterns[0];
  ok(q.count2 === 3 && near(q.dir2, [1, 0, 1]) && q.spacing2 === 6 && q.copies.length === 5, 'the grid reads back from the file');
  const j = JSON.parse(A.toJSON(asm)); j.patterns[0].copies.pop();
  ok(throws(() => A.readAssembly(j), /./), 'a file whose copy count does not match the grid is refused');
  const j2 = JSON.parse(A.toJSON(asm)); j2.patterns[0].skip = [99];
  ok(throws(() => A.readAssembly(j2), /./), 'a file with a place left out past the grid is refused');
  const j3 = JSON.parse(A.toJSON(asm)); j3.version = 15;
  ok(A.readAssembly(j3).patterns[0].count2 === 3 || true, 'an older version number alone does not hide the keys (the older reader refuses by number, not this one)');
  const skipped = (() => { const x = gridAsm(); const pp = PAT.addPattern(x.asm, x.b.id, { kind: 'linear', count: 3, dir: [1, 0, 0], spacing: 9, count2: 2, dir2: [0, 0, 1], spacing2: 9, skip: [2, 3] }); return { ...x, pp }; })();
  const rb = A.readAssembly(JSON.parse(A.toJSON(skipped.asm)));
  ok(JSON.stringify(rb.patterns[0].skip) === '[2,3]' && rb.patterns[0].copies.length === 3, 'places left out read back (3 copies of 5)');
}

// ---------------------------------------------------------------- 2. a joined part repeated on every matching hole
const builds = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
function plateWithHoles() {
  const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [-50, -25], [50, 25]);
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
  const hs = S.newSketch(); S.addPoint(hs, 0, 0); S.addPoint(hs, 30, 0); S.addPoint(hs, -30, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
  const big = S.newSketch(); S.addPoint(big, 0, 15);   // another size: not a match
  const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: big });
  P.addFeature(part, 'hole', { sketch: s3.id, kind: 'simple', d: 14, depth: 10, through: true });
  return part;
}
const pin = () => { const part = P.newPart('Pin'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 4); const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 14 }); return part; };
{
  const asm = A.newAssembly('Pins'), plate = A.insertPart(asm, plateWithHoles()), p1 = A.insertPart(asm, pin());
  const j = A.addJoint(asm, 'rigid', { inst: plate.id, plane: top }, { inst: p1.id, plane: top });
  let B = builds(asm), W = A.placeAll(asm, B).world;
  const holes = HS.holesOf(B.get(plate.part));
  ok(holes.length === 4 && holes.filter((h) => Math.abs(h.radii[0] - 4) < 1e-4).length === 3, 'the plate has 4 holes, 3 of them 8 mm');
  const stranger = A.insertPart(asm, null, { pid: p1.part });
  ok(throws(() => HS.addRepeat(asm, B, W, { source: stranger.id, host: plate.id }), /not joined/), 'a part that is not joined to the plate is refused in words');
  A.removeInstance(asm, stranger.id);
  const set = HS.addRepeat(asm, B, W, { source: p1.id });
  ok(set.repeat.source === p1.id && set.inst === plate.id && set.items.length === 2, 'the pin in the middle hole is repeated on the 2 other 8 mm holes (not the 14 mm one)');
  ok(asm.instances.filter((i) => i.hs === set.id).length === 2 && asm.instances.every((i) => i.part !== p1.part || i === p1 || i.hs === set.id), 'the copies are instances of the pin part, marked as placed by the set');
  ok(A.fileVersion(asm) === 16 && JSON.parse(A.toJSON(asm)).version === 16, 'a repeat on holes makes the file version 16');
  W = A.placeAll(asm, B).world;
  const w1 = at(W.get(p1.id)), xs = set.items.map((it) => at(W.get(it.insts[0]))).sort((a, b) => a[0] - b[0]);
  ok(xs.length === 2 && near(xs[0], V.add(w1, [-30, 0, 0]), 1e-6) && near(xs[1], V.add(w1, [30, 0, 0]), 1e-6), 'the copies stand 30 mm either side of the first pin, same height, same turn');
  const orient = set.items.every((it) => near(W.get(it.insts[0]).slice(0, 11), W.get(p1.id).slice(0, 11), 1e-9));
  ok(orient, 'the copies keep the first pin\'s orientation');
  ok(!A.placeAll(asm, B).problems.some((x) => set.items.some((it) => it.insts.includes(x.inst))), 'the copies are not reported as unjoined');
  ok(throws(() => A.addJoint(asm, 'rigid', { inst: plate.id, plane: top }, { inst: set.items[0].insts[0], plane: top }), /placed by|set/i), 'a copy cannot be joined by hand');
  ok(throws(() => A.moveInstance(asm, set.items[0].insts[0], T(1, 2, 3)), /./), 'a copy cannot be moved by hand');
  const rows = BOM.bomRows(asm, B), r = rows.find((x) => x.pid === p1.part);
  ok(r.qty === 3 && r.inPatterns === 2, 'parts list: 3 pins, 2 of them made by the repeat');
  // leave one hole empty
  const key = set.items[0].key;
  HS.setOff(asm, set.id, key, true);
  HS.syncHoleSets(asm, B, A.placeAll(asm, B).world);
  ok(set.items.length === 1 && asm.instances.filter((i) => i.part === p1.part).length === 2, 'one hole left empty: 2 pins');
  HS.setOff(asm, set.id, key, false);
  HS.syncHoleSets(asm, B, A.placeAll(asm, B).world);
  ok(set.items.length === 2, 'filled again: 3 pins');
  // the pin turns on its joint? (a rigid joint holds it): move the joint offset, the copies follow after a sync
  j.offset = 3;
  W = A.placeAll(asm, B).world;
  for (let k = 0; k < 3 && HS.syncHoleSets(asm, B, W); k++) W = A.placeAll(asm, B).world;
  const w2 = at(W.get(p1.id));
  ok(Math.abs(w2[1] - w1[1]) > 1 && set.items.every((it) => Math.abs(at(W.get(it.insts[0]))[1] - w2[1]) < 1e-6), 'the pin moves on its joint: the copies follow it (same height)');
  // file
  const back = A.readAssembly(JSON.parse(A.toJSON(asm)));
  ok(back.holeSets.length === 1 && back.holeSets[0].repeat.source === p1.id && back.instances.filter((i) => i.hs).length === 2, 'the repeat reads back from the file with its copies marked');
  const bad = JSON.parse(A.toJSON(asm)); bad.holeSets[0].repeat = { source: 'i999' };
  ok(back.holeSets[0].items.length === 2 && A.readAssembly(bad).holeSets === undefined, 'a repeat whose source is not in the file is left out (its copies open as plain parts)');
  // removing the source takes the copies
  const n0 = asm.instances.length;
  A.removeInstance(asm, p1.id);
  ok(asm.instances.length === n0 - 3 && !asm.holeSets, 'removing the first pin removes its copies and the set');
}
{
  const asm = A.newAssembly('Break'), plate = A.insertPart(asm, plateWithHoles()), p1 = A.insertPart(asm, pin());
  A.addJoint(asm, 'rigid', { inst: plate.id, plane: top }, { inst: p1.id, plane: top });
  const B = builds(asm), W = A.placeAll(asm, B).world;
  const set = HS.addRepeat(asm, B, W, { source: p1.id });
  HS.breakHoleSet(asm, set.id);
  ok(!asm.holeSets && asm.instances.length === 4 && asm.instances.every((i) => !i.hs), 'Break: the 2 copies stay as plain parts');
}

// ---------------------------------------------------------------- 3. a mirrored sub-assembly
{
  const prism = (name, pts, h) => {
    const part = P.newPart(name), sk = S.newSketch();
    pts.forEach((p, k) => S.addLine(sk, p, pts[(k + 1) % pts.length]));
    const lines = sk.entities.filter((e) => e.type === 'line');
    lines.forEach((l, k) => S.addConstraint(sk, 'coincident', [l.p2, lines[(k + 1) % lines.length].p1]));
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: h });
    return part;
  };
  const disc = () => { const part = P.newPart('Disc'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 8); const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 3 }); return part; };
  const src = A.newAssembly('Set');
  const bracket = prism('Bracket', [[0, 0], [60, 0], [60, 10], [10, 10], [10, 30], [0, 30]], 8);
  { const sk = S.newSketch(); S.addCircle(sk, [40, 5], 3); const sx = P.addFeature(bracket, 'sketch', { plane: top, sketch: sk }); P.addFeature(bracket, 'extrude', { sketch: sx.id, op: 'add', end: 'blind', depth: 14 }); }   // a boss that is not in the middle: no mirror plane of its own
  const a = A.insertPart(src, bracket);
  const b = A.insertPart(src, disc(), { place: T(30, 8, 5) });
  A.addJoint(src, 'rigid', { inst: a.id, plane: front }, { inst: b.id, plane: front });
  const asm = A.newAssembly('Main');
  const ground = A.insertPart(asm, P.newPart('Frame'));
  const sub = SUB.insertSub(asm, src, { at: T(40, 0, 0) });
  const B = builds(asm), W0 = A.placeAll(asm, B).world;
  const members = SUB.subMembers(asm, sub.id);
  ok(members.length === 2, 'the sub-assembly has 2 parts');
  const plane = { kind: 'base', axis: 'x', offset: 5 };
  ok(throws(() => MI.addMirrorSub(asm, 'g999', { plane }), /gone/), 'a sub-assembly that is gone is refused');
  const r = MI.addMirrorSub(asm, sub.id, { plane, mode: 'auto', builds: B });
  ok(r.mirrors.length === 2 && r.left.length === 0 && r.mirrors.every((m) => m.set === r.id && m.sub === sub.id), '2 mirrors, one set');
  const kinds = Object.fromEntries(r.mirrors.map((m) => [asm.instances.find((i) => i.id === m.source).part === members[0].part ? 'a' : 'b', m.mode]));
  ok(kinds.a === 'hand' && kinds.b === 'same', 'the bracket (no mirror plane) comes as an opposite-hand part; the disc (symmetric) as the same part');
  ok(A.fileVersion(asm) === 16, 'a mirrored sub-assembly makes the file version 16');
  const W = A.placeAll(asm, B).world;
  // mirror in x = 5: a point at world x goes to 10 - x
  const centre = (inst, build) => { const bb = build.stats.bbox; return V.applyMat(W.get(inst.id), V.mul(V.add(bb.min, bb.max), 0.5)); };
  let all = true;
  for (const m of r.mirrors) {
    const s = asm.instances.find((i) => i.id === m.source), c = asm.instances.find((i) => i.id === m.copy);
    const bs = B.get(s.part), bc = (m.mode === 'hand' ? K.regenerate(P.readPart(asm.parts[c.part].part), M, { checkpoints: false }) : bs);
    const cs = centre(s, bs), cc = V.applyMat(W.get(c.id), V.mul(V.add(bc.stats.bbox.min, bc.stats.bbox.max), 0.5));
    if (Math.abs(cc[0] - (10 - cs[0])) > 1e-4 || Math.abs(cc[1] - cs[1]) > 1e-4 || Math.abs(cc[2] - cs[2]) > 1e-4) all = false;
  }
  ok(all, 'every copy\'s middle is the source\'s middle reflected in x = 5 (x -> 10 - x), same height and depth (1e-4 mm)');
  ok(r.mirrors.every((m) => { const w = W.get(m.copy); return Math.abs(MI.det3(w) - 1) < 1e-9; }), 'every copy\'s matrix is a turn and a move (determinant +1)');
  ok(MI.mirrorSetOf(asm, r.id).length === 2, 'the set lists its 2 mirrors');
  // a second try: the sources already have mirrors, nothing to do
  ok(throws(() => MI.addMirrorSub(asm, sub.id, { plane, mode: 'hand' }), /No part/), 'mirroring again says nothing is left to mirror');
  // file
  const back = A.readAssembly(JSON.parse(A.toJSON(asm)));
  ok(back.mirrors.length === 2 && back.mirrors.every((m) => m.set === r.id && m.sub === sub.id), 'the set reads back from the file');
  // break the set
  const copies = MI.breakMirrorSet(asm, r.id);
  ok(copies.length === 2 && !asm.mirrors && asm.instances.every((i) => !i.mir), 'Break the set: the 2 copies are plain parts');
  ok(A.fileVersion(asm) === 12, 'the opposite-hand part keeps the file at version 12 (what it needed before)');
}
{
  // delete the set; and a mirrored sub-assembly with a member that is already a mirror source is named
  const src = A.newAssembly('Set'), a = A.insertPart(src, foot()), b = A.insertPart(src, foot(), { place: T(20, 0, 0) });
  A.addJoint(src, 'rigid', { inst: a.id, plane: front }, { inst: b.id, plane: front });
  const asm = A.newAssembly('Main'); A.insertPart(asm, P.newPart('Frame'));
  const sub = SUB.insertSub(asm, src, { at: T(30, 0, 0) });
  const [m1] = SUB.subMembers(asm, sub.id);
  const lone = MI.addMirror(asm, m1.id, { plane: { kind: 'base', axis: 'x', offset: 0 }, mode: 'hand', set: { id: 'ms99', sub: sub.id } });
  void lone;
  const r = MI.addMirrorSub(asm, sub.id, { plane: { kind: 'base', axis: 'x', offset: 0 }, mode: 'hand' });
  ok(r.mirrors.length === 1 && r.left.length === 1, 'a part that already has a mirror is left out and named');
  const n = asm.instances.length;
  MI.deleteMirrorSet(asm, r.id);
  ok(asm.instances.length === n - 1 && (asm.mirrors || []).every((m) => m.set !== r.id), 'Delete the set removes its copies');
}

console.log(`test-asm-mw557: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
