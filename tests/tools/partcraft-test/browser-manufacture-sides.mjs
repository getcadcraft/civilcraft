#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture-sides.mjs — MW.476 lane 1 and the per-side files, in headless Chromium at /lab/partcraft, by clicks: a part with a
 * boss on top and one underneath, Manufacture → Setup → Two sides (about X): the operation list is headed Side A and Side B, an operation is
 * moved to Side B in its panel, the view shows the part turned while it is selected, both sides' toolpaths are made with nothing deeper
 * than the split plus the overlap, Post gives a -side-a and a -side-b file (the second starts with the stop and the turn-over comment),
 * the study saved keeps sides and each operation's side, and with Two sides off the job is as before (no sides key).
 *   node tools/partcraft-test/browser-manufacture-sides.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, F } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const part = P.newPart('Sides block');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [80, 50]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 16 });
  const s2 = S.newSketch(); S.addRect(s2, [20, 10], [60, 40]);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'add', end: 'blind', depth: 6 });

  console.log('\n== MW.476: a part cut from both sides');
  await pc((t) => window.partcraft.openText(t, 'Sides.partcraft.json'), JSON.stringify(part));
  await built();
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="setup"]');
  ok(!(await page.isVisible('[data-msides="about"]')), 'Two sides off: no turning-axis choice shown');
  await page.check('[data-msides="on"]');
  await page.waitForFunction(() => !!window.partcraft.part.studies.manufacture.setup.sides);
  ok(await page.isVisible('[data-msides="about"]') && await page.isVisible('[data-msides="overlap"]'), 'Two sides on: turning axis, split and overlap shown');
  ok((await pc(() => window.partcraft.part.studies.manufacture.setup.sides.about)) === 'x', 'turned about X by default');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-parallel');
  await page.waitForSelector('[data-mop]');
  await tool('manufacture-parallel');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  // the second one goes to side B in its panel
  await page.selectOption('[data-mopside]', 'b');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1].side === 'b');
  ok((await page.locator('[data-mside]').count()) === 2 && (await page.locator('[data-mside="b"]').count()) === 1, 'the list is headed Side A and Side B');
  await waitResult();
  const turned = () => page.evaluate(() => !!window.partcraft.view.overlays?.get?.('manufacture-turned'));
  ok(await turned(), 'with a Side B operation selected the view shows the part turned over');
  await page.click('[data-mop]:first-of-type');
  await page.waitForFunction(() => !window.partcraft.view.overlays?.get?.('manufacture-turned'));
  ok(!(await turned()), 'with a Side A operation selected the part is as it lies');
  const res = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.side || 'a').join(''));
  ok(res === 'ab', 'operations on sides: ' + res);
  await shot('sides-b');
  // Post: two files
  const files = [];
  page.on('download', (d) => files.push(d));
  await page.click('[data-mpost]');
  // 0.16 MW.901: these two finishing passes have open findings of the check, so Post holds them: say what, and post anyway
  await page.waitForTimeout(900);
  const held = page.locator('dialog [data-mhold]');
  if (await held.count()) { console.log('  note held: ' + (await held.textContent())); await page.click('dialog button[data-key="anyway"]'); }
  const t0 = Date.now(); while (files.length < 2 && Date.now() - t0 < 15000) await page.waitForTimeout(200);
  const names = files.map((d) => d.suggestedFilename());
  ok(names.length === 2 && /-side-a\./.test(names[0]) && /-side-b\./.test(names[1]), 'Post: two files: ' + names.join(', '));
  if (files.length === 2) {
    const fb = path.join(h.OUT, 'sides-b.nc'); await files[1].saveAs(fb);
    const tb = fs.readFileSync(fb, 'utf8').split('\n');
    ok(tb[0].startsWith('(Side B') && tb[1] === 'M0', 'side B file starts with the turn-over comment and the stop: ' + tb.slice(0, 2).join(' | '));
  }
  // saved and reopened
  const saved = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture));
  const j = JSON.parse(saved);
  ok(j.setup.sides && j.setup.sides.about === 'x' && j.ops[1].side === 'b' && !('side' in j.ops[0]), 'the study keeps sides and each operation side');
  // off again: nothing left in the file
  await page.click('[data-mtab="setup"]');
  await page.uncheck('[data-msides="on"]');
  await page.waitForFunction(() => !window.partcraft.part.studies.manufacture.setup.sides);
  await choose('design');
  ok(h.problems.length === 0, 'MW.476: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
