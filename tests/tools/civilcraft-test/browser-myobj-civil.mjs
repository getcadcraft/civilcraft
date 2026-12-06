#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * 0.13 PO.3 in CivilCraft's real /lab page: Edit > More > My objects, keep an object file, "Save the file" downloads the object back as an item.json
 * (the same object, read back from the server), remove. Same steps as the other apps' tests (tools/sheets-detail-12/myobj-common.mjs).
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 400 node tools/civilcraft-test/browser-myobj-civil.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { run, ok, panelSteps, ITEM, OUT } from '../sheets-detail-12/myobj-common.mjs';
await run('civilcraft', async (page, { shot }) => {
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 60000 });
  const n = await page.locator('[data-edit-menu] [data-cmd="my-objects"]').count();
  ok(n === 1, 'CivilCraft: Edit > More has My objects', n);
  const open = async () => { await page.evaluate(() => { const d = document.querySelector('[data-edit-menu]'); if (d) d.open = true; }); await page.click('[data-edit-menu] [data-cmd="my-objects"]'); };
  await panelSteps(page, shot, { appName: 'CivilCraft', open, use: async (card) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(card + ' [data-myobj-use="file"]')]);
    const f = path.join(OUT, 'civil-object.item.json'); await d.saveAs(f);
    const got = JSON.parse(fs.readFileSync(f, 'utf8')), sent = JSON.parse(fs.readFileSync(ITEM, 'utf8'));
    ok(/SD12 test sink\.item\.json$/.test(d.suggestedFilename()) && got.format === 'cadcraft-library-item' && got.name === 'SD12 test sink', 'CivilCraft: Save the file downloads "' + d.suggestedFilename() + '"', got.name);
    ok(JSON.stringify(got.plan.entities) === JSON.stringify(sent.plan.entities), 'CivilCraft: the plan drawing read back from the server is the one kept (' + got.plan.entities.length + ' entities)');
  } });
}, { width: 1600, height: 1000 });
