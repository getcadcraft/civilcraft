#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx14-pc-drawings.mjs — 0.14 FX.1033, FX.1030, FX.1026, FX.1032 on the lab page https://getcadcraft.com/lab/partcraft (headless Chromium,
 * mesh kernel): the sheet scale list has 1:2.5, 1:25 and 1:75 and the title block says "(lab build)" in the lab; dimensions left "(?)" after a
 * hole is replaced are re-attached in one click, and removed in one click (Undo brings them back); Parts list on a part drawing places the
 * structural members' cut list, Auto balloons says why it does nothing; My materials adds the AS/NZS steel grades, which set the density.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/partcraft-test/browser-fx14-pc-drawings.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/429/.test(p));
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(80); };
  const enter = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled(); };
  const items = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, text: q.text, lost: !!q.lost })));
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
  const press = async (name) => { await page.locator(`[data-props] [data-dim="${name}"]`).first().click(); await settled(); };
  const status = () => h.statusText();
  const design = async () => { if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };

  // ------------------------------------------------------------ a plate with one Ø6 hole
  await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
    window.__fx = { s2: s2.id };
    window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
  });
  await built(); await design();
  await enter();

  console.log('\n== FX.1033 scales and the title block');
  const opts = await page.evaluate(() => { const s = [...document.querySelectorAll('[data-props] select')].find((x) => [...x.options].some((o) => o.textContent === '1:50')); return s ? [...s.options].map((o) => o.textContent) : null; });
  ok(opts && ['1:2.5', '1:25', '1:75', '1:20', '1:50'].every((x) => opts.includes(x)), 'the sheet scale list has 1:2.5, 1:25 and 1:75: ' + (opts || []).join(' '));
  await page.evaluate(() => { const s = [...document.querySelectorAll('[data-props] select')].find((x) => [...x.options].some((o) => o.textContent === '1:25')); s.value = [...s.options].find((o) => o.textContent === '1:25').value; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await settled();
  ok(await pc(() => Math.abs(window.partcraft.drawing.sheet.scale - 0.04) < 1e-9), 'picking 1:25 sets the sheet scale to 0.04');
  let w = await words();
  ok(w.includes('1:25'), 'the title block scale cell reads 1:25');
  ok(w.some((x) => /^Drawn with PartCraft \(lab build\)/.test(x)), 'in the lab the title block says: ' + w.filter((x) => /Drawn with/.test(x)).join(' | '));
  await shot('fx1033-scale');

  console.log('\n== FX.1030 re-attach and remove');
  await press('modeldims'); await press('autocallouts');
  let list = await items();
  ok(list.length >= 2 && list.every((q) => !q.lost), 'dimensions and a hole callout on the sheet, attached: ' + list.map((q) => q.text).join(', '));
  const swap = (dx) => pc(([dx]) => {
    const { P, S } = window.partcraft;
    window.partcraft.commit('Replace the hole', () => {
      const p = window.partcraft.part, old = p.features.find((f) => f.type === 'hole');
      P.deleteFeatures(p, [old.id]);
      if (dx) { const sk = P.featureById(p, window.__fx.s2).sketch; const pt = sk.entities.find((e) => e.type === 'point'); pt.x += dx; }
      P.addFeature(p, 'hole', { sketch: window.__fx.s2, d: 6, through: true });
    });
  }, [dx]);
  await pc(() => window.partcraft.leaveDrawing());
  await swap(0); await built(); await enter();
  list = await items();
  const lostN = list.filter((q) => q.lost).length;
  ok(lostN >= 1 && list.some((q) => /\(\?\)/.test(q.text)), 'after the hole is replaced, ' + lostN + ' dimension(s) read (?): ' + list.map((q) => q.text).join(', '));
  ok(await page.isVisible('[data-props] [data-dim="reattach-lost"]') && await page.isVisible('[data-props] [data-dim="remove-lost"]'), 'the pane offers Re-attach to matching edges and Remove these');
  await shot('fx1030-lost');
  await press('reattach-lost');
  list = await items();
  ok(list.every((q) => !q.lost) && !list.some((q) => /\(\?\)/.test(q.text)), 'Re-attach: every dimension is attached again: ' + list.map((q) => q.text).join(', ') + ' | ' + await status());
  await pc(() => window.partcraft.leaveDrawing());
  await swap(5); await built(); await enter();
  list = await items();
  const before = list.length, lost2 = list.filter((q) => q.lost).length;
  ok(lost2 >= 1, 'the hole moved 5 mm: ' + lost2 + ' dimension(s) lost');
  await press('reattach-lost');
  ok((await items()).filter((q) => q.lost).length === lost2, 'nothing stands where the old hole was: they stay (?), said in the status: ' + await status());
  await press('remove-lost');
  list = await items();
  ok(list.length === before - lost2 && list.every((q) => !q.lost), 'Remove these: the (?) ones are gone, ' + list.length + ' left; ' + await status());
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settled();
  ok((await items()).length === before, 'one Undo brings them back');
  await shot('fx1030-after');

  console.log('\n== FX.1026 part drawing: cut list and balloons');
  await pc(() => window.partcraft.leaveDrawing());
  await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Frame'); const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [500, 300]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'member', { segs: r.lines.map((l) => ({ sketch: s.id, line: l })), section: 'HSS2X2X1/4' });
    window.partcraft.openText(P.toJSON(part), 'Frame.partcraft.json');
  });
  await built(); await design(); await enter();
  await page.evaluate(() => document.querySelector('[data-cmd="dr-autoballoon"], [data-cmd="autoballoon"]')?.click());
  const msg = await status();
  ok(/Balloons point at the parts of an assembly/.test(msg), 'Auto balloons on a part says why: ' + msg);
  const cmdExists = await pc(() => !!document.querySelector('[data-cmd="dr-partslist"], [data-cmd="partslist"]'));
  console.log('   (parts list command in the toolbar: ' + cmdExists + ')');
  await page.evaluate(() => document.querySelector('[data-cmd="dr-partslist"], [data-cmd="partslist"]')?.click());
  await wait(200);
  ok(/Click where the cut list goes/.test(await status()), 'Parts list on a part: ' + await status());
  const box = await page.locator('[data-sheet] svg .pc-sheet-paper').boundingBox();
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.1); await settled();
  w = await words();
  ok(w.includes('Cut list') && w.includes('HSS2x2x1/4') && w.some((x) => /^2$/.test(x)), 'the cut list is on the sheet as a table: ' + w.filter((x) => /HSS|Cut list|Qty|45°/.test(x)).join(' | '));
  await shot('fx1026-cutlist');

  console.log('\n== FX.1032 steel grades');
  await pc(() => window.partcraft.leaveDrawing());
  await page.keyboard.press('Escape');
  { const r = await page.locator('.pc-stage canvas').first().boundingBox(); await page.mouse.click(r.x + 12, r.y + r.height - 12); await wait(150); }
  const before2 = await page.evaluate(() => [...document.querySelector('[data-props] [data-part-material]').options].map((o) => o.textContent));
  ok(!before2.some((x) => /C350L0/.test(x)), 'no grade is in the list until a pack is added');
  await page.evaluate(() => localStorage.removeItem('partcraft.materials'));
  await page.locator('[data-props] button:has-text("My materials")').first().click();
  await page.waitForSelector('dialog[data-my-materials]');
  await page.selectOption('dialog [data-mym-pack]', 'asnzs');
  await page.click('dialog [data-mym-grades-add]');
  const cardNames = await page.$$eval('dialog [data-mym-card]', (b) => b.map((x) => x.dataset.mymCard));
  ok(['AS/NZS 1163 C250L0', 'AS/NZS 1163 C350L0', 'AS/NZS 1163 C450L0', 'AS/NZS 3678-250', 'AS/NZS 3678-350'].every((n) => cardNames.includes(n)), 'the AS/NZS pack adds five cards: ' + cardNames.join(', '));
  ok(/not read from the printed/.test(await page.textContent('dialog [data-mym-msg]')), 'and the dialog says the figures are not read from the printed standard');
  await shot('fx1032-pack');
  await page.click('dialog [data-mym-close]');
  await wait(200);
  await page.evaluate(() => { const s = document.querySelector('[data-props] [data-part-material]'); const o = [...s.options].find((x) => /C350L0/.test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(200);
  const m = await pc(() => window.partcraft.part.material);
  ok(m && /C350L0/.test(m.name) && Math.abs(m.density - 7.85) < 1e-6 && m.card.yield === 350 && m.card.tensile === 430, 'picking C350L0 sets the material: ' + JSON.stringify(m && { name: m.name, density: m.density, yield: m.card?.yield, tensile: m.card?.tensile }));
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/fx14-pc-drawings/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
