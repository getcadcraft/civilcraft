#!/usr/bin/env node
// lane: browser
// time-limit: 420
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gh-d4a.mjs — GitHub detailcraft#42, #58 and #38 in the real /lab/detailcraft page: Select by properties, a member stretched by
 * its end grip, ends cut plumb on a sloped beam with its shop drawing, and an IFC file's loose joints made into connections.
 *   tools/gpu-remote/run.sh --session gh-d4a --lab -- tools/detailcraft-test/browser-gh-d4a.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/detailcraft-gh-d4a');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const problems = [];
const open = async () => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  p.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });
  await p.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
  await p.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 240000 });
  await p.waitForTimeout(1500);
  return p;
};
let page = await open();
const settle = () => page.waitForTimeout(450);
const status = () => page.textContent('[data-status]');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const state = () => page.evaluate(() => JSON.parse(JSON.stringify(window.detailcraft.model.state)));
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function at(p) {
  const s = await page.evaluate((pt) => window.detailcraft.nodeScreen(pt), p);
  const box = await page.locator('[data-canvas]').boundingBox();
  return [box.x + s.x, box.y + s.y];
}
async function still(p) { let a = await at(p); for (let n = 0; n < 12; n++) { await settle(); const b = await at(p); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) return b; a = b; } return a; }

