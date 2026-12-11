#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.291: Number by rule in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-291-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim291', 'mw291');
const { page, ok, shot } = T;
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.7; pv.render(); });
  console.log('== MW.291: a room with three doors');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [5000, 0], [5000, 3500], [0, 3500], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape');
  const placed = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const ed = window.bimcraftLive.editor;
    const snap = OPS.snapshotModel(ed);
    const lv = snap.levels[0];
    const south = snap.walls.filter((w) => w.storey === lv.id).find((w) => Math.abs(w.a[1] - w.b[1]) < 1 && Math.abs(w.a[0] - w.b[0]) > 3000);
    if (!south) return { err: 'no south wall' };
    for (const off of [800, 2000, 3400]) ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: off, face: 'left' }), { label: 'door' });
    return { doors: 3 };
  });
  ok(placed.doors === 3, 'three doors placed', placed);
  await page.waitForTimeout(800);
  const marks = () => page.evaluate(async () => { const NM = await import('/assets/apps/bimcraft/dev/number-rules-model.js'); return NM.collect(window.bimcraftLive.editor, { cls: 'IFCDOOR', scope: 'model' }).elements.map((e) => e.tag).sort(); });
  const before = await marks();
  ok(before.length === 3, 'the model has three doors with marks (' + before.join(', ') + ')', before);

  console.log('== the command is in the menus');
  ok(await page.evaluate(() => { const c = window.ccInput.commands.find((x) => x.id === 'tools.numberrules'); return !!c && c.sel === '[data-nr-open]'; }), 'the command tools.numberrules is registered');
  ok(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/input-bimcraft.js'), 'utf8').includes("'tools.numberrules': ['NUMBERRULE'"), 'the typed entry NUMBERRULE is in the command registry');
  ok(await page.evaluate(() => !!document.querySelector('[data-nr-open]')), 'its button exists');
  await page.evaluate(() => document.querySelector('[data-nr-open]').click());
  await page.waitForSelector('[data-nr-dialog][open]');
  ok(true, 'Number by rule opens');
  const rows = () => page.$$eval('[data-nr-table] tbody tr', (r) => r.map((x) => [...x.cells].map((c) => c.textContent)));
  await page.waitForTimeout(500);
  let r = await rows();
  ok(r.length === 3, 'the list shows the three doors', r);
  ok(r.every((x) => /^D-00[123]$/.test(x[3])), 'pattern D-{counter 1 1 3}: D-001 to D-003', r.map((x) => x[3]));
  await shot('01-preview');

  console.log('== a pattern with a room and a letter');
  await page.fill('[data-nr-pattern]', '{room}{letter}');
  await page.selectOption('[data-nr-restart]', 'text');
  await page.waitForTimeout(500);
  r = await rows();
  ok(r.length === 3 && new Set(r.map((x) => x[3])).size === 3 && r.every((x) => /^\d+[a-c]$/.test(x[3])), 'doors of one room: 101a, 101b, 101c', r.map((x) => x[3]));
  await shot('02-room-letter');

  console.log('== a clash is refused');
  await page.fill('[data-nr-pattern]', '{level}');
  await page.waitForTimeout(500);
  ok(await page.isDisabled('[data-nr-apply]'), 'Apply is off while two doors would get the same mark');
  ok(/another one has|same/i.test(await page.textContent('[data-nr-say]')) || /would get a mark/.test(await page.textContent('[data-nr-say]')), 'and the line says so', await page.textContent('[data-nr-say]'));
  ok(await page.$$eval('[data-nr-table] tr.is-dup', (x) => x.length) === 3, 'the clashing rows are marked');
  await shot('03-clash');
  await page.fill('[data-nr-pattern]', '');
  await page.waitForTimeout(400);
  ok(await page.isDisabled('[data-nr-apply]') && /pattern/i.test(await page.textContent('[data-nr-say]')), 'an empty pattern is said and refused');

  console.log('== apply, then one undo');
  await page.fill('[data-nr-pattern]', 'D-{counter 1 1 3}');
  await page.selectOption('[data-nr-restart]', 'never');
  await page.waitForTimeout(500);
  const n0 = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  await page.click('[data-nr-apply]');
  await page.waitForTimeout(800);
  const after = await marks();
  ok(after.join() === 'D-001,D-002,D-003', 'Apply: the marks are D-001, D-002, D-003', after);
  ok(await page.evaluate(() => window.bimcraftLive.editor.changes.length) === n0 + 1, 'one undo step');
  ok(/3 marks written/.test(await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '')), 'the status says 3 marks written');
  await page.click('[data-nr-close]');
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click());
  await T.settled();
  ok((await marks()).join() === before.join(), 'one Undo restores every old mark', await marks());
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="redo"]').click());
  await T.settled();

  console.log('== keep existing: a fourth door');
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const ed = window.bimcraftLive.editor, snap = OPS.snapshotModel(ed), lv = snap.levels[0];
    const south = snap.walls.filter((w) => w.storey === lv.id).find((w) => Math.abs(w.a[1] - w.b[1]) < 1 && Math.abs(w.a[0] - w.b[0]) > 3000);
    ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 4400, face: 'left' }), { label: 'door' });
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('[data-nr-open]').click());
  await page.waitForSelector('[data-nr-dialog][open]');
  await page.fill('[data-nr-pattern]', 'D-{counter 1 1 3}');
  await page.waitForTimeout(500);
  ok(await page.isChecked('[data-nr-keep]'), 'keep the marks that fit is on');
  r = await rows();
  ok(r.length === 4 && r.filter((x) => x[2] !== x[3]).length === 1 && r.some((x) => x[3] === 'D-004'), 'only the new door changes, to D-004', r);
  ok(/3 keep the mark/.test(await page.textContent('[data-nr-say]')), 'the line says three keep their mark', await page.textContent('[data-nr-say]'));
  await shot('04-keep');

  console.log('== save the rule with the project');
  await page.fill('[data-nr-name]', 'Doors');
  await page.click('[data-nr-save]');
  await page.waitForTimeout(600);
  ok(await page.$$eval('[data-nr-saved] option', (o) => o.map((x) => x.value).includes('Doors')), 'the rule is in the saved list');
  await page.click('[data-nr-close]');
  const inFile = await page.evaluate(async () => { const NM = await import('/assets/apps/bimcraft/dev/number-rules-model.js'); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftLive.editor; return NM.readSavedRules(new ModelWriter(e.W, e.api, e.mid)); });
  ok(inFile.length === 1 && inFile[0].name === 'Doors' && inFile[0].pattern === 'D-{counter 1 1 3}', 'the rule is in the model (project property set)', inFile);
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); }
await T.finish();
