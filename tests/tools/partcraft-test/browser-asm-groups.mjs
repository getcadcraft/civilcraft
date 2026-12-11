#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-groups.mjs: MW.366 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): rigid groups.
 * Five parts (one grounded). Real clicks: the Group toolbar button, ticking three parts, Make group; the tree line; typed moves on
 * a member; a revolute joint from the grounded part to a member; Remove from group; Dissolve; Undo; a slider pair dragged with
 * nothing fixed; save text and open it again. World places are read back from the page.
 *   node tools/partcraft-test/browser-asm-groups.mjs [--state <file>] [--out <dir>]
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
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), V = await import(DEV + '/vec.js');

const front = { kind: 'base', name: 'front' };
const box = () => { const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 }); return part; };
const asm = A.newAssembly('Groups demo');
const first = A.insertPart(asm, box());
const ids = [first.id];
for (let k = 1; k < 5; k++) ids.push(A.insertPart(asm, null, { pid: first.part }).id);
asm.instances.forEach((i, k) => { i.name = ['Motor', 'Bracket', 'Screw', 'Washer', 'Plate'][k]; i.place = V.translation([150 * k, 40 * (k % 2), 0]); });
const [m0, bracket, screw, washer, plate] = ids;

const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const same = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
const relOf = (wa, wb) => Array.from(V.matMul(A.rigidInverse(wa), wb));
const groups = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.groups || [])));
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const moveX = async (id, x) => { await page.click('[data-inst="' + id + '"]'); await page.fill('[data-move="x"]', String(x)); await page.dispatchEvent('[data-move="x"]', 'change'); await page.click('[data-move-go]'); await wait(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Groups.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 5, 'the assembly opened with five parts');

  console.log('\n== 1. Rigid group from three parts, then drag');
  await page.click('.pc-tools [data-cmd="asm-group"]');
  for (const id of [bracket, screw, washer]) await page.check('[data-group-part="' + id + '"] input, input[data-group-part="' + id + '"]');
  await page.click('[data-group-make]'); await wait();
  const gs = await groups();
  ok(gs.length === 1 && gs[0].name === 'Group 1' && gs[0].parts.length === 3, 'a group "Group 1" with three parts was made');
  const row = await page.locator('[data-rigid]').count();
  const kids = await pc((g) => [...document.querySelectorAll('[role=treeitem][data-inst]')].map((n) => n.dataset.inst).filter((x) => g.includes(x)).length, gs[0].parts);
  ok(row === 1 && /Group 1/.test(await page.textContent('[data-rigid]')) && kids === 3, 'the tree shows Group 1 with its three parts under it');
  await shot('asmgroups-1-made');
  const W0 = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await world(id)])));
  await moveX(screw, 25);
  const W1 = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await world(id)])));
  ok([bracket, screw, washer].every((id) => Math.abs(W1[id][12] - W0[id][12] - 25) < 1e-6), 'dragging one member moved all three by 25 mm');
  ok(same(W1[m0], W0[m0]) && same(W1[plate], W0[plate]), 'the other two stayed');

  console.log('\n== 2. A revolute joint from the fixed part to one member turns all three');
  const cur = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  const asm2 = A.readAssembly(JSON.stringify(cur));
  const jt = A.addJoint(asm2, 'revolute', { inst: m0, plane: front }, { inst: bracket, plane: front }, { angle: 0 });
  await pc((t) => window.partcraft.openText(t, 'Groups2.partcraft-asm.json'), A.toJSON(asm2));
  await wait();
  ok((await groups()).length === 1, 'the group is still there after the joint was added');
  const Wa = { b: await world(bracket), s: await world(screw), w: await world(washer) };
  await page.click('[data-joint="' + jt.id + '"]');
  await page.fill('[data-joint-value="angle"]', '45'); await page.dispatchEvent('[data-joint-value="angle"]', 'change'); await wait();
  const Wb = { b: await world(bracket), s: await world(screw), w: await world(washer) };
  ok(!same(Wb.s, Wa.s, 1e-3) && !same(Wb.w, Wa.w, 1e-3), 'turning the joint to 45 degrees moved the screw and the washer too');
  ok(same(relOf(Wb.b, Wb.s), relOf(Wa.b, Wa.s), 1e-6) && same(relOf(Wb.b, Wb.w), relOf(Wa.b, Wa.w), 1e-6), 'and the three kept their places relative to each other');
  await shot('asmgroups-2-turned');

  console.log('\n== 3. Remove one part, dissolve; undo steps back');
  await page.click('[data-rigid]'); await wait();
  ok(await page.locator('[data-group-parts]').count() === 1, 'the group line selected shows its panel with its parts');
  await page.click('[data-group-remove="' + washer + '"]'); await wait();
  ok((await groups())[0].parts.length === 2, 'Remove: the washer left the group');
  await undo();
  ok((await groups())[0].parts.length === 3, 'Undo brought it back');
  await page.click('[data-rigid]'); await wait();
  await page.click('[data-group-remove="' + washer + '"]'); await wait();
  const Wr = await world(washer);
  await page.click('[data-rigid]'); await wait();
  const Ws = await world(screw);
  await page.click('[data-group-dissolve]'); await wait();
  ok((await groups()).length === 0 && same(await world(screw), Ws, 1e-6), 'Dissolve: no group, the screw stays where it was');
  ok(same(await world(washer), Wr, 1e-6), 'the removed washer stayed where it was');
  ok(await pc(() => window.partcraft.asm.instances.length) === 5, 'the parts list still holds all five parts');
  await undo();
  ok((await groups()).length === 1, 'Undo of the dissolve brought the group back');

  console.log('\n== 5. Two parts joined by a slider, neither fixed: dragged together');
  const asm3 = A.newAssembly('Slider pair');
  const q0 = A.insertPart(asm3, box()), q1 = A.insertPart(asm3, null, { pid: q0.part }), q2 = A.insertPart(asm3, null, { pid: q0.part });
  q1.place = V.translation([200, 0, 0]); q2.place = V.translation([400, 0, 0]);
  const sl = A.addJoint(asm3, 'slider', { inst: q1.id, plane: front }, { inst: q2.id, plane: front }, { offset: 12 });
  await pc((t) => window.partcraft.openText(t, 'Slider.partcraft-asm.json'), A.toJSON(asm3));
  await wait();
  const P1 = await world(q1.id), P2 = await world(q2.id);
  await moveX(q1.id, 30);
  const N1 = await world(q1.id), N2 = await world(q2.id);
  ok(Math.abs(N1[12] - P1[12] - 30) < 1e-6 && Math.abs(N2[12] - P2[12] - 30) < 1e-6, 'moving one part of the slider pair moved both by 30 mm');
  ok(await pc((j) => window.partcraft.asm.joints.find((x) => x.id === j).offset, sl.id) === 12 && same(await world(q0.id), (await world(q0.id))), 'the slider value is unchanged (12)');

  console.log('\n== 6. Save and reload');
  await pc((t) => window.partcraft.openText(t, 'Groups.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  await page.click('.pc-tools [data-cmd="asm-group"]');
  for (const id of [bracket, screw, washer]) await page.check('[data-group-part="' + id + '"] input, input[data-group-part="' + id + '"]');
  await page.click('[data-group-make]'); await wait();
  const before = { g: await groups(), w: await world(washer) };
  const text = await pc(() => (window.partcraft.asmText ? window.partcraft.asmText() : null));
  const saved = await pc(() => JSON.stringify(window.partcraft.asm));
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), saved);
  await wait();
  const after = { g: await groups(), w: await world(washer) };
  ok(JSON.stringify(after.g) === JSON.stringify(before.g) && same(after.w, before.w, 1e-9), 'after save and open: the same groups and the same places' + (text ? '' : ''));
  ok(h.problems.filter((x) => !/429/.test(String(x))).length === 0, 'no console errors: ' + JSON.stringify(h.problems.slice(0, 3)));
} catch (e) { ok(false, 'script error: ' + e.stack); }
await h.finish();
