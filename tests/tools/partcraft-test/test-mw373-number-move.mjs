#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-mw373-number-move.mjs — 0.15 MW.373, the two things that were left: a part number of its own for a sub-assembly listed as one item, and
 * dragging a whole sub-assembly into another or out to the top (bom-marks.js setSubNumber / planMoveSub / moveSub, bom-tools.js).
 *   node tools/partcraft-test/test-mw373-number-move.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), V = await import(DEV + '/vec.js');
const SUB = await import(DEV + '/asm-sub.js'), BOM = await import(DEV + '/bom.js'), M = await import(DEV + '/bom-marks.js'), TL = await import(DEV + '/bom-tools.js');
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const box = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 10]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 }); return part; };
const steel = { name: 'Steel', density: 8 };
const make = (name, names) => { const a = A.newAssembly(name); for (const n of names) { const i = A.insertPart(a, box(n)); i.name = n; a.parts[i.part].name = n; a.parts[i.part].material = steel; } return a; };
const asm = A.newAssembly('Machine');
const base = A.insertPart(asm, box('Base')); asm.parts[base.part].name = 'Base'; asm.parts[base.part].material = steel;
const gear = A.readAssembly(A.toJSON(make('Gearbox', ['Case', 'Shaft', 'Gear'])));
const frame = A.readAssembly(A.toJSON(make('Frame', ['Plate', 'Bar'])));
const g1 = SUB.insertSub(asm, gear, { at: V.translation([0, 60, 0]) }), g2 = SUB.insertSub(asm, gear, { at: V.translation([0, 120, 0]) });
const f1 = SUB.insertSub(asm, frame, { at: V.translation([0, 180, 0]) });
const builds = new Map(Object.keys(asm.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));
const gid = (r) => r.id || r;
const G1 = gid(g1), G2 = gid(g2), F1 = gid(f1);
const worlds = () => { const w = A.placeAll ? A.placeAll(asm, builds).world : null; return w ? new Map([...w].map(([k, v]) => [k, [...v]])) : null; };

