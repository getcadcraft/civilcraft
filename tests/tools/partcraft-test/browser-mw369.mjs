#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw369.mjs — 0.14 MW.369 on the page (the lab, headless Chromium): printer and print material lists.
 *   1 Settings: the old bed is "My printer"; a printer from the starter list, one by hand with two nozzles, materials from the starter list.
 *   2 Check for 3D printing: choose the hand-made printer, nozzle 0.6, PETG; a part too big for it says so naming the printer.
 *   3 Save, reload: the choice is kept; delete the printer from the list: the stored values stay, with the line that the list has none.
 *   4 An assembly: one part TPU; plates grouped by material, weight and cost per material.
 *   5 Save the lists to a file, clear them, read the file: both lists back.
 *   6 The gap ladder still shows a gap remembered before the change.
 *   node tools/partcraft-test/browser-mw369.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw369');
fs.mkdirSync(TMP, { recursive: true });
const shot = (n) => page.screenshot({ path: path.join(TMP, n + '.png') });
const DEV = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../public_html/assets/apps/partcraft/dev/');
const P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), A = await import(DEV + '/assembly.js');
const click = (k) => page.click(`dialog.pc-dialog button[data-key="${k}"]`);
const gone = () => page.waitForSelector('dialog.pc-dialog', { state: 'detached', timeout: 20000 });
const lists = () => pc(() => JSON.parse(localStorage.getItem('partcraft.printlists') || '{"printers":[],"materials":[]}'));
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const front = { kind: 'base', name: 'front' };
const makePart = (name, w, d, depth, plane = front) => { const p = P.newPart(name); const s = P.addFeature(p, 'sketch', { plane, sketch: rect([0, 0], [w, d]) }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); return p; };
const openPart = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await page.waitForTimeout(250); };

async function openSettings() {
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  await page.locator('dialog[data-app-settings] .shell-sec-nav button', { hasText: /^Printers and print materials$/ }).click();
  await page.waitForSelector('[data-pl-printers]');
}
const closeSettings = async () => { await page.click('dialog[data-app-settings] button[type="submit"].btn-plot'); await page.waitForTimeout(150); };
const openPrint = async () => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog', { timeout: 120000 });
  if (await page.locator('dialog.pc-dialog [data-fit-ask]').count()) { await click('notyet'); await page.waitForSelector('dialog.pc-dialog [data-print-choice]'); }
  await page.waitForSelector('dialog.pc-dialog [data-print-choice]');
};
const text = (sel) => page.locator('dialog.pc-dialog ' + sel).first().textContent();
const mine = () => h.problems.filter((p) => !/status of 429/.test(p));

