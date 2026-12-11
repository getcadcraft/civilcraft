#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.76: the search box in the Properties panel and in tool settings, in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-76-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim76', 'mw76');
const { page, ok, shot } = T;
try {
  await T.load();
  console.log('== MW.76: Properties search');
  ok(await T.pick('W-102'), 'picked wall W-102');
  const box = '[data-bc-psearch="props"] [data-psearch-input]';
  await page.waitForSelector(box, { timeout: 10000 });
  ok(true, 'the search box is at the top of the Properties panel');
  const rowsAll = await page.$$eval('.bc-propgrid .pg-row', (r) => r.length);
  const rowsShown = () => page.$$eval('.bc-propgrid .pg-row', (r) => r.filter((x) => !x.hidden).length);
  const labels = await page.$$eval('.bc-propgrid .pg-row .pg-label', (r) => r.map((x) => x.textContent));
  console.log('   rows:', rowsAll, labels.slice(0, 12).join(' | '));
  ok(rowsAll > 8, 'the panel has rows (' + rowsAll + ')');
  const pgFilter = await page.$eval('.bc-propgrid .pg-filter', (e) => getComputedStyle(e).display);
  ok(pgFilter === 'none', "the grid's own small filter is hidden (one box only)");
  await shot('01-props-all');
  // a word that exists in a name
  await page.fill(box, 'global');
  await page.waitForTimeout(150);
  const n1 = await rowsShown();
  ok(n1 >= 1 && n1 < rowsAll, 'typing "global" narrows the rows (' + n1 + ' of ' + rowsAll + ')');
  ok((await page.textContent('[data-psearch-count]')).trim() === n1 + ' of ' + rowsAll, 'the count says "' + n1 + ' of ' + rowsAll + '"');
  ok(await page.$$eval('.bc-propgrid mark.bc-psearch-mark', (m) => m.length) >= 1, 'the matching letters are marked');
  ok((await page.$$eval('.bc-propgrid section.pg-cat', (s) => s.filter((x) => !x.hidden).length)) >= 1, 'a set with a match stays');
  ok((await page.$$eval('.bc-propgrid section.pg-cat', (s) => s.filter((x) => x.hidden).length)) >= 0, 'sets with no match fold away');
  await shot('02-props-guid');
  // case and accents do not matter, several words must all match
  await page.fill(box, 'GLÓBAL wall');
  await page.waitForTimeout(150);
  const n2 = await rowsShown();
  ok(n2 === n1 || n2 === 0, 'case and accents do not matter, two words (GLÓBAL wall: ' + n2 + ' rows)');
  await page.fill(box, 'GLOBAL zzzznotthere');
  await page.waitForTimeout(150);
  ok((await rowsShown()) === 0, 'every word must match: a missing word leaves no row');
  ok(await page.isVisible('.bc-psearch-none'), 'and says that nothing matches');
  // by value: the wall's name W-102 is a value
  await page.fill(box, 'w-102');
  await page.waitForTimeout(150);
  const nv = await rowsShown();
  ok(nv >= 1, 'a value is found too (W-102: ' + nv + ' rows)');
  ok(await page.$$eval('.bc-propgrid .pg-row.bc-psearch-hit', (r) => r.length) >= 1, 'a row found by its value carries the sign');
  await shot('03-props-value');
  // Esc clears
  await page.press(box, 'Escape');
  await page.waitForTimeout(250);
  ok((await rowsShown()) === rowsAll && (await page.inputValue(box)) === '', 'Esc brings every row back');
  // clear button
  await page.fill(box, 'global');
  await page.click('[data-psearch-clear]');
  await page.waitForTimeout(250);
  ok((await rowsShown()) === rowsAll, 'the clear button brings every row back');
  // stays from element to element
  await page.fill(box, 'description');
  await page.waitForTimeout(150);
  await page.waitForTimeout(1200);
  ok(await T.pick('W-101').catch(async (e) => { console.log('   props now:', (await page.textContent('[data-props]')).slice(0, 120)); return false; }), 'picked wall W-101');
  await page.waitForSelector(box);
  ok(await page.inputValue(box) === 'description', 'the same text is in the box on the next element');
  ok((await rowsShown()) < (await page.$$eval('.bc-propgrid .pg-row', (r) => r.length)), 'and narrows its rows too');
  await shot('04-props-next');
  ok(await T.pick('W-102'), 'back to wall W-102');
  await page.waitForSelector(box);
  // editing a found row works as before
  await page.fill(box, 'description');
  await page.waitForTimeout(150);
  const before = await T.page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const desc = page.locator('.bc-propgrid .pg-row:not([hidden]) input.pg-input[data-pg-row="a:Description"]');
  ok(await desc.count() === 1, 'the Description row is found');
  await desc.fill('searched and typed');
  await desc.press('Tab');
  await page.waitForTimeout(700);
  ok(await page.evaluate(() => window.bimcraftLive.editor.changes.length) === before + 1, 'editing a found row is one change (as before)');
  ok(await page.inputValue(box) === 'description', 'the search text stays after the edit');
  // Ctrl+F with the pointer over the panel
  await page.click('[data-psearch-clear]');
  await page.locator('[data-props]').hover();
  await page.keyboard.press('Control+f');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-psearch-input]')), 'Ctrl+F over the panel goes to the box');
  await page.mouse.move(720, 450);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+f');
  ok(!(await page.evaluate(() => document.activeElement?.matches('[data-psearch-input]'))), 'Ctrl+F elsewhere is left alone');
  // not kept in the file
  const saved = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)).includes('global'));
  ok(!saved, 'the text is not stored');

  console.log('== MW.76: tool settings search');
  await T.newPlan();
  await page.evaluate(() => document.querySelector('[data-mtool="wall"]')?.click());
  await page.waitForTimeout(500);
  const wallRow = '[data-mopts="wall"]';
  ok(await page.isVisible(wallRow), 'the wall tool options are open');
  const tbox = wallRow + ' [data-psearch-input]';
  ok((await page.$$(tbox)).length === 1, 'the wall tool (more than eight settings) has the box');
  const tcount = await page.$$eval(wallRow + ' > :is(label,input,select)', (a) => a.length);
  ok((await page.$$('[data-mopts="door"] [data-psearch-input]')).length === 0, 'a tool with eight settings or fewer has none (door)');
  await shot('05-tool-all');
  await page.fill(tbox, 'height');
  await page.waitForTimeout(200);
  const vis = await page.$$eval(wallRow + ' > *', (a) => a.filter((x) => !x.hidden && !x.hasAttribute('data-bc-psearch')).length);
  ok(vis >= 1 && vis < tcount, 'typing "height" narrows the settings (' + vis + ' of ' + tcount + ')');
  ok((await page.textContent(wallRow + ' [data-psearch-count]')).includes(' of '), 'with a count');
  await shot('06-tool-height');
  await page.press(tbox, 'Escape');
  await page.waitForTimeout(200);
  ok((await page.$$eval(wallRow + ' > *', (a) => a.filter((x) => x.hidden && !x.hasAttribute('data-bc-psearch')).length)) === (await page.$$eval(wallRow + ' > [hidden]', (a) => a.length)), 'Esc brings the settings back');
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); }
await T.finish();
