#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.488: section, elevation and callout names typed at the marker, in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-488-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim488', 'mw488', { viewport: { width: 1280, height: 800 } });
const { page, ok, shot } = T;
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.6; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [5000, 0], [5000, 3500], [0, 3500], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape');
  console.log('== place an elevation marker, a section line and a callout');
  await T.tool('elevation'); await T.planClick(2500, -3000); await T.planClick(2500, 0); await T.settled();
  await T.tool('section'); await T.planClick(500, 1800); await T.planClick(4500, 1800); await T.settled();
  await T.tool('callout'); await T.planClick(300, 300); await T.planClick(2200, 1500); await T.settled();
  await T.tool('select'); await page.waitForTimeout(400);
  const L = () => page.evaluate(() => window.bimcraftMarkerNames.list());
  let list = await L();
  const ev = list.find((m) => m.kind === 'elevation'), sec = list.find((m) => m.kind === 'section'), co = list.find((m) => m.kind === 'callout');
  ok(!!ev && !!sec && !!co, 'the plan lists an elevation marker, a section line and a callout', list);
  const dbl = async (m) => { const [x, y] = await T.at(m.at[0], m.at[1]); await page.mouse.move(x, y); await page.mouse.dblclick(x, y); await page.waitForTimeout(200); };
  const box = () => page.$('[data-mk-edit]');
  const undo = async () => { await page.evaluate(() => document.querySelector('[data-undo]')?.click()); await T.settled(); };
  const view = () => page.evaluate(() => window.bimcraftPlan.state.callout || window.bimcraftPlan.state.kind);

  console.log('== 1. elevation: double-click the number, type, Enter');
  const before = await view();
  await dbl(ev);
  ok(!!(await box()), 'a text box opened at the marker');
  ok((await page.inputValue('[data-mk-edit]')) === ev.name, 'it holds the name now (' + ev.name + ')');
  const p = await page.evaluate(() => { const b = document.querySelector('[data-mk-edit]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  const [ex, ey] = await T.at(ev.at[0], ev.at[1]);
  ok(Math.hypot(p[0] - ex, p[1] - ey) < 6, 'the box sits on the marker text');
  ok((await view()) === before, 'the view did not change to the elevation (the first click waited)');
  await shot('01-box');
  await page.fill('[data-mk-edit]', 'Lobby'); await page.keyboard.press('Enter'); await T.settled();
  ok(!(await box()), 'Enter closed the box');
  list = await L();
  ok(list.find((m) => m.id === ev.id)?.name === 'Lobby', 'the marker is Lobby', list);
  ok(/Elevation Lobby/.test(await page.evaluate(() => document.querySelector('[data-model-browser], .bc-pb, body').textContent)), 'the Project browser lists Elevation Lobby');
  await undo();
  ok((await L()).find((m) => m.id === ev.id)?.name === ev.name, 'one Undo brings the old name back');

  console.log('== 2. section and callout');
  await dbl(sec); await page.fill('[data-mk-edit]', 'S9'); await page.keyboard.press('Enter'); await T.settled();
  ok((await L()).find((m) => m.id === sec.id)?.name === 'S9', 'the section line is S9');
  await undo(); ok((await L()).find((m) => m.id === sec.id)?.name === sec.name, 'Undo: the section line is back');
  await dbl(co); await page.fill('[data-mk-edit]', 'Kitchen'); await page.keyboard.press('Enter'); await T.settled();
  ok((await L()).find((m) => m.id === co.id)?.name === 'Kitchen', 'the callout is Kitchen');
  await shot('02-callout');
  await undo(); ok((await L()).find((m) => m.id === co.id)?.name === co.name, 'Undo: the callout is back');

  console.log('== 3. a name another view of that kind has is refused');
  await T.tool('select');
  await T.tool('section'); await T.planClick(500, 2600); await T.planClick(4500, 2600); await T.settled(); await T.tool('select'); await page.waitForTimeout(300);
  list = await L();
  const secs = list.filter((m, i) => m.kind === 'section' && list.findIndex((x) => x.id === m.id) === i);   // a section line shows its letter at both ends
  ok(secs.length === 2, 'two sections now', secs);
  await dbl(secs[1]); await page.fill('[data-mk-edit]', secs[0].name); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(!!(await box()), 'the box stays open');
  ok(/already called/.test(await page.evaluate(() => document.body.textContent)), 'the reason is said');
  ok((await box().then((b) => b?.getAttribute('aria-invalid'))) === 'true', 'the box is marked invalid');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(!(await box()), 'Esc closes it');
  ok((await L()).find((m) => m.id === secs[1].id)?.name === secs[1].name, 'the name is as it was');

  console.log('== 4. Esc leaves it; F2 opens it');
  await dbl(co); await page.fill('[data-mk-edit]', 'Nope'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok((await L()).find((m) => m.id === co.id)?.name === co.name, 'Esc: the callout is unchanged');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('F2'); await page.waitForTimeout(200);
  ok(!!(await box()), 'F2 opens the box for the marker last used');
  await page.keyboard.press('Escape');

  console.log('== 5. a plan turned 30 degrees');
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.setTurn?.(Math.PI / 6); pv.render(); });
  await page.waitForTimeout(300);
  await dbl(sec);
  const b2 = await box();
  ok(!!b2, 'the box opens in the turned plan');
  if (b2) {
    const q = await page.evaluate(() => { const b = document.querySelector('[data-mk-edit]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const [sx, sy] = await T.at(sec.at[0], sec.at[1]);
    ok(Math.hypot(q[0] - sx, q[1] - sy) < 6, 'it sits on the text');
    await shot('03-turned');
    await page.keyboard.press('Escape');
  }
} catch (e) { console.log('  FAIL exception ' + (e.stack || e)); T.ok(false, 'ran to the end'); }
await T.finish();