try {
  console.log('\n== MW.369: printer and material lists');
  // before: one bed typed in Settings, one gap remembered under a typed name, no lists
  await pc(() => {
    localStorage.removeItem('partcraft.printlists');
    const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); s.bed = [220, 220, 250]; localStorage.setItem('partcraft.settings', JSON.stringify(s));
    localStorage.setItem('partcraft.gaps', JSON.stringify({ gaps: [{ printer: 'Old typed', material: 'pla', gap: 0.2, at: '2026-01-01T00:00:00.000Z' }] }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen);

  // 1
  await openSettings();
  const mp = page.locator('[data-pl-printer="My printer"]');
  ok(await mp.count() === 1 && /220 × 220 × 250/.test(await mp.textContent()), '1: the old bed shows as "My printer": ' + (await mp.textContent()).trim());
  const nStarter = await page.locator('[data-pl-starter] option').count();
  ok(nStarter >= 16, '1: the starter list has ' + nStarter + ' printers');
  const idx = await page.evaluate(() => [...document.querySelectorAll('[data-pl-starter] option')].findIndex((o) => /^256 mm cube/.test(o.textContent)));
  await page.selectOption('[data-pl-starter]', String(idx)); await page.click('[data-pl-add-starter]');
  ok(await page.locator('[data-pl-printer="256 mm cube"]').count() === 1, '1: "256 mm cube" added from the starter list');
  const f = (n, v) => page.fill(`[data-pl-field="${n}"]`, v);
  await f('name', 'The big one'); await f('x', '300'); await f('y', '300'); await f('z', '400'); await f('nozzles', '0.4, 0.6'); await f('nozzle', '0.4');
  await page.click('[data-pl-add-hand]');
  const big = page.locator('[data-pl-printer="The big one"]');
  ok(await big.count() === 1 && /300 × 300 × 400/.test(await big.textContent()) && /0\.4, 0\.6/.test(await big.textContent()), '1: a printer by hand with two nozzles: ' + (await big.textContent()).trim());
  for (const name of ['PETG', 'TPU']) {
    const i = await page.evaluate((n) => [...document.querySelectorAll('[data-pl-m-starter] option')].findIndex((o) => o.textContent === n), name);
    await page.selectOption('[data-pl-m-starter]', String(i)); await page.click('[data-pl-add-m-starter]');
  }
  ok(await page.locator('[data-pl-material="PETG"]').count() === 1 && await page.locator('[data-pl-material="TPU"]').count() === 1, '1: PETG and TPU added from the starter materials');
  await shot('01-settings-lists');
  const L1 = await lists();
  ok(L1.printers.length === 3 && L1.materials.length === 2, '1: stored: ' + L1.printers.length + ' printers, ' + L1.materials.length + ' materials');
  // 5a: save the lists to a file now (they are cleared and read back below)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pl-save]')]);
  const listFile = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(listFile);
  ok(dl.suggestedFilename() === 'partcraft.printers.json' && JSON.parse(fs.readFileSync(listFile, 'utf8')).format === 'partcraft-printers', '5: the lists saved as ' + dl.suggestedFilename());
  await closeSettings();

  // 2: a part 12 × 12 × 450 is too tall for The big one (400)
  const tall = makePart('Tall', 12, 12, 450);
  await openPart(P.toJSON(tall), 'Tall.partcraft.json');
  await openPrint();
  ok(await text('[data-choice-bed]') .then((x) => /No printer chosen/.test(x)), '2: before a choice the window says no printer is chosen');
  await page.selectOption('dialog.pc-dialog [data-choice-printer]', 'The big one');
  await page.selectOption('dialog.pc-dialog [data-choice-nozzle]', '0.6');
  await page.selectOption('dialog.pc-dialog [data-choice-material]', 'PETG');
  const bedTxt = await text('[data-choice-bed]');
  ok(/larger than the bed of The big one/.test(bedTxt), '2: too big for the printer, named: ' + bedTxt.trim());
  ok(await page.locator('dialog.pc-dialog [data-choice-weights] [data-choice-row="PETG"]').count() === 1, '2: weight and cost row for PETG: ' + (await page.locator('dialog.pc-dialog [data-choice-weights] tbody tr').first().textContent()));
  await shot('02-print-window-toobig');
  const kept = await pc(() => window.partcraft.part.printChoice);
  ok(kept.printer.name === 'The big one' && kept.nozzle === 0.6 && kept.material.name === 'PETG', '2: the part keeps the printer, nozzle 0.6 and PETG (copies)');
  ok(await pc(() => window.partcraft.part.nozzle) === 0.6, '2: the part\'s nozzle width follows (0.6)');
  await click('cancel'); await gone();

  // 3: save, reload, the choice is kept
  const saved = await pc(async () => { const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => /\/partcraft\/dev\/part\.js/.test(u)); const M = await import(urls[0]); return M.toJSON(window.partcraft.part); });
  ok(JSON.parse(saved).printChoice?.printer?.name === 'The big one', '3: the saved file carries printChoice');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen);
  await openPart(saved, 'Tall.partcraft.json');
  await openPrint();
  ok(await page.locator('dialog.pc-dialog [data-choice-printer]').inputValue() === 'The big one' && await page.locator('dialog.pc-dialog [data-choice-nozzle]').inputValue() === '0.6' && await page.locator('dialog.pc-dialog [data-choice-material]').inputValue() === 'PETG', '3: after the reload the choice is kept');
  await click('cancel'); await gone();
  // delete the printer from the list: the part still shows its stored values, with the line that the list has none
  await openSettings();
  await page.click('[data-pl-remove="The big one"]');
  ok(await page.locator('[data-pl-printer="The big one"]').count() === 0, '3: "The big one" removed from the list');
  await closeSettings();
  await openPrint();
  const miss = await text('[data-choice-state="printer:missing"]');
  ok(/no printer called The big one/.test(miss) && /larger than the bed of The big one/.test(await text('[data-choice-bed]')), '3: stored values stay: "' + miss.trim() + '"');
  await shot('03-missing-printer');
  // 6 inside this window: the gap ladder opens with the part's printer and shows the older gap
  await click('gap');
  await page.waitForSelector('dialog.pc-dialog [data-gap-dialog]');
  ok(await page.locator('dialog.pc-dialog [data-gap-entry="0.2"]').count() === 1 && /Old typed/.test(await text('[data-gap-entry="0.2"]')), '6: the gap remembered under a typed name still shows: ' + (await text('[data-gap-entry="0.2"]')).trim());
  ok(await page.locator('dialog.pc-dialog [data-gap-printer]').inputValue() === 'The big one' && await page.locator('dialog.pc-dialog [data-gap-material]').inputValue() === 'PETG', '6: the ladder starts from the part\'s printer and material');
  await shot('06-gap-ladder');
  await click('cancel'); await gone();

  // 5: clear both lists, read the file
  await openSettings();
  await page.click('[data-pl-clear]');
  const cleared = await lists();
  ok(cleared.printers.length === 0 && cleared.materials.length === 0, '5: both lists cleared');
  await page.setInputFiles('[data-pl-file]', listFile);
  await page.waitForFunction(() => document.querySelectorAll('[data-pl-printers] li[data-pl-printer]').length === 3, null, { timeout: 5000 });
  const back = await lists();
  ok(back.printers.length === 3 && back.materials.length === 2 && back.printers.some((p) => p.name === 'The big one' && p.nozzles.join() === '0.4,0.6'), '5: reading the file brings both lists back (' + back.printers.length + ' printers, ' + back.materials.length + ' materials)');
  await shot('05-lists-back');
  await closeSettings();

  // 4: an assembly, one part in TPU
  const base = makePart('Base', 60, 40, 10), ring = makePart('Ring', 30, 30, 5);
  const asm = A.newAssembly('Kit');
  const b = A.insertPart(asm, base), r = A.insertPart(asm, ring);
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  b.place = T(0, 0, 0); r.place = T(0, 0, 40);
  await pc((t) => window.partcraft.openText(t, 'Kit.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300);
  await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-asm-print"]');
  await page.waitForSelector('[data-pp-window]');
  await page.selectOption('[data-pp-printer]', '256 mm cube'); await page.selectOption('[data-pp-material]', 'PETG');
  ok(await page.locator('[data-pp-bed-w]').inputValue() === '256', '4: choosing a printer fills the bed (256)');
  const ringRow = page.locator('[data-pp-row]', { hasText: 'Ring' });
  await ringRow.locator('[data-pp-part-material]').selectOption('TPU');
  await page.waitForTimeout(200);
  const mats = await page.getAttribute('[data-pp-plates]', 'data-pp-plate-materials');
  ok(mats.split('|').sort().join() === 'PETG,TPU', '4: plates are grouped by material: ' + mats);
  const wrows = await page.$$eval('[data-pp-weight]', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(wrows.length === 2 && wrows.every((x) => /g/.test(x)), '4: weight and cost per material: ' + wrows.join(' | '));
  await shot('04-parts-for-printing');
  const [d4] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="download"]')]);
  const f4 = path.join(TMP, d4.suggestedFilename()); await d4.saveAs(f4);
  const names = execFileSync('unzip', ['-Z1', f4], { encoding: 'utf8' }).trim().split('\n');
  ok(names.length === 2 && names.some((n) => /TPU/.test(n)) && names.some((n) => /PETG/.test(n)), '4: one plate set per material in the download: ' + names.join(', '));
  const kept4 = await pc(() => window.partcraft.asm?.print || null);
  ok(kept4?.choice?.printer?.name === '256 mm cube' && Object.values(kept4.parts).some((p) => p.material?.name === 'TPU'), '4: the assembly keeps the printer, the material and the part\'s own material');

  ok(mine().length === 0, 'no console errors' + (mine().length ? ': ' + mine().join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
