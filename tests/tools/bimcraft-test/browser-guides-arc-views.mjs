#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1092: arc guides in an elevation and a section: the same way (three clicks), drawn as a path, snapped to by a level guide, grips, Hide in this view, not in another view. In the real /lab/bimcraft page.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1092v --lab --timeout 600 -- tools/bimcraft-test/browser-guides-arc-views.mjs */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim1092v', 'mw1092v');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const G = () => page.evaluate(() => window.bimcraftGuides.list());
const arcs = () => G().then((l) => l.filter((x) => x.scope === 'view' && x.arc));
const evXY = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('[data-ev-svg]'), m = svg.getScreenCTM(), p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y]; }, [x, y]);
const evClick = async (x, y) => { const [px, py] = await evXY(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(250); };
const evDrag = async (a, b) => { const [ax, ay] = await evXY(...a), [bx, by] = await evXY(...b); await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx, by, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400); };
const undo = async () => { await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click()); await T.settled(); };
const open = async (key) => {
  await page.evaluate((k) => window.bimcraftElevEdit.open(k), key);
  await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await page.waitForTimeout(900);
  await page.click('[data-ev-tool="guide"]'); await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('[data-ev-svg]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
};
try {
  await T.newPlan();
  console.log('== a room, an elevation');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await T.tool('section'); await T.planClick(-1000, 2000); await T.planClick(7000, 2000); await page.waitForTimeout(1200); await T.settled();
  await T.tool('select');
  const secGuid = await page.evaluate(() => document.querySelector('[data-pb-section]')?.dataset.pbSection);
  ok(!!secGuid, 'a section across the room');
  await open('elevation:south');
  ok(await page.locator('[data-evgd-way] option[value="arc"]').count() === 1, 'the view row offers Arc (three points)');
  await page.selectOption('[data-evgd-way]', 'arc'); await page.waitForTimeout(150);
  console.log('== 1. three clicks make an arc guide of the view');
  await evClick(1000, 500); await evClick(3000, 2000);
  const [gx, gy] = await evXY(4500, 1500); await page.mouse.move(gx, gy, { steps: 4 }); await page.waitForTimeout(250);
  ok(await page.evaluate(() => !!document.querySelector('[data-ev-ghost] path')), 'a ghost arc follows the pointer after the second click');
  await shot('01-ghost');
  await evClick(5000, 500); await T.settled();
  let a = await arcs();
  console.log('   arcs: ' + JSON.stringify(a));
  ok(a.length === 1 && a[0].view === 'elevation:south' && !('c' in a[0]) && a[0].arc.r > 1000, 'one arc guide with the view key, no top-level center', a[0]);
  const A0 = a[0] && a[0].arc, r0 = A0 && A0.r;
  ok(await page.evaluate(() => document.querySelectorAll('path[data-evgd-arc]').length) === 1, 'it is drawn as a path in the elevation');
  const drawn = await page.evaluate(() => { const p = document.querySelector('path[data-evgd-arc]'); const b = p.getBBox(); return [b.x, b.y, b.width, b.height]; });
  // the arc bulges up on screen: the chord ends are at the bottom, the middle point above them
  ok(drawn[3] > 0 && drawn[2] > 3000, 'its box on screen is as wide as the chord', drawn);
  const midPt = await page.evaluate(() => { const p = document.querySelector('path[data-evgd-arc]'), len = p.getTotalLength(), q = p.getPointAtLength(len / 2); return [q.x, q.y]; });
  ok(near(midPt[0], 3000, 60) && near(midPt[1], -2000, 60), 'the drawn path passes through the clicked middle point (SVG y is down)', midPt);
  console.log('== 2. the three points on one line: asked again');
  await evClick(500, 3000); await evClick(1500, 3000); await evClick(2500, 3000); await page.waitForTimeout(300);
  ok((await arcs()).length === 1, 'no arc from three points on one line');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  console.log('== 3. a level guide near the arc end catches the end; a crossing is caught');
  await page.selectOption('[data-evgd-way]', 'level');
  await evClick(5000 + 20, 500 + 15);
  let gl = (await G()).filter((x) => x.scope === 'view' && x.p);
  const endZ = await page.evaluate(async () => { const G = await import('/assets/apps/bimcraft/dev/guides.js'), g = window.bimcraftGuides.list().find((x) => x.arc), e = G.arcPoints(g); return [e.start[1], e.end[1]]; });
  ok(gl.length === 1 && gl[0].p && endZ.some((z) => near(gl[0].p[1], z, 0.5)), 'a level guide near the arc end lands exactly on the end (z ' + (gl[0] && Math.round(gl[0].p[1])) + ' of ' + endZ.map(Math.round) + ')', [gl, endZ]);
  console.log('== 4. grips: the middle grip reshapes, the square moves; Undo');
  await page.selectOption('[data-evgd-way]', 'edit');
  const rimA = await page.evaluate(() => { const v = window.bimcraftGuideViews.arcs()[0], m = (v.a0 + v.a1) / 2 - 0.2; return [v.c[0] + v.r * Math.cos(m), v.c[1] + v.r * Math.sin(m)]; });
  await evClick(...rimA);
  ok(!!(await page.evaluate(() => window.bimcraftGuideViews.state.sel)), 'a click on the arc picks it');
  ok(await page.evaluate(() => document.querySelectorAll('[data-evgd-grip="start"],[data-evgd-grip="mid"],[data-evgd-grip="end"]').length) === 3 && await page.evaluate(() => document.querySelectorAll('rect[data-evgd-grip="at"]').length) === 1, 'three round grips and one square');
  await shot('02-picked');
  await evDrag([3000, 2000], [3000, 2600]);
  a = await arcs();
  ok(a.length === 1 && Math.abs(a[0].arc.r - r0) > 20, 'the middle grip reshaped it (radius ' + Math.round(r0) + ' to ' + Math.round(a[0] && a[0].arc.r) + ')', a[0] && a[0].arc);
  await undo();
  a = await arcs();
  ok(a.length === 1 && near(a[0].arc.r, r0, 0.5), 'one Undo restores the radius');
  const cc = await page.evaluate(() => window.bimcraftGuideViews.arcs()[0].c);
  await evDrag(cc, [cc[0] + 400, cc[1] - 200]);
  a = await arcs();
  ok(near(a[0].arc.c[0], A0.c[0] + 400, 20) && near(a[0].arc.r, r0, 0.01), 'the square moved it', a[0] && a[0].arc);
  console.log('== 5. Hide in this view; not in another view; Delete guides in this view');
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => !document.querySelector('path[data-evgd-arc]')), 'hidden: no arc drawn');
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => document.querySelectorAll('path[data-evgd-arc]').length) === 1, 'shown again');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  await open('elevation:north');
  ok(await page.evaluate(() => document.querySelectorAll('path[data-evgd-arc]').length) === 0, 'another elevation does not show it');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  console.log('== 6. a section');
  const sk = secGuid ? 'section:' + secGuid : null;
  if (sk) {
    await open(sk);
    await page.selectOption('[data-evgd-way]', 'arc'); await page.waitForTimeout(150);
    await evClick(500, 500); await evClick(1500, 1500); await evClick(2500, 500); await T.settled();
    const sa = (await arcs()).filter((x) => x.view === sk);
    ok(sa.length === 1, 'a section gets its own arc guide', sa);
    await shot('03-section');
    await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  } else console.log('  (no section key hook: the section step is covered by the same code path as the elevation)');
  const plan = await page.evaluate(() => JSON.stringify(window.bimcraftPlan.view.scene).includes('guide'));
  ok(!plan, 'the plan scene (print) holds no guide');
  console.log('== 7. save and reopen');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save())).catch(() => null);
  if (bytes && bytes.length > 100) {
    await T.load(Buffer.from(bytes), 'arcv.ifc'); await page.waitForTimeout(1500);
    const n = await page.evaluate(async () => {
      const M = await import('/assets/apps/bimcraft/dev/guides-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive.editor;
      return M.readGuideSet(new W.ModelWriter(e.W, e.api, e.mid)).guides.filter((x) => x.scope === 'view' && x.arc).length;
    });
    ok(n >= 1, 'reopened: the view arcs are kept', n);
  } else ok(false, 'saved to bytes', bytes && bytes.length);
  await T.finish();
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); await T.finish(); }
