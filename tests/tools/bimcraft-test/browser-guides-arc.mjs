#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1092: arc guides (Arc, three points) in the plan: three clicks, the Wall tool snaps to start, middle and rim, a crossing inside the arc (not the one outside),
 * grips (middle to 2000,2000, one Undo), Delete and Undo, save and reopen, Show guides off. In the real /lab/bimcraft page.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1092 --lab --timeout 600 -- tools/bimcraft-test/browser-guides-arc.mjs   (or: node … here, as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim1092', 'mw1092');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const list = () => page.evaluate(() => window.bimcraftGuides.list());
const arcs = () => list().then((l) => l.filter((g) => g.arc));
const way = async (w) => { await page.selectOption('[data-gd-way]', w); await page.waitForTimeout(150); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((x) => x.a));
const undo = async () => { await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(300); };
const drag = async (a, b) => { const [ax, ay] = await T.at(...a), [bx, by] = await T.at(...b); await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(bx, by, { steps: 8 }); await page.mouse.up(); await T.settled(); await page.waitForTimeout(300); };
/** a wall started near (x, y): where did its start land? */
const wallStart = async (x, y, far) => {
  await T.tool('wall');
  const n0 = (await walls()).length;
  await T.planClick(x, y); await page.waitForTimeout(350); await T.planClick(far[0], far[1]); await page.waitForTimeout(350); await T.settled();
  await page.waitForFunction((n) => window.bimcraftPlan.state.data.walls.length > n, n0, { timeout: 4000 }).catch(() => {});
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const w = await walls();
  return w.length > n0 ? w[w.length - 1] : null;
};
/** the panels cover the left of the canvas: fit x -2000..6500, y -4500..3000 into the visible strip (screen x 660..1090, y 225..890) */
const fit = () => page.evaluate(() => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(430 / 8500, 665 / 7500); pv.cx = 2250; pv.cy = -750; const s = pv.toScreen([2250, -750]); pv.cx += ((r.left + s.x) - 875) / pv.scale * 1; pv.cy += ((r.top + s.y) - 557) / pv.scale * 1; pv.render(); });
try {
  await T.newPlan();
  // the canvas is narrow beside the panels: show x -2000..6500 and y -4500..3000 so every click lands on it
  await fit();
  console.log('== 1. three clicks make one arc guide');
  await T.tool('guide');
  ok(await page.locator('[data-gd-way] option[value="arc"]').count() === 1, 'the Guide tool offers Arc (three points)');
  await way('arc');
  await T.planClick(0, 0); await page.waitForTimeout(300); await T.planClick(2000, 1000); await page.waitForTimeout(300);
  const [mx, my] = await T.at(3000, 600); await page.mouse.move(mx, my, { steps: 3 }); await page.waitForTimeout(250);
  await shot('01-ghost');
  await T.planClick(4000, 0); await page.waitForTimeout(300); await T.settled(); await page.waitForTimeout(400);
  let a = await arcs();
  console.log('   arcs: ' + JSON.stringify(a));
  ok(a.length === 1 && !('c' in a[0]) && near(a[0].arc.r, 2500, 1) && near(a[0].arc.c[0], 2000, 1) && near(a[0].arc.c[1], -1500, 1), 'one arc guide, radius 2500, center 2000,-1500, no top-level center', a);
  const sw = a[0] && a[0].arc.a1 - a[0].arc.a0;
  ok(sw > 0 && sw < Math.PI && a[0].arc.a0 >= 0 && a[0].arc.a0 < 2 * Math.PI, 'counter-clockwise sweep below a half turn, a0 in [0, 2pi)', a[0] && a[0].arc);
  await shot('02-arc');
  console.log('== 1b. three points on one line: asked again');
  await T.planClick(-1500, -2000); await T.planClick(-500, -2000); await T.planClick(500, -2000); await page.waitForTimeout(300);
  ok((await arcs()).length === 1 && /one line/.test(await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '')), 'no arc, and the hint says the points are on one line');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await T.tool('guide'); await way('edit');
  console.log('== 4. Move or turn: the middle grip, Undo, the square, Delete');
  const id = (await arcs())[0].id;
  await T.planClick(2000 + 2500 * Math.cos(0.9), -1500 + 2500 * Math.sin(0.9));   // pick on the rim
  ok(await page.evaluate(() => window.bimcraftGuides.state.sel) === id, 'a click on the rim picks the arc');
  await shot('03-picked');
  await drag([2000, 1000], [2000, 2000]);
  a = await arcs();
  ok(a.length === 1 && near(a[0].arc.r, 2000, 1) && near(a[0].arc.c[0], 2000, 1) && near(a[0].arc.c[1], 0, 1), 'the middle grip dragged to 2000,2000: the arc through 0,0, 2000,2000 and 4000,0 (radius 2000)', a[0] && a[0].arc);
  await shot('04-reshaped');
  await undo();
  a = await arcs();
  ok(a.length === 1 && near(a[0].arc.r, 2500, 1), 'one Undo restores radius 2500', a[0] && a[0].arc);
  await page.evaluate((i) => window.bimcraftGuides.select(i), id);
  await drag([2000, -1500], [2600, -1300]);
  a = await arcs();
  ok(near(a[0].arc.c[0], 2600, 1) && near(a[0].arc.r, 2500, 0.01), 'the square moved it (radius unchanged)', a[0] && a[0].arc);
  await undo();
  await page.evaluate((i) => window.bimcraftGuides.select(i), id);
  await page.keyboard.press('Delete'); await T.settled(); await page.waitForTimeout(300);
  ok((await arcs()).length === 0, 'Delete removes it');
  await undo();
  ok((await arcs()).length === 1, 'Undo brings it back');
  console.log('== 2. the Wall tool snaps to the start, the middle and the rim');
  const ang = 1.1, rimP = [2000 + 2500 * Math.cos(ang) + 40, -1500 + 2500 * Math.sin(ang) + 30];
  let w0 = await wallStart(rimP[0], rimP[1], [4800, 1500]);
  ok(w0 && near(Math.hypot(w0[0] - 2000, w0[1] + 1500), 2500, 0.5), 'near the rim it starts on the rim (distance from the center ' + (w0 && Math.hypot(w0[0] - 2000, w0[1] + 1500).toFixed(2)) + ')', w0);
  w0 = await wallStart(60, 40, [800, -3000]);
  ok(w0 && near(w0[0], 0, 0.5) && near(w0[1], 0, 0.5), 'a wall started near 0,0 starts exactly at the arc end', w0);
  w0 = await wallStart(2050, 1040, [2000, 2500]);
  ok(w0 && near(w0[0], 2000, 0.5) && near(w0[1], 1000, 0.5), 'near 2000,1000 it starts exactly at the middle', w0);
  console.log('== 3. a straight guide across the arc: the crossing inside, not the one outside');
  await T.tool('guide'); await way('upright'); await T.planClick(1000, -2500);
  const g1 = (await list()).filter((g) => g.d);
  ok(g1.length === 1 && near(g1[0].p[0], 1000, 1), 'an upright guide at x 1000', g1);
  const yIn = -1500 + Math.sqrt(2500 * 2500 - 1000 * 1000);   // 791.3
  w0 = await wallStart(1015, yIn + 25, [4000, 2500]);
  ok(w0 && near(w0[0], 1000, 0.5) && near(w0[1], yIn, 0.5), 'a wall near the crossing starts exactly on it (y ' + (w0 && w0[1].toFixed(2)) + ' for ' + yIn.toFixed(2) + ')', w0);
  const yOut = -1500 - Math.sqrt(2500 * 2500 - 1000 * 1000);
  w0 = await wallStart(1000, yOut + 14, [3500, -3000]);
  ok(w0 && Math.abs(w0[1] - yOut) > 3, 'the second crossing of the circle (y ' + yOut.toFixed(1) + '), outside the arc, is not snapped to', w0);
  console.log('== 6. Show guides off: not drawn, not snapped to, never in the plan scene');
  await page.waitForFunction(() => !!window.bimcraftPlan?.view?.scene, null, { timeout: 60000 }).catch(() => {});
  const scene = await page.evaluate(() => JSON.stringify(window.bimcraftPlan.view.scene || {}).includes('guide'));
  ok(!scene, 'the plan scene (print, PDF, DXF source) holds no guide');
  await fit();
  await T.tool('guide');
  await page.evaluate(() => { const c = document.querySelector('[data-gd-show]'); c.checked = false; c.dispatchEvent(new Event('change')); });
  const rp2 = [2000 + 2500 * Math.cos(0.6) + 45, -1500 + 2500 * Math.sin(0.6) + 35], w1 = await wallStart(rp2[0], rp2[1], [5800, 2800]);
  ok(w1 && Math.abs(Math.hypot(w1[0] - 2000, w1[1] + 1500) - 2500) > 3, 'Show guides off: the wall does not snap to the arc rim', w1);
  console.log('== 5. save and reopen');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save())).catch(() => null);
  if (bytes && bytes.length > 100) {
    await T.load(Buffer.from(bytes), 'arc.ifc'); await page.waitForTimeout(1500);
    const set = await page.evaluate(async () => {
      const M = await import('/assets/apps/bimcraft/dev/guides-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive.editor;
      const s = M.readGuideSet(new W.ModelWriter(e.W, e.api, e.mid));
      return s.guides.filter((x) => x.arc).map((x) => x.arc);
    });
    ok(set.length === 1 && near(set[0].r, 2500, 0.01), 'reopened: the arc is there', set);
  } else ok(false, 'saved to bytes', bytes && bytes.length);
  await T.finish();
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); await T.finish(); }
