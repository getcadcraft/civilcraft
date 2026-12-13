#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-asm-states.mjs: MW.8 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): named assembly states.
 * An assembly of three boxes (a grounded one, one on a revolute joint, one free). Real clicks and typed values: move the free part,
 * turn the joint, hide a part, save states from the States block, switch with a click on the tree row, undo, update, rename, delete,
 * save the file text and open it again. World positions are read back from the page.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-states.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
const fs = await import('node:fs');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');

const front = { kind: 'base', name: 'front' };
const box = () => { const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 }); return part; };
const asm = A.newAssembly('States demo');
const g = A.insertPart(asm, box()), b = A.insertPart(asm, null, { pid: g.part }), c = A.insertPart(asm, null, { pid: g.part });
c.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 200, 0, 0, 1];
const jt = A.addJoint(asm, 'revolute', { inst: g.id, plane: front }, { inst: b.id, plane: front });

const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
const hiddenOf = (id) => pc((i) => !!window.partcraft.asm.instances.find((x) => x.id === i).hidden, id);
const angle = () => pc((j) => window.partcraft.asm.joints.find((x) => x.id === j).angle, jt.id);
const rows = () => pc(() => [...document.querySelectorAll('[role=treeitem][data-state]')].map((n) => ({ id: n.dataset.state, name: n.querySelector('.pc-node-name').textContent, now: n.hasAttribute('data-state-current') })));
const rootPanel = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); if (!(await page.locator('[data-states-block]').count())) { await page.click('[data-inst="' + g.id + '"]'); await page.keyboard.press('Escape'); } };
const saveState = async (name) => { await rootPanel(); await page.fill('[data-state-name]', name); await page.click('[data-state-save]'); await wait(); };
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const redo = async () => { await page.click('.pc-tools [data-cmd="redo"]'); await wait(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'States.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 3, 'the assembly opened with three parts');
  ok(await page.locator('[data-states-head]').count() === 1 && /No saved states/.test(await page.textContent('[data-tree], .pc-tree') ?? ''), 'the tree has a States section that says there are none');
  const W0 = { b: await world(b.id), c: await world(c.id) };

  console.log('\n== save "Home" from the States block');
  await saveState('Home');
  ok((await rows()).map((r) => r.name).join() === 'Home' && (await rows())[0].now, 'the tree lists "Home" and marks it as the state now');
  ok(/Saved the state Home/.test(await h.statusText()), 'the status line says it was saved');
  await shot('asmstates-1-saved');

  console.log('\n== change the assembly by hand');
  await page.click('[data-inst="' + c.id + '"]');
  await page.fill('[data-move="x"]', '60'); await page.dispatchEvent('[data-move="x"]', 'change');
  await page.click('[data-move-go]'); await wait();
  const Wc1 = await world(c.id);
  ok(Math.abs(Wc1[12] - 260) < 1e-6, 'free part moved by typed 60 mm along X: x = ' + Wc1[12]);
  await page.click('[data-joint="' + jt.id + '"]');
  await page.fill('[data-joint-value="angle"]', '90'); await page.dispatchEvent('[data-joint-value="angle"]', 'change'); await wait();
  const Wb1 = await world(b.id);
  ok(await angle() === 90 && !same(Wb1, W0.b), 'the joint turned to 90 degrees and its part moved');
  await page.click('[data-eye="' + b.id + '"]'); await wait();
  ok(await hiddenOf(b.id), 'the eye hid the joined part');
  ok((await rows())[0].now === false, 'Home is no longer marked: the assembly differs from it');

  console.log('\n== save "Opened", then switch with one click');
  await saveState('Opened');
  ok((await rows()).map((r) => r.name).join() === 'Home,Opened', 'two states listed');
  await page.click('[role=treeitem][data-state="' + (await rows())[0].id + '"]'); await wait();
  ok(same(await world(c.id), W0.c) && await angle() === 0 && !(await hiddenOf(b.id)) && same(await world(b.id), W0.b), 'one click on Home: free part, joint angle, visibility and the joined part all back');
  ok((await rows())[0].now && /Switched to the state Home/.test(await h.statusText()), 'Home is marked and the status line says so');
  await shot('asmstates-2-home');
  await page.click('[role=treeitem][data-state="' + (await rows())[1].id + '"]'); await wait();
  ok(Math.abs((await world(c.id))[12] - 260) < 1e-6 && await angle() === 90 && await hiddenOf(b.id) && same(await world(b.id), Wb1), 'one click on Opened: everything as saved (the joined part is where the 90 degree joint puts it)');
  await shot('asmstates-3-opened');

  console.log('\n== undo and redo of a switch');
  await undo();
  ok(await angle() === 0 && !(await hiddenOf(b.id)) && same(await world(c.id), W0.c), 'undo puts the assembly back to Home');
  await redo();
  ok(await angle() === 90 && await hiddenOf(b.id), 'redo switches to Opened again');

  console.log('\n== mates win');
  // the state keeps a place for the joined part too, but the joint decides where it sits: switching to a state saved with
  // another angle moves the part with the joint, never by its saved place.
  await page.click('[role=treeitem][data-state="' + (await rows())[0].id + '"]'); await wait();
  ok(same(await world(b.id), W0.b), 'back on Home the joined part sits where the joint (angle 0) puts it');
  // a state whose saved place for the joined part is nonsense: the joint still decides
  await pc((ids) => { const st = window.partcraft.asm.states.find((x) => x.id === ids[0]); st.parts[ids[1]].place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 999, 999, 999, 1]; }, [(await rows())[0].id, b.id]);
  await page.click('[role=treeitem][data-state="' + (await rows())[1].id + '"]'); await wait();
  await page.click('[role=treeitem][data-state="' + (await rows())[0].id + '"]'); await wait();
  ok(same(await world(b.id), W0.b), 'a state that saved a wrong place for the joined part: the joint still puts it where it belongs');
  ok(/Joints always win/.test(await page.evaluate(() => document.body.textContent)), 'the States note says "Joints always win"');

  console.log('\n== update, rename, delete');
  await rootPanel();
  const homeId = (await rows())[0].id;
  await page.click('[role=treeitem][data-state="' + homeId + '"]'); await wait(); await rootPanel();
  ok(await page.locator('[data-state-update]').isVisible(), 'with a state chosen the block shows Update and Delete');
  await page.click('[data-state-update]'); await wait();
  ok(/Updated the state Home/.test(await h.statusText()), 'update says so');
  await page.fill('[data-state-name]', 'Closed'); await page.click('[data-state-rename]'); await wait();
  ok((await rows()).map((r) => r.name).join() === 'Closed,Opened', 'rename shows in the tree');
  await page.fill('[data-state-name]', 'opened'); await page.click('[data-state-rename]'); await wait();
  ok((await rows())[0].name === 'Closed' && /already called/.test(await h.statusText()), 'a name in use is refused with a message');

  console.log('\n== the file');
  const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const j = JSON.parse(text);
  ok(j.version === 17 && j.states.length === 2 && j.states[0].name === 'Closed', 'the file text says version 17 (states keep colors, MW.538) and carries both states');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait();
  ok((await rows()).map((r) => r.name).join() === 'Closed,Opened', 'opened again: both states are listed');
  await page.click('[role=treeitem][data-state="' + (await rows())[1].id + '"]'); await wait();
  ok(await angle() === 90 && await hiddenOf(b.id), 'and Opened still switches');
  await rootPanel();
  await page.click('[role=treeitem][data-state="' + (await rows())[1].id + '"]'); await wait(); await rootPanel();
  await page.click('[data-state-delete]'); await wait();
  ok((await rows()).map((r) => r.name).join() === 'Closed' && /Deleted the state Opened/.test(await h.statusText()), 'delete removes it');
  await undo();
  ok((await rows()).length === 2, 'undo brings the deleted state back');
  await shot('asmstates-4-end');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
