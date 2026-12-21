#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-history-play.mjs — 0.16 ORS4.35 on https://getcadcraft.com/lab/partcraft: Edit > More > Play the history (the bar walks the steps
 * from nothing built to everything, the part grows; a second press stops where it is; the end puts the bar to "all built"; one Undo brings
 * the bar back to where it was) and Rebuild everything (same volume after, status line says how many steps).
 *   node tools/partcraft-test/browser-history-play.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors435/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume);
const rb = () => pc(() => window.partcraft.part.rollback);
const status = () => page.textContent('[data-status]');
const menu = async (cmd) => { await page.evaluate((c) => { const m = document.querySelector('[data-edit-menu]'); m.open = true; m.querySelector(`[data-cmd="${c}"]`).click(); m.open = false; }, cmd); };
const mk = () => ({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 7, rollback: null, features: Array.from({ length: 6 }, (_, i) => ({ id: 'f' + (i + 1), type: 'shape', kind: 'box', name: 'Box' + (i + 1), plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10 + i, width: 10, height: 10, centred: false })) });
try {
  await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), JSON.stringify(mk())); await settle();
  const full = await vol();
  ok(full > 0, 'part built, volume ' + full);
  ok(await page.$('[data-edit-menu] [data-cmd="history-play"]') !== null && await page.$('[data-edit-menu] [data-cmd="rebuild-all"]') !== null, 'Edit > More has Play the history and Rebuild everything');
  // play
  await menu('history-play');
  await page.waitForFunction(() => window.partcraft.part.rollback !== null && window.partcraft.part.rollback >= 0, null, { timeout: 5000 });
  ok(/Playing the history/.test(await status()), 'status says playing: ' + (await status()));
  await page.waitForFunction(() => window.partcraft.part.rollback >= 2, null, { timeout: 8000 });
  await built(); const v2 = await vol();
  ok(v2 > 0 && v2 < full, 'a part of the steps is built while it plays (' + v2 + ' < ' + full + ')');
  await shot('playing');
  await menu('history-play');   // stop
  const at = await rb(); ok(at !== null && at >= 2 && at < 6, 'stopped at step ' + at); ok(/Stopped at step/.test(await status()), 'status says stopped');
  await page.waitForTimeout(1500); ok(await rb() === at, 'it stays there');
  // play again carries on to the end
  await menu('history-play');
  await page.waitForFunction(() => window.partcraft.part.rollback === null, null, { timeout: 12000 });
  await settle();
  ok(Math.abs((await vol()) - full) < 1e-6 * full, 'at the end everything is built again, same volume');
  ok(/Played all 6 steps/.test(await status()), 'status says played all: ' + (await status()));
  // undo returns the bar to where it was when Play was started the second time (nothing built = at)
  await page.keyboard.press('Control+z'); await settle();
  ok(await rb() === at, 'one Undo puts the bar back where Play began (' + at + ')');
  await page.keyboard.press('Control+y'); await settle();
  // pick two steps and move them together
  await pc(() => { window.partcraft.part.rollback = null; }); await settle();
  await page.locator('.pc-tree .pc-node[data-id="f3"]').click();
  await page.locator('.pc-tree .pc-node[data-id="f4"]').click({ modifiers: ['Shift'] }); await settle();
  const ord = () => pc(() => window.partcraft.part.features.map((f) => f.id).join());
  ok(await ord() === 'f1,f2,f3,f4,f5,f6', 'order before');
  await page.click('.pc-hbar [data-act="move-up"]'); await settle();
  ok(await ord() === 'f1,f3,f4,f2,f5,f6', 'two picked steps moved up together: ' + await ord());
  await page.click('.pc-hbar [data-act="move-down"]'); await settle();
  ok(await ord() === 'f1,f2,f3,f4,f5,f6', 'and back down');
  await page.keyboard.press('Control+z'); await settle();
  ok(await ord() === 'f1,f3,f4,f2,f5,f6', 'one Undo undoes one move');
  await page.keyboard.press('Control+z'); await settle();
  // rebuild everything
  await pc(() => { window.partcraft.part.rollback = null; });
  await menu('rebuild-all'); await settle();
  ok(Math.abs((await vol()) - full) < 1e-6 * full, 'Rebuild everything: same volume');
  ok(/Rebuilt all 6 steps/.test(await status()), 'status says rebuilt: ' + (await status()));
  // the command is in the keyboard/command list
  ok(await pc(() => !!document.querySelector('[data-cmd="history-play"]')), 'command is in the page');
  ok(h.problems.length === 0, 'no console errors ' + h.problems.join(' / '));
} catch (e) { await h.failed(e); }
await h.finish();
