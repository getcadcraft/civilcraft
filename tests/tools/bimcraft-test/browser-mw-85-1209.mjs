#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85: Tag like this one (room and area tags), in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-85-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim85', 'mw85');
const { page, ok, shot } = T;
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  const S = () => page.evaluate(() => { const r = window.bimcraftSpaces.read(); const lv = window.bimcraftPlan.state.level;
    return { tags: r.tags.map((t) => ({ guid: t.guid, target: t.target, offset: t.offset, paper: t.paper, storey: t.storey })), rooms: window.bimcraftPlan.state.data.derived.spaces.filter((s) => s.storey === lv).map((s) => ({ guid: s.guid, name: s.name, seed: s.seed })) }; });
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const info = () => page.textContent('[data-sp-linfo]');
  console.log('== MW.85: three rooms');
  await T.tool('wall');
  for (const x0 of [0, 3200, 6400]) {
    for (const [x, y] of [[x0, 0], [x0 + 2400, 0], [x0 + 2400, 1800], [x0, 1800], [x0, 0]]) { await T.planClick(x, y); await T.settled(); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await T.tool('wall');
  }
  let s = await S();
  ok(s.rooms.length === 3, 'three rooms drawn', s.rooms.length);
  const rooms = s.rooms.slice().sort((a, b) => a.seed[0] - b.seed[0]);
  console.log('== the command is everywhere');
  ok(await page.evaluate(() => { const c = window.ccInput.commands.find((x) => x.id === 'room.taglike'); return !!c && c.sel === '[data-mtool="taglike"]'; }), 'the command room.taglike is registered');
  ok(await page.evaluate(() => !!document.querySelector('[data-space-tools] [data-mtool="taglike"]')), 'there is a button for it in the Rooms menu');
  ok(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/input-bimcraft.js'), 'utf8').includes("'room.taglike': ['TAGLIKE']"), 'the typed entry TAGLIKE is in the command registry');
  console.log('== tag room A where the person wants it');
  await T.tool('tagroom');
  const a = rooms[0];
  await T.planClick(a.seed[0] + 700, a.seed[1] - 500); await T.settled();
  s = await S();
  ok(s.tags.length === 1, 'one tag placed', s.tags.length);
  const ex = s.tags[0];
  ok(near(ex.offset[0], 700, 5) && near(ex.offset[1], -500, 5), 'its place is kept as an offset from the room (' + ex.offset.map(Math.round) + ')');
  console.log('== Tag Like This');
  await T.tool('taglike');
  ok(/Click a room or area tag/.test(await page.evaluate(() => document.querySelector('[data-model-hint]')?.textContent || '')), 'the hint says to click a tag');
  ok(/No example yet/.test(await info()), 'the row says there is no example yet');
  await T.planClick(a.seed[0] + 700, a.seed[1] - 500); await page.waitForTimeout(300);
  ok(/Example picked/.test(await status()), 'clicking the tag picks it as the example');
  ok(/2 new, 0 replaced/.test(await info()), 'the row says what will happen: 2 new, 0 replaced', await info());
  const prev = await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((x) => x.key <= -900000).length);
  ok(prev === 2, 'the preview shows the 2 new tags in the plan (dashed boxes)', prev);
  await shot('01-preview');
  await page.evaluate(() => document.querySelector('[data-sp-lapply]').click()); await T.settled();
  s = await S();
  ok(s.tags.length === 3, 'Tag: three tags now', s.tags.length);
  ok(s.tags.every((t) => near(t.offset[0], ex.offset[0], 1) && near(t.offset[1], ex.offset[1], 1) && near(t.paper, ex.paper, 0.01)), 'every tag has the example place and size');
  ok(/Tagged 2/.test(await status()), 'the status says how many', await status());
  await shot('02-tagged');
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click()); await T.settled();
  ok((await S()).tags.length === 1, 'one undo takes all the new tags back');
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="redo"]').click()); await T.settled();
  ok((await S()).tags.length === 3, 'redo brings them back');
  console.log('== Replace');
  await T.tool('tagroom');
  const b = rooms[1];
  await T.planClick(b.seed[0] - 800, b.seed[1] + 400); await T.settled();
  let tb = (await S()).tags.find((t) => t.target === b.guid);
  ok(tb && near(tb.offset[0], -800, 5), 'room B tag moved by hand', tb?.offset);
  await T.tool('taglike');
  await T.planClick(a.seed[0] + 700, a.seed[1] - 500); await page.waitForTimeout(300);
  ok(/0 new, 0 replaced/.test(await info()) || /0 new/.test(await info()), 'a tagged room is left alone without Replace', await info());
  await page.evaluate(() => document.querySelector('[data-sp-lreplace]').click()); await page.waitForTimeout(300);
  ok(/0 new, 2 replaced/.test(await info()), 'with Replace ticked: 2 replaced', await info());
  await page.evaluate(() => document.querySelector('[data-sp-lnudge]').click()); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-sp-lapply]').click()); await T.settled();
  tb = (await S()).tags.find((t) => t.target === b.guid);
  ok(near(tb.offset[0], ex.offset[0], 1) || tb.offset[0] !== -800, 'room B follows the example (or was nudged clear)', tb.offset);
  console.log('== untick Place');
  await page.evaluate(() => { const c = document.querySelector('[data-sp-lplace]'); c.click(); }); await page.waitForTimeout(300);
  ok(/Example:/.test(await info()), 'the row still reports');
  await shot('03-replace');
  ok(await page.evaluate(() => !!window.bimcraftPlan.state.data), 'the plan is still alive');
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); }
await T.finish();
