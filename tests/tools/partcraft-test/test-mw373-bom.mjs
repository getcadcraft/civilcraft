#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw373-bom.mjs — 0.14 MW.373: the parts list marks (a sub-assembly listed as one item, parts left out by hand), the list forms,
 * the CSV, balloon keys, the file round trip, an old file and the list as a tree. Light: no kernel (fake built volumes).
 *   node tools/partcraft-test/test-mw373-bom.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), V = await import(DEV + '/vec.js');
const SUB = await import(DEV + '/asm-sub.js'), BOM = await import(DEV + '/bom.js'), M373 = await import(DEV + '/bom-marks.js'), TL = await import(DEV + '/bom-tools.js');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

const box = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 10]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const steel = { name: 'Steel', density: 8 };
const inner = A.newAssembly('Gearbox');
for (const n of ['Case', 'Shaft', 'Gear']) { const i = A.insertPart(inner, box(n)); i.name = n; inner.parts[i.part].name = n; inner.parts[i.part].material = steel; }
const asm = A.newAssembly('Machine');
const mk = (n, k) => { const i = A.insertPart(asm, box(n)); i.place = V.translation([30 * k, 0, 0]); asm.parts[i.part].name = n; asm.parts[i.part].material = steel; return i; };
const base = mk('Base', 0), lid = mk('Lid', 1);
const screwPid = (() => { const s = mk('Screw', 2); return s.part; })();
for (let k = 0; k < 3; k++) asm.instances.push({ ...asm.instances.find((i) => i.part === screwPid), id: 'i' + (50 + k), place: V.translation([100 + k, 0, 0]) });
const src = A.readAssembly(A.toJSON(inner));
const g1 = SUB.insertSub(asm, src, { at: V.translation([0, 60, 0]) }), g2 = SUB.insertSub(asm, src, { at: V.translation([0, 120, 0]) });
const builds = new Map(Object.keys(asm.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));   // 1 cm³ each, 8 g

// -- the list before any mark
let rows = BOM.bomRows(asm, builds);
const total = (r) => r.reduce((s, x) => s + x.massTotal, 0);
ok(rows.reduce((s, r) => s + r.qty, 0) === 2 + 4 + 6, 'unmarked: 12 placed parts (' + rows.map((r) => r.name + '×' + r.qty).join(', ') + ')');

// -- List as one item (both copies)
M373.setSubMark(asm, g1.id, 'one', true); M373.setSubMark(asm, g2.id, 'one', true);
rows = BOM.bomRows(asm, builds);
const sub = rows.find((r) => r.sub);
ok(rows.length === 4 && sub && sub.qty === 2 && sub.name === 'Gearbox', 'Parts only: the sub-assembly is one row, quantity 2: ' + rows.map((r) => r.name + '×' + r.qty).join(', '));
ok(Math.abs(sub.massEach - 24) < 1e-9 && Math.abs(sub.massTotal - 48) < 1e-9, 'its mass is the sum of one copy (24 g), 48 g in all');
ok(Math.abs(total(rows) - (8 * 2 + 8 * 4 + 48)) < 1e-9, 'total mass 96 g');
const csv = BOM.bomCsv(rows);
ok(/Gearbox/.test(csv) && !/Shaft/.test(csv), 'CSV: one Gearbox line, no inner parts');
for (const mode of ['top', 'indented']) {
  const t = SUB.bomTree(asm, builds, mode);
  ok(t.filter((r) => r.kind === 'sub').length === 1 && t.find((r) => r.kind === 'sub').qty === 2 && !t.some((r) => r.name === 'Shaft'), mode + ': one sub row, quantity 2, no inner rows');
}
ok(SUB.bomTreeCsv(SUB.bomTree(asm, builds, 'indented')).includes('Gearbox'), 'level-by-level CSV has the Gearbox');

// -- balloons: a part inside the one-item sub-assembly takes the sub-assembly's key
const L = BOM.listing(asm), shaft = asm.instances.find((i) => i.sub === g2.id && asm.parts[i.part].name === 'Shaft');
ok(BOM.rowKeyOf(asm, shaft, L) === sub.pid && BOM.rowKeyOf(asm, asm.instances.find((i) => i.sub === g1.id), L) === sub.pid, 'balloon key of an inner part = the sub-assembly line (both copies)');
ok(BOM.rowKeyOf(asm, base, L) === base.part, 'a plain part keeps its own key');

