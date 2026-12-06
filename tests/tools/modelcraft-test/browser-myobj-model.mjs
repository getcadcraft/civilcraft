#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * 0.13 PO.3 in ModelCraft's real /lab page: Edit > More > My objects, keep an object file, "Put it in the model" adds the object's box to the model at its own
 * place and size (millimetres in the file, metres in the model; hand numbers below), one undo takes it away, "Save the file" downloads the same object, remove.
 * Same steps as the other apps' tests (tools/sheets-detail-12/myobj-common.mjs).
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 400 node tools/modelcraft-test/browser-myobj-model.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { run, ok, panelSteps, ITEM, OUT } from '../sheets-detail-12/myobj-common.mjs';
await run('modelcraft', async (page, { shot }) => {
  await page.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  const n = await page.locator('[data-edit-menu] [data-act="my-objects"]').count();
  ok(n === 1, 'ModelCraft: Edit > More has My objects', n);
  const open = async () => { await page.evaluate(() => { const d = document.querySelector('[data-edit-menu]'); if (d) d.open = true; }); await page.click('[data-edit-menu] [data-act="my-objects"]'); };
  const sent = JSON.parse(fs.readFileSync(ITEM, 'utf8'));
  await panelSteps(page, shot, { appName: 'ModelCraft', open, use: async (card) => {
    const before = await page.evaluate(() => window.modelcraft.model.root.insts.size);
    await page.click(card + ' [data-myobj-use="model"]');
    await page.waitForFunction((b) => window.modelcraft.model.root.insts.size === b + 1, before, { timeout: 15000 });
    const got = await page.evaluate(() => {
      const mc = window.modelcraft, m = mc.model, [iid, inst] = [...m.root.insts].pop(), d = m.def(inst.def);
      const b = m.bbox(d, inst.m);
      return { name: d.name, min: b.min, max: b.max, sel: mc.host.sel.map((s) => s.id).includes(iid), faces: d.faces.size, units: m.units };
    });
    const mm = (v) => v.map((x) => Math.round(x * 1e6) / 1000);   // metres -> mm, to the micrometre
    // the fixture's box: x -215.9..215.9, y -381..0, z 558.8..863.6 mm (w 431.8, d 381, h 304.8)
    ok(/^SD12 test sink(#\d+)?$/.test(got.name) && got.faces === 6, 'ModelCraft: one group named for the object (the model adds #n) with 6 faces', got);
    ok(JSON.stringify(mm(got.min)) === JSON.stringify([-215.9, -381, 558.8]) && JSON.stringify(mm(got.max)) === JSON.stringify([215.9, 0, 863.6]), 'ModelCraft: its box is the object\'s own (431.8 x 381 x 304.8 mm, rim from 558.8 mm) in metres', [mm(got.min), mm(got.max)]);
    ok(got.sel, 'ModelCraft: the new group is selected');
    await page.evaluate(() => { window.modelcraft.model.undo(); });
    ok(await page.evaluate((b) => window.modelcraft.model.root.insts.size === b, before), 'ModelCraft: one undo takes it away');
    await shot('modelcraft-put-in-model');
    // Save the file (open the panel again if "Put it in the model" closed it)
    if (!(await page.isVisible('dialog[data-myobj][open]'))) await open();
    await page.waitForSelector(card, { timeout: 15000 });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(card + ' [data-myobj-use="file"]')]);
    const f = path.join(OUT, 'model-object.item.json'); await d.saveAs(f);
    const back = JSON.parse(fs.readFileSync(f, 'utf8'));
    ok(/SD12 test sink\.item\.json$/.test(d.suggestedFilename()) && back.name === 'SD12 test sink' && JSON.stringify(back.body) === JSON.stringify(sent.body), 'ModelCraft: Save the file downloads "' + d.suggestedFilename() + '" with the same body', back.body);
  } });
}, { width: 1600, height: 1000 });
