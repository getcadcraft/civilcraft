#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * 0.13 PO.3 in PartCraft's real /lab page: Edit > More > My objects, keep an object file, "Use as a part" adds the object's box as an Import body (the part takes the
 * object's name; volume 431.8 x 381 x 304.8 mm = 50,143,... mm3 worked by hand), one undo takes it away, "Save the file" downloads the same object, remove.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 500 node tools/partcraft-test/browser-myobj-part.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { run, ok, panelSteps, ITEM, OUT } from '../sheets-detail-12/myobj-common.mjs';
const VOL = 431.8 * 381 * 304.8;
await run('partcraft', async (page, { shot }) => {
  await page.goto('https://getcadcraft.com/lab/partcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.partcraft?.part, null, { timeout: 90000 });
  await page.evaluate(() => window.partcraft.exactReady?.());
  const n = await page.locator('[data-edit-menu] [data-cmd="my-objects"]').count();
  ok(n === 1, 'PartCraft: Edit > More has My objects', n);
  const open = async () => { await page.evaluate(() => { const d = document.querySelector('[data-edit-menu]'); if (d) d.open = true; }); await page.click('[data-edit-menu] [data-cmd="my-objects"]'); };
  const sent = JSON.parse(fs.readFileSync(ITEM, 'utf8'));
  await panelSteps(page, shot, { appName: 'PartCraft', open, use: async (card) => {
    await page.click(card + ' [data-myobj-use="part"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1, null, { timeout: 30000 });
    await page.evaluate(() => window.partcraft.built());
    await page.waitForTimeout(800);
    const got = await page.evaluate(() => { const p = window.partcraft; return { name: p.part.name, type: p.part.features[0].type, units: p.part.features[0].units, vol: p.regen?.stats?.volume, status: p.regen?.results?.get(p.part.features[0].id)?.status }; });
    ok(got.name === 'SD12 test sink' && got.type === 'import' && got.units === 'mm', 'PartCraft: the part is named for the object and holds one Import body in mm', got);
    ok(Math.abs(got.vol / VOL - 1) < 0.001 && got.status === 'ok', 'PartCraft: the body\'s volume is the box\'s own (' + VOL.toFixed(1) + ' mm3)', got.vol);
    await shot('partcraft-use-as-part');
    await page.evaluate(() => window.partcraft.undoRedo(true));
    ok(await page.evaluate(() => window.partcraft.part.features.length === 0), 'PartCraft: one undo takes it away');
    if (!(await page.isVisible('dialog[data-myobj][open]'))) await open();
    await page.waitForSelector(card, { timeout: 15000 });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(card + ' [data-myobj-use="file"]')]);
    const f = path.join(OUT, 'part-object.item.json'); await d.saveAs(f);
    const back = JSON.parse(fs.readFileSync(f, 'utf8'));
    ok(/SD12 test sink\.item\.json$/.test(d.suggestedFilename()) && back.name === 'SD12 test sink' && JSON.stringify(back.body) === JSON.stringify(sent.body), 'PartCraft: Save the file downloads "' + d.suggestedFilename() + '" with the same body', back.body);
  } });
}, { width: 1600, height: 1000 });