try {
  // ---- a frame: two beams on the level, one sloped ----
  const ids = await page.evaluate(() => {
    const m = window.detailcraft.model, ids = {};
    m.change('set', (tx) => {
      tx.setGrids({ x: [{ label: '1', at: 0 }, { label: '2', at: 4000 }, { label: '3', at: 6000 }], y: [{ label: 'A', at: 0 }, { label: 'B', at: 3000 }] });
      tx.setLevels([{ name: 'L1', z: 0 }]);
      ids.a = tx.addMember({ type: 'beam', profile: 'W12x26', start: [0, 0, 0], end: [4000, 0, 0] });
      ids.b = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 3000, 0], end: [4000, 3000, 0] });
      ids.s = tx.addMember({ type: 'beam', profile: 'W12x26', start: [0, 1500, 0], end: [4000, 1500, 1200] });
    });
    window.detailcraft.setTool('select'); window.detailcraft.setView('plan');
    window.detailcraft.view.fit();
    return ids;
  });
  await settle();
  const file = await page.evaluate(() => window.detailcraft.model.toJSON());

  // ---- after a reload, window selection works without choosing a tool first (the fix in #58) ----
  await page.close();
  page = await open();
  await page.evaluate((text) => { window.detailcraft.model.load(text); window.detailcraft.setView('plan'); window.detailcraft.view.fit(); }, file);
  await settle();
  const boxSel = await page.evaluate(() => window.detailcraft.view.boxSelect);
  ok(boxSel === true && (await page.evaluate(() => window.detailcraft.tool)) === 'select', 'a fresh page starts with window selection on');
  let a = await at([-800, -800, 0]), b = await at([5000, 3800, 0]);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up(); await settle();
  const n = await page.evaluate(() => window.detailcraft.selected.length);
  ok(n === 3, 'a window drag on the fresh page selects the three beams', String(n));

  // ---- the end grips ----
  await page.evaluate((id) => window.detailcraft.select({ kind: 'member', id }), ids.a);
  await settle();
  a = await still([4000, 0, 0]); b = await at([6000, 0, 0]);
  await shot('01-grips-plan');
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, a[1], { steps: 6 }); await page.mouse.move(b[0] + 3, b[1] + 2, { steps: 6 });
  const during = await status(); await shot('02-grip-dragging');
  await page.mouse.up(); await settle();
  let m = (await state()).members.find((x) => x.id === ids.a);
  ok(JSON.stringify(m.end) === '[6000,0,0]' && JSON.stringify(m.start) === '[0,0,0]', 'dragging the end grip moves that end onto grid 3, the start stays', JSON.stringify([m.start, m.end]));
  ok(/6000/.test(during), 'the status bar gives the new length while dragging', during);
  await act('undo'); await settle();
  m = (await state()).members.find((x) => x.id === ids.a);
  ok(JSON.stringify(m.end) === '[4000,0,0]', 'one undo puts it back');

  // ---- Select by properties ----
  await page.evaluate(() => window.detailcraft.select(null));
  await act('select-filter');
  await page.fill('[data-filter="profile"]', 'W12*');
  await settle();
  const count = await page.textContent('[data-filter-count]');
  await shot('03-select-by-properties');
  await page.click('[data-filter-go]'); await settle();
  const sel = await page.evaluate(() => window.detailcraft.selected.map((r) => r.id).sort().join());
  ok(/2 members match/.test(count) && sel === [ids.a, ids.s].sort().join(), 'Select by properties W12* picks the two W12x26 beams', count + ' | ' + sel);

  // ---- ends cut plumb on the sloped beam ----
  await page.evaluate((id) => { window.detailcraft.setView('3d'); window.detailcraft.select({ kind: 'member', id }); window.detailcraft.view.fit(); }, ids.s);
  await settle();
  for (const end of [0, 1]) {
    await page.locator('[data-end-cuts] select').nth(end).scrollIntoViewIfNeeded();
    await page.locator('[data-end-cuts] select').nth(end).selectOption('plumb'); await settle();
  }
  m = (await state()).members.find((x) => x.id === ids.s);
  ok(m.cuts.length === 2 && m.cuts.every((c) => c.kind === 'plumb'), 'Plumb chosen for both ends of the sloped beam', JSON.stringify(m.cuts));
  await page.locator('[data-end-cuts]').scrollIntoViewIfNeeded(); await shot('04-end-cuts');
  await page.getByRole('button', { name: /shop drawing/i }).first().click();
  await page.waitForTimeout(2500);
  await shot('05-shop-drawing');
  // the sheet is painted on a canvas: its words are read from 05-shop-drawing.png
  ok((await page.locator('dialog[open] canvas').count()) > 0, 'the shop drawing of the plumb-cut beam opens (05-shop-drawing.png)');
  await page.close();

  // ---- an IFC file: loose joints made into connections ----
  page = await open();
  await page.setInputFiles('[data-file]', path.join(REPO, 'tools/detailcraft-test/fixtures/gh-loose-joints.ifc'));
  await page.waitForTimeout(4000);
  const discard = page.locator('dialog[open] button[data-key="discard"], dialog[open] button[data-key="ok"]');
  if (await discard.count()) { await discard.first().click(); await page.waitForTimeout(3000); }
  for (const x of await page.locator('dialog[open] button[aria-label="Close"]').all()) await x.click().catch(() => {});
  await page.evaluate(() => { window.detailcraft.select(null); window.detailcraft.setView('3d'); window.detailcraft.view.fit(); });
  await settle();
  let s = await state();
  ok(s.connections.length === 0 && s.bolts.length === 22, 'the IFC file comes in as loose plates and bolts', s.connections.length + ' / ' + s.bolts?.length);
  await page.locator('[data-make-joints]').scrollIntoViewIfNeeded(); await shot('06-ifc-loose');
  await page.click('[data-make-joints]'); await page.waitForTimeout(1500);
  s = await state();
  ok(s.connections.length === 4 && !s.bolts.length && !s.members.some((x) => x.type === 'plate'), 'Make connections: two end plates and two shear tabs take the joints place', JSON.stringify(s.connections.map((c) => c.type)) + ' ' + await status());
  await page.evaluate(() => window.detailcraft.select({ kind: 'conn', id: window.detailcraft.model.state.connections[0].id }));
  await settle(); await shot('07-ifc-connections');
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err.message));
  await shot('error').catch(() => {});
} finally {
  ok(problems.length === 0, 'no console errors, no native dialogs', problems.slice(0, 6).join(' | '));
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