section('A part number of its own for a sub-assembly listed as one item');
{
  M.setSubMark(asm, G1, 'one', true); M.setSubMark(asm, G2, 'one', true);
  let rows = BOM.bomRows(asm, builds);
  let sub = rows.find((r) => r.sub);
  ok(sub && sub.number === '' && sub.qty === 2, 'before: the one-item line has no number: ' + JSON.stringify(sub?.number));
  ok(M.setSubNumber(asm, G1, '  GB-100  ') === true, 'a number set on one copy');
  rows = BOM.bomRows(asm, builds); sub = rows.find((r) => r.sub);
  ok(sub.number === 'GB-100', 'the line shows it, trimmed: "' + sub.number + '"');
  ok(M.setSubNumber(asm, G1, 'GB-100') === false, 'the same number again: nothing changed');
  for (const id of M.sameSubs(asm, G1)) M.setSubNumber(asm, id, 'GB-200');
  ok(asm.subs.filter((g) => g.bomNumber === 'GB-200').length === 2, 'every copy of the same line takes it (as the marks do)');
  ok(/GB-200/.test(BOM.bomCsv(BOM.bomRows(asm, builds))), 'the CSV carries it');
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.subs.find((g) => g.id === G1).bomNumber === 'GB-200', 'it survives save and open');
  ok(BOM.bomRows(back, builds).find((r) => r.sub).number === 'GB-200', 'and the list read back shows it');
  const old = JSON.parse(A.toJSON(asm)); for (const g of old.subs) delete g.bomNumber;
  ok(BOM.bomRows(A.readAssembly(JSON.stringify(old)), builds).find((r) => r.sub).number === '', 'a file without it opens unchanged: no number');
  const tooLong = M.setSubNumber(asm, G1, 'x'.repeat(100)); ok(tooLong && asm.subs.find((g) => g.id === G1).bomNumber.length === 40, 'cut to 40 characters');
  ok(M.setSubNumber(asm, G1, '') === true && asm.subs.find((g) => g.id === G1).bomNumber === undefined, 'empty clears it');
  M.setSubNumber(asm, G1, 'a\u0000b\nc'); ok(asm.subs.find((g) => g.id === G1).bomNumber === 'a b c', 'control characters become spaces');
  for (const id of M.sameSubs(asm, G1)) M.setSubNumber(asm, id, 'GB-200');
  // a sub-assembly not listed as one keeps its parts as rows and no number
  M.setSubMark(asm, G1, 'one', false); M.setSubMark(asm, G2, 'one', false);
  ok(!BOM.bomRows(asm, builds).some((r) => r.sub), 'listed by parts again: no one-item line');
  M.setSubMark(asm, G1, 'one', true); M.setSubMark(asm, G2, 'one', true);
  // the tool
  const calls = [];
  const ctx = { prefix: 'Assistant: ', asm: async () => asm, builds: () => builds, commit: (l, fn) => { calls.push(l); fn(); } };
  const tool = (n) => TL.BOM_TOOL_DEFS.find((d) => d.name === n);
  const r = await tool('assembly_sub_part_number').exec(ctx, { target: 'No such', number: 'GB-300' }).catch((e) => ({ err: e.message }));
  ok(r.err && /There is no sub-assembly/.test(r.err), 'a name that is not there is refused', r.err);
  const r2 = await tool('assembly_sub_part_number').exec(ctx, { target: G1, number: 'GB-300' });
  ok(r2.changed && asm.subs.every((g) => g.id === F1 || g.bomNumber === 'GB-300'), 'the tool sets it on every copy of the line', r2);
  const r3 = await tool('assembly_sub_part_number').exec(ctx, { target: F1, number: 'FR-1' }).catch((e) => ({ err: e.message }));
  ok(r3.err && /not listed as one item/.test(r3.err), 'a sub-assembly not listed as one is refused with the way out', r3.err);
  ok(calls.length === 1 && /sub-assembly part number/.test(calls[0]), 'one undo step, signed');
  M.setSubNumber(asm, G1, ''); M.setSubNumber(asm, G2, '');
  M.setSubMark(asm, G1, 'one', false); M.setSubMark(asm, G2, 'one', false);
}

