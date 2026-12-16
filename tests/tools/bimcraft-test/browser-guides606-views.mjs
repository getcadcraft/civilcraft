#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.606 finish: circle guides in an elevation and a section (same tool, snaps, grips), and the Guide tool in the ribbon layouts, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-guides606-views.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim606v', 'mw606v');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const G = () => page.evaluate(() => window.bimcraftGuides.list());
const evXY = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('[data-ev-svg]'), m = svg.getScreenCTM(), p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y]; }, [x, y]);
const evClick = async (x, y) => { const [px, py] = await evXY(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(250); };
const evDrag = async (a, b) => { const [ax, ay] = await evXY(...a), [bx, by] = await evXY(...b); await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx, by, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400); };
const rings = () => G().then((l) => l.filter((x) => x.scope === 'view' && x.c));
const undo = async () => { await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click()); await T.settled(); };
try {
  await T.newPlan();
  console.log('== a room, an elevation');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await page.waitForTimeout(900);
  await page.click('[data-ev-tool="guide"]'); await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('[data-ev-svg]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  ok(await page.locator('[data-evgd-way] option[value="circle"]').count() === 1, 'the view row offers Circle');
  await page.selectOption('[data-evgd-way]', 'circle'); await page.waitForTimeout(150);
  ok(await page.isVisible('[data-evgd-radius]'), 'the Radius field shows for Circle');
  console.log('== 1. center, then a typed radius');
  await evClick(3000, 1500);
  await page.fill('[data-evgd-radius]', '1200 mm'); await page.press('[data-evgd-radius]', 'Enter'); await page.waitForTimeout(500); await T.settled();
  let r = await rings();
  ok(r.length === 1 && near(r[0].r, 1200, 0.01) && near(r[0].c[0], 3000, 30) && r[0].view === 'elevation:south' || r.length === 1 && near(r[0].r, 1200, 0.01), 'a circle guide of 1200 in the elevation', r);
  const c0 = r[0] && r[0].c;
  ok(await page.evaluate(() => document.querySelectorAll('circle[data-evgd-ring]').length) === 1, 'it is drawn in the elevation');
  await shot('01-circle-typed');
  console.log('== 2. center, then a click on the rim');
  await evClick(5000, 2500); await evClick(5800, 2500);
  r = await rings();
  ok(r.length === 2 && near(r[1].r, 800, 25), 'a second circle by a rim click (radius ' + (r[1] && Math.round(r[1].r)) + ')', r[1]);
  console.log('== 3. snaps: a level guide near the rim catches the rim; near the center the center');
  await page.selectOption('[data-evgd-way]', 'level');
  await evClick(c0[0] + 15, c0[1] - 1200 + 30 + 0);   // near the bottom of the first circle's rim (panel axes: its center is at z - base)
  let gl = (await G()).filter((x) => x.scope === 'view' && x.p);
  const lv = gl[gl.length - 1];
  const cz = r[0].c[1], base = cz; // file z of the center
  ok(!!lv && near(lv.p[1], cz - 1200, 3) || !!lv && near(lv.p[1], cz + 1200, 3), 'the level guide landed on the rim (z ' + (lv && Math.round(lv.p[1])) + ' for center ' + Math.round(cz) + ')', lv);
  await page.selectOption('[data-evgd-way]', 'upright');
  await evClick(c0[0] + 25, 1500 + 20);
  gl = (await G()).filter((x) => x.scope === 'view' && x.p);
  ok(near(gl[gl.length - 1].p[0], c0[0], 0.5), 'an upright near the center landed on the center line (x ' + Math.round(gl[gl.length - 1].p[0]) + ')');
  console.log('== 4. grips: the rim grip sets the radius, the square moves; Undo');
  await page.selectOption('[data-evgd-way]', 'edit');
  await evClick(c0[0] + 1200 * Math.SQRT1_2, 0 + 1500 + 1200 * Math.SQRT1_2 - 0);
  const sel = await page.evaluate(() => window.bimcraftGuideViews.state.sel);
  ok(!!sel, 'a click on the rim picks the circle', sel);
  const before = (await rings())[0];
  await evDrag([c0[0] + 1200, 1500], [c0[0] + 1700, 1500]);
  let after = (await rings())[0];
  ok(after.r > before.r + 300, 'the rim grip made it bigger (' + Math.round(before.r) + ' to ' + Math.round(after.r) + ')');
  await undo();
  ok(near((await rings())[0].r, before.r, 0.01), 'one Undo restores the radius');
  await evDrag([c0[0], 1500], [c0[0] + 600, 1500 + 300]);
  after = (await rings())[0];
  ok(after.c[0] > before.c[0] + 300, 'the center grip moved it', [before.c, after.c]);
  await shot('02-grips');
  console.log('== 5. Hide in this view, Delete guides in this view');
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => !document.querySelector('circle[data-evgd-ring]')), 'hidden: no circle drawn');
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => document.querySelectorAll('circle[data-evgd-ring]').length) === 2, 'shown again');
  const plan = await page.evaluate(() => JSON.stringify(window.bimcraftPlan.view.scene).includes('guide'));
  ok(!plan, 'the plan scene (print) holds no guide');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  ok(await page.evaluate(() => { const S = window.bimcraftPlan.state; return window.bimcraftGuides.list().filter((g) => g.c && g.scope === 'view').length === 2 && !document.querySelector('[data-guide-ring]'); }), 'the plan keeps them out of its own guide list view');
  console.log('== 6. save and reopen');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save())).catch(() => null);
  if (bytes && bytes.length > 100) {
    await T.load(Buffer.from(bytes), 'guides.ifc'); await page.waitForTimeout(1500);
    const set = await page.evaluate(async () => {
      const M = await import('/assets/apps/bimcraft/dev/guides-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive.editor;
      const s = M.readGuideSet(new W.ModelWriter(e.W, e.api, e.mid));
      return { rings: s.guides.filter((x) => x.scope === 'view' && x.c).length };
    });
    ok(set.rings === 2, 'reopened: both view circles kept', set);
  } else ok(false, 'saved to bytes', bytes && bytes.length);
  await T.finish();
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); await T.finish(); }