// -- Leave out: a plain part
M373.setPartOut(asm, lid.part, true);
rows = BOM.bomRows(asm, builds);
ok(!rows.some((r) => r.name === 'Lid') && Math.abs(total(rows) - 88) < 1e-9, 'Lid left out: no row, mass gone (88 g)');
ok(M373.leftOutText(asm).length === 1 && M373.leftOutText(asm)[0].name === 'Lid', '"1 left out" lists the Lid');
ok(BOM.rowKeyOf(asm, lid, BOM.listing(asm)) === null, 'no balloon key for a part left out');
ok(!BOM.bomCsv(rows).includes('Lid'), 'CSV has no Lid');

// -- a left-out sub-assembly (and one inside a one-item one)
M373.setSubMark(asm, g2.id, 'out', true);
rows = BOM.bomRows(asm, builds);
ok(rows.find((r) => r.sub).qty === 1 && M373.leftOutText(asm).length === 2, 'one copy left out: the line has quantity 1, 2 items left out');
M373.setSubMark(asm, g2.id, 'out', false);

// -- file round trip and an old file
const back = A.readAssembly(A.toJSON(asm));
ok(back.parts[lid.part].bomOut === true && back.subs.every((g) => g.bomOne === true), 'save and reopen keeps both marks');
const rows2 = BOM.bomRows(back, new Map(Object.keys(back.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }])));
ok(rows2.length === 3 && rows2.find((r) => r.sub)?.qty === 2, 'the reopened list is the same');
const old = JSON.parse(A.toJSON(asm)); delete old.parts[lid.part].bomOut; for (const g of old.subs) { delete g.bomOne; delete g.bomOut; }
const oldRows = BOM.bomRows(A.readAssembly(JSON.stringify(old)), new Map(Object.keys(old.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }])));
ok(oldRows.reduce((s, r) => s + r.qty, 0) === 12 && !oldRows.some((r) => r.sub), 'a file without marks lists everything, unmarked');
ok(JSON.parse(A.toJSON(asm)).version === JSON.parse(A.toJSON(A.readAssembly(JSON.stringify(old)))).version, 'no file version change');

// -- the same copy-sharing mark from the tree menu
const two = SUB.bomTree(asm, builds, 'indented');
M373.setPartOut(asm, lid.part, false);
for (const g of [g1, g2]) M373.setSubMark(asm, g.id, 'one', false);
ok(M373.sameSubs(asm, g1.id).length === 2, 'both copies are one line of the list (same source and parts)');

// -- tree
const tree = M373.listTree(asm, builds);
ok(tree.some((r) => r.kind === 'sub' && r.qty === 2) && tree.filter((r) => r.parent).length === 3 && tree.find((r) => r.name === 'Shaft')?.insts.length === 2, 'tree: the sub-assembly has its 3 parts under it; each stands for its 2 placed copies');
M373.setSubMark(asm, g1.id, 'one', true); M373.setSubMark(asm, g2.id, 'one', true);
ok(!M373.listTree(asm, builds).some((r) => r.parent), 'a one-item sub-assembly has no rows under it');

// -- the drawing's parts list and balloon numbers
const SH = await import(DEV + '/asm-sheet.js'), PL = await import(DEV + '/asm-parts-list.js');
M373.setPartOut(asm, lid.part, true);
const info = SH.asmInfo({ instances: asm.instances }, asm, builds, { partsList: PL.newPartsList() });
const gb = info.rows.find((r) => r.name === 'Gearbox');
ok(info.rows.length === BOM.bomRows(asm, builds).length && gb && Number(gb.qty) === 2, 'drawing parts list: the same rows, Gearbox once with quantity 2 (' + info.rows.map((r) => r.name).join(', ') + ')');
const innerInst = asm.instances.find((i) => i.sub === g2.id);
ok(info.numberOf(innerInst.id) === gb.item && info.numberOf(lid.id) === null, 'drawing balloons: an inner part shows the Gearbox number; a part left out has none');

M373.setPartOut(asm, lid.part, false);
// -- assistant tools
let live = asm;
const ctx = { prefix: '', asm: async () => live, liveAsm: () => live, builds: () => builds, commit: (l, fn) => fn() };
const mark = TL.BOM_TOOL_DEFS.find((d) => d.name === 'assembly_parts_list_mark'), read = TL.BOM_TOOL_DEFS.find((d) => d.name === 'assembly_parts_list_tree');
ok((await mark.exec(ctx, { kind: 'part', target: 'Lid', mark: 'out' })).changed && asm.parts[lid.part].bomOut === true, 'tool: leave out a part by name');
ok((await mark.exec(ctx, { kind: 'sub', target: g1.id, mark: 'one', on: false })).changed && !g1.bomOne, 'tool: clear List as one item');
const r = await read.exec(ctx);
ok(r.leftOut.length === 1 && r.rows.length > 0, 'tool: the tree read has rows and what is left out');
let threw = false; try { await mark.exec(ctx, { kind: 'part', target: 'Nope', mark: 'out' }); } catch { threw = true; }
ok(threw, 'tool: an unknown part is refused');