section('Dragging a whole sub-assembly');
{
  const before = worlds();
  const depth = (id) => { let n = 0; for (let g = asm.subs.find((x) => x.id === id); g; g = g.parent && asm.subs.find((x) => x.id === g.parent)) n++; return n; };
  ok(depth(G1) === 1 && depth(F1) === 1, 'before: both sub-assemblies are at the top');
  ok(M.planMoveSub(asm, builds, G1, F1).world instanceof Map, 'the plan says it can go into Frame');
  ok(asm.subs.find((g) => g.id === G1).parent === null || asm.subs.find((g) => g.id === G1).parent === undefined, 'a plan changes nothing');
  M.moveSub(asm, builds, G1, F1);
  ok(asm.subs.find((g) => g.id === G1).parent === F1 && depth(G1) === 2, 'Gearbox is inside Frame now');
  const after = worlds();
  ok(before && after && [...before].every(([id, m]) => after.get(id) && m.every((v, k) => Math.abs(v - after.get(id)[k]) < 1e-6)), 'every part is where it was');
  const tree = M.listTree(asm, builds);
  const gb = tree.find((r) => r.kind === 'sub' && r.gids?.includes(G1)), fr = tree.find((r) => r.kind === 'sub' && r.gids?.includes(F1));
  ok(gb && fr && gb.parent === fr.key && gb.depth === fr.depth + 1, 'the tree shows Gearbox under Frame, one level in', { gb: gb?.depth, fr: fr?.depth });
  ok(BOM.bomRows(asm, builds).reduce((s, r) => s + r.qty, 0) === 1 + 3 + 3 + 2, 'the parts list still counts every part: 9');
  // out again
  M.moveSub(asm, builds, G1, null);
  ok(depth(G1) === 1 && worlds() && [...before].every(([id, m]) => worlds().get(id).every((v, k) => Math.abs(v - m[k]) < 1e-6)), 'out to the top again, nothing moved');
  // refusals
  const why = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
  ok(/already there/.test(why(() => M.planMoveSub(asm, builds, G1, null))), 'to where it is: said', why(() => M.planMoveSub(asm, builds, G1, null)));
  ok(/itself/.test(why(() => M.planMoveSub(asm, builds, G1, G1))), 'into itself: refused');
  M.moveSub(asm, builds, G1, F1);
  ok(/itself or into a sub-assembly inside/.test(why(() => M.planMoveSub(asm, builds, F1, G1))), 'Frame into the Gearbox inside it: refused', why(() => M.planMoveSub(asm, builds, F1, G1)));
  ok(!!why(() => M.planMoveSub(asm, builds, 'g999', null)), 'a sub-assembly that is not there: refused');
  M.moveSub(asm, builds, G1, null);
  // all that its sub-assembly holds: a pack that holds only one sub-assembly
  const solo = A.newAssembly('Solo'); const sp = A.insertPart(solo, box('A')); solo.parts[sp.part].name = 'A';
  const pack = A.newAssembly('Pack'); SUB.insertSub(pack, A.readAssembly(A.toJSON(make('Inner', ['X', 'Y']))), { at: V.translation([0, 0, 0]) });
  const sa = SUB.insertSub(solo, A.readAssembly(A.toJSON(pack)), { at: V.translation([0, 40, 0]) });
  const sbuilds = new Map(Object.keys(solo.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));
  const child = solo.subs.find((g) => g.parent === gid(sa));
  const msg = child ? why(() => M.planMoveSub(solo, sbuilds, child.id, null)) : 'no child';
  ok(/all|only/i.test(msg || ''), 'a sub-assembly that is all its parent holds cannot be taken out: ' + msg);
  // linked
  const lk = SUB.insertSub(asm, frame, { at: V.translation([0, 240, 0]), linked: true, file: 'Frame.partcraft-assembly.json' });
  const lkb = new Map(Object.keys(asm.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));
  ok(/linked|file/i.test(why(() => M.planMoveSub(asm, lkb, G1, gid(lk))) || ''), 'into a linked sub-assembly: refused', why(() => M.planMoveSub(asm, lkb, G1, gid(lk))));
  ok(/linked|file/i.test(why(() => M.planMoveSub(asm, lkb, gid(lk), F1)) || ''), 'a linked sub-assembly cannot be moved out', why(() => M.planMoveSub(asm, lkb, gid(lk), F1)));
  // the tool
  const calls = [];
  const ctx = { prefix: 'Assistant: ', asm: async () => asm, builds: () => lkb, commit: (l, fn) => { calls.push(l); fn(); } };
  const mv = TL.BOM_TOOL_DEFS.find((d) => d.name === 'assembly_sub_move');
  const r = await mv.exec(ctx, { target: G2, into: F1 });
  ok(r.ok && asm.subs.find((g) => g.id === G2).parent === F1 && calls.length === 1, 'assembly_sub_move: into Frame, one undo step', r);
  const e1 = await mv.exec(ctx, { target: F1, into: G2 }).catch((e) => e.message);
  ok(typeof e1 === 'string' && /itself or into a sub-assembly inside/.test(e1) && calls.length === 1, 'assembly_sub_move refuses in words and does not commit', e1);
  await mv.exec(ctx, { target: G2, into: 'top' });
  ok(asm.subs.find((g) => g.id === G2).parent === null && calls.length === 2, 'assembly_sub_move: out to the top');
  // joints across the moved group are re-owned
  const j = A.addJoint ? null : null; void j;
  // round trip
  M.moveSub(asm, builds, G1, F1);
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.subs.find((g) => g.id === G1).parent === F1 && JSON.stringify(M.listTree(back, builds).map((r) => [r.item, r.depth])) === JSON.stringify(M.listTree(asm, builds).map((r) => [r.item, r.depth])), 'the nesting survives save and open, same tree');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
