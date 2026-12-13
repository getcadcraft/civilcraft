#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-bv23.mjs — 0.13 BV.2 and BV.3 (session bim-13) in the real page, a two-level building, real mouse and keys, headless.
 * BV.2: with the ribbon layout's open view tabs every view is a tab of its own: a floor plan, a ceiling plan, an elevation (from the
 * project browser, from a mark on the plan), the 3D view; tabs close with the x and reorder (Alt+Left/Right, and drag).
 * BV.3: a click on an elevation row opens it for editing; its small button plots it (a new sheet with the view on it) in place of the pencil.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bv23.mjs [--classic] [--shots dir]
 */
import { openLab } from './bk-page.mjs';

const classic = process.argv.includes('--classic');
const L = await openLab({ tag: 'bv23', units: 'mm' });
const { page, ok, inPage } = L;
const tabs = () => inPage(() => [...document.querySelectorAll('[data-ws-drawing]')].map((b) => ({ id: b.dataset.wsDrawing, name: b.textContent.trim(), sel: b.getAttribute('aria-selected') === 'true' })));
const names = async () => (await tabs()).map((t) => t.name);
const sel = async () => (await tabs()).find((t) => t.sel)?.id || null;
const evKey = () => inPage(() => window.bimcraftElevEdit?.state?.key || null);
const kind = () => inPage(() => window.bimcraftPlan.state.kind);
const settle = async () => { await page.waitForTimeout(700); await L.settled(); };
let code = 1;
try {
  await inPage((c) => { try { if (c) localStorage.removeItem('cc-workspace'); else localStorage.setItem('cc-workspace', 'docked'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* none */ } }, classic);
  await page.reload({ waitUntil: 'networkidle' });
  await L.newBuilding({ name: 'Two levels', levels: 2, height: '3000 mm' });
  await page.waitForTimeout(1200);
  if (classic) await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click());
  await L.tool('wall'); await L.frame(-6000, -6000, 12000, 10000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await L.mouseClick(x, y); await page.waitForTimeout(200); }
  await page.keyboard.press('Escape'); await L.settled(); await L.tool('select');
  ok((await L.walls()).length === 4, 'four walls drawn');
  await inPage(() => { for (const g of ['plans', 'rcp', 'elev']) { const d = document.querySelector('[data-pb-group="' + g + '"]'); if (d) d.open = true; } });

  console.log('== The Project browser rows, the plot button');
  ok((await inPage(() => document.querySelectorAll('[data-pb-elevedit]').length)) === 0, 'no pencil on the elevation rows');
  ok((await inPage(() => document.querySelectorAll('[data-pb-plot^="elevation:"]').length)) === 4, 'a plot button on each of the four elevations');
  ok((await inPage(() => !!document.querySelector('[data-pb-plot="elevation:north"] .bi-printer'))), 'the plot button is a small printer');

  if (!classic) {
    console.log('== Each view in its own tab');
    await page.locator('button[data-pb-plan]').last().dblclick(); await settle();
    let T = await tabs();
    ok(T.some((t) => /^Level 1/.test(t.name)) && (await kind()) === 'plan', 'Level 1 floor plan opened in a tab', JSON.stringify(T.map((t) => t.name)));
    await page.locator('button[data-pb-rcp]').last().click(); await settle();
    T = await tabs();
    ok(T.some((t) => /Level 1.*ceiling plan/.test(t.name)), 'Level 1 ceiling plan opened in a tab of its own', JSON.stringify(T.map((t) => t.name)));
    ok((await kind()) === 'rcp' && /^rcp:/.test(await sel()), 'the ceiling plan is the one shown and selected');
    await page.click('[data-pb-elev="north"]'); await settle();
    T = await tabs();
    ok(T.some((t) => /North elevation/.test(t.name)) && (await sel()) === 'elevation:north', 'a click on North opens it in a tab', JSON.stringify(T.map((t) => t.name)));
    ok((await evKey()) === 'elevation:north' && !!(await page.$('[data-ev-dialog]')), 'it is open for editing (the elevation panel, its tools)');
    ok(!!(await page.$('[data-ev-tool="note"]')) && !!(await page.$('[data-ev-wall]')), 'with its tools and the walls of that face');
    await L.shot('1-elevation-tab');
    const n0 = (await tabs()).length;
    await page.click('[data-pb-elev="east"]'); await settle();
    ok((await tabs()).length === n0 + 1 && (await sel()) === 'elevation:east', 'East is a second elevation tab');
    await page.locator('[data-ws-drawing="plan:' + (await inPage(() => window.bimcraftPlan.state.data.levels.find((l) => l.name === 'Level 1').guid)) + '"]').click(); await settle();
    ok((await evKey()) === null && (await kind()) === 'plan', 'its tab brings the floor plan back and the elevation goes');
    await page.click('[data-ws-drawing="elevation:north"]'); await settle();
    ok((await evKey()) === 'elevation:north', 'the North tab brings the elevation back');
    await page.click('[data-ws-drawing="rcp:' + (await inPage(() => window.bimcraftPlan.state.data.levels.find((l) => l.name === 'Level 1').guid)) + '"]'); await settle();
    ok((await kind()) === 'rcp' && (await evKey()) === null, 'the ceiling plan tab shows the ceiling plan');

    console.log('== A note in the elevation is one undo step');
    await page.click('[data-pb-elev="south"]'); await settle();
    const before = (await L.changes()).length;
    await page.click('[data-ev-tool="note"]');
    const box = await page.locator('[data-ev-svg]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.3);
    await page.waitForSelector('[data-ev-notetext]', { timeout: 5000 });
    await page.fill('[data-ev-notetext]', 'Brick'); await page.click('[data-ev-noteok]');
    await page.waitForSelector('[data-ev-note]', { state: 'attached', timeout: 15000 }); await L.settled();
    ok((await L.changes()).length === before + 1, 'one change for the note', (await L.changes()).length - before);
    ok((await sel()) === 'elevation:south', 'the South tab is still the one shown after the edit');

    console.log('== Reorder and close');
    const order0 = (await tabs()).map((t) => t.id);
    const last = order0[order0.length - 1];
    await page.focus('[data-ws-drawing="' + last + '"]');
    await page.keyboard.press('Alt+ArrowLeft'); await page.waitForTimeout(500);
    const order1 = (await tabs()).map((t) => t.id);
    ok(order1.length === order0.length && order1[order1.length - 2] === last && order1[order1.length - 1] === order0[order0.length - 2], 'Alt+Left moves a tab one place left', order1.join());
    await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(500);
    ok((await tabs()).map((t) => t.id).join() === order0.join(), 'Alt+Right moves it back');
    const a = order0[0], b = order0[2];
    await page.dragAndDrop('[data-ws-drawing="' + a + '"]', '[data-ws-drawing="' + b + '"]'); await page.waitForTimeout(500);
    const order2 = (await tabs()).map((t) => t.id);
    ok(order2.indexOf(a) === 2 && order2.length === order0.length, 'dragging a tab onto another puts it there', order2.join());
    const nBefore = (await tabs()).length;
    await page.click('[data-ws-close="elevation:east"]'); await settle();
    ok((await tabs()).length === nBefore - 1 && !(await names()).some((x) => /East/.test(x)), 'the x closes the East tab');

    console.log('== A mark on the plan opens its elevation in a tab');
    await page.click('[data-ws-drawing="' + (await inPage(() => 'plan:' + window.bimcraftPlan.state.data.levels.find((l) => l.name === 'Level 1').guid)) + '"]'); await settle();
    await L.frame(-6000, -6000, 12000, 10000);
    const M = await inPage(() => { const s = window.bimcraftPlan.view.scene.symbols.find((q) => q.key === 'elevmark:west'); const xs = s.poly.map((q) => q[0]), ys = s.poly.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; });
    await L.mouseClick(M[0], M[1]); await settle();
    ok((await evKey()) === 'elevation:west' && (await sel()) === 'elevation:west', 'West opened from its mark, with a tab', await sel());
    await page.click('[data-ev-close]'); await settle();
    ok((await evKey()) === null && /^plan:/.test(await sel()), '"Back to the plan" selects the plan tab again', await sel());
    // the Draw bar's plan / ceiling plan switch moves the tab
    await inPage(() => { const k = document.querySelector('[data-model-viewkind]'); if (k) { k.value = 'rcp'; k.dispatchEvent(new Event('change', { bubbles: true })); } }); await settle();
    ok(/^rcp:/.test(await sel()), 'the plan / ceiling plan switch selects the ceiling plan tab', await sel());
  } else {
    console.log('== Classic layout: the row opens it in the plan pane');
    await page.click('[data-pb-elev="north"]'); await settle();
    ok((await evKey()) === 'elevation:north', 'a click on North opens it for editing');
  }

  console.log('== The plot button');
  await page.click('[data-pb-plot="elevation:south"]');
  await page.waitForSelector('[data-sh-dialog]', { timeout: 10000 });
  await page.waitForTimeout(500);
  const sheet = await inPage(() => ({ sel: document.querySelector('[data-sh-selbar] strong')?.textContent || '', title: document.querySelector('[data-sh-title]')?.value || '' }));
  ok(/South/.test(sheet.sel) && /South/.test(sheet.title), 'a new sheet opens with the South elevation on it', JSON.stringify(sheet));
  await L.shot('2-plot-sheet');
  await inPage(() => document.querySelector('[data-sh-dialog] [data-dialog-act="cancel"], dialog[open] button[value="cancel"]')?.click());
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  code = await L.done();
} catch (e) { console.log('ERROR ' + (e.stack || e)); }
finally { await L.close(); }
process.exit(code);
