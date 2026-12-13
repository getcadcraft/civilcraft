#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-asm-pattern.mjs: MW.9 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): component patterns.
 * An assembly of a grounded box, a box on a revolute joint (linear pattern) and a free box (circular pattern). Real clicks and typed
 * values; world positions, tree rows and BOM counts are read back from the page.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-pattern.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
const fs = await import('node:fs');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');

const front = { kind: 'base', name: 'front' };
const box = () => { const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 }); return part; };
const asm = A.newAssembly('Pattern demo');
const g = A.insertPart(asm, box()), b = A.insertPart(asm, null, { pid: g.part }), c = A.insertPart(asm, null, { pid: g.part });
c.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -200, 0, 0, 1];
const jt = A.addJoint(asm, 'revolute', { inst: g.id, plane: front }, { inst: b.id, plane: front });

const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const near = (a, b2, e = 1e-6) => a.every((v, i) => Math.abs(v - b2[i]) < e);
const patterns = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.patterns || [])));
const insts = () => pc(() => window.partcraft.asm.instances.map((i) => ({ id: i.id, name: i.name, pat: i.pat || null, hidden: !!i.hidden })));
const treeRows = () => pc(() => [...document.querySelectorAll('.pc-asm-row')].map((r) => ({ depth: +r.style.getPropertyValue('--depth'), name: r.querySelector('.pc-node-name')?.textContent || '', flag: r.querySelector('.pc-node-flag')?.textContent || '', pattern: !!r.querySelector('[data-pattern]') })));
const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await wait(); };
const bomQty = () => pc(() => [...document.querySelectorAll('[data-bom] tbody tr')].map((r) => +r.children[1].textContent));
const selectInst = async (id) => { if (!(await page.locator('[data-inst="' + id + '"]').count())) for (const t of await page.locator('[data-twist^="fam:"][aria-expanded="false"]').all()) await t.click(); await page.click('[data-inst="' + id + '"]'); };
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const rootPanel = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Pattern.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 3, 'the assembly opened with three parts');
  const Wb0 = await world(b.id), Wc0 = await world(c.id);

  console.log('\n== linear pattern on the jointed box');
  await page.click('[data-inst="' + b.id + '"]');
  ok(await page.locator('[data-pattern-linear]').isVisible() && await page.locator('[data-pattern-circular]').isVisible(), 'the part panel offers Linear pattern and Circular pattern');
  await page.click('[data-pattern-linear]'); await wait();
  let pts = await patterns();
  ok(pts.length === 1 && pts[0].kind === 'linear' && pts[0].count === 4 && pts[0].copies.length === 3, 'one linear pattern with 4 parts (source + 3 copies) was made');
  ok(await page.locator('[data-pattern-panel]').isVisible() && /Made Linear pattern of/.test(await h.statusText()), 'the panel shows the pattern and the status line says so');
  await setNum('[data-pattern-spacing]', 70);
  await setNum('[data-pattern-dir-x]', 1); await setNum('[data-pattern-dir-y]', 0); await setNum('[data-pattern-dir-z]', 0);
  pts = await patterns();
  ok(pts[0].spacing === 70, 'typed spacing 70 is kept in the pattern');
  const lw = [];
  for (const id of pts[0].copies) lw.push(await world(id));
  ok(lw.every((w, k) => near([w[12], w[13], w[14]], [Wb0[12] + 70 * (k + 1), Wb0[13], Wb0[14]])), 'copies sit 70, 140 and 210 mm from the source along X: ' + lw.map((w) => w[12].toFixed(1)).join(', '));
  let tree = await treeRows();
  const pi = tree.findIndex((r) => r.pattern);
  ok(pi >= 0 && /× 4/.test(tree[pi].flag) && tree.slice(pi + 1, pi + 5).filter((r) => r.depth === tree[pi].depth + 1).length === 4, 'the tree has one pattern row (× 4) with 4 rows under it (source and 3 copies)');
  await shot('asmpattern-1-linear');

  console.log('\n== the copies follow the source');
  await page.click('[data-joint="' + jt.id + '"]'); await page.fill('[data-joint-value="angle"]', '90'); await page.press('[data-joint-value="angle"]', 'Enter');
  await wait();
  const Wb1 = await world(b.id);
  const lw1 = [];
  for (const id of pts[0].copies) lw1.push(await world(id));
  ok(!near(Wb1, Wb0) && lw1.every((w, k) => near([w[12] - Wb1[12], w[13] - Wb1[13], w[14] - Wb1[14]], [70 * (k + 1), 0, 0]) && near(w.slice(0, 11), Wb1.slice(0, 11))), 'turning the source on its hinge (90 degrees) moves and turns every copy with it');
  await page.fill('[data-joint-value="angle"]', '0'); await page.press('[data-joint-value="angle"]', 'Enter'); await wait();

  console.log('\n== the part changes: copies follow');
  const before = await pc((pid) => window.partcraft.asmBuilds.get(pid)?.stats?.volume, g.part);
  await page.click('[data-inst="' + b.id + '"]');
  await page.getByRole('button', { name: 'Edit this part' }).click(); await h.built();
  await pc(() => { const pp = window.partcraft.part; window.partcraft.host.commit('deeper', () => { pp.features.find((f) => f.type === 'extrude').depth = 40; }); });
  await page.click('.pc-tools [data-cmd="asm-back"]');
  await wait();
  const after = await pc((pid) => window.partcraft.asmBuilds.get(pid)?.stats?.volume, g.part);
  const copyBuilt = await pc((ids) => ids.map((id) => window.partcraft.asm.instances.find((i) => i.id === id).part), pts[0].copies);
  ok(after > before * 1.9 && copyBuilt.every((p) => p === g.part), 'the part is deeper (volume ' + before + ' to ' + after + ') and every copy is an instance of it');
  await page.click('[data-inst="' + b.id + '"]');
  await page.getByRole('button', { name: 'Edit this part' }).click(); await h.built();
  await pc(() => { const pp = window.partcraft.part; window.partcraft.host.commit('back', () => { pp.features.find((f) => f.type === 'extrude').depth = 20; }); });
  await page.click('.pc-tools [data-cmd="asm-back"]'); await wait();

  console.log('\n== count down and up, undo');
  await page.locator('[data-pattern]').first().click();
  await setNum('[data-pattern-count]', 2);
  ok((await patterns())[0].copies.length === 1 && (await insts()).length === 4, 'count 2: one copy left (4 parts in the assembly)');
  await setNum('[data-pattern-count]', 5);
  ok((await patterns())[0].copies.length === 4 && (await insts()).length === 7, 'count 5: four copies (7 parts)');
  await undo();
  ok((await patterns())[0].copies.length === 1, 'undo goes back to count 2');
  await page.locator('[data-pattern]').first().click();
  await setNum('[data-pattern-count]', 4);
  ok((await patterns())[0].copies.length === 3, 'count 4 again');
  await setNum('[data-pattern-count]', 1);
  ok((await patterns())[0].count === 4 && /2 to 500/.test(await h.statusText()), 'count 1 is refused with a message, nothing changed');

  console.log('\n== circular pattern on the free box');
  await selectInst(c.id);
  await page.click('[data-pattern-circular]'); await wait();
  pts = await patterns();
  const cp = pts.find((p) => p.kind === 'circular');
  ok(cp && cp.count === 6 && cp.angle === 360 && cp.copies.length === 5, 'a circular pattern: 6 parts, 360 degrees');
  await setNum('[data-pattern-axis-dir-z]', 1); await setNum('[data-pattern-axis-dir-y]', 0); await setNum('[data-pattern-axis-dir-x]', 0);
  await setNum('[data-pattern-count]', 4);
  const cw = [];
  for (const id of (await patterns()).find((p) => p.kind === 'circular').copies) cw.push(await world(id));
  ok(cw.length === 3 && cw.every((w, k) => { const a = (k + 1) * Math.PI / 2, R = 200, x0 = Wc0[12], y0 = Wc0[13]; return near([w[12], w[13]], [x0 * Math.cos(a) - y0 * Math.sin(a), x0 * Math.sin(a) + y0 * Math.cos(a)], 1e-6); }), 'four parts round the Z axis, 90 degrees apart, 200 mm out: ' + cw.map((w) => w[12].toFixed(1) + ',' + w[13].toFixed(1)).join(' | '));
  ok(near(cw[0].slice(0, 3), [0, 1, 0]), 'the first copy is turned a quarter turn about the axis');
  await setNum('[data-pattern-angle]', 90);
  const cw2 = await world((await patterns()).find((p) => p.kind === 'circular').copies[2]);
  ok(near([cw2[12], cw2[13]], [0, -200], 1e-6), 'angle 90 with 4 parts: the last copy is a quarter turn from the source');
  await shot('asmpattern-2-circular');

  console.log('\n== parts list and BOM');
  await rootPanel();
  const q = await bomQty();
  const n = (await insts()).length;
  ok(q.length === 1 && q[0] === n && n === 3 + 3 + 3, 'one BOM row with quantity ' + q.join() + ' = every instance (' + n + ': grounded, source, free box and 6 copies)');
  ok(/6 of these parts are copies made by component patterns/.test(await page.textContent('[data-bom-patterns]')), 'the BOM says 6 are pattern copies');
  await shot('asmpattern-3-bom');

  console.log('\n== copies cannot be mated, moved or removed alone');
  const some = (await patterns())[0].copies[0];
  await page.click('[data-inst="' + some + '"]');
  ok(await page.locator('[data-pattern-of]').isVisible() && !(await page.locator('[data-move-go]').count()), 'a copy shows its pattern and no move controls');
  await page.keyboard.press('Delete'); await page.waitForTimeout(200);
  ok((await insts()).length === n && /removed by lowering the count/.test(await h.statusText()), 'Delete on a copy is refused with a message');
  const refused = await pc((ids) => { try { window.partcraft.A.addJoint(window.partcraft.asm, 'rigid', { inst: ids[0], plane: { kind: 'base', name: 'front' } }, { inst: ids[1], plane: { kind: 'base', name: 'front' } }); return 'allowed'; } catch (e) { return e.message; } }, [some, g.id]);
  ok(/pattern copy/.test(refused), 'a mate on a copy is refused: ' + refused);

  console.log('\n== states (MW.8)');
  await rootPanel();
  await page.fill('[data-state-name]', 'Home'); await page.click('[data-state-save]'); await wait();
  const WHome = await world((await patterns())[0].copies[2]);
  const WHomeC = await world((await patterns()).find((p) => p.kind === 'circular').copies[0]);
  await selectInst(c.id); await page.fill('[data-move="x"]', '-300'); await page.dispatchEvent('[data-move="x"]', 'change'); await page.click('[data-move-go]'); await wait();
  const WMoved = await world((await patterns()).find((p) => p.kind === 'circular').copies[0]);
  await page.click('[role=treeitem][data-state]'); await wait();
  const WBack = await world((await patterns()).find((p) => p.kind === 'circular').copies[0]);
  ok(near(WMoved.slice(12, 15), WBack.slice(12, 15), 1e-3) === false && near(WBack.slice(12, 15), WHomeC.slice(12, 15), 1e-6), 'moving the circular source then switching to the saved state brings its copies back with it');

  console.log('\n== hide with the eye');
  tree = await treeRows();
  await page.click('.pc-asm-row:has([data-pattern]) [data-eye]'); await wait();
  const hid = (await insts()).filter((i) => i.hidden).length;
  ok(hid >= 4, 'the eye on a pattern row hides the source and all its copies (' + hid + ' hidden)');
  await undo();

  console.log('\n== the file');
  const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const j = JSON.parse(text);
  ok(j.version === 10 && j.patterns.length === 2 && j.patterns[0].kind === 'linear' && j.instances.filter((i) => i.pat).length === 6, 'the file text says version 10, two patterns, and marks 6 copies');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait();
  const again = await patterns();
  ok(again.length === 2 && again[0].spacing === 70 && again[1].angle === 90, 'opened again: both patterns with their settings');
  const wAgain = await world(again[0].copies[2]);
  ok(near(wAgain.slice(12, 15), WHome.slice(12, 15), 1e-6), 'and the copies are where they were');
  tree = await treeRows();
  ok(tree.filter((r) => r.pattern).length === 2, 'the tree again has two pattern rows');

  console.log('\n== break and delete');
  await page.locator('[data-pattern]').first().click();
  await page.click('[data-pattern-break]'); await wait();
  ok((await patterns()).length === 1 && (await insts()).filter((i) => i.pat).length === 3 && (await insts()).length === n, 'Break the pattern: its 3 copies stay as plain parts, one pattern left');
  await page.locator('[data-pattern]').first().click();
  await page.click('[data-pattern-delete]'); await wait();
  ok(!(await patterns()).length && (await insts()).length === n - 3, 'Delete the pattern removes its copies and keeps the source');
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