// -- drag in the tree: a part into and out of a sub-assembly of this file
{
  const m = A.newAssembly('Rig');
  const put = (n, k) => { const i = A.insertPart(m, box(n)); i.name = n; i.place = V.translation([30 * k, 0, 0]); m.parts[i.part].name = n; return i; };
  const b0 = put('Base', 0), bolt = put('Bolt', 1), pin = put('Pin', 2);
  const s1 = SUB.insertSub(m, A.readAssembly(A.toJSON(inner)), { at: V.translation([0, 60, 0]) });
  const K = await import(DEV + '/kernel.js');
  const { default: Module } = await import(path.resolve(DEV, '../../../vendor/manifold-3d/current/manifold.js'));
  const MF = await Module(); MF.setup();
  const real = () => new Map(Object.entries(m.parts).map(([pid, p]) => [pid, K.regenerate(p.part, MF)]));
  let B = real(); const at = () => A.placeAll(m, B).world;
  const same = (w) => { const n = at(); return [...w].every(([id, x]) => x.every((v, k) => Math.abs(v - n.get(id)[k]) < 1e-9)); };
  const snap = JSON.stringify(m), w0 = at();
  M373.movePart(m, B, bolt.id, s1.id);
  ok(bolt.sub === s1.id && bolt.name === s1.name + ' / Bolt' && same(w0), 'move in: the part is in the sub-assembly, named after it, and nothing moved');
  ok(SUB.bomTree(m, B, 'indented').some((r) => r.name === 'Bolt' && r.level === 1), 'the list shows the Bolt under the sub-assembly');
  ok(A.readAssembly(A.toJSON(m)).instances.find((i) => i.id === bolt.id).sub === s1.id, 'the moved part survives save and reopen');
  M373.movePart(m, B, bolt.id, null);
  ok(!bolt.sub && bolt.name === 'Bolt' && same(w0) && !s1.ties[bolt.id], 'move out again: top level, own name, same place');
  // joints are kept: a part joined to a member keeps the joint, which becomes the sub-assembly's own
  const caseI = m.instances.find((i) => i.name === s1.name + ' / Case');
  const end = (i) => ({ inst: i.id, plane: { kind: 'base', name: 'front' } });
  A.addJoint(m, 'rigid', end(b0), end(caseI));   // the gearbox is now placed from the Base
  const j = A.addJoint(m, 'rigid', end(caseI), end(bolt));
  const w1 = at();
  M373.movePart(m, B, bolt.id, s1.id);
  ok(j.sub === s1.id && m.joints.includes(j) && same(w1) && !s1.ties[bolt.id], 'joint kept and owned by the sub-assembly, no second tie');
  M373.movePart(m, B, bolt.id, null);
  ok(!j.sub && m.joints.includes(j) && same(w1), 'joint kept when moved out');
  // refused: joined to a top part only, so it would be held by that joint and by the sub-assembly
  A.addJoint(m, 'rigid', end(b0), end(pin));
  const before = JSON.stringify(m);
  let twice = ''; try { M373.movePart(m, B, pin.id, s1.id); } catch (e) { twice = e.message; }
  ok(/two sides/.test(twice) && JSON.stringify(m) === before, 'held from two sides: refused, nothing changed: ' + twice);
  let only = ''; const lone = SUB.insertSub(m, A.readAssembly(A.toJSON((() => { const one = A.newAssembly('One'); A.insertPart(one, box('Solo')); return one; })())), { at: V.translation([0, 200, 0]) });
  B = real();
  try { M373.movePart(m, B, lone.root, null); } catch (e) { only = e.message; }
  ok(/only part/.test(only), 'the only part of a sub-assembly stays: ' + only);
  // refused: linked
  s1.source.linked = true; s1.source.file = 'g.partcraft-asm.json';
  const frozen = JSON.stringify(m);
  let linked = ''; try { M373.movePart(m, B, b0.id, s1.id); } catch (e) { linked = e.message; }
  ok(/linked file/.test(linked) && JSON.stringify(m) === frozen, 'drop on a linked sub-assembly is refused in words, nothing changed: ' + linked);
  delete s1.source.linked; delete s1.source.file;
}

