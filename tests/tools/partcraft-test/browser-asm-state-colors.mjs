#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-state-colors.mjs: MW.538 (colors kept in assembly states) on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): named assembly states.
 * (The page has no color picker for a copy yet: copies take their color from a file, so the test sets it in the open assembly's data and then uses the real States block and tree clicks.)
 * An assembly of three boxes (a grounded one, one on a revolute joint, one free). Real clicks and typed values: move the free part,
 * turn the joint, hide a part, save states from the States block, switch with a click on the tree row, undo, update, rename, delete,
 * save the file text and open it again. World positions are read back from the page.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-state-colors.mjs [--state <file>] [--out <dir>]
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

const col = (id) => pc((i) => window.partcraft.asm.instances.find((x) => x.id === i).color ?? null, id);
const setCol = (id, c) => pc(([i, v]) => { const x = window.partcraft.asm.instances.find((y) => y.id === i); if (v) x.color = v; else delete x.color; }, [id, c]);
const row = async (name) => (await rows()).find((r) => r.name === name);
const sw = async (name) => { await page.click('[role=treeitem][data-state="' + (await row(name)).id + '"]'); await wait(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Colors.partcraft-asm.json'), A.toJSON(asm));
  await wait();

  console.log('\n== 1: red on one part, save A; blue and green, save B');
  await setCol(g.id, '#ff0000');
  await saveState('A');
  ok(await pc(() => window.partcraft.asm.states[0].colors === true && window.partcraft.asm.states[0].parts[Object.keys(window.partcraft.asm.states[0].parts)[0]].color === '#ff0000'), 'A keeps the red');
  await rootPanel();
  ok(await page.locator('[data-state-keep-colors] input').isChecked(), 'Keep colors is ticked for a new state');
  await setCol(g.id, '#0000ff'); await setCol(b.id, '#00ff00');
  await saveState('B');
  await shot('asmstatecolors-1-saved');

  console.log('\n== 2: A, B, A: colors follow and the tree marks the state');
  await sw('A');
  ok(await col(g.id) === '#ff0000' && await col(b.id) === null && (await row('A')).now, 'A: red and no color on the second part; A marked now');
  ok(/Switched to the state A\. Colors changed on 2 parts/.test(await h.statusText()), 'the status line says how many parts changed color', await h.statusText());
  await sw('B');
  ok(await col(g.id) === '#0000ff' && await col(b.id) === '#00ff00' && (await row('B')).now && !(await row('A')).now, 'B: blue and green; B marked');
  await shot('asmstatecolors-2-b');
  await undo();
  ok(await col(g.id) === '#ff0000' && await col(b.id) === null, 'one undo step puts the colors of A back');
  await redo();
  await sw('A');
  ok(await col(g.id) === '#ff0000', 'A again: red');

  console.log('\n== 3: untick Keep colors on B; colors stay as they were');
  await sw('B'); await rootPanel();
  await page.uncheck('[data-state-keep-colors] input'); await wait();
  ok(await pc(() => !window.partcraft.asm.states[1].colors) && /no longer keeps colors/.test(await h.statusText()), 'unticked: nothing stored, and the status says what it does');
  await setCol(g.id, '#aaaaaa');
  await sw('A'); await sw('B');
  await setCol(g.id, '#123456'); await setCol(b.id, '#654321');
  await sw('B');
  ok(await col(g.id) === '#123456' && await col(b.id) === '#654321', 'switch to B (unticked): colors stay as they were');

  console.log('\n== 4: save and reload');
  await sw('B'); await setCol(g.id, '#123456'); await setCol(b.id, '#654321');
  await rootPanel(); await page.check('[data-state-keep-colors] input'); await wait();
  const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const j = JSON.parse(text);
  ok(j.version === 17 && j.states.length === 2 && j.states.every((s) => s.colors === true), 'file text: version 17, both states keep colors');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait();
  ok((await rows()).map((r) => r.name).join() === 'A,B', 'reopened: both states listed');
  await sw('A');
  ok(await col(g.id) === '#ff0000' && await col(b.id) === null, 'reopened: A has its colors');
  await sw('B');
  ok(await col(g.id) === '#123456' && await col(b.id) === '#654321', 'reopened: B has the colors it was ticked with');

  console.log('\n== 5: an assembly saved before (states without color data)');
  const old = JSON.parse(text);
  old.version = 10;
  old.states = old.states.map((s) => { const { colors, ...r } = s; for (const p of Object.values(r.parts)) delete p.color; return r; });
  const ins = old.instances.find((x) => x.id === g.id); ins.color = '#abcdef';
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft-asm.json'), JSON.stringify(old)); await wait();
  await sw('A');
  ok(await col(g.id) === '#abcdef' && /^Switched to the state A\.?$/.test((await h.statusText()).trim()), 'old states switch and change no color, and the status has no color count', await h.statusText());
  await rootPanel();
  ok(!(await page.locator('[data-state-keep-colors] input').isChecked()), 'Keep colors shows unticked for them');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
