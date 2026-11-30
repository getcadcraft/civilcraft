#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx612-elev.mjs — FX.612 lane A (suggestion 2190): an elevation is a VIEW in the plan pane, and the floor plans carry its marks.
 * In the real page (/lab/bimcraft, headless): marks for North / East / South / West outside the building on every floor plan, following the
 * building when it grows; a click on a mark opens that elevation in the plan pane (no open <dialog>, the open row is current); an edit there
 * is one undo step; a plan row (and a ceiling plan row) takes the pane back; the pencil, a placed marker and Esc; Elevation and Section
 * are in the Draw row without opening a menu.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-fx612-elev.mjs [--shots <dir>]   (as root)
 */
import { openLab } from './bk-page.mjs';

const L = await openLab({ tag: 'bkfx612e', units: 'mm' });
const { page, ok, inPage } = L;
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); await L.settled(); };
const marks = () => inPage(() => { const sc = window.bimcraftPlan.view.scene; return Object.fromEntries(sc.symbols.filter((s) => /^elevmark:/.test(String(s.key))).map((s) => { const xs = s.poly.map((q) => q[0]), ys = s.poly.map((q) => q[1]); return [String(s.key).slice(9), { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, solid: (s.solid || []).length, lines: s.lines.length }]; })); });
const label = (side) => inPage((s) => window.bimcraftPlan.view.scene.rooms.find((r) => r.key === 'elevmark:' + s)?.label?.[0], side);
const panel = () => inPage(() => { const d = document.querySelector('[data-ev-dialog]'); return d ? { key: d.dataset.evKey, inPlan: !!d.closest('[data-plan-wrap]'), r: (({ width, height }) => [Math.round(width), Math.round(height)])(d.getBoundingClientRect()) } : null; });
const openDialogs = () => inPage(() => document.querySelectorAll('dialog[open]').length);
const cur = (sel) => inPage((s) => document.querySelector(s)?.getAttribute('aria-current') || null, sel);
const levels = () => inPage(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
const undo = async () => { await page.focus('.bc-ev-stage'); await page.keyboard.press('Control+z'); await page.waitForTimeout(600); await L.settled(); };   // Ctrl+Z with the view focused (the Undo button is in a folded toolbar)
let code = 1;
try {
  await L.newBuilding({ name: 'Elev view', levels: 2, height: '3000 mm' });
  await L.tool('wall');
  await L.frame(-6000, -6000, 12000, 10000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await L.walls()).length === 4, 'four walls drawn');
  await L.tool('select');
  await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(400);

  console.log('== Tools in the Draw row');
  const vis = await inPage(() => ['section', 'elevation'].map((n) => { const b = document.querySelector('[data-mtool="' + n + '"]'); const r = b?.getBoundingClientRect(); return !!b && !b.closest('details') && !!r && r.width > 0 && r.height > 0; }));
  ok(vis[0] && vis[1], 'Section and Elevation are buttons in the Draw row, not inside a menu', JSON.stringify(vis));

  console.log('== Marks on the floor plans');
  let M = await marks();
  ok(['north', 'east', 'south', 'west'].every((s) => M[s]), 'a mark for each of North, East, South and West', Object.keys(M).join());
  ok(M.north && M.north.y > 4000 && Math.abs(M.north.x - 3000) < 5, 'North stands above the building, centred', JSON.stringify(M.north));
  ok(M.south && M.south.y < 0 && M.east && M.east.x > 6000 && M.west && M.west.x < 0, 'South below, East right, West left of the building', JSON.stringify(M));
  ok(M.north.solid === 1 && M.north.lines >= 26, 'a circle with a filled pointer', JSON.stringify(M.north));
  ok([await label('north'), await label('east'), await label('south'), await label('west')].join('') === 'NESW', 'each mark carries its letter', [await label('north'), await label('south')].join());
  await L.shot('1-plan-marks');
  const lv = await levels();
  await inPage((id) => window.bimcraftRes.api.goLevel(id), lv[1].id); await page.waitForTimeout(500); await L.settled();
  const M2 = await marks();
  ok(Object.keys(M2).length === 4, 'the second floor plan has them too', Object.keys(M2).join());
  await inPage((id) => window.bimcraftRes.api.goLevel(id), lv[0].id); await page.waitForTimeout(500); await L.settled();

  console.log('== A click on a mark opens the elevation as a view');
  await L.frame(-6000, -6000, 12000, 10000);
  M = await marks();
  await L.mouseClick(M.south.x, M.south.y);
  await page.waitForSelector('[data-ev-dialog]', { timeout: 15000 });
  await page.waitForSelector('[data-ev-wall]', { state: 'attached', timeout: 15000 });
  let P = await panel();
  ok(P && P.key === 'elevation:south' && P.inPlan && P.r[0] > 400 && P.r[1] > 200, 'the South elevation is shown inside the plan pane', JSON.stringify(P));
  ok((await openDialogs()) === 0, 'no <dialog> is open');
  ok((await cur('[data-pb-elev="south"]')) === 'true', 'its Project browser row is current');
  ok((await cur('[data-pb-plan]')) === null, 'no plan row is current meanwhile');
  const walls = await inPage(() => document.querySelectorAll('[data-ev-wall]').length);
  ok(walls >= 1, 'it draws the walls of that face', walls);
  await L.shot('2-elevation-in-pane');

  console.log('== An edit in the view is undoable');
  const before = (await L.changes()).length;
  await page.click('[data-ev-tool="note"]');
  const box = await page.locator('[data-ev-svg]').boundingBox();
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.3);
  await page.waitForSelector('[data-ev-notetext]', { timeout: 5000 });
  ok((await openDialogs()) === 0, 'the note is asked in the view, not in a pop-up');
  await page.fill('[data-ev-notetext]', 'Facing brick');
  await page.click('[data-ev-noteok]');
  await page.waitForSelector('[data-ev-note]', { state: 'attached', timeout: 15000 });
  await L.settled();
  ok((await L.changes()).length === before + 1, 'one change for the note', (await L.changes()).length - before);
  ok(/Facing brick/.test(await page.textContent('[data-ev-svg]')), 'the note is drawn in the view');
  ok(!!(await panel()), 'the view is still the one shown after the edit');
  await undo();
  ok((await L.changes()).length === before, 'Undo takes the note back');
  ok(!(await page.$('[data-ev-note]')) && !!(await panel()), 'the view redraws without it, still open');
  ok(await inPage(() => !!window.bimcraftElevEdit?.state && typeof window.bimcraftElevEdit.open === 'function'), 'the test hook window.bimcraftElevEdit is there');

  console.log('== A plan row takes the pane back');
  await inPage(() => document.querySelector('[data-pb-plan]').click()); await page.waitForTimeout(500); await L.settled();
  ok(!(await panel()), 'the view is gone');
  ok(await inPage(() => { const c = document.querySelector('[data-plan-canvas]'); const r = c.getBoundingClientRect(); return r.width > 200 && r.height > 200 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.8) === c; }), 'the plan canvas is the top layer again');
  ok(Object.keys(await marks()).length === 4, 'the marks are on the plan');
  ok(!!(await cur('[data-pb-plan]')) || (await inPage(() => !!document.querySelector('[data-pb-plan][aria-current="true"]'))), 'a plan row is current');

  console.log('== The pencil, a ceiling plan row and Esc');
  await inPage(() => document.querySelector('[data-pb-elevedit="elevation:east"]').click());
  await page.waitForSelector('[data-ev-dialog][data-ev-key="elevation:east"]', { timeout: 15000 });
  ok((await cur('[data-pb-elev="east"]')) === 'true' && (await openDialogs()) === 0, 'the pencil opens East in the pane, row current, no pop-up');
  await inPage(() => document.querySelector('[data-pb-rcp]').click()); await page.waitForTimeout(500); await L.settled();
  ok(!(await panel()) && (await inPage(() => window.bimcraftPlan.state.kind)) === 'rcp', 'a ceiling plan row closes it and shows the ceiling plan');
  ok(Object.keys(await marks()).length === 0, 'the ceiling plan has no elevation marks');
  await inPage(() => document.querySelector('[data-pb-plan]').click()); await page.waitForTimeout(500); await L.settled();
  await inPage(() => document.querySelector('[data-pb-elevedit="elevation:north"]').click());
  await page.waitForSelector('[data-ev-dialog]', { timeout: 15000 });
  await page.focus('.bc-ev-stage'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await panel()), 'Esc in the view goes back to the plan');
  await inPage(() => document.querySelector('[data-pb-elevedit="elevation:north"]').click());
  await page.waitForSelector('[data-ev-dialog]', { timeout: 15000 });
  await page.selectOption('[data-model-level]', String(lv[1].id)); await page.waitForTimeout(500); await L.settled();
  ok(!(await panel()), 'another level in the View group takes the pane back');
  await page.selectOption('[data-model-level]', String(lv[0].id)); await page.waitForTimeout(500); await L.settled();

  console.log('== A placed elevation opens its view too');
  await L.tool('elevation');
  await L.frame(-6000, -6000, 12000, 10000);
  await planClick(3000, -3500); await planClick(3000, 0);
  const placed = await inPage(() => window.bimcraftRes.state.secs.filter((s) => s.kind === 'elevation').map((s) => ({ guid: s.guid, at: [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2] })));
  ok(placed.length === 1, 'an elevation marker placed with the tool', placed.length);
  await L.tool('select');
  await L.frame(-6000, -6000, 12000, 10000);
  await L.mouseClick(placed[0].at[0], placed[0].at[1]);
  await page.waitForSelector('[data-ev-dialog]', { timeout: 15000 });
  P = await panel();
  ok(P && P.key === 'section:' + placed[0].guid, 'a click on it opens its view in the pane', JSON.stringify(P));
  await inPage(() => document.querySelector('[data-pb-plan]').click()); await page.waitForTimeout(500); await L.settled();

  console.log('== The marks follow the building');
  M = await marks();
  await L.tool('wall');
  await L.frame(-6000, -6000, 16000, 10000);
  await planClick(6000, 4000); await planClick(10000, 4000); await planClick(10000, 0); await planClick(6000, 0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await L.tool('select');
  const M3 = await marks();
  ok(M3.east.x > M.east.x + 3500 && Math.abs(M3.north.x - 5000) < 5, 'East moved out with the new wing, North re-centred', JSON.stringify([M.east.x, M3.east.x, M3.north.x]));
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
