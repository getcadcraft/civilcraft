#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-show-on-columns.mjs — MW.711: Show on levels on columns, column types and stairs, in /lab/bimcraft with real clicks
 * (beside the walls' check in browser-plans.mjs, section "through").
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-show-on-columns.mjs --shots tmp/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (p) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, p);
const planClick = async (x, y) => { const [px, py] = await at([x, y]); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
const tool = async (name) => {
  if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click(name === 'stair' ? '[data-stair-ramp-tools] > summary' : '[data-res-tools] summary');
  await page.click(`[data-mtool="${name}"]`);
};
const goLevel = async (name) => { const v = await page.$$eval('[data-model-level] option', (o, n) => o.find((x) => x.textContent === n)?.value, name); await page.selectOption('[data-model-level]', v); await settled(); await page.evaluate(() => window.bimcraftPlan.view.fit()); };
/** What the shown plan has of other levels' columns and stairs. */
const sc = () => page.evaluate(() => {
  const s = window.bimcraftPlan.view.scene, cls = window.bimcraftGrids.state.cols.map((c) => window.bimcraftRes.api.kb() + c.id);
  const stairs = window.bimcraftRes.state?.stairs || [], sk = stairs.map((x) => window.bimcraftRes.api.kb() + x.id);
  return {
    cut: s.cut.filter((c) => cls.includes(c.key) && c.homeLevel !== undefined).length,
    home: s.cut.filter((c) => cls.includes(c.key) && c.homeLevel === undefined).length,
    through: (s.through || []).filter((c) => cls.includes(c.key)).map((c) => c.as),
    stairs: s.symbols.filter((x) => sk.includes(x.key)).map((x) => (x.noPick ? (x.pale ? 'lighter' : 'outline') : x.homeLevel !== undefined ? 'cut' : 'full')),
  };
});
const colKey = (i) => page.evaluate((n) => window.bimcraftRes.api.kb() + window.bimcraftGrids.state.cols[n].id, i);
const colAt = (i) => page.evaluate((n) => window.bimcraftGrids.state.cols[n].at, i);
const selection = () => page.evaluate(() => [...(document.querySelector('[data-canvas]').viewer.selection || [])]);
const pick = async (keys) => { await page.evaluate((k) => window.bimcraftVis.pick(k), keys); await settled(); };
const choose = async (sel, v) => { await page.waitForSelector(sel, { timeout: 8000 }); await page.selectOption(sel, v); await settled(); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.render'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'ShowOn');
  await page.fill('[data-new-levels]', '3');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building ShowOn/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await goLevel('Level 1');

  console.log('== A column through three levels');
  await tool('wall');
  for (const p of [[0, 0], [8000, 0]]) await planClick(...p);
  await page.keyboard.press('Escape'); await settled();
  await tool('column');
  await planClick(2000, 3000);
  await planClick(5000, 3000);
  await page.keyboard.press('Escape'); await tool('select');
  ok(await page.evaluate(() => window.bimcraftGrids.state.cols.length) === 2, 'two columns placed on Level 1');
  for (const i of [0, 1]) {
    await pick([await colKey(i)]);
    await choose('[data-mp-coltop]', 'fixed');
    await page.fill('[data-mp-colheight]', '9000'); await page.press('[data-mp-colheight]', 'Enter'); await settled();
  }
  await goLevel('Level 2');
  let r = await sc();
  ok(!r.cut && !r.through.length, 'nothing set: Level 2 shows neither, as before ' + JSON.stringify(r));
  await goLevel('Level 1');
  await pick([await colKey(0)]);
  await choose('[data-mp-showon]', 'all');
  await choose('[data-mp-showas]', 'cut');
  await shot('01-column-home');
  for (const lv of ['Level 2', 'Level 3']) {
    await goLevel(lv); r = await sc();
    ok(r.cut === 1 && !r.through.length, lv + ': the column is drawn cut ' + JSON.stringify(r));
  }
  await pick([]);
  await planClick(...await colAt(0));
  ok((await selection()).join() === String(await colKey(0)), 'clicked on Level 3: it is selected', JSON.stringify(await selection()));
  await page.waitForSelector('[data-mp-gohome]', { timeout: 8000 });
  ok(await page.isDisabled('[data-mp-colheight]') && await page.isEnabled('[data-mp-showas]'), 'Properties there: height is read only, Drawn there as can change');
  ok(/Level 1/.test(await page.textContent('[data-model-props]')), 'Properties names the home level');
  await shot('02-column-cut-level3');
  await page.click('[data-mp-gohome]'); await settled();
  ok(await page.evaluate(() => window.bimcraftPlan.state.level === window.bimcraftPlan.state.data.levels.find((l) => l.name === 'Level 1').id), 'the button goes to Level 1');

  console.log('== Lighter is not picked');
  await pick([await colKey(0)]);
  await choose('[data-mp-showas]', 'lighter');
  await goLevel('Level 2'); r = await sc();
  ok(r.through.join() === 'lighter', 'Level 2: lighter ' + JSON.stringify(r));
  await pick([]);
  await planClick(...await colAt(0));
  ok(!(await selection()).includes(await colKey(0)), 'a click on the lighter column does not pick it');

  console.log('== Column type');
  await goLevel('Level 1');
  await pick([await colKey(0)]);
  await choose('[data-mp-showon]', '');
  await choose('[data-mp-showas]', '');
  await choose('[data-mp-type-showon]', 'all');
  await choose('[data-mp-type-showas]', 'cut');
  await shot('03-column-type');
  await goLevel('Level 2'); r = await sc();
  ok(r.cut === 2, 'set on the column type: both columns cut on Level 2 ' + JSON.stringify(r));

  console.log('== A stair, ticked levels, outline');
  await goLevel('Level 1');
  await tool('stair');
  await planClick(1000, 6000); await planClick(5000, 6000);
  await page.keyboard.press('Escape'); await tool('select');
  // a stair's own line has no geometry: the app's pick of it goes by one of its parts (as a 3D pick does)
  const key2 = async () => page.evaluate(() => window.bimcraftRes.api.kb() + window.bimcraftRes.state.stairs[0].parts[0]);
  await goLevel('Level 2'); r = await sc();
  ok(r.stairs.join() === 'full', 'nothing set: Level 2 (where it arrives) draws it as before ' + JSON.stringify(r));
  await goLevel('Level 1');
  await planClick(2000, 6000);
  await choose('[data-mp-sttop]', 'rise');
  await page.fill('[data-mp-strise]', '6000'); await page.press('[data-mp-strise]', 'Enter'); await settled();
  await pick([await key2()]);
  await choose('[data-mp-showon]', 'list');
  await page.waitForSelector('[data-mp-showlevel]');
  const boxes = () => page.$$eval('[data-mp-showlevel]', (b) => b.map((x) => ({ id: x.getAttribute('data-mp-showlevel'), on: x.checked, name: x.parentElement.textContent.trim() })));
  ok((await boxes()).map((b) => b.name).join() === 'Level 2,Level 3', 'ticks for the two levels it reaches ' + JSON.stringify(await boxes()));
  const tick = async (name, on) => { const b = (await boxes()).find((x) => x.name === name); if (b.on !== on) { await page.click(`[data-mp-showlevel="${b.id}"]`); await settled(); await page.waitForSelector('[data-mp-showlevel]'); } };
  await tick('Level 3', true); await tick('Level 2', false);
  await choose('[data-mp-showas]', 'outline');
  await shot('04-stair-home');
  await goLevel('Level 2'); r = await sc();
  ok(!r.stairs.length, 'Level 2 (not ticked) leaves the stair out ' + JSON.stringify(r));
  await goLevel('Level 3'); r = await sc();
  ok(r.stairs.join() === 'outline', 'Level 3 (ticked) shows its outline ' + JSON.stringify(r));
  await shot('05-stair-outline-level3');

  console.log('== Walls, columns and a stair together');
  await goLevel('Level 1');
  const wallKey = await page.evaluate(() => window.bimcraftRes.api.kb() + window.bimcraftPlan.state.data.walls[0].id);
  await pick([wallKey]);
  await page.waitForSelector('[data-mp-height]');
  await page.selectOption('[data-mp-top]', 'fixed'); await settled();
  await page.fill('[data-mp-height]', '9000'); await page.press('[data-mp-height]', 'Enter'); await settled();
  const wk = await page.evaluate(() => window.bimcraftRes.api.kb() + window.bimcraftPlan.state.data.walls[0].id);
  await pick([wk, await colKey(0), await key2()]);
  await page.waitForSelector('[data-model-props] [data-mp-showon]', { timeout: 8000 });
  await shot('06-mixed');
  await choose('[data-model-props] [data-mp-showon]', 'home');
  const values = () => page.evaluate(() => [window.bimcraftPlan.state.data.walls[0].showOn || '', window.bimcraftGrids.state.cols[0].showOn || '', window.bimcraftRes.state.stairs[0].showOn]);
  const v1 = await values();
  ok(v1[0] === 'home' && v1[1] === 'home' && v1[2] === 'home', 'mixed pick: all three set ' + JSON.stringify(v1));
  await page.keyboard.press('Control+z'); await settled();
  await page.waitForTimeout(1500); await settled();
  const v2 = await values();
  ok(v2[0] !== 'home' && v2[1] !== 'home' && v2[2] !== 'home', 'one Undo takes all three back ' + JSON.stringify(v2));

  console.log('== Save and reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]);
  const bytes = fs.readFileSync(await dl.path()), text = bytes.toString('utf8');
  ok(/IFCCOLUMNTYPE/.test(text) && /'ShowOn'/.test(text), 'the saved IFC holds ShowOn');
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'reopened.ifc', mimeType: 'application/x-step', buffer: bytes });
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 2000 }).catch(() => null);
  if (asked) await asked.click();
  await waitStatus(/^Opened reopened/, 90000);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 15000 }).catch(async () => { await page.click('[data-model-toggle]'); });
  await settled();
  await goLevel('Level 2'); r = await sc();
  ok(r.cut === 2, 'reopened: the column type still cuts both columns on Level 2 ' + JSON.stringify(r));
  await goLevel('Level 3'); r = await sc();
  ok(r.cut === 2 && r.stairs.join() === 'outline', 'reopened: Level 3 has the columns cut and the stair outlined ' + JSON.stringify(r));
  await shot('07-reopened-level3');
} catch (e) {
  fail++; console.log('  FAIL ' + e.message.split('\n')[0]); await shot('99-fail');
}
if (problems.length) { fail++; console.log('  FAIL page errors: ' + problems.slice(0, 5).join(' | ')); }
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
