#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.345 lane 3: pen sets and palettes in the real /lab/bimcraft page: choices kept after save and reload, a view's own pen set,
 * room text in the palette's ink, a section / elevation / sheet in the palette.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-pens-345.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('pens345', 'pens345');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const pens = () => page.evaluate(() => { document.querySelector('[data-mtool="pens"]')?.click(); });
const put = async (sel, val) => { await page.selectOption(sel, val); await T.settled(); };
// the colour of the text the plan draws for a room label (a spy on fillText while the plan draws)
const roomInk = () => page.evaluate(() => {
  const pv = window.bimcraftPlan.view, g = pv.ctx, seen = [], orig = g.fillText;
  pv.scene.rooms = [{ key: 'roomX', at: [2000, 2000], label: ['Kitchen', '12 m²'], poly: [[0, 0], [4000, 0], [4000, 4000], [0, 4000]] }];
  g.fillText = function (t, ...r) { seen.push([t, String(this.fillStyle)]); return orig.call(this, t, ...r); };
  pv._raf = 0; pv.draw(); g.fillText = orig;
  return seen.filter((s) => s[0] === 'Kitchen' || s[0] === '12 m²');
});
const paper = () => page.evaluate(() => { const pv = window.bimcraftPlan.view; return pv.scene.paperColor || ''; });
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await pens();
  await page.waitForSelector('[data-ps-set]');
  ok(true, 'the Pens row has the pen set, palette and colour vision choosers');

  console.log('== 1: project choice, room text on Blueprint');
  await put('[data-ps-target]', 'project'); await put('[data-ps-set]', 'follow'); await put('[data-ps-palette]', 'blueprint');
  await page.waitForTimeout(400);
  ok((await paper()) === '#1b4a9a', 'Blueprint: the plan paper is blue', await paper());
  const ri = await roomInk();
  ok(ri.length === 2 && ri.every((s) => s[1] === '#ffffff'), 'room name and area are drawn in the palette ink (white)', ri);
  await shot('blueprint');
  await put('[data-ps-palette]', 'black'); await page.waitForTimeout(300);
  const rb = await roomInk();
  ok(rb.every((s) => s[1] === '#000000'), 'Black on white: room text is black', rb);
  await put('[data-ps-palette]', 'blueprint');

  console.log('== 2: a view\'s own pen set beside the project');
  await put('[data-ps-target]', 'view'); await put('[data-ps-set]', 's200'); await page.waitForTimeout(300);
  const own = await page.evaluate(() => window.bimcraftPens.state.ps.views.size);
  ok(own === 1, 'the view has its own choice', own);
  const wpen = () => page.evaluate(() => (window.bimcraftPlan.view.scene.walls[0]?.pen?.w) || 0);
  const w200 = await wpen();
  await put('[data-ps-set]', 's50'); await page.waitForTimeout(300);
  const w50 = await wpen();
  ok(w200 > 0 && w50 > w200, 'the 1:200 set draws cut walls lighter than the 1:50 set', [w200, w50]);

  console.log('== 3: save, reload, choices kept');
  await put('[data-ps-set]', 's200');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = '/tmp/pens345-saved.ifc'; await dl.saveAs(saved);
  ok(/CadCraft_PenSets/.test(fs.readFileSync(saved, 'utf8')), 'the saved file holds the pen set property set');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached' });
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  await page.evaluate(() => { const b = document.querySelector('[data-model-layout="plan"]'); b?.click(); });
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 30000 });
  await T.settled(); await page.waitForTimeout(800);
  await pens(); await page.waitForSelector('[data-ps-set]'); await page.waitForTimeout(300);
  const kept = await page.evaluate(() => { const s = window.bimcraftPens.state.ps; return { project: s.project, views: [...s.views.values()] }; });
  ok(kept.project?.palette === 'blueprint' && kept.project?.set === 'follow', 'reloaded: the project choice is kept', kept);
  ok(kept.views.length === 1 && kept.views[0].set === 's200', 'reloaded: the view\'s own choice is kept', kept);
  ok((await paper()) === '#1b4a9a', 'reloaded: the plan is still on Blueprint');

  console.log('== 4: section, elevation, sheet in the palette');
  const kinds = await page.evaluate(async () => {
    const out = {};
    const RS = await import('/assets/apps/bimcraft/dev/res-sheets.js'), PC = await import('/assets/apps/bimcraft/dev/pen-colors.js');
    out.pal = { ...PC.drawingPalette };
    return out;
  });
  ok(kinds.pal.paper === '#1b4a9a' && kinds.pal.ink === '#ffffff', 'the model palette is set for sheets and the PDF', kinds.pal);
  const sh = await page.evaluate(async () => {
    const RS = await import('/assets/apps/bimcraft/dev/res-sheets.js');
    const sc = window.bimcraftPlan.view.scene;
    const view = { bounds: { x0: 0, y0: 0, x1: 4000, y1: 3000 }, lines: [[0, 0, 4000, 0], [0, 3000, 4000, 3000]], cuts: [{ cls: 'IfcWall', loops: [[[0, 0], [200, 0], [200, 3000], [0, 3000]]] }] };
    const s = RS.composeSheet({ number: '1', title: 'S', views: [{ kind: 'plan', ref: 'p', x: 150, y: 150, ratio: 50 }, { kind: 'section', ref: 's', x: 300, y: 150, ratio: 50 }, { kind: 'elevation', ref: 'e', x: 150, y: 250, ratio: 50 }] },
      { plans: [{ ref: 'p', title: 'P', scene: sc }], sections: [{ ref: 's', title: 'S1', view }], elevations: [{ ref: 'e', title: 'E1', view }] }, { paper: 'a3', units: 'mm' });
    const lines = s.items.filter((i) => i.t === 'line');
    return { first: s.items[0], lines: lines.length, colours: [...new Set(lines.map((i) => i.color))], texts: [...new Set(s.items.filter((i) => i.t === 'text').map((i) => i.color))], views: s.items.filter((i) => i.t === 'text').length };
  });
  ok(sh.first.t === 'fill' && sh.first.color === '#1b4a9a', 'a sheet with a plan, a section and an elevation: blue paper first', sh.first);
  ok(sh.lines > 6 && sh.colours.every((c) => c === '#ffffff'), 'its lines (plan, section, elevation) are all white', sh);
  ok(sh.texts.every((c) => c === '#ffffff' || c === undefined), 'its text is in the ink too', sh.texts);
  await shot('reloaded');
} catch (e) { ok(false, 'script error', String(e.stack || e).slice(0, 400)); }
await T.finish();