// -- 0.15 MW.765: the line menu's rules: an empty sub-assembly, its first part, Hide / Show
{
  const m = A.newAssembly('Menu');
  const put = (n, k) => { const i = A.insertPart(m, box(n)); i.name = n; i.place = V.translation([30 * k, 0, 0]); m.parts[i.part].name = n; return i; };
  put('Base', 0);
  const g = SUB.insertSub(m, A.readAssembly(A.toJSON(inner)), { at: V.translation([0, 60, 0]) });
  const B = () => new Map(Object.keys(m.parts).map((pid) => [pid, { stats: { volume: 1000, exact: true } }]));
  const e = M373.addEmptySub(m, g.id), top = M373.addEmptySub(m, null);
  ok(e.parent === g.id && top.parent === null && e.name !== top.name && m.subs.length === 1, 'new sub-assembly: an empty group inside and one at the top (' + e.name + ', ' + top.name + ')');
  let tr = M373.listTree(m, B());
  const at = tr.findIndex((r) => r.gids?.[0] === e.id);
  ok(tr[at].empty && tr[at].qty === 0 && tr[at].depth === 1 && tr[at - 1].depth === 1 && tr.at(-1).gids[0] === top.id, 'tree: the empty groups sit under their parents');
  ok(SUB.bomTree(m, B(), 'indented').filter((r) => r.kind === 'sub').length === 1 && !BOM.bomCsv(BOM.bomRows(m, B())).includes(top.name), 'the parts list and CSV leave an empty group out');
  const back = A.readAssembly(A.toJSON(m));
  ok(back.emptySubs?.length === 2 && back.emptySubs[0].parent === g.id && back.seq >= m.seq - 0, 'save and reopen keeps the empty groups');
  ok(JSON.parse(A.toJSON(m)).version === JSON.parse(A.toJSON({ ...m, emptySubs: undefined })).version, 'no file version change');
  const bad = JSON.parse(A.toJSON(m)); bad.emptySubs = [{ id: 'x' }, null, { id: 'g9999', name: 'Q', parent: 'gone' }];
  ok(A.readAssembly(JSON.stringify(bad)).emptySubs.length === 1 && A.readAssembly(JSON.stringify(bad)).emptySubs[0].parent === null, 'a bad entry in a file is dropped');
  // the first part: by the menu (a new part) into the top group
  const nu = put('Nut', 4), where = [...nu.place];
  M373.movePart(m, B(), nu.id, top.id);
  const made = m.subs.find((x) => x.id === top.id);
  ok(made && made.root === nu.id && nu.sub === top.id && nu.name === top.name + ' / Nut' && m.emptySubs.length === 1 && nu.place.every((v, k) => Math.abs(v - where[k]) < 1e-12), 'first part: the group is a sub-assembly now, the part has not moved');
  ok(A.readAssembly(A.toJSON(m)).subs.length === 2, 'and reads back');
  // into a sub-assembly: the count goes up, a second copy of a part raises its line
  const n0 = SUB.subMembers(m, g.id).length;
  const again = A.insertPart(m, null, { pid: m.instances.find((i) => i.sub === g.id).part });
  M373.movePart(m, B(), again.id, g.id);
  ok(SUB.subMembers(m, g.id).length === n0 + 1 && M373.listTree(m, B()).some((r) => r.parent && r.qty === 2), 'insert into a sub-assembly: the count goes up');
  // its parent dissolved: the empty group moves up
  const m2 = structuredClone(m);
  SUB.dissolveSub(m2, g.id, A.placeAll(m2, B()).world);
  ok(m2.emptySubs[0].parent === null, 'dissolving the sub-assembly around an empty group moves the group up');
  const m3 = structuredClone(m);
  SUB.removeSub(m3, g.id);
  ok(m3.emptySubs[0].parent === null && M373.listTree(m3, B()).some((r) => r.empty), 'removing it keeps the empty group at the top');
  g.source.linked = true;
  let shut = false; try { M373.addEmptySub(m, g.id); } catch { shut = true; }
  let shut2 = ''; try { M373.movePart(m, B(), put('Pin', 6).id, e.id); } catch (err) { shut2 = err.message; }
  ok(shut && /linked file/.test(shut2), 'a linked sub-assembly takes no new group and no part: ' + shut2);
  delete g.source.linked;
  M373.removeEmptySub(m, e.id);
  ok(!m.emptySubs, 'remove the empty group');
  const ids = SUB.subMembers(m, g.id).map((i) => i.id);
  ok(M373.setHidden(m, ids, true) === ids.length && ids.every((id) => m.instances.find((i) => i.id === id).hidden) && M373.setHidden(m, ids, false) === ids.length && !m.instances.some((i) => 'hidden' in i), 'Hide and Show a line\'s parts');
}

console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
