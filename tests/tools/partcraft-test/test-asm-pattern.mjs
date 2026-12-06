#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-pattern.js: MW.9 component patterns (asm-pattern.js, assembly.js file version 10). node tools/partcraft-test/test-asm-pattern.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), PAT = await import(DEV + '/asm-pattern.js'), ST = await import(DEV + '/asm-states.js');
const BOM = await import(DEV + '/bom.js'), R = await import(DEV + '/asm-tree.js'), V = await import(DEV + '/vec.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const front = { kind: 'base', name: 'front' };
const T = (x, y, z) => V.translation([x, y, z]);

const asm = A.newAssembly('Pat');
const g = A.insertPart(asm, P.newPart('Plate')), b = A.insertPart(asm, null, { pid: g.part, place: T(100, 0, 0) });
const FB2 = new Map([[g.part, { exact: true }]]);
const hinge = A.addJoint(asm, 'revolute', { inst: g.id, plane: front }, { inst: b.id, plane: front });
ok(A.fileVersion(asm) === 2, 'no pattern: version stays what the contents need');

// linear
const p = PAT.addPattern(asm, b.id, { kind: 'linear', count: 4, dir: [0, 2, 0], spacing: 25 });
ok(asm.instances.length === 5 && p.copies.length === 3 && p.copies.every((c) => asm.instances.find((i) => i.id === c).pat === p.id), 'linear: source + 3 copies, marked');
ok(A.fileVersion(asm) === 10 && JSON.parse(A.toJSON(asm)).version === 10 && JSON.parse(A.toJSON(asm)).patterns.length === 1, 'a pattern makes the file version 10 (reader 9 refuses it)');
let pl = A.placeAll(asm, FB2, { solve: false });
const wb = pl.world.get(b.id);
const wc = p.copies.map((c) => pl.world.get(c));
ok(wc.every((w, k) => near([w[12], w[13], w[14]], [wb[12], wb[13] + 25 * (k + 1), wb[14]])), 'copies are 25 mm apart along the (normalised) direction');
ok(!pl.problems.some((x) => p.copies.includes(x.inst)), 'copies are not reported as unjoined');
// source moves through its joint: copies follow
hinge.angle = 90; hinge.offset = 5;
const pl2 = A.placeAll(asm, FB2, { solve: false });
const wb2 = pl2.world.get(b.id);
ok(!near(wb2, wb) && p.copies.every((c, k) => { const w = pl2.world.get(c); return near([w[12], w[13], w[14]], [wb2[12], wb2[13] + 25 * (k + 1), wb2[14]]) && near(w.slice(0, 11), wb2.slice(0, 11)); }), 'the source turns on its joint: copies follow it, same orientation, same spacing');
hinge.angle = 0; hinge.offset = 0;
// bom
const rows = BOM.bomRows(asm, new Map());
ok(rows.length === 1 && rows[0].qty === 5 && rows[0].inPatterns === 3, 'BOM: one row, quantity 5 (grounded + source + 3 copies), 3 of them in patterns');
// refusals
ok(throws(() => A.addJoint(asm, 'rigid', { inst: p.copies[0], plane: front }, { inst: g.id, plane: front }), /pattern copy/), 'a mate on a copy is refused');
ok(throws(() => A.moveInstance(asm, p.copies[0], T(1, 1, 1)), /pattern copy/), 'a copy cannot be moved by hand');
ok(throws(() => PAT.addPattern(asm, p.copies[0], { kind: 'linear', count: 2, spacing: 5 }), /copy made by a pattern/), 'a copy cannot be a source');
ok(throws(() => PAT.addPattern(asm, b.id, { kind: 'linear', count: 2, spacing: 5 }), /already has/), 'one pattern per source');
ok(throws(() => PAT.editPattern(asm, p.id, { count: 1 }), /2 to/) && throws(() => PAT.editPattern(asm, p.id, { spacing: 0 }), /cannot be 0/) && throws(() => PAT.editPattern(asm, p.id, { dir: [0, 0, 0] }), /direction/), 'bad count, spacing and direction are refused');
ok(asm.instances.length === 5, 'a refused change changes nothing');
// edit: count up and down, spacing
const keep = p.copies[0];
PAT.editPattern(asm, p.id, { count: 6, spacing: 10 });
ok(asm.instances.length === 7 && p.copies[0] === keep, 'count up adds copies at the end, the first keeps its id');
PAT.editPattern(asm, p.id, { count: 3 });
ok(asm.instances.length === 4 && p.copies.length === 2 && p.copies[0] === keep, 'count down removes the last copies');
// source part changes: copies share the part
ok(new Set(asm.instances.filter((i) => i.pat || i.id === b.id).map((i) => i.part)).size === 1, 'copies are instances of the source part, so a change of the part reaches them');
// circular
const c = A.insertPart(asm, null, { pid: g.part, place: T(40, 0, 0) });
const cp = PAT.addPattern(asm, c.id, { kind: 'circular', count: 4, axisPoint: [0, 0, 0], axisDir: [0, 0, 1], angle: 360 });
const pl3 = A.placeAll(asm, FB2, { solve: false });
ok(PAT.stepOf(cp) === 90 && cp.copies.every((id, k) => { const w = pl3.world.get(id), a = (k + 1) * Math.PI / 2; return near([w[12], w[13]], [40 * Math.cos(a), 40 * Math.sin(a)], 1e-9); }), 'circular, 360: four parts 90 degrees apart on a 40 mm circle');
ok(near(V.applyDir(pl3.world.get(cp.copies[0]), [1, 0, 0]), [0, 1, 0], 1e-9), 'and each copy is turned with it');
PAT.editPattern(asm, cp.id, { angle: 90, count: 4 });
const pl4 = A.placeAll(asm, FB2, { solve: false });
ok(near([pl4.world.get(cp.copies[2])[12], pl4.world.get(cp.copies[2])[13]], [0, 40], 1e-9), 'angle 90 with 4 parts: the last copy sits 90 degrees from the source');
ok(throws(() => PAT.addPattern(asm, g.id, { kind: 'circular', count: 3, axisPoint: [0, 0, 0], axisDir: [0, 1, 0], angle: 360 }), /passes through the origin/), 'an axis through the source origin is refused');
// file round trip
const text = A.toJSON(asm);
const back = A.readAssembly(text);
ok(back.patterns.length === 2 && back.instances.filter((i) => i.pat).length === 5 && back.version === 10, 'round trip keeps both patterns and marks the copies');
ok(back.patterns[0].copies.join() === p.copies.join() && back.patterns[1].kind === 'circular', 'in the same order');
const bad = JSON.parse(text); bad.patterns[0].copies.pop();
ok(throws(() => A.readAssembly(JSON.stringify(bad)), /patterns in this file/), 'a pattern that does not add up is refused');
const bad2 = JSON.parse(text); bad2.patterns[0].source = bad2.patterns[0].copies[0];
ok(throws(() => A.readAssembly(JSON.stringify(bad2)), /patterns in this file/), 'a copy as a source is refused');
const bad3 = JSON.parse(text); bad3.joints.push({ ...bad3.joints[0], id: 'j999', a: { ...bad3.joints[0].a, inst: p.copies[0] } });
ok(throws(() => A.readAssembly(JSON.stringify(bad3)), /./), 'a joint on a copy in a file is refused');
const old = JSON.parse(text); old.version = 9;
ok(A.readAssembly(JSON.stringify(old)).patterns.length === 2, 'reading is by contents');
// tree
const flat = asm.instances.map((i) => ({ kind: 'inst', id: i.id, depth: 0 }));
const rows2 = R.asmRows(flat, (k, id) => (k === 'pattern' ? asm.patterns.find((x) => x.id === id).name : asm.instances.find((i) => i.id === id).name), { patterns: asm.patterns });
const top = rows2.filter((r) => r.depth === 0);
ok(top.some((r) => r.kind === 'pattern' && r.id === p.id && r.insts.length === 3 && r.open) && rows2.filter((r) => r.depth === 1 && r.path.includes(p.id)).length === 3, 'tree: one pattern row with the source and 2 copies under it');
// states (MW.8)
const s1 = ST.captureState(asm, 'A');
const before = pl4.world.get(p.copies[0]).slice();
b.place = T(100, 50, 0); hinge.offset = 7;
ST.applyState(asm, s1.id);
const pl5 = A.placeAll(asm, FB2, { solve: false });
ok(near(pl5.world.get(p.copies[0]), before) && ST.stateMatches(asm, s1.id), 'a state switched back puts the copies back with their source');
b.hidden = true; PAT.editPattern(asm, p.id, { count: 5 });
ok(asm.instances.find((i) => i.id === p.copies[3]).hidden === true, 'a new copy of a hidden source starts hidden');
// remove source / delete / break
const n0 = asm.instances.length;
PAT.deletePattern(asm, cp.id);
ok(asm.instances.length === n0 - 3 && asm.patterns.length === 1 && asm.instances.some((i) => i.id === c.id), 'delete pattern removes the copies, keeps the source');
A.removeInstance(asm, b.id);
ok(!asm.patterns && asm.instances.length === 2 && !asm.instances.some((i) => i.pat), 'removing the source takes its copies and the pattern');
ok(A.fileVersion(asm) === 2 || A.fileVersion(asm) === 10, 'file version follows contents');
const asm2 = A.newAssembly('B'); const s = A.insertPart(asm2, P.newPart('X'));
const q = PAT.addPattern(asm2, s.id, { kind: 'linear', count: 3, dir: [1, 0, 0], spacing: 10 });
const made = PAT.breakPattern(asm2, q.id);
ok(!asm2.patterns && made.length === 2 && made.every((i) => !i.pat) && A.fileVersion(asm2) === 2, 'break: plain parts, no pattern, old version');
// copy 2 pattern members: one removed alone
const asm3 = A.newAssembly('C'); const s3 = A.insertPart(asm3, P.newPart('X'));
const q3 = PAT.addPattern(asm3, s3.id, { kind: 'linear', count: 3, dir: [1, 0, 0], spacing: 10 });
A.removeInstance(asm3, q3.copies[1]);
ok(asm3.patterns[0].count === 2 && asm3.patterns[0].copies.length === 1, 'removing one copy through the core lowers the count');
console.log(`asm-pattern: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
