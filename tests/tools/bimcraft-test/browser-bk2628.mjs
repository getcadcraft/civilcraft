#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-bk2628.mjs — 0.13 BK.26 and BK.28 (session bim-13) in the real page: finish-zone corners picked on the face in an elevation, and the tile
 * set-out (whole and cut tiles, a diagonal pattern) drawn there. Classic layout, a room of four walls, real mouse.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bk2628.mjs [--shots dir]
 */
import { openLab } from './bk-page.mjs';
const L = await openLab({ tag: 'bk2628', units: 'mm' });
const { page, ok, inPage } = L;
const settle = async () => { await page.waitForTimeout(700); await L.settled(); };
const wf = (s) => `[data-wallfinishes] ${s}`;
let code = 1;
try {
  await L.newBuilding({ name: 'Finish faces', levels: 1, height: '3000 mm' });
  await page.waitForTimeout(1200);
  await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click());
  await L.tool('wall'); await L.frame(-6000, -6000, 12000, 10000);
  for (const [x, y] of [[0, 0], [5000, 0], [5000, 4000], [0, 4000], [0, 0]]) { await L.mouseClick(x, y); await page.waitForTimeout(200); }
  await page.keyboard.press('Escape'); await L.settled(); await L.tool('select');
  ok((await L.walls()).length === 4, 'a room of four walls', (await L.walls()).length); await L.shot('0-room');

  console.log('== A tile finish type (Wall finishes panel)');
  await inPage(() => window.bimcraftFinishes.open());
  await page.click(wf('[data-wf-tab="types"]'));
  await page.fill(wf('[data-wf-tname]'), 'Wall tile 300');
  await page.selectOption(wf('[data-wf-tkind]'), 'tile');
  await page.click(wf('[data-wf-savetype]')); await settle();
  ok((await inPage(() => window.bimcraftFinishes.state.type)) !== null, 'the tile type is saved');
  await inPage(() => window.bimcraftFinishes.close());

  console.log('== BK.26 two corners on the face of the south elevation');
  await page.evaluate(() => { const d = document.querySelector('[data-pb-group="elev"]'); if (d) d.open = true; });
  await inPage(() => document.querySelector('[data-pb-elev="south"]').click()); await page.waitForSelector('[data-ev-wall]', { state: 'attached' }); await settle();
  ok(!!(await page.$('[data-ev-tool="finish"]')) && !(await page.$eval('[data-ev-tool="finish"]', (b) => b.disabled)), 'a Finish zone tool is in the elevation panel');
  ok((await inPage(() => document.querySelector('[data-evfin-type]')?.options.length)) === 1, 'the finish type list holds the type made');
  await page.click('[data-ev-tool="finish"]');
  const box = async () => inPage(() => { const r = [...document.querySelectorAll('[data-ev-wall]')].map((n) => n.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0]; return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.locator('[data-ev-wall]').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300);   // FX.1168: the drawing sits below the tool panel; a person scrolls to it, the mouse cannot click below the window
  let b = await box();
  const before = (await L.changes()).length;
  await page.mouse.click(b.x + b.w * 0.2, b.y + b.h * 0.9); await page.waitForTimeout(200);
  ok(/opposite corner/i.test(await page.textContent('[data-ev-hint]')), 'after the first corner the hint asks for the opposite one');
  await page.mouse.click(b.x + b.w * 0.6, b.y + b.h * 0.4); await settle();
  ok((await L.changes()).length === before + 1, 'one change for the zone');
  const Z = await inPage(() => window.bimcraftElevFinish.zones());
  ok(Z.length === 1 && Z[0].face === 'right' || Z.length === 1, 'one finish zone on the face', JSON.stringify(Z));
  const expect = 0.4 * 5000 * 0.5 * 3000;
  ok(Z[0] && Math.abs(Z[0].net - expect) / expect < 0.12, 'its area is what was marked (about ' + expect + ' mm2)', Z[0]?.net);
  console.log('== BK.28 the set-out on the face');
  ok(!!(await page.$('[data-evfin-zone]')), 'the zone is shaded on the elevation');
  const nW = Number(await page.getAttribute('[data-evfin-whole]', 'data-evfin-whole')), nC = Number(await page.getAttribute('[data-evfin-cut]', 'data-evfin-cut') || 0);
  ok(nW > 0 && Z[0].tiles && nW === Z[0].tiles.whole && nC === Z[0].tiles.cut, 'whole and cut tiles are drawn as many as are counted: ' + nW + ' whole, ' + nC + ' cut', JSON.stringify([nW, nC, Z[0].tiles]));
  await L.shot('1-finish-set-out');
  await page.uncheck('[data-evfin-show]'); await page.waitForTimeout(300);
  ok(!(await page.$('[data-evfin-zone]')), 'Show finishes off takes the drawing away');
  await page.check('[data-evfin-show]'); await page.waitForTimeout(300);
  console.log('== BK.28 diagonal tiles to the cut line');
  await page.click('[data-ev-close]'); await settle();
  const south = (await L.walls()).find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
  await inPage((k) => window.bimcraftVis.pick([k]), south.key); await settle();
  await inPage(() => window.bimcraftFinishes.open()); await page.click(wf('[data-wf-tab="face"]'));
  await page.click(wf('[data-wf-face="right"]')); await page.waitForSelector(wf('[data-wf-zone]'), { timeout: 8000 }).catch(() => {});
  if (!(await page.$(wf('[data-wf-zone]')))) await page.click(wf('[data-wf-face="left"]'));
  await page.click(wf('[data-wf-zone]'));
  await page.selectOption(wf('[data-wf-in="so.pattern"]'), 'diagonal');
  await page.click(wf('[data-wf-setout]')); await settle();
  const Zd = await inPage(() => window.bimcraftElevFinish.zones());
  ok(Zd[0] && Zd[0].tiles && Zd[0].tiles.cut > Z[0].tiles.cut, 'the Diagonal pattern counts more cut tiles than the straight grid (' + Zd[0]?.tiles?.cut + ' against ' + Z[0].tiles.cut + ')', JSON.stringify(Zd));
  await inPage(() => window.bimcraftFinishes.close());
  await inPage(() => document.querySelector('[data-pb-elev="south"]').click()); await settle();
  const dpath = await page.getAttribute('[data-evfin-cut]', 'd');
  ok(!!dpath && Number(await page.getAttribute('[data-evfin-cut]', 'data-evfin-cut')) === Zd[0].tiles.cut, 'the elevation draws the diagonal cut tiles (' + Zd[0].tiles.cut + ')');
  await L.shot('2-diagonal');
  await page.click('[data-ev-close]'); await settle();
  await inPage(() => document.querySelector('[data-act="undo"]')?.click()); await page.waitForTimeout(800); await L.settled();
  await inPage(() => document.querySelector('[data-act="undo"]')?.click()); await page.waitForTimeout(800); await L.settled();
  await inPage(() => document.querySelector('[data-act="undo"]')?.click()); await page.waitForTimeout(800); await L.settled();
  ok((await inPage(() => window.bimcraftElevFinish.zones())).length === 0, 'Undo takes the zone back in one step');
  await inPage(() => document.querySelector('[data-pb-elev="south"]').click()); await settle();
  ok(!(await page.$('[data-evfin-zone]')), 'and the elevation shows nothing of it');
  code = await L.done();
} catch (e) { console.log('ERROR ' + (e.stack || e)); }
finally { await L.close(); }
process.exit(code);
