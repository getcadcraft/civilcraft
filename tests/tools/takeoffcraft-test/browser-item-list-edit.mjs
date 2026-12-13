#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-item-list-edit.mjs — s-2396: an item's color and name are changed in the Items list itself. The color square is a color
 * picker; a double-click (or F2) renames the item in place (Enter keeps, Esc puts it back). One undo step each.
 * Run as root (session minted by admin.php):  node tools/takeoffcraft-test/browser-item-list-edit.mjs [--out dir]
 */
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PLAN = path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf');
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? process.argv[oi + 1] : null;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + x : '')); } };
const { chromium } = await import('playwright-core');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))
  .map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
const admin = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/takeoffcraft-test/admin.php'), ...a], { encoding: 'utf8' });
const S = JSON.parse(admin('session', 'main'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1232, height: 937 } });
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 30000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  await page.setInputFiles('[data-file-pdf]', PLAN);
  await page.waitForFunction(() => window.takeoffcraft.sheets().length === 1 && window.takeoffcraft.rendered() > 0, null, { timeout: 30000 });
  const ids = await page.evaluate(() => { const m = window.takeoffcraft.model; return [['Plinthes bois', 'linear'], ['Protection murale', 'linear'], ['Tablettes', 'area']].map(([n, ty]) => m.addItem({ name: n, type: ty })); });
  await page.waitForTimeout(400);
  const item = (id) => page.evaluate((id) => { const it = window.takeoffcraft.model.item(id); return { name: it.name, color: it.color.toLowerCase() }; }, id);
  const id = ids[1];

  console.log('\n== color from the list');
  const pick = page.locator(`[data-item-color="${id}"]`);
  ok(await pick.count() === 1, 'each item has a color picker');
  const box = await pick.boundingBox(), chip = await page.locator(`[data-item="${id}"] .tc-chip`).boundingBox();
  ok(box && chip && Math.abs(box.x - chip.x) < 3 && Math.abs(box.y - chip.y) < 3, 'the picker sits on the color square', JSON.stringify({ box, chip }));
  ok(await page.evaluate((id) => document.elementFromPoint(...(() => { const r = document.querySelector(`[data-item="${id}"] .tc-chip`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })())?.matches('[data-item-color]'), id), 'a click on the square reaches the picker, not the item button');
  await pick.evaluate((n) => { n.value = '#00aa55'; n.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(200);
  ok((await item(id)).color === '#00aa55', 'the item takes the new color', (await item(id)).color);
  ok(await page.locator(`[data-item="${id}"] .tc-chip`).evaluate((n) => getComputedStyle(n).backgroundColor) === 'rgb(0, 170, 85)', 'the list square shows it');
  if (OUT) await page.screenshot({ path: path.join(OUT, 'color.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok((await item(id)).color !== '#00aa55', 'Ctrl+Z puts the color back (one undo step)', (await item(id)).color);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(200);

  console.log('\n== rename from the list');
  await page.dblclick(`[data-item="${id}"] .tc-item-name`); await page.waitForTimeout(250);
  const rn = page.locator('[data-item-rename]');
  ok(await rn.count() === 1, 'a double-click opens a rename box');
  ok(await rn.evaluate((n) => n === document.activeElement && n.selectionStart === 0 && n.selectionEnd === n.value.length), 'the box has focus with the name selected');
  ok(await page.locator('li.is-renaming .tc-chip').count() === 1, 'the color square stays while renaming');
  await page.keyboard.type('Protection murale 40 cm ht'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  ok((await item(id)).name === 'Protection murale 40 cm ht', 'Enter keeps the new name', (await item(id)).name);
  ok(await page.locator(`[data-item="${id}"] .tc-item-name`).textContent() === 'Protection murale 40 cm ht', 'the list shows it');
  ok(await page.evaluate((id) => document.activeElement?.dataset?.item === id, id), 'focus goes back to the item');
  ok(await page.evaluate(() => window.takeoffcraft.view && true) && await page.evaluate((id) => document.querySelector('[data-item-h]')?.textContent.includes('40 cm ht'), id), 'the item editor heading follows');
  if (OUT) await page.screenshot({ path: path.join(OUT, 'renamed.png') });
  ok(await page.evaluate((id) => document.querySelector(`[data-item="${id}"]`).classList.contains('is-hl'), id), 'the item stays highlighted after the double-click');

  await page.focus(`[data-item="${id}"]`); await page.keyboard.press('F2'); await page.waitForTimeout(200);
  ok(await rn.count() === 1, 'F2 opens the rename box');
  await page.keyboard.type('Something else'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await item(id)).name === 'Protection murale 40 cm ht', 'Esc leaves the name as it was');
  ok(await rn.count() === 0, 'and closes the box');

  await page.dblclick(`[data-item="${ids[0]}"] .tc-item-name`); await page.waitForTimeout(200);
  await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok((await item(ids[0])).name === 'Plinthes bois', 'an empty name is refused, the old one kept');

  await page.dblclick(`[data-item="${ids[2]}"] .tc-item-name`); await page.waitForTimeout(200);
  await page.keyboard.type('Tablettes pied');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(250);
  ok((await item(ids[2])).name === 'Tablettes pied', 'clicking away keeps the typed name', (await item(ids[2])).name);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok((await item(ids[2])).name === 'Tablettes', 'Ctrl+Z puts the old name back (one undo step)', (await item(ids[2])).name);

  console.log('\n== keys while typing');
  await page.dblclick(`[data-item="${id}"] .tc-item-name`); await page.waitForTimeout(200);
  const tool0 = await page.evaluate(() => window.takeoffcraft.tool?.() ?? document.querySelector('[data-tool][aria-pressed="true"]')?.dataset.tool);
  await page.keyboard.type(' LAC'); await page.waitForTimeout(150);
  const tool1 = await page.evaluate(() => window.takeoffcraft.tool?.() ?? document.querySelector('[data-tool][aria-pressed="true"]')?.dataset.tool);
  ok(tool0 === tool1, 'tool letters typed in the box do not switch tools', tool0 + ' → ' + tool1);
  await page.keyboard.press('Escape');
} catch (e) { fail++; console.log('  FAIL ' + e.stack); }
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
