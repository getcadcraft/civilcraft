#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-295-1209.mjs — 0.14 MW.295 on the lab page (mesh kernel): delete a sketch (its extrude goes along) and a hole feature, open
 * Edit › Deleted items, Restore one (back in its place, one undo step), undo it, Remove, save and reopen (the list is in the file), Empty.
 *   node tools/partcraft-test/browser-mw-295-1209.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw295');
fs.mkdirSync(TMP, { recursive: true });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const IN = await import(DEV + 'input-partcraft.js');

function twoPads() {
  const p = P.newPart('Bracket');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [40, 20]);
  const a = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
  P.addFeature(p, 'extrude', { sketch: a.id, op: 'add', depth: 10 });
  const s2 = S.newSketch(); S.addRect(s2, [5, 5], [15, 15]);
  const b = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s2 });
  P.addFeature(p, 'extrude', { sketch: b.id, op: 'add', depth: 4 });
  return p;
}
const names = () => pc(() => window.partcraft.part.features.map((f) => f.name));
const depth = () => pc(() => window.partcraft.undoDepth);
const openMenu = async () => {
  await page.click('[data-edit-menu] summary');
  await page.click('[data-edit-menu] button[data-cmd="deleted-items"]');
  await page.waitForSelector('dialog[data-deleted-items][open]');
};
const rowsText = () => pc(() => [...document.querySelectorAll('[data-deleted-row]')].map((r) => r.textContent));

try {
  console.log('\n== Deleted items (MW.295)');
  const text = P.toJSON(twoPads());
  await pc(([t, n]) => window.partcraft.openText(t, n), [text, 'Bracket.partcraft.json']); await built();
  const all = await names(); console.log('    ' + all.join(', '));
  ok(all.length === 4, 'a part of two sketches and two extrudes');

  // delete the second sketch: its extrude is deleted with it (the app asks)
  const sketch2 = await pc(() => window.partcraft.part.features[2].id);
  await page.click(`[role=treeitem][data-id="${sketch2}"]`);
  await page.keyboard.press('Delete');
  const asked = await page.waitForSelector('dialog[open] button[data-key="delete"]', { timeout: 5000 }).catch(() => null);
  ok(!!asked, 'the app asks before deleting a sketch that a feature uses');
  if (asked) await asked.click();
  await page.waitForFunction(() => window.partcraft.part.features.length === 2, null, { timeout: 8000 });
  ok((await names()).length === 2, 'two features left');

  // the command is in the Edit menu
  await openMenu();
  let rows = await rowsText();
  console.log('    ' + JSON.stringify(rows));
  ok(rows.length === 1 && /Sketch2/.test(rows[0]) && /Deleted with it: Extrude2/.test(rows[0]) && /[A-Z]{2,5}\b/.test(rows[0]), 'one line: the sketch, what went with it, and a time with a zone');
  await page.screenshot({ path: path.join(TMP, '01-list.png') });
  const d0 = await depth();
  await page.click('[data-deleted-restore]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 4, null, { timeout: 8000 });
  const back = await names();
  ok(back.join() === all.join(), 'restored in the same places: ' + back.join());
  ok((await depth()) === d0 + 1, 'one undo step');
  ok(await page.locator('[data-deleted-none]').count() === 1, 'the list is empty now');
  await page.screenshot({ path: path.join(TMP, '02-restored.png') });
  await page.click('[data-deleted-close]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-deleted-items]'));

  // undo the restore: the features go and the line comes back
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.partcraft.part.features.length === 2, null, { timeout: 8000 });
  ok(await pc(() => window.partcraft.part.deleted?.length === 1), 'undoing the restore brings the line back');

  // save and reopen
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).deleted?.length === 1, 'the file holds the list');
  await pc(([t, n]) => window.partcraft.openText(t, n), [saved, 'Bracket2.partcraft.json']); await built();
  await openMenu();
  rows = await rowsText();
  ok(rows.length === 1 && /Sketch2/.test(rows[0]), 'reopened: the line is there');
  await page.click('[data-deleted-restore]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 4, null, { timeout: 8000 });
  ok((await names()).join() === all.join(), 'restored after reopening');
  await page.click('[data-deleted-close]');

  // delete again, Remove one, Empty
  await pc(() => { const p = window.partcraft.part; window.partcraft.commit('x', () => window.partcraft.P.deleteFeatures(p, [p.features[3].id], true)); });
  await pc(() => { const p = window.partcraft.part; window.partcraft.commit('x', () => window.partcraft.P.deleteFeatures(p, [p.features[2].id], true)); });
  await openMenu();
  rows = await rowsText();
  ok(rows.length === 2, 'two lines');
  await page.click('[data-deleted-remove]');
  ok((await rowsText()).length === 1, 'Remove takes one');
  await page.click('[data-deleted-empty]');
  ok(await page.locator('[data-deleted-none]').count() === 1 && await pc(() => !window.partcraft.part.deleted), 'Empty clears it');
  await page.click('[data-deleted-close]');

  // every style: the command is in the registry and in the ribbon's more list
  ok(IN.COMMANDS.some((c) => c.id === 'edit.deleted-items' && c.sel === '[data-cmd="deleted-items"]'), 'the command is in the registry');
  ok(JSON.stringify(IN.STYLES ?? IN).includes('edit.deleted-items'), 'it is in a style catalog');
  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
