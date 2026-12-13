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

console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
