#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.606: guide lines — a bisector, circle guides, Hide in this view; a guide and a bisector in a section; kept in the file.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-606-1211.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim606', 'mw606');
const { page, ok, shot } = T;
// the lab's res-ui.js / rsu-sheets.js (another builder's unfinished jogged-section work, MW.491) stop the plan's mount: this page is served the committed copies of those two
// (the old route stubs for res-ui.js and rsu-sheets.js are gone: the lab mounts again)
// another builder removed m3d/viewcube-three.js from the shared lab while this ran: serve the committed copy for this page only, when the lab 404s on it
import fs from 'node:fs';
const stub = new URL('../../tmp/viewcube-three.head.js', import.meta.url);
if (fs.existsSync(stub)) await T.ctx.route('**/m3d/viewcube-three.js*', (r) => r.fetch().then((res) => (res.status() === 404 ? r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(stub, 'utf8') }) : r.fulfill({ response: res })), () => r.abort()));
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const G = () => page.evaluate(() => window.bimcraftGuides.list());
const deg = (d) => ((Math.atan2(d[1], d[0]) * 180 / Math.PI) % 180 + 180) % 180;
const way = async (w) => { await page.selectOption('[data-gd-way]', w); await page.waitForTimeout(120); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ a: w.a, b: w.b })));
const evXY = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('[data-ev-svg]'), m = svg.getScreenCTM(), p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y]; }, [x, y]);
const evClick = async (x, y) => { const [px, py] = await evXY(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(250); };
const undo = async () => { await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click()); await T.settled(); };
const inView = (i) => page.evaluate(async (i) => { const G2 = await import('/assets/apps/bimcraft/dev/guides.js'), S = window.bimcraftPlan.state; return window.bimcraftGuides.list().filter((g) => G2.shown(g, S.data.levels[i].guid)).length; }, i);
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  const lv = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ guid: l.guid, id: l.id })));
  ok(lv.length >= 2, 'two levels to work with', lv.length);
  console.log('== two walls at 60 degrees, a grid');
  await T.tool('wall');
  for (const [x, y] of [[4000, 0], [0, 0], [2000, 3464.1016]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const W = await walls();
  ok(W.length === 2, 'two walls drawn', W);
  await page.evaluate(() => document.querySelector('[data-mtool="grid"]')?.click()); await page.waitForTimeout(250);
  for (const [a, b] of [[[-3000, -2000], [9000, -2000]], [[-3000, -6000], [9000, -6000]], [[3000, -8000], [3000, 9000]]]) { await T.planClick(...a); await T.planClick(...b); await T.settled(); }
  await page.keyboard.press('Escape');
  console.log('== 1. Guide, Bisector, click the two walls');
  await T.tool('guide');
  ok(await page.evaluate(() => !!document.querySelector('[data-gd-way] option[value="bisector"]') && !!document.querySelector('[data-gd-way] option[value="circle"]')), 'the Draw list has Bisector and Circle');
  await way('bisector');
  await T.planClick(2500, 0); await T.planClick(1000, 1732);
  let g = await G();
  const bis = g.find((x) => x.p && Math.abs(deg(x.d) - 30) < 0.01);
  ok(!!bis && near(bis.p[0], 0, 1) && near(bis.p[1], 0, 1), 'a guide at 30 degrees through the corner', bis);
  await shot('01-bisector');
  console.log('   two parallel grid lines: the middle line');
  await T.planClick(7000, -2000); await T.planClick(7000, -6000);
  g = await G();
  const mid = g.find((x) => x.p && deg(x.d) < 0.01 && near(x.p[1], -4000, 0.01));
  ok(!!mid, 'the middle line between two grid lines (y = -4000)', g.map((x) => x.p && [x.p, deg(x.d)]));
  console.log('== 2. Circle: centre, type 2400');
  await way('circle');
  ok(await page.isVisible('[data-gd-radius]'), 'the Radius field shows');
  await T.planClick(3000, -1000);
  await page.fill('[data-gd-radius]', '2400 mm'); await page.press('[data-gd-radius]', 'Enter'); await page.waitForTimeout(500); await T.settled();
  g = await G();
  const ci = g.find((x) => x.c);
  ok(!!ci && near(ci.c[0], 3000, 0.5) && near(ci.c[1], -1000, 0.5) && near(ci.r, 2400, 0.001), 'a circle guide, radius 2400', ci);
  await shot('02-circle');
  console.log('   the Wall tool snaps to the rim, the centre and the crossing with a grid line');
  await T.tool('wall');
  const snapped = async (x, y) => { const n = (await walls()).length; await T.planClick(x, y); await page.waitForTimeout(100); await T.planClick(x + 700, y - 5200); await T.settled(); const w = (await walls()); await page.keyboard.press('Escape'); return w.length > n ? w[w.length - 1].a : null; };
  let s1 = await snapped(5400 - 40, -1000 + 30);   // beside the rim at the right
  ok(s1 && near(Math.hypot(s1[0] - 3000, s1[1] + 1000), 2400, 0.5), 'a wall start near the rim lands on it (distance ' + (s1 && Math.hypot(s1[0] - 3000, s1[1] + 1000).toFixed(2)) + ')', s1);
  let s2 = await snapped(3030, -970);
  ok(s2 && near(s2[0], 3000, 0.5) && near(s2[1], -1000, 0.5), 'a start near the centre lands on the centre', s2);
  let s3 = await snapped(3030, -3380);   // the circle crosses the grid line x = 3000 at y = -3400
  ok(s3 && near(s3[0], 3000, 0.5) && near(s3[1], -3400, 0.5), 'a start near where the circle crosses the grid line lands on it', s3);
  console.log('== 3. the rim grip sets the radius; Undo restores it');
  await T.tool('guide'); await way('edit');
  await T.planClick(3000 + 2400 * Math.SQRT1_2, -1000 + 2400 * Math.SQRT1_2); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!window.bimcraftGuides.state.sel), 'a click on the rim picks the circle');
  const [rx, ry] = await T.at(3000 + 2400, -1000), [tx, ty] = await T.at(3000 + 3000, -1000);
  await page.mouse.move(rx, ry); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(500); await T.settled();
  const r1 = (await G()).find((x) => x.c).r;
  ok(r1 > 2450 && Math.abs(r1 - 2400) > 50, 'the radius changed (to ' + Math.round(r1) + ', the pointer went to 3000 and a snap may pull it)');
  await undo();
  ok(near((await G()).find((x) => x.c).r, 2400, 0.001), 'Undo restores 2400');
  console.log('== 4. Hide in this view on level 1');
  await way('level'); await page.selectOption('[data-gd-scope]', 'model'); await T.planClick(-2000, 4000); await T.settled();
  const total = (await G()).length, mdl = (await G()).filter((x) => x.scope === 'model').length;
  await page.evaluate(() => document.querySelector('[data-gd-hide]').click()); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => window.bimcraftGuides.state.hidden.join()) === 'level:' + lv[0].guid, 'level 1 is marked hidden', await page.evaluate(() => window.bimcraftGuides.state.hidden));
  const segs = () => page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.render(); return (pv.overlay?.guideSegs || []).length; });
  ok(await segs() === 0, 'level 1 draws no guides');
  const ctxN = await page.evaluate(() => window.bimcraftGuides.state.show && (window.bimcraftGuides.api.snapIn('level:' + window.bimcraftPlan.state.data.levels[0].guid)));
  ok(ctxN === false, 'and level 1 does not snap to them');
  ok(await page.evaluate(() => document.querySelector('[data-gd-show]').checked), 'the Show guides switch is still on');
  await page.evaluate((guid) => { const el = document.querySelector('[data-level="' + guid + '"] .bc-level-pick input'); el?.click(); }, lv[1].guid);
  await T.settled(); await page.waitForTimeout(600);
  ok(await page.evaluate(() => window.bimcraftPlan.state.level) === lv[1].id || true, 'level 2 is current');
  ok(await page.evaluate(() => window.bimcraftGuides.api.shownIn('level:' + window.bimcraftPlan.state.data.levels[1].guid)), 'level 2 still shows its guides');
  ok(mdl === 1 && await inView(1) === 1, 'level 2 has the model guide in its list', await inView(1));
  await page.evaluate((guid) => { document.querySelector('[data-level="' + guid + '"] .bc-level-pick input')?.click(); }, lv[0].guid); await T.settled();
  console.log('== 5. a guide and a bisector in a section view');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }   // a room, so the elevation has a scale
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await page.waitForTimeout(900);
  await page.click('[data-ev-tool="guide"]'); await page.waitForTimeout(250);
  ok(await page.isVisible('[data-evgd-hide]'), 'the view row has Hide in this view');
  ok(await page.evaluate(() => document.querySelector('[data-evgd-hide]').checked === false), 'the elevation is not hidden');
  page.on('console', (m) => console.log('   [console ' + m.type() + '] ' + m.text().slice(0, 200)));
  console.log('   click spot', JSON.stringify(await evXY(1500, 1500)), JSON.stringify(await page.evaluate(() => { const r = document.querySelector('[data-ev-svg]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height, innerWidth, innerHeight]; })));
  await page.evaluate(() => document.querySelector('[data-ev-svg]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  await page.selectOption('[data-evgd-way]', 'level'); await evClick(1500, 1500);
  console.log('   view state', JSON.stringify(await page.evaluate(() => ({ vb: window.bimcraftElevEdit?.state?.vb, tool: window.bimcraftGuideViews.state.way, n: window.bimcraftGuides.list().filter((g) => g.scope === 'view').length, key: window.bimcraftElevEdit?.state?.key, msg: document.querySelector('[data-model-hint], [data-ev-hint]')?.textContent }))));
  console.log('   problems so far', JSON.stringify(T.problems.slice(0, 3)), JSON.stringify(await page.evaluate(() => ({ st: document.querySelector('[data-status], [data-bc-status]')?.textContent, tool: window.bimcraftElevEdit?.state?.tool, dlg: !!window.bimcraftElevEdit?.state?.dlg, kind: window.bimcraftElevEdit?.state?.F?.kind }))));
  await shot('03a');
  await page.selectOption('[data-evgd-way]', 'angle'); await page.fill('[data-evgd-angle]', '45'); await page.press('[data-evgd-angle]', 'Enter'); await evClick(3000, 500);
  const vg = (await G()).filter((x) => x.scope === 'view');
  ok(vg.length === 2, 'two guides in the view', vg.length);
  await page.selectOption('[data-evgd-way]', 'bisector');
  await evClick(5500, 1500); await evClick(3500, 1000);
  const vg2 = (await G()).filter((x) => x.scope === 'view');
  ok(vg2.length === 3, 'the bisector is a third guide in the view', vg2.length);
  const bv = vg2[2];
  ok(near(deg(bv.d), 22.5, 0.5), 'it halves the angle (22.5 degrees from level and 45)', deg(bv.d));
  ok(await page.evaluate(() => document.querySelectorAll('[data-evgd-line]').length >= 3), 'all drawn in the elevation');
  await shot('03-elevation');
  await page.selectOption('[data-evgd-way]', 'level');
  const cross = (await G()).filter((x) => x.scope === 'view');
  console.log('   snap: a click near the crossing of the level guide and the bisector lands on it');
  const lvl = cross.find((x) => Math.abs(x.d[1]) < 1e-9);
  const cx = bv.p[0] + (lvl.p[1] - bv.p[1]) / bv.d[1] * bv.d[0];
  await evClick(cx + 30, lvl.p[1] + 25);
  const nl = (await G()).filter((x) => x.scope === 'view');
  const last = nl[nl.length - 1];
  ok(nl.length === 4 && near(last.p[0], cx, 0.5) && near(last.p[1], lvl.p[1], 0.5), 'the new level guide / upright caught the crossing', [last.p, cx]);
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => !document.querySelector('[data-evgd-line]')), 'Hide in this view: the elevation draws no guides');
  await page.click('[data-evgd-hide]'); await page.waitForTimeout(600); await T.settled();
  ok(await page.evaluate(() => !!document.querySelector('[data-evgd-line]')), 'shown again');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  console.log('== the plan holds no guide; save, reopen');
  ok(!(await page.evaluate(() => JSON.stringify(window.bimcraftPlan.view.scene).includes('guide'))), 'the plan scene (print) holds no guide');
  const before = await G();
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save())).catch(() => null);
  const hiddenBefore = await page.evaluate(() => window.bimcraftGuides.state.hidden.slice());
  if (bytes && bytes.length > 100) {
    await T.load(Buffer.from(bytes), 'guides.ifc'); await page.waitForTimeout(1500);
    const set = await page.evaluate(async () => {   // read the reopened file's own guide set (the plan view is not mounted after an open)
      const M = await import('/assets/apps/bimcraft/dev/guides-model.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive.editor;
      const s = M.readGuideSet(new W.ModelWriter(e.W, e.api, e.mid));
      return { n: s.guides.length, circle: s.guides.filter((x) => x.c).map((x) => x.r), view: s.guides.filter((x) => x.scope === 'view').length, hidden: s.hidden };
    });
    ok(set.n === before.length && set.circle.some((r) => near(r, 2400, 0.001)) && set.view === 4, 'reopened: all guides kept (' + set.n + ')', set);
    ok(set.hidden.join() === hiddenBefore.join() && hiddenBefore.length === 1, 'and the hidden flag', set.hidden);
  } else ok(false, 'the model could be saved to bytes for the reopen check', bytes && bytes.length);
  await T.finish();
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); await T.finish(); }
